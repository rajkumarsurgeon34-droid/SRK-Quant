// SRK Quant — the maths. No screen code here, so it can be tested on its own (npm test).
// Formulas follow agiprolabs/claude-trading-skills (MIT), re-based for NSE/BSE: 252 trading days, rupees, Indian charges.
(function (root, factory) {
  const m = factory();
  if (typeof module === "object" && module.exports) module.exports = m; else root.Q = m;
})(typeof self !== "undefined" ? self : this, function () {
  const Q = {}, TD = 252;
  Q.TD = TD;

  // ------------------------------------------------------------ basics
  const sum = (a) => { let s = 0; for (const x of a) s += x; return s; };
  const mean = (a) => (a.length ? sum(a) / a.length : NaN);
  const variance = (a, dd = 1) => { if (a.length <= dd) return NaN; const m = mean(a); let s = 0; for (const x of a) s += (x - m) * (x - m); return s / (a.length - dd); };
  const std = (a, dd = 1) => Math.sqrt(variance(a, dd));
  const quantile = (a, p) => { const s = [...a].sort((x, y) => x - y); if (!s.length) return NaN; const i = (s.length - 1) * p, l = Math.floor(i), h = Math.ceil(i); return s[l] + (s[h] - s[l]) * (i - l); };
  const pctRank = (a, v) => { let n = 0; for (const x of a) if (x <= v) n++; return n / a.length; };
  const corr = (a, b) => { const ma = mean(a), mb = mean(b); let sab = 0, sa = 0, sb = 0; for (let i = 0; i < a.length; i++) { const x = a[i] - ma, y = b[i] - mb; sab += x * y; sa += x * x; sb += y * y; } return sa && sb ? sab / Math.sqrt(sa * sb) : 0; };
  const cov = (a, b) => { const ma = mean(a), mb = mean(b); let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - ma) * (b[i] - mb); return s / (a.length - 1); };
  const linreg = (x, y) => { const mx = mean(x), my = mean(y); let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < x.length; i++) { const a = x[i] - mx, b = y[i] - my; sxy += a * b; sxx += a * a; syy += b * b; } const slope = sxx ? sxy / sxx : 0; return { slope, intercept: my - slope * mx, r2: sxx && syy ? (sxy * sxy) / (sxx * syy) : 0 }; };
  const skew = (a) => { const m = mean(a), s = std(a, 0); return s ? mean(a.map((x) => ((x - m) / s) ** 3)) : 0; };
  const kurt = (a) => { const m = mean(a), s = std(a, 0); return s ? mean(a.map((x) => ((x - m) / s) ** 4)) : 3; }; // normal = 3
  const logRet = (c) => { const o = []; for (let i = 1; i < c.length; i++) o.push(Math.log(c[i] / c[i - 1])); return o; };
  const simpleRet = (c) => { const o = []; for (let i = 1; i < c.length; i++) o.push(c[i] / c[i - 1] - 1); return o; };
  const normPdf = (x) => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
  const normCdf = (x) => { // Hart / West double-precision
    const z = Math.abs(x); let c;
    if (z > 37) c = 0; else {
      const e = Math.exp(-z * z / 2);
      if (z < 7.07106781186547) {
        let b = 3.52624965998911e-2 * z + 0.700383064443688; b = b * z + 6.37396220353165; b = b * z + 33.912866078383; b = b * z + 112.079291497871; b = b * z + 221.213596169931; b = b * z + 220.206867912376; c = e * b;
        b = 8.83883476483184e-2 * z + 1.75566716318264; b = b * z + 16.064177579207; b = b * z + 86.7807322029461; b = b * z + 296.564248779674; b = b * z + 637.333633378831; b = b * z + 793.826512519948; b = b * z + 440.413735824752; c /= b;
      } else { let b = z + 0.65; b = z + 4 / b; b = z + 3 / b; b = z + 2 / b; b = z + 1 / b; c = e / b / 2.506628274631; }
    }
    return x > 0 ? 1 - c : c;
  };
  const normInv = (p) => { let lo = -10, hi = 10; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (normCdf(m) < p) lo = m; else hi = m; } return (lo + hi) / 2; };
  const rng = (seed) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  Object.assign(Q, { sum, mean, variance, std, quantile, pctRank, corr, cov, linreg, skew, kurt, logRet, simpleRet, normPdf, normCdf, normInv, rng });

  // ------------------------------------------------------------ indicators (arrays aligned to bars; NaN while warming up)
  const nan = (n) => new Array(n).fill(NaN);
  Q.sma = (a, n) => { const o = nan(a.length); let s = 0; for (let i = 0; i < a.length; i++) { s += a[i]; if (i >= n) s -= a[i - n]; if (i >= n - 1) o[i] = s / n; } return o; };
  Q.rstd = (a, n) => { const o = nan(a.length); for (let i = n - 1; i < a.length; i++) { let m = 0; for (let k = i - n + 1; k <= i; k++) m += a[k]; m /= n; let v = 0; for (let k = i - n + 1; k <= i; k++) v += (a[k] - m) ** 2; o[i] = Math.sqrt(v / n); } return o; };
  Q.ema = (a, n) => { const o = nan(a.length), k = 2 / (n + 1); let e = NaN, s = 0, c = 0; for (let i = 0; i < a.length; i++) { if (!isFinite(a[i])) continue; if (isNaN(e)) { s += a[i]; if (++c === n) { e = s / n; o[i] = e; } } else { e += k * (a[i] - e); o[i] = e; } } return o; };
  Q.rma = (a, n) => { const o = nan(a.length); let e = NaN, s = 0, c = 0; for (let i = 0; i < a.length; i++) { if (!isFinite(a[i])) continue; if (isNaN(e)) { s += a[i]; if (++c === n) { e = s / n; o[i] = e; } } else { e += (a[i] - e) / n; o[i] = e; } } return o; };
  Q.rsi = (c, n) => { const u = nan(c.length), d = nan(c.length); for (let i = 1; i < c.length; i++) { const x = c[i] - c[i - 1]; u[i] = Math.max(x, 0); d[i] = Math.max(-x, 0); } const a = Q.rma(u, n), b = Q.rma(d, n); return a.map((x, i) => (isNaN(x) ? NaN : b[i] === 0 ? (x === 0 ? 50 : 100) : 100 - 100 / (1 + x / b[i]))); };
  const trueRange = (b) => b.map((x, i) => (i ? Math.max(x.high - x.low, Math.abs(x.high - b[i - 1].close), Math.abs(x.low - b[i - 1].close)) : x.high - x.low));
  Q.atr = (b, n) => Q.rma(trueRange(b), n);
  Q.adx = (b, n = 14) => {
    const p = nan(b.length), m = nan(b.length), tr = trueRange(b); tr[0] = NaN;
    for (let i = 1; i < b.length; i++) { const u = b[i].high - b[i - 1].high, d = b[i - 1].low - b[i].low; p[i] = u > d && u > 0 ? u : 0; m[i] = d > u && d > 0 ? d : 0; }
    const a = Q.rma(tr, n), sp = Q.rma(p, n), sm = Q.rma(m, n);
    const pdi = sp.map((x, i) => (100 * x) / a[i]), mdi = sm.map((x, i) => (100 * x) / a[i]);
    const dx = pdi.map((x, i) => (isNaN(x) ? NaN : x + mdi[i] === 0 ? 0 : (100 * Math.abs(x - mdi[i])) / (x + mdi[i])));
    return { adx: Q.rma(dx, n), pdi, mdi };
  };
  Q.macd = (c, f = 12, s = 26, g = 9) => { const a = Q.ema(c, f), b = Q.ema(c, s), l = a.map((x, i) => x - b[i]); return { line: l, signal: Q.ema(l, g) }; };
  Q.highest = (a, n) => a.map((_, i) => { if (i < n - 1) return NaN; let m = -Infinity; for (let k = i - n + 1; k <= i; k++) m = Math.max(m, a[k]); return m; });
  Q.lowest = (a, n) => a.map((_, i) => { if (i < n - 1) return NaN; let m = Infinity; for (let k = i - n + 1; k <= i; k++) m = Math.min(m, a[k]); return m; });
  Q.supertrend = (b, n = 10, mult = 3) => {
    const at = Q.atr(b, n), dir = new Array(b.length).fill(0), line = nan(b.length); let fu, fl, d = 1;
    for (let i = 0; i < b.length; i++) {
      if (isNaN(at[i])) continue;
      const mid = (b[i].high + b[i].low) / 2, u = mid + mult * at[i], l = mid - mult * at[i], pc = i ? b[i - 1].close : b[i].close;
      const nu = fu === undefined || u < fu || pc > fu ? u : fu, nl = fl === undefined || l > fl || pc < fl ? l : fl;
      if (fu !== undefined) { if (d < 0 && b[i].close > fu) d = 1; else if (d > 0 && b[i].close < fl) d = -1; }
      fu = nu; fl = nl; dir[i] = d; line[i] = d > 0 ? fl : fu;
    }
    return { dir, line };
  };
  const last = (a) => a[a.length - 1];
  Q.last = last;

  // ------------------------------------------------------------ regime
  Q.hurstRS = (r, maxLag = 50) => { // rescaled range on returns
    if (r.length < maxLag * 2) return 0.5;
    const X = [], Y = [];
    for (let lag = 8; lag < Math.min(maxLag, Math.floor(r.length / 4)); lag++) {
      const rs = [];
      for (let c = 0; c + lag <= r.length; c += lag) {
        const k = r.slice(c, c + lag), m = mean(k), s = std(k); let cum = 0, hi = -Infinity, lo = Infinity;
        for (const v of k) { cum += v - m; hi = Math.max(hi, cum); lo = Math.min(lo, cum); }
        if (s > 1e-12) rs.push((hi - lo) / s);
      }
      if (rs.length) { // subtract the small-sample bias (Anis–Lloyd), otherwise pure noise reads ~0.6
        let e = 0; for (let i = 1; i < lag; i++) e += Math.sqrt((lag - i) / i);
        e *= ((lag - 0.5) / lag) / Math.sqrt((lag * Math.PI) / 2);
        X.push(Math.log(lag)); Y.push(Math.log(mean(rs)) - Math.log(e) + 0.5 * Math.log(lag));
      }
    }
    return X.length < 5 ? 0.5 : Math.max(0, Math.min(1, linreg(X, Y).slope));
  };
  const ADAPT = {
    quiet_trend: { name: "Quiet trend", best: "Trend following, breakouts, momentum", avoid: "Fading the move, early profit-taking", size: 1, stop: 2, note: "The cleanest condition for trend systems. Normal size, trail the stop." },
    volatile_trend: { name: "Volatile trend", best: "Momentum with wide stops", avoid: "Tight stops", size: 0.5, stop: 3, note: "Direction is clear but swings are large. Half size, wider stop." },
    quiet_range: { name: "Quiet range", best: "Mean reversion, RSI or Bollinger bounces", avoid: "Breakout chasing", size: 0.75, stop: 1.5, note: "Price is oscillating in a tight range. Buy weakness, sell strength." },
    volatile_range: { name: "Volatile range", best: "Staying out, or very small size", avoid: "Trend following and tight stops", size: 0.25, stop: 2.5, note: "Whipsaws hurt both trend and reversion systems here. Protect capital." },
    transitional: { name: "In between", best: "Waiting for ADX to pick a side", avoid: "Full-size trades", size: 0.5, stop: 2, note: "Neither trending nor ranging. Changes of regime cause many large losses." },
  };
  Q.regime = (b) => {
    if (b.length < 130) throw new Error("Need at least 130 candles for the regime check");
    const c = b.map((x) => x.close), at = Q.atr(b, 14), atp = at.map((x, i) => x / c[i]);
    const volPct = pctRank(atp.slice(-100), last(atp)), A = Q.adx(b, 14), adx = last(A.adx);
    const e = Q.ema(c, 20), n = c.length, sl = e[n - 1] - e[n - 6];
    const dir = sl > 0 && c[n - 1] > e[n - 1] ? 1 : sl < 0 && c[n - 1] < e[n - 1] ? -1 : 0;
    const hurst = Q.hurstRS(logRet(c).slice(-500));
    const vol = volPct < 0.3 ? "low" : volPct > 0.7 ? "high" : "normal";
    const key = adx > 25 ? (vol === "high" ? "volatile_trend" : "quiet_trend") : adx >= 20 ? "transitional" : vol === "high" ? "volatile_range" : "quiet_range";
    return { key, ...ADAPT[key], volPct, vol, adx, pdi: last(A.pdi), mdi: last(A.mdi), dir, hurst, atr: last(at), atrPct: last(atp) };
  };

  // ------------------------------------------------------------ volatility (all annualised)
  Q.vol = {
    cc: (b) => std(logRet(b.map((x) => x.close))) * Math.sqrt(TD),
    parkinson: (b) => Math.sqrt(mean(b.map((x) => Math.log(x.high / x.low) ** 2)) / (4 * Math.LN2)) * Math.sqrt(TD),
    gk: (b) => Math.sqrt(Math.max(0, mean(b.map((x) => 0.5 * Math.log(x.high / x.low) ** 2 - (2 * Math.LN2 - 1) * Math.log(x.close / x.open) ** 2)))) * Math.sqrt(TD),
    yz: (b) => { // Yang–Zhang: includes overnight gaps. b needs one extra leading bar
      const o = [], c = [], rs = [];
      for (let i = 1; i < b.length; i++) { const x = b[i]; o.push(Math.log(x.open / b[i - 1].close)); c.push(Math.log(x.close / x.open)); rs.push(Math.log(x.high / x.close) * Math.log(x.high / x.open) + Math.log(x.low / x.close) * Math.log(x.low / x.open)); }
      const n = o.length, k = 0.34 / (1.34 + (n + 1) / (n - 1));
      return Math.sqrt(variance(o) + k * variance(c) + (1 - k) * mean(rs)) * Math.sqrt(TD);
    },
  };
  Q.cone = (closes, windows = [10, 20, 40, 60, 120]) => {
    const r = logRet(closes);
    return windows.filter((w) => r.length >= w * 3).map((w) => { const v = []; for (let i = w; i <= r.length; i++) v.push(std(r.slice(i - w, i)) * Math.sqrt(TD)); return { w, min: Math.min(...v), p25: quantile(v, 0.25), p50: quantile(v, 0.5), p75: quantile(v, 0.75), max: Math.max(...v), now: last(v), rank: pctRank(v, last(v)) }; });
  };
  Q.garch = (r0) => { // GARCH(1,1), variance-targeted, maximum likelihood on (alpha, beta)
    const m = mean(r0), r = r0.map((x) => x - m), v0 = variance(r, 0);
    const nll = (a, b) => { if (a < 0 || b < 0 || a + b >= 0.9995) return Infinity; const w = v0 * (1 - a - b); let v = v0, L = 0; for (let i = 0; i < r.length; i++) { if (i) v = w + a * r[i - 1] ** 2 + b * v; L += Math.log(v) + r[i] ** 2 / v; } return L / 2; };
    let best = [0.08, 0.88], f = nll(...best);
    for (let a = 0.01; a < 0.35; a += 0.03) for (let b = 0.5; b < 0.99; b += 0.04) { const x = nll(a, b); if (x < f) { f = x; best = [a, b]; } }
    for (let s = 0.02; s > 1e-5; ) { let ok = false; for (const [da, db] of [[s, 0], [-s, 0], [0, s], [0, -s], [s, -s], [-s, s]]) { const x = nll(best[0] + da, best[1] + db); if (x < f) { f = x; best = [best[0] + da, best[1] + db]; ok = true; } } if (!ok) s /= 2; }
    const [a, b] = best, w = v0 * (1 - a - b); let v = v0; for (let i = 1; i <= r.length; i++) v = w + a * r[i - 1] ** 2 + b * v;
    const p = a + b;
    const avg = (h) => { let s = 0; for (let k = 0; k < h; k++) s += v0 + p ** k * (v - v0); return Math.sqrt((s / h) * TD); };
    return { alpha: a, beta: b, persistence: p, halfLife: Math.log(0.5) / Math.log(p), next: Math.sqrt(v * TD), d5: avg(5), d20: avg(20), longRun: Math.sqrt(v0 * TD) };
  };

  // ------------------------------------------------------------ stationarity, mean reversion, pairs
  const ols = (X, y) => { // normal equations with Gauss–Jordan
    const k = X[0].length, A = Array.from({ length: k }, () => new Array(2 * k).fill(0)), g = new Array(k).fill(0);
    for (let i = 0; i < X.length; i++) for (let p = 0; p < k; p++) { g[p] += X[i][p] * y[i]; for (let q = 0; q < k; q++) A[p][q] += X[i][p] * X[i][q]; }
    for (let p = 0; p < k; p++) A[p][k + p] = 1;
    for (let p = 0; p < k; p++) { let m = p; for (let q = p + 1; q < k; q++) if (Math.abs(A[q][p]) > Math.abs(A[m][p])) m = q; [A[p], A[m]] = [A[m], A[p]]; const d = A[p][p]; if (Math.abs(d) < 1e-300) return null; for (let q = 0; q < 2 * k; q++) A[p][q] /= d; for (let q = 0; q < k; q++) if (q !== p) { const f = A[q][p]; if (f) for (let s = 0; s < 2 * k; s++) A[q][s] -= f * A[p][s]; } }
    const inv = A.map((r) => r.slice(k)), b = inv.map((r) => r.reduce((s, x, i) => s + x * g[i], 0));
    let sse = 0; for (let i = 0; i < X.length; i++) { let e = y[i]; for (let p = 0; p < k; p++) e -= X[i][p] * b[p]; sse += e * e; }
    return { b, sse, inv, n: X.length, k };
  };
  // ADF with AIC lag choice. constant=false is used on regression residuals (Engle–Granger)
  Q.adf = (s, { maxLag = 10, constant = true } = {}) => {
    const n = s.length; if (n < 30) throw new Error("Series too short for the ADF test");
    const sc = std(s) || 1, m0 = constant ? mean(s) : 0, z = s.map((x) => (x - m0) / sc), d = z.slice(1).map((x, i) => x - z[i]);
    maxLag = Math.min(maxLag, Math.floor(n / 3) - 1);
    const fit = (lag, start) => { const X = [], y = []; for (let i = start; i < d.length; i++) { const row = [z[i]]; for (let j = 1; j <= lag; j++) row.push(d[i - j]); if (constant) row.push(1); X.push(row); y.push(d[i]); } return ols(X, y); };
    let bl = 0, ba = Infinity;
    for (let l = 0; l <= maxLag; l++) { const f = fit(l, maxLag); if (!f) continue; const a = f.n * Math.log(f.sse / f.n) + 2 * f.k; if (a < ba) { ba = a; bl = l; } } // same sample for every lag
    const f = fit(bl, bl), se = Math.sqrt((f.sse / (f.n - f.k)) * f.inv[0][0]);
    return { stat: f.b[0] / se, lag: bl, n: f.n };
  };
  // MacKinnon (2010) finite-sample critical values, constant, no trend
  Q.critADF = (T) => ({ 1: -3.43035 - 6.5393 / T - 16.786 / T ** 2, 5: -2.86154 - 2.8903 / T - 4.234 / T ** 2, 10: -2.56677 - 1.5384 / T - 2.809 / T ** 2 });
  Q.critEG = (T) => ({ 1: -3.89644 - 10.9519 / T - 22.527 / T ** 2, 5: -3.33613 - 6.1101 / T - 6.823 / T ** 2, 10: -3.04445 - 4.2412 / T - 2.72 / T ** 2 });
  const verdict = (stat, c) => (stat < c[1] ? "1%" : stat < c[5] ? "5%" : stat < c[10] ? "10%" : null);
  Q.halfLife = (s) => { const { slope } = linreg(s.slice(0, -1), s.slice(1).map((x, i) => x - s[i])); return slope >= 0 || slope <= -1 ? (slope <= -1 ? 1 : Infinity) : -Math.LN2 / Math.log(1 + slope); };
  Q.hurstDiff = (s, maxLag = 20) => { const X = [], Y = []; for (let l = 2; l <= Math.min(maxLag, s.length / 2); l++) { const d = []; for (let i = l; i < s.length; i++) d.push(s[i] - s[i - l]); const v = std(d, 0); if (v > 0) { X.push(Math.log(l)); Y.push(Math.log(v)); } } return X.length < 3 ? 0.5 : linreg(X, Y).slope; };
  Q.meanReversion = (closes, look = 20) => {
    const lp = closes.map(Math.log), a = Q.adf(lp), c = Q.critADF(a.n), w = closes.slice(-look);
    return { adf: a.stat, crit: c, level: verdict(a.stat, c), halfLife: Q.halfLife(lp), hurst: Q.hurstDiff(lp), z: (last(closes) - mean(w)) / std(w), look };
  };
  Q.pair = (y, x) => { // Engle–Granger both ways on log prices; keeps the direction that rejects harder
    const ly = y.map(Math.log), lx = x.map(Math.log);
    const one = (p, q) => { const r = linreg(q, p), e = p.map((v, i) => v - r.slope * q[i] - r.intercept); return { r, e, a: Q.adf(e, { constant: false }) }; };
    const A = one(ly, lx), B = one(lx, ly), flip = B.a.stat < A.a.stat, u = flip ? B : A;
    const crit = Q.critEG(ly.length), sd = std(u.e), z = u.e.map((v) => v / sd);
    return { flip, beta: u.r.slope, alpha: u.r.intercept, r2: u.r.r2, adf: u.a.stat, crit, level: verdict(u.a.stat, crit), halfLife: Q.halfLife(u.e), z, zNow: last(z), corr: corr(logRet(y), logRet(x)), sd };
  };
  Q.corrMatrix = (rets) => rets.map((a) => rets.map((b) => corr(a, b)));

  // ------------------------------------------------------------ sizing, Kelly, ruin
  Q.kelly = (p, b) => ({ full: b > 0 ? (p * b - (1 - p)) / b : 0, edge: p * b - (1 - p) });
  Q.growth = (p, b, f) => (f >= 1 ? -Infinity : p * Math.log(1 + f * b) + (1 - p) * Math.log(1 - f));
  Q.monteCarlo = ({ p, b, risk, trades = 200, paths = 2000, ruin = 0.5, seed = 7 }) => {
    const R = rng(seed), fin = [], dds = []; let ruined = 0; const step = Math.max(1, Math.floor(trades / 40)), cols = [];
    for (let k = 0; k < paths; k++) { let e = 1, pk = 1, dd = 0, hit = false, j = 0; for (let t = 1; t <= trades; t++) { e *= R() < p ? 1 + risk * b : 1 - risk; if (e > pk) pk = e; dd = Math.max(dd, 1 - e / pk); if (e <= 1 - ruin) hit = true; if (t % step === 0) { (cols[j] = cols[j] || []).push(e); j++; } } fin.push(e); dds.push(dd); if (hit) ruined++; }
    return { ruin: ruined / paths, median: quantile(fin, 0.5), p5: quantile(fin, 0.05), p95: quantile(fin, 0.95), loseProb: fin.filter((x) => x < 1).length / paths, ddMed: quantile(dds, 0.5), dd95: quantile(dds, 0.95), fan: cols.map((c, i) => ({ t: (i + 1) * step, p5: quantile(c, 0.05), p50: quantile(c, 0.5), p95: quantile(c, 0.95) })) };
  };

  // ------------------------------------------------------------ Indian charges (rates in SRK settings, editable)
  Q.RATES = { // from 1 April 2026 — checked 22 Dec 2026
    delivery: { sttB: 0.001, sttS: 0.001, exN: 0.0000307, exB: 0.0000375, stamp: 0.00015, brokPct: 0, brokCap: 0 },
    intraday: { sttB: 0, sttS: 0.00025, exN: 0.0000307, exB: 0.0000375, stamp: 0.00003, brokPct: 0.0003, brokCap: 20 },
    futures: { sttB: 0, sttS: 0.0005, exN: 0.0000183, exB: 0, stamp: 0.00002, brokPct: 0.0003, brokCap: 20 },
    options: { sttB: 0, sttS: 0.0015, exN: 0.0003553, exB: 0.000325, stamp: 0.00003, brokPct: null, brokCap: 20 },
    sebi: 0.000001, gst: 0.18, dp: 15.34,
  };
  Q.charges = ({ seg = "delivery", buy, sell, ex = "NSE", rates = Q.RATES, dp = true }) => { // buy / sell = traded value (premium value for options); 0 if that leg hasn't happened
    const r = rates[seg], bk = (v) => (v <= 0 ? 0 : r.brokPct == null ? r.brokCap : Math.min(v * r.brokPct, r.brokCap));
    const brokerage = bk(buy) + bk(sell), stt = buy * r.sttB + sell * r.sttS, exch = (buy + sell) * (ex === "BSE" ? r.exB : r.exN), sebi = (buy + sell) * rates.sebi, stamp = buy * r.stamp, gst = (brokerage + exch + sebi) * rates.gst, dpc = seg === "delivery" && sell > 0 && dp ? rates.dp : 0;
    return { brokerage, stt, exch, sebi, stamp, gst, dp: dpc, total: brokerage + stt + exch + sebi + stamp + gst + dpc };
  };
  Q.sizeTrade = ({ capital, riskPct, entry, stop, target, seg, lot = 1, maxPct = 100, rates }) => {
    const side = stop < entry ? 1 : -1, dist = Math.abs(entry - stop); if (!dist || !(entry > 0)) throw new Error("Entry and stop must be different");
    if (target && (target - entry) * side <= 0) throw new Error(side > 0 ? "For a buy, the target must be above entry" : "For a short, the target must be below entry");
    const risk = capital * riskPct / 100, lossAt = (q, px) => { const a = q * entry, b = q * px; return Q.charges({ seg, buy: side > 0 ? a : b, sell: side > 0 ? b : a, rates }); };
    const cap = seg === "options" || seg === "delivery" || seg === "intraday" || seg === "futures" ? (capital * maxPct) / 100 / entry : Infinity;
    let q = Math.floor(Math.min(risk / dist, cap) / lot) * lot; const limitedBy = risk / dist > cap ? "capital" : "risk";
    while (q > 0 && q * dist + lossAt(q, stop).total > risk && limitedBy === "risk") q -= lot; // fit charges inside the risk budget
    q = Math.max(0, q); const cs = q ? lossAt(q, stop).total : 0, ct = q && target ? lossAt(q, target).total : 0;
    const loss = q * dist + cs, gain = target ? q * Math.abs(target - entry) - ct : null, pu = q ? lossAt(q, entry).total / q : 0;
    return { side, qty: q, lots: q / lot, value: q * entry, loss, gain, rr: gain != null && loss ? gain / loss : null, charges: cs, breakeven: entry + side * pu, limitedBy, risk, targets: [1, 2, 3].map((m) => entry + side * dist * m), oneLotRisk: lot * dist };
  };

  // ------------------------------------------------------------ options & bonds
  Q.bs = ({ S, K, T, r, v, q = 0, type = "CE" }) => {
    if (T <= 0 || v <= 0) { const i = Math.max(0, type === "CE" ? S - K : K - S); return { price: i, delta: type === "CE" ? +(S > K) : -(S < K), gamma: 0, theta: 0, vega: 0, rho: 0, itm: +(i > 0) }; }
    const sT = Math.sqrt(T), d1 = (Math.log(S / K) + (r - q + v * v / 2) * T) / (v * sT), d2 = d1 - v * sT, dq = Math.exp(-q * T), dr = Math.exp(-r * T), c = type === "CE" ? 1 : -1;
    return { price: c * (S * dq * normCdf(c * d1) - K * dr * normCdf(c * d2)), delta: c * dq * normCdf(c * d1), gamma: (dq * normPdf(d1)) / (S * v * sT), theta: (-(S * dq * normPdf(d1) * v) / (2 * sT) - c * r * K * dr * normCdf(c * d2) + c * q * S * dq * normCdf(c * d1)) / 365, vega: (S * dq * normPdf(d1) * sT) / 100, rho: (c * K * T * dr * normCdf(c * d2)) / 100, itm: normCdf(c * d2) };
  };
  Q.iv = (o, px) => { let lo = 1e-4, hi = 5; if (px < Q.bs({ ...o, v: lo }).price - 1e-9 || px > Q.bs({ ...o, v: hi }).price) return NaN; for (let i = 0; i < 100; i++) { const m = (lo + hi) / 2; if (Q.bs({ ...o, v: m }).price < px) lo = m; else hi = m; } return (lo + hi) / 2; };
  Q.bond = ({ face, coupon, years, freq = 2, ytm }) => { const n = Math.max(1, Math.round(years * freq)), c = (face * coupon) / freq, y = ytm / freq; let p = 0, d = 0, cx = 0; for (let t = 1; t <= n; t++) { const pv = (c + (t === n ? face : 0)) / (1 + y) ** t; p += pv; d += pv * t; cx += pv * t * (t + 1); } const mac = d / p / freq, mod = mac / (1 + y); return { price: p, mac, mod, convexity: cx / (p * (1 + y) ** 2 * freq * freq), current: (face * coupon) / p }; };
  Q.bondYtm = (o, px) => { let lo = -0.5, hi = 2; for (let i = 0; i < 100; i++) { const m = (lo + hi) / 2; if (Q.bond({ ...o, ytm: m }).price > px) lo = m; else hi = m; } return (lo + hi) / 2; };

  // ------------------------------------------------------------ portfolio
  Q.drawdown = (eq) => { let pk = -Infinity, md = 0; const s = eq.map((e) => { pk = Math.max(pk, e); const d = e / pk - 1; md = Math.min(md, d); return d; }); return { series: s, max: -md }; };
  Q.portfolio = (rets, w, bench) => { // rets: array of aligned daily simple-return arrays; w sums to 1
    const n = rets[0].length, pr = Array.from({ length: n }, (_, t) => w.reduce((s, x, i) => s + x * rets[i][t], 0));
    const C = rets.map((a) => rets.map((b) => cov(a, b))), pv = w.reduce((s, x, i) => s + x * w.reduce((u, y, j) => u + y * C[i][j], 0), 0);
    const rc = w.map((x, i) => (x * w.reduce((u, y, j) => u + y * C[i][j], 0)) / pv), vols = C.map((r, i) => Math.sqrt(r[i] * TD)), vol = Math.sqrt(pv * TD);
    const q5 = quantile(pr, 0.05), tail = pr.filter((x) => x <= q5), eq = [1]; pr.forEach((r) => eq.push(last(eq) * (1 + r)));
    const M = Q.corrMatrix(rets); let ac = 0, k = 0; for (let i = 0; i < w.length; i++) for (let j = i + 1; j < w.length; j++) { ac += M[i][j]; k++; }
    return { pr, eq, vol, vols, rc, corr: M, avgCorr: k ? ac / k : 1, divRatio: w.reduce((s, x, i) => s + x * vols[i], 0) / vol, effN: 1 / sum(w.map((x) => x * x)), var95: -q5, es95: -mean(tail), maxDD: Q.drawdown(eq).max, sharpe: (mean(pr) * TD - 0.065) / vol, annRet: last(eq) ** (TD / n) - 1, beta: bench ? cov(pr, bench) / variance(bench) : NaN };
  };

  // ------------------------------------------------------------ journal
  Q.trade = (t, rates) => { // one closed or open journal entry → money
    const s = t.side === "short" ? -1 : 1, a = t.qty * t.entry, open = !(t.exit > 0 || t.exit === 0) || !t.exitDate, b = open ? 0 : t.qty * t.exit;
    const ch = t.charges != null && t.charges !== "" ? { total: +t.charges, stt: NaN } : Q.charges({ seg: t.seg, buy: s > 0 ? a : b, sell: s > 0 ? b : a, ex: t.ex, rates });
    if (isNaN(ch.stt)) ch.stt = Math.min(ch.total, Q.charges({ seg: t.seg, buy: s > 0 ? a : b, sell: s > 0 ? b : a, ex: t.ex, rates }).stt);
    const gross = open ? 0 : s * (b - a), net = open ? 0 : gross - ch.total, risk = t.stop ? Math.abs(t.entry - t.stop) * t.qty : null;
    return { ...t, open, gross, net, ch, R: risk && !open ? net / risk : null, days: open ? null : Math.round((Date.parse(t.exitDate) - Date.parse(t.date)) / 864e5) };
  };
  Q.journalStats = (ts) => { // ts: closed trades in exit order
    const n = ts.length, W = ts.filter((t) => t.net > 0), L = ts.filter((t) => t.net < 0), gw = sum(W.map((t) => t.net)), gl = -sum(L.map((t) => t.net));
    let eq = 0, pk = 0, dd = 0, st = 0, ws = 0, wmax = 0, lmax = 0; const curve = ts.map((t) => { eq += t.net; pk = Math.max(pk, eq); dd = Math.max(dd, pk - eq); if (t.net < 0) { st++; ws = 0; } else if (t.net > 0) { ws++; st = 0; } lmax = Math.max(lmax, st); wmax = Math.max(wmax, ws); return eq; });
    const aw = W.length ? gw / W.length : 0, al = L.length ? gl / L.length : 0, wr = n ? W.length / n : 0, Rs = ts.map((t) => t.R).filter((x) => x != null);
    return { n, wins: W.length, losses: L.length, winRate: wr, net: eq, charges: sum(ts.map((t) => t.ch.total)), pf: gl ? gw / gl : gw ? Infinity : 0, avgWin: aw, avgLoss: al, payoff: al ? aw / al : 0, expectancy: n ? eq / n : 0, avgR: Rs.length ? mean(Rs) : null, maxDD: dd, lossStreakMax: lmax, winStreakMax: wmax, curve, holdWin: W.length ? mean(W.map((t) => t.days)) : null, holdLoss: L.length ? mean(L.map((t) => t.days)) : null };
  };
  // Loss-streak breaker: counter resets only after two wins in a row
  Q.breaker = (ts, { capital, dailyPct = 3, today }) => {
    let l = 0, w = 0; for (const t of ts) { if (t.net < 0) { l++; w = 0; } else if (t.net > 0) { w++; if (w >= 2) l = 0; } }
    const dayPnl = sum(ts.filter((t) => t.exitDate === today).map((t) => t.net)), limit = (capital * dailyPct) / 100, dayHit = capital > 0 && dayPnl <= -limit;
    const mult = dayHit || l >= 7 ? 0 : l >= 5 ? 0.25 : l >= 3 ? 0.5 : 1;
    const text = dayHit ? "Stop for today: daily loss limit reached" : l >= 7 ? "Stop: 7 or more losses. Take a day off and review" : l >= 5 ? "Quarter size: 5 or more losses" : l >= 3 ? "Half size: 3 or more losses" : "Normal size";
    return { losses: l, mult, text, dayPnl, limit, dayHit };
  };
  Q.behaviour = (ts) => { // ts in entry order, closed
    const out = [], val = (t) => t.qty * t.entry; let tilt = 0, revenge = 0;
    for (let i = 0; i < ts.length; i++) { const p = ts.filter((x) => x !== ts[i] && x.exitDate <= ts[i].date && x.seg === ts[i].seg).sort((a, b) => (a.exitDate < b.exitDate ? -1 : 1)).pop(); if (!p || p.net >= 0) continue; if (val(ts[i]) > 1.5 * val(p)) tilt++; if (p.exitDate === ts[i].date) revenge++; }
    if (tilt) out.push(`${tilt} trade${tilt > 1 ? "s" : ""} were more than 1.5× bigger right after a loss`);
    if (revenge) out.push(`${revenge} trade${revenge > 1 ? "s" : ""} opened the same day a loss was closed`);
    const s = Q.journalStats(ts); if (s.wins > 2 && s.losses > 2 && s.holdLoss > s.holdWin * 1.3) out.push(`Losers held ${s.holdLoss.toFixed(1)} days, winners ${s.holdWin.toFixed(1)}: losses are being given more time`);
    const ns = ts.filter((t) => !t.stop).length; if (ns) out.push(`${ns} of ${ts.length} trades had no stop recorded`);
    return out;
  };

  // ------------------------------------------------------------ tax estimate (resident individual, listed shares, tax year 2026-27 rates)
  Q.TAX = { stcg: 0.2, ltcg: 0.125, exempt: 125000, cess: 0.04 };
  Q.isLong = (buy, sell) => { const d = new Date(buy + "T00:00:00Z"); d.setUTCFullYear(d.getUTCFullYear() + 1); return new Date(sell + "T00:00:00Z") > d; }; // more than 12 months
  Q.fy = (d) => { const [y, m] = d.split("-").map(Number), s = m >= 4 ? y : y - 1; return `${s}-${String(s + 1).slice(2)}`; };
  Q.tax = (ts, { slab = 0.3, T = Q.TAX } = {}) => {
    let st = 0, lt = 0, spec = 0, fo = 0, sttCG = 0;
    for (const t of ts) { if (t.seg === "delivery") { sttCG += t.ch.stt; const g = t.gross - (t.ch.total - t.ch.stt); // STT is not deductible from capital gains
      if (Q.isLong(t.date, t.exitDate)) lt += g; else st += g; } else if (t.seg === "intraday") spec += t.net; else fo += t.net; }
    const raw = { st, lt, spec, fo }, carry = { st: 0, lt: 0, spec: 0, fo: 0 };
    if (st < 0 && lt > 0) { const u = Math.min(-st, lt); st += u; lt -= u; } // short-term loss may offset either; long-term loss only long-term
    if (fo < 0 && spec > 0) { const u = Math.min(-fo, spec); fo += u; spec -= u; } // F&O loss may offset intraday profit, not the other way
    for (const [k, v] of Object.entries({ st, lt, spec, fo })) if (v < 0) carry[k] = -v;
    const tST = Math.max(0, st) * T.stcg, tLT = Math.max(0, lt - T.exempt) * T.ltcg, tB = (Math.max(0, spec) + Math.max(0, fo)) * slab, base = tST + tLT + tB;
    return { raw, net: { st, lt, spec, fo }, tST, tLT, tB, cess: base * T.cess, total: base * (1 + T.cess), carry, exemptUsed: Math.min(T.exempt, Math.max(0, lt)), sttCG };
  };
  return Q;
});
