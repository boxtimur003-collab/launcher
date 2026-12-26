package ownedrtp

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"net"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/pion/ice/v4"
	"github.com/pion/rtp"
	"github.com/pion/transport/v5"
	"github.com/pion/webrtc/v4"
)

var loop = net.IPv4(127, 0, 0, 1)
var errGuard = errors.New("fixture network denied before socket")
var errRevoked = errors.New("fixture action revoked")

// A library Net with no ability to open sockets or resolve names. ICE may only
// use our explicitly pre-bound UDP mux. This is application-level containment,
// not an OS network namespace or a sandbox for arbitrary third-party code.
type sealedNet struct {
	iface  *transport.Interface
	denied atomic.Uint64
}

var _ transport.Net = (*sealedNet)(nil)

func newSealedNet(t *testing.T, socket *net.UDPConn) *sealedNet {
	t.Helper()
	// Fixture-only interface metadata derived from the actual pre-bound socket.
	// OS interface enumeration is unavailable; this does not represent discovery
	// of the host interface or open any additional socket.
	addr, ok := socket.LocalAddr().(*net.UDPAddr)
	if !ok || !addr.IP.Equal(loop) || addr.Port <= 0 {
		t.Fatal("prebound loopback socket unavailable")
	}
	i := transport.NewInterface(net.Interface{Index: 1, Name: "fixture-loopback", MTU: 65536, Flags: net.FlagUp | net.FlagLoopback})
	i.AddAddress(&net.IPNet{IP: addr.IP, Mask: net.CIDRMask(32, 32)})
	return &sealedNet{iface: i}
}
func (n *sealedNet) fail() error                                               { n.denied.Add(1); return errGuard }
func (n *sealedNet) ListenPacket(string, string) (net.PacketConn, error)       { return nil, n.fail() }
func (n *sealedNet) ListenUDP(string, *net.UDPAddr) (transport.UDPConn, error) { return nil, n.fail() }
func (n *sealedNet) ListenTCP(string, *net.TCPAddr) (transport.TCPListener, error) {
	return nil, n.fail()
}
func (n *sealedNet) Dial(string, string) (net.Conn, error) { return nil, n.fail() }
func (n *sealedNet) DialUDP(string, *net.UDPAddr, *net.UDPAddr) (transport.UDPConn, error) {
	return nil, n.fail()
}
func (n *sealedNet) DialTCP(string, *net.TCPAddr, *net.TCPAddr) (transport.TCPConn, error) {
	return nil, n.fail()
}
func (n *sealedNet) ResolveIPAddr(network, address string) (*net.IPAddr, error) {
	if (network == "ip" || network == "ip4") && address == "127.0.0.1" {
		return &net.IPAddr{IP: loop}, nil
	}
	return nil, n.fail()
}
func (n *sealedNet) ResolveUDPAddr(network, address string) (*net.UDPAddr, error) {
	host, p, e := net.SplitHostPort(address)
	port, e2 := strconv.Atoi(p)
	if (network == "udp" || network == "udp4") && e == nil && e2 == nil && host == "127.0.0.1" && port > 0 && port <= 65535 {
		return &net.UDPAddr{IP: loop, Port: port}, nil
	}
	return nil, n.fail()
}
func (n *sealedNet) ResolveTCPAddr(string, string) (*net.TCPAddr, error) { return nil, n.fail() }
func (n *sealedNet) Interfaces() ([]*transport.Interface, error) {
	return []*transport.Interface{n.iface}, nil
}
func (n *sealedNet) InterfaceByIndex(index int) (*transport.Interface, error) {
	if index == n.iface.Index {
		return n.iface, nil
	}
	return nil, n.fail()
}
func (n *sealedNet) InterfaceByName(name string) (*transport.Interface, error) {
	if name == n.iface.Name {
		return n.iface, nil
	}
	return nil, n.fail()
}

type sealedDialer struct{ n *sealedNet }

func (d sealedDialer) Dial(string, string) (net.Conn, error)   { return nil, d.n.fail() }
func (n *sealedNet) CreateDialer(*net.Dialer) transport.Dialer { return sealedDialer{n} }

type sealedListen struct{ n *sealedNet }

func (l sealedListen) Listen(context.Context, string, string) (net.Listener, error) {
	return nil, l.n.fail()
}
func (l sealedListen) ListenPacket(context.Context, string, string) (net.PacketConn, error) {
	return nil, l.n.fail()
}
func (n *sealedNet) CreateListenConfig(*net.ListenConfig) transport.ListenConfig {
	return sealedListen{n}
}

