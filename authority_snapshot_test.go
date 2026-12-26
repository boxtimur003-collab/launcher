package ownedrtp

import (
	"bytes"
	"crypto/ed25519"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"testing"

	"github.com/pion/rtp"
	"github.com/pion/webrtc/v4"
)

// Dormant fixture only. No listener/worker/RTC peer creation, no production
// key, account records or route. Uses prior exact ownedRelay gate and unbound
// local tracks, so counters are attempted accepted writes, not received RTP.
const snapshotAudience = "timor-pion-owned-relay-fixture"
const snapshotMaxMS int64 = 10000

var uidRE = regexp.MustCompile(`^[A-Za-z0-9_-]{1,128}$`)
var epochRE = regexp.MustCompile(`^[a-f0-9]{32}$`)
var errAuthority = errors.New("signed capability unavailable")

type signedReceipt struct {
	V                 int    `json:"v"`
	Audience          string `json:"audience"`
	RoomID            string `json:"roomId"`
	SubjectUID        string `json:"subjectUid"`
	SessionGeneration string `json:"sessionGeneration"`
	Action            string `json:"action"`
	Kind              string `json:"kind"`
	TrackID           string `json:"trackId"`
	PolicyRevision    int64  `json:"policyRevision"`
	ActionGeneration  string `json:"actionGeneration"`
	Mode              string `json:"mode"`
	PolicyAllowed     bool   `json:"policyAllowed"`
	IssuedAt          int64  `json:"issuedAt"`
	ExpiresAt         int64  `json:"expiresAt"`
	Signature         string `json:"signature"`
}

func (s signedReceipt) signingBytes() []byte {
	allowed := "0"
	if s.PolicyAllowed {
		allowed = "1"
	}
	return []byte(strings.Join([]string{strconv.Itoa(s.V), s.Audience, s.RoomID, s.SubjectUID, s.SessionGeneration, s.Action, s.Kind, s.TrackID, strconv.FormatInt(s.PolicyRevision, 10), s.ActionGeneration, s.Mode, allowed, strconv.FormatInt(s.IssuedAt, 10), strconv.FormatInt(s.ExpiresAt, 10)}, "\n"))
}
func actionKind(action string) string {
	switch action {
	case "voice":
		return "audio"
	case "camera", "screen":
		return "video"
	}
	return ""
}
func validUID(v string) bool {
	return uidRE.MatchString(v) && v != "timor-worker-v1" && !(strings.HasPrefix(v, "__") && strings.HasSuffix(v, "__"))
}
func validReceipt(s signedReceipt, key ed25519.PublicKey, room, subject string, now int64) bool {
	if len(key) != ed25519.PublicKeySize || s.V != 1 || s.Audience != snapshotAudience || s.RoomID != room || s.SubjectUID != subject || !validUID(subject) || !uidRE.MatchString(room) || s.PolicyRevision <= 0 || s.PolicyRevision >= 9007199254740991 || !epochRE.MatchString(s.ActionGeneration) || actionKind(s.Action) == "" || s.Kind != actionKind(s.Action) || s.TrackID != s.Action || s.IssuedAt <= 0 || s.IssuedAt > now || s.ExpiresAt <= now || s.ExpiresAt-s.IssuedAt > snapshotMaxMS {
		return false
	}
	if s.Mode == "fence" {
		if s.SessionGeneration != "-" {
			return false
		}
	} else if s.Mode == "allow" {
		if !s.PolicyAllowed || !epochRE.MatchString(s.SessionGeneration) {
			return false
		}
	} else {
		return false
	}
	sig, e := base64.RawURLEncoding.DecodeString(s.Signature)
	return e == nil && len(sig) == ed25519.SignatureSize && ed25519.Verify(key, s.signingBytes(), sig)
}

type authorityLane struct {
	fenceRevision, allowRevision, lastIssued, expires int64
	generation                                        string
	policyAllowed, active                             bool
	session                                           string
}
type authorityBinding struct {
	relay                     relayBinding
	session, generation, kind string
}
type snapshotGate struct {
	mu                     sync.Mutex
	key                    ed25519.PublicKey
	room, subject, session string
	lastNow                int64
	stopped                bool
	lanes                  map[string]*authorityLane
	relay                  *ownedRelay
}

