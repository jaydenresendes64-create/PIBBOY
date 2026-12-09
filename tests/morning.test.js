// The morning path (js/vitals.js): VITALS' cards in the order that matters
// today, the sliders starting from the last check-in, the folded check-in's
// field report and next step, and "Check-in first" (some tabs wait).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, FILES } = require('./helpers');

const EVIL = '"><img src=x onerror=alert(1)>';

function app(setup) {
  const a = loadApp({ files: FILES.vitals });
  a.setNow('2026-10-10T08:00:00');
  a.ST.app.state = a.ST.defaultState();
  if (setup) setup(a.ST, a.ST.app.state, a);
  return a;
}
function vitals(a) {
  a.ST.vitals.render();
  a.ST.vitals.stop();
  a.ST.trials.stop();
  return a.elements['tab-vitals'].innerHTML;
}
// A check-in logged on an earlier day.
function logOn(a, day, levels) {
  a.setNow(day + 'T08:00:00');
  Object.keys(levels || {}).forEach(k => a.ST.setVital(k, levels[k]));
  a.ST.logVitals();
  a.setNow('2026-10-10T08:00:00');
}

test('the cards\' order: the check-in first, the urge decoder after a high craving or while a timer runs, the streak the day before a milestone', () => {
  const fresh = app();
  assert.deepEqual(fresh.plain(fresh.ST.vitals.order()), ['checkin', 'streak', 'urge']);

  const craving = app((ST, s, a) => logOn(a, '2026-10-09', { craving: 7 }));
  assert.deepEqual(craving.plain(craving.ST.vitals.order()), ['urge', 'checkin', 'streak']);
  const html = vitals(craving);
  assert.ok(html.indexOf('id="urge-card"') < html.indexOf('Today’s check-in'));
  assert.ok(html.indexOf('Today’s check-in') < html.indexOf('streak-card'));
  craving.ST.setVital('craving', 2);
  craving.ST.logVitals();                                       // today's craving is low: back to normal
  assert.equal(craving.ST.vitals.order()[0], 'checkin');

  const old = app((ST, s, a) => logOn(a, '2026-10-07', { craving: 9 }));     // not yesterday's
  assert.equal(old.ST.vitals.order()[0], 'checkin');
  const timer = app(ST => ST.startUrge('ANGRY'));
  assert.equal(timer.ST.vitals.order()[0], 'urge');

  // Day 7 (6 full days): the 7-day milestone is tomorrow.
  const soon = app(ST => ST.setCleanStart('2026-10-4'));
  assert.deepEqual(soon.plain(soon.ST.vitals.order()), ['streak', 'checkin', 'urge']);
  assert.match(vitals(soon), /^<div class="sub-tabs">[\s\S]*?<\/div><div class="vital-card streak-card">[\s\S]*Day 7\. Tomorrow: \+150 XP\./);
  const day8 = app(ST => ST.setCleanStart('2026-10-3'));
  assert.equal(day8.ST.vitals.order()[0], 'checkin');
  const restart = app(ST => { ST.setCleanStart('2026-10-4'); ST.logLapse(); });
  assert.equal(restart.ST.vitals.order()[0], 'checkin');
});

test('the sliders start from the last check-in, shown above them; 5 without one', () => {
  const none = vitals(app());
  assert.doesNotMatch(none, /Yesterday|Last check-in/);
  assert.match(none, /id="vr-energy" data-key="energy" min="0" max="10" step="1" value="5"/);

  const a = app((ST, s, a) => logOn(a, '2026-10-09', { energy: 4, sleep: 3, craving: 7, mood: 8 }));
  const html = vitals(a);
  assert.match(html, /Yesterday · energy 4 · sleep 3 · craving 7/);
  assert.match(html, /id="vr-mood" data-key="mood" min="0" max="10" step="1" value="8"/);
  a.ST.setVital('energy', 6);                                    // today's entry: the rest from yesterday
  const today = a.ST.vitalsToday(false);
  assert.deepEqual(a.plain([today.energy, today.mood, today.sleep, today.craving, today.pulse, today.radN]), [6, 8, 3, 7, null, 0]);

  const older = app((ST, s, a) => {
    logOn(a, '2026-10-06', { energy: 2 });
    a.setNow('2026-10-08T08:00:00'); ST.setVital('energy', 9);   // moved, never logged: not a check-in
    a.setNow('2026-10-10T08:00:00');
  });
  assert.match(vitals(older), /Last check-in, Oct 6 · energy 2 · sleep 5 · craving 5/);
  assert.equal(older.ST.lastCheckIn().ago, 4);
});

