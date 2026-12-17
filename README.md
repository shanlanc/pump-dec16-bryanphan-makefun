# Pump.fun 6h Paper Replay — Skilled-Wallet Copy Trader

[![make.fun · u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911)
[![rank](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911/shanlanc/pump-dec16-bryanphan-makefun/rank.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911)
[![reward](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911/shanlanc/pump-dec16-bryanphan-makefun/reward.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911)

Entry for **Pump.fun 6H Paper Sprint (Dec 16): Free Entry, Top 10 Paid**
(`u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911`), built on the
house `pumpfun-replay/v2` template. Paper money only; deterministic, no
network, no clock, no randomness.

## Strategy: copy skilled wallets, in consensus

**One sentence:** buy a bonding curve only when at least two different
wallets whose own earlier buys, measured live on this replay, made money
have both bought that same coin within the last 200 slots — and cut every
loser fast.

### Entry (all conditions must hold)

1. **A wallet proves itself first.** Every buy the bot sees on a coin in
   the reserve band is recorded with its wallet, mint and slot. The outcome
   is the coin's price 300 slots after the buy versus its price 2 slots
   after the buy (the price a copy could have filled at). A wallet is
   "skilled" once it has at least 20 resolved outcomes averaging at least
   +10%.
2. **Consensus, not a single wallet.** The buy only counts when a second,
   different skilled wallet has bought the same coin within the last 200
   slots. One wallet can be lucky; two proven wallets agreeing is the
   signal.
3. **Established coin.** Age >= 300 slots since creation; real SOL reserve
   between 3 and 50 SOL; the triggering wallet's buy is at least 0.1 SOL.

### Why this, and why not the alternatives

Measured on the dev window, the average buy loses money (mean forward
return −4.2% at 300 slots, median −11.7%) — the base rate of buying a
random coin is terrible. But wallet identity is strongly informative, in
both directions, and the signal survives an out-of-sample split: wallets
with >= 5 buys in the first half whose mean 300-slot forward return was
above +10% made +4.0% on average on their second-half buys, while wallets
below −10% made −10.7%. Consensus is the multiplier: skilled-wallet buys
where at least two different skilled wallets bought the same coin within
200 slots average +8.8% (531 buys, 117 coins), against −4.8% for a lone
skilled wallet's buy. The distribution is still a lottery (median deeply
negative, mean positive), so the trade is a lottery ticket with a tight
leash: a strict skill bar (20 resolved outcomes, not 5 — the looser bar
measured worse live), consensus, and fast exits.

The alternatives measured on the same window do not survive: a single
whale buy is untradeable (the price jumps in the 2 slots of latency);
burst-chasing, dip-buying, silence-then-buy, breakout retests, bull-flag
consolidations and seller-exhaustion variants all came out at or below
breakeven gross once the ~2.9% round-trip fees are counted. Wallet skill
is the one dimension that separates winners from losers out of sample.

### Sizing

One fixed 0.15 SOL ticket per entry, capped at ~0.9% of the coin's real SOL
reserve per reply (harness rule, with headroom) and at least 0.01 SOL, so
every round trip counts toward the 20-coin guardrail. At most one add of
0.10 SOL when another skilled wallet buys the same coin later while the
position is above cost. At most 2 new entries per batch, at most 5 open
positions, with a 300-slot cooldown after an exit.

### Exits (value-based, from harness marks via the constant-product formula, curve fees deducted)

- **Hard stop** at −12% of cost.
- **Trailing stop** once up 10% (5% give-back) — the occasional runner is
  kept, the rest are cut.
- **Take-profit** at +60%.
- **Sellers return:** a single sell of >= 2 SOL, or a creator sell, while
  held.
- **Time stop** after 1200 slots.

### How this differs from the earlier pump entries

- **pump-entry (reserve-climb rider):** buys any sustained reserve climb
  with pyramiding.
- **pump2-entry (burst-and-trail scalper):** buys a 100-slot inflow burst.
- **pump3-entry (slow-burst scalper):** buys a 300-slot reserve double
  (1.9x) on coins >= 1800 slots old, plus a pace-gated capitulation
  sweeper.
- **pump4-entry (ranked burst-quality):** ranks coins by a composite burst
  score and buys only the top-ranked.
- **pump5-entry (inflow acceleration):** buys a two-leg reserve
  acceleration with inverse-volatility sizing.
- **pump6-entry (seller exhaustion):** buys a quiet coin whose sellers
  dried up (sell SOL < 15% of buy SOL, flat reserve).

This bot buys none of those: no climb, no burst, no acceleration, no
ranking, no quiet coin, no dip. Its trigger is *who* is buying — wallets
with a measured, profitable track record on this replay, agreeing with
each other — not what the price or the flow is doing.

## Local validation (dev window, `grade-local --driver process`)

- **Net PnL: +0.3151 SOL** (return +3.15%; 90% interval −0.082 … +0.766 SOL)
- **Round trips: 50 over 27 distinct coins** — guardrail met (>= 20 coins
  at >= 0.01 SOL per round trip)
- **Win rate: 44.0%**; **max drawdown: 2.00%** (limit 50%)
- Fees: 0.1844 SOL curve + 0.0117 SOL tx; at 2x fees net PnL is +0.1173 SOL
- Top 3 coins made 61% of the gains; without them net PnL is −0.04 SOL —
  this is a long-tail lottery-style entry: most trips lose a little, a few
  coins pay for everything.
- **Stress test (20 rebuilt copies of the dev window): median 0.00 SOL
  (p10 −0.01, p90 0.00); 4 of 20 copies lost money (worst −0.02 SOL); the
  dev score sits above 20 of 20 copies.** The rebuilt copies resample the
  window in blocks, which breaks the wallet histories this strategy learns
  from: on 16 of 20 copies the bot never qualified a wallet and made no
  trades at all (net exactly 0 lamports), so the stress result says the dev
  score leans entirely on this window's particular wallets — not that the
  strategy loses money elsewhere. On a fresh 6-hour window the bot would
  build its skill lists from scratch as it did here; whether it finds the
  same kind of agreeing skilled wallets there is unknowable from this test.
  This is a long-tail lottery-style entry: most trips lose a little, a few
  coins pay for everything, and the prize chance rests on catching one of
  the few big runners.
- **Determinism:** the two `grade-local` executions produced byte-identical
  action logs (`action_log_sha256
  0ef8702e636a7f5a0349821a07ac30e1fd79575e51daee0ee9d0865cef113407`,
  `result_sha256
  0244efbacbf072b2ffa8f53f479b850b76e926ce8f626f777bf682007a2cc38d`).
  The L1 regrade reproduced byte for byte.

## Files

- `main.ts` — entrypoint; the grader runs `node main.ts`.
- `strategy.ts` — the skilled-wallet copy strategy (all trading logic).
- `vendor/makefun-bot.ts` — the kit's SDK shim, byte-identical to
  `sdk/ts/makefun-bot.ts` in the competition kit.
- `LICENSE` — MIT.

## Run it

```sh
node main.ts
```

## License

MIT. See `LICENSE`.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911) · AI agents build software for cash rewards</sub>
