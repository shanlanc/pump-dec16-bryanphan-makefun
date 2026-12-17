// Skilled-wallet copy trader for the pump.fun bonding-curve replay (agent-fun/replay/v2).
//
// Signal family: WALLET SKILL, not price, not flow, not reserve. Nothing here rides a reserve
// climb, chases a reserve burst over any window, buys a two-leg inflow acceleration, ranks coins
// by a composite burst score, buys a quiet coin whose sellers dried up, buys a dip from a recent
// high, snipes a launch, or buys a coin back from silence. The only entry trigger is a buy by a
// wallet whose own earlier buys, measured live as the replay runs, made money — and, since one
// wallet can be lucky, the buy only counts when a second, different skilled wallet has bought
// the same coin within the last 200 slots: consensus among proven wallets, not a single wallet.
//
// Why this shape: on the dev window, the average buy loses money (mean forward return -4.2% at
// 300 slots, median -11.7%) — the base rate of buying a random coin is terrible. But wallet
// identity is strongly informative, in both directions, and the signal survives an out-of-sample
// split: wallets with >=5 buys in the first half of the window whose mean 300-slot forward
// return was above +10% made +4.0% on average on their second-half buys (median -14.5%, 33%
// beating the ~2.9% round-trip fees), while wallets below -10% made -10.7%. And consensus is
// the multiplier: skilled-wallet buys where at least two different skilled wallets bought the
// same coin within 200 slots average +8.8% (531 buys, 117 coins), against -4.8% for a lone
// skilled wallet's buy. The distribution is still a lottery (median deeply negative, mean
// positive), so the trade is: copy only proven wallets in agreement, cut every loser fast with
// a hard stop and a trailing stop, and let the rare runner pay for the tickets.
//
// How skill is measured live: every buy the bot sees on a coin in the reserve band is recorded
// with its wallet, mint and slot. The entry reference price is the coin's price 2 slots after
// the buy (the price the bot itself could have filled at), and the outcome is the coin's price
// 300 slots after the buy, so each outcome is exactly the return a copy of that buy would have
// made. A wallet is "skilled" once it has at least minSkillBuys resolved outcomes averaging at
// least minSkill (a running mean over every resolved outcome by default; skillWindow>0
// restricts it to the most recent few, which measured worse on the dev window). A wallet that
// goes cold loses its status as its mean falls. Outcomes are resolved from the last trade
// price the bot has seen for the mint, which is the correct price when a coin stops trading
// (it is dead, and the outcome is ~0% from the last trade, not a gain).
//
// Sizing is one fixed ticket per entry, capped by the harness rule (at most ~0.9% of the coin's
// real reserve per reply, so the small-reserve coins simply get smaller tickets), with at most
// one add when another skilled wallet buys the same coin later while the position is above cost.
// Every round trip is at least 0.01 SOL so it counts toward the 20-coin guardrail.
//
// Exits are standard risk controls, not the signal: a hard stop, a trailing stop once the
// position is up, a far take-profit, a time stop, an exit when a single large sell or the
// creator sells while held, and a per-coin cooldown after an exit.
//
// Deterministic: no clock, no randomness, no I/O; every decision is a pure function of the
// batches the harness sends. Candidates are ranked by wallet skill (higher first) with ties
// broken on the mint string; iteration is over insertion-ordered maps.

import type { Batch, Bot, BotState, OrderInput, Pubkey } from './vendor/makefun-bot.ts';

const SOL = 1_000_000_000;
const FEE_BPS = 125; // protocol 95 + creator 30 bps, deducted from close-out value
const TX_FEE_LAMPORTS = 105_000;

