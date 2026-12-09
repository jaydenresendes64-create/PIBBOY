// Nothing the owner does is lost (2026-12-09): a tap in QUESTS while a check
// plays waits its turn instead of being dropped; the journal box and a
// proposal waiting for Accept come back after iOS closes the app; and when a
// backup is due, VITALS has a line with its button, one tap to hand it over.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, sharedStorage, FILES } = require('./helpers');

// The app with events.js, its click and input listeners caught.
const timed = new WeakSet();
function open(t, options) {
  if (!timed.has(t)) { t.mock.timers.enable({ apis: ['setTimeout'] }); timed.add(t); }
  const a = loadApp(Object.assign({ files: FILES.events }, options || {}));
  a.setNow('2026-12-10T08:00:00');
  const ST = a.ST, clicks = [], inputs = [];
  if (!(options && options.keepState)) ST.app.state = ST.defaultState();
  a.context.document.body.addEventListener = (type, fn) => {
    if (type === 'click') clicks.push(fn);
    if (type === 'input') inputs.push(fn);
  };
  ST.events.setup();
  ST.storage.saveNow = () => Promise.resolve('ok');
  a.clickId = id => clicks.forEach(fn => fn({ target: { id, closest: () => null } }));
  a.type = (id, value) => {
    const box = a.context.document.getElementById(id);
    box.value = value;
    inputs.forEach(fn => fn({ target: box }));
  };
  // QUESTS: the button as drawn now, tapped (a greyed one gets no tap).
  a.quests = () => a.elements['tab-quests'].innerHTML;
  const buttonFrom = tag => {
    const attrs = {};
    for (const p of tag.matchAll(/([\w-]+)="([^"]*)"/g)) attrs[p[1]] = p[2];
    return { disabled: / disabled[ >]/.test(tag), getAttribute: k => (k in attrs ? attrs[k] : null), innerHTML: '',
      classList: { add() {} }, closest: sel => (sel === '#tab-quests' ? {} : null) };
  };
  a.elements['tab-quests'] = a.context.document.getElementById('tab-quests');
  a.elements['tab-quests'].querySelectorAll = () => [...a.quests().matchAll(/<button[^>]*data-action="[^"]*"[^>]*>/g)].map(m => buttonFrom(m[0]));
  a.tap = (action, id) => {
    const m = new RegExp('<button[^>]*data-action="' + action + '"[^>]*data-id="' + id + '"[^>]*>').exec(a.quests());
    if (!m) return false;
    const btn = buttonFrom(m[0]);
    if (btn.disabled) return false;
    clicks.forEach(fn => fn({ target: { id: '', closest: sel => (sel === '[data-action]' ? btn : null) } }));
    return true;
  };
  return a;
}

test('QUESTS: a daily tapped while another\'s check plays is ticked right after it, not dropped', t => {
  const a = open(t), ST = a.ST, s = ST.app.state;
  ST.render.renderQuests();
  assert.equal(a.tap('daily-toggle', 'd1'), true);
  assert.equal(a.tap('daily-toggle', 'd2'), true);              // while d1's check plays
  assert.deepEqual(Array.from(s.quests.daily, d => ST.dailyDoneToday(d)), [true, false, false], 'waiting its turn');
  t.mock.timers.tick(600);                                       // d1's check over: d2's runs
  assert.deepEqual(Array.from(s.quests.daily, d => ST.dailyDoneToday(d)), [true, true, false]);
  assert.equal(s.history.filter(e => e.type === 'DAILY_DONE').length, 2);
  t.mock.timers.tick(600);
  assert.equal(s.history.filter(e => e.type === 'DAILY_DONE').length, 2, 'nothing more');
});

test('QUESTS: a double tap on the ○ that\'s playing, or on one already waiting, runs once', t => {
  const a = open(t), ST = a.ST, s = ST.app.state;
  ST.render.renderQuests();
  a.tap('daily-toggle', 'd1');
  a.tap('daily-toggle', 'd1');                                   // the same, playing: a double tap
  a.tap('daily-toggle', 'd3');
  a.tap('daily-toggle', 'd3');                                   // already waiting
  t.mock.timers.tick(600);
  t.mock.timers.tick(600);
  assert.deepEqual(Array.from(s.quests.daily, d => ST.dailyDoneToday(d)), [true, false, true]);
  assert.equal(s.history.filter(e => e.type === 'DAILY_DONE').length, 2);
});

test('QUESTS: a tap that waited on a button that\'s gone when its turn comes does nothing', t => {
  const a = open(t), ST = a.ST, s = ST.app.state;
  ST.render.renderQuests();
  a.tap('daily-toggle', 'd1');
  a.tap('daily-toggle', 'd2');
  s.quests.daily = s.quests.daily.filter(d => d.id !== 'd2');    // gone meanwhile (another window's save)
  t.mock.timers.tick(600);
  assert.equal(s.history.filter(e => e.type === 'DAILY_DONE').length, 1);
});

test('LOG: the journal box is kept as it\'s typed, and comes back after the app was closed', t => {
  const shared = sharedStorage();
  const a = open(t, { shared });
  a.ST.render.renderLog();
  a.type('log-input', 'Went for a run, then read a book');
  const b = open(t, { shared });                                 // iOS closed it: opened again
  b.ST.render.renderLog();
  assert.equal(b.context.document.getElementById('log-input').value, 'Went for a run, then read a book');
  b.type('log-input', '   ');                                    // emptied: nothing kept
  const c = open(t, { shared });
  c.ST.render.renderLog();
  assert.equal(c.context.document.getElementById('log-input').value, '');
});

test('LOG: a proposal waiting for Accept comes back with its text; Accept pays it once and forgets it', t => {
  const shared = sharedStorage();
  const a = open(t, { shared });
  a.ST.render.renderLog();
  a.type('log-input', 'Went to the gym');
  a.clickId('analyze-btn');
  assert.match(a.context.document.getElementById('proposal-area').innerHTML, /Accept/);
  assert.equal(a.context.document.getElementById('log-input').value, '', 'the box is emptied, as before');
  const b = open(t, { shared });                                 // closed before Accept, opened again
  assert.equal(b.ST.app.pendingProposal.text, 'Went to the gym');
  b.ST.render.renderLog();
  assert.match(b.context.document.getElementById('proposal-area').innerHTML, /\+\d+ XP[\s\S]*Accept/);
  assert.equal(b.context.document.getElementById('log-input').value, '', 'the text is the proposal\'s, not back in the box');
  b.clickId('accept-proposal-btn');
  const s = b.ST.app.state;
  assert.equal(s.log.length, 1);
  assert.equal(s.log[0].text, 'Went to the gym');
  assert.equal(s.history.filter(e => e.type === 'JOURNAL_ENTRY').length, 1);
  b.clickId('accept-proposal-btn');                              // a second tap: nothing
  assert.equal(s.log.length, 1);
  const c = open(t, { shared });
  assert.equal(c.ST.app.pendingProposal, null, 'accepted: forgotten');
});

test('LOG: Reject forgets the proposal; a kept one that can\'t be read is dropped; its XP is checked again', t => {
  const shared = sharedStorage();
  const a = open(t, { shared });
  a.ST.render.renderLog();
  a.type('log-input', 'Read a book');
  a.clickId('analyze-btn');
  a.clickId('reject-proposal-btn');
  assert.equal(open(t, { shared }).ST.app.pendingProposal, null);
  shared.items.set('status_terminal_log_pending', '{not json');
  assert.equal(open(t, { shared }).ST.app.pendingProposal, null);
  shared.items.set('status_terminal_log_pending', JSON.stringify({ text: 'x', xp: 99999, reason: 'r', skillGains: [{ skill: 'NOPE', amount: 9 }] }));
  const p = open(t, { shared }).ST.app.pendingProposal;
  assert.deepEqual([p.xp, p.skillGains.length, p.source], [150, 0, 'offline'], 'kept like a new proposal: within its limits');
});

test('VITALS: a backup due shows a line with "Back up"; one tap hands the file over, then the line is gone', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const a = loadApp({ files: FILES.vitals.concat(['js/events.js']) });
  a.setNow('2026-12-10T08:00:00');
  const ST = a.ST, clicks = [];
  ST.app.state = ST.defaultState();
  a.context.document.body.addEventListener = (type, fn) => { if (type === 'click') clicks.push(fn); };
  ST.events.setup();
  ST.vitals.init();
  ST.storage.saveNow = () => Promise.resolve('ok');
  const shares = [];
  ST.storage.exportFile = () => new Promise(resolve => shares.push(resolve));
  const vitals = () => { ST.vitals.render(); return a.elements['tab-vitals'].innerHTML; };
  const tapVital = vital => clicks.forEach(fn => fn({ target: { closest: sel => (sel === '[data-vital]' ? { disabled: false, getAttribute: k => (k === 'data-vital' ? vital : null) } : null) } }));
  const s = ST.app.state;
  s.lifetimeXp = 500;                                            // something to lose: a backup is due
  ST.logVitals();
  assert.match(vitals(), /<div class="backup-step"><span class="next-text">BACKUP: none yet<\/span><button class="vital-btn" data-vital="backup">Back up<\/button><\/div>/);
  s.lastBackup = '2026-11-17';
  assert.match(vitals(), /BACKUP: last one 23 days ago/);
  tapVital('backup');
  tapVital('backup');                                            // a double tap: one share sheet
  assert.equal(shares.length, 1);
  shares[0](true);
  await a.settle();
  assert.equal(s.lastBackup, '2026-12-10');
  assert.doesNotMatch(a.elements['tab-vitals'].innerHTML, /backup-step/, 'drawn again without it');
  s.lastBackup = '2026-12-1';
  assert.doesNotMatch(vitals(), /backup-step/, 'not due: no line');
  ST.vitals.stop(); ST.trials.stop();
});

