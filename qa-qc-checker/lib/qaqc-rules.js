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

  /* ---- shared derivations ---------------------------------------------
     Pipe "size" is the governing dimension in inches: diameter for circular,
     rise for everything else, with width tracked separately by the reader.
     Spec 7 added shape/width/barrelCount; a non-circular pipe's clear span
     is width, so area-equivalence comparisons use both. GEO-006 compares
     the governing dimension only, which is what the manuals specify. */
  function sizeIn(p){ return num(p.size); }
  function crownElev(p){
    const up = num(p.usInvert), d = sizeIn(p);
    if(!Number.isFinite(up) || !Number.isFinite(d)) return NaN;
    return up + d / 12;
  }

  /* Adjacency as from→[pipes], plus the sets needed for topology rules. */
  function graph(m){
    const out = Object.create(null);
    const froms = new Set(), tos = new Set();
    for(const p of m.pipes){
      if(!p.fromId || !p.toId) continue;
      (out[p.fromId] = out[p.fromId] || []).push(p);
      froms.add(p.fromId); tos.add(p.toId);
    }
    const terminals = [...tos].filter(id => !froms.has(id));
    return { out, froms, tos, terminals };
  }

  /* Depth-first cycle detection over the directed graph. Returns the first
     cycle found as an array of ids, or null. */
  function findCycle(m){
    const { out } = graph(m);
    const WHITE = 0, GREY = 1, BLACK = 2;
    const color = Object.create(null);
    const stack = [];
    let cycle = null;
    function visit(id){
      if(cycle) return;
      color[id] = GREY; stack.push(id);
      for(const p of (out[id] || [])){
        const nxt = p.toId;
        if(color[nxt] === GREY){
          cycle = stack.slice(stack.indexOf(nxt)).concat(nxt);
          return;
        }
        if((color[nxt] || WHITE) === WHITE) visit(nxt);
        if(cycle) return;
      }
      color[id] = BLACK; stack.pop();
    }
    for(const id of Object.keys(out)){
      if((color[id] || WHITE) === WHITE) visit(id);
      if(cycle) break;
    }
    return cycle;
  }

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

    { id: "GEO-002", category: "geometry", title: "Pipe slope is zero or negative",
      citation: { source: "MDSHA Drainage Manual", section: "Ch. 5",
                  note: "Gravity storm drain requires positive slope." },
      requires: ["pipes", "invUp", "invDn", "length"],
      eval(m){
        const out = [];
        for(const p of m.pipes){
          const up = num(p.usInvert), dn = num(p.dsInvert), L = num(p.length);
          if(![up, dn, L].every(Number.isFinite) || L <= 0) continue;
          const s = (up - dn) / L;
          if(s <= 0){
            out.push(finding(this, "fail", pipeTarget(p),
              "Fall " + (up - dn).toFixed(2) + " ft over " + f2(L)
                + " ft gives slope " + s.toFixed(5) + " ft/ft.",
              "slope > 0", s.toFixed(5) + " ft/ft"));
          }
        }
        return out;
      } },

    { id: "GEO-003", category: "geometry", title: "Pipe invert above structure rim",
      citation: { source: "physics", section: "—",
                  note: "A pipe cannot enter a structure above its own top." },
      requires: ["pipes", "structures", "invUp", "invDn", "rim"],
      eval(m){
        const rimOf = Object.create(null);
        for(const s of m.structures) rimOf[s.structureId] = num(s.rim);
        const out = [];
        for(const p of m.pipes){
          for(const [end, id, inv] of [["U/S", p.fromId, num(p.usInvert)],
                                       ["D/S", p.toId,  num(p.dsInvert)]]){
            const rim = rimOf[id];
            if(!Number.isFinite(rim) || !Number.isFinite(inv)) continue;
            if(inv > rim){
              out.push(finding(this, "fail", pipeTarget(p),
                end + " invert " + f2(inv) + " at " + id + " is above rim "
                  + f2(rim) + " (" + (inv - rim).toFixed(2) + " ft above).",
                "invert < rim", "+" + (inv - rim).toFixed(2) + " ft"));
            }
          }
        }
        return out;
      } },

    { id: "GEO-004", category: "geometry", title: "Pipe crown above rim (negative cover)",
      citation: { source: "MDSHA Drainage Manual", section: "Ch. 5",
                  note: "Cover is measured rim to crown; negative is invalid." },
      requires: ["pipes", "structures", "invUp", "rim", "size"],
      eval(m){
        const rimOf = Object.create(null);
        for(const s of m.structures) rimOf[s.structureId] = num(s.rim);
        const out = [];
        for(const p of m.pipes){
          const crown = crownElev(p), rim = rimOf[p.fromId];
          if(!Number.isFinite(crown) || !Number.isFinite(rim)) continue;
          if(crown > rim){
            out.push(finding(this, "fail", pipeTarget(p),
              "U/S crown " + f2(crown) + " (inv " + f2(p.usInvert) + " + "
                + f2(p.size) + " in) is above rim " + f2(rim) + ".",
              "crown < rim", (crown - rim).toFixed(2) + " ft above rim"));
          }
        }
        return out;
      } },

    { id: "GEO-005", category: "geometry", title: "Pipe length is zero or negative",
      citation: { source: "physics", section: "—", note: "—" },
      requires: ["pipes", "length"],
      eval(m){
        const out = [];
        for(const p of m.pipes){
          const L = num(p.length);
          if(!Number.isFinite(L)) continue;
          if(L <= 0){
            out.push(finding(this, "fail", pipeTarget(p),
              "Length is " + f2(L) + " ft.", "length > 0", f2(L) + " ft"));
          }
        }
        return out;
      } },

    { id: "GEO-006", category: "geometry", title: "Pipe size decreases downstream",
      citation: { source: "MDSHA Drainage Manual", section: "Ch. 5",
                  note: "Storm drains may not reduce in size in the "
                      + "direction of flow." },
      requires: ["pipes", "size"],
      eval(m){
        const { out: adj } = graph(m);
        const res = [];
        for(const p of m.pipes){
          const up = sizeIn(p);
          if(!Number.isFinite(up)) continue;
          for(const d of (adj[p.toId] || [])){
            const dn = sizeIn(d);
            if(!Number.isFinite(dn)) continue;
            if(dn < up){
              res.push(finding(this, "fail", pipeTarget(d),
                "Reduces from " + f2(up) + " in (" + p.fromId + "→" + p.toId
                  + ") to " + f2(dn) + " in downstream.",
                "downstream size ≥ upstream size",
                f2(up) + " in → " + f2(dn) + " in"));
            }
          }
        }
        return res;
      } },

    { id: "GEO-007", category: "geometry", title: "Dangling From/To structure reference",
      citation: { source: "physics", section: "—",
                  note: "Every pipe endpoint must resolve to a structure." },
      requires: ["pipes", "structures"],
      eval(m){
        const known = new Set(m.structures.map(s => s.structureId));
        const out = [];
        for(const p of m.pipes){
          for(const [end, id] of [["From", p.fromId], ["To", p.toId]]){
            if(!id){
              out.push(finding(this, "fail", pipeTarget(p),
                end + " structure is blank.", end + " populated", "(blank)"));
            } else if(!known.has(id)){
              out.push(finding(this, "fail", pipeTarget(p),
                end + " references \"" + id
                  + "\", which is not in the structure list.",
                end + " resolves to a structure", "\"" + id + "\" not found"));
            }
          }
        }
        return out;
      } },

    { id: "GEO-008", category: "geometry", title: "Duplicate structure ID",
      citation: { source: "physics", section: "—",
                  note: "Structure IDs are the network's primary key." },
      requires: ["structures"],
      eval(m){
        const count = Object.create(null);
        for(const s of m.structures){
          count[s.structureId] = (count[s.structureId] || 0) + 1;
        }
        return Object.keys(count).filter(id => count[id] > 1).map(id =>
          finding(this, "fail", { kind:"structure", id },
            "Structure ID \"" + id + "\" appears " + count[id] + " times.",
            "each ID appears once", count[id] + " occurrences"));
      } },

    { id: "GEO-009", category: "geometry", title: "Loop in the network graph",
      citation: { source: "physics", section: "—",
                  note: "Gravity networks are acyclic; a loop makes HGL "
                      + "and flow accumulation non-terminating." },
      requires: ["pipes"],
      eval(m){
        const cycle = findCycle(m);
        if(!cycle) return [];
        return [finding(this, "fail", projectTarget(),
          "Flow path returns to its start: " + cycle.join(" → ") + ".",
          "acyclic network", cycle.length - 1 + "-node loop")];
      } },

    { id: "GEO-010", category: "geometry", title: "Network has no single outfall",
      citation: { source: "MDSHA Drainage Manual", section: "Ch. 5",
                  note: "A storm drain system terminates at one outfall; "
                      + "multiple terminals are separate systems." },
      requires: ["pipes"],
      eval(m){
        const { terminals } = graph(m);
        if(terminals.length === 1) return [];
        if(terminals.length === 0){
          return [finding(this, "fail", projectTarget(),
            "Every structure has an outgoing pipe, so no outfall exists. "
              + "This usually means a loop (see GEO-009) or a missing "
              + "terminal segment.",
            "exactly 1 outfall", "0 outfalls")];
        }
        return [finding(this, "fail", projectTarget(),
          "Flow terminates at " + terminals.length + " structures: "
            + terminals.join(", ") + ". If these are separate systems, "
            + "review them as separate submissions.",
          "exactly 1 outfall", terminals.length + " outfalls")];
      } },

    { id: "GEO-011", category: "geometry", title: "Runoff coefficient outside [0, 1]",
      citation: { source: "MDSHA Drainage Manual", section: "Rational Method",
                  note: "C is a dimensionless fraction of rainfall." },
      requires: ["drainage", "cFactor"],
      eval(m){
        const out = [];
        for(const d of m.drainage){
          const c = num(d.C);
          if(!Number.isFinite(c)) continue;
          if(c < 0 || c > 1){
            out.push(finding(this, "fail", structTarget(d),
              "Runoff coefficient C = " + c.toFixed(3) + ".",
              "0 ≤ C ≤ 1", c.toFixed(3)));
          }
        }
        return out;
      } },

    { id: "GEO-012", category: "geometry", title: "Drainage area is zero or negative",
      citation: { source: "physics", section: "—", note: "—" },
      requires: ["drainage", "area"],
      eval(m){
        const out = [];
        for(const d of m.drainage){
          const a = num(d.area);
          if(!Number.isFinite(a)) continue;
          if(a <= 0){
            out.push(finding(this, "fail", structTarget(d),
              "Area is " + a.toFixed(3) + " ac.", "area > 0",
              a.toFixed(3) + " ac"));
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
