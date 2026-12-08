// node test.js
// Proves the month: every day is made the same way each time, can be finished, is scored, and differs from the day
// before. Par is checked two ways that share no code with logic.js: against every valid plate, and by trying every
// run of swaps one shorter than par.
'use strict';
var fs = require('fs'), vm = require('vm'), path = require('path');
// The repo is "type": "module", so the plain script is run in a context of its own, as a browser would run it.
function load() {
  var ctx = { module: { exports: {} } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../public/game/logic.js'), 'utf8'), ctx);
  return ctx.module.exports;
}
var L = load();
var checks = 0, fails = [];
function ok(cond, what) { checks++; if (!cond && fails.length < 12) fails.push(what); }
function words(s) { return String(s).split(/\s+/).filter(function (w) { return /[A-Za-z0-9]/.test(w); }).length; }

// ---- this file's own tools, written apart from logic.js ----
// Every valid plate, built a row at a time from every order of the colors.
function orders(n) {
  var out = [];
  (function go(row, left) {
    if (!left.length) { out.push(row); return; }
    left.forEach(function (c, i) { go(row.concat([c]), left.slice(0, i).concat(left.slice(i + 1))); });
  })([], Array.from({ length: n }, function (_, i) { return i; }));
  return out;
}
function allPlates(n) {
  var rows = orders(n), out = [];
  (function go(plate, used) {
    if (plate.length === n * n) { out.push(plate); return; }
    rows.forEach(function (row) {
      for (var c = 0; c < n; c++) if (used[c] & (1 << row[c])) return;
      go(plate.concat(row), used.map(function (u, c) { return u | (1 << row[c]); }));
    });
  })([], Array.from({ length: n }, function () { return 0; }));
  return out;
}
// Slow and plain: a stud clashes when the same color stands elsewhere in its row or its column.
function clashSlow(plate) {
  var n = Math.sqrt(plate.length);
  return plate.map(function (c, i) {
    return plate.some(function (d, j) { return j !== i && d === c && (Math.floor(j / n) === Math.floor(i / n) || j % n === i % n); });
  });
}
function validSlow(plate) { return clashSlow(plate).every(function (x) { return !x; }); }
function freePairs(plate, glued) {
  var out = [], a, b;
  for (a = 0; a < plate.length; a++) for (b = a + 1; b < plate.length; b++) if (!glued[a] && !glued[b]) out.push([a, b]);
  return out;
}
// Can start be turned into target in left swaps or fewer? Every swap of two free studs of different colors is
// tried. The only thing taken on trust is that one swap moves two studs, so it puts two right at the most.
function reachable(start, target, glued, left) {
  var now = start.slice(), pairs = freePairs(start, glued), seen = new Map(), wrong = 0, i;
  for (i = 0; i < now.length; i++) if (now[i] !== target[i]) wrong++;
  return (function go(left) {
    if (wrong === 0) return true;
    if (wrong > 2 * left) return false;
    var key = now.join(''), k, a, b, t, was;
    if (seen.has(key) && seen.get(key) >= left) return false;
    seen.set(key, left);
    for (k = 0; k < pairs.length; k++) {
      a = pairs[k][0]; b = pairs[k][1];
      if (now[a] === now[b]) continue;
      was = wrong;
      wrong += (now[b] !== target[a]) - (now[a] !== target[a]) + (now[a] !== target[b]) - (now[b] !== target[b]);
      t = now[a]; now[a] = now[b]; now[b] = t;
      if (go(left - 1)) return true;
      t = now[a]; now[a] = now[b]; now[b] = t;
      wrong = was;
    }
    return false;
  })(left);
}
// Every plate that can be reached in depth swaps or fewer, with no plate in mind: is any of them valid?
function anyValidWithin(start, glued, depth) {
  var pairs = freePairs(start, glued), seen = new Set([start.join('')]), edge = [start], d, found = validSlow(start);
  for (d = 0; d < depth && !found; d++) {
    var next = [];
    edge.forEach(function (p) {
      pairs.forEach(function (ab) {
        if (p[ab[0]] === p[ab[1]]) return;
        var q = p.slice(); q[ab[0]] = p[ab[1]]; q[ab[1]] = p[ab[0]];
        var key = q.join('');
        if (seen.has(key)) return;
        seen.add(key); next.push(q);
        if (validSlow(q)) found = true;
      });
    });
    edge = next;
  }
  return found;
}
// Is there a run of exactly left swaps to target in which no swap leaves more crosses than it found? Every swap of a
// shortest run brings the target one swap nearer, so distance from logic.js trims the search. The crosses are counted
// with this file's own slow rule.
function calmRun(start, target, glued, left, memo) {
  var pairs = freePairs(start, glued);
  function crosses(p) { return clashSlow(p).filter(Boolean).length; }
  return (function go(p, left, had) {
    if (!left) return true;
    return pairs.some(function (ab) {
      if (p[ab[0]] === p[ab[1]]) return false;
      var q = p.slice(), c;
      q[ab[0]] = p[ab[1]]; q[ab[1]] = p[ab[0]];
      if (L.distance(q, target, memo) !== left - 1) return false;
      c = crosses(q);
      return c <= had && go(q, left - 1, c);
    });
  })(start, left, crosses(start));
}
// The true fewest swaps between two small plates, by spreading out from one over every arrangement of its studs.
function spread(from) {
  var dist = new Map([[from.join(''), 0]]), edge = [from], d = 0;
  while (edge.length) {
    var next = []; d++;
    edge.forEach(function (p) {
      for (var a = 0; a < p.length; a++) for (var b = a + 1; b < p.length; b++) {
        if (p[a] === p[b]) continue;
        var q = p.slice(); q[a] = p[b]; q[b] = p[a];
        var key = q.join('');
        if (!dist.has(key)) { dist.set(key, d); next.push(q); }
      }
    });
    edge = next;
  }
  return dist;
}

var ALL = { 3: allPlates(3), 4: allPlates(4), 5: allPlates(5) };

// ---- the tools agree with logic.js on small ground ----
ok(ALL[3].length === 12 && ALL[4].length === 576 && ALL[5].length === 161280, 'the valid plates are not 12, 576 and 161,280');
ok(L.eachPlate(4) === 576 && L.eachPlate(5) === 161280, 'logic.js does not find 576 and 161,280 valid plates');
ok(ALL[4].every(validSlow) && ALL[5].slice(0, 2000).every(validSlow), 'a plate in the list is not valid');
// Every arrangement of a three by three plate, against the true fewest swaps to three of the valid plates.
[0, 5, 11].forEach(function (t) {
  var memo = {}, bad = 0;
  spread(ALL[3][t]).forEach(function (d, key) { if (L.distance(key.split('').map(Number), ALL[3][t], memo) !== d) bad++; });
  ok(bad === 0, 'distance is wrong on ' + bad + ' three by three plates');
  checks += 1679;
});

// ---- the words ----
var T = L.TEXT;
ok(words(T.goal) <= 8, 'the goal line is over eight words');
ok(T.steps.length === 3 && T.steps.every(function (s) { return words(s) <= 8; }), 'a tutorial sentence is over eight words');
ok(T.steps.reduce(function (n, s) { return n + words(s); }, 0) <= 24, 'the tutorial is over 24 words');
ok(words(T.done) <= 8, 'the last tutorial sentence is over eight words');
[T.glued, T.same, T.practice].forEach(function (s) { ok(words(s) <= 5 && s.length <= 12, 'a refusal is too long: ' + s); });

// ---- the practice plate ----
var P = L.practice(), afterWatch = L.swap(P.plate, P.moves[0][0], P.moves[0][1]), afterBoth = L.swap(afterWatch, P.moves[1][0], P.moves[1][1]);
ok(L.solve(P.plate, P.glued).par === 2 && P.par === 2, 'the practice plate is not two swaps from done');
ok(L.clashCount(afterWatch) < L.clashCount(P.plate), 'the watched swap clears no cross');
ok(L.clashes(afterWatch)[P.moves[1][0]] && P.moves[1][1] === 4, 'the hand does not rest on a clashing stud, or its partner is not the middle one');
ok(validSlow(afterBoth), 'the practice plate is not done after its two swaps');
ok(!L.refuse(P.plate, P.glued, P.moves[0][0], P.moves[0][1]) && !L.refuse(afterWatch, P.glued, P.moves[1][0], P.moves[1][1]), 'a practice swap is refused');
// The last sentence of the tutorial promises one swap that clears every cross: there is one, and only one.
var enders = freePairs(afterWatch, P.glued).filter(function (m) { return validSlow(L.swap(afterWatch, m[0], m[1])); });
ok(enders.length === 1 && enders[0][0] === 0 && enders[0][1] === 4, 'the practice plate is not ended by one swap alone, the first stud and the middle one');
ok(clashSlow(afterWatch).filter(Boolean).length < clashSlow(P.plate).filter(Boolean).length, 'the watched swap clears no cross');

// ---- the thirty days ----
var RANGE = { 3: [2, 3], 4: [3, 5], 5: [4, 6] }, GLUED = { 3: [1, 2], 4: [2, 4], 5: [4, 6] };
var greedyOver = 0, greedyPar = 0, firstPairPar = 0, plays = 0, parsBySize = { 3: {}, 4: {}, 5: {} };
[3, 4, 5].forEach(function (n) {
var seenPlates = {}, before = null;
for (var day = 1; day <= L.DAYS; day++) {
  var p = L.make(day, n), tag = n + 'x' + n + ' day ' + day + ': ', i;
  // made the same way every time, from the day and the size alone
  ok(JSON.stringify(load().make(day, n)) === JSON.stringify(p), tag + 'the plate is not the same when made again');
  // size, colors and glue
  ok(p.n === n && p.plate.length === n * n, tag + 'the size is wrong');
  for (i = 0; i < n; i++) ok(p.plate.filter(function (c) { return c === i; }).length === n, tag + 'color ' + i + ' is not on ' + n + ' studs');
  ok(p.plate.every(function (c) { return c >= 0 && c < n; }), tag + 'a color outside the day\'s set');
  var gluedN = p.glued.filter(Boolean).length;
  ok(gluedN >= GLUED[n][0] && gluedN <= GLUED[n][1] && p.glued.length === n * n, tag + gluedN + ' glued studs');
  // the crosses: exactly the clashing studs, at the start and after every swap of the stored answer
  var now = p.plate, sameAll = JSON.stringify(L.clashes(now)) === JSON.stringify(clashSlow(now));
  ok(!validSlow(now) && !L.solved(now), tag + 'the plate arrives done');
  // par: scored, in range, and reached by the stored answer without moving a glued stud
  ok(p.par >= RANGE[n][0] && p.par <= RANGE[n][1], tag + 'par is ' + p.par);
  ok(p.moves.length === p.par, tag + 'the stored answer is not par swaps long');
  p.moves.forEach(function (m) {
    ok(L.refuse(now, p.glued, m[0], m[1]) === '', tag + 'the stored answer makes a swap that is refused');
    now = L.swap(now, m[0], m[1]);
    sameAll = sameAll && JSON.stringify(L.clashes(now)) === JSON.stringify(clashSlow(now));
  });
  ok(sameAll, tag + 'a cross is not exactly on a clashing stud');
  ok(validSlow(now) && L.solved(now), tag + 'the stored answer does not finish the plate');
  ok(p.glued.every(function (g, c) { return !g || now[c] === p.plate[c]; }), tag + 'a glued stud moved');
  // par against every valid plate: the nearest one that agrees with the glued studs is par swaps away
  var agree = ALL[n].filter(function (t) { return p.glued.every(function (g, c) { return !g || t[c] === p.plate[c]; }); });
  var memo = {}, nearest = Infinity;
  agree.forEach(function (t) { nearest = Math.min(nearest, L.distance(p.plate, t, memo)); });
  ok(agree.length === p.plates && agree.length > 0, tag + 'the count of plates that agree with the glue is wrong');
  ok(nearest === p.par, tag + 'par is ' + p.par + ' but the nearest valid plate is ' + nearest + ' swaps away');
  // no shorter answer: no run of par - 1 swaps reaches any valid plate that agrees with the glue
  var shorter = agree.some(function (t) {
    var wrong = t.filter(function (c, k) { return c !== p.plate[k]; }).length;
    return wrong <= 2 * (p.par - 1) && reachable(p.plate, t, p.glued, p.par - 1);
  });
  ok(!shorter, tag + 'a run of ' + (p.par - 1) + ' swaps finishes the plate');
  // and with no plate in mind: nothing within three swaps (or par - 1, if that is less) is valid
  ok(!anyValidWithin(p.plate, p.glued, Math.min(3, p.par - 1)), tag + 'a valid plate lies within ' + Math.min(3, p.par - 1) + ' swaps');
  // making par never asks for a swap that adds crosses: some run of par swaps clears or holds the crosses at every step.
  // Many runs at par do add one on the way, which is why the page never answers such a swap as a wrong move.
  ok(agree.some(function (t) { return L.distance(p.plate, t, memo) === p.par && calmRun(p.plate, t, p.glued, p.par, memo); }),
    tag + 'every run at par has a swap that adds crosses');
  // different from the day before, and from every other day
  var key = p.plate.join('') + '|' + p.glued.map(Number).join('');
  ok(key !== before, tag + 'the same plate as the day before');
  ok(!seenPlates[key], tag + 'the same plate as day ' + seenPlates[key]);
  seenPlates[key] = day; before = key; parsBySize[n][p.par] = (parsBySize[n][p.par] || 0) + 1;
  // the score and the line to share, which names the size
  ok(L.mark(p.par, p.par) === 3 && L.mark(p.par + 1, p.par) === 2 && L.mark(p.par + 2, p.par) === 2 && L.mark(p.par + 3, p.par) === 1, tag + 'the mark is wrong');
  var copy = L.line(day, p.par + 1, p.par, n);
  ok(copy.indexOf('#' + day + ' (' + L.LEVELS[n] + ' ' + n + 'x' + n + '):') > 0 && copy.indexOf('par ' + p.par) > 0 && copy.indexOf('●●○') > 0, tag + 'the shared line is wrong: ' + copy);
  // habits: the swap that clears most, and the first two clashing studs
  var g = L.greedy(p.plate, p.glued);
  ok(g >= p.par, tag + 'a habit beat par');
  plays++;
  if (g > p.par) greedyOver++; else greedyPar++;
  var cl = L.clashes(p.plate), firstTwo = cl.map(function (c, k) { return c && !p.glued[k] ? k : -1; }).filter(function (k) { return k >= 0; });
  if (!L.refuse(p.plate, p.glued, firstTwo[0], firstTwo[1]) && L.solve(L.swap(p.plate, firstTwo[0], firstTwo[1]), p.glued).par === p.par - 1) firstPairPar++;
}
ok(JSON.stringify(L.make(31, n)) === JSON.stringify(L.make(1, n)), n + 'x' + n + ': day 31 is not day 1 again');
ok(Object.keys(parsBySize[n]).length >= 2, n + 'x' + n + ': the month has only one par');
});
ok(plays === 90, 'not 30 days at each of three sizes');
// No one habit is the best play every day: taking the swap that clears most misses par on a good share of days,
// and swapping the first two clashing studs is a wasted swap on most.
ok(greedyOver >= 20 && greedyPar >= 5, 'the greedy habit misses par on ' + greedyOver + ' plates and makes it on ' + greedyPar);
ok(firstPairPar <= 45, 'swapping the first two clashing studs is a good start on ' + firstPairPar + ' plates');

console.log(fails.length ? 'FAIL: ' + fails.join('; ') : 'PASS: ' + checks + ' checks, ' + L.DAYS + ' days at 3 sizes (greedy misses par on ' + greedyOver + ' of ' + plays + ')');
process.exit(fails.length ? 1 : 0);
