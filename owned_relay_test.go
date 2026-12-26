package ownedrtp

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"net"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/pion/rtp"
	"github.com/pion/webrtc/v4"
)

// A server-owned relay lane. The fixture identity comes from the exact ingress
// PeerConnection binding, not from arbitrary SDP metadata or a caller field.
// Track IDs are cooperative labels, not physical camera/display attestation.
type relayBinding struct {
	actor, action, trackID string
	epoch                  uint64
}
type relayLane struct {
	allowed, bound bool
	epoch          uint64
	track          *webrtc.TrackLocalStaticRTP
	payload        []byte
	forwarded      uint64
}
type ownedRelay struct {
	mu      sync.Mutex
	actor   string
	stopped bool
	lanes   map[string]*relayLane
	denied  uint64
}

func (r *ownedRelay) bind(actor, trackID string, kind webrtc.RTPCodecType) (relayBinding, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	which := ""
	if trackID == "voice" && kind == webrtc.RTPCodecTypeAudio {
		which = "voice"
	}
	if trackID == "camera" && kind == webrtc.RTPCodecTypeVideo {
		which = "camera"
	}
	l := r.lanes[which]
	if r.stopped || actor != r.actor || l == nil || !l.allowed || l.bound {
		r.denied++
		return relayBinding{}, errRevoked
	}
	l.bound = true
	return relayBinding{actor: actor, action: which, trackID: trackID, epoch: l.epoch}, nil
}
func (r *ownedRelay) forward(b relayBinding, p *rtp.Packet) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	l := r.lanes[b.action]
	if r.stopped || b.actor != r.actor || l == nil || !l.allowed || !l.bound || b.epoch != l.epoch || b.trackID != b.action || p == nil || !bytes.Equal(p.Payload, l.payload) {
		r.denied++
		return errRevoked
	}
	// Forward the actual received RTP payload, not a fresh synthetic generator.
	// Fixture-only header projection: no arbitrary inbound header extensions or
	// real SFU transport-wide congestion/RTCP/codec adaptation implemented here.
	out := &rtp.Packet{Header: rtp.Header{Version: 2, Marker: p.Marker, SequenceNumber: p.SequenceNumber, Timestamp: p.Timestamp}, Payload: append([]byte(nil), p.Payload...)}
	if e := l.track.WriteRTP(out); e != nil {
		return e
	}
	l.forwarded++
	return nil
}
func (r *ownedRelay) revoke(which string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if l := r.lanes[which]; l != nil {
		l.allowed = false
		l.epoch++
	}
}
func (r *ownedRelay) stop() {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.stopped = true
	for _, l := range r.lanes {
		l.allowed = false
		l.epoch++
	}
}
func (r *ownedRelay) counts() (voice, camera, denied uint64) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.lanes["voice"].forwarded, r.lanes["camera"].forwarded, r.denied
}

