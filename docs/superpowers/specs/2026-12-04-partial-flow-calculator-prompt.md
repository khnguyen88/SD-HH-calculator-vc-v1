# Partial-Flow Pipe Calculator — original request (verbatim)

**Date:** 2026-12-04. Saved at the user's request for future reuse.
Design spec: `2026-12-04-partial-flow-calculator-design.md` (same folder).

Clarifications given during brainstorming:
- Hosting: same repo, new folder `partial-flow-calculator/`, deployed as
  `partial-flow.html` on the existing gh-pages site.
- Manning's n: constant with depth (no Camp variable-n curve).

---

> can you create me a standalone HTML calculator for partiallly full storm pipe
> drain? it can be separate from the other calculator and template, its its own
> standalone, but i want it to have its own separate gh-pages.
>
> i need circular, elliptical, and rectangular pipes. I will input design Q,
> upstream and downstream invert, pipe length, number of pipes, pipe size/series,
> shape, and material.
>
> calculate the full-flow and partial-flow hydraulics using manning's equation,
> including velocity, capacity, flow depth, y/D, area, wetted perimeter, and
> hydraulic radius.
>
> i also want a Q/Qfull and V/Vfull vs y/D chart so I can quickly determine
> partial-flow depth. I want you to convert those chart into a easy look up table
> with an option for interpolation if I enter Vpartial or Qpartial. Make each a
> separate tab.
>
> please show the calculations step-by-step with the actual numbers subtituded
> into the equation, and including a trial-iteration table showing the calculated
> normal depth is determined for circular and elliptical, i can mathematically for
> retangular pipes it can be calculated easier.
>
> Make it a single professional looking html file that works offline, but also
> deploy it on github pages. include it in the readme.md so that any user can
> look it up. and save this prompt or description for future use.
