/**
 * Sounds — original effects in the spirit of the Fallout Pip-Boy, all made
 * in code with the Web Audio API: no audio files, nothing copied from a game.
 * Everything goes through one "old speaker" chain (a narrow band, a little
 * saturation, a compressor), so the sounds come out mechanical and lo-fi
 * rather than like phone notifications.
 *
 *   boot      relay click → rising whine → tube "thunk" → crackle into a hum
 *   tick      a dry knob detent: scrolling a list, the progress slider
 *   press     any button's click
 *   tab       a heavier clunk with a burst of static
 *   complete  two-tone blip: a quest, bonus, daily or streak check
 *   levelUp   rising arpeggio with a static tail
 *   quest     a main quest completed: arpeggio into a held chord
 *   discover  a radar ping with an echo: a new place on the MAP
 *   sold      bottle caps clinking
 *   error     low double buzz
 *   step      a skill's - / + button
 *   mapSelect a place opened on the MAP (a city picked, a marker tapped)
 *   geiger    a Geiger counter's crackle: rads coming in, a tap on a day counter
 *   radaway   a falling whir into a chime: a RadAway ticked, the rads drain faster
 *   key       a small keystroke: each line of the RobCo boot (js/boot.js)
 *   ping      a soft sonar ping: the scanner's sweep crossing a blip (js/radar.js)
 *   perk      a card stamped, then a chord: a perk taken
 *   bobble    a head on a spring, then a jingle: a bobblehead found
 *   tape      a clack and a motor whir: a holotape recorded or played
 *
 * Browsers only allow sound after a tap: the audio starts on the first one,
 * and anything asked before that is simply skipped. While the app is in the
 * background the audio is suspended.
 *
 * Power-on screen: when the app opens, a black screen says "TAP TO POWER ON";
 * the tap plays boot while the screen lights up like a tube (css/terminal.css).
 *
 * Two switches in Settings, kept on this device only (localStorage, not in the saved
 * data): "Sound: on/off" (on by default) and "Power-on: on/off" (on by
 * default; off opens the app directly, and boot plays on the first tap).
 *
 * Any sound can be replaced by the player's own clip (the "Custom sounds"
 * panel, js/sfx-custom.js). A clip plays as recorded, without the lo-fi chain.
 */
