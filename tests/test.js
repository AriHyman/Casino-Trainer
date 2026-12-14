/* Run with: node tests/test.js  (add --sim for Monte Carlo checks) */
const assert = require('assert');
const BJ = require('../js/blackjack-logic.js');
const C = require('../js/craps-logic.js');

let passed = 0;
function t(name, fn) {
  try { fn(); passed++; } catch (e) { console.error('FAIL', name, '\n ', e.message); process.exitCode = 1; }
}
const c = (r) => ({ rank: r, suit: '♠' });
const hand = (...rs) => rs.map(c);
const play = (cards, up, opts) => BJ.basicStrategy(cards, up, opts).action;

// ---------- Blackjack basics ----------
t('hand values', () => {
  assert.deepStrictEqual(BJ.handValue(hand('A', '6')), { total: 17, soft: true });
  assert.deepStrictEqual(BJ.handValue(hand('A', '6', '10')), { total: 17, soft: false });
  assert.deepStrictEqual(BJ.handValue(hand('A', 'A', '9')), { total: 21, soft: true });
  assert.strictEqual(BJ.isBlackjack(hand('A', 'K')), true);
});
t('hi-lo tags', () => {
  assert.strictEqual(['2', '3', '4', '5', '6'].every((r) => BJ.hiLo(r) === 1), true);
  assert.strictEqual(['7', '8', '9'].every((r) => BJ.hiLo(r) === 0), true);
  assert.strictEqual(['10', 'J', 'Q', 'K', 'A'].every((r) => BJ.hiLo(r) === -1), true);
  const s = new BJ.Shoe(1, 1);
  let rc = 0;
  while (s.cards.length) rc += BJ.hiLo(s.draw().rank);
  assert.strictEqual(rc, 0);
});
t('true count', () => {
  assert.strictEqual(BJ.trueCount(6, 3), 2);
  assert.strictEqual(BJ.trueCount(-4, 2), -2);
});

// ---------- Basic strategy: S17, surrender ----------
const S17 = { h17: false, surrender: true };
const H17 = { h17: true, surrender: true };
t('hard totals S17', () => {
  assert.strictEqual(play(hand('10', '6'), '10', S17), 'R');
  assert.strictEqual(play(hand('10', '6'), '9', S17), 'R');
  assert.strictEqual(play(hand('10', '6'), '7', S17), 'H');
  assert.strictEqual(play(hand('10', '5'), '10', S17), 'R');
  assert.strictEqual(play(hand('10', '5'), '9', S17), 'H');
  assert.strictEqual(play(hand('10', '2'), '2', S17), 'H');
  assert.strictEqual(play(hand('10', '2'), '4', S17), 'S');
  assert.strictEqual(play(hand('10', '3'), '2', S17), 'S');
  assert.strictEqual(play(hand('6', '5'), 'A', S17), 'H');
  assert.strictEqual(play(hand('6', '5'), '10', S17), 'D');
  assert.strictEqual(play(hand('6', '4'), '10', S17), 'H');
  assert.strictEqual(play(hand('5', '4'), '2', S17), 'H');
  assert.strictEqual(play(hand('5', '4'), '3', S17), 'D');
  assert.strictEqual(play(hand('10', '7'), 'A', S17), 'S');
  assert.strictEqual(play(hand('5', '3'), '6', S17), 'H');
  assert.strictEqual(play(hand('6', '4', '3'), '5', S17), 'S'); // 13 three cards
  assert.strictEqual(play(hand('5', '3', '3'), '6', S17), 'H'); // 11, can't double after 2 cards
});
t('hard totals H17 differences', () => {
  assert.strictEqual(play(hand('6', '5'), 'A', H17), 'D');
  assert.strictEqual(play(hand('10', '5'), 'A', H17), 'R');
  assert.strictEqual(play(hand('10', '7'), 'A', H17), 'R');
  assert.strictEqual(play(hand('10', '7'), 'A', { h17: true, surrender: false }), 'S');
  assert.strictEqual(play(hand('8', '8'), 'A', H17), 'R');
  assert.strictEqual(play(hand('8', '8'), 'A', { h17: true, surrender: false }), 'P');
});
t('no surrender fallbacks', () => {
  const ns = { h17: false, surrender: false };
  assert.strictEqual(play(hand('10', '6'), '10', ns), 'H');
  assert.strictEqual(play(hand('10', '5'), '10', ns), 'H');
  assert.strictEqual(play(hand('10', '6'), '10', Object.assign({}, S17, { canSurrender: false })), 'H');
});
t('soft totals', () => {
  assert.strictEqual(play(hand('A', '7'), '2', S17), 'S');
  assert.strictEqual(play(hand('A', '7'), '2', H17), 'D');
  assert.strictEqual(play(hand('A', '7'), '3', S17), 'D');
  assert.strictEqual(play(hand('A', '7'), '7', S17), 'S');
  assert.strictEqual(play(hand('A', '7'), '9', S17), 'H');
  assert.strictEqual(play(hand('A', '7'), 'A', S17), 'H');
  assert.strictEqual(play(hand('A', '7'), '5', S17), 'D');
  assert.strictEqual(play(hand('A', '4', '3'), '5', S17), 'S'); // soft 18, 3 cards: Ds -> stand
  assert.strictEqual(play(hand('A', '8'), '6', S17), 'S');
  assert.strictEqual(play(hand('A', '8'), '6', H17), 'D');
  assert.strictEqual(play(hand('A', '6'), '2', S17), 'H');
  assert.strictEqual(play(hand('A', '6'), '3', S17), 'D');
  assert.strictEqual(play(hand('A', '2'), '4', S17), 'H');
  assert.strictEqual(play(hand('A', '2'), '5', S17), 'D');
  assert.strictEqual(play(hand('A', '4'), '4', S17), 'D');
  assert.strictEqual(play(hand('A', '9'), '6', H17), 'S');
});
t('pairs', () => {
  assert.strictEqual(play(hand('A', 'A'), 'A', S17), 'P');
  assert.strictEqual(play(hand('8', '8'), '10', S17), 'P');
  assert.strictEqual(play(hand('10', 'K'), '6', S17), 'S');
  assert.strictEqual(play(hand('9', '9'), '7', S17), 'S');
  assert.strictEqual(play(hand('9', '9'), '8', S17), 'P');
  assert.strictEqual(play(hand('9', '9'), 'A', S17), 'S');
  assert.strictEqual(play(hand('5', '5'), '9', S17), 'D');
  assert.strictEqual(play(hand('5', '5'), '10', S17), 'H');
  assert.strictEqual(play(hand('4', '4'), '5', S17), 'P');
  assert.strictEqual(play(hand('4', '4'), '4', S17), 'H');
  assert.strictEqual(play(hand('2', '2'), '7', S17), 'P');
  assert.strictEqual(play(hand('2', '2'), '8', S17), 'H');
  assert.strictEqual(play(hand('6', '6'), '2', S17), 'P');
  assert.strictEqual(play(hand('6', '6'), '7', S17), 'H');
  assert.strictEqual(play(hand('7', '7'), '7', S17), 'P');
  assert.strictEqual(play(hand('7', '7'), '10', S17), 'H');
});