test('logged: the check-in folds into one line, a field report from the state and the next step', () => {
  const a = app((ST, s) => {
    ST.setCleanStart('2026-9-30');                               // day 11: 10 full days, 4 to 14
    s.quests.daily[0].lastDate = '2026-10-10';                   // 1 of 3 dailies done
    ST.setVital('sleep', 2); ST.setVital('craving', 6);
    ST.logVitals();
  });
  // Where the day stands (the levels themselves are read in STATUS, js/insight.js). Sleep 2 is a
  // low day: one daily is enough, nothing else is counted.
  const report = a.ST.vitals.fieldReport();
  assert.equal(report, 'Low battery day: a daily done, that\u2019s enough. The rest can wait.');
  const html = vitals(a);
  assert.match(html, /CHECK-IN · DONE ✓ · energy 5 · sleep 2 · craving 6/);
  assert.match(html, /STATUS \/\/<\/span> Sleep 2, [^.<]+\. Craving 6, [^.<]+\.<\/p>/);
  assert.match(html, /PRIORITY \/\/<\/span> Sleep, at 2[\s\S]*?ACTION \/\/<\/span> [^<]+<\/p>[\s\S]*?FIELD REPORT \/\/<\/span> Low battery day/);
  assert.match(html, /NEXT: Learn or study something <span class="next-kind">daily<\/span><\/span><button class="vital-btn hot" data-vital="next-done" data-id="d2" aria-label="Done: Learn or study something">Done ✓<\/button>/);
  assert.doesNotMatch(html, /trial ready|data-vital="go"/);       // no trial on a low day
  assert.doesNotMatch(html, /class="vital-range"/);              // folded
  a.ST.app.vitalsEdit = true;                                    // Edit check-in: the sliders again
  assert.match(vitals(a), /class="vital-range"[\s\S]*data-vital="checkin-fold">Done ✓/);

  // Steady, everything done, no run started: a short report.
  const calm = app((ST, s) => {
    s.quests.daily.forEach(d => { d.lastDate = '2026-10-10'; });
    ST.TRIALS.forEach(t => ST.logTrial(t.id, 10));
    ST.logVitals();
  });
  assert.equal(calm.ST.vitals.fieldReport(), 'INT 5 · TRAIN 15/300. Dailies done.');
  assert.equal(calm.ST.vitals.nextStep(), null);
  assert.doesNotMatch(vitals(calm), /NEXT:/);
});

test('the field report on a usual day counts what is left; on a low day (sleep, energy or mood at 3 or under) one daily is enough', () => {
  const usual = app((ST, s) => {
    ST.setCleanStart('2026-9-30');
    s.quests.daily[0].lastDate = '2026-10-10';
    ST.setVital('sleep', 4); ST.setVital('energy', 4); ST.setVital('mood', 4); ST.setVital('tension', 9);
    ST.logVitals();
  });
  assert.equal(usual.ST.vitals.lowDay(), false, '4 is not low; a high tension is not a low battery');
  const calm = app(ST => { ['tension', 'craving', 'hunger'].forEach(k => ST.setVital(k, 0)); ST.logVitals(); });
  assert.equal(calm.ST.vitals.lowDay(), false, 'low tension, craving or hunger is not a low battery');
  assert.match(calm.ST.vitals.fieldReport(), /^INT 5 · TRAIN 15\/300\. 3 dailies left\. 5 trials ready\./);
  assert.equal(usual.ST.vitals.fieldReport(), 'INT 5 · TRAIN 15/300. 2 dailies left. 5 trials ready. Chem-free day 11 (4 to 14).');
  ['sleep', 'energy', 'mood'].forEach(k => {
    const low = app(ST => { ST.setVital(k, 3); ST.logVitals(); });
    assert.equal(low.ST.vitals.lowDay(), true, k + ' 3');
    assert.equal(low.ST.vitals.fieldReport(), 'Low battery day: one daily is enough. The rest can wait.', k);
  });
  const notLogged = app(ST => { ST.setVital('sleep', 1); });     // moved, not logged: not a check-in yet
  assert.equal(notLogged.ST.vitals.lowDay(), false);
  const noDailies = app((ST, s) => { s.quests.daily = []; ST.setVital('mood', 2); ST.logVitals(); });
  assert.equal(noDailies.ST.vitals.fieldReport(), 'Low battery day: take it easy. The rest can wait.');
});

