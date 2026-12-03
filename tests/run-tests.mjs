import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { test } from "node:test";
import assert from "node:assert/strict";
import XLSX_NODE from "xlsx";

const html = readFileSync(
  new URL("../drainage-calculator/storm-drain-design-calculator.html", import.meta.url),
  "utf8"
);

const dom = new JSDOM(html, {
  runScripts: "dangerously",  // safe: HTML is our own trusted source file
  resources: "usable",
  pretendToBeVisual: true,
});
const { window } = dom;

// Poll until __sdc is populated (DOMContentLoaded fires the init() call)
await new Promise((resolve, reject) => {
  const start = Date.now();
  const interval = setInterval(() => {
    if (window.__sdc) { clearInterval(interval); resolve(); }
    else if (Date.now() - start > 2000) { clearInterval(interval); reject(new Error("__sdc not populated after 2s")); }
  }, 20);
});

const sdc = window.__sdc;

// --- Smoke tests ---
test("__sdc is populated", () => {
  assert.ok(sdc, "__sdc not exposed on window");
});

test("__sdc exposes key functions", () => {
  assert.equal(typeof sdc.computeTotalFlow, "function", "computeTotalFlow missing");
  assert.equal(typeof sdc.buildRobustWorkbook, "function", "buildRobustWorkbook missing");
  assert.equal(typeof sdc.buildSimpleWorkbook, "function", "buildSimpleWorkbook missing");
  assert.equal(typeof sdc.state, "object", "state missing");
});

test("state has expected shape", () => {
  assert.ok(Array.isArray(sdc.state.drainage), "state.drainage not array");
  assert.ok(Array.isArray(sdc.state.pipes), "state.pipes not array");
});

// ==================== Intensity interpolation ====================

const settings10 = { rainfallSource:"mdsha", storm:"10yr", county:"Montgomery",
                     allowableSpread:8, customNoaa:{} };

function isClose(actual, expected, tol, msg) {
  const t = tol ?? 0.01;
  if (Math.abs(actual - expected) > t) {
    throw new Error(`${msg ?? ""}: expected ${expected}, got ${actual} (tol ${tol})`);
  }
}

test("interpolatePL: MDSHA 10yr exact at Tc=5", () => {
  isClose(sdc.lookupIntensity(5, "mdsha", "10yr", "", {}), 6.684, 0.001);
});
test("interpolatePL: clamp below Tc=5 MDSHA 10yr", () => {
  isClose(sdc.lookupIntensity(3, "mdsha", "10yr", "", {}), 6.684, 0.001);
});
test("interpolatePL: linear interpolation MDSHA 10yr Tc=7", () => {
  // Between 5 (6.684) and 10 (5.340): 6.684 + (5.340-6.684)*((7-5)/(10-5)) = 6.1456
  isClose(sdc.lookupIntensity(7, "mdsha", "10yr", "", {}), 6.146, 0.01);
});
test("interpolatePL: clamp above MDSHA 2yr Tc=60", () => {
  // MDSHA 2yr last breakpoint 15min=3.364 → clamp
  isClose(sdc.lookupIntensity(60, "mdsha", "2yr", "", {}), 3.364, 0.001);
});
test("lookupIntensity: MoCo 10yr at Tc=15 exact", () => {
  isClose(sdc.lookupIntensity(15, "moco", "10yr", "", {}), 5.00, 0.001);
});
test("lookupIntensity: NOAA Montgomery 10yr at Tc=5", () => {
  const i = sdc.lookupIntensity(5, "noaa", "10yr", "Montgomery", {});
  assert.ok(i > 5 && i < 8, `Montgomery NOAA 10yr 5-min should be 5-8 in/hr, got ${i}`);
});

// ==================== Oracle row I-1 (workbook formula chain) ====================
// From g-town-p-c.xlsx "Inlet Spacing_10-yr" row 13, with column meanings confirmed
// from the live-formula 2-yr sheet: GRADE col = longitudinal S, XSLOPE col = Sx.
// (The design spec's oracle table had S/Sx swapped.)
// I-1 actual inputs: grate L=5, S=0.010 (grade), Sx=0.044 (cross), Q=0.8788,
// global W=1.33, a=0.0833, n=0.013.
// The workbook's own frozen helper cells for this row:
//   V=0.1066 (composite gutter V), X=0.0532 (Sx_eff), Lt=10.8573, E=0.6707.
// NOTE: the sheet's displayed Spread (4.10) and Pickup (99.25%) were manually
// typed in from FlowMaster ("Formulas have been voided and flowmaster has been
// used and results manually inputted" per the sheet note) and are NOT what the
// workbook's own formula chain computes. The oracle asserts the formula chain.

test("I-1: composite gutter helper V and SxEff match workbook X col", () => {
  const row = { S:"0.010", Sx:"0.044", W:1.33, a:0.0833, n:0.013, L:"5",
                area:"0.14289", C:"1", tc:"7", iOverride:"6.15", allowableSpread:"" };
  const r = sdc.computeInletRow(row, settings10, 0, 0);
  isClose(r.Q, 0.8788, 0.002, "I-1 Q");
  isClose(r.SxEff, 0.0532, 0.002, "I-1 SxEff (workbook X13=0.0532)");
});
test("I-1: Lt and E match workbook Y/AB cols", () => {
  const row = { S:"0.010", Sx:"0.044", W:1.33, a:0.0833, n:0.013, L:"5",
                area:"0.14289", C:"1", tc:"7", iOverride:"6.15", allowableSpread:"" };
  const r = sdc.computeInletRow(row, settings10, 0, 0);
  isClose(r.Lt, 10.857, 0.01, "I-1 Lt (workbook Y13=10.8573)");
  isClose(r.E, 0.6707, 0.005, "I-1 E (workbook AB13=0.6707)");
});
test("I-1: bypassCA = CA_total x (1-E)", () => {
  const row = { S:"0.010", Sx:"0.044", W:1.33, a:0.0833, n:0.013, L:"5",
                area:"0.14289", C:"1", tc:"7", iOverride:"6.15", allowableSpread:"" };
  const r = sdc.computeInletRow(row, settings10, 0, 0);
  isClose(r.bypassCA, 0.14289 * (1 - 0.6707), 0.003, "I-1 bypassCA");
});

// ==================== Oracle row EX-I-1 (SUMP) ====================
test("EX-I-1 SUMP: pickup=100, bypassQ=0, Q≈2.260", () => {
  const row = { S:"SUMP", Sx:"", W:1.33, a:0.0833, n:0.013, L:"11.1",
                area:"0.04667", C:"1", tc:"5", iOverride:"6.68", allowableSpread:"" };
  // Upstream bypass CA=0.29169, bypass Q ≈ 0.29169*6.68 (approximate)
  const bypassQ = 0.29169 * 6.68;
  const r = sdc.computeInletRow(row, settings10, bypassQ, 0.29169);
  assert.equal(r.pickupPct, 100, "SUMP pickup must be 100");
  assert.equal(r.bypassQ, 0, "SUMP bypassQ must be 0");
  assert.equal(r.bypassCA, 0, "SUMP bypassCA must be 0");
  assert.equal(r.isSump, true, "isSump flag");
  isClose(r.Q, 2.260, 0.05, "EX-I-1 Q");
});

// ==================== Oracle row I-6 (workbook formula chain) ====================
// Row 18 of "Inlet Spacing_10-yr": grate L=5, S=0.007 (grade), Sx=0.026 (cross),
// Q=0.8367 (= local CA 0.15669 x 5.34; NO upstream bypass — G18 empty, H18=F18),
// W=1.33, a=0.0833, n=0.013. Frozen workbook helpers:
//   V=0.0886, X=0.0332, Lt=12.6924, E=0.5940, bypass CA out R18=0.01004.
test("I-6: SxEff and Lt match workbook, E≈0.594", () => {
  const row = { S:"0.007", Sx:"0.026", W:1.33, a:0.0833, n:0.013, L:"5",
                area:"0.15669", C:"1", tc:"10", iOverride:"5.34", allowableSpread:"" };
  const r = sdc.computeInletRow(row, settings10, 0, 0);
  isClose(r.Q, 0.8367, 0.005, "I-6 Q");
  isClose(r.SxEff, 0.0332, 0.002, "I-6 SxEff (workbook X18=0.0332)");
  isClose(r.Lt, 12.692, 0.05, "I-6 Lt (workbook Y18=12.6924)");
  isClose(r.E, 0.594, 0.01, "I-6 E (workbook AB18=0.5940)");
  // Bypass CA out is self-consistent with E: totalCA*(1-E). (The workbook's
  // R18=0.01004 uses the manually-typed FlowMaster pickup 93.59%, not the
  // formula chain — not reproducible by a parametric calculator.)
  isClose(r.bypassCA, 0.15669 * (1 - 0.594), 0.003, "I-6 bypass CA out");
});

// ==================== Oracle row I-3 (100% pickup: L < Lt but near) ====================
// Row 15: grate L=10, S=0.080 (grade), Sx=0.019 (cross), Q=0.9892.
// Frozen helpers: V=0.0816, W=0.3103, X=0.0384, Lt=25.8922, E=0.5846.
test("I-3: SxEff≈0.0384, Lt≈25.89", () => {
  const row = { S:"0.080", Sx:"0.019", W:1.33, a:0.0833, n:0.013, L:"10",
                area:"0.18525", C:"1", tc:"10", iOverride:"5.34", allowableSpread:"" };
  const r = sdc.computeInletRow(row, settings10, 0, 0);
  isClose(r.Q, 0.9892, 0.002, "I-3 Q");
  isClose(r.SxEff, 0.0384, 0.002, "I-3 SxEff");
  isClose(r.Lt, 25.892, 0.05, "I-3 Lt");
  isClose(r.E, 0.5846, 0.005, "I-3 E");
});

// ==================== Oracle row I-7 (L=15 uses k=0.54) ====================
// Row 19: grate L=15, S=0.0162 (grade), Sx=0.0291 (cross), Q=7.5924.
// Frozen helpers: Z (k=0.58 branch shown as 0.0917 is W-col; actual):
//   W=0.0197, X=0.0303, Y=40.5046 (k=0.54 since L=15>=15), E=0.5651.
test("I-7: L=15 selects k=0.54, Lt≈40.50", () => {
  const row = { S:"0.0162", Sx:"0.0291", W:1.33, a:0.0833, n:0.013, L:"15",
                area:"1.42181", C:"1", tc:"10", iOverride:"5.34", allowableSpread:"" };
  const r = sdc.computeInletRow(row, settings10, 0, 0);
  isClose(r.Q, 7.5924, 0.01, "I-7 Q");
  isClose(r.Lt, 40.505, 0.05, "I-7 Lt (k=0.54, workbook Y19)");
  isClose(r.E, 0.5651, 0.005, "I-7 E (workbook AB19)");
});

