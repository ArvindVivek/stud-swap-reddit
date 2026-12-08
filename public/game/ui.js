/* Stud Swap: the page. It draws the plate, takes the taps, and runs the size choice, the tutorial and the end screen.
   The rules are in logic.js and the drawings in art.js. The daily shell (src/client/game/game.ts) hands in window.StudHost
   and is told about stats through window.StudUI. With no host the game plays from local state. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var L = window.StudSwap, A = window.StudArt, T = L.TEXT, SLUG = 'stud-swap';
  var frame = Core.mount($('frame')), board = $('board');
  var TAPS = ['tap1', 'tap2'];
  var INK = ['#FF5859', '#FFCC2F', '#1695ED', '#56C46D', '#9B6BF2'], PALE = ['#FF9C9D', '#FFEA98', '#6BC2FF', '#97E5A7', '#C9ADFF'];
  // Today's plate. practice is the tutorial's own plate while it is open, and the page draws whichever is in play.
  // els is the studs in view, in the order of the plate. winning runs from the swap that fixed the plate to the result,
  // and lock is the time until which every control is deaf after that. res holds today's finished sizes, and stats what the
  // server said about each: undefined while it is awaited, null when it could not be had.
  var S = { day: Core.opts.day || 1, pz: null, n: 4, plate: [], glued: [], par: 0, swaps: 0, sel: -1, run: 0, over: false,
    view: 'start', practice: null, tutor: null, winning: false, lock: 0, els: [], shareOff: null, sealOff: null, res: {}, stats: {}, last: 0 };
  function game() { return S.practice || S; }
  function now() { return window.performance.now(); }
  function host() { return window.StudHost || {}; }

  Core.sound.load(window.SOUNDS);
  // The brick pictures are asked for at once, so that the win never waits for one.
  var RAIN = A.rain.map(function (src) { var im = new Image(); im.src = src; return im; });
  var KEPT = A.tower.map(function (b) { return b.src; }).map(function (src) { var im = new Image(); im.src = src; return im; });

  // ---- what is kept: today's finished sizes, with the plate as it was left ----
  function loadToday() {
    var t = Core.store.get('today', null);
    var ok = t && t.day === S.day && t.res && typeof t.res === 'object';
    S.res = ok ? t.res : {};
    S.last = ok && S.res[t.last] ? t.last : 0;
  }
  // The board in play, kept after every move (today only) so a reload resumes it with the same swaps.
  function savePlay() { Core.store.set('play', { day: S.day, n: S.n, plate: S.plate.join(''), swaps: S.swaps }); }
  function keptPlay() {
    var k = Core.store.get('play', null), n = k && k.n, ok = k && k.day === S.day && L.SIZES.indexOf(n) >= 0 && !S.res[n] &&
      typeof k.plate === 'string' && k.plate.length === n * n && typeof k.swaps === 'number' && k.swaps >= 0;
    return ok && k.plate.split('').every(function (c) { return +c >= 0 && +c < n; }) ? k : null;
  }
  // last is the size finished most recently: a reload reopens on its end screen.
  function saveToday() { Core.store.set('today', { day: S.day, res: S.res, last: S.n }); }

  // ---- drawing the plate ----
  function drawPlate() {
    var g = game(), html = '', i;
    for (i = 0; i < g.plate.length; i++) {
      html += '<button type="button" class="stud c' + g.plate[i] + (g.glued[i] ? ' glued' : '') + '">' + A.stud(g.plate[i], g.glued[i]) + '</button>';
    }
    board.className = 'plate';
    board.setAttribute('data-n', g.n);
    board.innerHTML = html;
    S.els = Array.prototype.slice.call(board.children);
    refresh();
  }
  // The crosses, the lifted stud and what each stud is called, from the plate as it stands.
  function refresh() {
    var g = game(), bad = L.clashes(g.plate), n = g.n;
    S.els.forEach(function (el, i) {
      var c = g.plate[i];
      el.classList.toggle('clash', bad[i]);
      el.classList.toggle('up', g.sel === i);
      el.setAttribute('data-i', i);
      el.setAttribute('aria-label', 'Row ' + (Math.floor(i / n) + 1) + ', column ' + (i % n + 1) + ': ' + L.COLOURS[c] + ' ' + L.MARKS[c] +
        (g.glued[i] ? ', glued' : '') + (bad[i] ? ', clashes' : '') + (g.sel === i ? ', lifted' : ''));
    });
  }
  function setMeter() { var g = game(); $('swaps').textContent = g.swaps; $('par').textContent = g.par; }
  function drawKeys() {
    var off = Core.sound.muted;
    $('sound').innerHTML = off ? A.soundOff : A.soundOn;
    $('sound').setAttribute('aria-label', off ? 'Sound is off' : 'Sound is on');
  }

  // ---- the start screen: three bricks, each showing today's plate of its size ----
  // A small picture of a plate, with nothing to tap. kind is 'pick' on a size brick and left out on the box.
  function mini(plate, glued, n, kind) {
    return '<div class="plate mini' + (kind ? ' ' + kind : '') + '" data-n="' + n + '">' + plate.map(function (c, i) {
      return '<span class="stud c' + c + (glued[i] ? ' glued' : '') + '">' + A.stud(c, glued[i]) + '</span>';
    }).join('') + '</div>';
  }
  function pips(m) {
    var out = '', k;
    for (k = 1; k <= 3; k++) out += '<i class="pip' + (k <= m ? ' on' : '') + '"></i>';
    return '<span class="pips" aria-hidden="true">' + out + '</span>';
  }
  function drawPick() {
    $('sizes').innerHTML = L.SIZES.map(function (n) {
      var p = L.make(S.day, n), r = S.res[n];
      return '<button type="button" class="brick ' + (n === 4 ? 'sun' : 'pale') + ' size" data-size="' + n + '" style="--studs: 3" aria-label="' + L.LEVELS[n] + ', ' + n + ' by ' + n +
        (r ? ', done, ' + r.mark + ' of 3' : '') + '">' + mini(p.plate, p.glued, n, 'pick') +
        '<span class="lvl">' + L.LEVELS[n] + '</span><span class="dim">' + n + 'x' + n + '</span>' + (r ? pips(r.mark) : '<span class="pips none"></span>') + '</button>';
    }).join('');
  }

  // ---- the end screen: the box, and the line from the server ----
  // The line is "{players} played today · you did better than {beatPct}% · streak {n}". It is one sentence that may wrap.
  function count(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function statsLine(st, loggedIn) {
    var parts = [];
    if (st.players <= 1) parts.push('You are the first to finish today');
    else {
      parts.push(count(Number(st.players) || 0) + ' played today');
      if (st.beatPct !== null && st.beatPct !== undefined) parts.push('you did better than ' + (Number(st.beatPct) || 0) + '%');
    }
    if (loggedIn) parts.push('streak ' + count(Number(st.streak) || 0));
    return parts.join(' · ');
  }
  function drawStats() {
    var el = $('stats'), st = S.stats[S.n], h = host(), logged = !!h.loggedIn, html = '';
    el.classList.toggle('wait', st === undefined);
    if (st) html += '<p class="line">' + statsLine(st, logged) + '</p>';
    else if (st === null) html += '<p class="line">Your result is saved on this device.</p>';
    if (!logged && st !== undefined) html += '<button type="button" class="login" id="login">' + T.loginHint + '</button>';
    el.innerHTML = html;
  }
  // What the shell tells the page: the stats for a size, or null when the server could not be reached.
  window.StudUI = {
    stats: function (variant, st) {
      S.stats[variant] = st || null;
      if (S.view === 'result' && String(S.n) === String(variant)) drawStats();
    }
  };
  function fetchStats(n) {
    var h = host();
    if (S.stats[n] !== undefined) return;
    if (!h.fetchStats) { S.stats[n] = null; return; }
    S.stats[n] = undefined;
    h.fetchStats(String(n)).then(function (st) { window.StudUI.stats(n, st); }, function () { window.StudUI.stats(n, null); });
  }
  function drawResult(quiet) {
    var lively = !quiet && !Core.still, atPar = S.swaps <= S.par, wait = 700;
    $('headline').textContent = T.headlines[L.mark(S.swaps, S.par)];
    $('unit').textContent = S.swaps === 1 ? 'swap' : 'swaps';
    $('seal').innerHTML = '<span>Par</span><b>' + S.par + '</b>';
    $('boxart').innerHTML = mini(S.plate, S.glued, S.n);
    $('score').textContent = quiet ? S.swaps : 0;
    if (!quiet) Core.fx.countUp($('score'), S.swaps, 600);
    drawStats();
    settle();
    $('result').classList.toggle('fresh', lively);
    $('share').textContent = host().commented ? T.shared : T.share; $('share').disabled = !!host().commented;
    if (!lively) return;
    // The payoff: the seal is stamped on the box with a click, and a day at par throws loose yellow studs off the seal.
    $('seal').style.setProperty('--d', wait + 'ms');
    Core.sound.play('place', { vol: 0.5, delay: wait + 200, semi: 5 });
    S.sealOff = Core.after(wait + 200, function () {
      S.sealOff = null;
      if (S.view !== 'result' || S.tutor || !atPar) return;
      Core.fx.burst($('seal'), { count: 12, colors: [INK[1], INK[1], PALE[1]], shapes: ['circle', 'circle', 'ring'], size: [6, 12], speed: [150, 300],
        gravity: 520, drag: 0.97, life: [380, 620], line: 3 });
    });
  }
  // Calls off what a fresh result still has to do, when the result is left or drawn again.
  function settle() {
    if (S.sealOff) { S.sealOff(); S.sealOff = null; Core.sound.stop('place'); }
  }

  // ---- which screen is in view ----
  function show(view) {
    var play = view === 'play', start = view === 'start';
    S.view = view;
    $('goal').hidden = !(play || start); board.hidden = !play; $('meter').hidden = !play;
    $('pick').hidden = !start;
    $('result').hidden = view !== 'result';
    $('foot').hidden = view !== 'result';
    $('day').textContent = '#' + S.day;
    $('tower').hidden = true;
    if (play) { drawPlate(); setMeter(); }
    if (start) drawPick();
  }
  // Takes down whatever is still moving or still to sound.
  function calm() {
    Core.fx.clear(); hush(); settle();
    ['place', 'right', 'wrong', 'clatter', 'win'].forEach(function (n) { Core.sound.stop(n); });
    board.classList.remove('won'); $('meter').classList.remove('gone');
    if (S.shareOff) { S.shareOff(); S.shareOff = null; }
  }
  // A size is picked. One that is already done shows its result again and is never played twice.
  function startSize(n) {
    var p = L.make(S.day, n), r = S.res[n];
    calm();
    S.n = n; S.pz = p; S.glued = p.glued; S.par = p.par; S.sel = -1; S.run = 0; S.winning = false;
    if (r) {
      S.plate = String(r.plate).split('').map(Number); S.swaps = r.swaps; S.over = true;
      // The shell replays a kept finish with its stats (StudUI.stats). Only if none arrives is the server asked.
      if (!(n in S.stats)) window.setTimeout(function () { if (S.stats[n] === undefined && S.view === 'result' && S.n === n) { delete S.stats[n]; fetchStats(n); } }, 2500);
      drawResult(true); show('result');
      return;
    }
    S.plate = p.plate.slice(); S.swaps = 0; S.over = false;
    show('play');
    Core.reportDay(S.day);
  }

  // A part-played board comes back as it was left: same size, same plate, same swaps.
  function resume(k) {
    var p = L.make(S.day, k.n);
    calm();
    S.n = k.n; S.pz = p; S.glued = p.glued; S.par = p.par; S.sel = -1; S.run = 0; S.winning = false;
    S.plate = k.plate.split('').map(Number); S.swaps = k.swaps; S.over = false;
    show('play');
    Core.reportDay(S.day);
  }

  // ---- small answers ----
  function tapSound() { Core.sound.play(TAPS, { vol: 0.35 }); }
  function hush() { Array.prototype.forEach.call(frame.querySelectorAll('.fx-float'), function (el) { el.remove(); }); }
  // A word about a stud comes to rest on that stud: it rises from low in its box.
  function tag(at, text, cls) {
    var b = Core.box(at);
    return Core.fx.float({ x: b.x, y: b.y + b.h * 0.62, w: b.w, h: 1 }, text, cls, { rise: 20, ms: 900 });
  }
  // Loose studs in the colors of the two that landed: the burst of a right move.
  function studs(el, c) {
    Core.fx.burst(el, { count: 5, colors: [INK[c], INK[c], PALE[c]], shapes: ['circle', 'circle', 'ring'], size: [6, 12], speed: [120, 260],
      gravity: 520, drag: 0.97, life: [340, 560], line: 3 });
  }

  // ---- a tap on a stud ----
  // A move that is turned away: the stud shakes, two dull knocks sound, and a word on it says why. It costs nothing.
  function turnAway(el, why) {
    Core.fx.shake(el, 5, 360);
    Core.sound.stop('wrong');
    Core.sound.play('wrong', { vol: 0.5, rate: 0.7 }); Core.sound.play('wrong', { vol: 0.4, rate: 0.6, delay: 90 });
    hush();
    tag(el, why, 'why');
  }
  function tapStud(el) {
    var g = game(), i = S.els.indexOf(el), a = g.sel, why;
    if (i < 0 || g.over) return;
    if (g.glued[i]) { turnAway(el, T.glued); return; }
    if (a < 0 || a === i) {                         // lift it, or put it back
      g.sel = a === i ? -1 : i;
      refresh(); tapSound(); Core.fx.pop(el, { scale: 0.9, ms: 170 });
      return;
    }
    why = L.refuse(g.plate, g.glued, a, i);
    // On the practice plate the only swap taken is the one that finishes it, so it cannot be spoilt.
    if (!why && g === S.practice && !L.solved(L.swap(g.plate, a, i))) why = T.practice;
    if (why) {
      turnAway(el, why);
      if (why === T.practice) Core.after(420, function () {           // the two studs to swap give a small hop
        if (S.practice === g && !g.over) g.moves[1].forEach(function (k) { Core.fx.pop(S.els[k], { scale: 1.16, ms: 340 }); });
      });
      return;
    }
    tapSound();
    doSwap(a, i);
  }
  // The end of a size: it is kept, reported, and its stats are awaited.
  function finish() {
    var m = L.mark(S.swaps, S.par);
    S.res[S.n] = { swaps: S.swaps, mark: m, plate: S.plate.join('') };
    saveToday();
    S.stats[S.n] = undefined;
    Core.store.set('play', null);
    Core.report('done', { score: Math.min(S.swaps, 99), mark: m, variant: String(S.n), share: L.line(S.day, S.swaps, S.par, S.n) });
    // With no shell to answer, the end screen must not wait for one.
    if (!window.StudHost) S.stats[S.n] = null;
  }
  // Two studs change places. The plate and the count change at once, so a tap made while they fly is answered on the
  // plate as it now is. The crosses and the meter step on when the studs land.
  function doSwap(a, b) {
    var g = game(), ea = S.els[a], eb = S.els[b], ca = g.plate[a], cb = g.plate[b], was = L.clashes(g.plate), before = L.clashCount(g.plate), cleared, done, fresh;
    g.plate = L.swap(g.plate, a, b); g.swaps++; g.sel = -1;
    cleared = before - L.clashCount(g.plate); done = L.solved(g.plate);
    fresh = L.clashes(g.plate).map(function (bad, i) { return bad && !was[i]; });      // the places that take a cross they did not have
    if (done) {
      g.over = true;
      if (g === S) { S.winning = true; finish(); }
    } else if (g === S) savePlay();
    hush();
    function change() {                             // the same two nodes, moved in the grid and never rebuilt
      var hold = document.createComment('');
      board.replaceChild(hold, ea); board.replaceChild(ea, eb); board.replaceChild(eb, hold);
      S.els[a] = eb; S.els[b] = ea;
      [ea, eb].forEach(function (el) { el.classList.remove('up', 'clash'); el.classList.add('fly'); });
    }
    function land() {
      ea.classList.remove('fly'); eb.classList.remove('fly');
      if (game() !== g) return;                     // the plate was taken down while they flew
      refresh(); setMeter();
      Core.sound.play('place', { vol: 0.5, vary: 0.05 });
      Core.fx.pop(ea, { scale: 0.86, ms: 190 }); Core.fx.pop(eb, { scale: 0.86, ms: 190 }); Core.fx.pop($('swaps'), { scale: 1.3, ms: 220 });
      if (cleared > 0) {                            // a right move: the snap climbs with the run, loose studs fly, and a count floats off
        Core.sound.climb('right', g.run++, { vol: 0.7, delay: 50 });
        studs(ea, ca); studs(eb, cb);
        tag(ea, cleared + ' fixed', 'good');
      } else g.run = 0;
      // A cross that was not there before pops in once, so what the swap set clashing is seen. The swap is a counted move
      // and may well be on the way to par, so it is never answered as a refusal: no shake and no knock.
      S.els.forEach(function (el, i) { if (fresh[i] && el.classList.contains('clash')) Core.fx.pop(el.querySelector('.x'), { scale: 1.7, ms: 300 }); });
      if (done && g === S) win(); else if (done) g.done = true;
    }
    if (Core.still) { change(); land(); return; }
    Core.fx.move([ea, eb], change, { ms: 240 }).then(land);
  }

  // ---- the win: the studs hop in a wave, bricks rain down the frame, and a small wall drops in at the foot ----
  function win() {
    var n = S.n, t0 = 420, gap = 170;
    Core.sound.play('clatter', { vol: 0.9 }); Core.sound.play('win', { vol: 0.9, delay: 300 });
    S.els.forEach(function (el, i) { el.style.setProperty('--d', (Math.floor(i / n) + i % n) * 55 + 'ms'); });
    board.classList.add('won');
    $('meter').classList.add('gone');
    Core.fx.confetti({ shapes: ['image'], images: RAIN, count: 60, size: [22, 38], speed: [40, 150], gravity: 300, spin: 3, sway: 3, swing: 30,
      life: [1800, 2500], stagger: 14 });
    $('tower').innerHTML = A.tower.map(function (b, k) {
      return '<img alt="" src="' + b.src + '" style="left:' + b.left * 24 + 'px;bottom:' + b.course * 21 + 'px;width:' + b.wide * 24 + 'px;--d:' + (t0 + k * gap) + 'ms">';
    }).join('');
    $('tower').hidden = false;
    // each brick's click is laid out up front, a step higher every time, and called off if the wall is skipped
    A.tower.forEach(function (b, k) { Core.sound.play('place', { vol: 0.5, delay: t0 + k * gap + 250, semi: k }); });
    Core.fx.hold(2600, endWin);
  }
  function endWin() {
    Core.fx.clear(); Core.sound.stop('place');
    board.classList.remove('won'); $('meter').classList.remove('gone');
    S.winning = false;
    S.lock = now() + 400;                           // the tap that skipped the win lands on nothing
    drawResult(false);
    show('result');
  }

  // ---- the buttons under the result ----
  function tapAgain() {
    tapSound(); Core.fx.pop($('again'), { scale: 0.95, ms: 160 });
    settle(); calm(); show('start');
  }
  var SHARED = { ok: 'Shared', already: 'Shared', error: 'Try again' };
  function shareLine() {
    var text = L.line(S.day, S.swaps, S.par, S.n), h = host(), btn = $('share'), n = S.n;
    tapSound(); Core.fx.pop(btn, { scale: 0.95, ms: 160 });
    function said(label, stay) {
      if (S.view !== 'result' || S.n !== n) return;
      btn.textContent = label; btn.disabled = !stay;
      if (S.shareOff) S.shareOff();
      if (stay) S.shareOff = Core.after(1800, function () { S.shareOff = null; btn.textContent = T.share; });
    }
    if (!h.share) {                                 // no shell to post it: the line goes to the clipboard instead
      Core.copy(text).then(function (ok) { said(ok ? 'Copied' : 'Try again', true); });
      return;
    }
    btn.disabled = true; btn.textContent = 'Sharing';
    h.share(text).then(function (outcome) {
      if (outcome === 'login' && h.login) { h.login(); said(T.share, true); return; }
      if (outcome === 'ok' || outcome === 'already') h.commented = true;
      said(SHARED[outcome] || 'Try again', outcome === 'error');
    }, function () { said('Try again', true); });
  }

  // ---- the tutorial: a plate of three by three, two swaps from done. Watch one swap, lift a stud, then finish alone ----
  function openTutorial() {
    var saved = S.view, timers = [], g = L.practice(), first = g.moves[0], last = g.moves[1];
    calm();
    g.plate = g.plate.slice(); g.swaps = 0; g.sel = -1; g.run = 0; g.over = false; g.done = false;
    S.practice = g;
    frame.classList.add('practice');
    show('play');
    // The watched step rings the two studs to be swapped, so both stay bright. The pointer starts on the first.
    var watch = { at: function () { return [S.els[first[0]], S.els[first[1]]]; }, say: T.steps[0], wait: 'watch', lead: 1500, ms: 1900, handAt: [0.22, 0.6],
      enter: function () { if (!Core.still) timers.push(Core.after(600, lift)); }, play: watched };
    function stopHand() { timers.forEach(function (stop) { stop(); }); timers = []; }
    // The pointer lifts the first stud by itself, as a tap would, then moves across to the second and presses it.
    function lift() {
      var hand = frame.querySelector('.tut-hand');
      if (S.practice !== g || g.swaps || g.sel >= 0) return;
      if (hand) Core.fx.pop(hand, { scale: 0.82, ms: 240 });
      tapStud(S.els[first[0]]);
      watch.handAt = [0.78, 0.6];
    }
    // Whatever is not yet done is done at once, so a player who taps on never waits.
    function watched() {
      stopHand();
      watch.handAt = [0.78, 0.6];
      if (g.swaps) return;
      g.sel = first[0];
      doSwap(first[0], first[1]);
    }
    S.tutor = Core.tutorial({
      steps: [
        watch,
        { at: function () { return S.els[last[0]]; }, say: T.steps[1] },
        { at: '#board', say: T.steps[2], hand: false, pad: 4, done: function () { return g.done; } }
      ],
      doneSay: T.done, go: T.go, hand: A.hand, tip: [12, 4], allow: '#sound',
      onStep: function (i) { if (i > 0) Core.sound.play('step', { vol: 0.35 }); },
      onDone: function () {
        stopHand(); calm();
        S.tutor = null; S.practice = null;
        frame.classList.remove('practice');
        Core.tutorialSeen(SLUG);
        if (saved === 'result') drawResult(true);               // help: the screen comes back as it was left
        show(saved);
      }
    });
  }

  // ---- taps: one listener. Nothing answers until the lock has run out ----
  frame.addEventListener('click', function (ev) {
    var b = ev.target.closest('button');
    if (!b || now() < S.lock) return;
    if (b.classList.contains('stud')) tapStud(b);
    else if (b.classList.contains('size')) { if (S.view === 'start' && !S.tutor) { tapSound(); startSize(parseInt(b.getAttribute('data-size'), 10)); } }
    else if (b.id === 'again') tapAgain();
    else if (b.id === 'share') shareLine();
    else if (b.id === 'login') { if (host().login) host().login(); }
    else if (b.id === 'sound') { Core.sound.toggle(); drawKeys(); tapSound(); }
    else if (b.id === 'help' && !S.tutor && !S.winning) { tapSound(); openTutorial(); }
  });

  // ---- how the page opens: once the faces and the sounds are in ----
  drawKeys();
  loadToday();
  Core.ready.then(function () {
    if (Core.wantsTutorial(SLUG)) { openTutorial(); return; }
    var kept = keptPlay();
    if (kept) resume(kept); else if (S.last) startSize(S.last); else show('start');
  });
})();
