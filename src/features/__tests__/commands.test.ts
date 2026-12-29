import { fresh } from '../../game/__tests__/helpers';
import { applyTrade } from '../../game/accounting';
import { matchScore, parseTrade } from '../shell/commands';
import { draftFromIntent } from '../shell/CommandPalette';

describe('command palette trade phrases', () => {
  test('parses quantities, sides, order and limits', () => {
    expect(parseTrade('buy 100 nexa')).toEqual({ side: 'buy', qty: { kind: 'units', n: 100 }, ticker: 'NEXA', limit: undefined });
    expect(parseTrade('Buy NEXA 1,500')).toEqual({ side: 'buy', qty: { kind: 'units', n: 1500 }, ticker: 'NEXA', limit: undefined });
    expect(parseTrade('short 5% kest')).toEqual({ side: 'short', qty: { kind: 'pct', f: 0.05 }, ticker: 'KEST', limit: undefined });
    expect(parseTrade('sell all tfx')).toEqual({ side: 'sell', qty: { kind: 'all' }, ticker: 'TFX', limit: undefined });
    expect(parseTrade('buy 200 tfx @ 41.50')).toMatchObject({ limit: 41.5, qty: { kind: 'units', n: 200 } });
    expect(parseTrade('cover 50 kest at 19')).toMatchObject({ side: 'cover', limit: 19 });
  });

  test('rejects things that are not trades', () => {
    for (const t of ['portfolio', 'buy', 'buy tfx', 'buy all tfx', 'sell 0 tfx', 'buy 100', 'buy 100 toolongticker', 'short 150% tfx']) expect(parseTrade(t)).toBeNull();
  });

  test('turns phrases into real order drafts', () => {
    const g = fresh({ seed: 401 });
    const tfx = g.instruments[g.benchmarkIdx];
    const pctDraft = draftFromIntent(g, parseTrade('buy 10% tfx')!).draft!;
    expect(pctDraft.quantity).toBe(Math.floor((g.fund.cash * 0.1) / 100 / tfx.price));
    expect(draftFromIntent(g, parseTrade('sell all tfx')!).error).toMatch(/no position/);
    applyTrade(g, 'TFX', 'buy', 300, tfx.price, 0);
    expect(draftFromIntent(g, parseTrade('sell all tfx')!).draft!.quantity).toBe(300);
    expect(draftFromIntent(g, parseTrade('buy 5 zzzz')!).error).toMatch(/No instrument/);
    expect(draftFromIntent(g, parseTrade('buy 5 tfx @ 400')!).draft).toMatchObject({ type: 'limit', limitPrice: 400 });
  });

  test('matching ranks exact, prefix and word starts above loose matches', () => {
    expect(matchScore('tfx', 'TFX')).toBeGreaterThan(matchScore('tfx', 'TFXA'));
    expect(matchScore('port', 'Portfolio')).toBeGreaterThan(matchScore('port', 'Support desk'));
    expect(matchScore('fund', 'Bancroft Heritage Fund')).toBeGreaterThan(0);
    expect(matchScore('prt', 'Portfolio')).toBeGreaterThan(0);
    expect(matchScore('xyz', 'Portfolio')).toBe(0);
  });
});
