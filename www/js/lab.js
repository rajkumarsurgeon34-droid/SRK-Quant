// SRK Quant — strategy lab: backtest, walk-forward test, overfitting checks, scorecard.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./quant.js")); else root.Lab = factory(root.Q);
})(typeof self !== "undefined" ? self : this, function (Q) {
  const L = {};
  const cl = (b) => b.map((x) => x.close);
  // Each strategy returns the wanted position at each candle CLOSE: 1 long, -1 short, 0 flat. The trade happens at the NEXT candle's open.
  const hold = (n, f) => { const o = new Array(n).fill(0); let p = 0; for (let i = 0; i < n; i++) { p = f(i, p); o[i] = p; } return o; };
  L.STRATS = {
    ema: { name: "EMA crossover", kind: "trend", about: "Long while the fast average is above the slow one.", p: [["Fast EMA", 20, 2, 100], ["Slow EMA", 50, 5, 300]], grid: [[8, 12, 20, 30], [40, 50, 100, 150, 200]], ok: (a, b) => a < b,
      sig: (b, [f, s]) => { const a = Q.ema(cl(b), f), c = Q.ema(cl(b), s); return hold(b.length, (i) => (isNaN(c[i]) || isNaN(a[i]) ? 0 : a[i] > c[i] ? 1 : -1)); } },
    donchian: { name: "Donchian breakout", kind: "breakout", about: "Buys a new high, leaves on a shorter-period low.", p: [["Entry high (candles)", 20, 5, 200], ["Exit low (candles)", 10, 2, 100]], grid: [[20, 30, 40, 55, 80], [5, 10, 15, 20]], ok: (a, b) => b < a,
      sig: (b, [n, x]) => { const h = b.map((v) => v.high), l = b.map((v) => v.low), hn = Q.highest(h, n), ln = Q.lowest(l, n), hx = Q.highest(h, x), lx = Q.lowest(l, x); return hold(b.length, (i, p) => { if (!i || isNaN(hn[i - 1])) return 0; const c = b[i].close; if (c > hn[i - 1]) return 1; if (c < ln[i - 1]) return -1; if (p > 0 && c < lx[i - 1]) return 0; if (p < 0 && c > hx[i - 1]) return 0; return p; }); } },
    supertrend: { name: "Supertrend", kind: "trend", about: "Follows the Supertrend line's direction.", p: [["ATR period", 10, 3, 50], ["Multiplier", 3, 1, 8, 0.5]], grid: [[7, 10, 14, 20], [2, 2.5, 3, 3.5, 4]], ok: () => true,
      sig: (b, [n, m]) => Q.supertrend(b, n, m).dir },
    macd: { name: "MACD crossover", kind: "trend", about: "Long while MACD is above its signal line.", p: [["Fast", 12, 3, 50], ["Slow", 26, 10, 120]], grid: [[6, 8, 12, 16], [20, 26, 35, 50]], ok: (a, b) => a < b,
      sig: (b, [f, s]) => { const m = Q.macd(cl(b), f, s, 9); return hold(b.length, (i) => (isNaN(m.signal[i]) ? 0 : m.line[i] > m.signal[i] ? 1 : -1)); } },
    rsi: { name: "RSI mean reversion", kind: "mean_reversion", about: "Buys when RSI is oversold, leaves when it recovers to the middle.", p: [["RSI period", 14, 2, 50], ["Oversold below", 30, 5, 45]], grid: [[2, 5, 9, 14], [15, 20, 25, 30, 35]], ok: () => true,
      sig: (b, [n, t]) => { const r = Q.rsi(cl(b), n); return hold(b.length, (i, p) => (isNaN(r[i]) ? 0 : r[i] < t ? 1 : r[i] > 100 - t ? -1 : p > 0 && r[i] > 50 ? 0 : p < 0 && r[i] < 50 ? 0 : p)); } },
    boll: { name: "Bollinger bounce", kind: "mean_reversion", about: "Buys a close below the lower band, leaves at the middle band.", p: [["Period", 20, 5, 100], ["Band width (SD)", 2, 0.5, 4, 0.25]], grid: [[10, 20, 30, 50], [1.5, 1.75, 2, 2.5]], ok: () => true,
      sig: (b, [n, k]) => { const c = cl(b), m = Q.sma(c, n), s = Q.rstd(c, n); return hold(b.length, (i, p) => (isNaN(m[i]) ? 0 : c[i] < m[i] - k * s[i] ? 1 : c[i] > m[i] + k * s[i] ? -1 : p > 0 && c[i] >= m[i] ? 0 : p < 0 && c[i] <= m[i] ? 0 : p)); } },
  };
  L.DEFAULTS = { capital: 500000, riskPct: 1, maxPct: 100, stopAtr: 2.5, targetR: 0, trail: true, timeBars: 0, allowShort: false, seg: "delivery", slipBps: 3, lot: 1 };

  // one pass over bars[from..to)
  L.run = (bars, sig, atr, o0, from = 1, to = bars.length) => {
    const o = { ...L.DEFAULTS, ...o0 }, slip = o.slipBps / 1e4, trades = [], eq = [], tm = [];
    let cash = o.capital, pos = null, blocked = 0, inBars = 0;
    const want = (i) => (sig[i] < 0 && !o.allowShort ? 0 : sig[i]);
    const close = (i, px, why) => {
      const f = px * (1 - pos.side * slip), a = pos.qty * pos.entry, b = pos.qty * f, ch = Q.charges({ seg: o.seg, buy: pos.side > 0 ? a : b, sell: pos.side > 0 ? b : a, rates: o.rates }).total;
      const gross = pos.side * (b - a), net = gross - ch; cash += net;
      trades.push({ side: pos.side, in: pos.t, out: bars[i].time, entry: pos.entry, exit: f, qty: pos.qty, gross, charges: ch, net, R: net / pos.risk, bars: i - pos.i, why }); pos = null;
    };
    for (let i = Math.max(1, from); i < to; i++) {
      const b = bars[i], w = want(i - 1);
      if (pos && w !== pos.side) close(i, b.open, "signal"); // decided at yesterday's close, done at today's open
      if (blocked && w !== blocked) blocked = 0;
      if (!pos && w && w !== blocked && isFinite(atr[i - 1]) && atr[i - 1] > 0) {
        const e = b.open * (1 + w * slip), dist = o.stopAtr > 0 ? o.stopAtr * atr[i - 1] : 3 * atr[i - 1];
        const q = Math.floor(Math.min((cash * o.riskPct) / 100 / dist, (cash * o.maxPct) / 100 / e) / o.lot) * o.lot;
        if (q > 0) pos = { side: w, i, t: b.time, entry: e, qty: q, risk: q * dist, stop: o.stopAtr > 0 ? e - w * dist : null, dist, target: o.targetR > 0 ? e + w * dist * o.targetR : null, ext: e };
      }
      if (pos) {
        inBars++; const s = pos.side, opened = pos.i === i;
        // when stop and target both fall inside one candle, assume the stop came first
        if (pos.stop != null && (s > 0 ? b.low <= pos.stop : b.high >= pos.stop)) { const px = opened ? pos.stop : s > 0 ? Math.min(b.open, pos.stop) : Math.max(b.open, pos.stop); blocked = s; close(i, px, "stop"); }
        else if (pos.target != null && (s > 0 ? b.high >= pos.target : b.low <= pos.target)) { const px = opened ? pos.target : s > 0 ? Math.max(b.open, pos.target) : Math.min(b.open, pos.target); blocked = s; close(i, px, "target"); }
        else {
          if (o.trail && pos.stop != null) { pos.ext = s > 0 ? Math.max(pos.ext, b.high) : Math.min(pos.ext, b.low); const n = pos.ext - s * o.stopAtr * atr[i]; if (s > 0 ? n > pos.stop : n < pos.stop) pos.stop = n; } // applies from the next candle
          if (o.timeBars > 0 && i - pos.i >= o.timeBars && s * (b.close - pos.entry) <= 0) { blocked = s; close(i, b.close, "time"); }
        }
      }
      if (i === to - 1 && pos) close(i, b.close, "end");
      eq.push(cash + (pos ? pos.side * pos.qty * (b.close - pos.entry) : 0)); tm.push(b.time);
    }
    return { trades, eq, tm, capital: o.capital, exposure: eq.length ? inBars / eq.length : 0 };
  };
  // returns per calendar day (or week), so intraday tests annualise correctly
  L.dailyReturns = (r) => { const e = [], t = []; for (let i = 0; i < r.eq.length; i++) { const d = Math.floor(r.tm[i] / 86400); if (t.length && t[t.length - 1] === d) e[e.length - 1] = r.eq[i]; else { t.push(d); e.push(r.eq[i]); } } const o = []; let p = r.capital; for (const x of e) { o.push(p > 0 ? x / p - 1 : 0); p = x; } return { ret: o, day: t }; };
  L.metrics = (r, ppy = 252) => {
    const { ret } = L.dailyReturns(r), n = r.trades.length, W = r.trades.filter((t) => t.net > 0), Lo = r.trades.filter((t) => t.net <= 0), gw = Q.sum(W.map((t) => t.net)), gl = -Q.sum(Lo.map((t) => t.net));
    const end = r.eq.length ? r.eq[r.eq.length - 1] : r.capital, s = Q.std(ret), m = Q.mean(ret), dn = Math.sqrt(Q.mean(ret.map((x) => Math.min(0, x) ** 2))), dd = Q.drawdown([r.capital, ...r.eq]).max, yrs = ret.length / ppy, cagr = end > 0 && yrs > 0 ? (end / r.capital) ** (1 / yrs) - 1 : -1;
    const aw = W.length ? gw / W.length : 0, al = Lo.length ? gl / Lo.length : 0;
    return { total: end / r.capital - 1, cagr, sharpe: s > 0 ? (m / s) * Math.sqrt(ppy) : 0, sortino: dn > 0 ? (m / dn) * Math.sqrt(ppy) : 0, maxDD: dd, calmar: dd ? cagr / dd : 0, n, winRate: n ? W.length / n : 0, pf: gl ? gw / gl : gw ? 99 : 0, payoff: al ? aw / al : W.length ? 99 : 0, avgR: n ? Q.mean(r.trades.map((t) => t.R)) : 0, avgBars: n ? Q.mean(r.trades.map((t) => t.bars)) : 0, charges: Q.sum(r.trades.map((t) => t.charges)), exposure: r.exposure, end };
  };
  L.backtest = (bars, id, params, opt, ppy) => { const st = L.STRATS[id], r = L.run(bars, st.sig(bars, params), Q.atr(bars, 14), opt); return { ...r, m: L.metrics(r, ppy) }; };

  // ---- walk-forward: tune on the past, trade the unseen next block, repeat
  L.combos = (id) => { const g = L.STRATS[id]; const o = []; for (const a of g.grid[0]) for (const b of g.grid[1]) if (g.ok(a, b)) o.push([a, b]); return o; };
  L.walkForward = (bars, id, opt, { folds = 5, trainFrac = 0.4, ppy = 252 } = {}) => {
    const st = L.STRATS[id], C = L.combos(id), atr = Q.atr(bars, 14), S = C.map((p) => st.sig(bars, p)), n = bars.length, tr = Math.floor(n * trainFrac), te = Math.floor((n - tr) / folds);
    if (tr < 150 || te < 30) throw new Error("Not enough candles for a walk-forward test. Use daily candles with 5 years or more");
    const full = S.map((s) => { const r = L.run(bars, s, atr, opt); return { r, m: L.metrics(r, ppy) }; });
    const F = [], eq = [], tm = [], trades = []; let cap = opt.capital || L.DEFAULTS.capital; const c0 = cap;
    for (let f = 0; f < folds; f++) {
      const a = f * te, b = a + tr, c = f === folds - 1 ? n : b + te; let bi = 0, bs = -Infinity;
      S.forEach((s, k) => { const m = L.metrics(L.run(bars, s, atr, opt, a, b), ppy); if (m.n >= 3 && m.sharpe > bs) { bs = m.sharpe; bi = k; } });
      if (bs === -Infinity) bs = 0;
      const r = L.run(bars, S[bi], atr, { ...opt, capital: cap }, b, c), m = L.metrics(r, ppy); cap = r.eq[r.eq.length - 1];
      eq.push(...r.eq); tm.push(...r.tm); trades.push(...r.trades); F.push({ params: C[bi], is: bs, oos: m.sharpe, ret: m.total, n: m.n, from: bars[b].time, to: bars[c - 1].time });
    }
    const oos = { eq, tm, trades, capital: c0, exposure: 0 }, om = L.metrics(oos, ppy), isAvg = Q.mean(F.map((x) => x.is));
    const best = full.reduce((b, x, i) => (x.m.sharpe > full[b].m.sharpe ? i : b), 0), R = full.map((x) => L.dailyReturns(x.r).ret);
    const k = Math.sqrt(ppy), dsr = L.deflated(R[best], full.map((x) => x.m.sharpe / k));
    return { folds: F, oos, om, isAvg, degradation: isAvg > 0 ? 1 - om.sharpe / isAvg : null, best: { params: C[best], m: full[best].m, r: full[best].r }, trials: C.length, dsr, pbo: L.pbo(R), positive: full.filter((x) => x.m.total > 0).length / full.length, bh: bars[n - 1].close / bars[tr].open - 1, testFrom: bars[tr].time };
  };
  // Deflated Sharpe (Bailey & López de Prado): chance the best result is real after trying many settings.
  // The source repo leaves out the spread of trial Sharpes in the benchmark; it is included here as in the paper.
  L.deflated = (ret, trialSR) => {
    const T = ret.length, sr = Q.std(ret) ? Q.mean(ret) / Q.std(ret) : 0, N = trialSR.length, sd = N > 1 ? Q.std(trialSR) : 0, g = 0.5772156649;
    const sr0 = N > 1 ? sd * ((1 - g) * Q.normInv(1 - 1 / N) + g * Q.normInv(1 - 1 / (N * Math.E))) : 0, se = Math.sqrt(Math.max(1e-12, 1 - Q.skew(ret) * sr + ((Q.kurt(ret) - 1) / 4) * sr * sr) / (T - 1));
    return { p: Q.normCdf((sr - sr0) / se), sr, sr0, se };
  };
  // Probability of backtest overfitting: combinatorially symmetric cross-validation
  L.pbo = (R, G = 8) => {
    const N = R.length, T = R[0].length, g = Math.floor(T / G); if (N < 2 || g < 10) return NaN;
    const P = R.map((r) => Array.from({ length: G }, (_, k) => { let s = 0, q = 0; for (let i = k * g; i < (k + 1) * g; i++) { s += r[i]; q += r[i] * r[i]; } return [s, q]; }));
    const sh = (n, S) => { let s = 0, q = 0; for (const k of S) { s += P[n][k][0]; q += P[n][k][1]; } const c = S.length * g, m = s / c, v = q / c - m * m; return v > 1e-18 ? m / Math.sqrt(v) : 0; };
    let bad = 0, tot = 0;
    for (let mask = 0; mask < 1 << G; mask++) { const A = [], B = []; for (let k = 0; k < G; k++) (mask >> k & 1 ? A : B).push(k); if (A.length !== G / 2) continue; let b = 0, bv = -Infinity; for (let n = 0; n < N; n++) { const v = sh(n, A); if (v > bv) { bv = v; b = n; } } const x = sh(b, B); let r = 0; for (let n = 0; n < N; n++) { const v = sh(n, B); r += v < x ? 1 : v === x ? 0.5 : 0; } if (r / N <= 0.5) bad++; tot++; }
    return bad / tot;
  };

  // ---- scorecard, same bands and weights as the source skill
  const grade = (s) => (s >= 90 ? "A" : s >= 75 ? "B" : s >= 60 ? "C" : s >= 40 ? "D" : "F"), band = (v, t) => { for (const [lim, s] of t) if (v >= lim) return s; return 0; }, clamp = (x) => Math.max(0, Math.min(100, x)), pc = (x, d = 0) => (x * 100).toFixed(d) + "%";
  L.scorecard = (m, kind, wf) => {
    const c = [], add = (name, w, s, note) => c.push({ name, w, score: clamp(s), grade: grade(clamp(s)), note });
    add("Edge", 0.3, band(m.sharpe, [[2, 95], [1.5, 80], [1, 65], [0.5, 40], [0, 20]]) + (m.pf >= 2 ? 10 : m.pf < 1.2 ? -10 : 0), `Sharpe ${m.sharpe.toFixed(2)}, profit factor ${m.pf.toFixed(2)}`);
    const dd = m.maxDD * 100, rd = dd ? (m.total * 100) / dd : 0;
    add("Drawdown", 0.25, (dd <= 10 ? 95 : dd <= 15 ? 80 : dd <= 20 ? 65 : dd <= 30 ? 40 : dd <= 50 ? 20 : 0) + (rd >= 3 ? 10 : rd < 1 ? -10 : 0), `Worst fall ${dd.toFixed(1)}%, return is ${rd.toFixed(1)}× that`);
    const wr = m.winRate, tr = kind !== "mean_reversion", ex = wr * m.payoff - (1 - wr);
    let s = 50 + (tr ? (wr >= 0.45 ? 20 : wr >= 0.35 ? 10 : wr >= 0.25 ? 0 : -20) : wr >= 0.6 ? 20 : wr >= 0.5 ? 10 : wr >= 0.4 ? -10 : -20) + (m.payoff >= 3 ? 15 : m.payoff >= 2 ? 10 : m.payoff >= 1 ? 0 : -15) + (ex > 0.5 ? 10 : ex > 0 ? 0 : -20);
    add("Consistency", 0.2, s, `Wins ${pc(wr)}, average win is ${m.payoff.toFixed(2)}× average loss`);
    const mg = m.n ? 1.96 * Math.sqrt((wr * (1 - wr)) / m.n) : 1;
    add("Enough trades", 0.1, band(m.n, [[500, 95], [200, 80], [100, 65], [50, 40], [20, 20], [0, 5]]) - (mg > 0.1 ? 10 : 0), `${m.n} trades, so the true win rate could be ${pc(Math.max(0, wr - mg))} to ${pc(Math.min(1, wr + mg))}`);
    const g = wf ? wf.degradation : null; add("Holds on unseen data", 0.15, !wf ? 50 : g == null ? 15 : g <= 0 ? 95 : g <= 0.15 ? 85 : g <= 0.3 ? 65 : g <= 0.5 ? 40 : 15, !wf ? "Not tested yet: run the walk-forward test" : g == null ? "No positive result even while tuning" : g <= 0 ? "As good on unseen data as while tuning" : `Sharpe fell ${pc(g)} on unseen data`);
    const total = c.reduce((a, x) => a + x.score * x.w, 0), why = [];
    if (m.sharpe < 0) why.push("It loses money after charges"); if (dd > 25) why.push(`The worst fall was ${dd.toFixed(0)}%`); if (m.n < 50) why.push(`Only ${m.n} trades: too few to trust`); if (m.pf < 1.2) why.push("The profit is too thin to survive real costs"); if (m.sharpe > 3) why.push("Sharpe above 3 is suspicious: check the data");
    if (wf && wf.pbo > 0.5) why.push(`${pc(wf.pbo)} chance the tuning is overfitted`); if (wf && wf.dsr.p < 0.95) why.push(`After ${wf.trials} settings tried, only ${pc(wf.dsr.p)} confidence that the edge is real`);
    const fail = !m.n || m.sharpe < 0 || m.pf < 1 || ex < 0 || dd > 50;
    return { parts: c, total, verdict: fail ? "NO-GO" : total >= 70 && !why.length && wf ? "GO" : total >= 55 ? "REVIEW" : "NO-GO", why };
  };

  // ---- pairs backtest: beta fitted on the first part only, traded on the rest
  L.pairTest = (y, x, { entry = 2, exit = 0.5, stop = 3.5, split = 0.6, costPct = 0.12 } = {}) => {
    const n = y.length, k = Math.floor(n * split), P = Q.pair(y.slice(0, k), x.slice(0, k)), a = (P.flip ? x : y).map(Math.log), b = (P.flip ? y : x).map(Math.log);
    const sp = a.map((v, i) => v - P.beta * b[i] - P.alpha), z = sp.map((v) => v / P.sd), g = 1 + Math.abs(P.beta); let pos = 0, lock = 0, e = 1, st = 0; const eq = [1], tr = [];
    for (let i = k; i < n - 1; i++) { let w = pos; if (lock && Math.abs(z[i]) < exit) lock = 0; if (!pos && !lock) w = z[i] > entry && z[i] < stop ? -1 : z[i] < -entry && z[i] > -stop ? 1 : 0; else if (pos && (Math.abs(z[i]) < exit || Math.sign(z[i]) === pos || Math.abs(z[i]) > stop)) { if (Math.abs(z[i]) > stop) lock = 1; w = 0; }
      if (w !== pos) { e *= 1 - costPct / 100; if (pos) tr.push(e / st - 1); else st = e; pos = w; } e *= 1 + (pos * (sp[i + 1] - sp[i])) / g; eq.push(e); }
    if (pos) { e *= 1 - costPct / 100; eq[eq.length - 1] = e; tr.push(e / st - 1); }
    return { P, z, k, eq, trades: tr.length, wins: tr.filter((v) => v > 0).length, ret: e - 1, dd: Q.drawdown(eq).max };
  };
  return L;
});
