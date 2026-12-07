// drainage-calculator/lib/xlsx-writer.js
// Spec 2026-12-01: shared robust/simple xlsx writer. Extracted from the
// calculator dev HTML so the visualizer can call the same path. The
// extraction is behavior-preserving — the calculator's xlsx round-trip
// tests pass unchanged before and after.
//
// `state` is the only explicit parameter. Engine functions come from
// window.__calcEngine (shared between both apps). Outlet-structure
// helpers (findOutletStructure, devicesForOutlet, computeRatingCurve)
// live on window.__sdc (dev HTML only) — the writer only calls them
// inside the outlet loops, which are no-ops when state.outletStructures
// is empty (the visualizer's case).
(function(){
  "use strict";

  // Small utilities copied from the calculator dev HTML. Pure functions;
  // duplicating is safer than adding an engine dependency surface.
  function num(v, def){ const n = parseFloat(v); return isFinite(n) ? n : (def !== undefined ? def : 0); }
  function colLetter(n){ let s = ""; while(n > 0){ const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
  function round(v, d){ if(!isFinite(v)) return 0; const p = Math.pow(10, d); return Math.round(v * p) / p; }
  function setFormula(ws, addr, formula, value){
    const isStr = typeof value === "string";
    ws[addr] = { t: isStr ? "s" : "n", f: formula.replace(/^=/, ""), v: isStr ? value : (isFinite(value) ? value : 0) };
  }

  async function loadGoldenBase(){
    if(window.__TEMPLATE_GOLDEN_B64_PENDING){
      await window.__TEMPLATE_GOLDEN_B64_PENDING;
    }
    const b64 = window.__TEMPLATE_GOLDEN_B64;
    if(!b64) throw new Error("Golden template base64 not loaded");
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for(let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return XLSX.read(bytes, {type:"array", cellStyles:true, cellFormula:true, cellDates:true});
  }

  // The golden ships with sample rows (13 pipes on STORM DRAIN COMPS, 9 drainage
  // areas on C_FACTOR). Writers fill from the top down, so without this any row
  // the project leaves short would export as phantom data and re-import as real,
  // and a blank field on a live row would inherit the sample value underneath it.
  // Formula cells are kept: the template's own IF(...="","") guards make them
  // inert once their inputs are gone.
  function clearGoldenDataRows(ws, firstRow, lastRow){
    if(!ws) return;
    for(const addr of Object.keys(ws)){
      if(addr.startsWith("!")) continue;
      const m = /^[A-Z]+(\d+)$/.exec(addr);
      if(!m) continue;
      const row = Number(m[1]);
      if(row < firstRow || row > lastRow) continue;
      if(ws[addr] && ws[addr].f) continue;
      delete ws[addr];
    }
  }

  // Resolve a golden SDC column by its row-8 header. The golden's letters
  // have shifted twice (Spec 7 Path A +3; 2026-12-04 basic-layout display
  // columns +2), so pinning letters here silently writes into the wrong
  // column the next time one is inserted. Fallback = current golden.
  // O = first dimension (diameter / span / width), P = second (rise / height).
  // Non-circular sizes are entered as "SPAN x RISE" / "W x H"; the second
  // number wins over the separate width field, which is only the fallback
  // when the size holds a single number. The template's DATA3 key O&"x"&P
  // and rectangular aspect O/P both depend on this order.
  function pipeDims(p){
    const parts = String(p.size == null ? "" : p.size).toLowerCase().split("x");
    const first = parseFloat(parts[0]);
    let second = parts.length > 1 ? parseFloat(parts[1]) : NaN;
    if(!isFinite(second) && p.width !== "" && p.width != null) second = parseFloat(p.width);
    return { first: isFinite(first) ? first : "", second: isFinite(second) ? second : "" };
  }
  function sdcColByHeader(sdc, header, fallback){
    for(let ci = 1; ci <= 90; ci++){
      const c = sdc[colLetter(ci) + "8"];
      if(c && c.v != null && String(c.v).trim() === header) return colLetter(ci);
    }
    return fallback;
  }
  function sdcWriteCols(sdc){
    return {
      type: sdcColByHeader(sdc, "Str Type (From)", "AF"),
      rim:  sdcColByHeader(sdc, "Str Top Elevation or Opening (From)", "AG"),
      // Captured-Q override shares the reader's "PIPE LOW INVERT ELEVATION"
      // header mapping (xlsx-shape-reader.js sdcColumnMap capQ).
      capQ: sdcColByHeader(sdc, "PIPE LOW INVERT ELEVATION", "AP"),
    };
  }

  async function buildRobustWorkbook(state){
    const engine = window.__calcEngine;
    const findStructure = engine.findStructure;
    const pipeEffectiveN = engine.pipeEffectiveN;
    const computeStructureCalc = engine.computeStructureCalc;

    const wb = await loadGoldenBase();
    const sdc = wb.Sheets["STORM DRAIN COMPS"];
    const headerStyle = (sdc["A8"] && sdc["A8"].s) ? sdc["A8"].s : undefined;

    const writeCell = (ws, addr, value, t) => {
      if(value === "" || value == null) return;
      ws[addr] = { t: t || "n", v: value };
    };

    clearGoldenDataRows(sdc, 10, 98);
    const sdcCols = sdcWriteCols(sdc);

    state.pipes.forEach((p, i) => {
      const row = i + 10;
      if(row > 98) return;
      const fromLabel = (findStructure(p.fromStructureId)||{}).structureId
                        || p.fromStructureId || "";
      const toLabel = (findStructure(p.toStructureId)||{}).structureId
                        || p.toStructureId || "";
      writeCell(sdc, "A"+row, fromLabel, "s");
      writeCell(sdc, "B"+row, toLabel, "s");
      writeCell(sdc, "N"+row, (p.shape || "circular"), "s");
      const dims = pipeDims(p);
      writeCell(sdc, "O"+row, dims.first, "n");
      writeCell(sdc, "P"+row, dims.second, "n");
      writeCell(sdc, "Q"+row, (p.barrelCount && p.barrelCount > 0) ? Number(p.barrelCount) : 1, "n");
      writeCell(sdc, "R"+row, p.length);
      writeCell(sdc, "S"+row, p.upstreamInvert);
      writeCell(sdc, "T"+row, p.downstreamInvert);
      writeCell(sdc, "U"+row, p.angle);
      writeCell(sdc, "V"+row, pipeEffectiveN(p));
      const s = findStructure(p.fromStructureId);
      if(s){
        writeCell(sdc, sdcCols.type+row, (s.type||"manhole"), "s");
        writeCell(sdc, sdcCols.rim+row, s.rim);
        const calc = computeStructureCalc(s.id);
        if(calc && calc.captured){
          writeCell(sdc, sdcCols.capQ+row, round(calc.captured, 4));
        }
      }
    });

    const cf = wb.Sheets["C_FACTOR"];
    clearGoldenDataRows(cf, 6, 88);

    (state.drainage || []).forEach((d, i) => {
      const row = i + 6;
      if(row > 88) return;
      writeCell(cf, "B"+row, d.structureId, "s");
      writeCell(cf, "C"+row, d.area);
      writeCell(cf, "V"+row, d.tc);
    });

    const cfg = wb.Sheets.Config;
    const hydraulics = state.hydraulics || {};
    writeCell(cfg, "B1", state.project || "", "s");
    writeCell(cfg, "B2", new Date().toISOString(), "s");
    writeCell(cfg, "B3", hydraulics.junctionAngleRule || "smaller-loss", "s");
    writeCell(cfg, "B4", hydraulics.hglCrownCeilingRule || "crown-plus-1ft", "s");
    writeCell(cfg, "B5", "HEC-22 EGL (d/s crown floor)", "s");
    writeCell(cfg, "B6", "robust", "s");
    writeCell(cfg, "B7", 2, "n");

    if(hydraulics.jurisdiction){
      writeCell(sdc, "W3", hydraulics.jurisdiction, "s");
    }
    if(state.rainfall && state.rainfall.pipeStorm){
      writeCell(sdc, "H3", state.rainfall.pipeStorm, "s");
    }

    // ---- TR-55 Segments (Robust-only) ----
    const tr55Header = ["Drainage Area","Order","Type","n","L (ft)","s (ft/ft)",
                        "P2 (in)","Surface","Area a (sf)","Wetted Perimeter Pw (ft)"];
    const tr55Rows = [tr55Header];
    (state.drainage || []).forEach(r => {
      const segs = (r.tr55 && r.tr55.segments) || [];
      segs.forEach((seg, i) => {
        tr55Rows.push([
          r.structureId || "", i+1, seg.type,
          (seg.type==="sheet"||seg.type==="channel") ? (seg.n||"") : "",
          seg.L||"", seg.s||"",
          seg.type==="sheet" ? (seg.P2||"") : "",
          seg.type==="shallow" ? (seg.surface||"unpaved") : "",
          seg.type==="channel" ? (seg.area||"") : "",
          seg.type==="channel" ? (seg.wp||"") : "",
        ]);
      });
    });
    const wsTr55 = XLSX.utils.aoa_to_sheet(tr55Rows);
    wsTr55["!cols"] = [{wch:14},{wch:8},{wch:10},{wch:9},{wch:9},
                       {wch:11},{wch:9},{wch:14},{wch:11},{wch:15}];
    if(headerStyle){
      for(let c = 0; c < tr55Header.length; c++){
        const addr = XLSX.utils.encode_cell({r:0, c});
        if(wsTr55[addr]) wsTr55[addr].s = headerStyle;
      }
    }
    XLSX.utils.book_append_sheet(wb, wsTr55, "TR-55 Segments");

    // ---- Outlet Structures (Robust-only) ----
    // These loops are no-ops when state.outletStructures/outletDevices are
    // empty (the visualizer's case). When they're populated (calculator),
    // we reach into window.__sdc for outlet-specific helpers that the
    // engine module doesn't carry.
    const sdc_dev = window.__sdc || {};
    const findOutletStructure = sdc_dev.findOutletStructure;
    const devicesForOutlet = sdc_dev.devicesForOutlet;
    const computeRatingCurve = sdc_dev.computeRatingCurve;
    const outletStructures = state.outletStructures || [];
    const outletDevices = state.outletDevices || [];

    const osHeader = ["Outlet Structure ID","Label","Description","Precision Mode",
      "Start Elevation (ft)","End Elevation (ft)","Coarse Increment (ft)",
      "Fine Increment (ft)","Fine Band +/- (ft)","Tailwater Mode",
      "Tailwater Fixed Elevation (ft)","Tailwater Linked Structure ID"];
    const osAoa = [osHeader];
    outletStructures.forEach(os => {
      osAoa.push([
        os.label||os.id, os.label||"", os.desc||"", os.precisionMode||"uniform",
        os.startElev, os.endElev, os.coarseIncrement||0.5,
        os.fineIncrement||0.05, os.fineBand||0.3,
        os.twMode||"none",
        (os.twFixed===""||os.twFixed==null)?"":os.twFixed,
        os.twStructureId ? ((findStructure(os.twStructureId)||{}).structureId||"") : "",
      ]);
    });
    const wsOs = XLSX.utils.aoa_to_sheet(osAoa);
    wsOs["!cols"] = [{wch:20},{wch:20},{wch:26},{wch:13},{wch:12},
                     {wch:12},{wch:12},{wch:12},{wch:12},{wch:12},
                     {wch:14},{wch:18}];
    if(headerStyle){
      for(let c = 0; c < osHeader.length; c++){
        const addr = XLSX.utils.encode_cell({r:0, c});
        if(wsOs[addr]) wsOs[addr].s = headerStyle;
      }
    }
    XLSX.utils.book_append_sheet(wb, wsOs, "Outlet Structures");

    // ---- Outlet Devices (Robust-only) ----
    const devHeader = ["Device ID","Outlet Structure","Label","Type","Invert (ft)",
      "Crest (ft)","Diameter (in)","Diameter Unit","Length (ft)","Length Unit",
      "Weir Shape","Notch Angle (deg)","Coefficient","Fine Override Enabled",
      "Fine Increment Override (ft)","Fine Band Override (ft)","Notes"];
    const devAoa = [devHeader];
    outletDevices.forEach(d => {
      const osLabel = (findOutletStructure ? (findOutletStructure(d.outletStructureId)||{}).label : "") || "";
      devAoa.push([
        d.id, osLabel, d.label||"", d.type,
        d.type!=="weir" ? d.invert : "",
        d.type==="weir" ? d.crest : "",
        d.type!=="weir" ? d.diameter : "",
        d.type!=="weir" ? (d.diameterUnit||"in") : "",
        d.type==="weir" ? d.length : "",
        d.type==="weir" ? (d.lengthUnit||"ft") : "",
        d.type==="weir" ? (d.weirShape||"rect") : "",
        (d.type==="weir" && d.weirShape==="vnotch") ? (d.notchAngle||90) : "",
        d.type==="weir" ? d.coef : d.cd,
        d.fineOverrideEnabled ? "TRUE" : "FALSE",
        (d.fineIncrementOverride===""||d.fineIncrementOverride==null)?"":d.fineIncrementOverride,
        (d.fineBandOverride===""||d.fineBandOverride==null)?"":d.fineBandOverride,
        d.notes||"",
      ]);
    });
    const wsDev = XLSX.utils.aoa_to_sheet(devAoa);
    wsDev["!cols"] = [{wch:10},{wch:20},{wch:18},{wch:10},{wch:10},
                      {wch:10},{wch:12},{wch:9},{wch:10},{wch:9},
                      {wch:10},{wch:12},{wch:11},{wch:13},{wch:14},
                      {wch:14},{wch:26}];
    if(headerStyle){
      for(let c = 0; c < devHeader.length; c++){
        const addr = XLSX.utils.encode_cell({r:0, c});
        if(wsDev[addr]) wsDev[addr].s = headerStyle;
      }
    }
    XLSX.utils.book_append_sheet(wb, wsDev, "Outlet Devices");

    // ---- One Rating Curve sheet per outlet structure (Robust-only) ----
    const usedSheetNames = new Set(wb.SheetNames);
    function safeSheetName(base){
      let name = String(base).replace(/[\\\/\?\*\[\]:]/g,"").trim().slice(0,26) || "Outlet";
      let candidate = "Rating - "+name;
      if(candidate.length>31) candidate = candidate.slice(0,31);
      let n=2;
      while(usedSheetNames.has(candidate)){
        const suffix = "~"+n;
        candidate = ("Rating - "+name).slice(0, 31-suffix.length)+suffix;
        n++;
      }
      usedSheetNames.add(candidate);
      return candidate;
    }

    outletStructures.forEach(os=>{
      const devices = devicesForOutlet ? devicesForOutlet(os.id) : [];
      const ratingHeader = ["Stage (ft)","Tailwater (ft)"];
      devices.forEach(d=>{
        const label = d.label||d.id;
        ratingHeader.push(label+" alpha (deg)");
        ratingHeader.push(label+" A (sf)");
        ratingHeader.push(label+" Centroid abv invert (ft)");
        ratingHeader.push(label+" Head to centroid (ft)");
        ratingHeader.push(label+" Regime");
        ratingHeader.push(label+" Q (cfs)");
      });
      ratingHeader.push("Total Q (cfs)");
      const { rows: curveRows } = computeRatingCurve ? computeRatingCurve(os.id) : { rows: [] };
      const twLinked = os.twMode==="linked" && os.twStructureId;
      const twStructLabel = twLinked ? ((findStructure(os.twStructureId)||{}).structureId||"") : "";
      const ratingAoa = [ratingHeader];
      curveRows.forEach(r=>{
        const row = [num(r.stage), null];
        r.devices.forEach(dr=>{
          row.push(dr.alpha!=null ? round(dr.alpha*180/Math.PI,3) : "");
          row.push(dr.area!=null ? round(dr.area,4) : "");
          row.push(dr.centroidAboveInvert!=null ? round(dr.centroidAboveInvert,4) : "");
          row.push(dr.head!=null ? round(dr.head,4) : "");
          row.push(dr.regime||"");
          row.push(round(dr.Q,4));
        });
        row.push(null);
        ratingAoa.push(row);
      });
      const wsRating = XLSX.utils.aoa_to_sheet(ratingAoa);
      const nDev = devices.length;
      curveRows.forEach((r,i)=>{
        const row = i+2;
        if(os.twMode==="fixed"){
          setFormula(wsRating, "B"+row, "="+num(os.twFixed), r.tw!=null?round(r.tw,3):0);
        } else if(twLinked){
          setFormula(wsRating, "B"+row, "=IFERROR(INDEX('Junction Structure'!Q:Q,MATCH(\""+twStructLabel+"\",'Junction Structure'!A:A,0)),\"\")", r.tw!=null?round(r.tw,3):"");
        } else {
          wsRating["B"+row] = { t:"s", v:"" };
        }
        const qCols = [];
        for(let d=0; d<nDev; d++){ qCols.push(colLetter(3+d*6+5)+row); }
        const totalCol = colLetter(3+nDev*6);
        setFormula(wsRating, totalCol+row, "="+qCols.join("+"), round(r.total,4));
      });
      const detailHidden = !state.outletShowGeometryDetail;
      const cols = [{wch:11},{wch:11}];
      devices.forEach(()=>{
        cols.push({wch:10, hidden:detailHidden});
        cols.push({wch:10, hidden:detailHidden});
        cols.push({wch:15, hidden:detailHidden});
        cols.push({wch:13, hidden:detailHidden});
        cols.push({wch:12});
        cols.push({wch:10});
      });
      cols.push({wch:12});
      wsRating["!cols"] = cols;
      if(headerStyle){
        for(let c = 0; c < ratingHeader.length; c++){
          const addr = XLSX.utils.encode_cell({r:0, c});
          if(wsRating[addr]) wsRating[addr].s = headerStyle;
        }
      }
      XLSX.utils.book_append_sheet(wb, wsRating, safeSheetName(os.label||os.id));
    });

    // ---- Rainfall Settings (Robust-only) ----
    const rf = state.rainfall || {};
    const rfAoa = [
      ["Rainfall Source",          rf.rainfallSource||"noaa"],
      ["County",                   rf.county||"Montgomery"],
      ["Pipe & HGL Design Storm",  rf.pipeStorm||"10yr"],
      ["25-yr Check",              rf.pipe25Check ? "TRUE" : "FALSE"],
      ["Inlet Design Storm",       rf.inletStorm||"2yr"],
      ["HGL Method",               "HEC-22"],
      ["Custom NOAA 5-min (in/hr)",  (rf.customNoaa&&rf.customNoaa[5]!=null&&rf.customNoaa[5]!=="")?rf.customNoaa[5]:""],
      ["Custom NOAA 10-min (in/hr)", (rf.customNoaa&&rf.customNoaa[10]!=null&&rf.customNoaa[10]!=="")?rf.customNoaa[10]:""],
      ["Custom NOAA 15-min (in/hr)", (rf.customNoaa&&rf.customNoaa[15]!=null&&rf.customNoaa[15]!=="")?rf.customNoaa[15]:""],
      ["Custom NOAA 30-min (in/hr)", (rf.customNoaa&&rf.customNoaa[30]!=null&&rf.customNoaa[30]!=="")?rf.customNoaa[30]:""],
      ["Custom NOAA 60-min (in/hr)", (rf.customNoaa&&rf.customNoaa[60]!=null&&rf.customNoaa[60]!=="")?rf.customNoaa[60]:""],
    ];
    if (rf.fetchedNoaa) {
      const fn = rf.fetchedNoaa;
      rfAoa.push(
        ["Fetched NOAA Lat",  fn.lat],
        ["Fetched NOAA Lon",  fn.lon],
        ["Fetched NOAA Name", fn.displayName || ""]
      );
      const stormLabels = {"1yr":"1-yr","2yr":"2-yr","5yr":"5-yr","10yr":"10-yr","25yr":"25-yr",
                           "50yr":"50-yr","100yr":"100-yr","500yr":"500-yr"};
      for (const storm of ["1yr","2yr","5yr","10yr","25yr","50yr","100yr","500yr"]) {
        for (const d of [5,10,15,30,60]) {
          rfAoa.push(["Fetched " + stormLabels[storm] + " " + d + "-min (in/hr)",
                      (fn[storm] && fn[storm][d] != null) ? fn[storm][d] : ""]);
        }
      }
    }
    const wsRf = XLSX.utils.aoa_to_sheet(rfAoa);
    wsRf["!cols"] = [{wch:30},{wch:20}];
    XLSX.utils.book_append_sheet(wb, wsRf, "Rainfall Settings");

    return wb;
  }

  async function buildSimpleWorkbook(state){
    const engine = window.__calcEngine;
    const findStructure = engine.findStructure;
    const pipeEffectiveN = engine.pipeEffectiveN;
    const computeStructureCalc = engine.computeStructureCalc;

    const wb = await loadGoldenBase();
    const sdc = wb.Sheets["STORM DRAIN COMPS"];
    const cf  = wb.Sheets["C_FACTOR"];
    const cfg = wb.Sheets["Config"];

    const writeCell = (ws, addr, value, t) => {
      if(value === "" || value == null) return;
      ws[addr] = { t: t || "n", v: value };
    };

    clearGoldenDataRows(sdc, 10, 98);
    const sdcCols = sdcWriteCols(sdc);

    state.pipes.forEach((p, i) => {
      const row = i + 10;
      if(row > 98) return;
      const fromLabel = (findStructure(p.fromStructureId)||{}).structureId
                        || p.fromStructureId || "";
      const toLabel = (findStructure(p.toStructureId)||{}).structureId
                        || p.toStructureId || "";
      writeCell(sdc, "A"+row, fromLabel, "s");
      writeCell(sdc, "B"+row, toLabel, "s");
      writeCell(sdc, "N"+row, (p.shape || "circular"), "s");
      const dims = pipeDims(p);
      writeCell(sdc, "O"+row, dims.first, "n");
      writeCell(sdc, "P"+row, dims.second, "n");
      writeCell(sdc, "Q"+row, (p.barrelCount && p.barrelCount > 0) ? Number(p.barrelCount) : 1, "n");
      writeCell(sdc, "R"+row, p.length);
      writeCell(sdc, "S"+row, p.upstreamInvert);
      writeCell(sdc, "T"+row, p.downstreamInvert);
      writeCell(sdc, "U"+row, p.angle);
      writeCell(sdc, "V"+row, pipeEffectiveN(p));
      const s = findStructure(p.fromStructureId);
      if(s){
        writeCell(sdc, sdcCols.type+row, (s.type||"manhole"), "s");
        writeCell(sdc, sdcCols.rim+row, s.rim);
        const calc = computeStructureCalc(s.id);
        if(calc && calc.captured){
          writeCell(sdc, sdcCols.capQ+row, round(calc.captured, 4));
        }
      }
    });

    clearGoldenDataRows(cf, 6, 88);

    (state.drainage || []).forEach((d, i) => {
      const row = i + 6;
      if(row > 88) return;
      writeCell(cf, "B"+row, d.structureId, "s");
      writeCell(cf, "C"+row, d.area);
      writeCell(cf, "V"+row, d.tc);
    });

    const hydraulics = state.hydraulics || {};
    writeCell(cfg, "B1", state.project || "", "s");
    writeCell(cfg, "B2", new Date().toISOString(), "s");
    writeCell(cfg, "B3", hydraulics.junctionAngleRule || "smaller-loss", "s");
    writeCell(cfg, "B4", hydraulics.hglCrownCeilingRule || "crown-plus-1ft", "s");
    writeCell(cfg, "B5", "HEC-22 EGL (d/s crown floor)", "s");
    writeCell(cfg, "B6", "simple", "s");
    writeCell(cfg, "B7", 2, "n");

    if(hydraulics.jurisdiction){
      writeCell(sdc, "W3", hydraulics.jurisdiction, "s");
    }
    if(state.rainfall && state.rainfall.pipeStorm){
      writeCell(sdc, "H3", state.rainfall.pipeStorm, "s");
    }

    return wb;
  }

  if (typeof window !== "undefined") {
    window.__xlsxWriter = {
      buildRobustWorkbook,
      buildSimpleWorkbook,
      loadGoldenBase,
    };
  }
})();