test('the day\'s three counters stay in sight under the folded check-in (the rad level\'s card): a tap on + any time of the day, still logged', () => {
  const a = app(ST => { ST.logVitals(); ST.stepRads('N', 1); ST.stepRads('N', 1); ST.stepRads('T', 1); });
  const html = vitals(a);
  assert.match(html, /CHECK-IN · DONE ✓[\s\S]*?<span>RADS \/\/ type N<\/span>[\s\S]*?<span class="count-num">2<\/span><button class="step-btn" data-vital="rad" data-key="N" data-dir="1"/);
  assert.match(html, /<span>RADS \/\/ type T<\/span>[\s\S]*?<span class="count-num">1<\/span>/);
  assert.match(html, /<span>RADS \/\/ type C<\/span>[\s\S]*?<span class="count-num">0<\/span>/);
  assert.match(html, /Tap \+ each time, any time of the day\. It saves on its own\./);
  assert.doesNotMatch(html, /class="vital-range"/);               // still folded
  a.setNow('2026-10-10T22:30:00');                               // the evening: one more
  a.ST.stepRads('N', 1);
  const e = a.ST.vitalsToday(false);
  assert.deepEqual([e.radN, e.radT, e.logged], [3, 1, true]);
  a.setNow('2026-10-11T07:00:00');                               // a new day starts from 0
  a.ST.stepRads('T', 1);
  assert.deepEqual([a.ST.vitalsToday(false).radN, a.ST.vitalsToday(false).radT], [0, 1]);
});

test('the next step: the daily quest left longest first, even with trials ready; then a ready trial, never on a low day', () => {
  const a = app((ST, s) => {
    s.quests.daily[0].lastDate = '2026-10-9';
    s.quests.daily[1].lastDate = '2026-10-2';                    // left longest
    s.quests.daily[2].lastDate = '2026-10-10';                   // done today
    ST.logVitals();                                              // levels at 5: a usual day
  });
  assert.equal(a.ST.trialsDue(), 5, 'five trials ready');
  assert.deepEqual(a.plain(a.ST.vitals.nextStep()), { kind: 'daily', id: 'd2', name: 'Learn or study something' });
  a.ST.app.state.quests.daily[0].lastDate = null;                // never done: first
  assert.equal(a.ST.vitals.nextStep().id, 'd1');
  a.ST.app.state.quests.daily.forEach(d => { d.lastDate = '2026-10-10'; });   // every daily done: a trial
  assert.deepEqual(a.plain(a.ST.vitals.nextStep()), { kind: 'trial', id: 'pushups', name: 'Push-ups' });
  assert.match(vitals(a), /NEXT: Push-ups <span class="next-kind">trial ready<\/span><\/span><button class="vital-btn hot" data-vital="go" data-key="trial" data-id="pushups">Go<\/button>/);
  a.ST.setVital('energy', 3);                                    // the same day, energy now 3: a low day
  assert.equal(a.ST.vitals.nextStep(), null);
  assert.doesNotMatch(vitals(a), /NEXT:/);
  a.ST.TRIALS.forEach(t => a.ST.logTrial(t.id, 10));
  a.ST.setVital('energy', 5);
  assert.equal(a.ST.vitals.nextStep(), null, 'nothing ready');
});

