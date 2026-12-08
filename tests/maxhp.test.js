// Max HP (js/state.js "max HP", js/vitals.js its card): the rad level's long
// memory. It starts from the years the player enters, takes each day's dose
// and comes back slowly with zero days; its checkpoint keeps it right past
// the days kept; every document comes back safe.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, FILES } = require('./helpers');

// The rules, written out again here.
const KEEP = Math.pow(0.5, 1 / 365), RATE = 1 - KEEP, HALF = 40 / RATE;
const W = { N: 1, T: 3, C: 10 };
const hpOf = load => 1000 * HALF / (HALF + load);
const left = years => Object.keys(years).reduce((sum, k) =>
  sum + years[k].n * W[k] * (1 - Math.pow(KEEP, Math.round(years[k].m * 30.4375))) / RATE, 0);
const USUAL = { N: 8, T: 3, C: 2 };                                    // 37 rads a day
const YEARS = { N: { n: 8, m: 96 }, T: { n: 3, m: 96 }, C: { n: 2, m: 7 } };
const L0 = left(YEARS);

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
// Day n after 2026-12-08, at noon; and that day as the app writes it.
const at = n => new Date(Date.UTC(2026, 11, 8) + n * 864e5);
const noon = (a, n) => a.setNow(at(n).toISOString().slice(0, 10) + 'T12:00:00');
const stamp = n => at(n).getUTCFullYear() + '-' + (at(n).getUTCMonth() + 1) + '-' + at(n).getUTCDate();
const near = (got, want) => assert.ok(Math.abs(got - want) <= 1e-6 * Math.max(1, Math.abs(want)), got + ' is not ' + want);
const deepNow = ST => { const s = ST.hpSeries(); return s[s.length - 1].load; };
// The deep rads after the days given (day 0 first, today last), each
// {dose, counted, aways}: a day left empty counts as a usual day (the
// average of the counted days among the 14 before it, the base under 3).
function reference(start, days, base) {
  let load = start;
  days.forEach((d, n) => {
    let dose = d.dose || 0;
    if (!d.counted && n < days.length - 1) {
      const before = days.slice(Math.max(0, n - 14), n).filter(p => p.counted);
      dose = before.length >= 3 ? before.reduce((sum, p) => sum + p.dose, 0) / before.length : base;
    }
    load = load * (1 - RATE * (1 + 0.1 * (d.aways || 0))) + dose;
  });
  return load;
}

test('not entered: no max HP, and its card asks for the years once the usual day is set', () => {
  const a = app(), ST = a.ST;
  assert.equal(ST.hpNow(), null);
  assert.equal(ST.hpSeries(), null);
  assert.doesNotMatch(vitals(a), /id="hp-card"/);                        // the rad level's usual day first
  assert.equal(ST.setRadPast(YEARS), null);
  assert.deepEqual(a.plain(ST.app.state.rad), { base: null, since: null, past: null, deep: null });
  ST.setRadBase(USUAL);
  const html = vitals(a);
  assert.match(html, /id="rad-card"[\s\S]*id="hp-card"[\s\S]*Max HP is the years behind you[\s\S]*data-vital="hp-form">Set max HP</);
  assert.doesNotMatch(html, /hp-save|Edit the years|hp-n-N/);
  assert.equal(ST.hpNow(), null);
});

test('entered: it starts from what the years left; 40 rads a day held for years take half the bar, nothing takes it all', () => {
  const a = app(ST => ST.setRadBase(USUAL)), ST = a.ST;
  assert.deepEqual(a.plain(ST.setRadPast(YEARS)), Object.assign({ at: '2026-12-8' }, YEARS));
  assert.equal(ST.app.state.rad.deep.day, '2026-12-8');
  near(ST.app.state.rad.deep.load, L0);
  near(L0, (8 + 9) * (1 - Math.pow(KEEP, 2922)) / RATE + 20 * (1 - Math.pow(KEEP, 213)) / RATE);   // 8 years, and 7 months
  const now = ST.hpNow();                                                // today so far: its drain, no dose
  assert.deepEqual(a.plain(now), { hp: Math.round(hpOf(L0 * KEEP)), held: 1000 - now.hp, deep: Math.round(L0 * KEEP), days: 0,
    change: now.hp - Math.round(hpOf(L0)), month: Math.round(hpOf(L0 * Math.pow(KEEP, 31))), year: Math.round(hpOf(L0 * KEEP / 2)) });
  assert.deepEqual([now.hp, now.change, now.month, now.year], [629, 0, 643, 773]);
  // the rule's two ends
  const half = app(ST2 => { ST2.setRadBase(USUAL); ST2.setRadPast({ N: { n: 40, m: 720 } }); });
  assert.equal(Math.round(hpOf(half.ST.hpSeries()[0].open)), 500);
  const most = app(ST2 => { ST2.setRadBase(USUAL); ST2.setRadPast({ N: { n: 99, m: 720 }, T: { n: 99, m: 720 }, C: { n: 99, m: 720 } }); });
  assert.equal(most.ST.hpNow().hp, 28);
  // a counter with no months, or months with no count, leaves nothing
  const none = app(ST2 => ST2.setRadBase(USUAL));
  assert.equal(none.ST.setRadPast({ N: { n: 8, m: 0 }, T: { n: 0, m: 96 } }), null);
  assert.equal(none.ST.hpNow(), null);
});

