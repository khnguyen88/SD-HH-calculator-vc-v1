// Golden-master guard for Spec 8a. Records every computed field for every
// structure and pipe in the seed state, then asserts they do not move.
//
//   node engine-characterization.mjs --record     regenerate the baseline
//   node --test engine-characterization.mjs       assert against the baseline
//
// Replaces the deleted tests #76/#96, which compared exported HGL/EGL against
// live computed values. The current export format carries neither, so the
// comparison moved in-process and widened to every field.
//
// ---------------------------------------------------------------------------
// Field names below were verified against the live return shapes, NOT taken
// from the plan. Six of the plan's assumed names did not exist; recording them
// verbatim would have silently stored `undefined` and left the guard blind.
// The corrections, for whoever reads this during the rest of 8a:
//
//   computeStructureCalc:
//     totalQ         -> totalFlow      (plan name absent; real name is totalFlow)
//     downstreamElev -> kept as-is     (real, but only on the non-base return
//                                       path; base/headwater structures return
//                                       early without it, so `undefined` here
//                                       is the true value, not a lookup miss)
//   calcPipeRow:
//     R              -> equivDiamIn    (calcPipeRow discards manningFullFlow's
//                                       R; equivDiamIn is returned and
//                                       R === (equivDiamIn/12)/4 exactly, so
//                                       this covers the same quantity)
//     pipeEffectiveN -> omitted        (the function exists in the dev file at
//                                       ~line 1658 but is NOT exposed on
//                                       window.__sdc yet. Not worked around by
//                                       reimplementing it here: n feeds V and
//                                       Qfull directly, both of which ARE
//                                       captured, so any drift in the resolved
//                                       n still fails this test.)
//   calcDrainageRow:
//     i              -> Qs (all storms) (intensity is internal to the function;
//                                       capturing Q for every available storm
//                                       pins the intensity lookup harder than a
//                                       single `i` would have)
//     Q              -> designQ        (plan name absent; designQ is the scalar
//                                       for the active pipe storm)
//     tc             -> tr55TotalMin   (row.tc is an *input*, not computed;
//                                       the computed Tc comes from computeTr55)
// ---------------------------------------------------------------------------
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { JSDOM } from "jsdom";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASELINE = join(HERE, "baseline", "engine-baseline.json");

async function boot() {
  const html = readFileSync(
    join(HERE, "..", "drainage-calculator", "storm-drain-design-calculator.html"),
    "utf8"
  );
  const dom = new JSDOM(html, {
    runScripts: "dangerously",
    resources: "usable",
    pretendToBeVisual: true,
  });
  const deadline = Date.now() + 5000;
  while (!dom.window.__sdc) {
    if (Date.now() > deadline) throw new Error("__sdc never appeared — app failed to boot");
    await new Promise(r => setTimeout(r, 25));
  }
  return dom;
}

// Round every number so float noise in the last bits cannot fail the run.
// 6 decimals is far tighter than any engineering tolerance in this project
// (HGL is reported to 2) while still absorbing reassociation noise.
const r6 = (v) => (typeof v === "number" && isFinite(v)) ? Number(v.toFixed(6)) : v;

// Round every value of a {storm: Q} map, keeping key order stable.
const r6map = (obj) => {
  if (!obj || typeof obj !== "object") return obj;
  const out = {};
  for (const k of Object.keys(obj).sort()) out[k] = r6(obj[k]);
  return out;
};

// Guard against the snapshot going quietly blind: every key we claim to record
// must actually exist on the result object. A typo'd field name would otherwise
// record `undefined` forever and never fail.
function requireKeys(label, obj, keys) {
  const missing = keys.filter(k => !(k in obj));
  if (missing.length) {
    throw new Error(
      `${label} is missing expected key(s): ${missing.join(", ")}. ` +
      `The engine's return shape changed — update this snapshot deliberately ` +
      `rather than letting the field record as undefined.`
    );
  }
}

