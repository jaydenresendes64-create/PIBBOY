/**
 * User actions — a tap or a typed value becomes a request to the state
 * (js/state.js: rewards go through its award(), recorded in the history),
 * followed by the matching re-render, the toasts and a (debounced) save.
 * The MAP tab's are in js/map.js (with js/places.js).
 */
(function(ST){
  'use strict';

  var el = ST.el, clamp = ST.clamp, genId = ST.genId;
  var app = ST.app;
  var R = ST.render;
  var renderHeader = R.renderHeader, renderStatus = R.renderStatus, renderQuests = R.renderQuests,
      renderInventory = R.renderInventory, renderLog = R.renderLog, renderProposal = R.renderProposal,
      updateAiIndicator = R.updateAiIndicator, renderAll = R.renderAll;
  var scheduleSave = ST.storage.scheduleSave;

  var pendingImport = null;
  // The folded add forms (render.js addFormHtml): their boxes' id prefix, the
  // first box, and the tab they're in.
  var ADD_FORMS = {
    main: {prefix:'new-main-', first:'new-main-questname', tab:'quests'},
    side: {prefix:'new-quest-', first:'new-quest-questname', tab:'quests'},
    daily: {prefix:'new-daily-', first:'new-daily-questname', tab:'quests'},
    book: {prefix:'new-book-', first:'new-book-title', tab:'items'}
  };
  function addForm(kind){ return Object.prototype.hasOwnProperty.call(ADD_FORMS, kind) ? ADD_FORMS[kind] : null; }
  function redrawAddForm(form){ if (form.tab==='items') renderInventory(); else renderQuests(); }
  var checkPlaying = false;     // a check button's animation is running
  // Taps in the quest list while a check plays wait their turn (they used to
  // be dropped without a word): once it's over and the list is drawn again,
  // each runs on its button as drawn then (gone or greyed: nothing). A tap
  // on the button that's playing, or one already waiting, is a double tap.
  var tapQueue = [], playingKey = '';
  var TAP_ATTRS = ['data-action', 'data-id', 'data-quest', 'data-key', 'data-kind'];
  function tapKey(btn){
    return TAP_ATTRS.map(function(k){ return btn.getAttribute(k) || ''; }).join('|');
  }
  function runAction(btn){
    var run = ACTIONS[btn.getAttribute('data-action')];
    if (run) run(btn, btn.getAttribute('data-id'), btn.getAttribute('data-key'));
  }
  function runQueued(){
    while (tapQueue.length && !checkPlaying){
      var key = tapQueue.shift(), list = el('tab-quests').querySelectorAll('[data-action]'), btn = null;
      for (var i=0; i<list.length && !btn; i++) if (tapKey(list[i])===key) btn = list[i];
      if (btn && !btn.disabled) runAction(btn);
    }
  }

  // A reward's toasts (what state.js gave): the XP and skills, a level-up,
  // and the S.P.E.C.I.A.L. points it trained (a daily tagged with a stat).
  function showXp(amount, leveled, skillGains, trained){
    R.showXpToast(Number(amount)||0, skillGains);
    if (leveled) R.showLevelUp();
    (trained || []).forEach(function(stat){ R.showTrained(stat); });
    renderHeader();
  }
  // After a check button (side quest, daily quest, bonus objective, streak
  // check-in) changed the state: save right away, but redraw only once the
  // button's animation is over (then `then`, if given). Taps in the quest
  // list wait until then.
  function afterCheck(btn, then){
    ST.storage.saveNow();
    checkPlaying = true;
    playingKey = tapKey(btn);
    R.playCheck(btn, function(){
      // A main quest being dragged keeps its list until the finger lifts
      // (js/reorder.js whenIdle); taps keep waiting meanwhile.
      (ST.reorder ? ST.reorder.whenIdle : function(f){ f(); })(function(){
        checkPlaying = false;
        playingKey = '';
        renderStatus();
        renderQuests();
        if (then) then();
        runQueued();
      });
    });
  }
  // A daily quest ticked, from its ○ in QUESTS or VITALS' NEXT line: its
  // reward through state.js (completeDaily: once a day), the toasts, saved at
  // once; `then` runs once the check's animation is over. False when there
  // was nothing to tick (done today already, or gone).
  function tickDaily(btn, id, then){
    var d = findQuest('daily', id), result = d && ST.completeDaily(d);
    if (!result) return false;
    showXp(result.xp, result.leveled, result.skillGains, result.trained);
    afterCheck(btn, then);
    return true;
  }

  // After the STATUS tab is redrawn, puts the keyboard focus back on the
  // matching button (when there still is one).
  function focusStatus(selector){
    var btn = el('tab-status').querySelector(selector);
    if (btn && !btn.disabled) btn.focus();
  }

  // ---------- quest / inventory actions ----------
  // The quest name and objective typed in an add row. Both are required: the
  // first empty box gets the cursor and nothing is added.
  function readNewQuest(prefix){
    var nameInput = el(prefix+'-questname');
    var objectiveInput = el(prefix+'-objective');
    var questName = nameInput.value.trim().slice(0, ST.QUEST_NAME_MAX);
    var objective = objectiveInput.value.trim();
    if (!questName){ nameInput.focus(); return null; }
    if (!objective){ objectiveInput.focus(); return null; }
    return {questName:questName, objective:objective};
  }
  // A whole number typed in a box, kept within min-max: an empty box (or
  // one that isn't a number) gives `fallback`, 0 gives the minimum.
  function readWhole(id, fallback, min, max){
    var n = parseInt(el(id).value, 10);
    return clamp(isNaN(n) ? fallback : n, min, max);
  }
  function addSideQuest(){
    var q = readNewQuest('new-quest');
    if (!q) return;
    var xp = readWhole('new-quest-xp', 100, 5, 500);
    var skill = el('new-quest-skill').value;
    var gains = ST.SKILL_KEYS.indexOf(skill)!==-1 ? [{skill:skill, amount:ST.SIDE_SKILL_GAIN}] : [];
    app.state.quests.side.push({id:genId(),questName:q.questName,name:q.objective,xp:xp,done:false,skillGains:gains});
    R.clearTyped('new-quest-');
    app.addOpen = null;
    renderQuests(); scheduleSave();
  }
  function addDailyQuest(){
    var q = readNewQuest('new-daily');
    if (!q) return;
    var xp = readWhole('new-daily-xp', 15, 5, 100);
    var daily = {id:genId(),questName:q.questName,name:q.objective,xp:xp,lastDate:null};
    var stat = el('new-daily-stat').value;               // the stat it trains, if any
    if (ST.STAT_KEYS.indexOf(stat)!==-1) daily.stat = stat;
    app.state.quests.daily.push(daily);
    R.clearTyped('new-daily-');
    app.addOpen = null;
    renderQuests(); scheduleSave();
  }
  function addMainQuest(){
    var q = readNewQuest('new-main');
    if (!q) return;
    var xp = readWhole('new-main-xp', 1000, 10, 5000);
    var quest = {id:genId(), questName:q.questName, title:q.objective.slice(0,60),
      progressType:'percent', progress:0, xp:xp, completed:false, skillGains:[], bonus:[]};
    if (el('new-main-type').value==='streak'){
      quest.progressType = 'streak';
      quest.streakTarget = readWhole('new-main-days', 7, 1, ST.STREAK_MAX_DAYS);
      quest.streakDays = 0;
      quest.lastCheckIn = null;
      quest.bestStreak = 0;
      var per = readWhole('new-main-perday', 1, 1, ST.PER_DAY_MAX);   // done several times a day
      if (per>1) quest.perDay = per;
    } else if (el('new-main-type').value==='caps'){
      var target = Number(el('new-main-caps').value);
      quest.progressType = 'caps';
      quest.capsTarget = isFinite(target) && target>0 ? clamp(target, 0.01, 1e6) : 5;
    } else if (el('new-main-type').value==='places'){
      var cc = el('new-main-cc').value;
      quest.progressType = 'places';
      quest.placesTarget = readWhole('new-main-places', 5, 1, ST.PLACES_TARGET_MAX);
      quest.placesCc = ST.COUNTRY_CODES.indexOf(cc)!==-1 ? cc : '';
    }
    app.state.quests.mains.push(quest);
    R.clearTyped('new-main-');
    app.addOpen = null;
    syncCaps();
    ST.syncPlacesQuests();
    renderQuests(); scheduleSave();
  }
  // Caps quests follow the wallet: after any change to it (a row added,
  // removed or re-rated, a sale), their bars move. One that reached its
  // target shows its Complete button: the reward waits for that tap
  // (ST.mainReady), so a typo in the wallet pays nothing. Returns how many
  // are at their target.
  function syncCaps(){
    return ST.syncCapsQuests().length;
  }
  function walletChanged(){
    syncCaps();
    renderQuests();
  }
  // A main quest that moved (pinned, unpinned, dragged or moved with the
  // arrow keys, js/reorder.js): its card scrolled into view if it left it,
  // flashed, and the focus back on the control that moved it.
  function showMovedMain(id, control){
    var card = document.querySelector('.main-quest-card[data-id="'+id+'"]');
    if (!card) return;
    if (card.scrollIntoView) card.scrollIntoView({block:'nearest', behavior:ST.stayStill() ? 'auto' : 'smooth'});
    if (!ST.stayStill()) card.classList.add('row-flash');
    var again = card.querySelector(control);
    if (again) again.focus({preventScroll:true});
  }
  function findMain(id){
    return app.state.quests.mains.filter(function(x){ return x.id===id; })[0] || null;
  }
  // Grants a main quest's XP and skill gains, once (ST.completeMain): its
  // Complete button, or a streak's last check-in.
  function completeMainQuest(m){
    var reward = ST.completeMain(m);
    if (!reward) return;
    R.showQuestCompleted(m.questName || m.title);
    showXp(reward.xp, reward.leveled, reward.skillGains);
    renderStatus();
  }
  // A streak quest's check-in, once a day (Iron Will's XP with it);
  // reaching the target completes it. One done several times a day
  // (ST.streakTap): each tap before the day's last only counts ('tally').
  function checkIn(m, forLastNight){
    var result = ST.streakTap(m, forLastNight);
    if (!result || result==='tally') return result;
    var bonus = ST.rewardCheckIn(m);
    if (bonus.xp>0) showXp(bonus.xp, bonus.leveled);
    if (result==='target') completeMainQuest(m);
    return true;
  }
  // Its taps, one at a time: a second tap of a double tap (sooner than
  // TALLY_GAP_MS after the last on that quest) would count one not done.
  // lastTally / lastUntap: when each quest's last tap / −1 counted.
  var TALLY_GAP_MS = 700, lastTally = {}, lastUntap = {};
  function tooQuick(m, last){
    var at = (last || lastTally)[m.id], gap = Date.now()-at;
    return ST.perDay(m)>1 && at!==undefined && gap>=0 && gap<TALLY_GAP_MS;
  }
  // A tap that only counted: saved at once, the count pops. The focus goes to
  // the count, not the ○ drawn again (a held key would tap on), as on NEXT.
  function tallied(m){
    if (ST.sfx) ST.sfx.play('tick');
    ST.storage.saveNow();
    app.tallyBump = m.id;
    renderQuests();
    focusIn('[data-tally="'+m.id+'"]');
  }
  function focusIn(selector){
    var box = el('tab-quests').querySelector(selector);
    if (box) box.focus();
  }
  // A tap on the ○ (or its answer to "for last night or today?"): counted
  // (tallied), or the day's check-in with its check animation, on the ○.
  function tapFor(btn, m, forLastNight){
    var result = checkIn(m, forLastNight);
    if (result) lastTally[m.id] = Date.now();
    if (result==='tally') tallied(m);
    else if (result) afterCheck(el('tab-quests').querySelector('[data-action="main-checkin"][data-id="'+m.id+'"]') || btn);
    return result;
  }
  // A price typed in a box: a number of 0 or more, null when the box is
  // empty, undefined when what's in it isn't a price.
  function readPrice(input){
    var text = input.value.trim();
    if (!text) return null;
    var price = Number(text);
    return isFinite(price) && price>=0 ? price : undefined;
  }
  function addInventoryItem(){
    var name = el('new-item-name').value.trim();
    if (!name) return;
    var cat = el('new-item-cat').value;
    var item = {id:genId(),name:name,category:cat};
    if (cat==='SELL'){
      var priceInput = el('new-item-price');
      var price = readPrice(priceInput);
      if (price===undefined){ priceInput.focus(); return; }
      if (price!==null) item.price = price;
    }
    app.state.inventory.push(item);
    R.clearTyped('new-item-');
    renderInventory(); scheduleSave();
  }
  // A book finished (ITEMS → BOOKS): its XP and skill points now
  // (ST.readBook), a banner, and the form folded and emptied.
  function addBook(){
    var titleInput = el('new-book-title');
    if (!titleInput.value.trim()){ titleInput.focus(); return; }
    var result = ST.readBook(titleInput.value, el('new-book-author').value, el('new-book-skill').value, el('new-book-amount').value);
    if (!result) return;
    R.clearTyped('new-book-');
    app.addOpen = null;
    R.showBookRead(result.book.title);
    showXp(result.xp, result.leveled, result.skillGains);
    renderInventory(); renderStatus();
    ST.storage.saveNow();
  }
  function findItem(id){
    return app.state.inventory.filter(function(x){ return x.id===id; })[0] || null;
  }
  // "Sold for $X? Yes": the amount in the question's box, which starts at
  // the asking price and can be changed. An empty or wrong amount keeps the
  // question open with the cursor in the box.
  function confirmSale(id){
    var input = el('sell-amount-'+id);
    var amount = input ? readPrice(input) : undefined;
    if (amount===undefined || amount===null){ if (input) input.focus(); return; }
    var sale = ST.sellItem(id, amount);
    app.confirmSell = null;
    if (sale){
      R.showSold(sale.name);
      showXp(sale.xp, sale.leveled);
      renderStatus(); renderLog();
      walletChanged();
      scheduleSave();
    }
    renderInventory();
  }
  function addHolding(){
    var labelInput = el('new-wallet-label');
    var amountInput = el('new-wallet-amount');
    var rateInput = el('new-wallet-rate');
    var label = labelInput.value.trim();
    var amountText = amountInput.value.trim();
    var amount = Number(amountText);
    var rate = Number(rateInput.value);
    if (!label) return;
    // Number('') is 0, so an empty amount used to add a row worth nothing.
    if (!amountText || !isFinite(amount)){ amountInput.focus(); return; }
    if (!isFinite(rate) || rate<=0) rate = 1;
    app.state.finances.holdings.push({id:genId(), label:label, amount:amount, rateToCAD:rate});
    R.clearTyped('new-wallet-');
    renderInventory(); walletChanged(); scheduleSave();
  }

  // ---------- removing, after "Yes, remove" ----------
  var REMOVE_REDRAW = {side:'quests', daily:'quests', item:'items', wallet:'items', book:'items'};
  function redraw(kind){
    if (REMOVE_REDRAW[kind]==='quests') renderQuests(); else renderInventory();
  }
  // Asks "Remove this ...?" under the row (render.js), with the focus on
  // Cancel. One row question at a time (a sale's included).
  function askRemove(kind, id){
    app.confirmRemove = {kind:kind, id:id};
    app.confirmSell = null;
    app.confirmMove = null;
    redraw(kind);
    var cancel = document.querySelector('[data-action="remove-no"]');
    if (cancel) cancel.focus();
  }
  function remove(kind, id){
    var state = app.state;
    var keep = function(x){ return x.id!==id; };
    if (kind==='side') state.quests.side = state.quests.side.filter(keep);
    else if (kind==='daily') state.quests.daily = state.quests.daily.filter(keep);
    else if (kind==='item') state.inventory = state.inventory.filter(keep);
    else if (kind==='wallet') state.finances.holdings = state.finances.holdings.filter(keep);
    else if (kind==='book') state.books = state.books.filter(keep);          // its XP and skill points stay
    else return;
    app.confirmRemove = null;
    redraw(kind);
    if (kind==='wallet') walletChanged();
    scheduleSave();
  }

  // ---------- quest names ----------
  function findQuest(kind, id){
    var quests = app.state.quests;
    if (kind==='main') return findMain(id);
    var list = kind==='side' ? quests.side : kind==='daily' ? quests.daily : [];
    return list.filter(function(x){ return x.id===id; })[0] || null;
  }
  // Turns a quest's name (or its "+ name" link) into a text box. Enter or
  // tapping elsewhere saves it, Escape cancels; saving an empty box removes
  // the name.
  function startRename(btn){
    var kind = btn.getAttribute('data-kind');
    var quest = findQuest(kind, btn.getAttribute('data-id'));
    if (!quest) return;
    if (app.finishRename) app.finishRename();
    var input = document.createElement('input');
    input.type = 'text';
    input.className = 'quest-title-input';
    input.maxLength = ST.QUEST_NAME_MAX;
    input.placeholder = 'Quest name';
    input.setAttribute('aria-label', 'Quest name');
    input.value = quest.questName || '';

    var open = true;
    function finish(save, refocus){
      if (!open) return;
      open = false;
      app.finishRename = null;
      document.removeEventListener('pointerdown', onPointerDown, true);
      // Not when the quest is no longer in the state (another window's
      // newer save replaced it): that would save nothing.
      if (save && findQuest(kind, quest.id)===quest){
        var name = input.value.trim().slice(0, ST.QUEST_NAME_MAX);
        if (name!==(quest.questName||'')){ quest.questName = name; scheduleSave(); }
      }
      var back = R.swapQuestTitle(input, kind, quest);
      if (refocus && back) back.focus();
    }
    function commit(){ finish(true, false); }
    // Tapping a plain part of the page doesn't always take the focus away
    // from the box (iOS), so any tap outside it counts.
    function onPointerDown(e){ if (e.target!==input) commit(); }

    input.addEventListener('keydown', function(e){
      if (e.key==='Enter'){ e.preventDefault(); finish(true, true); }
      else if (e.key==='Escape'){ e.preventDefault(); finish(false, true); }
    });
    input.addEventListener('blur', commit);
    document.addEventListener('pointerdown', onPointerDown, true);
    app.finishRename = commit;
    btn.replaceWith(input);
    input.focus();
    input.select();
  }

  // ---------- log analysis ----------
  // Nothing typed is lost (2026-12-09): the journal box is kept as it's
  // typed (DRAFT_KEY), and a proposal waiting for Accept or Reject with its
  // text (PENDING_KEY), on this device only (not in the state, so not in
  // backups). Closed by iOS, the app gives both back (restoreJournal).
  var DRAFT_KEY = 'status_terminal_log_draft', PENDING_KEY = 'status_terminal_log_pending';
  function keep(key, value){
    try{ if (value) localStorage.setItem(key, value); else localStorage.removeItem(key); return true; }catch(e){ return false; }
  }
  function kept(key){
    try{ return localStorage.getItem(key) || ''; }catch(e){ return ''; }
  }
  // Each proposal has an id; `kept`: written on this device (in memory only).
  function setPending(p){
    if (p && !p.id) p.id = genId();
    app.pendingProposal = p;
    var wrote = keep(PENDING_KEY, p ? JSON.stringify(p) : '');
    if (p) p.kept = wrote;
  }
  // The proposal kept, checked like a new one (ai.js sanitizeProposal);
  // null when there's none (or it can't be read).
  function keptPending(){
    var raw;
    try{ raw = JSON.parse(kept(PENDING_KEY) || 'null'); }catch(e){ return null; }
    if (!raw || typeof raw!=='object' || typeof raw.text!=='string' || !raw.text.trim()) return null;
    var p = ST.ai.sanitizeProposal(raw);
    p.text = raw.text;
    p.source = raw.source==='ai' ? 'ai' : 'offline';
    p.id = typeof raw.id==='string' ? raw.id.slice(0, 40) : '';
    p.kept = true;
    return p;
  }
  // Another window accepted or rejected it (or made a newer one): the one
  // kept here is no longer it, so it isn't this window's to pay.
  function pendingStale(){
    var p = app.pendingProposal, k;
    if (!p || !p.kept) return false;
    k = keptPending();
    return !k || k.id!==p.id;
  }
  // After the LOG tab is drawn (render.js renderLog): the draft back in the
  // empty box (once, when the app opens: later the box keeps what's typed),
  // the waiting proposal back under it.
  var draftRestored = false;
  function restoreJournal(){
    var input = el('log-input');
    if (!draftRestored && input){
      draftRestored = true;
      if (!input.value) input.value = kept(DRAFT_KEY);
    }
    if (pendingStale()) app.pendingProposal = null;
    if (app.pendingProposal && el('proposal-area')) renderProposal(app.pendingProposal.source);
  }
  function acceptProposal(){
    if (!app.pendingProposal) return;
    if (pendingStale()){ rejectProposal(true); return; }
    var reward = ST.acceptJournal(app.pendingProposal);          // XP, skills, the journal line
    showXp(reward.xp, reward.leveled);
    setPending(null);
    renderStatus(); renderLog();
    scheduleSave();
  }
  // stale: only this window's copy goes (the kept one is another window's).
  function rejectProposal(stale){
    if (stale===true || pendingStale()) app.pendingProposal = null; else setPending(null);
    var area = el('proposal-area');
    if (area) area.innerHTML = '';
  }
  function analyzeEntry(){
    var input = el('log-input');
    var text = input.value.trim();
    if (!text) return;
    var btn = el('analyze-btn');
    btn.disabled = true;
    el('proposal-area').innerHTML = '<div class="thinking">Thinking...</div>';

    function handleResult(result, source){
      setPending({text:text, xp:result.xp, reason:result.reason, skillGains:result.skillGains, source:source});
      keep(DRAFT_KEY, '');                    // the text is the proposal's now
      renderProposal(source);
      btn.disabled = false;
      input.value = '';
    }

    if (app.aiAvailable){
      ST.ai.analyze(text).then(function(data){
        handleResult(ST.ai.sanitizeProposal(data), 'ai');
      }).catch(function(err){
        if (ST.ai.isPermanentError(err)){ app.aiAvailable=false; updateAiIndicator(); }
        handleResult(ST.ai.localHeuristic(text), 'offline');
      });
    } else {
      handleResult(ST.ai.localHeuristic(text), 'offline');
    }
  }

  // ---------- export / import / reset ----------
  // The file handed over (not cancelled): today is the last backup, and the
  // reminder stops. One at a time: a second tap while the share
  // sheet opens is refused by the phone, and must not count as a backup.
  // `then`: after a backup made (VITALS' Back up line draws itself again).
  var exporting = false;
  function exportData(then){
    if (exporting) return;
    exporting = true;
    ST.storage.exportFile(app.state).then(function(done){
      exporting = false;
      if (!done) return;
      var wasDue = ST.backupDue();
      ST.markBackup();
      R.renderBackup();
      if (ST.vitals && ST.vitals.render) ST.vitals.render();      // its BACKUP line goes, whichever button
      R.showBackupSaved(wasDue);
      scheduleSave();
      if (typeof then==='function') then();
    }, function(){ exporting = false; });
  }
  // Every question left open under a row or in a banner is dropped (the
  // data under it changed as a whole).
  function clearQuestions(){
    app.confirmRemoveMain = null;
    app.confirmSell = null;
    app.confirmRemove = null;
    app.confirmMove = null;
    app.confirmSpecial = null;
    app.confirmPerk = null;
    app.confirmLapse = false;
    app.streakEdit = false;
    app.radForm = false;
    app.hpForm = false;
    app.trialConfirm = null;
    app.trialRemove = null;
    app.trialHide = null;
    app.tallyAsk = null;
  }
  // A whole new state (a backup, a reset): drawn, caps quests brought up to
  // date with its wallet, and saved; the settings close on it.
  // The data as it was is kept first (storage.keepPrevious): Settings →
  // Undo puts it back. `reason`: 'import', 'reset' or 'undo'.
  function replaceState(state, reason){
    ST.storage.keepPrevious(app.state, reason).then(refreshUndo);
    app.state = state;
    setPending(null);
    clearQuestions();
    el('reset-confirm-area').innerHTML = '';
    renderAll();
    var moved = ST.syncPlacesQuests();
    if (syncCaps() || moved) renderQuests();
    ST.storage.saveNow();
    closeSettings(false);
  }

  // ---------- settings ----------
  // The panel over the app (index.html #settings), opened by the topbar's
  // gear, closed by ×, Escape or a tap outside it. The keyboard focus goes
  // into it, and back to the gear after.
  function openSettings(){
    var box = el('settings');
    if (!box || !box.hidden) return;
    box.hidden = false;
    box.scrollTop = 0;
    refreshUndo();
    renderErrors();
    renderVersion();
    document.body.classList.add('modal-open');
    el('settings-btn').setAttribute('aria-expanded', 'true');
    el('settings-close').focus();
  }
  function closeSettings(refocus){
    var box = el('settings');
    if (!box || box.hidden) return;
    box.hidden = true;
    document.body.classList.remove('modal-open');
    el('settings-btn').setAttribute('aria-expanded', 'false');
    el('reset-confirm-area').innerHTML = '';
    pendingImport = null;
    pendingMerge = null;
    if (refocus!==false) el('settings-btn').focus();
  }
  function importBackup(file){
    pendingMerge = null;
    ST.storage.readJsonFile(file).then(function(raw){
      var imported = ST.sanitizeImported(raw);
      if (!imported) throw new Error('Not a Status Terminal backup');
      pendingImport = imported;
      el('reset-confirm-area').innerHTML = importQuestion(ST.compareBackup(app.state, imported))+
        '<button id="import-confirm-btn">Yes, replace</button>'+
        '<button id="import-cancel-btn">Cancel</button>';
    }).catch(function(){
      pendingImport = null;
      if (ST.sfx) ST.sfx.play('error');
      el('reset-confirm-area').innerHTML = '<span class="reset-warning">That file isn’t a Status Terminal backup.</span>';
    });
  }
  // Before a backup replaces everything: what it holds next to what's here,
  // and a warning when it's older or would lose things only this phone has.
  function importQuestion(c){
    function when(t){ return t ? 'last used '+new Date(t).toLocaleDateString('en-US', {month:'short', day:'numeric', year:'numeric'}) : 'never used'; }
    function line(label, x){
      return '<span class="import-line">'+label+': level '+x.level+' · '+ST.commas(x.lifetimeXp)+' XP · '+x.checkins+' check-ins · '+
        x.urges+' urges · '+ST.escapeHtml(when(x.last))+'</span>';
    }
    var lost = [];
    if (c.lose.xp) lost.push(ST.commas(c.lose.xp)+' XP');
    if (c.lose.checkins) lost.push(c.lose.checkins+' check-in'+(c.lose.checkins===1 ? '' : 's'));
    if (c.lose.urges) lost.push(c.lose.urges+' urge'+(c.lose.urges===1 ? '' : 's'));
    if (c.lose.journal) lost.push(c.lose.journal+' journal entr'+(c.lose.journal===1 ? 'y' : 'ies'));
    if (c.lose.places) lost.push(c.lose.places+' place'+(c.lose.places===1 ? '' : 's'));
    return '<span class="import-compare">'+line('This backup', c.backup)+line('On this phone', c.here)+'</span>'+
      (c.older || lost.length ? '<span class="reset-warning">'+(c.older ? 'This backup is older than what’s on this phone. ' : '')+
        (lost.length ? 'Replacing loses '+lost.join(', ')+'. ' : '')+'Export a backup of this phone first if you’re unsure.</span>' : '')+
      '<span class="reset-warning">Replace all data with this backup?</span>';
  }
  function confirmImport(){
    if (!pendingImport) return;
    var imported = pendingImport;
    pendingImport = null;
    replaceState(imported, 'import');
  }
  function cancelImport(){
    pendingImport = null;
    el('reset-confirm-area').innerHTML = '';
  }
  // ---------- the old terminal's data ----------
  // A backup of the owner's in-Claude version: what it has that this app
  // keeps is added (state.js mergeOld), after a question saying what: its
  // VITALS check-ins, chem-free streak, urges, training, and the daily and
  // side quests not here yet. XP, level and everything else stay as they are.
  var pendingMerge = null;
  function mergeSummary(added){
    var parts = [];
    function count(n, one, many){ if (n) parts.push(n+' '+(n===1 ? one : many)); }
    count(added.vitals, 'check-in', 'check-ins');
    if (added.streak) parts.push('the chem-free streak');
    count(added.lapses, 'lapse date', 'lapse dates');
    count(added.urges, 'urge ridden out', 'urges ridden out');
    count(added.dailies, 'daily quest', 'daily quests');
    count(added.side, 'side quest', 'side quests');
    if (added.training) parts.push('S.P.E.C.I.A.L. training');
    return parts;
  }
  function mergeBackup(file){
    pendingImport = null;
    ST.storage.readJsonFile(file).then(function(raw){
      var src = ST.sanitizeImported(raw);
      if (!src) throw new Error('Not a Status Terminal backup');
      // On a copy first: only what it would add.
      var parts = mergeSummary(ST.mergeOld(JSON.parse(JSON.stringify(app.state)), src));
      if (!parts.length){
        pendingMerge = null;
        el('reset-confirm-area').innerHTML = '<span class="confirm-ok">Nothing new to add from that file.</span>';
        return;
      }
      pendingMerge = src;
      el('reset-confirm-area').innerHTML =
        '<span class="confirm-ok">Add '+parts.join(', ')+'? Your XP, level and everything else stay as they are.</span>'+
        '<button id="merge-confirm-btn">Yes, add</button>'+
        '<button id="merge-cancel-btn">Cancel</button>';
    }).catch(function(){
      pendingMerge = null;
      if (ST.sfx) ST.sfx.play('error');
      el('reset-confirm-area').innerHTML = '<span class="reset-warning">That file isn’t a Status Terminal backup.</span>';
    });
  }
  function confirmMerge(){
    if (!pendingMerge) return;
    ST.storage.keepPrevious(app.state, 'merge').then(refreshUndo);
    ST.mergeOld(app.state, pendingMerge);
    pendingMerge = null;
    el('reset-confirm-area').innerHTML = '';
    renderAll();
    ST.storage.saveNow();             // a streak milestone reached is paid just after (checkBobbleheads)
    closeSettings(false);
    R.showNotice('Added from the old terminal');
  }

  function showResetConfirm(){
    pendingImport = null;
    pendingMerge = null;
    el('reset-confirm-area').innerHTML =
      '<span class="reset-warning">Erase all progress? Holotapes and custom sounds stay on this device.</span>'+
      '<button id="reset-confirm-btn">Yes, erase</button>'+
      '<button id="reset-cancel-btn">Cancel</button>';
  }
  function doReset(){
    replaceState(ST.defaultState(), 'reset');
  }

  // ---------- the version, in Settings → About ----------
  // The service worker's VERSION (a hash of the app's files, sw.js), and whether a newer one is
  // ready: an update comes in when the app goes to the background (main.js watchUpdates).
  var knownVersion = null;       // what the service worker said, for the copied error list
  function renderVersion(){
    var line = el('app-version');
    if (!line) return;
    if (!ST.appVersion){ line.textContent = 'Version: no offline copy'; return; }
    ST.appVersion().then(function(v){
      knownVersion = v ? v.version : null;
      line.textContent = !v ? 'Version: no offline copy' :
        'Version '+v.version+(v.waiting ? ' · a newer one is ready: it comes in when you leave the app' : '');
    });
  }

  // ---------- the app's errors (js/errors.js), in Settings → About ----------
  function renderErrors(){
    var l = ST.errors ? ST.errors.list() : [], last = l[l.length-1];
    var line = el('error-log'), copy = el('errors-copy-btn'), clear = el('errors-clear-btn');
    if (!line || !copy || !clear) return;
    copy.hidden = clear.hidden = !last;
    if (!last){ line.textContent = 'Errors: none'; return; }
    var d = new Date(last.t);
    line.textContent = 'Errors: '+l.length+' · last '+d.toLocaleDateString('en-US', {month:'short', day:'numeric'})+' at '+
      (d.getHours()<10 ? '0' : '')+d.getHours()+':'+(d.getMinutes()<10 ? '0' : '')+d.getMinutes()+' — '+last.message;
  }
  // The list as text, headed by the version and the browser (what a fix needs to know). Written
  // at once, in the tap: an iPhone refuses a copy made after waiting for something.
  function copyErrors(){
    var text = 'PIBBOY '+(knownVersion ? 'version '+knownVersion : '(version unknown)')+'\n'+
      (navigator.userAgent || '')+'\n'+(ST.errors ? ST.errors.text() : '');
    var copied = navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(text) : Promise.reject(new Error('no clipboard'));
    copied.then(function(){ R.showNotice('Error list copied'); }, function(){ R.showNotice('Couldn’t copy: long-press the line above to select it'); });
  }

  // ---------- undo the last replace ----------
  // Settings shows "Undo last replace" while a copy from before the last
  // import, reset or merge is kept: it says when and what it holds, asks,
  // then puts it back, keeping what's here now in its place (so the undo
  // can be undone too).
  var UNDO_WHAT = {import:'the import', reset:'the reset', merge:'adding from the old terminal', undo:'the last undo'};
  var previous = null;
  function refreshUndo(){
    return ST.storage.readPrevious().then(function(p){
      previous = p;
      var btn = el('undo-btn'), note = el('undo-note');
      if (!btn || !note) return;
      btn.hidden = note.hidden = !p;
      if (!p) return;
      var s = ST.stateSummary(p.state), d = new Date(p.at);
      note.textContent = 'From before '+(UNDO_WHAT[p.reason] || 'the last replace')+', '+d.toLocaleDateString('en-US', {month:'short', day:'numeric'})+
        ' at '+(d.getHours()<10 ? '0' : '')+d.getHours()+':'+(d.getMinutes()<10 ? '0' : '')+d.getMinutes()+
        ': level '+s.level+' · '+ST.commas(s.lifetimeXp)+' XP · '+s.checkins+' check-ins.';
    });
  }
  function askUndo(){
    if (!previous) return;
    pendingImport = null;
    pendingMerge = null;
    el('reset-confirm-area').innerHTML =
      '<span class="reset-warning">Put back the data from before '+(UNDO_WHAT[previous.reason] || 'the last replace')+'? What’s here now is kept, to undo this.</span>'+
      '<button id="undo-confirm-btn">Yes, put it back</button>'+
      '<button id="undo-cancel-btn">Cancel</button>';
  }
  function doUndo(){
    var p = previous;
    if (!p) return;
    previous = null;
    replaceState(p.state, 'undo');
    R.showNotice('Put back as it was');
  }

  // ---------- other windows / leaving ----------
  // Another window saved newer data (storage.js): show it instead. `lost`:
  // a change made here wasn't saved, since it would have overwritten it.
  function adoptState(state, lost){
    app.state = state;
    clearQuestions();
    renderAll();
    if (syncCaps()){ renderQuests(); scheduleSave(); }
    if (lost) R.showConflictWarning();
  }
  // Before the page is hidden or closed: a quest name still being typed is
  // saved like a tap elsewhere would. (Objectives and rates are in the state
  // as they're typed.)
  function commitEdits(){
    if (app.finishRename) app.finishRename();
  }

  // ---------- taps ----------
  // What a button with data-action does, by that action: run(button, id, key)
  // with its data-id and data-key. One row question at a time: opening one
  // (remove, sell, move) closes the others.
  function reward(btn, result){
    if (!result) return;
    showXp(result.xp, result.leveled, result.skillGains, result.trained);
    afterCheck(btn);
  }
  var ACTIONS = {
    // S.P.E.C.I.A.L.: a level-up point, only after "Yes".
    'special-assign': function(btn, id, key){
      var s = app.state;
      if (!((s.unspentSpecialPoints||0)>0 && ST.STAT_KEYS.indexOf(key)!==-1 && s.stats[key]<10)) return;
      app.confirmSpecial = key;
      renderStatus();
      focusStatus('[data-action="special-no"]');
    },
    'special-yes': function(){
      var key = app.confirmSpecial;
      app.confirmSpecial = null;
      if (key && ST.spendSpecialPoint(key)) scheduleSave();
      renderStatus();
      focusStatus('[data-action="special-assign"][data-key="'+key+'"]');
    },
    'special-no': function(){
      var key = app.confirmSpecial;
      app.confirmSpecial = null;
      renderStatus();
      focusStatus('[data-action="special-assign"][data-key="'+key+'"]');
    },
    // Perks: the chart, then a rank of one, only after "Yes".
    'perk-chart': function(){
      app.perkChart = !app.perkChart;
      app.confirmPerk = null;
      renderStatus();
      var chart = document.querySelector('.perk-chart');
      if (chart && chart.scrollIntoView) chart.scrollIntoView({block:'nearest', behavior:ST.stayStill() ? 'auto' : 'smooth'});
    },
    'perk-take': function(btn, id, key){
      if (!ST.perkOpen(key) || (app.state.unspentPerkPoints||0)<=0) return;
      app.confirmPerk = key;
      renderStatus();
      focusStatus('[data-action="perk-no"]');
    },
    'perk-yes': function(){
      var key = app.confirmPerk, rank = key ? ST.takePerk(key) : 0;
      app.confirmPerk = null;
      if (rank){ R.showPerk(ST.perkById(key).name, rank); scheduleSave(); }
      renderStatus();
      focusStatus('.perk-chart-btn');
    },
    'perk-no': function(){
      var key = app.confirmPerk;
      app.confirmPerk = null;
      renderStatus();
      focusStatus('[data-action="perk-take"][data-key="'+key+'"]');
    },
    // A bobblehead tapped: what it is and how it's found, under the shelf.
    'bobble': function(btn, id, key){
      app.bobbleOpen = app.bobbleOpen===key ? null : key;
      renderStatus();
      focusStatus('[data-action="bobble"][data-key="'+key+'"]');
    },
    // "30 more" under the journal: older entries, the first of them focused.
    'log-more': function(btn){
      var before = Number(btn.getAttribute('data-shown')) || 0;
      app.logShown = before + 30;
      renderLog();
      var entries = el('tab-log').querySelectorAll('.log-entry');
      if (entries[before]){ entries[before].setAttribute('tabindex', '-1'); entries[before].focus(); }
    },
    // "10 more" under the books: older ones, the first of them focused.
    'books-more': function(btn){
      var before = Number(btn.getAttribute('data-shown')) || 0;
      app.booksShown = before + 10;
      renderInventory();
      var rows = el('tab-items').querySelectorAll('.book-item');
      if (rows[before]){ rows[before].setAttribute('tabindex', '-1'); rows[before].focus(); }
    },
    // A skill tapped: where its points came from, under it (tap again to close).
    'skill': function(btn, id, key){
      app.skillOpen = app.skillOpen===key ? null : key;
      renderStatus();
      focusStatus('[data-action="skill"][data-key="'+key+'"]');
    },
    // Quests: every reward through state.js, once (completeSide/Daily/Bonus).
    'quest-complete': function(btn, id){
      var q = findQuest('side', id);
      reward(btn, q && ST.completeSide(q));
    },
    'daily-toggle': function(btn, id){ tickDaily(btn, id); },
    'bonus-toggle': function(btn, id){
      var owner = findMain(btn.getAttribute('data-quest'));
      var b = owner && (owner.bonus||[]).filter(function(x){ return x.id===id; })[0];
      reward(btn, b && ST.completeBonus(b, owner));
    },
    'main-checkin': function(btn, id){
      var m = findMain(id);
      if (!m || tooQuick(m)) return;
      if (ST.lastNight(m)){                  // after midnight, last night left short: which day?
        app.tallyAsk = m.id;
        renderQuests();
        focusIn('[data-ask="'+m.id+'"]');
        return;
      }
      tapFor(btn, m, false);
    },
    'main-tap-when': function(btn, id, key){
      var m = findMain(id);
      if (!m || app.tallyAsk!==id || tooQuick(m)) return;
      app.tallyAsk = null;
      if (!tapFor(btn, m, key==='night')) renderQuests();   // 4:00 passed meanwhile: as it is now
    },
    // A tap counted by mistake (a quest done several times a day): one less
    // today, before the day counts. One at a time, like the ○.
    'main-untap': function(btn, id){
      var m = findMain(id);
      if (!m || tooQuick(m, lastUntap) || !ST.streakUntap(m)) return;
      lastUntap[m.id] = Date.now();
      delete lastTally[m.id];                // the next tap is meant
      ST.storage.saveNow();
      renderQuests();
      focusIn('[data-tally="'+m.id+'"]');
    },
    // A main quest at 100% (its slider, or the wallet for a Caps goal): its
    // reward only with this tap.
    'main-complete': function(btn, id){
      var m = findMain(id);
      if (!ST.mainReady(m)) return;
      completeMainQuest(m);
      renderQuests();
      ST.storage.saveNow();
    },
    // Pinned on top of the list, or unpinned (ST.pinMain): the card goes to
    // its new place, shown and flashed there.
    'main-pin': function(btn, id){
      if (ST.pinMain(id)===null) return;
      renderQuests(); scheduleSave();
      showMovedMain(id, '.pin-btn');
    },
    'main-remove': function(btn, id){
      app.confirmRemoveMain = id;
      renderQuests();
      var cancel = document.querySelector('[data-action="main-remove-no"]');
      if (cancel) cancel.focus();
    },
    'main-remove-yes': function(btn, id){
      app.state.quests.mains = app.state.quests.mains.filter(function(x){ return x.id!==id; });
      app.confirmRemoveMain = null;
      renderQuests(); scheduleSave();
    },
    'main-remove-no': function(){
      app.confirmRemoveMain = null;
      renderQuests();
    },
    'rename': function(btn){ startRename(btn); },
    // An add form (QUESTS, BOOKS), unfolded by its "+ New ..." button
    // (render.js addFormHtml) with the cursor in its first box; Cancel folds
    // it and empties it. Adding folds it too. One open at a time.
    'add-open': function(btn, id, key){
      var form = addForm(key), was = addForm(app.addOpen);
      if (!form) return;
      app.addOpen = key;
      if (was && was.tab!==form.tab) redrawAddForm(was);
      redrawAddForm(form);
      var first = el(form.first);
      if (first) first.focus();
    },
    'add-close': function(){
      var form = addForm(app.addOpen);
      app.addOpen = null;
      if (!form) return;
      R.clearTyped(form.prefix);
      redrawAddForm(form);
    },
    // Removing a row: asks first, under it.
    'quest-remove': function(btn, id){ askRemove('side', id); },
    'daily-remove': function(btn, id){ askRemove('daily', id); },
    'inv-remove': function(btn, id){ askRemove('item', id); },
    'wallet-remove': function(btn, id){ askRemove('wallet', id); },
    'book-remove': function(btn, id){ askRemove('book', id); },
    'remove-yes': function(btn, id){ remove(btn.getAttribute('data-kind'), id); },
    'remove-no': function(btn){
      app.confirmRemove = null;
      redraw(btn.getAttribute('data-kind'));
    },
    // Items: move to another category, sell.
    'inv-move': function(btn, id){
      app.confirmMove = app.confirmMove===id ? null : id;
      app.confirmRemove = null;
      app.confirmSell = null;
      renderInventory();
      var firstChoice = document.querySelector('[data-action="move-to"]');
      if (firstChoice) firstChoice.focus();
    },
    'move-to': function(btn, id, key){
      app.confirmMove = null;
      if (ST.moveItem(id, key)) scheduleSave();
      renderInventory();
    },
    'move-no': function(){
      app.confirmMove = null;
      renderInventory();
    },
    'sell': function(btn, id){
      app.confirmSell = id;
      app.confirmRemove = null;
      app.confirmMove = null;
      renderInventory();
      var amountBox = el('sell-amount-'+id);
      if (amountBox) amountBox.focus();
    },
    'sell-yes': function(btn, id){ confirmSale(id); },
    // The header's rad meter: the rad level, in VITALS (a tab that never waits).
    'rads': function(){
      R.switchTab('vitals');
      if (ST.vitals) ST.vitals.showRad();
      if (ST.mascot) ST.mascot.onTab('vitals');
    },
    'sell-no': function(){
      app.confirmSell = null;
      renderInventory();
    }
  };
  // Buttons known by their id.
  var BUTTONS = {
    'add-main-btn': addMainQuest,
    'add-quest-btn': addSideQuest,
    'add-daily-btn': addDailyQuest,
    'add-item-btn': addInventoryItem,
    'add-wallet-btn': addHolding,
    'add-book-btn': addBook,
    'analyze-btn': analyzeEntry,
    'accept-proposal-btn': acceptProposal,
    'reject-proposal-btn': rejectProposal,
    'tilt-btn': function(){ if (ST.tilt) ST.tilt.toggle(); },
    'sound-btn': function(){ if (ST.sfx) ST.sfx.toggleSound(); },
    'power-btn': function(){ if (ST.sfx) ST.sfx.togglePowerScreen(); },
    'checkin-first-btn': function(){ if (ST.vitals) ST.vitals.toggleLock(); },
    'sounds-btn': function(){ if (ST.sfxCustom) ST.sfxCustom.open(); },
    'weather-btn': function(){ if (ST.weather) ST.weather.tell(); },
    'settings-btn': openSettings,
    'settings-close': function(){ closeSettings(); },
    'export-btn': exportData,
    'import-btn': function(){ el('import-file').click(); },
    'import-confirm-btn': confirmImport,
    'import-cancel-btn': cancelImport,
    'merge-btn': function(){ el('merge-file').click(); },
    'merge-confirm-btn': confirmMerge,
    'merge-cancel-btn': function(){ pendingMerge = null; el('reset-confirm-area').innerHTML = ''; },
    'reset-btn': showResetConfirm,
    'reset-confirm-btn': doReset,
    'reset-cancel-btn': function(){ el('reset-confirm-area').innerHTML = ''; },
    'errors-copy-btn': copyErrors,
    'errors-clear-btn': function(){ if (ST.errors) ST.errors.clear(); renderErrors(); },
    'undo-btn': askUndo,
    'undo-confirm-btn': doUndo,
    'undo-cancel-btn': function(){ el('reset-confirm-area').innerHTML = ''; }
  };
  function onClick(e){
    if (e.target.id==='settings'){ closeSettings(); return; }       // a tap outside the settings' box
    var tabBtn = e.target.closest('[data-tab]');
    if (tabBtn){
      var tab = tabBtn.getAttribute('data-tab');
      // Check-in first (js/vitals.js): until it's logged, some tabs wait.
      if (ST.vitals && ST.vitals.locked(tab)){ ST.vitals.refuse(); return; }
      R.switchTab(tab);
      if (tab==='map' && ST.map) ST.map.show();
      if (ST.vitals) ST.vitals.onTab(tab);
      if (ST.mascot) ST.mascot.onTab(tab);
      return;
    }
    var actionBtn = e.target.closest('[data-action]');
    if (actionBtn){
      // Taps in the quest list wait for a check's animation to end (tapQueue).
      if (checkPlaying && actionBtn.closest('#tab-quests')){
        var key = tapKey(actionBtn);
        if (key!==playingKey && tapQueue.indexOf(key)===-1) tapQueue.push(key);
        return;
      }
      runAction(actionBtn);
      return;
    }
    if (e.target.closest('#wallet-toggle-btn')){ app.walletExpanded = !app.walletExpanded; renderInventory(); return; }
    var button = Object.prototype.hasOwnProperty.call(BUTTONS, e.target.id) ? BUTTONS[e.target.id] : null;
    if (button) button();
  }

  // What the state as it is now has earned: the streaks' milestones
  // reached, chem-free and the player's own (state.js claimCleanMilestones),
  // and the bobbleheads found (findBobbleheads): a banner each, their XP,
  // and the STATUS tab drawn again; places quests that moved are drawn
  // again too (syncPlacesQuests). Runs after every change
  // (storage.onChange), once at startup for what a save already earned, and
  // when a new day starts (the streaks' counts go up by themselves).
  function checkBobbleheads(){
    if (!app.state) return;
    if (ST.syncPlacesQuests()) renderQuests();      // a place revealed or removed: places quests move
    var milestones = ST.claimCleanMilestones();
    milestones.forEach(function(m){
      R.showMilestone(m.days, m.name);
      showXp(m.xp, m.leveled);
    });
    var found = ST.findBobbleheads();
    if (found){
      R.showBobbleheads(found.found);
      showXp(found.xp, found.leveled);
    }
    if (!found && !milestones.length) return;
    renderStatus();
    scheduleSave();
  }

  // ---------- events ----------
  function setupEvents(){
    app.pendingProposal = keptPending();         // drawn with the LOG tab (restoreJournal)
    ST.storage.onChange(checkBobbleheads);
    if (ST.errors) ST.errors.onChange = renderErrors;
    document.body.addEventListener('click', onClick);
    // A main quest dragged by its grip, or moved with the arrow keys.
    if (ST.reorder) ST.reorder.init(function(id){
      renderQuests(); scheduleSave();
      showMovedMain(id, '.grip-btn');
    });

    // A main quest's objective and a holding's rate go into the state as
    // they're typed, so closing the app mid-edit keeps them; leaving the box
    // puts back what is stored when what was typed isn't valid.
    document.body.addEventListener('change', function(e){
      if (e.target.classList.contains('main-title-input')){
        var mq = findMain(e.target.getAttribute('data-id'));
        if (mq) e.target.value = mq.title;       // emptied: the objective stays as it was
      } else if (e.target.id==='new-main-type'){
        el('new-main-days-field').hidden = e.target.value!=='streak';
        el('new-main-perday-field').hidden = e.target.value!=='streak';
        el('new-main-caps-field').hidden = e.target.value!=='caps';
        el('new-main-places-field').hidden = e.target.value!=='places';
      } else if (e.target.id==='new-item-cat'){
        el('new-item-price').hidden = e.target.value!=='SELL';
      } else if (e.target.id==='new-book-skill'){
        el('new-book-amount').hidden = !e.target.value;          // no skill: no points to pick
      } else if (e.target.classList.contains('rate-input')){
        renderInventory();          // the CAD values and total, with the rate kept
      } else if (e.target.classList.contains('price-input')){
        // Only a wrong price needs redrawing (the stored one put back): a
        // redraw here would replace the row under a tap on its Sold button.
        if (readPrice(e.target)===undefined) renderInventory();
      } else if (e.target.id==='import-file' || e.target.id==='merge-file'){
        var file = e.target.files && e.target.files[0], merge = e.target.id==='merge-file';
        e.target.value = '';
        if (file){ if (merge) mergeBackup(file); else importBackup(file); }
      }
    });
    document.body.addEventListener('input', function(e){
      var state = app.state;
      if (e.target.id==='log-input'){
        keep(DRAFT_KEY, e.target.value.trim() ? e.target.value : '');
      } else if (e.target.classList.contains('main-title-input')){
        var mq = findMain(e.target.getAttribute('data-id'));
        var title = e.target.value.trim().slice(0,60);
        if (mq && title && title!==mq.title){ mq.title = title; scheduleSave(); }
      } else if (e.target.classList.contains('rate-input')){
        var hid = e.target.getAttribute('data-id');
        var h = state.finances.holdings.filter(function(x){return x.id===hid;})[0];
        var newRate = Number(e.target.value);
        if (h && e.target.value.trim() && isFinite(newRate) && newRate>0 && newRate!==h.rateToCAD){
          h.rateToCAD = newRate;
          walletChanged();
          scheduleSave();
        }
      } else if (e.target.classList.contains('price-input')){
        var item = findItem(e.target.getAttribute('data-id'));
        var price = readPrice(e.target);
        if (!item || price===undefined) return;
        if (price===null){ if ('price' in item){ delete item.price; scheduleSave(); } }
        else if (price!==item.price){ item.price = price; scheduleSave(); }
      } else if (e.target.classList.contains('main-progress-input')){
        var m = findMain(e.target.getAttribute('data-id'));
        if (!m) return;
        // A completed quest's slider is locked (render.js disables it).
        if (m.completed){ e.target.value = m.progress; return; }
        m.progress = parseInt(e.target.value,10);
        var pctEl = e.target.parentNode.querySelector('.progress-pct');
        if (pctEl) pctEl.textContent = m.progress+'%';
        // At 100% its Complete button shows (not redrawn: the finger is
        // still on the slider); slid back, it hides again.
        var card = e.target.closest('.main-quest-card');
        var completeBtn = card && card.querySelector('[data-action="main-complete"]');
        if (completeBtn) completeBtn.hidden = !ST.mainReady(m);
        scheduleSave();
      }
    });
    document.body.addEventListener('keydown', function(e){
      // Escape closes the settings (not when it closes Custom sounds, over them).
      if (e.key==='Escape'){
        if (!el('settings').hidden && !(e.target.closest && e.target.closest('.sound-lab'))) closeSettings();
        return;
      }
      if (e.key!=='Enter') return;
      var targetId = e.target.id || '';
      if (targetId.indexOf('new-main-')===0) addMainQuest();
      else if (targetId.indexOf('new-quest-')===0) addSideQuest();
      else if (targetId.indexOf('new-daily-')===0) addDailyQuest();
      else if (e.target.id==='new-item-name' || e.target.id==='new-item-price') addInventoryItem();
      else if (e.target.classList.contains('sell-amount')) confirmSale(e.target.getAttribute('data-id'));
      else if (/^new-wallet-(label|amount|rate)$/.test(e.target.id)) addHolding();
      else if (e.target.id==='new-book-title' || e.target.id==='new-book-author') addBook();
    });
  }

  ST.events = { setup: setupEvents, adoptState: adoptState, commitEdits: commitEdits, syncCaps: syncCaps, checkBobbleheads: checkBobbleheads,
    tickDaily: tickDaily, restoreJournal: restoreJournal, exportData: exportData };
})(window.StatusTerminal);