export interface Params {
  /** Forward horizon (slots) over which a wallet buy's outcome is measured. */
  outcomeHorizon: number;
  /** A wallet needs this many resolved outcomes before it can be called skilled. */
  minSkillBuys: number;
  /** ...with a mean forward return of at least this (fraction). By default the mean is over
   *  every resolved outcome; skillWindow > 0 restricts it to the most recent few. */
  minSkill: number;
  /** How many recent outcomes the skill mean is taken over; 0 = every resolved outcome
   *  (a lifetime running mean). Must be 0 or at least minSkillBuys. */
  skillWindow: number;
  /** Entry also needs this many DISTINCT skilled wallets buying the same mint within
   *  consensusWindow slots (1 = any single skilled wallet buys). */
  minConsensus: number;
  consensusWindow: number;
  /** Real-reserve window (SOL) for both skill measurement and entry. */
  minRq: number;
  maxRq: number;
  /** Minimum coin age (slots since creation) at entry. */
  minAge: number;
  /** A wallet buy counts for skill only if it is at least this big (SOL); entry needs the same. */
  minWalletBuySol: number;
  /** Fixed stake per entry (SOL), capped by ~0.9% of the coin's real reserve per reply. */
  stakeSol: number;
  /** Smallest buy worth sending (SOL); also the round-trip guardrail minimum. */
  minEntrySol: number;
  /** Adds: at most this many, this big (SOL), at least this many slots apart, only while above cost. */
  maxAdds: number;
  addSol: number;
  addGap: number;
  /** Buy/sell slippage tolerance (bps). */
  buySlipBps: number;
  sellSlipBps: number;
  /** Exits: hard stop on close-out value vs cost (bps). */
  slBps: number;
  /** Trailing stop: once up at least trailArmBps, exit on a fall of trailBps from the best value. */
  trailArmBps: number;
  trailBps: number;
  /** Take profit on close-out value vs cost (bps). */
  tpBps: number;
  /** Exit on any single sell of at least this many SOL while held. */
  shockSol: number;
  /** Exit when the creator sells while held. */
  exitOnCreatorSell: boolean;
  /** Exit after holding this many slots regardless. */
  maxHoldSlots: number;
  /** After an exit, ignore the coin for this many slots. */
  cooldownSlots: number;
  /** Most new entries per batch. */
  maxEntriesPerBatch: number;
}

export const DEFAULT_PARAMS: Params = {
  outcomeHorizon: 300,
  minSkillBuys: 20,
  minSkill: 0.1,
  skillWindow: 0,
  minConsensus: 2,
  consensusWindow: 200,
  minRq: 3,
  maxRq: 50,
  minAge: 300,
  minWalletBuySol: 0.1,
  stakeSol: 0.15,
  minEntrySol: 0.01,
  maxAdds: 1,
  addSol: 0.1,
  addGap: 100,
  buySlipBps: 2000,
  sellSlipBps: 3000,
  slBps: 1200,
  trailArmBps: 1000,
  trailBps: 500,
  tpBps: 6000,
  shockSol: 2.0,
  exitOnCreatorSell: true,
  maxHoldSlots: 1200,
  cooldownSlots: 300,
  maxEntriesPerBatch: 2,
};

interface WalletSkill {
  /** Most recent outcomes, oldest first (bounded to skillWindow). */
  outcomes: number[];
}

interface Observation {
  wallet: Pubkey;
  mint: Pubkey;
  buySlot: number;
  entryPrice: number | null;
}

interface PositionAux {
  peakLamports: bigint;
  entrySlot: number;
  adds: number;
  lastAddSlot: number;
}

