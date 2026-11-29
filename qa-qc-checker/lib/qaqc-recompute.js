/* qaqc-recompute.js — drives __calcEngine over a whole model and returns the
   recompute bundle the RCP-* and HYD-* rules consume.
   Depends on the calc engine only — no DOM, no SheetJS.
   Exposes window.__qaqcRecompute. */
(function(){
  "use strict";

  function num(v){
    if(v === "" || v === null || v === undefined) return NaN;
    const n = Number(v);
    return Number.isFinite(n) ? n : NaN;
  }

  function recompute(model, engineState, engine){
    const eng = engine
      || (typeof window !== "undefined" && window.__calcEngine);
    if(!eng) throw new Error("calc-engine not available");

    // The engine reads one module-scoped state. Swap ours in, compute, and
    // put the caller's back — otherwise checking a file would silently
    // repoint the engine for everything else on the page.
    const prev = eng.getState();
    eng.setState(engineState);
    try {
      const pipes = engineState.pipes.map((row, i) => {
        const src = model.pipes[i];
        const c = eng.calcPipeRow(row) || {};
        return {
          fromId: src.fromId, toId: src.toId,
          designQ: num(c.designQ), qFull: num(c.Qfull),
          velocity: num(c.V), areaSf: num(c.areaSf),
          equivDiamIn: num(c.equivDiamIn),
          capacityPass: c.pass === true,
          hgl: NaN, // filled from the structure walk below
        };
      });

      const drainage = engineState.drainage.map((row, i) => {
        const src = model.drainage[i];
        const c = eng.calcDrainageRow(row) || {};
        return {
          structureId: src.structureId,
          tc: num(row.tc), CA: num(c.CA),
          q: num(c.designQ),
          // Intensity is i = Q / (cf·CA); the engine does not return it
          // directly, and recomputing it from the lookup would duplicate
          // the engine's storm-selection logic.
          intensity: (num(c.CA) > 0 && num(c.cf) > 0)
            ? num(c.designQ) / (num(c.cf) * num(c.CA)) : NaN,
        };
      });

      const structures = engineState.structures.map((st, i) => {
        const src = model.structures[i];
        // Fresh Set per call: a shared one makes the recursion believe it
        // already visited these structures and return NaN.
        const c = eng.computeStructureCalc(st.id, new Set()) || {};
        return {
          structureId: src.structureId,
          hgl: num(c.elevation), egl: num(c.egl),
          loss: num(c.Hb), friction: num(c.Hf), kb: num(c.kb),
          totalFlow: num(c.totalFlow),
          crown: num(c.crown), crownAssumed: c.crownAssumed === true,
          pinned: c.pinned === true,
          crownPass: c.crownPass, rimPass: c.rimPass,
          warnings: c.warnings || [],
        };
      });

      // A pipe's HGL is the elevation at its upstream structure — that is
      // the value plotted and the value the manuals compare against rim.
      const hglByStruct = Object.create(null);
      for(const s of structures) hglByStruct[s.structureId] = s.hgl;
      for(const p of pipes) p.hgl = hglByStruct[p.fromId];

      return { pipes, drainage, structures, stored: readStored(model) };
    } finally {
      eng.setState(prev);
    }
  }

  /* The stored side of every RCP comparison. Pairing both sides here, once,
     keeps six rules from re-deriving where a stored value lives. A file that
     carries no cached value yields NaN, which makes the rule report info
     rather than a spurious divergence. */
  function readStored(model){
    const rs = model.rainfallSettings || {};
    return {
      pipes: model.pipes.map(p => ({
        designQ: num(p.storedDesignQ), qFull: num(p.storedQFull),
        velocity: num(p.storedVelocity), hgl: num(p.storedHgl),
      })),
      drainage: model.drainage.map(d => ({
        tc: num(d.tc), intensity: num(d.storedIntensity), q: num(d.storedQ),
      })),
      rainfallSource: rs["Rainfall Source"] || "",
      designStorm: rs["Design Storm"]
                   || (model.hydraulics && model.hydraulics.pipeStorm) || "",
    };
  }

  const api = { recompute, readStored };
  if(typeof window !== "undefined") window.__qaqcRecompute = api;
  if(typeof module !== "undefined" && module.exports) module.exports = api;
})();
