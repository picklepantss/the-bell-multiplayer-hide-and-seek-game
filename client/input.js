// Keyboard and mouse, gamepad, or two thumbs. All of them end up as one small wish.
export class Input {
  constructor(el, ui) {
    this.keys = new Set(); this.yaw = Math.PI; this.pitch = .24; this.sens = 1; this.crouchT = false; this.tagN = 0; this.callN = 0; this.enabled = false; this.stick = null; this.lookT = null; this.touch = matchMedia('(pointer: coarse)').matches; this.actB = false; this.el = el; this.ui = ui; this.padWas = {}; this.pad = null;
    addEventListener('keydown', e => { if (!this.enabled || e.target.matches?.('input')) return; if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault(); if (e.repeat) return; this.keys.add(e.code); this.setTouch(false); if (e.code === 'KeyC') this.crouchT = !this.crouchT; if (e.code === 'Space') this.press(); if (e.code === 'KeyQ') this.callN++; });
    addEventListener('keyup', e => this.keys.delete(e.code)); addEventListener('blur', () => { this.keys.clear(); this.actB = false; this.stick = this.lookT = null; });
    el.addEventListener('mousedown', e => { if (!this.enabled || this.touch) return; if (document.pointerLockElement !== el) { this.drag = true; try { el.requestPointerLock?.()?.catch?.(() => {}); } catch { } if (!this.lockedOnce) { this.lockedOnce = true; return; } } if (e.button === 0) this.press(); });
    addEventListener('mouseup', () => { this.drag = false; }); addEventListener('mousemove', e => { if (this.enabled && !this.touch && (document.pointerLockElement === el || this.drag)) this.turn(e.movementX * .0024, e.movementY * .0020); });
    const R = 58; el.addEventListener('touchstart', e => { this.setTouch(true); if (!this.enabled) return; e.preventDefault(); for (const t of e.changedTouches) { if (t.clientX < innerWidth * .45 && !this.stick) { this.stick = { id: t.identifier, x: t.clientX, y: t.clientY, dx: 0, dy: 0 }; this.ui.stick(this.stick, R); } else if (!this.lookT) this.lookT = { id: t.identifier, x: t.clientX, y: t.clientY }; } }, { passive: false });
    addEventListener('touchmove', e => { for (const t of e.changedTouches) { if (this.stick?.id === t.identifier) { let dx = (t.clientX - this.stick.x) / R, dy = (t.clientY - this.stick.y) / R; const m = Math.hypot(dx, dy); if (m > 1.25) { this.stick.x += dx / m * (m - 1.25) * R; this.stick.y += dy / m * (m - 1.25) * R; } if (m > 1) { dx /= m; dy /= m; } this.stick.dx = dx; this.stick.dy = dy; this.ui.stick(this.stick, R); } else if (this.lookT?.id === t.identifier) { this.turn((t.clientX - this.lookT.x) * .0062, (t.clientY - this.lookT.y) * .0046); this.lookT.x = t.clientX; this.lookT.y = t.clientY; } } }, { passive: true });
    const end = e => { for (const t of e.changedTouches) { if (this.stick?.id === t.identifier) { this.stick = null; this.ui.stick(null); } if (this.lookT?.id === t.identifier) this.lookT = null; } }; addEventListener('touchend', end); addEventListener('touchcancel', end);
  }
  setTouch(v) { if (this.touch !== v) { this.touch = v; } document.body.classList.toggle('touch', v); }
  turn(a, b) { this.yaw -= a * this.sens; this.pitch = Math.max(-.32, Math.min(.62, this.pitch + b * this.sens)); }
  press() { this.tagN++; }
  release() { this.crouchT = false; this.keys.clear(); this.actB = false; }
  read(dt) {
    const k = this.keys, o = { f: 0, s: 0, run: false, crouch: this.crouchT, act: this.actB }; if (!this.enabled) return o;
    o.f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0); o.s = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0); if (k.has('ArrowLeft')) this.yaw += dt * 2.4; if (k.has('ArrowRight')) this.yaw -= dt * 2.4; const m = Math.hypot(o.f, o.s); if (m > 1) { o.f /= m; o.s /= m; } o.run = k.has('ShiftLeft') || k.has('ShiftRight'); o.act = o.act || k.has('KeyE') || k.has('KeyF');
    if (this.stick) { const q = Math.hypot(this.stick.dx, this.stick.dy); if (q > .16) { const u = q > .82 ? 1 / q : Math.min(1, .45 + q * .7) / q; o.f = -this.stick.dy * u; o.s = this.stick.dx * u; o.run = q > .82; } }
    const g = navigator.getGamepads && [...navigator.getGamepads()].find(p => p && p.connected && p.axes.length >= 4); if (g) { const dz = v => Math.abs(v) < .18 ? 0 : v, x = dz(g.axes[0]), y = dz(g.axes[1]), b = i => !!g.buttons[i]?.pressed, was = this.padWas; if (x || y) { o.f = -y; o.s = x; o.run = b(7) || b(10) || Math.hypot(x, y) > .92; } this.turn(dz(g.axes[2]) * dt * 2.7, dz(g.axes[3]) * dt * 1.7); if (b(1) && !was[1]) this.crouchT = !this.crouchT; if (b(0) && !was[0]) this.press(); if (b(3) && !was[3]) this.callN++; if (b(0) || b(2)) o.act = true; this.padWas = { 0: b(0), 1: b(1), 3: b(3) }; }
    if (o.run && (o.f || o.s) && this.crouchT && !this.stick) { this.crouchT = false; o.crouch = false; } if (o.crouch) o.run = false; return o;
  }
}
