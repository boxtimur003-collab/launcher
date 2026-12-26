package ownedrtp

import (
	"crypto/ed25519"
	"github.com/pion/rtp"
)

// Fixture bridge only. No production constructor, network, credentials or
// authentication adapter. Bind still requires already-owned driver provenance.
type FixtureReceipt = signedReceipt
type FixtureBinding struct{ binding trackBinding }
type FixtureDriver interface {
	Bind(string, string) error
	Write(string, *rtp.Packet) error
	Fence(string)
	Stop()
}
type FixtureController struct{ c *controller }

func NewFixtureController(room string, key ed25519.PublicKey) (*FixtureController, error) {
	c, e := newFixtureController(room, key)
	if e != nil {
		return nil, e
	}
	return &FixtureController{c: c}, nil
}
func (f *FixtureController) Add(uid, session string, d FixtureDriver, now int64) error {
	return f.c.add(uid, session, d, now)
}
func (f *FixtureController) Apply(s FixtureReceipt, now int64) error { return f.c.apply(s, now) }
func (f *FixtureController) Bind(uid, session, action, kind string, now int64) (FixtureBinding, error) {
	b, e := f.c.bind(uid, session, action, kind, now)
	return FixtureBinding{b}, e
}
func (f *FixtureController) Forward(b FixtureBinding, p *rtp.Packet, now int64) error {
	return f.c.forward(b.binding, p, now)
}
func (f *FixtureController) SwitchSession(uid, old, next string, now int64) error {
	return f.c.switchSession(uid, old, next, now)
}
func (f *FixtureController) Tick(now int64) error { return f.c.tick(now) }
func (f *FixtureController) Stop()                { f.c.stop() }

// IsFixtureDenied exposes only the generic denial classification.
func IsFixtureDenied(e error) bool { return e == errAuthority }
