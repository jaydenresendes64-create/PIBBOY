// Streak quests done several times a day (the owner's ask, 2026-12-09): `perDay`
// taps, the day counts at the last one (one check-in, one reward), a tally from
// another day is 0, a mistaken tap can be taken back; a missed day says the run
// starts again with the best one kept, never "streak reset". Loading keeps it all
// in range, and older saves get their best run.
'use strict';

process.env.TZ = 'America/Toronto';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, FILES } = require('./helpers');

const quest = fields => Object.assign({ id: 'q5', questName: 'Five', title: 'Five times a day', progressType: 'streak', progress: 0,
  xp: 1000, completed: false, skillGains: [], bonus: [], streakTarget: 7, streakDays: 0, lastCheckIn: null, bestStreak: 0, perDay: 5 }, fields);

test('five taps a day: four count, the fifth is the day\'s check-in; tomorrow starts from 0', () => {
  const a = loadApp();
  const ST = a.ST;
  ST.app.state = ST.defaultState();
  a.setNow('2026-12-10T06:00:00');
  const q = quest();
  assert.equal(ST.perDay(q), 5);
  const results = [];
  for (let i = 0; i < 5; i++) results.push(ST.streakTap(q));
  assert.deepEqual(results, ['tally', 'tally', 'tally', 'tally', true]);
  assert.deepEqual([q.streakDays, q.lastCheckIn, q.tally], [1, '2026-12-10', undefined]);
  assert.equal(ST.tallyToday(q), 5, 'the day is done: 5/5');
  assert.equal(ST.streakTap(q), false, 'a sixth tap: nothing');
  a.setNow('2026-12-11T05:00:00');
  assert.equal(ST.tallyToday(q), 0);
  assert.equal(ST.streakTap(q), 'tally');
  assert.equal(ST.currentStreak(q), 1, 'a tap alone does not count the day');
});

test('a tally from another day counts as 0; a day left at 4/5 is a missed day', () => {
  const a = loadApp();
  const ST = a.ST;
  a.setNow('2026-12-10T21:00:00');
  const q = quest({ streakDays: 3, lastCheckIn: '2026-12-9', bestStreak: 3 });
  for (let i = 0; i < 4; i++) ST.streakTap(q);
  assert.equal(ST.tallyToday(q), 4);
  a.setNow('2026-12-11T08:00:00');
  assert.equal(ST.tallyToday(q), 0, 'yesterday\'s 4 taps are gone');
  assert.equal(ST.currentStreak(q), 0, '4 of 5: the day did not count');
  for (let i = 0; i < 5; i++) ST.streakTap(q);
  assert.deepEqual([q.streakDays, q.bestStreak], [1, 3], 'a new run, the best kept');
});

test('once a day without perDay, as before: one tap is the check-in', () => {
  const a = loadApp();
  a.setNow('2026-12-10T08:00:00');
  const q = quest({ perDay: undefined });
  delete q.perDay;
  assert.equal(a.ST.perDay(q), 1);
  assert.equal(a.ST.streakTap(q), true);
  assert.equal(q.streakDays, 1);
  assert.equal(a.ST.streakTap(q), false);
});

test('reaching the target on the last tap of the last day completes the quest once (its XP through award())', () => {
  const a = loadApp();
  const ST = a.ST;
  ST.app.state = ST.defaultState();
  const q = quest({ streakTarget: 2 });
  a.setNow('2026-12-10T08:00:00');
  for (let i = 0; i < 5; i++) ST.streakTap(q);
  a.setNow('2026-12-11T08:00:00');
  const results = [];
  for (let i = 0; i < 5; i++) results.push(ST.streakTap(q));
  assert.equal(results[4], 'target');
  assert.ok(ST.completeMain(q));
  assert.equal(ST.completeMain(q), null, 'paid once');
  assert.equal(ST.app.state.lifetimeXp, 1000);
  assert.equal(ST.app.state.history.filter(e => e.type === 'QUEST_COMPLETED').length, 1);
  assert.equal(ST.streakTap(q), false, 'completed: no more taps');
});

