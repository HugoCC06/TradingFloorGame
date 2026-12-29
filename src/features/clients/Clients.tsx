import { useEffect, useMemo, useState } from 'react';
import { controller } from '../../app/controller';
import { go } from '../../app/router';
import { useGame } from '../../app/store';
import { BALANCE } from '../../config/balance';
import { summarize } from '../../game/accounting';
import { assessPitch, callCapacity, callClient, canCall, careSettings, DEFAULT_CARE, clientTypeLabel, clientValueCents, declineProspect, dinnerClient, dinnerReady, feeConcession, mandateText, pitchProspect, sendLetter } from '../../game/clients';
import type { Client, ClientType, GameState, Prospect } from '../../game/types';
import { Badge, Bar, Empty, Stat, Tabs } from '../../ui/components';
import { cls, money, pct } from '../../ui/format';

const confTone = (c: number) => (c >= 65 ? 'pos' : c >= 40 ? 'warn' : 'neg');
const TYPE_COLOR: Record<ClientType, string> = { founder: '#c8a15a', hnw: '#e38c5a', family: '#9d86d6', institution: '#5fb6b0', corporate: '#c7a64a', pension: '#2ebd85' };
const TYPE_SHORT: Record<ClientType, string> = { founder: 'You', hnw: 'HNW', family: 'FO', institution: 'END', corporate: 'CORP', pension: 'PEN' };

type Tab = 'investors' | 'prospects' | 'flows';
type Filter = 'active' | 'risk' | 'redeeming' | 'departed';
type Sort = 'value' | 'conf' | 'name';

function toastResult(r: { ok: boolean; error?: string; gain?: number } | undefined, okTitle: string) {
  if (r) controller.toast(r.ok ? 'success' : 'danger', r.ok ? okTitle : 'Not possible', r.ok ? (r.gain ? `Confidence +${r.gain}` : '') : r.error);
}