function snapshot(sdc) {
  const out = { structures: {}, pipes: {}, drainage: {} };

  for (const st of sdc.state.structures) {
    const key = st.structureId || st.id;
    const c = sdc.computeStructureCalc(st.id);
    if (!c) { out.structures[key] = null; continue; }
    // Base/headwater structures take an early return with a narrower shape,
    // so only assert the keys common to both paths.
    requireKeys(`computeStructureCalc(${key})`, c, [
      "totalFlow", "captured", "Sf", "Hf", "kb", "Hb", "Vout", "vhOut",
      "elevation", "egl", "inflowCount", "kbColumn", "warnings",
    ]);
    out.structures[key] = {
      totalFlow: r6(c.totalFlow), captured: r6(c.captured),
      Sf: r6(c.Sf), Hf: r6(c.Hf), kb: r6(c.kb), Hb: r6(c.Hb),
      Vout: r6(c.Vout), vhOut: r6(c.vhOut),
      elevation: r6(c.elevation), hec22Elevation: r6(c.hec22Elevation),
      egl: r6(c.egl),
      inflowCount: c.inflowCount, kbColumn: c.kbColumn,
      downstreamElev: r6(c.downstreamElev),
      crown: r6(c.crown), crownAssumed: c.crownAssumed,
      crownPass: c.crownPass, rimPass: c.rimPass,
      pinned: c.pinned, isBase: c.isBase, isSplitter: c.isSplitter,
      warningCount: (c.warnings || []).length,
    };
  }

  for (const p of sdc.state.pipes) {
    const c = sdc.calcPipeRow(p);
    if (!c) { out.pipes[p.id] = null; continue; }
    requireKeys(`calcPipeRow(${p.id})`, c, [
      "Qfull", "V", "areaSf", "equivDiamIn", "designQ", "pass",
    ]);
    out.pipes[p.id] = {
      designQ: r6(sdc.pipeDesignQ(p)),
      rowDesignQ: r6(c.designQ),
      slope: r6(sdc.pipeEffectiveSlope(p)),
      idealMinSlope: r6(sdc.pipeIdealMinSlope(p)),
      Qfull: r6(c.Qfull), V: r6(c.V), areaSf: r6(c.areaSf),
      equivDiamIn: r6(c.equivDiamIn),
      pass: c.pass,
    };
  }

  for (const d of sdc.state.drainage) {
    const key = d.structureId || d.id;
    const c = sdc.calcDrainageRow(d);
    if (!c) { out.drainage[key] = null; continue; }
    requireKeys(`calcDrainageRow(${key})`, c, [
      "A", "C", "CA", "cf", "Qs", "storms", "designQ", "iOverridden",
    ]);
    const tr55 = sdc.computeTr55(d);
    out.drainage[key] = {
      A: r6(c.A), C: r6(c.C), CA: r6(c.CA), cf: r6(c.cf),
      designQ: r6(c.designQ), iOverridden: c.iOverridden,
      Qs: r6map(c.Qs),
      tr55TotalMin: tr55 ? r6(tr55.totalMin) : null,
    };
  }

  // Normalize `undefined` -> `null` so the in-memory snapshot and the
  // JSON-round-tripped baseline have identical shapes. JSON.stringify drops
  // undefined-valued keys entirely, and assert.deepEqual (strict) treats an
  // absent key as different from a key holding undefined — so without this,
  // base/headwater structures (which never set downstreamElev or
  // hec22Elevation) would fail against their own freshly recorded baseline.
  // This keeps the keys present and comparable rather than loosening the
  // assertion.
  return JSON.parse(JSON.stringify(out, (_k, v) => v === undefined ? null : v));
}

if (process.argv.includes("--record")) {
  const dom = await boot();
  const snap = snapshot(dom.window.__sdc);
  mkdirSync(join(HERE, "baseline"), { recursive: true });
  writeFileSync(BASELINE, JSON.stringify(snap, null, 2) + "\n", "utf8");
  const n = Object.keys(snap.structures).length + Object.keys(snap.pipes).length
          + Object.keys(snap.drainage).length;
  console.log(`recorded ${n} entries -> ${BASELINE}`);
  console.log(`  structures: ${Object.keys(snap.structures).length}`);
  console.log(`  pipes:      ${Object.keys(snap.pipes).length}`);
  console.log(`  drainage:   ${Object.keys(snap.drainage).length}`);
  dom.window.close();
} else {
  const { test } = await import("node:test");
  const assert = (await import("node:assert/strict")).default;
  const dom = await boot();
  const sdc = dom.window.__sdc;
  const baseline = JSON.parse(readFileSync(BASELINE, "utf8"));
  const actual = snapshot(sdc);

  test("characterization: baseline is not empty", () => {
    assert.ok(Object.keys(baseline.structures).length > 0, "no structures in baseline");
    assert.ok(Object.keys(baseline.pipes).length > 0, "no pipes in baseline");
    assert.ok(Object.keys(baseline.drainage).length > 0, "no drainage areas in baseline");
  });

  for (const kind of ["structures", "pipes", "drainage"]) {
    test(`characterization: ${kind} match the recorded baseline`, () => {
      assert.deepEqual(Object.keys(actual[kind]).sort(), Object.keys(baseline[kind]).sort(),
        `${kind} key set changed — seed state differs from when the baseline was recorded`);
      for (const key of Object.keys(baseline[kind])) {
        assert.deepEqual(actual[kind][key], baseline[kind][key],
          `${kind}/${key} drifted from baseline`);
      }
    });
  }

  test.after(() => dom.window.close());
}
