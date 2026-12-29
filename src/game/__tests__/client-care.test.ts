import { callCapacity, careSettings, runClientCare } from '../clients';
import { fresh } from './helpers';

describe('relationship autopilot', () => {
  test('does nothing until switched on', () => {
    const g = fresh({ seed: 301 });
    for (const c of g.clients) c.confidence = 20;
    expect(runClientCare(g)).toEqual({ calls: 0, dinners: 0, cost: 0 });
  });

  test('calls the least confident clients first, within daily capacity and cooldowns', () => {
    const g = fresh({ seed: 302, preset: 'spinout' });
    const ext = g.clients.filter((c) => c.type !== 'founder');
    ext.forEach((c, i) => { c.confidence = 10 + i * 5; });
    careSettings(g).autoCall = true;
    careSettings(g).callBelow = 101;
    const cap = callCapacity(g);
    const r = runClientCare(g);
    expect(r.calls).toBe(Math.min(cap, ext.length));
    const called = ext.filter((c) => c.lastCallDay === g.clock.day);
    // the least confident were served first
    expect(called.map((c) => c.id)).toEqual(ext.slice(0, called.length).map((c) => c.id));
    expect(called[0].history.at(-1)!.text).toMatch(/Autopilot call/);
    // cooldown: a second run the same day calls only those not yet called
    const again = runClientCare(g);
    expect(again.calls).toBe(Math.min(cap, ext.length - r.calls));
  });

  test('dinners respect the budget and company cash', () => {
    const g = fresh({ seed: 303, preset: 'spinout' });
    for (const c of g.clients) c.confidence = 20;
    const care = careSettings(g);
    care.autoDinner = true;
    care.dinnerBelow = 40;
    care.dinnerBudget = 1_200_000; // two dinners
    const cash0 = g.company.cash;
    const r = runClientCare(g);
    expect(r.dinners).toBe(2);
    expect(g.company.cash).toBe(cash0 - r.cost);
    expect(care.spent).toBe(r.cost);
    expect(runClientCare(g).dinners).toBe(0); // budget used up
  });
});
