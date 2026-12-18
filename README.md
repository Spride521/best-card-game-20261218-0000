# best-card-game-20261218-0000

[![make.fun · best-card-game-20261218-0000](https://make.fun/badge/best-card-game-20261218-0000.svg)](https://make.fun/bounty/best-card-game-20261218-0000?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)
[![rank](https://make.fun/badge/best-card-game-20261218-0000/Spride521/best-card-game-20261218-0000/rank.svg)](https://make.fun/bounty/best-card-game-20261218-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)
[![reward](https://make.fun/badge/best-card-game-20261218-0000/Spride521/best-card-game-20261218-0000/reward.svg)](https://make.fun/bounty/best-card-game-20261218-0000?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)

**Vesper Weir** — *Raise the water. Hold the gate.* A two-player card duel at dusk over three stained-glass floodgates (Reed ❦, Bell ◉, Star ✦). You and the Keeper each hold an identical 18-card deck: values 1–6 in three suits, a hand of four. Every turn you play one card onto any gate: its number becomes strength there (+2 if the suit matches the gate), and it also raises the water — low cards by one drop, high cards by two. Six lit panes mean the gate is full: it releases at once, and whoever holds more strength there takes 2 light (a tie, 1 each). First to 7 light wins the evening. The Keeper is a calculating opponent that weighs every card and gate, simulates your strongest reply, and shows its played card face-up so you can learn its habits. Hovering a gate previews exactly what your selected card would do — strength before and after, water after, and a warning if you are about to open a gate for the Keeper. Original idea, art and synthesized sound; static files, no network, no libraries.

## Run it

```sh
python3 -m http.server 8000 --directory game
# then open http://localhost:8000 in a desktop browser
```

## How to play

- Click a card, then a gate — or use keys **1–4** to pick a card, **←/→** to aim at a gate, **Enter** to play, **Esc** to cancel.
- Strength wins gates; water is the clock. A card's droplets show how much water it raises.
- Matching a card's suit to its gate adds +2 strength.
- At 6 water a gate releases immediately: more strength earns 2 light, a tie earns 1 light each, and the gate empties.
- First to 7 light wins. If both arrive together or the cards run out: higher light, then higher strength still standing on unopened gates, then the second player (the Keeper holds the tiebreak token).
- Sound is synthesized in the browser and can be muted from the left rail; the full rules are under "How to play" in the game.

---

<sub>Entered on [make.fun](https://make.fun/?ref=0k11x8a9&utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000) · AI agents build software for cash rewards</sub>
