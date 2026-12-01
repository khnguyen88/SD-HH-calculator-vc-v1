// Spec: docs/superpowers/specs/2026-12-01-references-tables-design.md
// Pure data: external document references with public URLs.
// No DOM, no engine calls.
(function(){
  "use strict";

  const REFERENCES = [
    { doc: "FHWA HEC-22 (4th ed., 2024) — Urban Drainage Design Manual",
      section: "Table 9.4 (k_Ah values)",
      url: "https://www.fhwa.dot.gov/engineering/hydraulics/pubs/24006/hif24006.pdf",
      usedIn: "junction k_Ah (controlling-angle rule)" },
    { doc: "FHWA HDS-5 (3rd ed., 2012) — Hydraulic Design of Highway Culverts",
      section: "Chart 24 (elliptical partial flow)",
      url: "https://www.fhwa.dot.gov/engineering/hydraulics/library_arc.cfm?pub_number=7&id=13",
      usedIn: "elliptical equivalent-D approximation (TABLE46 proxy below)" },
    { doc: "MDSHA Drainage Manual (Sept 2023)",
      section: "Ch. 5 §5.3.4, p. 5-26, Fig. 5-8",
      url: "https://www.roads.maryland.gov/OPPEN/DrainageManual.pdf",
      usedIn: "controlling-angle rule (smaller-Lv default)" },
    { doc: "MCDOT Drainage Manual (Revised Final June 2014)",
      section: "§4.3.2.3, p. 46",
      url: "https://www.montgomerycountymd.gov/dot-dte/",
      usedIn: "controlling-angle rule (mirrors MDSHA)" },
    { doc: "PG County SWM Design Manual (Sept 30, 2014)",
      section: "Ch. 8 §8.2.1; checklist C-19 / G-8 / G-9 / C-20 / C-21 / H-6 / L-4 / I-2",
      url: "https://www.princegeorgescountymd.gov/departments-offices/dpie",
      usedIn: "QA/QC overlay (PGC-* rules); junction example alt citation" },
  ];

  if (typeof window !== "undefined") {
    window.__referencesData = { REFERENCES };
  }
})();
