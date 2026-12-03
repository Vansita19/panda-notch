import test from 'node:test';
import assert from 'node:assert/strict';
import {bindPullToDetach, panelPullTransform} from '../src/pull-to-detach.mjs';

test('the whole panel follows the pull with a fixed top edge and the grip on its rounded bottom', () => {
  for (const height of [180, 430, 720]) {
    const travel = 59;
    const transform = panelPullTransform(height, travel);
    const m = transform.slice('matrix3d('.length, -1).split(',').map(Number);
    // CSS transforms use column-major matrices and divide by homogeneous w.
    const project = (x,y) => ({x: x*m[0]/(1+y*m[7]), y: y*m[5]/(1+y*m[7])});
    const top = project(200,0);
    const middle = project(200,height/2);
    const bottom = project(200,height);
    assert.deepEqual(top, {x:200,y:0});
    assert.ok(middle.y > height/2 && middle.y < height/2 + travel);
    assert.ok(top.x > middle.x && middle.x > bottom.x && bottom.x >= 195 - 1e-8);
    assert.ok(Math.abs(bottom.y-height-travel) < 1e-8);
  }
  assert.equal(panelPullTransform(430,0), '');
  assert.equal(panelPullTransform(0,60), '');
});

function fixture(reduced = false, supportsTearOff = true, supportsSettle = true) {
  const button = new EventTarget();
  const view = new EventTarget();
  const frames = new Map();
  const timers = new Map();
  const active = [];
  const tearOffs = [];
  let clock = 0, nextFrame = 0, travel = 0, ready = false, opened = 0, capture = null;
  let detached = false, settled = 0;
  view.performance = {now: () => clock};
  view.screen = {height: 900};
  view.requestAnimationFrame = callback => { frames.set(++nextFrame, callback); return nextFrame; };
  view.cancelAnimationFrame = id => frames.delete(id);
  view.setTimeout = (callback, delay) => {
    timers.set(++nextFrame, {callback, at: clock + delay});
    return nextFrame;
  };
  view.clearTimeout = id => timers.delete(id);
  button.ownerDocument = {defaultView: view};
  button.setPointerCapture = id => { capture = id; };
  button.hasPointerCapture = id => id === capture;
  button.releasePointerCapture = () => { capture = null; };
  const dispose = bindPullToDetach(button, {
    reducedMotion: () => reduced,
    paint: (value, armed, free) => { travel = value; ready = armed; detached = free; },
    onActiveChange: value => active.push(value),
    onDetach: () => { opened++; },
    onTearOff: supportsTearOff ? event => tearOffs.push([event.clientX, event.clientY]) : undefined,
    onTearOffSettled: supportsSettle ? () => { settled++; } : undefined,
  });
  function send(type, y, extra = {}) {
    const event = Object.assign(new Event(type, {cancelable: true}), {
      screenX: 100, screenY: y, clientX: 92, clientY: y, pointerId: 1, isPrimary: true, button: 0, ...extra,
    });
    (type === 'keydown' || type === 'blur' ? view : button).dispatchEvent(event);
    return event;
  }
  function advance(ms) {
    clock += ms;
    for (const [id, {at, callback}] of [...timers]) {
      if (at <= clock) {
        timers.delete(id);
        callback();
      }
    }
    for (const [id, callback] of [...frames]) {
      frames.delete(id);
      callback(clock);
    }
  }
  const accept = () => view.dispatchEvent(new Event('panda-tear-off-tracking'));
  const cancelHandoff = () => view.dispatchEvent(new Event('panda-tear-off-cancelled'));
  return {active, tearOffs, send, advance, accept, cancelHandoff, dispose,
    release: () => ({detached, settled}), snapshot: () => ({travel,ready,opened,capture})};
}

test('a held pull rebounds at detachment and stays at rest as dragging continues', () => {
  const f = fixture();
  f.send('pointerdown', 300);
  f.send('pointermove', 340);
  f.advance(16);
  assert.equal(f.snapshot().travel, 40);
  f.send('pointermove', 373);
  assert.deepEqual(f.tearOffs, [[92,373]], 'native handoff precedes the next animation frame');
  const atThreshold = f.snapshot();
  assert.ok(atThreshold.travel > 48 && atThreshold.travel < 96);
  assert.equal(atThreshold.capture, null);
  assert.equal(atThreshold.ready, true);
  f.accept();
  assert.deepEqual(f.release(), {detached:true,settled:0});
  assert.equal(f.snapshot().travel, atThreshold.travel);
  f.advance(40);
  assert.ok(f.snapshot().travel > 0 && f.snapshot().travel < atThreshold.travel);
  f.accept(); // Duplicate acknowledgments do not start another spring.
  f.advance(88);
  assert.ok(f.snapshot().travel < 0 && Math.abs(f.snapshot().travel) < atThreshold.travel*.07);
  f.advance(160);
  assert.deepEqual(f.release(), {detached:true,settled:1});
  f.send('pointermove', 480);
  f.send('pointermove', 302);
  f.send('lostpointercapture', 302);
  f.send('blur', 302);
  f.advance(1600);
  f.send('pointerup', 410);
  f.send('click', 410, {detail: 1});
  f.send('click', 0, {detail: 0});
  assert.deepEqual(f.snapshot(), {opened:0,travel:0,ready:false,capture:null});
  assert.deepEqual(f.release(), {detached:true,settled:1});
  assert.equal(f.tearOffs.length, 1);
  assert.deepEqual(f.active, [true]);
  f.dispose();
  assert.deepEqual(f.snapshot(), {opened:0,travel:0,ready:false,capture:null});
  assert.deepEqual(f.active, [true,false]);
});