// ==================== Inlet spacing state model wiring ====================
test("inlet spacing state model wired", () => {
  assert.equal(typeof sdc.defaultInletSpacingRow, "function", "defaultInletSpacingRow missing");
  assert.ok(Array.isArray(sdc.state.inletSpacing), "state.inletSpacing not array");
  // Rainfall settings now live in state.rainfall, not inletSpacingSettings
  assert.equal(sdc.state.rainfall.rainfallSource, "noaa", "state.rainfall default source");
  assert.equal(sdc.state.rainfall.county, "Montgomery", "state.rainfall default county");
  assert.equal(typeof sdc.state.rainfall.inletStorm, "string", "state.rainfall.inletStorm is a string");
  // inletSpacingSettings no longer carries rainfall fields
  assert.equal(sdc.state.inletSpacingSettings.rainfallSource, undefined, "inletSpacingSettings has no rainfallSource");
});

// ==================== Bypass chain ====================
test("chain: bypass CA conservation, 2-inlet chain", () => {
  const s = { rainfallSource:"mdsha", storm:"10yr", allowableSpread:8, county:"", customNoaa:{} };
  const r1 = { id:"r1", label:"A", S:"0.010", Sx:"0.044", W:1.33, a:0.0833, n:0.013, L:"5",
               area:"0.14289", C:"1", tc:"7", iOverride:"6.15", allowableSpread:"", bypassTo:"B" };
  const r2 = { id:"r2", label:"B", S:"0.010", Sx:"0.044", W:1.33, a:0.0833, n:0.013, L:"15",
               area:"0.1", C:"1", tc:"7", iOverride:"6.15", allowableSpread:"", bypassTo:"" };
  const { results, cycles } = sdc.computeInletChain([r1,r2], s);
  assert.equal(cycles.length, 0, "no cycles expected");
  // r1's bypass CA out must equal r2's bypass CA in
  // r2 Q = (local CA 0.1 + bypass CA in) * 6.15
  const r1out = results["r1"].bypassCA;
  const expectedQ2 = (0.1 + r1out) * 6.15;
  isClose(results["r2"].Q, expectedQ2, 0.001, "r2 Q = (local+bypass CA) * own i");
});

test("chain: cycle detection", () => {
  const s = { rainfallSource:"mdsha", storm:"10yr", allowableSpread:8, county:"", customNoaa:{} };
  const r1 = { id:"r1", label:"A", S:"0.01", Sx:"0.04", W:1.33, a:0.0833, n:0.013, L:"5",
               area:"0.1", C:"1", tc:"5", iOverride:"", allowableSpread:"", bypassTo:"B" };
  const r2 = { id:"r2", label:"B", S:"0.01", Sx:"0.04", W:1.33, a:0.0833, n:0.013, L:"5",
               area:"0.1", C:"1", tc:"5", iOverride:"", allowableSpread:"", bypassTo:"A" };
  const { cycles, results } = sdc.computeInletChain([r1,r2], s);
  assert.ok(cycles.length > 0, "cycle must be flagged");
  assert.ok(results["r1"], "cyclic rows still get placeholder results");
});

test("chain: SUMP mid-chain passes 0 bypass downstream", () => {
  const s = { rainfallSource:"mdsha", storm:"10yr", allowableSpread:8, county:"", customNoaa:{} };
  const r1 = { id:"r1", label:"S", S:"SUMP", Sx:"", W:1.33, a:0.0833, n:0.013, L:"10",
               area:"0.1", C:"1", tc:"5", iOverride:"6.68", allowableSpread:"", bypassTo:"B" };
  const r2 = { id:"r2", label:"B", S:"0.01", Sx:"0.04", W:1.33, a:0.0833, n:0.013, L:"10",
               area:"0.1", C:"1", tc:"5", iOverride:"6.68", allowableSpread:"", bypassTo:"" };
  const { results } = sdc.computeInletChain([r1,r2], s);
  assert.equal(results["r1"].bypassCA, 0, "sump bypass out = 0");
  isClose(results["r2"].Q, 0.1 * 6.68, 0.001, "r2 Q = local only");
});

test("chain: orphan bypassTo flagged", () => {
  const s = { rainfallSource:"mdsha", storm:"10yr", allowableSpread:8, county:"", customNoaa:{} };
  const r1 = { id:"r1", label:"A", S:"0.01", Sx:"0.04", W:1.33, a:0.0833, n:0.013, L:"5",
               area:"0.1", C:"1", tc:"5", iOverride:"6.68", allowableSpread:"", bypassTo:"GHOST" };
  const { orphans } = sdc.computeInletChain([r1], s);
  assert.ok(orphans.length === 1, "orphan must be flagged");
});

test("availableStorms: moco returns 3 storms", () => {
  assert.deepEqual([...sdc.availableStorms("moco")], ["2yr","5yr","10yr"]);
});
test("availableStorms: noaa returns 8 storms", () => {
  assert.deepEqual([...sdc.availableStorms("noaa")], ["1yr","2yr","5yr","10yr","25yr","50yr","100yr","500yr"]);
});
test("NOAA_ATLAS14: every county has 8 storms with 5 durations", () => {
  const storms = ["1yr","2yr","5yr","10yr","25yr","50yr","100yr","500yr"];
  for (const cty of sdc.NOAA_COUNTY_LIST) {
    const entry = sdc.NOAA_ATLAS14[cty];
    assert.ok(entry, "missing county: " + cty);
    for (const s of storms) {
      assert.ok(entry[s], cty + " missing " + s);
      for (const d of [5,10,15,30,60]) {
        assert.ok(isFinite(entry[s][d]) && entry[s][d] > 0, cty + " " + s + " " + d + "min invalid");
      }
    }
  }
});
test("NOAA_ATLAS14: PG 25yr 5-min intensity matches PDF (7.56)", () => {
  assert.equal(sdc.NOAA_ATLAS14["Prince George's"]["25yr"][5], 7.56);
});
test("NOAA_ATLAS14: MoCo 100yr 60-min intensity matches PDF (3.12)", () => {
  assert.equal(sdc.NOAA_ATLAS14["Montgomery"]["100yr"][60], 3.12);
});
test("parseNoaaResponse: parses NOAA API text into 8-storm intensities", () => {
  // 19 durations × 10 return periods, single-quoted strings, only first 5 rows matter
  const row = (a,b,c,d,e,f,g,h,j,k) => `'${a}', '${b}', '${c}', '${d}', '${e}', '${f}', '${g}', '${h}', '${j}', '${k}'`;
  const quantiles = [
    row(0.34,0.42,0.50,0.55,0.62,0.68,0.73,0.78,0.85,0.88),
    row(0.53,0.66,0.79,0.88,0.99,1.08,1.16,1.24,1.34,1.39),
    row(0.64,0.80,0.96,1.07,1.21,1.32,1.42,1.51,1.63,1.69),
    row(0.89,1.11,1.33,1.48,1.67,1.82,1.96,2.09,2.25,2.33),
    row(1.10,1.37,1.64,1.83,2.07,2.25,2.43,2.59,2.80,2.90),
  ];
  // pad remaining 14 rows so shape is 19×10 (values irrelevant)
  for (let i = 0; i < 14; i++) quantiles.push(row(1,1,1,1,1,1,1,1,1,1));
  const text = "quantiles = [[" + quantiles.join("],[") + "]]\nupper = []";
  const res = sdc.parseNoaaResponse(text);
  // 2yr = col 1; 5-min: 0.42 × 12 = 5.04
  assert.equal(res["2yr"][5], 5.04);
  // 10yr = col 3; 10-min: 0.88 × 6 = 5.28
  assert.equal(res["10yr"][10], 5.28);
  // 500yr = col 8; 60-min: 2.80 × 1 = 2.8
  assert.equal(res["500yr"][60], 2.8);
  // 8 storm keys present
  assert.deepEqual(Object.keys(res).sort(), ["10yr","100yr","1yr","25yr","2yr","500yr","50yr","5yr"].sort());
});
test("parseNoaaResponse: throws on malformed text", () => {
  assert.throws(() => sdc.parseNoaaResponse("no quantiles here"), /Unexpected NOAA response/);
});
test("lookupIntensity: Fetched county uses site-specific data", () => {
  const fetched = {
    lat: 38.9, lon: -77.1, displayName: "Test Site",
    "1yr": {5:4,10:3,15:2,30:1,60:0.8},
    "2yr": {5:5,10:4,15:3,30:2,60:1.5},
    "5yr": {5:6,10:5,15:4,30:3,60:2},
    "10yr": {5:6.65,10:5.31,15:4.48,30:3.24,60:2.11},
    "25yr": {5:7.51,10:5.99,15:5.04,30:3.74,60:2.49},
    "50yr": {5:8.16,10:6.48,15:5.48,30:4.12,60:2.8},
    "100yr": {5:8.8,10:6.96,15:5.88,30:4.5,60:3.1},
    "500yr": {5:10.14,10:8.04,15:6.72,30:5.36,60:3.84},
  };
  const i = sdc.lookupIntensity(10, "noaa", "10yr", "Fetched", {}, fetched);
  assert.ok(Math.abs(i - 5.31) < 0.01);
  // falls back to normal county path when fetchedNoaa null
  const i2 = sdc.lookupIntensity(10, "noaa", "10yr", "Fetched", {}, null);
  assert.equal(i2, 0);
});
test("availableStorms: mdsha returns 3 storms", () => {
  assert.deepEqual([...sdc.availableStorms("mdsha")], ["2yr","10yr","25yr"]);
});

// ==================== calcDrainageRow — multi-storm shape ====================
test("calcDrainageRow: returns CA, Qs, designQ", () => {
  sdc.state.rainfall.rainfallSource = "mdsha";
  sdc.state.rainfall.pipeStorm = "10yr";
  const row = { area:"1.0", C:"0.8", iOverride:"", tc:"10", cf:"1.0", tcMethod:"direct", tr55:{segments:[]} };
  const result = sdc.calcDrainageRow(row);
  assert.ok(Math.abs(result.CA - 0.8) < 0.001, "CA should be 0.8");
  assert.ok(result.Qs["10yr"] !== undefined, "Qs should have 10yr key");
  assert.ok(result.Qs["2yr"]  !== undefined, "Qs should have 2yr key");
  assert.ok(Math.abs(result.designQ - result.Qs["10yr"]) < 0.001, "designQ should match pipeStorm Q");
  // MDSHA 10yr at Tc=10 is 5.340 in/hr → Q = 1*0.8*1.0*5.340 = 4.272
  assert.ok(Math.abs(result.Qs["10yr"] - 4.272) < 0.01, "Q10 ≈ 4.272 cfs: " + result.Qs["10yr"]);
});

test("calcDrainageRow: iOverride overrides all storm Qs", () => {
  sdc.state.rainfall.rainfallSource = "mdsha";
  sdc.state.rainfall.pipeStorm = "10yr";
  const row = { area:"1.0", C:"0.8", iOverride:"5.0", tc:"10", cf:"1.0", tcMethod:"direct", tr55:{segments:[]} };
  const result = sdc.calcDrainageRow(row);
  ["2yr","10yr","25yr"].forEach(s => {
    assert.ok(Math.abs(result.Qs[s] - 0.8*5.0) < 0.001, s + " Q should use iOverride: " + result.Qs[s]);
  });
});

test("calcDrainageRow: zero CA when area blank", () => {
  const row = { area:"", C:"0.8", iOverride:"", tc:"10", cf:"1.0", tcMethod:"direct", tr55:{segments:[]} };
  const result = sdc.calcDrainageRow(row);
  assert.equal(result.CA, 0, "CA should be 0 when area is blank");
  assert.equal(result.designQ, 0, "designQ should be 0");
});