test('two windows: a proposal accepted in one can\'t be accepted again in the other; Reject there leaves a newer one alone', t => {
  const shared = sharedStorage();
  const a = open(t, { shared });
  a.ST.render.renderLog();
  a.type('log-input', 'Went to the gym');
  a.clickId('analyze-btn');
  const b = open(t, { shared });                                 // a second window, same storage
  b.ST.app.state = JSON.parse(JSON.stringify(a.ST.app.state));
  b.ST.render.renderLog();
  assert.match(b.context.document.getElementById('proposal-area').innerHTML, /Accept/);
  a.clickId('accept-proposal-btn');                              // paid in the first
  b.clickId('accept-proposal-btn');                              // stale in the second: nothing
  assert.equal(b.ST.app.state.log.length, 0);
  assert.equal(b.ST.app.state.history.filter(e => e.type === 'JOURNAL_ENTRY').length, 0);
  assert.equal(b.context.document.getElementById('proposal-area').innerHTML, '', 'its card is gone');
  // A newer proposal in the first; the second's old card rejected: the newer one stays kept.
  a.type('log-input', 'Read a book');
  a.clickId('analyze-btn');
  b.ST.app.pendingProposal = Object.assign({}, a.ST.app.pendingProposal, { id: 'old' });
  b.clickId('reject-proposal-btn');
  assert.notEqual(shared.items.get('status_terminal_log_pending'), undefined);
  assert.equal(JSON.parse(shared.items.get('status_terminal_log_pending')).text, 'Read a book');
});

