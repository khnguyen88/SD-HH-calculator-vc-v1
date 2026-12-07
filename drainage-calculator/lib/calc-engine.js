/* =======================================================================
   calc-engine.js — shared storm drain calculation engine (Spec 8a)

   Plain script, attaches one global. Inlined at build time by
   drainage-calculator/build.js and visualizer/build-visualizer.js, the same
   way lib/xlsx-shape-reader.js is.

   No DOM. No SheetJS. No I/O. Computation only.

   STATE MODEL (Spec 8a option A): the engine reads one module-scoped mutable
   `state`. Consumers assign it once with setState(model) and the engine then
   sees every later mutation, because it holds a reference rather than a copy.
   The calculator calls setState(state) once and keeps mutating that same
   object exactly as it always has. A headless consumer (the Spec 8b QA/QC
   checker) builds a model from an imported workbook and calls setState before
   computing.

   Option B — threading state through every signature — was considered and
   rejected: ~40 call-site signatures and hundreds of internal callers for no
   gain the current consumers can use. Revisit only if something needs two
   models resident at once.
   ======================================================================= */
(function () {
  "use strict";

  // Default to an empty-but-shaped model so a call that lands before
  // setState() degrades to "nothing to compute" instead of throwing on
  // state.pipes.filter. Every consumer is expected to call setState first;
  // this is a guardrail for load-order accidents, not a supported mode.
  let state = {
    structures: [], pipes: [], drainage: [],
    outletStructures: [], outletDevices: [],
    pipeMaterials: [], kb: [],
    rainfall: {}, hydraulics: {}, hydrology: {},
  };

  function setState(model) {
    if (!model || typeof model !== "object") {
      throw new TypeError("calc-engine setState: expected a model object");
    }
    state = model;
  }

  function getState() { return state; }

  /* =====================================================================
     CONSTANTS (Spec 8a Task 3) — moved verbatim from the calculator.
     Read-only reference data; the calculator destructures these back into
     its own scope because UI and print code read them too.
     ===================================================================== */

  const G = 32.2; // ft/s^2

  const _mdshaEntries = [
    // Precast Manholes — MD 384 series
    { id:"mdsha-mh-48",          label:"48-in MH (MD 384.01)",          category:"access_hole", shape:"round",       innerDiameter:4.0,  innerWidth:null,  innerLength:null },
    { id:"mdsha-mh-60",          label:"60-in MH (MD 384.03)",          category:"access_hole", shape:"round",       innerDiameter:5.0,  innerWidth:null,  innerLength:null },
    { id:"mdsha-mh-72",          label:"72-in MH (MD 384.05)",          category:"access_hole", shape:"round",       innerDiameter:6.0,  innerWidth:null,  innerLength:null },
    { id:"mdsha-mh-84",          label:"84-in MH (MD 384.07)",          category:"access_hole", shape:"round",       innerDiameter:7.0,  innerWidth:null,  innerLength:null },
    { id:"mdsha-mh-96",          label:"96-in MH (MD 384.09)",          category:"access_hole", shape:"round",       innerDiameter:8.0,  innerWidth:null,  innerLength:null },
    { id:"mdsha-mh-120",         label:"120-in MH (MD 384.11)",         category:"access_hole", shape:"round",       innerDiameter:10.0, innerWidth:null,  innerLength:null },
    // Standard Circular Manhole — MD 383.21
    { id:"mdsha-mh-std",         label:"Std Circular MH (MD 383.21)",   category:"access_hole", shape:"round",       innerDiameter:4.0,  innerWidth:null,  innerLength:null },
    // WR / WRM Curb Box Inlets — MD 374.04–374.10 (innerWidth=along curb, innerLength=into road)
    { id:"mdsha-inlet-wr",        label:"WR Inlet (MD 374.04)",          category:"inlet", shape:"rectangular", innerDiameter:null, innerWidth:5.5,  innerLength:3.5 },
    { id:"mdsha-inlet-wrm",       label:"WRM Inlet (MD 374.05)",         category:"inlet", shape:"rectangular", innerDiameter:null, innerWidth:5.5,  innerLength:3.5 },
    { id:"mdsha-inlet-wr-single", label:"Single WR Inlet (MD 374.06)",   category:"inlet", shape:"square",      innerDiameter:null, innerWidth:2.9,  innerLength:null },
    { id:"mdsha-inlet-wr-triple", label:"Triple WR Inlet (MD 374.08)",   category:"inlet", shape:"rectangular", innerDiameter:null, innerWidth:8.4,  innerLength:3.5 },
    { id:"mdsha-inlet-wrm-triple",label:"Triple WRM Inlet (MD 374.10)",  category:"inlet", shape:"rectangular", innerDiameter:null, innerWidth:8.4,  innerLength:3.5 },
    // NR / NRM Curb Box Inlets — MD 374.14–374.15
    { id:"mdsha-inlet-nr",        label:"NR Inlet (MD 374.14)",          category:"inlet", shape:"rectangular", innerDiameter:null, innerWidth:3.75, innerLength:3.5 },
    { id:"mdsha-inlet-nrm",       label:"NRM Inlet (MD 374.15)",         category:"inlet", shape:"rectangular", innerDiameter:null, innerWidth:3.75, innerLength:3.5 },
    // COG (Curb Opening Gutter) Inlets — MD 374.51 (innerWidth=throat T, innerLength=box W=4 ft)
    { id:"mdsha-inlet-cog-5",     label:"COG 5' Inlet (MD 374.51)",      category:"inlet", shape:"rectangular", innerDiameter:null, innerWidth:5.0,  innerLength:4.0 },
    { id:"mdsha-inlet-cog-10",    label:"COG 10' Inlet (MD 374.51)",     category:"inlet", shape:"rectangular", innerDiameter:null, innerWidth:10.0, innerLength:4.0 },
    { id:"mdsha-inlet-cog-15",    label:"COG 15' Inlet (MD 374.51)",     category:"inlet", shape:"rectangular", innerDiameter:null, innerWidth:15.0, innerLength:4.0 },
    { id:"mdsha-inlet-cog-20",    label:"COG 20' Inlet (MD 374.51)",     category:"inlet", shape:"rectangular", innerDiameter:null, innerWidth:20.0, innerLength:4.0 },
    // COS (Curb Opening Square / Center Access) Inlets — MD 374.61
    { id:"mdsha-inlet-cos-5",     label:"COS 5' Inlet (MD 374.61)",      category:"inlet", shape:"rectangular", innerDiameter:null, innerWidth:5.0,  innerLength:4.0 },
    { id:"mdsha-inlet-cos-10",    label:"COS 10' Inlet (MD 374.61)",     category:"inlet", shape:"rectangular", innerDiameter:null, innerWidth:10.0, innerLength:4.0 },
    { id:"mdsha-inlet-cos-15",    label:"COS 15' Inlet (MD 374.61)",     category:"inlet", shape:"rectangular", innerDiameter:null, innerWidth:15.0, innerLength:4.0 },
    { id:"mdsha-inlet-cos-20",    label:"COS 20' Inlet (MD 374.61)",     category:"inlet", shape:"rectangular", innerDiameter:null, innerWidth:20.0, innerLength:4.0 },
    // Type S and Type HS Combination Inlets — MD 374.70 / MD 374.72
    { id:"mdsha-inlet-type-s",    label:"Type S Inlet (MD 374.70)",      category:"inlet", shape:"rectangular", innerDiameter:null, innerWidth:5.5,  innerLength:3.5 },
    { id:"mdsha-inlet-type-hs",   label:"Type HS Inlet (MD 374.72)",     category:"inlet", shape:"rectangular", innerDiameter:null, innerWidth:5.5,  innerLength:3.5 },
  ];

  const STRUCTURE_CATALOG = {
    mcdot: [
      // Inlets per MCDOT Drainage Design Criteria (Nov 2013/June 2014), Table 4-3
      // MCDOT manholes follow MDSHA standards; select MDSHA agency for manhole selection
      { id:"mcdot-inlet-typeA",      label:"Type A COS Inlet (MC-501.01)",      category:"inlet", shape:"rectangular", innerDiameter:null, innerWidth:null, innerLength:null },
      { id:"mcdot-inlet-typeB",      label:"Type B COG Inlet (MC-502.01)",      category:"inlet", shape:"rectangular", innerDiameter:null, innerWidth:null, innerLength:null },
      { id:"mcdot-inlet-typeB-rev",  label:"Type B COG Rev (MC-502.02)",        category:"inlet", shape:"rectangular", innerDiameter:null, innerWidth:null, innerLength:null },
      { id:"mcdot-inlet-typeD",      label:"Type D Terminal Inlet (MC-503.01)", category:"inlet", shape:"rectangular", innerDiameter:null, innerWidth:null, innerLength:null },
      { id:"mcdot-inlet-typeE",      label:"Type E Ditch Inlet (MC-504.01)",    category:"inlet", shape:"rectangular", innerDiameter:null, innerWidth:null, innerLength:null },
      { id:"mcdot-inlet-typeE4",     label:"Type E-4 Ditch Inlet (MC-505.01)", category:"inlet", shape:"rectangular", innerDiameter:null, innerWidth:null, innerLength:null },
      { id:"mcdot-inlet-typeJ",      label:"Type J Ditch Inlet (MC-506.01)",    category:"inlet", shape:"rectangular", innerDiameter:null, innerWidth:null, innerLength:null },
      { id:"mcdot-inlet-typeJ-term", label:"Type J Ditch Terminus (MC-506.02)",category:"inlet", shape:"rectangular", innerDiameter:null, innerWidth:null, innerLength:null },
    ],
    mdsha: _mdshaEntries,
    mdot:  _mdshaEntries,  // MDOT SHA uses the same standards as MDSHA
    pgder: [
      { id:"pgder-mh-48",        label:"48-in MH (SD 21.1)",        category:"access_hole", shape:"round",       innerDiameter:4.0, innerWidth:null, innerLength:null },
      { id:"pgder-mh-60",        label:"60-in MH (SD 21.2)",        category:"access_hole", shape:"round",       innerDiameter:5.0, innerWidth:null, innerLength:null },
      { id:"pgder-mh-72",        label:"72-in MH (SD 21.3)",        category:"access_hole", shape:"round",       innerDiameter:6.0, innerWidth:null, innerLength:null },
      { id:"pgder-mh-84",        label:"84-in MH (SD 21.4)",        category:"access_hole", shape:"round",       innerDiameter:7.0, innerWidth:null, innerLength:null },
      { id:"pgder-mh-96",        label:"96-in MH (SD 21.5)",        category:"access_hole", shape:"round",       innerDiameter:8.0, innerWidth:null, innerLength:null },
      { id:"pgder-mhA-48",       label:"Type A MH, 4 ft (SD 20.0)", category:"access_hole", shape:"round",       innerDiameter:4.0, innerWidth:null, innerLength:null },
      { id:"pgder-mhA-60",       label:"Type A MH, 5 ft (SD 20.0)", category:"access_hole", shape:"round",       innerDiameter:5.0, innerWidth:null, innerLength:null },
      { id:"pgder-mhA-72",       label:"Type A MH, 6 ft (SD 20.0)", category:"access_hole", shape:"round",       innerDiameter:6.0, innerWidth:null, innerLength:null },
      { id:"pgder-mhA-84",       label:"Type A MH, 7 ft (SD 20.0)", category:"access_hole", shape:"round",       innerDiameter:7.0, innerWidth:null, innerLength:null },
      { id:"pgder-inlet-yardSD15", label:"Precast Yard Inlet (SD 15.0)", category:"inlet", shape:"square",       innerDiameter:null, innerWidth:4.0, innerLength:4.0 },
      { id:"pgder-inlet-typeE",    label:"Type E Inlet (SD 16.0)",       category:"inlet", shape:"square",       innerDiameter:null, innerWidth:5.0, innerLength:5.0 },
      { id:"pgder-inlet-typeK",    label:"Type K Inlet (SD 17.0)",       category:"inlet", shape:"square",       innerDiameter:null, innerWidth:3.0, innerLength:3.0 },
      { id:"pgder-inlet-typeA",    label:"Type A Drop Inlet (SD 10.0)",  category:"inlet", shape:"rectangular",  innerDiameter:null, innerWidth:null, innerLength:null },
      { id:"pgder-inlet-typeB",    label:"Type B Drop Inlet (SD 11.0)",  category:"inlet", shape:"rectangular",  innerDiameter:null, innerWidth:null, innerLength:null },
      { id:"pgder-inlet-typeCI",   label:"Type CI Inlet (SD 13.0)",      category:"inlet", shape:"rectangular",  innerDiameter:null, innerWidth:null, innerLength:null },
      { id:"pgder-inlet-typeD",    label:"Type D Inlet (SD 14.0)",       category:"inlet", shape:"rectangular",  innerDiameter:null, innerWidth:null, innerLength:null },
    ],
  };

  // MDSHA (SHA Intensity sheet, g-town-p-c.xlsx). Intensities in/hr.
  // Clamp below Tc=5 → use 5-min value; clamp above last breakpoint → use last value.
  const MDSHA_INTENSITY = {
    "2yr":  [[5, 5.016], [10, 4.788], [15, 3.364]],
    "10yr": [[5, 6.684], [10, 5.340], [15, 4.520], [30, 3.260]],
    "25yr": [[5, 7.572], [10, 6.000], [15, 5.080], [30, 3.780]],
  };

  // MoCo (Intensity sheet, g-town-p-c.xlsx). 2YR/5YR/10YR; no 25-yr column.
  const MOCO_INTENSITY = {
    "2yr":  [[5, 5.52], [10, 4.28], [15, 3.54], [20, 3.04], [30, 2.40], [60, 1.52]],
    "5yr":  [[5, 6.39], [10, 5.16], [15, 4.36], [20, 3.78], [30, 3.02], [60, 1.93]],
    "10yr": [[5, 7.07], [10, 5.85], [15, 5.00], [20, 4.37], [30, 3.49], [60, 2.19]],
  };

  // NOAA Atlas 14 PDS intensities (in/hr) for Maryland counties and DC.
  // Source: NOAA PFDS API (https://hdsc.nws.noaa.gov/hdsc/pfds/), PDS series, US customary units.
  // Pull date: 2026-09-09; PG County and Montgomery updated 2026-09-11 (verified against PDF reports).
  // Coordinates: representative location per jurisdiction (listed per entry).
  // Note: Values represent a single representative point; actual values vary within each county.
  // Users needing project-specific intensity should use the Custom county option.
  //
  // Method: Raw quantiles array fetched from NOAA PFDS API for each coordinate.
  //   Array structure: 19 durations × 10 return periods.
  //   Columns (0-indexed): 1-yr(0), 2-yr(1), 5-yr(2), 10-yr(3), 25-yr(4), 50-yr(5), 100-yr(6), 500-yr(8).
  //   Rows used: 5-min(0), 10-min(1), 15-min(2), 30-min(3), 60-min(4).
  //   Conversion: intensity (in/hr) = depth (in) / (duration_min / 60), rounded to 2 decimal places.
  const NOAA_ATLAS14 = {
    "Allegany": {
      lat: 39.6529, lon: -78.7625,
      "1yr": { 5: 3.53, 10: 2.74, 15: 2.24, 30: 1.48, 60: 0.91 },
      "2yr": { 5: 4.19, 10: 3.27, 15: 2.67, 30: 1.78, 60: 1.1 },
      "5yr": { 5: 5.1, 10: 3.97, 15: 3.24, 30: 2.22, 60: 1.39 },
      "10yr": { 5: 5.82, 10: 4.49, 15: 3.68, 30: 2.56, 60: 1.63 },
      "25yr": { 5: 6.79, 10: 5.19, 15: 4.28, 30: 3.02, 60: 1.96 },
      "50yr": { 5: 7.55, 10: 5.72, 15: 4.72, 30: 3.38, 60: 2.22 },
      "100yr": { 5: 8.34, 10: 6.3, 15: 5.2, 30: 3.76, 60: 2.51 },
      "500yr": { 5: 10.4, 10: 7.68, 15: 6.36, 30: 4.72, 60: 3.26 },
    },
    "Anne Arundel": {
      lat: 38.9784, lon: -76.4922,
      "1yr": { 5: 4.19, 10: 3.34, 15: 2.78, 30: 1.91, 60: 1.19 },
      "2yr": { 5: 5, 10: 4, 15: 3.35, 30: 2.32, 60: 1.45 },
      "5yr": { 5: 5.95, 10: 4.77, 15: 4.04, 30: 2.86, 60: 1.83 },
      "10yr": { 5: 6.65, 10: 5.31, 15: 4.48, 30: 3.24, 60: 2.11 },
      "25yr": { 5: 7.51, 10: 5.99, 15: 5.04, 30: 3.74, 60: 2.49 },
      "50yr": { 5: 8.16, 10: 6.48, 15: 5.48, 30: 4.12, 60: 2.8 },
      "100yr": { 5: 8.8, 10: 6.96, 15: 5.88, 30: 4.5, 60: 3.1 },
      "500yr": { 5: 10.14, 10: 8.04, 15: 6.72, 30: 5.36, 60: 3.84 },
    },
    "Baltimore City": {
      lat: 39.2904, lon: -76.6122,
      "1yr": { 5: 4.15, 10: 3.31, 15: 2.76, 30: 1.89, 60: 1.18 },
      "2yr": { 5: 4.97, 10: 3.97, 15: 3.33, 30: 2.3, 60: 1.44 },
      "5yr": { 5: 5.92, 10: 4.73, 15: 3.99, 30: 2.84, 60: 1.82 },
      "10yr": { 5: 6.59, 10: 5.27, 15: 4.44, 30: 3.22, 60: 2.1 },
      "25yr": { 5: 7.45, 10: 5.94, 15: 5, 30: 3.72, 60: 2.47 },
      "50yr": { 5: 8.08, 10: 6.42, 15: 5.44, 30: 4.08, 60: 2.77 },
      "100yr": { 5: 8.7, 10: 6.9, 15: 5.84, 30: 4.46, 60: 3.07 },
      "500yr": { 5: 10.03, 10: 7.92, 15: 6.64, 30: 5.3, 60: 3.8 },
    },
    "Baltimore County": {
      lat: 39.3951, lon: -76.6017,
      "1yr": { 5: 4.2, 10: 3.35, 15: 2.79, 30: 1.92, 60: 1.19 },
      "2yr": { 5: 5.03, 10: 4.03, 15: 3.37, 30: 2.32, 60: 1.46 },
      "5yr": { 5: 5.98, 10: 4.78, 15: 4.04, 30: 2.86, 60: 1.84 },
      "10yr": { 5: 6.65, 10: 5.32, 15: 4.48, 30: 3.24, 60: 2.11 },
      "25yr": { 5: 7.5, 10: 5.98, 15: 5.04, 30: 3.74, 60: 2.49 },
      "50yr": { 5: 8.12, 10: 6.48, 15: 5.44, 30: 4.12, 60: 2.78 },
      "100yr": { 5: 8.72, 10: 6.96, 15: 5.84, 30: 4.48, 60: 3.08 },
      "500yr": { 5: 10.03, 10: 7.92, 15: 6.64, 30: 5.3, 60: 3.8 },
    },
    "Calvert": {
      lat: 38.5401, lon: -76.5858,
      "1yr": { 5: 4.33, 10: 3.46, 15: 2.88, 30: 1.97, 60: 1.23 },
      "2yr": { 5: 5.18, 10: 4.15, 15: 3.48, 30: 2.4, 60: 1.51 },
      "5yr": { 5: 6.17, 10: 4.94, 15: 4.16, 30: 2.96, 60: 1.9 },
      "10yr": { 5: 6.88, 10: 5.5, 15: 4.64, 30: 3.36, 60: 2.19 },
      "25yr": { 5: 7.78, 10: 6.18, 15: 5.24, 30: 3.88, 60: 2.58 },
      "50yr": { 5: 8.45, 10: 6.72, 15: 5.68, 30: 4.28, 60: 2.9 },
      "100yr": { 5: 9.11, 10: 7.26, 15: 6.08, 30: 4.68, 60: 3.22 },
      "500yr": { 5: 10.54, 10: 8.34, 15: 7, 30: 5.56, 60: 3.99 },
    },
    "Caroline": {
      lat: 38.889, lon: -75.8283,
      "1yr": { 5: 4.21, 10: 3.37, 15: 2.8, 30: 1.92, 60: 1.2 },
      "2yr": { 5: 5.02, 10: 4.01, 15: 3.36, 30: 2.32, 60: 1.46 },
      "5yr": { 5: 5.94, 10: 4.75, 15: 4, 30: 2.84, 60: 1.82 },
      "10yr": { 5: 6.65, 10: 5.32, 15: 4.48, 30: 3.24, 60: 2.11 },
      "25yr": { 5: 7.51, 10: 5.99, 15: 5.04, 30: 3.74, 60: 2.49 },
      "50yr": { 5: 8.17, 10: 6.48, 15: 5.48, 30: 4.14, 60: 2.8 },
      "100yr": { 5: 8.81, 10: 7.02, 15: 5.92, 30: 4.52, 60: 3.11 },
      "500yr": { 5: 10.15, 10: 8.04, 15: 6.72, 30: 5.36, 60: 3.84 },
    },
    "Carroll": {
      lat: 39.5757, lon: -76.9958,
      "1yr": { 5: 4, 10: 3.18, 15: 2.65, 30: 1.81, 60: 1.13 },
      "2yr": { 5: 4.76, 10: 3.81, 15: 3.18, 30: 2.2, 60: 1.37 },
      "5yr": { 5: 5.64, 10: 4.51, 15: 3.79, 30: 2.68, 60: 1.72 },
      "10yr": { 5: 6.28, 10: 5.02, 15: 4.2, 30: 3.04, 60: 1.98 },
      "25yr": { 5: 7.12, 10: 5.65, 15: 4.76, 30: 3.52, 60: 2.34 },
      "50yr": { 5: 7.72, 10: 6.12, 15: 5.16, 30: 3.86, 60: 2.61 },
      "100yr": { 5: 8.32, 10: 6.6, 15: 5.52, 30: 4.22, 60: 2.9 },
      "500yr": { 5: 9.64, 10: 7.56, 15: 6.36, 30: 5.04, 60: 3.6 },
    },
    "Cecil": {
      lat: 39.6062, lon: -75.8333,
      "1yr": { 5: 4.15, 10: 3.31, 15: 2.76, 30: 1.89, 60: 1.18 },
      "2yr": { 5: 4.94, 10: 3.95, 15: 3.31, 30: 2.28, 60: 1.44 },
      "5yr": { 5: 5.82, 10: 4.66, 15: 3.93, 30: 2.8, 60: 1.79 },
      "10yr": { 5: 6.44, 10: 5.15, 15: 4.32, 30: 3.14, 60: 2.05 },
      "25yr": { 5: 7.19, 10: 5.73, 15: 4.84, 30: 3.58, 60: 2.39 },
      "50yr": { 5: 7.72, 10: 6.12, 15: 5.2, 30: 3.9, 60: 2.64 },
      "100yr": { 5: 8.23, 10: 6.54, 15: 5.52, 30: 4.22, 60: 2.91 },
      "500yr": { 5: 9.23, 10: 7.32, 15: 6.12, 30: 4.88, 60: 3.49 },
    },
    "Charles": {
      lat: 38.5287, lon: -76.975,
      "1yr": { 5: 4.36, 10: 3.48, 15: 2.9, 30: 1.99, 60: 1.24 },
      "2yr": { 5: 5.23, 10: 4.19, 15: 3.51, 30: 2.42, 60: 1.52 },
      "5yr": { 5: 6.22, 10: 4.97, 15: 4.2, 30: 2.98, 60: 1.91 },
      "10yr": { 5: 6.94, 10: 5.54, 15: 4.68, 30: 3.38, 60: 2.21 },
      "25yr": { 5: 7.85, 10: 6.24, 15: 5.28, 30: 3.92, 60: 2.61 },
      "50yr": { 5: 8.53, 10: 6.78, 15: 5.72, 30: 4.32, 60: 2.93 },
      "100yr": { 5: 9.22, 10: 7.32, 15: 6.16, 30: 4.72, 60: 3.25 },
      "500yr": { 5: 10.73, 10: 8.46, 15: 7.12, 30: 5.66, 60: 4.06 },
    },
    "Dorchester": {
      lat: 38.5632, lon: -76.0788,
      "1yr": { 5: 4.3, 10: 3.43, 15: 2.86, 30: 1.96, 60: 1.22 },
      "2yr": { 5: 5.14, 10: 4.11, 15: 3.44, 30: 2.38, 60: 1.49 },
      "5yr": { 5: 6.13, 10: 4.91, 15: 4.12, 30: 2.94, 60: 1.88 },
      "10yr": { 5: 6.84, 10: 5.47, 15: 4.6, 30: 3.34, 60: 2.17 },
      "25yr": { 5: 7.74, 10: 6.18, 15: 5.2, 30: 3.86, 60: 2.57 },
      "50yr": { 5: 8.41, 10: 6.72, 15: 5.64, 30: 4.26, 60: 2.88 },
      "100yr": { 5: 9.08, 10: 7.2, 15: 6.08, 30: 4.66, 60: 3.21 },
      "500yr": { 5: 10.51, 10: 8.34, 15: 6.96, 30: 5.56, 60: 3.98 },
    },
    "Frederick": {
      lat: 39.4143, lon: -77.4105,
      "1yr": { 5: 4.07, 10: 3.22, 15: 2.68, 30: 1.81, 60: 1.12 },
      "2yr": { 5: 4.87, 10: 3.87, 15: 3.22, 30: 2.2, 60: 1.37 },
      "5yr": { 5: 5.82, 10: 4.61, 15: 3.86, 30: 2.72, 60: 1.73 },
      "10yr": { 5: 6.52, 10: 5.17, 15: 4.32, 30: 3.08, 60: 2 },
      "25yr": { 5: 7.46, 10: 5.87, 15: 4.92, 30: 3.6, 60: 2.38 },
      "50yr": { 5: 8.16, 10: 6.42, 15: 5.36, 30: 3.98, 60: 2.68 },
      "100yr": { 5: 8.92, 10: 6.96, 15: 5.84, 30: 4.38, 60: 3 },
      "500yr": { 5: 10.66, 10: 8.22, 15: 6.88, 30: 5.36, 60: 3.81 },
    },
    "Garrett": {
      lat: 39.4062, lon: -79.4067,
      "1yr": { 5: 3.68, 10: 2.86, 15: 2.34, 30: 1.55, 60: 0.95 },
      "2yr": { 5: 3.95, 10: 3.08, 15: 2.51, 30: 1.68, 60: 1.03 },
      "5yr": { 5: 4.37, 10: 3.4, 15: 2.78, 30: 1.9, 60: 1.2 },
      "10yr": { 5: 5.33, 10: 4.12, 15: 3.38, 30: 2.34, 60: 1.49 },
      "25yr": { 5: 6.16, 10: 4.7, 15: 3.88, 30: 2.74, 60: 1.77 },
      "50yr": { 5: 7.09, 10: 5.38, 15: 4.44, 30: 3.18, 60: 2.09 },
      "100yr": { 5: 7.85, 10: 5.91, 15: 4.88, 30: 3.54, 60: 2.36 },
      "500yr": { 5: 9.68, 10: 7.14, 15: 5.92, 30: 4.38, 60: 3.03 },
    },
    "Harford": {
      lat: 39.5351, lon: -76.3483,
      "1yr": { 5: 4.16, 10: 3.33, 15: 2.78, 30: 1.9, 60: 1.19 },
      "2yr": { 5: 4.99, 10: 3.99, 15: 3.34, 30: 2.32, 60: 1.45 },
      "5yr": { 5: 5.9, 10: 4.73, 15: 3.99, 30: 2.84, 60: 1.82 },
      "10yr": { 5: 6.56, 10: 5.25, 15: 4.44, 30: 3.2, 60: 2.09 },
      "25yr": { 5: 7.39, 10: 5.89, 15: 4.96, 30: 3.68, 60: 2.45 },
      "50yr": { 5: 7.98, 10: 6.36, 15: 5.36, 30: 4.04, 60: 2.74 },
      "100yr": { 5: 8.57, 10: 6.78, 15: 5.72, 30: 4.4, 60: 3.02 },
      "500yr": { 5: 9.79, 10: 7.74, 15: 6.48, 30: 5.16, 60: 3.71 },
    },
    "Howard": {
      lat: 39.2673, lon: -76.7983,
      "1yr": { 5: 4.13, 10: 3.29, 15: 2.75, 30: 1.88, 60: 1.17 },
      "2yr": { 5: 4.94, 10: 3.95, 15: 3.31, 30: 2.28, 60: 1.43 },
      "5yr": { 5: 5.87, 10: 4.7, 15: 3.96, 30: 2.82, 60: 1.8 },
      "10yr": { 5: 6.54, 10: 5.23, 15: 4.4, 30: 3.2, 60: 2.08 },
      "25yr": { 5: 7.39, 10: 5.89, 15: 4.96, 30: 3.68, 60: 2.46 },
      "50yr": { 5: 8.02, 10: 6.36, 15: 5.4, 30: 4.06, 60: 2.75 },
      "100yr": { 5: 8.64, 10: 6.84, 15: 5.8, 30: 4.44, 60: 3.05 },
      "500yr": { 5: 9.97, 10: 7.86, 15: 6.6, 30: 5.26, 60: 3.78 },
    },
    "Kent": {
      lat: 39.209, lon: -76.065,
      "1yr": { 5: 4.19, 10: 3.34, 15: 2.79, 30: 1.91, 60: 1.19 },
      "2yr": { 5: 5, 10: 4, 15: 3.36, 30: 2.32, 60: 1.45 },
      "5yr": { 5: 5.95, 10: 4.76, 15: 4, 30: 2.86, 60: 1.83 },
      "10yr": { 5: 6.61, 10: 5.29, 15: 4.48, 30: 3.24, 60: 2.1 },
      "25yr": { 5: 7.46, 10: 5.95, 15: 5.04, 30: 3.72, 60: 2.48 },
      "50yr": { 5: 8.08, 10: 6.42, 15: 5.44, 30: 4.08, 60: 2.77 },
      "100yr": { 5: 8.69, 10: 6.9, 15: 5.8, 30: 4.46, 60: 3.07 },
      "500yr": { 5: 9.96, 10: 7.86, 15: 6.6, 30: 5.26, 60: 3.77 },
    },
    "Montgomery": {
      lat: 39.0431, lon: -77.0532,
      // verified against NOAA14 PDF 2026-09-11
      "1yr": { 5: 4.16, 10: 3.33, 15: 2.78, 30: 1.9, 60: 1.19 },
      "2yr": { 5: 4.99, 10: 3.99, 15: 3.34, 30: 2.31, 60: 1.45 },
      "5yr": { 5: 5.94, 10: 4.76, 15: 4.01, 30: 2.85, 60: 1.83 },
      "10yr": { 5: 6.64, 10: 5.31, 15: 4.48, 30: 3.24, 60: 2.11 },
      "25yr": { 5: 7.51, 10: 5.99, 15: 5.06, 30: 3.75, 60: 2.5 },
      "50yr": { 5: 8.17, 10: 6.51, 15: 5.49, 30: 4.14, 60: 2.8 },
      "100yr": { 5: 8.82, 10: 7.01, 15: 5.91, 30: 4.52, 60: 3.12 },
      "500yr": { 5: 10.2, 10: 8.11, 15: 6.8, 30: 5.41, 60: 3.88 },
    },
    "Prince George's": {
      lat: 38.9428, lon: -76.9329,
      // verified against NOAA14 PDF 2026-09-11
      "1yr": { 5: 4.2, 10: 3.35, 15: 2.79, 30: 1.91, 60: 1.19 },
      "2yr": { 5: 5.02, 10: 4.01, 15: 3.36, 30: 2.32, 60: 1.46 },
      "5yr": { 5: 5.98, 10: 4.79, 15: 4.04, 30: 2.87, 60: 1.84 },
      "10yr": { 5: 6.68, 10: 5.34, 15: 4.5, 30: 3.26, 60: 2.12 },
      "25yr": { 5: 7.56, 10: 6.02, 15: 5.09, 30: 3.77, 60: 2.51 },
      "50yr": { 5: 8.22, 10: 6.55, 15: 5.52, 30: 4.16, 60: 2.82 },
      "100yr": { 5: 8.87, 10: 7.04, 15: 5.94, 30: 4.54, 60: 3.13 },
      "500yr": { 5: 10.3, 10: 8.12, 15: 6.82, 30: 5.42, 60: 3.89 },
    },
    "Queen Anne's": {
      lat: 39.039, lon: -76.0688,
      "1yr": { 5: 4.19, 10: 3.34, 15: 2.78, 30: 1.91, 60: 1.19 },
      "2yr": { 5: 4.99, 10: 4, 15: 3.35, 30: 2.32, 60: 1.45 },
      "5yr": { 5: 5.95, 10: 4.76, 15: 4, 30: 2.86, 60: 1.83 },
      "10yr": { 5: 6.62, 10: 5.3, 15: 4.48, 30: 3.24, 60: 2.11 },
      "25yr": { 5: 7.49, 10: 5.96, 15: 5.04, 30: 3.74, 60: 2.48 },
      "50yr": { 5: 8.11, 10: 6.48, 15: 5.44, 30: 4.1, 60: 2.78 },
      "100yr": { 5: 8.74, 10: 6.96, 15: 5.84, 30: 4.48, 60: 3.08 },
      "500yr": { 5: 10.04, 10: 7.92, 15: 6.68, 30: 5.3, 60: 3.81 },
    },
    "Saint Mary's": {
      lat: 38.2918, lon: -76.6358,
      "1yr": { 5: 4.37, 10: 3.49, 15: 2.91, 30: 1.99, 60: 1.24 },
      "2yr": { 5: 5.23, 10: 4.19, 15: 3.51, 30: 2.42, 60: 1.52 },
      "5yr": { 5: 6.23, 10: 4.99, 15: 4.2, 30: 2.98, 60: 1.91 },
      "10yr": { 5: 6.95, 10: 5.56, 15: 4.68, 30: 3.4, 60: 2.21 },
      "25yr": { 5: 7.86, 10: 6.24, 15: 5.28, 30: 3.92, 60: 2.61 },
      "50yr": { 5: 8.54, 10: 6.78, 15: 5.76, 30: 4.32, 60: 2.93 },
      "100yr": { 5: 9.23, 10: 7.32, 15: 6.16, 30: 4.72, 60: 3.26 },
      "500yr": { 5: 10.67, 10: 8.46, 15: 7.08, 30: 5.64, 60: 4.04 },
    },
    "Somerset": {
      lat: 38.1979, lon: -75.6927,
      "1yr": { 5: 4.33, 10: 3.46, 15: 2.88, 30: 1.98, 60: 1.23 },
      "2yr": { 5: 5.15, 10: 4.12, 15: 3.45, 30: 2.38, 60: 1.5 },
      "5yr": { 5: 6.04, 10: 4.83, 15: 4.08, 30: 2.9, 60: 1.86 },
      "10yr": { 5: 6.82, 10: 5.45, 15: 4.6, 30: 3.32, 60: 2.17 },
      "25yr": { 5: 7.72, 10: 6.12, 15: 5.2, 30: 3.84, 60: 2.56 },
      "50yr": { 5: 8.44, 10: 6.72, 15: 5.68, 30: 4.28, 60: 2.89 },
      "100yr": { 5: 9.11, 10: 7.26, 15: 6.08, 30: 4.68, 60: 3.22 },
      "500yr": { 5: 10.55, 10: 8.34, 15: 7, 30: 5.56, 60: 4 },
    },
    "Talbot": {
      lat: 38.7743, lon: -76.0763,
      "1yr": { 5: 4.25, 10: 3.39, 15: 2.82, 30: 1.94, 60: 1.21 },
      "2yr": { 5: 5.08, 10: 4.06, 15: 3.4, 30: 2.36, 60: 1.47 },
      "5yr": { 5: 6.05, 10: 4.84, 15: 4.08, 30: 2.9, 60: 1.86 },
      "10yr": { 5: 6.74, 10: 5.39, 15: 4.56, 30: 3.3, 60: 2.14 },
      "25yr": { 5: 7.63, 10: 6.06, 15: 5.12, 30: 3.8, 60: 2.54 },
      "50yr": { 5: 8.29, 10: 6.6, 15: 5.56, 30: 4.2, 60: 2.84 },
      "100yr": { 5: 8.94, 10: 7.08, 15: 6, 30: 4.58, 60: 3.16 },
      "500yr": { 5: 10.33, 10: 8.16, 15: 6.84, 30: 5.46, 60: 3.91 },
    },
    "Washington": {
      lat: 39.6418, lon: -77.7199,
      "1yr": { 5: 3.98, 10: 3.11, 15: 2.55, 30: 1.69, 60: 1.04 },
      "2yr": { 5: 4.76, 10: 3.73, 15: 3.05, 30: 2.04, 60: 1.26 },
      "5yr": { 5: 5.77, 10: 4.49, 15: 3.7, 30: 2.54, 60: 1.6 },
      "10yr": { 5: 6.56, 10: 5.08, 15: 4.2, 30: 2.92, 60: 1.86 },
      "25yr": { 5: 7.63, 10: 5.86, 15: 4.84, 30: 3.44, 60: 2.23 },
      "50yr": { 5: 8.47, 10: 6.48, 15: 5.36, 30: 3.84, 60: 2.54 },
      "100yr": { 5: 9.35, 10: 7.08, 15: 5.88, 30: 4.26, 60: 2.86 },
      "500yr": { 5: 11.63, 10: 8.58, 15: 7.16, 30: 5.34, 60: 3.71 },
    },
    "Wicomico": {
      lat: 38.3607, lon: -75.5994,
      "1yr": { 5: 4.3, 10: 3.43, 15: 2.86, 30: 1.96, 60: 1.22 },
      "2yr": { 5: 5.11, 10: 4.09, 15: 3.43, 30: 2.36, 60: 1.48 },
      "5yr": { 5: 5.99, 10: 4.8, 15: 4.04, 30: 2.88, 60: 1.84 },
      "10yr": { 5: 6.77, 10: 5.42, 15: 4.56, 30: 3.3, 60: 2.15 },
      "25yr": { 5: 7.67, 10: 6.12, 15: 5.16, 30: 3.82, 60: 2.54 },
      "50yr": { 5: 8.38, 10: 6.66, 15: 5.64, 30: 4.24, 60: 2.87 },
      "100yr": { 5: 9.05, 10: 7.2, 15: 6.08, 30: 4.64, 60: 3.2 },
      "500yr": { 5: 10.48, 10: 8.28, 15: 6.96, 30: 5.52, 60: 3.97 },
    },
    "Worcester": {
      lat: 38.1771, lon: -75.3927,
      "1yr": { 5: 4.38, 10: 3.5, 15: 2.91, 30: 2, 60: 1.24 },
      "2yr": { 5: 5.21, 10: 4.16, 15: 3.49, 30: 2.4, 60: 1.51 },
      "5yr": { 5: 6.08, 10: 4.87, 15: 4.12, 30: 2.92, 60: 1.87 },
      "10yr": { 5: 6.88, 10: 5.5, 15: 4.64, 30: 3.36, 60: 2.19 },
      "25yr": { 5: 7.78, 10: 6.18, 15: 5.24, 30: 3.88, 60: 2.58 },
      "50yr": { 5: 8.51, 10: 6.78, 15: 5.72, 30: 4.3, 60: 2.92 },
      "100yr": { 5: 9.2, 10: 7.32, 15: 6.16, 30: 4.72, 60: 3.25 },
      "500yr": { 5: 10.66, 10: 8.4, 15: 7.08, 30: 5.62, 60: 4.04 },
    },
    "DC": {
      lat: 38.9072, lon: -77.0369,
      "1yr": { 5: 4.25, 10: 3.4, 15: 2.83, 30: 1.94, 60: 1.21 },
      "2yr": { 5: 5.1, 10: 4.07, 15: 3.42, 30: 2.36, 60: 1.48 },
      "5yr": { 5: 6.06, 10: 4.85, 15: 4.08, 30: 2.9, 60: 1.86 },
      "10yr": { 5: 6.77, 10: 5.41, 15: 4.56, 30: 3.3, 60: 2.15 },
      "25yr": { 5: 7.67, 10: 6.12, 15: 5.16, 30: 3.82, 60: 2.55 },
      "50yr": { 5: 8.34, 10: 6.66, 15: 5.6, 30: 4.22, 60: 2.86 },
      "100yr": { 5: 9, 10: 7.14, 15: 6, 30: 4.62, 60: 3.18 },
      "500yr": { 5: 10.44, 10: 8.28, 15: 6.92, 30: 5.52, 60: 3.96 },
    },
  };

  // Which Kb column a structure type reads from. Outfall has no structure loss.
  const KB_COLUMN_FOR_TYPE = { inlet:"inlet", manhole:"manhole", bend:"bend", junction:"bend", splitter:"manhole", outfall:null };

  const TR55_SHALLOW_CP = {
    paved: {cp:20.328, label:"Paved"},
    unpaved: {cp:16.1345, label:"Unpaved / grassed waterway (urban)"},
    bare: {cp:9.965, label:"Nearly bare and untilled"},
    cultivated: {cp:8.762, label:"Cultivated, straight row crops"},
    prairie: {cp:6.962, label:"Prairie, short-grass"},
    minTillage: {cp:5.032, label:"Minimum tillage cultivation / woodlands"},
    forest: {cp:2.516, label:"Forest, heavy ground litter"},
  };

  // TR-55 Table 3-1 - Roughness coefficients (Manning's n) for sheet flow.
  const TR55_SHEET_N = {
    smooth: {n:0.011, label:"Smooth surfaces (concrete, asphalt, gravel, bare soil)"},
    fallow: {n:0.05, label:"Fallow (no residue)"},
    cultivatedLow: {n:0.06, label:"Cultivated soil, residue cover \u226420%"},
    cultivatedHigh: {n:0.17, label:"Cultivated soil, residue cover >20%"},
    shortGrass: {n:0.15, label:"Short grass prairie"},
    denseGrass: {n:0.24, label:"Dense grasses"},
    bermuda: {n:0.41, label:"Bermuda grass"},
    range: {n:0.13, label:"Range (natural)"},
    woodsLight: {n:0.40, label:"Woods, light underbrush"},
    woodsDense: {n:0.80, label:"Woods, dense underbrush"},
  };

  // Typical open-channel Manning's n - standard reference values (e.g. Chow),
  // offered as editable starting points, not a substitute for site-specific
  // judgment - verify against your project's actual channel condition.
  const TR55_CHANNEL_N = {
    smoothPipe: {n:0.011, label:"Smooth pipe (PVC)"},
    concreteSmooth: {n:0.013, label:"Concrete, trowel finish / RCP"},
    corrugatedMetal: {n:0.024, label:"Corrugated metal pipe"},
    concreteRough: {n:0.017, label:"Concrete, unfinished"},
    earthClean: {n:0.022, label:"Earth channel, clean, straight"},
    riprap: {n:0.035, label:"Riprap lined"},
    earthGrass: {n:0.035, label:"Earth channel, grassed"},
    naturalClean: {n:0.030, label:"Natural stream, clean, straight"},
    naturalWeedy: {n:0.050, label:"Natural stream, weedy, winding"},
  };

  const TR55_SEGMENT_TYPES = [["sheet","Sheet flow"],["shallow","Shallow concentrated flow"],["channel","Channel / pipe flow"]];

  /* ---- Spec 8a: dependencies of the moved engine block that the plan did not
     list. TABLE46 feeds ellipticalLookup/interpKb, nextId feeds tr55DefaultSegment,
     availableStorms feeds calcDrainageRow. All three are pure computation and all
     three are destructured back into the calculator, which also uses them. ---- */

  // Table 4-6 - Elliptical and Circular Pipe (equivalent area)
  const TABLE46 = [
    {cdia:15,  carea:1.23,  espan:null,erise:null,earea:null},
    {cdia:18,  carea:1.77,  espan:23, erise:14, earea:1.8},
    {cdia:21,  carea:2.41,  espan:null,erise:null,earea:null},
    {cdia:24,  carea:3.14,  espan:30, erise:19, earea:4.1},
    {cdia:27,  carea:3.98,  espan:34, erise:22, earea:5.1},
    {cdia:30,  carea:4.91,  espan:38, erise:24, earea:6.3},
    {cdia:33,  carea:5.94,  espan:42, erise:27, earea:7.4},
    {cdia:36,  carea:7.07,  espan:45, erise:29, earea:8.8},
    {cdia:42,  carea:9.62,  espan:53, erise:34, earea:10.2},
    {cdia:48,  carea:12.57, espan:60, erise:38, earea:12.9},
    {cdia:54,  carea:15.9,  espan:68, erise:43, earea:16.6},
    {cdia:60,  carea:19.63, espan:76, erise:48, earea:20.5},
    {cdia:66,  carea:23.76, espan:83, erise:53, earea:24.8},
    {cdia:72,  carea:28.27, espan:91, erise:58, earea:29.5},
    {cdia:78,  carea:33.18, espan:98, erise:63, earea:34.6},
    {cdia:84,  carea:38.48, espan:106,erise:68, earea:40.1},
    {cdia:90,  carea:44.18, espan:113,erise:72, earea:46.1},
    {cdia:96,  carea:50.27, espan:121,erise:77, earea:52.4},
    {cdia:102, carea:56.75, espan:128,erise:82, earea:59.2},
    {cdia:108, carea:63.62, espan:136,erise:87, earea:66.4},
    {cdia:114, carea:70.88, espan:143,erise:92, earea:74},
    {cdia:120, carea:78.54, espan:151,erise:97, earea:82},
    {cdia:132, carea:95.03, espan:166,erise:106,earea:99.2},
    {cdia:144, carea:113.10,espan:180,erise:116,earea:118.6},
  ];

  let uid = 1;
  const nextId = () => "r" + (uid++);

  function availableStorms(src) {
    if (src === "moco")  return ["2yr","5yr","10yr"];
    if (src === "mdsha") return ["2yr","10yr","25yr"];
    // noaa — full Atlas 14 return periods
    return ["1yr","2yr","5yr","10yr","25yr","50yr","100yr","500yr"];
  }

  /* ---- MOVED ENGINE CODE GOES HERE (Tasks 3-5) ---- */

  /* ---------------------------------------------------------------------
     Geometry / Manning's helpers
  --------------------------------------------------------------------- */
  function circularAreaSf(diamIn){
    const d = diamIn/12;
    return Math.PI/4*d*d;
  }

  function ellipticalLookup(spanIn, riseIn){
    let best=null, bestDiff=Infinity;
    for(const row of TABLE46){
      if(row.espan==null) continue;
      const diff = Math.abs(row.espan-spanIn) + Math.abs(row.erise-riseIn);
      if(diff<bestDiff){ bestDiff=diff; best=row; }
    }
    return best;
  }

  function pipeGeometry(row){
    if(!row) return null;
    if(row.shape==="circular"){
      const d = parseFloat(row.size);
      if(!isFinite(d) || d<=0) return null;
      return {
        areaSf: circularAreaSf(d),
        equivDiamIn: d,
        hydraulicRadiusFt: (d/12) / 4,
      };
    } else if(row.shape==="rectangular"){
      // Spec 7b Task 6: rectangular branch. size is "<W>x<H>" in inches.
      // Area and hydraulic radius use true closed-conduit geometry; the
      // equivDiamIn field matches the xlsx BK formula (2BH/(B+H)) for
      // callers that need a single diameter-like scalar for display.
      // Dimension defaulting (2026-11-30): if only one of {w,h} is
      // finite, copy it to the other. Mirrors template BM/BN behavior.
      const parts = String(row.size||"").toLowerCase().split(/x/);
      let w = parseFloat(parts[0]), h = parseFloat(parts[1]);
      // Second dimension may come from the separate Rise/Height field
      // (row.width) when size holds a single number.
      if(!isFinite(h)) h = parseFloat(row.width);
      if(!isFinite(w) && isFinite(h)) w = h;
      if(!isFinite(h) && isFinite(w)) h = w;
      if(!isFinite(w) || !isFinite(h) || w<=0 || h<=0) return null;
      const areaSf = (w*h)/144;
      const perimeterFt = 2*(w+h)/12;
      return {
        areaSf,
        equivDiamIn: 2*w*h/(w+h),
        hydraulicRadiusFt: areaSf / perimeterFt,
      };
    } else {
      // elliptical (default; also covers blank/unknown shape for backwards
      // compatibility with legacy rows that only recorded span/rise).
      // Dimension defaulting (2026-11-30): if only one axis is finite,
      // copy it to the other. Equal-axis degenerates to a circle below.
      const parts = String(row.size||"").toLowerCase().split(/x/);
      let span = parseFloat(parts[0]), rise = parseFloat(parts[1]);
      // Second dimension may come from the separate Rise/Height field
      // (row.width) when size holds a single number.
      if(!isFinite(rise)) rise = parseFloat(row.width);
      if(!isFinite(span) && isFinite(rise)) span = rise;
      if(!isFinite(rise) && isFinite(span)) rise = span;
      if(!isFinite(span) || !isFinite(rise) || span<=0 || rise<=0) return null;
      // An ellipse with equal axes IS a circle. ellipticalLookup only
      // covers HDS-5 Chart 24 non-circular sizes, so the explicit
      // circular-fallback is required for this degenerate case.
      if(span === rise){
        return {
          areaSf: circularAreaSf(span),
          equivDiamIn: span,
          hydraulicRadiusFt: (span/12) / 4,
        };
      }
      const look = ellipticalLookup(span, rise);
      if(!look) return null;
      return {
        areaSf: look.earea,
        equivDiamIn: look.cdia,
        // Elliptical keeps the circular-equivalent R so the engine's
        // characterization baseline is preserved. partial_flow_tables.py
        // is the source of truth if a reviewer wants true elliptical R.
        hydraulicRadiusFt: (look.cdia/12) / 4,
      };
    }
  }

  function manningFullFlow(n, areaSf, equivDiamIn, slope, hydraulicRadiusFt){
    // Backward compat: callers that pre-date Spec 7b pass four args and
    // get the circle-only R = D/4 identity. New callers (rectangular,
    // and any future shape that carries true geometry) pass an explicit R.
    const R = (hydraulicRadiusFt != null)
      ? hydraulicRadiusFt
      : (equivDiamIn/12)/4;
    const V = (1.486/n) * Math.pow(R, 2/3) * Math.sqrt(Math.max(slope,0));
    const Qfull = V*areaSf;
    return {R, V, Qfull};
  }

  function pipeEffectiveN(row) {
    if (row.material) {
      const mat = state.pipeMaterials.find(m => m.id === row.material);
      if (mat) return parseFloat(mat.n) || 0;
    }
    return parseFloat(row.n) || 0;
  }

  // Spec 7c: exact circular partial-flow geometry at a given depth ratio.
  // theta = 2*acos(1 - 2y/d) is the wetted central angle. Area, wetted
  // perimeter, hydraulic radius, and the Manning parameter A*R^(2/3)/d^(8/3)
  // are returned in one object so the formatter can print the substituted
  // arithmetic without re-deriving anything.
  function partialFlowCircular(yOverD, diamFt){
    if(!(yOverD > 0)) return { yOverD: 0, yFt: 0, areaSf: 0, P: 0, R: 0, param: 0 };
    const yr = Math.min(yOverD, 1);
    const theta = 2 * Math.acos(1 - 2 * yr);
    const areaSf = diamFt * diamFt * (theta - Math.sin(theta)) / 8;
    const P = diamFt * theta / 2;
    const R = P > 0 ? areaSf / P : 0;
    return {
      yOverD: yr, yFt: yr * diamFt, areaSf, P, R,
      param: areaSf * Math.pow(R, 2 / 3) / Math.pow(diamFt, 8 / 3),
    };
  }

  // AR^(2/3) for a circle peaks near y/d = 0.938 and decreases above it,
  // so the open-channel relation is non-monotonic there. The solver
  // brackets below this and reports surcharge for anything requiring more
  // conveyance than open-channel flow can provide.
  const PARTIAL_FLOW_YR_MAX = 0.938;

  // Spec 7c: given Q, n, S, and circular diameter in feet, solve for y/d
  // by bisection on the dimensionless Manning parameter. Returns
  // {solved, surcharged, yOverD, yFt, areaSf, R, V, vh, param, iterations}.
  // null (not 0) means "could not be determined" — missing input.
  function solvePartialFlow(args){
    const Q = Number(args.Q), n = Number(args.n);
    const S = Number(args.S), diamFt = Number(args.diamFt);
    const fail = {
      solved: false, surcharged: false, yOverD: null, yFt: null,
      areaSf: null, R: null, V: null, vh: null, param: null, iterations: 0,
    };
    if(![Q, n, S, diamFt].every(Number.isFinite)) return fail;
    if(n <= 0 || S <= 0 || diamFt <= 0 || Q < 0) return fail;

    if(Q === 0){
      return { solved: true, surcharged: false, yOverD: 0, yFt: 0,
               areaSf: 0, R: 0, V: 0, vh: 0, param: 0, iterations: 0 };
    }

    const param = (Q * n) / (1.486 * Math.sqrt(S) * Math.pow(diamFt, 8 / 3));
    const cap = partialFlowCircular(PARTIAL_FLOW_YR_MAX, diamFt).param;
    if(param > cap){
      return Object.assign({}, fail, { solved: true, surcharged: true, param });
    }

    let lo = 1e-9, hi = PARTIAL_FLOW_YR_MAX, i = 0;
    for(; i < 80; i++){
      const mid = (lo + hi) / 2;
      if(partialFlowCircular(mid, diamFt).param < param) lo = mid; else hi = mid;
      if(hi - lo < 1e-12) break;
    }
    const geo = partialFlowCircular((lo + hi) / 2, diamFt);
    const V = geo.areaSf > 0 ? Q / geo.areaSf : 0;
    return {
      solved: true, surcharged: false,
      yOverD: geo.yOverD, yFt: geo.yFt, areaSf: geo.areaSf, R: geo.R,
      V, vh: V * V / (2 * G), param, iterations: i,
    };
  }

  // Spec 7c: label the partial-flow method used so a reviewer can tell
  // circular (exact) from non-circular (equivalent-D approximation).
  // After Spec 7b, a Config toggle selects the method; before it,
  // equivalent-D is the only non-circular path.
  function partialFlowMethodLabel(shape, configMethod){
    if(shape === "circular") return "circular closed form (exact)";
    if(configMethod === "per-shape-lookup") return "per-shape lookup (HDS-5)";
    return "equivalent-D (circular closed form)";
  }

  // Spec 7c: structured step formatter. Returns data (not HTML) so each
  // surface (HTML print sheet, visualizer panel, xlsx cell) renders it
  // in its own idiom. hglNote is unconditional so a reviewer can never
  // conclude the HGL was computed at partial depth — the full-area Vout
  // is what the HGL walk actually consumed.
  function partialFlowSteps(args){
    const f = (v, d) => (Number.isFinite(v) ? v.toFixed(d) : "—");
    const Q = Number(args.Q), n = Number(args.n), S = Number(args.S);
    const d0 = Number(args.diamFt), Afull = Number(args.areaFullSf);
    const method = partialFlowMethodLabel(args.shape, args.configMethod);
    const vFullArea = Number.isFinite(Q) && Afull > 0 ? Q / Afull : null;
    const hglNote = "The HGL/EGL walk consumes Vout = Q / full pipe area = "
      + f(vFullArea, 2) + " fps, not the partial-depth velocity below.";

    const sol = solvePartialFlow({ Q, n, S, diamFt: d0 });
    const base = { label: args.label, method, vFullArea, hglNote,
                   solved: sol.solved, surcharged: sol.surcharged, steps: [], note: "" };

    if(!sol.solved){
      const missing = [];
      if(!Number.isFinite(Q)) missing.push("Q");
      if(!(n > 0)) missing.push("n");
      if(!(S > 0)) missing.push("slope");
      if(!(d0 > 0)) missing.push("diameter");
      base.note = "Partial-flow depth not determined — missing or non-positive: "
        + missing.join(", ") + ".";
      return base;
    }

    base.steps.push({
      label: "Given",
      expr: "Q, n, S, d₀",
      substituted: "Q = " + f(Q, 2) + " cfs, n = " + f(n, 3)
        + ", S = " + f(S, 4) + " ft/ft, d₀ = " + f(d0, 3) + " ft",
      result: "", units: "",
    });
    base.steps.push({
      label: "Dimensionless parameter",
      expr: "A·R^(2/3) / d₀^(8/3) = Q·n / (1.486·√S·d₀^(8/3))",
      substituted: "(" + f(Q, 2) + " × " + f(n, 3) + ") / (1.486 × "
        + f(Math.sqrt(S), 4) + " × " + f(Math.pow(d0, 8 / 3), 3) + ")",
      result: f(sol.param, 4), units: "",
    });

    if(sol.surcharged){
      base.note = "Parameter exceeds the open-channel maximum at y/d₀ ≈ "
        + PARTIAL_FLOW_YR_MAX + " — the reach is surcharged and has no "
        + "open-channel depth. Pressure flow governs.";
      return base;
    }

    base.steps.push({
      label: "Solve for y/d₀",
      expr: "invert A·R^(2/3)/d₀^(8/3) with θ = 2·acos(1 − 2y/d₀)",
      substituted: "bisection, " + sol.iterations + " iterations",
      result: f(sol.yOverD, 4), units: "",
    });
    base.steps.push({
      label: "Depth",
      expr: "y = (y/d₀) × d₀",
      substituted: f(sol.yOverD, 4) + " × " + f(d0, 3),
      result: f(sol.yFt, 3), units: "ft",
    });
    base.steps.push({
      label: "Flow area at depth",
      expr: "A = d₀²(θ − sin θ)/8",
      substituted: "exact circular segment at y/d₀ = " + f(sol.yOverD, 4),
      result: f(sol.areaSf, 3), units: "sf",
    });
    base.steps.push({
      label: "Velocity at depth",
      expr: "V = Q / A",
      substituted: f(Q, 2) + " / " + f(sol.areaSf, 3),
      result: f(sol.V, 2), units: "fps",
    });
    base.steps.push({
      label: "Velocity head at depth",
      expr: "hᵥ = V² / 2g",
      substituted: f(sol.V, 2) + "² / " + (2 * G).toFixed(1),
      result: f(sol.vh, 3), units: "ft",
    });
    return base;
  }

  function frictionSlope(Q, n, areaSf, R){
    if(areaSf<=0 || R<=0) return 0;
    const denom = 1.486*areaSf*Math.pow(R,2/3);
    if(denom<=0) return 0;
    return Math.pow((Q*n)/denom, 2);
  }

  function interpKb(columnKey, angleDeg){
    if(!columnKey) return 0;
    const rows = [...state.kb].filter(r=>isFinite(parseFloat(r.angle))).map(r=>({angle:parseFloat(r.angle), inlet:parseFloat(r.inlet)||0, manhole:parseFloat(r.manhole)||0, bend:parseFloat(r.bend)||0})).sort((a,b)=>a.angle-b.angle);
    if(rows.length===0) return 0;
    if(angleDeg<=rows[0].angle) return rows[0][columnKey];
    if(angleDeg>=rows[rows.length-1].angle) return rows[rows.length-1][columnKey];
    for(let i=0;i<rows.length-1;i++){
      const a=rows[i], b=rows[i+1];
      if(angleDeg>=a.angle && angleDeg<=b.angle){
        if(b.angle===a.angle) return a[columnKey];
        const t=(angleDeg-a.angle)/(b.angle-a.angle);
        return a[columnKey] + t*(b[columnKey]-a[columnKey]);
      }
    }
    return rows[rows.length-1][columnKey];
  }

  function kAhFromAngle(structureCategory, deflectionDeg) {
    const d = isFinite(parseFloat(deflectionDeg)) ? parseFloat(deflectionDeg) : 0;
    const theta = 180 - d;  // interior angle; 180 = straight through
    if (structureCategory === "inlet") {
      // HEC-22 Table 9.4: straight→0.50, 90°→1.50; linear between
      return 0.50 + (1.50 - 0.50) * ((180 - theta) / 90);
    }
    // access_hole (manhole / junction box): piecewise linear, HEC-22 Table 9.4
    const pts = [[180, 0.15], [157.5, 0.45], [135, 0.75], [120, 0.85], [90, 1.00]];
    for (let i = 0; i < pts.length - 1; i++) {
      const [t1, k1] = pts[i], [t2, k2] = pts[i + 1];
      if (theta >= t2) {
        return k1 + (k2 - k1) * ((t1 - theta) / (t1 - t2));
      }
    }
    return 1.00;  // clamp for deflection > 90°
  }

  function resolveStructureCategory(s) {
    if (s.structureMode === "standard" && s.agency && s.standardStructureId) {
      const entry = (STRUCTURE_CATALOG[s.agency] || []).find(e => e.id === s.standardStructureId);
      return entry ? entry.category : "access_hole";
    }
    return s.structureCategory || "access_hole";
  }

  function calcDrainageRow(row) {
    const A  = parseFloat(row.area) || 0;
    const C  = parseFloat(row.C)    || 0;
    const cf = parseFloat(row.cf)   || 1;
    const tc = parseFloat(row.tc);
    const CA = C * A;
    const r  = state.rainfall;

    const iOverridden = row.iOverride !== "" && row.iOverride != null && isFinite(Number(row.iOverride));

    function intensityFor(storm) {
      if (iOverridden) return Number(row.iOverride);
      if (!isFinite(tc) || tc <= 0) return 0;
      return lookupIntensity(tc, r.rainfallSource, storm, r.county, r.customNoaa || {}, r.fetchedNoaa || null);
    }

    const storms = availableStorms(r.rainfallSource);
    const Qs = {};
    storms.forEach(s => { Qs[s] = cf * CA * intensityFor(s); });

    return { CA, cf, A, C, Qs, storms, designQ: Qs[r.pipeStorm] || 0, iOverridden };
  }

  /* =======================================================================
     TR-55 Segmental Time of Concentration
     NRCS TR-55 (1986), Chapter 3 / Worksheet 3. Tc = sum of travel times for
     any number of flow segments (sheet flow, shallow concentrated flow, and
     channel/pipe flow) in any order - matching the real worksheet, which
     labels an arbitrary chain of reaches AB, BC, CD, ... rather than assuming
     exactly one segment of each type. Every function returns 0 (not NaN) when
     its inputs are incomplete, so a partially-filled worksheet still shows a
     sensible running total instead of breaking.
  ======================================================================= */
  // ====== SECTION: TR-55 Travel Time ======
  function tr55SheetFlowTt(n, L, s, P2){
    if(![n,L,s,P2].every(v=>isFinite(v) && v>0)) return 0;
    return (0.007*Math.pow(n*L, 0.8)) / (Math.pow(P2,0.5) * Math.pow(s,0.4));
  }
  function tr55ShallowVelocity(surfaceKey, s){
    const entry = TR55_SHALLOW_CP[surfaceKey] || TR55_SHALLOW_CP.unpaved;
    if(!isFinite(s) || s<=0) return 0;
    return entry.cp * Math.sqrt(s);
  }
  function tr55TravelTime(L, V){
    if(!isFinite(L) || L<=0 || !isFinite(V) || V<=0) return 0;
    return L / (3600*V);
  }
  function tr55ChannelVelocity(n, area, wp, s){
    if(![n,area,wp,s].every(v=>isFinite(v) && v>0)) return 0;
    const r = area/wp;
    return (1.486/n) * Math.pow(r, 2/3) * Math.sqrt(s);
  }

  function tr55DefaultSegment(type){
    if(type==="sheet") return {id:nextId(), type, n:"", L:"", s:"", P2:""};
    if(type==="shallow") return {id:nextId(), type, L:"", s:"", surface:"unpaved"};
    return {id:nextId(), type:"channel", L:"", s:"", n:"", area:"", wp:""};
  }

  // Computes one segment's travel time and any intermediate values (velocity,
  // hydraulic radius) worth showing in the UI/print sheet.
  function tr55SegmentCalc(seg){
    if(seg.type==="sheet"){
      const tt = tr55SheetFlowTt(parseFloat(seg.n), parseFloat(seg.L), parseFloat(seg.s), parseFloat(seg.P2));
      return { tt, V:null, r:null };
    }
    if(seg.type==="shallow"){
      const V = tr55ShallowVelocity(seg.surface, parseFloat(seg.s));
      const tt = tr55TravelTime(parseFloat(seg.L), V);
      return { tt, V, r:null };
    }
    if(seg.type==="channel"){
      const area = parseFloat(seg.area), wp = parseFloat(seg.wp);
      const r = (isFinite(area) && isFinite(wp) && wp>0) ? area/wp : 0;
      const V = tr55ChannelVelocity(parseFloat(seg.n), area, wp, parseFloat(seg.s));
      const tt = tr55TravelTime(parseFloat(seg.L), V);
      return { tt, V, r };
    }
    return { tt:0, V:null, r:null };
  }

  function computeTr55(row){
    const segments = (row.tr55 && row.tr55.segments) || [];
    const results = segments.map(seg => Object.assign({segment:seg}, tr55SegmentCalc(seg)));
    const totalHr = results.reduce((a,b)=> a+(isFinite(b.tt)?b.tt:0), 0);
    const sheetCount = segments.filter(s=>s.type==="sheet").length;
    const firstNonSheetIdx = segments.findIndex(s=>s.type!=="sheet");
    const sheetAfterOtherIdx = segments.findIndex((s,i)=> s.type==="sheet" && firstNonSheetIdx>=0 && i>firstNonSheetIdx);
    const warnings = [];
    if(sheetCount>1) warnings.push("More than one sheet-flow segment is unusual \u2014 sheet flow normally occurs only once, at the very start of the flow path, before it concentrates.");
    if(sheetAfterOtherIdx>=0) warnings.push("A sheet-flow segment appears after a shallow/channel segment \u2014 flow doesn't typically revert to sheet flow once it has concentrated. Check the segment order.");
    return { results, totalHr, totalMin: totalHr*60, warnings };
  }

  /* ---------------------------------------------------------------------
     Network graph helpers
  --------------------------------------------------------------------- */
  // ====== SECTION: Network Graph / Flow ======
  function findStructure(id){ return state.structures.find(s=>s.id===id) || null; }
  function findDrainage(id){ return state.drainage.find(d=>d.id===id) || null; }
  function findPipe(id){ return state.pipes.find(p=>p.id===id) || null; }

  function getOutgoingPipes(structureId){ return state.pipes.filter(p=>p.fromStructureId===structureId); }
  function getIncomingPipes(structureId){ return state.pipes.filter(p=>p.toStructureId===structureId); }
  function getOutgoingPipe(structureId){ const list=getOutgoingPipes(structureId); return list.length? list[0] : null; }

  function capturedQFor(structure, stormOverride){
    if(!structure || !structure.drainageAreaId) return 0;
    const da = findDrainage(structure.drainageAreaId);
    if(!da) return 0;
    const calc = calcDrainageRow(da);
    return stormOverride ? (calc.Qs[stormOverride] || 0) : calc.designQ;
  }

  // Given a splitter structure and the total flow arriving at it, returns how
  // much goes to the Primary path vs the Secondary path.
  function computeSplitterSplit(st, totalFlow){
    if(st.splitMethod === "ratio"){
      let ratio = parseFloat(st.splitRatio);
      if(!isFinite(ratio)) ratio = 0.5;
      ratio = Math.min(Math.max(ratio,0),1);
      const primaryQ = totalFlow*ratio;
      return { method:"ratio", ratio, cap:null, primaryQ, secondaryQ: totalFlow-primaryQ };
    }
    const cap = Math.max(parseFloat(st.splitCapacity)||0, 0);
    const primaryQ = Math.min(totalFlow, cap);
    return { method:"capacity", ratio:null, cap, primaryQ, secondaryQ: totalFlow-primaryQ };
  }

  // Total flow leaving a structure = its own captured runoff + the flow
  // carried by every pipe that flows INTO it. Each inflow pipe's contribution
  // is that pipe's own designQ (pipeDesignQ), which is normally the full total
  // flow of its From structure -- unless that From structure is a Flow
  // Splitter, in which case only the Primary or Secondary share applies.
  function computeTotalFlow(structureId, seen, stormOverride){
    seen = seen || new Set();
    const st = findStructure(structureId);
    if(!st) return {Q:0, captured:0, inflow:[], error:null};
    if(seen.has(structureId)) return {Q:0, captured:0, inflow:[], error:"circular"};
    const nextSeen = new Set(seen);
    nextSeen.add(structureId);
    const captured = capturedQFor(st, stormOverride);
    const inflowPipes = getIncomingPipes(structureId);
    const inflow = inflowPipes.map(p=>{
      const q = pipeDesignQ(p, nextSeen, stormOverride);
      return { pipe:p, fromId:p.fromStructureId, Q: q, error:null };
    });
    const sum = inflow.reduce((a,b)=>a+(isFinite(b.Q)?b.Q:0), 0);
    return { Q: captured+sum, captured, inflow, error:null };
  }

  function computeContributingArea(structureId, seen){
    if(!structureId) return {sumA:0, sumCA:0, controlTc:0};
    seen = seen || new Set();
    if(seen.has(structureId)) return {sumA:0, sumCA:0, controlTc:0};
    const newSeen = new Set(seen);
    newSeen.add(structureId);
    const st = findStructure(structureId);
    if(!st) return {sumA:0, sumCA:0, controlTc:0};
    let sumA=0, sumCA=0, controlTc=0;
    if(st.drainageAreaId){
      const da = findDrainage(st.drainageAreaId);
      if(da){
        const A=parseFloat(da.area)||0, C=parseFloat(da.C)||0;
        sumA+=A; sumCA+=C*A;
        controlTc=Math.max(controlTc, parseFloat(da.tc)||0);
      }
    }
    getIncomingPipes(structureId).forEach(p=>{
      const up = computeContributingArea(p.fromStructureId, newSeen);
      sumA+=up.sumA; sumCA+=up.sumCA;
      controlTc=Math.max(controlTc, up.controlTc);
    });
    return {sumA, sumCA, controlTc};
  }

  function pipeDesignQ(pipeRow, seen, stormOverride){
    if(!pipeRow || !pipeRow.fromStructureId) return 0;
    const fromSt = findStructure(pipeRow.fromStructureId);
    const totalFlow = computeTotalFlow(pipeRow.fromStructureId, seen, stormOverride).Q;
    if(fromSt && fromSt.type === "splitter"){
      const split = computeSplitterSplit(fromSt, totalFlow);
      if(pipeRow.splitRole === "primary") return split.primaryQ;
      if(pipeRow.splitRole === "secondary") return split.secondaryQ;
      return 0; // role not assigned yet
    }
    return totalFlow;
  }

  // ====== SECTION: Pipe Hydraulics ======
  function pipeInvertState(pipe) {
    const US = parseFloat(pipe.upstreamInvert);
    const DS = parseFloat(pipe.downstreamInvert);
    const L  = parseFloat(pipe.length);
    const hasUS = isFinite(US), hasDS = isFinite(DS), hasL = isFinite(L) && L > 0;
    if (hasUS && hasDS && hasL) return { usInvert: US, dsInvert: DS, slope: (US - DS) / L, assumed: false };
    if (!hasUS && hasDS && hasL) return { usInvert: DS + 0.1, dsInvert: DS, slope: 0.1 / L, assumed: true };
    return { usInvert: hasUS ? US : null, dsInvert: hasDS ? DS : null, slope: parseFloat(pipe.slope), assumed: false };
  }

  function pipeEffectiveSlope(pipe){
    return pipeInvertState(pipe).slope;
  }

  // Ideal minimum longitudinal slope for self-cleansing velocity (user criterion):
  //   equivDiamIn >= 24"  ->  0.005 ft/ft (0.5%)
  //   equivDiamIn <  24"  ->  0.010 ft/ft (1.0%)
  // Returns null when geometry is incomplete. See docs/user-design-criteria.md.
  function pipeIdealMinSlope(pipe){
    const geo = pipeGeometry(pipe);
    if(!geo || !isFinite(geo.equivDiamIn) || geo.equivDiamIn<=0) return null;
    return geo.equivDiamIn >= 24 ? 0.005 : 0.010;
  }

  // Crown match at junctions (user criterion): the crown of an incoming pipe at
  // its destination structure must be >= the crown of the outgoing pipe leaving
  // that structure. Prevents backwater/sediment deposition at the junction.
  // For flow splitters, compares against the Primary outgoing pipe.
  // Returns null when the check can't be evaluated (no outgoing pipe, missing
  // geometry, or missing inverts). See docs/user-design-criteria.md.
  function pipeCrownMatchCheck(pipe){
    if(!pipe || !pipe.toStructureId) return null;
    const outs = getOutgoingPipes(pipe.toStructureId);
    if(outs.length===0) return null;
    const outPipe = outs.find(p=>p.splitRole==="primary") || outs[0];
    if(outPipe===pipe) return null;
    const geoIn = pipeGeometry(pipe), geoOut = pipeGeometry(outPipe);
    if(!geoIn || !geoOut) return null;
    const invIn = pipeInvertState(pipe), invOut = pipeInvertState(outPipe);
    if(invIn.dsInvert===null || invOut.usInvert===null) return null;
    const crownIn  = invIn.dsInvert  + geoIn.equivDiamIn/12;
    const crownOut = invOut.usInvert + geoOut.equivDiamIn/12;
    return { crownIn, crownOut, deficit: crownOut - crownIn, ok: crownIn >= crownOut, outPipeId: outPipe.id };
  }

  function calcPipeRow(row){
    const geo = pipeGeometry(row);
    const designQ = pipeDesignQ(row);
    if(!geo) return { areaSf:null, equivDiamIn:null, Qfull:null, V:null, pass:null, designQ };
    const n = pipeEffectiveN(row), S = pipeEffectiveSlope(row);
    // Pass per-barrel R (if the geometry exposes it) so rectangular pipes
    // use true R = A/P instead of the circle identity.
    const {V, Qfull: QfullPerBarrel} = manningFullFlow(
      n, geo.areaSf, geo.equivDiamIn, S, geo.hydraulicRadiusFt);
    // Spec 7b Task 7: full-system Qfull is per-barrel capacity * barrelCount.
    // Missing barrelCount defaults to 1 for backward compatibility.
    const barrels = parseFloat(row.barrelCount);
    const n_barrels = (isFinite(barrels) && barrels > 0) ? barrels : 1;
    const Qfull = QfullPerBarrel * n_barrels;
    return {
      areaSf: geo.areaSf, equivDiamIn: geo.equivDiamIn,
      Qfull, V, designQ,
      pass: Qfull >= designQ,
    };
  }

  // Full structure-loss + hydraulic-grade-line calc for one structure.
  // Recurses toward the outfall by pulling the downstream structure's
  // already-solved elevation through this structure's PRIMARY outgoing pipe
  // (for a Flow Splitter, the Secondary path is a separate branch that is
  // resolved independently by its own downstream chain, but does not feed
  // back into this structure's own elevation).
  function computeStructureCalc(structureId, seen, stormOverride){
    seen = seen || new Set();
    const st = findStructure(structureId);
    const warnings = [];
    if(!st) return null;

    const totalFlowInfo = computeTotalFlow(structureId, null, stormOverride);
    const totalFlow = totalFlowInfo.Q;
    const isSplitter = st.type === "splitter";
    const splitInfo = isSplitter ? computeSplitterSplit(st, totalFlow) : null;

    const outPipes = getOutgoingPipes(structureId);
    let outPipe = null, outPipeFlow = totalFlow;
    if(isSplitter){
      const primary = outPipes.find(p=>p.splitRole==="primary");
      const secondary = outPipes.find(p=>p.splitRole==="secondary");
      if(!primary || !secondary) warnings.push("Flow splitter needs one Primary and one Secondary outgoing pipe (set Role on the Pipe Sizing & Capacity tab).");
      if(outPipes.length>2) warnings.push("More than 2 outgoing pipes found on a flow splitter \u2014 only Primary/Secondary are used.");
      outPipe = primary || outPipes[0] || null;
      outPipeFlow = splitInfo.primaryQ;
    } else {
      if(outPipes.length>1) warnings.push("More than one outgoing pipe found \u2014 only the first is used for friction/HGL.");
      outPipe = outPipes.length? outPipes[0] : null;
    }

    const isBase = st.forceElev || !outPipe;
    if(isBase){
      return {
        structure: st, totalFlow, captured: totalFlowInfo.captured, inflow: totalFlowInfo.inflow,
        outPipe, downstream:null, Sf:0, Hf:0, kbColumn:null, kb:0, Hb:0, Vout:0,
        vhOut:0, egl: parseFloat(st.startElev)||0,
        inflowCount:0, controlling:null, elevation: parseFloat(st.startElev)||0,
        isBase:true, warnings, isSplitter, splitInfo,
        crown: null, crownAssumed: false, pinned: false,
        crownPass: null,
        rimPass: st.rim!==""&&st.rim!=null ? (parseFloat(st.startElev)||0) <= parseFloat(st.rim)-1.0 : null,
      };
    }

    if(seen.has(structureId)){
      warnings.push("Circular structure reference detected \u2014 elevation cannot be resolved.");
      return { structure:st, totalFlow, captured:totalFlowInfo.captured, inflow:totalFlowInfo.inflow, outPipe, downstream:null,
        Sf:0, Hf:0, kbColumn:null, kb:0, Hb:0, Vout:0, vhOut:0, egl:NaN, inflowCount:0, controlling:null, elevation:NaN, isBase:false, warnings, isSplitter, splitInfo,
        crown:null, crownAssumed:false, pinned:false, crownPass:null, rimPass:null };
    }
    seen.add(structureId);

    const downstream = computeStructureCalc(outPipe.toStructureId, seen, stormOverride);
    const downstreamElev = downstream ? downstream.elevation : 0;

    const geo = pipeGeometry(outPipe);
    let Sf=0, Hf=0, Vout=0;
    if(geo){
      const R = (geo.equivDiamIn/12)/4;
      Sf = frictionSlope(outPipeFlow, pipeEffectiveN(outPipe), geo.areaSf, R);
      Hf = Sf*(parseFloat(outPipe.length)||0);
      Vout = geo.areaSf>0 ? totalFlow/geo.areaSf : 0;
    } else {
      warnings.push("Outgoing pipe geometry is incomplete \u2014 friction loss not computed.");
    }

    const kbColumn = KB_COLUMN_FOR_TYPE[st.type] || "bend";
    const useCatalogKah = st.structureMode === "standard" || st.structureMode === "custom";
    function kbForAngle(angleDeg) {
      return useCatalogKah
        ? kAhFromAngle(resolveStructureCategory(st), angleDeg)
        : interpKb(kbColumn, angleDeg);
    }
    const inflowPipes = getIncomingPipes(structureId);
    let kb=0, Hb=0, controlling=null;
    if(inflowPipes.length===0){
      kb = kbForAngle(0);
    } else if(inflowPipes.length===1){
      const angle = parseFloat(inflowPipes[0].angle)||0;
      kb = kbForAngle(angle);
    } else if(inflowPipes.length===2){
      // MCDOT Drainage Design Criteria \u00a74.3.2.3 (Junctions), following the
      // MSHA Highway Drainage Manual: compare each inflow's structure loss
      // evaluated in the outgoing pipe; the pipe with the SMALLER loss
      // provides the controlling angle, whose Kb is then applied to the
      // full merged flow in the outgoing pipe.
      const [p1,p2] = inflowPipes;
      const a1 = parseFloat(p1.angle)||0, a2 = parseFloat(p2.angle)||0;
      const Q1 = pipeDesignQ(p1, null, stormOverride), Q2 = pipeDesignQ(p2, null, stormOverride);
      const A3 = geo ? geo.areaSf : 0;
      const V1_3 = A3>0? Q1/A3:0, V2_3 = A3>0? Q2/A3:0;
      const Kb1 = kbForAngle(a1), Kb2 = kbForAngle(a2);
      const Lv1 = Kb1*V1_3*V1_3/(2*G), Lv2 = Kb2*V2_3*V2_3/(2*G);
      const vc = Lv1>Lv2 ? a2 : a1;
      kb = kbForAngle(vc);
      controlling = { p1,p2,a1,a2,Q1,Q2,V1_3,V2_3,Kb1,Kb2,Lv1,Lv2,vc };
    } else {
      warnings.push(inflowPipes.length+" inflow pipes found \u2014 the controlling-angle method only supports up to 2. Hb not computed; verify manually.");
      kb = null;
    }
    Hb = (kb==null) ? 0 : kb*Vout*Vout/(2*G);

    const hec22Elevation = downstreamElev + Hf + Hb;
    const invSt = pipeInvertState(outPipe);
    const crownAssumed = invSt.assumed;
    const crown = (geo && invSt.usInvert !== null) ? invSt.usInvert + geo.equivDiamIn/12 : null;
    const rim = (st.rim!==""&&st.rim!=null) ? parseFloat(st.rim) : null;

    // HEC-22 only (Spec 6): the upstream HGL is the HEC-22 chain value —
    // no crown pin. Dropped support for the legacy both-end crown floor;
    // see docs/superpowers/specs/2026-11-27-spec6-drop-legacy-hgl-method-design.md.
    let elevation = hec22Elevation;
    let pinned = false;

    // EGL at the structure = upstream HGL + velocity head in the outgoing pipe.
    const vhOut = Vout*Vout/(2*G);
    const egl = elevation + vhOut;

    return {
      structure: st, totalFlow, captured: totalFlowInfo.captured, inflow: totalFlowInfo.inflow,
      outPipe, outPipeFlow, downstream, downstreamElev, Sf, Hf, kbColumn, kb, Hb, Vout, vhOut, egl,
      inflowCount: inflowPipes.length, inflowPipes, controlling, useCatalogKah,
      elevation, hec22Elevation, pinned, isBase:false, warnings, isSplitter, splitInfo,
      crown, crownAssumed,
      crownPass: crown!==null ? elevation<=crown+1.0 : null,
      rimPass: rim!==null ? elevation<=rim-1.0 : null,
    };
  }

  // Spec 6: HGL method is always HEC-22. Helpers kept for forward-compat
  // but no longer distinguish "conservative" from "hec22" — any input
  // returns "hec22".
  function hglMethodFromLabel(_v){
    return "hec22";
  }

  // Human-readable label for the selected HGL method, used on detail/print sheets.
  function hglMethodLabel(){
    return (state.hydraulics && state.hydraulics.hglMethod) === "conservative"
      ? "Conservative (crown-pinned HGL)" : "HEC-22 (standard)";
  }

  // ====== SECTION: Hydrology / Rational Method ======
  // parseNoaaResponse (which parses the NOAA PFDS HTTP response body) stays in
  // the calculator — it is I/O, not computation.
  function interpolatePL(tc, breakpoints) {
    if (!breakpoints || breakpoints.length === 0) return 0;
    if (tc <= breakpoints[0][0]) return breakpoints[0][1];
    for (let j = 1; j < breakpoints.length; j++) {
      const [t0, i0] = breakpoints[j-1];
      const [t1, i1] = breakpoints[j];
      if (tc <= t1) return i0 + (i1-i0)*((tc-t0)/(t1-t0));
    }
    return breakpoints[breakpoints.length-1][1];
  }

  function lookupIntensity(tc, source, storm, county, customNoaa, fetchedNoaa) {
    if (source === "noaa") {
      if (county === "Fetched" && fetchedNoaa && fetchedNoaa[storm]) {
        const pts = [5,10,15,30,60,120,180,360,720,1440].map(d => [d, fetchedNoaa[storm][d]]).filter(([,v]) => isFinite(v));
        return interpolatePL(tc, pts);
      }
      if (county === "Custom") {
        const pts = [[5,customNoaa[5]],[10,customNoaa[10]],[15,customNoaa[15]],[30,customNoaa[30]],[60,customNoaa[60]]]
          .filter(([,v]) => v !== "" && v != null && isFinite(Number(v)))
          .map(([t,v]) => [t, Number(v)]);
        return interpolatePL(tc, pts);
      }
      const entry = NOAA_ATLAS14[county];
      if (!entry) return 0;
      const stormData = entry[storm] || entry["10yr"];
      const pts = [5,10,15,30,60].map(d => [d, stormData[d]]);
      return interpolatePL(tc, pts);
    }
    if (source === "moco") {
      const curve = MOCO_INTENSITY[storm] || MOCO_INTENSITY["10yr"];
      return interpolatePL(tc, curve);
    }
    // default: "mdsha"
    const curve = MDSHA_INTENSITY[storm] || MDSHA_INTENSITY["10yr"];
    return interpolatePL(tc, curve);
  }

  // The intensity this row would use (for converting carried bypass CA to Q)
  function computeRowIntensity(row, settings) {
    const tc = Number(row.tc);
    const rf = state.rainfall;
    const iComputed = (isFinite(tc) && tc > 0)
      ? lookupIntensity(tc, rf.rainfallSource, rf.inletStorm, rf.county, rf.customNoaa || {}, rf.fetchedNoaa || null)
      : 0;
    return (row.iOverride !== "" && row.iOverride != null && isFinite(Number(row.iOverride)))
      ? Number(row.iOverride) : iComputed;
  }


  var __engine = {
    setState, getState,
    // constants
    G, STRUCTURE_CATALOG, KB_COLUMN_FOR_TYPE,
    MDSHA_INTENSITY, MOCO_INTENSITY, NOAA_ATLAS14,
    TR55_SHALLOW_CP, TR55_SHEET_N, TR55_CHANNEL_N, TR55_SEGMENT_TYPES,
    // undocumented deps of the moved block (see note above)
    TABLE46, nextId, availableStorms,
    // geometry + Manning
    circularAreaSf, ellipticalLookup, pipeGeometry, manningFullFlow,
    pipeEffectiveN, frictionSlope, interpKb, kAhFromAngle, resolveStructureCategory,
    // Spec 7c: partial-flow solve + step formatter (circular closed form, additive)
    partialFlowCircular, solvePartialFlow, PARTIAL_FLOW_YR_MAX,
    partialFlowMethodLabel, partialFlowSteps,
    // state lookups
    findStructure, findDrainage, findPipe,
    getOutgoingPipes, getIncomingPipes, getOutgoingPipe, capturedQFor,
    // flow accumulation
    computeSplitterSplit, computeTotalFlow, computeContributingArea, pipeDesignQ,
    // pipe invert / slope
    pipeInvertState, pipeEffectiveSlope, pipeIdealMinSlope, pipeCrownMatchCheck,
    // per-row calcs
    calcDrainageRow, calcPipeRow, computeStructureCalc,
    // Tc / TR-55
    computeTr55, tr55SegmentCalc, tr55SheetFlowTt, tr55ShallowVelocity,
    tr55TravelTime, tr55ChannelVelocity, tr55DefaultSegment,
    // HGL
    hglMethodFromLabel, hglMethodLabel,
    // intensity
    lookupIntensity, interpolatePL, computeRowIntensity,
  };

  // Spec 8b Task 0: the QA/QC Checker recomputes values against this engine
  // headlessly, so the module must load under Node as well as in a browser.
  // Browser consumers are unchanged — they still read window.__calcEngine.
  if (typeof module !== "undefined" && module.exports) {
    module.exports = __engine;
  }
  if (typeof window !== "undefined") {
    window.__calcEngine = __engine;
  }
})();