test("inlet spacing uses state.rainfall.inletStorm", () => {
  sdc.state.rainfall.rainfallSource = "mdsha";
  sdc.state.rainfall.inletStorm = "2yr";
  const row = {
    id:"r-inlet-test", label:"I-T", S:"0.04", Sx:"0.01", W:1.33, a:0.0833, n:0.013, L:"10",
    area:"0.2", C:"1", tc:"5", iOverride:"", allowableSpread:"", bypassTo:""
  };
  const is = sdc.state.inletSpacingSettings;
  const r = sdc.computeInletRow(row, is, 0, 0);
  // MDSHA 2yr at Tc=5 = 5.016 in/hr → Q = 0.2 * 5.016 = 1.003
  assert.ok(Math.abs(r.Q - 1.003) < 0.05, "inlet Q uses inletStorm=2yr: " + r.Q);
});

test("computeTotalFlow stormOverride: Q25 > Q10 for same structure", () => {
  const structs = sdc.state.structures;
  if (!structs.length) { return; }
  const firstInlet = structs.find(s => s.type === "inlet");
  if (!firstInlet || !firstInlet.drainageAreaId) { return; }
  sdc.state.rainfall.rainfallSource = "noaa";
  sdc.state.rainfall.pipeStorm = "10yr";
  const q10 = sdc.computeTotalFlow(firstInlet.id, null, "10yr").Q;
  const q25 = sdc.computeTotalFlow(firstInlet.id, null, "25yr").Q;
  // Q25 must be strictly greater than Q10 (different storm intensities, no iOverride)
  assert.ok(q25 > q10, "Q25 should be > Q10 (stormOverride not wired): q10=" + q10 + " q25=" + q25);
});

// ==================== Excel export: Rainfall Settings sheet ====================
test("buildRobustWorkbook: Rainfall Settings sheet exists with correct keys", async () => {
  const wb = await sdc.buildRobustWorkbook();
  assert.ok(wb.SheetNames.includes("Rainfall Settings"), "Rainfall Settings sheet missing");
  const ws = wb.Sheets["Rainfall Settings"];
  const XLSX = window.XLSX;
  const aoa = XLSX.utils.sheet_to_json(ws, {header:1, defval:""});
  const keys = aoa.map(r => r[0]);
  assert.ok(keys.includes("Rainfall Source"), "Rainfall Source row missing");
  assert.ok(keys.includes("Pipe & HGL Design Storm"), "Pipe storm row missing");
  assert.ok(keys.includes("Inlet Design Storm"), "Inlet storm row missing");
});

test("resolvedInletFields: returns row values when no linkedStructureId", () => {
  const row = { linkedStructureId:"", area:"0.5", C:"0.8", tc:"10" };
  const r = sdc.resolvedInletFields(row);
  assert.equal(r.area, "0.5");
  assert.equal(r.areaFromDA, false);
});

test("resolvedInletFields: auto-fills blank area/C/tc from linked DA", () => {
  const daId = sdc.state.drainage[0] && sdc.state.drainage[0].id;
  const st = sdc.state.structures[0];
  if (!st || !daId) return;
  const origLinked = st.drainageAreaId;
  st.drainageAreaId = daId;
  const da = sdc.findDrainage(daId);
  da.area = "1.2"; da.C = "0.7"; da.tc = "15";
  const row = { linkedStructureId: st.id, area:"", C:"", tc:"" };
  const r = sdc.resolvedInletFields(row);
  assert.equal(r.area, "1.2");
  assert.equal(r.C,    "0.7");
  assert.equal(r.tc,   "15");
  assert.equal(r.areaFromDA, true);
  assert.equal(r.CFromDA,    true);
  assert.equal(r.tcFromDA,   true);
  st.drainageAreaId = origLinked;
});

test("resolvedInletFields: non-blank row field is kept as override", () => {
  const daId = sdc.state.drainage[0] && sdc.state.drainage[0].id;
  const st = sdc.state.structures[0];
  if (!st || !daId) return;
  const origLinked = st.drainageAreaId;
  st.drainageAreaId = daId;
  const da = sdc.findDrainage(daId);
  da.area = "1.2"; da.C = "0.7"; da.tc = "15";
  const row = { linkedStructureId: st.id, area:"0.5", C:"", tc:"" };
  const r = sdc.resolvedInletFields(row);
  assert.equal(r.area, "0.5");
  assert.equal(r.areaFromDA, false);
  assert.equal(r.C, "0.7");
  assert.equal(r.CFromDA, true);
  st.drainageAreaId = origLinked;
});

test("computeInletRow uses linkedStructureId DA auto-fill for area/C/tc", () => {
  const da = sdc.state.drainage[0];
  const st = sdc.state.structures[0];
  if (!da || !st) return;
  const origDA = st.drainageAreaId;
  da.area = "1.0"; da.C = "0.9"; da.tc = "8";
  st.drainageAreaId = da.id;
  const row = {
    id:"test-linked", linkedStructureId: st.id,
    area:"", C:"", tc:"",       // all blank → auto-fill from DA
    iOverride:"", S:"0.04", Sx:"0.02", W:1.33, a:0.0833, n:0.013, L:"10",
    allowableSpread:"", bypassTo:""
  };
  const is = sdc.state.inletSpacingSettings;
  const result = sdc.computeInletRow(row, is, 0, 0);
  // area=1.0, C=0.9 → localCA=0.9
  assert.ok(result.totalCA >= 0.89 && result.totalCA <= 0.91,
    "totalCA should be ~0.9 (got " + result.totalCA + ")");
  st.drainageAreaId = origDA;
});

// ==================== pipeEffectiveSlope ====================
test("pipeEffectiveSlope: computes (US-DS)/L when both inverts and length set", () => {
  // US=105.0, DS=104.0, L=200 → (105-104)/200 = 0.005
  const pipe = { upstreamInvert:"105.0", downstreamInvert:"104.0", slope:"0.001", length:"200" };
  isClose(sdc.pipeEffectiveSlope(pipe), 0.005, 0.00001, "invert-derived slope");
});
test("pipeEffectiveSlope: falls back to slope field when both inverts absent", () => {
  const pipe = { upstreamInvert:"", downstreamInvert:"", slope:"0.007", length:"200" };
  isClose(sdc.pipeEffectiveSlope(pipe), 0.007, 0.00001, "manual slope fallback");
});
test("pipeEffectiveSlope: falls back to slope field when one invert absent", () => {
  const pipe = { upstreamInvert:"105.0", downstreamInvert:"", slope:"0.007", length:"200" };
  isClose(sdc.pipeEffectiveSlope(pipe), 0.007, 0.00001, "partial invert fallback");
});
test("pipeEffectiveSlope: falls back to slope field when length absent", () => {
  const pipe = { upstreamInvert:"105.0", downstreamInvert:"104.0", slope:"0.007", length:"" };
  isClose(sdc.pipeEffectiveSlope(pipe), 0.007, 0.00001, "no length fallback");
});
test("buildRobustWorkbook: pipe inverts land in STORM DRAIN COMPS S/T", async () => {
  const pipes = sdc.state.pipes;
  assert.ok(pipes.length > 0, "pre-condition: pipe rows must exist");
  const withInverts = pipes.findIndex(p =>
    p.upstreamInvert !== "" && p.upstreamInvert != null &&
    p.downstreamInvert !== "" && p.downstreamInvert != null);
  assert.ok(withInverts >= 0, "pre-condition: at least one pipe must have both inverts set");

  const wb = await sdc.buildRobustWorkbook();
  const ws = wb.Sheets["STORM DRAIN COMPS"];
  assert.ok(ws, "STORM DRAIN COMPS sheet missing");

  const row = withInverts + 10;
  const us = ws["S" + row];
  const ds = ws["T" + row];
  assert.ok(us, "upstream invert cell S" + row + " not written");
  assert.ok(ds, "downstream invert cell T" + row + " not written");
  isClose(us.v, parseFloat(pipes[withInverts].upstreamInvert), 0.0001,
    "S" + row + " must carry the upstream invert");
  isClose(ds.v, parseFloat(pipes[withInverts].downstreamInvert), 0.0001,
    "T" + row + " must carry the downstream invert");
});

// ==================== kAhFromAngle ====================
test("kAhFromAngle: access_hole straight (0°) = 0.15", () => {
  isClose(sdc.kAhFromAngle("access_hole", 0), 0.15, 0.001);
});
test("kAhFromAngle: access_hole 90° = 1.00", () => {
  isClose(sdc.kAhFromAngle("access_hole", 90), 1.00, 0.01);
});
test("kAhFromAngle: access_hole 45° interpolated between 90°(1.00) and 135°(0.75)", () => {
  // 45° deflection → theta = 135°; between pts [135,0.75] and [90,1.00]
  // t = (135-135)/(135-90) = 0 → 0.75
  isClose(sdc.kAhFromAngle("access_hole", 45), 0.75, 0.001);
});
test("kAhFromAngle: inlet straight (0°) = 0.50", () => {
  isClose(sdc.kAhFromAngle("inlet", 0), 0.50, 0.001);
});
test("kAhFromAngle: inlet 90° = 1.50", () => {
  isClose(sdc.kAhFromAngle("inlet", 90), 1.50, 0.001);
});
test("kAhFromAngle: inlet 45° interpolated", () => {
  // theta = 135 → 0.50 + 1.00 * ((180-135)/90) = 0.50 + 0.50 = 1.00
  isClose(sdc.kAhFromAngle("inlet", 45), 1.00, 0.01);
});

// ==================== resolveStructureCategory ====================
test("resolveStructureCategory: standard pgder MH = access_hole", () => {
  assert.equal(sdc.resolveStructureCategory({
    structureMode:"standard", agency:"pgder", standardStructureId:"pgder-mh-48"
  }), "access_hole");
});
test("resolveStructureCategory: standard pgder inlet = inlet", () => {
  assert.equal(sdc.resolveStructureCategory({
    structureMode:"standard", agency:"pgder", standardStructureId:"pgder-inlet-typeE"
  }), "inlet");
});
test("resolveStructureCategory: custom inlet category", () => {
  assert.equal(sdc.resolveStructureCategory({
    structureMode:"custom", structureCategory:"inlet"
  }), "inlet");
});
test("resolveStructureCategory: legacy (no structureMode) → access_hole", () => {
  assert.equal(sdc.resolveStructureCategory({}), "access_hole");
});
test("STRUCTURE_CATALOG has pgder entries", () => {
  assert.ok(sdc.STRUCTURE_CATALOG.pgder.length > 0, "pgder catalog empty");
  assert.ok(sdc.STRUCTURE_CATALOG.pgder.find(e=>e.id==="pgder-mh-48"), "pgder-mh-48 missing");
});