test('−1 takes a mistaken tap back, today only, never once the day counted', () => {
  const a = loadApp();
  const ST = a.ST;
  a.setNow('2026-12-10T08:00:00');
  const q = quest();
  assert.equal(ST.streakUntap(q), false, 'nothing to take back');
  ST.streakTap(q); ST.streakTap(q);
  assert.equal(ST.streakUntap(q), true);
  assert.equal(ST.tallyToday(q), 1);
  assert.equal(ST.streakUntap(q), true);
  assert.equal(ST.tallyToday(q), 0);
  assert.equal('tally' in q, false, 'none left: no tally kept');
  for (let i = 0; i < 5; i++) ST.streakTap(q);
  assert.equal(ST.streakUntap(q), false, 'the day counted: it stays');
  assert.equal(q.streakDays, 1);
});

test('the best run: kept on each check-in, at least the run held (older saves)', () => {
  const a = loadApp();
  const ST = a.ST;
  a.setNow('2026-12-10T08:00:00');
  const q = quest({ perDay: undefined, streakDays: 4, lastCheckIn: '2026-12-9', bestStreak: 2 });
  delete q.perDay;
  ST.streakTap(q);
  assert.deepEqual([q.streakDays, q.bestStreak], [5, 5]);
});

test('loading: perDay 2 to 10 (else once a day), the tally within the day\'s taps, the best run filled in', () => {
  const a = loadApp();
  const ST = a.ST;
  const doc = ST.defaultState();
  doc.quests.mains = [
    quest({ id: 'a', perDay: 99, tally: { date: '2026-12-10', n: 50 } }),
    quest({ id: 'b', perDay: 1, tally: { date: '2026-12-10', n: 1 } }),
    quest({ id: 'c', perDay: 'x' }),
    quest({ id: 'd', perDay: 3.4, tally: { date: 'nope', n: 1 } }),
    quest({ id: 'e', perDay: 4, tally: 'x' }),
    quest({ id: 'f', perDay: 4, tally: { date: '2026-12-10', n: -2 } }),
    // An older save: no best run, no perDay.
    { id: 'g', questName: '', title: 'Old', progressType: 'streak', progress: 0, xp: 10, completed: false, skillGains: [], bonus: [],
      streakTarget: 30, streakDays: 12, lastCheckIn: '2026-9-23' },
    // Not a streak: none of it.
    Object.assign(quest({ id: 'h', progressType: 'percent' }), { tally: { date: '2026-12-10', n: 2 } })
  ];
  const out = ST.sanitizeImported(JSON.parse(JSON.stringify(doc)));
  const m = id => a.plain(out.quests.mains.find(x => x.id === id));
  assert.deepEqual([m('a').perDay, m('a').tally], [10, { date: '2026-12-10', n: 9 }]);
  assert.deepEqual(['perDay' in m('b'), 'tally' in m('b')], [false, false]);
  assert.equal('perDay' in m('c'), false);
  assert.deepEqual([m('d').perDay, 'tally' in m('d')], [3, false]);
  assert.equal('tally' in m('e'), false);
  assert.equal('tally' in m('f'), false);
  assert.deepEqual([m('g').bestStreak, 'perDay' in m('g')], [12, false]);
  assert.deepEqual(['bestStreak' in m('h'), 'perDay' in m('h'), 'tally' in m('h')], [false, false, false]);
  assert.ok(ST.DATA_SCHEMA >= 4, 'an older version would check such a quest in with one tap');
});

