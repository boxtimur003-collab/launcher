package ownedrtp

import (
	"crypto/ed25519"
	"encoding/base64"
	"errors"
	"github.com/pion/rtp"
	"regexp"
	"strconv"
	"strings"
	"sync"
)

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

// Fixture-only interface: injected server-owned relay must serialize writes and
// fence synchronously. No constructor accepts a socket, browser or user token.
type ownedTrackDriver interface {
	Bind(action, kind string) error
	Write(action string, packet *rtp.Packet) error
	Fence(action string)
	Stop()
}

const productionEnabled = false

func newProductionController() error { return errAuthority }

const maxParticipants = 10
const maxTracks = 30
const maxRooms = 1

type lane struct {
	fenceRev, allowRev, issued, expires int64
	gen                                 string
	allowed, active, bound              bool
	epoch                               uint64
}
type participant struct {
	session string
	driver  ownedTrackDriver
	lanes   map[string]*lane
	retired map[string]bool
}
type trackBinding struct {
	uid, session, action, kind, generation string
	epoch                                  uint64
}
type controller struct {
	mu      sync.Mutex
	room    string
	key     ed25519.PublicKey
	now     int64
	stopped bool
	peers   map[string]*participant
	seen    map[string]bool
}

func newFixtureController(room string, key ed25519.PublicKey) (*controller, error) {
	if !uidRE.MatchString(room) || len(key) != ed25519.PublicKeySize {
		return nil, errAuthority
	}
	return &controller{room: room, key: append(ed25519.PublicKey(nil), key...), peers: map[string]*participant{}, seen: map[string]bool{}}, nil
}
func (c *controller) fence(p *participant, action string) {
	l := p.lanes[action]
	l.active = false
	l.bound = false
	l.expires = 0
	l.epoch++
	p.driver.Fence(action)
}
func (c *controller) stopLocked() {
	if c.stopped {
		return
	}
	c.stopped = true
	for _, p := range c.peers {
		for action := range p.lanes {
			c.fence(p, action)
		}
		p.driver.Stop()
	}
	clear(c.peers)
	clear(c.seen)
	clear(c.key)
}

// Every entry checks monotonic time and expiry; an injected trusted scheduler
// must additionally call tick. No background task or wall-clock claims here.
func (c *controller) advance(now int64) bool {
	if c.stopped {
		return false
	}
	if now <= 0 || now < c.now {
		c.stopLocked()
		return false
	}
	c.now = now
	for _, p := range c.peers {
		for action, l := range p.lanes {
			if l.active && l.expires <= now {
				c.fence(p, action)
			}
		}
	}
	return true
}
func (c *controller) tick(now int64) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	if !c.advance(now) {
		return errAuthority
	}
	return nil
}

// add accepts only server-injected session/driver; no public caller adapter.
// A removed identity cannot rejoin the lifetime of this controller, bounding
// replay tombstones and total allocations, even after participant cleanup.
func (c *controller) add(uid, session string, d ownedTrackDriver, now int64) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	if !c.advance(now) || !validUID(uid) || !epochRE.MatchString(session) || d == nil || c.seen[uid] || len(c.seen) >= maxParticipants {
		return errAuthority
	}
	p := &participant{session: session, driver: d, lanes: map[string]*lane{"voice": {}, "camera": {}, "screen": {}}, retired: map[string]bool{session: true}}
	for a := range p.lanes {
		c.fence(p, a)
	}
	c.seen[uid] = true
	c.peers[uid] = p
	return nil
}
func (c *controller) remove(uid, session string, now int64) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	p := c.peers[uid]
	if !c.advance(now) || p == nil || p.session != session {
		return errAuthority
	}
	for a := range p.lanes {
		c.fence(p, a)
	}
	p.driver.Stop()
	delete(c.peers, uid)
	return nil
}
func (c *controller) switchSession(uid, old, next string, now int64) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	p := c.peers[uid]
	if !c.advance(now) || p == nil || p.session != old || !epochRE.MatchString(next) || p.retired[next] || len(p.retired) >= 16 {
		return errAuthority
	}
	for a := range p.lanes {
		c.fence(p, a)
	}
	p.session = next
	p.retired[next] = true
	return nil
}
func (c *controller) apply(s signedReceipt, now int64) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	p := c.peers[s.SubjectUID]
	if !c.advance(now) || p == nil || !validReceipt(s, c.key, c.room, s.SubjectUID, now) {
		return errAuthority
	}
	l := p.lanes[s.Action]
	if s.Mode == "fence" {
		if s.PolicyRevision <= l.fenceRev || s.PolicyRevision <= l.allowRev {
			return errAuthority
		}
		c.fence(p, s.Action)
		l.fenceRev = s.PolicyRevision
		l.gen = s.ActionGeneration
		l.allowed = s.PolicyAllowed
		l.issued = s.IssuedAt
		return nil
	}
	if l.fenceRev == 0 || !l.allowed || s.ActionGeneration != l.gen || s.PolicyRevision < l.fenceRev || s.PolicyRevision < l.allowRev || s.IssuedAt <= l.issued || s.SessionGeneration != p.session {
		return errAuthority
	}
	l.active = true
	l.allowRev = s.PolicyRevision
	l.issued = s.IssuedAt
	l.expires = s.ExpiresAt
	return nil
}
func (c *controller) bind(uid, session, action, kind string, now int64) (trackBinding, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	p := c.peers[uid]
	if !c.advance(now) || p == nil || p.session != session || actionKind(action) != kind {
		return trackBinding{}, errAuthority
	}
	l := p.lanes[action]
	if l == nil || !l.active || l.bound {
		return trackBinding{}, errAuthority
	}
	if err := p.driver.Bind(action, kind); err != nil {
		c.fence(p, action)
		return trackBinding{}, errAuthority
	}
	l.bound = true
	return trackBinding{uid, session, action, kind, l.gen, l.epoch}, nil
}
func (c *controller) forward(b trackBinding, packet *rtp.Packet, now int64) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	p := c.peers[b.uid]
	if !c.advance(now) || p == nil || p.session != b.session || actionKind(b.action) != b.kind || packet == nil || len(packet.Payload) == 0 || len(packet.Payload) > 1500 {
		return errAuthority
	}
	l := p.lanes[b.action]
	if l == nil || !l.active || !l.bound || l.gen != b.generation || l.epoch != b.epoch {
		return errAuthority
	}
	if err := p.driver.Write(b.action, packet); err != nil {
		c.fence(p, b.action)
		return errAuthority
	}
	return nil
}
func (c *controller) stop() { c.mu.Lock(); defer c.mu.Unlock(); c.stopLocked() }
