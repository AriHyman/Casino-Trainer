/* Blackjack logic: shoe, hand values, Hi-Lo counting, basic strategy and count deviations.
   Rules assumed: 6–8 decks, double after split allowed, late surrender optional,
   dealer stands (S17) or hits (H17) soft 17. Works in the browser and in Node (tests). */
(function (root) {
  'use strict';

  const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const SUITS = ['♠', '♥', '♦', '♣'];

  function cardValue(rank) {
    if (rank === 'A') return 11;
    if (rank === '10' || rank === 'J' || rank === 'Q' || rank === 'K') return 10;
    return parseInt(rank, 10);
  }

  /** Hi-Lo tag: 2–6 = +1, 7–9 = 0, 10/face/Ace = -1 */
  function hiLo(rank) {
    const v = cardValue(rank);
    if (v >= 2 && v <= 6) return 1;
    if (v >= 7 && v <= 9) return 0;
    return -1;
  }

  function handValue(cards) {
    let total = 0;
    let aces = 0;
    for (const c of cards) {
      total += cardValue(c.rank);
      if (c.rank === 'A') aces++;
    }
    while (total > 21 && aces > 0) {
      total -= 10;
      aces--;
    }
    return { total, soft: aces > 0 };
  }

  function isBlackjack(cards) {
    return cards.length === 2 && handValue(cards).total === 21;
  }

  function isPair(cards) {
    return cards.length === 2 && cardValue(cards[0].rank) === cardValue(cards[1].rank);
  }

  function shuffle(arr, rng) {
    const r = rng || Math.random;
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      const t = arr[i];
      arr[i] = arr[j];
      arr[j] = t;
    }
    return arr;
  }

  class Shoe {
    constructor(decks, penetration, rng) {
      this.decks = decks || 6;
      this.penetration = penetration || 0.75;
      this.rng = rng || Math.random;
      this.reset();
    }
    reset() {
      this.cards = [];
      for (let d = 0; d < this.decks; d++) {
        for (const s of SUITS) for (const r of RANKS) this.cards.push({ rank: r, suit: s });
      }
      shuffle(this.cards, this.rng);
      this.total = this.cards.length;
    }
    draw() {
      if (this.cards.length === 0) this.reset();
      return this.cards.pop();
    }
    get decksRemaining() {
      return this.cards.length / 52;
    }
    get needsShuffle() {
      return this.cards.length <= this.total * (1 - this.penetration);
    }
  }

  /** True count = running count / decks remaining (decks rounded to the nearest half deck). */
  function trueCount(runningCount, decksRemaining) {
    const d = Math.max(0.5, Math.round(decksRemaining * 2) / 2);
    return runningCount / d;
  }

  /** Rough player edge with good rules (6D, 3:2, DAS, LS): about -0.5% off the top, +0.5% per true count. */
  function estimatedEdge(tc, rules) {
    let base = -0.5;
    if (rules && rules.h17) base -= 0.2;
    if (rules && rules.payout65) base -= 1.4;
    if (rules && rules.surrender === false) base -= 0.08;
    return base + 0.5 * tc;
  }

  /** Simple bet ramp in units: TC <= 1 → 1, 2 → 2, 3 → 4, 4 → 6, 5+ → 8 */
  function betUnits(tc) {
    const t = Math.floor(tc);
    if (t <= 1) return 1;
    if (t === 2) return 2;
    if (t === 3) return 4;
    if (t === 4) return 6;
    return 8;
  }

  // ---------- Basic strategy (multi-deck, DAS) ----------
  // Codes: H hit, S stand, D double (else hit), Ds double (else stand), P split, R surrender

  function pairCode(v, d, o) {
    switch (v) {
      case 11: return 'P';
      case 10: return 'S';
      case 9: return (d === 7 || d === 10 || d === 11) ? 'S' : 'P';
      case 8: return (o.h17 && d === 11 && o.surrender) ? 'R' : 'P';
      case 7: return d <= 7 ? 'P' : null;
      case 6: return d <= 6 ? 'P' : null;
      case 5: return null; // play as hard 10
      case 4: return (d === 5 || d === 6) ? 'P' : null;
      case 3:
      case 2: return d <= 7 ? 'P' : null;
    }
    return null;
  }

  function softCode(total, d, o) {
    if (total >= 20) return 'S';
    if (total === 19) return (o.h17 && d === 6) ? 'Ds' : 'S';
    if (total === 18) {
      if (d >= 3 && d <= 6) return 'Ds';
      if (d === 2) return o.h17 ? 'Ds' : 'S';
      if (d === 7 || d === 8) return 'S';
      return 'H';
    }
    if (total === 17) return (d >= 3 && d <= 6) ? 'D' : 'H';
    if (total === 15 || total === 16) return (d >= 4 && d <= 6) ? 'D' : 'H';
    if (total === 13 || total === 14) return (d >= 5 && d <= 6) ? 'D' : 'H';
    return 'H';
  }

  function hardCode(total, d, o) {
    if (o.surrender) {
      if (total === 16 && d >= 9) return 'R';
      if (total === 15 && d === 10) return 'R';
      if (o.h17 && (total === 15 || total === 17) && d === 11) return 'R';
    }
    if (total >= 17) return 'S';
    if (total >= 13) return d <= 6 ? 'S' : 'H';
    if (total === 12) return (d >= 4 && d <= 6) ? 'S' : 'H';
    if (total === 11) return (d === 11 && !o.h17) ? 'H' : 'D';
    if (total === 10) return d <= 9 ? 'D' : 'H';
    if (total === 9) return (d >= 3 && d <= 6) ? 'D' : 'H';
    return 'H';
  }

  /** Strategy chart code (before applying "can I double/surrender" fallbacks). */
  function chartCode(kind, key, d, rules) {
    const o = { h17: !!rules.h17, surrender: rules.surrender !== false };
    if (kind === 'pair') {
      const p = pairCode(key, d, o);
      if (p) return p;
      if (key === 11) return 'P';
      return hardCode(key * 2, d, { h17: o.h17, surrender: false }) ;
    }
    if (kind === 'soft') return softCode(key, d, o);
    return hardCode(key, d, o);
  }

  function resolveCode(code, canDouble) {
    if (code === 'D') return canDouble ? 'D' : 'H';
    if (code === 'Ds') return canDouble ? 'D' : 'S';
    return code;
  }

  /**
   * Recommended basic-strategy action.
   * opts: { h17, surrender, canDouble, canSplit, canSurrender }
   * returns { action: 'H'|'S'|'D'|'P'|'R', code }
   */
  function basicStrategy(cards, dealerRank, opts) {
    const o = Object.assign({ h17: false, surrender: true, canDouble: true, canSplit: true, canSurrender: true }, opts || {});
    const d = cardValue(dealerRank);
    const { total, soft } = handValue(cards);
    const surrOK = o.surrender && o.canSurrender && cards.length === 2;
    const canDouble = o.canDouble && cards.length === 2;
    let code = null;

    if (o.canSplit && isPair(cards)) {
      code = pairCode(cardValue(cards[0].rank), d, { h17: o.h17, surrender: surrOK });
    }
    if (!code) {
      code = soft ? softCode(total, d, o) : hardCode(total, d, { h17: o.h17, surrender: surrOK });
    }
    return { action: resolveCode(code, canDouble), code };
  }

  // ---------- Count deviations: Illustrious 18 + Fab 4 (S17 multi-deck indexes) ----------

  /**
   * Returns a deviation from basic strategy for the given true count, or null.
   * Only applies to hard hands; insurance is handled by shouldInsure().
   */
  function deviation(cards, dealerRank, tc, opts) {
    const o = Object.assign({ h17: false, surrender: true, canDouble: true, canSplit: true, canSurrender: true }, opts || {});
    const d = cardValue(dealerRank);
    const { total, soft } = handValue(cards);
    const two = cards.length === 2;
    const surrOK = o.surrender && o.canSurrender && two;
    const canDouble = o.canDouble && two;
    const pair = two && isPair(cards);

    // Splitting tens
    if (pair && o.canSplit && cardValue(cards[0].rank) === 10) {
      if (d === 5 && tc >= 5) return { action: 'P', rule: '10,10 vs 5: split at TC +5 or higher' };
      if (d === 6 && tc >= 4) return { action: 'P', rule: '10,10 vs 6: split at TC +4 or higher' };
      return null;
    }
    if (soft) return null;
    // Leave other pairs that basic strategy splits alone
    if (pair && o.canSplit && basicStrategy(cards, dealerRank, o).action === 'P') return null;

    // Fab 4 surrenders
    if (surrOK) {
      if (total === 14 && d === 10 && tc >= 3) return { action: 'R', rule: '14 vs 10: surrender at TC +3 or higher' };
      if (total === 15 && d === 10) return tc >= 0
        ? { action: 'R', rule: '15 vs 10: surrender at TC 0 or higher' }
        : { action: 'H', rule: '15 vs 10: below TC 0, hit instead of surrendering' };
      if (total === 15 && d === 9 && tc >= 2) return { action: 'R', rule: '15 vs 9: surrender at TC +2 or higher' };
      if (total === 15 && d === 11 && !o.h17 && tc >= 1) return { action: 'R', rule: '15 vs A: surrender at TC +1 or higher' };
    } else {
      if (total === 16 && d === 10 && tc >= 0) return { action: 'S', rule: '16 vs 10: stand at TC 0 or higher' };
      if (total === 15 && d === 10 && tc >= 4) return { action: 'S', rule: '15 vs 10: stand at TC +4 or higher' };
      if (total === 16 && d === 9 && tc >= 5) return { action: 'S', rule: '16 vs 9: stand at TC +5 or higher' };
    }

    // Doubles
    if (canDouble) {
      if (total === 10 && d === 10 && tc >= 4) return { action: 'D', rule: '10 vs 10: double at TC +4 or higher' };
      if (total === 10 && d === 11 && tc >= 4) return { action: 'D', rule: '10 vs A: double at TC +4 or higher' };
      if (total === 11 && d === 11 && !o.h17 && tc >= 1) return { action: 'D', rule: '11 vs A: double at TC +1 or higher' };
      if (total === 9 && d === 2 && tc >= 1) return { action: 'D', rule: '9 vs 2: double at TC +1 or higher' };
      if (total === 9 && d === 7 && tc >= 3) return { action: 'D', rule: '9 vs 7: double at TC +3 or higher' };
    }

    // Stiff hands
    if (total === 12 && d === 2 && tc >= 3) return { action: 'S', rule: '12 vs 2: stand at TC +3 or higher' };
    if (total === 12 && d === 3 && tc >= 2) return { action: 'S', rule: '12 vs 3: stand at TC +2 or higher' };
    if (total === 12 && d === 4 && tc < 0) return { action: 'H', rule: '12 vs 4: hit when TC is below 0' };
    if (total === 12 && d === 5 && tc < -2) return { action: 'H', rule: '12 vs 5: hit when TC is below -2' };
    if (total === 12 && d === 6 && tc < -1) return { action: 'H', rule: '12 vs 6: hit when TC is below -1' };
    if (total === 13 && d === 2 && tc < -1) return { action: 'H', rule: '13 vs 2: hit when TC is below -1' };
    if (total === 13 && d === 3 && tc < -2) return { action: 'H', rule: '13 vs 3: hit when TC is below -2' };
    return null;
  }

  function shouldInsure(tc) {
    return tc >= 3;
  }

  /** Action with optional count deviations. returns { action, deviation: rule|null } */
  function recommend(cards, dealerRank, opts, tc, useDeviations) {
    const base = basicStrategy(cards, dealerRank, opts);
    if (useDeviations && typeof tc === 'number') {
      const dev = deviation(cards, dealerRank, tc, opts);
      if (dev && dev.action !== base.action) return { action: dev.action, basic: base.action, deviation: dev.rule };
    }
    return { action: base.action, basic: base.action, deviation: null };
  }

  const ACTION_NAMES = { H: 'Hit', S: 'Stand', D: 'Double', P: 'Split', R: 'Surrender' };

  /** Plain-language reason for the basic strategy play. */
  function explain(cards, dealerRank, action, opts) {
    const o = Object.assign({ h17: false }, opts || {});
    const d = cardValue(dealerRank);
    const dn = dealerRank === 'A' ? 'an Ace' : (d === 10 ? 'a 10' : 'a ' + d);
    const { total, soft } = handValue(cards);
    const pair = isPair(cards) && o.canSplit !== false;
    const pv = pair ? cardValue(cards[0].rank) : 0;
    const weak = d >= 2 && d <= 6;

    if (action === 'R') return 'This hand loses well over half the time against ' + dn + '. Surrendering gets half your bet back, which is the cheapest way out.';
    if (action === 'P') {
      if (pv === 11) return 'Always split Aces. Two hands starting with 11 beat one soft 12.';
      if (pv === 8) return 'Always split 8s. 16 is the worst total, and two hands starting with 8 do much better.';
      if (pv === 10) return 'At a high count the dealer busts often enough against ' + dn + ' that two 10s are worth more than one 20.';
      if (pv === 9) return 'Split 9s against ' + dn + ': 18 alone is not strong enough, and two hands starting with 9 win more.';
      return 'The dealer is weak (' + d + '), so splitting gets more money out while they are likely to bust.';
    }
    if (pair && action !== 'P') {
      if (pv === 10) return 'Never break up 20. It wins about 80% of the time.';
      if (pv === 5) return 'Never split 5s. Play them as a hard 10' + (action === 'D' ? ', which is a great double.' : '.');
      if (pv === 9) return 'Stand on 9,9 against ' + dn + ': 18 is good enough here' + (d === 7 ? ', since the dealer\'s most likely total is 17.' : '.');
    }
    if (action === 'D') {
      if (soft) return 'Soft ' + total + ' can\'t bust on one card, and the dealer is weak (' + d + '). Double to get more money out.';
      return 'With ' + total + ' you\'re likely to make a strong hand, and the dealer showing ' + dn + ' is at a disadvantage. Double your bet.';
    }
    if (soft) {
      if (action === 'H') return 'Soft ' + total + ' can\'t bust on one hit, and it isn\'t strong enough to stand against ' + dn + '. Take a card.';
      return 'Soft ' + total + ' is a solid hand against ' + dn + '. Stand.';
    }
    if (action === 'S') {
      if (total >= 17) return 'Always stand on hard 17 or more. The chance of busting is too high.';
      if (weak) return 'The dealer is showing a bust card (' + d + '). Let them take the risk of busting while you stand on ' + total + '.';
      return 'Stand on ' + total + ' against ' + dn + ' at this count.';
    }
    // Hit
    if (total <= 11) return total + ' can\'t bust with one more card. Hit.';
    if (total === 12 && (d === 2 || d === 3)) return '12 against 2 or 3 is close, but hitting wins slightly more often than standing.';
    if (!weak) return 'The dealer likely ends with 17 or more against your ' + total + '. Standing loses more often than hitting does.';
    return 'Hit ' + total + ' against ' + dn + '.';
  }

  const api = {
    RANKS, SUITS, cardValue, hiLo, handValue, isBlackjack, isPair, shuffle, Shoe,
    trueCount, estimatedEdge, betUnits, basicStrategy, chartCode, deviation, shouldInsure,
    recommend, explain, ACTION_NAMES,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BJ = api;
})(typeof window !== 'undefined' ? window : globalThis);