test('zero days bring it back slowly: a year of them halves the deep rads, RadAways speed it', () => {
  const plain = app(ST => { ST.setRadBase(USUAL); ST.setRadPast(YEARS); });
  const away = app(ST => { ST.setRadBase(USUAL); ST.setRadPast(YEARS); });
  const seen = [];
  for (let d = 0; d < 365; d++) {
    noon(plain, d); plain.ST.setRadZero(true);
    noon(away, d); away.ST.setRadZero(true); ['sleep', 'move', 'food'].forEach(k => away.ST.toggleRadAway(k));
    if (d === 7 || d === 30) seen.push(plain.ST.hpNow().hp, plain.ST.hpNow().change);
  }
  near(deepNow(plain.ST), L0 / 2);
  near(deepNow(away.ST), L0 * Math.pow(1 - RATE * 1.3, 365));
  assert.deepEqual([plain.ST.hpNow().hp, away.ST.hpNow().hp], [772, 807]);
  assert.deepEqual(seen, [633, 4, 643, 3]);                              // a point every two or three days, shown over 7
  // on the way the checkpoint moved up, 30 days back each time it was more than 60 old
  assert.equal(plain.ST.app.state.rad.deep.day, stamp(310));
  near(plain.ST.app.state.rad.deep.load, L0 * Math.pow(KEEP, 310));
  assert.equal(plain.ST.hpSeries().length, 55);
});

test('a heavy day costs a point or two, a usual day held on wears it down, a day left empty counts as a usual day', () => {
  const heavy = app(ST => { ST.setRadBase(USUAL); ST.setRadPast(YEARS); }), calm = app(ST => { ST.setRadBase(USUAL); ST.setRadPast(YEARS); });
  for (let i = 0; i < 8; i++) heavy.ST.stepRads('C', 1);                 // 80, and the usual N and T: 97 in a day
  for (let i = 0; i < 8; i++) heavy.ST.stepRads('N', 1);
  for (let i = 0; i < 3; i++) heavy.ST.stepRads('T', 1);
  calm.ST.setRadZero(true);
  near(deepNow(heavy.ST), L0 * KEEP + 97);
  assert.deepEqual([calm.ST.hpNow().hp, heavy.ST.hpNow().hp], [629, 628]);
  // 30 usual days, tapped
  const usual = app(ST => { ST.setRadBase(USUAL); ST.setRadPast(YEARS); });
  for (let d = 0; d < 30; d++) {
    noon(usual, d);
    Object.keys(USUAL).forEach(k => { for (let i = 0; i < USUAL[k]; i++) usual.ST.stepRads(k, 1); });
  }
  near(deepNow(usual.ST), L0 * Math.pow(KEEP, 30) + 37 * (1 - Math.pow(KEEP, 30)) / RATE);
  assert.deepEqual([usual.ST.hpNow().hp, usual.ST.hpNow().change, usual.ST.hpNow().days], [622, -1, 7]);
  // 30 days without opening the app: 29 closed as usual days, today's drain so far
  const gone = app(ST => { ST.setRadBase(USUAL); ST.setRadPast(YEARS); });
  noon(gone, 29);
  near(deepNow(gone.ST), (L0 * Math.pow(KEEP, 29) + 37 * (1 - Math.pow(KEEP, 29)) / RATE) * KEEP);
  assert.equal(gone.ST.app.state.vitals.length, 0);
  assert.deepEqual(gone.plain(gone.ST.hpSeries().slice(0, 2).map(d => [d.date, d.counted, d.dose])), [[stamp(0), false, 37], [stamp(1), false, 37]]);
});

