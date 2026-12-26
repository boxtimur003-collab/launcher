package ownedrtp

import (
	"crypto/ed25519"
	"encoding/base64"
	"errors"
	"fmt"
	"github.com/pion/rtp"
	"strings"
	"testing"
)

type fakeDriver struct {
	active map[string]bool
	writes map[string]int
	stops  int
	fail   bool
}

func (d *fakeDriver) Bind(a, k string) error { d.active[a] = true; return nil }
func (d *fakeDriver) Write(a string, p *rtp.Packet) error {
	if !d.active[a] || d.fail {
		return errors.New("closed")
	}
	d.writes[a]++
	return nil
}
func (d *fakeDriver) Fence(a string) { d.active[a] = false }
func (d *fakeDriver) Stop()          { d.stops++ }
func driver() *fakeDriver            { return &fakeDriver{active: map[string]bool{}, writes: map[string]int{}} }
func TestControllerLifecycle(t *testing.T) {
	pub, priv, _ := ed25519.GenerateKey(nil)
	c, e := newFixtureController("room", pub)
	if e != nil {
		t.Fatal(e)
	}
	d := driver()
	session := strings.Repeat("a", 32)
	next := strings.Repeat("b", 32)
	gen := strings.Repeat("c", 32)
	if c.add("peer", session, d, 1) != nil {
		t.Fatal("add")
	}
	packet := &rtp.Packet{Payload: []byte("synthetic")}
	receipt := func(action, mode string, rev, issued int64, allow bool, epoch, sess string) signedReceipt {
		r := signedReceipt{V: 1, Audience: snapshotAudience, RoomID: "room", SubjectUID: "peer", SessionGeneration: sess, Action: action, Kind: actionKind(action), TrackID: action, PolicyRevision: rev, ActionGeneration: epoch, Mode: mode, PolicyAllowed: allow, IssuedAt: issued, ExpiresAt: issued + 100}
		r.Signature = base64.RawURLEncoding.EncodeToString(ed25519.Sign(priv, r.signingBytes()))
		return r
	}
	apply := func(r signedReceipt, n int64) {
		t.Helper()
		if c.apply(r, n) != nil {
			t.Fatal("apply", r.Action, r.Mode)
		}
	}
	for _, a := range []string{"voice", "camera", "screen"} {
		apply(receipt(a, "fence", 1, 2, true, gen, "-"), 2)
	}
	for _, a := range []string{"voice", "camera", "screen"} {
		apply(receipt(a, "allow", 1, 3, true, gen, session), 3)
	}
	v, _ := c.bind("peer", session, "voice", "audio", 4)
	cam, _ := c.bind("peer", session, "camera", "video", 4)
	screen, _ := c.bind("peer", session, "screen", "video", 4)
	for _, b := range []trackBinding{v, cam, screen} {
		if c.forward(b, packet, 4) != nil {
			t.Fatal("initial write")
		}
	}
	apply(receipt("camera", "fence", 2, 5, false, strings.Repeat("d", 32), "-"), 5)
	if c.forward(cam, packet, 6) == nil || c.forward(v, packet, 6) != nil || c.forward(screen, packet, 6) != nil {
		t.Fatal("isolated revoke")
	}
	if c.apply(receipt("camera", "allow", 1, 7, true, gen, session), 7) == nil {
		t.Fatal("replay")
	}
	if c.switchSession("peer", session, next, 8) != nil || c.forward(v, packet, 9) == nil || c.switchSession("peer", next, session, 9) == nil {
		t.Fatal("session fencing")
	}
	apply(receipt("voice", "allow", 1, 10, true, gen, next), 10)
	v2, e := c.bind("peer", next, "voice", "audio", 10)
	if e != nil || c.forward(v2, packet, 10) != nil || c.forward(v, packet, 10) == nil {
		t.Fatal("new session")
	}
	if c.tick(110) != nil || c.forward(v2, packet, 110) == nil || d.active["voice"] {
		t.Fatal("expiry")
	}
	c.stop()
	c.stop()
	if d.stops != 1 || c.add("other", session, driver(), 111) == nil || len(c.peers) != 0 {
		t.Fatal("stop")
	}

}

func TestControllerBoundsAndRollback(t *testing.T) {
	pub, _, _ := ed25519.GenerateKey(nil)
	c, _ := newFixtureController("room", pub)
	sess := strings.Repeat("a", 32)
	for i := 0; i < maxParticipants; i++ {
		if c.add(fmt.Sprintf("peer%d", i), sess, driver(), 1) != nil {
			t.Fatal("bound")
		}
	}
	if c.add("overflow", sess, driver(), 1) == nil || c.remove("peer0", sess, 2) != nil || c.add("peer0", sess, driver(), 2) == nil || c.add("overflow", sess, driver(), 2) == nil {
		t.Fatal("tombstone")
	}
	if c.tick(1) == nil || !c.stopped || len(c.peers) != 0 {
		t.Fatal("rollback")
	}
	if productionEnabled || newProductionController() == nil {
		t.Fatal("production enabled")
	}
}
func TestControllerDriverFailure(t *testing.T) {
	pub, priv, _ := ed25519.GenerateKey(nil)
	c, _ := newFixtureController("room", pub)
	d := driver()
	sess := strings.Repeat("a", 32)
	gen := strings.Repeat("b", 32)
	if c.add("peer", sess, d, 1) != nil {
		t.Fatal("add")
	}
	makeReceipt := func(mode string, at int64) signedReceipt {
		r := signedReceipt{V: 1, Audience: snapshotAudience, RoomID: "room", SubjectUID: "peer", SessionGeneration: sess, Action: "voice", Kind: "audio", TrackID: "voice", PolicyRevision: 1, ActionGeneration: gen, Mode: mode, PolicyAllowed: true, IssuedAt: at, ExpiresAt: at + 10}
		if mode == "fence" {
			r.SessionGeneration = "-"
		}
		r.Signature = base64.RawURLEncoding.EncodeToString(ed25519.Sign(priv, r.signingBytes()))
		return r
	}
	if c.apply(makeReceipt("fence", 2), 2) != nil || c.apply(makeReceipt("allow", 3), 3) != nil {
		t.Fatal("allow")
	}
	b, e := c.bind("peer", sess, "voice", "audio", 4)
	if e != nil {
		t.Fatal(e)
	}
	d.fail = true
	p := &rtp.Packet{Payload: []byte("x")}
	if c.forward(b, p, 4) == nil || d.active["voice"] || c.forward(b, p, 4) == nil {
		t.Fatal("write failure not fenced")
	}
	d.fail = false
	if _, e = c.bind("peer", sess, "voice", "audio", 5); e == nil {
		t.Fatal("bind without fresh authority")
	}
	if c.apply(makeReceipt("allow", 6), 6) != nil {
		t.Fatal("renew")
	}
	b2, e := c.bind("peer", sess, "voice", "audio", 6)
	if e != nil || c.forward(b2, p, 6) != nil || c.forward(b, p, 6) == nil {
		t.Fatal("stale binding")
	}
	c.stop()
}