// ==================== computeStructureCalc dynamic K_ah ====================
test("computeStructureCalc: standard structure uses kAhFromAngle, not interpKb", () => {
  const s0 = sdc.state;
  const origStructures = s0.structures, origPipes = s0.pipes;
  const outfallId = "tf-out";
  const structId  = "tf-st";
  s0.structures = [
    { id:outfallId, structureId:"TF-OUT", type:"outfall", forceElev:true, startElev:100,
      drainageAreaId:"", crown:"", rim:"", structureMode:"" },
    { id:structId, structureId:"TF-ST", type:"manhole", forceElev:false, startElev:"",
      drainageAreaId:"", crown:"", rim:"",
      structureMode:"standard", agency:"pgder", standardStructureId:"pgder-mh-48",
      structureCategory:"", shape:"", innerDiameter:"", innerWidth:"", innerLength:"" },
  ];
  s0.pipes = [
    { id:"tf-pipe1", fromStructureId:structId, toStructureId:outfallId,
      angle:0, shape:"circular", size:24, n:0.013, slope:0.01, length:100,
      upstreamInvert:"", downstreamInvert:"", splitRole:"" }
  ];
  const calc = sdc.computeStructureCalc(structId);
  s0.structures = origStructures;
  s0.pipes = origPipes;
  assert.ok(calc != null, "calc is null");
  isClose(calc.kb, 0.15, 0.01, "kb should be ~0.15 for access_hole straight run");
});

test("computeStructureCalc: legacy structure (no structureMode) uses interpKb", () => {
  const s0 = sdc.state;
  const origStructures = s0.structures, origPipes = s0.pipes, origKb = s0.kb;
  const outfallId = "tf-out2";
  const structId  = "tf-st2";
  s0.structures = [
    { id:outfallId, structureId:"TF-OUT2", type:"outfall", forceElev:true, startElev:100,
      drainageAreaId:"", crown:"", rim:"" },
    { id:structId, structureId:"TF-ST2", type:"manhole", forceElev:false, startElev:"",
      drainageAreaId:"", crown:"", rim:"" },
  ];
  s0.pipes = [
    { id:"tf-pipe2", fromStructureId:structId, toStructureId:outfallId,
      angle:0, shape:"circular", size:24, n:0.013, slope:0.01, length:100,
      upstreamInvert:"", downstreamInvert:"", splitRole:"" }
  ];
  s0.kb = [{ angle:0, inlet:0.99, manhole:0.99, bend:0.99 }];
  const calc = sdc.computeStructureCalc(structId);
  s0.structures = origStructures;
  s0.pipes = origPipes;
  s0.kb = origKb;
  isClose(calc.kb, 0.99, 0.01, "kb should be 0.99 from custom Kb table");
});

// ==================== Inlet Spacing structureType removal ====================
test("defaultInletSpacingRow has no structureType field", () => {
  const row = sdc.defaultInletSpacingRow();
  assert.equal("structureType" in row, false, "structureType should not exist on defaultInletSpacingRow");
});

// ==================== circularSegment — spec §3.2 boundary verification ====================
test("circularSegment: h=0 → A=0, hc=0", () => {
  const r = 1.0;
  const seg = sdc.circularSegment(0, r);
  assert.ok(Math.abs(seg.A) < 1e-12, "A at h=0 must be 0");
  assert.ok(Math.abs(seg.hc) < 1e-12, "hc at h=0 must be 0");
});

test("circularSegment: h=r (half full) → A = π·r²/2, hc = 4r/(3π)", () => {
  const r = 1.5;
  const seg = sdc.circularSegment(r, r);   // h=r → half full
  const expectedA  = Math.PI * r * r / 2;
  const expectedHc = 4 * r / (3 * Math.PI);
  assert.ok(Math.abs(seg.A  - expectedA)  < 1e-9, `A at half-full: got ${seg.A}, expected ${expectedA}`);
  assert.ok(Math.abs(seg.hc - expectedHc) < 1e-9, `hc at half-full: got ${seg.hc}, expected ${expectedHc}`);
});

test("circularSegment: h=2r (full) → A = π·r², hc = r", () => {
  const r = 0.75;
  const seg = sdc.circularSegment(2 * r, r);
  const expectedA  = Math.PI * r * r;
  const expectedHc = r;
  assert.ok(Math.abs(seg.A  - expectedA)  < 1e-9, `A at full: got ${seg.A}, expected ${expectedA}`);
  assert.ok(Math.abs(seg.hc - expectedHc) < 1e-9, `hc at full: got ${seg.hc}, expected ${expectedHc}`);
});

// ==================== frictionSlope — spec §1.4 ====================
test("frictionSlope: known reference value (Q=1.0, n=0.013, 24-in circular)", () => {
  // 24-in circular pipe: A = π/4*(2)² = π ft², R = D/4 = 0.5 ft
  const A = Math.PI;        // sf
  const R = 0.5;            // ft
  const n = 0.013;
  const Q = 1.0;            // cfs
  const Sf_expected = Math.pow(Q * n / (1.486 * A * Math.pow(R, 2/3)), 2);
  const Sf_actual   = sdc.frictionSlope(Q, n, A, R);
  isClose(Sf_actual, Sf_expected, 1e-12, "frictionSlope mismatch");
});

test("frictionSlope: zero area returns 0", () => {
  assert.equal(sdc.frictionSlope(5, 0.013, 0, 0.5), 0);
});

// ==================== TR-55 equations — spec §1B.2 ====================
test("tr55SheetFlowTt: matches closed-form formula", () => {
  const n=0.24, L=100, s=0.02, P2=3.5;
  const expected = 0.007 * Math.pow(n*L, 0.8) / (Math.pow(P2, 0.5) * Math.pow(s, 0.4));
  isClose(sdc.tr55SheetFlowTt(n, L, s, P2), expected, 1e-10, "sheet flow Tt");
});

test("tr55SheetFlowTt: returns 0 for zero length", () => {
  assert.equal(sdc.tr55SheetFlowTt(0.24, 0, 0.02, 3.5), 0);
});

test("tr55TravelTime (shallow): Tt = L/(3600*V)", () => {
  const surface = "unpaved";
  const s = 0.04, L = 500;
  const V = sdc.tr55ShallowVelocity(surface, s);
  const Tt = sdc.tr55TravelTime(L, V);
  const expectedTt = L / (3600 * V);
  isClose(Tt, expectedTt, 1e-10, "shallow Tt");
  assert.ok(V > 0, "shallow velocity must be positive");
});

test("tr55 channel velocity: V = (1.486/n)*R^(2/3)*s^0.5", () => {
  const n=0.030, area=25, wp=15, s=0.001;
  const R = area/wp;
  const expected = (1.486/n) * Math.pow(R, 2/3) * Math.sqrt(s);
  isClose(sdc.tr55ChannelVelocity(n, area, wp, s), expected, 1e-10, "channel V");
});

test("computeTr55: multi-segment Tc = sum of segment Tt", () => {
  const row = {
    tr55: { segments: [
      { type:"sheet",   n:0.24, L:100, s:0.02, P2:3.5 },
      { type:"shallow", surface:"unpaved", L:500, s:0.04 },
      { type:"channel", n:0.030, area:25, wp:15, s:0.001, L:800 },
    ]}
  };
  const result = sdc.computeTr55(row);
  assert.equal(result.results.length, 3, "3 segment results");
  const sumTt = result.results.reduce((a,b) => a + (b.tt||0), 0);
  isClose(result.totalHr, sumTt, 1e-12, "totalHr = sum of segment Tt");
  assert.ok(result.totalMin > 0, "totalMin > 0");
  isClose(result.totalMin, result.totalHr * 60, 1e-10, "totalMin = totalHr*60");
});

// ==================== OOXML structural checks — spec §B.4, §C.5 ====================
test("OOXML: no t='str' cell without a formula (bookSST compliance)", async () => {
  const wb = await sdc.buildRobustWorkbook();
  const buf = window.XLSX.write(wb, { bookType: "xlsx", type: "array", bookSST: true });
  const wbRead = XLSX_NODE.read(buf, { type: "array" });
  const violations = [];
  for (const sheetName of wbRead.SheetNames) {
    const ws = wbRead.Sheets[sheetName];
    for (const addr of Object.keys(ws)) {
      if (addr.startsWith("!")) continue;
      const cell = ws[addr];
      if (cell.t === "str" && !cell.f) {
        violations.push(`${sheetName}!${addr}`);
      }
    }
  }
  assert.deepEqual(violations, [],
    "Cells with t='str' and no formula (spec-invalid): " + violations.slice(0,5).join(", "));
});

test("OOXML: shared-string cells present (bookSST:true worked)", async () => {
  const wb = await sdc.buildRobustWorkbook();
  const buf = window.XLSX.write(wb, { bookType: "xlsx", type: "array", bookSST: true });
  const wbRead = XLSX_NODE.read(buf, { type: "array" });
  let foundSst = false;
  outer: for (const sheetName of wbRead.SheetNames) {
    const ws = wbRead.Sheets[sheetName];
    for (const addr of Object.keys(ws)) {
      if (addr.startsWith("!")) continue;
      if (ws[addr].t === "s") { foundSst = true; break outer; }
    }
  }
  assert.ok(foundSst, "No shared-string (t='s') cells found — bookSST may not be active");
});

// ==================== Export/import round-trip — spec §C.4 ====================
test("round-trip: every live row is written at its expected golden-template address", async () => {
  const before = {
    drainage:   sdc.state.drainage.length,
    structures: sdc.state.structures.length,
    pipes:      sdc.state.pipes.length,
  };
  assert.ok(before.drainage > 0,   "pre-condition: drainage rows must exist");
  assert.ok(before.structures > 0, "pre-condition: structure rows must exist");
  assert.ok(before.pipes > 0,      "pre-condition: pipe rows must exist");

  const wb  = await sdc.buildRobustWorkbook();
  const buf = window.XLSX.write(wb, { bookType: "xlsx", type: "array", bookSST: true });
  const wbCheck = window.XLSX.read(new Uint8Array(buf), { type: "array", cellFormula: false });

  const comps = wbCheck.Sheets["STORM DRAIN COMPS"];
  const cf    = wbCheck.Sheets["C_FACTOR"];
  assert.ok(comps, "STORM DRAIN COMPS sheet missing from exported workbook");
  assert.ok(cf,    "C_FACTOR sheet missing from exported workbook");

  // Pipes: one row each from row 10 down, from-label in A, to-label in B.
  let pipesChecked = 0;
  sdc.state.pipes.forEach((p, i) => {
    const row = i + 10;
    if (row > 98) return;                       // writer's own cap
    const expectFrom = (sdc.findStructure(p.fromStructureId) || {}).structureId
                       || p.fromStructureId || "";
    const expectTo = (sdc.findStructure(p.toStructureId) || {}).structureId
                     || p.toStructureId || "";
    // Asserted, not skipped: a pipe with no endpoint label writes no cell, so
    // skipping would silently shrink pipesChecked and surface as a confusing
    // count mismatch instead of naming the row that is actually unlabelled.
    assert.ok(expectFrom, `pipe ${i} has no from-label to write`);
    assert.ok(expectTo, `pipe ${i} has no to-label to write`);
    const fromCell = comps["A" + row];
    const toCell = comps["B" + row];
    assert.ok(fromCell, `pipe ${i} from-label not written at A${row}`);
    assert.ok(toCell, `pipe ${i} to-label not written at B${row}`);
    assert.equal(String(fromCell.v), String(expectFrom),
      `pipe ${i} from-label at A${row}: got ${fromCell.v}, expected ${expectFrom}`);
    assert.equal(String(toCell.v), String(expectTo),
      `pipe ${i} to-label at B${row}: got ${toCell.v}, expected ${expectTo}`);
    pipesChecked++;
  });
  assert.equal(pipesChecked, Math.min(before.pipes, 89),
    "every live pipe must be written to STORM DRAIN COMPS");

  // Drainage areas: one row each from row 6 down, structure ID in B.
  let daChecked = 0;
  sdc.state.drainage.forEach((d, i) => {
    const row = i + 6;
    if (row > 88) return;                       // writer's own cap
    assert.ok(d.structureId, `drainage ${i} has no structureId to write`);
    const cell = cf["B" + row];
    assert.ok(cell, `drainage ${i} structureId not written at C_FACTOR!B${row}`);
    assert.equal(String(cell.v), String(d.structureId),
      `drainage ${i} at B${row}: got ${cell.v}, expected ${d.structureId}`);
    daChecked++;
  });
  assert.equal(daChecked, Math.min(before.drainage, 83),
    "every live drainage area must be written to C_FACTOR");
});

