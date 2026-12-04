/* Partial-flow pipe hydraulics engine. Pure functions, no DOM.
 * Units: ft, cfs, ft/s. Manning's n constant with depth.
 * Spec: docs/superpowers/specs/2026-12-04-partial-flow-calculator-design.md
 */
(function (root, factory) {
  const PF = factory();
  if (typeof module === "object" && module.exports) module.exports = PF;
  else root.PF = PF;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const K = 1.486, G = 32.174, PANELS = 4096;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  function simpson(f, lo, hi, n) {
    if (hi <= lo) return 0;
    const h = (hi - lo) / n;
    let s = f(lo) + f(hi);
    for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * f(lo + i * h);
    return (s * h) / 3;
  }

  // Ramanujan II: P = π(a+b)[1 + 3h/(10 + √(4 − 3h))], h = ((a−b)/(a+b))².
  function ramanujan2(a, b) {
    const h = ((a - b) / (a + b)) ** 2;
    return Math.PI * (a + b) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
  }

  // ---------- sections ----------
  function makeSection(shape, dims) {
    if (shape === "circular") {
      const D = dims.D;
      return {
        shape, rise: D, span: D,
        full: { A: (Math.PI * D * D) / 4, P: Math.PI * D },
        geom(y) {
          y = clamp(y, 0, D);
          const th = 2 * Math.acos(1 - (2 * y) / D);
          return { A: (D * D * (th - Math.sin(th))) / 8, P: (D * th) / 2, T: D * Math.sin(th / 2), theta: th };
        },
      };
    }
    if (shape === "elliptical") {
      const a = dims.span / 2, b = dims.rise / 2;
      const f = (p) => Math.sqrt(a * a * Math.cos(p) ** 2 + b * b * Math.sin(p) ** 2);
      return {
        shape, rise: dims.rise, span: dims.span, a, b,
        full: { A: Math.PI * a * b, P: ramanujan2(a, b) },
        geom(y) {
          const z = clamp(y - b, -b, b);
          const A = (2 * a / b) * ((z / 2) * Math.sqrt(Math.max(0, b * b - z * z))
            + (b * b / 2) * Math.asin(clamp(z / b, -1, 1)) + (Math.PI * b * b) / 4);
          const phi = Math.acos(clamp(-z / b, -1, 1));
          const P = 2 * simpson(f, 0, phi, PANELS);
          const T = 2 * a * Math.sqrt(Math.max(0, 1 - (z * z) / (b * b)));
          return { A, P, T, z, phi };
        },
      };
    }
    if (shape === "rectangular") {
      const B = dims.span, H = dims.rise;
      return {
        shape, rise: H, span: B,
        full: { A: B * H, P: 2 * B + 2 * H },
        geom(y) {
          if (y >= H) return { A: B * H, P: 2 * B + 2 * H, T: 0 };
          y = Math.max(0, y);
          return { A: B * y, P: B + 2 * y, T: B };
        },
      };
    }
    throw new Error("unknown shape " + shape);
  }

  // ---------- Manning ----------
  const manningV = (R, n, S) => (K / n) * Math.pow(R, 2 / 3) * Math.sqrt(S);

  function fullFlow(sec, n, S) {
    const { A, P } = sec.full, R = A / P, V = manningV(R, n, S);
    return { A, P, R, V, Q: V * A };
  }

  function state(sec, n, S, y) {
    const g = sec.geom(y);
    if (!(g.A > 0)) return { y, yD: y / sec.rise, A: 0, P: 0, R: 0, V: 0, Q: 0, T: g.T, Fr: null, g };
    const R = g.A / g.P, V = manningV(R, n, S);
    const Fr = g.T > 0 ? V / Math.sqrt((G * g.A) / g.T) : null;
    return { y, yD: y / sec.rise, A: g.A, P: g.P, R, V, Q: V * g.A, T: g.T, Fr, g };
  }

  function peak(sec, n, S) {
    if (sec.shape === "rectangular") {
      const y = sec.rise * (1 - 1e-9);
      return { y, Q: state(sec, n, S, y).Q };
    }
    const phi = (Math.sqrt(5) - 1) / 2, q = (y) => state(sec, n, S, y).Q;
    let lo = 0.5 * sec.rise, hi = sec.rise;
    let x1 = hi - phi * (hi - lo), x2 = lo + phi * (hi - lo), f1 = q(x1), f2 = q(x2);
    for (let i = 0; i < 80; i++) {
      if (f1 < f2) { lo = x1; x1 = x2; f1 = f2; x2 = lo + phi * (hi - lo); f2 = q(x2); }
      else { hi = x2; x2 = x1; f2 = f1; x1 = hi - phi * (hi - lo); f1 = q(x1); }
    }
    const y = (lo + hi) / 2;
    return { y, Q: q(y) };
  }

  // False position (Illinois) on Q(y) - Qb over [0, y_peak], where Q is monotonic.
  function normalDepth(sec, n, S, Qb) {
    const pk = peak(sec, n, S), f = fullFlow(sec, n, S);
    const out = { status: "ok", y: null, unstable: false, peak: pk, iterations: [] };
    if (Qb > pk.Q) { out.status = "surcharged"; return out; }
    let lo = 0, hi = pk.y, flo = -Qb, fhi = pk.Q - Qb, side = 0, y = hi;
    for (let i = 1; i <= 100; i++) {
      y = (lo * fhi - hi * flo) / (fhi - flo);
      const st = state(sec, n, S, y), dQ = st.Q - Qb;
      out.iterations.push({ i, lo, hi, y, yD: y / sec.rise, A: st.A, P: st.P, R: st.R, Q: st.Q, dQ, pct: (100 * dQ) / Qb });
      if (Math.abs(dQ) / Qb < 1e-9 || hi - lo < 1e-12 * sec.rise) break;
      if (dQ < 0) { lo = y; flo = dQ; if (side === -1) fhi /= 2; side = -1; }
      else { hi = y; fhi = dQ; if (side === 1) flo /= 2; side = 1; }
    }
    out.y = y;
    out.unstable = Qb > f.Q;
    return out;
  }

  function ratioTable(sec) {
    const f = fullFlow(sec, 1, 1), rows = [];
    for (let k = 1; k <= 100; k++) {
      const yD = k / 100, st = state(sec, 1, 1, yD * sec.rise);
      rows.push({ yD, AA: st.A / f.A, PP: st.P / f.P, RR: st.R / f.R, VV: st.V / f.V, QQ: st.Q / f.Q });
    }
    return rows;
  }

  // Every y/D where the piecewise-linear curve rows[key] crosses v (origin prepended).
  function interpolateDetail(rows, key, v) {
    const pts = [{ yD: 0, [key]: 0 }].concat(rows), hits = [];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1][key], b = pts[i][key];
      if (a === b || (v - a) * (v - b) > 0) continue;
      const yD = pts[i - 1].yD + ((v - a) / (b - a)) * (pts[i].yD - pts[i - 1].yD);
      if (!hits.some((h) => Math.abs(h.yD - yD) < 1e-9)) hits.push({ yD, rowLo: i - 2, rowHi: i - 1 });
    }
    return hits.sort((p, q) => p.yD - q.yD);
  }
  const interpolateYD = (rows, key, v) => interpolateDetail(rows, key, v).map((h) => h.yD);

  // ---------- solve + steps ----------
  const fx = (x, d) => (x == null || !isFinite(x) ? "—" : Number(x).toFixed(d));
  const line = (sym, sub, res) => ({ sym, sub, res });

  function solve(inp) {
    const errors = [];
    const num = (v) => typeof v === "number" && isFinite(v);
    if (!num(inp.Q) || inp.Q <= 0) errors.push("Design Q must be greater than 0.");
    if (!num(inp.L) || inp.L <= 0) errors.push("Pipe length must be greater than 0.");
    if (!num(inp.usInv) || !num(inp.dsInv)) errors.push("Enter both invert elevations.");
    else if (inp.usInv <= inp.dsInv) errors.push("U/S invert must be above D/S invert (slope must be positive).");
    if (!Number.isInteger(inp.N) || inp.N < 1) errors.push("Number of barrels must be a whole number ≥ 1.");
    if (!num(inp.n) || inp.n <= 0) errors.push("Manning's n must be greater than 0.");
    const d = inp.dims || {};
    const dimsOk = inp.shape === "circular" ? d.D > 0 : d.span > 0 && d.rise > 0;
    if (!dimsOk) errors.push("Enter a positive pipe size.");
    if (errors.length) return { errors };

    const S = (inp.usInv - inp.dsInv) / inp.L, Qb = inp.Q / inp.N, n = inp.n, N = inp.N;
    const sec = makeSection(inp.shape, d);
    const full = fullFlow(sec, n, S), nd = normalDepth(sec, n, S, Qb);
    const partial = nd.status === "ok" ? state(sec, n, S, nd.y) : null;
    const ratios = partial ? { QQ: partial.Q / full.Q, VV: partial.V / full.V, AA: partial.A / full.A, RR: partial.R / full.R } : null;

    const steps = [];
    steps.push({ title: "1. Slope", lines: [line("S = (Inv_US − Inv_DS) / L",
      `S = (${fx(inp.usInv, 3)} − ${fx(inp.dsInv, 3)}) / ${fx(inp.L, 2)}`, `${fx(S, 5)} ft/ft (${fx(100 * S, 3)} %)`)] });
    steps.push({ title: "2. Flow per barrel", lines: [line("Q_b = Q / N", `Q_b = ${fx(inp.Q, 3)} / ${N}`, `${fx(Qb, 3)} cfs`)] });

    const F = [];
    if (sec.shape === "circular") {
      const D = sec.rise;
      F.push(line("A_f = π·D² / 4", `A_f = π·(${fx(D, 4)})² / 4`, `${fx(full.A, 4)} ft²`));
      F.push(line("P_f = π·D", `P_f = π·${fx(D, 4)}`, `${fx(full.P, 4)} ft`));
    } else if (sec.shape === "elliptical") {
      F.push(line("a = span / 2,  b = rise / 2", `a = ${fx(sec.span, 4)} / 2,  b = ${fx(sec.rise, 4)} / 2`, `a = ${fx(sec.a, 4)} ft,  b = ${fx(sec.b, 4)} ft`));
      F.push(line("A_f = π·a·b", `A_f = π·${fx(sec.a, 4)}·${fx(sec.b, 4)}`, `${fx(full.A, 4)} ft²`));
      const h = ((sec.a - sec.b) / (sec.a + sec.b)) ** 2;
      F.push(line("h = ((a − b)/(a + b))²", `h = ((${fx(sec.a, 4)} − ${fx(sec.b, 4)})/(${fx(sec.a, 4)} + ${fx(sec.b, 4)}))²`, fx(h, 6)));
      F.push(line("P_f = π(a + b)·[1 + 3h / (10 + √(4 − 3h))]  (Ramanujan II)",
        `P_f = π(${fx(sec.a, 4)} + ${fx(sec.b, 4)})·[1 + 3·${fx(h, 6)} / (10 + √(4 − 3·${fx(h, 6)}))]`, `${fx(full.P, 4)} ft`));
    } else {
      F.push(line("A_f = B·H", `A_f = ${fx(sec.span, 3)}·${fx(sec.rise, 3)}`, `${fx(full.A, 4)} ft²`));
      F.push(line("P_f = 2B + 2H  (closed box, haunches neglected)", `P_f = 2·${fx(sec.span, 3)} + 2·${fx(sec.rise, 3)}`, `${fx(full.P, 4)} ft`));
    }
    F.push(line("R_f = A_f / P_f", `R_f = ${fx(full.A, 4)} / ${fx(full.P, 4)}`, `${fx(full.R, 4)} ft`));
    F.push(line("V_f = (1.486 / n)·R_f^(2/3)·S^(1/2)",
      `V_f = (1.486 / ${fx(n, 4)})·(${fx(full.R, 4)})^(2/3)·(${fx(S, 5)})^(1/2)`, `${fx(full.V, 3)} ft/s`));
    F.push(line("Q_f = V_f·A_f", `Q_f = ${fx(full.V, 3)}·${fx(full.A, 4)}`, `${fx(full.Q, 3)} cfs per barrel`));
    if (N > 1) F.push(line("Q_f,total = N·Q_f", `Q_f,total = ${N}·${fx(full.Q, 3)}`, `${fx(N * full.Q, 3)} cfs`));
    steps.push({ title: "3. Full flow (per barrel)", lines: F });

    const pkLabel = sec.shape === "rectangular" ? "just below the top slab" : "golden-section search on Q(y)";
    steps.push({ title: "4. Maximum open-channel capacity", lines: [
      line(`Q_peak = max Q(y)  (${pkLabel})`, `y_peak = ${fx(nd.peak.y, 4)} ft  (y/D = ${fx(nd.peak.y / sec.rise, 4)})`,
        `${fx(nd.peak.Q, 3)} cfs (${fx(nd.peak.Q / full.Q, 4)}·Q_f)`)] });

    if (nd.status === "surcharged") {
      steps.push({ title: "5. Normal depth — SURCHARGED", lines: [line("Q_b > Q_peak",
        `${fx(Qb, 3)} > ${fx(nd.peak.Q, 3)} cfs: no open-channel normal depth; the pipe flows full under pressure (use full-flow values, check the HGL)`, "SURCHARGED")] });
      return { errors, S, Qb, sec, full, nd, partial, ratios, steps };
    }

    const last = nd.iterations[nd.iterations.length - 1];
    steps.push({ title: "5. Normal depth (trial iteration)", lines: [
      line("y_n: find y such that Q(y) = (1.486/n)·A(y)·R(y)^(2/3)·S^(1/2) = Q_b",
        `false position on [0, ${fx(nd.peak.y, 4)}] ft, ${nd.iterations.length} trials (see table)`,
        `${fx(nd.y, 4)} ft  (ΔQ ${last.dQ.toExponential(1)} cfs)`)] });

    const p = partial, Pl = [], g = p.g, y = nd.y;
    if (sec.shape === "circular") {
      const D = sec.rise;
      Pl.push(line("θ = 2·acos(1 − 2y/D)", `θ = 2·acos(1 − 2·${fx(y, 4)} / ${fx(D, 4)})`, `${fx(g.theta, 4)} rad`));
      Pl.push(line("A = D²·(θ − sin θ) / 8", `A = (${fx(D, 4)})²·(${fx(g.theta, 4)} − sin ${fx(g.theta, 4)}) / 8`, `${fx(p.A, 4)} ft²`));
      Pl.push(line("P = D·θ / 2", `P = ${fx(D, 4)}·${fx(g.theta, 4)} / 2`, `${fx(p.P, 4)} ft`));
      Pl.push(line("T = D·sin(θ/2)", `T = ${fx(D, 4)}·sin(${fx(g.theta / 2, 4)})`, `${fx(p.T, 4)} ft`));
    } else if (sec.shape === "elliptical") {
      const a = sec.a, b = sec.b;
      Pl.push(line("z = y − b", `z = ${fx(y, 4)} − ${fx(b, 4)}`, `${fx(g.z, 4)} ft`));
      Pl.push(line("A = (2a/b)·[(z/2)·√(b² − z²) + (b²/2)·asin(z/b) + π·b²/4]",
        `A = (2·${fx(a, 4)}/${fx(b, 4)})·[(${fx(g.z, 4)}/2)·√(${fx(b, 4)}² − ${fx(g.z, 4)}²) + (${fx(b, 4)}²/2)·asin(${fx(g.z / b, 4)}) + π·${fx(b, 4)}²/4]`,
        `${fx(p.A, 4)} ft²`));
      Pl.push(line("P = 2·∫₀^φ₁ √(a²cos²φ + b²sin²φ) dφ,  φ₁ = acos(−z/b)",
        `φ₁ = acos(${fx(-g.z / b, 4)}) = ${fx(g.phi, 4)} rad;  Simpson's rule, ${PANELS} panels`, `${fx(p.P, 4)} ft`));
      Pl.push(line("T = 2a·√(1 − z²/b²)", `T = 2·${fx(a, 4)}·√(1 − ${fx(g.z, 4)}²/${fx(b, 4)}²)`, `${fx(p.T, 4)} ft`));
    } else {
      Pl.push(line("A = B·y", `A = ${fx(sec.span, 3)}·${fx(y, 4)}`, `${fx(p.A, 4)} ft²`));
      Pl.push(line("P = B + 2y  (water below top slab)", `P = ${fx(sec.span, 3)} + 2·${fx(y, 4)}`, `${fx(p.P, 4)} ft`));
      Pl.push(line("T = B", `T = ${fx(sec.span, 3)}`, `${fx(p.T, 4)} ft`));
    }
    Pl.push(line("R = A / P", `R = ${fx(p.A, 4)} / ${fx(p.P, 4)}`, `${fx(p.R, 4)} ft`));
    Pl.push(line("V = (1.486 / n)·R^(2/3)·S^(1/2)", `V = (1.486 / ${fx(n, 4)})·(${fx(p.R, 4)})^(2/3)·(${fx(S, 5)})^(1/2)`, `${fx(p.V, 3)} ft/s`));
    Pl.push(line("Q = V·A  (check = Q_b)", `Q = ${fx(p.V, 3)}·${fx(p.A, 4)}`, `${fx(p.Q, 3)} cfs`));
    Pl.push(line("Fr = V / √(g·A/T)", p.Fr == null ? "T = 0" : `Fr = ${fx(p.V, 3)} / √(32.174·${fx(p.A, 4)}/${fx(p.T, 4)})`,
      p.Fr == null ? "—" : `${fx(p.Fr, 3)} (${p.Fr < 1 ? "subcritical" : "supercritical"})`));
    steps.push({ title: "6. Partial flow at normal depth", lines: Pl });

    steps.push({ title: "7. Ratios", lines: [
      line("y/D", `${fx(y, 4)} / ${fx(sec.rise, 4)}`, fx(p.yD, 4)),
      line("Q/Q_f", `${fx(p.Q, 3)} / ${fx(full.Q, 3)}`, fx(ratios.QQ, 4)),
      line("V/V_f", `${fx(p.V, 3)} / ${fx(full.V, 3)}`, fx(ratios.VV, 4)),
      line("A/A_f", `${fx(p.A, 4)} / ${fx(full.A, 4)}`, fx(ratios.AA, 4)),
      line("R/R_f", `${fx(p.R, 4)} / ${fx(full.R, 4)}`, fx(ratios.RR, 4)),
    ] });
    return { errors, S, Qb, sec, full, nd, partial, ratios, steps };
  }

  return { makeSection, manningV, fullFlow, state, peak, normalDepth, ratioTable,
    interpolateDetail, interpolateYD, solve, fx };
});
