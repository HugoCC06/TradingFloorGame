/**
 * Pure helpers for the command palette: trade-phrase parsing and fuzzy matching.
 * Kept free of React so they can be unit-tested.
 */
import type { OrderSide } from '../../game/types';

export interface TradeIntent {
  side: OrderSide;
  /** units, or a fraction of NAV, or the whole position */
  qty: { kind: 'units'; n: number } | { kind: 'pct'; f: number } | { kind: 'all' };
  ticker: string;
  limit?: number;
}

const SIDES: Record<string, OrderSide> = { buy: 'buy', b: 'buy', sell: 'sell', s: 'sell', short: 'short', cover: 'cover' };

/**
 * Understands phrases like:
 *   buy 100 NEXA · buy NEXA 100 · sell all TFX · short 5% GOLD · buy 200 NEXA @ 41.50 · cover 50 KEST at 19
 * Returns null when the text isn't a trade.
 */
export function parseTrade(text: string): TradeIntent | null {
  const t = text.trim().toLowerCase().replace(/,/g, '').replace(/\s+/g, ' ');
  const m = t.match(/^(buy|sell|short|cover|b|s)\s+(.+?)(?:\s*(?:@|at)\s*\$?(\d+(?:\.\d+)?))?$/);
  if (!m) return null;
  const side = SIDES[m[1]];
  const parts = m[2].split(' ');
  if (parts.length !== 2) return null;
  const isQty = (x: string) => /^(all|\d+|\d+(?:\.\d+)?%)$/.test(x);
  let qtyTok: string, tick: string;
  if (isQty(parts[0]) && /^[a-z]{2,5}$/.test(parts[1])) [qtyTok, tick] = parts;
  else if (isQty(parts[1]) && /^[a-z]{2,5}$/.test(parts[0])) [tick, qtyTok] = parts;
  else return null;
  let qty: TradeIntent['qty'];
  if (qtyTok === 'all') {
    if (side === 'buy' || side === 'short') return null;
    qty = { kind: 'all' };
  } else if (qtyTok.endsWith('%')) {
    const f = Number(qtyTok.slice(0, -1)) / 100;
    if (!(f > 0 && f <= 1)) return null;
    qty = { kind: 'pct', f };
  } else {
    const n = Number(qtyTok);
    if (!(n > 0)) return null;
    qty = { kind: 'units', n };
  }
  const limit = m[3] ? Number(m[3]) : undefined;
  return { side, qty, ticker: tick.toUpperCase(), limit };
}

/**
 * Score how well `query` matches `text` (higher is better, 0 = no match).
 * Exact > prefix > word-start > substring > in-order letters.
 */
export function matchScore(query: string, text: string): number {
  const q = query.trim().toLowerCase();
  const s = text.toLowerCase();
  if (!q) return 1;
  if (s === q) return 100;
  if (s.startsWith(q)) return 80 - Math.min(20, s.length - q.length) * 0.5;
  const words = s.split(/[\s/&.,'()-]+/);
  if (words.some((w) => w.startsWith(q))) return 60;
  const at = s.indexOf(q);
  if (at >= 0) return 40 - Math.min(20, at) * 0.5;
  // letters in order (e.g. "prt" → "Portfolio")
  let i = 0;
  for (const ch of s) if (ch === q[i]) i++;
  return i === q.length ? 15 : 0;
}
