// Keyboard, mouse-look and the touch panel: a joystick for walking, a
// turn-around button, and a hold-to-run button. Everything reports into one
// small state object the game loop reads each frame.

export class InputTracker {
  constructor(elements, callbacks) {
    this.keys = new Set();
    this.stick = { x: 0, y: 0, active: false };
    this.runHeld = false;
    this.lookDX = 0;
    this.lookDY = 0;
    this.callbacks = callbacks;
    this.bindKeyboard();
    this.bindMouse(elements.stage);
    this.bindStick(elements.stickBase, elements.stickKnob);
    this.bindHoldButton(elements.runButton);
    elements.turnButton.addEventListener("click", () => callbacks.onTurnAround());
  }

  bindKeyboard() {
    window.addEventListener("keydown", (event) => {
      const key = event.key.toLowerCase();
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) {
        event.preventDefault();
      }
      if (event.repeat) return;
      this.keys.add(key);
      if (key === "p" || key === "escape") this.callbacks.onPauseKey();
      if (key === "m") this.callbacks.onMuteKey();
      if (key === "r") this.callbacks.onRestartKey();
      if (key === "enter" || key === " ") this.callbacks.onConfirmKey();
    });
    window.addEventListener("keyup", (event) => {
      this.keys.delete(event.key.toLowerCase());
    });
    window.addEventListener("blur", () => {
      this.keys.clear();
      this.runHeld = false;
    });
  }

  bindMouse(stage) {
    let dragging = false;
    let lastX = 0, lastY = 0;
    stage.addEventListener("pointerdown", (event) => {
      if (event.target.closest("button") || event.target.closest(".panel")) return;
      dragging = true;
      lastX = event.clientX; lastY = event.clientY;
      stage.setPointerCapture(event.pointerId);
      this.callbacks.onStagePress();
    });
    stage.addEventListener("pointermove", (event) => {
      if (document.pointerLockElement === stage) {
        this.lookDX += event.movementX || 0;
        this.lookDY += event.movementY || 0;
        return;
      }
      if (!dragging) return;
      this.lookDX += event.clientX - lastX;
      this.lookDY += event.clientY - lastY;
      lastX = event.clientX; lastY = event.clientY;
    });
    const end = () => { dragging = false; };
    stage.addEventListener("pointerup", end);
    stage.addEventListener("pointercancel", end);
  }

  bindStick(base, knob) {
    let pointerId = null;
    const setKnob = (dx, dy) => {
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    };
    const update = (event) => {
      const rect = base.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = event.clientX - cx;
      let dy = event.clientY - cy;
      const max = rect.width * 0.34;
      const len = Math.hypot(dx, dy);
      if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max; }
      setKnob(dx, dy);
      this.stick.x = dx / max;
      this.stick.y = dy / max;
      this.stick.active = Math.hypot(this.stick.x, this.stick.y) > 0.14;
    };
    base.addEventListener("pointerdown", (event) => {
      pointerId = event.pointerId;
      base.setPointerCapture(pointerId);
      update(event);
      this.callbacks.onStagePress();
    });
    base.addEventListener("pointermove", (event) => {
      if (event.pointerId === pointerId) update(event);
    });
    const end = (event) => {
      if (event.pointerId !== pointerId) return;
      pointerId = null;
      this.stick = { x: 0, y: 0, active: false };
      setKnob(0, 0);
    };
    base.addEventListener("pointerup", end);
    base.addEventListener("pointercancel", end);
  }

  bindHoldButton(button) {
    const on = (event) => {
      event.preventDefault();
      this.runHeld = true;
      button.classList.add("held");
      this.callbacks.onStagePress();
    };
    const off = () => {
      this.runHeld = false;
      button.classList.remove("held");
    };
    button.addEventListener("pointerdown", on);
    button.addEventListener("pointerup", off);
    button.addEventListener("pointerleave", off);
    button.addEventListener("pointercancel", off);
  }

  // Forward/strafe in [-1, 1], turn in radians per second, run as a flag.
  read(dt) {
    let forward = 0, strafe = 0, turn = 0;
    const k = this.keys;
    if (k.has("w") || k.has("arrowup")) forward += 1;
    if (k.has("s") || k.has("arrowdown")) forward -= 1;
    if (k.has("a")) strafe -= 1;
    if (k.has("d")) strafe += 1;
    if (k.has("arrowleft") || k.has("q")) turn -= 2.35;
    if (k.has("arrowright") || k.has("e")) turn += 2.35;
    if (this.stick.active) {
      forward += -this.stick.y;
      strafe += this.stick.x;
    }
    const len = Math.hypot(forward, strafe);
    if (len > 1) { forward /= len; strafe /= len; }
    const lookYaw = this.lookDX * 0.0038;
    const lookPitch = this.lookDY * 0.0032;
    this.lookDX = 0;
    this.lookDY = 0;
    return {
      forward,
      strafe,
      turn: turn * dt + lookYaw,
      pitch: lookPitch,
      run: this.runHeld || k.has("shift"),
      moving: Math.abs(forward) > 0.05 || Math.abs(strafe) > 0.05,
    };
  }
}
