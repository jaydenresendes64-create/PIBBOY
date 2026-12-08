// The rad level (js/state.js "the rad level", js/vitals.js its card, the
// header's meter): worked out from the day's counters, from the usual day
// the player sets. Less dose and the RadAways drain it; a day left empty
// never does; every document comes back safe.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, FILES } = require('./helpers');

function app(setup) {
  const a = loadApp({ files: FILES.vitals });
  a.setNow('2026-12-08T12:00:00');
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
// A day's taps at noon ({N: 4, C: 1}), and the RadAways ticked that day.
function tap(a, day, counts, aways) {
  a.setNow(day + 'T12:00:00');
  Object.keys(counts || {}).forEach(k => { for (let i = 0; i < counts[k]; i++) a.ST.stepRads(k, 1); });
  (aways || []).forEach(k => a.ST.toggleRadAway(k));
}
const near = (got, want) => assert.ok(Math.abs(got - want) < 0.01, got + ' is not ' + want);
const USUAL = { N: 8, T: 3, C: 2 };                  // 8 + 9 + 20 = 37 a day: it settles at 37 / 0.07 = 528.57

test('not set: no level, 0 rads, and the card asks for the usual day with the counters in sight', () => {
  const a = app(), ST = a.ST;
  assert.equal(ST.radNow(), null);
  assert.equal(ST.radSeries(), null);
  assert.equal(ST.rads(), 0);
  ST.stepRads('N', 1);                               // taps count from the start, level or not
  const html = vitals(a);
  assert.match(html, /id="rad-card"[\s\S]*Not set yet\. Enter your usual day/);
  assert.match(html, /<select class="radl-sel" id="rad-base-N">[\s\S]*id="rad-base-T"[\s\S]*id="rad-base-C"/);
  assert.match(html, /<span>RADS \/\/ type N<\/span>[\s\S]*<span>RADS \/\/ type T<\/span>[\s\S]*<span>RADS \/\/ type C<\/span>/);
  assert.doesNotMatch(html, /radl-num|rad-zero|rad-away|Edit usual day/);
  ST.render.renderRads();
  assert.equal(a.elements['rad-text'].textContent, 'SET RADS');
});

test('set: the level starts where the usual day settles, and a usual day holds it there', () => {
  const a = app(), ST = a.ST;
  assert.deepEqual(a.plain(ST.setRadBase(USUAL)), USUAL);
  assert.deepEqual(a.plain(ST.app.state.rad), { base: USUAL, since: '2026-12-8', past: null, deep: null });
  // nothing tapped yet today: the day's drain, no dose
  assert.deepEqual(a.plain(ST.radNow()), { level: 492, zone: { min: 400, name: 'HEAVY', z: 3 }, open: 529, drained: 37, dose: 0,
    net: -37, aways: 0, counted: false, usual: 37 });
  tap(a, '2026-12-08', USUAL);
  const now = ST.radNow();
  assert.deepEqual([now.level, now.dose, now.net, now.counted], [529, 37, 0, true]);
  assert.equal(ST.rads(), 529);
  a.setNow('2026-12-09T12:00:00');                   // the next day opens on that close
  near(ST.radSeries()[1].open, 528.57);
  assert.deepEqual([ST.radNow().open, ST.radNow().level], [529, 492]);
});

test('a day left empty counts as a usual day: nothing drains by not logging; a confirmed zero day does', () => {
  const a = app(ST => ST.setRadBase(USUAL)), ST = a.ST;
  a.setNow('2026-12-11T12:00:00');                   // the 8th, 9th and 10th: not a tap
  const series = ST.radSeries();
  assert.deepEqual(a.plain(series.map(d => [d.date, d.counted, Math.round(d.level)])),
    [['2026-12-8', false, 529], ['2026-12-9', false, 529], ['2026-12-10', false, 529], ['2026-12-11', false, 492]]);
  assert.equal(ST.setRadZero(true), true);           // today: nothing taken, said so
  assert.equal(ST.radNow().counted, true);
  a.setNow('2026-12-12T12:00:00');
  near(ST.radSeries()[4].open, 528.57 * 0.93);       // the zero day closed 7% lower
  assert.equal(ST.radNow().open, 492);
});

test('less dose drains the level; each RadAway adds a tenth to the day\'s drain', () => {
  const half = { N: 4, T: 1, C: 1 };                 // 17 instead of 37
  const plain = app(ST => ST.setRadBase(USUAL)), boosted = app(ST => ST.setRadBase(USUAL));
  tap(plain, '2026-12-08', half);
  tap(boosted, '2026-12-08', half, ['food', 'sleep', 'move']);
  near(plain.ST.radSeries()[0].level, 528.57 * 0.93 + 17);            // 508.57
  near(boosted.ST.radSeries()[0].level, 528.57 * (1 - 0.07 * 1.3) + 17);   // 497.47
  assert.deepEqual([plain.ST.radNow().aways, boosted.ST.radNow().aways], [0, 3]);
  assert.deepEqual(boosted.plain(boosted.ST.vitalsToday(false).away), ['sleep', 'move', 'food']);   // kept in one order
  assert.equal(boosted.ST.toggleRadAway('move'), false);              // unticked
  assert.equal(boosted.ST.toggleRadAway('luck'), null);
  assert.deepEqual(boosted.plain(boosted.ST.vitalsToday(false).away), ['sleep', 'food']);
  boosted.ST.toggleRadAway('sleep'); boosted.ST.toggleRadAway('food');
  assert.equal('away' in boosted.ST.vitalsToday(false), false);       // none left: nothing kept
  // two weeks without any dose: about a third left, less with the three RadAways every day
  const dry = app(ST => ST.setRadBase(USUAL)), away = app(ST => ST.setRadBase(USUAL));
  for (let d = 8; d <= 21; d++) {
    const day = '2026-12-' + String(d).padStart(2, '0');
    dry.setNow(day + 'T12:00:00'); dry.ST.setRadZero(true);
    away.setNow(day + 'T12:00:00'); away.ST.setRadZero(true); ['sleep', 'move', 'food'].forEach(k => away.ST.toggleRadAway(k));
  }
  assert.deepEqual([dry.ST.rads(), away.ST.rads()], [191, 139]);
  assert.deepEqual([dry.ST.radNow().zone.name, away.ST.radNow().zone.name], ['LOADED', 'LOADED']);
});

test('an empty day\'s usual: the average of the counted days among the 14 before it, the base under 3 of them', () => {
  const a = app(ST => ST.setRadBase({ N: 10, T: 0, C: 0 })), ST = a.ST;
  tap(a, '2026-12-08', { N: 4 });
  tap(a, '2026-12-09', { N: 4 });
  a.setNow('2026-12-11T12:00:00');                   // the 10th left empty, two counted days before it: the base
  assert.equal(ST.radSeries()[2].dose, 10);
  tap(a, '2026-12-11', { N: 4 });
  a.setNow('2026-12-13T12:00:00');                   // the 12th left empty, three counted days: their average
  assert.equal(ST.radSeries()[4].dose, 4);
  assert.equal(ST.radNow().usual, 4);
});

test('the rad level keeps VITALS\' day (4:00), the third counter shows only once tapped, a tap takes back the zero day', () => {
  const a = app(ST => ST.setRadBase(USUAL)), ST = a.ST;
  a.setNow('2026-12-09T02:00:00');                   // late at night: still the 8th
  assert.equal(ST.stepRads('C', 1), 1);
  assert.deepEqual(a.plain(ST.app.state.vitals.map(v => [v.date, v.radC])), [['2026-12-8', 1]]);
  assert.equal(ST.radRecent('C'), true);
  a.setNow('2026-12-09T12:00:00');
  assert.equal(ST.radRecent('C'), true);             // yesterday
  a.setNow('2026-12-10T12:00:00');
  assert.deepEqual([ST.radRecent('C'), ST.radRecent('N')], [false, false]);
  assert.equal(ST.stepRads('N', 1), 1);
  assert.equal('radC' in ST.vitalsToday(false), false);
  assert.deepEqual([ST.stepRads('C', 1), ST.stepRads('C', -1), 'radC' in ST.vitalsToday(false)], [1, 0, false]);
  assert.equal(ST.setRadZero(true), false);          // a counter is up: not a zero day
  ST.stepRads('N', -1);
  assert.equal(ST.setRadZero(true), true);
  ST.stepRads('T', 1);
  assert.equal('zero' in ST.vitalsToday(false), false);
  assert.equal(ST.stepRads('X', 1), 1);              // an unknown counter: type N, as before
});

test('zones: clear, light, loaded from 100, heavy from 400, critical from 700, off the scale from 1000 (shown as it is)', () => {
  const a = app(), ST = a.ST;
  assert.deepEqual([0, 1, 99, 100, 399, 400, 699, 700, 999, 1000, 2500].map(n => ST.radZone(n).name),
    ['CLEAR', 'LIGHT', 'LIGHT', 'LOADED', 'LOADED', 'HEAVY', 'HEAVY', 'CRITICAL', 'CRITICAL', 'OFF THE SCALE', 'OFF THE SCALE']);
  ST.setRadBase({ N: 0, T: 0, C: 20 });              // 200 a day settles at 2857
  assert.equal(ST.rads(), 2657);
  ST.render.renderRads();
  assert.equal(a.elements['rad-text'].textContent, '2657 RADS');
  assert.equal(a.elements['rad-fill'].style.transform, 'scaleX(1)');   // the bar stops at its end
  ST.setRadBase({ N: 0, T: 0, C: 0 });               // nothing usual: clear
  assert.deepEqual([ST.rads(), ST.radNow().zone.name], [0, 'CLEAR']);
});

test('the card: the level, today\'s drain and dose, the counters, the RadAways, the last closes; type C means an easy walk', () => {
  const a = app(ST => ST.setRadBase(USUAL)), ST = a.ST;
  let html = vitals(a);
  assert.match(html, /<span class="radl-num">492<\/span><span class="radl-zone z3">HEAVY<\/span>/);
  assert.match(html, /<b>529<\/b>last close[\s\S]*<b>&minus;37<\/b>drained today[\s\S]*<b>\+0<\/b>dose today/);
  assert.match(html, /▼ 37 under the last close/);
  assert.match(html, /No tap today yet\. A day left empty counts as a usual day \(\+37\)\./);
  assert.match(html, /data-vital="rad-zero" aria-pressed="false">Confirm a zero day</);
  assert.match(html, /data-vital="rad-away" data-key="move" aria-pressed="false">MOVE/);
  assert.doesNotMatch(html, /radl-hist|>WALK<|radl-warn/);               // no close yet, no type C
  assert.ok(html.indexOf('Today’s check-in') < html.indexOf('id="rad-card"'));   // under the check-in

  tap(a, '2026-12-08', { N: 9, T: 4, C: 3 }, ['sleep']);                 // 51: over the usual day
  html = vitals(a);
  assert.match(html, /▲ 10 over the last close · RadAway \+10% drain/);
  assert.match(html, /data-key="sleep" aria-pressed="true">SLEEP/);
  assert.match(html, /data-key="move" aria-pressed="false">WALK<span class="btn-sub">30 min, easy pace/);
  assert.match(html, /Type C today or yesterday: walk only, no hard effort\. Chest pain: call 911\./);
  assert.doesNotMatch(html, /rad-zero|No tap today yet/);
  assert.match(html, /<th scope="col">T<\/th><th scope="col">C<\/th>/);  // the last 7 days: its column

  tap(a, '2026-12-09', { N: 2 });
  a.setNow('2026-12-11T12:00:00');                                       // the 10th left empty
  html = vitals(a);
  assert.match(html, /Last 3 closes: 539 to 505/);
  assert.match(html, /<i class="" style="transform:scaleY\([\d.]+\)"><\/i><i class="" [^>]*><\/i><i class="est last"/);
  assert.match(html, /1 day of the last 7 had no tap: counted as a usual day\./);

  ST.app.radForm = true; ST.app.radInfo = true;                          // the usual day, opened again
  html = vitals(a);
  assert.match(html, /Change your usual day[\s\S]*<option value="8" selected>8<\/option>[\s\S]*data-vital="rad-form">Cancel</);
  assert.match(html, /a tap on type N adds 1, on type T 3, on type C 10/);
  assert.doesNotMatch(html, /radl-num/);
});

test('a document brought back safe: the usual day, the third counter, the zero day and the RadAways', () => {
  const a = app(), ST = a.ST;
  const load = doc => a.plain(ST.sanitizeImported(JSON.parse(JSON.stringify(Object.assign({ stats: {}, quests: {} }, doc)))));
  assert.ok(ST.DATA_SCHEMA >= 2);                                        // an older version would drop these
  const s = load({
    rad: { base: { N: '8', T: -3, C: 1e9, X: 5 }, since: '2026-12-08', load: 12 },
    vitals: [{ date: '2026-12-07', logged: true, radN: 2, radC: 500, zero: true, away: 'sleep' },
      { date: '2026-12-08', radC: 'x', zero: true, away: ['food', 'sleep', 'luck', 'sleep'] }]
  });
  assert.deepEqual(s.rad, { base: { N: 8, T: 0, C: 99 }, since: '2026-12-8', past: null, deep: null });
  assert.deepEqual(s.vitals.map(v => [v.date, v.radN, v.radC, v.zero, v.away]),
    [['2026-12-7', 2, 99, undefined, undefined], ['2026-12-8', 0, undefined, true, ['sleep', 'food']]]);
  // not set: an older save, a base without its day, anything else
  assert.deepEqual(load({ level: 3 }).rad, { base: null, since: null, past: null, deep: null });
  assert.deepEqual(load({ rad: { base: { N: 5 } } }).rad, { base: null, since: null, past: null, deep: null });
  assert.deepEqual(load({ rad: { base: [1, 2, 3], since: '2026-12-08' } }).rad, { base: null, since: null, past: null, deep: null });
  assert.deepEqual(load({ rad: 'x' }).rad, { base: null, since: null, past: null, deep: null });
  // what the app saves comes back as it was
  const b = app(ST2 => ST2.setRadBase(USUAL));
  tap(b, '2026-12-08', { N: 1, C: 2 }, ['move']);
  b.setNow('2026-12-09T12:00:00'); b.ST.setRadZero(true);
  const saved = b.plain(b.ST.app.state);
  assert.deepEqual(b.plain(b.ST.sanitizeImported(JSON.parse(JSON.stringify(saved)))), saved);
});

test('a clock set back, or a usual day set long ago: the level still comes out', () => {
  const a = app(ST => ST.setRadBase(USUAL)), ST = a.ST;
  a.setNow('2026-12-01T12:00:00');                   // before the day it was set
  assert.deepEqual([ST.radSeries().length, ST.rads()], [1, 492]);
  a.setNow('2028-01-01T12:00:00');                   // more than a year on, never a tap: usual days all along
  assert.deepEqual([ST.radSeries().length, ST.radNow().open], [181, 529]);
});