// ---------- Deviations ----------
const rec = (cards, up, tc, opts) => BJ.recommend(cards, up, Object.assign({}, S17, opts || {}), tc, true).action;
t('illustrious 18 / fab 4', () => {
  assert.strictEqual(rec(hand('10', '2'), '3', 2), 'S');
  assert.strictEqual(rec(hand('10', '2'), '3', 1.9), 'H');
  assert.strictEqual(rec(hand('10', '2'), '4', -0.5), 'H');
  assert.strictEqual(rec(hand('10', '2'), '4', 0), 'S');
  assert.strictEqual(rec(hand('10', 'Q'), '6', 4), 'P');
  assert.strictEqual(rec(hand('10', 'Q'), '6', 3), 'S');
  assert.strictEqual(rec(hand('10', 'Q'), '5', 5), 'P');
  assert.strictEqual(rec(hand('6', '4'), '10', 4), 'D');
  assert.strictEqual(rec(hand('6', '5'), 'A', 1), 'D');
  assert.strictEqual(rec(hand('6', '5'), 'A', 0), 'H');
  assert.strictEqual(rec(hand('5', '4'), '2', 1), 'D');
  assert.strictEqual(rec(hand('5', '4'), '7', 3), 'D');
  assert.strictEqual(rec(hand('10', '3'), '2', -1.5), 'H');
  assert.strictEqual(rec(hand('10', '4'), '10', 3), 'R');
  assert.strictEqual(rec(hand('10', '5'), '10', -1), 'H');
  assert.strictEqual(rec(hand('10', '5'), '9', 2), 'R');
  assert.strictEqual(rec(hand('10', '6'), '10', 0, { surrender: false }), 'S');
  assert.strictEqual(rec(hand('10', '6'), '10', -1, { surrender: false }), 'H');
  assert.strictEqual(rec(hand('10', '6'), '9', 5, { surrender: false }), 'S');
  assert.strictEqual(rec(hand('8', '8'), '10', 6), 'P'); // pairs left alone
  assert.strictEqual(BJ.shouldInsure(3), true);
  assert.strictEqual(BJ.shouldInsure(2.9), false);
});

