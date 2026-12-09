/**
 * VITALS — the owner's own design, brought over from their in-Claude
 * version (2026-10-09): the day's check-in (how you feel, 0 to 10; the
 * resting pulse), the rad level under it (the header's meter in full, with
 * the day's three counters) and max HP (the years behind), the last seven
 * days with their averages,
 * the urge decoder (name the real need, then a 20-minute timer) and the
 * chem-free streak's card.
 *
 * The morning path (2026-10-10): the app opens here. The three cards come
 * in the order that matters today (order()): the urge decoder first while
 * its timer runs or after a high craving, the streak first the day before
 * a milestone, else the check-in (then the streak, in sight under the
 * field report, then the urge decoder). The sliders start from the last
 * check-in. Once logged, the check-in folds into one line, a field report
 * (fieldReport(), from the state) and the next step (nextStep(): the daily
 * quest left longest, ticked right there with "Done ✓"; with every daily
 * done, a trial that's ready, never on a low day: lowDay()). Until it's
 * logged, QUESTS, ITEMS, MAP and LOG wait (Settings: Check-in first).
 *
 * Under the chem-free streak, the player's own streaks (state.streaks: a
 * name they type, same milestones): a card each, "+ New streak" or its
 * form (app.ownForm), a lapse or a removal asked first (app.ownConfirm).
 *
 * The words of the readings and of the urge decoder's messages come from
 * js/insight.js (readings(), urgeMessages(), urgeReflection(), resetLine(),
 * urgeHint()); "Another angle" walks down the messages (app.urgeAngle).
 *
 * The rules and rewards live in js/state.js (logVitals, claimCleanMilestones,
 * urgeWon, trainStat: through award(), recorded in the history); this file
 * draws the VITALS tab and the streak card, and turns their taps into those
 * calls. Its buttons carry data-vital="..." (events.js handles data-action).
 *
 * The urge timer counts from its saved start, so it keeps going when the
 * app is closed; its clock only ticks on screen while the tab shows and the
 * app is in front. When a round ends, the app says so whatever tab is
 * open (a sound, a notice), once a round. A small light on the VITALS tab
 * key shows, from every tab, an urge timer running or over, or today's
 * check-in still to do.
 */
