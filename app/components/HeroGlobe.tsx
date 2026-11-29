"use client";
import { useEffect, useRef } from "react";

/**
 * Pulsing globe of dots joined by lines. Random "payments" travel along the lines
 * from one side of the world to the other. About 1 in 5 turns red and stops
 * mid-route: that is ClearGuard blocking it.
 *
 * Colours are the site's own greens/neutrals. The canvas never takes pointer
 * events, pauses when off screen, and shows one still frame for reduced motion.
 */
type Props = { color?: string; accent?: string; warn?: string; className?: string };

const rgb = (h: string) => {
  const n = parseInt(h.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

export default function HeroGlobe({
  color = "#9aa8a0", // --muted: neutral dots and lines
  accent = "#b6f36b", // --green: allowed payments
  warn = "#ff887d", // --red: blocked payments
  className,
}: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext("2d")!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const base = rgb(color), hot = rgb(accent), bad = rgb(warn);
    const rgba = (c: number[], a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

    // 1. Dots spread evenly over a sphere
    const N = innerWidth < 700 ? 420 : 720;
    const P: number[][] = [];
    const ga = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) {
      const y = 1 - (2 * (i + 0.5)) / N, r = Math.sqrt(1 - y * y), a = i * ga;
      P.push([Math.cos(a) * r, y, Math.sin(a) * r]);
    }

    // 2. Join each dot to its 4 nearest neighbours
    const adj: number[][] = P.map(() => []);
    const E: [number, number][] = [];
    const seen = new Set<number>();
    P.forEach((p, i) => {
      const near = P.map((q, j) => [j, p[0] * q[0] + p[1] * q[1] + p[2] * q[2]] as [number, number])
        .filter((d) => d[0] !== i)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4);
      near.forEach(([j]) => {
        const key = Math.min(i, j) * N + Math.max(i, j);
        if (!seen.has(key)) { seen.add(key); E.push([i, j]); }
        if (!adj[i].includes(j)) adj[i].push(j);
        if (!adj[j].includes(i)) adj[j].push(i);
      });
    });

    // Shortest route along the lines (breadth-first search)
    const findPath = (s: number, t: number) => {
      const prev = new Int32Array(N).fill(-1);
      prev[s] = s;
      const q = [s];
      for (let h = 0; h < q.length && prev[t] < 0; h++)
        for (const v of adj[q[h]]) if (prev[v] < 0) { prev[v] = q[h]; q.push(v); }
      if (prev[t] < 0) return null;
      const out = [t];
      while (out[out.length - 1] !== s) out.push(prev[out[out.length - 1]]);
      return out.reverse();
    };

    const X = new Float32Array(N), Y = new Float32Array(N), D = new Float32Array(N), B = new Float32Array(N);
    const TILT = 0.35, CT = Math.cos(TILT), ST = Math.sin(TILT);
    const SPEED = 7; // lines per second
    let w = 0, h = 0;
    const rip: { o: number; t0: number }[] = [];
    const txs: { path: number[]; t0: number; stop: number; blocked: boolean }[] = [];
    let nextRip = 0, nextTx = 0.5;

    const size = () => {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      w = cv.clientWidth; h = cv.clientHeight;
      cv.width = w * dpr; cv.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const spawn = (t: number) => {
      for (let n = 0; n < 20; n++) {
        const s = (Math.random() * N) | 0, e = (Math.random() * N) | 0;
        const a = P[s], b = P[e];
        if (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] > 0) continue; // want far-apart ends
        const path = findPath(s, e);
        if (!path || path.length < 8) continue;
        const hops = path.length - 1;
        const blocked = Math.random() < 0.18;
        const stop = blocked ? Math.min(hops - 1, Math.floor(path.length * (0.4 + 0.25 * Math.random()))) : hops;
        txs.push({ path, t0: t, stop, blocked });
        return;
      }
    };

    const draw = (t: number, live: boolean) => {
      ctx.clearRect(0, 0, w, h);
      const R = Math.min(w * 0.42, h * 0.62) * (1 + 0.015 * Math.sin(t * 1.4)); // breathing
      const cx = w * 0.64, cy = h * 0.52; // sits behind the gap beside the copy
      const cyw = Math.cos(t * 0.07), syw = Math.sin(t * 0.07);

      for (let i = 0; i < N; i++) {
        const [x, y, z] = P[i];
        const x1 = x * cyw + z * syw, z1 = -x * syw + z * cyw;
        const y2 = y * CT - z1 * ST, z2 = y * ST + z1 * CT;
        const k = 1 + 0.12 * z2;
        X[i] = cx + x1 * R * k; Y[i] = cy - y2 * R * k; D[i] = 0.25 + 0.375 * (z2 + 1);
      }

      // Pulse: a glowing ring spreads out from a random dot every few seconds
      B.fill(0);
      if (live) {
        if (t >= nextRip) { rip.push({ o: (Math.random() * N) | 0, t0: t }); nextRip = t + 3.2; }
        for (let k = rip.length - 1; k >= 0; k--) {
          const ang = (t - rip[k].t0) * 0.9;
          if (ang > 2.8) { rip.splice(k, 1); continue; }
          const o = P[rip[k].o], fall = 1 - ang / 2.8;
          for (let i = 0; i < N; i++) {
            const p = P[i];
            const d = Math.acos(Math.max(-1, Math.min(1, p[0] * o[0] + p[1] * o[1] + p[2] * o[2])));
            const z = (d - ang) / 0.17;
            B[i] += Math.exp(-z * z) * fall;
          }
        }
      }

      // Lines, grouped by brightness so we only stroke 8 times. Kept subtle so
      // the headline and checkout card stay readable over the animation.
      const paths = Array.from({ length: 8 }, () => new Path2D());
      for (const [i, j] of E) {
        const a = 0.03 + 0.11 * ((D[i] + D[j]) / 2) + 0.32 * Math.min(1, (B[i] + B[j]) / 2);
        const p = paths[Math.min(7, Math.floor(a * 14))];
        p.moveTo(X[i], Y[i]); p.lineTo(X[j], Y[j]);
      }
      ctx.lineWidth = 0.8;
      paths.forEach((p, b) => { ctx.strokeStyle = rgba(base, (b + 0.5) / 14); ctx.stroke(p); });

      // Dots
      const beat = 1 + 0.08 * Math.sin(t * 1.4);
      for (let i = 0; i < N; i++) {
        const bo = Math.min(1, B[i]);
        ctx.fillStyle = rgba(base, Math.min(1, 0.14 + 0.4 * D[i] + 0.55 * bo));
        ctx.beginPath();
        ctx.arc(X[i], Y[i], (1 + 0.9 * D[i] + 1.4 * bo) * beat, 0, 6.283);
        ctx.fill();
      }

      if (!live) return;

      // Payments travelling along the lines
      if (t >= nextTx && txs.length < 5) { spawn(t); nextTx = t + 0.8 + Math.random() * 0.9; }
      ctx.lineCap = "round";
      for (let k = txs.length - 1; k >= 0; k--) {
        const tx = txs[k], hops = tx.path.length - 1, p = (t - tx.t0) * SPEED;
        if (p > tx.stop + 14) { txs.splice(k, 1); continue; }
        const head = Math.min(p, tx.stop);
        const col = tx.blocked && p >= tx.stop ? bad : hot;
        for (let i = 0; i < hops; i++) {
          const lit = Math.max(0, Math.min(1, head - i));
          if (lit <= 0) break;
          const a = tx.path[i], b = tx.path[i + 1];
          const al = Math.exp(-Math.max(0, p - (i + 1)) / 2.5) * (0.35 + 0.65 * ((D[a] + D[b]) / 2));
          if (al < 0.03) continue;
          const ex = X[a] + (X[b] - X[a]) * lit, ey = Y[a] + (Y[b] - Y[a]) * lit;
          ctx.beginPath(); ctx.moveTo(X[a], Y[a]); ctx.lineTo(ex, ey);
          ctx.strokeStyle = rgba(col, al * 0.2); ctx.lineWidth = 4; ctx.stroke();
          ctx.strokeStyle = rgba(col, al * 0.95); ctx.lineWidth = 1.5; ctx.stroke();
        }
        if (p < tx.stop + 1) { // glowing head
          const i = Math.min(hops - 1, Math.floor(head)), f = head - i;
          const a = tx.path[i], b = tx.path[i + 1];
          ctx.fillStyle = rgba(col, 1);
          ctx.beginPath(); ctx.arc(X[a] + (X[b] - X[a]) * f, Y[a] + (Y[b] - Y[a]) * f, 3, 0, 6.283); ctx.fill();
        }
        const ring = (node: number, rp: number) => {
          if (rp < 0 || rp >= 1) return;
          ctx.strokeStyle = rgba(col, (1 - rp) * 0.9); ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(X[node], Y[node], 4 + 22 * rp, 0, 6.283); ctx.stroke();
        };
        ring(tx.path[0], p / 6);                    // starts here
        ring(tx.path[tx.stop], (p - tx.stop) / 6);  // arrives (or is blocked) here
      }
    };

    size();
    const ro = new ResizeObserver(() => { size(); if (reduce) draw(3, false); });
    ro.observe(cv);
    if (reduce) { draw(3, false); return () => ro.disconnect(); }

    // Run only while visible
    const start = performance.now();
    let raf = 0, running = false, visible = true;
    const tick = () => { draw((performance.now() - start) / 1000, true); raf = requestAnimationFrame(tick); };
    const go = (v: boolean) => {
      if (v === running) return;
      running = v;
      if (v) raf = requestAnimationFrame(tick); else cancelAnimationFrame(raf);
    };
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; go(visible && !document.hidden); });
    io.observe(cv);
    const vis = () => go(visible && !document.hidden);
    document.addEventListener("visibilitychange", vis);
    go(true);

    return () => { go(false); ro.disconnect(); io.disconnect(); document.removeEventListener("visibilitychange", vis); };
  }, [color, accent, warn]);

  return (
    <canvas
      ref={ref}
      className={className}
      aria-hidden="true"
      style={{
        position: "absolute", inset: 0, width: "100%", height: "100%", zIndex: 0, pointerEvents: "none",
        // Fade the copy side almost out, then reveal the globe on the right.
        maskImage: "linear-gradient(90deg, rgba(0,0,0,.08) 0%, rgba(0,0,0,.35) 32%, rgba(0,0,0,.75) 56%, #000 74%)",
        WebkitMaskImage: "linear-gradient(90deg, rgba(0,0,0,.08) 0%, rgba(0,0,0,.35) 32%, rgba(0,0,0,.75) 56%, #000 74%)",
      }}
    />
  );
}
