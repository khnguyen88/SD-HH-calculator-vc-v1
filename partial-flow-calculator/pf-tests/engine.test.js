"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const PF = require("../lib/pf-engine.js");
const DATA = require("../lib/pf-data.js");

const near = (a, b, tol, msg) =>
  assert.ok(Math.abs(a - b) <= tol, `${msg || ""} expected ${b} ± ${tol}, got ${a}`);

const circ = (D) => PF.makeSection("circular", { D });
const ell = (spanIn, riseIn) =>
  PF.makeSection("elliptical", { span: spanIn / 12, rise: riseIn / 12 });
const rect = (b, h) => PF.makeSection("rectangular", { span: b, rise: h });

// ---------- Task 1: data + geometry ----------
test("data: size series and materials", () => {
  assert.equal(DATA.circular.length, 25);
  assert.equal(DATA.elliptical.length, 16);
  assert.deepEqual(DATA.elliptical[0], { span: 23, rise: 14 });
  const cp = DATA.materials.find((m) => m.id === "concrete-pipe");
  assert.equal(cp.n, 0.013);
  assert.ok(DATA.rectangular.every((s) => s.rise <= s.span && s.span >= 3 && s.span <= 12));
});

test("circular geometry", () => {
  const s = circ(2);
  near(s.geom(1).A, Math.PI / 2, 1e-12, "half A");
  near(s.full.P, 2 * Math.PI, 1e-12, "full P");
  near(s.geom(1).T, 2, 1e-12, "T at half");
});

test("rectangular geometry: open below rise, closed at rise", () => {
  const s = rect(4, 3);
  assert.deepEqual([s.geom(1.5).A, s.geom(1.5).P], [6, 7]);
  assert.deepEqual([s.geom(3).A, s.geom(3).P], [12, 14]);
});

test("elliptical ratios match partial_flow_tables CSV", () => {
  const csv = fs.readFileSync(path.join(__dirname, "../../docs/template-analysis/hds5_chart24_elliptical.csv"), "utf8")
    .trim().split(/\r?\n/).slice(1).map((l) => l.split(","));
  const s = ell(23, 14);
  const Rf = s.full.A / s.full.P;
  for (const yr of ["0.25", "0.5", "0.75"]) {
    const row = csv.find((r) => r[0] === "23x14" && Number(r[1]) === Number(yr));
    const g = s.geom(Number(yr) * s.rise);
    near(g.A / s.full.A, Number(row[2]), 1e-4, `A/Af @${yr}`);
    near(g.A / g.P / Rf, Number(row[3]), 1e-4, `R/Rf @${yr}`);
  }
  const a = s.span / 2, b = s.rise / 2;
  const h = ((a - b) / (a + b)) ** 2;
  const ram = Math.PI * (a + b) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
  near(s.geom(s.rise).P, ram, 1e-6, "Simpson full P vs Ramanujan");
});

// ---------- Task 2: peak, normal depth, lookup ----------
test("circular peak and V max", () => {
  const s = circ(2), n = 0.013, S = 0.01;
  const f = PF.fullFlow(s, n, S);
  const pk = PF.peak(s, n, S);
  near(pk.Q / f.Q, 1.0757, 0.001, "Qpeak/Qf");
  near(pk.y / 2, 0.938, 0.002, "y/D at Qpeak");
  const rows = PF.ratioTable(s);
  assert.equal(rows.length, 100);
  const vmax = rows.reduce((m, r) => (r.VV > m.VV ? r : m));
  near(vmax.VV, 1.1397, 0.001, "VVmax");
  near(vmax.yD, 0.81, 0.01, "yD at VVmax");
  near(PF.state(s, n, S, 1).Q / f.Q, 0.5, 1e-9, "half full Q ratio");
});

