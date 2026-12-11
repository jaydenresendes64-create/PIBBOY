// render.js: user text is escaped everywhere, and ids and numbers can't
// break out of their HTML attribute, even for data that skipped
// sanitizeImported() (defence in depth).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, FILES } = require('./helpers');

const EVIL = '"><img src=x onerror=alert(1)>';
const TABS = ['tab-status', 'tab-quests', 'tab-items', 'tab-log', 'proposal-area'];

function renderEverything(state, proposal) {
  const app = loadApp({ files: FILES.render });
  const ST = app.ST;
  ST.app.state = state(ST);
  ST.app.walletExpanded = true;
  ST.render.renderAll();
  if (proposal) { ST.app.pendingProposal = proposal; ST.render.renderProposal('ai'); }
  return TABS.map(id => (app.elements[id] ? app.elements[id].innerHTML : '')).join('\n');
}
// No tag or event handler the app doesn't write itself can appear. Escaped
// text has no "<" and no '"', so every "<...>" is a real tag and every
// "..." inside one is a whole attribute value.
// The app's own line-art icons (perks, bobbleheads, a main quest's pin and
// grip) are the only <svg> it writes; any other <svg> would be a way in.
const APP_ICON = /^<svg class="(perk-icon|bobble-svg|pin-icon|grip-icon)" viewBox="[\d ]+" aria-hidden="true">$|^<\/svg>$/;
function assertInert(html) {
  const tags = html.match(/<[^>]*>/g).filter(tag => !APP_ICON.test(tag));
  tags.forEach(tag => {
    const attributes = tag.replace(/"[^"]*"/g, '""');
    assert.doesNotMatch(attributes, /^<\/?(img|script|svg|iframe|object|embed)/i, tag);
    assert.doesNotMatch(attributes, /\son[a-z]+\s*=/i, tag);
  });
}

test('user text is escaped in every tab', () => {
  const html = renderEverything(ST => {
    const s = ST.defaultState();
    s.quests.mains[0].questName = EVIL; s.quests.mains[0].title = EVIL; s.quests.mains[0].bonus[0].name = EVIL;
    s.quests.side[0].questName = EVIL; s.quests.side[0].name = EVIL;
    s.quests.daily[0].questName = EVIL; s.quests.daily[0].name = EVIL;
    s.inventory[0].name = EVIL;
    s.inventory.push({ id: 'xs', name: EVIL, category: 'SELL', price: 5 });
    s.finances.holdings = [{ id: 'h1', label: EVIL, amount: 5, rateToCAD: 1 }];
    s.log = [{ date: EVIL, text: EVIL, xp: 5, reason: EVIL }];
    s.books = [{ id: 'bk', title: EVIL, author: EVIL, date: '2026-9-26', skillGains: [{ skill: 'MUSIC', amount: 2 }] }];
    ST.app.confirmRemove = { kind: 'book', id: 'bk' };
    return s;
  }, { text: 'x', xp: 20, reason: EVIL, skillGains: [] });
  assertInert(html);
  assert.ok(html.includes('&quot;&gt;&lt;img src=x onerror=alert(1)&gt;'));
});

test('hostile ids and numbers that skipped sanitizeImported stay inert', () => {
  const html = renderEverything(ST => {
    const s = ST.defaultState();
    s.stats.STR = EVIL; s.skills.MUSIC = EVIL; s.unspentSpecialPoints = EVIL;
    const m = s.quests.mains[0];
    m.id = EVIL; m.xp = EVIL; m.progress = EVIL; m.bonus[0].id = EVIL; m.bonus[0].xp = EVIL;
    s.quests.mains.push({ id: EVIL, questName: 'S', title: 'T', progressType: 'streak', streakTarget: EVIL, streakDays: EVIL,
      lastCheckIn: null, xp: EVIL, completed: false, skillGains: [], bonus: [] });
    s.quests.side[0].id = EVIL; s.quests.side[0].xp = EVIL;
    s.quests.daily[0].id = EVIL; s.quests.daily[0].xp = EVIL;
    s.inventory[0].id = EVIL;
    s.inventory.push({ id: EVIL, name: 'n', category: 'SELL', price: EVIL });
    ST.app.confirmSell = EVIL;                            // the questions under a row, open
    ST.app.confirmRemove = { kind: 'item', id: EVIL };
    s.finances.holdings = [{ id: EVIL, label: 'L', amount: EVIL, rateToCAD: EVIL }];
    s.log = [{ date: 'd', text: 't', xp: EVIL, reason: 'r' }];
    s.books = [{ id: EVIL, title: 't', author: '', date: EVIL, skillGains: [{ skill: EVIL, amount: EVIL }] }];
    return s;
  }, { text: 'x', xp: EVIL, reason: 'r', skillGains: [{ skill: EVIL, amount: EVIL }] });
  assertInert(html);
  // An escaped id stays inside its attribute.
  assert.ok(html.includes('data-id="&quot;&gt;&lt;img src=x onerror=alert(1)&gt;"'));
});

