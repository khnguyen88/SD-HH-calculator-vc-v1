/* qaqc-adapter.js — canonical model (lib/xlsx-shape-reader.js) → calc engine
   state (storm-drain-design-calculator-dev.html line 1538).
   PURE: no DOM, no SheetJS, no engine. Exposes window.__qaqcAdapter. */
(function(){
  "use strict";

  function keep(v){
    // Preserve "" for blanks. Coercing a blank to 0 would make the engine
    // compute a confident wrong answer instead of reporting nothing.
    if(v === "" || v === null || v === undefined) return "";
    const n = Number(v);
    return Number.isFinite(n) ? n : v;
  }

  function toEngineState(model){
    let seq = 1;
    const nextId = () => seq++;

    const idOf = Object.create(null);
    const structures = model.structures.map(s => {
      const id = nextId();
      idOf[s.structureId] = id;
      return {
        id, structureId: s.structureId, desc: "",
        drainageAreaId: "", type: String(s.type || "manhole").toLowerCase(),
        forceElev: false, startElev: "", rim: keep(s.rim),
      };
    });

    const drainage = model.drainage.map(d => ({
      id: nextId(), structureId: d.structureId, desc: "",
      area: keep(d.area), C: keep(d.C), iOverride: "",
      tc: keep(d.tc), cf: 1.0, tcMethod: "direct",
      tr55: { segments: [] },
    }));
    // The engine resolves a structure's inflow through drainageAreaId, so the
    // link is stored on the structure, not the drainage row.
    for(const d of drainage){
      const sid = idOf[d.structureId];
      const st = structures.find(s => s.id === sid);
      if(st) st.drainageAreaId = d.id;
    }

    const pipes = model.pipes.map(p => {
      const up = Number(p.usInvert), dn = Number(p.dsInvert),
            L  = Number(p.length);
      const slope = ([up, dn, L].every(Number.isFinite) && L > 0)
        ? (up - dn) / L : "";
      return {
        id: nextId(),
        fromStructureId: idOf[p.fromId] !== undefined ? idOf[p.fromId] : null,
        toStructureId:   idOf[p.toId]   !== undefined ? idOf[p.toId]   : null,
        angle: keep(p.angle),
        shape: String(p.shape || "circular").toLowerCase(),
        size: keep(p.size), width: keep(p.width),
        barrelCount: Number(p.barrelCount) > 0 ? Number(p.barrelCount) : 1,
        n: keep(p.n), slope,
        length: keep(p.length),
        upstreamInvert: keep(p.usInvert),
        downstreamInvert: keep(p.dsInvert),
      };
    });

    // The HGL walk needs a known starting elevation. Pin every outfall to its
    // own downstream invert — the free-outfall assumption. If the file states
    // a tailwater, the shell overrides this before recomputing.
    for(const st of structures){
      if(st.type !== "outfall") continue;
      const inbound = pipes.find(p => p.toStructureId === st.id);
      const inv = inbound ? Number(inbound.downstreamInvert) : NaN;
      if(Number.isFinite(inv)){ st.forceElev = true; st.startElev = inv; }
    }

    return {
      project: (model.config && model.config.projectName) || "(imported)",
      active: "overview", exportShape: model._shape || "simple",
      drainage, structures, pipes,
      kb: [], pipeMaterials: [],
      outletStructures: [], outletDevices: [], activeOutletId: "",
      inletSpacing: [], inletSpacingSettings: {},
      rainfall: buildRainfall(model),
      hydraulics: {
        // Spec 6: HGL method is always HEC-22.
        hglMethod: "hec22",
        junctionAngleRule:
          (model.config && model.config.junctionAngleRule) || "smaller-loss",
        hglCrownCeilingRule:
          (model.config && model.config.hglCrownCeilingRule)
            || "crown-plus-1ft",
      },
    };
  }

  function buildRainfall(model){
    const rs = model.rainfallSettings || {};
    return {
      source: rs["Rainfall Source"] || model.hydraulics?.jurisdiction
              || "MDSHA",
      jurisdiction: (model.hydraulics && model.hydraulics.jurisdiction)
                    || "MCDOT",
      designStorm: rs["Design Storm"]
                   || (model.hydraulics && model.hydraulics.pipeStorm)
                   || "10yr",
      custom: {}, noaa: null,
    };
  }

  const api = { toEngineState, buildRainfall };
  if(typeof window !== "undefined") window.__qaqcAdapter = api;
  if(typeof module !== "undefined" && module.exports) module.exports = api;
})();
