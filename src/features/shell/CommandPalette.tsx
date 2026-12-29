import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { controller } from '../../app/controller';
import { go } from '../../app/router';
import { prefillTicket, selectInstrument } from '../../app/selection';
import { getSettings, updateSettings } from '../../app/settings';
import { useGame } from '../../app/store';
import { instById, summarize } from '../../game/accounting';
import { callClient, canCall, clientTypeLabel, clientValueCents, sendLetter } from '../../game/clients';
import { submitOrder, validateOrder, type OrderDraft } from '../../game/orders';
import type { GameState } from '../../game/types';
import { money, pct, price } from '../../ui/format';
import { matchScore, parseTrade, type TradeIntent } from './commands';
import { NAV } from './nav';

type Group = 'Trade' | 'Instruments' | 'Actions' | 'Screens' | 'Clients' | 'Recent';
interface Item {
  id: string;
  group: Group;
  label: ReactNode;
  text: string;
  hint?: ReactNode;
  right?: ReactNode;
  disabled?: boolean;
  /** match strength for searched entities (instruments, clients) */
  score?: number;
  run: () => void;
}

const RECENT_KEY = 'tf.palette.recent';
const loadRecent = (): string[] => { try { return JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]'); } catch { return []; } };
const pushRecent = (id: string) => { try { localStorage.setItem(RECENT_KEY, JSON.stringify([id, ...loadRecent().filter((x) => x !== id)].slice(0, 6))); } catch { /* ignore */ } };

/** Turn a parsed trade phrase into an order draft for the current state. */
export function draftFromIntent(state: GameState, t: TradeIntent): { draft: OrderDraft | null; error?: string } {
  const inst = instById(state, t.ticker);
  if (!inst) return { draft: null, error: `No instrument called ${t.ticker}.` };
  const held = state.fund.positions[inst.id]?.qty ?? 0;
  let qty: number;
  if (t.qty.kind === 'all') qty = Math.abs(held);
  else if (t.qty.kind === 'pct') qty = Math.floor((summarize(state).nav * t.qty.f) / 100 / inst.price);
  else qty = Math.floor(t.qty.n);
  if (qty <= 0) return { draft: null, error: t.qty.kind === 'all' ? `You have no position in ${inst.id} to close.` : 'Quantity rounds to zero.' };
  return { draft: { instrument: inst.id, side: t.side, type: t.limit ? 'limit' : 'market', quantity: qty, limitPrice: t.limit, tif: 'day' } };
}

function buildItems(state: GameState, q: string, close: () => void, openKeys: () => void): Item[] {
  const items: Item[] = [];
  const run = (id: string, fn: () => void) => () => { pushRecent(id); close(); fn(); };
  const query = q.trim();

  // ── trade phrases ──
  const intent = parseTrade(query);
  if (intent) {
    const { draft, error } = draftFromIntent(state, intent);
    const check = draft ? validateOrder(state, draft) : null;
    const verb = intent.side[0].toUpperCase() + intent.side.slice(1);
    const qtyText = draft ? draft.quantity.toLocaleString('en-US') : intent.qty.kind === 'all' ? 'all' : '';
    const problem = error ?? check?.errors[0];
    items.push({
      id: 'trade', group: 'Trade', text: query,
      label: <span>{verb} <b>{qtyText}</b> {intent.ticker} {intent.limit ? <>limit <b>{price(intent.limit)}</b></> : 'at market'}</span>,
      hint: problem ? <span className="neg">{problem}</span>
        : check ? <span>About {money(check.estNotional, { compact: true })}, fee {money(check.estCommission, { decimals: 2 })}{check.post ? `, ${(check.post.positionWeight * 100).toFixed(1)}% of NAV after` : ''}{state.clock.phase !== 'open' && !intent.limit ? '. Fills at the next open.' : ''}{check.warnings.filter((w) => !w.startsWith('The market is closed'))[0] ? <span className="warn"> {check.warnings.filter((w) => !w.startsWith('The market is closed'))[0]}</span> : null}</span> : undefined,
      right: <span className="kbd">Enter</span>,
      disabled: !!problem,
      run: run('trade', () => { if (draft) controller.act((s) => submitOrder(s, draft)); }),
    });
  }

  // ── actions ──
  const running = controller.running;
  const phase = state.clock.phase;
  const atRisk = state.clients.filter((c) => c.status !== 'departed' && c.type !== 'founder' && c.confidence < 40 && canCall(state, c));
  const actions: (Omit<Item, 'group' | 'label'> & { label: string; keys?: string; show?: boolean; kw?: string })[] = [
    { id: 'a:play', label: running ? 'Pause the market' : phase === 'pre' ? 'Open the market' : 'Resume the market', keys: 'Space', show: phase !== 'closed', kw: 'play start run time', text: '', run: run('a:play', () => controller.toggle()) },
    { id: 'a:15', label: 'Advance 15 minutes', keys: '.', show: phase !== 'closed', kw: 'skip forward time', text: '', run: run('a:15', () => controller.advance(15)) },
    { id: 'a:event', label: 'Advance to the next event', keys: '>', show: phase !== 'closed', kw: 'skip news', text: '', run: run('a:event', () => controller.advanceToNextEvent()) },
    { id: 'a:close', label: 'Run to the close', show: phase !== 'closed', kw: 'skip end of day 16:00', text: '', run: run('a:close', () => controller.skipToClose()) },
    { id: 'a:next', label: 'Start the next trading day', keys: 'Shift Enter', show: phase === 'closed', kw: 'next day tomorrow continue', text: '', run: run('a:next', () => { controller.nextDay(); go('terminal'); }) },
    { id: 'a:save', label: 'Save the game', keys: 'Ctrl S', kw: 'save', text: '', run: run('a:save', () => void controller.save(controller.slot ?? 'slot1', 'Quick save')) },
    { id: 'a:callrisk', label: atRisk.length ? `Call ${atRisk.length} at-risk client${atRisk.length === 1 ? '' : 's'}` : 'Call at-risk clients', show: true, disabled: !atRisk.length, kw: 'phone investors confidence', text: '', hint: atRisk.length ? undefined : 'Nobody at risk is waiting for a call.', run: run('a:callrisk', () => { let n = 0; controller.act((s) => { for (const c of atRisk) if (callClient(s, c.id).ok) n++; }); controller.toast('success', `Called ${n} client${n === 1 ? '' : 's'}`); }) },
    { id: 'a:letter', label: 'Send an investor letter', kw: 'clients update newsletter', text: '', run: run('a:letter', () => { const r = controller.act((s) => sendLetter(s)); controller.toast(r?.ok ? 'success' : 'danger', r?.ok ? 'Investor letter sent' : 'Not possible', r?.ok ? `Confidence +${r.gain}` : r?.error); }) },
    { id: 'a:theme', label: `Switch to ${getSettings().theme === 'dark' ? 'light' : 'dark'} theme`, kw: 'appearance colour mode', text: '', run: run('a:theme', () => updateSettings({ theme: getSettings().theme === 'dark' ? 'light' : 'dark' })) },
    { id: 'a:mute', label: getSettings().muted ? 'Unmute sound' : 'Mute sound', kw: 'audio volume', text: '', run: run('a:mute', () => updateSettings({ muted: !getSettings().muted })) },
    { id: 'a:keys', label: 'Show keyboard shortcuts', keys: '?', kw: 'help hotkeys', text: '', run: run('a:keys', openKeys) },
  ];
  for (const a of actions) {
    if (a.show === false) continue;
    items.push({ ...a, group: 'Actions', text: `${a.label} ${a.kw ?? ''}`, label: a.label, right: a.keys ? <span className="kbd">{a.keys}</span> : undefined });
  }

  // ── screens ──
  for (const n of NAV) {
    items.push({ id: `s:${n.screen}`, group: 'Screens', text: `${n.label} ${n.keywords ?? ''}`, label: n.label, right: <span className="kbd">{n.key}</span>, run: run(`s:${n.screen}`, () => go(n.screen)) });
  }

  // ── instruments (only when searching) ──
  if (query && !intent) {
    const scored = state.instruments
      .map((i) => ({ i, s: Math.max(matchScore(query, i.id) * 1.25, matchScore(query, i.name)) }))
      .filter((x) => x.s >= 30)
      .sort((a, b) => b.s - a.s)
      .slice(0, 6);
    for (const { i, s } of scored) {
      const ch = i.price / i.prevClose - 1;
      const held = state.fund.positions[i.id]?.qty ?? 0;
      items.push({
        id: `i:${i.id}`, group: 'Instruments', text: `${i.id} ${i.name}`, score: Math.min(110, s),
        label: <span><b>{i.id}</b> <span className="muted">{i.name}</span></span>,
        hint: held ? <span className={held > 0 ? 'pos' : 'neg'}>{held > 0 ? 'Long' : 'Short'} {Math.abs(held).toLocaleString('en-US')}</span> : undefined,
        right: <span className="num">{price(i.price)} <span className={ch >= 0 ? 'pos' : 'neg'}>{pct(ch)}</span></span>,
        run: run(`i:${i.id}`, () => { selectInstrument(i.id); go('instrument', i.id); }),
      });
      // exact ticker: offer quick trade shortcuts
      if (s >= 100 * 1.25 - 1e-9) {
        items.push({ id: `i:${i.id}:buy`, group: 'Instruments', score: 109, text: `${i.id} buy`, label: <span>Buy or cover {i.id}…</span>, hint: 'Opens the order ticket', run: run(`i:${i.id}:buy`, () => { prefillTicket({ instrument: i.id, side: held < 0 ? 'cover' : 'buy' }); go('instrument', i.id); }) });
        items.push({ id: `i:${i.id}:sell`, group: 'Instruments', score: 108, text: `${i.id} sell`, label: <span>Sell or short {i.id}…</span>, hint: 'Opens the order ticket', run: run(`i:${i.id}:sell`, () => { prefillTicket({ instrument: i.id, side: held > 0 ? 'sell' : 'short' }); go('instrument', i.id); }) });
      }
    }
  }

  // ── clients (only when searching) ──
  if (query && !intent) {
    const navpu = summarize(state).navPerUnit;
    const scored = state.clients.map((c) => ({ c, s: matchScore(query, c.name) })).filter((x) => x.s >= 30).sort((a, b) => b.s - a.s).slice(0, 4);
    for (const { c, s } of scored) {
      items.push({
        id: `c:${c.id}`, group: 'Clients', text: c.name, score: s,
        label: <span>{c.name} <span className="muted">{clientTypeLabel(c.type)}</span></span>,
        right: <span className="num">{money(clientValueCents(c, navpu), { compact: true })}{c.type !== 'founder' && <span className={c.confidence < 40 ? 'neg' : c.confidence < 65 ? 'warn' : 'pos'}> {Math.round(c.confidence)}</span>}</span>,
        run: run(`c:${c.id}`, () => go('clients', c.id)),
      });
    }
  }

  if (!query) {
    const recent = loadRecent();
    const byId = new Map(items.map((i) => [i.id, i]));
    const rec = recent.map((id) => byId.get(id)).filter((x): x is Item => !!x).map((i) => ({ ...i, group: 'Recent' as const, id: `r:${i.id}` }));
    return [...rec, ...items.filter((i) => i.group === 'Actions').slice(0, 6), ...items.filter((i) => i.group === 'Screens')];
  }
  if (intent) return items.filter((i) => i.group === 'Trade');
  // score everything, then show groups in order of their best match
  const ranked = items
    .map((i) => {
      if (i.score !== undefined) return { i, s: i.score };
      const title = typeof i.label === 'string' ? i.label : '';
      const full = matchScore(query, i.text);
      return { i, s: Math.max(matchScore(query, title), full >= 30 ? full * 0.9 : 0) };
    })
    .filter((x) => x.s > 14);
  const best = new Map<Group, number>();
  for (const x of ranked) best.set(x.i.group, Math.max(best.get(x.i.group) ?? 0, x.s));
  const order: Group[] = ['Trade', 'Screens', 'Actions', 'Instruments', 'Clients'];
  const counts = new Map<Group, number>();
  return ranked
    .sort((a, b) => (best.get(b.i.group)! - best.get(a.i.group)!) || order.indexOf(a.i.group) - order.indexOf(b.i.group) || b.s - a.s)
    .map((x) => x.i)
    .filter((x) => {
      const n = (counts.get(x.group) ?? 0) + 1;
      counts.set(x.group, n);
      return n <= (x.group === 'Instruments' ? 8 : 5);
    });
}

export function CommandPalette({ open, setOpen, openKeys }: { open: boolean; setOpen: (v: boolean) => void; openKeys: () => void }) {
  const state = useGame();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(!open); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);
  useEffect(() => { if (open) { setQ(''); setSel(0); setTimeout(() => input.current?.focus(), 0); } }, [open]);

  const close = () => setOpen(false);
  const items = useMemo(() => (open ? buildItems(state, q, close, openKeys) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open, q, state, state.clock.minute, state.clock.phase, controller.running]);
  useEffect(() => { setSel(0); }, [q]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-idx="${sel}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [sel]);
  if (!open) return null;

  const pick = (i: number) => { const it = items[i]; if (it && !it.disabled) it.run(); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(items.length - 1, s + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(sel); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
  };
  let lastGroup: Group | null = null;
  return (
    <div className="palette-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="palette" role="dialog" aria-label="Command palette">
        <div className="palette-input">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder="Search instruments, clients and screens, or type “buy 100 TFX”"
            aria-label="Command" aria-controls="palette-list" aria-activedescendant={items[sel] ? `pal-${sel}` : undefined} data-testid="palette-input" />
          <span className="kbd">Esc</span>
        </div>
        <div className="palette-list" id="palette-list" role="listbox" ref={list}>
          {!items.length && (
            <div className="palette-empty">
              Nothing matches “{q}”. Try a ticker, a client name, a screen, or a trade such as <b>buy 100 TFX</b>, <b>sell all GOLD</b>, <b>short 5% KEST</b> or <b>buy 200 TFX @ 400</b>.
            </div>
          )}
          {items.map((it, i) => {
            const head = it.group !== lastGroup ? <div className="palette-group" key={`g-${it.group}`}>{it.group}</div> : null;
            lastGroup = it.group;
            return (
              <div key={it.id}>
                {head}
                <div id={`pal-${i}`} data-idx={i} role="option" aria-selected={i === sel} aria-disabled={it.disabled}
                  className={`palette-item ${i === sel ? 'on' : ''} ${it.disabled ? 'disabled' : ''}`}
                  onMouseMove={() => setSel(i)} onClick={() => pick(i)}>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="ellipsis">{it.label}</div>
                    {it.hint && <div className="small muted ellipsis">{it.hint}</div>}
                  </div>
                  {it.right && <div className="palette-right">{it.right}</div>}
                </div>
              </div>
            );
          })}
        </div>
        <div className="palette-foot small muted">
          <span><span className="kbd">↑</span> <span className="kbd">↓</span> move</span>
          <span><span className="kbd">Enter</span> run</span>
          <span>Trades: <b>buy 100 TFX</b>, <b>sell all GOLD</b>, <b>short 5% KEST</b>, <b>buy 50 TFX @ 400</b></span>
        </div>
      </div>
    </div>
  );
}