test('a main quest at 100% shows its Complete button; below 100%, done or a streak: none to tap', () => {
  const quest = (id, fields) => Object.assign({ id, questName: id, title: 'Objective', progressType: 'percent',
    progress: 0, xp: 700, completed: false, skillGains: [], bonus: [] }, fields);
  const html = renderEverything(ST => {
    const s = ST.defaultState();
    s.quests.mains.push(quest('full', { progress: 100 }), quest('half', { progress: 50 }),
      quest('done', { progress: 100, completed: true }),
      quest('days', { progressType: 'streak', streakTarget: 7, streakDays: 0, lastCheckIn: null }));
    return s;
  });
  const button = id => (html.match(new RegExp('<button class="main-complete-btn" data-action="main-complete" data-id="' + id + '"[^>]*>')) || [null])[0];
  assert.doesNotMatch(button('full'), / hidden/);
  assert.match(button('half'), / hidden/);           // there, for the slider to show at 100%
  assert.match(button('m1'), / hidden/);             // the Caps goal, with an empty wallet
  assert.equal(button('done'), null);
  assert.equal(button('days'), null);
  assert.ok(html.includes('Complete quest &middot; +700 XP'));
});

test('QUESTS: each add row is folded behind its button until opened', () => {
  const folded = renderEverything(ST => ST.defaultState());
  ['main', 'side', 'daily'].forEach(kind => {
    assert.match(folded, new RegExp('data-action="add-open" data-key="' + kind + '" aria-expanded="false">'));
    assert.match(folded, new RegExp('<div class="add-row" id="add-' + kind + '" hidden>'));
  });
  assert.match(folded, /id="add-quest-btn">Add<\/button><button class="add-cancel" data-action="add-close">Cancel<\/button>/);
  const open = renderEverything(ST => { ST.app.addOpen = 'side'; return ST.defaultState(); });
  assert.match(open, /<div class="add-row" id="add-side">/);
  assert.match(open, /data-key="side" aria-expanded="true" hidden>/);
  assert.match(open, /<div class="add-row" id="add-daily" hidden>/);
});

test('every bobblehead has its own trophy, on the same stand', () => {
  const html = renderEverything(ST => ST.defaultState());
  const trophies = html.split('data-action="bobble"').slice(1)
    .map(part => part.slice(part.indexOf('<g class="bobble-top">'), part.indexOf('</g>')));
  assert.equal(trophies.length, 16);
  trophies.forEach(g => assert.ok(g.length > 60, 'a drawing: ' + g));
  assert.equal(new Set(trophies).size, trophies.length);     // no two alike
});

test('a normal state renders its numbers as before', () => {
  const html = renderEverything(ST => {
    const s = ST.defaultState();
    s.quests.side[0].xp = 150;
    s.finances.holdings = [{ id: 'h1', label: 'USDT', amount: 855.8, rateToCAD: 1.406 }];
    return s;
  });
  assert.ok(html.includes('+150 XP<span class="quest-gain">+3 KNOWLEDGE</span>'));
  assert.ok(html.includes('<option value="MUSIC">+3 MUSIC</option>'));        // the add row's skill menu
  assert.ok(html.includes('value="1.406"'));
  assert.ok(html.includes('$1,203.25'));
  assert.ok(html.includes('1.20 CAPS'));
  assert.ok(html.includes('data-id="s1"'));
});
