import { useEffect, useRef, useState } from 'react';

const HEADLINES = [
  { tk: 'NEXA', text: 'Nexora Software beats estimates, raises outlook', chg: 6.4 },
  { tk: 'CRUD', text: 'Oil producers agree surprise output cut', chg: 7.1 },
  { tk: 'HALV', text: 'Regulators open probe into Halvorsen Bancorp', chg: -5.8 },
  { tk: 'TFX', text: 'Central bank holds rates, as expected', chg: 0.4 },
  { tk: 'GENO', text: 'Genova Therapeutics wins approval for Zelavimab', chg: 11.2 },
  { tk: 'KEST', text: 'Short seller targets Kestrel Motors', chg: -9.3 },
  { tk: 'GOLD', text: 'Central banks step up gold purchases', chg: 2.2 },
  { tk: 'MERI', text: 'Reports: Meridian Systems exploring bid for Lumora Labs', chg: 8.5 },
];

/** Decorative live market: an endlessly scrolling candlestick chart with rotating headlines. */
export function MenuArt() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [hi, setHi] = useState(0);
  const [price, setPrice] = useState(1000);
  useEffect(() => {
    const t = setInterval(() => setHi((h) => (h + 1) % HEADLINES.length), 3200);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    const reduce = document.documentElement.dataset.reduceMotion === 'true';
    const css = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
    const W = 14; // candle spacing
    const candles: { o: number; h: number; l: number; c: number }[] = [];
    let p = 1000, drift = 0;
    const next = () => {
      drift = drift * 0.92 + (Math.random() - 0.48) * 4;
      const o = p;
      const cl = Math.max(200, o + drift + (Math.random() - 0.5) * 18);
      const h = Math.max(o, cl) + Math.random() * 10;
      const l = Math.min(o, cl) - Math.random() * 10;
      p = cl;
      return { o, h, l, c: cl };
    };
    const size = () => {
      const dpr = window.devicePixelRatio || 1;
      c.width = c.clientWidth * dpr;
      c.height = c.clientHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const need = Math.ceil(c.clientWidth / W) + 4;
      while (candles.length < need) candles.push(next());
    };
    size();
    window.addEventListener('resize', size);
    let offset = 0, raf = 0, last = performance.now();
    const draw = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      const w = c.clientWidth, h = c.clientHeight;
      if (!reduce) offset += dt * 0.012;
      if (offset >= W) { offset -= W; candles.shift(); candles.push(next()); setPrice(candles[candles.length - 1].c); }
      ctx.clearRect(0, 0, w, h);
      const vis = candles.slice(0, Math.ceil(w / W) + 2);
      const max = Math.max(...vis.map((k) => k.h)), min = Math.min(...vis.map((k) => k.l));
      const y = (v: number) => h * 0.12 + ((max - v) / (max - min || 1)) * h * 0.66;
      ctx.strokeStyle = css('--border');
      ctx.lineWidth = 1;
      for (let g = 1; g < 6; g++) { ctx.beginPath(); ctx.moveTo(0, (h * g) / 6); ctx.lineTo(w, (h * g) / 6); ctx.stroke(); }
      const up = css('--pos'), down = css('--neg');
      vis.forEach((k, i) => {
        const x = i * W - offset + W / 2;
        const col = k.c >= k.o ? up : down;
        ctx.strokeStyle = col;
        ctx.fillStyle = col;
        ctx.globalAlpha = 0.25 + 0.65 * (i / vis.length);
        ctx.beginPath(); ctx.moveTo(x, y(k.h)); ctx.lineTo(x, y(k.l)); ctx.stroke();
        const top = y(Math.max(k.o, k.c)), bot = y(Math.min(k.o, k.c));
        ctx.fillRect(x - 4, top, 8, Math.max(1.5, bot - top));
        // volume
        ctx.globalAlpha *= 0.4;
        const vh = Math.min(h * 0.12, Math.abs(k.c - k.o) * 1.2 + 6);
        ctx.fillRect(x - 4, h - vh - 4, 8, vh);
      });
      ctx.globalAlpha = 1;
      const lastK = vis[vis.length - 3];
      if (lastK) {
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = css('--accent');
        ctx.beginPath(); ctx.moveTo(0, y(lastK.c)); ctx.lineTo(w, y(lastK.c)); ctx.stroke();
        ctx.setLineDash([]);
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', size); };
  }, []);
  const h = HEADLINES[hi];
  return (
    <div className="menu-art">
      <canvas ref={canvas} />
      <div className="menu-quote">
        <span className="dim small">TF COMPOSITE</span>
        <span className="num" style={{ fontSize: 22, fontWeight: 600 }}>{price.toFixed(2)}</span>
        <span className="dot live" />
      </div>
      <div className="menu-headline" key={hi}>
        <span className="badge">{h.tk}</span>
        <span className="grow">{h.text}</span>
        <span className={`num ${h.chg >= 0 ? 'pos' : 'neg'}`}>{h.chg >= 0 ? '▲' : '▼'} {Math.abs(h.chg).toFixed(1)}%</span>
      </div>
    </div>
  );
}
