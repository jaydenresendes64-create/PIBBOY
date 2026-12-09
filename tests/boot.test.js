// The weather read the Pip-Boy way (js/weather.js) and the RobCo boot's
// lines (js/boot.js), built from the real state.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, FILES } = require('./helpers');

const app = loadApp({ files: FILES.boot });
const ST = app.ST;
const W = ST.weather;
const fresh = () => { ST.app.state = ST.defaultState(); return ST.app.state; };

test('weather: every WMO code group has its reading; rain is a rad-storm', () => {
  assert.equal(W.describe(0, true).text, 'CLEAR');
  assert.equal(W.describe(0, false).icon, '☾');                    // a moon at night
  assert.match(W.describe(63, true).alert, /RAD-STORM INCOMING/);
  assert.match(W.describe(95, true).alert, /SEVERE RAD-STORM/);
  assert.match(W.describe(73, true).alert, /NUCLEAR WINTER/);
  assert.match(W.describe(45, true).alert, /FERAL GHOULS/);
  assert.equal(W.describe(42, true).text, 'UNKNOWN');
  for (const code of [0, 1, 2, 3, 45, 48, 51, 55, 61, 65, 71, 75, 80, 82, 85, 95, 99]) {
    assert.notEqual(W.describe(code, true).text, 'UNKNOWN', 'code ' + code);
  }
});

test('weather: Open-Meteo\'s answer read, and anything else refused', () => {
  const w = W.fromAnswer({ current: { temperature_2m: 13.6, weather_code: 61, is_day: 1 } }, 1000);
  assert.deepEqual(app.plain(w), { temp: 14, code: 61, isDay: true, at: 1000 });
  assert.equal(W.short(w), '☂︎ 14°C');
  assert.equal(W.line(w), 'MONTRÉAL 14°C, RAIN');
  assert.equal(W.line(null), 'NO SIGNAL');
  assert.equal(W.fromAnswer({ current: { temperature_2m: 'hot', weather_code: 61 } }), null);
  assert.equal(W.fromAnswer(null), null);
  assert.match(W.requestUrl(), /^https:\/\/api\.open-meteo\.com\/v1\/forecast\?latitude=45\.5017&longitude=-73\.5673&current=temperature_2m,weather_code,is_day/);
});

test('weather: a kept reading stands in while recent (offline, or the server failing); an older one isn\'t the weather now', async () => {
  const a = loadApp({ files: FILES.boot });
  const w = a.ST.weather, t0 = new Date('2026-10-22T09:00:00').getTime();
  a.setNow(t0);
  a.context.localStorage.setItem('status_terminal_weather', JSON.stringify({ temp: 14, code: 61, isDay: true, at: t0 }));
  a.setNow(t0 + 60 * 60000);                        // an hour later: asked again, the server fails (no network here)
  assert.equal((await w.get()).temp, 14);
  assert.equal(w.current().temp, 14);
  assert.equal(a.elements['weather-btn'].hidden, false);
  a.setNow(t0 + w.STALE_MS);                        // three hours: no weather rather than an old one
  assert.equal(w.current(), null);
  assert.equal(await w.get(), null);
  assert.equal(a.elements['weather-btn'].hidden, true);
  a.ST.app.state = a.ST.defaultState();
  assert.match(a.ST.boot.lines(a.ST.app.state, w.current()).join('\n'), /WEATHER\.+ NO SIGNAL/);
});

test('boot: the logon, then MALIK\'s real status, the rads and the weather', () => {
  const s = fresh();
  s.level = 7; s.xp = 450; s.xpToNext = 3000;
  s.quests.daily[0].lastDate = ST.todayStr();
  s.quests.mains.push({ id: 'm2', questName: 'A Higher Calling', title: 'Pray 7 days', progressType: 'streak', streakTarget: 7,
    streakDays: 3, lastCheckIn: ST.todayStr(), progress: 0, xp: 700, completed: false, skillGains: [], bonus: [] });
  const text = ST.boot.lines(s, { temp: 14, code: 61, isDay: true, at: 0 }).join('\n');
  assert.match(text, /^ROBCO INDUSTRIES \(TM\) TERMLINK PROTOCOL/);
  assert.match(text, /LEVEL\.+ 07 {2}\(450 \/ 3,000 XP\)/);
  assert.match(text, /QUESTS\.+ 2 MAIN · 4 SIDE · DAILY 1\/3 TODAY/);
  assert.match(text, /\n {2}A HIGHER CALLING: DAY 3 \/ 7\n/);
  assert.match(text, /RADS\.+ NOT SET {2}\(VITALS: SET YOUR USUAL DAY\)\nBACKUP\.+ NONE YET\n/);   // a new player: nothing to lose yet
  assert.match(text, /WEATHER\.+ MONTRÉAL 14°C, RAIN\n>> RAD-STORM INCOMING — SEEK SHELTER/);
  assert.match(text, /WELCOME BACK, MALIK\.$/);
  assert.doesNotMatch(text, /BACKUP ADVISED|S\.P\.E\.C\.I\.A\.L\./);
});

test('boot: level-up points, a backup due, and no weather', () => {
  const s = fresh();
  s.unspentSpecialPoints = 2;
  s.lifetimeXp = 100;                                                     // progress, never backed up
  const text = ST.boot.lines(s, null).join('\n');
  assert.match(text, /S\.P\.E\.C\.I\.A\.L\.+ 2 POINTS TO ASSIGN/);
  assert.match(text, /BACKUP\.+ NONE YET\n>> BACKUP ADVISED: SETTINGS, EXPORT BACKUP/);
  s.lastBackup = ST.todayStr();
  ST.setRadBase({ N: 8, T: 3, C: 2 });                                    // the rad level, once its usual day is set
  const later = ST.boot.lines(s, null).join('\n');
  assert.match(later, /RADS\.+ 492 {2}\(HEAVY\)\nBACKUP\.+ TODAY\nWEATHER/);
  ST.setRadPast({ N: { n: 8, m: 96 }, T: { n: 3, m: 96 }, C: { n: 2, m: 7 } });   // max HP, once its years are entered
  assert.match(ST.boot.lines(s, null).join('\n'), /RADS\.+ 492 {2}\(HEAVY\)\nMAX HP\.+ 629 \/ 1000\nBACKUP\.+ TODAY\nWEATHER/);
  assert.match(text, /WEATHER\.+ NO SIGNAL\n\nWELCOME/);
});

test('boot: the chem-free streak\'s day and today\'s VITALS check-in', () => {
  const s = fresh();
  app.setNow('2026-10-09T08:00:00');
  let text = ST.boot.lines(s, null).join('\n');
  assert.doesNotMatch(text, /CHEM-FREE/);                                  // no run started: no line
  assert.match(text, /VITALS\.+ CHECK-IN DUE\n/);
  assert.match(text, /TRIALS\.+ 5 READY THIS WEEK/);                        // "ready", not "due" (2026-12-09)
  ST.setCleanStart('2026-09-24');
  ST.logVitals();
  text = ST.boot.lines(s, null).join('\n');
  assert.match(text, /CHEM-FREE\.+ DAY 16 {2}\(15 TO 30\)\nVITALS\.+ CHECKED IN TODAY\n/);
  ST.logLapse();
  assert.match(ST.boot.lines(s, null).join('\n'), /CHEM-FREE\.+ RESTART TOMORROW\n/);
});
