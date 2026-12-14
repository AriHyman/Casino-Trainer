/* Casino Trainer UI */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const fmt = (n) => {
    const s = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
    return (n < 0 ? '−$' : '$') + s;
  };
  const sign = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
  const rand = (n) => Math.floor(Math.random() * n);
  const pick = (arr) => arr[rand(arr.length)];
  const shuffle = (arr) => { for (let i = arr.length - 1; i > 0; i--) { const j = rand(i + 1); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };

  const store = {
    get(k, d) { try { const v = localStorage.getItem('ct_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('ct_' + k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
  };

  let toastTimer;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
  }

  // ---------------- Navigation ----------------
  function setupTabs(navId, attr, onChange) {
    const nav = $(navId);
    nav.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      nav.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
      onChange(b.dataset[attr]);
    });
  }
  setupTabs('gameTabs', 'game', (g) => {
    $('bj').classList.toggle('hidden', g !== 'bj');
    $('craps').classList.toggle('hidden', g !== 'craps');
    store.set('game', g);
  });
  function showView(sectionId, view) {
    $(sectionId).querySelectorAll('.view').forEach((v) => v.classList.toggle('hidden', v.id !== view));
    if (view === 'bj-learn') renderChart();
    if (view === 'bj-drill' && !drill.cards) newDrill();
    if (view === 'cr-quiz' && !quiz.cur) newQuiz();
    if (view === 'bj-count' && !tcq.cur) newTCQ();
  }
  setupTabs('bjTabs', 'view', (v) => showView('bj', v));
  setupTabs('crapsTabs', 'view', (v) => showView('craps', v));

  // ---------------- Cards ----------------
  function cardEl(c, big) {
    const d = document.createElement('div');
    if (!c) { d.className = 'card back' + (big ? ' big' : ''); return d; }
    const red = c.suit === '♥' || c.suit === '♦';
    d.className = 'card' + (red ? ' red' : '') + (big ? ' big' : '');
    d.innerHTML = '<span class="r">' + c.rank + '</span><span class="s">' + c.suit + '</span><span class="r2">' + c.rank + '</span>';
    return d;
  }
  function renderCards(el, cards, hideIdx) {
    el.innerHTML = '';
    cards.forEach((c, i) => el.appendChild(cardEl(i === hideIdx ? null : c)));
  }
  function totalLabel(cards) {
    const v = BJ.handValue(cards);
    if (v.soft && v.total < 21) return (v.total - 10) + ' / ' + v.total;
    return String(v.total);
  }

  // ---------------- Blackjack settings ----------------
  const settingIds = ['ruleH17', 'ruleSurr', 'rule65', 'optDev', 'optShowCount', 'optCoach'];
  const savedSettings = store.get('bjSettings', null);
  if (savedSettings) settingIds.forEach((id) => { if (id in savedSettings) $(id).checked = savedSettings[id]; });
  settingIds.forEach((id) => $(id).addEventListener('change', () => {
    const s = {};
    settingIds.forEach((x) => { s[x] = $(x).checked; });
    store.set('bjSettings', s);
    renderBJ();
    renderChartIfVisible();
    $('drillBtns').querySelector('[data-act="R"]').classList.toggle('hidden', !$('ruleSurr').checked);
  }));
  function rules() {
    return { h17: $('ruleH17').checked, surrender: $('ruleSurr').checked, payout65: $('rule65').checked };
  }

  // ---------------- Blackjack: play ----------------
  const bj = {
    shoe: new BJ.Shoe(6, 0.75),
    rc: 0,
    bank: store.get('bjBank', 1000),
    unit: store.get('bjUnit', 10),
    bet: store.get('bjBet', 10),
    phase: 'bet',
    dealer: [],
    holeHidden: true,
    hands: [],
    active: 0,
    insurance: 0,
    stats: store.get('bjStats', { dec: 0, ok: 0, hands: 0 }),
  };
  $('unitSel').value = String(bj.unit);

  function draw(visible) {
    const c = bj.shoe.draw();
    if (visible) bj.rc += BJ.hiLo(c.rank);
    return c;
  }
  function tc() { return BJ.trueCount(bj.rc, bj.shoe.decksRemaining); }

  function saveBJ() {
    store.set('bjBank', bj.bank);
    store.set('bjBet', bj.bet);
    store.set('bjUnit', bj.unit);
    store.set('bjStats', bj.stats);
  }

  function setMsg(html, kind) {
    const m = $('bjMsg');
    m.className = 'feedback ' + (kind || 'info');
    m.innerHTML = html;
  }
  function setCoach(html, kind) {
    const c = $('bjCoach');
    if (!html || !$('optCoach').checked) { c.classList.add('hidden'); return; }
    c.className = 'feedback ' + kind;
    c.innerHTML = html;
  }

  function deal() {
    if (bj.phase !== 'bet' && bj.phase !== 'done') return;
    if (bj.bet > bj.bank) { toast('Not enough bankroll for that bet. Lower it or reset.'); return; }
    if (bj.shoe.needsShuffle) {
      bj.shoe.reset();
      bj.rc = 0;
      toast('New shoe shuffled. Running count resets to 0.');
    }
    bj.bank -= bj.bet;
    bj.insurance = 0;
    bj.holeHidden = true;
    const p1 = draw(true);
    const up = draw(true);
    const p2 = draw(true);
    const hole = draw(false);
    bj.dealer = [up, hole];
    bj.hands = [{ cards: [p1, p2], bet: bj.bet, done: false, result: null, splitAces: false, surrendered: false }];
    bj.active = 0;
    setCoach('');
    if (up.rank === 'A') {
      bj.phase = 'insurance';
      setMsg('Dealer shows an Ace. Insurance costs half your bet and pays 2:1 if the dealer has blackjack.');
      renderBJ();
      return;
    }
    afterInsurance();
  }

  function insure(yes) {
    if (bj.phase !== 'insurance') return;
    const useCount = $('optDev').checked;
    const t = tc();
    const right = useCount ? BJ.shouldInsure(t) : false;
    bj.stats.dec++;
    if (right === yes) {
      bj.stats.ok++;
      setCoach('<b>✓ Good call.</b> ' + (useCount
        ? (right ? 'True count ' + t.toFixed(1) + ' is +3 or higher, so insurance is profitable.' : 'Only take insurance at true count +3 or higher (now ' + t.toFixed(1) + ').')
        : 'Without counting, insurance is a losing side bet (about a 7% house edge). Always decline it, even with a blackjack ("even money").'), 'good');
    } else {
      setCoach('<b>✗ ' + (right ? 'Take insurance here.' : 'Decline insurance.') + '</b> ' + (useCount
        ? 'Insurance is worth it only at true count +3 or higher. The true count is ' + t.toFixed(1) + '.'
        : 'Without counting, insurance is a losing side bet (about a 7% house edge). Always decline it.'), 'bad');
    }
    if (yes) {
      const cost = bj.hands[0].bet / 2;
      if (cost > bj.bank) { toast('Not enough bankroll for insurance.'); }
      else { bj.bank -= cost; bj.insurance = cost; }
    }
    afterInsurance();
  }

  function afterInsurance() {
    const upV = BJ.cardValue(bj.dealer[0].rank);
    const dealerBJ = BJ.isBlackjack(bj.dealer);
    const h = bj.hands[0];
    const playerBJ = BJ.isBlackjack(h.cards);
    if ((upV === 10 || upV === 11) && dealerBJ) {
      revealHole();
      let msg = 'Dealer has blackjack. ';
      let net = 0;
      if (bj.insurance) { bj.bank += bj.insurance * 3; net += bj.insurance * 2; msg += 'Insurance pays ' + fmt(bj.insurance * 2) + '. '; }
      if (playerBJ) { bj.bank += h.bet; h.result = 'Push'; msg += 'You both have blackjack: push.'; }
      else { h.result = 'Lose'; net -= h.bet; }
      h.done = true;
      finishRound(msg, net);
      return;
    }
    if (bj.insurance) setMsg('Dealer doesn\'t have blackjack. Insurance (' + fmt(bj.insurance) + ') loses.');
    if (playerBJ) {
      revealHole();
      const win = rules().payout65 ? h.bet * 1.2 : h.bet * 1.5;
      bj.bank += h.bet + win;
      h.result = 'Blackjack!';
      h.done = true;
      finishRound('Blackjack! Paid ' + (rules().payout65 ? '6:5' : '3:2') + '.', win - (bj.insurance || 0));
      return;
    }
    bj.phase = 'player';
    if (!bj.insurance) setMsg('Your move.');
    renderBJ();
  }

  function available(h) {
    const two = h.cards.length === 2;
    return {
      H: true,
      S: true,
      D: two && !h.splitAces && bj.bank >= h.bet,
      P: two && BJ.isPair(h.cards) && bj.hands.length < 4 && bj.bank >= h.bet,
      R: two && bj.hands.length === 1 && rules().surrender,
    };
  }

  function coachDecision(h, a, avail) {
    const opts = Object.assign(rules(), { canDouble: two(h) && !h.splitAces, canSplit: BJ.isPair(h.cards) && bj.hands.length < 4, canSurrender: avail.R });
    const useDev = $('optDev').checked;
    const t = tc();
    const rec = BJ.recommend(h.cards, bj.dealer[0].rank, opts, t, useDev);
    bj.stats.dec++;
    const label = handLabel(h.cards) + ' vs ' + bj.dealer[0].rank;
    if (rec.action === a) {
      bj.stats.ok++;
      setCoach('<b>✓ ' + BJ.ACTION_NAMES[a] + ' is right</b> with ' + label + '.' + (rec.deviation ? ' Count play: ' + rec.deviation + ' (TC ' + t.toFixed(1) + ').' : ''), 'good');
    } else {
      const why = rec.deviation
        ? 'Count play: ' + rec.deviation + ' (TC ' + t.toFixed(1) + '). Basic strategy would ' + BJ.ACTION_NAMES[rec.basic].toLowerCase() + '.'
        : BJ.explain(h.cards, bj.dealer[0].rank, rec.action, opts);
      setCoach('<b>✗ ' + label + ': the right play is ' + BJ.ACTION_NAMES[rec.action] + '.</b> ' + why, 'bad');
    }
  }
  const two = (h) => h.cards.length === 2;

  function handLabel(cards) {
    const v = BJ.handValue(cards);
    if (BJ.isPair(cards)) return cards[0].rank + ',' + cards[1].rank;
    return (v.soft ? 'soft ' : 'hard ') + v.total;
  }

  function act(a) {
    if (bj.phase !== 'player') return;
    const h = bj.hands[bj.active];
    const avail = available(h);
    if (!avail[a]) { toast(a === 'D' || a === 'P' ? 'You can\'t do that here (or not enough bankroll).' : 'Not available.'); return; }
    coachDecision(h, a, avail);
    if (a === 'H') {
      h.cards.push(draw(true));
      checkHand(h);
    } else if (a === 'S') {
      h.done = true;
    } else if (a === 'D') {
      bj.bank -= h.bet;
      h.bet *= 2;
      h.cards.push(draw(true));
      checkHand(h);
      h.done = true;
    } else if (a === 'P') {
      bj.bank -= h.bet;
      const moved = h.cards.pop();
      const aces = moved.rank === 'A';
      const nh = { cards: [moved], bet: h.bet, done: false, result: null, splitAces: aces, surrendered: false };
      h.splitAces = aces;
      h.cards.push(draw(true));
      nh.cards.push(draw(true));
      bj.hands.splice(bj.active + 1, 0, nh);
      if (aces) { h.done = true; nh.done = true; }
      else { checkHand(h); checkHand(nh); }
    } else if (a === 'R') {
      h.surrendered = true;
      h.done = true;
    }
    advance();
  }

  function checkHand(h) {
    const v = BJ.handValue(h.cards).total;
    if (v > 21) { h.done = true; h.result = 'Bust'; }
    else if (v === 21) h.done = true;
  }

  function advance() {
    while (bj.active < bj.hands.length && bj.hands[bj.active].done) bj.active++;
    if (bj.active >= bj.hands.length) dealerPlay();
    else renderBJ();
  }

  function revealHole() {
    if (bj.holeHidden) {
      bj.holeHidden = false;
      bj.rc += BJ.hiLo(bj.dealer[1].rank);
    }
  }

  function dealerPlay() {
    revealHole();
    const live = bj.hands.some((h) => !h.surrendered && BJ.handValue(h.cards).total <= 21);
    if (live) {
      for (;;) {
        const v = BJ.handValue(bj.dealer);
        if (v.total < 17 || (rules().h17 && v.total === 17 && v.soft)) bj.dealer.push(draw(true));
        else break;
      }
    }
    settle();
  }

  function settle() {
    const dv = BJ.handValue(bj.dealer).total;
    const dBust = dv > 21;
    let net = -bj.insurance;
    for (const h of bj.hands) {
      const pv = BJ.handValue(h.cards).total;
      if (h.surrendered) { bj.bank += h.bet / 2; net -= h.bet / 2; h.result = 'Surrendered'; }
      else if (pv > 21) { net -= h.bet; h.result = 'Bust'; }
      else if (dBust || pv > dv) { bj.bank += h.bet * 2; net += h.bet; h.result = 'Win'; }
      else if (pv === dv) { bj.bank += h.bet; h.result = 'Push'; }
      else { net -= h.bet; h.result = 'Lose'; }
    }
    finishRound(dBust ? 'Dealer busts with ' + dv + '.' : 'Dealer has ' + dv + '.', net);
  }

  function finishRound(msg, net) {
    bj.phase = 'done';
    bj.stats.hands++;
    const kind = net > 0 ? 'good' : net < 0 ? 'bad' : 'info';
    let extra = '';
    if ($('optShowCount').checked) {
      const t = tc();
      extra = '<br><span class="muted">True count is now ' + t.toFixed(1) + '. Count bet: ' + BJ.betUnits(t) + ' unit' + (BJ.betUnits(t) > 1 ? 's' : '') + ' (' + fmt(BJ.betUnits(t) * bj.unit) + ').</span>';
    }
    setMsg(msg + ' <b>' + (net >= 0 ? 'You ' + (net > 0 ? 'win ' + fmt(net) : 'break even') : 'You lose ' + fmt(-net)) + '.</b>' + extra, kind);
    saveBJ();
    renderBJ();
  }

  function renderBJ() {
    // Dealer
    renderCards($('dealerHand'), bj.dealer, bj.holeHidden ? 1 : -1);
    $('dealerTotal').textContent = bj.dealer.length
      ? (bj.holeHidden ? totalLabel([bj.dealer[0]]) : totalLabel(bj.dealer))
      : '';
    // Player
    const wrap = $('playerHands');
    wrap.innerHTML = '';
    bj.hands.forEach((h, i) => {
      const div = document.createElement('div');
      div.className = 'player-hand' + (bj.phase === 'player' && i === bj.active ? ' active' : '');
      const lab = document.createElement('div');
      lab.className = 'label';
      let res = '';
      if (h.result) {
        const cls = /Win|Blackjack/.test(h.result) ? 'win' : /Push/.test(h.result) ? 'push' : 'lose';
        res = ' <span class="result ' + cls + '">' + h.result + '</span>';
      }
      lab.innerHTML = (bj.hands.length > 1 ? 'Hand ' + (i + 1) + ' · ' : '') + fmt(h.bet) + ' <span class="total">' + totalLabel(h.cards) + '</span>' + res;
      const hd = document.createElement('div');
      hd.className = 'hand';
      renderCards(hd, h.cards, -1);
      div.appendChild(lab);
      div.appendChild(hd);
      wrap.appendChild(div);
    });
    // Controls
    $('insuranceBtns').classList.toggle('hidden', bj.phase !== 'insurance');
    $('actionBtns').classList.toggle('hidden', bj.phase !== 'player');
    $('betControls').classList.toggle('hidden', !(bj.phase === 'bet' || bj.phase === 'done'));
    if (bj.phase === 'player') {
      const av = available(bj.hands[bj.active]);
      $('actionBtns').querySelectorAll('button').forEach((b) => {
        b.disabled = !av[b.dataset.act];
        if (b.dataset.act === 'R') b.classList.toggle('hidden', !rules().surrender);
      });
    }
    $('betVal').textContent = fmt(bj.bet);
    // Count
    const show = $('optShowCount').checked;
    $('countPanel').classList.toggle('hidden', !show);
    $('countHidden').classList.toggle('hidden', show);
    const t = tc();
    const rcEl = $('cRC');
    rcEl.textContent = sign(bj.rc) || '0';
    rcEl.className = 'v ' + (bj.rc > 0 ? 'pos' : bj.rc < 0 ? 'neg' : '');
    $('cDecks').textContent = bj.shoe.decksRemaining.toFixed(1);
    const tcEl = $('cTC');
    tcEl.textContent = (t > 0 ? '+' : '') + t.toFixed(1);
    tcEl.className = 'v ' + (t >= 1 ? 'pos' : t <= -1 ? 'neg' : '');
    const edge = BJ.estimatedEdge(t, rules());
    const eEl = $('cEdge');
    eEl.textContent = (edge > 0 ? '+' : '') + edge.toFixed(1) + '%';
    eEl.className = 'v ' + (edge > 0 ? 'pos' : 'neg');
    $('cBet').textContent = BJ.betUnits(t) + 'u';
    // Stats
    $('bjBank').textContent = fmt(bj.bank);
    $('bjAcc').textContent = bj.stats.dec ? Math.round(100 * bj.stats.ok / bj.stats.dec) + '%' : '–';
    $('bjHands').textContent = bj.stats.hands;
  }

  $('dealBtn').addEventListener('click', deal);
  $('actionBtns').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) act(b.dataset.act); });
  $('insuranceBtns').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) insure(b.dataset.ins === 'yes'); });
  $('betDown').addEventListener('click', () => { bj.bet = Math.max(bj.unit, bj.bet - bj.unit); renderBJ(); });
  $('betUp').addEventListener('click', () => { bj.bet = Math.min(bj.unit * 20, bj.bet + bj.unit); renderBJ(); });
  $('betSuggest').addEventListener('click', () => {
    bj.bet = BJ.betUnits(tc()) * bj.unit;
    toast('True count ' + tc().toFixed(1) + ' → ' + BJ.betUnits(tc()) + ' unit bet');
    renderBJ();
  });
  $('unitSel').addEventListener('change', (e) => { bj.unit = Number(e.target.value); bj.bet = bj.unit; saveBJ(); renderBJ(); });
  $('peekCount').addEventListener('click', () => toast('Running count ' + (sign(bj.rc) || '0') + ', true count ' + tc().toFixed(1)));
  $('bjReset').addEventListener('click', () => {
    if (bj.phase === 'player' || bj.phase === 'insurance') { toast('Finish the hand first.'); return; }
    bj.bank = 1000; bj.shoe.reset(); bj.rc = 0; bj.stats = { dec: 0, ok: 0, hands: 0 };
    bj.dealer = []; bj.hands = []; bj.phase = 'bet';
    setMsg('Fresh shoe and $1,000 bankroll. Set your bet and tap Deal.');
    setCoach('');
    saveBJ();
    renderBJ();
  });

  // ---------------- Blackjack: strategy drill ----------------
  const drill = { cards: null, up: null, tc: 0, answered: false, stats: store.get('drillStats', { n: 0, ok: 0, streak: 0, best: 0, miss: {} }) };
  const TEN = ['10', 'J', 'Q', 'K'];
  const suit = () => pick(BJ.SUITS);
  const rankOf = (v) => (v === 11 ? 'A' : v === 10 ? pick(TEN) : String(v));
  const mk = (v) => ({ rank: rankOf(v), suit: suit() });
  const upOf = (v) => (v === 11 ? 'A' : v === 10 ? pick(TEN) : String(v));
  const randomUp = () => pick(BJ.RANKS);

  function hardHand(total) {
    const opts = [];
    for (let a = 2; a <= 10; a++) { const b = total - a; if (b >= 2 && b <= 10 && a !== b) opts.push([a, b]); }
    if (!opts.length) return null;
    const [a, b] = pick(opts);
    return [mk(a), mk(b)];
  }

  // Spots people commonly get wrong: [kind, key, dealer]
  const TOUGH = [
    ['hard', 12, 2], ['hard', 12, 3], ['hard', 12, 4], ['hard', 16, 10], ['hard', 15, 10], ['hard', 16, 9], ['hard', 13, 2],
    ['hard', 11, 11], ['hard', 10, 10], ['hard', 9, 2], ['hard', 9, 7], ['hard', 8, 6], ['hard', 17, 11],
    ['soft', 18, 9], ['soft', 18, 10], ['soft', 18, 2], ['soft', 18, 3], ['soft', 17, 2], ['soft', 19, 6], ['soft', 13, 4], ['soft', 15, 4],
    ['pair', 9, 7], ['pair', 9, 11], ['pair', 4, 5], ['pair', 2, 7], ['pair', 3, 3], ['pair', 6, 2], ['pair', 7, 8],
    ['pair', 8, 10], ['pair', 8, 11], ['pair', 10, 6], ['pair', 5, 9],
  ];
  // Deviation spots: [kind, key, dealer, index]
  const DEV_SPOTS = [
    ['hard', 16, 10, 0], ['hard', 15, 10, 4], ['pair', 10, 5, 5], ['pair', 10, 6, 4], ['hard', 10, 10, 4],
    ['hard', 12, 3, 2], ['hard', 12, 2, 3], ['hard', 11, 11, 1], ['hard', 9, 2, 1], ['hard', 10, 11, 4],
    ['hard', 9, 7, 3], ['hard', 16, 9, 5], ['hard', 13, 2, -1], ['hard', 12, 4, 0], ['hard', 12, 5, -2],
    ['hard', 12, 6, -1], ['hard', 13, 3, -2], ['hard', 14, 10, 3], ['hard', 15, 9, 2], ['hard', 15, 11, 1],
  ];

  function buildSpot(kind, key) {
    if (kind === 'pair') return [mk(key), mk(key)];
    if (kind === 'soft') return [mk(11), mk(key - 11)];
    return hardHand(key);
  }

  function newDrill() {
    const focus = $('drillFocus').value;
    let kind, key, dv = null, idx = null;
    if (focus === 'tough') { [kind, key, dv] = pick(TOUGH); }
    else if (focus === 'dev') { [kind, key, dv, idx] = pick(DEV_SPOTS); }
    else {
      kind = focus === 'all' ? pick(['hard', 'hard', 'soft', 'pair']) : focus;
      if (kind === 'hard') key = 5 + rand(13); // 5..17
      else if (kind === 'soft') key = 13 + rand(8); // A2..A9
      else key = 2 + rand(10); // 2..11
    }
    drill.cards = buildSpot(kind, key);
    if (!drill.cards) return newDrill();
    drill.up = dv ? upOf(dv) : randomUp();
    drill.dev = focus === 'dev';
    drill.tc = drill.dev ? idx + pick([-2, -1, 0, 1, 2]) : 0;
    drill.answered = false;
    renderCards($('drillDealer'), [{ rank: drill.up, suit: suit() }], -1);
    renderCards($('drillPlayer'), drill.cards, -1);
    $('drillTotal').textContent = totalLabel(drill.cards);
    $('drillTC').innerHTML = drill.dev ? 'True count: <b>' + (drill.tc > 0 ? '+' : '') + drill.tc + '</b>' : '';
    $('drillFeedback').className = 'feedback info';
    $('drillFeedback').textContent = drill.dev ? 'Count is ' + (drill.tc > 0 ? '+' : '') + drill.tc + '. Does it change the play?' : 'What\'s the right play?';
    $('drillNext').classList.add('hidden');
    $('drillBtns').querySelectorAll('button').forEach((b) => { b.disabled = false; });
    $('drillBtns').querySelector('[data-act="R"]').classList.toggle('hidden', !rules().surrender);
  }

  function answerDrill(a) {
    if (drill.answered) return;
    drill.answered = true;
    const opts = Object.assign(rules(), { canDouble: true, canSplit: true, canSurrender: true });
    const rec = BJ.recommend(drill.cards, drill.up, opts, drill.tc, drill.dev);
    const label = handLabel(drill.cards) + ' vs ' + drill.up;
    const s = drill.stats;
    s.n++;
    const fb = $('drillFeedback');
    if (a === rec.action) {
      s.ok++; s.streak++; s.best = Math.max(s.best, s.streak);
      fb.className = 'feedback good';
      fb.innerHTML = '<b>✓ ' + BJ.ACTION_NAMES[a] + '.</b> ' + (rec.deviation ? rec.deviation + '.' : BJ.explain(drill.cards, drill.up, rec.action, opts));
      setTimeout(() => { if (drill.answered) newDrill(); }, 1300);
    } else {
      s.streak = 0;
      s.miss[label] = (s.miss[label] || 0) + 1;
      fb.className = 'feedback bad';
      const why = rec.deviation
        ? rec.deviation + '.'
        : (drill.dev ? 'The count doesn\'t reach the index, so play basic strategy. ' : '') + BJ.explain(drill.cards, drill.up, rec.action, opts);
      fb.innerHTML = '<b>✗ ' + label + ': ' + BJ.ACTION_NAMES[rec.action] + '.</b> ' + why;
      $('drillNext').classList.remove('hidden');
    }
    $('drillBtns').querySelectorAll('button').forEach((b) => { b.disabled = true; });
    store.set('drillStats', s);
    renderDrillStats();
  }

  function renderDrillStats() {
    const s = drill.stats;
    $('dStreak').textContent = s.streak;
    $('dBest').textContent = s.best;
    $('dAcc').textContent = s.n ? Math.round(100 * s.ok / s.n) + '%' : '–';
    const top = Object.entries(s.miss).sort((a, b) => b[1] - a[1]).slice(0, 6);
    $('dMisses').innerHTML = top.length ? top.map(([k, v]) => k + ' <span class="lose">×' + v + '</span>').join(' · ') : 'None yet.';
  }

  $('drillBtns').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && !b.disabled) answerDrill(b.dataset.act); });
  $('drillNext').addEventListener('click', newDrill);
  $('drillFocus').addEventListener('change', newDrill);

  // ---------------- Blackjack: count drill ----------------
  const cd = { seq: [], answer: 0, val: 0, timer: null };
  function startCountDrill() {
    clearInterval(cd.timer);
    const n = Number($('cdN').value);
    const group = Number($('cdGroup').value);
    const speed = Number($('cdSpeed').value);
    const shoe = new BJ.Shoe(n === 52 ? 1 : 6, 1);
    cd.seq = [];
    for (let i = 0; i < n; i++) cd.seq.push(shoe.draw());
    cd.answer = cd.seq.reduce((s, c) => s + BJ.hiLo(c.rank), 0);
    cd.val = 0;
    $('cdVal').textContent = '0';
    $('cdAnswer').classList.add('hidden');
    $('cdFeedback').classList.add('hidden');
    $('cdStart').classList.add('hidden');
    let i = 0;
    const flash = $('cdFlash');
    const step = () => {
      if (i >= cd.seq.length) {
        clearInterval(cd.timer);
        flash.innerHTML = '<span class="muted">What\'s the running count?</span>';
        $('cdAnswer').classList.remove('hidden');
        return;
      }
      flash.innerHTML = '';
      const chunk = cd.seq.slice(i, i + group);
      chunk.forEach((c) => flash.appendChild(cardEl(c, group === 1)));
      i += group;
    };
    step();
    cd.timer = setInterval(step, speed);
  }
  function checkCount() {
    const ok = cd.val === cd.answer;
    const fb = $('cdFeedback');
    fb.classList.remove('hidden');
    fb.className = 'feedback ' + (ok ? 'good' : 'bad');
    const plus = cd.seq.filter((c) => BJ.hiLo(c.rank) === 1).length;
    const minus = cd.seq.filter((c) => BJ.hiLo(c.rank) === -1).length;
    fb.innerHTML = (ok ? '<b>✓ Correct: ' + (sign(cd.answer) || '0') + '.</b>' : '<b>✗ It was ' + (sign(cd.answer) || '0') + '</b> (you said ' + (sign(cd.val) || '0') + ').') +
      ' There were ' + plus + ' low cards (+1) and ' + minus + ' high cards (−1).' +
      (cd.seq.length === 52 ? ' A full deck always counts back to 0, which makes a good self-check.' : '') +
      '<br><span class="muted">Tip: cancel pairs. A low card and a high card together add 0, so you can skip them.</span>';
    $('cdAnswer').classList.add('hidden');
    $('cdStart').classList.remove('hidden');
    $('cdStart').textContent = 'Go again';
  }
  $('cdStart').addEventListener('click', startCountDrill);
  $('cdMinus').addEventListener('click', () => { cd.val--; $('cdVal').textContent = sign(cd.val) || '0'; });
  $('cdPlus').addEventListener('click', () => { cd.val++; $('cdVal').textContent = sign(cd.val) || '0'; });
  $('cdCheck').addEventListener('click', checkCount);

  // True count quiz
  const tcq = { cur: null };
  function newTCQ() {
    const decks = pick([1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5]);
    let t = rand(11) - 4; // -4..6
    if ((t * decks) % 1 !== 0) t += 1;
    const rc = t * decks;
    const opts = new Set([t]);
    [rc, t + 1, t - 1, t + 2, t - 2, Math.round(rc / 6)].forEach((x) => { if (opts.size < 4) opts.add(x); });
    tcq.cur = { t, rc, decks };
    $('tcQ').innerHTML = 'Running count <b>' + (sign(rc) || '0') + '</b> with <b>' + decks + '</b> deck' + (decks === 1 ? '' : 's') + ' left. True count?';
    const box = $('tcOpts');
    box.innerHTML = '';
    shuffle([...opts]).forEach((o) => {
      const b = document.createElement('button');
      b.className = 'btn';
      b.textContent = (o > 0 ? '+' : '') + o;
      b.dataset.v = o;
      box.appendChild(b);
    });
    $('tcFeedback').classList.add('hidden');
    $('tcNext').classList.add('hidden');
  }
  $('tcOpts').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !tcq.cur || tcq.cur.done) return;
    tcq.cur.done = true;
    const v = Number(b.dataset.v);
    const { t, rc, decks } = tcq.cur;
    $('tcOpts').querySelectorAll('button').forEach((x) => {
      if (Number(x.dataset.v) === t) x.classList.add('right');
      else if (x === b) x.classList.add('wrong');
    });
    const fb = $('tcFeedback');
    fb.classList.remove('hidden');
    fb.className = 'feedback ' + (v === t ? 'good' : 'bad');
    fb.innerHTML = (v === t ? '<b>✓ Right.</b> ' : '<b>✗ Not quite.</b> ') + (sign(rc) || '0') + ' ÷ ' + decks + ' = ' + (t > 0 ? '+' : '') + t + '. Bet ' + BJ.betUnits(t) + ' unit' + (BJ.betUnits(t) > 1 ? 's' : '') + '; your edge is about ' + BJ.estimatedEdge(t, rules()).toFixed(1) + '%.';
    $('tcNext').classList.remove('hidden');
  });
  $('tcNext').addEventListener('click', newTCQ);

  // ---------------- Blackjack: chart ----------------
  const DEALER = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  function chartTable(el, rows, kind) {
    let html = '<tr><th></th>' + DEALER.map((d) => '<th>' + (d === 11 ? 'A' : d) + '</th>').join('') + '</tr>';
    for (const [label, key] of rows) {
      html += '<tr><th>' + label + '</th>';
      for (const d of DEALER) {
        const c = BJ.chartCode(kind, key, d, rules());
        html += '<td class="c-' + c + '">' + c + '</td>';
      }
      html += '</tr>';
    }
    el.innerHTML = html;
  }
  function renderChart() {
    const hard = [['5–8', 8]];
    for (let t = 9; t <= 16; t++) hard.push([String(t), t]);
    hard.push(['17+', 17]);
    chartTable($('chartHard'), hard, 'hard');
    const soft = [];
    for (let t = 13; t <= 20; t++) soft.push(['A,' + (t - 11), t]);
    chartTable($('chartSoft'), soft, 'soft');
    const pairs = [];
    for (let v = 2; v <= 10; v++) pairs.push([v + ',' + v, v]);
    pairs.push(['A,A', 11]);
    chartTable($('chartPair'), pairs, 'pair');
    const r = rules();
    $('chartRules').textContent = '4–8 decks, dealer ' + (r.h17 ? 'hits' : 'stands on') + ' soft 17, double after split, ' +
      (r.surrender ? 'late surrender' : 'no surrender') + '. Change these in the rules settings above.' +
      (r.h17 && r.surrender ? ' R on hard 17 vs A means surrender, else stand. R on 8,8 vs A means surrender, else split.' : '');
    const devRows = [
      ['Insurance', 'Take it', 'TC ≥ +3'],
      ['16 vs 10', 'Stand', 'TC ≥ 0 (no surrender)'],
      ['15 vs 10', 'Stand', 'TC ≥ +4 (no surrender)'],
      ['10,10 vs 5', 'Split', 'TC ≥ +5'],
      ['10,10 vs 6', 'Split', 'TC ≥ +4'],
      ['10 vs 10', 'Double', 'TC ≥ +4'],
      ['12 vs 3', 'Stand', 'TC ≥ +2'],
      ['12 vs 2', 'Stand', 'TC ≥ +3'],
      ['11 vs A', 'Double', 'TC ≥ +1 (S17)'],
      ['9 vs 2', 'Double', 'TC ≥ +1'],
      ['10 vs A', 'Double', 'TC ≥ +4'],
      ['9 vs 7', 'Double', 'TC ≥ +3'],
      ['16 vs 9', 'Stand', 'TC ≥ +5 (no surrender)'],
      ['13 vs 2', 'Hit', 'TC below −1'],
      ['12 vs 4', 'Hit', 'TC below 0'],
      ['12 vs 5', 'Hit', 'TC below −2'],
      ['12 vs 6', 'Hit', 'TC below −1'],
      ['13 vs 3', 'Hit', 'TC below −2'],
      ['14 vs 10', 'Surrender', 'TC ≥ +3'],
      ['15 vs 10', 'Surrender', 'TC ≥ 0 (hit below)'],
      ['15 vs 9', 'Surrender', 'TC ≥ +2'],
      ['15 vs A', 'Surrender', 'TC ≥ +1 (S17)'],
    ];
    $('devTable').innerHTML = '<tr><th>Hand</th><th>Play</th><th>When</th></tr>' + devRows.map((r2) => '<tr><td>' + r2[0] + '</td><td>' + r2[1] + '</td><td>' + r2[2] + '</td></tr>').join('');
  }
  function renderChartIfVisible() { if (!$('bj-learn').classList.contains('hidden')) renderChart(); }

  // ---------------- Craps: play ----------------
  const C = CRAPS;
  let cr = store.get('crState', null) || C.newState(1000);
  let crRolls = store.get('crRolls', 0);
  let chip = 10;

  const LINE = [
    { k: 'pass', n: 'Pass Line', cls: 'line' },
    { k: 'dontPass', n: 'Don\'t Pass', cls: 'line' },
    { k: 'passOdds', n: 'Pass Odds' },
    { k: 'dontOdds', n: 'Lay Odds' },
    { k: 'come', n: 'Come' },
    { k: 'field', n: 'Field' },
  ];
  const PLACE = C.POINTS.map((n) => ({ k: 'place' + n, n: 'Place ' + n, sub: C.PLACE_PAY[n].join(':') }));
  const PROPS = [
    { k: 'hard4', n: 'Hard 4', sub: '7:1' }, { k: 'hard6', n: 'Hard 6', sub: '9:1' },
    { k: 'hard8', n: 'Hard 8', sub: '9:1' }, { k: 'hard10', n: 'Hard 10', sub: '7:1' },
    { k: 'any7', n: 'Any 7', sub: '4:1' }, { k: 'anyCraps', n: 'Any Craps', sub: '7:1' },
  ];

  function edgeBadge(e) {
    const cls = e < 2 ? 'e0' : e < 5 ? 'e1' : 'e2';
    return '<span class="edge-badge ' + cls + '">' + (e === 0 ? '0%' : e.toFixed(e < 10 ? 2 : 1) + '%') + '</span>';
  }

  function renderBetGrid(el, defs) {
    el.innerHTML = '';
    for (const d of defs) {
      const amt = cr.bets[d.k];
      const reason = C.canPlace(cr, d.k);
      const b = document.createElement('button');
      b.className = 'bet-cell' + (d.cls ? ' ' + d.cls : '') + (amt ? ' has' : '') + (reason && !amt ? ' disabled' : '');
      b.dataset.k = d.k;
      let label = d.n;
      if (d.k === 'pass' && cr.point !== null && amt) label += ' (point ' + cr.point + ')';
      if (d.k === 'passOdds' && cr.point !== null && cr.bets.pass) label += ' · max ' + fmt(C.maxOdds(cr));
      if (d.k === 'dontOdds' && cr.point !== null && cr.bets.dontPass) label += ' · max ' + fmt(C.maxLay(cr));
      b.innerHTML = '<span class="bn">' + label + '</span>' + (d.sub ? '<span class="muted" style="font-size:.72rem">pays ' + d.sub + '</span>' : '') +
        edgeBadge(C.BET_EDGE[d.k]) + '<span class="amt">' + (amt ? fmt(amt) : '') + '</span>';
      el.appendChild(b);
    }
  }

  function removable(k) {
    if (k === 'pass' && cr.point !== null) return false; // contract bet
    return true;
  }

  function placeBet(k) {
    if ($('removeMode').checked) {
      if (!cr.bets[k]) return;
      if (!removable(k)) { toast('A Pass Line bet can\'t come down once the point is set.'); return; }
      if (k === 'pass' && cr.bets.passOdds) { cr.bankroll += cr.bets.passOdds; cr.bets.passOdds = 0; }
      if (k === 'dontPass' && cr.bets.dontOdds) { cr.bankroll += cr.bets.dontOdds; cr.bets.dontOdds = 0; }
      cr.bankroll += cr.bets[k];
      cr.bets[k] = 0;
      renderCraps();
      return;
    }
    const reason = C.canPlace(cr, k);
    if (reason) { toast(reason); return; }
    let amt = chip;
    if (k === 'passOdds') amt = Math.min(amt, C.maxOdds(cr) - cr.bets.passOdds);
    if (k === 'dontOdds') amt = Math.min(amt, C.maxLay(cr) - cr.bets.dontOdds);
    if (amt <= 0) { toast('That\'s the table maximum for odds.'); return; }
    if (amt > cr.bankroll) { toast('Not enough bankroll.'); return; }
    cr.bankroll -= amt;
    cr.bets[k] += amt;
    renderCraps();
  }

  function addComeOdds(n, max) {
    const cp = cr.comePoints[n];
    if (!cp) return;
    const limit = C.MAX_ODDS[n] * cp.bet;
    const amt = max ? limit - cp.odds : Math.min(chip, limit - cp.odds);
    if (amt <= 0) { toast('Max odds already on the ' + n + '.'); return; }
    if (amt > cr.bankroll) { toast('Not enough bankroll.'); return; }
    cr.bankroll -= amt;
    cp.odds += amt;
    renderCraps();
  }

  function pipsHTML(v) {
    const map = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
    let h = '';
    for (let i = 0; i < 9; i++) h += map[v].includes(i) ? '<span class="pip"></span>' : '<span></span>';
    return h;
  }
  function renderDice(d, anim) {
    const el = $('dice');
    el.innerHTML = '';
    d.forEach((v) => {
      const x = document.createElement('div');
      x.className = 'die' + (anim ? ' roll' : '');
      x.innerHTML = pipsHTML(v);
      el.appendChild(x);
    });
  }

  function onTable() {
    let total = 0, weighted = 0;
    for (const [k, v] of Object.entries(cr.bets)) { total += v; weighted += v * C.BET_EDGE[k]; }
    for (const cp of Object.values(cr.comePoints)) { total += cp.bet + cp.odds; weighted += cp.bet * 1.41; }
    return { total, edge: total ? weighted / total : null };
  }

  function coachCraps() {
    const b = cr.bets;
    const tips = [];
    const props = b.hard4 + b.hard6 + b.hard8 + b.hard10 + b.any7 + b.anyCraps;
    if (props) tips.push('Your center bets carry 9–17% house edges. Over time they cost about 10× more per dollar than the Pass Line.');
    if (cr.point !== null && b.pass && b.passOdds < C.maxOdds(cr)) tips.push('Take odds behind your Pass Line (up to ' + fmt(C.maxOdds(cr)) + '). They\'re paid at true odds with 0% house edge.');
    if (cr.point !== null && b.dontPass && !b.dontOdds) tips.push('You can lay odds on Don\'t Pass. Those also carry 0% house edge.');
    if (b.place4 || b.place10) tips.push('Place 4/10 has a 6.67% edge. Buying the 4/10 (1.67%) or a Come bet with odds is better.');
    if (b.place5 || b.place9) tips.push('Place 5/9 has a 4% edge. Place 6/8 is much better at 1.52%.');
    if (b.place6 % 6 || b.place8 % 6) tips.push('Bet Place 6/8 in multiples of $6 so the 7:6 payout comes out even (casinos round down).');
    if (!onTable().total) tips.push(cr.point === null ? 'Start with the Pass Line (1.41%) or Don\'t Pass (1.36%).' : 'A point is on. Wait for the next come-out to make a Pass bet, or make a Come bet now.');
    const el = $('crCoach');
    el.classList.toggle('hidden', !!coach);
    el.innerHTML = tips.length ? '💡 ' + tips[0] : '👍 Nice. Low-edge bets only.';
  }

  function renderCraps() {
    const p = $('puck');
    p.className = 'puck ' + (cr.point !== null ? 'on' : 'off');
    p.textContent = cr.point !== null ? 'ON ' + cr.point : 'OFF';
    renderBetGrid($('lineBets'), LINE);
    renderBetGrid($('placeBets'), PLACE);
    renderBetGrid($('propBets'), PROPS);
    const cps = Object.entries(cr.comePoints);
    const box = $('comePts');
    if (!cps.length) box.innerHTML = 'No come bets on numbers.';
    else {
      box.innerHTML = '';
      for (const [n, cp] of cps) {
        const row = document.createElement('div');
        row.className = 'row spread';
        row.style.padding = '4px 0';
        row.innerHTML = '<span><b>Come ' + n + '</b>: ' + fmt(cp.bet) + (cp.odds ? ' + ' + fmt(cp.odds) + ' odds' : '') + ' <span class="muted">(max odds ' + fmt(C.MAX_ODDS[n] * cp.bet) + ')</span></span>';
        const btns = document.createElement('span');
        btns.className = 'row';
        const add = document.createElement('button');
        add.className = 'btn small ghost';
        add.textContent = '+ odds';
        add.onclick = () => addComeOdds(Number(n), false);
        const mx = document.createElement('button');
        mx.className = 'btn small ghost';
        mx.textContent = 'Max';
        mx.onclick = () => addComeOdds(Number(n), true);
        btns.append(add, mx);
        row.appendChild(btns);
        box.appendChild(row);
      }
    }
    $('crBank').textContent = fmt(cr.bankroll);
    const t = onTable();
    $('crAction').textContent = fmt(t.total);
    $('crEdge').textContent = t.edge === null ? '–' : t.edge.toFixed(2) + '%';
    $('crRolls').textContent = crRolls;
    coachCraps();
    renderCoach();
    store.set('crState', cr);
    store.set('crRolls', crRolls);
  }

  let rolling = false;
  let lastRoll = null;
  function roll() {
    if (rolling) return;
    rolling = true;
    const dice = C.rollDice();
    renderDice(dice, true);
    setTimeout(() => {
      const res = C.resolveRoll(cr, dice);
      crRolls++;
      const msg = $('crMsg');
      msg.className = 'feedback ' + (res.net > 0 ? 'good' : res.net < 0 ? 'bad' : 'info');
      msg.innerHTML = '<b>' + res.total + (res.hard && [4, 6, 8, 10].includes(res.total) ? ' (the hard way)' : '') + '.</b> ' + res.msg +
        (res.events.length ? ' <b>Net ' + (res.net >= 0 ? '+' : '') + fmt(res.net) + '</b>' : '');
      const log = $('crLog');
      const entry = document.createElement('div');
      entry.className = 'entry';
      entry.innerHTML = '🎲 <b>' + dice[0] + ' + ' + dice[1] + ' = ' + res.total + '</b> · ' + res.msg +
        (res.events.length ? '<br>' + res.events.map((e) => '<span class="' + (e.result === 'win' ? 'win' : e.result === 'lose' ? 'lose' : 'push') + '">' + e.text + '</span>').join(' · ') : '');
      log.prepend(entry);
      lastRoll = { html: '🎲 <b>Last roll: ' + res.total + '</b> (' + dice[0] + '+' + dice[1] + '). ' + (res.events.length ? res.events.map((e) => e.text).join(' · ') + '. <b>Net ' + (res.net >= 0 ? '+' : '') + fmt(res.net) + '</b>' : res.msg), kind: res.net > 0 ? 'good' : res.net < 0 ? 'bad' : 'info' };
      while (log.children.length > 40) log.lastChild.remove();
      rolling = false;
      renderCraps();
    }, 380);
  }

  $('chips').addEventListener('click', (e) => {
    const b = e.target.closest('.chip');
    if (!b) return;
    chip = Number(b.dataset.v);
    $('chips').querySelectorAll('.chip').forEach((x) => x.classList.toggle('sel', x === b));
  });
  ['lineBets', 'placeBets', 'propBets'].forEach((id) => $(id).addEventListener('click', (e) => {
    const b = e.target.closest('.bet-cell');
    if (b) placeBet(b.dataset.k);
  }));
  $('rollBtn').addEventListener('click', roll);
  $('clearBets').addEventListener('click', () => {
    for (const k of Object.keys(cr.bets)) {
      if (!cr.bets[k] || !removable(k)) continue;
      if (k === 'passOdds' && cr.point !== null && cr.bets.pass) { /* odds can come down */ }
      cr.bankroll += cr.bets[k];
      cr.bets[k] = 0;
    }
    toast(cr.point !== null && cr.bets.pass ? 'Removable bets returned. The Pass Line stays until the point resolves.' : 'Bets returned to your bankroll.');
    renderCraps();
  });
  $('crReset').addEventListener('click', () => {
    cr = C.newState(1000);
    crRolls = 0;
    if (coach) { coach.start = 1000; store.set('coach', coach); }
    lastRoll = null;
    $('crLog').innerHTML = '';
    $('crMsg').className = 'feedback info';
    $('crMsg').textContent = 'Come-out roll. Put a bet on the Pass Line (or Don\'t Pass) and roll.';
    renderCraps();
  });

  // ---------------- Craps: coach ----------------
  const K = COACH;
  let coach = store.get('coach', null); // { strat, unit, odds, start, stop, goal, plan }
  const wiz = { buyin: 300, min: 10, goal: 'pass' };
  const oddsLabel = (m) => (m === 'max' ? '3-4-5×' : m + '×');
  const parseOdds = (v) => (v === 'max' ? 'max' : Number(v));

  function renderStratCards() {
    $('stratCards').innerHTML = Object.entries(K.STRATEGIES).map(([k, s]) =>
      '<button class="strat" data-s="' + k + '"><span class="tag">' + s.tag + '</span><b>' + s.name + '</b>' +
      '<span class="muted">' + s.blurb + '</span>' +
      '<span class="muted">House edge with max odds: <b>' + s.edge.max + '%</b>' + (s.edgeNote ? ' (' + s.edgeNote + ')' : '') + ' · Action: ' + s.action + '</span></button>').join('');
  }

  function showCoach(mode) {
    $('coachPick').classList.toggle('hidden', mode !== 'pick');
    $('coachWizard').classList.toggle('hidden', mode !== 'wizard');
    $('coachActive').classList.toggle('hidden', mode !== 'active');
  }

  function startCoach(c) {
    coach = c;
    store.set('coach', coach);
    showCoach('active');
    renderCraps();
    $('coachPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function sessionNet() {
    return Math.round((cr.bankroll + onTable().total - coach.start) * 100) / 100;
  }

  function renderCoach() {
    if (!coach) return;
    const s = K.STRATEGIES[coach.strat];
    $('cName').textContent = s.name;
    $('cEdgeLine').textContent = 'House edge ≈ ' + s.edge[coach.odds] + '% with ' + oddsLabel(coach.odds) + ' odds' + (s.edgeNote ? ' (' + s.edgeNote + ')' : '');
    $('cUnit').value = String(coach.unit);
    $('cOdds').value = String(coach.odds);
    $('cPlan').classList.toggle('hidden', !coach.plan);
    $('cPlan').innerHTML = coach.plan || '';
    const net = sessionNet();
    const nEl = $('cNet');
    nEl.textContent = (net > 0 ? '+' : '') + fmt(net);
    nEl.className = 'v ' + (net > 0 ? 'pos' : net < 0 ? 'neg' : '');
    $('cStop').textContent = '−$' + coach.stop;
    $('cGoal').textContent = '+$' + coach.goal;

    const lr = $('cLast');
    lr.classList.toggle('hidden', !lastRoll);
    if (lastRoll) { lr.className = 'feedback ' + lastRoll.kind; lr.innerHTML = lastRoll.html; }
    const st = $('cStatus');
    const list = $('cMoves');
    const apply = $('cApply');
    if (net <= -coach.stop) {
      st.className = 'feedback bad';
      st.innerHTML = '<b>Stop-loss reached (' + fmt(net) + ').</b> This is the moment to walk away. Take down what you can and cash out. Craps has no memory, so the next shooter doesn\'t "owe" you anything.';
      list.className = 'moves none';
      list.innerHTML = '<li>No more bets this session. Tap Reset bankroll below to practice again.</li>';
      apply.disabled = true;
      $('cAuto').disabled = true;
    } else {
      const p = K.plan(cr, coach.strat, coach);
      st.className = 'feedback info';
      st.innerHTML = (net >= coach.goal ? '🎯 <b>Win goal reached (+' + fmt(net) + ').</b> Smart move: pocket your buy-in plus half the profit, and only keep playing with the rest.<br>' : '') +
        '<b>' + p.status + '</b> ' + p.rooting;
      if (p.moves.length) {
        list.className = 'moves';
        list.innerHTML = p.moves.map((m) => '<li><b>' + m.text + '</b><span class="how">' + m.how + '</span></li>').join('');
      } else {
        list.className = 'moves none';
        list.innerHTML = '<li>✓ Your bets are set. Nothing to add, so roll the dice.</li>';
      }
      const need = p.moves.reduce((a, m) => a + m.add, 0);
      apply.disabled = !p.moves.length;
      apply.textContent = p.moves.length ? 'Make these bets (' + fmt(need) + ')' : 'Bets are set';
      $('cAuto').disabled = false;
    }
    const off = K.offPlan(cr, coach.strat);
    const w = $('cWarn');
    w.classList.toggle('hidden', !off.length);
    w.innerHTML = off.length
      ? '<b>Not in your plan:</b> ' + off.map((o) => o.label + ' ' + fmt(o.amount) + (C.BET_EDGE[o.key] !== undefined ? ' (' + C.BET_EDGE[o.key] + '% edge)' : '')).join(', ') +
        '. Turn on Remove and tap a bet to take it down. Contract bets (Pass Line or Come on a number) have to play out.'
      : '';
  }

  function applyCoachMoves() {
    if (!coach) return false;
    const p = K.plan(cr, coach.strat, coach);
    const need = p.moves.reduce((a, m) => a + m.add, 0);
    if (need > cr.bankroll) { toast('Not enough bankroll for the coach\'s bets.'); return false; }
    for (const mv of p.moves) {
      if (mv.key === 'comeOdds') cr.comePoints[mv.n].odds += mv.add;
      else cr.bets[mv.key] += mv.add;
      cr.bankroll -= mv.add;
    }
    renderCraps();
    return true;
  }

  let autoLeft = 0;
  function autoStep() {
    if (autoLeft <= 0 || !coach || sessionNet() <= -coach.stop) { autoLeft = 0; $('cAuto').textContent = 'Watch 10 rolls'; renderCraps(); return; }
    autoLeft--;
    $('cAuto').textContent = 'Stop (' + autoLeft + ' left)';
    applyCoachMoves();
    roll();
    setTimeout(autoStep, 1100);
  }

  $('coachHelp').addEventListener('click', () => showCoach('wizard'));
  $('wizCancel').addEventListener('click', () => showCoach(coach ? 'active' : 'pick'));
  $('coachWizard').addEventListener('click', (e) => {
    const b = e.target.closest('.choice button');
    if (!b) return;
    const group = b.parentElement;
    group.querySelectorAll('button').forEach((x) => x.classList.toggle('sel', x === b));
    const q = group.dataset.q;
    wiz[q] = q === 'goal' ? b.dataset.v : Number(b.dataset.v);
  });
  $('wizGo').addEventListener('click', () => {
    const s = K.STRATEGIES[wiz.goal];
    const odds = K.recommendOdds(wiz.goal, wiz.min, wiz.buyin);
    const exp = Math.round(K.exposure(wiz.goal, wiz.min, odds));
    const thin = wiz.buyin < 10 * K.exposure(wiz.goal, wiz.min, 1);
    const half = Math.round(wiz.buyin / 2);
    let txt = '<b>Your plan:</b> ' + s.name + ' at a ' + fmt(wiz.min) + ' table with ' + oddsLabel(odds) + ' odds. ' +
      'A typical shooter puts about ' + fmt(exp) + ' of yours at risk. Leave if you\'re down ' + fmt(half) + ', and once you\'re up ' + fmt(half) + ', lock most of it away.';
    if (thin) {
      txt += '<br><b>Heads up:</b> ' + fmt(wiz.buyin) + ' is thin for this table and strategy, since a cold table can take it in a handful of shooters.' +
        (wiz.goal === 'come2' || wiz.goal === 'place68' ? ' Plain Pass Line + Odds would stretch it further.' : ' Look for a lower-minimum table if you can.');
    }
    txt += '<br><span class="muted">Your practice bankroll is now ' + fmt(wiz.buyin) + ', so you can rehearse the exact plan here.</span>';
    cr = C.newState(wiz.buyin);
    crRolls = 0;
    lastRoll = null;
    $('crLog').innerHTML = '';
    startCoach({ strat: wiz.goal, unit: wiz.min, odds, start: wiz.buyin, stop: half, goal: half, plan: txt });
  });
  $('stratCards').addEventListener('click', (e) => {
    const b = e.target.closest('.strat');
    if (!b) return;
    const strat = b.dataset.s;
    const unit = 10;
    const start = Math.round(cr.bankroll + onTable().total);
    startCoach({ strat, unit, odds: K.recommendOdds(strat, unit, start), start, stop: Math.round(start / 2), goal: Math.round(start / 2), plan: '' });
  });
  $('coachChange').addEventListener('click', () => { coach = null; store.set('coach', null); autoLeft = 0; showCoach('pick'); renderCraps(); });
  $('cUnit').addEventListener('change', (e) => { coach.unit = Number(e.target.value); store.set('coach', coach); renderCraps(); });
  $('cOdds').addEventListener('change', (e) => { coach.odds = parseOdds(e.target.value); store.set('coach', coach); renderCraps(); });
  $('cApply').addEventListener('click', applyCoachMoves);
  $('cRoll').addEventListener('click', roll);
  $('cAuto').addEventListener('click', () => {
    if (autoLeft > 0) { autoLeft = 0; return; }
    autoLeft = 10;
    autoStep();
  });
  renderStratCards();
  showCoach(coach ? 'active' : 'pick');

  // ---------------- Craps: quiz ----------------
  const quiz = { cur: null, stats: store.get('quizStats', { n: 0, ok: 0, streak: 0 }) };
  const money = (x) => fmt(Math.round(x * 100) / 100);

  function moneyOptions(correct, distractors) {
    const set = new Set([money(correct)]);
    for (const d of distractors) { if (set.size >= 4) break; if (d > 0) set.add(money(d)); }
    let k = 1;
    while (set.size < 4) { set.add(money(correct + 5 * k)); k++; }
    return shuffle([...set]);
  }

  const QUIZ = [
    function passOdds() {
      const n = pick(C.POINTS);
      const amt = n === 6 || n === 8 ? pick([5, 10, 15, 20, 25, 50]) : n === 5 || n === 9 ? pick([10, 20, 30, 40]) : pick([5, 10, 15, 20, 30]);
      const r = C.ODDS_PAY[n];
      const ans = C.pay(amt, r);
      return {
        q: 'The point is <b>' + n + '</b>. You have <b>' + fmt(amt) + '</b> in odds behind the Pass Line, and the ' + n + ' rolls. How much do the odds pay?',
        a: money(ans),
        opts: moneyOptions(ans, [amt, C.pay(amt, C.PLACE_PAY[n]), amt * 2, amt * 1.5, amt * 1.2]),
        why: 'Pass odds on ' + n + ' pay true odds of ' + r.join(':') + ', so ' + fmt(amt) + ' × ' + r[0] + '/' + r[1] + ' = ' + money(ans) + '.',
      };
    },
    function place() {
      const n = pick(C.POINTS);
      const amt = n === 6 || n === 8 ? pick([6, 12, 18, 24, 30, 60]) : pick([5, 10, 15, 25, 50]);
      const r = C.PLACE_PAY[n];
      const ans = C.pay(amt, r);
      return {
        q: 'You have <b>' + fmt(amt) + '</b> on Place ' + n + ' and the ' + n + ' rolls. What are you paid?',
        a: money(ans),
        opts: moneyOptions(ans, [amt, C.pay(amt, C.ODDS_PAY[n]), amt * 2, amt * 1.5]),
        why: 'Place ' + n + ' pays ' + r.join(':') + ', so ' + fmt(amt) + ' × ' + r[0] + '/' + r[1] + ' = ' + money(ans) + '. The bet stays up.',
      };
    },
    function ways() {
      const n = 2 + rand(11);
      const ans = C.WAYS[n];
      const set = new Set([ans]);
      while (set.size < 4) set.add(1 + rand(6));
      return {
        q: 'How many ways (out of 36) can two dice roll a <b>' + n + '</b>?',
        a: String(ans),
        opts: shuffle([...set].map(String)),
        why: n + ' can be rolled ' + ans + ' way' + (ans > 1 ? 's' : '') + ', a ' + (ans / 36 * 100).toFixed(1) + '% chance on any roll. 7 is the most common with 6 ways.',
      };
    },
    function bestBet() {
      const pool = shuffle(C.EDGES.filter((e) => e.edge > 0).slice());
      const chosen = [];
      for (const e of pool) { if (!chosen.some((c) => c.edge === e.edge)) chosen.push(e); if (chosen.length === 4) break; }
      const best = chosen.reduce((a, b) => (b.edge < a.edge ? b : a));
      return {
        q: 'Which of these bets has the <b>lowest</b> house edge?',
        a: best.bet,
        opts: shuffle(chosen.map((c) => c.bet)),
        why: chosen.sort((a, b) => a.edge - b.edge).map((c) => c.bet + ': ' + c.edge + '%').join(' · '),
      };
    },
    function maxOdds() {
      const n = pick(C.POINTS);
      const line = pick([5, 10, 15, 25]);
      const ans = line * C.MAX_ODDS[n];
      return {
        q: 'At a 3-4-5x odds table you have <b>' + fmt(line) + '</b> on the Pass Line. The point is <b>' + n + '</b>. What\'s the maximum odds bet?',
        a: money(ans),
        opts: moneyOptions(ans, [line * 3, line * 4, line * 5, line * 2, line * 6]),
        why: '3-4-5x means 3× on 4/10, 4× on 5/9 and 5× on 6/8. Here that\'s ' + C.MAX_ODDS[n] + ' × ' + fmt(line) + ' = ' + money(ans) + '.',
      };
    },
    function hardway() {
      const n = pick([4, 6, 8, 10]);
      const amt = pick([1, 2, 5, 10]);
      const ans = amt * C.HARD_PAY[n];
      return {
        q: 'You have <b>' + fmt(amt) + '</b> on Hard ' + n + ' and it rolls ' + (n / 2) + '-' + (n / 2) + '. What are you paid?',
        a: money(ans),
        opts: moneyOptions(ans, [amt * 7, amt * 9, amt * 8, amt * 10, amt * 30]),
        why: 'Hard ' + n + ' pays ' + C.HARD_PAY[n] + ':1. It loses on a 7 or an "easy" ' + n + '.',
      };
    },
    function comeOut() {
      const t = pick([2, 3, 7, 11, 12, 6, 9]);
      const side = pick(['Pass Line', 'Don\'t Pass']);
      let ans;
      if (side === 'Pass Line') ans = (t === 7 || t === 11) ? 'Win' : (t === 2 || t === 3 || t === 12) ? 'Lose' : 'Point is set';
      else ans = (t === 2 || t === 3) ? 'Win' : t === 12 ? 'Push' : (t === 7 || t === 11) ? 'Lose' : 'Point is set';
      const why = side === 'Pass Line'
        ? 'On the come-out, Pass wins on 7/11, loses on 2/3/12, and any other number becomes the point.'
        : 'On the come-out, Don\'t Pass wins on 2/3, pushes on 12, loses on 7/11, and any other number becomes the point.';
      return { q: 'Come-out roll. You bet <b>' + side + '</b> and the dice show <b>' + t + '</b>. What happens?', a: ans, opts: ['Win', 'Lose', 'Push', 'Point is set'], why };
    },
  ];

  function newQuiz() {
    const q = pick(QUIZ)();
    quiz.cur = q;
    q.done = false;
    $('qQ').innerHTML = q.q;
    const box = $('qOpts');
    box.innerHTML = '';
    q.opts.forEach((o) => {
      const b = document.createElement('button');
      b.className = 'btn';
      b.textContent = o;
      box.appendChild(b);
    });
    $('qFeedback').classList.add('hidden');
    $('qNext').classList.add('hidden');
  }
  $('qOpts').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !quiz.cur || quiz.cur.done) return;
    const q = quiz.cur;
    q.done = true;
    const ok = b.textContent === q.a;
    const s = quiz.stats;
    s.n++;
    if (ok) { s.ok++; s.streak++; } else s.streak = 0;
    store.set('quizStats', s);
    $('qOpts').querySelectorAll('button').forEach((x) => {
      if (x.textContent === q.a) x.classList.add('right');
      else if (x === b) x.classList.add('wrong');
    });
    const fb = $('qFeedback');
    fb.classList.remove('hidden');
    fb.className = 'feedback ' + (ok ? 'good' : 'bad');
    fb.innerHTML = (ok ? '<b>✓ Correct.</b> ' : '<b>✗ The answer is ' + q.a + '.</b> ') + q.why;
    $('qNext').classList.remove('hidden');
    renderQuizStats();
  });
  $('qNext').addEventListener('click', newQuiz);
  function renderQuizStats() {
    $('qStreak').textContent = quiz.stats.streak;
    $('qAcc').textContent = quiz.stats.n ? Math.round(100 * quiz.stats.ok / quiz.stats.n) + '%' : '–';
  }

  // ---------------- Craps: learn ----------------
  function renderCrapsLearn() {
    let bars = '';
    for (let n = 2; n <= 12; n++) {
      bars += '<div class="b' + (n === 7 ? ' seven' : '') + '"><span>' + C.WAYS[n] + '</span><div class="fill" style="height:' + (C.WAYS[n] / 6 * 90) + '%"></div><span class="lab">' + n + '</span></div>';
    }
    $('waysBars').innerHTML = bars;
    $('edgeTable').innerHTML = '<tr><th>Bet</th><th class="num">Edge</th></tr>' +
      C.EDGES.map((e) => '<tr><td>' + e.bet + '<br><span class="muted">' + e.note + '</span></td><td class="num">' + edgeBadge(e.edge) + '</td></tr>').join('');
  }

  // ---------------- Init ----------------
  renderBJ();
  renderDrillStats();
  renderQuizStats();
  renderCraps();
  renderDice([3, 4], false);
  renderCrapsLearn();
  $('drillBtns').querySelector('[data-act="R"]').classList.toggle('hidden', !$('ruleSurr').checked);
  if (store.get('game', 'bj') === 'craps') $('gameTabs').querySelector('[data-game="craps"]').click();
})();
