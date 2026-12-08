// Stud Swap: the rules, and nothing of the page. In the browser it is the global StudSwap, in Node it is module.exports.
// A plate is a list of colors, row by row. A color is a number from 0: red, yellow, blue, green, purple.
// A valid plate has no color twice in any row or column. Every day is made from its number by a seeded dice.
(function (root) {
  'use strict';
  var DAYS = 30;
  var SIZES = [3, 4, 5];                                    // Easy, Medium, Hard: a plate of n by n studs in n colors
  var LEVELS = { 3: 'Easy', 4: 'Medium', 5: 'Hard' };
  var COLOURS = ['red', 'yellow', 'blue', 'green', 'purple'];
  var MARKS = ['triangle', 'star', 'ring', 'square', 'bar'];
  // Every sentence the page shows, kept here so the tests can count the words.
  var TEXT = {
    name: 'Stud Swap',
    goal: 'No color twice in any line.',
    steps: ['Tap two studs to swap them.', 'No color twice in any line.', 'Clear every cross with one swap.'],
    done: 'Now fix today\'s plate.',
    go: 'Play today',
    glued: 'Glued', same: 'Same color', practice: 'Try another',
    headlines: { 3: 'Snapped it!', 2: 'Nice build', 1: 'All fixed' },
    pick: 'Pick a size', again: 'Try another size', share: 'Share as a comment', shared: 'Shared', loginHint: 'Log in to keep your streak'
  };

  // A dice that rolls the same every time for the same seed: a number from 0 up to, not including, 1.
  function dice(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffled(list, roll) {
    var out = list.slice(), i, j, t;
    for (i = out.length - 1; i > 0; i--) { j = Math.floor(roll() * (i + 1)); t = out[i]; out[i] = out[j]; out[j] = t; }
    return out;
  }

  function sideOf(plate) { return Math.round(Math.sqrt(plate.length)); }

  // Which studs clash: a stud that shares its color with another in its row or in its column.
  function clashes(plate) {
    var n = sideOf(plate), out = [], i, j, r, c;
    for (i = 0; i < plate.length; i++) out.push(false);
    for (i = 0; i < plate.length; i++) {
      r = (i / n) | 0; c = i % n;
      for (j = i + 1; j < plate.length; j++) {
        if (plate[j] !== plate[i]) continue;
        if (((j / n) | 0) === r || j % n === c) { out[i] = true; out[j] = true; }
      }
    }
    return out;
  }
  function clashCount(plate) { return clashes(plate).filter(Boolean).length; }
  function solved(plate) { return clashCount(plate) === 0; }

  // Every valid plate of side n that agrees with fixed, a list holding a color where a stud is glued and -1 elsewhere.
  // With nothing fixed that is 576 plates at four by four and 161,280 at five by five. fn is given the same list each
  // time, so it must copy what it keeps. order, when given, is the order colors are tried in.
  function eachPlate(n, fixed, fn, order) {
    var rows = [], cols = [], plate = [], i, cells = n * n, stop = false;
    for (i = 0; i < n; i++) { rows.push(0); cols.push(0); }
    for (i = 0; i < cells; i++) plate.push(-1);
    if (fixed) for (i = 0; i < cells; i++) if (fixed[i] >= 0) {
      var bit = 1 << fixed[i], r = (i / n) | 0, c = i % n;
      if (rows[r] & bit || cols[c] & bit) return 0;         // the glued studs clash with each other: no plate at all
      rows[r] |= bit; cols[c] |= bit; plate[i] = fixed[i];
    }
    var count = 0;
    (function fill(at) {
      while (at < cells && fixed && fixed[at] >= 0) at++;
      if (at === cells) { count++; if (fn && fn(plate) === false) stop = true; return; }
      var r = (at / n) | 0, c = at % n, k, v, b;
      for (k = 0; k < n && !stop; k++) {
        v = order ? order[k] : k; b = 1 << v;
        if (rows[r] & b || cols[c] & b) continue;
        rows[r] |= b; cols[c] |= b; plate[at] = v;
        fill(at + 1);
        rows[r] &= ~b; cols[c] &= ~b;
      }
      plate[at] = -1;
    })(0);
    return count;
  }

  // The studs out of place, as a table: m[a * n + b] counts the studs of color a that stand where color b belongs.
  // Read as arrows from a to b, every color has as many arrows in as out, so the arrows split into loops. A loop of
  // k arrows is put right by k - 1 swaps, so the fewest swaps is the arrows less the most loops they split into.
  // mostLoops finds that most by trying every simple loop through the first arrow left, and remembers each table.
  function mostLoops(m, n, memo) {
    var key = m.join(''), first = -1, i;
    if (memo[key]) return memo[key];
    for (i = 0; i < m.length; i++) if (m[i]) { first = i; break; }
    if (first < 0) return (memo[key] = { n: 0, loop: null });
    var home = (first / n) | 0, best = { n: -1, loop: null };
    (function walk(at, seen, path) {
      for (var to = 0; to < n; to++) {
        var e = at * n + to;
        if (!m[e] || to === at) continue;
        if (to === home) {
          var loop = path.concat([e]), j, rest;
          for (j = 0; j < loop.length; j++) m[loop[j]]--;
          rest = mostLoops(m, n, memo);
          for (j = 0; j < loop.length; j++) m[loop[j]]++;
          if (rest.n + 1 > best.n) best = { n: rest.n + 1, loop: loop };
        } else if (!(seen & (1 << to))) walk(to, seen | (1 << to), path.concat([e]));
      }
    })(first % n, (1 << home) | (1 << (first % n)), [first]);
    return (memo[key] = best);
  }
  function arrows(from, to, n) {
    var m = [], i, out = 0;
    for (i = 0; i < n * n; i++) m.push(0);
    for (i = 0; i < from.length; i++) if (from[i] !== to[i]) { m[from[i] * n + to[i]]++; out++; }
    return { m: m, out: out };
  }
  // The fewest swaps that turn one plate into another that holds the same studs.
  function distance(from, to, memo) {
    var n = sideOf(from), a = arrows(from, to, n);
    return a.out - mostLoops(a.m, n, memo || {}).n;
  }

  // Par: the fewest swaps from this plate to any valid plate that agrees with the glued studs, found by trying every
  // one of them. It gives par, one nearest plate, how many valid plates there were and how many are that near.
  function solve(plate, glued) {
    var n = sideOf(plate), memo = {}, best = { par: Infinity, plate: null, plates: 0, ties: 0 };
    var fixed = plate.map(function (c, i) { return glued && glued[i] ? c : -1; });
    best.plates = eachPlate(n, fixed, function (p) {
      var a = arrows(plate, p, n), d;
      if (Math.ceil(a.out / 2) > best.par) return;          // one swap puts two studs right at the most
      d = a.out - mostLoops(a.m, n, memo).n;
      if (d < best.par) { best.par = d; best.plate = p.slice(); best.ties = 1; } else if (d === best.par) best.ties++;
    });
    return best;
  }
  // One shortest list of swaps, as pairs of cells, that turns a plate into another holding the same studs.
  function swapsTo(from, to) {
    var n = sideOf(from), now = from.slice(), m = arrows(now, to, n).m, memo = {}, out = [];
    function cellOf(e) {
      var a = (e / n) | 0, b = e % n, i;
      for (i = 0; i < now.length; i++) if (now[i] === a && to[i] === b) return i;
      return -1;
    }
    for (;;) {
      var got = mostLoops(m, n, memo), j, t;
      if (!got.loop) break;
      var cells = got.loop.map(cellOf);
      for (j = 0; j < got.loop.length; j++) m[got.loop[j]]--;
      for (j = cells.length - 1; j >= 1; j--) {
        t = now[cells[0]]; now[cells[0]] = now[cells[j]]; now[cells[j]] = t;
        out.push([cells[0], cells[j]]);
      }
    }
    return out;
  }

  // A move. refuse says in a few words why two studs may not be swapped, or '' when they may.
  function refuse(plate, glued, a, b) {
    if (glued[a] || glued[b]) return TEXT.glued;
    if (a !== b && plate[a] === plate[b]) return TEXT.same;
    return '';
  }
  function swap(plate, a, b) { var out = plate.slice(); out[a] = plate[b]; out[b] = plate[a]; return out; }

  // The habit a planner has to beat: always make the swap that leaves the fewest clashing studs, the first such swap
  // when several tie. It gives the swaps that habit takes to finish the plate, or 99 when it goes round in circles.
  function greedy(plate, glued) {
    var now = plate.slice(), taken = 0, a, b, best, next, c;
    while (!solved(now)) {
      if (taken >= 12) return 99;
      best = null;
      for (a = 0; a < now.length; a++) for (b = a + 1; b < now.length; b++) {
        if (refuse(now, glued, a, b)) continue;
        next = swap(now, a, b); c = clashCount(next);
        if (!best || c < best.c) best = { c: c, plate: next };
      }
      now = best.plate; taken++;
    }
    return taken;
  }

  function range(n) { var out = [], i; for (i = 0; i < n; i++) out.push(i); return out; }
  // A valid plate picked by the dice: each cell tries the colors in an order of its own.
  function randomPlate(n, roll) {
    var plate = [], rows = [], cols = [], i;
    for (i = 0; i < n; i++) { rows.push(0); cols.push(0); }
    (function fill(at) {
      if (at === n * n) return true;
      var r = (at / n) | 0, c = at % n, order = shuffled(range(n), roll), k, b;
      for (k = 0; k < n; k++) {
        b = 1 << order[k];
        if (rows[r] & b || cols[c] & b) continue;
        rows[r] |= b; cols[c] |= b; plate[at] = order[k];
        if (fill(at + 1)) return true;
        rows[r] &= ~b; cols[c] &= ~b;
      }
      return false;
    })(0);
    return plate;
  }

  // ---- the day ----
  // A valid plate is picked, some studs are glued, and the rest are scrambled by as many swaps as the par wanted.
  // The plate is kept only if its true par, found by solve, is the par wanted and it passes fair.
  // Each size has its own par range, since a plate of nine studs cannot ask for as many swaps as one of twenty-five.
  var WANT = { 3: [2, 2, 3, 3], 4: [3, 4, 4, 5], 5: [4, 5, 5, 6] }, GLUE = { 3: [1, 1, 2], 4: [2, 3, 4], 5: [4, 5, 6] }, made = {};
  function wrap(day) { return ((Math.round(day) - 1) % DAYS + DAYS) % DAYS + 1; }
  // A plate worth a day: enough clashing studs to see the trouble, and not so many that the crosses say nothing.
  // A higher par cannot help but clash more, so the most allowed grows with the par wanted.
  function fair(plate, want) {
    var crossed = clashCount(plate), n = sideOf(plate);
    return crossed >= 4 && crossed <= Math.min(Math.round(plate.length * 0.7), 2 * want + (n === 5 ? 4 : 2));
  }
  function make(day, n) {
    day = wrap(day); n = SIZES.indexOf(n) < 0 ? 4 : n;
    var key = n + ':' + day;
    if (made[key]) return made[key];
    var roll = dice(day * 7919 + 104729 + n * 1299709), want = WANT[n][Math.floor(roll() * 4)], floor = WANT[n][0], tries = 0, i;
    for (;;) {
      if (++tries % 400 === 0 && want > floor) want--;          // a par that will not come is let down one step
      var goal = randomPlate(n, roll), order = shuffled(range(n * n), roll), glueN = GLUE[n][Math.floor(roll() * 3)];
      var glued = [], free = order.slice(glueN), plate = goal.slice(), done = 0, guard = 0, a, b;
      for (i = 0; i < n * n; i++) glued.push(false);
      for (i = 0; i < glueN; i++) glued[order[i]] = true;
      while (done < want && guard++ < 200) {
        a = free[Math.floor(roll() * free.length)]; b = free[Math.floor(roll() * free.length)];
        // more often than not the two share a line, which breaks two lines and not four
        if (roll() < 0.6 && ((a / n) | 0) !== ((b / n) | 0) && a % n !== b % n) continue;
        if (plate[a] === plate[b]) continue;
        plate = swap(plate, a, b); done++;
      }
      if (done < want || !fair(plate, want)) continue;
      var found = solve(plate, glued);
      if (found.par !== want) continue;
      return (made[key] = { day: day, n: n, plate: plate, glued: glued, par: found.par, goal: found.plate,
        moves: swapsTo(plate, found.plate), plates: found.plates, ties: found.ties, tries: tries });
    }
  }

  // ---- the practice plate of the tutorial: three by three, two swaps from done, nothing glued ----
  //   blue   yellow blue          red    yellow blue
  //   yellow red    red     to    yellow blue   red
  //   blue   yellow red           blue   red    yellow
  // The watched swap is the last two studs of the bottom row. The player's own is the first stud and the middle one.
  function practice() {
    return { n: 3, plate: [2, 1, 2, 1, 0, 0, 2, 1, 0], glued: [false, false, false, false, false, false, false, false, false],
      par: 2, moves: [[7, 8], [0, 4]] };
  }

  // ---- the score ----
  // Three pips at par, two for one or two swaps over, one for more.
  function mark(swaps, par) { return swaps <= par ? 3 : swaps <= par + 2 ? 2 : 1; }
  // The line the share button posts: no plate in it, so it spoils nothing. It names the size.
  function line(day, swaps, par, n) {
    var m = mark(swaps, par);
    return 'Stud Swap #' + day + ' (' + LEVELS[n] + ' ' + n + 'x' + n + '): ' + swaps + (swaps === 1 ? ' swap' : ' swaps') + ', par ' + par + ' ' + '●●●'.slice(0, m) + '○○○'.slice(0, 3 - m);
  }

  var api = { DAYS: DAYS, SIZES: SIZES, LEVELS: LEVELS, COLOURS: COLOURS, MARKS: MARKS, TEXT: TEXT, dice: dice, wrap: wrap, clashes: clashes, clashCount: clashCount,
    solved: solved, eachPlate: eachPlate, distance: distance, solve: solve, swapsTo: swapsTo, refuse: refuse, swap: swap, greedy: greedy,
    make: make, practice: practice, mark: mark, line: line };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.StudSwap = api;
})(typeof window !== 'undefined' ? window : this);
