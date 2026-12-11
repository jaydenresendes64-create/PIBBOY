// The main quests' order (owner, 2026-12-11: "pin les main quests que je veux et pouvoir les
// déplacer ... les glisser de haut en bas à ma guise"): pinned ones on top, the order the owner's,
// dragged by a grip (js/reorder.js) or moved with the arrow keys. The data: `pinned: true` on a
// main quest, and the array's order. Nothing is ever lost.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, FILES } = require('./helpers');

const BEFORE_EVENTS = ['js/state.js', 'js/storage.js', 'js/ai.js', 'js/render.js', 'js/reorder.js'];

function quest(id, extra) {
  return Object.assign({ id, questName: 'Q ' + id, title: 'Do ' + id, xp: 100, progressType: 'percent', progress: 0,
    completed: false, skillGains: [], bonus: [] }, extra || {});
}
function withMains(ST, mains) {
  const s = ST.defaultState();
  s.quests.mains = mains;
  ST.app.state = s;
  return s;
}
const ids = ST => ST.app.state.quests.mains.map(m => m.id);
const pins = ST => ST.app.state.quests.mains.filter(m => m.pinned).map(m => m.id);

test('a save keeps the pins and the order; a pin is only ever `true`; the pinned ones come first, each part in its order', () => {
  const { ST } = loadApp();
  const s = ST.defaultState();
  s.quests.mains = [quest('a'), quest('b', { pinned: true }), quest('c', { pinned: 'yes' }), quest('d', { pinned: 1 }),
    quest('e', { pinned: true }), quest('f', { pinned: false })];
  const out = ST.sanitizeImported(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(out.quests.mains.map(m => m.id), ['b', 'e', 'a', 'c', 'd', 'f']);
  assert.deepEqual(out.quests.mains.map(m => m.pinned), [true, true, undefined, undefined, undefined, undefined]);
  out.quests.mains.forEach(m => assert.ok(!('pinned' in m) || m.pinned === true, m.id));
  // round trip: the same again
  const again = ST.sanitizeImported(JSON.parse(JSON.stringify(out)));
  assert.deepEqual(again.quests.mains, out.quests.mains);
});

test('an older save (no pins) loads as it was: the same quests in the same order, none pinned', () => {
  const { ST } = loadApp();
  const s = ST.defaultState();
  s.quests.mains = [quest('x'), quest('y', { progressType: 'streak', streakTarget: 7 }), quest('z')];
  const out = ST.sanitizeImported(ST.migrate(JSON.parse(JSON.stringify(s))));
  assert.deepEqual(out.quests.mains.map(m => m.id), ['x', 'y', 'z']);
  assert.ok(out.quests.mains.every(m => !('pinned' in m)));
});

test('pinMain: a pinned quest goes last among the pinned, an unpinned one first among the others; an unknown id changes nothing', () => {
  const { ST } = loadApp();
  withMains(ST, [quest('a'), quest('b'), quest('c'), quest('d')]);
  assert.equal(ST.pinMain('c'), true);
  assert.deepEqual(ids(ST), ['c', 'a', 'b', 'd']);
  assert.equal(ST.pinMain('a'), true);
  assert.deepEqual(ids(ST), ['c', 'a', 'b', 'd']);
  assert.equal(ST.pinMain('d'), true);
  assert.deepEqual(ids(ST), ['c', 'a', 'd', 'b']);
  assert.deepEqual(pins(ST), ['c', 'a', 'd']);
  assert.equal(ST.pinMain('c'), false);                 // unpinned: just under the pinned ones
  assert.deepEqual(ids(ST), ['a', 'd', 'c', 'b']);
  assert.deepEqual(pins(ST), ['a', 'd']);
  assert.ok(!('pinned' in ST.app.state.quests.mains[2]), 'unpinned: the field is gone, as in a save');
  assert.equal(ST.pinMain('nope'), null);
  assert.deepEqual(ids(ST), ['a', 'd', 'c', 'b']);
});

test('moveMain: a quest moves only within its part (pinned or not), clamped; never lost, never doubled', () => {
  const { ST } = loadApp();
  withMains(ST, [quest('p1', { pinned: true }), quest('p2', { pinned: true }), quest('a'), quest('b'), quest('c')]);
  assert.deepEqual([...ST.mainSpan('p2')], [0, 1]);
  assert.deepEqual([...ST.mainSpan('b')], [2, 4]);
  assert.equal(ST.mainSpan('nope'), null);
  assert.equal(ST.moveMain('c', 2), true);
  assert.deepEqual(ids(ST), ['p1', 'p2', 'c', 'a', 'b']);
  assert.equal(ST.moveMain('c', 0), false);             // above the pinned ones: it is already the top of its part
  assert.deepEqual(ids(ST), ['p1', 'p2', 'c', 'a', 'b']);
  assert.equal(ST.moveMain('a', 99), true);
  assert.deepEqual(ids(ST), ['p1', 'p2', 'c', 'b', 'a']);
  assert.equal(ST.moveMain('p1', 4), true);             // a pinned one stays among the pinned
  assert.deepEqual(ids(ST), ['p2', 'p1', 'c', 'b', 'a']);
  assert.equal(ST.moveMain('p1', 1), false);            // already there
  assert.equal(ST.moveMain('b', 'x'), false);           // not a number: where it is
  assert.equal(ST.moveMain('nope', 0), false);
  assert.deepEqual(ids(ST).slice().sort(), ['a', 'b', 'c', 'p1', 'p2']);
});

test('random pins and moves never lose or double a quest, and keep the pinned ones first', () => {
  const { ST } = loadApp();
  const all = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
  withMains(ST, all.map(id => quest(id)));
  let seed = 7;
  const rand = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let i = 0; i < 2000; i++) {
    const id = all[rand(all.length)];
    if (rand(3) === 0) ST.pinMain(id); else ST.moveMain(id, rand(9) - 1);
    const list = ST.app.state.quests.mains;
    assert.deepEqual(list.map(m => m.id).sort(), all);
    const firstUnpinned = list.findIndex(m => !m.pinned);
    assert.ok(firstUnpinned === -1 || list.slice(firstUnpinned).every(m => !m.pinned), 'pinned first at step ' + i);
  }
});