export function Clients({ id }: { id?: string }) {
  const state = useGame();
  const s = summarize(state);
  const navpu = s.navPerUnit;
  const [tab, setTab] = useState<Tab>('investors');
  const ext = state.clients.filter((c) => c.status !== 'departed' && c.type !== 'founder');
  const atRisk = ext.filter((c) => c.confidence < 40).sort((a, b) => a.confidence - b.confidence);
  const callable = atRisk.filter((c) => canCall(state, c));
  const pending = state.flows.filter((f) => f.status === 'pending');
  const pendingOut = pending.filter((f) => f.kind === 'redemption');
  const outValue = pendingOut.reduce((a, f) => a + Math.round(f.amount * navpu * 100), 0);
  const openProspects = state.prospects.filter((p) => p.status === 'open' || p.status === 'pitched');
  const last21 = state.daily.slice(-21);
  const inflow = last21.reduce((a, d) => a + d.subscriptions, 0);
  const outflow = last21.reduce((a, d) => a + d.redemptions, 0);
  const avgConf = ext.length ? ext.reduce((a, c) => a + c.confidence, 0) / ext.length : 0;
  const largest = Math.max(0, ...ext.map((c) => clientValueCents(c, navpu)));
  const letterReady = state.clock.day - state.lastLetterDay >= BALANCE.clients.letterCooldownDays;
  const sel = state.clients.find((c) => c.id === id) ?? null;

  const callAll = () => {
    let n = 0, gain = 0;
    controller.act((st) => {
      for (const c of callable) { const r = callClient(st, c.id); if (r.ok) { n++; gain += r.gain ?? 0; } }
    });
    controller.toast('success', `Called ${n} client${n === 1 ? '' : 's'}`, `Average confidence +${n ? (gain / n).toFixed(1) : 0}`);
  };

  return (
    <div>
      <div className="page-h">
        <div><h1>Clients</h1><div className="sub">Investors buy and redeem units at NAV. Keep them confident with returns, discipline and attention.</div></div>
        <button className="btn" disabled={!letterReady} onClick={() => toastResult(controller.act((st) => sendLetter(st)), 'Investor letter sent')}>
          {letterReady ? 'Send investor letter' : `Next letter in ${BALANCE.clients.letterCooldownDays - (state.clock.day - state.lastLetterDay)}d`}
        </button>
      </div>

      <div className="stats mb">
        <Stat label="Clients" value={ext.length} sub={<span className="muted">+ founder capital</span>} />
        <Stat label="AUM" value={money(s.nav, { compact: true })} />
        <Stat label="Net flows (21d)" value={money(inflow - outflow, { compact: true, sign: true })} valueClass={cls(inflow - outflow)} sub={<span className="muted">in {money(inflow, { compact: true })} · out {money(outflow, { compact: true })}</span>} />
        <Stat label="Avg confidence" value={Math.round(avgConf)} valueClass={confTone(avgConf)} sub={<Bar value={avgConf} max={100} tone={confTone(avgConf)} />} />
        <Stat label="Largest client" value={pct(largest / Math.max(s.nav, 1), 0, false)} sub={<span className="muted">of AUM</span>} />
        <Stat label="Reputation" value={Math.round(state.reputation)} sub={<Bar value={state.reputation} max={100} />} />
      </div>

      <ClientCarePanel state={state} />

      {(atRisk.length > 0 || pendingOut.length > 0 || openProspects.length > 0) && (
        <div className="attention mb">
          {atRisk.length > 0 && (
            <div className="att-card neg">
              <div className="spread"><b>{atRisk.length} client{atRisk.length > 1 ? 's' : ''} at risk</b>{callable.length > 1 && <button className="btn sm" onClick={callAll}>Call all ({callable.length})</button>}</div>
              {atRisk.slice(0, 3).map((c) => (
                <div key={c.id} className="att-row">
                  <button className="link-btn ellipsis" onClick={() => go('clients', c.id)}>{c.name}</button>
                  <span className={`num small ${confTone(c.confidence)}`}>{Math.round(c.confidence)}</span>
                  <button className="btn sm" disabled={!canCall(state, c)} onClick={() => toastResult(controller.act((st) => callClient(st, c.id)), `Called ${c.name}`)}>{canCall(state, c) ? 'Call' : 'Called'}</button>
                </div>
              ))}
              {atRisk[0]?.concerns[0] && <div className="small muted ellipsis">Top concern: {atRisk[0].concerns[0]}</div>}
            </div>
          )}
          {pendingOut.length > 0 && (
            <div className="att-card warn">
              <b>{money(outValue, { compact: true })} leaving</b>
              <div className="small muted">{pendingOut.length} redemption{pendingOut.length > 1 ? 's' : ''}, next due {Math.min(...pendingOut.map((f) => f.effectiveDay)) - state.clock.day <= 0 ? 'today' : `in ${Math.min(...pendingOut.map((f) => f.effectiveDay)) - state.clock.day}d`}.</div>
              <div className="small muted">Free cash {money(s.freeCash, { compact: true })}{s.freeCash < outValue ? <span className="neg"> — short; holdings will be sold</span> : ' — covered'}.</div>
              <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => setTab('flows')}>View flows</button>
            </div>
          )}
          {openProspects.length > 0 && (
            <div className="att-card accent">
              <b>{openProspects.length} prospect{openProspects.length > 1 ? 's' : ''} · {money(openProspects.reduce((a, p) => a + p.amount, 0), { compact: true })} potential</b>
              <div className="small muted">{openProspects.filter((p) => p.status === 'open').length} waiting for a pitch{openProspects.some((p) => p.status === 'open') ? `, soonest expires in ${Math.min(...openProspects.filter((p) => p.status === 'open').map((p) => p.expiresDay)) - state.clock.day}d` : ''}.</div>
              <button className="btn sm primary" style={{ alignSelf: 'flex-start' }} onClick={() => setTab('prospects')}>Review prospects</button>
            </div>
          )}
        </div>
      )}

      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'investors', label: `Investors (${ext.length})` },
        { id: 'prospects', label: `Prospects (${openProspects.length})` },
        { id: 'flows', label: `Capital flows (${pending.length})` },
      ]} />
      {tab === 'investors' && <InvestorList state={state} navpu={navpu} />}
      {tab === 'prospects' && <Prospects state={state} />}
      {tab === 'flows' && <Flows state={state} navpu={navpu} />}
      {sel && <ClientDrawer state={state} c={sel} navpu={navpu} />}
    </div>
  );
}

