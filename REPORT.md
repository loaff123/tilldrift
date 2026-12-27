# TillDrift technical note

## Question and scope

A supermarket promotion changes both the unit value and the quantity purchased. Returning the price to normal under a different expenditure share can leave a residue in an index chained month by month. The [ONS scanner data discussion](https://www.ons.gov.uk/economy/inflationandpriceindices/methodologies/howmultilateralindexmethodshelpusunderstandgroceryscannerdata) explains chain drift and product churn. Its [aggregation methods](https://www.ons.gov.uk/economy/inflationandpriceindices/methodologies/alternativedataaggregatesinconsumerprices) cover GEKS-T and mean splicing. [PriceIndices](https://stat.ethz.ch/CRAN/web/packages/PriceIndices/PriceIndices.pdf) offers CCDI and multiple extension methods in R.

This tool isolates one fixed window. It links method disagreement, match coverage, per-item attribution and reweighted deletion in one offline audit. Demand for that particular workflow remains a hypothesis. No market-wide novelty, user-study result or superior official estimator is claimed.

## Method

Let `v` denote revenue, `q` units and `p = v/q`. In a pair of months `a,b` restrict each expenditure denominator to the same observed item intersection. Write `s(a,k)` and `s(b,k)` for these link-specific shares. Record both matched totals divided by full month spend as coverage. Require every pair to overlap. The bilateral log change is

```text
L(a,b) = sum over k of 0.5 × (s(a,k) + s(b,k)) × ln(p(b,k) / p(a,k))
D(t)   = L(0,t)
C(t)   = sum of L(i-1,i) for i from 1 through t
G(t)   = mean over all months j of [L(0,j) + L(j,t)]
gap    = C(T-1) - G(T-1)
```

L is antisymmetric. G is a difference of mean incoming log links, so comparisons are transitive within the chosen window. Adding a month changes those means. Revision is G with the new month minus G without it for each shared date. No splice is applied. Equal endpoint prices **and identical endpoint quantities and items** imply G ends at zero in logs. Equal prices alone need not imply that result. When composition changes, interpret the gap as a method difference.

The gap decomposes by time into adjacent L minus the corresponding change of G. For product attribution, each forward link `i < j` has coefficient

```text
1[j=i+1] - (1[i=0] + 1[j=T-1])/T
```

Multiply that coefficient by each matched item's bilateral term, then sum by product. Both decompositions must balance to 1e-9 log units. A product absent from a pair has no term. Trace shows all links used by the terminal chain or two-leg paths, with their shares. Gap units in the interface are 100 times the natural-log difference, distinct from a percent change.

For deletions, a matched term influences the weights of every remaining product. Build prefix and suffix totals for both expenditures and both expenditure-weighted log sums. Combining the two sides bypasses the omitted item, avoiding cancellation from subtracting a large item. Accumulate the weighted change from the original link for each deletion. A singleton match invalidates its sole product's deletion even on an interior link with zero coefficient, since the full window could no longer be audited. This strict requirement deliberately rules out indirect-only links.

With T months and K items the pass takes O(T² K) time after sorting and O(T K + T²) storage including output, versus O(T² K²) for recalculating every omission. `engine.mjs` shares the calculation between CLI and browser. `io.mjs` defines exports. `chart.mjs` and `app.mjs` handle visualisation, file input, scenarios and keyboard controls. Large files compute synchronously and can pause the UI. Timings below measure the engine with parsing, excluding UI and report serialisation.

## Evidence

- [Synthetic coffee promotion](examples/sale.csv) returns to 100 direct and GEKS-T, while the chain ends at 88.54. [Espresso](evidence/espresso.csv) contributes about −16.65 log points on the way down and +7.35 on the way back. Its net GEKS-T term cancels. House has zero contribution but affects weights.
- [Synthetic turnover](examples/switch.csv) has only Core in common at the endpoints. The direct comparison is flat, yet the method gap is +3.85 log points. Deleting Core leaves no first-to-last comparison. No zero or invented price fills the hole.
- [Residential electricity](examples/power.csv) yields [December index logs](evidence/power.csv) of 0.041809 direct, 0.039549 chained and 0.041301 GEKS-T. Texas contributes +0.0621 log points. The gap changes from −0.1752 to −0.2989 when it is omitted. Effects include state mix, seasonality, usage and tariff changes. No causal or official interpretation follows.
- [Independent cross-check](evidence/reference.json) uses Python Decimal at 45 digits, directed links, literal two-leg paths and a full recalculation for each deletion. Seed 701257, 150 generated panels, 1,055 removals, 55 broken comparisons, 7,400 numeric checks. Maximum absolute log error 1.67 × 10⁻¹⁴ or less. [Three supplied panels](evidence/examples.json) add 60 removals, one broken comparison and 236 checks within 7.34 × 10⁻¹⁷.
- Thirteen Node tests include four deliberately altered reports, a duplicate row, formula-like IDs, unsupported formats, absent months, time ordering, unit and currency changes and extreme revenue concentration. Byte comparison tests file integrity. Independent arithmetic tests the method.

### Speed and limits

[Measured medians](evidence/times.json) on Linux x86-64, AMD EPYC 9V74, Node 24.22.3, one logical CPU and 192 MiB V8 old-space limit. Each method parses the same 12-month CSV, with 18% random absence probability except for two persistent items, seed 1759. One warm-up each and six alternating-order trials. The baseline computes only the required deletion gaps by rescanning every pair using native logs. The accelerated pass also emits diagnostics. Both are checked against a 30 s budget per run and a 1e-9 absolute log tolerance. Maximum difference below 8.1 × 10⁻¹⁶.

| Items | Full recalculation, ms | Shared pass, ms | Full / shared |
|---:|---:|---:|---:|
| 5 | 0.145 | 0.326 | 0.44 |
| 40 | 2.042 | 0.737 | 2.77 |
| 160 | 23.415 | 2.601 | 9.00 |
| 640 | 423.553 | 8.653 | 48.95 |

The simple method won on five items. These short timings vary with JIT and host load. The [separate stress run](evidence/stress.json) evaluated 120,000 rows, 276 pairs, 5,000 exclusions in 472 ms, process high-water RSS 131,388 KiB. Old space limits only part of process memory. No full 5,000-item brute force timing was attempted.

### Failures found in review

1. The September step in the EIA export differed by about 7 × 10⁻¹⁸ between native Node and Chromium logarithms. A deterministic binary reduction now expresses the residual via 2 atanh(z) through degree 23, |z| ≤ 0.172. The first omitted term and tail are bounded by `2 × 0.172^25 / (25 × (1 − 0.172²))` before floating-point rounding. Cross-engine byte equality is checked on the supplied downloads.
2. A 24-month synthetic chain with changing matched items exceeded log 1,000. Exponentiation overflowed. The plot switches to changes in log points for large ranges, with scientific notation for extreme levels. Forward and reverse cases are in the tests.
3. A 40-character identifier overflowed a phone viewport after exclusion. Long labels now wrap, the first column stays visible during horizontal scroll and the scenario text updates after removal. Browser checks include 320 px, keyboard navigation, labelled controls, horizontal scrolling regions, reload, both languages, invalid input, offline recomputation, downloads and resource errors. Chromium viewports do not establish physical-device usability, screen reader compatibility or formal WCAG compliance.

## Reproduction

Run from a fresh copy with the versions in `runtime.lock`. Supply a Chromium executable called `chromium`. All numeric checks and examples run offline. Only the browser tests require the packages pinned in `requirements.txt`. Use an available CPU number in place of 0 if necessary.

```sh
set -eu
out=$(mktemp -d)
python3 -m venv "$out/venv"
py="$out/venv/bin/python"
"$py" -m pip install -r requirements.txt
"$py" -m pip check
node --test test.mjs
node cli.mjs demo | cmp - evidence/demo.json
node cli.mjs trace examples/sale.csv Espresso | cmp - evidence/espresso.csv
node cli.mjs export examples/power.csv "$out/power"
node cli.mjs check examples/power.csv "$out/power"
cmp "$out/power/months.csv" evidence/power.csv
"$py" -I -B reference.py
"$py" -I -B reference.py --examples
taskset -c 0 node --max-old-space-size=192 benchmark.mjs
taskset -c 0 node --max-old-space-size=192 benchmark.mjs --stress
"$py" -B browser.py "$out/screens"
"$py" -I -B release.py "$out/TillDrift.zip"
```

The archive uses only the explicit allowlist and contains an internal checksum manifest. The static site has eight files. Playwright (Apache-2.0), greenlet (MIT and PSF-2.0), pyee (MIT) and typing_extensions (PSF-2.0) are installed separately for verification. No library code, browser binaries or fonts are bundled.

## Data provenance

US Energy Information Administration, [monthly sales and revenue](https://www.eia.gov/electricity/data/eia861m/), December 2026 file. [Workbook](https://www.eia.gov/electricity/data/eia861m/xls/sales_revenue.xlsx) last modified 18 December 2026, SHA-256 `7e02418e61b9a0733f900e1cacf7ee0998b854a37328194ccfdae4bf45a4ddfd`. This rolling URL can change. Use the bundled snapshot for reproduction. On the matching workbook, `python3 extract.py sales_revenue.xlsx > power.csv` selects Monthly-States, 2024, residential sales in MWh and revenue in thousands of dollars, rounded to two decimal places. District of Columbia is included and national totals are excluded. Price units are thousands of dollars per MWh. Original data are public domain under [EIA terms](https://www.eia.gov/about/copyrights_reuse.php). Analysis and translations are independent.