// VITALS and QUESTS together (events.js loaded): taps through their own click listeners, the
// toasts and the saves counted.
function both(t, stayStill) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const a = loadApp({ files: FILES.vitals.concat(['js/events.js']) });
  a.setNow('2026-10-10T08:00:00');
  const ST = a.ST, clicks = [], toasts = [];
  ST.app.state = ST.defaultState();
  a.context.document.body.addEventListener = (type, fn) => { if (type === 'click') clicks.push(fn); };
  ST.events.setup();
  ST.vitals.init();
  if (stayStill) ST.stayStill = () => true;                     // the phone's Reduce Motion
  a.saves = 0;
  ST.storage.saveNow = () => { a.saves++; return Promise.resolve('ok'); };
  ST.render.showXpToast = xp => toasts.push(xp);
  a.toasts = toasts;
  const button = attrs => ({ disabled: false, getAttribute: k => attrs[k] || null, closest: () => null, innerHTML: '', classList: { add() {} } });
  a.tapVital = (vital, id) => clicks.forEach(fn => fn({ target: { closest: sel => (sel === '[data-vital]' ? button({ 'data-vital': vital, 'data-id': id }) : null) } }));
  a.tapAction = (action, id) => clicks.forEach(fn => fn({ target: { id: '', closest: sel => (sel === '[data-action]' ? button({ 'data-action': action, 'data-id': id }) : null) } }));
  a.onScreen = () => (/data-vital="next-done" data-id="(d\d)"/.exec(a.elements['tab-vitals'].innerHTML) || [])[1];
  return a;
}

test('"Done ✓" on the NEXT line ticks the daily like its ○ in QUESTS (its reward through award(), a toast, saved), then NEXT moves on', t => {
  const a = both(t), ST = a.ST, s = ST.app.state;
  ST.logVitals();
  const xp0 = s.lifetimeXp, history0 = s.history.length;
  assert.match(vitals(a), /NEXT: Move your body [\s\S]*?data-vital="next-done" data-id="d1"/);
  a.tapVital('next-done', 'd1');
  assert.equal(ST.dailyDoneToday(s.quests.daily[0]), true);
  assert.equal(s.history.length, history0 + 1);
  assert.equal(s.history[s.history.length - 1].type, 'DAILY_DONE');
  assert.equal(s.lifetimeXp - xp0, s.history[s.history.length - 1].xp);   // the XP is the history's (award())
  assert.deepEqual(a.toasts, [20], 'the +20 XP toast');
  assert.equal(a.saves >= 1, true, 'saved at once');
  a.tapVital('next-done', 'd1');                                 // a second tap while the check plays: nothing
  t.mock.timers.tick(2000);                                      // the check's animation, then VITALS again
  assert.match(a.elements['tab-vitals'].innerHTML, /NEXT: Learn or study something [\s\S]*?data-vital="next-done" data-id="d2"/);
  assert.equal(s.history.length, history0 + 1);
  a.tapVital('next-done', 'd1');                                 // the same daily again later: nothing
  assert.equal(s.history.length, history0 + 1);
  ST.vitals.stop(); ST.trials.stop();
});

test('with Reduce Motion, a quick double tap on "Done ✓" ticks one daily, not the next one too', t => {
  const a = both(t, true), ST = a.ST, s = ST.app.state;
  ST.logVitals();
  vitals(a);
  const history0 = s.history.length;
  a.tapVital('next-done', a.onScreen());                         // d1
  a.tapVital('next-done', a.onScreen());                         // the second tap of a double tap, on what shows
  assert.equal(s.history.length, history0 + 1, 'one daily paid');
  assert.deepEqual(Array.from(s.quests.daily, d => ST.dailyDoneToday(d)), [true, false, false]);
  t.mock.timers.tick(600);                                       // the pause over: the next daily shows
  assert.equal(a.onScreen(), 'd2');
  a.tapVital('next-done', a.onScreen());                         // a real second tap later: d2, on purpose
  assert.equal(s.history.length, history0 + 2);
  ST.vitals.stop(); ST.trials.stop();
});

test('the ○ of a daily in QUESTS goes the same way (events.js tickDaily): once a day, through award(), a toast, saved', t => {
  const a = both(t), ST = a.ST, s = ST.app.state;
  const xp0 = s.lifetimeXp, history0 = s.history.length;
  a.tapAction('daily-toggle', 'd3');
  assert.equal(ST.dailyDoneToday(s.quests.daily[2]), true);
  assert.equal(s.history.length, history0 + 1);
  assert.equal(s.history[s.history.length - 1].type, 'DAILY_DONE');
  assert.equal(s.lifetimeXp - xp0, s.history[s.history.length - 1].xp);
  assert.deepEqual(a.toasts, [15]);
  assert.equal(a.saves >= 1, true);
  t.mock.timers.tick(2000);
  a.tapAction('daily-toggle', 'd3');                             // done today already: nothing
  assert.equal(s.history.length, history0 + 1);
  ST.vitals.stop(); ST.trials.stop();
});

