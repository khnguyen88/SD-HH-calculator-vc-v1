// Spec: docs/superpowers/specs/2026-11-30-visualizer-examples-view-design.md
// Pure DOM renderers. Take the engine + a DOM helper (el) + a number
// formatter (fmt) as parameters so there are no globals and the module
// is testable with any compatible stand-ins.
(function(){
  "use strict";

  // Placeholder; the real implementation lands in Task 3.
  function renderExample(example, engine, el, fmt){
    return el("section", { class: "example-section",
      "data-example-id": example.id }, [
      el("h2", { class: "example-title" }, example.label),
      el("div", { class: "example-pending" },
        "(renderer not yet wired — Task 3+)"),
    ]);
  }

  function renderExamplesView(engine, el, fmt){
    const exs = (window.__examplesData && window.__examplesData.EXAMPLES) || [];
    const wrap = el("section", { id: "examplesView" });
    for (const ex of exs) {
      wrap.appendChild(renderExample(ex, engine, el, fmt));
    }
    return wrap;
  }

  if (typeof window !== "undefined") {
    window.__examplesRenderer = { renderExample, renderExamplesView };
  }
})();
