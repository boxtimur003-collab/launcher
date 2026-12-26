package ownedrtp

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"encoding/base64"
	"errors"
	"fmt"
	"net"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	sc "example.invalid/timor-pion-owned-rtp-qa/sessioncontroller"
	"github.com/pion/rtp"
	"github.com/pion/webrtc/v4"
)

// Actual prior guarded RTP relay composed with exact signed snapshot gate.
// The signing key and authority/session/clock are synthetic fixture-only;
// every media payload is a raw generated RTP marker, not decoded/captured
// camera/microphone. No external socket, browser, server route or user data.
type fixtureOwnedDriver struct {
	relay    *ownedRelay
	bindings map[string]relayBinding
	fail     atomic.Bool
	faults   atomic.Uint64
}

func (d *fixtureOwnedDriver) Bind(action, kind string) error {
	r := d.relay
	r.mu.Lock()
	defer r.mu.Unlock()
	l := r.lanes[action]
	if r.stopped || l == nil || l.bound || actionKind(action) != kind {
		return errRevoked
	}
	l.allowed = true
	l.bound = true
	d.bindings[action] = relayBinding{actor: r.actor, action: action, trackID: action, epoch: l.epoch}
	return nil
}
func (d *fixtureOwnedDriver) Write(action string, p *rtp.Packet) error {
	if d.fail.Load() {
		d.faults.Add(1)
		return errRevoked
	}
	return d.relay.forward(d.bindings[action], p)
}
func (d *fixtureOwnedDriver) Fence(action string) {
	r := d.relay
	r.mu.Lock()
	defer r.mu.Unlock()
	if l := r.lanes[action]; l != nil {
		l.allowed = false
		l.bound = false
		l.epoch++
	}
	delete(d.bindings, action)
}
func (d *fixtureOwnedDriver) Stop() { d.relay.stop() }
func TestControllerActualRelay(t *testing.T) {
	t.Run("stop", func(t *testing.T) { controllerActualRelay(t, "stop") })
	t.Run("switch", func(t *testing.T) { controllerActualRelay(t, "switch") })
	t.Run("fault", func(t *testing.T) { controllerActualRelay(t, "fault") })
}
func controllerActualRelay(t *testing.T, mode string) {
	f, pub := loadSnapshotFixture(t)
	var authorityNow atomic.Int64
	authorityNow.Store(f.Now)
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
	if _, e := guards[0].WriteTo([]byte("never sent"), &net.UDPAddr{IP: loop, Port: guards[2].port()}); !errors.Is(e, errGuard) || guards[0].writes.Load() != 0 {
		t.Fatal("cross-pair destination not denied")
	}
	if _, e := nets[0].Dial("udp4", "192.0.2.1:9"); !errors.Is(e, errGuard) {
		t.Fatal("alternate socket not denied")
	}
	if _, e := nets[0].ResolveUDPAddr("udp4", "example.invalid:9"); !errors.Is(e, errGuard) {
		t.Fatal("DNS not denied")
	}
	var pc [4]*webrtc.PeerConnection
	for i := range pc {
		p, m := peer(t, guards[i], nets[i])
		pc[i] = p
		defer m.Close()
		defer p.Close()
	}
	publisher, ingress, egress, receiver := pc[0], pc[1], pc[2], pc[3]
	payloads := map[string][]byte{"voice": []byte("SIGNED_RELAY_VOICE"), "camera": []byte("SIGNED_RELAY_CAMERA"), "screen": []byte("SIGNED_RELAY_SCREEN"), "late-camera": []byte("SIGNED_RELAY_LATE")}
	newTrack := func(which string) *webrtc.TrackLocalStaticRTP {
		mime := webrtc.MimeTypeVP8
		if which == "voice" {
			mime = webrtc.MimeTypeOpus
		}
		tr, e := webrtc.NewTrackLocalStaticRTP(webrtc.RTPCodecCapability{MimeType: mime}, which, "signed-relay-fixture")
		if e != nil {
			t.Fatal("track create failed")
		}
		return tr
	}
	var rtcp, readers sync.WaitGroup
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
	pubTracks := map[string]*webrtc.TrackLocalStaticRTP{}
	outTracks := map[string]*webrtc.TrackLocalStaticRTP{}
	var pubSender, outSender *webrtc.RTPSender
	for _, a := range []string{"voice", "camera", "screen", "late-camera"} {
		tr := newTrack(a)
		pubTracks[a] = tr
		s := add(publisher, tr)
		if a == "voice" {
			pubSender = s
		}
	}
	relay := &ownedRelay{actor: f.SubjectUID, lanes: map[string]*relayLane{}}
	for _, a := range []string{"voice", "camera", "screen"} {
		tr := newTrack(a)
		outTracks[a] = tr
		s := add(egress, tr)
		if a == "voice" {
			outSender = s
		}
		relay.lanes[a] = &relayLane{allowed: false, epoch: 1, track: tr, payload: payloads[a]}
	}
	driver := &fixtureOwnedDriver{relay: relay, bindings: map[string]relayBinding{}}
	gate, e := sc.NewFixtureController(f.RoomID, pub)
	if e != nil || gate.Add(f.SubjectUID, f.OldSession, driver, f.Now) != nil {
		t.Fatal("fixture controller")
	}
	defer gate.Stop()
	now := func() int64 { return authorityNow.Load() }
	mustApply := func(name string) {
		t.Helper()
		if gate.Apply(sc.FixtureReceipt(f.Receipts[name]), now()) != nil {
			t.Fatalf("signed receipt rejected: %s", name)
		}
	}
	mustDeny := func(s signedReceipt) {
		t.Helper()
		if gate.Apply(sc.FixtureReceipt(s), now()) == nil {
			t.Fatal("stale/foreign/tampered receipt accepted")
		}
	}
	mustDeny(f.Receipts["voiceAllow"])
	for _, name := range []string{"foreignRoomAllow", "foreignSubjectFence", "foreignSubjectAllow"} {
		foreign := f.Receipts[name]
		sig, e := base64.RawURLEncoding.DecodeString(foreign.Signature)
		if e != nil || !ed25519.Verify(pub, foreign.signingBytes(), sig) {
			t.Fatal("foreign receipt not genuinely signed")
		}
		mustDeny(foreign)
	}
	for _, a := range []string{"voice", "camera", "screen"} {
		mustApply(a + "Fence")
		mustApply(a + "Allow")
	}
	badKind := f.Receipts["cameraFresh"]
	badKind.Kind = "audio"
	mustDeny(badKind)
	mustDeny(f.Receipts["voiceNewSession"])
	if _, e := gate.Bind("fixture-other", f.OldSession, "voice", "audio", now()); e == nil {
		t.Fatal("wrong actor bound")
	}
	if _, e := gate.Bind(f.SubjectUID, f.NewSession, "voice", "audio", now()); e == nil {
		t.Fatal("wrong session bound")
	}
	if _, e := gate.Bind(f.SubjectUID, f.OldSession, "camera", "audio", now()); e == nil {
		t.Fatal("wrong track kind bound")
	}
	type counts struct{ voice, camera, screen, late atomic.Uint64 }
	var in, out counts
	var invalid, lateDenied, revokedDenied atomic.Uint64
	count := func(c *counts, a string) *atomic.Uint64 {
		switch a {
		case "voice":
			return &c.voice
		case "camera":
			return &c.camera
		case "screen":
			return &c.screen
		case "late-camera":
			return &c.late
		}
		return nil
	}
	ingress.OnTrack(func(track *webrtc.TrackRemote, _ *webrtc.RTPReceiver) {
		readers.Add(1)
		go func() {
			defer readers.Done()
			which := track.ID()
			k := "video"
			if track.Kind() == webrtc.RTPCodecTypeAudio {
				k = "audio"
			}
			binding, bindErr := gate.Bind(f.SubjectUID, f.OldSession, which, k, now())
			for {
				p, _, e := track.ReadRTP()
				if e != nil {
					return
				}
				c := count(&in, which)
				if c == nil || !bytes.Equal(p.Payload, payloads[which]) {
					invalid.Add(1)
					continue
				}
				c.Add(1)
				if bindErr != nil {
					if which == "late-camera" {
						lateDenied.Add(1)
					} else {
						invalid.Add(1)
					}
					continue
				}
				if e := gate.Forward(binding, p, now()); e != nil {
					if sc.IsFixtureDenied(e) {
						revokedDenied.Add(1)
					} else {
						invalid.Add(1)
					}
				}
			}
		}()
	})
	receiver.OnTrack(func(track *webrtc.TrackRemote, _ *webrtc.RTPReceiver) {
		readers.Add(1)
		go func() {
			defer readers.Done()
			which := track.ID()
			for {
				p, _, e := track.ReadRTP()
				if e != nil {
					return
				}
				c := count(&out, which)
				if c == nil || which == "late-camera" || !bytes.Equal(p.Payload, payloads[which]) {
					invalid.Add(1)
					continue
				}
				c.Add(1)
			}
		}()
	})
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
	source := map[string]*ownedAction{}
	for a, tr := range pubTracks {
		step := uint32(3000)
		if a == "voice" {
			step = 960
		}
		source[a] = &ownedAction{allowed: true, track: tr, step: step, payload: payloads[a]}
	}
	feed := func(n int, withLate bool) {
		for i := 0; i < n; i++ {
			for _, a := range []string{"voice", "camera", "screen"} {
				if source[a].emit(ctx) != nil {
					t.Fatal("publisher synthetic write failed")
				}
			}
			if withLate && source["late-camera"].emit(ctx) != nil {
				t.Fatal("late synthetic write failed")
			}
			time.Sleep(15 * time.Millisecond)
		}
	}
	feed(20, false)
	until(t, 3*time.Second, func() bool { return out.voice.Load() >= 10 && out.camera.Load() >= 10 && out.screen.Load() >= 10 }, "actual signed voice/camera/screen received")
	time.Sleep(150 * time.Millisecond)
	// Same synthetic authority time; no wall-clock renewal/expiry claim. Signed
	// owner camera revoke and unrelated voice renewal are actual verified receipts.
	mustApply("cameraRevoke")
	mustDeny(f.Receipts["cameraFence"])
	mustDeny(f.Receipts["cameraAllow"])
	mustDeny(f.Receipts["cameraRevoke"])
	mustApply("voiceRenew")
	mustDeny(f.Receipts["voiceAllow"])
	time.Sleep(150 * time.Millisecond)
	v0, c0, s0 := out.voice.Load(), out.camera.Load(), out.screen.Load()
	ic0 := in.camera.Load()
	feed(20, true)
	until(t, 3*time.Second, func() bool {
		return in.camera.Load() >= ic0+10 && in.late.Load() >= 10 && lateDenied.Load() >= 10 && out.voice.Load() >= v0+10 && out.screen.Load() >= s0+10
	}, "actual continued ingress, late deny, voice+screen egress")
	time.Sleep(150 * time.Millisecond)
	v1, c1, s1 := out.voice.Load(), out.camera.Load(), out.screen.Load()
	ic1 := in.camera.Load()
	if c1 != c0 || revokedDenied.Load() < 10 {
		t.Fatal("camera recipient advanced after signed revoke")
	}
	// Signed regrant is a new generation and does not resurrect the old ingress
	// binding. A genuinely fresh binding would be required, not client fallback.
	mustApply("cameraRegrant")
	mustApply("cameraFresh")
	mustDeny(f.Receipts["cameraRevoke"])
	feed(10, false)
	until(t, 3*time.Second, func() bool { return in.camera.Load() >= ic1+5 && out.voice.Load() >= v1+5 && out.screen.Load() >= s1+5 }, "old camera ingress after fresh epoch")
	time.Sleep(150 * time.Millisecond)
	if out.camera.Load() != c0 {
		t.Fatal("old camera binding resurrected under fresh signed epoch")
	}
	// Deliberately advance only synthetic authority clock to screen lease expiry;
	// renewed voice receipt must remain future-valid. Actual inbound screen keeps
	// arriving but recipient screen stops. No wall-clock TTL measurement claim.
	expires := f.Receipts["screenAllow"].ExpiresAt
	if expires <= now() || f.Receipts["voiceRenew"].ExpiresAt <= expires {
		t.Fatal("fixture expiry ordering")
	}
	authorityNow.Store(expires)
	mustDeny(f.Receipts["screenAllow"])
	time.Sleep(150 * time.Millisecond)
	v2, s2, isc2 := out.voice.Load(), out.screen.Load(), in.screen.Load()
	feed(15, false)
	until(t, 3*time.Second, func() bool { return in.screen.Load() >= isc2+10 && out.voice.Load() >= v2+10 }, "actual expired-screen ingress and renewed voice egress")
	time.Sleep(150 * time.Millisecond)
	if out.screen.Load() != s2 || out.camera.Load() != c0 {
		t.Fatal("expired screen or revoked camera recipient advanced")
	}
	v3 := out.voice.Load()
	isc3 := in.screen.Load()
	if mode == "switch" {
		if gate.SwitchSession(f.SubjectUID, f.OldSession, f.NewSession, now()) != nil {
			t.Fatal("switch")
		}
		mustApply("voiceNewSession")
		if gate.SwitchSession(f.SubjectUID, f.NewSession, f.OldSession, now()) == nil {
			t.Fatal("session rollback")
		}
	} else if mode == "fault" {
		driver.fail.Store(true)
		before := out.voice.Load()
		feed(5, false)
		until(t, 3*time.Second, func() bool { return driver.faults.Load() == 1 }, "one driver fault")
		driver.fail.Store(false)
		if out.voice.Load() != before {
			t.Fatal("fault advanced recipient")
		}
	} else {
		gate.Stop()
	}
	time.Sleep(150 * time.Millisecond)
	stopV, stopC, stopS := out.voice.Load(), out.camera.Load(), out.screen.Load()
	iv, ic, is := in.voice.Load(), in.camera.Load(), in.screen.Load()
	feed(15, false)
	until(t, 3*time.Second, func() bool { return in.voice.Load() >= iv+10 && in.camera.Load() >= ic+10 && in.screen.Load() >= is+10 }, "actual publisher ingress after STOP")
	time.Sleep(150 * time.Millisecond)
	if out.voice.Load() != stopV || out.camera.Load() != stopC || out.screen.Load() != stopS || invalid.Load() != 0 {
		t.Fatal("egress after STOP or invalid payload")
	}
	cancel()
	for _, a := range []string{"voice", "camera", "screen"} {
		sent := source[a].sent.Load()
		if !errors.Is(source[a].emit(ctx), context.Canceled) || source[a].sent.Load() != sent {
			t.Fatal("source cancel not fenced")
		}
	}
	for i, g := range guards {
		want, wantNet := uint64(0), uint64(0)
		if i == 0 {
			want, wantNet = 2, 2
		}
		if g.writes.Load() == 0 || g.reads.Load() == 0 || g.denied.Load() != want || nets[i].denied.Load() != wantNet {
			t.Fatal("actual packet/strict guard evidence failed")
		}
	}
	fmt.Printf("PION_CONTROLLER_ACTUAL_RELAY_PASS mode=%s camera_ingress_before=%d camera_ingress_after_revoke=%d late_ingress_denied=%d voice_recipient_before=%d voice_recipient_after_revoke=%d camera_recipient_before=%d camera_recipient_after_revoke=%d screen_recipient_before=%d screen_recipient_after_revoke=%d old_camera_regrant_no_egress=true screen_ingress_before_expiry=%d screen_ingress_after_expiry=%d screen_recipient_before_expiry=%d screen_recipient_after_expiry=%d voice_recipient_before_expiry=%d voice_recipient_after_expiry=%d stop_voice=%d stop_camera=%d stop_screen=%d old_binding_no_egress=true signature_foreign_replay_session_kind_denied=true external_cross_pair_denied=true cancelled=true received_media=true synthetic_rtp_markers_only=true\n", mode, ic0, ic1, lateDenied.Load(), v0, v1, c0, c1, s0, s1, isc2, isc3, s2, out.screen.Load(), v2, v3, stopV, stopC, stopS)
	for _, p := range pc {
		_ = p.Close()
	}
	done := make(chan struct{})
	go func() { rtcp.Wait(); readers.Wait(); close(done) }()
	select {
	case <-done:
	case <-time.After(3 * time.Second):
		t.Fatal("signed relay readers did not terminate")
	}
}
