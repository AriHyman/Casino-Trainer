/* Simulate each coach strategy: node tests/coach-sim.js [rolls] */
const C = require('../js/craps-logic.js');
const K = require('../js/craps-coach.js');
const R = Number(process.argv[2]) || 2e6;
function applyMoves(s, moves) {
  let placed = 0;
  for (const mv of moves) {
    if (mv.key === 'comeOdds') s.comePoints[mv.n].odds += mv.add;
    else s.bets[mv.key] += mv.add;
    s.bankroll -= mv.add; placed += mv.add;
  }
  return placed;
}
for (const strat of ['pass', 'come2', 'place68', 'dont']) {
  for (const m of [1, 2, 3, 'max']) {
    const s = C.newState(0);
    let wagered = 0, net = 0;
    for (let i = 0; i < R; i++) {
      const before = s.bankroll;
      applyMoves(s, K.plan(s, strat, { unit: 10, odds: m }).moves);
      const res = C.resolveRoll(s, C.rollDice());
      net += res.net;
      // count each bet once when it is decided (win/lose), pushes excluded
      for (const e of res.events) if (e.result === 'win' || e.result === 'lose') {
        // stake = for lose -amount; for win, recover stake from bet name
        wagered += e.stake;
      }
    }
    console.log(strat.padEnd(8), String(m).padEnd(4), 'edge on resolved action:', (100 * -net / wagered).toFixed(2) + '%');
  }
}
function stakeOf(e) { return e.stake; }