func TestOwnedLoopbackRelay(t *testing.T) {
	// Three logical endpoints: publisher -> server ingress, server egress ->
	// receiver. Four actual Pion PeerConnections and exactly four ordinary
	// prebound loopback UDP sockets; no direct publisher-receiver connection.
	var sockets [4]*net.UDPConn
	for i := range sockets {
		sockets[i] = localSocket(t)
		defer sockets[i].Close()
	}
	var guards [4]*guardedPacketConn
	var nets [4]*sealedNet
	for i := range sockets {
		guards[i] = &guardedPacketConn{PacketConn: sockets[i], peerPort: sockets[i^1].LocalAddr().(*net.UDPAddr).Port}
		nets[i] = newSealedNet(t, sockets[i])
	}
	if _, e := guards[0].WriteTo([]byte("never sent"), &net.UDPAddr{IP: net.IPv4(192, 0, 2, 1), Port: 9}); !errors.Is(e, errGuard) || guards[0].writes.Load() != 0 {
		t.Fatal("external destination not denied before send")
	}
	if _, e := nets[0].Dial("udp4", "192.0.2.1:9"); !errors.Is(e, errGuard) {
		t.Fatal("alternate socket not denied")
	}
	if _, e := nets[0].ResolveUDPAddr("udp4", "example.invalid:9"); !errors.Is(e, errGuard) {
		t.Fatal("DNS not denied")
	}
	// Even a different allowed loopback address/port cannot cross the pair.
	if _, e := guards[0].WriteTo([]byte("never sent"), &net.UDPAddr{IP: loop, Port: guards[2].port()}); !errors.Is(e, errGuard) || guards[0].writes.Load() != 0 {
		t.Fatal("cross-pair destination not denied")
	}
	var pc [4]*webrtc.PeerConnection
	// Explicit cleanup of each PC and mux, no network/namespace workaround.
	for i := range pc {
		p, m := peer(t, guards[i], nets[i])
		pc[i] = p
		defer m.Close()
		defer p.Close()
	}
	publisher, ingress, egress, receiver := pc[0], pc[1], pc[2], pc[3]
	voicePayload := []byte("RELAY_RTP_VOICE")
	cameraPayload := []byte("RELAY_RTP_CAMERA")
	latePayload := []byte("RELAY_RTP_LATE_UNAUTHORIZED")
	newTrack := func(mime, id string) *webrtc.TrackLocalStaticRTP {
		tr, e := webrtc.NewTrackLocalStaticRTP(webrtc.RTPCodecCapability{MimeType: mime}, id, "relay-fixture")
		if e != nil {
			t.Fatal("track create failed")
		}
		return tr
	}
	pubVoice, pubCam, pubLate := newTrack(webrtc.MimeTypeOpus, "voice"), newTrack(webrtc.MimeTypeVP8, "camera"), newTrack(webrtc.MimeTypeVP8, "late-camera")
	outVoice, outCam := newTrack(webrtc.MimeTypeOpus, "voice"), newTrack(webrtc.MimeTypeVP8, "camera")
	var rtcp sync.WaitGroup
	var readers sync.WaitGroup
	add := func(p *webrtc.PeerConnection, tr *webrtc.TrackLocalStaticRTP) *webrtc.RTPSender {
		s, e := p.AddTrack(tr)
		if e != nil {
			t.Fatal("track add failed")
		}
		rtcp.Add(1)
		go func() {
			defer rtcp.Done()
			buf := make([]byte, 1500)
			for {
				if _, _, e := s.Read(buf); e != nil {
					return
				}
			}
		}()
		return s
	}
	pubSender := add(publisher, pubVoice)
	_ = add(publisher, pubCam)
	_ = add(publisher, pubLate)
	outSender := add(egress, outVoice)
	_ = add(egress, outCam)
	relay := &ownedRelay{actor: "fixture-authorized-ingress", lanes: map[string]*relayLane{"voice": {allowed: true, epoch: 1, track: outVoice, payload: voicePayload}, "camera": {allowed: true, epoch: 1, track: outCam, payload: cameraPayload}}}
	// Wrong actor control attempt cannot bind or inject a packet. Identity here
	// is fixture-bound, not a real Firebase/Auth or malicious-client proof.
	if _, e := relay.bind("fixture-wrong-actor", "voice", webrtc.RTPCodecTypeAudio); !errors.Is(e, errRevoked) {
		t.Fatal("wrong actor bound")
	}
	if e := relay.forward(relayBinding{actor: "fixture-wrong-actor", action: "voice", trackID: "voice", epoch: 1}, &rtp.Packet{Payload: voicePayload}); !errors.Is(e, errRevoked) {
		t.Fatal("wrong actor forwarded")
	}
	var inVoice, inCam, inLate, outVoiceCount, outCamCount, invalid, lateDenied, revokedDenied atomic.Uint64
	ingress.OnTrack(func(track *webrtc.TrackRemote, _ *webrtc.RTPReceiver) {
		readers.Add(1)
		go func() {
			defer readers.Done()
			binding, bindErr := relay.bind("fixture-authorized-ingress", track.ID(), track.Kind())
			for {
				p, _, e := track.ReadRTP()
				if e != nil {
					return
				}
				switch track.ID() {
				case "voice":
					if !bytes.Equal(p.Payload, voicePayload) {
						invalid.Add(1)
					}
					inVoice.Add(1)
				case "camera":
					if !bytes.Equal(p.Payload, cameraPayload) {
						invalid.Add(1)
					}
					inCam.Add(1)
				case "late-camera":
					if !bytes.Equal(p.Payload, latePayload) {
						invalid.Add(1)
					}
					inLate.Add(1)
				default:
					invalid.Add(1)
				}
				if bindErr != nil {
					if track.ID() == "late-camera" {
						lateDenied.Add(1)
					}
					continue
				}
				if e := relay.forward(binding, p); e != nil {
					if !errors.Is(e, errRevoked) {
						invalid.Add(1)
					} else {
						revokedDenied.Add(1)
					}
				}
			}
		}()
	})
	receiver.OnTrack(func(track *webrtc.TrackRemote, _ *webrtc.RTPReceiver) {
		readers.Add(1)
		go func() {
			defer readers.Done()
			for {
				p, _, e := track.ReadRTP()
				if e != nil {
					return
				}
				switch track.ID() {
				case "voice":
					if !bytes.Equal(p.Payload, voicePayload) {
						invalid.Add(1)
					} else {
						outVoiceCount.Add(1)
					}
				case "camera":
					if !bytes.Equal(p.Payload, cameraPayload) {
						invalid.Add(1)
					} else {
						outCamCount.Add(1)
					}
				default:
					invalid.Add(1)
				}
			}
		}()
	})
	// Egress connected before any publisher packet, preserving only server path.
	connect(t, egress, receiver, guards[2].port(), guards[3].port())
	connect(t, publisher, ingress, guards[0].port(), guards[1].port())
	for _, q := range []struct {
		s    *webrtc.RTPSender
		a, b int
	}{{pubSender, guards[0].port(), guards[1].port()}, {outSender, guards[2].port(), guards[3].port()}} {
		pair, e := q.s.Transport().ICETransport().GetSelectedCandidatePair()
		if e != nil || pair == nil || pair.Local.Address != "127.0.0.1" || pair.Remote.Address != "127.0.0.1" || int(pair.Local.Port) != q.a || int(pair.Remote.Port) != q.b {
			t.Fatal("actual selected pair not exact guarded endpoints")
		}
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	voice := &ownedAction{allowed: true, track: pubVoice, step: 960, payload: voicePayload}
	camera := &ownedAction{allowed: true, track: pubCam, step: 3000, payload: cameraPayload}
	late := &ownedAction{allowed: true, track: pubLate, step: 3000, payload: latePayload}
	feed := func(n int, includeLate bool) {
		for i := 0; i < n; i++ {
			if voice.emit(ctx) != nil || camera.emit(ctx) != nil {
				t.Fatal("publisher synthetic write failed")
			}
			if includeLate && late.emit(ctx) != nil {
				t.Fatal("late synthetic write failed")
			}
			time.Sleep(15 * time.Millisecond)
		}
	}
	feed(20, false)
	until(t, 3*time.Second, func() bool { return outVoiceCount.Load() >= 10 && outCamCount.Load() >= 10 }, "actual relayed voice and camera counters")
	time.Sleep(150 * time.Millisecond)
	// Server revokes camera atomically around egress writes. Publisher continues
	// sending actual camera packets and starts a different pre-negotiated track
	// after revoke. This is late first RTP, not renegotiation/browser capture.
	relay.revoke("camera")
	time.Sleep(150 * time.Millisecond)
	vBefore, cBefore := outVoiceCount.Load(), outCamCount.Load()
	inCamBefore := inCam.Load()
	_, fCamBefore, _ := relay.counts()
	feed(20, true)
	until(t, 3*time.Second, func() bool {
		return inCam.Load() >= inCamBefore+10 && inLate.Load() >= 10 && lateDenied.Load() >= 10 && outVoiceCount.Load() >= vBefore+10
	}, "camera ingress continues, late denied, voice egress continues")
	time.Sleep(150 * time.Millisecond)
	vAfter, cAfter := outVoiceCount.Load(), outCamCount.Load()
	inCamAfterRevoke := inCam.Load()
	_, fCamAfter, _ := relay.counts()
	if cAfter != cBefore || fCamAfter != fCamBefore {
		t.Fatal("camera egress advanced after server revoke/drain")
	}
	if revokedDenied.Load() < 10 {
		t.Fatal("actual post-revoke camera ingress not denied")
	}
	if _, e := relay.bind("fixture-authorized-ingress", "camera", webrtc.RTPCodecTypeVideo); !errors.Is(e, errRevoked) {
		t.Fatal("late old camera binding restored")
	}
	// STOP the server-owned relay while source still sends to ingress. Both
	// actual egress counters must freeze after drain, then cancel source writes.
	relay.stop()
	time.Sleep(150 * time.Millisecond)
	stopVoice, stopCamera := outVoiceCount.Load(), outCamCount.Load()
	iv, ic := inVoice.Load(), inCam.Load()
	feed(15, false)
	until(t, 3*time.Second, func() bool { return inVoice.Load() >= iv+10 && inCam.Load() >= ic+10 }, "publisher ingress after relay STOP")
	time.Sleep(150 * time.Millisecond)
	if outVoiceCount.Load() != stopVoice || outCamCount.Load() != stopCamera || invalid.Load() != 0 {
		t.Fatal("egress after STOP or invalid payload")
	}
	cancel()
	sv, sc := voice.sent.Load(), camera.sent.Load()
	if !errors.Is(voice.emit(ctx), context.Canceled) || !errors.Is(camera.emit(ctx), context.Canceled) || voice.sent.Load() != sv || camera.sent.Load() != sc {
		t.Fatal("source cancel not fenced")
	}
	for i, g := range guards {
		want := uint64(0)
		wantNet := uint64(0)
		if i == 0 {
			want = 2
			wantNet = 2
		}
		if g.writes.Load() == 0 || g.reads.Load() == 0 || g.denied.Load() != want || nets[i].denied.Load() != wantNet {
			t.Fatal("actual packets or exact network guards failed")
		}
	}
	fmt.Printf("PION_OWNED_RELAY_PASS ingress_camera_before=%d ingress_camera_after_revoke=%d ingress_camera_after_stop=%d late_ingress_denied=%d voice_before=%d voice_after=%d camera_before=%d camera_after=%d stop_voice=%d stop_camera=%d stop_no_egress=true wrong_actor_denied=true cross_pair_denied=true external_denied_before_send=true no_alternate_sockets=true cancelled=true\n", inCamBefore, inCamAfterRevoke, inCam.Load(), lateDenied.Load(), vBefore, vAfter, cBefore, cAfter, stopVoice, stopCamera)
	for _, p := range pc {
		_ = p.Close()
	}
	done := make(chan struct{})
	go func() { rtcp.Wait(); readers.Wait(); close(done) }()
	select {
	case <-done:
	case <-time.After(3 * time.Second):
		t.Fatal("relay readers did not terminate")
	}
}