function ClientCarePanel({ state }: { state: GameState }) {
  const care = state.clientCare ?? DEFAULT_CARE;
  const cap = callCapacity(state);
  const ir = state.staff.filter((e) => e.role === 'ir').length;
  const set = (patch: Partial<typeof care>) => controller.act((s) => { Object.assign(careSettings(s), patch); });
  const dinner = BALANCE.clients.dinnerCost * 100;
  const on = care.autoCall || care.autoDinner;
  return (
    <div className={`care-panel ${on ? 'on' : ''}`}>
      <div className="care-head">
        <div>
          <b>Relationship autopilot</b>
          <div className="small muted">{on ? 'Runs after every close, least confident clients first.' : 'Let the firm handle routine calls and dinners for you after each close.'}</div>
        </div>
        <div className="small muted">{cap} calls a day · {ir ? `${ir} investor-relations hire${ir === 1 ? '' : 's'}` : 'you alone — hire investor relations for more'}</div>
      </div>
      <div className="care-rules">
        <label className="care-rule">
          <input type="checkbox" checked={care.autoCall} onChange={(e) => set({ autoCall: e.target.checked })} />
          <span>Call clients whose confidence is below</span>
          <select className="input" value={care.callBelow} onChange={(e) => set({ callBelow: Number(e.target.value) })} aria-label="Call threshold">
            {[40, 50, 60, 70, 80, 101].map((v) => <option key={v} value={v}>{v > 100 ? 'any level' : v}</option>)}
          </select>
        </label>
        <label className="care-rule">
          <input type="checkbox" checked={care.autoDinner} onChange={(e) => set({ autoDinner: e.target.checked })} />
          <span>Host dinners for clients below</span>
          <select className="input" value={care.dinnerBelow} onChange={(e) => set({ dinnerBelow: Number(e.target.value) })} aria-label="Dinner threshold">
            {[30, 40, 50, 60].map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
          <span>up to</span>
          <select className="input" value={care.dinnerBudget} onChange={(e) => set({ dinnerBudget: Number(e.target.value) })} aria-label="Dinner budget">
            {[1, 3, 5, 10].map((n) => <option key={n} value={n * dinner}>{money(n * dinner, { compact: true })}</option>)}
          </select>
          <span className="muted">every 21 days{care.autoDinner ? ` (${money(care.spent, { compact: true })} used)` : ''}</span>
        </label>
      </div>
    </div>
  );
}

function InvestorList({ state, navpu }: { state: GameState; navpu: number }) {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('active');
  const [sort, setSort] = useState<Sort>('value');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const counts = {
    active: state.clients.filter((c) => c.status !== 'departed').length,
    risk: state.clients.filter((c) => c.status !== 'departed' && c.type !== 'founder' && c.confidence < 40).length,
    redeeming: state.clients.filter((c) => c.status === 'redeeming').length,
    departed: state.clients.filter((c) => c.status === 'departed').length,
  };
  const rows = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return state.clients
      .filter((c) => (filter === 'departed' ? c.status === 'departed' : c.status !== 'departed'))
      .filter((c) => filter !== 'risk' || (c.type !== 'founder' && c.confidence < 40))
      .filter((c) => filter !== 'redeeming' || c.status === 'redeeming')
      .filter((c) => !ql || c.name.toLowerCase().includes(ql) || clientTypeLabel(c.type).toLowerCase().includes(ql))
      .sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : sort === 'conf' ? (a.type === 'founder' ? 1 : b.type === 'founder' ? -1 : a.confidence - b.confidence) : clientValueCents(b, navpu) - clientValueCents(a, navpu)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.clients, state.clock.day, state.clock.minute, q, filter, sort, navpu]);
  const total = Math.max(1, state.fund.unitsOutstanding);
  const selectable = rows.filter((c) => c.type !== 'founder' && c.status !== 'departed');
  const chosen = selectable.filter((c) => picked.has(c.id));
  const toCall = chosen.filter((c) => canCall(state, c));
  const toDine = chosen.filter((c) => dinnerReady(state, c));
  const dinnerCost = BALANCE.clients.dinnerCost * 100;
  const allPicked = selectable.length > 0 && chosen.length === selectable.length;
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const bulk = (kind: 'call' | 'dinner') => {
    let n = 0, gain = 0, skipped = 0;
    controller.act((st) => {
      for (const c of kind === 'call' ? toCall : toDine) {
        const r = kind === 'call' ? callClient(st, c.id) : dinnerClient(st, c.id);
        if (r.ok) { n++; gain += r.gain ?? 0; } else skipped++;
      }
    });
    controller.toast(n ? 'success' : 'warning', kind === 'call' ? `Called ${n} client${n === 1 ? '' : 's'}` : `Hosted ${n} dinner${n === 1 ? '' : 's'}`, n ? `Average confidence +${(gain / n).toFixed(1)}${skipped ? ` · ${skipped} skipped (not enough company cash)` : ''}` : 'Not enough company cash.');
    setPicked(new Set());
  };
  return (
    <div className="panel">
      <div className="list-toolbar">
      <div className="row wrap" style={{ padding: 10 }}>
        <input className="input" style={{ width: 220 }} placeholder="Search clients" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search clients" />
        <div className="seg" role="group" aria-label="Filter">
          {([['active', 'Active'], ['risk', 'At risk'], ['redeeming', 'Redeeming'], ['departed', 'Departed']] as [Filter, string][]).map(([k, l]) => (
            <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l} <span className="dim">{counts[k]}</span></button>
          ))}
        </div>
        <div className="grow" />
        <label className="small muted row">Sort
          <select className="input" value={sort} onChange={(e) => setSort(e.target.value as Sort)} style={{ height: 26 }}>
            <option value="value">Largest first</option><option value="conf">Least confident first</option><option value="name">Name</option>
          </select>
        </label>
      </div>
      <div className={`bulk-bar ${chosen.length ? 'on' : ''}`}>
        <label className="row small" style={{ gap: 8 }}>
          <input type="checkbox" checked={allPicked} ref={(el) => { if (el) el.indeterminate = chosen.length > 0 && !allPicked; }}
            onChange={() => setPicked(allPicked ? new Set() : new Set(selectable.map((c) => c.id)))} aria-label="Select all shown" />
          {chosen.length ? `${chosen.length} selected` : 'Select clients to act on several at once'}
        </label>
        {chosen.length > 0 && (
          <div className="row" style={{ gap: 6 }}>
            <button className="btn sm primary" disabled={!toCall.length} onClick={() => bulk('call')}>Call {toCall.length || ''}</button>
            <button className="btn sm" disabled={!toDine.length} onClick={() => bulk('dinner')}>Host {toDine.length || ''} dinner{toDine.length === 1 ? '' : 's'}{toDine.length ? ` · ${money(toDine.length * dinnerCost, { compact: true })}` : ''}</button>
            <button className="btn sm ghost" onClick={() => setPicked(new Set())}>Clear</button>
          </div>
        )}
      </div>
      </div>
      {!rows.length && <Empty>{filter === 'risk' ? 'Nobody is at risk right now.' : 'No clients match.'}</Empty>}
      {rows.map((c) => {
        const val = clientValueCents(c, navpu);
        const gain = val - c.netContributed;
        return (
          <div key={c.id} className={`client-row ${picked.has(c.id) ? 'picked' : ''}`} onClick={() => go('clients', c.id)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && go('clients', c.id)}>
            <span className="cr-pick" onClick={(e) => e.stopPropagation()}>
              {c.type !== 'founder' && c.status !== 'departed' && <input type="checkbox" checked={picked.has(c.id)} onChange={() => toggle(c.id)} aria-label={`Select ${c.name}`} />}
            </span>
            <span className="avatar" style={{ background: TYPE_COLOR[c.type] + '26', color: TYPE_COLOR[c.type] }}>{TYPE_SHORT[c.type]}</span>
            <div className="cr-name">
              <b className="ellipsis">{c.name}</b>
              <span className="small dim ellipsis">{clientTypeLabel(c.type)} · {pct(c.units / total, 1, false)} of fund{c.status === 'redeeming' ? ' · ' : ''}{c.status === 'redeeming' && <span className="warn">redeeming</span>}</span>
            </div>
            <div className="cr-val num">
              <span>{money(val, { compact: true })}</span>
              {c.status !== 'departed' && <span className={`small ${cls(gain)}`}>{money(gain, { compact: true, sign: true })}</span>}
            </div>
            <div className="cr-conf">
              {c.type === 'founder' ? <span className="small dim">—</span> : (<>
                <span className={`small num ${confTone(c.confidence)}`}>{Math.round(c.confidence)}</span>
                <Bar value={c.confidence} max={100} tone={confTone(c.confidence)} />
              </>)}
            </div>
            <div className="cr-concern small ellipsis">{c.type === 'founder' ? <span className="dim">Your own capital</span> : c.concerns[0] ? <span className="warn">{c.concerns[0]}</span> : <span className="pos">Happy</span>}</div>
            <div className="cr-act" onClick={(e) => e.stopPropagation()}>
              {c.type !== 'founder' && c.status !== 'departed' && (
                <>
                  <button className="btn sm" disabled={!canCall(state, c)} title={canCall(state, c) ? 'Free; boosts confidence' : `Next call in ${BALANCE.clients.callCooldownDays - (state.clock.day - c.lastCallDay)}d`} onClick={() => toastResult(controller.act((st) => callClient(st, c.id)), `Called ${c.name}`)}>{canCall(state, c) ? 'Call' : 'Called'}</button>
                  <button className="btn sm" disabled={!dinnerReady(state, c)} title={dinnerReady(state, c) ? `Costs ${money(dinnerCost)} of company cash` : `Next dinner in ${BALANCE.clients.dinnerCooldownDays - (state.clock.day - c.lastDinnerDay)}d`} onClick={() => toastResult(controller.act((st) => dinnerClient(st, c.id)), `Hosted ${c.name}`)}>Dinner</button>
                </>
              )}
              <span className="dim" aria-hidden>›</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ClientDrawer({ state, c, navpu }: { state: GameState; c: Client; navpu: number }) {
  const close = () => go('clients');
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  const val = clientValueCents(c, navpu);
  const dinnerReady = state.clock.day - c.lastDinnerDay >= BALANCE.clients.dinnerCooldownDays;
  const concessionReady = state.clock.day - c.lastConcessionDay >= 60;
  const ext = c.type !== 'founder';
  return (
    <div className="drawer-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <aside className="drawer" role="dialog" aria-label={c.name}>
        <div className="drawer-h">
          <span className="avatar lg" style={{ background: TYPE_COLOR[c.type] + '26', color: TYPE_COLOR[c.type] }}>{TYPE_SHORT[c.type]}</span>
          <div className="grow" style={{ minWidth: 0 }}>
            <h2 className="ellipsis">{c.name}</h2>
            <div className="row small" style={{ gap: 6, marginTop: 3 }}><Badge>{clientTypeLabel(c.type)}</Badge><Badge tone={c.status === 'active' ? 'pos' : c.status === 'redeeming' ? 'warn' : 'neg'}>{c.status}</Badge></div>
          </div>
          <button className="btn ghost icon" onClick={close} aria-label="Close">✕</button>
        </div>
        <div className="drawer-b">
          <div className="stats" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
            <Stat label="Account value" value={money(val, { compact: true })} sub={<span className={cls(val - c.netContributed)}>{money(val - c.netContributed, { compact: true, sign: true })}</span>} />
            {ext ? <Stat label="Confidence" value={Math.round(c.confidence)} valueClass={confTone(c.confidence)} sub={<Bar value={c.confidence} max={100} tone={confTone(c.confidence)} />} /> : <Stat label="Fees" value="None" />}
            {ext ? <Stat label="Relationship" value={Math.round(c.relationship)} sub={<Bar value={c.relationship} max={100} />} /> : <Stat label="Units" value={c.units.toFixed(0)} />}
          </div>

          {ext && c.status !== 'departed' && (
            <div className="drawer-sec">
              <div className="tiny mb">Actions</div>
              <div className="action-grid">
                <button className="action" disabled={!canCall(state, c)} onClick={() => toastResult(controller.act((s) => callClient(s, c.id)), 'Call went well')}>
                  <b>Call</b><span>Free · every {BALANCE.clients.callCooldownDays} days</span>
                </button>
                <button className="action" disabled={!dinnerReady} onClick={() => toastResult(controller.act((s) => dinnerClient(s, c.id)), 'Dinner hosted')}>
                  <b>Host dinner</b><span>{money(BALANCE.clients.dinnerCost * 100, { compact: true })} · bigger boost</span>
                </button>
                <button className="action" disabled={!concessionReady} onClick={() => toastResult(controller.act((s) => feeConcession(s, c.id)), 'Fee concession granted')}>
                  <b>Cut fees</b><span>Permanent · +14 confidence</span>
                </button>
              </div>
            </div>
          )}

          {ext && (
            <div className="drawer-sec">
              <div className="tiny mb">What they think</div>
              {c.concerns.length ? c.concerns.map((x) => <div key={x} className="concern neg">● {x}</div>) : <div className="concern pos">● Satisfied with the relationship</div>}
            </div>
          )}

          {ext && (
            <div className="drawer-sec">
              <div className="tiny mb">Profile</div>
              <div className="kv">
                <span>Return target</span><span>{pct(c.expectedReturn, 1, false)}/yr</span>
                <span>Drawdown tolerance</span><span>{pct(c.drawdownTolerance, 0, false)}</span>
                <span>Risk appetite</span><span>{c.riskTolerance > 0.6 ? 'High' : c.riskTolerance > 0.4 ? 'Moderate' : 'Low'}</span>
                <span>Withdrawal sensitivity</span><span>{c.withdrawalSensitivity > 1.2 ? 'High' : c.withdrawalSensitivity > 0.9 ? 'Moderate' : 'Low'}</span>
                <span>Horizon / notice</span><span>{Math.round((c.horizonDays / 252) * 10) / 10}y / {c.noticeDays}d</span>
                <span>Fees</span><span>{(c.mgmtFee * 100).toFixed(2)}% + {(c.perfFee * 100).toFixed(1)}%</span>
                <span>High-water mark</span><span>{c.hwm.toFixed(3)}</span>
                <span>Net contributed</span><span>{money(c.netContributed, { compact: true })}</span>
              </div>
              {mandateText(c.mandate).length > 0 && <div className="small mt"><span className="muted">Mandate: </span>{mandateText(c.mandate).join(' · ')}</div>}
            </div>
          )}

          <div className="drawer-sec">
            <div className="tiny mb">History</div>
            {[...c.history].reverse().map((h, i) => (
              <div key={i} className="hist-row small"><span className="dim">{h.date}</span><span>{h.text}</span>{h.delta ? <span className={cls(h.delta)}>{h.delta > 0 ? '+' : ''}{h.delta}</span> : null}</div>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}

function ProspectCard({ state, p }: { state: GameState; p: Prospect }) {
  const a = assessPitch(state, p);
  const prob = a.probability;
  const tone = prob > 0.55 ? 'pos' : prob > 0.3 ? 'warn' : 'neg';
  return (
    <div className="prospect-card">
      <div className="spread" style={{ alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0 }}>
          <b className="ellipsis" style={{ display: 'block' }}>{p.name}</b>
          <span className="small dim">{clientTypeLabel(p.type)}</span>
        </div>
        <span className="num" style={{ fontSize: 16, fontWeight: 600 }}>{money(p.amount, { compact: true })}</span>
      </div>
      <div className="win">
        <div className="spread small"><span className="muted">Win chance</span><b className={tone}>{Math.round(prob * 100)}%</b></div>
        <Bar value={prob} max={1} tone={tone} />
      </div>
      <div className="small muted">{p.note} · seeks {pct(p.expectedReturn, 0, false)}/yr{mandateText(p.mandate).length ? ` · ${mandateText(p.mandate).join(', ')}` : ''}</div>
      {a.blockers.map((b) => <div key={b} className="small neg">✕ {b}</div>)}
      <details className="small">
        <summary className="dim" style={{ cursor: 'pointer' }}>Why this chance?</summary>
        {a.factors.map((f) => <div key={f.label} className="spread"><span className="muted">{f.label}</span><span className={cls(f.effect)}>{f.effect >= 0 ? '+' : ''}{Math.round(f.effect * 100)}</span></div>)}
      </details>
      <div className="spread mt">
        <span className="small dim">{p.status === 'pitched' ? `Decision in ${Math.max(0, (p.resolveDay ?? 0) - state.clock.day)}d` : `Expires in ${p.expiresDay - state.clock.day}d`}</span>
        {p.status === 'open' ? (
          <div className="row" style={{ gap: 4 }}>
            <button className="btn sm ghost" onClick={() => controller.act((s) => declineProspect(s, p.id))}>Decline</button>
            <button className="btn sm primary" onClick={() => { const r = controller.act((s) => pitchProspect(s, p.id)); if (r && !r.ok) controller.toast('danger', 'Cannot pitch', r.error); }}>Pitch · {money(a.cost, { compact: true })}</button>
          </div>
        ) : <Badge tone="accent">Pitched</Badge>}
      </div>
    </div>
  );
}

function Prospects({ state }: { state: GameState }) {
  const open = state.prospects.filter((p) => p.status === 'open' || p.status === 'pitched').sort((a, b) => assessPitch(state, b).probability - assessPitch(state, a).probability);
  const recent = state.prospects.filter((p) => (p.status === 'won' || p.status === 'lost') && p.createdDay > state.clock.day - 30).slice(-6).reverse();
  return (
    <div>
      {!open.length && <div className="panel"><Empty>No prospects right now. Reputation, performance, investor-relations staff, a better office and marketing all bring more.</Empty></div>}
      <div className="prospect-grid">{open.map((p) => <ProspectCard key={p.id} state={state} p={p} />)}</div>
      {recent.length > 0 && (
        <div className="panel mt">
          <div className="panel-h"><h3>Recent results</h3></div>
          {recent.map((p) => <div key={p.id} className="list-row small"><Badge tone={p.status === 'won' ? 'pos' : 'neg'}>{p.status}</Badge><span className="grow">{p.name}</span><span className="num">{money(p.amount, { compact: true })}</span></div>)}
        </div>
      )}
    </div>
  );
}

function Flows({ state, navpu }: { state: GameState; navpu: number }) {
  const pending = state.flows.filter((f) => f.status === 'pending').sort((a, b) => a.effectiveDay - b.effectiveDay);
  const settled = state.flows.filter((f) => f.status === 'settled').slice(-20).reverse();
  const name = (id: string) => state.clients.find((c) => c.id === id)?.name ?? 'Unknown';
  const row = (f: (typeof state.flows)[number], val: number, when: string) => (
    <div key={f.id} className="list-row small">
      <Badge tone={f.kind === 'subscription' ? 'pos' : 'neg'}>{f.kind === 'subscription' ? 'IN' : 'OUT'}</Badge>
      <button className="link-btn grow ellipsis" style={{ textAlign: 'left' }} onClick={() => go('clients', f.clientId)}>{name(f.clientId)}</button>
      <span className="num">{money(val, { compact: true })}</span>
      <span className="dim" style={{ width: 110, textAlign: 'right' }}>{when}</span>
    </div>
  );
  return (
    <div className="grid g2">
      <div className="panel">
        <div className="panel-h"><h3>Pending ({pending.length})</h3></div>
        {!pending.length && <Empty>No pending subscriptions or redemptions.</Empty>}
        {pending.map((f) => row(f, f.kind === 'subscription' ? f.amount : Math.round(f.amount * navpu * 100), f.effectiveDay - state.clock.day <= 0 ? "at today's close" : `in ${f.effectiveDay - state.clock.day}d`))}
        {pending.some((f) => f.kind === 'redemption') && <div className="small dim" style={{ padding: 10 }}>Redemptions are paid from free cash at the close; if cash is short, holdings are sold pro rata.</div>}
      </div>
      <div className="panel">
        <div className="panel-h"><h3>Recently settled</h3></div>
        {!settled.length && <Empty>Nothing settled yet.</Empty>}
        {settled.map((f) => row(f, f.settledValue ?? 0, `day ${f.effectiveDay - state.startDay + 1}`))}
      </div>
    </div>
  );
}
