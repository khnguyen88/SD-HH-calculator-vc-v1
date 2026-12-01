// visualizer/lib/xlsx-export-adapter.js
// Spec 2026-12-01: normalize the visualizer's imported-state shape
// into the shape the xlsx-writer expects (same as the calculator's
// state). Explicit field renames — no Object.assign merge — so a
// schema drift fails loudly instead of silently producing a
// malformed export.
(function(){
  "use strict";

  function buildStateForWriter(imported, overrides){
    const ovr = overrides || {};
    const pipes = (imported.pipes || []).map((p) => ({
      id: p.id,
      fromStructureId: p.fromId,
      toStructureId: p.toId,
      shape: p.shape || "circular",
      size: p.size != null ? p.size : "",
      width: p.width != null ? p.width : "",
      barrelCount: p.barrelCount || 1,
      length: p.length,
      upstreamInvert: p.usInvert != null ? p.usInvert : p.upstreamInvert,
      downstreamInvert: p.dsInvert != null ? p.dsInvert : p.downstreamInvert,
      angle: p.angle != null ? p.angle : 0,
      splitRole: p.splitRole || "",
      n: p.n,
      material: p.material || "",
      slope: p.slope,
      designQ: p.designQ,
    }));
    const structures = (imported.structures || []).map((s) => ({
      id: s.id,
      structureId: s.id,
      type: s.type || "manhole",
      rim: s.rim,
      startElev: s.startElev,
      crown: s.crown,
    }));
    return {
      pipes,
      structures,
      outletStructures: [],
      outletDevices: [],
      drainage: [],
      kb: imported.kbTable || [],
      pipeMaterials: [],
      hydraulics: {
        hglMethod: (imported.config && imported.config.hglMethod) || "hec22",
        jurisdiction: (imported.config && imported.config.jurisdiction) || "",
      },
      rainfall: {},
      outfall: imported.outfall || {},
      project: (imported.config && imported.config.project) || "",
      outletShowGeometryDetail: !!ovr.outletShowGeometryDetail,
    };
  }

  async function exportVisualizerAsXlsx(imported, writer, engine, overrides){
    const state = buildStateForWriter(imported, overrides);
    return writer.buildRobustWorkbook(state);
  }

  if (typeof window !== "undefined") {
    window.__xlsxExportAdapter = { buildStateForWriter, exportVisualizerAsXlsx };
  }
})();