(function(ST){
  'use strict';

  var SOUND_KEY = 'status_terminal_sound';        // '0': sound off on this device
  var POWER_KEY = 'status_terminal_power_on';     // '0': no power-on screen
  var MASTER_VOLUME = 0.55;
  var TICK_STEP_PX = 56;        // one tick per this much scrolling (about a list row)
  var TICK_MIN_GAP_MS = 66;     // at most about 15 ticks a second
  var POWER_ON_MS = 700;        // the tube lighting up (css: crtPowerOn)

  var ctx = null, output = null, noise = null;
  var unlocked = false;
  var soundOn = true, powerScreen = true;
  var booted = false;           // the boot sound has played this session
  var lastScrollY = null;           // known from the first scroll (read at boot, it laid the page out once more)
  var scrollTick = makeTicker(TICK_STEP_PX, TICK_MIN_GAP_MS);
  var sliderBuckets = new WeakMap();

  // ---------- device preferences ----------
  function readPref(key){ try{ return localStorage.getItem(key)!=='0'; }catch(e){ return true; } }
  function keepPref(key, value){
    try{
      if (value) localStorage.removeItem(key);
      else localStorage.setItem(key, '0');
    }catch(e){}
  }

  // ---------- pure helpers (tested in tests/sfx.test.js) ----------
  // Scroll ticks: feed it each scroll's distance; returns true when a tick is
  // due (every `step` px, never closer together than `gap` ms).
  function makeTicker(step, gap){
    var travelled = 0, last = -Infinity;
    return function(distance, now){
      travelled += Math.abs(distance) || 0;
      if (travelled < step) return false;
      travelled %= step;
      if (now-last < gap) return false;
      last = now;
      return true;
    };
  }
  // Which tenth of its range a slider is in (0..10).
  function sliderBucket(value, min, max){
    var span = (Number(max)||100) - (Number(min)||0);
    if (!(span > 0)) return 0;
    var share = ((Number(value)||0) - (Number(min)||0)) / span;
    return Math.max(0, Math.min(10, Math.floor(share*10 + 1e-9)));
  }

  // ---------- the audio chain ----------
  function audioClass(){ return window.AudioContext || window.webkitAudioContext || null; }
  function softClip(){
    var n = 1024, curve = new Float32Array(n), k = 1.6;
    for (var i=0; i<n; i++){ var x = i*2/n - 1; curve[i] = Math.tanh(k*x)/Math.tanh(k); }
    return curve;
  }
  function start(){
    if (ctx) return ctx;
    var AC = audioClass();
    if (!AC) return null;
    try{ ctx = new AC(); }catch(e){ return null; }
    var master = ctx.createGain();
    master.gain.value = MASTER_VOLUME;
    var lowCut = ctx.createBiquadFilter();
    lowCut.type = 'highpass'; lowCut.frequency.value = 90;
    var highCut = ctx.createBiquadFilter();
    highCut.type = 'lowpass'; highCut.frequency.value = 5200; highCut.Q.value = 0.5;
    var grit = ctx.createWaveShaper();
    grit.curve = softClip(); grit.oversample = '2x';
    var limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -18; limiter.ratio.value = 4;
    master.connect(lowCut); lowCut.connect(highCut); highCut.connect(grit); grit.connect(limiter); limiter.connect(ctx.destination);
    output = master;
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    var data = noise.getChannelData(0);
    for (var i=0; i<data.length; i++) data[i] = Math.random()*2 - 1;
    return ctx;
  }
  // Called in a tap (capture phase, before the app handles it): creates or
  // resumes the audio, which browsers only allow there.
  function unlock(){
    if (!start()) return;
    if (ctx.state==='suspended' && document.visibilityState!=='hidden') ctx.resume().catch(function(){});
    loadCustom();
    if (!unlocked){
      unlocked = true;
      try{   // iOS starts the audio only once something played during a tap
        var silent = ctx.createBufferSource();
        silent.buffer = ctx.createBuffer(1, 1, 22050);
        silent.connect(ctx.destination);
        silent.start(0);
      }catch(e){}
    }
  }

  // ---------- building blocks ----------
  // A gain envelope: quick attack, exponential fade to silence at t+dur.
  function envelope(t, dur, volume, attack){
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(volume, t + (attack || 0.003));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(output);
    return g;
  }
  function tone(type, from, to, t, dur, volume, attack){
    var osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    if (to && to!==from) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
    osc.connect(envelope(t, dur, volume, attack));
    osc.start(t);
    osc.stop(t + dur + 0.02);
    return osc;
  }
  function hiss(t, dur, volume, filterType, freq, q, attack){
    var src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    var filter = ctx.createBiquadFilter();
    filter.type = filterType; filter.frequency.value = freq; filter.Q.value = q || 0.8;
    src.connect(filter);
    filter.connect(envelope(t, dur, volume, attack));
    src.start(t, Math.random()*0.5);
    src.stop(t + dur + 0.02);
    return filter;
  }
  // Static: a run of tiny random pops, thinning out.
  function crackle(t, dur, volume){
    var pops = Math.round(dur*55);
    for (var i=0; i<pops; i++){
      var at = t + Math.random()*dur;
      var fade = 1 - (at-t)/dur;
      hiss(at, 0.006 + Math.random()*0.012, volume*(0.35 + Math.random()*0.65)*fade, 'bandpass', 1800 + Math.random()*3200, 1.2, 0.001);
    }
  }
  function vary(value, amount){ return value * (1 + (Math.random()*2 - 1)*amount); }

  // ---------- the sounds ----------
  var SOUNDS = {
    boot: function(t){
      hiss(t, 0.03, 0.55, 'bandpass', 1800, 1.5, 0.001);             // relay click
      tone('sine', 95, 60, t, 0.08, 0.4);
      tone('sawtooth', 70, 1500, t+0.06, 0.95, 0.045, 0.5);             // rising whine
      tone('triangle', 140, 3000, t+0.06, 0.95, 0.05, 0.5);
      tone('sine', 85, 38, t+0.98, 0.3, 0.6, 0.002);                    // tube thunk
      hiss(t+0.98, 0.07, 0.45, 'lowpass', 500, 0.7, 0.001);
      crackle(t+1.0, 0.55, 0.22);                                        // static settling
      tone('sine', 60, 60, t+1.02, 1.3, 0.05, 0.08);                     // mains hum
      tone('sine', 120, 120, t+1.02, 1.1, 0.025, 0.08);
    },
    tick: function(t){
      hiss(t, 0.014, 0.22, 'highpass', 2600, 0.7, 0.001);
      tone('square', vary(1750, 0.04), null, t, 0.012, 0.035, 0.001);
    },
    press: function(t){
      hiss(t, 0.028, 0.3, 'bandpass', vary(1400, 0.06), 1.2, 0.001);
      tone('sine', 230, 140, t, 0.05, 0.22, 0.002);
    },
    tab: function(t){
      tone('sine', 160, 62, t, 0.13, 0.5, 0.002);                         // clunk
      hiss(t, 0.05, 0.4, 'bandpass', 900, 1.1, 0.001);                    // latch
      hiss(t+0.035, 0.16, 0.13, 'bandpass', 3200, 0.6, 0.004);           // static burst
      crackle(t+0.03, 0.14, 0.12);
    },
    complete: function(t){
      tone('square', 880, null, t, 0.075, 0.11);
      tone('square', 1318.5, null, t+0.085, 0.12, 0.11);
      tone('triangle', 1318.5, null, t+0.085, 0.12, 0.05);
    },
    levelUp: function(t){
      [523.25, 659.25, 783.99].forEach(function(f, i){ tone('square', f, null, t + i*0.1, 0.12, 0.1); });
      var top = tone('square', 1046.5, null, t+0.3, 0.5, 0.1);
      var wobble = ctx.createOscillator(), depth = ctx.createGain();
      wobble.frequency.value = 6; depth.gain.value = 9;
      wobble.connect(depth); depth.connect(top.frequency);
      wobble.start(t+0.3); wobble.stop(t+0.82);
      tone('triangle', 261.63, null, t, 0.8, 0.08, 0.02);
      crackle(t+0.35, 0.35, 0.08);
    },
    quest: function(t){
      hiss(t, 0.025, 0.4, 'bandpass', 1600, 1.4, 0.001);
      [392, 523.25, 659.25].forEach(function(f, i){ tone('square', f, null, t+0.04 + i*0.11, 0.13, 0.1); });
      [523.25, 659.25, 783.99].forEach(function(f){ tone('triangle', f, null, t+0.37, 0.9, 0.075, 0.03); });
      tone('square', 1046.5, null, t+0.37, 0.55, 0.05, 0.02);
      crackle(t+0.4, 0.5, 0.07);
    },
    discover: function(t){
      tone('sine', 320, 980, t, 0.22, 0.06, 0.02);                        // sweep in
      var ping = tone('sine', 1250, null, t+0.2, 0.55, 0.2, 0.002);
      var echo = ctx.createDelay(1), feedback = ctx.createGain(), wet = ctx.createGain();
      echo.delayTime.value = 0.19; feedback.gain.value = 0.38; wet.gain.value = 0.5;
      ping.connect(echo); echo.connect(feedback); feedback.connect(echo); echo.connect(wet);
      wet.gain.setValueAtTime(0.5, t+0.2);
      wet.gain.exponentialRampToValueAtTime(0.0001, t+1.4);
      wet.connect(output);
      tone('sine', 1875, null, t+0.2, 0.3, 0.05, 0.002);
    },
    sold: function(t){
      [[2350, 3520], [2780, 4150]].forEach(function(pair, i){           // two caps clinking
        var at = t + i*0.075;
        tone('triangle', pair[0], null, at, 0.09, 0.12, 0.001);
        tone('sine', pair[1], null, at, 0.07, 0.07, 0.001);
        hiss(at, 0.018, 0.15, 'highpass', 5000, 0.7, 0.001);
      });
      tone('triangle', 2100, null, t+0.2, 0.16, 0.06, 0.001);
    },
    error: function(t){
      tone('square', 110, null, t, 0.1, 0.16, 0.004);
      tone('square', 104, null, t+0.14, 0.13, 0.16, 0.004);
    },
    step: function(t){                                                   // a skill's - / +
      hiss(t, 0.02, 0.28, 'bandpass', vary(2100, 0.05), 1.4, 0.001);
      tone('square', vary(1250, 0.03), null, t, 0.018, 0.05, 0.001);
    },
    mapSelect: function(t){                                              // a place picked on the MAP
      hiss(t, 0.02, 0.25, 'bandpass', 1600, 1.2, 0.001);
      tone('square', 1480, null, t+0.01, 0.06, 0.08);
    },
    geiger: function(t){                                                 // rads: a Geiger counter's crackle
      for (var i=0; i<28; i++){
        var at = t + Math.pow(Math.random(), 1.7)*1.2;                  // dense first, thinning out
        hiss(at, 0.004, 0.45 + Math.random()*0.35, 'highpass', 2800, 0.8, 0.0005);
        tone('square', vary(3100, 0.1), null, at, 0.002, 0.035, 0.0005);
      }
    },
    perk: function(t){                                                   // a perk taken: a card stamped, a chord
      tone('sine', 180, 70, t, 0.12, 0.45, 0.002);
      hiss(t, 0.05, 0.35, 'lowpass', 900, 0.7, 0.001);
      [587.33, 739.99, 880].forEach(function(f, i){ tone('square', f, null, t+0.1+i*0.07, 0.12, 0.08); });
      [587.33, 880, 1174.66].forEach(function(f){ tone('triangle', f, null, t+0.34, 0.7, 0.06, 0.03); });
    },
    bobble: function(t){                                                 // a bobblehead found: a head on a spring
      var spring = tone('sine', 520, null, t, 0.9, 0.16, 0.004);
      var wobble = ctx.createOscillator(), depth = ctx.createGain();
      wobble.frequency.setValueAtTime(14, t);
      wobble.frequency.exponentialRampToValueAtTime(4, t+0.9);
      depth.gain.setValueAtTime(140, t);
      depth.gain.exponentialRampToValueAtTime(3, t+0.9);
      wobble.connect(depth); depth.connect(spring.frequency);
      wobble.start(t); wobble.stop(t+0.92);
      [784, 988, 1175].forEach(function(f, i){ tone('triangle', f, null, t+0.5+i*0.08, 0.3, 0.06); });
    },
    tape: function(t){                                                   // a holotape in the deck: clack, whir
      hiss(t, 0.02, 0.45, 'bandpass', 1300, 1.3, 0.001);
      tone('sine', 140, 70, t, 0.06, 0.3, 0.002);
      hiss(t+0.07, 0.02, 0.35, 'bandpass', 2100, 1.3, 0.001);
      tone('sawtooth', 90, 120, t+0.1, 0.35, 0.03, 0.05);
      hiss(t+0.1, 0.35, 0.05, 'bandpass', 700, 0.8, 0.05);
    },
    ping: function(t){                                                   // the scanner's sweep crossing a blip
      tone('sine', 1320, null, t, 0.16, 0.05, 0.002);
      tone('sine', 1980, null, t, 0.08, 0.018, 0.002);
    },
    key: function(t){                                                    // the RobCo boot typing a line
      hiss(t, 0.012, 0.16, 'bandpass', vary(2400, 0.08), 1.3, 0.001);
      tone('square', vary(900, 0.05), null, t, 0.01, 0.03, 0.001);
    },
    radaway: function(t){                                                // a RadAway: the rads drain away
      tone('sine', 1500, 280, t, 0.75, 0.07, 0.05);                     // falling whir
      hiss(t, 0.65, 0.07, 'bandpass', 1100, 0.6, 0.12);
      tone('triangle', 1046.5, null, t+0.72, 0.3, 0.09);                // clean chime
      tone('triangle', 1568, null, t+0.84, 0.5, 0.075);
    }
  };

  // ---------- the player's own clips (js/sfx-custom.js) ----------
  // A clip of the player's replaces the built-in sound of the same name. It
  // plays as recorded: straight to the speakers, not through the lo-fi chain.
  var CUSTOM_VOLUME = 0.9;
  var custom = {};              // sound name → AudioBuffer
  var customLoading = null;
  function decode(wav){
    return new Promise(function(resolve){
      if (!start()) { resolve(null); return; }
      try{
        // decodeAudioData takes the buffer over, so it gets a copy.
        var promise = ctx.decodeAudioData(wav.slice(0), resolve, function(){ resolve(null); });
        if (promise && promise.catch) promise.catch(function(){ resolve(null); });
      }catch(e){ resolve(null); }
    });
  }
  // The saved clips, decoded once the audio has started.
  function loadCustom(){
    if (customLoading || !ctx || !ST.sfxCustom) return customLoading;
    customLoading = ST.sfxCustom.readAll().then(function(records){
      return Promise.all(records.map(function(record){
        return decode(record.wav).then(function(buffer){ if (buffer) custom[record.slot] = buffer; });
      }));
    }).catch(function(){});
    return customLoading;
  }
  // Resolves true once the clip (a WAV ArrayBuffer) is in use; null removes it.
  function setCustom(name, wav){
    if (!wav){ delete custom[name]; return Promise.resolve(true); }
    return decode(wav).then(function(buffer){
      if (buffer) custom[name] = buffer;
      return !!buffer;
    });
  }
  function playBuffer(buffer, t){
    var src = ctx.createBufferSource();
    src.buffer = buffer;
    var gain = ctx.createGain();
    gain.gain.value = CUSTOM_VOLUME;
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start(t);
  }

  // A long clip of the player's (the level-up music) isn't started again
  // while it still plays: several level-ups in a row play it once, instead
  // of the same music on top of itself. name → when it ends (audio clock).
  var LONG_CLIP_S = 1.5;
  var playingUntil = {};

  // Plays a sound now (or after `delay` seconds). Skipped when sound is off,
  // before the first tap, or while the app is in the background.
  function play(name, delay){
    if (!soundOn || !unlocked || !ctx || !SOUNDS[name]) return;
    if (document.visibilityState==='hidden' || ctx.state==='closed') return;
    if (ctx.state==='suspended') ctx.resume().catch(function(){});
    var t = ctx.currentTime + 0.01 + (delay || 0);
    try{
      var clip = custom[name];
      if (!clip){ SOUNDS[name](t); return; }
      if (clip.duration>LONG_CLIP_S){
        if ((playingUntil[name]||0) > t) return;
        playingUntil[name] = t + clip.duration;
      }
      playBuffer(clip, t);
    }catch(e){}
  }
  // For the Custom sounds panel: plays even with sound off (it's a tap on a
  // play button). A sound name, or an AudioBuffer to try out.
  function preview(what){
    unlock();
    if (!ctx) return;
    var t = ctx.currentTime + 0.01;
    try{
      if (typeof what!=='string') playBuffer(what, t);
      else if (custom[what]) playBuffer(custom[what], t);
      else if (SOUNDS[what]) SOUNDS[what](t);
    }catch(e){}
  }

  // ---------- automatic sounds ----------
  // Any button's click, except the ones with a sound of their own: tabs
  // (render.switchTab plays tab) and check buttons (render.playCheck plays
  // complete).
  function onClickCapture(e){
    unlock();
    if (!booted){ booted = true; if (!powerScreen) play('boot'); }
    var target = e.target && e.target.closest ? e.target.closest('button, [role="button"]') : null;
    if (!target || target.disabled) return;
    if (target.closest('[data-tab]') || target.classList.contains('complete-btn') || target.id==='power-on') return;
    if (target.closest('[data-map="open"], [data-map="pick"]')) return;     // js/map.js plays mapSelect
    play(target.classList.contains('step-btn') ? 'step' : 'press');
  }
  function onScroll(){
    var y = window.scrollY || window.pageYOffset || 0;
    var distance = lastScrollY===null ? 0 : y - lastScrollY;
    lastScrollY = y;
    if (scrollTick(distance, Date.now())) play('tick');
  }
  function onInput(e){
    var el = e.target;
    if (!el || el.type!=='range') return;
    var bucket = sliderBucket(el.value, el.min, el.max);
    if (sliderBuckets.has(el) && sliderBuckets.get(el)!==bucket) play('tick');
    sliderBuckets.set(el, bucket);
  }
  function onVisibility(){
    if (!ctx) return;
    if (document.visibilityState==='hidden') ctx.suspend().catch(function(){});
    else if (unlocked) ctx.resume().catch(function(){});
  }

  // ---------- power-on screen ----------
  var screenEl = null;
  function showPowerScreen(){
    screenEl = document.createElement('div');
    screenEl.id = 'power-on';
    screenEl.className = 'power-on';
    screenEl.setAttribute('role', 'button');
    screenEl.setAttribute('tabindex', '0');
    screenEl.setAttribute('aria-label', 'Tap to power on');
    screenEl.innerHTML = '<span class="power-on-text">TAP TO POWER ON<span class="power-on-cursor">_</span></span>';
    screenEl.addEventListener('click', powerOn);
    screenEl.addEventListener('keydown', function(e){
      if (e.key==='Enter' || e.key===' '){ e.preventDefault(); powerOn(); }
    });
    document.body.appendChild(screenEl);
    screenEl.focus();
  }
  function powerOn(){
    if (!screenEl) return;
    unlock();
    booted = true;
    play('boot');
    screenEl.remove();
    screenEl = null;
    var frame = document.querySelector('.frame');
    if (!frame) return;
    frame.classList.add('crt-power-on');
    setTimeout(function(){ frame.classList.remove('crt-power-on'); }, POWER_ON_MS + 50);
    // Once the tube is lit: the RobCo boot, the first time today (js/boot.js).
    setTimeout(function(){ if (ST.boot) ST.boot.afterPowerOn(); }, POWER_ON_MS);
  }

  // ---------- the switches in Settings ----------
  function showChoices(){
    var s = document.getElementById('sound-btn');
    if (s){ s.textContent = 'Sound: '+(soundOn ? 'on' : 'off'); s.setAttribute('aria-pressed', String(soundOn)); }
    var p = document.getElementById('power-btn');
    if (p){ p.textContent = 'Power-on: '+(powerScreen ? 'on' : 'off'); p.setAttribute('aria-pressed', String(powerScreen)); }
  }
  function toggleSound(){
    soundOn = !soundOn;
    keepPref(SOUND_KEY, soundOn);
    showChoices();
    if (soundOn){ unlock(); play('press'); }
  }
  function togglePowerScreen(){
    powerScreen = !powerScreen;
    keepPref(POWER_KEY, powerScreen);
    showChoices();
  }

  function init(){
    soundOn = readPref(SOUND_KEY);
    powerScreen = readPref(POWER_KEY);
    showChoices();
    document.addEventListener('click', onClickCapture, true);
    document.addEventListener('keydown', unlock, true);
    window.addEventListener('scroll', onScroll, {passive:true});
    document.addEventListener('input', onInput, true);
    document.addEventListener('visibilitychange', onVisibility);
  }

  // The power-on screen goes up as soon as this script runs (the page is
  // parsed by then), before the app draws anything behind it.
  if (document.body && readPref(POWER_KEY)) showPowerScreen();

  ST.sfx = {
    init: init,
    play: play,
    toggleSound: toggleSound,
    togglePowerScreen: togglePowerScreen,
    preview: preview,
    decode: decode,
    setCustom: setCustom,
    hasCustom: function(name){ return !!custom[name]; },
    NAMES: Object.keys(SOUNDS),
    makeTicker: makeTicker,
    sliderBucket: sliderBucket
  };
})(window.StatusTerminal);
