# Release gates

A category analyst has monthly product revenue and units. Compare matched direct and adjacent chained Törnqvist with fixed-window GEKS-T (CCDI). Explain the terminal chain minus GEKS log gap by SKU and step. Diagnose each SKU removal after reweighting and show revisions from adding the last month. No claims about a true cost of living.

| Check | Pass condition |
|---|---|
| Behaviour | Equal endpoints with identical baskets return 100 direct and GEKS, expose nonzero chain drift on promotion example. Show a turnover counterexample to interpreting all gaps as bias. Never silently impute missing matches. |
| Arithmetic | Reconcile SKU and step sums to within 1e-9 in natural log units. Independent Python direct recalculation on ≥100 seeded panels including churn, all exclusions and broken matches, max log error ≤1e-9. |
| Comparison | Same CSV on one CPU with 192 MiB V8 old space, 30 s per method. Compare all removals with full recomputation at ≥3 sizes, include small-input overhead. Require agreement and speedup at largest comparison. Stress 24 months × 5000 products within 10 s. |
| Robustness | Reject deliberate corrupt inputs and altered output. Test permutations, unit and currency changes, near-total expenditure concentration, sparse links and constant prices. |
| Product | Local CSV to usable artifact via CLI and bilingual static page. Verify keyboard, four widths including phone, reload, import, invalid state, downloads, resources, accessible controls, offline computation, console and screenshots on Chromium. |
| Release | Review complete code and product separately. Extract ZIP to empty directory and rerun checks. Rebuild identical ZIP. Inspect rights, privacy, history and both allowlists. Verify deployed assets and behaviour before adding the live link. |

Any failed core gate blocks acceptance. Publication is tracked independently.
