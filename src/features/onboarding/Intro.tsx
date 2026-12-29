import { useEffect, useRef, useState } from 'react';
import { BrandMark } from '../../ui/components';

const TAPE = ['NEXA 142.18 +2.4%', 'CRUD 78.42 −1.1%', 'GOLD 1,957.40 +0.6%', 'HALV 33.10 −4.8%', 'TFX 421.06 +0.3%', 'GENO 88.75 +9.2%', 'KEST 19.04 −6.5%', 'COPR 4.12 +1.3%', 'LUMO 56.90 +3.7%', 'AXIO 211.30 −0.9%', 'FSEM 98.12 +1.8%', 'WHET 6.21 −2.2%'];

function Tape({ dir, delay, speed }: { dir: 1 | -1; delay: number; speed: number }) {
  const items = [...TAPE, ...TAPE];
  return (
    <div className="intro-tape" style={{ animationDelay: `${delay}s` }}>
      <div className="intro-tape-inner" style={{ animationDuration: `${speed}s`, animationDirection: dir === 1 ? 'normal' : 'reverse' }}>
        {items.map((t, i) => {
          const [tk, px, ch] = t.split(' ');
          return <span key={i}><b>{tk}</b> {px} <span className={ch.includes('−') ? 'neg' : 'pos'}>{ch}</span></span>;
        })}
      </div>
    </div>
  );
}

/** Skippable title sequence (~7s): ticker tape, AUM counting from $1M to $1B, then the brand reveal. */
export function Intro({ onDone }: { onDone: () => void }) {
  const [aum, setAum] = useState(1e6);
  const raf = useRef(0);
  useEffect(() => {
    const t = setTimeout(onDone, 7600);
    const key = () => onDone();
    window.addEventListener('keydown', key);
    const start = performance.now() + 1500;
    const tick = (now: number) => {
      const x = Math.min(1, Math.max(0, (now - start) / 2600));
      const e = 1 - Math.pow(1 - x, 3);
      setAum(Math.pow(10, 6 + 3 * e));
      if (x < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => { clearTimeout(t); window.removeEventListener('keydown', key); cancelAnimationFrame(raf.current); };
  }, [onDone]);
  const fmt = aum >= 1e9 ? `$${(aum / 1e9).toFixed(2)}B` : `$${(aum / 1e6).toFixed(aum < 1e7 ? 2 : 0)}M`;
  return (
    <div className="intro" onClick={onDone} role="dialog" aria-label="Introduction">
      <div className="intro-tapes" aria-hidden>
        <div className="col" style={{ gap: 14 }}><Tape dir={1} delay={0} speed={40} /><Tape dir={-1} delay={0.2} speed={52} /></div>
        <div className="col" style={{ gap: 14 }}><Tape dir={-1} delay={0.3} speed={46} /><Tape dir={1} delay={0.5} speed={58} /></div>
      </div>
      <div className="intro-stage">
        <div className="line" style={{ animationDelay: '0.2s' }}>Every great firm starts with a single trade.</div>
        <div className="intro-aum" style={{ animationDelay: '1.3s' }}>
          <span className="tiny" style={{ color: '#6f7883' }}>Assets under management</span>
          <span className="num">{fmt}</span>
        </div>
        <div className="line" style={{ animationDelay: '2.9s' }}>Raise capital. Read the market. Manage the risk. Outlast your rivals.</div>
        <div className="intro-brand" style={{ animationDelay: '4.3s' }}>
          <span className="intro-mark" style={{ animationDelay: '4.3s' }}><BrandMark size={56} /></span>
          <span>Trading<span style={{ color: '#4c8dff' }}>Floor</span></span>
        </div>
        <div className="line" style={{ animationDelay: '5.4s', fontSize: 12, letterSpacing: '0.2em', textTransform: 'uppercase' }}>Press any key</div>
      </div>
      <button className="btn ghost" style={{ position: 'absolute', bottom: 24, right: 24, color: '#a3abb5', zIndex: 2 }} onClick={onDone}>Skip ▸</button>
    </div>
  );
}