(function(ST){
  'use strict';

  var el = ST.el, clamp = ST.clamp, escapeHtml = ST.escapeHtml, app = ST.app;
  var LABELS = {energy:'Energy', mood:'Mood', hunger:'Hunger', tension:'Tension', sleep:'Sleep', craving:'Craving'};
  // What 0 and 10 mean on each level (insight.js LINES reads them the same
  // way: low sleep, energy, mood; high hunger, tension, craving).
  var SCALE = {energy:['drained', 'full'], mood:['very low', 'great'], hunger:['not hungry', 'starving'],
    tension:['relaxed', 'very tense'], sleep:['awful night', 'great'], craving:['none', 'overwhelming']};
  var SHORT = {energy:'EN', mood:'MO', hunger:'HU', tension:'TE', sleep:'SL', craving:'CR'};
  // What to do first, for each need (the owner's words).
  var TIPS = {
    HUNGRY: 'Eat a real meal and drink water first. Then see what is left of the urge.',
    ANGRY: 'Walk it off, take a shower, or write down what set it off.',
    LONELY: 'Message or call one person now. Being in a room with people counts.',
    TIRED: 'Lie down for 20 minutes, phone out of reach. Tired reads as craving.',
    NONE: 'Then it is the habit loop firing. Change rooms and let the clock run.'
  };
  var HELP_LINE = 'Support line, 24/7: <a href="tel:18002652626">1-800-265-2626</a>. '+
    'Chest pain with short breath, sweating or nausea: call 911.';

  function num(v){ var n = Number(v); return isFinite(n) ? n : 0; }
  function pad2(n){ return (n<10 ? '0' : '')+n; }
  function plural(n, word){ return n+' '+word+(n===1 ? '' : 's'); }
  function sound(name, delay){ if (ST.sfx) ST.sfx.play(name, delay); }
  // A line of js/insight.js with its tag ("TREND //"), or '' for none.
  function insightLine(m, cls){
    return m ? '<p class="'+cls+'"><span class="field-tag">'+escapeHtml(m.style || m.tag)+' //</span> '+escapeHtml(m.text)+'</p>' : '';
  }
  function save(now){ if (now) ST.storage.saveNow(); else ST.storage.scheduleSave(); }
  // 19:59, for the urge timer.
  function clockText(ms){
    var s = Math.max(0, Math.ceil(ms/1000));
    return pad2(Math.floor(s/60))+':'+pad2(s%60);
  }
  // A saved day ('YYYY-M-D') as a date box wants it ('YYYY-MM-DD'), and back.
  var DAY = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;
  function boxDate(day){
    var m = DAY.exec(day || '');
    if (!m) return '';
    return m[1]+'-'+pad2(+m[2])+'-'+pad2(+m[3]);
  }
  function todayBox(){ return boxDate(ST.todayStr()); }
  // "Oct 22". One formatter, made the first time: a new one for each date cost more than the rest.
  var shortDayFormat = null;
  function shortDay(day){
    var m = DAY.exec(day || '');
    if (!m) return '';
    shortDayFormat = shortDayFormat || new Intl.DateTimeFormat('en-US', {month:'short', day:'numeric'});
    return shortDayFormat.format(new Date(+m[1], +m[2]-1, +m[3]));
  }

  // ---------- the chem-free streak ----------
  function streakCardHtml(){
    var c = app.state.chems, day = ST.cleanDay();
    var html = '<div class="vital-card streak-card"><div class="vital-head">Chem-free streak</div>';
    if (day===null || app.streakEdit){
      html += '<p class="vital-sub">Set the first chem-free day of this run.</p>'+
        '<div class="vital-btns">'+
          '<input type="date" class="date-input" id="streak-date" max="'+todayBox()+'" value="'+(boxDate(c.cleanSince) || todayBox())+'" aria-label="First chem-free day">'+
          '<button class="vital-btn hot" data-vital="streak-set">Set</button>'+
          (day!==null ? '<button class="vital-btn quiet" data-vital="streak-edit">Cancel</button>' : '')+
        '</div>';
    } else if (day<=0){
      // A lapse logged today: the next run starts tomorrow.
      html += '<div class="streak-big">RESTART // TOMORROW</div>'+
        '<p class="vital-sub">Stop for today. The '+plural(num(c.totalClean), 'chem-free day')+' behind you still count.</p>'+
        (ST.insight ? insightLine(ST.insight.resetLine(), 'vital-sub reading') : '')+
        '<div class="vital-btns"><button class="vital-btn hot" data-vital="goto-urge">Urge? Decode it</button>'+
        '<button class="vital-btn quiet" data-vital="streak-edit">Edit start</button></div>';
    } else {
      html += runHtml(null);
      if (app.confirmLapse){
        html += '<p class="vital-sub">Log a lapse today? The count restarts tomorrow. Days already done stay in your total and no XP is lost.</p>'+
          '<div class="vital-btns"><button class="vital-btn warn" data-vital="lapse-yes">Yes, log it</button>'+
          '<button class="vital-btn quiet" data-vital="lapse-no">Cancel</button></div>';
      } else {
        html += '<div class="vital-btns"><button class="vital-btn hot" data-vital="goto-urge">Urge? Decode it</button>'+
          '<button class="vital-btn quiet" data-vital="streak-edit">Edit start</button>'+
          '<button class="vital-btn quiet" data-vital="lapse-ask">Log a lapse</button></div>';
      }
    }
    return html+'</div>';
  }
  // A run under way (`id`: one of the player's own streaks, null: the
  // chem-free one): its day, tomorrow's milestone, the next one and the bar.
  function runHtml(id){
    var c = ST.streakById(id), day = ST.cleanDay(id), done = day-1, next = ST.nextCleanMilestone(id), best = num(c.best);
    var html = '<div class="streak-big">DAY '+pad2(day)+'</div>';
    var soon = milestoneTomorrow(id);
    if (soon) html += '<p class="vital-sub streak-soon">Day '+day+'. Tomorrow: +'+soon.xp+' XP.</p>';
    if (next){
      var prev = 0;
      ST.CLEAN_MILESTONES.forEach(function(m){ if (m.days<next.days) prev = m.days; });
      html += '<p class="vital-sub">'+plural(done, 'full day')+' done. Next: '+next.days+' days, +'+next.xp+' XP, '+
          (next.days-done)+' to go.'+(best>0 ? ' Best run: '+best+'.' : '')+'</p>'+
        '<div class="streak-bar"><div class="streak-fill" style="width:'+clamp((done-prev)/(next.days-prev)*100, 0, 100)+'%"></div></div>';
    } else {
      html += '<p class="vital-sub">'+done+' full days done. Every milestone cleared.</p>';
    }
    return html;
  }

  // ---------- the player's own streaks ----------
  // One of them by id, never the chem-free one.
  function own(id){ return id ? ST.streakById(id) : null; }
  function asking(id, what){ return !!app.ownConfirm && app.ownConfirm.id===id && app.ownConfirm.what===what; }
  function ownKey(x){ return ' data-key="'+escapeHtml(x.id)+'"'; }
  // A card each, then "+ New streak" (or the form for one).
  function ownStreaksHtml(){
    var list = app.state.streaks || [];
    var html = list.map(function(x){ return app.ownForm===x.id ? ownFormHtml(x) : ownCardHtml(x); }).join('');
    if (app.ownForm==='new') html += ownFormHtml(null);
    else if (list.length<ST.STREAKS_MAX) html += '<div class="vital-btns own-add"><button class="vital-btn quiet" data-vital="own-new">+ New streak</button></div>';
    return html;
  }
  function ownCardHtml(x){
    var day = ST.cleanDay(x.id), k = ownKey(x);
    var html = '<div class="vital-card streak-card own-streak"><div class="vital-head">'+escapeHtml(x.name)+'</div>';
    if (day===null){
      html += '<p class="vital-sub">Set the first day of this run.</p>'+
        '<div class="vital-btns"><button class="vital-btn hot" data-vital="own-edit"'+k+'>Edit</button></div>';
    } else if (day<=0){
      html += '<div class="streak-big">RESTART // TOMORROW</div>'+
        '<p class="vital-sub">Stop for today. The '+plural(num(x.totalClean), 'day')+' behind you still count.</p>'+
        (ST.insight ? insightLine(ST.insight.resetLine({best:ST.cleanBest(x.id)}, 2), 'vital-sub reading') : '')+
        '<div class="vital-btns"><button class="vital-btn hot" data-vital="goto-urge">Urge? Decode it</button>'+
        '<button class="vital-btn quiet" data-vital="own-edit"'+k+'>Edit</button></div>';
    } else {
      html += runHtml(x.id);
      if (asking(x.id, 'lapse')){
        html += '<p class="vital-sub">Log a lapse today? The count restarts tomorrow. Days already done stay in your total and no XP is lost.</p>'+
          '<div class="vital-btns"><button class="vital-btn warn" data-vital="own-lapse-yes"'+k+'>Yes, log it</button>'+
          '<button class="vital-btn quiet" data-vital="own-lapse-no"'+k+'>Cancel</button></div>';
      } else {
        html += '<div class="vital-btns"><button class="vital-btn hot" data-vital="goto-urge">Urge? Decode it</button>'+
          '<button class="vital-btn quiet" data-vital="own-edit"'+k+'>Edit</button>'+
          '<button class="vital-btn quiet" data-vital="own-lapse-ask"'+k+'>Log a lapse</button></div>';
      }
    }
    return html+'</div>';
  }
  // A new streak's form (x null), or one's own: its name, its first day; Remove asked first.
  function ownFormHtml(x){
    var k = x ? ownKey(x) : '';
    var html = '<div class="vital-card streak-card own-streak"><div class="vital-head">'+(x ? escapeHtml(x.name) : 'New streak')+'</div>'+
      (x ? '' : '<p class="vital-sub">A name only you will see, and the first day of the run.</p>')+
      '<div class="vital-btns">'+
        '<input type="text" class="date-input name-input" id="own-name" maxlength="'+ST.STREAK_NAME_MAX+'" autocomplete="off" enterkeyhint="done" placeholder="Name" aria-label="Streak name" value="'+(x ? escapeHtml(x.name) : '')+'">'+
        '<input type="date" class="date-input" id="own-date" max="'+todayBox()+'" value="'+(boxDate(x && x.cleanSince) || todayBox())+'" aria-label="First day of the run">'+
      '</div>';
    if (x && asking(x.id, 'remove')){
      return html+'<p class="vital-sub">Remove '+escapeHtml(x.name)+'? Its count is gone for good. The XP it gave stays.</p>'+
        '<div class="vital-btns"><button class="vital-btn warn" data-vital="own-remove-yes"'+k+'>Yes, remove it</button>'+
        '<button class="vital-btn quiet" data-vital="own-remove-no"'+k+'>Keep it</button></div></div>';
    }
    return html+'<div class="vital-btns"><button class="vital-btn hot" data-vital="own-save"'+k+'>'+(x ? 'Save' : 'Start')+'</button>'+
      '<button class="vital-btn quiet" data-vital="own-cancel"'+k+'>Cancel</button>'+
      (x ? '<button class="vital-btn quiet" data-vital="own-remove-ask"'+k+'>Remove</button>' : '')+'</div></div>';
  }

  // ---------- the urge decoder ----------
  var OUTCOME_WORDS = {won:'ridden out', lapsed:'given in to'};
  var LATE_MS = 60*60*1000;           // over for an hour: the card says when the round started
  function attr(v){ return escapeHtml(String(v)); }
  // What's noted about the running urge (all of it optional, to fill the
  // wait): how strong, what set it off, what's being done about it, from
  // the player's own list (+ Mine adds one; Edit shows their ×).
  function urgeDetailsHtml(a){
    var copes = app.state.urges.copes || [], on = a.copes || [], editing = app.urgeCopeEdit, v = num(a.intensity);
    return '<div class="urge-details">'+
      '<div class="vital-row"><label for="urge-intensity">How strong</label>'+
        '<input type="range" class="urge-range" id="urge-intensity" min="0" max="10" step="1" value="'+v+'" aria-describedby="urge-intensity-scale"'+ST.rangeFill(v, 0, 10)+'>'+
        '<span class="vital-val" id="urge-intensity-val">'+(v ? v : '–')+'</span>'+
        '<span class="vital-scale" id="urge-intensity-scale"><span>0 unrated</span><span>extreme 10</span></span></div>'+
      '<p class="urge-ask">What set it off?</p><div class="urge-chips">'+
        ST.URGE_TRIGGERS.map(function(t){
          return '<button class="chip" data-vital="urge-trigger" data-key="'+t+'" aria-pressed="'+(a.trigger===t)+'">'+escapeHtml(ST.URGE_TRIGGER_LABELS[t])+'</button>';
        }).join('')+'</div>'+
      '<p class="urge-ask">What I’m doing about it:</p><div class="urge-chips">'+
        copes.map(function(c){
          return editing
            ? '<button class="chip removable" data-vital="cope-remove" data-key="'+attr(c.id)+'" aria-label="Remove: '+attr(c.name)+'">'+escapeHtml(c.name)+' ×</button>'
            : '<button class="chip" data-vital="urge-cope" data-key="'+attr(c.id)+'" aria-pressed="'+(on.indexOf(c.id)!==-1)+'">'+escapeHtml(c.name)+'</button>';
        }).join('')+
        (!editing && copes.length<ST.COPES_MAX ? '<button class="chip add" data-vital="cope-add-open" aria-expanded="'+!!app.urgeCopeAdd+'">+ Mine</button>' : '')+
        (copes.length ? '<button class="chip quiet" data-vital="cope-edit">'+(editing ? 'Done' : 'Edit')+'</button>' : '')+
      '</div>'+
      (app.urgeCopeAdd && !editing ? '<div class="vital-btns cope-add"><input type="text" class="date-input name-input" id="cope-name" maxlength="'+ST.COPE_NAME_MAX+'" '+
          'autocomplete="off" enterkeyhint="done" placeholder="A way that works for you" aria-label="A new way to ride out an urge">'+
        '<button class="vital-btn" data-vital="cope-add">Add</button><button class="vital-btn quiet" data-vital="cope-add-close">Cancel</button></div>' : '')+
    '</div>';
  }
  // A logged urge by its t (its id), or null.
  function urgeEntry(t){
    var log = app.state.urges.log, i;
    for (i=log.length-1;i>=0;i--) if (log[i].t && log[i].t===Number(t)) return log[i];
    return null;
  }
  // "Oct 20 21h · TIRED · 8/10 · stress · ridden out · Walk outside"
  function urgeLine(u){
    var cope = (u.copes || []).map(ST.copeById).filter(Boolean).map(function(c){ return c.name; }).join(', ');
    return [shortDay(u.date)+(u.hour>=0 ? ' '+pad2(u.hour)+'h' : ''), u.need, u.intensity ? u.intensity+'/10' : '',
      u.trigger ? String(ST.URGE_TRIGGER_LABELS[u.trigger] || '').toLowerCase() : '', OUTCOME_WORDS[u.outcome]+(u.rounds>1 ? ' ('+u.rounds+' rounds)' : ''), cope]
      .filter(Boolean).join(' · ');
  }
  // One line about an urge (optional): just after it's logged, or later on
  // one from Last urges (its line kept in the box; emptied, it's removed).
  function urgeNoteHtml(){
    var log = app.state.urges.log, entry = urgeEntry(app.urgeNote);
    if (!entry) return '';
    var past = entry!==log[log.length-1] || !!entry.note;
    var ask = ST.insight ? ST.insight.urgeReflection({need:entry.need, rounds:entry.rounds, seed:Math.floor(entry.t/60000)}) : null;
    return '<div class="urge-reflect">'+
      '<p class="urge-tip">'+(past ? escapeHtml(urgeLine(entry))+'. One line about it? (empty removes it)' :
        (entry.outcome==='won' ? 'Ridden out. ' : 'Logged. It’s information, not a verdict. ')+'One line for next time? (optional)')+'</p>'+
      '<div class="vital-btns"><input type="text" class="date-input name-input" id="urge-note" maxlength="'+ST.URGE_NOTE_MAX+'" autocomplete="off" enterkeyhint="done" '+
        'value="'+attr(entry.note || '')+'" placeholder="'+attr(ask ? ask.text : 'What helped? What set it off?')+'" aria-label="A note about this urge">'+
      '<button class="vital-btn" data-vital="urge-note-save">Save</button><button class="vital-btn quiet" data-vital="urge-note-skip">'+(past ? 'Cancel' : 'Skip')+'</button></div>'+
      (entry.outcome==='lapsed' && app.urgeUndo && app.urgeUndo.t===entry.t ?
        '<div class="vital-btns"><button class="vital-btn quiet" data-vital="urge-undo">Tapped by mistake? Undo</button></div>' : '')+
    '</div>';
  }
  // The decoder's last urges, newest first: HISTORY_STEP on a tap, then as
  // many more on each "more", back to the oldest kept.
  var HISTORY_STEP = 8;
  function urgeHistoryHtml(){
    var log = app.state.urges.log;
    if (!log.length) return '';
    var shown = app.urgeHistory ? Math.min(log.length, Math.max(HISTORY_STEP, num(app.urgeHistory))) : 0;
    var html = '<div class="vital-btns"><button class="vital-btn quiet" data-vital="urge-history" aria-expanded="'+!!shown+'">'+
      (shown ? 'Hide' : 'Last urges')+' ('+log.length+')</button></div>';
    if (!shown) return html;
    var left = log.length-shown;
    return html+'<ul class="urge-history">'+log.slice(-shown).reverse().map(function(u){
      return '<li class="'+(u.outcome==='lapsed' ? 'lapsed' : '')+'"><span class="urge-history-text">'+escapeHtml(urgeLine(u))+
        (u.note ? '<span class="urge-history-note">“'+escapeHtml(u.note)+'”</span>' : '')+'</span>'+
        (u.t ? '<button class="chip quiet" data-vital="urge-note-edit" data-key="'+num(u.t)+'" aria-label="Note on this urge: '+attr(urgeLine(u))+'">Note</button>' : '')+'</li>';
    }).join('')+'</ul>'+
    (left>0 ? '<div class="vital-btns"><button class="vital-btn quiet" data-vital="urge-history-more">'+Math.min(left, HISTORY_STEP)+' more ('+left+' older)</button></div>' : '');
  }
  function urgeCardHtml(){
    var a = app.state.urges.active, left = ST.urgeLeft();
    var html = '<div class="vital-card urge-card" id="urge-card"><div class="vital-head">Urge decoder</div>';
    if (!a){
      var patterns = ST.insight ? ST.insight.urgePatterns() : [];
      html += (app.urgeNote ? urgeNoteHtml() : '')+
        (ST.insight ? insightLine(ST.insight.urgeHint(), 'vital-sub reading') : '')+
        '<p class="urge-tip">Before acting on it, name the real need. Right now I am mostly:</p>'+
        '<div class="urge-grid">'+
          ['HUNGRY','ANGRY','LONELY','TIRED'].map(function(n){
            return '<button class="vital-btn" data-vital="urge-start" data-key="'+n+'">'+n+'</button>';
          }).join('')+
          '<button class="vital-btn quiet wide" data-vital="urge-start" data-key="NONE">None of these</button>'+
        '</div>'+
        (ST.urgesToday()>0 ? '<p class="vital-sub">Ridden out today: '+ST.urgesToday()+' · SURVIVAL '+num(app.state.skills.SURVIVAL)+'</p>' : '')+
        (patterns.length ? '<div class="urge-patterns">'+patterns.map(function(m){ return insightLine(m, 'vital-sub reading'); }).join('')+'</div>' : '')+
        urgeHistoryHtml()+
        '<p class="vital-fine">'+HELP_LINE+'</p>';
    } else if (left>0){
      var said = ST.insight ? ST.insight.urgeMessages() : [];
      html += '<p class="urge-tip">'+escapeHtml(TIPS[a.need] || TIPS.NONE)+'</p>'+
        '<div class="urge-clock" id="urge-clock" role="timer" aria-label="Time left">'+clockText(left)+'</div>'+
        '<p class="vital-sub urge-note">'+(num(a.rounds)>1 ? 'Round '+num(a.rounds)+'. ' : '')+'Leave this room. Come back at zero.</p>'+
        (said.length ? '<div class="urge-angle" aria-live="polite">'+insightLine(said[num(app.urgeAngle) % said.length], 'urge-said')+'</div>' : '')+
        '<div class="vital-btns">'+(said.length>1 ? '<button class="vital-btn" data-vital="urge-angle">Another angle</button>' : '')+
          '<button class="vital-btn quiet" data-vital="urge-lapse">I gave in</button>'+
          '<button class="vital-btn quiet" data-vital="urge-cancel">Cancel</button></div>'+
        urgeDetailsHtml(a)+
        '<p class="vital-fine">'+HELP_LINE+'</p>';
    } else {
      var paid = ST.urgePays(), started = new Date(num(a.start));
      html += '<div class="urge-clock">00:00</div>'+
        '<p class="urge-tip">Twenty minutes down. Did it pass?</p>'+
        // Back long after zero: when it was, which is when it's logged.
        (Date.now()-num(a.start)-ST.URGE_MS>LATE_MS ? '<p class="vital-sub urge-when">This round started '+escapeHtml(shortDay(ST.dayStr(started)))+' at '+
          pad2(started.getHours())+':'+pad2(started.getMinutes())+'; it’s logged then.</p>' : '')+
        (ST.insight ? insightLine(ST.insight.urgeReflection(), 'vital-sub reading') : '')+
        '<div class="urge-grid">'+
          '<button class="vital-btn hot" data-vital="urge-won">Rode it out'+
            (paid ? '<span class="btn-sub">+'+ST.URGE_XP+' XP · +1 SURVIVAL</span>' : '')+'</button>'+
          '<button class="vital-btn" data-vital="urge-again">Still strong</button>'+
          '<button class="vital-btn quiet wide" data-vital="urge-lapse">I gave in</button>'+
        '</div>'+
        urgeDetailsHtml(a)+
        '<p class="vital-fine">Still strong: run another 20 minutes somewhere else, or call the support line, 24/7: '+
          '<a href="tel:18002652626">1-800-265-2626</a>. Chest pain with short breath, sweating or nausea: call 911.</p>';
    }
    return html+'</div>';
  }

  // ---------- the VITALS tab ----------
  function countRowHtml(key, label, value){
    return '<div class="count-row"><span>'+label+'</span><div class="count-ctl">'+
      '<button class="step-btn" data-vital="rad" data-key="'+key+'" data-dir="-1" aria-label="One less, '+label+'">&minus;</button>'+
      '<span class="count-num">'+num(value)+'</span>'+
      '<button class="step-btn" data-vital="rad" data-key="'+key+'" data-dir="1" aria-label="One more, '+label+'">+</button>'+
    '</div></div>';
  }
  // The day's three counters, a tap on + each time, any time of the day:
  // on the rad level's card, in sight whether the check-in is folded or not.
  function countsHtml(e){
    return countRowHtml('N', 'RADS // type N', e ? e.radN : 0)+
      countRowHtml('T', 'RADS // type T', e ? e.radT : 0)+
      countRowHtml('C', 'RADS // type C', e ? e.radC : 0)+
      '<p class="vital-fine count-hint">Tap + each time, any time of the day. It saves on its own.</p>';
  }
  // ---------- the rad level ----------
  // The header's meter in full, under the check-in (folded or not): the
  // level and its zone, what today drained and added, the day's counters,
  // the RadAways, the last closes. Until the usual day is set, its form.
  // The rules are in js/state.js ("the rad level").
  var AWAY_LABELS = {sleep:['SLEEP', '7 h or more'], move:['MOVE', '30 min, a walk counts'], food:['FOOD', '2 real meals']};
  function radOptionsHtml(picked){
    var out = '';
    for (var i=0;i<=ST.RAD_COUNT_MAX;i++) out += '<option value="'+i+'"'+(i===picked ? ' selected' : '')+'>'+i+'</option>';
    return out;
  }
  function radFormHtml(){
    var base = app.state.rad.base;
    return '<p class="vital-sub">'+(base ? 'Change your usual day. Saving starts the level again from where that day settles.'
        : 'Not set yet. Enter your usual day, honestly: the level starts from where that day settles.')+'</p>'+
      ST.RAD_KINDS.map(function(k){
        return '<div class="count-row"><label for="rad-base-'+k+'">Type '+k+', a usual day</label>'+
          '<select class="radl-sel" id="rad-base-'+k+'">'+radOptionsHtml(base ? num(base[k]) : 0)+'</select></div>';
      }).join('')+
      '<div class="vital-btns"><button class="vital-btn hot" data-vital="rad-save">Set the level</button>'+
        (base ? '<button class="vital-btn quiet" data-vital="rad-form">Cancel</button>' : '')+'</div>';
  }
  function radGaugeHtml(now){
    var zone = now.zone, share = clamp(now.level/ST.RADS_MAX, 0, 1).toFixed(3);
    return '<div class="radl-main"><span class="radl-num">'+now.level+'</span><span class="radl-zone z'+zone.z+'">'+zone.name+'</span></div>'+
      '<div class="radl-bar" role="img" aria-label="'+now.level+' rads on a scale of '+ST.RADS_MAX+', '+zone.name.toLowerCase()+'">'+
        '<span class="radl-fill z'+zone.z+'" style="transform:scaleX('+share+')"></span>'+
        '<span class="radl-tick" style="left:10%"></span><span class="radl-tick" style="left:40%"></span><span class="radl-tick" style="left:70%"></span>'+
      '</div>'+
      '<div class="radl-flow">'+
        '<span><b>'+now.open+'</b>last close</span>'+
        '<span><b>&minus;'+now.drained+'</b>drained today</span>'+
        '<span><b>+'+now.dose+'</b>dose today</span>'+
      '</div>'+
      '<p class="radl-net'+(now.net>0 ? ' up' : '')+'">'+
        (now.net<0 ? '▼ '+(-now.net)+' under the last close' : now.net>0 ? '▲ '+now.net+' over the last close' : 'Level with the last close')+
        (now.aways ? ' · RadAway +'+(now.aways*10)+'% drain' : '')+'</p>'+
      (now.counted ? '' : '<p class="vital-sub radl-note">No tap today yet. A day left empty counts as a usual day (+'+now.usual+').</p>');
  }
  function radAwaysHtml(e){
    var ticked = e && Array.isArray(e.away) ? e.away : [], easy = ST.radRecent('C');
    return '<p class="vital-sub radl-title">RadAway: each one speeds today’s drain</p><div class="radl-away">'+
      ST.RAD_AWAYS.map(function(k){
        var on = ticked.indexOf(k)!==-1, walk = k==='move' && easy;
        return '<button class="radl-chip" data-vital="rad-away" data-key="'+k+'" aria-pressed="'+on+'">'+(walk ? 'WALK' : AWAY_LABELS[k][0])+
          '<span class="btn-sub">'+(walk ? '30 min, easy pace' : AWAY_LABELS[k][1])+'</span></button>';
      }).join('')+'</div>'+
      (easy ? '<p class="vital-fine radl-warn">Type C today or yesterday: walk only, no hard effort. Chest pain: call 911.</p>' : '');
  }
  // The last closes as small bars (a day without a tap: hollow), lowest to highest of the lot.
  function radHistoryHtml(){
    var series = ST.radSeries() || [], closes = series.slice(0, -1).slice(-14);
    if (closes.length<2) return '';
    var levels = closes.map(function(d){ return Math.round(d.level); });
    var lo = Math.min.apply(null, levels), hi = Math.max.apply(null, levels), last = levels.length-1;
    var empty = closes.slice(-7).filter(function(d){ return !d.counted; }).length;
    return '<p class="vital-sub radl-title">Last '+closes.length+' closes: '+levels[0]+' to '+levels[last]+'</p>'+
      '<div class="radl-hist" role="img" aria-label="The closing level over the last '+closes.length+' days, from '+levels[0]+' to '+levels[last]+'">'+
        closes.map(function(d, i){
          var share = hi===lo ? 0.5 : 0.15+0.85*(levels[i]-lo)/(hi-lo);
          return '<i class="'+(d.counted ? '' : 'est')+(i===last ? ' last' : '')+'" style="transform:scaleY('+share.toFixed(2)+')"></i>';
        }).join('')+
      '</div>'+
      (empty ? '<p class="vital-fine">'+plural(empty, 'day')+' of the last 7 had no tap: counted as '+(empty===1 ? 'a usual day' : 'usual days')+'.</p>' : '');
  }
  function radInfoHtml(){
    var w = ST.RAD_WEIGHTS;
    return '<div class="radl-info">'+
      '<p>Today’s level = the last close, minus the drain, plus the dose.</p>'+
      '<p>Dose: a tap on type N adds '+w.N+', on type T '+w.T+', on type C '+w.C+'.</p>'+
      '<p>Drain: '+Math.round(ST.RAD_DRAIN*100)+'% of the level a day. Each RadAway adds a tenth to that drain: it speeds recovery, it never cancels a dose.</p>'+
      '<p>A day left empty counts as a usual day, so nothing drains by not logging. The day starts at 4:00.</p>'+
      '<p>Zones: loaded from 100, heavy from 400, critical from 700, off the scale from '+ST.RADS_MAX+'.</p>'+
    '</div>';
  }
  function radCardHtml(){
    var e = ST.vitalsToday(false), now = ST.radNow(), form = !now || app.radForm;
    var zero = !!(e && e.zero===true);
    return '<div class="radl-card" id="rad-card"><div class="panel-title">Rad level</div>'+
      (form ? radFormHtml() : radGaugeHtml(now))+
      countsHtml(e)+
      (!form && now.dose===0 ? '<div class="vital-btns"><button class="vital-btn '+(zero ? 'hot' : 'quiet')+'" data-vital="rad-zero" aria-pressed="'+zero+'">'+
        (zero ? 'Zero day confirmed ✓' : 'Confirm a zero day')+'</button></div>' : '')+
      (now ? radAwaysHtml(e)+radHistoryHtml() : '')+
      '<p class="vital-fine">An estimate from your taps, not a medical test.</p>'+
      '<div class="vital-btns"><button class="vital-btn quiet" data-vital="rad-info" aria-expanded="'+!!app.radInfo+'">How it works</button>'+
        (form ? '' : '<button class="vital-btn quiet" data-vital="rad-form">Edit usual day</button>')+'</div>'+
      (app.radInfo ? radInfoHtml() : '')+
    '</div>';
  }
  // ---------- max HP ----------
  // Under the rad level, once its usual day is set: the years behind,
  // entered once (for each counter, a usual day back then and how long it
  // went on), then the bar, its change over the last days and where zero
  // days would bring it. The rules are in js/state.js ("max HP").
  var HP_SPANS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 18, 24, 30, 36, 48, 60, 72, 84, 96, 108, 120, 144, 180, 240, 300, 360, 480, 600, 720];
  function spanLabel(months){
    if (!months) return 'none';
    if (months<12 || months%6) return plural(months, 'month');
    return (months/12)+' year'+(months===12 ? '' : 's');
  }
  // The spans offered, with the one kept when it isn't among them (a backup's).
  function spanOptionsHtml(picked){
    var spans = HP_SPANS.indexOf(picked)===-1 ? HP_SPANS.concat(picked).sort(function(a, b){ return a-b; }) : HP_SPANS;
    return spans.map(function(m){ return '<option value="'+m+'"'+(m===picked ? ' selected' : '')+'>'+spanLabel(m)+'</option>'; }).join('');
  }
  function hpFormHtml(){
    var rad = app.state.rad, past = rad.past;
    return '<p class="vital-sub">'+(past ? 'Change the years you entered: max HP is worked out again from them.'
        : 'The years before today. For each counter: a usual day back then, and how long it went on.')+'</p>'+
      ST.RAD_KINDS.map(function(k){
        var n = past ? num(past[k].n) : num(rad.base[k]), m = past ? num(past[k].m) : 0;
        return '<div class="count-row"><label for="hp-n-'+k+'">Type '+k+', a day back then</label>'+
            '<select class="radl-sel" id="hp-n-'+k+'">'+radOptionsHtml(n)+'</select></div>'+
          '<div class="count-row"><label for="hp-m-'+k+'">Type '+k+', for how long</label>'+
            '<select class="radl-sel" id="hp-m-'+k+'">'+spanOptionsHtml(m)+'</select></div>';
      }).join('')+
      '<div class="vital-btns"><button class="vital-btn hot" data-vital="hp-save">Set max HP</button>'+
        '<button class="vital-btn quiet" data-vital="hp-form">Cancel</button></div>';
  }
  function hpGaugeHtml(now){
    var over = now.days===1 ? 'since yesterday' : 'over the last '+now.days+' days';
    return '<div class="radl-main"><span class="radl-num">'+now.hp+'</span><span class="radl-of">/ '+ST.HP_MAX+'</span></div>'+
      '<div class="radl-bar" role="img" aria-label="Max HP '+now.hp+' of '+ST.HP_MAX+'">'+
        '<span class="radl-fill" style="transform:scaleX('+(now.hp/ST.HP_MAX).toFixed(3)+')"></span>'+
      '</div>'+
      '<p class="radl-net'+(now.change<0 ? ' down' : '')+'">'+
        (!now.days ? 'It starts here. It moves slowly: a point every few days.'
          : now.change>0 ? '▲ '+now.change+' '+over : now.change<0 ? '▼ '+(-now.change)+' '+over : 'No change '+over)+'</p>'+
      '<p class="vital-sub hp-line">'+now.held+' held by deep rads. They drain slowly, and each day’s dose adds to them.</p>'+
      '<p class="vital-sub hp-line">A month of zero days would bring it to '+now.month+', a year to '+now.year+'.</p>';
  }
  function hpCardHtml(){
    var now = ST.hpNow();
    if (!app.state.rad.base) return '';                // the rad level's usual day first
    return '<div class="radl-card" id="hp-card"><div class="panel-title">Max HP</div>'+
      (app.hpForm ? hpFormHtml()
        : now ? hpGaugeHtml(now)+
            '<p class="vital-fine">Deep rads take each day’s dose and halve in a year of zero days, faster with RadAways. '+
              ST.HP_HALF_RADS+' rads a day held for years take half the bar. A game number, not a medical test.</p>'+
            '<div class="vital-btns"><button class="vital-btn quiet" data-vital="hp-form">Edit the years</button></div>'
        : '<p class="vital-sub">Rads are these days. Max HP is the years behind you: enter them once, it starts from there and comes back slowly.</p>'+
            '<div class="vital-btns"><button class="vital-btn hot" data-vital="hp-form">Set max HP</button></div>')+
    '</div>';
  }
  // The header's rad meter tapped (events.js): CHECK-IN, at the rad level's card.
  function showRad(){
    app.vitalsView = 'checkin';
    render();
    var card = el('rad-card');
    if (card && card.scrollIntoView) card.scrollIntoView({block:'start', behavior:ST.stayStill() ? 'auto' : 'smooth'});
  }
  // The average of the numbers given (null left out), one decimal; – for none.
  function average(values){
    values = values.filter(function(v){ return v!==null; });
    if (!values.length) return '–';
    return (values.reduce(function(a, b){ return a+b; }, 0)/values.length).toFixed(1);
  }
  function tableHtml(){
    var rows = ST.lastVitals(7);
    if (!rows.length) return '<div class="empty-note">No entries yet.</div>';
    var keys = ST.VITAL_KEYS;
    var html = '<div class="vt-wrap"><table class="vt"><thead><tr><th scope="col">DAY</th>'+
      keys.map(function(k){ return '<th scope="col"><abbr title="'+LABELS[k]+'">'+SHORT[k]+'</abbr></th>'; }).join('')+
      '<th scope="col">BPM</th><th scope="col">N</th><th scope="col">T</th><th scope="col">C</th></tr></thead><tbody>';
    rows.forEach(function(r){
      html += '<tr><td>'+escapeHtml(shortDay(r.date))+'</td>'+
        keys.map(function(k){ return '<td>'+(r.logged ? num(r[k]) : '–')+'</td>'; }).join('')+
        '<td>'+(r.pulse ? num(r.pulse) : '–')+'</td><td>'+num(r.radN)+'</td><td>'+num(r.radT)+'</td><td>'+num(r.radC)+'</td></tr>';
    });
    html += '<tr class="avg"><td>AVG</td>'+
      keys.map(function(k){ return '<td>'+average(rows.map(function(r){ return r.logged ? num(r[k]) : null; }))+'</td>'; }).join('')+
      '<td>'+average(rows.map(function(r){ return r.pulse ? num(r.pulse) : null; }))+'</td>'+
      '<td>'+average(rows.map(function(r){ return num(r.radN); }))+'</td>'+
      '<td>'+average(rows.map(function(r){ return num(r.radT); }))+'</td>'+
      '<td>'+average(rows.map(function(r){ return num(r.radC); }))+'</td></tr>';
    return html+'</tbody></table></div>';
  }
  // VITALS has two views, like a Pip-Boy tab's sub-tabs: CHECK-IN (the urge
  // decoder, the day's check-in, the last 7 days) and TRIALS (js/trials.js).
  function view(){ return app.vitalsView==='trials' && ST.trials ? 'trials' : 'checkin'; }
  function subTabsHtml(trials){
    if (!ST.trials) return '';
    var due = ST.trialsDue();
    return '<div class="sub-tabs">'+
      '<button class="sub-tab'+(trials ? '' : ' active')+'" data-vital="view" data-key="checkin" aria-pressed="'+!trials+'">CHECK-IN</button>'+
      '<button class="sub-tab'+(trials ? ' active' : '')+'" data-vital="view" data-key="trials" aria-pressed="'+trials+'">TRIALS'+
        (due ? '<span class="sub-count">'+due+' ready</span>' : '')+'</button>'+
    '</div>';
  }
  var shownDay = null;          // the VITALS day on screen (it starts at 4:00, ST.vitalsDayStr)
  function render(){
    var tab = el('tab-vitals');
    if (!tab || !app.state) return;
    shownDay = ST.vitalsDayStr();
    var trials = view()==='trials';
    tab.innerHTML = subTabsHtml(trials)+(trials ? ST.trials.html() : checkInViewHtml());
    if (trials) ST.trials.drawn();
    syncTicker();
    syncAlarm();
    markTab();
  }

  // ---------- the morning ----------
  var CRAVING_HIGH = 6;
  var BRIEF = ['energy', 'sleep', 'craving'];       // the levels in the one-line summaries
  // A craving at 6 or more: today's check-in's, or else yesterday's.
  function cravingHigh(){
    var e = ST.vitalsToday(false), last = ST.lastCheckIn();
    if (e && e.logged) return num(e.craving)>=CRAVING_HIGH;
    return !!last && last.ago===1 && num(last.craving)>=CRAVING_HIGH;
  }
  // A streak's next milestone when it's reached tomorrow, else null (`id`:
  // one of the player's own, none: the chem-free one).
  function milestoneTomorrow(id){
    var day = ST.cleanDay(id), next = ST.nextCleanMilestone(id);
    return day!==null && day>0 && next && next.days-ST.cleanFullDays(id)===1 ? next : null;
  }
  function anyMilestoneTomorrow(){
    return !!milestoneTomorrow() || (app.state.streaks || []).some(function(x){ return !!milestoneTomorrow(x.id); });
  }
  // The CHECK-IN view's three cards, the one that matters most today first:
  // the urge decoder (a timer, or a high craving), the streaks (a milestone
  // tomorrow, on any of them), else the check-in; the others after it in their usual order
  // (check-in, streak, urge). They're always all there.
  function order(){
    var first = app.state.urges.active || cravingHigh() ? 'urge' : anyMilestoneTomorrow() ? 'streak' : 'checkin';
    return [first].concat(['checkin', 'streak', 'urge'].filter(function(b){ return b!==first; }));
  }
  // "INT 4 · TRAIN 150/300", as on STATUS ("INT 10 · MAX" at 10).
  function trainText(stat){
    var v = num(app.state.stats[stat]);
    return stat+' '+v+' · '+(v>=10 ? 'MAX' : 'TRAIN '+num(app.state.statTrain[stat])+'/'+ST.TRAIN_PER_POINT);
  }
  function briefText(e){
    return BRIEF.map(function(k){ return LABELS[k].toLowerCase()+' '+num(e[k]); }).join(' · ');
  }
  // What the logged check-in says (js/insight.js readings(): STATUS, TREND,
  // PRIORITY and ACTION, PATTERN), each line only when the data says it.
  // A craving to watch gets a way to the decoder, on the same screen.
  function readingsHtml(){
    var list = ST.insight ? ST.insight.readings() : [];
    if (!list.length) return '';
    return '<div class="readings">'+list.map(function(r){
      var line = insightLine(r, 'reading');
      return r.tag==='ACTION' && r.key==='craving'
        ? line.replace(/<\/p>$/, ' <button class="vital-btn quiet inline-go" data-vital="goto-urge">Decoder</button></p>') : line;
    }).join('')+'</div>';
  }
  // A low day (2026-12-09, the owner's call): today's logged check-in has
  // sleep, energy or mood at or under its line (insight.js LINES: 3). Then
  // NEXT offers no trial and the field report says a daily is enough.
  var LOW_KEYS = ['sleep', 'energy', 'mood'];
  function lowDay(){
    var e = ST.vitalsToday(false), lines = ST.insight && ST.insight.LINES;
    if (!e || !e.logged) return false;
    return LOW_KEYS.some(function(k){
      var line = lines && lines[k] && lines[k].low!==undefined ? lines[k].low : 3;
      return num(e[k])<=line;
    });
  }
  // Where the day stands, in one line, once the check-in is logged: the
  // training, the dailies and trials left, the chem-free day. On a low day,
  // only that one daily is enough (nothing else to count).
  function fieldReport(){
    var s = app.state, out = [];
    var daily = s.quests.daily, left = daily.filter(function(d){ return !ST.dailyDoneToday(d); }).length;
    if (lowDay()){
      return 'Low battery day: '+(!daily.length ? 'take it easy.' : left===daily.length ? 'one daily is enough.' :
        'a daily done, that\u2019s enough.')+' The rest can wait.';
    }
    out.push(trainText('INT')+'.');
    if (daily.length) out.push(left ? left+' dail'+(left===1 ? 'y' : 'ies')+' left.' : 'Dailies done.');
    var due = ST.trialsDue ? ST.trialsDue() : 0;
    if (due) out.push(plural(due, 'trial')+' ready.');
    var day = ST.cleanDay();
    if (day!==null){
      var next = ST.nextCleanMilestone();
      out.push(day<=0 ? 'Chem-free restarts tomorrow.' :
        'Chem-free day '+day+(next ? ' ('+(next.days-ST.cleanFullDays())+' to '+next.days+')' : '')+'.');
    }
    return out.join(' ');
  }
  var NEXT_PAUSE_MS = 600, nextTicking = false;   // the NEXT line's Done ✓ (ACTIONS['next-done'])
  // What to do next, the easiest start first (2026-12-09, the owner's call):
  // the daily quest left longest (not done today); with every daily done, a
  // trial that's ready (the first on the list), but never on a low day; null
  // for none.
  function nextStep(){
    var left = app.state.quests.daily.filter(function(d){ return !ST.dailyDoneToday(d); });
    if (left.length){
      var age = function(d){ var n = ST.daysSince(d.lastDate); return n===null ? Infinity : n; };
      var d = left.reduce(function(a, b){ return age(b)>age(a) ? b : a; });
      return {kind:'daily', id:d.id, name:d.name || d.questName};
    }
    if (lowDay()) return null;
    var t = ST.trialList ? ST.trialList().filter(function(x){ return ST.trialDue(x.id); })[0] : null;
    return t ? {kind:'trial', id:t.id, name:t.name} : null;
  }

  // A backup due (state.js backupDue: every BACKUP_DUE_DAYS, everything lives
  // on this phone): a line under NEXT with its button, until one is made.
  // One tap hands the file over (events.js exportData), like Settings' Export.
  function backupHtml(){
    if (!ST.backupDue || !ST.backupDue()) return '';
    var d = ST.backupDays();
    return '<div class="backup-step"><span class="next-text">BACKUP: '+(d===null ? 'none yet' : 'last one '+plural(d, 'day')+' ago')+
      '</span><button class="vital-btn" data-vital="backup">Back up</button></div>';
  }

  // ---------- the CHECK-IN view ----------
  function checkInViewHtml(){
    var cards = {urge:urgeCardHtml, streak:function(){ return streakCardHtml()+ownStreaksHtml(); }, checkin:function(){ return checkInCardHtml()+radCardHtml()+hpCardHtml(); }};
    return order().map(function(c){ return cards[c](); }).join('')+
      '<div class="panel-title">Last 7 entries</div>'+tableHtml();
  }
  function checkInCardHtml(){
    var e = ST.vitalsToday(false), last = ST.lastCheckIn();
    var html = '<div class="panel-title">Today’s check-in</div>';
    if (e && e.logged && !app.vitalsEdit){
      var step = nextStep();
      return html+'<div class="checkin-done">'+
        '<div class="checkin-line">CHECK-IN · DONE ✓ · '+briefText(e)+'</div>'+
        readingsHtml()+
        '<p class="field-report"><span class="field-tag">FIELD REPORT //</span> '+escapeHtml(fieldReport())+'</p>'+
        (step ? '<div class="next-step" tabindex="-1"><span class="next-text">NEXT: '+escapeHtml(step.name)+
            ' <span class="next-kind">'+(step.kind==='trial' ? 'trial ready' : 'daily')+'</span></span>'+
            (step.kind==='daily'
              ? '<button class="vital-btn hot" data-vital="next-done" data-id="'+escapeHtml(step.id)+'" aria-label="Done: '+escapeHtml(step.name)+'">Done ✓</button>'
              : '<button class="vital-btn hot" data-vital="go" data-key="'+step.kind+'" data-id="'+escapeHtml(step.id)+'">Go</button>')+'</div>' : '')+
        backupHtml()+
        '<div class="vital-btns"><button class="vital-btn quiet" data-vital="checkin-edit">Edit check-in</button></div>'+
      '</div>';
    }
    if (last) html += '<p class="vital-sub yesterday">'+(last.ago===1 ? 'Yesterday' : 'Last check-in, '+escapeHtml(shortDay(last.date)))+
      ' · '+briefText(last)+'</p>';
    ST.VITAL_KEYS.forEach(function(k){
      var v = e ? num(e[k]) : last ? clamp(Math.round(num(last[k])), 0, 10) : 5;
      html += '<div class="vital-row">'+
        '<label for="vr-'+k+'">'+LABELS[k]+'</label>'+
        '<input type="range" class="vital-range" id="vr-'+k+'" data-key="'+k+'" min="0" max="10" step="1" value="'+v+'" aria-describedby="vs-'+k+'"'+ST.rangeFill(v, 0, 10)+'>'+
        '<span class="vital-val" id="vv-'+k+'">'+v+'</span>'+
        '<span class="vital-scale" id="vs-'+k+'"><span>0 '+SCALE[k][0]+'</span><span>'+SCALE[k][1]+' 10</span></span>'+
      '</div>';
    });
    html += '<div class="count-row"><label for="pulse-input">Resting pulse, bpm</label>'+
        '<input type="number" class="pulse-input" id="pulse-input" inputmode="numeric" min="'+ST.PULSE_MIN+'" max="'+ST.PULSE_MAX+'" placeholder="--" value="'+(e && e.pulse ? num(e.pulse) : '')+'"></div>'+
      '<div class="vital-btns">'+
        (e && e.logged
          ? '<button class="vital-btn" data-vital="checkin-fold">Done ✓</button><span class="vital-sub inline">Changes save on their own.</span>'
          : '<button class="vital-btn hot" data-vital="vitals-log">Log check-in +'+ST.VITALS_XP+' XP</button>')+
      '</div>'+
      '<p class="vital-sub train-line">Trains '+trainText('INT')+'</p>'+
      '<p class="vital-fine">Each level is how you are now; Sleep is how last night went. Take the pulse before getting up, counted over 60 seconds.</p>';
    return html;
  }
  function shown(){
    var tab = el('tab-vitals');
    return !!tab && tab.style.display!=='none';
  }
  // The urge card on screen: VITALS open on CHECK-IN.
  function urgeShown(){ return shown() && view()==='checkin'; }
  // Only the urge card, so a pulse being typed stays as it is.
  function redrawUrge(){
    var card = el('urge-card');
    if (!card) return;
    var holder = document.createElement('div');
    holder.innerHTML = urgeCardHtml();
    card.replaceWith(holder.firstChild);
    syncTicker();
    syncAlarm();
    markTab();
  }

  // ---------- the urge timer's clock ----------
  var ticker = null;
  function stopTicker(){ if (ticker!==null){ clearInterval(ticker); ticker = null; } }
  function syncTicker(){
    var running = app.state && app.state.urges.active && ST.urgeLeft()>0;
    if (running && urgeShown() && document.visibilityState!=='hidden'){ if (ticker===null) ticker = setInterval(tick, 1000); }
    else stopTicker();
  }
  function tick(){
    var clock = el('urge-clock'), left = ST.urgeLeft();
    if (left>0){ if (clock) clock.textContent = clockText(left); return; }
    stopTicker();
    urgeOver();
  }

  // ---------- the end of a round, from any tab ----------
  var alarm = null;
  var announced = null;         // the round already announced (its start and number)
  function syncAlarm(){
    clearTimeout(alarm);
    alarm = null;
    var a = app.state && app.state.urges.active;
    if (!a || document.visibilityState==='hidden') return;
    var left = ST.urgeLeft();
    if (left>0) alarm = setTimeout(urgeOver, left+50);
    else announce();              // already drawn at zero: only the sound (and notice), once
  }
  // The round reached zero (the alarm, or the clock on screen): the card
  // shows "Rode it out / Still strong", or on another tab the key's light
  // changes; with a sound and, off VITALS, a notice, once a round.
  function urgeOver(){
    alarm = null;
    var a = app.state && app.state.urges.active;
    if (!a) return;
    if (ST.urgeLeft()>0){ syncAlarm(); return; }
    if (urgeShown()) redrawUrge();    // which announces it
    else { markTab(); announce(); }
  }
  function announce(){
    var a = app.state.urges.active, round = a.start+':'+a.rounds;
    if (announced===round) return;
    announced = round;
    sound('quest');
    if (!urgeShown()) ST.render.showNotice('Urge timer: twenty minutes down. Did it pass? (VITALS)');
  }
  // Everything that ticks, stopped (the app in the background).
  function stop(){
    stopTicker();
    clearTimeout(alarm);
    alarm = null;
  }

  // ---------- the VITALS tab key ----------
  var ALERTS = {urge:'VITALS: urge timer running', over:'VITALS: urge timer over, did it pass?',
    trial:'VITALS: a trial\u2019s timer is running', due:'VITALS: check-in due today'};
  function alertState(){
    var s = app.state;
    if (!s) return '';
    if (s.urges.active) return ST.urgeLeft()>0 ? 'urge' : 'over';
    if (s.trials && s.trials.active) return 'trial';
    var e = ST.vitalsToday(false);
    return e && e.logged ? '' : 'due';
  }
  function markTab(){
    document.querySelectorAll('.tab-btn[data-tab]').forEach(function(b){
      var off = locked(b.getAttribute('data-tab'));
      b.classList.toggle('locked', off);
      if (off) b.setAttribute('aria-disabled', 'true');
      else b.removeAttribute('aria-disabled');
    });
    var key = document.querySelector('.tab-btn[data-tab="vitals"]');
    if (!key) return;
    var a = alertState();
    if (a){ key.setAttribute('data-alert', a); key.setAttribute('aria-label', ALERTS[a]); }
    else { key.removeAttribute('data-alert'); key.removeAttribute('aria-label'); }
  }

  // ---------- check-in first ----------
  // Until the day's check-in is logged, QUESTS, ITEMS, MAP and LOG wait:
  // their keys are dimmed and a tap says why (events.js asks locked()).
  // STATUS and VITALS stay open, the urge decoder too. A setting of this
  // device (Settings: Check-in first), on unless turned off; off when the
  // device's storage can't be read (the choice couldn't be changed).
  var LOCK_KEY = 'status_terminal_checkin_first';   // '0': off on this device
  var LOCKED_TABS = ['quests', 'items', 'map', 'log'];
  function lockOn(){ try{ return localStorage.getItem(LOCK_KEY)!=='0'; }catch(e){ return false; } }
  function locked(tab){
    if (LOCKED_TABS.indexOf(tab)===-1 || !app.state || !lockOn()) return false;
    var e = ST.vitalsToday(false);
    return !(e && e.logged);
  }
  function refuse(){
    sound('error');
    ST.render.showNotice('Check-in first: VITALS');
  }
  function showLock(){
    var b = el('checkin-first-btn');
    if (!b) return;
    var on = lockOn();
    b.textContent = 'Check-in first: '+(on ? 'on' : 'off');
    b.setAttribute('aria-pressed', String(on));
  }
  function toggleLock(){
    try{
      if (lockOn()) localStorage.setItem(LOCK_KEY, '0');
      else localStorage.removeItem(LOCK_KEY);
    }catch(e){}
    showLock();
    markTab();
  }

  // ---------- taps ----------
  function refocus(sel){
    var b = el('tab-vitals') && el('tab-vitals').querySelector(sel);
    if (b) b.focus();
  }
  // A new way of riding urges out, from its box: taken on for the running urge too.
  function addCope(){
    var box = el('cope-name');
    if (!box || !box.value.trim()){ if (box) box.focus(); return; }
    var c = ST.addCope(box.value);
    if (!c){ ST.render.showNotice('Already on the list, or the list is full'); box.focus(); return; }
    if (app.state.urges.active) ST.setUrgeDetail('cope', c.id);
    app.urgeCopeAdd = false;
    save(true);
    redrawUrge();
    refocus('[data-vital="urge-cope"][data-key="'+c.id+'"]');
  }
  function redraw(focus){
    render();
    var btn = focus && el('tab-vitals').querySelector(focus);
    if (btn) btn.focus();
  }
  // A reward's toasts: its XP and skills, a level-up, the stats it trained.
  function showReward(r){
    ST.render.showXpToast(num(r.xp), r.skillGains);
    if (r.leveled) ST.render.showLevelUp();
    (r.trained || []).forEach(function(stat){ ST.render.showTrained(stat); });
    ST.render.renderHeader();
  }
  var ACTIONS = {
    'streak-edit': function(){
      app.streakEdit = !app.streakEdit;
      app.confirmLapse = false;
      redraw(app.streakEdit ? '#streak-date' : '[data-vital="streak-edit"]');
    },
    'streak-set': function(){
      var input = el('streak-date');
      if (!input || !ST.setCleanStart(input.value)){ if (input) input.focus(); return; }
      app.streakEdit = false;
      redraw('[data-vital="goto-urge"]');
      save(true);                 // the milestones it reached are paid just after (events.js)
    },
    'lapse-ask': function(){ app.confirmLapse = true; redraw('[data-vital="lapse-no"]'); },
    'lapse-no': function(){ app.confirmLapse = false; redraw('[data-vital="lapse-ask"]'); },
    'lapse-yes': function(){
      app.confirmLapse = false;
      if (ST.logLapse()) save(true);
      redraw('[data-vital="goto-urge"]');
    },
    // The player's own streaks: a new one, one edited (name, first day), a lapse, a removal.
    'own-new': function(){ app.ownForm = 'new'; app.ownConfirm = null; redraw('#own-name'); },
    'own-edit': function(btn, id){ if (!own(id)) return; app.ownForm = id; app.ownConfirm = null; redraw('#own-name'); },
    'own-cancel': function(btn, id){
      app.ownForm = null; app.ownConfirm = null;
      redraw(id ? '[data-vital="own-edit"][data-key="'+id+'"]' : '[data-vital="own-new"]');
    },
    'own-save': function(btn, id){
      var name = el('own-name'), date = el('own-date'), x = own(id);
      if (!name || !date || (id && !x)) return;
      if (!name.value.trim()){ name.focus(); return; }
      if (!x){
        x = ST.addStreak(name.value, date.value);
        if (!x){ date.focus(); return; }
      } else {
        // The first day only when it was changed (after a lapse it's tomorrow, and stays so).
        if (date.value!==boxDate(x.cleanSince) && !ST.setCleanStart(date.value, x.id)){ date.focus(); return; }
        ST.renameStreak(x.id, name.value);
      }
      app.ownForm = null;
      redraw('[data-vital="own-edit"][data-key="'+x.id+'"]');
      save(true);                 // the milestones it reached are paid just after (events.js)
    },
    'own-lapse-ask': function(btn, id){ if (!own(id)) return; app.ownConfirm = {id:id, what:'lapse'}; redraw('[data-vital="own-lapse-no"]'); },
    'own-lapse-no': function(btn, id){ app.ownConfirm = null; redraw('[data-vital="own-lapse-ask"][data-key="'+id+'"]'); },
    'own-lapse-yes': function(btn, id){
      app.ownConfirm = null;
      if (own(id) && ST.logLapse(id)) save(true);
      redraw('[data-vital="own-edit"][data-key="'+id+'"]');
    },
    'own-remove-ask': function(btn, id){ if (!own(id)) return; app.ownConfirm = {id:id, what:'remove'}; redraw('[data-vital="own-remove-no"]'); },
    'own-remove-no': function(){ app.ownConfirm = null; redraw('#own-name'); },
    'own-remove-yes': function(btn, id){
      app.ownConfirm = null; app.ownForm = null;
      if (own(id) && ST.removeStreak(id)) save(true);
      redraw('[data-vital="own-new"]');
    },
    // The streak card's "Urge? Decode it": the decoder, on the same screen.
    'goto-urge': function(){
      if (view()!=='checkin'){ app.vitalsView = 'checkin'; render(); }
      var card = el('urge-card');
      if (card && card.scrollIntoView) card.scrollIntoView({block:'start', behavior:ST.stayStill() ? 'auto' : 'smooth'});
    },
    // CHECK-IN or TRIALS.
    'view': function(btn, key){
      app.vitalsView = key==='trials' ? 'trials' : 'checkin';
      render();
      var pressed = document.querySelector('.sub-tab[data-key="'+app.vitalsView+'"]');
      if (pressed) pressed.focus();
    },
    // A timer running puts the decoder first (order()): the whole view is drawn again.
    'urge-start': function(btn, key){
      ST.startUrge(key);
      app.urgeAngle = 0;
      redraw('[data-vital="urge-cancel"]');
      var card = el('urge-card');
      if (card && card.scrollIntoView) card.scrollIntoView({block:'start', behavior:'auto'});
      save(true);
    },
    'urge-again': function(){ if (ST.urgeAgain()){ app.urgeAngle = 0; redrawUrge(); save(true); } },
    // The next message of the round (js/insight.js urgeMessages()), none twice until all have shown.
    // Only the message changes, in place: its aria-live box stays, so a screen reader reads it out.
    'urge-angle': function(){
      app.urgeAngle = num(app.urgeAngle) + 1;
      var box = document.querySelector('#urge-card .urge-angle'), said = ST.insight ? ST.insight.urgeMessages() : [];
      if (box && said.length){ box.innerHTML = insightLine(said[app.urgeAngle % said.length], 'urge-said'); return; }
      redrawUrge();
      var b = document.querySelector('[data-vital="urge-angle"]');
      if (b) b.focus();
    },
    'urge-cancel': function(){ ST.cancelUrge(); app.urgeCopeAdd = false; render(); save(); },
    // A reward is saved first: drawing the screen afterwards can't lose it.
    'urge-won': function(){
      var r = ST.urgeWon();
      if (!r) return;
      save(true);
      if (r.capped) ST.render.showNotice('Logged — today’s XP for urges is used up');
      else { sound('complete'); showReward(r); }
      app.urgeNote = r.entry ? r.entry.t : null;
      app.urgeCopeAdd = false;
      redraw('#urge-note');
      ST.render.renderStatus();     // the Lifetime count, the skill
    },
    // Given in to: logged as it was (no XP, nothing taken away), then the note.
    'urge-lapse': function(){
      var e = ST.urgeLapsed();
      if (!e) return;
      save(true);
      app.urgeNote = e.t;
      app.urgeCopeAdd = false;
      redraw('#urge-note');
      ST.render.showNotice('Logged. No XP lost, nothing reset.');
      ST.render.renderStatus();     // the last 7 days
    },
    // What's noted while the timer runs: only the urge card is drawn again.
    'urge-trigger': function(btn, key){
      var a = ST.setUrgeDetail('trigger', key);
      if (!a) return;
      // The trigger just noted: what to do about it shows at once.
      if (a.trigger && ST.insight){
        var i = ST.insight.urgeMessages().map(function(m){ return m.id; }).indexOf('ctx-trigger');
        if (i!==-1) app.urgeAngle = i;
      }
      redrawUrge(); refocus('[data-vital="urge-trigger"][data-key="'+key+'"]'); save();
    },
    'urge-cope': function(btn, key){
      if (!ST.setUrgeDetail('cope', key)) return;
      redrawUrge(); refocus('[data-vital="urge-cope"][data-key="'+key+'"]'); save();
    },
    'cope-add-open': function(){ app.urgeCopeAdd = true; redrawUrge(); refocus('#cope-name'); },
    'cope-add-close': function(){ app.urgeCopeAdd = false; redrawUrge(); refocus('[data-vital="cope-add-open"]'); },
    'cope-add': function(){ addCope(); },
    'cope-edit': function(){ app.urgeCopeEdit = !app.urgeCopeEdit; app.urgeCopeAdd = false; redrawUrge(); refocus('[data-vital="cope-edit"]'); },
    'cope-remove': function(btn, key){
      if (ST.removeCope(key)) save(true);
      if (!(app.state.urges.copes || []).length) app.urgeCopeEdit = false;
      redrawUrge(); refocus('[data-vital="cope-edit"]');
    },
    'urge-note-save': function(){
      var box = el('urge-note'), words = box ? box.value.trim() : '', entry = urgeEntry(app.urgeNote);
      if (entry && (words || entry.note) && ST.noteUrge(entry.t, words)) save(true);
      app.urgeNote = null;
      redraw('[data-vital="urge-start"]');
    },
    // A note on an urge from Last urges: the box opens above, with its line.
    'urge-note-edit': function(btn, key){
      if (!urgeEntry(key)) return;
      app.urgeNote = Number(key);
      app.urgeUndo = null;
      redraw('#urge-note');
    },
    'urge-note-skip': function(){ app.urgeNote = null; redraw('[data-vital="urge-start"]'); },
    // The lapse taken back: the urge runs again where it was.
    'urge-undo': function(){
      app.urgeNote = null;
      if (ST.undoLapse()){ save(true); ST.render.showNotice('Taken back. The urge is still running.'); }
      redraw('[data-vital="urge-angle"]');
      ST.render.renderStatus();
    },
    'urge-history': function(){ app.urgeHistory = app.urgeHistory ? 0 : HISTORY_STEP; redrawUrge(); refocus('[data-vital="urge-history"]'); },
    // Older ones under the list; the focus goes to the first one added.
    'urge-history-more': function(){
      var before = Math.max(HISTORY_STEP, num(app.urgeHistory));
      app.urgeHistory = before + HISTORY_STEP;
      redrawUrge();
      var items = el('urge-card') && el('urge-card').querySelectorAll('.urge-history li');
      var first = items && items[before];
      if (first){ first.setAttribute('tabindex', '-1'); first.focus(); }
    },
    'rad': function(btn, key){
      var dir = parseInt(btn.getAttribute('data-dir') || '0', 10);
      ST.stepRads(key, dir);
      if (dir>0) sound('geiger');
      redraw('[data-vital="rad"][data-key="'+key+'"][data-dir="'+dir+'"]');
      ST.render.renderHeader();
      save();
    },
    // The rad level's card: a zero day, a RadAway, the usual day's form, how it works.
    'rad-zero': function(){
      var e = ST.vitalsToday(false);
      ST.setRadZero(!(e && e.zero===true));
      redraw('[data-vital="rad-zero"]');
      ST.render.renderHeader();
      save();
    },
    'rad-away': function(btn, key){
      if (ST.toggleRadAway(key)) sound('radaway');
      redraw('[data-vital="rad-away"][data-key="'+key+'"]');
      ST.render.renderHeader();
      save();
    },
    'rad-form': function(){
      app.radForm = !app.radForm;
      redraw(app.radForm ? '#rad-base-N' : '[data-vital="rad-form"]');
    },
    'rad-save': function(){
      var counts = {};
      ST.RAD_KINDS.forEach(function(k){ var box = el('rad-base-'+k); counts[k] = box ? box.value : 0; });
      ST.setRadBase(counts);
      app.radForm = false;
      save(true);
      redraw('[data-vital="rad-form"]');
      ST.render.renderHeader();
    },
    'rad-info': function(){ app.radInfo = !app.radInfo; redraw('[data-vital="rad-info"]'); },
    // Max HP's card: the years' form, and its save.
    'hp-form': function(){
      app.hpForm = !app.hpForm;
      redraw(app.hpForm ? '#hp-n-N' : '[data-vital="hp-form"]');
    },
    'hp-save': function(){
      var years = {};
      ST.RAD_KINDS.forEach(function(k){
        var n = el('hp-n-'+k), m = el('hp-m-'+k);
        years[k] = {n:n ? n.value : 0, m:m ? m.value : 0};
      });
      ST.setRadPast(years);
      app.hpForm = false;
      save(true);
      redraw('[data-vital="hp-form"]');
    },
    'vitals-log': function(){
      // A new VITALS day began (4:00) since the form was drawn: show the new
      // day's form first, rather than log values the screen didn't show.
      if (newVitalsDay()){
        render();
        ST.render.showNotice('A new day started at 4:00. Check the values, then log.');
        return;
      }
      var r = ST.logVitals();
      if (!r) return;
      save(true);
      sound('complete');
      showReward(r);
      app.vitalsEdit = false;
      redraw('[data-vital="next-done"], [data-vital="go"], [data-vital="checkin-edit"]');    // folded: the report, the next step
      ST.render.renderStatus();
    },
    // The logged check-in, opened again to change it, and folded back.
    'checkin-edit': function(){ app.vitalsEdit = true; redraw('.vital-range'); },
    'checkin-fold': function(){ app.vitalsEdit = false; redraw('[data-vital="next-done"], [data-vital="go"], [data-vital="checkin-edit"]'); },
    // The next daily, ticked right on the NEXT line: as its ○ in QUESTS
    // (events.js tickDaily: the reward, the toasts, saved), then the line
    // moves on to the following one.
    // One tick at a time: taps on NEXT wait until the line has moved on. With
    // Reduce Motion the check has no animation, so the line stays as it is
    // for NEXT_PAUSE_MS: a quick second tap lands on the daily just done
    // (nothing to pay), never on the next one. The focus then goes to the
    // line, not its new button, so a held key doesn't tick the next too.
    'next-done': function(btn){
      if (nextTicking || !ST.events || !ST.events.tickDaily) return;
      nextTicking = true;
      var ticked = ST.events.tickDaily(btn, btn.getAttribute('data-id'), function(){
        setTimeout(function(){
          nextTicking = false;
          redraw('.next-step, [data-vital="checkin-edit"]');
        }, ST.stayStill() ? NEXT_PAUSE_MS : 0);
      });
      if (!ticked) nextTicking = false;
    },
    // The backup line's button: the file handed over, then the line is gone.
    'backup': function(){
      if (ST.events && ST.events.exportData) ST.events.exportData(function(){ redraw('[data-vital="checkin-edit"]'); });
    },
    // The next step: the trial opened on TRIALS, or the QUESTS tab.
    'go': function(btn, key){
      if (key==='trial'){
        app.vitalsView = 'trials';
        app.trialOpen = btn.getAttribute('data-id');
        app.trialConfirm = null;
        redraw('[data-trial="start"], [data-trial="count"]');
        return;
      }
      stopTicker();
      ST.render.switchTab('quests');
      if (ST.mascot) ST.mascot.onTab('quests');
    }
  };
  function onClick(e){
    var btn = e.target.closest && e.target.closest('[data-vital]');
    if (!btn || btn.disabled || !app.state) return;
    var run = ACTIONS[btn.getAttribute('data-vital')];
    if (run) run(btn, btn.getAttribute('data-key'));
  }
  function onInput(e){
    var t = e.target;
    if (app.state && t.id==='urge-intensity'){
      var a = ST.setUrgeDetail('intensity', t.value), shown = el('urge-intensity-val');
      if (a && shown) shown.textContent = a.intensity ? a.intensity : '–';
      save();
      return;
    }
    if (!app.state || !t.classList || !t.classList.contains('vital-range')) return;
    var v = ST.setVital(t.getAttribute('data-key'), t.value);
    if (v===null) return;
    var label = el('vv-'+t.getAttribute('data-key'));
    if (label) label.textContent = v;
    save();
  }
  // Enter in a box: what its button does.
  function onKey(e){
    if (e.key!=='Enter' || !app.state) return;
    if (e.target.id==='cope-name'){ e.preventDefault(); addCope(); }
    else if (e.target.id==='urge-note'){ e.preventDefault(); ACTIONS['urge-note-save'](); }
    else if (e.target.id==='own-name'){
      var start = document.querySelector('[data-vital="own-save"]');
      if (start){ e.preventDefault(); ACTIONS['own-save'](start, start.getAttribute('data-key')); }
    }
  }
  function onChange(e){
    if (!app.state || e.target.id!=='pulse-input') return;
    var kept = ST.setPulse(e.target.value);
    e.target.value = kept===null ? '' : kept;
    save();
  }

  // A new VITALS day since the screen was drawn (4:00): drawn again, unless
  // something on it is being typed (the next check does it). main.js asks
  // every minute and when the app comes back.
  function newVitalsDay(){ return shownDay!==null && shownDay!==ST.vitalsDayStr(); }
  function refreshIfNewDay(){
    if (!app.state || !newVitalsDay()) return;
    var typing = document.activeElement;
    if (typing && /^(INPUT|SELECT|TEXTAREA)$/.test(typing.tagName) && typing.closest && typing.closest('#tab-vitals')) return;
    render();
    ST.render.renderRads();          // the header's meter closes its day at 4:00 too
  }

  // The tab opened (events.js): drawn fresh, a day may have passed.
  function onTab(name){
    if (name==='vitals') render();
    else stopTicker();
  }
  function init(){
    document.body.addEventListener('click', onClick);
    document.body.addEventListener('input', onInput);
    document.body.addEventListener('change', onChange);
    document.body.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', function(){
      if (document.visibilityState==='hidden'){ stop(); return; }
      if (!app.state) return;
      if (urgeShown() && app.state.urges.active) redrawUrge();     // time went by
      else { syncAlarm(); markTab(); }                        // a round may have ended meanwhile
    });
    showLock();
    syncAlarm();
    markTab();
  }

  ST.vitals = {
    init: init, render: render, onTab: onTab, stop: stop, markTab: markTab, refreshIfNewDay: refreshIfNewDay,
    locked: locked, refuse: refuse, toggleLock: toggleLock,
    order: order, fieldReport: fieldReport, nextStep: nextStep, lowDay: lowDay, readingsHtml: readingsHtml, showRad: showRad,
    clockText: clockText, boxDate: boxDate, alertState: alertState
  };
})(window.StatusTerminal);