test('the checkpoint keeps it right past the days kept (400) and through a long absence', () => {
  const a = app(ST => { ST.setRadBase(USUAL); ST.setRadPast(YEARS); }), ST = a.ST;
  const days = [];
  for (let d = 0; d < 500; d++) {                                        // every third day 2 of type N and a RadAway, zero days between
    noon(a, d);
    if (d % 3 === 0) { ST.stepRads('N', 1); ST.stepRads('N', 1); ST.toggleRadAway('move'); days.push({ dose: 2, counted: true, aways: 1 }); }
    else { ST.setRadZero(true); days.push({ dose: 0, counted: true }); }
  }
  assert.equal(ST.app.state.vitals.length, 400);                         // the first 100 days are gone
  assert.equal(ST.app.state.vitals[0].date, stamp(100));
  near(deepNow(ST), reference(L0, days, 37));                            // and still count as they were
  assert.ok(ST.hpSeries().length <= 61, 'a short walk: ' + ST.hpSeries().length);
  // 120 days away, then a tap: the days away closed as usual days
  for (let d = 500; d < 620; d++) days.push({ counted: false });
  noon(a, 620);
  ST.stepRads('T', 1);
  days.push({ dose: 3, counted: true });
  near(deepNow(ST), reference(L0, days, 37));
  assert.equal(ST.app.state.rad.deep.day, stamp(590));                   // moved up before the new entry was made
  // a clock set back before the checkpoint: it holds
  noon(a, 400);
  assert.equal(ST.hpSeries().length, 1);
  near(ST.hpSeries()[0].open, ST.app.state.rad.deep.load);
});

test('the years corrected later: what changes has drained since; nothing in them turns max HP off', () => {
  const a = app(ST => { ST.setRadBase(USUAL); ST.setRadPast(YEARS); }), ST = a.ST;
  for (let d = 0; d <= 100; d++) { noon(a, d); ST.setRadZero(true); }
  near(deepNow(ST), L0 * Math.pow(KEEP, 101));
  const fixed = { N: { n: 10, m: 96 }, T: { n: 3, m: 96 }, C: { n: 0, m: 0 } };
  assert.deepEqual(a.plain(ST.setRadPast(fixed)), Object.assign({ at: '2026-12-8' }, fixed));   // still the day they were first entered
  near(deepNow(ST), left(fixed) * Math.pow(KEEP, 101));                  // as if entered right from the start
  // the same years again change nothing
  const before = deepNow(ST);
  ST.setRadPast(fixed);
  near(deepNow(ST), before);
  // nothing in them: off, and the usual day stays
  assert.equal(ST.setRadPast({}), null);
  assert.deepEqual(a.plain(ST.app.state.rad), { base: USUAL, since: '2026-12-8', past: null, deep: null });
  assert.equal(ST.hpNow(), null);
  // entered again: from today
  assert.equal(ST.setRadPast(YEARS).at, stamp(100));
  near(ST.app.state.rad.deep.load, L0);
});

test('the usual day changed: the level starts again, max HP keeps its years and its deep rads', () => {
  const a = app(ST => { ST.setRadBase(USUAL); ST.setRadPast(YEARS); }), ST = a.ST;
  for (let d = 0; d <= 10; d++) { noon(a, d); ST.setRadZero(true); }
  const before = a.plain(ST.app.state.rad), hp = ST.hpNow().hp;
  ST.setRadBase({ N: 4, T: 1, C: 0 });
  assert.deepEqual(a.plain(ST.app.state.rad), { base: { N: 4, T: 1, C: 0 }, since: stamp(10), past: before.past, deep: before.deep });
  assert.equal(ST.hpNow().hp, hp);
  assert.equal(ST.radSeries().length, 1);
});

test('a document brought back safe: the years and the checkpoint', () => {
  const a = app(), ST = a.ST;
  const load = rad => a.plain(ST.sanitizeImported(JSON.parse(JSON.stringify({ stats: {}, quests: {}, rad })))).rad;
  const base = { N: 8, T: 3, C: 2 }, since = '2026-12-08';
  assert.ok(ST.DATA_SCHEMA >= 3);                                        // an older version would drop these
  assert.deepEqual(load({ base, since, past: { at: '2026-12-08', N: { n: '8', m: 96.4 }, T: { n: -1, m: 5000 }, C: { n: 2, m: 7 }, X: { n: 9, m: 9 } },
    deep: { day: '2026-12-09', load: 1234.5, more: 1 } }),
  { base, since: '2026-12-8', past: { at: '2026-12-8', N: { n: 8, m: 96 }, T: { n: 0, m: 720 }, C: { n: 2, m: 7 } }, deep: { day: '2026-12-9', load: 1234.5 } });
  // a checkpoint lost or broken: what the years left, as entered
  const past = Object.assign({ at: '2026-12-08' }, YEARS);
  [undefined, null, 'x', { day: 'soon', load: 5 }, { day: '2026-12-09' }, { day: '2026-12-09', load: '12' }, { day: '2026-12-09', load: -1 },
    { day: '2026-12-09', load: null }].forEach(deep => {
    const rad = load({ base, since, past, deep });
    assert.equal(rad.deep.day, '2026-12-8', JSON.stringify(deep));
    near(rad.deep.load, L0);
  });
  assert.equal(load({ base, since, past, deep: { day: '2026-12-09', load: 1e12 } }).deep.load, 1e7);
  // no years: off
  const off = { base, since: '2026-12-8', past: null, deep: null };
  assert.deepEqual(load({ base, since }), off);                          // a save from before max HP
  assert.deepEqual(load({ base, since, past: YEARS, deep: { day: since, load: 5 } }), off);              // without their day
  assert.deepEqual(load({ base, since, past: [1, 2], deep: { day: since, load: 5 } }), off);
  assert.deepEqual(load({ base, since, past: { at: since, N: { n: 8, m: 0 }, T: { n: 0, m: 96 }, C: 7 }, deep: { day: since, load: 5 } }), off);
  assert.deepEqual(load({ past, deep: { day: since, load: 5 } }), { base: null, since: null, past: null, deep: null });   // no usual day
  // what the app saves comes back as it was
  const b = app(ST2 => { ST2.setRadBase(USUAL); ST2.setRadPast(YEARS); });
  for (let d = 0; d < 70; d++) { noon(b, d); if (d % 2) b.ST.setRadZero(true); else b.ST.stepRads('N', 1); }
  const saved = b.plain(b.ST.app.state);
  assert.equal(saved.rad.deep.day, stamp(31));
  assert.deepEqual(b.plain(b.ST.sanitizeImported(JSON.parse(JSON.stringify(saved)))), saved);
});