func newSnapshotGate(key ed25519.PublicKey, room, subject, session string, relay *ownedRelay) *snapshotGate {
	// New controlled plane default deny, never inherits ordinary P2P state.
	relay.mu.Lock()
	for _, l := range relay.lanes {
		l.allowed = false
		l.bound = false
		l.epoch++
	}
	relay.mu.Unlock()
	return &snapshotGate{key: append(ed25519.PublicKey(nil), key...), room: room, subject: subject, session: session, relay: relay, lanes: map[string]*authorityLane{"voice": {}, "camera": {}, "screen": {}}}
}
func (g *snapshotGate) timeOK(now int64) bool {
	if now <= 0 || now < g.lastNow {
		return false
	}
	g.lastNow = now
	return true
}
func (g *snapshotGate) fenceLane(which string) {
	l := g.lanes[which]
	l.active = false
	l.expires = 0
	l.session = ""
	g.relay.mu.Lock()
	if p := g.relay.lanes[which]; p != nil {
		p.allowed = false
		p.bound = false
		p.epoch++
	}
	g.relay.mu.Unlock()
}
func (g *snapshotGate) apply(s signedReceipt, now int64) error {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.stopped || !g.timeOK(now) || !validReceipt(s, g.key, g.room, g.subject, now) {
		return errAuthority
	}
	l := g.lanes[s.Action]
	if l == nil {
		return errAuthority
	}
	if s.Mode == "fence" {
		// A stale/duplicate fence cannot overwrite a newer accepted allow/fence.
		if s.PolicyRevision <= l.fenceRevision || s.PolicyRevision <= l.allowRevision {
			return errAuthority
		}
		g.fenceLane(s.Action)
		l.fenceRevision = s.PolicyRevision
		l.generation = s.ActionGeneration
		l.policyAllowed = s.PolicyAllowed
		l.lastIssued = s.IssuedAt
		return nil
	}
	// An allow must match a previously verified fence generation. The global
	// policy revision may advance for another action: preserve independent lanes.
	if l.fenceRevision == 0 || !l.policyAllowed || s.ActionGeneration != l.generation || s.PolicyRevision < l.fenceRevision || s.PolicyRevision < l.allowRevision || s.IssuedAt <= l.lastIssued || s.SessionGeneration != g.session {
		return errAuthority
	}
	if !l.active || l.session != g.session || l.expires <= now {
		g.fenceLane(s.Action)
		g.relay.mu.Lock()
		p := g.relay.lanes[s.Action]
		if p == nil {
			g.relay.mu.Unlock()
			return errAuthority
		}
		p.allowed = true
		p.bound = false
		g.relay.mu.Unlock()
	}
	l.active = true
	l.session = g.session
	l.allowRevision = s.PolicyRevision
	l.lastIssued = s.IssuedAt
	l.expires = s.ExpiresAt
	return nil
}
func (g *snapshotGate) active(which string, now int64) bool {
	l := g.lanes[which]
	if g.stopped || !g.timeOK(now) || l == nil || !l.active || !l.policyAllowed || l.session != g.session {
		return false
	}
	if l.expires <= now {
		g.fenceLane(which)
		return false
	}
	return true
}
func (g *snapshotGate) bind(actor, session, trackID, kind string, now int64) (authorityBinding, error) {
	g.mu.Lock()
	defer g.mu.Unlock()
	if actor != g.subject || session != g.session || actionKind(trackID) != kind || !g.active(trackID, now) {
		return authorityBinding{}, errAuthority
	}
	l := g.lanes[trackID]
	g.relay.mu.Lock()
	defer g.relay.mu.Unlock()
	p := g.relay.lanes[trackID]
	if p == nil || !p.allowed || p.bound {
		return authorityBinding{}, errAuthority
	}
	p.bound = true
	return authorityBinding{relay: relayBinding{actor: actor, action: trackID, trackID: trackID, epoch: p.epoch}, session: session, generation: l.generation, kind: kind}, nil
}
func (g *snapshotGate) forward(b authorityBinding, p *rtp.Packet, now int64) error {
	g.mu.Lock()
	defer g.mu.Unlock()
	l := g.lanes[b.relay.action]
	if b.relay.actor != g.subject || b.session != g.session || l == nil || b.generation != l.generation || b.kind != actionKind(b.relay.action) || !g.active(b.relay.action, now) {
		return errAuthority
	}
	return g.relay.forward(b.relay, p)
}

// Trusted connection/session ownership event, not a public caller API. Old
// bindings close on switch; new self proof must provide a fresh signed allow.
func (g *snapshotGate) switchSession(subject, session string, now int64) error {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.stopped || !g.timeOK(now) || subject != g.subject || !epochRE.MatchString(session) || session == g.session {
		return errAuthority
	}
	for which := range g.lanes {
		g.fenceLane(which)
	}
	g.session = session
	return nil
}
func (g *snapshotGate) stop() { g.mu.Lock(); defer g.mu.Unlock(); g.stopped = true; g.relay.stop() }

type snapshotFixture struct {
	PublicKeyDer string                   `json:"publicKeyDer"`
	SubjectUID   string                   `json:"subjectUid"`
	RoomID       string                   `json:"roomId"`
	OldSession   string                   `json:"oldSession"`
	NewSession   string                   `json:"newSession"`
	Now          int64                    `json:"now"`
	Receipts     map[string]signedReceipt `json:"receipts"`
}