// QUESTS drawn and tapped through events.js's own click listener.
function quests(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const a = loadApp({ files: FILES.events });
  a.setNow('2026-12-10T06:00:00');
  const ST = a.ST, clicks = [];
  ST.app.state = ST.defaultState();
  a.context.document.body.addEventListener = (type, fn) => { if (type === 'click') clicks.push(fn); };
  ST.events.setup();
  ST.storage.saveNow = () => Promise.resolve('ok');
  const html = () => a.elements['tab-quests'].innerHTML;
  // The button as drawn now (its attributes, greyed or not), tapped.
  a.tap = (action, id, key) => {
    const m = new RegExp('<button[^>]*data-action="' + action + '"[^>]*data-id="' + id + '"' + (key ? '[^>]*data-key="' + key + '"' : '') + '[^>]*>').exec(html());
    if (!m) return false;
    const attrs = {};
    for (const p of m[0].matchAll(/([\w-]+)="([^"]*)"/g)) attrs[p[1]] = p[2];
    const btn = { disabled: / disabled[ >]/.test(m[0]), getAttribute: k => (k in attrs ? attrs[k] : null), innerHTML: '',
      classList: { add() {} }, closest: sel => (sel === '#tab-quests' ? {} : null) };
    if (btn.disabled) return false;                               // a greyed button gets no tap
    clicks.forEach(fn => fn({ target: { id: '', closest: sel => (sel === '[data-action]' ? btn : null) } }));
    return true;
  };
  a.html = html;
  return a;
}

test('in QUESTS: the day\'s taps as lights by the ○ ("3/5 today"), each tap counts (no XP), the fifth is the check-in; −1 takes one back', t => {
  const a = quests(t), ST = a.ST, s = ST.app.state;
  s.quests.mains = [quest({ id: 'q5', streakTarget: 7 })];
  ST.render.renderQuests();
  assert.match(a.html(), /<span class="streak-tally" data-tally="q5" tabindex="-1"><span class="tally-pips" aria-hidden="true">(<span class="tally-pip"><\/span>){5}<\/span><span class="tally-n">0\/5 today<\/span><\/span><span class="row-break"><\/span><span class="streak-days">Day 0 \/ 7<\/span>/);
  assert.match(a.html(), /aria-label="One more for today, 1 of 5: Five"/);
  assert.match(a.html(), /5 times a day · tap after each/);
  assert.doesNotMatch(a.html(), /data-action="main-untap"/, 'nothing to take back yet');
  const history0 = s.history.length;
  for (let i = 1; i <= 3; i++) { a.setNow('2026-12-10T0' + (6 + i) + ':00:00'); a.tap('main-checkin', 'q5'); }
  assert.match(a.html(), /<span class="streak-tally[^"]*"[^>]*>.*?(<span class="tally-pip on"><\/span>){3}(<span class="tally-pip"><\/span>){2}<\/span><span class="tally-n">3\/5 today<\/span>/);
  assert.equal(s.history.length, history0, 'a tap that only counts pays nothing');
  assert.equal(s.lifetimeXp, 0);
  assert.match(a.html(), /data-action="main-untap" data-id="q5" aria-label="Take one back: Five">&minus;1<\/button>/);
  a.tap('main-untap', 'q5');
  assert.match(a.html(), /2\/5 today/);
  for (let i = 0; i < 3; i++) { a.setNow('2026-12-10T1' + i + ':00:00'); a.tap('main-checkin', 'q5'); }
  assert.equal(s.quests.mains[0].streakDays, 1, 'the fifth: the day counts');
  assert.equal(s.history.filter(e => e.type === 'STREAK_CHECKIN').length, 1, 'one check-in in the history');
  t.mock.timers.tick(1000);                                      // the check's animation, then the list again
  assert.match(a.html(), /Day 1 \/ 7/);
  assert.match(a.html(), /Today done, 5\/5/);
  assert.match(a.html(), /data-action="main-checkin" data-id="q5" disabled/);
  assert.doesNotMatch(a.html(), /data-action="main-untap"/);
});

test('a quick double tap counts one; a tap 0.7 s later counts again', t => {
  const a = quests(t), ST = a.ST, s = ST.app.state;
  s.quests.mains = [quest({ id: 'q5' })];
  ST.render.renderQuests();
  a.tap('main-checkin', 'q5');
  a.tap('main-checkin', 'q5');                                   // the second tap of a double tap, same moment
  a.setNow('2026-12-10T06:00:00.300');
  a.tap('main-checkin', 'q5');                                   // 0.3 s later: still the same tap
  assert.equal(ST.tallyToday(s.quests.mains[0]), 1);
  a.setNow('2026-12-10T06:00:01');
  a.tap('main-checkin', 'q5');
  assert.equal(ST.tallyToday(s.quests.mains[0]), 2);
});

