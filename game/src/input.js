// Keyboard + mouse input. Steering can come from arrows/WASD or from holding
// the pointer left/right of centre; buttons on the title/results screens are
// hit-tested against rectangles the HUD registers each frame.
export function makeInput(canvas) {
  const input = {
    left: false, right: false, up: false, down: false, drift: false,
    steerAxis: 0,           // -1..1 combined steering for this frame
    pointerX: null, pointerDown: false,
    useItemPressed: false, pausePressed: false, restartPressed: false,
    confirmPressed: false, mutePressed: false,
    buttons: [],            // { id, x, y, w, h } refreshed by the HUD
    clickedButton: null,
  };
  const keyMap = {
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
    ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
    ShiftLeft: 'drift', ShiftRight: 'drift',
  };
  window.addEventListener('keydown', (e) => {
    if (keyMap[e.code]) { input[keyMap[e.code]] = true; e.preventDefault(); }
    if (e.repeat) return;
    if (e.code === 'Space') { input.useItemPressed = true; e.preventDefault(); }
    if (e.code === 'KeyP' || e.code === 'Escape') input.pausePressed = true;
    if (e.code === 'KeyR') input.restartPressed = true;
    if (e.code === 'KeyM') input.mutePressed = true;
    if (e.code === 'Enter') input.confirmPressed = true;
  });
  window.addEventListener('keyup', (e) => {
    if (keyMap[e.code]) input[keyMap[e.code]] = false;
  });
  const toCanvas = (e) => {
    const r = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * (canvas.width / r.width),
      y: (e.clientY - r.top) * (canvas.height / r.height),
    };
  };
  canvas.addEventListener('pointermove', (e) => { input.pointerX = toCanvas(e).x; });
  canvas.addEventListener('pointerdown', (e) => {
    const p = toCanvas(e);
    input.pointerX = p.x; input.pointerDown = true;
    for (const b of input.buttons) {
      if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
        input.clickedButton = b.id;
        return;
      }
    }
    // A click during the race fires the held item, same as Space.
    input.useItemPressed = true;
  });
  window.addEventListener('pointerup', () => { input.pointerDown = false; });
  canvas.addEventListener('pointerleave', () => { input.pointerX = null; });

  // Fold raw state into one steering axis. Mouse steering only engages while
  // the button is held, so an idle cursor never fights the keyboard.
  input.poll = () => {
    let axis = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (axis === 0 && input.pointerDown && input.pointerX != null) {
      const rel = (input.pointerX - canvas.width / 2) / (canvas.width / 2);
      if (Math.abs(rel) > 0.06) axis = Math.max(-1, Math.min(1, rel * 1.6));
    }
    input.steerAxis = axis;
  };
  input.consume = () => {
    const out = {
      useItem: input.useItemPressed, pause: input.pausePressed,
      restart: input.restartPressed, confirm: input.confirmPressed,
      mute: input.mutePressed, button: input.clickedButton,
    };
    input.useItemPressed = input.pausePressed = input.restartPressed = false;
    input.confirmPressed = input.mutePressed = false;
    input.clickedButton = null;
    return out;
  };
  return input;
}
