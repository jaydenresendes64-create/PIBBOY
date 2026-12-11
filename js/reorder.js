/*
 * The main quests' order in QUESTS: each card's grip (render.js
 * mainQuestHtml, `.grip-btn[data-reorder="main"]`) drags it up or down,
 * with a finger or a mouse; with the keyboard, the arrow keys move it one
 * place. Where it lands is saved through ST.moveMain (state.js), which keeps
 * the pinned ones first: a quest moves only among the pinned ones, or only
 * among the others (ST.mainSpan).
 *
 * While a card is dragged it follows the finger (a transform only), the
 * others make room for it, a tick sounds at each new place, and the page
 * scrolls when the finger is near the window's top or bottom edge. Nothing
 * changes in the state until the finger lifts.
 */
(function(){
  'use strict';
  var ST = window.StatusTerminal = window.StatusTerminal || {};

  var EDGE = 72;              // px from the window's top or bottom where the page scrolls
  var SPEED = 14;             // px a frame at the very edge
  var drag = null;            // the drag under way (onDown)
  var moved = function(){};   // called with the quest's id once it moved (events.js)
  var idle = [];              // what waits for the drag to end (whenIdle)
  var MOVED = 8;              // px the finger must travel before it is a drag, not a tap

  function clamp(v, min, max){ return Math.max(min, Math.min(max, v)); }
  function scrollTop(){ return window.scrollY || window.pageYOffset || 0; }

  // Where a dragged card lands: `centres` are the cards' middles as they
  // were (page px), `from` its own index, `top` and `bottom` its edges now.
  // It takes a card's place once its top edge goes above that card's middle
  // (or its bottom edge below it), and stays in its part of the list, [lo, hi].
  function slot(centres, from, top, bottom, lo, hi){
    var to = from, i;
    for (i = lo; i < from; i++) if (top < centres[i]){ to = i; break; }
    for (i = hi; i > from; i--) if (bottom > centres[i]){ to = i; break; }
    return clamp(to, lo, hi);
  }

  function cardsOf(list){
    return Array.prototype.filter.call(list.children, function(c){ return c.classList.contains('main-quest-card'); });
  }

  function onDown(e){
    var grip = e.target && e.target.closest ? e.target.closest('[data-reorder="main"]') : null;
    if (!grip || drag) return;
    if (e.pointerType==='mouse' && e.button!==0) return;
    var card = grip.closest('.main-quest-card'), list = card && card.parentNode;
    var id = grip.getAttribute('data-id'), span = ST.mainSpan ? ST.mainSpan(id) : null;
    if (!card || !list || !span) return;
    var cards = cardsOf(list), from = cards.indexOf(card);
    // The cards are drawn in the state's order (render.js renderQuests).
    if (from===-1 || cards.length!==ST.app.state.quests.mains.length) return;
    e.preventDefault();
    try { grip.setPointerCapture(e.pointerId); } catch (err) {}
    var top = scrollTop();
    var boxes = cards.map(function(c){ var r = c.getBoundingClientRect(); return {top:r.top+top, bottom:r.bottom+top}; });
    var gap = cards.length>1 ? (from+1<cards.length ? boxes[from+1].top-boxes[from].bottom : boxes[from].top-boxes[from-1].bottom) : 0;
    drag = {
      id:id, grip:grip, card:card, cards:cards, from:from, to:from, lo:span[0], hi:span[1],
      pointerId:e.pointerId, startY:e.clientY+top, clientY:e.clientY, boxes:boxes,
      centres:boxes.map(function(b){ return (b.top+b.bottom)/2; }),
      step:boxes[from].bottom-boxes[from].top+Math.max(0, gap), raf:0, travelled:0
    };
    card.classList.add('dragging');
    document.body.classList.add('reordering');
    cards.forEach(function(c, i){ if (i!==from) c.classList.add('making-room'); });
    if (window.requestAnimationFrame) drag.raf = window.requestAnimationFrame(edgeScroll);
  }

  function onMove(e){
    if (!drag || e.pointerId!==drag.pointerId) return;
    e.preventDefault();
    drag.travelled = Math.max(drag.travelled, Math.abs(e.clientY+scrollTop()-drag.startY));
    drag.clientY = e.clientY;
    follow();
  }

  // The card under the finger, within its part of the list; the others
  // moved aside to show where it would land.
  function follow(){
    if (!drag.card.isConnected){ stop(); return; }       // the list was drawn again meanwhile
    var b = drag.boxes, d = drag;
    var dy = clamp(d.clientY+scrollTop()-d.startY, b[d.lo].top-b[d.from].top, b[d.hi].bottom-b[d.from].bottom);
    d.card.style.transform = 'translateY('+dy+'px)';
    var to = slot(d.centres, d.from, b[d.from].top+dy, b[d.from].bottom+dy, d.lo, d.hi);
    if (to===d.to) return;
    d.to = to;
    d.cards.forEach(function(c, i){
      var s = i===d.from ? null : (d.from<i && i<=d.to) ? -d.step : (d.to<=i && i<d.from) ? d.step : 0;
      if (s!==null) c.style.transform = s ? 'translateY('+s+'px)' : '';
    });
    if (ST.sfx) ST.sfx.play('tick');
  }

  // Near the window's top or bottom edge the page scrolls, faster closer to it.
  function edgeScroll(){
    if (!drag) return;
    var y = drag.clientY, h = window.innerHeight || 0, v = 0;
    if (y < EDGE) v = -SPEED*(1-Math.max(0, y)/EDGE);
    else if (y > h-EDGE) v = SPEED*(1-Math.max(0, h-y)/EDGE);
    // Only once the finger has really moved (a tap near the edge scrolls
    // nothing), and not past the end of the card's part of the list.
    var b = drag.boxes, dy = drag.clientY+scrollTop()-drag.startY;
    if ((v>0 && dy>=b[drag.hi].bottom-b[drag.from].bottom) || (v<0 && dy<=b[drag.lo].top-b[drag.from].top)) v = 0;
    if (v && drag.travelled>=MOVED){
      var before = scrollTop();
      window.scrollBy(0, v);
      if (scrollTop()!==before) follow();
    }
    if (drag) drag.raf = window.requestAnimationFrame(edgeScroll);
  }

  // Ends the drag: everything back in place (the list is drawn again when
  // it moved). Returns the drag that was under way.
  function stop(){
    var d = drag;
    drag = null;
    if (!d) return null;
    if (d.raf && window.cancelAnimationFrame) window.cancelAnimationFrame(d.raf);
    try { d.grip.releasePointerCapture(d.pointerId); } catch (err) {}
    d.cards.forEach(function(c){ c.style.transform = ''; c.classList.remove('dragging', 'making-room'); });
    document.body.classList.remove('reordering');
    var waiting = idle;
    idle = [];
    waiting.forEach(function(fn){ fn(); });
    return d;
  }
  // Runs `fn` now, or once the drag under way ends (a redraw of QUESTS
  // waits: events.js afterCheck).
  function whenIdle(fn){ if (drag) idle.push(fn); else fn(); }

  function onUp(e){
    if (!drag || e.pointerId!==drag.pointerId) return;
    var d = stop();
    if (!d.card.isConnected) return;                    // the list was drawn again meanwhile: not that list
    if (d.travelled<MOVED){ if (ST.render) ST.render.showNotice('Hold the grip and drag it up or down'); return; }
    if (d.to!==d.from && ST.moveMain(d.id, d.to)) moved(d.id);
  }
  function onCancel(e){
    if (drag && e.pointerId===drag.pointerId) stop();
  }

  // The arrow keys on a grip: one place up or down.
  function onKey(e){
    var grip = e.target && e.target.closest ? e.target.closest('[data-reorder="main"]') : null;
    if (!grip || drag || (e.key!=='ArrowUp' && e.key!=='ArrowDown')) return;
    e.preventDefault();
    var id = grip.getAttribute('data-id'), at = -1;
    ST.app.state.quests.mains.forEach(function(m, i){ if (m.id===id) at = i; });
    if (at!==-1 && ST.moveMain(id, at+(e.key==='ArrowUp' ? -1 : 1))) moved(id);
  }

  function init(onMoved){
    if (typeof onMoved==='function') moved = onMoved;
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('pointermove', onMove, {passive:false});
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onCancel);
    // The grip taken off the page (the list drawn again): the drag ends.
    document.addEventListener('lostpointercapture', onCancel);
    document.addEventListener('keydown', onKey);
  }

  ST.reorder = { init: init, slot: slot, whenIdle: whenIdle, dragging: function(){ return !!drag; } };
})();
