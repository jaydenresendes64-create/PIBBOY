/**
 * Rendering — builds each tab's HTML from ST.app.state. Nothing here changes
 * the state document; user actions live in events.js.
 */
(function(ST){
  'use strict';

  var el = ST.el, clamp = ST.clamp, commas = ST.commas, money = ST.money, escapeHtml = ST.escapeHtml, todayStr = ST.todayStr;
  var STAT_KEYS = ST.STAT_KEYS, STAT_LABELS = ST.STAT_LABELS, SKILL_KEYS = ST.SKILL_KEYS, CATS = ST.CATS, CAD_PER_CAP = ST.CAD_PER_CAP,
      QUEST_NAME_MAX = ST.QUEST_NAME_MAX;
  var app = ST.app;

  // Everything put into the HTML below is escaped text (escapeHtml), an id
  // (attr: escaped too, so it can't leave its attribute) or a number (num:
  // always a plain number). sanitizeImported() already guarantees ids and
  // numbers; this keeps the page safe even for data that skipped it.
  var attr = escapeHtml;
  function num(v){ var n = Number(v); return isFinite(n) ? n : 0; }
  // What an icon-only button acts on, for its label: "Remove: Paper Trail".
  function about(name, fallback){ return escapeHtml(name || fallback || ''); }

  // ---------- what was typed ----------
  // Redrawing a tab rebuilds its boxes. What was typed in a box with an id
  // (an add row, the journal entry) is put back, so a tap elsewhere or a
  // save from another window doesn't wipe it. The add row that was just used
  // is the exception: clearTyped() empties it on the next redraw.
  var clearPrefix = null;
  function clearTyped(prefix){ clearPrefix = prefix; }
  function keepTyped(tab, build){
    var typed = [];
    tab.querySelectorAll('input[id], select[id], textarea[id]').forEach(function(box){
      if (box.type==='file' || (clearPrefix && box.id.indexOf(clearPrefix)===0)) return;
      typed.push([box.id, box.value]);
    });
    clearPrefix = null;
    build();
    typed.forEach(function(entry){
      var box = el(entry[0]);
      if (box && tab.contains(box)) box.value = entry[1];
    });
  }

  function renderHeader(){
    var state = app.state;
    el('hdr-date').textContent = new Date().toLocaleDateString('en-US',{month:'short',day:'numeric'});
    el('hdr-level').textContent = (state.level<10?'0':'')+state.level;
    var pct = clamp((state.xp/state.xpToNext)*100,0,100);
    el('hdr-xp-fill').style.transform = 'scaleX('+(pct/100)+')';
    el('hdr-xp-top').style.transform = 'scaleX('+(pct/100)+')';      // the same fill, on the gauge's top
    el('hdr-xp-text').textContent = commas(state.xp)+' / '+commas(state.xpToNext)+' XP';
    renderBackup();
    renderRads();               // the rad meter beside it
    syncWalker();
  }

  // ---------- the Vault Boy on the level bar ----------
  // He walks on the XP bar from level 1 (css/terminal.css .vaultboy), in
  // amber parts that each move. Levels 1-4: the original Vault Boy (the old
  // corner mascot's parts, '00'); then his outfit follows the level:
  // images/vaultboy/parts-lvl05, 10, 20, 30 and 50 (kept from 50 on). The
  // outfit changes only with the tier.
  var WALKER_TIERS = [50, 30, 20, 10, 5];
  function walkerTier(level){
    level = Number(level) || 0;
    for (var i=0;i<WALKER_TIERS.length;i++){
      var t = WALKER_TIERS[i];
      if (level>=t) return (t<10 ? '0' : '')+t;
    }
    return '00';
  }
  var walkerOn = null;          // the outfit on show
  var walkerWatched = false;
  // He stays hidden until the app is on show (js/main.js onShow: after the
  // power-on screen and the RobCo boot), so his loop starts where the owner
  // sees it, with a hello (greetWalker); until then it played unseen.
  var walkerHeld = true;
  function syncWalker(){
    var walk = el('vaultboy-walk');
    if (!walk || !app.state) return;
    var tier = walkerTier(app.state.level);
    if (!walkerWatched){
      walkerWatched = true;
      window.addEventListener('resize', placeWalker);
      walk.addEventListener('animationend', function(e){ if (e.animationName==='vbHello') endHello(); });
    }
    if (tier!==walkerOn){
      walkerOn = tier;
      walk.setAttribute('data-tier', tier);
      if (walkerHeld) return;
      // Hidden for a moment so all his animations start again together (each
      // outfit's walk has its own track).
      endHello();
      walk.hidden = true;
      void walk.offsetWidth;
      walk.hidden = false;
    }
    if (walkerHeld) return;
    if (window.requestAnimationFrame) window.requestAnimationFrame(placeWalker);
  }
  // The app is on show (the first time, or back after a long while away):
  // he comes out, his loop from its start, and an outfit with a drawn turn
  // (css --vb-hello, from tools/vaultboy-moves.py) waves first: the loop held
  // at its start while the strip shows the hello (data-hello), then let go on
  // the same thumbs-up. Never with Reduce Motion.
  var HELLO_MS = 1030, helloTimer = null;
  function greetWalker(){
    walkerHeld = false;
    var walk = el('vaultboy-walk');
    if (!walk || !app.state) return;
    if (walkerOn===null) syncWalker();
    endHello();
    walk.hidden = true;
    void walk.offsetWidth;
    walk.hidden = false;
    var hello = !ST.stayStill() && window.getComputedStyle &&
      window.getComputedStyle(walk).getPropertyValue('--vb-hello').trim()==='1';
    if (hello){
      walk.setAttribute('data-hello', '');
      helloTimer = setTimeout(endHello, HELLO_MS + 600);   // in case its end never comes
    }
    placeWalker();
  }
  function endHello(){
    clearTimeout(helloTimer);
    helloTimer = null;
    var walk = el('vaultboy-walk');
    if (walk && walk.hasAttribute && walk.hasAttribute('data-hello')) walk.removeAttribute('data-hello');
  }
  // He keeps to the stretch of the gauge right of the name, the subtitle and
  // the level (whatever is as high as he is), WALK_GAP from them. His steps
  // carry him --vb-span frame heights (css, from tools/vaultboy-moves.py):
  // where the stretch is shorter, --vb-swing shortens his steps so his boots
  // still don't slide; where it's longer, his walk sits in its middle.
  // --vb-from: where his walk starts; --vb-len: how far it goes.
  var WALK_GAP = 10, WALK_MAX = 150, FRAME_RATIO = 308/420, WALK_SPAN = 0.68;
  var fontsWatched = false;
  function placeWalker(){
    // Again once the fonts are in (the text's real width). Asked here, just
    // before a frame is drawn, where the page is laid out anyway: asked
    // while rendering, it laid the page out once more.
    if (!fontsWatched && document.fonts && document.fonts.ready){
      fontsWatched = true;
      document.fonts.ready.then(placeWalker);
    }
    var walk = el('vaultboy-walk'), bar = document.querySelector('.level-block .xp-bar-outer');
    if (!walk || walk.hidden || !bar || !bar.getBoundingClientRect) return;
    var track = walk.querySelector && walk.querySelector('.vb-track');
    var b = bar.getBoundingClientRect(), h = walk.offsetHeight, w = (track && track.offsetWidth) || h*FRAME_RATIO;
    if (!b.width || !h) return;
    var top = b.top - h, from = 0;
    document.querySelectorAll('.hero-name, .hero-sub, .level-row > *').forEach(function(node){
      var range = document.createRange();
      range.selectNodeContents(node);
      var r = range.getBoundingClientRect();
      if (r.width && r.bottom>top && r.top<b.top) from = Math.max(from, r.right - b.left + WALK_GAP);
    });
    from = Math.min(Math.max(from, b.width - w - WALK_MAX), b.width - w);
    var room = Math.max(0, b.width - w - from);
    var span = window.getComputedStyle ? parseFloat(window.getComputedStyle(walk).getPropertyValue('--vb-span')) : NaN;
    var stride = h*(span>0 ? span : WALK_SPAN), swing = Math.min(1, room/stride), len = stride*swing;
    walk.style.setProperty('--vb-swing', swing.toFixed(3));
    walk.style.setProperty('--vb-from', Math.round(from + (room - len)/2)+'px');
    walk.style.setProperty('--vb-len', Math.round(len)+'px');
  }

  function statRowHtml(key){
    var value = num(app.state.stats[key]);
    var segs='';
    for (var i=1;i<=10;i++){ segs += '<span class="seg'+(i<=value?' filled':'')+'"></span>'; }
    // Training toward the next point (daily quests tagged with this stat).
    var train = num(app.state.statTrain && app.state.statTrain[key]);
    return '<div class="stat-row">'+
      '<div class="stat-label">'+STAT_LABELS[key]+
        (train>0 && value<10 ? '<span class="stat-train">TRAIN '+train+'/'+ST.TRAIN_PER_POINT+'</span>' : '')+'</div>'+
      '<div class="seg-bar">'+segs+'</div>'+
      '<div class="stat-value">'+value+'</div>'+
    '</div>';
  }

  // A skill: tap it to see where its points came from and what's still to
  // come (ST.skillSources). Points come from rewards only: quests, books,
  // the journal (Analyze), urges ridden out.
  function skillSub(src){
    if (src.coming.length){
      var c = src.coming[0];
      return '+'+c.amount+' coming · '+c.name+(src.coming.length>1 ? ' (+'+(src.coming.length-1)+' more)' : '');
    }
    if (src.earned.length){
      var last = src.earned[src.earned.length-1];
      return '+'+last.amount+' · '+last.name;
    }
    return '';
  }
  function skillDetailHtml(src){
    // Sources with the same name on one line, counted ("Urge ridden out ×212 +212"): after months,
    // one line each made a list hundreds long. In the order they first came.
    function lines(list, empty){
      if (!list.length) return '<p class="skill-empty">'+empty+'</p>';
      var by = {}, order = [];
      list.forEach(function(r){
        var k = ' '+r.name;
        if (!by[k]){ by[k] = {name:r.name, amount:0, count:0}; order.push(by[k]); }
        by[k].amount += num(r.amount);
        by[k].count++;
      });
      return order.map(function(r){
        return '<div class="skill-src"><span>'+escapeHtml(r.name)+(r.count>1 ? ' ×'+r.count : '')+'</span><span>+'+r.amount+'</span></div>';
      }).join('');
    }
    return '<div class="skill-detail">'+
      '<div class="skill-detail-title">Earned</div>'+lines(src.earned, 'Nothing logged yet.')+
      '<div class="skill-detail-title">Coming</div>'+lines(src.coming, 'No open quest gives this.')+
    '</div>';
  }
  function skillRowHtml(key, src){
    var value = num(app.state.skills[key]);
    var pct = clamp(value,0,100);
    var open = app.skillOpen===key, sub = skillSub(src);
    return '<div class="skill-row'+(open ? ' open' : '')+'">'+
      '<button class="skill-hit" data-action="skill" data-key="'+key+'" aria-expanded="'+open+'">'+
        '<span class="skill-head">'+
          '<span class="skill-label">'+key+'</span>'+
          '<span class="skill-bar"><span class="skill-fill" style="width:'+pct+'%"></span></span>'+
          '<span class="skill-value">'+value+'</span>'+
        '</span>'+
        (sub ? '<span class="skill-sub">'+escapeHtml(sub)+'</span>' : '')+
      '</button>'+
      (open ? skillDetailHtml(src) : '')+
    '</div>';
  }

  function renderStatus(){
    var state = app.state;
    var pts = num(state.unspentSpecialPoints);
    var html = '';
    // Level-up points are the only way S.P.E.C.I.A.L. goes up. Tapping a
    // stat asks first, inside the banner; only "Yes" spends the point.
    if (pts>0){
      var asking = app.confirmSpecial;
      html += '<div class="assign-banner">'+
        '<div class="assign-label">&#9733; '+pts+' SPECIAL point'+(pts>1?'s':'')+' to assign</div>'+
        (asking ?
          '<div class="assign-buttons">'+
            '<span class="assign-question">Add 1 point to '+STAT_LABELS[asking]+'?</span>'+
            '<button class="assign-btn" data-action="special-yes">Yes</button>'+
            '<button class="assign-btn assign-cancel" data-action="special-no">Cancel</button>'+
          '</div>' :
          '<div class="assign-buttons">'+
            STAT_KEYS.map(function(k){
              var maxed = state.stats[k]>=10;
              return '<button class="assign-btn" data-action="special-assign" data-key="'+k+'"'+(maxed?' disabled':'')+'>'+STAT_LABELS[k]+'</button>';
            }).join('')+
          '</div>')+
      '</div>';
    }
    html += '<div class="panel-title">S.P.E.C.I.A.L.</div>';
    STAT_KEYS.forEach(function(k){ html += statRowHtml(k); });
    html += perksHtml();
    html += '<div class="panel-title">Skills</div>';
    var sources = ST.skillSourcesAll();
    SKILL_KEYS.forEach(function(k){ html += skillRowHtml(k, sources[k]); });
    html += '<p class="vital-fine">Tap a skill: where its points came from. They come from quests, books, the journal and urges ridden out.</p>';
    html += bobbleheadsHtml();
    html += weekHtml();
    html += '<div class="panel-title">Lifetime</div><div class="stats-grid">'+
      statsCell(commas(state.lifetimeXp||0), 'Total XP earned')+
      statsCell(state.quests.side.filter(function(q){return q.done;}).length, 'Side quests done')+
      statsCell(commas(ST.logEntryCount()), 'Log entries')+
      statsCell(commas(ST.cleanTotal()), 'Chem-free days, all runs')+
      statsCell(state.urges.log.filter(function(u){ return u.outcome!=='lapsed'; }).length, 'Urges ridden out')+
      statsCell(state.vitals.filter(function(v){ return v.logged; }).length, 'Vitals check-ins')+
    '</div>';
    el('tab-status').innerHTML = html;
  }
  // The last 7 days next to the 7 before (ST.weekSummary): XP, check-ins,
  // urges, dailies, trials. Nothing when both weeks are empty.
  function weekHtml(){
    var sum = ST.weekSummary(), w = sum.week, b = sum.before;
    function any(o){ return Object.keys(o).some(function(k){ return o[k]; }); }
    if (!any(w) && !any(b)) return '';
    return '<div class="panel-title">Last 7 days</div><div class="stats-grid">'+
      statsCell('+'+commas(w.xp), 'XP (the 7 before: +'+commas(b.xp)+')')+
      statsCell(w.checkins+'/7', 'Check-ins (the 7 before: '+b.checkins+')')+
      statsCell(w.urgesWon, 'Urges ridden out'+(w.urgesLapsed ? ' · '+w.urgesLapsed+' given in to' : ''))+
      statsCell(w.dailies, 'Dailies done (the 7 before: '+b.dailies+')')+
      statsCell(w.trials, 'Trials logged'+(w.records ? ' · '+w.records+' record'+(w.records>1 ? 's' : '') : ''))+
      statsCell(w.quests, 'Quests completed')+
    '</div>';
  }
  function statsCell(value, label){
    return '<div class="stats-cell"><div class="stats-num">'+escapeHtml(value)+'</div><div class="stats-label">'+label+'</div></div>';
  }

  // ---------- perks ----------
  // Each perk's picture: amber line art (24×24), like the Pip-Boy's cards.
  var PERK_ICONS = {
    road: 'M9 21L11 3M15 21L13 3M12 6v2M12 11v2M12 16v2',
    map: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15',
    flame: 'M12 22c-4 0-7-3-7-7 0-4 4-6 4-11 3 2 5 5 5 8 1-1 2-2 2-4 2 2 3 4 3 7 0 4-3 7-7 7z',
    cap: 'M12 2l2 2.5h3l.5 3 2.5 2-1.5 2.5 1.5 2.5-2.5 2-.5 3h-3L12 22l-2-2.5H7l-.5-3-2.5-2L5.5 12 4 9.5l2.5-2 .5-3h3zM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    book: 'M3 5c3-1 6-1 9 1 3-2 6-2 9-1v14c-3-1-6-1-9 1-3-2-6-2-9-1zM12 6v14',
    calendar: 'M4 5h16v16H4zM4 9h16M8 3v4M16 3v4M8 15l3 3 5-6',
    eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    bolt: 'M13 2L4 14h7l-1 8 9-12h-7z'
  };
  function perkIconHtml(p){
    return '<svg class="perk-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="'+PERK_ICONS[p.icon]+'"/></svg>';
  }
  // ●●○: the ranks taken of a perk.
  function rankDots(p, rank){
    var dots = '';
    for (var i=1;i<=p.ranks;i++) dots += i<=rank ? '●' : '○';
    return '<span class="perk-dots" aria-label="Rank '+rank+' of '+p.ranks+'">'+dots+'</span>';
  }
  // The perks taken, the button to the chart, and the chart when open: a
  // card per perk with what its next rank needs and does. Taking one asks
  // first, on its card.
  function perksHtml(){
    var s = app.state, pts = num(s.unspentPerkPoints);
    var owned = ST.PERKS.filter(function(p){ return ST.perkRank(p.id)>0; });
    var html = '<div class="panel-title">Perks'+(pts>0 ? ' <span class="panel-count">★ '+pts+' to choose</span>' : '')+'</div>';
    html += owned.length ? '<div class="perk-owned">'+owned.map(function(p){
      var rank = ST.perkRank(p.id);
      return '<div class="perk-row">'+perkIconHtml(p)+
        '<span class="perk-row-text"><span class="perk-name">'+escapeHtml(p.name)+'</span>'+rankDots(p, rank)+
        '<span class="perk-effect">'+escapeHtml(p.effect(rank))+'</span></span></div>';
    }).join('')+'</div>' : '<div class="empty-note">No perks yet: each level-up gives a perk point.</div>';
    html += '<button class="perk-chart-btn'+(pts>0 ? ' due' : '')+'" data-action="perk-chart" aria-expanded="'+(app.perkChart ? 'true' : 'false')+'">'+
      (app.perkChart ? 'Close the perk chart' : 'Perk chart'+(pts>0 ? ': choose a perk' : ''))+'</button>';
    if (!app.perkChart) return html;
    return html+'<div class="perk-chart">'+ST.PERKS.map(function(p){
      var rank = ST.perkRank(p.id), maxed = rank>=p.ranks, open = ST.perkOpen(p.id);
      var need = STAT_LABELS[p.stat]+' '+(p.min+rank);
      var html = '<div class="perk-card'+(rank ? ' owned' : '')+(!maxed && !open ? ' locked' : '')+'">'+
        perkIconHtml(p)+
        '<div class="perk-name">'+escapeHtml(p.name)+'</div>'+rankDots(p, rank)+
        '<div class="perk-effect">'+escapeHtml(p.effect(maxed ? rank : rank+1))+'</div>'+
        '<div class="perk-need">'+(maxed ? 'Max rank' : (open ? '' : 'Needs ')+escapeHtml(need))+'</div>';
      if (app.confirmPerk===p.id){
        html += '<div class="perk-confirm"><span>Take '+escapeHtml(p.name)+(p.ranks>1 ? ', rank '+(rank+1) : '')+'?</span>'+
          '<button class="assign-btn" data-action="perk-yes">Yes</button>'+
          '<button class="assign-btn assign-cancel" data-action="perk-no">Cancel</button></div>';
      } else if (pts>0 && open){
        html += '<button class="assign-btn perk-take" data-action="perk-take" data-key="'+p.id+'">Take'+(rank ? ' rank '+(rank+1) : '')+'</button>';
      }
      return html+'</div>';
    }).join('')+'</div>';
  }

  // ---------- bobbleheads ----------
  // The shelf: a trophy per bobblehead, each its own (what it was won for),
  // all on the same collector's stand (a plate and two rivets). Lit once
  // found, a dim outline until then (its name stays "?"). A tap shows what
  // it is and how it's found; a found one wobbles on its stand. Line art on
  // a 48×60 grid (the trophy above y 44, the stand below), in the app's
  // drawing language: the main lines, and by class (css/terminal.css
  // .bobble-svg): `f` a faint amber volume, `d` fine engraved details, `t`
  // thick teeth, `g` a glint of light, `solid` filled, `hole` cut out.
  var TROPHY_STAND = '<path class="f" d="M10 47h28l1.5 9h-31z"/><path d="M13 44h22v3H13zM10 47h28l1.5 9h-31z"/>'+
    '<rect class="d" x="17" y="49.5" width="14" height="4" rx=".6"/><path class="d" d="M19.5 51.5h9M9.3 55h29.4"/>'+
    '<circle class="solid" cx="12.8" cy="51.5" r=".8"/><circle class="solid" cx="35.2" cy="51.5" r=".8"/>';
  var TROPHIES = {
    // Vault Dweller (level 5): a vault door, its bolts, a 5 on its hub.
    vault: '<circle class="f" cx="24" cy="22" r="15"/><circle cx="24" cy="22" r="15"/>'+
      '<path class="t" d="M39 22h2.5M36.99 29.5l2.17 1.25M31.5 34.99l1.25 2.17M24 37v2.5M16.5 34.99l-1.25 2.17M11.01 29.5l-2.17 1.25'+
      'M9 22H6.5M11.01 14.5l-2.17-1.25M16.5 9.01l-1.25-2.17M24 7V4.5M31.5 9.01l1.25-2.17M36.99 14.5l2.17-1.25"/>'+
      '<circle class="d" cx="24" cy="22" r="11"/><circle cx="24" cy="22" r="7"/>'+
      '<circle class="solid" cx="35.83" cy="26.9" r=".9"/><circle class="solid" cx="28.9" cy="33.83" r=".9"/>'+
      '<circle class="solid" cx="19.1" cy="33.83" r=".9"/><circle class="solid" cx="12.17" cy="26.9" r=".9"/>'+
      '<circle class="solid" cx="12.17" cy="17.1" r=".9"/><circle class="solid" cx="19.1" cy="10.17" r=".9"/>'+
      '<circle class="solid" cx="28.9" cy="10.17" r=".9"/><circle class="solid" cx="35.83" cy="17.1" r=".9"/>'+
      '<path d="M26.6 18.2h-4.4l-.6 3.6h2.4a2.3 2.3 0 0 1 0 4.6h-2.8M20 40.5h8l1.5 3.5h-11z"/><path class="g" d="M11.3 17.4A13.5 13.5 0 0 1 18.3 9.8"/>',
    // Wasteland Veteran (level 10): a medal with a beaded rim, on its striped ribbon.
    veteran: '<path class="f" d="M15 3h18l-6 14h-6z"/><path d="M15 3h18l-6 14h-6z"/><path class="d" d="M20.3 3l2.4 14M27.7 3l-2.4 14"/>'+
      '<rect x="19" y="16.5" width="10" height="3.5" rx="1"/>'+
      '<circle class="f" cx="24" cy="30" r="10.5"/><circle cx="24" cy="30" r="10.5"/><circle class="d" cx="24" cy="30" r="8"/>'+
      '<path class="d" d="M33.3 30h.01M32.05 34.65h.01M28.65 38.05h.01M24 39.3h.01M19.35 38.05h.01M15.95 34.65h.01M14.7 30h.01M15.95 25.35h.01M32.05 25.35h.01"/>'+
      '<path class="solid" d="M24 24.5L25.29 28.22 29.23 28.3 26.09 30.68 27.23 34.45 24 32.2 20.77 34.45 21.91 30.68 18.77 28.3 22.71 28.22Z"/>'+
      '<path d="M21 40.5h6l1 3.5h-8z"/><path class="g" d="M15.7 27A8.8 8.8 0 0 1 21 21.7"/>',
    // Devotion (a day streak): an eternal flame, its white-hot heart and sparks, in a brazier.
    devotion: '<path class="f" d="M24 29c-4 0-6-2.5-6-6 0-4 4-5.5 4-11 3 2 5 5 5 8 1-1 1.5-2.5 1.5-4 2 2 2.5 4.5 2.5 7 0 3.5-3 6-7 6z"/>'+
      '<path d="M24 29c-4 0-6-2.5-6-6 0-4 4-5.5 4-11 3 2 5 5 5 8 1-1 1.5-2.5 1.5-4 2 2 2.5 4.5 2.5 7 0 3.5-3 6-7 6z"/>'+
      '<path class="solid" d="M24 29c-1.7 0-2.7-1.1-2.7-2.7 0-1.8 1.7-2.6 1.7-4.8 1.8 1.2 3.7 2.6 3.7 4.8 0 1.6-1.1 2.7-2.7 2.7z"/>'+
      '<path class="d" d="M16.5 17c-1.2 1.6-1.2 3.4 0 5M32 15.5c1.2 1.6 1.2 3.6 0 5.2"/>'+
      '<circle class="solid" cx="19" cy="8" r=".6"/><circle class="solid" cx="30" cy="7" r=".6"/><circle class="solid" cx="27" cy="3.8" r=".5"/>'+
      '<path class="f" d="M13 30h22l-3 7H16z"/><path d="M12 30h24M13 30l3 7h16l3-7M24 37v3.5M20 40.5h8l1.2 3.5H18.8z"/>'+
      '<path class="d" d="M14.3 33h19.4"/><path class="g" d="M16.3 31.5l1 3"/>',
    // Capitalist (a Caps goal): a full money bag, tied, and two caps at its feet.
    capitalist: '<path class="f" d="M20 13h8l-2 4.5c5 2.5 9 7.5 9 13 0 4.5-3 7.5-7 7.5h-8c-4 0-7-3-7-7.5 0-5.5 4-10.5 9-13z"/>'+
      '<path d="M20 13h8l-2 4.5c5 2.5 9 7.5 9 13 0 4.5-3 7.5-7 7.5h-8c-4 0-7-3-7-7.5 0-5.5 4-10.5 9-13zM21 17.5h6"/>'+
      '<path class="d" d="M21 17.5c-2-1-3.5-.2-3.5 1.2M27 17.5c2-1 3.5-.2 3.5 1.2M15.5 31.5c1 2 2.5 3.2 4.5 3.8"/>'+
      '<path d="M26.5 25.8c-.5-1-1.4-1.5-2.5-1.5-1.4 0-2.5.8-2.5 2s1 1.6 2.5 2 2.5.9 2.5 2.1-1.1 2-2.5 2c-1.1 0-2-.5-2.5-1.5M24 22.8v1.5M24 32.4v1.5'+
      'M19.5 38.5h9l1.5 5.5h-12z"/>'+
      '<circle cx="13.5" cy="41.5" r="2.2"/><circle class="d" cx="13.5" cy="41.5" r="1.1"/><circle cx="34.5" cy="41.5" r="2.2"/><circle class="d" cx="34.5" cy="41.5" r="1.1"/>'+
      '<path class="g" d="M16.8 27c.3-2 1.2-3.8 2.6-5.2"/>',
    // Merchant (an item sold): the trader's scales, coins on one pan, a gem on the other.
    merchant: '<circle cx="24" cy="10" r="1.6"/><path d="M24 11.6V37.5M13 15h22M13 15l-4.5 9M13 15l4.5 9M35 15l-4.5 9M35 15l4.5 9"/>'+
      '<path class="f" d="M8 24h10a5 3.5 0 0 1-10 0zM30 24h10a5 3.5 0 0 1-10 0z"/><path d="M8 24h10a5 3.5 0 0 1-10 0zM30 24h10a5 3.5 0 0 1-10 0z"/>'+
      '<path class="d" d="M10.5 22.5h5M11 21h4M35 20.3l1.8 1.8-1.8 1.8-1.8-1.8zM22.5 27h3M12 15.8l-.9.9M36 15.8l.9.9"/>'+
      '<path class="f" d="M20 37.5h8l1.5 6.5h-11z"/><path d="M20 37.5h8l1.5 6.5h-11z"/><path class="g" d="M9.8 25.8c.8 1 1.8 1.5 3 1.7"/>',
    // Errand Runner (10 side quests): a winged running boot.
    errands: '<path class="f" d="M18 13h7v14c5 1 10.5 3 11.5 7v4H14V17c0-2.5 1.5-4 4-4z"/>'+
      '<path d="M18 13h7v14c5 1 10.5 3 11.5 7v4H14V17c0-2.5 1.5-4 4-4zM14 34.5h22.5M25 18h-4M25 22h-4"/>'+
      '<path class="d" d="M14 29c2 0 3.5-1 4-3M17 36.3h2M22 36.3h2M27 36.3h2M32 36.3h2"/>'+
      '<path d="M14 18.5c-3.5-.6-6.5-2.8-8-6 3 .8 5.6 1.2 8 1.2M14 23c-3.8-.2-7-1.8-8.8-4.6 3 .6 5.8.8 8.8.6"/>'+
      '<path class="f" d="M19 38h12l1.5 6h-15z"/><path d="M19 38l-1.5 6h15L31 38"/><path class="g" d="M17 16.5v8"/>',
    // Creature of Routine (30 daily quests): an alarm clock, its hours engraved.
    routine: '<circle class="f" cx="24" cy="24" r="11"/><circle cx="24" cy="24" r="11"/><circle class="d" cx="24" cy="24" r="8.5"/>'+
      '<path class="d" d="M31 24h1.5M30.06 27.5l1.3.75M27.5 30.06l.75 1.3M24 31v1.5M20.5 30.06l-.75 1.3M17.94 27.5l-1.3.75M17 24h-1.5'+
      'M17.94 20.5l-1.3-.75M20.5 17.94l-.75-1.3M24 17v-1.5M27.5 17.94l.75-1.3M30.06 20.5l1.3-.75"/>'+
      '<path d="M24 18v6l4.2 2.6"/><circle class="solid" cx="24" cy="24" r="1"/>'+
      '<path class="f" d="M12.5 15a5 5 0 0 1 7-7zM28.5 8a5 5 0 0 1 7 7z"/><path d="M12.5 15a5 5 0 0 1 7-7M28.5 8a5 5 0 0 1 7 7M24 13v-2.5M21.5 10.5h5'+
      'M16.5 32.5l-2.5 4M31.5 32.5l2.5 4M19 37h10l1.5 7h-13z"/><path class="g" d="M15.1 20.8A9.5 9.5 0 0 1 20 15.4"/>',
    // Explorer (10 cities): a compass, its bezel graduated, the north needle lit.
    explorer: '<circle cx="24" cy="5" r="2"/><path d="M24 7v2.2"/><circle class="f" cx="24" cy="24" r="15"/><circle cx="24" cy="24" r="15"/>'+
      '<circle class="d" cx="24" cy="24" r="12.5"/><path d="M24 11.8v-2M36.2 24h2M24 36.2v2M11.8 24h-2"/>'+
      '<path class="d" d="M35.83 28.9l1.11.46M33.05 33.05l.85.85M28.9 35.83l.46 1.11M19.1 35.83l-.46 1.11M14.95 33.05l-.85.85M12.17 28.9l-1.11.46'+
      'M12.17 19.1l-1.11-.46M14.95 14.95l-.85-.85M19.1 12.17l-.46-1.11M28.9 12.17l.46-1.11M33.05 14.95l.85-.85M35.83 19.1l1.11-.46"/>'+
      '<path class="solid" d="M24 13l3.5 11h-7z"/><path d="M20.5 24L24 35l3.5-11M21 39.5h6l1.5 4.5h-9z"/><circle class="hole" cx="24" cy="24" r="1.5"/>'+
      '<path class="g" d="M13.7 20.2A11 11 0 0 1 18.5 14.5"/>',
    // Globetrotter (5 countries): a globe in its meridian ring, on its stand.
    globetrotter: '<circle class="f" cx="24" cy="20" r="11.5"/><circle cx="24" cy="20" r="11.5"/>'+
      '<path d="M24 8.5a5.8 11.5 0 0 0 0 23a5.8 11.5 0 0 0 0-23M13.4 15.5h21.2M13.4 24.5h21.2"/><path class="d" d="M12.5 20h23"/>'+
      '<path d="M14.2 10.2A13.8 13.8 0 0 0 33.8 29.8M24 33.8v4"/><circle class="solid" cx="14.2" cy="10.2" r=".9"/><circle class="solid" cx="33.8" cy="29.8" r=".9"/>'+
      '<path class="f" d="M18.5 38h11l1.5 6h-14z"/><path d="M18.5 38h11l1.5 6h-14z"/><path class="g" d="M15.1 16.8A9.5 9.5 0 0 1 20 11.4"/>',
    // Bookworm (5 books read): a stack of books, the top one open, its light rising.
    bookworm: '<path class="d" d="M17 18.5l-1.5-2M24 17v-2.5M31 18.5l1.5-2M24 9.5v3M22.5 11h3"/>'+
      '<circle class="solid" cx="18" cy="13" r=".6"/><circle class="solid" cx="30.5" cy="12" r=".6"/>'+
      '<path class="f" d="M9 22c4-1.5 9.5-1.5 15 1 5.5-2.5 11-2.5 15-1v5c-4-1.5-9.5-1.5-15 1-5.5-2.5-11-2.5-15-1z"/>'+
      '<path d="M9 22c4-1.5 9.5-1.5 15 1 5.5-2.5 11-2.5 15-1v5c-4-1.5-9.5-1.5-15 1-5.5-2.5-11-2.5-15-1zM24 23v5"/>'+
      '<path class="d" d="M12 24h8M12 25.8h7M28 24h8M29 25.8h7"/>'+
      '<rect class="f" x="11" y="28" width="24" height="7" rx="1"/><rect x="11" y="28" width="24" height="7" rx="1"/>'+
      '<path d="M15 28v7M30.5 28v7"/><path class="d" d="M17.5 30.5h9M17.5 32.5h6M31 30.3h3.5M31 32.7h3.5"/>'+
      '<rect class="f" x="8" y="35" width="30" height="7" rx="1"/><rect x="8" y="35" width="30" height="7" rx="1"/>'+
      '<path d="M12 35v7M33 35v7M18 42h12l.8 2H17.2z"/><path class="d" d="M14.5 37.5h11M14.5 39.5h7M33.5 37.3h4M33.5 39.7h4"/>'+
      '<path class="solid" d="M25.5 27.8h2.4v5.4l-1.2-1-1.2 1z"/><path class="g" d="M10 36.5v3"/>',
    // Scribe (25 journal entries): a quill in its inkwell, a rolled scroll beside it.
    scribe: '<path class="f" d="M23.5 29.5C24.5 21 29 14 37 10c-1 7.5-5.5 13.5-12 16.5z"/>'+
      '<path d="M23.5 29.5C24.5 21 29 14 37 10c-1 7.5-5.5 13.5-12 16.5M23.5 29.5l7-12"/>'+
      '<path class="d" d="M25.95 25.3l3.2-1.2M27.7 22.3l3.4-1.5M29.45 19.3l3.3-1.8"/>'+
      '<path class="f" d="M16 31h16v9a2 2 0 0 1-2 2H18a2 2 0 0 1-2-2z"/><path d="M16 31h16v9a2 2 0 0 1-2 2H18a2 2 0 0 1-2-2zM18 31v-2.5h12V31M19 42h10l.8 2H18.2z"/>'+
      '<path class="d" d="M16 34.5h16"/><rect class="d" x="19" y="36.3" width="10" height="3.4" rx=".5"/>'+
      '<rect class="f" x="7.5" y="24" width="6" height="19" rx="1"/><rect x="7.5" y="24" width="6" height="19" rx="1"/>'+
      '<path class="d" d="M9.3 28h2.4M9.3 31h2.4M9.3 34h2.4M9.3 37h2.4"/><path class="g" d="M18 33v6"/>',
    // Specialist (a skill at 50): an arrow in the bullseye of a target on its easel.
    specialist: '<path d="M17 31.9l-3.5 11.1M27 31.9l3.5 11.1M22 33v11"/>'+
      '<circle class="f" cx="22" cy="21" r="12"/><circle cx="22" cy="21" r="12"/><circle class="d" cx="22" cy="21" r="9"/>'+
      '<circle cx="22" cy="21" r="6"/><circle class="d" cx="22" cy="21" r="3"/><circle class="solid" cx="22" cy="21" r="1.6"/>'+
      '<path d="M22 21L36 7M33 10l-.2-4.6M33 10l4.6.2M35.6 7.4l-.2-4.4M35.6 7.4l4.4.2"/><path class="g" d="M12.1 17.4A10.5 10.5 0 0 1 17.6 11.5"/>',
    // S.P.E.C.I.A.L.ist (a stat at 10): the atom, its electrons on their orbits, above a cup.
    special: '<ellipse cx="24" cy="20" rx="15" ry="5.8"/><ellipse cx="24" cy="20" rx="15" ry="5.8" transform="rotate(60 24 20)"/>'+
      '<ellipse cx="24" cy="20" rx="15" ry="5.8" transform="rotate(-60 24 20)"/>'+
      '<circle class="f" cx="24" cy="20" r="3"/><circle cx="24" cy="20" r="3"/><circle class="solid" cx="24" cy="20" r="1.4"/>'+
      '<circle class="solid" cx="39" cy="20" r="1.3"/><circle class="solid" cx="16.5" cy="7" r="1.3"/><circle class="solid" cx="29" cy="22.9" r="1.3"/>'+
      '<path d="M24 36v2"/><path class="f" d="M19.5 38h9l1.5 6h-12z"/><path d="M19.5 38h9l1.5 6h-12z"/><path class="g" d="M22.3 18.6a2.2 2.2 0 0 1 1.4-1.2"/>',
    // Perk Collector (3 perks): a hand of perk cards, a star framed on the top one.
    perks: '<path d="M13.5 18v18a2 2 0 0 0 2 2h13M16 15.5v18a2 2 0 0 0 2 2h13"/>'+
      '<rect class="f" x="18.5" y="12" width="15" height="21" rx="2"/><rect x="18.5" y="12" width="15" height="21" rx="2"/>'+
      '<rect class="d" x="20.3" y="13.8" width="11.4" height="17.4" rx="1"/><path class="d" d="M22.5 28.8h7M23.5 30.4h5"/>'+
      '<path class="solid" d="M26 18L27.06 21.04 30.28 21.11 27.71 23.06 28.65 26.14 26 24.3 23.35 26.14 24.29 23.06 21.72 21.11 24.94 21.04Z"/>'+
      '<path class="f" d="M18.5 38.5h11l1.5 5.5h-14z"/><path d="M18.5 38.5h11l1.5 5.5h-14z"/><path class="g" d="M20.5 15.5h4"/>',
    // Rad-Free (a backup made): a bag of RadAway, its label, its level and its drip.
    radfree: '<path d="M20 8.5V6a4 4 0 0 1 8 0v2.5"/><path class="f" d="M15 8.5h18v22a5 5 0 0 1-5 5h-8a5 5 0 0 1-5-5z"/>'+
      '<path class="f" d="M15 16.5c3 1.2 6 1.2 9 0s6-1.2 9 0v14a5 5 0 0 1-5 5h-8a5 5 0 0 1-5-5z"/>'+
      '<path d="M15 8.5h18v22a5 5 0 0 1-5 5h-8a5 5 0 0 1-5-5z"/><path class="d" d="M15 16.5c3 1.2 6 1.2 9 0s6-1.2 9 0M30.5 11h2M31.5 13.5h1M30.5 16h2"/>'+
      '<rect class="d" x="18.8" y="19.8" width="10.4" height="10.4" rx="1.2"/>'+
      '<path class="solid" d="M23.2 23.61L22 21.54A4 4 0 0 1 26 21.54L24.8 23.61A1.6 1.6 0 0 0 23.2 23.61Z'+
      'M25.6 25L28 25A4 4 0 0 1 26 28.46L24.8 26.39A1.6 1.6 0 0 0 25.6 25ZM23.2 26.39L22 28.46A4 4 0 0 1 20 25L22.4 25A1.6 1.6 0 0 0 23.2 26.39Z"/>'+
      '<circle class="solid" cx="24" cy="25" r=".8"/><rect x="22" y="36" width="4" height="4" rx="1"/><path d="M24 40v4"/><path class="g" d="M17.5 11.5v8"/>',
    // Archivist (5 holotapes): a tape, its reels, its screws, standing in its holder.
    archivist: '<rect class="f" x="8" y="17" width="32" height="22" rx="2.5"/><rect x="8" y="17" width="32" height="22" rx="2.5"/>'+
      '<path d="M14 22h20v9H14zM14 39l2.2-4.5h15.6L34 39"/><circle cx="19" cy="26.5" r="3.2"/><circle cx="29" cy="26.5" r="3.2"/>'+
      '<path class="d" d="M19 24.3v.9M17.1 27.6l.8-.45M20.9 27.6l-.8-.45M29 24.3v.9M27.1 27.6l.8-.45M30.9 27.6l-.8-.45M12 19.5h24"/>'+
      '<circle class="d" cx="19.5" cy="37" r=".9"/><circle class="d" cx="28.5" cy="37" r=".9"/>'+
      '<circle class="solid" cx="10.5" cy="19.5" r=".7"/><circle class="solid" cx="37.5" cy="19.5" r=".7"/>'+
      '<circle class="solid" cx="10.5" cy="36.5" r=".7"/><circle class="solid" cx="37.5" cy="36.5" r=".7"/>'+
      '<path class="f" d="M19.5 39.5h9l1.5 4.5h-12z"/><path d="M19.5 39.5h9l1.5 4.5h-12z"/><path class="g" d="M10.5 23v8"/>'
  };
  function bobbleSvg(id){
    return '<svg class="bobble-svg" viewBox="0 0 48 60" aria-hidden="true">'+
      '<g class="bobble-top">'+(TROPHIES[id] || '')+'</g>'+TROPHY_STAND+'</svg>';
  }
  // Where a long name may break on the shelf's narrow cards: a soft hyphen (shown only when the
  // word wraps), or after a dot. Without them "Specialist" broke as "Specialis/t" (375-430 px).
  // The name itself is unchanged: the button's label, the banners and the data keep it whole.
  var SHELF_BREAKS = {Wasteland:'Waste\u00ADland', Capitalist:'Capital\u00ADist', Globetrotter:'Globe\u00ADtrotter',
    Specialist:'Special\u00ADist', 'S.P.E.C.I.A.L.ist':'S.P.E.C.\u200BI.A.L.\u200Bist', Collector:'Col\u00ADlector',
    Archivist:'Archiv\u00ADist'};
  function shelfName(name){
    return String(name).split(' ').map(function(w){
      return Object.prototype.hasOwnProperty.call(SHELF_BREAKS, w) ? SHELF_BREAKS[w] : w;
    }).join(' ');
  }
  function bobbleheadsHtml(){
    var s = app.state, all = ST.BOBBLEHEADS;
    var got = all.filter(function(b){ return s.bobbleheads && s.bobbleheads[b.id]; }).length;
    var html = '<div class="panel-title">Bobbleheads <span class="panel-count">'+got+' / '+all.length+'</span></div><div class="bobble-shelf">';
    all.forEach(function(b){
      var date = s.bobbleheads && s.bobbleheads[b.id];
      html += '<button class="bobble'+(date ? ' found' : '')+(app.bobbleOpen===b.id ? ' open' : '')+'" data-action="bobble" data-key="'+b.id+'" '+
        'aria-label="'+escapeHtml(date ? b.name+': found' : 'Bobblehead not found yet')+'" aria-expanded="'+(app.bobbleOpen===b.id)+'">'+
        bobbleSvg(b.id)+'<span class="bobble-name">'+escapeHtml(date ? shelfName(b.name) : '?')+'</span></button>';
    });
    html += '</div>';
    var open = app.bobbleOpen && all.filter(function(b){ return b.id===app.bobbleOpen; })[0];
    if (open){
      var when = s.bobbleheads && s.bobbleheads[open.id];
      html += '<div class="bobble-detail">'+
        (when ? '<span class="perk-name">'+escapeHtml(open.name)+'</span> — found '+escapeHtml(ST.dateText(when)) : 'Not found yet')+
        '<div class="perk-effect">'+escapeHtml(open.how)+' · +'+ST.BOBBLEHEAD_XP+' XP</div></div>';
    }
    return html;
  }

  // A quest's name, which is tapped to rename it. A quest without one (saved
  // before quest names existed) gets a small "+ name" link in its place.
  function questTitleHtml(kind, q){
    var ref = ' data-action="rename" data-kind="'+kind+'"'+(q.id ? ' data-id="'+attr(q.id)+'"' : '');
    return q.questName
      ? '<button class="quest-title"'+ref+' title="Rename">'+escapeHtml(q.questName)+'</button>'
      : '<button class="add-name"'+ref+' aria-label="Add a quest name">+ name</button>';
  }
  // Side and daily quests: the name on top, the objective under it.
  function questTextHtml(kind, q){
    return '<div class="quest-text'+(q.questName?' has-name':'')+'">'+
      questTitleHtml(kind, q)+
      '<span class="quest-name">'+escapeHtml(q.name)+'</span>'+
    '</div>';
  }
  // Puts a quest's name (or its "+ name" link) back where its rename box was
  // and returns it. Only that spot changes, so the tap that ended the rename
  // still lands on whatever it was aimed at.
  function swapQuestTitle(input, kind, q){
    if (!input.parentNode) return null;
    var box = input.closest('.quest-text, .main-quest-card');
    var holder = document.createElement('div');
    holder.innerHTML = questTitleHtml(kind, q);
    var btn = holder.firstChild;
    input.replaceWith(btn);
    if (box) box.classList.toggle('has-name', !!q.questName);
    return btn;
  }

  // Removing a side or daily quest, an item or a wallet row asks first,
  // under its row, like Reset: kind is 'side', 'daily', 'item' or 'wallet'.
  function removeConfirmHtml(kind, id, question){
    var asking = app.confirmRemove;
    if (!asking || asking.kind!==kind || asking.id!==id) return '';
    return '<div class="card-confirm row-confirm">'+
      '<span class="reset-warning">'+question+'</span>'+
      '<button class="confirm-yes" data-action="remove-yes" data-kind="'+kind+'" data-id="'+attr(id)+'">Yes, remove</button>'+
      '<button data-action="remove-no" data-kind="'+kind+'">Cancel</button>'+
    '</div>';
  }

  // A streak quest's progress: "Day 3 / 7", and a check-in button usable once a day.
  // Done several times a day (perDay): "Today 3/5" too, the ○ adds one each
  // tap (the last one is the day's check-in), and −1 takes a mistaken tap
  // back. app.tallyBump: the quest whose count just went up (a short pop).
  function streakRowHtml(m){
    var days = num(ST.currentStreak(m)), target = num(m.streakTarget);
    var done = m.completed || ST.checkedInToday(m);
    var per = ST.perDay(m), n = ST.tallyToday(m), name = about(m.questName, m.title);
    var label = per>1 && !done ? 'One more for today, '+(n+1)+' of '+per+': ' : 'Check in for today: ';
    var check = '<button class="complete-btn'+(done?' done':'')+'" data-action="main-checkin" data-id="'+attr(m.id)+'" '+(done?'disabled':'')+' aria-label="'+label+name+'">'+(done?'&#10003;':'&#9675;')+'</button>';
    var streak = '<span class="streak-days">Day '+days+' / '+target+'</span>'+
      '<div class="streak-bar"><div class="streak-fill" style="width:'+(target ? clamp(days/target*100,0,100) : 0)+'%"></div></div>';
    if (per<2) return '<div class="streak-row">'+check+streak+'</div>';
    // The day's taps as lights (one lit a tap), then the run on a line of its own.
    var pips = '';
    for (var i=0; i<per; i++) pips += '<span class="tally-pip'+(i<n ? ' on' : '')+'"></span>';
    // After midnight with last night left short (ST.lastNight), a tap asks
    // which day it's for (events.js main-checkin, app.tallyAsk).
    var night = ST.lastNight(m), ask = night && app.tallyAsk===m.id;
    return '<div class="streak-row per-day">'+check+
      (m.completed ? '' : '<span class="streak-tally'+(app.tallyBump===m.id ? ' bump' : '')+'" data-tally="'+attr(m.id)+'" tabindex="-1">'+
        '<span class="tally-pips" aria-hidden="true">'+pips+'</span><span class="tally-n">'+n+'/'+per+' today</span></span>')+
      (!done && n>0 ? '<button class="tally-undo" data-action="main-untap" data-id="'+attr(m.id)+'" aria-label="Take one back: '+name+'">&minus;1</button>' : '')+
      (ask ? '<div class="tally-ask" data-ask="'+attr(m.id)+'" tabindex="-1"><span>Last night: '+night+'/'+per+'. This one is for</span>'+
        '<button data-action="main-tap-when" data-id="'+attr(m.id)+'" data-key="night">Last night</button>'+
        '<button data-action="main-tap-when" data-id="'+attr(m.id)+'" data-key="today">Today</button></div>' : '')+
      '<span class="row-break"></span>'+streak+
    '</div>';
  }
  // Under it. A missed day says the run starts again, and the best one stays
  // (the owner's call, 2026-12-09: never "streak reset").
  function streakNote(m){
    var per = ST.perDay(m), night = ST.lastNight(m);
    if (ST.checkedInToday(m)) return per>1 ? 'Today done, '+per+'/'+per : 'Checked in today';
    if (night) return 'Last night '+night+'/'+per+', open until '+ST.VITALS_DAY_START+':00';
    if (m.streakDays>0 && ST.currentStreak(m)===0){
      var best = Math.max(num(m.bestStreak), num(m.streakDays));
      return 'New run today · best '+best+(best===1 ? ' day' : ' days');
    }
    return per>1 ? per+' times a day · tap after each' : 'Check in once a day';
  }

  // A caps quest's progress: the wallet's CAPS against the target, filling
  // on its own (ST.syncCapsQuests keeps m.progress in step).
  function capsRowHtml(m){
    var pct = m.completed ? 100 : num(ST.capsProgress(m));
    var target = Number(num(m.capsTarget).toFixed(2));
    return '<div class="streak-row caps-row">'+
      '<span class="streak-days">'+escapeHtml(ST.capsText())+' / '+target+' CAPS</span>'+
      '<div class="streak-bar"><div class="streak-fill" style="width:'+pct+'%"></div></div>'+
      '<span class="progress-pct">'+pct+'%</span>'+
    '</div>';
  }

  // A places quest's progress: the cities and regions on the MAP (in its
  // country) against the target, filling on its own (ST.syncPlacesQuests).
  function placesRowHtml(m){
    var target = num(m.placesTarget), count = Math.min(ST.placesCount(m), target);
    var pct = m.completed ? 100 : num(ST.placesProgress(m));
    return '<div class="streak-row caps-row">'+
      '<span class="streak-days">'+(m.completed ? target : count)+' / '+target+' PLACES</span>'+
      '<div class="streak-bar"><div class="streak-fill" style="width:'+pct+'%"></div></div>'+
      '<span class="progress-pct">'+pct+'%</span>'+
    '</div>';
  }
  // A country's name in English (the phone's own list), else its code.
  var regionNames = null;
  function countryLabel(cc){
    try{
      regionNames = regionNames || new Intl.DisplayNames(['en'], {type:'region'});
      return regionNames.of(cc) || cc;
    }catch(e){ return cc; }
  }
  // The form's country list, sorted by name: made once (QUESTS is drawn often).
  var countryOptions = null;
  function countryOptionsHtml(){
    return countryOptions || (countryOptions = '<option value="">anywhere</option>'+ST.COUNTRY_CODES.map(function(cc){ return {cc:cc, name:countryLabel(cc)}; })
      .sort(function(a, b){ return a.name.localeCompare(b.name); })
      .map(function(c){ return '<option value="'+c.cc+'">'+escapeHtml(c.name)+'</option>'; }).join(''));
  }

  // A side quest's skill gains, under its XP: "+3 KNOWLEDGE".
  function gainsHtml(gains){
    return (gains || []).map(function(g){
      return '<span class="quest-gain">+'+num(g.amount)+' '+escapeHtml(g.skill)+'</span>';
    }).join('');
  }

  // A pushpin (filled amber when pinned: css .pin-btn[aria-pressed="true"]) and
  // the grip's three lines, drawn in the text's colour.
  var PIN_ICON = '<svg class="pin-icon" viewBox="0 0 16 16" aria-hidden="true">'+
    '<path d="M5.5 1.5h5M6.5 1.5v4.2L4 9h8L9.5 5.7V1.5M8 9v5.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>'+
    '<path class="pin-fill" d="M6.5 1.5h3v4.2L12 9H4l2.5-3.3z"/></svg>';
  var GRIP_ICON = '<svg class="grip-icon" viewBox="0 0 16 16" aria-hidden="true">'+
    '<path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
  function mainQuestHtml(m){
    var bonus = m.bonus || [];
    var streak = m.progressType==='streak';
    var caps = m.progressType==='caps', places = m.progressType==='places';
    var pinned = m.pinned===true;
    var html = '<div class="main-quest-card'+(m.questName?' has-name':'')+(m.completed?' completed':'')+(pinned?' pinned':'')+'" data-id="'+attr(m.id)+'">'+
      '<div class="main-quest-head">'+
        questTitleHtml('main', m)+
        // Pinned on top of the list (ST.pinMain); the grip drags it up or
        // down, or moves it with the arrow keys (js/reorder.js).
        '<button class="pin-btn" data-action="main-pin" data-id="'+attr(m.id)+'" aria-pressed="'+pinned+'" aria-label="'+(pinned?'Unpin':'Pin on top')+': '+about(m.questName, m.title)+'">'+PIN_ICON+'</button>'+
        '<button class="grip-btn" data-reorder="main" data-id="'+attr(m.id)+'" aria-label="Move: '+about(m.questName, m.title)+'. Drag, or use the up and down arrow keys" title="Drag to move">'+GRIP_ICON+'</button>'+
        '<button class="remove-btn" data-action="main-remove" data-id="'+attr(m.id)+'" aria-label="Remove main quest: '+about(m.questName, m.title)+'">&times;</button>'+
      '</div>'+
      // On its own line: the head keeps its width for the name (320px).
      (m.completed ? '<span class="badge">Completed</span>' : '')+
      '<input autocomplete="off" enterkeyhint="done" type="text" class="main-title-input" data-id="'+attr(m.id)+'" maxlength="60" value="'+escapeHtml(m.title)+'" aria-label="Objective">'+
      (streak ? streakRowHtml(m) : caps ? capsRowHtml(m) : places ? placesRowHtml(m) :
        '<div class="progress-row">'+
          '<input type="range" min="0" max="100" value="'+num(m.progress)+'" class="main-progress-input" data-id="'+attr(m.id)+'" aria-label="Progress"'+ST.rangeFill(m.progress, 0, 100)+(m.completed?' disabled':'')+'>'+
          '<span class="progress-pct">'+num(m.progress)+'%</span>'+
        '</div>')+
      // At 100% (slider or wallet) the reward waits for this tap (ST.mainReady);
      // it's there, hidden, below that, so the slider can show it as it moves.
      (streak || m.completed ? '' :
        '<button class="main-complete-btn" data-action="main-complete" data-id="'+attr(m.id)+'"'+(ST.mainReady(m) ? '' : ' hidden')+
          ' aria-label="Complete quest: '+about(m.questName, m.title)+'">Complete quest &middot; +'+num(m.xp)+' XP</button>')+
      '<div class="main-xp-note">'+(streak && !m.completed ? '<span>'+streakNote(m)+' ·</span> ' : '')+
        (caps && !m.completed ? '<span>Follows your wallet ·</span> ' : '')+
        (places && !m.completed ? '<span>Follows your MAP'+(m.placesCc ? ', in '+escapeHtml(countryLabel(m.placesCc)) : '')+' ·</span> ' : '')+
        '<span>'+(m.completed?'Completed — ':'On completion: ')+'+'+num(m.xp)+' XP</span></div>';
    if (bonus.length){
      html += '<div class="bonus-label">Bonus objectives</div><div class="bonus-list">';
      bonus.forEach(function(b){
        html += '<div class="bonus-item'+(b.done?' done':'')+'">'+
          '<button class="complete-btn'+(b.done?' done':'')+'" data-action="bonus-toggle" data-quest="'+attr(m.id)+'" data-id="'+attr(b.id)+'" '+(b.done?'disabled':'')+' aria-label="Complete bonus objective: '+about(b.name)+'">'+(b.done?'&#10003;':'&#9675;')+'</button>'+
          '<span class="quest-name">'+escapeHtml(b.name)+'</span>'+
          '<span class="quest-xp">+'+num(b.xp)+' XP</span>'+
        '</div>';
      });
      html += '</div>';
    }
    // Removing a main quest asks first, like Reset.
    if (app.confirmRemoveMain===m.id){
      html += '<div class="card-confirm">'+
        '<span class="reset-warning">Remove this quest?</span>'+
        '<button class="confirm-yes" data-action="main-remove-yes" data-id="'+attr(m.id)+'">Yes, remove</button>'+
        '<button data-action="main-remove-no">Cancel</button>'+
      '</div>';
    }
    return html+'</div>';
  }

  // An add row of the QUESTS tab, folded behind its "+ New ..." button until
  // that's tapped (app.addOpen, events.js add-open); Cancel folds it again.
  // Folded, it's still in the page (hidden), so what was typed in it stays.
  function addFormHtml(kind, label, row){
    var open = app.addOpen===kind;
    return '<button class="add-open-btn" data-action="add-open" data-key="'+kind+'" aria-expanded="'+open+'"'+(open ? ' hidden' : '')+'>+ '+label+'</button>'+
      '<div class="add-row" id="add-'+kind+'"'+(open ? '' : ' hidden')+'>'+row+
      '<button class="add-cancel" data-action="add-close">Cancel</button></div>';
  }

  var questsDay = null;       // the date the quests were last drawn for
  function renderQuests(){
    // Rebuilding the list would drop a rename still in progress: save it first.
    if (app.finishRename) app.finishRename();
    var state = app.state;
    questsDay = todayStr();
    var html = '<div class="panel-title">Main Quests</div>';
    if (state.quests.mains.length===0){
      html += '<div class="empty-note">No main quests yet — add one below.</div>';
    }
    state.quests.mains.forEach(function(m){ html += mainQuestHtml(m); });
    html += addFormHtml('main', 'New main quest',
      '<input autocomplete="off" enterkeyhint="done" type="text" class="field-full" id="new-main-questname" placeholder="Quest name" maxlength="'+QUEST_NAME_MAX+'" required aria-label="Quest name">'+
      '<input autocomplete="off" enterkeyhint="done" type="text" id="new-main-objective" placeholder="Objective..." maxlength="60" required aria-label="Objective">'+
      '<input inputmode="numeric" type="number" id="new-main-xp" value="1000" min="10" max="5000" aria-label="XP reward">'+
      '<select id="new-main-type" aria-label="Progress type">'+
        '<option value="percent">Percentage</option>'+
        '<option value="streak">Day streak</option>'+
        '<option value="caps">Caps goal</option>'+
        '<option value="places">Places to reveal</option>'+
      '</select>'+
      '<label class="days-field" id="new-main-places-field" hidden>'+
        '<input inputmode="numeric" type="number" id="new-main-places" value="5" min="1" max="'+ST.PLACES_TARGET_MAX+'" aria-label="Places to reveal"><span>places in</span>'+
        '<select id="new-main-cc" aria-label="Where">'+countryOptionsHtml()+'</select>'+
      '</label>'+
      '<label class="days-field" id="new-main-caps-field" hidden>'+
        '<input inputmode="decimal" type="number" id="new-main-caps" value="5" min="0.01" step="0.01" aria-label="Target caps"><span>caps</span>'+
      '</label>'+
      '<label class="days-field" id="new-main-days-field" hidden>'+
        '<input inputmode="numeric" type="number" id="new-main-days" value="7" min="1" max="'+ST.STREAK_MAX_DAYS+'" aria-label="Target days"><span>days</span>'+
      '</label>'+
      '<label class="days-field" id="new-main-perday-field" hidden>'+
        '<input inputmode="numeric" type="number" id="new-main-perday" value="1" min="1" max="'+ST.PER_DAY_MAX+'" aria-label="Times a day"><span>times a day</span>'+
      '</label>'+
      '<button id="add-main-btn">Add</button>');

    html += '<div class="panel-title">Side Quests</div>';
    var active = state.quests.side.filter(function(q){ return !q.done; });
    if (active.length===0){
      html += '<div class="empty-note">No side quests yet — add one below.</div>';
    } else {
      html += '<div class="quest-list">';
      active.forEach(function(q){
        html += '<div class="quest-item">'+
          '<button class="complete-btn" data-action="quest-complete" data-id="'+attr(q.id)+'" aria-label="Complete: '+about(q.questName, q.name)+'">&#9675;</button>'+
          questTextHtml('side', q)+
          '<span class="quest-xp">+'+num(q.xp)+' XP'+gainsHtml(q.skillGains)+'</span>'+
          '<button class="remove-btn" data-action="quest-remove" data-id="'+attr(q.id)+'" aria-label="Remove: '+about(q.questName, q.name)+'">&times;</button>'+
        '</div>'+
        removeConfirmHtml('side', q.id, 'Remove this quest?');
      });
      html += '</div>';
    }
    html += addFormHtml('side', 'New side quest',
      '<input autocomplete="off" enterkeyhint="done" type="text" class="field-full" id="new-quest-questname" placeholder="Quest name" maxlength="'+QUEST_NAME_MAX+'" required aria-label="Quest name">'+
      '<input autocomplete="off" enterkeyhint="done" type="text" class="field-objective" id="new-quest-objective" placeholder="Objective..." required aria-label="Objective">'+
      '<input inputmode="numeric" type="number" id="new-quest-xp" value="100" min="5" max="500" aria-label="XP reward">'+
      '<select id="new-quest-skill" aria-label="Skill it raises">'+
        '<option value="">No skill</option>'+
        ST.SKILL_KEYS.map(function(k){ return '<option value="'+k+'">+'+ST.SIDE_SKILL_GAIN+' '+k+'</option>'; }).join('')+
      '</select>'+
      '<button id="add-quest-btn">Add</button>');

    html += '<div class="panel-title">Daily Quests</div><div class="quest-list">';
    state.quests.daily.forEach(function(q){
      var doneToday = ST.dailyDoneToday(q);
      html += '<div class="quest-item">'+
        '<button class="complete-btn'+(doneToday?' done':'')+'" data-action="daily-toggle" data-id="'+attr(q.id)+'" '+(doneToday?'disabled':'')+' aria-label="Mark done today: '+about(q.questName, q.name)+'">'+(doneToday?'&#10003;':'&#9675;')+'</button>'+
        questTextHtml('daily', q)+
        // A daily that trains a stat says which: "+20 XP · STR".
        '<span class="quest-xp">+'+num(q.xp)+' XP'+(STAT_KEYS.indexOf(q.stat)!==-1 ? '<span class="quest-gain" title="Trains '+STAT_LABELS[q.stat]+'">trains '+q.stat+'</span>' : '')+'</span>'+
        '<button class="remove-btn" data-action="daily-remove" data-id="'+attr(q.id)+'" aria-label="Remove: '+about(q.questName, q.name)+'">&times;</button>'+
      '</div>'+
      removeConfirmHtml('daily', q.id, 'Remove this quest?');
    });
    html += '</div>'+addFormHtml('daily', 'New daily quest',
      '<input autocomplete="off" enterkeyhint="done" type="text" class="field-full" id="new-daily-questname" placeholder="Quest name" maxlength="'+QUEST_NAME_MAX+'" required aria-label="Quest name">'+
      '<input autocomplete="off" enterkeyhint="done" type="text" class="field-objective" id="new-daily-objective" placeholder="Daily habit..." required aria-label="Objective">'+
      '<input inputmode="numeric" type="number" id="new-daily-xp" value="15" min="5" max="100" aria-label="XP reward">'+
      '<select id="new-daily-stat" aria-label="Stat it trains">'+
        '<option value="">No stat</option>'+
        STAT_KEYS.map(function(k){ return '<option value="'+k+'">Trains '+k+'</option>'; }).join('')+
      '</select>'+
      '<button id="add-daily-btn">Add</button>');

    var tab = el('tab-quests');
    keepTyped(tab, function(){ tab.innerHTML = html; });
    app.tallyBump = null;                       // its pop plays once
    el('new-main-days-field').hidden = el('new-main-type').value!=='streak';
    el('new-main-perday-field').hidden = el('new-main-type').value!=='streak';
    el('new-main-caps-field').hidden = el('new-main-type').value!=='caps';
    el('new-main-places-field').hidden = el('new-main-type').value!=='places';
  }

  function renderWallet(){
    var state = app.state;
    var html = '<div class="wallet-card">'+
      '<button class="wallet-toggle" id="wallet-toggle-btn" aria-expanded="'+app.walletExpanded+'">'+
        '<span class="wallet-caps">'+ST.capsText()+' CAPS</span>'+
        '<span class="wallet-chevron" aria-hidden="true">'+(app.walletExpanded?'▴':'▾')+'</span>'+
      '</button>';
    if (app.walletExpanded){
      html += '<div class="wallet-detail">';
      if (state.finances.holdings.length===0){
        html += '<div class="empty-note">No holdings yet.</div>';
      } else {
        state.finances.holdings.forEach(function(h){
          var rate = Number(h.rateToCAD)||1;
          var cad = (Number(h.amount)||0)*rate;
          html += '<div class="wallet-row">'+
            '<div class="wallet-row-main">'+
              '<span class="wallet-label">'+escapeHtml(h.label)+'</span>'+
              '<span class="wallet-cad">$'+money(cad)+'</span>'+
              '<button class="remove-btn" data-action="wallet-remove" data-id="'+attr(h.id)+'" aria-label="Remove: '+about(h.label)+'">&times;</button>'+
            '</div>'+
            '<div class="wallet-row-sub">'+money(h.amount)+' &times; <input inputmode="decimal" type="number" class="rate-input" data-id="'+attr(h.id)+'" value="'+rate+'" step="0.001" aria-label="Rate to CAD: '+about(h.label)+'"> CAD</div>'+
          '</div>'+
          removeConfirmHtml('wallet', h.id, 'Remove this row?');
        });
        html += '<div class="wallet-total-row"><span>Total</span><span>$'+money(ST.totalHoldingsCAD())+'</span></div>';
      }
      html += '<div class="add-row">'+
        '<input autocomplete="off" enterkeyhint="done" type="text" id="new-wallet-label" placeholder="Label (e.g. USDT)" aria-label="Label">'+
        '<input inputmode="decimal" type="number" id="new-wallet-amount" placeholder="Amount" aria-label="Amount">'+
        '<input inputmode="decimal" type="number" id="new-wallet-rate" placeholder="Rate to CAD" step="0.001" value="1" aria-label="Rate to CAD">'+
        '<button id="add-wallet-btn">Add</button>'+
      '</div>';
      html += '<div class="wallet-rate">'+commas(CAD_PER_CAP)+' CAD = 1 Cap &mdash; rates are set by you, updated manually</div>';
      html += '</div>';
    }
    html += '</div>';
    return html;
  }

  // A price box's value: the price as a plain number, or empty.
  function priceValue(v){ return v===undefined || v===null || v==='' ? '' : num(v); }

  // A THINGS TO SELL item: its asking price next to the name (edited in
  // place, like a wallet rate) and a Sold button, which asks "Sold for $X?"
  // below it with the amount still editable.
  // Every item: a small button that opens "Move to:" under its row, with
  // the other categories to pick from.
  function moveBtnHtml(i){
    return '<button class="move-btn" data-action="inv-move" data-id="'+attr(i.id)+'" aria-label="Move to…: '+about(i.name)+'" title="Move to…">&#8644;</button>';
  }
  function moveChoiceHtml(i){
    if (app.confirmMove!==i.id) return '';
    return '<div class="card-confirm row-confirm move-confirm">'+
      '<span class="move-question">Move to:</span>'+
      CATS.filter(function(c){ return c!==i.category; }).map(function(c){
        return '<button class="confirm-ok" data-action="move-to" data-id="'+attr(i.id)+'" data-key="'+c+'">'+ST.catLabel(c)+'</button>';
      }).join('')+
      '<button data-action="move-no">Cancel</button>'+
    '</div>';
  }
  function sellItemHtml(i){
    var html = '<div class="inv-item sell-item"><span>'+escapeHtml(i.name)+'</span>'+
      '<label class="price-field">$<input type="number" class="price-input" data-id="'+attr(i.id)+'" value="'+priceValue(i.price)+'" min="0" step="0.01" inputmode="decimal" placeholder="price" aria-label="Asking price in CAD: '+about(i.name)+'"></label>'+
      '<button class="sell-btn" data-action="sell" data-id="'+attr(i.id)+'" aria-label="Sold: '+about(i.name)+'">Sold</button>'+
      moveBtnHtml(i)+
      '<button class="remove-btn" data-action="inv-remove" data-id="'+attr(i.id)+'" aria-label="Remove: '+about(i.name)+'">&times;</button></div>';
    html += removeConfirmHtml('item', i.id, 'Remove this item?');
    html += moveChoiceHtml(i);
    if (app.confirmSell===i.id){
      html += '<div class="card-confirm row-confirm sell-confirm">'+
        '<label class="sell-question">Sold for $<input type="number" class="sell-amount" id="sell-amount-'+attr(i.id)+'" data-id="'+attr(i.id)+'" value="'+priceValue(i.price)+'" min="0" step="0.01" inputmode="decimal" aria-label="Sold for, in CAD">?</label>'+
        '<button class="confirm-ok" data-action="sell-yes" data-id="'+attr(i.id)+'">Yes</button>'+
        '<button data-action="sell-no">Cancel</button>'+
      '</div>';
    }
    return html;
  }

  function renderInventory(){
    var state = app.state;
    var html = renderWallet();
    CATS.forEach(function(cat){
      var items = state.inventory.filter(function(i){ return i.category===cat; });
      // A turning 3D model beside the title (js/items3d.js), when that category has one.
      var model = ST.items3d && ST.items3d.CATEGORIES.indexOf(cat)!==-1
        ? '<canvas class="item-model" data-model="'+cat+'" aria-hidden="true"></canvas>' : '';
      html += '<div class="panel-title inv-cat">'+ST.catLabel(cat)+model+'</div>';
      if (items.length===0){
        html += '<div class="empty-note">Nothing here yet.</div>';
      } else {
        html += '<div class="inv-list">';
        items.forEach(function(i){
          if (cat==='SELL'){ html += sellItemHtml(i); return; }
          html += '<div class="inv-item"><span>'+escapeHtml(i.name)+'</span>'+
            '<span class="inv-buttons">'+moveBtnHtml(i)+
            '<button class="remove-btn" data-action="inv-remove" data-id="'+attr(i.id)+'" aria-label="Remove: '+about(i.name)+'">&times;</button></span></div>'+
            removeConfirmHtml('item', i.id, 'Remove this item?')+
            moveChoiceHtml(i);
        });
        html += '</div>';
      }
    });
    html += '<div class="add-row">'+
      '<input autocomplete="off" enterkeyhint="done" type="text" id="new-item-name" placeholder="Item name..." aria-label="Item name">'+
      '<select id="new-item-cat" aria-label="Category">'+CATS.map(function(c){ return '<option value="'+c+'">'+ST.catLabel(c)+'</option>'; }).join('')+'</select>'+
      '<input type="number" id="new-item-price" placeholder="Price $" min="0" step="0.01" inputmode="decimal" aria-label="Asking price in CAD (optional)">'+
      '<button id="add-item-btn">Add</button>'+
    '</div>';
    html += booksHtml();
    var tab = el('tab-items');
    keepTyped(tab, function(){ tab.innerHTML = html; });
    el('new-item-price').hidden = el('new-item-cat').value!=='SELL';
    el('new-book-amount').hidden = !el('new-book-skill').value;
    if (ST.items3d) ST.items3d.attach(tab);
  }

  // ITEMS → BOOKS: the books read, the latest first, each with the skill it
  // gave; "+ New book" unfolds the form, and Add pays the book (ST.readBook).
  // The latest BOOKS_STEP show, then "10 more (N older)" (app.booksShown, until
  // the page reloads); a book asked about (Remove?) shows wherever it is.
  var BOOKS_STEP = 10;
  function booksHtml(){
    var books = app.state.books;
    var html = '<div class="panel-title">Books <span class="panel-count">'+books.length+'</span></div>';
    if (!books.length){
      html += '<div class="empty-note">No books yet: each one you finish gives +'+ST.BOOK_XP+' XP and up to +'+ST.BOOK_SKILL_MAX+' in a skill.</div>';
    } else {
      html += '<div class="book-list">';
      var list = books.slice().reverse(), asking = app.confirmRemove;
      var shown = Math.min(list.length, Math.max(BOOKS_STEP, num(app.booksShown)));
      list.forEach(function(b, i){ if (i>=shown && asking && asking.kind==='book' && asking.id===b.id) shown = i+1; });
      list.slice(0, shown).forEach(function(b){
        var meta = [b.author, ST.dateText(b.date)].filter(Boolean).join(' · ');
        html += '<div class="book-item">'+
          '<span class="book-text"><span class="book-title">'+escapeHtml(b.title)+'</span>'+
            (meta ? '<span class="book-meta">'+escapeHtml(meta)+'</span>' : '')+'</span>'+
          '<span class="quest-xp">+'+ST.BOOK_XP+' XP'+gainsHtml(b.skillGains)+'</span>'+
          '<button class="remove-btn" data-action="book-remove" data-id="'+attr(b.id)+'" aria-label="Remove: '+about(b.title)+'">&times;</button>'+
        '</div>'+
        removeConfirmHtml('book', b.id, 'Remove this book? Its XP and skill points stay.');
      });
      var left = list.length-shown;
      if (left>0) html += '<button class="list-more" data-action="books-more" data-shown="'+shown+'">'+
        Math.min(left, BOOKS_STEP)+' more ('+left+' older)</button>';
      html += '</div>';
    }
    var points = '';
    for (var n=1; n<=ST.BOOK_SKILL_MAX; n++) points += '<option value="'+n+'"'+(n===3 ? ' selected' : '')+'>+'+n+'</option>';
    return html+addFormHtml('book', 'New book',
      '<input autocomplete="off" enterkeyhint="done" type="text" class="field-full" id="new-book-title" placeholder="Title" maxlength="'+ST.BOOK_TITLE_MAX+'" required aria-label="Book title">'+
      '<input autocomplete="off" enterkeyhint="done" type="text" class="field-full" id="new-book-author" placeholder="Author (optional)" maxlength="'+ST.BOOK_AUTHOR_MAX+'" aria-label="Author">'+
      '<select id="new-book-skill" aria-label="Skill it raises">'+
        '<option value="">No skill</option>'+
        ST.SKILL_KEYS.map(function(k){ return '<option value="'+k+'">'+k+'</option>'; }).join('')+
      '</select>'+
      '<select id="new-book-amount" aria-label="Skill points">'+points+'</select>'+
      '<button id="add-book-btn">Add</button>');
  }

  // The journal shows its latest LOG_STEP entries, then "30 more (N older)": all of them are kept
  // (the latest 200), and the older ones could otherwise only be read in a backup file.
  // app.logShown: how many show, until the page reloads.
  var LOG_STEP = 30;
  function renderLog(){
    var state = app.state;
    var html = '<div class="panel-title">Log an entry</div>'+
      '<textarea id="log-input" rows="4" placeholder="What did you do today?" aria-label="Journal entry"></textarea>'+
      '<button id="analyze-btn">Analyze</button>'+
      '<div id="proposal-area"></div>'+
      '<div id="holotapes"></div>'+                        // js/holotapes.js draws it
      '<div class="panel-title">History</div><div class="log-history">';
    if (state.log.length===0){
      html += '<div class="empty-note">No entries yet.</div>';
    } else {
      var shown = Math.min(state.log.length, Math.max(LOG_STEP, num(app.logShown)));
      state.log.slice().reverse().slice(0, shown).forEach(function(entry){
        html += '<div class="log-entry">'+
          '<div class="log-date">'+escapeHtml(entry.date)+'</div>'+
          '<div class="log-text">'+escapeHtml(entry.text)+'</div>'+
          '<div class="log-xp">+'+num(entry.xp)+' XP — '+escapeHtml(entry.reason||'')+'</div>'+
        '</div>';
      });
      var left = state.log.length-shown;
      if (left>0) html += '<button class="list-more" data-action="log-more" data-shown="'+shown+'">'+
        Math.min(left, LOG_STEP)+' more ('+left+' older)</button>';
    }
    html += '</div>';
    var tab = el('tab-log');
    keepTyped(tab, function(){ tab.innerHTML = html; });
    if (ST.events && ST.events.restoreJournal) ST.events.restoreJournal();   // the draft, the waiting proposal
    if (ST.holotapes) ST.holotapes.render();
  }

  function renderProposal(source){
    var p = app.pendingProposal;
    var lines = '<div class="proposal-line">+'+num(p.xp)+' XP</div>'+
      '<div class="proposal-reason">'+escapeHtml(p.reason)+'</div>';
    p.skillGains.forEach(function(g){ lines += '<div class="proposal-sub">+'+num(g.amount)+' '+escapeHtml(g.skill)+'</div>'; });
    var badge = source==='ai' ? '<span class="badge">AI</span>' : '<span class="badge dim">Offline rules</span>';
    el('proposal-area').innerHTML =
      '<div class="proposal-card">'+
        '<div class="proposal-head">Proposal'+badge+'</div>'+
        lines+
        '<div class="proposal-actions">'+
          '<button id="accept-proposal-btn">Accept</button>'+
          '<button id="reject-proposal-btn">Reject</button>'+
        '</div>'+
      '</div>';
  }

  // Daily quests and streak check-ins open again at midnight. When the date
  // has changed since the quests were drawn (the app stayed open, or came
  // back from the background), draw them again; not while something is being
  // typed there, the next check does it.
  // The chem-free streak's day count and the day's check-in (VITALS)
  // start afresh too.
  function refreshIfNewDay(){
    if (!app.state || questsDay===todayStr()) return;
    var typing = document.activeElement;
    if (typing && /^(INPUT|SELECT|TEXTAREA)$/.test(typing.tagName) && typing.closest('#tab-quests, #tab-status, #tab-vitals')) return;
    renderHeader();
    renderQuests();
    renderStatus();
    if (ST.vitals) ST.vitals.render();
  }

  // Settings' backup line: "Last backup: 3 days ago", in the warning
  // colour when it's time for another one (ST.backupDue).
  function renderBackup(){
    var d = ST.backupDays(), due = ST.backupDue();
    var age = d===null ? 'No backup yet' : 'Last backup: '+(d<=0 ? 'today' : d===1 ? 'yesterday' : d+' days ago');
    var e = el('backup-age');
    if (e){ e.textContent = age; e.classList.toggle('due', due); }
  }
  // The rad meter in the header: the rad level (js/state.js radNow), amber
  // from heavy, red from critical. A tap opens it in VITALS (events.js).
  function renderRads(){
    var meter = el('rad-meter'), now = ST.radNow();
    if (!meter) return;
    var rads = now ? now.level : 0, z = now ? now.zone.z : 0;
    el('rad-text').textContent = now ? rads+' RADS' : 'SET RADS';
    el('rad-fill').style.transform = 'scaleX('+clamp(rads/ST.RADS_MAX, 0, 1)+')';
    meter.classList.toggle('heavy', z===3);
    meter.classList.toggle('critical', z>=4);
    meter.setAttribute('aria-label', now ? rads+' rads, '+now.zone.name.toLowerCase()+'. Open the rad level in VITALS'
      : 'Rad level not set. Open VITALS to set your usual day');
  }
  // A backup made: said loud when one was due, else just saved.
  function showBackupSaved(wasDue){
    if (wasDue){ sound('complete'); toast('levelup-banner quest-banner', 'BACKUP SAVED — your data is safe', 3200); }
    else showNotice('Backup saved');
  }

  function updateAiIndicator(){
    var e = el('ai-indicator');
    if (!e) return;
    e.textContent = 'AI analysis: '+(app.aiAvailable?'on':'offline rules');
  }

  function renderAll(){
    renderHeader();
    renderStatus();
    if (ST.vitals) ST.vitals.render();
    renderQuests();
    renderInventory();
    renderLog();
    if (ST.map) ST.map.render();
    updateAiIndicator();
    renderBackup();
  }

  // ---------- toasts ----------
  function toast(className, text, ms){
    var t = document.createElement('div');
    t.className = className;
    t.textContent = text;
    el('toast-layer').appendChild(t);
    setTimeout(function(){ t.remove(); }, ms);
    return t;
  }
  // Sounds (js/sfx.js) are decoration: the app runs without them.
  function sound(name, delay){ if (ST.sfx) ST.sfx.play(name, delay); }

  // "+150 XP", and a quest's skill gains after it: "+150 XP · +3 KNOWLEDGE".
  function showXpToast(amount, skillGains){
    var gains = (skillGains || []).map(function(g){ return ' · +'+num(g.amount)+' '+g.skill; }).join('');
    if (!gains){ toast('xp-toast', '+'+amount+' XP', 1400); return; }
    toast('xp-toast', '+'+amount+' XP'+gains, 2200).style.animationDuration = '2.2s';   // longer to read
  }
  // After the check's blip, so the two don't sound on top of each other.
  function showLevelUp(){ sound('levelUp', 0.2); toast('levelup-banner', 'LEVEL UP — '+app.state.level, 2200); }
  // The name in its own box: when the banner needs two lines, it breaks
  // after the dash rather than inside the name.
  function showQuestCompleted(name){
    var questName = document.createElement('span');
    questName.textContent = name;
    sound('quest', 0.25);
    toast('levelup-banner quest-banner', 'QUEST COMPLETED — ', 3200).appendChild(questName);
  }
  function showNotice(text){ toast('xp-toast', text, 2600).style.animationDuration = '2.6s'; }
  // One or several found by the same change: one banner. A single one shows
  // its trophy above its name.
  function showBobbleheads(found){
    var names = document.createElement('span');
    names.textContent = found.length===1 ? found[0].name : found.length+' ('+found.map(function(b){ return b.name; }).join(', ')+')';
    sound('bobble', 0.15);
    var banner = toast('levelup-banner quest-banner', found.length===1 ? 'BOBBLEHEAD FOUND: ' : 'BOBBLEHEADS FOUND: ', 3600);
    if (found.length===1){
      var trophy = document.createElement('span');
      trophy.className = 'banner-trophy';
      trophy.innerHTML = bobbleSvg(found[0].id);          // the app's own drawing, no user text
      banner.insertBefore(trophy, banner.firstChild);
    }
    banner.appendChild(names);
  }
  function showPerk(name, rank){
    var perkName = document.createElement('span');
    perkName.textContent = name+(rank>1 ? ' (rank '+rank+')' : '');
    sound('perk');
    toast('levelup-banner quest-banner', 'PERK ACQUIRED: ', 3200).appendChild(perkName);
  }
  // A S.P.E.C.I.A.L. point from training (a daily tagged with the stat, the
  // VITALS check-in).
  function showTrained(stat){
    var statName = document.createElement('span');
    statName.textContent = '+1 '+(STAT_LABELS[stat] || stat);
    sound('perk');
    toast('levelup-banner quest-banner', 'TRAINED: ', 3200).appendChild(statName);
  }
  // A TRIALS record beaten (js/trials.js): "NEW RECORD: Push-ups 32 reps".
  function showRecord(name, value){
    var what = document.createElement('span');
    what.textContent = name+' '+value;
    sound('perk');
    toast('levelup-banner quest-banner', 'NEW RECORD: ', 3200).appendChild(what);
  }
  // A chem-free milestone reached (its XP comes in its own toast).
  // A streak's milestone: the chem-free one, or one of the player's own (its name).
  function showMilestone(days, name){
    sound('quest', 0.25);
    if (!name){ toast('levelup-banner quest-banner', 'CHEM-FREE — '+num(days)+' DAYS', 3600); return; }
    var banner = toast('levelup-banner quest-banner', '', 3600);
    var streakName = document.createElement('span'), rest = document.createElement('span');
    streakName.textContent = String(name).toUpperCase();
    rest.textContent = '\u00a0— '+num(days)+' DAYS';     // a space a flex banner keeps
    banner.appendChild(streakName);
    banner.appendChild(rest);
  }
  function showBookRead(title){
    var bookTitle = document.createElement('span');
    bookTitle.textContent = title;
    sound('quest', 0.25);
    toast('levelup-banner quest-banner', 'BOOK READ: ', 3200).appendChild(bookTitle);
  }
  function showSold(name){
    var itemName = document.createElement('span');
    itemName.textContent = name;
    sound('sold');
    toast('levelup-banner quest-banner', 'SOLD: ', 3200).appendChild(itemName);
  }
  // A city or region revealed for the first time (js/map.js), or several at
  // once: "DISCOVERED: 12 places".
  function showDiscovered(name){
    var placeName = document.createElement('span');
    placeName.textContent = name;
    sound('discover', 0.25);      // after the place's own select sound (js/map.js)
    toast('levelup-banner quest-banner', 'DISCOVERED: ', 3200).appendChild(placeName);
  }
  function showSaveWarning(){ sound('error'); toast('xp-toast save-warning', 'Not saved — storage unavailable', 2600); }
  function showConflictWarning(){
    sound('error');
    toast('xp-toast save-warning', 'Changed in another window — your last change wasn’t saved', 4000).style.animationDuration = '4s';
  }
  // A newer version of the app saved on this phone (storage.js): this one
  // stops saving; a banner says so, with a way to reopen.
  function showNewerVersion(){
    if (document.getElementById('stale-banner')) return;
    var bar = document.createElement('div');
    bar.id = 'stale-banner';
    bar.className = 'stale-banner';
    bar.setAttribute('role', 'alert');
    bar.innerHTML = '<span>A newer version of PIBBOY saved your data. Changes here won’t be saved.</span>'+
      '<button type="button" id="stale-reload">Reopen</button>';
    document.body.appendChild(bar);
    bar.querySelector('#stale-reload').addEventListener('click', function(){ if (ST.reopen) ST.reopen(); else location.reload(); });
  }
  // The saved data exists but couldn't be read (storage.js). Nothing is
  // shown or saved, so it stays as it is for the next try.
  function showLoadError(){
    el('tab-status').innerHTML = '<div class="empty-note reset-warning" role="alert">'+
      'Your saved data couldn’t be read, so nothing was loaded or changed. '+
      'Close the app completely and open it again.</div>';
  }

  // ---------- check animation ----------
  var CHECK_ANIMATION_MS = 500;
  // A tapped check button pops and fills in amber with a glow, and its row
  // flashes like a terminal redraw; `then` runs once that is over. With
  // reduced motion there is no animation and `then` runs right away.
  function playCheck(btn, then){
    sound('complete');
    if (ST.stayStill()){ then(); return; }
    var row = btn.closest('.quest-item, .bonus-item, .streak-row');
    btn.innerHTML = '&#10003;';
    btn.classList.add('check-pop');
    if (row) row.classList.add('row-flash');
    setTimeout(then, CHECK_ANIMATION_MS);
  }

  // ---------- tabs ----------
  // A panel opened by a tab swings in (tab-enter, css/terminal.css); not the
  // first one at startup, nor the open one tapped again. The animation
  // starts each time a panel goes from hidden to shown.
  var shownTab = null;
  function switchTab(name){
    var swing = shownTab!==null && name!==shownTab;
    if (swing) sound('tab');
    shownTab = name;
    if (ST.items3d) ST.items3d.show(name==='items');
    ['status','vitals','quests','items','map','log'].forEach(function(t){
      var panel = el('tab-'+t);
      panel.style.display = (t===name)?'block':'none';
      panel.classList.toggle('tab-enter', swing && t===name);
    });
    document.querySelectorAll('[data-tab]').forEach(function(b){
      b.classList.toggle('active', b.getAttribute('data-tab')===name);
    });
  }

  ST.render = {
    renderHeader: renderHeader,
    renderStatus: renderStatus,
    renderQuests: renderQuests,
    renderInventory: renderInventory,
    renderLog: renderLog,
    renderProposal: renderProposal,
    swapQuestTitle: swapQuestTitle,
    refreshIfNewDay: refreshIfNewDay,
    updateAiIndicator: updateAiIndicator,
    renderBackup: renderBackup,
    renderRads: renderRads,
    showBackupSaved: showBackupSaved,
    renderAll: renderAll,
    showXpToast: showXpToast,
    showLevelUp: showLevelUp,
    showQuestCompleted: showQuestCompleted,
    showNotice: showNotice,
    showPerk: showPerk,
    showBobbleheads: showBobbleheads,
    showSold: showSold,
    showBookRead: showBookRead,
    showTrained: showTrained,
    showMilestone: showMilestone,
    showRecord: showRecord,
    showDiscovered: showDiscovered,
    showSaveWarning: showSaveWarning,
    showConflictWarning: showConflictWarning,
    showLoadError: showLoadError,
    showNewerVersion: showNewerVersion,
    greetWalker: greetWalker,
    clearTyped: clearTyped,
    playCheck: playCheck,
    switchTab: switchTab,
    walkerTier: walkerTier,
    syncWalker: syncWalker,
    placeWalker: placeWalker
  };
})(window.StatusTerminal);