test('the boot lists the quests in the owner\'s order: pinned ones first', () => {
  const { ST } = loadApp({ files: FILES.boot });
  const s = ST.defaultState();
  s.quests.mains = [quest('a', { questName: 'Alpha', progressType: 'streak', streakTarget: 7, streakDays: 1, lastCheckIn: ST.todayStr() }),
    quest('b', { questName: 'Bravo', progressType: 'streak', streakTarget: 7, streakDays: 2, lastCheckIn: ST.todayStr(), pinned: true })];
  ST.app.state = ST.sanitizeImported(JSON.parse(JSON.stringify(s)));
  const text = ST.boot.lines(ST.app.state, null).join('\n');
  assert.ok(text.indexOf('BRAVO') < text.indexOf('ALPHA'), text);
});

test('QUESTS: each card says its id and whether it is pinned; a pin button (pressed when pinned) and a grip, in the list\'s order', () => {
  const app = loadApp({ files: FILES.render });
  const ST = app.ST;
  withMains(ST, [quest('p', { pinned: true }), quest('n')]);
  ST.render.renderQuests();
  const html = app.elements['tab-quests'].innerHTML;
  const cards = html.match(/<div class="main-quest-card[^"]*" data-id="[^"]+">/g);
  assert.deepEqual(cards, ['<div class="main-quest-card has-name pinned" data-id="p">', '<div class="main-quest-card has-name" data-id="n">']);
  assert.match(html, /<button class="pin-btn" data-action="main-pin" data-id="p" aria-pressed="true" aria-label="Unpin: Q p">/);
  assert.match(html, /<button class="pin-btn" data-action="main-pin" data-id="n" aria-pressed="false" aria-label="Pin on top: Q n">/);
  assert.match(html, /<button class="grip-btn" data-reorder="main" data-id="n" aria-label="Move: Q n\. Drag, or use the up and down arrow keys"/);
});

