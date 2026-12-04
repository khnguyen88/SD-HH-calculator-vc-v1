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

  /* Return the array of pipes whose fromId equals structureId (the
     pipes leaving this structure). Never returns undefined. */
  function outboundsAt(model, structureId){
    const out = [];
    for(const p of model.pipes){
      if(p.fromId === structureId) out.push(p);
    }
    return out;
  }

  /* Return the maximum U/S crown across the given outbound pipes, or
     NaN if none have a numeric crown. Worst case for match-crown — the
     HIGHEST outbound value is most likely to violate (most likely to
     rise above inbound crown). */
  function maxOutboundCrown(outbounds){
    let m = -Infinity;
    for(const p of outbounds){
      const c = crownElev(p);
      if(Number.isFinite(c) && c > m) m = c;
    }
    return m === -Infinity ? NaN : m;
  }

  /* Return the maximum U/S invert across the given outbound pipes, or
     NaN. Worst case for min-drop — the HIGHEST outbound value is most
     likely to violate (highest invert = smallest drop from inbound). */
  function maxOutboundUsInvert(outbounds){
    let m = -Infinity;
    for(const p of outbounds){
      const v = num(p.usInvert);
      if(Number.isFinite(v) && v > m) m = v;
    }
    return m === -Infinity ? NaN : m;
  }

  /* Adjacency as from→[pipes], plus the sets needed for topology rules.
     A pipe with a blank toId is an outfall-terminating pipe — its From is
     still a real network node (not a dead-end leaf), and the pipe itself
     contributes one implicit outfall to the terminal count. */
  function graph(m){
    const out = Object.create(null);
    const froms = new Set(), tos = new Set();
    let implicitOutfalls = 0;
    for(const p of m.pipes){
      if(!p.fromId) continue;
      froms.add(p.fromId);
      if(!p.toId){
        implicitOutfalls++;
        continue;
      }
      (out[p.fromId] = out[p.fromId] || []).push(p);
      tos.add(p.toId);
    }
    const explicitTerminals = [...tos].filter(id => !froms.has(id));
    const terminalCount = explicitTerminals.length + implicitOutfalls;
    return { out, froms, tos, terminals: explicitTerminals,
             implicitOutfalls, terminalCount };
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

  /* ---- thresholds ------------------------------------------------------
     Every number here traces to a row in
     docs/template-analysis/qaqc-rule-citations.md. Changing one without
     changing that row is how this app starts lying to reviewers.

     Values marked "convention" are flagged in the citation table as
     engineering-judgment numbers the citation table itself does not
     source to a specific manual page. They are kept here, verbatim from
     the citation table, so a reviewer has exactly one place to audit. */
  const T = {
    vMinWarn:       3,    // fps — MDSHA §5.3.4 B p 5-21 (desirable min); HEC-22 §9.2.3 p 159; PGCo SWM Manual Ch. 8 ¶6
    vMinFail:       2.5,  // fps — MDSHA §5.2.5 B p 5-5 ("full flow velocities are not less than 2.5 fps")
    vMaxWarn:      10,    // fps — MDSHA §5.2.5 C p 5-5 (in-system, abrasion); MCDOT §4.5.3.1 p 57 (outlet, 10-yr storm)
                          // no sourced hard ceiling above 10 fps exists in the repo PDFs — rule is warn-only
    sizeMinWarnIn: 15,    // in — MDSHA §5.3.4 A p 5-21; MCDOT §4.3.3(f) p 48; PGCo C-19 p 4
    sizeMinFailIn: 12,    // in — MCDOT §4.3.3(f) p 48 (RCP with waiver)
    coverMinWarnFt: 2,    // ft — MDSHA §4.9.4 A p 4-34 (construction floor 24 in)
    coverMinFailFt: 1,    // ft — MCDOT §4.3.3(i) p 48; PGCo G-8 p 9
    tcMinWarnMin:   5,    // min — MDSHA §2.5.1 p 2-8; MCDOT Table 3-3 p 17; HEC-22 §9.2.2 p 158
    hglRimWarnFt:   1,    // ft — MCDOT §4.3.1 p 41; PGCo I-2 p 10 (1 ft HGL freeboard below rim)
    hglCrownWarnFt: 1,    // ft — MCDOT §4.3.1 p 41 (1 ft above crown is the ceiling, so 1 ft either side of crown is the design-preference window)
    junctionDropWarnFt: 2, // ft — PGCo G-25 p 10 (granite-block treatment trigger); MCDOT §4.2.4(2)(b) p 40 (1.5:1 shaped-channel limit ≈ 2 ft over a 3-ft structure)
    /* RCP-001..006 are engine-fidelity judgments, not code requirements. The
       citation table lists them as "engineering tolerance" without sourcing a
       manual. HGL uses 0.01 ft because elevations are reported to 0.01 ft; a
       divergence smaller than the reported precision is not a finding.
       Tc uses 0.1 min as the warn floor because Tc is reported to the minute
       in most workbooks; a sub-minute divergence is iterative-solver noise.
       NOTE: These are the plan's thresholds, which differ from the citation
       table's suggested values (table suggests 0.5 min warn / 1 min fail for
       Tc and 0.1 ft warn / 0.3 ft fail for HGL). Per Task 7 threshold policy,
       the plan's values govern because they were considered more carefully. */
    rcpRelWarn:    0.01,  // 1% relative — engine-fidelity judgment
    rcpRelFail:    0.05,  // 5% relative
    rcpTcWarnMin:  0.1,   // min, absolute
    rcpTcFailMin:  1.0,   // min, absolute
    rcpHglWarnFt:  0.01,  // ft — elevations are reported to 0.01
    rcpHglFailFt:  0.10,  // ft
    invertDropMinWarnFt: 0.2,   // ft — MDSHA §5.2.5 D p 5-6 (standard design drop for equal-sized pipes)
    invertDropMinFailFt: 0.1,   // ft — MCDOT §4.2.4(2)(a) p 40; PGCo G-14/15 p 8
    crownRiseWarnFt:     0,     // ft — any crown rise warns (PGCo G-15/16 p 8 universal rule)
  };

  /* ---- Config enums, mirroring the calculator's own state --------------
     INT-001 fails on anything outside these; the reader's defaults are
     members, so a defaulted value is valid rather than suspicious. */
  const CONFIG_ENUMS = {
    junctionAngleRule:   ["smaller-loss", "controlling-angle", "flow-weighted"],
    hglCrownCeilingRule: ["crown-plus-1ft", "crown", "none"],
  };
  const KNOWN_CONTRACT_VERSIONS = [1, 2];

  const PGCO = "PG County Design Review Checklist — Storm Drain and Paving";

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

  /* ---- RCP comparison -------------------------------------------------
     One comparator, six rules. mode "rel" uses a relative tolerance with an
     absolute floor so a near-zero stored value cannot produce Infinity;
     mode "abs" compares in the quantity's own units. */
  function compare(rule, label, units, mode, warnTol, failTol, pairs){
    const out = [];
    let evaluated = 0;
    for(const { target, stored, live } of pairs){
      const s = num(stored), v = num(live);
      if(!Number.isFinite(s) || !Number.isFinite(v)) continue;
      evaluated++;
      let delta, shown, expected;
      if(mode === "rel"){
        const denom = Math.max(Math.abs(s), Math.abs(v), 1e-9);
        delta = Math.abs(s - v) / denom;
        shown = (delta * 100).toFixed(2) + "%";
        expected = "within " + (warnTol * 100).toFixed(1) + "%";
      } else {
        delta = Math.abs(s - v);
        shown = delta.toFixed(mode === "ft" ? 3 : 2) + " " + units;
        expected = "within " + warnTol + " " + units;
      }
      const sev = delta > failTol ? "fail" : (delta > warnTol ? "warn" : null);
      if(!sev) continue;
      out.push(finding(rule, sev, target,
        label + ": file says " + s.toFixed(3) + " " + units
          + ", engine computes " + v.toFixed(3) + " " + units
          + ". A stale cached column is the usual cause.",
        expected, shown));
    }
    if(evaluated === 0){
      return [finding(rule, "info", projectTarget(),
        "Not evaluated — no stored value for " + label
          + " is present in this file shape.", "—", "—")];
    }
    return out;
  }

  function pipePairs(m, rc, field){
    return m.pipes.map((p, i) => ({
      target: pipeTarget(p),
      stored: rc.stored.pipes[i] ? rc.stored.pipes[i][field] : NaN,
      live:   rc.pipes[i] ? rc.pipes[i][field] : NaN,
    }));
  }
  function drainagePairs(m, rc, field){
    return m.drainage.map((d, i) => ({
      target: structTarget(d),
      stored: rc.stored.drainage[i] ? rc.stored.drainage[i][field] : NaN,
      live:   rc.drainage[i] ? rc.drainage[i][field] : NaN,
    }));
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
                  note: "Pipe From must resolve to a structure. A blank To is "
                      + "the sentinel for an outfall-terminating pipe (flow "
                      + "leaves the mapped network at open water, culvert, "
                      + "or outside the scope of this submittal)." },
      requires: ["pipes", "structures"],
      eval(m){
        const known = new Set(m.structures.map(s => s.structureId));
        const out = [];
        for(const p of m.pipes){
          // From must be populated and resolve. The pipe has to start somewhere.
          if(!p.fromId){
            out.push(finding(this, "fail", pipeTarget(p),
              "From structure is blank.", "From populated", "(blank)"));
          } else if(!known.has(p.fromId)){
            out.push(finding(this, "fail", pipeTarget(p),
              "From references \"" + p.fromId
                + "\", which is not in the structure list.",
              "From resolves to a structure",
              "\"" + p.fromId + "\" not found"));
          }
          // To may be blank (outfall sentinel) but a non-blank value must resolve.
          if(p.toId && !known.has(p.toId)){
            out.push(finding(this, "fail", pipeTarget(p),
              "To references \"" + p.toId
                + "\", which is not in the structure list.",
              "To resolves to a structure or is blank (outfall sentinel)",
              "\"" + p.toId + "\" not found"));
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
                      + "multiple terminals may be separate systems that "
                      + "reviewers should examine independently. Multiple "
                      + "outfalls are warned, not failed, because a valid "
                      + "design may drain to more than one water body." },
      requires: ["pipes"],
      eval(m){
        const { terminals, implicitOutfalls, terminalCount } = graph(m);
        if(terminalCount === 1) return [];
        if(terminalCount === 0){
          return [finding(this, "fail", projectTarget(),
            "Every structure has an outgoing pipe, so no outfall exists. "
              + "This usually means a loop (see GEO-009) or a missing "
              + "terminal segment.",
            "exactly 1 outfall", "0 outfalls")];
        }
        const named = terminals.concat(
          implicitOutfalls > 0 ? ["(" + implicitOutfalls + " blank-To)"] : []);
        return [finding(this, "warn", projectTarget(),
          "Flow terminates at " + terminalCount + " outfalls: "
            + named.join(", ") + ". If these are separate systems, "
            + "review them as separate submissions.",
          "exactly 1 outfall", terminalCount + " outfalls")];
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

    { id: "GEO-013", category: "geometry",
      title: "Outbound pipe crown rises above inbound (match-crown violation)",
      citation: { source: "PGCo DPIE Storm Drain Checklist G-15/16",
                  section: "p 8",
                  note: "Design preference: outgoing pipe crown at or below "
                      + "inbound crown at a shared structure. MDSHA §5.2.5 D "
                      + "(p 5-6) corroborates for the size-increase case. "
                      + "Warn-only across the board." },
      requires: ["pipes", "invUp", "invDn", "size"],
      eval(m){
        const EPS = 1e-6;  // Floating-point tolerance so an exact-match crown doesn't warn.
        const out = [];
        for(const p of m.pipes){
          if(!p.toId) continue;
          const outbounds = outboundsAt(m, p.toId);
          if(outbounds.length === 0) continue;
          const dsCrown = num(p.dsInvert) + num(p.size) / 12;
          const aggOut = maxOutboundCrown(outbounds);
          if(!Number.isFinite(dsCrown) || !Number.isFinite(aggOut)) continue;
          const drop = dsCrown - aggOut;
          if(drop < -T.crownRiseWarnFt - EPS){
            out.push(finding(this, "warn", pipeTarget(p),
              "At " + p.toId + ", outbound U/S crown "
                + f2(aggOut) + " rises " + f2(-drop)
                + " ft above inbound D/S crown " + f2(dsCrown)
                + ". Match-crown preferred.",
              "outbound crown ≤ inbound crown",
              "rises " + f2(-drop) + " ft"));
          }
        }
        return out;
      } },

    { id: "GEO-014", category: "geometry",
      title: "Invert drop at structure below minimum",
      citation: { source: "MDSHA §5.2.5 D; MCDOT §4.2.4(2)(a); PGCo DPIE G-14/15",
                  section: "MDSHA p 5-6; MCDOT p 40; PGCo p 8",
                  note: "Warn < 0.2 ft (MDSHA preferred standard); fail "
                      + "< 0.1 ft (MCDOT + PGCo hard minimum). "
                      + "Strictest-wins per citation precedence." },
      requires: ["pipes", "invUp", "invDn"],
      eval(m){
        const EPS = 1e-6;  // Floating-point tolerance so an exact-threshold drop doesn't trip.
        const out = [];
        for(const p of m.pipes){
          if(!p.toId) continue;
          const outbounds = outboundsAt(m, p.toId);
          if(outbounds.length === 0) continue;
          const aggOut = maxOutboundUsInvert(outbounds);
          const dsInv = num(p.dsInvert);
          if(!Number.isFinite(dsInv) || !Number.isFinite(aggOut)) continue;
          const drop = dsInv - aggOut;
          const sev = drop < T.invertDropMinFailFt - EPS ? "fail"
                    : (drop < T.invertDropMinWarnFt - EPS ? "warn" : null);
          if(!sev) continue;
          out.push(finding(this, sev, pipeTarget(p),
            "At " + p.toId + ", inbound D/S invert " + f2(dsInv)
              + " drops only " + f2(drop) + " ft to outbound U/S invert "
              + f2(aggOut) + ".",
            "≥ " + T.invertDropMinWarnFt.toFixed(2) + " ft",
            f2(drop) + " ft"));
        }
        return out;
      } },

    { id: "HYD-001", category: "hydraulic", title: "Velocity below self-cleansing minimum",
      citation: { source: "MDSHA Drainage Manual", section: "Ch. 5",
                  note: "Minimum velocity prevents sediment deposition." },
      requires: ["pipes", "recomputed"],
      eval(m, rc){
        const out = [];
        rc.pipes.forEach((c, i) => {
          const v = num(c.velocity);
          if(!Number.isFinite(v)) return;
          const sev = v < T.vMinFail ? "fail" : (v < T.vMinWarn ? "warn" : null);
          if(!sev) return;
          out.push(finding(this, sev, pipeTarget(m.pipes[i]),
            "Full-flow velocity " + v.toFixed(2) + " fps.",
            "≥ " + T.vMinWarn.toFixed(2) + " fps", v.toFixed(2) + " fps"));
        });
        return out;
      } },

    { id: "HYD-002", category: "hydraulic", title: "Velocity above maximum",
      citation: { source: "MDSHA §5.2.5 C; MCDOT §4.5.3.1", section: "p 5-5; p 57",
                  note: "Velocities above 10 fps should be avoided because of "
                      + "abrasion; no manual in the repo sets a higher hard "
                      + "ceiling, so this rule is warn-only." },
      requires: ["pipes", "recomputed"],
      eval(m, rc){
        const out = [];
        rc.pipes.forEach((c, i) => {
          const v = num(c.velocity);
          if(!Number.isFinite(v)) return;
          const sev = v > T.vMaxWarn ? "warn" : null;
          if(!sev) return;
          out.push(finding(this, sev, pipeTarget(m.pipes[i]),
            "Full-flow velocity " + v.toFixed(2)
              + " fps — confirm abrasion resistance and energy dissipation.",
            "≤ " + T.vMaxWarn.toFixed(2) + " fps", v.toFixed(2) + " fps"));
        });
        return out;
      } },

    { id: "HYD-003", category: "hydraulic", title: "Pipe smaller than the mainline minimum",
      citation: { source: "MDSHA Drainage Manual", section: "Ch. 5",
                  note: "Minimum size for maintenance access and "
                      + "clog resistance." },
      requires: ["pipes", "size"],
      eval(m){
        const out = [];
        for(const p of m.pipes){
          const d = sizeIn(p);
          if(!Number.isFinite(d)) continue;
          const sev = d < T.sizeMinFailIn ? "fail"
                    : (d < T.sizeMinWarnIn ? "warn" : null);
          if(!sev) continue;
          out.push(finding(this, sev, pipeTarget(p),
            f2(d) + " in " + (p.shape || "circular") + " pipe.",
            "≥ " + T.sizeMinWarnIn + " in", f2(d) + " in"));
        }
        return out;
      } },

    { id: "HYD-004", category: "hydraulic", title: "Full-flow capacity below design Q",
      citation: { source: "HEC-22 v4", section: "Storm Drain Design",
                  note: "Conduit must convey the design discharge." },
      requires: ["pipes", "recomputed"],
      eval(m, rc){
        const out = [];
        rc.pipes.forEach((c, i) => {
          const qf = num(c.qFull), q = num(c.designQ);
          if(!Number.isFinite(qf) || !Number.isFinite(q)) return;
          if(qf >= q) return;
          out.push(finding(this, "fail", pipeTarget(m.pipes[i]),
            "Capacity " + qf.toFixed(2) + " cfs is below design Q "
              + q.toFixed(2) + " cfs — short by "
              + (q - qf).toFixed(2) + " cfs.",
            "Qfull ≥ Qdesign",
            qf.toFixed(2) + " < " + q.toFixed(2) + " cfs"));
        });
        return out;
      } },

    { id: "HYD-005", category: "hydraulic", title: "Cover over pipe below minimum",
      citation: { source: "MDSHA Drainage Manual", section: "see citation table",
                  note: "Varies by jurisdiction and loading condition; the "
                      + "governing (most conservative) value is applied." },
      requires: ["pipes", "structures", "invUp", "rim", "size"],
      eval(m){
        const rimOf = Object.create(null);
        for(const s of m.structures) rimOf[s.structureId] = num(s.rim);
        const out = [];
        for(const p of m.pipes){
          const crown = crownElev(p), rim = rimOf[p.fromId];
          if(!Number.isFinite(crown) || !Number.isFinite(rim)) continue;
          const cover = rim - crown;
          const sev = cover < T.coverMinFailFt ? "fail"
                    : (cover < T.coverMinWarnFt ? "warn" : null);
          if(!sev) continue;
          out.push(finding(this, sev, pipeTarget(p),
            "Cover at " + p.fromId + " is " + cover.toFixed(2)
              + " ft (rim " + f2(rim) + " − crown " + f2(crown)
              + "). Confirm the loading condition behind this minimum.",
            "≥ " + T.coverMinWarnFt.toFixed(2) + " ft",
            cover.toFixed(2) + " ft"));
        }
        return out;
      } },

    { id: "HYD-006", category: "hydraulic", title: "Time of concentration below the floor",
      citation: { source: "MDSHA Drainage Manual", section: "Rational Method",
                  note: "A Tc floor prevents the intensity curve from being "
                      + "read in its unreliable short-duration region." },
      requires: ["drainage", "tc"],
      eval(m){
        const out = [];
        for(const d of m.drainage){
          const tc = num(d.tc);
          if(!Number.isFinite(tc)) continue;
          if(tc < T.tcMinWarnMin){
            out.push(finding(this, "warn", structTarget(d),
              "Tc = " + tc.toFixed(2) + " min.",
              "≥ " + T.tcMinWarnMin.toFixed(2) + " min",
              tc.toFixed(2) + " min"));
          }
        }
        return out;
      } },

    { id: "HYD-007", category: "hydraulic", title: "Manning's n inconsistent with the stated material",
      citation: { source: "HEC-22 v4", section: "Table — Manning's n",
                  note: "n outside the published band for any common storm "
                      + "drain material." },
      requires: ["pipes", "mannings"],
      eval(m){
        // No material column exists in the canonical model, so this checks
        // that n falls inside the union of published design-value bands for
        // common storm drain materials in MDSHA Table 4-13 (p 4-45):
        // 0.010 (concrete laboratory low) to 0.035 (structural plate metal).
        // A value outside that union cannot match any stated material.
        const LO = 0.010, HI = 0.035;
        const out = [];
        for(const p of m.pipes){
          const n = num(p.n);
          if(!Number.isFinite(n)) continue;
          if(n < LO || n > HI){
            out.push(finding(this, "warn", pipeTarget(p),
              "n = " + n.toFixed(4) + " is outside the published band for "
                + "every common storm drain material.",
              LO.toFixed(3) + " ≤ n ≤ " + HI.toFixed(3), n.toFixed(4)));
          }
        }
        return out;
      } },

    { id: "HYD-008", category: "hydraulic", title: "HGL clearance below rim inadequate",
      citation: { source: "MDSHA Drainage Manual", section: "HGL",
                  note: "HGL must stay below the rim with freeboard; above "
                      + "the rim means surcharge to the surface." },
      requires: ["structures", "rim", "recomputed"],
      eval(m, rc){
        const out = [];
        rc.structures.forEach((c, i) => {
          const s = m.structures[i];
          const rim = num(s.rim), hgl = num(c.hgl);
          if(!Number.isFinite(rim) || !Number.isFinite(hgl)) return;
          const clear = rim - hgl;
          const sev = clear < 0 ? "fail"
                    : (clear < T.hglRimWarnFt ? "warn" : null);
          if(!sev) return;
          out.push(finding(this, sev, structTarget(s),
            clear < 0
              ? "HGL " + hgl.toFixed(2) + " is above rim " + rim.toFixed(2)
                  + " — surcharges to the surface."
              : "HGL " + hgl.toFixed(2) + " leaves only " + clear.toFixed(2)
                  + " ft below rim " + rim.toFixed(2) + ".",
            "≥ " + T.hglRimWarnFt.toFixed(2) + " ft below rim",
            clear.toFixed(2) + " ft"));
        });
        return out;
      } },

    { id: "HYD-009", category: "hydraulic", title: "HGL clearance below crown inadequate",
      citation: { source: "HEC-22 v4", section: "HGL",
                  note: "HGL above the crown indicates pressure flow." },
      requires: ["structures", "recomputed"],
      eval(m, rc){
        const out = [];
        rc.structures.forEach((c, i) => {
          const crown = num(c.crown), hgl = num(c.hgl);
          if(!Number.isFinite(crown) || !Number.isFinite(hgl)) return;
          const over = hgl - crown;
          if(over <= -T.hglCrownWarnFt) return;
          out.push(finding(this, "warn", structTarget(m.structures[i]),
            "HGL " + hgl.toFixed(2) + " vs crown " + crown.toFixed(2)
              + (c.crownAssumed
                  ? " (crown assumed — no invert stated at this structure)"
                  : "")
              + (over > 0 ? " — pressure flow." : "."),
            "≥ " + T.hglCrownWarnFt.toFixed(2) + " ft below crown",
            (over > 0 ? "+" : "") + over.toFixed(2) + " ft"));
        });
        return out;
      } },

    { id: "HYD-010", category: "hydraulic", title: "Junction angle rule is not the controlling-angle procedure",
      citation: { source: "MCDOT Drainage Design Criteria", section: "§4.3.2.3",
                  note: "MCDOT mandates the controlling-angle procedure. "
                      + "HEC-22's flow-weighted method is a documented "
                      + "difference, not an equivalent." },
      requires: ["config"],
      eval(m){
        const rule = String(m.config.junctionAngleRule || "");
        if(rule === "smaller-loss" || rule === "controlling-angle") return [];
        return [finding(this, "warn", projectTarget(),
          "Junction angle rule is \"" + rule + "\". MCDOT §4.3.2.3 mandates "
            + "the controlling-angle procedure; a flow-weighted kAh will not "
            + "match a MoCo review.",
          "controlling-angle (smaller-loss)", rule || "(unset)")];
      } },

    { id: "HYD-011", category: "hydraulic", title: "Invert drop at structure exceeds the drop-structure threshold",
      citation: { source: "PGCo G-25; MCDOT §4.2.4(2)(b)", section: "p 10; p 40",
                  note: "PGCo requires granite-block bottom treatment past "
                      + "2 ft of drop; MCDOT's 1.5:1 shaped-channel limit "
                      + "yields the same trigger over a 3-ft structure." },
      requires: ["pipes", "invUp", "invDn"],
      eval(m){
        const { out: adj } = graph(m);
        const res = [];
        for(const p of m.pipes){
          const inDn = num(p.dsInvert);
          if(!Number.isFinite(inDn)) continue;
          for(const d of (adj[p.toId] || [])){
            const outUp = num(d.usInvert);
            if(!Number.isFinite(outUp)) continue;
            const drop = inDn - outUp;
            if(drop <= T.junctionDropWarnFt) continue;
            res.push(finding(this, "warn", structTarget({ structureId: p.toId }),
              "Inbound invert " + inDn.toFixed(2) + " drops "
                + drop.toFixed(2) + " ft to outbound invert "
                + outUp.toFixed(2) + " — confirm a drop structure or "
                + "energy dissipation is provided.",
              "≤ " + T.junctionDropWarnFt.toFixed(2) + " ft without a drop structure",
              drop.toFixed(2) + " ft"));
          }
        }
        return res;
      } },

    { id: "RCP-001", category: "recompute", title: "Stored design Q diverges from recomputed",
      citation: { source: "engine fidelity", section: "—",
                  note: "Spec 8a calc engine is the reference." },
      requires: ["pipes", "recomputed"],
      eval(m, rc){ return compare(this, "Design Q", "cfs", "rel",
        T.rcpRelWarn, T.rcpRelFail, pipePairs(m, rc, "designQ")); } },

    { id: "RCP-002", category: "recompute", title: "Stored full-flow capacity diverges from recomputed",
      citation: { source: "engine fidelity", section: "—",
                  note: "Manning's full-flow capacity." },
      requires: ["pipes", "recomputed"],
      eval(m, rc){ return compare(this, "Qfull", "cfs", "rel",
        T.rcpRelWarn, T.rcpRelFail, pipePairs(m, rc, "qFull")); } },

    { id: "RCP-003", category: "recompute", title: "Stored velocity diverges from recomputed",
      citation: { source: "engine fidelity", section: "—", note: "—" },
      requires: ["pipes", "recomputed"],
      eval(m, rc){ return compare(this, "Velocity", "fps", "rel",
        T.rcpRelWarn, T.rcpRelFail, pipePairs(m, rc, "velocity")); } },

    { id: "RCP-004", category: "recompute", title: "Stored time of concentration diverges from recomputed",
      citation: { source: "engine fidelity", section: "—",
                  note: "TR-55 segmental Tc." },
      requires: ["drainage", "recomputed"],
      eval(m, rc){ return compare(this, "Tc", "min", "abs",
        T.rcpTcWarnMin, T.rcpTcFailMin, drainagePairs(m, rc, "tc")); } },

    { id: "RCP-005", category: "recompute", title: "Stored rainfall intensity diverges from recomputed",
      citation: { source: "engine fidelity", section: "—",
                  note: "Intensity from the stated source at the stated Tc." },
      requires: ["drainage", "recomputed"],
      eval(m, rc){ return compare(this, "Intensity", "in/hr", "rel",
        T.rcpRelWarn, T.rcpRelFail, drainagePairs(m, rc, "intensity")); } },

    { id: "RCP-006", category: "recompute", title: "Stored HGL elevation diverges from recomputed",
      citation: { source: "engine fidelity", section: "—",
                  note: "HEC-22 EGL walk with d/s crown floor (Spec 6)." },
      requires: ["pipes", "recomputed"],
      eval(m, rc){ return compare(this, "HGL", "ft", "ft",
        T.rcpHglWarnFt, T.rcpHglFailFt, pipePairs(m, rc, "hgl")); } },

    { id: "CHK-001", category: "checklist", title: "Project name, designer, or date missing",
      citation: { source: PGCO, section: "General", note: "—" },
      requires: [],
      eval(m){
        const rs = m.rainfallSettings || {};
        const blanks = [];
        if(!String((m.config && m.config.projectName) || "").trim()){
          blanks.push("project name");
        }
        if(!String(rs["Designer"] || "").trim()) blanks.push("designer");
        if(!String(rs["Date"] || "").trim()) blanks.push("date");
        if(!blanks.length) return [];
        return [finding(this, "warn", projectTarget(),
          "Missing: " + blanks.join(", ") + ".",
          "all three populated", blanks.length + " blank")];
      } },

    { id: "CHK-002", category: "checklist", title: "Design return period not stated",
      citation: { source: PGCO, section: "General", note: "—" },
      requires: [],
      eval(m){
        const rs = m.rainfallSettings || {};
        const storm = String(rs["Design Storm"]
          || (m.hydraulics && m.hydraulics.pipeStorm) || "").trim();
        if(storm) return [];
        return [finding(this, "warn", projectTarget(),
          "No design storm / return period stated anywhere in the file.",
          "design storm stated", "(blank)")];
      } },

    { id: "CHK-003", category: "checklist", title: "Rainfall source not cited",
      citation: { source: PGCO, section: "Hydrology", note: "—" },
      requires: [],
      eval(m){
        const rs = m.rainfallSettings || {};
        const src = String(rs["Rainfall Source"] || "").trim();
        if(src) return [];
        return [finding(this, "warn", projectTarget(),
          "No rainfall source cited — intensity values cannot be "
            + "independently verified.",
          "source cited", "(blank)")];
      } },

    { id: "CHK-004", category: "checklist", title: "Structure has no type assigned",
      citation: { source: PGCO, section: "Structures", note: "—" },
      requires: ["structures"],
      eval(m){
        const out = [];
        for(const s of m.structures){
          if(String(s.type || "").trim()) continue;
          out.push(finding(this, "warn", structTarget(s),
            "No structure type assigned, so no junction-loss coefficient "
              + "can be selected.",
            "type assigned", "(blank)"));
        }
        return out;
      } },

    { id: "CHK-005", category: "checklist", title: "Pipe missing material or Manning's n",
      citation: { source: PGCO, section: "Storm Drain", note: "—" },
      requires: ["pipes"],
      eval(m){
        const out = [];
        for(const p of m.pipes){
          if(has(p.n)) continue;
          out.push(finding(this, "warn", pipeTarget(p),
            "No Manning's n stated, so capacity and velocity cannot be "
              + "verified.",
            "n stated", "(blank)"));
        }
        return out;
      } },

    { id: "CHK-006", category: "checklist", title: "Tailwater / outfall condition not stated",
      citation: { source: PGCO, section: "Outfall", note: "—" },
      requires: [],
      eval(m){
        const rs = m.rainfallSettings || {};
        const tw = String(rs["Tailwater Condition"] || "").trim();
        if(tw) return [];
        return [finding(this, "warn", projectTarget(),
          "No tailwater or outfall condition stated. The HGL walk was "
            + "recomputed assuming a free outfall at the terminal invert; "
            + "a submerged outfall would raise every elevation upstream.",
          "tailwater condition stated", "(blank — free outfall assumed)")];
      } },

    { id: "INT-001", category: "integrity", title: "Config toggle outside its valid enum",
      citation: { source: "template contract", section: "Config sheet",
                  note: "—" },
      requires: ["config"],
      eval(m){
        const out = [];
        for(const [key, allowed] of Object.entries(CONFIG_ENUMS)){
          const v = String(m.config[key] || "");
          if(allowed.includes(v)) continue;
          out.push(finding(this, "fail", projectTarget(),
            "Config." + key + " is \"" + v + "\", which the calculator "
              + "cannot interpret. Expected one of: " + allowed.join(", ")
              + ".",
            allowed.join(" | "), v || "(blank)"));
        }
        return out;
      } },

    { id: "INT-002", category: "integrity", title: "Unrecognized template contract version",
      citation: { source: "template contract", section: "Config B7",
                  note: "—" },
      requires: ["config"],
      eval(m){
        const v = num(m.config.contractVersion);
        if(KNOWN_CONTRACT_VERSIONS.includes(v)) return [];
        return [finding(this, "warn", projectTarget(),
          "Contract version " + (Number.isFinite(v) ? v : "(blank)")
            + " is not one this checker knows ("
            + KNOWN_CONTRACT_VERSIONS.join(", ") + "). Columns may have "
            + "moved, so every geometry finding below is suspect.",
          KNOWN_CONTRACT_VERSIONS.join(" | "),
          Number.isFinite(v) ? String(v) : "(blank)")];
      } },

    { id: "INT-003", category: "integrity", title: "HGL method inconsistent with the computed columns",
      citation: { source: "template contract", section: "Config B5",
                  note: "Spec 6 removed the both-end crown floor method; "
                      + "HEC-22 is the only method." },
      requires: ["config"],
      eval(m){
        const label = String(m.config.hglMethod || "");
        if(/hec[-\s]?22/i.test(label)) return [];
        return [finding(this, "warn", projectTarget(),
          "Config states HGL method \"" + label + "\". Spec 6 removed the "
            + "legacy both-end crown floor method; the computed columns in "
            + "this file were produced by HEC-22 regardless of this label, "
            + "so the label is stale.",
          "a HEC-22 method label", label || "(blank)")];
      } },
  ];

  /* ---- jurisdiction overlays ------------------------------------------
     Additive only (Spec 8b decision 10). An overlay may add rules; it may
     not remove one or lower a severity, because then a reviewer could make
     a design pass by changing a dropdown. The overlay test enforces this.
     Overlay ids are namespaced (PGC-###) so they never collide.
     Items a computation file cannot possibly answer are "info", not "warn"
     — a warn a reviewer can never clear is noise, and noise is how a
     reviewer learns to ignore the whole category (Spec 8b risk 3). */
  const OVERLAYS = {
    none: [],
    pgco: [
      { id: "PGC-001", category: "checklist",
        title: "Storm drain profile sheet referenced",
        citation: { source: PGCO, section: "Submission contents",
                    note: "PG County requires a profile sheet with the "
                        + "computation submission." },
        requires: [],
        eval(m){
          const rs = m.rainfallSettings || {};
          if(String(rs["Profile Sheet"] || "").trim()) return [];
          return [finding(this, "warn", projectTarget(),
            "No profile sheet reference recorded in the file. PG County "
              + "review expects the computations to cite the profile sheet "
              + "they correspond to.",
            "profile sheet referenced", "(blank)")];
        } },

      { id: "PGC-002", category: "checklist",
        title: "Outfall erosion protection noted",
        citation: { source: PGCO, section: "Outfall", note: "—" },
        requires: ["structures"],
        eval(m){
          const rs = m.rainfallSettings || {};
          if(String(rs["Outfall Protection"] || "").trim()) return [];
          const outfalls = m.structures.filter(s => s.type === "outfall");
          return outfalls.map(s => finding(this, "warn", structTarget(s),
            "No outfall erosion protection noted for this outfall.",
            "protection noted", "(blank)"));
        } },

      { id: "PGC-003", category: "checklist",
        title: "Utility conflict review noted",
        citation: { source: PGCO, section: "General", note: "—" },
        requires: [],
        eval(m){
          const rs = m.rainfallSettings || {};
          if(String(rs["Utility Review"] || "").trim()) return [];
          return [finding(this, "info", projectTarget(),
            "No utility conflict review recorded. This checker cannot "
              + "evaluate utility conflicts from the computation file; the "
              + "item is listed so it is not forgotten.",
            "utility review noted", "(blank)")];
        } },
    ],
  };

  const api = { CATALOG_VERSION, rules, run, runOne,
                AVAILABILITY, OVERLAYS, THRESHOLDS: T, _num: num };
  if(typeof window !== "undefined") window.__qaqcRules = api;
  if(typeof module !== "undefined" && module.exports) module.exports = api;
})();
