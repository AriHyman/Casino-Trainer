/* Craps logic: bet resolution, payouts, house edges. Browser + Node. */
(function (root) {
  'use strict';

  const POINTS = [4, 5, 6, 8, 9, 10];

  // Ways to roll each total with two dice (out of 36)
  const WAYS = { 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 };

  // True odds paid on Pass/Come odds; Don't odds pay the inverse
  const ODDS_PAY = { 4: [2, 1], 10: [2, 1], 5: [3, 2], 9: [3, 2], 6: [6, 5], 8: [6, 5] };
  const PLACE_PAY = { 4: [9, 5], 10: [9, 5], 5: [7, 5], 9: [7, 5], 6: [7, 6], 8: [7, 6] };
  const HARD_PAY = { 4: 7, 10: 7, 6: 9, 8: 9 };
  const MAX_ODDS = { 4: 3, 10: 3, 5: 4, 9: 4, 6: 5, 8: 5 }; // 3-4-5x odds

  // House edge per bet (percent of the bet)
  const EDGES = [
    { bet: 'Pass / Come odds', edge: 0, note: 'Paid at true odds. The only bet in the casino with no house edge.' },
    { bet: 'Don\'t Pass / Don\'t Come odds', edge: 0, note: 'Also paid at true odds.' },
    { bet: 'Don\'t Pass / Don\'t Come', edge: 1.36, note: 'Slightly better than Pass.' },
    { bet: 'Pass Line / Come', edge: 1.41, note: 'The standard bet. Add odds behind it.' },
    { bet: 'Place 6 or 8', edge: 1.52, note: 'Pays 7:6. Bet in multiples of $6.' },
    { bet: 'Buy 4 or 10 (5% vig on wins)', edge: 1.67, note: 'Better than placing the 4 or 10.' },
    { bet: 'Field (12 pays 3:1)', edge: 2.78, note: 'With 12 paying only 2:1, the edge is 5.56%.' },
    { bet: 'Place 5 or 9', edge: 4.0, note: 'Pays 7:5. Bet in multiples of $5.' },
    { bet: 'Place 4 or 10', edge: 6.67, note: 'Pays 9:5. Buying is usually better.' },
    { bet: 'Big 6 / Big 8', edge: 9.09, note: 'Pays even money. Place the 6 or 8 instead.' },
    { bet: 'Hard 6 / Hard 8', edge: 9.09, note: 'Pays 9:1.' },
    { bet: 'Any Craps', edge: 11.11, note: 'One roll, pays 7:1.' },
    { bet: 'Hard 4 / Hard 10', edge: 11.11, note: 'Pays 7:1.' },
    { bet: 'Yo (11)', edge: 11.11, note: 'One roll, pays 15:1.' },
    { bet: 'Aces (2) / Boxcars (12)', edge: 13.89, note: 'One roll, pays 30:1.' },
    { bet: 'Any 7', edge: 16.67, note: 'One roll, pays 4:1. The worst bet on the table.' },
  ];

  const BET_EDGE = {
    pass: 1.41, dontPass: 1.36, passOdds: 0, dontOdds: 0, come: 1.41, field: 2.78,
    place4: 6.67, place5: 4.0, place6: 1.52, place8: 1.52, place9: 4.0, place10: 6.67,
    hard4: 11.11, hard6: 9.09, hard8: 9.09, hard10: 11.11, any7: 16.67, anyCraps: 11.11,
  };

  function round2(x) { return Math.round(x * 100) / 100; }

  function pay(amount, ratio) { return round2(amount * ratio[0] / ratio[1]); }

  function rollDice(rng) {
    const r = rng || Math.random;
    const a = 1 + Math.floor(r() * 6);
    const b = 1 + Math.floor(r() * 6);
    return [a, b];
  }

  function newState(bankroll) {
    return {
      bankroll: bankroll,
      point: null,
      bets: {
        pass: 0, dontPass: 0, passOdds: 0, dontOdds: 0, come: 0, field: 0,
        place4: 0, place5: 0, place6: 0, place8: 0, place9: 0, place10: 0,
        hard4: 0, hard6: 0, hard8: 0, hard10: 0, any7: 0, anyCraps: 0,
      },
      comePoints: {}, // number -> { bet, odds }
    };
  }

  /** Whether a bet can be placed right now. Returns '' if OK, else a reason. */
  function canPlace(state, key) {
    const on = state.point !== null;
    if ((key === 'pass' || key === 'dontPass') && on) return 'Pass and Don\'t Pass bets go down before the come-out roll.';
    if (key === 'passOdds' && (!on || !state.bets.pass)) return 'Pass odds need a Pass Line bet and a point.';
    if (key === 'dontOdds' && (!on || !state.bets.dontPass)) return 'Lay odds need a Don\'t Pass bet and a point.';
    if (key === 'come' && !on) return 'Come bets work after a point is set. On the come-out, use the Pass Line.';
    return '';
  }

  function maxOdds(state) {
    if (state.point === null) return 0;
    return state.bets.pass * MAX_ODDS[state.point];
  }
  function maxLay(state) {
    return state.bets.dontPass * 6;
  }

  /**
   * Resolve one roll. Mutates state (bankroll, bets, point, comePoints).
   * Bet amounts are assumed to have been taken from the bankroll when placed.
   * Returns { total, dice, events: [{bet, result:'win'|'lose'|'push'|'move', amount, text}], net, msg }
   */
  function resolveRoll(state, dice, rules) {
    const r = Object.assign({ field12: 3 }, rules || {});
    const total = dice[0] + dice[1];
    const hard = dice[0] === dice[1];
    const b = state.bets;
    const ev = [];
    let returned = 0; // money coming back to bankroll (stakes + winnings)
    let net = 0;
    const comeOut = state.point === null;

    function win(name, stake, profit, keepUp) {
      ev.push({ bet: name, result: 'win', amount: profit, stake: stake, text: name + ' wins $' + profit });
      net += profit;
      returned += profit + (keepUp ? 0 : stake);
    }
    function lose(name, stake) {
      ev.push({ bet: name, result: 'lose', amount: -stake, stake: stake, text: name + ' loses $' + stake });
      net -= stake;
    }
    function push(name, stake, why) {
      ev.push({ bet: name, result: 'push', amount: 0, text: name + ' $' + stake + ' returned' + (why ? ' (' + why + ')' : '') });
      returned += stake;
    }

    // --- One-roll bets ---
    if (b.field) {
      if ([3, 4, 9, 10, 11].includes(total)) win('Field', b.field, b.field);
      else if (total === 2) win('Field', b.field, b.field * 2);
      else if (total === 12) win('Field', b.field, b.field * r.field12);
      else lose('Field', b.field);
      b.field = 0;
    }
    if (b.any7) {
      if (total === 7) win('Any 7', b.any7, b.any7 * 4); else lose('Any 7', b.any7);
      b.any7 = 0;
    }
    if (b.anyCraps) {
      if (total === 2 || total === 3 || total === 12) win('Any Craps', b.anyCraps, b.anyCraps * 7); else lose('Any Craps', b.anyCraps);
      b.anyCraps = 0;
    }

    // --- Place bets (off on the come-out) ---
    if (!comeOut) {
      for (const n of POINTS) {
        const k = 'place' + n;
        if (!b[k]) continue;
        if (total === n) win('Place ' + n, b[k], pay(b[k], PLACE_PAY[n]), true);
        else if (total === 7) { lose('Place ' + n, b[k]); b[k] = 0; }
      }
    }

    // --- Hardways (off on the come-out) ---
    if (!comeOut) {
      for (const n of [4, 6, 8, 10]) {
        const k = 'hard' + n;
        if (!b[k]) continue;
        if (total === n && hard) win('Hard ' + n, b[k], b[k] * HARD_PAY[n], true);
        else if (total === 7 || (total === n && !hard)) { lose('Hard ' + n, b[k]); b[k] = 0; }
      }
    }

    // --- Come points already established ---
    for (const key of Object.keys(state.comePoints)) {
      const n = Number(key);
      const cp = state.comePoints[key];
      if (total === n) {
        win('Come ' + n, cp.bet, cp.bet);
        if (cp.odds) {
          if (comeOut) push('Come ' + n + ' odds', cp.odds, 'odds are off on the come-out');
          else win('Come ' + n + ' odds', cp.odds, pay(cp.odds, ODDS_PAY[n]));
        }
        delete state.comePoints[key];
      } else if (total === 7) {
        lose('Come ' + n, cp.bet);
        if (cp.odds) {
          if (comeOut) push('Come ' + n + ' odds', cp.odds, 'odds are off on the come-out');
          else lose('Come ' + n + ' odds', cp.odds);
        }
        delete state.comePoints[key];
      }
    }

    // --- New come bet travels ---
    if (b.come) {
      if (total === 7 || total === 11) win('Come', b.come, b.come);
      else if (total === 2 || total === 3 || total === 12) lose('Come', b.come);
      else {
        // If a come bet already sat on this number it was just paid and removed above.
        state.comePoints[total] = { bet: b.come, odds: 0 };
        ev.push({ bet: 'Come', result: 'move', amount: 0, text: 'Come bet $' + b.come + ' moves to the ' + total });
      }
      b.come = 0;
    }

    // --- Line bets ---
    let msg;
    if (comeOut) {
      if (total === 7 || total === 11) {
        if (b.pass) win('Pass Line', b.pass, b.pass, true);
        if (b.dontPass) { lose('Don\'t Pass', b.dontPass); b.dontPass = 0; }
        msg = total + ' on the come-out: a natural. Pass wins.';
      } else if (total === 2 || total === 3 || total === 12) {
        if (b.pass) { lose('Pass Line', b.pass); b.pass = 0; }
        if (b.dontPass) {
          if (total === 12) ev.push({ bet: 'Don\'t Pass', result: 'push', amount: 0, text: 'Don\'t Pass pushes on 12 (bar 12), bet stays up' });
          else win('Don\'t Pass', b.dontPass, b.dontPass, true);
        }
        msg = total + ' on the come-out: craps. Pass loses' + (total === 12 ? ', Don\'t Pass pushes.' : ', Don\'t Pass wins.');
      } else {
        state.point = total;
        msg = 'The point is ' + total + '. Pass wins if ' + total + ' rolls before a 7.';
      }
    } else {
      const p = state.point;
      if (total === p) {
        if (b.pass) win('Pass Line', b.pass, b.pass, true);
        if (b.passOdds) { win('Pass odds', b.passOdds, pay(b.passOdds, ODDS_PAY[p])); b.passOdds = 0; }
        if (b.dontPass) { lose('Don\'t Pass', b.dontPass); b.dontPass = 0; }
        if (b.dontOdds) { lose('Lay odds', b.dontOdds); b.dontOdds = 0; }
        state.point = null;
        msg = 'Point ' + p + ' made! Pass wins. New come-out roll next.';
      } else if (total === 7) {
        if (b.pass) { lose('Pass Line', b.pass); b.pass = 0; }
        if (b.passOdds) { lose('Pass odds', b.passOdds); b.passOdds = 0; }
        if (b.dontPass) win('Don\'t Pass', b.dontPass, b.dontPass, true);
        if (b.dontOdds) { win('Lay odds', b.dontOdds, pay(b.dontOdds, [ODDS_PAY[p][1], ODDS_PAY[p][0]])); b.dontOdds = 0; }
        state.point = null;
        msg = 'Seven out. Pass loses, Don\'t Pass wins. New shooter.';
      } else {
        msg = total + ' rolled. No decision on the line; the point is still ' + p + '.';
      }
    }

    state.bankroll = round2(state.bankroll + returned);
    return { total, dice, hard, events: ev, net: round2(net), msg };
  }

  const api = {
    POINTS, WAYS, ODDS_PAY, PLACE_PAY, HARD_PAY, MAX_ODDS, EDGES, BET_EDGE,
    pay, rollDice, newState, canPlace, maxOdds, maxLay, resolveRoll,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CRAPS = api;
})(typeof window !== 'undefined' ? window : globalThis);
