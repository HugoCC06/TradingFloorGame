import { useState, type ReactNode } from 'react';
import { go } from '../../app/router';
import { selectInstrument, useSelected } from '../../app/selection';
import { useGame } from '../../app/store';
import { Panel } from '../../ui/components';
import { OrderTicket } from '../orders/OrderTicket';
import { CalendarPanel, ChartPanel, IntradayPanel, NewsPanel, OpenOrdersPanel, PositionsPanel, RiskMini, WatchlistPanel } from './panels';

interface Tab { id: string; label: ReactNode; body: ReactNode; action?: ReactNode }

/** A panel whose body switches between tabs; the active tab is remembered per panel. */
function TabPanel({ storageKey, tabs, className }: { storageKey: string; tabs: Tab[]; className?: string }) {
  const [active, setActive] = useState(() => {
    try { return localStorage.getItem(storageKey) ?? tabs[0].id; } catch { return tabs[0].id; }
  });
  const cur = tabs.find((t) => t.id === active) ?? tabs[0];
  const pick = (id: string) => { setActive(id); try { localStorage.setItem(storageKey, id); } catch { /* ignore */ } };
  return (
    <section className={`panel ${className ?? ''}`}>
      <div className="panel-h tabs-h" role="tablist">
        <div className="row" style={{ gap: 2 }}>
          {tabs.map((t) => (
            <button key={t.id} role="tab" aria-selected={t.id === cur.id} className={`tab-btn ${t.id === cur.id ? 'on' : ''}`} onClick={() => pick(t.id)}>{t.label}</button>
          ))}
        </div>
        {cur.action}
      </div>
      <div className="panel-b flush scroll" role="tabpanel">{cur.body}</div>
    </section>
  );
}

const Count = ({ n, tone }: { n: number; tone?: 'neg' | 'accent' }) => (n > 0 ? <span className={`tab-cnt ${tone ?? ''}`}>{n}</span> : null);

export function Terminal() {
  const state = useGame();
  const selected = useSelected();
  const openOrders = state.orders.filter((o) => o.status === 'open').length;
  const positions = Object.keys(state.fund.positions).length;
  const unread = state.news.filter((n) => !n.read && n.severity >= 2).length;
  const breaches = state.risk.breaches.filter((b) => b.severity !== 'warning').length;

  return (
    <div className="terminal2">
      <div className="t-left">
        <Panel title="Watchlist" flush className="fill">
          <WatchlistPanel state={state} selected={selected} fill />
        </Panel>
        <Panel title="Fund today"><IntradayPanel state={state} /></Panel>
      </div>
      <div className="t-mid">
        <Panel flush className="fill chart-panel"><ChartPanel state={state} id={selected} height="fill" /></Panel>
        <TabPanel storageKey="tf.term.bottom" className="t-bottom" tabs={[
          { id: 'positions', label: <>Positions <Count n={positions} /></>, body: <PositionsPanel state={state} compact onSelect={(id) => selectInstrument(id)} />, action: <button className="btn sm ghost" onClick={() => go('portfolio')}>Portfolio ›</button> },
          { id: 'orders', label: <>Working orders <Count n={openOrders} tone="accent" /></>, body: <OpenOrdersPanel state={state} />, action: <button className="btn sm ghost" onClick={() => go('orders')}>History ›</button> },
          { id: 'calendar', label: 'Upcoming events', body: <CalendarPanel state={state} />, action: <button className="btn sm ghost" onClick={() => go('research')}>Calendar ›</button> },
        ]} />
      </div>
      <div className="t-right">
        <Panel title="Order ticket"><OrderTicket state={state} instrumentId={selected} compact /></Panel>
        <TabPanel storageKey="tf.term.side" className="fill" tabs={[
          { id: 'news', label: <>News <Count n={unread} tone="neg" /></>, body: <NewsPanel state={state} limit={40} />, action: <button className="btn sm ghost" onClick={() => go('news')}>All ›</button> },
          { id: 'risk', label: <>Risk <Count n={breaches} tone="neg" /></>, body: <div style={{ padding: 12 }}><RiskMini state={state} /></div> },
        ]} />
      </div>
    </div>
  );
}
