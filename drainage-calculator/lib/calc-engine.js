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

  // MDSHA (SHA Intensity sheet, bburg-p-c.xlsx). Intensities in/hr.
  // Clamp below Tc=5 → use 5-min value; clamp above last breakpoint → use last value.
  const MDSHA_INTENSITY = {
    "2yr":  [[5, 5.016], [10, 4.788], [15, 3.364]],
    "10yr": [[5, 6.684], [10, 5.340], [15, 4.520], [30, 3.260]],
    "25yr": [[5, 7.572], [10, 6.000], [15, 5.080], [30, 3.780]],
  };

  // MoCo (Intensity sheet, bburg-p-c.xlsx). 2YR/5YR/10YR; no 25-yr column.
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

  /* ---- MOVED ENGINE CODE GOES HERE (Tasks 3-5) ---- */

  window.__calcEngine = {
    setState, getState,
    // constants
    G, STRUCTURE_CATALOG, KB_COLUMN_FOR_TYPE,
    MDSHA_INTENSITY, MOCO_INTENSITY, NOAA_ATLAS14,
    TR55_SHALLOW_CP, TR55_SHEET_N, TR55_CHANNEL_N, TR55_SEGMENT_TYPES,
  };
})();