test('a missed day: "New run today · best N days", never "streak reset"', t => {
  const a = quests(t), ST = a.ST, s = ST.app.state;
  s.quests.mains = [quest({ id: 'q5', streakDays: 4, lastCheckIn: '2026-12-7', bestStreak: 6 }),
    Object.assign(quest({ id: 'q1', streakDays: 1, lastCheckIn: '2026-12-1', bestStreak: 1 }), { perDay: undefined })];
  delete s.quests.mains[1].perDay;
  ST.render.renderQuests();
  assert.match(a.html(), /New run today · best 6 days/);
  assert.match(a.html(), /New run today · best 1 day /);
  assert.doesNotMatch(a.html(), /streak reset|Missed a day/i);
});

test('the add form: "times a day" with the streak\'s days; 5 makes a quest done five times a day', t => {
  const a = quests(t), ST = a.ST, s = ST.app.state;
  ST.render.renderQuests();
  assert.match(a.html(), /id="new-main-perday" value="1" min="1" max="10" aria-label="Times a day"><span>times a day<\/span>/);
  const val = { 'new-main-questname': 'A quest', 'new-main-objective': 'Five a day', 'new-main-xp': '1000', 'new-main-type': 'streak',
    'new-main-days': '7', 'new-main-perday': '5' };
  Object.keys(val).forEach(id => { a.context.document.getElementById(id).value = val[id]; });
  a.context.document.getElementById('add-main-btn');
  const clicks = [];
  a.context.document.body.addEventListener = (type, fn) => { if (type === 'click') clicks.push(fn); };
  ST.events.setup();
  clicks.forEach(fn => fn({ target: { id: 'add-main-btn', closest: () => null } }));
  const m = s.quests.mains[s.quests.mains.length - 1];
  assert.deepEqual([m.progressType, m.streakTarget, m.perDay, m.bestStreak], ['streak', 7, 5, 0]);
  a.context.document.getElementById('new-main-perday').value = '1';
  ['new-main-questname', 'new-main-objective'].forEach(id => { a.context.document.getElementById(id).value = 'Once'; });
  clicks.forEach(fn => fn({ target: { id: 'add-main-btn', closest: () => null } }));
  assert.equal('perDay' in s.quests.mains[s.quests.mains.length - 1], false, 'once a day: no perDay saved');
});

test('after midnight, last night left at 4/5: the tap asks which day; "Last night" checks it in and the run goes on', t => {
  const a = quests(t), ST = a.ST, s = ST.app.state;
  s.quests.mains = [quest({ id: 'q5', streakDays: 2, lastCheckIn: '2026-12-9', bestStreak: 2 })];
  for (let i = 0; i < 4; i++) { a.setNow('2026-12-10T1' + (2 + i) + ':00:00'); ST.streakTap(s.quests.mains[0]); }
  a.setNow('2026-12-11T00:20:00');                               // the last one, after midnight
  const q = s.quests.mains[0];
  assert.equal(ST.lastNight(q), 4);
  assert.equal(ST.currentStreak(q), 2, 'yesterday still counts as the run\'s last day until today ends');
  ST.render.renderQuests();
  assert.match(a.html(), /Last night 4\/5, open until 4:00/);
  assert.doesNotMatch(a.html(), /New run today/, 'not a missed day while last night is open');
  a.tap('main-checkin', 'q5');
  assert.match(a.html(), /<div class="tally-ask" data-ask="q5" tabindex="-1"><span>Last night: 4\/5\. This one is for<\/span><button data-action="main-tap-when" data-id="q5" data-key="night">Last night<\/button><button data-action="main-tap-when" data-id="q5" data-key="today">Today<\/button><\/div>/);
  assert.deepEqual([ST.tallyToday(q), q.tally.n], [0, 4], 'asking changes nothing');
  a.tap('main-tap-when', 'q5');                                  // the first: "Last night"
  assert.deepEqual([q.streakDays, q.lastCheckIn, q.bestStreak, 'tally' in q], [3, '2026-12-10', 3, false]);
  assert.equal(s.history.filter(e => e.type === 'STREAK_CHECKIN').length, 1);
  t.mock.timers.tick(1000);
  assert.doesNotMatch(a.html(), /tally-ask/);
  a.setNow('2026-12-11T09:00:00');
  assert.deepEqual([ST.currentStreak(q), ST.tallyToday(q), ST.lastNight(q)], [3, 0, 0], 'today starts from 0, the run at 3');
});

