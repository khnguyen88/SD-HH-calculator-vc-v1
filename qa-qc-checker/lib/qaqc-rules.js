/* qaqc-rules.js — QA/QC rule registry and iterator.
   PURE: no DOM, no SheetJS, no calc engine. Receives the canonical model
   (see lib/xlsx-shape-reader.js) plus a recompute bundle; returns findings[].
   Exposes window.__qaqcRules in the browser, module.exports in Node. */
(function(){
  "use strict";

  const CATALOG_VERSION = "1.0.0";

  function num(v){
    if(v === "" || v === null || v === undefined) return NaN;
    const n = Number(v);
    return Number.isFinite(n) ? n : NaN;
  }
  const has = (v) => Number.isFinite(num(v));
  const f2 = (v) => num(v).toFixed(2);

  const AVAILABILITY = {
    pipes:      (m) => Array.isArray(m.pipes) && m.pipes.length > 0,
    structures: (m) => Array.isArray(m.structures) && m.structures.length > 0,
    drainage:   (m) => Array.isArray(m.drainage) && m.drainage.length > 0,
    invUp:      (m) => m.pipes.some(p => has(p.usInvert)),
    invDn:      (m) => m.pipes.some(p => has(p.dsInvert)),
    rim:        (m) => m.structures.some(s => has(s.rim)),
    size:       (m) => m.pipes.some(p => has(p.size)),
    length:     (m) => m.pipes.some(p => has(p.length)),
    mannings:   (m) => m.pipes.some(p => has(p.n)),
    angle:      (m) => m.pipes.some(p => has(p.angle)),
    area:       (m) => m.drainage.some(d => has(d.area)),
    cFactor:    (m) => m.drainage.some(d => has(d.C)),
    tc:         (m) => m.drainage.some(d => has(d.tc)),
    config:     (m) => !!m.config && m._shape === "robust",
    rainfall:   (m) => !!m.rainfallSettings
                       && Object.keys(m.rainfallSettings).length > 0,
    recomputed: (_m, r) => !!r && Array.isArray(r.pipes) && !!r.stored,
  };

  function finding(rule, severity, target, detail, expected, actual){
    return { ruleId: rule.id, severity, category: rule.category,
             target, title: rule.title, detail, expected, actual,
             citation: rule.citation };
  }
  const pipeTarget = (p) => ({ kind:"pipe", id: p.fromId + "→" + p.toId });
  const structTarget = (s) => ({ kind:"structure",
                                 id: s.structureId || String(s) });
  const projectTarget = () => ({ kind:"project", id:"project" });

  function runOne(rule, model, recomputed){
    const missing = (rule.requires || []).filter(k => {
      const probe = AVAILABILITY[k];
      if(!probe) throw new Error("Unknown requires key: " + k);
      return !probe(model, recomputed);
    });
    if(missing.length){
      return [finding(rule, "info", projectTarget(),
        "Not evaluated — missing " + missing.join(", ") + ".",
        "—", "—")];
    }
    const found = rule.eval(model, recomputed) || [];
    if(found.length === 0){
      return [finding(rule, "pass", projectTarget(),
        "No exceptions found.", "—", "—")];
    }
    return found;
  }

  function run(model, recomputed, opts){
    const overlayKey = (opts && opts.overlay) || "none";
    const overlay = OVERLAYS[overlayKey];
    if(overlay === undefined){
      throw new Error("Unknown jurisdiction overlay: " + overlayKey);
    }
    const active = rules.concat(overlay);
    const out = [];
    for(const rule of active) out.push(...runOne(rule, model, recomputed));
    return out;
  }

  const rules = [
    { id: "GEO-001", category: "geometry",
      title: "Downstream invert above upstream invert",
      citation: { source: "physics", section: "—",
                  note: "No manual states this; gravity flow requires it." },
      requires: ["pipes", "invUp", "invDn"],
      eval(m){
        const out = [];
        for(const p of m.pipes){
          const up = num(p.usInvert), dn = num(p.dsInvert);
          if(!Number.isFinite(up) || !Number.isFinite(dn)) continue;
          if(dn > up){
            out.push(finding(this, "fail", pipeTarget(p),
              "U/S inv " + f2(up) + ", D/S inv " + f2(dn) + " — rises "
                + (dn - up).toFixed(2) + " ft over " + f2(p.length) + " ft.",
              "D/S invert < U/S invert",
              "+" + (dn - up).toFixed(2) + " ft"));
          }
        }
        return out;
      } },
  ];

  const OVERLAYS = { none: [] };

  const api = { CATALOG_VERSION, rules, run, runOne,
                AVAILABILITY, OVERLAYS, _num: num };
  if(typeof window !== "undefined") window.__qaqcRules = api;
  if(typeof module !== "undefined" && module.exports) module.exports = api;
})();