// ---------- Craps ----------
function st(bets, point) {
  const s = C.newState(1000);
  Object.assign(s.bets, bets);
  s.point = point === undefined ? null : point;
  return s;
}
t('come-out naturals and craps', () => {
  let s = st({ pass: 10, dontPass: 10 });
  let r = C.resolveRoll(s, [3, 4]);
  assert.strictEqual(r.net, 0);
  assert.strictEqual(s.bets.pass, 10);
  assert.strictEqual(s.bets.dontPass, 0);
  assert.strictEqual(s.bankroll, 1010);
  s = st({ pass: 10, dontPass: 10 });
  r = C.resolveRoll(s, [6, 6]);
  assert.strictEqual(r.net, -10);
  assert.strictEqual(s.bets.dontPass, 10);
  s = st({ dontPass: 10 });
  r = C.resolveRoll(s, [1, 2]);
  assert.strictEqual(r.net, 10);
  s = st({ pass: 10 });
  C.resolveRoll(s, [2, 4]);
  assert.strictEqual(s.point, 6);
});
t('point made with odds', () => {
  const s = st({ pass: 10, passOdds: 50 }, 6);
  const r = C.resolveRoll(s, [2, 4]);
  assert.strictEqual(r.net, 70);
  assert.strictEqual(s.bankroll, 1000 + 10 + 60 + 50);
  assert.strictEqual(s.point, null);
});
t('seven out with lay odds', () => {
  const s = st({ dontPass: 10, dontOdds: 30 }, 4);
  const r = C.resolveRoll(s, [3, 4]);
  assert.strictEqual(r.net, 25);
});
t('place, hardways, field', () => {
  let s = st({ place6: 12, place5: 10, hard8: 5, field: 10 }, 9);
  let r = C.resolveRoll(s, [4, 4]);
  assert.strictEqual(r.net, 45 - 10); // hard 8 wins 45, field loses 10
  assert.strictEqual(s.bets.hard8, 5);
  s = st({ place6: 12, place5: 10, hard8: 5 }, 9);
  r = C.resolveRoll(s, [3, 3]);
  assert.strictEqual(r.net, 14);
  s = st({ place6: 12, hard8: 5 }, 9);
  r = C.resolveRoll(s, [5, 2]);
  assert.strictEqual(r.net, -17);
  s = st({ place6: 12, hard8: 5 }, null);
  r = C.resolveRoll(s, [5, 2]);
  assert.strictEqual(r.net, 0); // off on come-out
  s = st({ field: 10 });
  assert.strictEqual(C.resolveRoll(s, [6, 6]).net, 30);
  s = st({ field: 10 });
  assert.strictEqual(C.resolveRoll(s, [1, 1]).net, 20);
});
t('come bets', () => {
  const s = st({ come: 10 }, 5);
  C.resolveRoll(s, [4, 4]);
  assert.deepStrictEqual(s.comePoints[8], { bet: 10, odds: 0 });
  s.comePoints[8].odds = 25;
  s.bankroll -= 25;
  const r = C.resolveRoll(s, [5, 3]);
  assert.strictEqual(r.net, 40);
  assert.strictEqual(s.comePoints[8], undefined);
  const s2 = st({}, null);
  s2.comePoints[6] = { bet: 10, odds: 20 };
  const r2 = C.resolveRoll(s2, [3, 4]);
  assert.strictEqual(r2.net, -10); // odds off on come-out, returned
});

console.log(passed + ' test groups passed');

// ---------- Optional Monte Carlo ----------
if (process.argv.includes('--sim')) {
  // Blackjack: basic strategy over a 6-deck S17 DAS LS 3:2 game. Expect about -0.3% to -0.5%.
  const rules = { h17: false, surrender: true };
  const shoe = new BJ.Shoe(6, 0.75);
  const N = Number(process.argv[process.argv.indexOf('--sim') + 1]) || 400000;
  let won = 0;
  for (let i = 0; i < N; i++) {
    if (shoe.needsShuffle) shoe.reset();
    const p = [shoe.draw(), shoe.draw()];
    const d = [shoe.draw(), shoe.draw()];
    if (BJ.isBlackjack(d)) { won += BJ.isBlackjack(p) ? 0 : -1; continue; }
    if (BJ.isBlackjack(p)) { won += 1.5; continue; }
    const hands = [{ cards: p, bet: 1, done: false, sur: false }];
    for (let h = 0; h < hands.length; h++) {
      const H = hands[h];
      for (;;) {
        if (BJ.handValue(H.cards).total >= 21 || H.done) break;
        const a = BJ.basicStrategy(H.cards, d[0].rank, Object.assign({}, rules, {
          canSplit: hands.length < 4 && !H.aces, canSurrender: hands.length === 1, canDouble: !H.aces,
        })).action;
        if (a === 'S') break;
        if (a === 'R') { H.sur = true; break; }
        if (a === 'H') { H.cards.push(shoe.draw()); continue; }
        if (a === 'D') { H.bet = 2; H.cards.push(shoe.draw()); break; }
        if (a === 'P') {
          const aces = H.cards[0].rank === 'A';
          const nh = { cards: [H.cards.pop(), shoe.draw()], bet: 1, aces, done: aces };
          H.cards.push(shoe.draw());
          H.aces = aces; H.done = aces;
          hands.push(nh);
        }
      }
    }
    const live = hands.some((H) => !H.sur && BJ.handValue(H.cards).total <= 21);
    if (live) while (BJ.handValue(d).total < 17) d.push(shoe.draw());
    const dv = BJ.handValue(d).total;
    for (const H of hands) {
      const pv = BJ.handValue(H.cards).total;
      if (H.sur) won -= 0.5;
      else if (pv > 21) won -= H.bet;
      else if (dv > 21 || pv > dv) won += H.bet;
      else if (pv < dv) won -= H.bet;
    }
  }
  console.log('Blackjack basic strategy return: ' + (100 * won / N).toFixed(2) + '% per initial bet over ' + N + ' hands');

  // Craps pass line: expect about -1.41%
  let net = 0;
  const M = N * 2;
  for (let i = 0; i < M; i++) {
    const s = C.newState(0);
    s.bets.pass = 1;
    s.bankroll = -1;
    do { C.resolveRoll(s, C.rollDice()); } while (s.point !== null);
    // after a decision pass either was lost (0) or won (stays up with profit in bankroll)
    net += s.bankroll + s.bets.pass;
  }
  console.log('Craps pass line return: ' + (100 * net / M).toFixed(2) + '% over ' + M + ' decisions');
}