test('the grip keeps the finger (no page scroll under it), the controls are big enough to tap, and moving cards use only transforms', () => {
  const css = require('fs').readFileSync(require('path').join(__dirname, '..', 'css', 'terminal.css'), 'utf8');
  assert.match(css, /\.grip-btn\{\n  touch-action:none;/);
  assert.match(css, /\.pin-btn::before, \.grip-btn::before\{ inset:-7px -4px; \}/);
  assert.match(css, /\.main-quest-card\.making-room\{ transition:transform 0\.15s ease-out; \}/);
  const index = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(index.indexOf('js/reorder.js') !== -1 && index.indexOf('js/reorder.js') < index.indexOf('js/events.js'), 'loaded before events.js');
});

// ---------- the events: the pin button, the arrow keys, a drag ----------
function eventsApp() {
  const app = loadApp({ files: BEFORE_EVENTS });
  const ST = app.ST;
  const handlers = {};
  let click = null;
  app.context.document.addEventListener = (type, fn) => { handlers[type] = fn; };
  app.context.document.body.addEventListener = (type, fn) => { if (type === 'click') click = fn; };
  const saves = [];
  ST.storage.scheduleSave = () => saves.push('save');            // events.js keeps the one it finds
  const fs = require('fs'), path = require('path');
  require('vm').runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'events.js'), 'utf8'), app.context, { filename: 'js/events.js' });
  return { app, ST, handlers, click: target => click({ target }), saves };
}
function button(attrs) {
  return { getAttribute: k => (k in attrs ? attrs[k] : null), closest(sel) { return /data-action|button/.test(sel) ? this : null; }, id: '' };
}

test('the pin button pins and unpins, and the change is saved', () => {
  const { ST, click, saves } = eventsApp();
  withMains(ST, [quest('a'), quest('b')]);
  ST.events.setup();
  click(button({ 'data-action': 'main-pin', 'data-id': 'b' }));
  assert.deepEqual(ids(ST), ['b', 'a']);
  assert.deepEqual(pins(ST), ['b']);
  click(button({ 'data-action': 'main-pin', 'data-id': 'b' }));
  assert.deepEqual(pins(ST), []);
  assert.equal(saves.length, 2);
});

test('the arrow keys on a grip move its quest one place, within its part; other keys do nothing', () => {
  const { ST, handlers, saves } = eventsApp();
  withMains(ST, [quest('p', { pinned: true }), quest('a'), quest('b')]);
  ST.events.setup();
  const key = (k, id) => {
    let prevented = false;
    const grip = { getAttribute: n => (n === 'data-id' ? id : null) };
    handlers.keydown({ key: k, target: { closest: sel => (sel === '[data-reorder="main"]' ? grip : null) }, preventDefault() { prevented = true; } });
    return prevented;
  };
  assert.ok(key('ArrowDown', 'a'));
  assert.deepEqual(ids(ST), ['p', 'b', 'a']);
  key('ArrowUp', 'a');
  assert.deepEqual(ids(ST), ['p', 'a', 'b']);
  key('ArrowUp', 'a');                                  // not above the pinned one
  assert.deepEqual(ids(ST), ['p', 'a', 'b']);
  assert.equal(key('Enter', 'a'), false);
  assert.deepEqual(ids(ST), ['p', 'a', 'b']);
  assert.equal(saves.length, 2);
});