test("normal depth round trip, all shapes", () => {
  const n = 0.013, S = 0.005;
  for (const s of [circ(3), ell(60, 38), rect(6, 4)]) {
    for (let k = 0; k < 10; k++) {
      const y = (0.05 + 0.085 * k) * s.rise;
      const Q = PF.state(s, n, S, y).Q;
      const nd = PF.normalDepth(s, n, S, Q);
      assert.equal(nd.status, "ok");
      near(nd.y, y, 1e-6 * s.rise, `${s.shape} y=${y}`);
      assert.ok(nd.iterations.length > 1);
    }
  }
});

test("rectangular normal depth vs independent Newton", () => {
  const Qf = (y) => 1.486 / 0.013 * (4 * y) * Math.pow((4 * y) / (4 + 2 * y), 2 / 3) * Math.sqrt(0.005);
  let y = 1;
  for (let i = 0; i < 50; i++) {
    const h = 1e-7, d = (Qf(y + h) - Qf(y - h)) / (2 * h);
    y -= (Qf(y) - 40) / d;
  }
  const nd = PF.normalDepth(rect(4, 3), 0.013, 0.005, 40);
  near(nd.y, y, 1e-6, "rect y");
});

test("surcharge and unstable flags", () => {
  const s = circ(2), n = 0.013, S = 0.01;
  const pk = PF.peak(s, n, S), f = PF.fullFlow(s, n, S);
  assert.equal(PF.normalDepth(s, n, S, 1.01 * pk.Q).status, "surcharged");
  assert.equal(PF.normalDepth(s, n, S, 0.99 * pk.Q).status, "ok");
  assert.equal(PF.normalDepth(s, n, S, (f.Q + pk.Q) / 2).unstable, true);
  assert.equal(PF.normalDepth(s, n, S, 0.5 * f.Q).unstable, false);
});

test("lookup interpolation", () => {
  const rows = PF.ratioTable(circ(2));
  const v = PF.interpolateYD(rows, "VV", 1.10);
  assert.equal(v.length, 2);
  assert.ok(v[0] < 0.81 && v[1] > 0.81);
  const q = PF.interpolateYD(rows, "QQ", 0.5);
  assert.equal(q.length, 1);
  near(q[0], 0.5, 0.005);
  assert.deepEqual(PF.interpolateYD(rows, "QQ", 2), []);
});

// ---------- Task 3: solve + steps ----------
const base = { Q: 10, usInv: 100, dsInv: 99, L: 100, N: 1, shape: "circular", dims: { D: 2 }, n: 0.013 };

test("solve: circular happy path with substituted steps", () => {
  const r = PF.solve(base);
  assert.deepEqual(r.errors, []);
  near(r.S, 0.01, 1e-12);
  const titles = r.steps.map((s) => s.title).join("|");
  for (const t of ["Slope", "Full flow", "Normal depth", "Partial flow"]) assert.ok(titles.includes(t), t);
  for (const st of r.steps) for (const l of st.lines) if (l.sub) assert.match(l.sub, /\d/);
  assert.equal(r.nd.status, "ok");
  near(r.partial.Q, 10, 1e-4);
  assert.equal(PF.solve({ ...base, N: 2 }).Qb, 5);
});

test("solve: elliptical and rectangular produce steps", () => {
  for (const inp of [
    { ...base, shape: "elliptical", dims: { span: 38 / 12, rise: 24 / 12 } },
    { ...base, shape: "rectangular", dims: { span: 4, rise: 3 } },
  ]) {
    const r = PF.solve(inp);
    assert.deepEqual(r.errors, []);
    assert.ok(r.steps.length >= 4);
  }
});

test("solve: invalid inputs report errors", () => {
  for (const bad of [{ L: 0 }, { dsInv: 100 }, { N: 0 }, { Q: 0 }, { n: 0 }]) {
    const r = PF.solve({ ...base, ...bad });
    assert.ok(r.errors.length > 0, JSON.stringify(bad));
  }
});

test("solve: surcharged still returns full flow and a step", () => {
  const r = PF.solve({ ...base, Q: 100 });
  assert.equal(r.nd.status, "surcharged");
  assert.ok(r.full.Q > 0);
  assert.ok(r.steps.some((s) => /surcharg/i.test(s.title + JSON.stringify(s.lines))));
});
