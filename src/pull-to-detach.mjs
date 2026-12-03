// The first part of a pull follows the pointer exactly. Beyond it the
// whole panel gains tension and stays inside the reserved native window.
const detachDistance = 72;
const freeTravel = 48;
function extension(distance) {
  if (distance <= freeTravel) return Math.max(0, distance);
  return freeTravel * (2 - Math.exp(-(distance - freeTravel) / freeTravel));
}

// Project a rectangle with a fixed top edge. At the base the panel
// narrows slightly under tension and ends exactly at height + travel.
// All intermediate positions (including the content) deform continuously.
export function panelPullTransform(height, travel, reducedMotion = false) {
  if (height <= 0 || travel === 0) return '';
  const strain = travel / height;
  const bottomWidth = reducedMotion ? 1 : 1 - Math.min(0.025, Math.max(0, strain) * 0.12);
  const perspectiveY = (1 / bottomWidth - 1) / height;
  const stretchY = (1 + strain) / bottomWidth;
  return `matrix3d(1,0,0,0,0,${stretchY},0,${perspectiveY},0,0,1,0,0,0,0,1)`;
}

export function bindPullToDetach(button, {paint, onActiveChange, onDetach, onTearOff, onTearOffSettled, reducedMotion}) {
  const view = button.ownerDocument.defaultView;
  let pointer = null;
  let frame = 0;
  let handoffTimer = null;
  let transferring = false;
  let tracking = false;
  let travel = 0;
  let active = false;

  function setActive(next) {
    if (active === next) return;
    active = next;
    onActiveChange(next);
  }

  function stopFrame() {
    view.cancelAnimationFrame(frame);
    frame = 0;
  }

  function render(value, ready = false, detached = false) {
    travel = paint(value, ready, detached) ?? value;
  }

  function reset() {
    stopFrame();
    render(0);
    setActive(false);
  }

  function rebound(detached = false) {
    stopFrame();
    const from = travel;
    const finish = () => {
      render(0, false, detached);
      if (detached) onTearOffSettled();
      else setActive(false);
    };
    if (Math.abs(from) < 0.5 || reducedMotion()) {
      finish();
      return;
    }
    if (detached) render(from, false, true);
    const start = view.performance.now();
    const damping = detached ? 22 : 15;
    const frequency = detached ? 24 : 17;
    const duration = detached ? 0.28 : 0.38;
    function tick(now) {
      const t = (now - start) / 1000;
      if (t >= duration) {
        frame = 0;
        finish();
        return;
      }
      const phase = frequency * t;
      const remaining = from * Math.exp(-damping * t) * (Math.cos(phase) + damping / frequency * Math.sin(phase));
      render(remaining, false, detached);
      frame = view.requestAnimationFrame(tick);
    }
    frame = view.requestAnimationFrame(tick);
  }

  function down(event) {
    if (pointer || transferring || !event.isPrimary || event.button !== 0) return;
    button.setPointerCapture(event.pointerId);
    stopFrame();
    // The panel is anchored at the top of its display. Leave room to
    // release a pull even when the checklist reaches the screen bottom.
    const roomBelow = view.screen.height - event.clientY;
    const threshold = Math.max(12, Math.min(detachDistance, roomBelow * 0.65));
    pointer = {
      id: event.pointerId,
      x: event.screenX,
      y: event.screenY,
      threshold,
      initialTravel: Math.max(0, travel),
      moved: false
    };
    setActive(true);
  }

  function read(event) {
    const dx = event.screenX - pointer.x;
    const dy = event.screenY - pointer.y;
    if (Math.hypot(dx, dy) > 5) pointer.moved = true;
    const inherited = pointer.initialTravel;
    return {
      travel: inherited + extension(dy) * (1 - inherited / (2 * freeTravel)) + Math.min(0, dy),
      ready: dy >= pointer.threshold && dy >= Math.abs(dx),
    };
  }

  function move(event) {
    if (pointer?.id !== event.pointerId) return;
    pointer.latest = read(event);
    // AppKit takes the live panel as soon as the pull breaks free. Waiting
    // for a paint frame could miss the held part of a quick gesture.
    if (onTearOff && pointer.latest.ready) {
      tearOff(event, pointer.latest);
      return;
    }
    if (frame) return;
    frame = view.requestAnimationFrame(() => {
      frame = 0;
      if (pointer?.latest) render(Math.max(0, pointer.latest.travel), pointer.latest.ready);
    });
  }

  function releaseCapture() {
    const id = pointer.id;
    pointer = null;
    if (button.hasPointerCapture(id)) button.releasePointerCapture(id);
  }

  function handoff(action) {
    if (transferring) return;
    transferring = true;
    // A missed native request must not leave the grip disabled.
    handoffTimer = view.setTimeout(cancelHandoff, 400);
    action();
  }

  function clearHandoffTimer() {
    if (handoffTimer !== null) view.clearTimeout(handoffTimer);
    handoffTimer = null;
  }

  function cancelHandoff() {
    if (!transferring) return;
    clearHandoffTimer();
    transferring = false;
    tracking = false;
    rebound();
  }

  function beginNativeTracking() {
    if (!transferring || tracking) return;
    clearHandoffTimer();
    tracking = true;
    if (onTearOffSettled) rebound(true);
  }

  function tearOff(event, result) {
    stopFrame();
    render(Math.max(0, result.travel), true);
    releaseCapture();
    handoff(() => onTearOff(event));
  }

  function up(event) {
    if (pointer?.id !== event.pointerId) return;
    const result = read(event);
    // Some devices deliver the final movement with mouse-up. Drop this
    // gesture in place, even if there was no earlier threshold-crossing move.
    if (onTearOff && result.ready) {
      tearOff(event, result);
      return;
    }
    const shouldOpen = result.ready || !pointer.moved;
    stopFrame();
    render(Math.max(0, result.travel), result.ready);
    releaseCapture();
    if (shouldOpen) handoff(onDetach);
    else rebound();
  }

  function cancel(event) {
    if (!pointer || (event.pointerId != null && pointer.id !== event.pointerId)) return;
    releaseCapture();
    rebound();
  }

  function keyboard(event) {
    if (event.key !== 'Escape' || !pointer) return;
    event.preventDefault();
    event.stopPropagation();
    cancel(event);
  }

  // Keyboard and assistive activations do not produce a pointer sequence.
  function click(event) {
    if (event.detail === 0 && !event.pointerType && !pointer) handoff(onDetach);
  }

  const listeners = {pointerdown: down, pointermove: move, pointerup: up,
    pointercancel: cancel, lostpointercapture: cancel, click};
  for (const [name, handler] of Object.entries(listeners)) button.addEventListener(name, handler);
  view.addEventListener('blur', cancel);
  view.addEventListener('panda-tear-off-tracking', beginNativeTracking);
  view.addEventListener('panda-tear-off-cancelled', cancelHandoff);
  view.addEventListener('keydown', keyboard, true);
  return () => {
    for (const [name, handler] of Object.entries(listeners)) button.removeEventListener(name, handler);
    view.removeEventListener('blur', cancel);
    view.removeEventListener('panda-tear-off-tracking', beginNativeTracking);
    view.removeEventListener('panda-tear-off-cancelled', cancelHandoff);
    view.removeEventListener('keydown', keyboard, true);
    clearHandoffTimer();
    if (pointer) releaseCapture();
    reset();
  };
}