// A list of fake cards, 100px high and 10px apart, for a drag.
function fakeList(ST, idsInOrder) {
  const list = { children: [] };
  idsInOrder.forEach((id, i) => {
    const classes = new Set(['main-quest-card']);
    const card = {
      id, parentNode: list, isConnected: true, style: {},
      classList: { add: (...c) => c.forEach(x => classes.add(x)), remove: (...c) => c.forEach(x => classes.delete(x)), contains: c => classes.has(c) },
      getBoundingClientRect: () => ({ top: i * 110, bottom: i * 110 + 100 }),
    };
    card.grip = {
      getAttribute: n => (n === 'data-id' ? id : null),
      closest: sel => (sel === '.main-quest-card' ? card : null),
      setPointerCapture() {}, releasePointerCapture() {},
    };
    list.children.push(card);
  });
  return list;
}
function pointer(handlers, type, grip, y) {
  handlers[type]({ pointerId: 1, pointerType: 'touch', button: 0, clientY: y,
    target: { closest: sel => (sel === '[data-reorder="main"]' ? grip : null) }, preventDefault() {} });
}

test('a drag: the card follows the finger, the others make room, and it lands where the finger lifts; within its part only', () => {
  const { ST, handlers, saves } = eventsApp();
  withMains(ST, [quest('p', { pinned: true }), quest('a'), quest('b'), quest('c')]);
  ST.events.setup();
  const list = fakeList(ST, ['p', 'a', 'b', 'c']);
  const [, a, b, c] = list.children;
  pointer(handlers, 'pointerdown', a.grip, 160);        // a's grip, at its middle
  assert.ok(ST.reorder.dragging());
  assert.ok(a.classList.contains('dragging'));
  pointer(handlers, 'pointermove', a.grip, 160 + 120);  // past b's middle
  assert.equal(a.style.transform, 'translateY(120px)');
  assert.equal(b.style.transform, 'translateY(-110px)');
  assert.equal(c.style.transform, '');
  assert.deepEqual(ids(ST), ['p', 'a', 'b', 'c'], 'nothing changes before the finger lifts');
  pointer(handlers, 'pointermove', a.grip, 160 + 500);  // far below: stops at the list's end
  assert.equal(a.style.transform, 'translateY(220px)');
  pointer(handlers, 'pointerup', a.grip, 160 + 500);
  assert.ok(!ST.reorder.dragging());
  assert.deepEqual(ids(ST), ['p', 'b', 'c', 'a']);
  assert.equal(saves.length, 1);
  assert.equal(a.style.transform, '');
  assert.ok(!a.classList.contains('dragging'));

  // the unpinned one dragged to the very top stays under the pinned one
  const list2 = fakeList(ST, ids(ST));
  const c2 = list2.children[2];
  pointer(handlers, 'pointerdown', c2.grip, 270);
  pointer(handlers, 'pointermove', c2.grip, -400);
  pointer(handlers, 'pointerup', c2.grip, -400);
  assert.deepEqual(ids(ST), ['p', 'c', 'b', 'a']);
});

test('a drag that is cancelled (the phone took the touch) or goes nowhere changes nothing; a tap on the grip says how', () => {
  const { app, ST, handlers, saves } = eventsApp();
  withMains(ST, [quest('a'), quest('b')]);
  ST.events.setup();
  const notices = [];
  ST.render.showNotice = text => notices.push(text);
  let list = fakeList(ST, ['a', 'b']);
  pointer(handlers, 'pointerdown', list.children[0].grip, 50);
  pointer(handlers, 'pointermove', list.children[0].grip, 300);
  pointer(handlers, 'pointercancel', list.children[0].grip, 300);
  assert.deepEqual(ids(ST), ['a', 'b']);
  assert.equal(list.children[1].style.transform, '');
  list = fakeList(ST, ['a', 'b']);
  pointer(handlers, 'pointerdown', list.children[0].grip, 50);
  pointer(handlers, 'pointerup', list.children[0].grip, 52);
  assert.deepEqual(ids(ST), ['a', 'b']);
  assert.deepEqual(notices, ['Hold the grip and drag it up or down']);
  assert.equal(saves.length, 0);
  assert.ok(app);
});