test('"Today" counts the tap for the new day (an early first one); after 4:00, or with last night done, nothing is asked', t => {
  const a = quests(t), ST = a.ST, s = ST.app.state;
  s.quests.mains = [quest({ id: 'q5' }), quest({ id: 'q6' })];
  const [q, q6] = s.quests.mains;
  a.setNow('2026-12-10T20:00:00');
  for (let i = 0; i < 4; i++) ST.streakTap(q);
  for (let i = 0; i < 5; i++) ST.streakTap(q6);                  // q6: last night done
  a.setNow('2026-12-11T03:10:00');
  ST.render.renderQuests();
  a.tap('main-checkin', 'q5');
  assert.equal(a.tap('main-tap-when', 'q5', 'today'), true);
  assert.deepEqual([q.tally.date, q.tally.n, q.lastCheckIn], ['2026-12-11', 1, null], 'today\'s first; last night stays short');
  assert.doesNotMatch(a.html(), /tally-ask/, 'answered: the question goes');
  assert.equal(s.history.length, 0, 'a tap that only counts pays nothing');
  assert.equal(ST.lastNight(q6), 0, 'last night done: no question');
  assert.equal(ST.streakTap(q6, false), 'tally');
  a.setNow('2026-12-12T04:10:00');
  for (let i = 0; i < 3; i++) ST.streakTap(q);
  a.setNow('2026-12-13T04:00:00');
  assert.equal(ST.lastNight(q), 0, 'from 4:00 the night is closed');
  assert.equal(ST.streakTap(q, true), false, '"Last night" then does nothing');
});

test('"Last night" after a missed day before it starts a run of 1; the double tap on −1 takes one back', t => {
  const a = quests(t), ST = a.ST, s = ST.app.state;
  s.quests.mains = [quest({ id: 'q5', streakDays: 4, lastCheckIn: '2026-12-7', bestStreak: 4 })];
  const q = s.quests.mains[0];
  a.setNow('2026-12-10T22:00:00');
  for (let i = 0; i < 4; i++) ST.streakTap(q);
  a.setNow('2026-12-11T01:00:00');
  assert.equal(ST.streakTap(q, true), true);
  assert.deepEqual([q.streakDays, q.lastCheckIn, q.bestStreak], [1, '2026-12-10', 4]);
  a.setNow('2026-12-11T10:00:00');
  ST.render.renderQuests();
  a.tap('main-checkin', 'q5');
  a.setNow('2026-12-11T10:00:01');
  a.tap('main-checkin', 'q5');
  a.setNow('2026-12-11T10:00:02');
  a.tap('main-checkin', 'q5');
  assert.equal(ST.tallyToday(q), 3);
  a.tap('main-untap', 'q5');
  a.tap('main-untap', 'q5');                                     // the second tap of a double tap
  assert.equal(ST.tallyToday(q), 2, 'one taken back');
  a.setNow('2026-12-11T10:00:03');
  a.tap('main-untap', 'q5');
  assert.equal(ST.tallyToday(q), 1, 'a later −1 is meant');
});

test('after a tap that counted, the focus goes to the count, not back to the ○ (a held key would tap on)', t => {
  const a = quests(t), ST = a.ST, s = ST.app.state;
  s.quests.mains = [quest({ id: 'q5' })];
  ST.render.renderQuests();
  const focused = [];
  a.elements['tab-quests'].querySelector = sel => ({ focus() { focused.push(sel); }, disabled: false });
  a.tap('main-checkin', 'q5');
  assert.deepEqual(focused, ['[data-tally="q5"]']);
});