func loadSnapshotFixture(t *testing.T) (snapshotFixture, ed25519.PublicKey) {
	t.Helper()
	b, e := os.ReadFile("qa/generated-receipts.json")
	if e != nil {
		t.Fatal("generate signed fixture via Node first")
	}
	var f snapshotFixture
	d := json.NewDecoder(bytes.NewReader(b))
	d.DisallowUnknownFields()
	if d.Decode(&f) != nil || len(f.Receipts) != 14 {
		t.Fatal("fixture malformed")
	}
	der, e := base64.StdEncoding.DecodeString(f.PublicKeyDer)
	if e != nil {
		t.Fatal("public key malformed")
	}
	k, e := x509.ParsePKIXPublicKey(der)
	if e != nil {
		t.Fatal("public key parse")
	}
	pub, ok := k.(ed25519.PublicKey)
	if !ok {
		t.Fatal("wrong key type")
	}
	return f, pub
}
func fixtureRelay(t *testing.T, subject string) *ownedRelay {
	t.Helper()
	r := &ownedRelay{actor: subject, lanes: map[string]*relayLane{}}
	for _, a := range []string{"voice", "camera", "screen"} {
		mime := webrtc.MimeTypeVP8
		if a == "voice" {
			mime = webrtc.MimeTypeOpus
		}
		tr, e := webrtc.NewTrackLocalStaticRTP(webrtc.RTPCodecCapability{MimeType: mime}, a, "unbound-fixture")
		if e != nil {
			t.Fatal("local unbound track create")
		}
		r.lanes[a] = &relayLane{allowed: false, epoch: 1, track: tr, payload: []byte("SYNTH_" + a)}
	}
	return r
}
func packet(which string) *rtp.Packet {
	return &rtp.Packet{Header: rtp.Header{Version: 2, SequenceNumber: 1, Timestamp: 1}, Payload: []byte("SYNTH_" + which)}
}
func TestSignedAuthoritySnapshotGate(t *testing.T) {
	f, pub := loadSnapshotFixture(t)
	r := fixtureRelay(t, f.SubjectUID)
	g := newSnapshotGate(pub, f.RoomID, f.SubjectUID, f.OldSession, r)
	now := f.Now
	mustApply := func(name string) {
		t.Helper()
		if g.apply(f.Receipts[name], now) != nil {
			t.Fatalf("receipt rejected: %s", name)
		}
	}
	mustDeny := func(s signedReceipt) {
		t.Helper()
		if !errors.Is(g.apply(s, now), errAuthority) {
			t.Fatal("stale/tampered/unknown receipt accepted")
		}
	}
	// These are genuinely signed by the same fixture key, not altered bytes.
	for _, name := range []string{"foreignRoomAllow", "foreignSubjectFence", "foreignSubjectAllow"} {
		foreign := f.Receipts[name]
		sig, e := base64.RawURLEncoding.DecodeString(foreign.Signature)
		if e != nil || !ed25519.Verify(pub, foreign.signingBytes(), sig) {
			t.Fatal("foreign receipt not genuinely signed")
		}
		mustDeny(foreign)
	}
	mustDeny(f.Receipts["voiceAllow"])
	if _, e := g.bind(f.SubjectUID, f.OldSession, "voice", "audio", now); !errors.Is(e, errAuthority) {
		t.Fatal("unknown authority allowed binding")
	}
	for _, a := range []string{"voice", "camera", "screen"} {
		mustApply(a + "Fence")
		mustApply(a + "Allow")
	}
	binds := map[string]authorityBinding{}
	for _, a := range []string{"voice", "camera", "screen"} {
		b, e := g.bind(f.SubjectUID, f.OldSession, a, actionKind(a), now)
		if e != nil {
			t.Fatal("signed owned binding denied")
		}
		binds[a] = b
		if g.forward(b, packet(a), now) != nil {
			t.Fatal("accepted local track write denied")
		}
	}
	for _, change := range []func(*signedReceipt){func(s *signedReceipt) { s.SubjectUID = "fixture-other" }, func(s *signedReceipt) { s.RoomID = "fixture-other-room" }, func(s *signedReceipt) { s.SessionGeneration = f.NewSession }, func(s *signedReceipt) { s.Action = "voice" }, func(s *signedReceipt) { s.Kind = "audio" }, func(s *signedReceipt) { s.TrackID = "screen" }, func(s *signedReceipt) { s.PolicyRevision++ }, func(s *signedReceipt) { s.ExpiresAt += 99999 }, func(s *signedReceipt) { s.Signature = "invalid" }} {
		bad := f.Receipts["cameraFresh"]
		change(&bad)
		mustDeny(bad)
	}
	if _, e := g.bind("fixture-other", f.OldSession, "voice", "audio", now); !errors.Is(e, errAuthority) {
		t.Fatal("wrong actor bound")
	}
	if _, e := g.bind(f.SubjectUID, f.OldSession, "screen", "audio", now); !errors.Is(e, errAuthority) {
		t.Fatal("wrong kind bound")
	}
	mustApply("cameraRevoke")
	if !errors.Is(g.forward(binds["camera"], packet("camera"), now), errAuthority) {
		t.Fatal("camera after signed revoke")
	}
	for _, a := range []string{"voice", "screen"} {
		if g.forward(binds[a], packet(a), now) != nil {
			t.Fatalf("unrelated action denied: %s", a)
		}
	}
	mustDeny(f.Receipts["cameraFence"])
	mustDeny(f.Receipts["cameraAllow"])
	mustDeny(f.Receipts["cameraRevoke"])
	// Unrelated global revision advance does not revoke existing voice action.
	mustApply("voiceRenew")
	mustDeny(f.Receipts["voiceAllow"])
	if g.forward(binds["voice"], packet("voice"), now) != nil {
		t.Fatal("same epoch renewal broke active voice binding")
	}
	mustApply("cameraRegrant")
	mustApply("cameraFresh")
	mustDeny(f.Receipts["cameraRevoke"])
	if !errors.Is(g.forward(binds["camera"], packet("camera"), now), errAuthority) {
		t.Fatal("old camera binding resurrected")
	}
	fresh, e := g.bind(f.SubjectUID, f.OldSession, "camera", "video", now)
	if e != nil || g.forward(fresh, packet("camera"), now) != nil {
		t.Fatal("fresh camera denied")
	}
	if g.switchSession(f.SubjectUID, f.NewSession, now) != nil {
		t.Fatal("trusted session switch denied")
	}
	if !errors.Is(g.forward(binds["voice"], packet("voice"), now), errAuthority) {
		t.Fatal("old session forwarded")
	}
	mustDeny(f.Receipts["voiceRenew"])
	mustApply("voiceNewSession")
	newVoice, e := g.bind(f.SubjectUID, f.NewSession, "voice", "audio", now)
	if e != nil || g.forward(newVoice, packet("voice"), now) != nil {
		t.Fatal("fresh signed session denied")
	}
	g.stop()
	if !errors.Is(g.forward(newVoice, packet("voice"), now), errAuthority) {
		t.Fatal("STOP did not fence")
	}
	mustDeny(f.Receipts["voiceNewSession"])
	r.mu.Lock()
	voice, camera, screen := r.lanes["voice"].forwarded, r.lanes["camera"].forwarded, r.lanes["screen"].forwarded
	r.mu.Unlock()
	if voice != 4 || camera != 2 || screen != 2 {
		t.Fatalf("unexpected attempted write counters %d/%d/%d", voice, camera, screen)
	}
	fmt.Printf("PION_SIGNED_AUTHORITY_FIXTURE_PASS attempted_voice=%d attempted_camera=%d attempted_screen=%d old_fence_replay_denied=true signed_identity_denied=true unrelated_epoch_preserved=true session_switch_denied=true stop=true received_media=false\n", voice, camera, screen)
}
func TestSignedAuthorityExpiryAndRollback(t *testing.T) {
	f, pub := loadSnapshotFixture(t)
	r := fixtureRelay(t, f.SubjectUID)
	g := newSnapshotGate(pub, f.RoomID, f.SubjectUID, f.OldSession, r)
	now := f.Now
	if g.apply(f.Receipts["voiceFence"], now) != nil || g.apply(f.Receipts["voiceAllow"], now) != nil {
		t.Fatal("initial signed receipt rejected")
	}
	b, e := g.bind(f.SubjectUID, f.OldSession, "voice", "audio", now)
	if e != nil {
		t.Fatal("bind denied")
	}
	if !errors.Is(g.forward(b, packet("voice"), now-1), errAuthority) {
		t.Fatal("clock rollback accepted")
	}
	expires := f.Receipts["voiceAllow"].ExpiresAt
	if !errors.Is(g.forward(b, packet("voice"), expires), errAuthority) {
		t.Fatal("expired binding wrote")
	}
	if !errors.Is(g.apply(f.Receipts["voiceAllow"], expires), errAuthority) {
		t.Fatal("expired receipt accepted")
	}
	if !errors.Is(g.forward(b, packet("voice"), now), errAuthority) {
		t.Fatal("clock rollback resurrected expired lease")
	}
	r.mu.Lock()
	count := r.lanes["voice"].forwarded
	r.mu.Unlock()
	if count != 0 {
		t.Fatal("expired/rollback attempted local write")
	}
	fmt.Println("PION_SIGNED_AUTHORITY_EXPIRY_PASS received_media=false")
}