// ==================== HGL method toggle — conservative crown pin ====================
function pinFixture(outfallElev){
  const s0 = sdc.state;
  const saved = { structures: s0.structures, pipes: s0.pipes, hydraulics: s0.hydraulics };
  s0.structures = [
    { id:"pin-out", structureId:"PIN-OUT", type:"outfall", forceElev:true,
      startElev: outfallElev, drainageAreaId:"", rim:"" },
    { id:"pin-st",  structureId:"PIN-ST",  type:"manhole", forceElev:false,
      startElev:"", drainageAreaId:"", rim:"" },
  ];
  s0.pipes = [
    { id:"pin-pipe", fromStructureId:"pin-st", toStructureId:"pin-out",
      angle:0, shape:"circular", size:24, n:0.013, slope:0.01, length:100,
      upstreamInvert:99, downstreamInvert:98, splitRole:"" },
  ];
  return function restore(){ s0.structures = saved.structures; s0.pipes = saved.pipes; s0.hydraulics = saved.hydraulics; };
}

test("HGL method: HEC-22 leaves below-crown HGL unchanged", () => {
  const restore = pinFixture(100);
  sdc.state.hydraulics = { hglMethod: "hec22" };
  const calc = sdc.computeStructureCalc("pin-st");
  restore();
  isClose(calc.elevation, 100.00, 0.001, "HEC-22 HGL must stay at 100.00");
  assert.equal(calc.pinned, false, "pinned flag must be false under HEC-22");
});

test("HGL method: conservative leaves above-crown HGL unchanged", () => {
  const restore = pinFixture(102);
  sdc.state.hydraulics = { hglMethod: "conservative" };
  const calc = sdc.computeStructureCalc("pin-st");
  restore();
  isClose(calc.elevation, 102.00, 0.001, "HGL above crown must not be lowered");
  assert.equal(calc.pinned, false, "pinned flag must be false when computed >= crown");
});

function chainFixture(){
  const s0 = sdc.state;
  const saved = { structures: s0.structures, pipes: s0.pipes, hydraulics: s0.hydraulics };
  s0.structures = [
    { id:"pin-out", structureId:"PIN-OUT", type:"outfall", forceElev:true,
      startElev: 100, drainageAreaId:"", rim:"" },
    { id:"pin-b",   structureId:"PIN-B",   type:"manhole", forceElev:false,
      startElev:"", drainageAreaId:"", rim:"" },
    { id:"pin-a",   structureId:"PIN-A",   type:"manhole", forceElev:false,
      startElev:"", drainageAreaId:"", rim:"" },
  ];
  s0.pipes = [
    { id:"pipe-b", fromStructureId:"pin-b", toStructureId:"pin-out",
      angle:0, shape:"circular", size:24, n:0.013, slope:0.01, length:100,
      upstreamInvert:99, downstreamInvert:98, splitRole:"" },
    { id:"pipe-a", fromStructureId:"pin-a", toStructureId:"pin-b",
      angle:0, shape:"circular", size:12, n:0.013, slope:0.01, length:100,
      upstreamInvert:100.5, downstreamInvert:99.5, splitRole:"" },
  ];
  return function restore(){ s0.structures = saved.structures; s0.pipes = saved.pipes; s0.hydraulics = saved.hydraulics; };
}

test("HGL method: HEC-22 chain unchanged in same fixture", () => {
  const restore = chainFixture();
  sdc.state.hydraulics = { hglMethod: "hec22" };
  const calcA = sdc.computeStructureCalc("pin-a");
  restore();
  isClose(calcA.elevation, 100.00, 0.001, "HEC-22 chain: outfall 100 + 0 + 0");
});

test("HGL method: base/forceElev structures are never pinned", () => {
  const restore = pinFixture(100);
  sdc.state.hydraulics = { hglMethod: "conservative" };
  const calc = sdc.computeStructureCalc("pin-out");
  restore();
  assert.equal(calc.isBase, true);
  isClose(calc.elevation, 100.00, 0.001, "outfall keeps its fixed elevation");
  assert.equal(calc.pinned, false, "base structures must never be pinned");
});

test("HGL method: missing crown falls back to unpinned HEC-22 value", () => {
  const s0 = sdc.state;
  const saved = { structures: s0.structures, pipes: s0.pipes, hydraulics: s0.hydraulics };
  s0.structures = [
    { id:"pin-out", structureId:"PIN-OUT", type:"outfall", forceElev:true,
      startElev: 100, drainageAreaId:"", rim:"" },
    { id:"pin-st", structureId:"PIN-ST", type:"manhole", forceElev:false,
      startElev:"", drainageAreaId:"", rim:"" },
  ];
  s0.pipes = [
    { id:"pin-pipe", fromStructureId:"pin-st", toStructureId:"pin-out",
      angle:0, shape:"circular", size:24, n:0.013, slope:0.01, length:100,
      upstreamInvert:"", downstreamInvert:"", splitRole:"" },
  ];
  s0.hydraulics = { hglMethod: "conservative" };
  const calc = sdc.computeStructureCalc("pin-st");
  s0.structures = saved.structures; s0.pipes = saved.pipes; s0.hydraulics = saved.hydraulics;
  assert.equal(calc.crown, null, "fixture must produce a null crown");
  isClose(calc.elevation, 100.00, 0.001, "no crown -> keep HEC-22 value");
  assert.equal(calc.pinned, false);
});

// ==================== HGL method toggle — UI ====================
// ==================== HGL method toggle — persistence ====================
test("hglMethodFromLabel: every input maps to hec22 after Spec 6", () => {
  for (const input of ["HEC-22", "Conservative", "conservative", "  CONSERVATIVE  ",
                       "Nonsense", "", null, undefined]) {
    assert.equal(sdc.hglMethodFromLabel(input), "hec22",
      "hglMethodFromLabel(" + JSON.stringify(input) + ") must be hec22 — Spec 6 removed "
      + "the both-end crown floor method, so no label may resolve to anything else");
  }
});

test("round-trip: HGL Method row is unconditionally HEC-22 on Rainfall Settings", async () => {
  const s0 = sdc.state;
  const orig = s0.hydraulics;
  // Even with a stale "conservative" value in state, the export must say HEC-22:
  // Spec 6 removed the second method, so there is nothing else it can legally be.
  // Spread orig rather than replacing it: the writer reads sibling hydraulics
  // fields, and a bare one-key object would exercise their fallbacks instead of
  // the real configuration this test is supposed to leave untouched.
  s0.hydraulics = { ...orig, hglMethod: "conservative" };
  let wb;
  try {
    wb = await sdc.buildRobustWorkbook();
  } finally {
    s0.hydraulics = orig;
  }
  const ws = wb.Sheets["Rainfall Settings"];
  assert.ok(ws, "Rainfall Settings sheet missing");
  const rows = window.XLSX.utils.sheet_to_json(ws, {header:1, raw:false, defval:""});
  const row = rows.find(r => String(r[0]).trim() === "HGL Method");
  assert.ok(row, "HGL Method row missing from Rainfall Settings sheet");
  assert.equal(String(row[1]).trim(), "HEC-22",
    "exported HGL Method must be HEC-22 regardless of state (Spec 6 removed the alternative)");
});

test("round-trip: snapshot and restore carry hglMethod", () => {
  const s0 = sdc.state;
  const orig = s0.hydraulics;
  s0.hydraulics = { hglMethod: "conservative" };
  const snap = JSON.parse(JSON.stringify(sdc.captureState()));
  s0.hydraulics = { hglMethod: "hec22" };
  sdc.restoreState(snap, "HGL Method Snapshot Test");
  assert.equal(s0.hydraulics.hglMethod, "conservative", "restore must reinstate conservative method");
  // restore an old-style snapshot without hydraulics -> default hec22
  const oldSnap = JSON.parse(JSON.stringify(sdc.captureState()));
  delete oldSnap.hydraulics;
  sdc.restoreState(oldSnap, "HGL Method Snapshot Test");
  assert.equal(s0.hydraulics.hglMethod, "hec22", "missing hydraulics in snapshot must default to hec22");
  s0.hydraulics = orig;
});

// ==================== HGL method toggle — display surfaces ====================
test("buildHglRowSheet: no pin note under HEC-22", () => {
  const restore = pinFixture(100);
  sdc.state.hydraulics = { hglMethod: "hec22" };
  const sheet = sdc.buildHglRowSheet("pin-st");
  restore();
  assert.ok(!sheet.textContent.includes("pinned to pipe crown"), "no pin note under HEC-22");
});

test("buildHglDetailSheet: title carries method label", () => {
  const restore = pinFixture(100);
  sdc.state.hydraulics = { hglMethod: "conservative" };
  const sheet = sdc.buildHglDetailSheet();
  restore();
  assert.ok(sheet, "detail sheet is null — state.pipes must be non-empty (fixture provides one)");
  assert.ok(sheet.textContent.includes("Conservative (crown-pinned HGL)"),
    "print detail header must carry the method label");
});

// ==================== Formulas & Examples print sheet ====================
// Fixture whose Formulas & Examples worked example (section 4 picks the first
// structure with exactly two inflow pipes) is a pinned structure, so the
// printed HGL sum and the printed result disagree unless the pin note appears.
function twoInflowPinFixture(){
  const s0 = sdc.state;
  const saved = { structures: s0.structures, pipes: s0.pipes, hydraulics: s0.hydraulics };
  s0.structures = [
    { id:"ti-out", structureId:"TI-OUT", type:"outfall", forceElev:true,
      startElev: 100, drainageAreaId:"", rim:"" },
    { id:"ti-j",   structureId:"TI-J",   type:"manhole", forceElev:false,
      startElev:"", drainageAreaId:"", rim:"" },
    { id:"ti-u1",  structureId:"TI-U1",  type:"manhole", forceElev:false,
      startElev:"", drainageAreaId:"", rim:"" },
  ];
  s0.pipes = [
    { id:"ti-out-pipe", fromStructureId:"ti-j", toStructureId:"ti-out",
      angle:0, shape:"circular", size:24, n:0.013, slope:0.01, length:100,
      upstreamInvert:99, downstreamInvert:98, splitRole:"" },
    { id:"ti-in1", fromStructureId:"ti-u1", toStructureId:"ti-j",
      angle:45, shape:"circular", size:12, n:0.013, slope:0.01, length:50,
      upstreamInvert:100, downstreamInvert:99.5, splitRole:"" },
    { id:"ti-in2", fromStructureId:"ti-u1", toStructureId:"ti-j",
      angle:90, shape:"circular", size:12, n:0.013, slope:0.01, length:50,
      upstreamInvert:100, downstreamInvert:99.5, splitRole:"" },
  ];
  return function restore(){ s0.structures = saved.structures; s0.pipes = saved.pipes; s0.hydraulics = saved.hydraulics; };
}

