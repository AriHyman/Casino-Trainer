# Casino-Trainer
Learn craps and blackjack easily. Runs in any browser (phone or computer), no install.

## Blackjack
- **Play**: a 6-deck shoe with a live Hi-Lo running count, true count, estimated edge and suggested bet. A coach checks every decision, including insurance.
- **Strategy drill**: rapid-fire hands with instant feedback and the reason behind each play. You can focus on hard, soft or pair hands, common mistakes, or count deviations. It also tracks the hands you miss most.
- **Count drill**: cards flash at adjustable speed, then you enter the running count. A true-count conversion quiz is included.
- **Chart & tips**: a basic strategy chart that updates when you change the table rules (H17/S17, surrender), plus the Illustrious 18 and Fab 4 index plays and house-edge facts.

## Craps
- **Play**: Pass, Don't Pass, odds (3-4-5x), Come bets with odds, Field, Place bets, Hardways and one-roll bets. Each bet shows its house edge, and a coach flags expensive bets.
- **Payout quiz**: odds and place payouts, max odds, ways to roll, come-out outcomes, and which bet is best.
- **Odds & strategy**: dice probabilities, payout tables, house edge by bet, and a low-edge game plan.

## Run it
Open `index.html` in a browser. To play on your phone, turn on GitHub Pages for this repo (Settings → Pages → Deploy from branch → `main` / root).

`python3 build.py` creates a single self-contained file at `dist/casino-trainer.html`.

## Tests
```
node tests/test.js          # strategy, deviation and craps payout checks
node tests/test.js --sim    # Monte Carlo: basic strategy ≈ -0.4%, pass line ≈ -1.4%
```

## Honest odds
Basic strategy lowers the blackjack house edge to about 0.5%, and card counting can turn it slightly positive. In craps, the best you can do is Pass/Don't Pass with odds (about 0.4%). No betting system beats a negative-edge game, so set a loss limit before you play.