// ---------- Craps coach ----------
const K = require('../js/craps-coach.js');
t('coach odds sizing', () => {
  assert.strictEqual(K.oddsTarget(6, 10, 'max'), 50);
  assert.strictEqual(K.oddsTarget(5, 5, 1), 6);
  assert.strictEqual(K.oddsTarget(9, 15, 'max'), 60);
  assert.strictEqual(K.oddsTarget(8, 15, 1), 15);
  assert.strictEqual(K.oddsTarget(4, 10, 2), 20);
  assert.strictEqual(K.oddsTarget(6, 12, 1), 10);
  assert.strictEqual(K.layTarget(4, 10, 1), 20);
  assert.strictEqual(K.layTarget(6, 10, 1), 12);
  assert.strictEqual(K.layTarget(5, 10, 1), 15);
  assert.strictEqual(K.layTarget(6, 10, 'max'), 60);
  assert.strictEqual(K.placeUnit(5), 6);
  assert.strictEqual(K.placeUnit(10), 12);
  assert.strictEqual(K.placeUnit(25), 30);
});
t('coach plans', () => {
  const s = C.newState(1000);
  let p = K.plan(s, 'pass', { unit: 10, odds: 2 });
  assert.deepStrictEqual(p.moves.map((m) => [m.key, m.add]), [['pass', 10]]);
  s.bets.pass = 10; s.point = 6;
  p = K.plan(s, 'pass', { unit: 10, odds: 2 });
  assert.deepStrictEqual(p.moves.map((m) => [m.key, m.add]), [['passOdds', 20]]);
  p = K.plan(s, 'place68', { unit: 10, odds: 2 });
  assert.deepStrictEqual(p.moves.map((m) => [m.key, m.add]), [['passOdds', 20], ['place8', 12]]);
  p = K.plan(s, 'come2', { unit: 10, odds: 1 });
  assert.deepStrictEqual(p.moves.map((m) => [m.key, m.add]), [['passOdds', 10], ['come', 10]]);
  s.comePoints[9] = { bet: 10, odds: 0 };
  p = K.plan(s, 'come2', { unit: 10, odds: 1 });
  assert.deepStrictEqual(p.moves.map((m) => [m.key, m.n, m.add]), [['passOdds', undefined, 10], ['comeOdds', 9, 10], ['come', undefined, 10]]);
  s.bets.field = 5;
  assert.deepStrictEqual(K.offPlan(s, 'pass').map((o) => o.key), ['field', 'come9']);
  const d = C.newState(1000);
  assert.deepStrictEqual(K.plan(d, 'dont', { unit: 10, odds: 1 }).moves.map((m) => m.key), ['dontPass']);
  d.bets.dontPass = 10; d.point = 4;
  assert.deepStrictEqual(K.plan(d, 'dont', { unit: 10, odds: 1 }).moves.map((m) => [m.key, m.add]), [['dontOdds', 20]]);
});
t('coach bankroll sizing', () => {
  assert.strictEqual(K.recommendOdds('pass', 10, 1000), 'max');
  assert.strictEqual(K.recommendOdds('pass', 10, 300), 2);
  assert.strictEqual(K.recommendOdds('come2', 10, 300), 1);
  assert.strictEqual(K.recommendOdds('come2', 10, 1000), 2);
});
console.log(passed + ' test groups passed in total');
