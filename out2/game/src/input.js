// Keyboard and mouse, in one place. The loop asks for the driving orders (throttle, brake,
// steer, handbrake) every step and takes the one-shot actions (confirm, pause, restart)
// once. Clicks on the canvas are reported with their logical coordinates so the menus can
// be driven with the mouse, and every key the game uses is also a button somewhere on
// screen, so nothing is keyboard-only.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_MUTE = 8;
export const ACTION_LEFT = 16;
export const ACTION_RIGHT = 32;

const KEY_ACTIONS = {
  Space: ACTION_CONFIRM,
  Enter: ACTION_CONFIRM,
  KeyP: ACTION_PAUSE,
  Escape: ACTION_PAUSE,
  KeyR: ACTION_RESTART,
  KeyM: ACTION_MUTE,
  ArrowLeft: ACTION_LEFT,
  KeyA: ACTION_LEFT,
  ArrowRight: ACTION_RIGHT,
  KeyD: ACTION_RIGHT,
};

export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set();
  let actions = 0;
  let clicks = [];
  let mouse = { x: 0, y: 0 };

  function toLogical(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * 1280,
      y: ((event.clientY - rect.top) / rect.height) * 720,
    };
  }

  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    keys.add(event.code);
    pressed.add(event.code);
    const action = KEY_ACTIONS[event.code];
    if (action !== undefined) {
      actions |= action;
      event.preventDefault();
    }
  });
  window.addEventListener('keyup', (event) => {
    keys.delete(event.code);
  });
  window.addEventListener('blur', () => {
    keys.clear();
  });
  canvas.addEventListener('pointerdown', (event) => {
    mouse = toLogical(event);
    clicks.push({ ...mouse });
  });
  canvas.addEventListener('pointermove', (event) => {
    mouse = toLogical(event);
  });

  function held(code) {
    return keys.has(code);
  }

  /** The driving orders for this step, from keys held right now. */
  function drive() {
    const left = held('ArrowLeft') || held('KeyA');
    const right = held('ArrowRight') || held('KeyD');
    return {
      throttle: held('ArrowUp') || held('KeyW') ? 1 : 0,
      brake: held('ArrowDown') || held('KeyS') ? 1 : 0,
      steer: (left ? -1 : 0) + (right ? 1 : 0),
      handbrake: held('Space') || held('ShiftLeft') || held('ShiftRight'),
    };
  }

  /** One-shot actions since the last call, then cleared. */
  function takeActions() {
    const taken = actions;
    actions = 0;
    return taken;
  }

  /** Clicks since the last call, then cleared. */
  function takeClicks() {
    const taken = clicks;
    clicks = [];
    return taken;
  }

  function takeKeys() {
    const taken = new Set(pressed);
    pressed.clear();
    return taken;
  }

  return { drive, takeActions, takeClicks, takeKeys, mouse: () => mouse };
}