test('reduced motion settles immediately and older native hosts retain their original handoff', () => {
  const reduced = fixture(true);
  reduced.send('pointerdown', 300);
  reduced.send('pointermove', 382);
  reduced.accept();
  assert.equal(reduced.snapshot().travel, 0);
  assert.deepEqual(reduced.release(), {detached:true,settled:1});
  const older = fixture(false, true, false);
  older.send('pointerdown', 300);
  older.send('pointermove', 382);
  const before = older.snapshot();
  older.accept();
  older.advance(1500);
  assert.deepEqual(older.snapshot(), before);
  assert.deepEqual(older.release(), {detached:false,settled:0});
});

test('native cancellation frees the same grip for retry before or after acknowledgment', () => {
  for (const acknowledged of [false, true]) {
    const f = fixture();
    f.send('pointerdown', 300);
    f.send('pointermove', 380);
    if (acknowledged) f.accept();
    f.cancelHandoff();
    f.advance(390);
    assert.equal(f.snapshot().travel, 0);
    assert.deepEqual(f.release(), {detached:false,settled:0});
    f.send('pointerdown', 300);
    f.send('pointermove', 390);
    f.accept();
    f.advance(1200);
    assert.deepEqual(f.release(), {detached:true,settled:1}, 'the previous timeout cannot cancel the new drag');
    assert.equal(f.tearOffs.length, 2);
    f.dispose();
  }
});

test('a coalesced final move drops in place without opening the centered window', () => {
  const f = fixture();
  f.send('pointerdown', 300);
  f.send('pointerup', 402, {screenX:115, clientX:107});
  f.accept();
  assert.deepEqual(f.tearOffs, [[107,402]]);
  assert.equal(f.snapshot().opened, 0);
  assert.equal(f.release().settled, 0);
  f.advance(300);
  assert.deepEqual(f.release(), {detached:true,settled:1});
});

test('a missing handoff acknowledgment releases the grip for another gesture', () => {
  const f = fixture();
  f.send('pointerdown', 300);
  f.send('pointermove', 400);
  f.advance(401);
  f.advance(400);
  assert.equal(f.snapshot().travel, 0);
  f.send('pointerdown', 300);
  f.send('pointermove', 400);
  assert.equal(f.tearOffs.length, 2);
});

test('clicking the grip stays in the notch and older hosts can detach on a long pull', () => {
  const f = fixture(false, false);
  f.send('pointerdown', 300);
  f.send('pointermove', 400);
  f.advance(16);
  assert.equal(f.snapshot().opened, 0);
  f.send('pointerup', 400);
  assert.equal(f.snapshot().opened, 1);
  for (const supportsTearOff of [true, false]) {
    const clicks = fixture(false, supportsTearOff);
    clicks.send('pointerdown', 300);
    clicks.send('pointerup', 301);
    clicks.send('click', 301, {detail:1, pointerType:'mouse'});
    clicks.advance(400);
    assert.equal(clicks.snapshot().opened, 0);
    assert.deepEqual(clicks.tearOffs, []);
  }
});

test('a short pull can rebound and be grabbed again', () => {
  const f = fixture();
  f.send('pointerdown', 300);
  f.send('pointermove', 355);
  f.advance(16);
  f.send('pointerup', 345);
  f.advance(32);
  assert.ok(f.snapshot().travel > 0 && f.snapshot().travel < 45);
  f.send('pointerdown', 330);
  f.send('pointermove', 350);
  f.advance(16);
  assert.ok(f.snapshot().travel >= 20);
  f.send('pointercancel', 350);
  f.advance(400);
  assert.deepEqual(f.snapshot(), {opened:0,travel:0,ready:false,capture:null});
  assert.deepEqual(f.active, [true,false]);
});

test('cancellation, lost capture, Escape and blur never open the workspace', () => {
  for (const type of ['pointercancel','lostpointercapture','keydown','blur']) {
    const f = fixture(true);
    f.send('pointerdown', 300);
    f.send('pointermove', 360);
    f.advance(16);
    const event = f.send(type, 405, {key: 'Escape'});
    if (type === 'keydown') assert.equal(event.defaultPrevented, true);
    f.send('pointerup', 405);
    f.send('click', 405, {detail: 1});
    assert.deepEqual(f.snapshot(), {opened:0,travel:0,ready:false,capture:null});
    assert.deepEqual(f.active, [true,false]);
    assert.deepEqual(f.tearOffs, []);
  }
});

test('a short pull works at the bottom of a full-height panel, and horizontal drags do not detach', () => {
  const f = fixture(true);
  f.send('pointerdown', 868);
  f.send('pointermove', 892);
  assert.equal(f.tearOffs.length, 1);
  assert.equal(f.snapshot().opened, 0);
  f.advance(400);
  assert.equal(f.snapshot().travel, 0, 'return to rest when the host does not detach');
  f.send('pointerdown', 300);
  f.send('pointerup', 375, {screenX: 220});
  assert.equal(f.tearOffs.length, 1);
  assert.equal(f.snapshot().opened, 0);
});

test('keyboard activation works and removing a grip cancels the active gesture', () => {
  const f = fixture();
  f.send('click', 0, {detail: 0});
  f.advance(400);
  f.send('pointerdown', 300);
  f.send('pointermove', 340);
  f.dispose();
  f.advance(400);
  f.send('pointerup', 390);
  assert.deepEqual(f.snapshot(), {opened:1,travel:0,ready:false,capture:null});
  assert.deepEqual(f.active, [true,false]);
});