test('the card: the bar, its change, where zero days lead; the form keeps what was entered', () => {
  const a = app(ST => { ST.setRadBase(USUAL); ST.setRadPast(YEARS); }), ST = a.ST;
  let html = vitals(a);
  assert.match(html, /id="hp-card"><div class="panel-title">Max HP<\/div><div class="radl-main"><span class="radl-num">629<\/span><span class="radl-of">\/ 1000<\/span>/);
  assert.match(html, /aria-label="Max HP 629 of 1000"><span class="radl-fill" style="transform:scaleX\(0\.629\)">/);
  assert.match(html, /<p class="radl-net">It starts here\. It moves slowly: a point every few days\.<\/p>/);
  assert.match(html, /371 held by deep rads\. They drain slowly, and each day’s dose adds to them\./);
  assert.match(html, /A month of zero days would bring it to 643, a year to 773\./);
  assert.match(html, /40 rads a day held for years take half the bar\. A game number, not a medical test\./);
  assert.match(html, /data-vital="hp-form">Edit the years</);
  assert.ok(html.indexOf('id="rad-card"') < html.indexOf('id="hp-card"'));   // under the rad level

  noon(a, 1); ST.setRadZero(true);
  assert.match(vitals(a), /<p class="radl-net">No change since yesterday<\/p>/);
  for (let d = 2; d <= 9; d++) { noon(a, d); ST.setRadZero(true); }
  assert.match(vitals(a), /<p class="radl-net">▲ 3 over the last 7 days<\/p>/);
  for (let d = 10; d <= 30; d++) { noon(a, d); for (let i = 0; i < 6; i++) ST.stepRads('C', 1); }
  assert.match(vitals(a), /<p class="radl-net down">▼ 4 over the last 7 days<\/p>/);

  ST.app.hpForm = true;                                                  // the years, opened again
  html = vitals(a);
  assert.match(html, /Change the years you entered[\s\S]*<label for="hp-n-N">Type N, a day back then<\/label><select class="radl-sel" id="hp-n-N">/);
  assert.match(html, /id="hp-n-N">[\s\S]*?<option value="8" selected>8<\/option>[\s\S]*?id="hp-m-N">[\s\S]*?<option value="96" selected>8 years<\/option>/);
  assert.match(html, /id="hp-n-C">[\s\S]*?<option value="2" selected>2<\/option>[\s\S]*?id="hp-m-C">[\s\S]*?<option value="7" selected>7 months<\/option>/);
  assert.match(html, /<option value="0">none<\/option><option value="1">1 month<\/option>[\s\S]*?<option value="12">1 year<\/option><option value="18">1\.5 years<\/option>/);
  assert.match(html, /data-vital="hp-save">Set max HP<\/button><button class="vital-btn quiet" data-vital="hp-form">Cancel</);
  assert.doesNotMatch(html, /Edit the years|radl-of/);
  ST.app.state.rad.past.T.m = 13;                                        // a span from a backup that the list doesn't offer
  assert.match(vitals(a), /<option value="12">1 year<\/option><option value="13" selected>13 months<\/option><option value="18">/);

  const first = app(ST2 => ST2.setRadBase(USUAL));                       // the first time: the usual day's counts, no span yet
  first.ST.app.hpForm = true;
  html = vitals(first);
  assert.match(html, /The years before today\. For each counter: a usual day back then, and how long it went on\./);
  assert.match(html, /id="hp-n-T">[\s\S]*?<option value="3" selected>3<\/option>[\s\S]*?id="hp-m-T"><option value="0" selected>none<\/option>/);
});