test("buildFormulasReferenceSheet: no pin note under HEC-22", () => {
  const restore = twoInflowPinFixture();
  sdc.state.hydraulics = { hglMethod: "hec22" };
  const sheet = sdc.buildFormulasReferenceSheet();
  restore();
  assert.ok(sheet, "formulas reference sheet must build");
  assert.ok(!sheet.textContent.includes("pinned to pipe crown"),
    "no pin note under HEC-22");
});

// ==================== Visualizer handoff (transfer spec Feature B) ====================

// Boots the visualizer DEV file headless with the Node xlsx module injected,
// so its real validateImportedJson/applyImportedJson/importFromXlsxFile run.
// Inlines xlsx-shape-reader.js directly (jsdom can't resolve the relative
// <script src> path — same fix as visualizer-tests/_harness.js).
function loadVisualizerWindow(){
  let vizHtml = readFileSync(new URL("../visualizer/storm-drain-visualizer-dev.html", import.meta.url), "utf8");
  const shapeReaderSrc = readFileSync(new URL("../drainage-calculator/lib/xlsx-shape-reader.js", import.meta.url), "utf8");
  vizHtml = vizHtml.replace(
    /<script src="\.\.\/drainage-calculator\/lib\/xlsx-shape-reader\.js"><\/script>/,
    "<script>\n" + shapeReaderSrc + "\n</script>"
  );
  const vizDom = new JSDOM(vizHtml, {
    runScripts: "dangerously",
    resources: "usable",
    pretendToBeVisual: true,
    beforeParse(w){ w.XLSX = XLSX_NODE; }
  });
  return vizDom.window;
}

test("buildVisualizerPayload passes the visualizer's validateImportedJson", () => {
  const payload = sdc.buildVisualizerPayload();
  assert.equal(typeof payload, "object", "payload must be an object");
  const viz = loadVisualizerWindow();
  try {
    const result = viz.validateImportedJson(payload);
    // deepEqual against [] would fail on cross-realm prototype identity
    // (errors is an Array of the visualizer's jsdom realm), so check length.
    assert.ok(Array.isArray(result.errors) && result.errors.length === 0,
      "schema validation errors: " + result.errors.join("; "));
    assert.equal(result.valid, true);
  } finally {
    viz.close();
  }
});

test("payload config emits the single surviving visualizer HGL method name", () => {
  const prev = sdc.state.hydraulics.hglMethod;
  try {
    // Asserting the exact value under BOTH states, rather than merely that the
    // retired "legacy-both-crown" is absent: the payload hardcodes "hec22", so
    // a not-equal check against one dead name would pass vacuously and would
    // not catch a different method name being reintroduced.
    sdc.state.hydraulics.hglMethod = "hec22";
    assert.equal(sdc.buildVisualizerPayload().config.hglMethod, "hec22");
    sdc.state.hydraulics.hglMethod = "conservative";
    assert.equal(sdc.buildVisualizerPayload().config.hglMethod, "hec22",
      "a stale 'conservative' in state must not resurrect a second visualizer "
      + "method name — Spec 6 removed that code path from the calculator");
  } finally {
    sdc.state.hydraulics.hglMethod = prev;
  }
});

// Compare what the visualizer state holds after importing the JSON payload
// vs after importing the xlsx export of the SAME state. Numbers rounded to
// 5 decimals to absorb float noise; JSON round-trip puts both sides in the
// Node realm. x/y and pipe Hf are excluded (xlsx fills 0, payload omits —
// auto-layout assigns real coordinates either way).
//
// Four more fields are excluded because the golden-template format genuinely
// cannot carry them. Each is real export debt, not float noise:
//
//   pipes[].designQ        computed, never written to any golden column
//   pipes[].id             golden stores from/to labels only, so the reader
//                          synthesizes "FROM-TO" instead of the live row id
//   pipes[].splitRole      no split-role column exists in the golden, so
//                          primary/secondary collapses to "" on import
//   drainageAreas[].C      golden derives C on C_FACTOR!M from soil-group and
//                          land-use columns the app does not model, and the
//                          writer never fills them, so M imports blank
//   drainageAreas[].structureId  the DA→structure link does not survive; the
//                          visualizer's xlsx adapter echoes the DA's own id
//
// On structures[], two further groups cannot round-trip:
//
//   elevation, crown, Hb, totalQ, outPipeId
//       computed HGL results. The golden derives HGL with Excel formulas, and
//       SheetJS does not evaluate formulas, so these import as 0/null. This is
//       the same reason Spec 8a-pre had to delete the #76/#96 value guards.
//   label, startElev, forceElev
//       no golden column exists for them at all.
//
// What survives, and what this guard therefore still proves: every *input*
// round-trips — pipe shape/size/n/slope/length/angle/inverts, drainage area
// and Tc, structure id/type/rim/capturedQ, outfall, and config. It no longer
// proves anything about computed output, so it is NOT a substitute for Spec
// 8a's characterization baseline.
//
// Do NOT widen these lists to make a failure go away. Every entry here is
// justified above by a named structural reason; a mismatch on any remaining
// field is a real finding to report.
const XLSX_LOSSY_PIPE_FIELDS = ["designQ", "id", "splitRole"];
const XLSX_LOSSY_DA_FIELDS   = ["C", "structureId"];
const XLSX_LOSSY_STRUCT_FIELDS = ["elevation", "crown", "Hb", "totalQ",
                                  "outPipeId", "label", "startElev", "forceElev"];

function omit(obj, keys){
  const out = {};
  for(const k of Object.keys(obj||{})) if(!keys.includes(k)) out[k] = obj[k];
  return out;
}

// The two import paths build their arrays in different orders, which is not
// drift. Sort by a key that survives both so deepEqual compares sets.
function byKey(rows, key){
  return rows.slice().sort((a,b)=> key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);
}

function curatedImported(imported){
  return JSON.parse(JSON.stringify({
    structures: byKey(imported.structures, s=>String(s.id)).map(s=>omit({
      id:s.id, label:s.label, type:s.type, rim:s.rim, startElev:s.startElev, crown:s.crown,
      forceElev:s.forceElev, capturedQ:s.capturedQ, totalQ:s.totalQ, Hb:s.Hb,
      elevation:s.elevation, outPipeId:s.outPipeId }, XLSX_LOSSY_STRUCT_FIELDS)),
    pipes: byKey(imported.pipes, p=>String(p.fromId)+">"+String(p.toId)).map(p=>omit({
      id:p.id, fromId:p.fromId, toId:p.toId, shape:p.shape, size:p.size, n:p.n,
      slope:p.slope, length:p.length, angle:p.angle, designQ:p.designQ,
      usInvert:p.usInvert, dsInvert:p.dsInvert, splitRole:p.splitRole },
      XLSX_LOSSY_PIPE_FIELDS)),
    outfall: imported.outfall,
    config: { hglMethod: imported.config.hglMethod },
    drainageAreas: (imported.drainageAreas||[]).map(d=>omit(d, XLSX_LOSSY_DA_FIELDS)),
    tr55Segments: imported.tr55Segments
  }), (k,v)=> (typeof v==="number" && isFinite(v)) ? Number(v.toFixed(5)) : v);
}

// `window` here is the CALCULATOR's jsdom window (module top of this file);
// window.XLSX is the SheetJS bundled inside the BUILT calculator. Write the
// workbook in that realm, then wrap the bytes in a plain object (name +
// arrayBuffer) so the visualizer's importer runs its real code path without
// needing a jsdom File.
async function importExportedWorkbook(viz){
  const wb = await sdc.buildRobustWorkbook();
  const ab = window.XLSX.write(wb, { bookType:"xlsx", type:"array", bookSST:true });
  // XLSX.write may hand back an ArrayBuffer or a Buffer/Uint8Array depending
  // on realm; normalize to a true ArrayBuffer so the importer's read path
  // sees what a real File would provide.
  const fakeFile = { name:"drift.xlsx", arrayBuffer: async () => new Uint8Array(ab).slice().buffer };
  await viz.importFromXlsxFile(fakeFile);
}

test("visualizer payload matches xlsx import (drift guard, HEC-22)", async () => {
  // Pin the method explicitly rather than relying on ambient seed state.
  const prev = sdc.state.hydraulics.hglMethod;
  sdc.state.hydraulics.hglMethod = "hec22";
  const viz = loadVisualizerWindow();
  try {
    const payload = sdc.buildVisualizerPayload();
    await importExportedWorkbook(viz);
    const viaXlsx = curatedImported(viz.state.imported);
    viz.applyImportedJson(payload, "(test)");
    const viaJson = curatedImported(viz.state.imported);
    assert.deepEqual(viaJson, viaXlsx, "JSON payload drifted from the xlsx serialization");
    assert.equal(viaXlsx.config.hglMethod, "hec22");
  } finally {
    sdc.state.hydraulics.hglMethod = prev;
    viz.close();
  }
});

test("hash handoff encoding round-trips the payload", () => {
  const payload = sdc.buildVisualizerPayload();
  const enc = sdc.encodeVisualizerHandoff(payload);
  assert.equal(typeof enc, "string", "seed payload must fit under the guard");
  assert.ok(enc.length <= sdc.VISUALIZER_HASH_MAX);
  assert.deepEqual(JSON.parse(decodeURIComponent(enc)), JSON.parse(JSON.stringify(payload)));
});

test("hash handoff size guard trips on oversized payloads", () => {
  const big = sdc.buildVisualizerPayload();
  big.structures[0].label = "x".repeat(70000);
  assert.equal(sdc.encodeVisualizerHandoff(big), null, "oversized payload must return null");
});

