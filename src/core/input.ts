// Keyboard, mouse (pointer lock) and gamepad state.
/** true when the key press is going into a text box, so no game shortcut may use it */
export function isTyping(e: Event) {
  const t = e.target as HTMLElement | null;
  if (!t) return false;
  return t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable;
}
export class Input {
  keys = new Set<string>();
  pressed = new Set<string>();      // went down this frame
  mouse = { dx: 0, dy: 0, left: false, right: false, leftPressed: false, wheel: 0 };
  locked = false;
  enabled = true;                    // false while menus capture input
  private canvas: HTMLElement;
  constructor(canvas: HTMLElement) {
    this.canvas = canvas;
    addEventListener('keydown', (e) => {
      if (isTyping(e)) return;
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('focusin', (e) => { if (isTyping(e)) { this.keys.clear(); this.pressed.clear(); } });
    addEventListener('blur', () => { this.keys.clear(); this.mouse.left = this.mouse.right = false; });
    addEventListener('mousemove', (e) => { if (this.locked) { this.mouse.dx += e.movementX; this.mouse.dy += e.movementY; } });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.locked && this.enabled) { this.lock(); return; }
      if (e.button === 0) { this.mouse.left = true; this.mouse.leftPressed = true; }
      if (e.button === 2) this.mouse.right = true;
    });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.mouse.left = false; if (e.button === 2) this.mouse.right = false; });
    addEventListener('wheel', (e) => { this.mouse.wheel += Math.sign(e.deltaY); }, { passive: true });
    addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === this.canvas; });
  }
  lock() { (this.canvas as any).requestPointerLock?.({ unadjustedMovement: true })?.catch?.(() => (this.canvas as any).requestPointerLock()); }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }
  down(...codes: string[]) { return this.enabled && codes.some((c) => this.keys.has(c)); }
  hit(...codes: string[]) { return codes.some((c) => this.pressed.has(c)); }
  axis(neg: string[], pos: string[]) { return (this.down(...pos) ? 1 : 0) - (this.down(...neg) ? 1 : 0); }
  endFrame() { this.pressed.clear(); this.mouse.dx = this.mouse.dy = 0; this.mouse.leftPressed = false; this.mouse.wheel = 0; }
}
