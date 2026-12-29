import { useEffect, useRef, useState } from 'react';
import { controller } from '../../app/controller';
import { go } from '../../app/router';
import { useGame } from '../../app/store';
import { clockLabel } from '../../game/calendar';
import type { Notification } from '../../game/types';

/** toasts visible at once: three on desktop, one on phones */
const visibleCount = () => (typeof window !== 'undefined' && window.innerWidth < 600 ? 1 : 3);
const ICON: Record<Notification['kind'], string> = { info: 'i', success: '✓', warning: '!', danger: '!', achievement: '★' };

/** Compact single-line toasts: at most three on screen, bursts merged, paused on hover. */
export function Toasts({ onOpenInbox }: { onOpenInbox: () => void }) {
  useGame();
  const [hover, setHover] = useState(false);
  const hoverRef = useRef(false);
  hoverRef.current = hover;
  useEffect(() => {
    const t = setInterval(() => controller.expireToasts(hoverRef.current), 400);
    return () => clearInterval(t);
  }, []);
  const all = controller.toasts;
  const shown = all.slice(-visibleCount());
  const hidden = all.length - shown.length;
  if (!all.length) return null;
  return (
    <div className="toasts" aria-live="polite" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      {hidden > 0 && (
        <div className="toast-more">
          <button className="btn ghost sm" onClick={onOpenInbox}>+{hidden} more</button>
          <button className="btn ghost sm" onClick={() => controller.dismissAllToasts()}>Clear</button>
        </div>
      )}
      {shown.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`} role="status" title={t.text}>
          <span className="ico" aria-hidden>{ICON[t.kind]}</span>
          <button className="body" onClick={() => { controller.dismissToast(t.id); if (t.link) go(t.link.screen, t.link.id); }}>
            <span className="t">{t.title}{t.count > 1 && <span className="cnt">×{t.count}</span>}</span>
            {t.text && <span className="x">{t.text}</span>}
          </button>
          <button className="close" aria-label="Dismiss" onClick={() => controller.dismissToast(t.id)}>✕</button>
          <span className="life" style={{ animationDuration: `${t.ttl}ms`, animationPlayState: hover ? 'paused' : 'running' }} key={t.count} />
        </div>
      ))}
    </div>
  );
}

/** Bell button with unread count and a dropdown history of every notification. */
export function Inbox({ open, setOpen }: { open: boolean; setOpen: (v: boolean) => void }) {
  const state = useGame();
  const ref = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState<'all' | 'alerts'>('all');
  const unread = state.notifications.filter((n) => !n.read && n.toast).length;
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey); };
  }, [open, setOpen]);
  const items = [...state.notifications].reverse().filter((n) => filter === 'all' || n.kind === 'danger' || n.kind === 'warning').slice(0, 60);
  const markAll = () => controller.act((s) => { for (const n of s.notifications) n.read = true; });
  return (
    <div className="inbox-wrap" ref={ref}>
      <button className={`btn icon ${open ? 'active' : ''}`} aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} onClick={() => setOpen(!open)} title="Notifications" data-testid="inbox">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
        {unread > 0 && <span className="bell-cnt">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="inbox" role="dialog" aria-label="Notifications">
          <div className="spread" style={{ padding: '10px 12px', borderBottom: '1px solid var(--border)' }}>
            <div className="seg">
              <button className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>All</button>
              <button className={filter === 'alerts' ? 'on' : ''} onClick={() => setFilter('alerts')}>Alerts</button>
            </div>
            <button className="btn ghost sm" onClick={markAll}>Mark all read</button>
          </div>
          <div className="inbox-list">
            {!items.length && <div className="empty">Nothing yet.</div>}
            {items.map((n) => (
              <button key={n.id} className={`inbox-item ${n.read ? '' : 'unread'}`} onClick={() => { controller.act(() => { n.read = true; }); if (n.link) { go(n.link.screen, n.link.id); setOpen(false); } }}>
                <span className={`ico ${n.kind}`} aria-hidden>{ICON[n.kind]}</span>
                <span className="grow" style={{ minWidth: 0 }}>
                  <span className="t">{n.title}</span>
                  <span className="x">{n.text}</span>
                </span>
                <span className="small dim" style={{ whiteSpace: 'nowrap' }}>{n.day === state.clock.day ? clockLabel(Math.min(n.minute, 390)) : `D-${state.clock.day - n.day}`}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