// ==================== Two-inflow junction — controlling angle per MCDOT §4.3.2.3 ====================
// MCDOT Drainage Design Criteria §4.3.2.3 (Junctions, p. 46), following the
// MSHA Highway Drainage Manual: evaluate each inflow's structure loss Lυ in
// the outgoing pipe; the pipe with the SMALLER Lυ provides the controlling
// angle υC, whose Kb is applied to the full merged flow. Verified against
// the county manual steps 5–6: "If Lυ1 is greater, υ2 is the controlling
// angle υC" / "If Lυ2 is greater, υ1 is the controlling angle υC".
function twoInflowFlowFixture(areaA, areaB, structureMode){
  const s0 = sdc.state;
  const saved = { structures: s0.structures, pipes: s0.pipes, drainage: s0.drainage, hydraulics: s0.hydraulics };
  s0.drainage = [
    { id:"wf-da-a", structureId:"WF-DA-A", desc:"", area:areaA, C:1.0, iOverride:10, tc:5, cf:1.0, tcMethod:"direct", tr55:{segments:[]} },
    { id:"wf-da-b", structureId:"WF-DA-B", desc:"", area:areaB, C:1.0, iOverride:10, tc:5, cf:1.0, tcMethod:"direct", tr55:{segments:[]} },
  ];
  const modeFields = structureMode === "standard"
    ? { structureMode:"standard", agency:"pgder", standardStructureId:"pgder-mh-48",
        structureCategory:"", shape:"", innerDiameter:"", innerWidth:"", innerLength:"" }
    : { structureMode:"" };
  s0.structures = [
    { id:"wf-out", structureId:"WF-OUT", type:"outfall", forceElev:true, startElev:100, drainageAreaId:"", rim:"" },
    Object.assign({ id:"wf-j", structureId:"WF-J", type:"manhole", forceElev:false, startElev:"", drainageAreaId:"", rim:"" }, modeFields),
    { id:"wf-ua", structureId:"WF-UA", type:"inlet", forceElev:false, startElev:"", drainageAreaId:"wf-da-a", rim:"" },
    { id:"wf-ub", structureId:"WF-UB", type:"inlet", forceElev:false, startElev:"", drainageAreaId:"wf-da-b", rim:"" },
  ];
  s0.pipes = [
    { id:"wf-out-p", fromStructureId:"wf-j", toStructureId:"wf-out", angle:0, shape:"circular", size:24, n:0.013, slope:0.01, length:100, upstreamInvert:"", downstreamInvert:"", splitRole:"" },
    { id:"wf-in1", fromStructureId:"wf-ua", toStructureId:"wf-j", angle:30, shape:"circular", size:12, n:0.013, slope:0.01, length:50, upstreamInvert:"", downstreamInvert:"", splitRole:"" },
    { id:"wf-in2", fromStructureId:"wf-ub", toStructureId:"wf-j", angle:90, shape:"circular", size:12, n:0.013, slope:0.01, length:50, upstreamInvert:"", downstreamInvert:"", splitRole:"" },
  ];
  s0.hydraulics = { hglMethod: "hec22" };
  return function restore(){ s0.structures = saved.structures; s0.pipes = saved.pipes; s0.drainage = saved.drainage; s0.hydraulics = saved.hydraulics; };
}

test("two-inflow junction: minor steep pipe has the smaller Lυ, so its angle controls (MCDOT steps 5-6)", () => {
  // Q1 = 10 cfs at 30°, Q2 = 1 cfs at 90°, 24-in outgoing pipe (A = 3.14 sf).
  // Lυ1 = 0.35×(10/3.14)²/64.4 ≈ 0.055 ft; Lυ2 = 0.70×(1/3.14)²/64.4 ≈ 0.0035 ft.
  // Lυ1 > Lυ2 → controlling angle υC = υ2 = 90° → Kb = 0.70 (manhole column).
  const restore = twoInflowFlowFixture(1.0, 0.1);
  const calc = sdc.computeStructureCalc("wf-j");
  restore();
  assert.ok(calc.controlling, "controlling block must exist for a two-inflow structure");
  isClose(calc.controlling.Q1, 10, 0.01, "Q1 (area 1.0, C 1.0, i 10)");
  isClose(calc.controlling.Q2, 1, 0.01, "Q2 (area 0.1, C 1.0, i 10)");
  isClose(calc.controlling.Lv1, 0.0551, 0.001, "Lυ1 = Kb(30)·V1/3²/2g");
  isClose(calc.controlling.Lv2, 0.0011, 0.0005, "Lυ2 = Kb(90)·V2/3²/2g");
  assert.equal(calc.controlling.vc, 90, "Lυ1 > Lυ2 → controlling angle is pipe 2's 90°");
  isClose(calc.kb, 0.70, 0.001, "Kb evaluated at the controlling angle (manhole 90° = 0.70)");
});

test("two-inflow junction: equal flows — the higher-Kb angle has the larger Lυ, so the low angle controls", () => {
  // Equal Q → V1/3 = V2/3 → Lυ ordering follows Kb: Kb(90)=0.70 > Kb(30)=0.35
  // → Lυ2 > Lυ1 → controlling angle υC = υ1 = 30° → Kb = 0.35.
  const restore = twoInflowFlowFixture(1.0, 1.0);
  const calc = sdc.computeStructureCalc("wf-j");
  restore();
  assert.equal(calc.controlling.vc, 30, "Lυ2 > Lυ1 → controlling angle is pipe 1's 30°");
  isClose(calc.kb, 0.35, 0.001, "Kb(30°) = 0.35 from the default manhole column");
});

test("two-inflow junction: catalog K_ah mode applies the same controlling-angle selection", () => {
  const restore = twoInflowFlowFixture(1.0, 0.1, "standard");
  const calc = sdc.computeStructureCalc("wf-j");
  restore();
  assert.equal(calc.controlling.vc, 90, "controlling angle in catalog mode");
  isClose(calc.kb, sdc.kAhFromAngle("access_hole", 90), 0.0001,
    "K_ah must be evaluated at the controlling angle");
});

// ==== EGL (energy grade line) — EGL = HGL + Vout²/(2g) ====

test("EGL: structure EGL = upstream HGL + velocity head in the outgoing pipe", () => {
  const restore = pinFixture(100);
  sdc.state.hydraulics = { hglMethod: "hec22" };
  const calc = sdc.computeStructureCalc("pin-st");
  restore();
  assert.ok(calc != null, "calc is null");
  assert.ok(Number.isFinite(calc.vhOut), "vhOut must be a finite number");
  assert.ok(Number.isFinite(calc.egl), "egl must be a finite number");
  // HEC-22 HGL = 100.00 (outfall 100 + 0 + 0); 24-in circular pipe A = π sf.
  // Total flow 0 → Vout = 0 → EGL = HGL.
  isClose(calc.vhOut, 0, 1e-9, "zero flow → zero velocity head");
  isClose(calc.egl, calc.elevation, 1e-9, "EGL = HGL when Vout = 0");
});

test("EGL: with flow, EGL = HGL + Vout²/(2g)", () => {
  const restore = twoInflowFlowFixture(1.0, 0.1);
  sdc.state.hydraulics = { hglMethod: "hec22" };
  const calc = sdc.computeStructureCalc("wf-j");
  restore();
  // Total flow 11 cfs through the 24-in outgoing pipe: A = π sf, Vout = 11/π.
  const Vout = 11 / Math.PI;
  assert.ok(Number.isFinite(calc.vhOut), "vhOut must be a finite number");
  assert.ok(Number.isFinite(calc.egl), "egl must be a finite number");
  isClose(calc.Vout, Vout, 0.001, "Vout = Total Flow / Aout");
  isClose(calc.vhOut, Vout * Vout / (2 * 32.2), 0.0001, "vhOut = Vout²/(2g)");
  isClose(calc.egl, calc.elevation + calc.vhOut, 1e-9, "EGL = HGL + vhOut");
});

test("EGL: base (outfall) structure has EGL = fixed elevation, zero velocity head", () => {
  const restore = twoInflowFlowFixture(1.0, 0.1);
  const calc = sdc.computeStructureCalc("wf-out");
  restore();
  assert.ok(calc.isBase, "outfall must be a base structure");
  assert.ok(Number.isFinite(calc.vhOut), "vhOut must be a finite number");
  assert.ok(Number.isFinite(calc.egl), "egl must be a finite number");
  isClose(calc.vhOut, 0, 1e-9, "base structure has no outgoing pipe → vhOut = 0");
  isClose(calc.egl, 100, 0.001, "outfall EGL = its fixed start elevation");
});

test("buildHglRowSheet: EGL comp section shows EGL = HGL + Vout²/2g", () => {
  const restore = pinFixture(100);
  sdc.state.hydraulics = { hglMethod: "hec22" };
  const sheet = sdc.buildHglRowSheet("pin-st");
  restore();
  const text = sheet.textContent;
  assert.ok(text.includes("Upstream EGL (energy grade line)"), "EGL section title missing");
  assert.ok(text.includes("Upstream EGL = Upstream HGL + Vout"), "EGL formula line missing");
});

test("buildHglRowSheet: county HGL criteria note in clearance checks", () => {
  const restore = pinFixture(100);
  sdc.state.hydraulics = { hglMethod: "hec22" };
  const sheet = sdc.buildHglRowSheet("pin-st");
  restore();
  const text = sheet.textContent;
  assert.ok(text.includes("MCDOT Drainage Design Criteria §4.3.2"),
    "county criteria citation missing");
  assert.ok(text.includes("no higher than 1 foot above the crown of the pipe"),
    "county crown criterion text missing");
  assert.ok(text.includes("at least one foot below the top of any inlet grate or manhole cover"),
    "county rim criterion text missing");
});

test("buildHglRowSheet: base (outfall) sheet notes EGL = HGL", () => {
  const restore = twoInflowFlowFixture(1.0, 0.1);
  const sheet = sdc.buildHglRowSheet("wf-out");
  restore();
  assert.ok(sheet.textContent.includes("no outgoing pipe — EGL = HGL"),
    "base-structure EGL note missing");
});

test("Open in Visualizer button exists in the built toolbar", () => {
  assert.ok(window.document.getElementById("openVisualizerBtn"), "openVisualizerBtn missing");
  assert.equal(window.document.getElementById("openVisualizerBtn").tagName, "BUTTON");
});

// --- Spec 7c: partial-flow solve -----------------------------------------
// Exact circular closed form, bisection on AR^(2/3)/d^(8/3). Agrees with
// the xlsx DATA2 VLOOKUP chain within DATA2's own 4-decimal rounding.
// Additive: does not touch calcPipeRow, manningFullFlow, Vout, or HGL.

test("partialFlowCircular is exact at half full", () => {
  const r = sdc.partialFlowCircular(0.5, 1.0);
  assert.ok(Math.abs(r.areaSf - Math.PI / 8) < 1e-12,
    "A/d2 at y/d=0.5 must be pi/8 exactly, got " + r.areaSf);
  assert.ok(Math.abs(r.R - (Math.PI / 8) / (Math.PI / 2)) < 1e-12);
});

test("partialFlowCircular reproduces the DATA2 table to its own resolution", () => {
  // Three rows read from docs/calc-templates/template_advanced.xlsx DATA2 (y/do, AR^2/3/do^8/3, A/do2).
  // DATA2 row 1 holds the headers; data is rows 2-101. Tolerance 2e-3 is
  // DATA2's own 4-decimal rounding, not slack — tighten only if DATA2 is
  // regenerated at higher resolution.
  const rows = [
    [0.25, 0.0427, 0.1535],
    [0.50, 0.1558, 0.3927],
    [0.75, 0.2840, 0.6318],
  ];
  for (const [yr, param, a] of rows) {
    const r = sdc.partialFlowCircular(yr, 1.0);
    assert.ok(Math.abs(r.param - param) < 2e-3,
      "param at y/d=" + yr + ": got " + r.param + " want " + param);
    assert.ok(Math.abs(r.areaSf - a) < 2e-3,
      "A/d2 at y/d=" + yr + ": got " + r.areaSf + " want " + a);
  }
});

