/* Craps coach: strategy presets and a "what do I do next" planner. Browser + Node. */
(function (root) {
  'use strict';
  const C = (typeof module !== 'undefined' && module.exports) ? require('./craps-logic.js') : root.CRAPS;

  const STRATEGIES = {
    pass: {
      name: 'Pass Line + Odds',
      tag: 'Simplest, lowest cost',
      blurb: 'One bet on the Pass Line, then odds behind it when a point is set. You make very few decisions and the house edge is the lowest you can get playing with the shooter.',
      action: 'Low: about one decision per shooter',
      edge: { 1: 0.85, 2: 0.61, 3: 0.47, max: 0.37 },
      pros: 'Easy to follow, money lasts longest, you cheer with the table.',
      cons: 'Slow. Lots of rolls where nothing happens to your bets.',
    },
    come2: {
      name: 'Pass + 2 Come Bets',
      tag: 'More action, still smart',
      blurb: 'Pass Line with odds, plus up to two Come bets with odds. You usually have three numbers working, so most rolls matter, and every bet is still a low-edge one.',
      action: 'High: three numbers working',
      edge: { 1: 0.85, 2: 0.61, 3: 0.47, max: 0.37 },
      pros: 'Lots of wins on hot rolls, same low edge as the Pass Line.',
      cons: 'About 3× the money on the table, so a seven-out hurts more.',
    },
    place68: {
      name: 'Pass + Place 6 & 8',
      tag: 'Popular with regulars',
      blurb: 'Pass Line with odds, then place the 6 and 8 (the two most common numbers after 7) once a point is set. If the point is 6 or 8, you only place the other one.',
      action: 'Medium: two or three numbers working',
      edge: { 1: 1.1, 2: 1.0, 3: 0.95, max: 0.9 },
      edgeNote: 'blended; Place 6/8 alone is 1.52%',
      pros: 'Frequent small wins (6 and 8 roll 10 times in 36).',
      cons: 'Place bets cost more than odds, and they lose on a seven-out.',
    },
    dont: {
      name: 'Don\'t Pass + Lay Odds',
      tag: 'Bet against the shooter',
      blurb: 'Don\'t Pass, then lay odds once a point is set. Statistically the best line bet, but you win when the table loses, and you have to risk more to win less on the odds.',
      action: 'Low: about one decision per shooter',
      edge: { 1: 0.68, 2: 0.46, 3: 0.34, max: 0.27 },
      pros: 'Lowest house edge, and once the point is set you\'re the favorite.',
      cons: 'You\'re rooting against the table, and a hot shooter costs you.',
    },
  };

  const SAY = {
    pass: 'Set the chips on the Pass Line in front of you yourself, before the come-out roll.',
    passOdds: 'Set the chips just behind your Pass Line bet, off the line. You can say "odds" to the dealer.',
    dontPass: 'Set the chips in the Don\'t Pass bar yourself, before the come-out roll.',
    dontOdds: 'Set the lay chips next to your Don\'t Pass bet, or hand them to the dealer and say "lay odds."',
    come: 'Set the chips in the big COME area yourself. The dealer moves them to the number that rolls.',
    comeOdds: 'Put the chips in the Come area and tell the dealer "odds on my {n}."',
    place: 'Set the chips in the Come area near the dealer and say "place the {n}." Don\'t put them on the number yourself.',
  };

  // Odds behind Pass/Come, rounded so the payout comes out even.
  function oddsTarget(n, flat, mult) {
    const cap = flat * C.MAX_ODDS[n];
    let t = mult === 'max' ? cap : Math.min(cap, flat * mult);
    if (n === 6 || n === 8) t = Math.floor(t / 5) * 5;
    else if (n === 5 || n === 9) { const up = Math.ceil(t / 2) * 2; t = up <= cap ? up : Math.floor(t / 2) * 2; }
    else t = Math.floor(t);
    return Math.max(0, t);
  }

  // Lay odds on Don't Pass: lay enough to win (flat × mult), capped at 6× flat, rounded to pay evenly.
  function layTarget(n, flat, mult) {
    const cap = flat * 6;
    const step = (n === 6 || n === 8) ? 6 : (n === 5 || n === 9) ? 3 : 2;
    const inv = (n === 6 || n === 8) ? 1.2 : (n === 5 || n === 9) ? 1.5 : 2;
    let t = mult === 'max' ? cap : Math.min(cap, flat * mult * inv);
    const up = Math.ceil(t / step) * step;
    t = up <= cap ? up : Math.floor(t / step) * step;
    return Math.max(0, t);
  }

  function placeUnit(unit) { return Math.max(6, Math.ceil(unit / 6) * 6); }

  /** Bets that aren't part of the plan, as {key, amount, label}. */
  function offPlan(state, strat) {
    const b = state.bets;
    const allowed = {
      pass: ['pass', 'passOdds'],
      come2: ['pass', 'passOdds', 'come'],
      place68: ['pass', 'passOdds', 'place6', 'place8'],
      dont: ['dontPass', 'dontOdds'],
    }[strat];
    const labels = {
      pass: 'Pass Line', dontPass: 'Don\'t Pass', passOdds: 'Pass odds', dontOdds: 'Lay odds', come: 'Come', field: 'Field',
      place4: 'Place 4', place5: 'Place 5', place6: 'Place 6', place8: 'Place 8', place9: 'Place 9', place10: 'Place 10',
      hard4: 'Hard 4', hard6: 'Hard 6', hard8: 'Hard 8', hard10: 'Hard 10', any7: 'Any 7', anyCraps: 'Any Craps',
    };
    const out = [];
    for (const k of Object.keys(b)) if (b[k] && !allowed.includes(k)) out.push({ key: k, amount: b[k], label: labels[k] });
    if (strat !== 'come2') for (const n of Object.keys(state.comePoints)) out.push({ key: 'come' + n, amount: state.comePoints[n].bet, label: 'Come ' + n });
    return out;
  }

  /**
   * What to do before the next roll.
   * cfg: { unit, odds: 1|2|3|'max' }
   * returns { moves: [{key, n?, add, text, how}], status, rooting }
   */
  function plan(state, strat, cfg) {
    const b = state.bets;
    const u = cfg.unit;
    const m = cfg.odds;
    const p = state.point;
    const on = p !== null;
    const moves = [];
    const $ = (x) => '$' + x;
    let status;
    let rooting;

    if (strat === 'dont') {
      if (!on) {
        if (b.dontPass < u) moves.push({ key: 'dontPass', add: u - b.dontPass, text: 'Bet ' + $(u - b.dontPass) + ' on Don\'t Pass.', how: SAY.dontPass });
        status = 'Come-out roll.';
        rooting = 'You win on 2 or 3, push on 12, and lose on 7 or 11. Most come-outs set a point, and then you\'re the favorite.';
      } else if (b.dontPass) {
        const t = layTarget(p, b.dontPass, m);
        if (b.dontOdds < t) moves.push({ key: 'dontOdds', add: t - b.dontOdds, text: 'Lay ' + $(t - b.dontOdds) + ' odds against the ' + p + ' (wins ' + $(C.pay(t, [C.ODDS_PAY[p][1], C.ODDS_PAY[p][0]])) + ').', how: SAY.dontOdds });
        status = 'The point is ' + p + '.';
        rooting = 'You want a 7 before the ' + p + '. A 7 is ' + (6 / C.WAYS[p]).toFixed(1).replace('.0', '') + '× as likely as a ' + p + '.';
      } else {
        status = 'The point is ' + p + ', and you don\'t have a Don\'t Pass bet.';
        rooting = 'Wait for this shooter to finish, then bet Don\'t Pass on the next come-out.';
      }
      return { moves, status, rooting };
    }

    // Right-side strategies
    if (!on) {
      if (b.pass < u) moves.push({ key: 'pass', add: u - b.pass, text: 'Bet ' + $(u - b.pass) + ' on the Pass Line.', how: SAY.pass });
      status = 'Come-out roll.';
      rooting = 'You win on 7 or 11 and lose on 2, 3 or 12 (craps). Any other number becomes the point.';
      if (strat === 'place68' && (b.place6 || b.place8)) rooting += ' Your Place 6/8 bets are off for this roll.';
      if (Object.keys(state.comePoints).length) rooting += ' Your Come bets still work; their odds are off for this roll.';
      return { moves, status, rooting };
    }

    if (b.pass) {
      const t = oddsTarget(p, b.pass, m);
      if (b.passOdds < t) moves.push({ key: 'passOdds', add: t - b.passOdds, text: 'Take ' + $(t - b.passOdds) + ' odds behind your Pass Line (pays ' + C.ODDS_PAY[p].join(':') + ').', how: SAY.passOdds });
      status = 'The point is ' + p + '.';
      rooting = 'You want a ' + p + ' before a 7.';
    } else {
      status = 'The point is ' + p + '. You joined mid-roll, so you have no Pass Line bet.';
      rooting = strat === 'come2' ? 'Use Come bets now, and bet the Pass Line on the next come-out.' : 'Wait for the next come-out to bet the Pass Line.';
    }

    if (strat === 'come2') {
      const pts = Object.keys(state.comePoints).map(Number);
      for (const n of pts) {
        const cp = state.comePoints[n];
        const t = oddsTarget(n, cp.bet, m);
        if (cp.odds < t) moves.push({ key: 'comeOdds', n, add: t - cp.odds, text: 'Take ' + $(t - cp.odds) + ' odds on your Come ' + n + '.', how: SAY.comeOdds.replace('{n}', n) });
      }
      const working = pts.length + (b.come ? 1 : 0);
      if (working < 2) moves.push({ key: 'come', add: u - b.come, text: 'Bet ' + $(u) + ' on Come.', how: SAY.come });
      if (pts.length) rooting += ' Your Come bets win if their numbers (' + pts.join(', ') + ') roll before a 7.';
      if (b.come) rooting += ' The new Come bet acts like a mini come-out: 7 or 11 wins, 2, 3 or 12 loses.';
    }

    if (strat === 'place68') {
      const pu = placeUnit(u);
      for (const n of [6, 8]) {
        if (n === p) continue;
        const k = 'place' + n;
        if (b[k] < pu) moves.push({ key: k, add: pu - b[k], text: 'Place the ' + n + ' for ' + $(pu - b[k]) + ' (pays 7:6).', how: SAY.place.replace('{n}', n) });
      }
      const placed = [6, 8].filter((n) => b['place' + n]);
      if (placed.length) rooting += ' Each ' + placed.join(' or ') + ' pays your Place bet' + (placed.length > 1 ? 's' : '') + ' and keeps it up.';
    }
    rooting += ' A 7 ends the roll.';
    return { moves, status, rooting };
  }

  /** Total risk on the table for a typical shooter (used to size odds to a bankroll). */
  function exposure(strat, unit, mult) {
    const avgMult = mult === 'max' ? 4 : mult;
    if (strat === 'dont') return unit * (1 + avgMult * 1.5);
    if (strat === 'come2') return 3 * unit * (1 + avgMult);
    if (strat === 'place68') return unit * (1 + avgMult) + 2 * placeUnit(unit);
    return unit * (1 + avgMult);
  }

  /** Recommend an odds level the bankroll can support: about 10 full-risk shooters' worth. */
  function recommendOdds(strat, unit, bankroll) {
    for (const m of ['max', 3, 2, 1]) if (bankroll >= 10 * exposure(strat, unit, m)) return m;
    return 1;
  }

  const api = { STRATEGIES, SAY, oddsTarget, layTarget, placeUnit, plan, offPlan, exposure, recommendOdds };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.COACH = api;
})(typeof window !== 'undefined' ? window : globalThis);
