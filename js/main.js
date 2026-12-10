/**
 * Boot — load the saved state, then render and start listening for input.
 * Input is only wired up after the load finishes, so nothing the user does
 * can be overwritten by a save arriving late. When saved data exists but
 * can't be read, the app stops there with a message: nothing is shown,
 * changed or saved (see storage.js).
 */
(function(ST){
  'use strict';

  function boot(){
    ST.storage.onSaveFailed(ST.render.showSaveWarning);
    ST.storage.onExternalChange(ST.events.adoptState);
    ST.storage.onNewerVersion(ST.render.showNewerVersion);
    if (ST.mascot) ST.mascot.init('vitals');     // decoration: the app runs without it
    if (ST.crt) ST.crt.init();                    // decoration too
    if (ST.tilt) ST.tilt.init();
    if (ST.sfx) ST.sfx.init();                    // sounds: decoration as well
    if (ST.weather) ST.weather.init();            // the topbar's weather (decoration)

    ST.storage.load().then(function(saved){
      ST.app.state = saved || ST.defaultState();
      ST.events.setup();
      if (ST.vitals) ST.vitals.init();            // VITALS and the chem-free streak's taps
      if (ST.trials) ST.trials.init();            // VITALS → TRIALS
      // The app opens on VITALS: the day's check-in, then what to do today.
      ST.render.switchTab(ST.vitals ? 'vitals' : 'status');
      ST.render.renderAll();
      if (ST.holotapes) ST.holotapes.init();      // the LOG tab's recordings (on this device)
      // Caps quests' bars follow the wallet (at their target, their Complete button shows).
      if (ST.events.syncCaps()){ ST.render.renderQuests(); ST.storage.scheduleSave(); }
      if (!saved) ST.storage.saveNow();
      ST.storage.requestPersistence();
      remindBackup();
      afterBoot(ST.events.checkBobbleheads);      // the ones this save already earned
      onShow(ST.render.greetWalker);              // the Vault Boy comes out, with a hello
    }, function(){
      ST.render.switchTab('status');
      ST.render.showLoadError();
    });

    ST.ai.probe().then(function(on){
      ST.app.aiAvailable = on;
      ST.render.updateAiIndicator();
    });

    document.addEventListener('visibilitychange', function(){
      if (document.visibilityState==='hidden'){ leaving(); awayAt = Date.now(); return; }
      newDay();
      // Back after a long while: the Vault Boy says hello again.
      if (awayAt!==null && ST.app.state && Date.now()-awayAt>=GREET_AWAY_MS) onShow(ST.render.greetWalker);
      awayAt = null;
    });
    window.addEventListener('pagehide', leaving);
    // A new day opens daily quests and streak check-ins again, even when the
    // app was left open overnight or comes back from the browser's page cache;
    // the chem-free streak's count goes up, maybe to a milestone.
    window.addEventListener('pageshow', newDay);
    setInterval(newDay, 60000);
  }
  // Don't lose the last half-second of changes when the tab is closed,
  // refreshed or sent to the background (or before an update reloads it).
  function leaving(){
    if (!ST.app.state) return;
    ST.events.commitEdits();
    ST.storage.flush();
  }
  function newDay(){
    ST.render.refreshIfNewDay();
    if (ST.vitals) ST.vitals.refreshIfNewDay();   // VITALS' day starts at 4:00
    if (ST.app.state) ST.events.checkBobbleheads();
  }

  var awayAt = null, GREET_AWAY_MS = 30*60*1000;

  // Something covers the app: the power-on screen, the tube lighting up, the
  // RobCo boot, or the moment between them (it waits for the saved data and
  // the weather before it shows: ST.boot.pending).
  function covered(){
    return !!(document.getElementById('power-on') || document.querySelector('.robco') ||
      document.querySelector('.crt-power-on') || (ST.boot && ST.boot.pending && ST.boot.pending()));
  }
  // Runs `fn` as soon as the app is on show (at most a minute later).
  function onShow(fn, every){
    var waited = 0;
    (function check(){
      if (covered() && waited<60000){ waited += every || 100; setTimeout(check, every || 100); return; }
      fn();
    })();
  }
  // Runs `fn` once the app is on show: after the power-on screen and the
  // RobCo boot, so its banners aren't hidden under them.
  function afterBoot(fn){
    onShow(function(){ setTimeout(fn, 600); }, 400);
  }

  // Everything lives on this phone: when a backup is due (ST.backupDue), a
  // notice says so, at most once a day. Settings always shows it.
  var REMINDED_KEY = 'status_terminal_backup_reminded';
  function remindBackup(){
    if (!ST.backupDue()) return;
    var today = ST.todayStr();
    try{
      if (localStorage.getItem(REMINDED_KEY)===today) return;
      localStorage.setItem(REMINDED_KEY, today);
    }catch(e){ return; }
    var d = ST.backupDays();
    afterBoot(function(){
      if (ST.sfx) ST.sfx.play('ping');
      ST.render.showNotice('BACKUP DUE — '+(d===null ? 'no backup yet' : 'last backup '+d+' days ago')+
        '. Settings: Export backup');
    });
  }

  // The topbar's ONLINE, as it really is: OFFLINE with no signal (the app
  // still works; only the map's new tiles, routes and weather need it).
  function showNetwork(){
    var on = navigator.onLine!==false;
    var text = document.getElementById('net-text'), box = document.getElementById('net-status');
    if (text) text.textContent = on ? 'ONLINE' : 'OFFLINE';
    if (box) box.classList.toggle('offline', !on);
  }
  window.addEventListener('online', showNetwork);
  window.addEventListener('offline', showNetwork);
  document.addEventListener('DOMContentLoaded', showNetwork);

  document.addEventListener('DOMContentLoaded', boot);

  // An iPhone shows a control's pressed look (:active: a tab's key going
  // down, the trial counter) only when the page listens for touches. This
  // listener does nothing, and is passive: it never holds up scrolling.
  document.addEventListener('touchstart', function(){}, {passive:true});
  // A slider's filled part follows its knob (ST.rangeFill drew where it was).
  document.addEventListener('input', function(e){
    var t = e.target;
    if (t && t.type==='range') t.style.setProperty('--p', ST.rangeShare(t.value, t.min, t.max));
  }, true);

  // ---------- opening at once, and updates (sw.js) ----------
  // The app opens from its cache. A new version downloads whole in the
  // background and waits; it's put in when the app goes to the background,
  // its changes saved first (leaving()), and the page reloads on it, so old
  // and new files never run together. Waiting already when the app opens,
  // it's put in at once unless the app was touched. Back on screen after
  // UPDATE_CHECK_MS, the app asks for a new version again (a phone keeps a
  // Home Screen app running for days without reopening it).
  var UPDATE_CHECK_MS = 30*60*1000;
  var registration = null, touched = false;
  function watchUpdates(reg){
    if (!reg) return;                                  // service workers blocked
    var sw = navigator.serviceWorker, controlled = !!sw.controller, reloading = false, checked = Date.now();
    registration = reg;
    sw.addEventListener('controllerchange', function(){
      if (!controlled){ controlled = true; return; }       // the first version: nothing to swap
      if (reloading) return;
      reloading = true;
      leaving();
      location.reload();
    });
    document.addEventListener('visibilitychange', function(){
      if (document.visibilityState==='hidden'){ putIn(); return; }
      if (Date.now()-checked>UPDATE_CHECK_MS){ checked = Date.now(); reg.update().catch(function(){}); }
    });
    if (!touched) putIn();
    function putIn(){
      if (!reg.waiting || !controlled) return;
      leaving();
      reg.waiting.postMessage({type:'SKIP_WAITING'});
    }
  }
  ['pointerdown', 'keydown'].forEach(function(type){
    document.addEventListener(type, function(){ touched = true; }, {capture:true, once:true});
  });
  // "Reopen" (a newer version saved the data, storage.js): that version,
  // fetched if it isn't here yet, rather than this one again from the cache.
  ST.reopen = function(){
    var reg = registration;
    if (!reg){ location.reload(); return; }
    var ready = reg.waiting ? Promise.resolve() : reg.update().then(function(){ return installed(reg); });
    ready.then(function(){
      if (reg.waiting && navigator.serviceWorker.controller) reg.waiting.postMessage({type:'SKIP_WAITING'});
      else location.reload();
    }, function(){ location.reload(); });
  };
  // Which version runs, and whether a newer one waits to come in (Settings → About):
  // {version, waiting}, or null without a service worker (opened from a file, blocked, the very
  // first visit) or when it doesn't answer within 2 s.
  ST.appVersion = function(){
    var sw = navigator.serviceWorker, ctl = sw && sw.controller;
    if (!ctl || typeof MessageChannel!=='function') return Promise.resolve(null);
    return new Promise(function(resolve){
      var channel = new MessageChannel(), timer = setTimeout(function(){ resolve(null); }, 2000);
      channel.port1.onmessage = function(e){
        clearTimeout(timer);
        var v = e.data && e.data.version;
        resolve(typeof v==='string' && v ? {version:v, waiting:!!(registration && registration.waiting)} : null);
      };
      ctl.postMessage({type:'VERSION'}, [channel.port2]);
    });
  };
  // Resolves once a version being downloaded is installed (or isn't), 20 s at most.
  function installed(reg){
    return new Promise(function(resolve){
      var w = reg.installing;
      if (!w){ resolve(); return; }
      var timer = setTimeout(resolve, 20000);
      w.addEventListener('statechange', function(){
        if (w.state!=='installing'){ clearTimeout(timer); resolve(); }
      });
    });
  }
  // Service workers need http(s), so there is none when index.html is
  // opened straight from disk.
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)){
    window.addEventListener('load', function(){
      navigator.serviceWorker.register('sw.js').then(watchUpdates).catch(function(){});
    });
  }
})(window.StatusTerminal);