// Exact destination guard for the only two actual UDP sockets. No alternate
// destination, DNS, raw socket, proxy, STUN/TURN server, or external route.
type guardedPacketConn struct {
	net.PacketConn
	peerPort              int
	writes, reads, denied atomic.Uint64
}

func (g *guardedPacketConn) allowed(a net.Addr) bool {
	u, ok := a.(*net.UDPAddr)
	return ok && u.IP.Equal(loop) && u.Port == g.peerPort && u.Zone == ""
}
func (g *guardedPacketConn) WriteTo(b []byte, a net.Addr) (int, error) {
	if !g.allowed(a) {
		g.denied.Add(1)
		return 0, errGuard
	}
	n, e := g.PacketConn.WriteTo(b, a)
	if n > 0 && e == nil {
		g.writes.Add(1)
	}
	return n, e
}
func (g *guardedPacketConn) ReadFrom(b []byte) (int, net.Addr, error) {
	n, a, e := g.PacketConn.ReadFrom(b)
	if e != nil {
		return n, a, e
	}
	if !g.allowed(a) {
		g.denied.Add(1)
		return 0, nil, errGuard
	}
	if n > 0 {
		g.reads.Add(1)
	}
	return n, a, nil
}
func (g *guardedPacketConn) port() int { return g.LocalAddr().(*net.UDPAddr).Port }
func localSocket(t *testing.T) *net.UDPConn {
	t.Helper()
	c, e := net.ListenUDP("udp4", &net.UDPAddr{IP: loop, Port: 0})
	if e != nil {
		t.Fatal("normal loopback UDP unavailable")
	}
	return c
}