test('the draft comes back once, when the app opens: a redraw later doesn\'t put another window\'s draft in this box', t => {
  const shared = sharedStorage();
  const b = open(t, { shared });
  b.ST.render.renderLog();
  const a = open(t, { shared });
  a.ST.render.renderLog();
  a.type('log-input', 'typed in the other window');
  b.ST.render.renderLog();                                       // redrawn (another window's save adopted)
  assert.equal(b.context.document.getElementById('log-input').value, '');
});

test('a backup made from Settings takes the VITALS line away too', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const a = loadApp({ files: FILES.vitals.concat(['js/events.js']) });
  a.setNow('2026-12-10T08:00:00');
  const ST = a.ST, clicks = [];
  ST.app.state = ST.defaultState();
  a.context.document.body.addEventListener = (type, fn) => { if (type === 'click') clicks.push(fn); };
  ST.events.setup();
  ST.vitals.init();
  ST.storage.saveNow = () => Promise.resolve('ok');
  ST.storage.exportFile = () => Promise.resolve(true);
  ST.app.state.lifetimeXp = 500;
  ST.logVitals();
  ST.vitals.render();
  assert.match(a.elements['tab-vitals'].innerHTML, /backup-step/);
  clicks.forEach(fn => fn({ target: { id: 'export-btn', closest: () => null } }));
  await a.settle();
  assert.doesNotMatch(a.elements['tab-vitals'].innerHTML, /backup-step/);
  ST.vitals.stop(); ST.trials.stop();
});