test('check-in first: QUESTS, ITEMS, MAP and LOG wait for the day\'s check-in; STATUS and VITALS never; a setting turns it off', () => {
  const a = app();
  const V = a.ST.vitals;
  assert.deepEqual(['status', 'vitals', 'quests', 'items', 'map', 'log'].map(tab => V.locked(tab)), [false, false, true, true, true, true]);
  a.ST.logVitals();
  assert.equal(V.locked('quests'), false);
  a.setNow('2026-10-11T07:00:00');                               // a new day: waiting again
  assert.equal(V.locked('map'), true);
  V.toggleLock();                                                // Settings: Check-in first: off
  assert.equal(a.localStorage.getItem('status_terminal_checkin_first'), '0');
  assert.equal(V.locked('map'), false);
  V.toggleLock();
  assert.equal(V.locked('map'), true);
  a.localStorage.broken = true;                                  // storage unreadable: never locked
  assert.equal(V.locked('map'), false);
});

test('a tap on a waiting tab doesn\'t open it: a notice says why; once checked in it opens', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const a = loadApp({ files: FILES.events.concat(['js/vitals.js', 'js/trials.js']) });
  a.setNow('2026-10-10T08:00:00');
  const ST = a.ST;
  ST.app.state = ST.defaultState();
  let click = null;
  a.context.document.body.addEventListener = (type, fn) => { if (type === 'click') click = fn; };
  ST.events.setup();
  const opened = [], notices = [];
  ST.render.switchTab = name => opened.push(name);
  ST.render.showNotice = text => notices.push(text);
  const tapTab = name => click({ target: { id: '', closest: sel => (sel === '[data-tab]' ? { getAttribute: () => name } : null) } });

  tapTab('quests');
  tapTab('status');
  assert.deepEqual(opened, ['status']);
  assert.deepEqual(notices, ['Check-in first: VITALS']);
  ST.logVitals();
  tapTab('quests');
  assert.deepEqual(opened, ['status', 'quests']);
});

test('a hostile daily name stays inert in the next step', () => {
  const a = app((ST, s) => {
    ST.TRIALS.forEach(t => ST.logTrial(t.id, 10));
    s.quests.daily = [{ id: 'd1', questName: EVIL, name: EVIL, xp: 10, lastDate: null }];
    ST.logVitals();
  });
  const html = vitals(a);
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /NEXT: &quot;&gt;&lt;img/);
});

test('a reward is saved before the screen is drawn: a drawing error can\'t lose the check-in, an urge or a trial', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const a = app();
  const ST = a.ST, clicks = [];
  a.context.document.body.addEventListener = (type, fn) => { if (type === 'click') clicks.push(fn); };
  ST.vitals.init();
  ST.trials.init();
  const saved = [];
  ST.storage.saveNow = () => { saved.push(JSON.parse(JSON.stringify(ST.app.state))); return Promise.resolve('ok'); };
  ST.render.renderStatus = () => { throw new Error('drawing failed'); };
  const tap = attrs => clicks.forEach(fn => fn({ target: { closest: sel => (sel.slice(1, -1) in attrs ? { disabled: false, getAttribute: k => attrs[k] || null } : null) } }));

  assert.throws(() => tap({ 'data-vital': 'vitals-log' }), /drawing failed/);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].vitals[0].logged, true);
  assert.equal(saved[0].lifetimeXp, 15);

  ST.startUrge('TIRED');
  a.setNow('2026-10-10T08:20:00');
  assert.throws(() => tap({ 'data-vital': 'urge-won' }), /drawing failed/);
  assert.equal(saved.length, 2);
  assert.equal(saved[1].urges.log.length, 1);

  ST.app.trialConfirm = { id: 'pushups', value: 20 };
  assert.throws(() => tap({ 'data-trial': 'save-yes', 'data-id': 'pushups' }), /drawing failed/);
  assert.equal(saved.length, 3);
  assert.deepEqual(saved[2].trials.log.map(r => [r.id, r.value]), [['pushups', 20]]);
  ST.vitals.stop(); ST.trials.stop();
});