func peer(t *testing.T, g *guardedPacketConn, n *sealedNet) (*webrtc.PeerConnection, *ice.UDPMuxDefault) {
	t.Helper()
	mux := ice.NewUDPMuxDefault(ice.UDPMuxParams{UDPConn: g, Net: n})
	se := webrtc.SettingEngine{}
	se.SetNet(n)
	se.SetICEUDPMux(mux)
	se.SetIncludeLoopbackCandidate(true)
	se.SetNetworkTypes([]webrtc.NetworkType{webrtc.NetworkTypeUDP4})
	se.DisableActiveTCP(true)
	se.SetInterfaceFilter(func(name string) bool { return name == "fixture-loopback" })
	se.SetIPFilter(func(ip net.IP) bool { return ip.Equal(loop) })
	se.SetRemoteIPFilter(func(ip net.IP) bool { return ip.Equal(loop) })
	se.SetICEMulticastDNSMode(ice.MulticastDNSModeDisabled)
	api := webrtc.NewAPI(webrtc.WithSettingEngine(se))
	pc, e := api.NewPeerConnection(webrtc.Configuration{ICEServers: []webrtc.ICEServer{}})
	if e != nil {
		_ = mux.Close()
		t.Fatal("peer create failed")
	}
	return pc, mux
}
func validateSDP(s string, port int) error {
	count := 0
	for _, line := range strings.Split(s, "\n") {
		line = strings.TrimSpace(line)
		if !strings.HasPrefix(line, "a=candidate:") {
			continue
		}
		f := strings.Fields(line)
		if len(f) < 8 || !strings.EqualFold(f[2], "udp") || f[4] != "127.0.0.1" || f[5] != strconv.Itoa(port) || f[6] != "typ" || f[7] != "host" {
			return errGuard
		}
		count++
	}
	if count == 0 {
		return errGuard
	}
	return nil
}
func waitGather(t *testing.T, ch <-chan struct{}) {
	t.Helper()
	select {
	case <-ch:
	case <-time.After(5 * time.Second):
		t.Fatal("ICE gathering timeout")
	}
}
func connect(t *testing.T, a, b *webrtc.PeerConnection, pa, pb int) {
	t.Helper()
	offer, e := a.CreateOffer(nil)
	if e != nil {
		t.Fatal("offer failed")
	}
	done := webrtc.GatheringCompletePromise(a)
	if a.SetLocalDescription(offer) != nil {
		t.Fatal("offer local failed")
	}
	waitGather(t, done)
	if validateSDP(a.LocalDescription().SDP, pa) != nil {
		t.Fatal("offer candidate guard")
	}
	if b.SetRemoteDescription(*a.LocalDescription()) != nil {
		t.Fatal("offer remote failed")
	}
	answer, e := b.CreateAnswer(nil)
	if e != nil {
		t.Fatal("answer failed")
	}
	done = webrtc.GatheringCompletePromise(b)
	if b.SetLocalDescription(answer) != nil {
		t.Fatal("answer local failed")
	}
	waitGather(t, done)
	if validateSDP(b.LocalDescription().SDP, pb) != nil {
		t.Fatal("answer candidate guard")
	}
	if a.SetRemoteDescription(*b.LocalDescription()) != nil {
		t.Fatal("answer remote failed")
	}
	until(t, 5*time.Second, func() bool {
		return a.ConnectionState() == webrtc.PeerConnectionStateConnected && b.ConnectionState() == webrtc.PeerConnectionStateConnected
	}, "DTLS/ICE connect")
}
func until(t *testing.T, limit time.Duration, f func() bool, label string) {
	t.Helper()
	deadline := time.Now().Add(limit)
	for time.Now().Before(deadline) {
		if f() {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatalf("timeout: %s", label)
}

type ownedAction struct {
	mu      sync.Mutex
	allowed bool
	track   *webrtc.TrackLocalStaticRTP
	seq     uint16
	ts      uint32
	step    uint32
	payload []byte
	sent    atomic.Uint64
}

func (a *ownedAction) emit(ctx context.Context) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	if e := ctx.Err(); e != nil {
		return e
	}
	if !a.allowed {
		return errRevoked
	}
	a.seq++
	a.ts += a.step
	p := &rtp.Packet{Header: rtp.Header{Version: 2, Marker: true, SequenceNumber: a.seq, Timestamp: a.ts}, Payload: append([]byte(nil), a.payload...)}
	if e := a.track.WriteRTP(p); e != nil {
		return e
	}
	a.sent.Add(1)
	return nil
}
func (a *ownedAction) revoke() { a.mu.Lock(); a.allowed = false; a.mu.Unlock() }

func TestOwnedLoopbackRTP(t *testing.T) {
	// Actual WebRTC/ICE/DTLS/SRTP raw synthetic RTP packets, not decoded media,
	// microphone/camera hardware, external STUN/TURN, or user accounts.
	c1, c2 := localSocket(t), localSocket(t)
	defer c1.Close()
	defer c2.Close()
	g1 := &guardedPacketConn{PacketConn: c1, peerPort: c2.LocalAddr().(*net.UDPAddr).Port}
	g2 := &guardedPacketConn{PacketConn: c2, peerPort: c1.LocalAddr().(*net.UDPAddr).Port}
	n1, n2 := newSealedNet(t, c1), newSealedNet(t, c2)
	if _, e := g1.WriteTo([]byte("never sent"), &net.UDPAddr{IP: net.IPv4(192, 0, 2, 1), Port: 9}); !errors.Is(e, errGuard) || g1.writes.Load() != 0 {
		t.Fatal("nonloopback destination not denied before send")
	}
	if _, e := n1.Dial("udp4", "192.0.2.1:9"); !errors.Is(e, errGuard) {
		t.Fatal("alternate socket not denied")
	}
	if _, e := n1.ResolveUDPAddr("udp4", "example.invalid:9"); !errors.Is(e, errGuard) {
		t.Fatal("DNS not denied")
	}
	if validateSDP("a=candidate:1 1 udp 1 192.0.2.1 9 typ host", 9) == nil {
		t.Fatal("external SDP accepted")
	}
	if validateSDP("a=candidate:1 1 udp 1 127.0.0.1 9 typ relay", 9) == nil {
		t.Fatal("relay SDP accepted")
	}
	if g1.denied.Load() != 1 || n1.denied.Load() != 2 {
		t.Fatal("initial guard counters")
	}
	a, m1 := peer(t, g1, n1)
	b, m2 := peer(t, g2, n2)
	defer m1.Close()
	defer m2.Close()
	defer a.Close()
	defer b.Close()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	audioPayload := []byte("SYNTH_RTP_VOICE")
	videoPayload := []byte("SYNTH_RTP_CAMERA")
	audio, e := webrtc.NewTrackLocalStaticRTP(webrtc.RTPCodecCapability{MimeType: webrtc.MimeTypeOpus}, "voice", "fixture")
	if e != nil {
		t.Fatal("audio track failed")
	}
	video, e := webrtc.NewTrackLocalStaticRTP(webrtc.RTPCodecCapability{MimeType: webrtc.MimeTypeVP8}, "camera", "fixture")
	if e != nil {
		t.Fatal("video track failed")
	}
	as, e := a.AddTrack(audio)
	if e != nil {
		t.Fatal("audio add failed")
	}
	vs, e := a.AddTrack(video)
	if e != nil {
		t.Fatal("video add failed")
	}
	var ar, vr, invalid atomic.Uint64
	var readers sync.WaitGroup
	var rtcp sync.WaitGroup
	for _, s := range []*webrtc.RTPSender{as, vs} {
		rtcp.Add(1)
		go func(sender *webrtc.RTPSender) {
			defer rtcp.Done()
			buf := make([]byte, 1500)
			for {
				if _, _, e := sender.Read(buf); e != nil {
					return
				}
			}
		}(s)
	}
	b.OnTrack(func(track *webrtc.TrackRemote, _ *webrtc.RTPReceiver) {
		readers.Add(1)
		go func() {
			defer readers.Done()
			for {
				p, _, e := track.ReadRTP()
				if e != nil {
					return
				}
				switch track.Kind() {
				case webrtc.RTPCodecTypeAudio:
					if !bytes.Equal(p.Payload, audioPayload) {
						invalid.Add(1)
					} else {
						ar.Add(1)
					}
				case webrtc.RTPCodecTypeVideo:
					if !bytes.Equal(p.Payload, videoPayload) {
						invalid.Add(1)
					} else {
						vr.Add(1)
					}
				default:
					invalid.Add(1)
				}
			}
		}()
	})
	connect(t, a, b, g1.port(), g2.port())
	pair, e := as.Transport().ICETransport().GetSelectedCandidatePair()
	if e != nil || pair == nil || pair.Local.Address != "127.0.0.1" || pair.Remote.Address != "127.0.0.1" || int(pair.Local.Port) != g1.port() || int(pair.Remote.Port) != g2.port() {
		t.Fatal("selected candidate pair not exact loopback")
	}
	voice := &ownedAction{allowed: true, track: audio, step: 960, payload: audioPayload}
	camera := &ownedAction{allowed: true, track: video, step: 3000, payload: videoPayload}
	for i := 0; i < 20; i++ {
		if voice.emit(ctx) != nil || camera.emit(ctx) != nil {
			t.Fatal("synthetic RTP write failed")
		}
		time.Sleep(15 * time.Millisecond)
	}
	until(t, 3*time.Second, func() bool { return ar.Load() >= 10 && vr.Load() >= 10 }, "receiver both actions")
	camera.revoke()
	time.Sleep(200 * time.Millisecond)
	vBefore, aBefore, vSent := vr.Load(), ar.Load(), camera.sent.Load()
	for i := 0; i < 20; i++ {
		if !errors.Is(camera.emit(ctx), errRevoked) {
			t.Fatal("revoked camera emit allowed")
		}
		if voice.emit(ctx) != nil {
			t.Fatal("voice stopped with camera")
		}
		time.Sleep(15 * time.Millisecond)
	}
	until(t, 3*time.Second, func() bool { return ar.Load() >= aBefore+10 }, "voice after camera revoke")
	time.Sleep(150 * time.Millisecond)
	if vr.Load() != vBefore || camera.sent.Load() != vSent {
		t.Fatal("camera counter advanced after revoke/drain")
	}
	if invalid.Load() != 0 {
		t.Fatal("unexpected RTP payload")
	}
	cancel()
	voiceSent := voice.sent.Load()
	if !errors.Is(voice.emit(ctx), context.Canceled) || !errors.Is(camera.emit(ctx), context.Canceled) || voice.sent.Load() != voiceSent || camera.sent.Load() != vSent {
		t.Fatal("cancel did not fence writes")
	}
	if g1.writes.Load() == 0 || g2.writes.Load() == 0 || g1.reads.Load() == 0 || g2.reads.Load() == 0 || g1.denied.Load() != 1 || g2.denied.Load() != 0 || n1.denied.Load() != 2 || n2.denied.Load() != 0 {
		t.Fatal("network guard or actual packet evidence failed")
	}
	fmt.Printf("PION_OWNED_RTP_PASS voice_before=%d voice_after=%d camera_before=%d camera_after=%d camera_sent=%d udp_writes_positive=true external_denied_before_send=true no_alternate_sockets=true cancelled=true\n", aBefore, ar.Load(), vBefore, vr.Load(), vSent)
	_ = a.Close()
	_ = b.Close()
	_ = m1.Close()
	_ = m2.Close()
	done := make(chan struct{})
	go func() { rtcp.Wait(); readers.Wait(); close(done) }()
	select {
	case <-done:
	case <-time.After(3 * time.Second):
		t.Fatal("readers did not terminate")
	}
}