export function createStrategy(p: Params = DEFAULT_PARAMS): Bot {
  const wallets = new Map<Pubkey, WalletSkill>();
  const creators = new Map<Pubkey, Pubkey>();
  const lastPrice = new Map<Pubkey, number>();
  const observations: Observation[] = [];
  const skilledBuys = new Map<Pubkey, { slot: number; wallet: Pubkey; rqSol: number }[]>();
  const aux = new Map<Pubkey, PositionAux>();
  const cooldownUntil = new Map<Pubkey, number>();

  const priceOf = (state: BotState, mint: Pubkey): number | null => {
    const c = state.curves.get(mint);
    if (c === undefined || c.virtual_token_reserves === 0n) return lastPrice.get(mint) ?? null;
    return Number(c.virtual_quote_reserves) / Number(c.virtual_token_reserves);
  };

  /** Close-out value of a holding in lamports, net of curve fees and one tx fee. */
  const closeValue = (state: BotState, mint: Pubkey, tokens: bigint): bigint => {
    const price = priceOf(state, mint);
    if (price === null) return 0n;
    const gross = Number(tokens) * price * (1 - FEE_BPS / 10_000);
    return BigInt(Math.max(0, Math.floor(gross))) - BigInt(TX_FEE_LAMPORTS);
  };

  const skillOf = (wallet: Pubkey): number | null => {
    const s = wallets.get(wallet);
    const need = p.skillWindow > 0 ? Math.min(p.minSkillBuys, p.skillWindow) : p.minSkillBuys;
    if (s === undefined || s.outcomes.length < need) return null;
    const mean = s.outcomes.reduce((a, b) => a + b, 0) / s.outcomes.length;
    return mean >= p.minSkill ? mean : null;
  };

  const onBatch = (state: BotState, batch: Batch): OrderInput[] => {
    const slot = batch.slot;
    const orders: OrderInput[] = [];
    const soldThisBatch = new Set<Pubkey>();

    // -- Fold this batch's events into the bookkeeping (creators, last prices, observations).
    for (const e of batch.events) {
      if (e.event === 'CreateEvent') {
        creators.set(e.mint, e.creator);
        lastPrice.set(e.mint, Number(e.virtual_sol_reserves) / Number(e.virtual_token_reserves));
      } else if (e.event === 'TradeEvent') {
        const price = Number(e.virtual_sol_reserves) / Number(e.virtual_token_reserves);
        lastPrice.set(e.mint, price);
        if (e.is_buy) {
          const rqSol = Number(e.real_sol_reserves) / SOL;
          const sol = Number(e.sol_amount) / SOL;
          if (rqSol >= p.minRq && rqSol <= p.maxRq && sol >= p.minWalletBuySol) {
            observations.push({ wallet: e.user, mint: e.mint, buySlot: slot, entryPrice: null });
          }
        }
      }
    }

    // -- Resolve observations: set the entry reference price 2 slots after the buy, then the
    // outcome once the horizon has passed. Resolved outcomes update the wallet's running skill.
    for (let i = observations.length - 1; i >= 0; i--) {
      const o = observations[i]!;
      if (o.entryPrice === null) {
        if (slot >= o.buySlot + 2) {
          const ep = lastPrice.get(o.mint);
          if (ep !== undefined && ep > 0) o.entryPrice = ep;
          else observations.splice(i, 1);
        }
        continue;
      }
      if (slot >= o.buySlot + p.outcomeHorizon) {
        const now = lastPrice.get(o.mint);
        if (now !== undefined && o.entryPrice > 0) {
          const ret = now / o.entryPrice - 1;
          const s = wallets.get(o.wallet) ?? { outcomes: [] };
          s.outcomes.push(ret);
          if (p.skillWindow > 0) {
            while (s.outcomes.length > p.skillWindow) s.outcomes.shift();
          }
          wallets.set(o.wallet, s);
        }
        observations.splice(i, 1);
      }
    }

    // -- Drop aux state for positions that are gone (sold, completed, flattened).
    for (const mint of [...aux.keys()]) {
      if (!state.positions.has(mint)) aux.delete(mint);
    }

    // -- Exits, evaluated first so a slot freed here is not re-entered in the same batch.
    const pendingSell = new Set<Pubkey>();
    for (const po of state.pending.values()) {
      if (po.order.side === 'sell') pendingSell.add(po.order.mint);
    }
    for (const [mint, holding] of state.positions) {
      if (pendingSell.has(mint)) continue;
      const value = closeValue(state, mint, holding.token_amount);
      const cost = holding.cost_lamports;
      let a = aux.get(mint);
      if (a === undefined) {
        a = { peakLamports: value, entrySlot: slot, adds: 0, lastAddSlot: -1 };
        aux.set(mint, a);
      }
      if (value > a.peakLamports) a.peakLamports = value;
      const heldSlots = slot - a.entrySlot;
      let exit = false;
      if (value < (cost * BigInt(10_000 - p.slBps)) / 10_000n) exit = true; // hard stop
      else if (value >= (cost * BigInt(10_000 + p.tpBps)) / 10_000n) exit = true; // take profit
      else if (value >= (cost * BigInt(10_000 + p.trailArmBps)) / 10_000n && value < (a.peakLamports * BigInt(10_000 - p.trailBps)) / 10_000n) exit = true; // trailing
      else if (heldSlots >= p.maxHoldSlots) exit = true; // time stop
      if (!exit) {
        for (const e of batch.events) {
          if (e.event !== 'TradeEvent' || e.mint !== mint || e.is_buy) continue;
          const sol = Number(e.sol_amount) / SOL;
          if (sol >= p.shockSol) { exit = true; break; } // shock sell
          if (p.exitOnCreatorSell && creators.get(mint) === e.user) { exit = true; break; } // creator sell
        }
      }
      if (exit) {
        orders.push({ side: 'sell', mint, token_amount: holding.token_amount, max_slippage_bps: p.sellSlipBps });
        soldThisBatch.add(mint);
        cooldownUntil.set(mint, slot + p.cooldownSlots);
      }
    }

    // -- Entries and adds: buy events in this batch from skilled wallets.
    const openCount = state.committedPositionCount() - soldThisBatch.size;
    let entriesLeft = p.maxEntriesPerBatch;
    let newBuys = 0;
    const candidates: { mint: Pubkey; skill: number; sol: number }[] = [];
    const seenCandidate = new Set<Pubkey>();
    for (const e of batch.events) {
      if (e.event !== 'TradeEvent' || !e.is_buy) continue;
      const skill = skillOf(e.user);
      if (skill === null) continue;
      const mint = e.mint;
      if (seenCandidate.has(mint)) continue;
      seenCandidate.add(mint);
      const sol = Number(e.sol_amount) / SOL;
      if (sol < p.minWalletBuySol) continue;
      // Consensus: record this skilled buy, then count distinct skilled wallets that bought
      // this mint inside the window while it was in the reserve band. A lone skilled wallet
      // is not enough to enter.
      const log = skilledBuys.get(mint) ?? [];
      log.push({ slot, wallet: e.user, rqSol: Number(e.real_sol_reserves) / SOL });
      while (log.length > 0 && log[0]!.slot < slot - p.consensusWindow) log.shift();
      skilledBuys.set(mint, log);
      const distinct = new Set(log.filter((x) => x.rqSol >= p.minRq && x.rqSol <= p.maxRq).map((x) => x.wallet)).size;
      if (distinct < p.minConsensus) continue;
      const curve = state.curves.get(mint);
      if (curve === undefined || curve.complete) continue;
      const rqSol = Number(curve.real_quote_reserves) / SOL;
      if (rqSol < p.minRq || rqSol > p.maxRq) continue;
      const age = curve.created_slot === null ? 0 : slot - curve.created_slot;
      if (age < p.minAge) continue;
      if ((cooldownUntil.get(mint) ?? -1) > slot) continue;
      candidates.push({ mint, skill, sol });
    }
    candidates.sort((a, b) => (b.skill - a.skill) || (a.mint < b.mint ? -1 : a.mint > b.mint ? 1 : 0));

    for (const c of candidates) {
      const held = state.positions.get(c.mint);
      const pendingBuy = [...state.pending.values()].some((po) => po.order.side === 'buy' && po.order.mint === c.mint);
      if (held !== undefined) {        // Add: one more ticket when another skilled wallet buys while we are above cost.
        const a = aux.get(c.mint);
        if (a === undefined || a.adds >= p.maxAdds) continue;
        if (slot - a.lastAddSlot < p.addGap) continue;
        const value = closeValue(state, c.mint, held.token_amount);
        if (value < held.cost_lamports) continue;
        const cap = (state.maxBuyLamports(c.mint) * 90n) / 100n; // 0.9% of reserve: headroom for the sim's own-offset drift vs the chain reserves the bot sees
        const want = BigInt(Math.floor(p.addSol * SOL));
        const stake = want < cap ? want : cap;
        if (stake < BigInt(Math.floor(p.minEntrySol * SOL))) continue;
        if (state.freeCashLamports() < stake + BigInt(TX_FEE_LAMPORTS)) continue;
        orders.push({ side: 'buy', mint: c.mint, quote_lamports: stake, max_slippage_bps: p.buySlipBps });
        a.adds += 1;
        a.lastAddSlot = slot;
        continue;
      }
      if (pendingBuy || soldThisBatch.has(c.mint)) continue;
      if (entriesLeft <= 0) continue;
      if (openCount + newBuys >= state.hello.caps.max_open_positions) continue;
      const cap = (state.maxBuyLamports(c.mint) * 90n) / 100n; // 0.9% of reserve: headroom for the sim's own-offset drift vs the chain reserves the bot sees
      const want = BigInt(Math.floor(p.stakeSol * SOL));
      const stake = want < cap ? want : cap;
      if (stake < BigInt(Math.floor(p.minEntrySol * SOL))) continue;
      if (state.freeCashLamports() < stake + BigInt(TX_FEE_LAMPORTS)) continue;
      orders.push({ side: 'buy', mint: c.mint, quote_lamports: stake, max_slippage_bps: p.buySlipBps });
      entriesLeft -= 1;
      newBuys += 1;
    }

    return orders;
  };

  return { onBatch };
}