test("solvePartialFlow recovers the depth it was given", () => {
  const d = 1.5, n = 0.013, S = 0.012;
  const target = sdc.partialFlowCircular(0.42, d);
  const Q = (1.486 / n) * target.areaSf * Math.pow(target.R, 2 / 3) * Math.sqrt(S);
  const got = sdc.solvePartialFlow({ Q, n, S, diamFt: d });
  assert.ok(Math.abs(got.yOverD - 0.42) < 1e-4,
    "round-trip y/d: got " + got.yOverD);
  assert.ok(Math.abs(got.V - Q / target.areaSf) < 1e-6);
});

test("solvePartialFlow reports surcharge rather than clamping silently", () => {
  const r = sdc.solvePartialFlow({ Q: 500, n: 0.013, S: 0.012, diamFt: 1.0 });
  assert.strictEqual(r.surcharged, true);
  assert.strictEqual(r.yOverD, null, "a surcharged pipe has no open-channel depth");
});

test("solvePartialFlow returns null fields when an input is missing", () => {
  for (const bad of [
    { Q: NaN, n: 0.013, S: 0.012, diamFt: 1.5 },
    { Q: 4, n: 0, S: 0.012, diamFt: 1.5 },
    { Q: 4, n: 0.013, S: 0, diamFt: 1.5 },
    { Q: 4, n: 0.013, S: 0.012, diamFt: 0 },
  ]) {
    const r = sdc.solvePartialFlow(bad);
    assert.strictEqual(r.yOverD, null);
    assert.strictEqual(r.solved, false);
  }
});

test("zero flow gives zero depth, not a solver failure", () => {
  const r = sdc.solvePartialFlow({ Q: 0, n: 0.013, S: 0.012, diamFt: 1.5 });
  assert.strictEqual(r.solved, true);
  assert.strictEqual(r.yOverD, 0);
  assert.strictEqual(r.V, 0);
});

test("partialFlowSteps returns labelled steps with substituted expressions", () => {
  const steps = sdc.partialFlowSteps({
    label: "I-3 → MH-4", Q: 4.82, n: 0.013, S: 0.012,
    diamFt: 1.5, shape: "circular", areaFullSf: Math.PI / 4 * 2.25,
  });
  assert.ok(steps.method.length > 0, "every block must name its method");
  assert.ok(/closed form/i.test(steps.method));
  assert.ok(steps.steps.length >= 4);
  for (const s of steps.steps) {
    for (const k of ["label", "expr", "substituted", "result", "units"]) {
      assert.ok(k in s, "step " + s.label + " missing " + k);
    }
    assert.strictEqual(typeof s.substituted, "string");
    assert.ok(!/[<>]/.test(s.substituted), "steps must be data, never HTML");
  }
});

test("partialFlowSteps labels an elliptical pipe as equivalent-D", () => {
  const steps = sdc.partialFlowSteps({
    label: "A→B", Q: 4.0, n: 0.013, S: 0.01,
    diamFt: 1.5, shape: "elliptical", areaFullSf: 2.0,
  });
  assert.ok(/equivalent-D/i.test(steps.method),
    "a non-circular depth is an approximation and must say so: " + steps.method);
});

test("partialFlowSteps reports the full-area velocity the HGL consumed", () => {
  const Afull = Math.PI / 4 * 2.25;
  const steps = sdc.partialFlowSteps({
    label: "A→B", Q: 4.82, n: 0.013, S: 0.012,
    diamFt: 1.5, shape: "circular", areaFullSf: Afull,
  });
  assert.ok(Math.abs(steps.vFullArea - 4.82 / Afull) < 1e-9);
  assert.ok(/full/i.test(steps.hglNote) && /Vout/.test(steps.hglNote),
    "the block must say which velocity the HGL walk used: " + steps.hglNote);
});

test("partialFlowSteps on a surcharged pipe says so instead of printing a depth", () => {
  const steps = sdc.partialFlowSteps({
    label: "A→B", Q: 500, n: 0.013, S: 0.012,
    diamFt: 1.0, shape: "circular", areaFullSf: Math.PI / 4,
  });
  assert.strictEqual(steps.surcharged, true);
  assert.ok(steps.steps.every((s) => !/y =/.test(s.label)),
    "no depth step on a surcharged pipe");
});

test("partialFlowSteps on incomplete input returns an explanatory block, not steps", () => {
  const steps = sdc.partialFlowSteps({
    label: "A→B", Q: 4.82, n: 0.013, S: NaN,
    diamFt: 1.5, shape: "circular", areaFullSf: 1.0,
  });
  assert.strictEqual(steps.solved, false);
  assert.strictEqual(steps.steps.length, 0);
  assert.ok(steps.note.length > 0, "must explain what is missing");
});

test("formulas reference has a pipe partial-flow section", () => {
  const node = sdc.buildFormulasReferenceSheet();
  const text = node.textContent;
  assert.ok(/Partial Flow Depth/i.test(text), "section title missing");
  assert.ok(text.includes("d₀^(8/3)") || /d.{0,3}₀.{0,6}8\/3/.test(text),
    "the rearranged dimensionless parameter must appear");
  assert.ok(/2.?acos|cos⁻¹/.test(text), "the theta relation must appear");
  assert.ok(/Vout/.test(text),
    "the section must state that the HGL walk uses the full-area Vout");
  assert.ok(/DATA2/.test(text), "must point at the xlsx column source");
});

test("formulas reference numbering has no duplicate or skipped section number", () => {
  const text = sdc.buildFormulasReferenceSheet().textContent;
  const nums = [...text.matchAll(/(?:^|\n)\s*(\d+)\.\s/g)].map((m) => Number(m[1]));
  const titled = nums.filter((n) => n >= 1 && n <= 20);
  const uniq = [...new Set(titled)];
  assert.deepStrictEqual(titled, uniq, "duplicate section number after renumbering");
});

// --- Spec 2026-12-01: References & Lookup Tables (section 11) ------------

test("formulas reference section 11 lists external docs with FHWA/state URLs", () => {
  const node = sdc.buildFormulasReferenceSheet();
  const text = node.textContent;
  assert.ok(/11\.\s*References/i.test(text), "section 11 header missing");
  // Hyperlinks must be anchor tags.
  const hrefs = [...node.querySelectorAll("a[href]")]
    .map((a) => a.getAttribute("href"));
  const knownHost = (h) => /fhwa\.dot\.gov|roads\.maryland\.gov|montgomerycountymd\.gov|princegeorgescountymd\.gov/.test(h);
  assert.ok(hrefs.some(knownHost),
    "no hyperlink to a known reference host; got " + hrefs.join(", "));
});

test("formulas reference section 11 includes the full 100-row DATA2 table", () => {
  const node = sdc.buildFormulasReferenceSheet();
  // DATA2's y/d=0.50 row must show A/d² = 0.3927 to 4 decimals (π/8).
  assert.ok(/0\.3927/.test(node.textContent),
    "DATA2 A/d² at y/d=0.50 must display 0.3927 (π/8)");
  // TABLE46's 24-in -> 30x19 elliptical row must appear with area 4.10.
  assert.ok(/24[\s\S]{0,60}30[\s\S]{0,20}19[\s\S]{0,20}4\.10/.test(node.textContent),
    "TABLE46 24-in -> 30x19 row with area 4.10 must appear");
});

test("partial-flow detail sheet renders one block per pipe", () => {
  // The dev file calls seedExample() on init, so state.pipes is populated.
  const node = sdc.buildPartialFlowDetailSheet();
  assert.ok(node, "sheet should build when pipes exist");
  const blocks = node.querySelectorAll("[data-pf-block]");
  assert.strictEqual(blocks.length, sdc.state.pipes.length);
});

test("every partial-flow block names its method", () => {
  const node = sdc.buildPartialFlowDetailSheet();
  for (const b of node.querySelectorAll("[data-pf-block]")) {
    assert.ok(/method/i.test(b.textContent), "block without a method label: "
      + b.getAttribute("data-pf-block"));
  }
});

test("every partial-flow block states the Vout the HGL consumed", () => {
  const text = sdc.buildPartialFlowDetailSheet().textContent;
  assert.ok(/Vout/.test(text));
  assert.ok(/full pipe area/i.test(text));
});

test("HGL row sheet carries a partial-flow block for the outgoing pipe", () => {
  const sid = sdc.state.pipes[0].fromStructureId;
  const node = sdc.buildHglRowSheet(sid);
  const blocks = node.querySelectorAll("[data-pf-block]");
  assert.strictEqual(blocks.length, 1,
    "one block, for the outgoing pipe whose Vout drives this structure's loss");
});

test("HGL row sheet's partial-flow block prints the Vout number alongside the depth block", () => {
  const sid = sdc.state.pipes[0].fromStructureId;
  const calc = sdc.computeStructureCalc(sid, new Set());
  const text = sdc.buildHglRowSheet(sid).textContent;
  // The block must print both numbers so the difference is visible.
  assert.ok(text.includes(calc.Vout.toFixed(2)),
    "the HGL's own Vout must appear in the block");
});

// --- Spec 7c Task 8: cross-surface consistency + additive guard ----------

test("the calculator block and the xlsx column agree on the same pipe", () => {
  // The xlsx computes y/d0 by approximate VLOOKUP into a table on a 0.01 grid;
  // the JS inverts the exact relation. They must agree within the table's step.
  const pipe = sdc.state.pipes[0];
  const geo = sdc.pipeGeometry ? sdc.pipeGeometry(pipe) : null;
  // If pipeGeometry isn't on __sdc, borrow it from the engine object.
  const g = geo || window.__calcEngine.pipeGeometry(pipe);
  const sol = sdc.solvePartialFlow({
    Q: window.__calcEngine.pipeDesignQ(pipe, new Set()),
    n: window.__calcEngine.pipeEffectiveN(pipe),
    S: sdc.pipeEffectiveSlope(pipe),
    diamFt: g.equivDiamIn / 12,
  });
  if (!sol.solved || sol.surcharged) return;  // nothing to compare
  // Reproduce the VLOOKUP: the table row at or below the parameter.
  const grid = [];
  for (let i = 1; i <= 100; i++) {
    const yr = i / 100;
    grid.push([sdc.partialFlowCircular(yr, g.equivDiamIn / 12).param, yr]);
  }
  let pick = grid[0][1];
  for (const [p, yr] of grid) if (p <= sol.param) pick = yr;
  assert.ok(Math.abs(pick - sol.yOverD) <= 0.011,
    "xlsx lookup y/d0 " + pick + " vs JS exact " + sol.yOverD);
});

test("the partial-flow block never claims to be the HGL input", () => {
  for (const node of [sdc.buildPartialFlowDetailSheet(),
                      sdc.buildHglRowSheet(sdc.state.pipes[0].fromStructureId)]) {
    assert.ok(/full pipe area/i.test(node.textContent),
      "every surface must carry the Vout disclaimer");
  }
});

test("calcPipeRow return contract is unchanged — 7c is additive", () => {
  // If a later step is tempted to thread partial-flow results into
  // calcPipeRow, this fails and forces the conversation about whether
  // the HGL walk is changing — which is a different spec.
  const r = sdc.calcPipeRow(sdc.state.pipes[0]);
  assert.deepStrictEqual(Object.keys(r).sort(),
    ["Qfull", "V", "areaSf", "designQ", "equivDiamIn", "pass"].sort(),
    "calcPipeRow gained or lost a field — 7c must not change its contract");
});
