// pump-skillcopy-makefun: a pump.fun skilled-wallet copy trader.
// Run by the grader as `node main.ts`; the strategy lives in strategy.ts, the protocol in the
// vendored SDK shim (vendor/makefun-bot.ts, a byte-identical copy of the kit's sdk/ts file).
//
// Entry: buy a coin when a wallet whose earlier buys, measured live on this replay, made money
// (at least 5 resolved 300-slot outcomes averaging at least +8%) buys it. Exits: hard stop,
// trailing stop, take-profit, time stop, shock-sell and creator-sell exits. See strategy.ts
// and README.md.

import { runBot } from './vendor/makefun-bot.ts';
import { createStrategy, DEFAULT_PARAMS } from './strategy.ts';

await runBot(createStrategy(DEFAULT_PARAMS));