test('slot(): a dragged card takes a card\'s place once its edge passes that card\'s middle', () => {
  const { ST } = loadApp({ files: ['js/state.js', 'js/reorder.js'] });
  const centres = [50, 160, 270, 380];                       // cards 100px high, 10px apart; card 1: 110-210
  assert.equal(ST.reorder.slot(centres, 1, 110, 210, 0, 3), 1);
  assert.equal(ST.reorder.slot(centres, 1, 170, 270, 0, 3), 1);   // its bottom just at the next one's middle
  assert.equal(ST.reorder.slot(centres, 1, 171, 271, 0, 3), 2);
  assert.equal(ST.reorder.slot(centres, 1, 281, 381, 0, 3), 3);
  assert.equal(ST.reorder.slot(centres, 1, 49, 149, 0, 3), 0);
  assert.equal(ST.reorder.slot(centres, 1, 49, 149, 1, 3), 1);    // can't leave its part
  assert.equal(ST.reorder.slot(centres, 3, 260, 360, 2, 3), 2);
  assert.equal(ST.reorder.slot([50, 260], 0, 210, 410, 0, 1), 1, 'a tall card reaches the end');
});

test('review fixes: a list drawn again mid-drag is not the one dropped on; a redraw waits for the finger; a lost grip ends the drag; under 8px it is a tap', () => {
  const { ST, handlers, saves } = eventsApp();
  withMains(ST, [quest('p', { pinned: true }), quest('a'), quest('b'), quest('c'), quest('d')]);
  ST.events.setup();
  ST.render.showNotice = () => {};
  // drawn again mid-drag (another tab, a queued pin): nothing saved from the old list
  let list = fakeList(ST, ['p', 'a', 'b', 'c', 'd']);
  const d = list.children[4];
  pointer(handlers, 'pointerdown', d.grip, 490);
  pointer(handlers, 'pointermove', d.grip, 490 - 220);
  ST.pinMain('c');
  list.children.forEach(c => { c.isConnected = false; });
  pointer(handlers, 'pointerup', d.grip, 490 - 220);
  assert.deepEqual(ids(ST), ['p', 'c', 'a', 'b', 'd']);
  assert.equal(saves.length, 0);
  // a redraw asked for during a drag runs when it ends
  list = fakeList(ST, ids(ST));
  let ran = 0;
  pointer(handlers, 'pointerdown', list.children[2].grip, 270);
  ST.reorder.whenIdle(() => ran++);
  assert.equal(ran, 0);
  pointer(handlers, 'pointerup', list.children[2].grip, 270);
  assert.equal(ran, 1);
  ST.reorder.whenIdle(() => ran++);
  assert.equal(ran, 2, 'no drag: at once');
  // the grip taken away (lostpointercapture): the drag ends, the next one works
  list = fakeList(ST, ids(ST));
  pointer(handlers, 'pointerdown', list.children[2].grip, 270);
  pointer(handlers, 'lostpointercapture', list.children[2].grip, 270);
  assert.ok(!ST.reorder.dragging());
  // under 8px of travel: a tap, even if that crosses a line
  list = fakeList(ST, ids(ST));
  pointer(handlers, 'pointerdown', list.children[2].grip, 270);
  pointer(handlers, 'pointermove', list.children[2].grip, 263);
  pointer(handlers, 'pointerup', list.children[2].grip, 263);
  assert.deepEqual(ids(ST), ['p', 'c', 'a', 'b', 'd']);
});

test('a completed quest\'s badge sits under its name, not in the head with the pin, grip and ×', () => {
  const app = loadApp({ files: FILES.render });
  withMains(app.ST, [quest('done', { completed: true, progress: 100 })]);
  app.ST.render.renderQuests();
  const html = app.elements['tab-quests'].innerHTML;
  const head = html.match(/<div class="main-quest-head">[\s\S]*?&times;<\/button><\/div>/)[0];
  assert.ok(!head.includes('badge'));
  assert.match(html, /&times;<\/button><\/div><span class="badge">Completed<\/span>/);
});
