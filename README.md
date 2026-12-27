# TillDrift

[Open TillDrift](https://loaff123.github.io/tilldrift/) · [简体中文](#简体中文)

Five coffees finish at exactly the same prices and volumes they started with. A chained price index still ends at **88.54** on a base of 100. Which promotion left the largest mark?

TillDrift compares direct, chained and fixed-window GEKS-Törnqvist indices on monthly sales. A category analyst can trace the gap to specific product and month pairs, then remove a product and recompute the weights. Data are processed locally. There is no app server, analytics service or runtime package.

## First audit

With Node 24, run a complete example on 612 observations from the US Energy Information Administration.

```sh
node cli.mjs audit examples/power.csv
```

Look for `gap` near −0.00175219. With January 2024 at 100, December is 104.03 chained and 104.22 GEKS-T. The gap is **−0.1752 log points**. Here each item is a state or DC. Monthly revenue per MWh reflects usage and customer mix as well as prices. This exercise does not measure household inflation.

```sh
node cli.mjs export examples/power.csv results
node cli.mjs check examples/power.csv results
node cli.mjs trace examples/sale.csv Espresso
node --test test.mjs
```

Use a new output directory. Check recomputes and compares the four files byte for byte. For the interactive version, serve only the standalone build from a fresh folder.

```sh
python3 release.py --site preview/tilldrift
python3 -m http.server 8000 --bind 127.0.0.1 --directory preview
```

Open [the local audit](http://127.0.0.1:8000/tilldrift/). Try **Trace item** on the synthetic coffee promotion. Espresso's weight fell from 35.4% on the way down to 15.6% on the way up. Removing it narrows the gap from −12.17 to −3.00 log points. Try House too. Its price never changes and its contribution is zero, yet removing it widens the gap to −15.07. In **Product turnover**, removing Core breaks a comparison. Look at **Pairs** to see the spending at stake.

## Your own data

```csv
month,sku,units,revenue
2024-12,A,10,30
2024-12,B,10,10
2025-01,A,10,60
2025-01,B,10,10
```

- Use unquoted UTF-8 with this header, LF or CRLF and one observation per product and month. Preaggregate transactions. Leave out absent items. Keep pack size, quality and currency consistent.
- Provide 2–24 consecutive months (years 1000–9999), ≤5,000 unique items and ≤8,000,000 bytes. IDs match `[A-Za-z0-9][A-Za-z0-9._-]{0,39}`. Positive units and revenue accept up to ten integer digits and four decimal places, maximum 1 billion each. No returns or zeros.
- Every pair of months must share at least one item. Coverage reports the matched spending share in each month. Sparse matches can dominate results even when every pair passes.
- `audit.json` contains the series, prices, contributions, broken pairs and exclusions. `months.csv` includes the prior window and step gaps. `items.csv` compares additive and reweighted effects. `links.csv` contains bilateral matches. `trace` prints the links for one item. Treat exports as sensitive if your input is sensitive.
- Exports use natural logs for changes. Convert an index log `x` to `100 × exp(x)`. A log point is 0.01 natural log units. Missing values are empty CSV cells or JSON nulls. Tables round independently.

See [the technical report](REPORT.md) for the equations, verification, benchmarks, provenance and limits, and [acceptance criteria](ACCEPTANCE.md) for the release gates. The window uses all its months, so adding data can revise earlier estimates. No seasonal adjustment, quality matching, rolling splice or official CPI construction is attempted.

## Rights

Original code and writing © 2026 loaff123. All rights reserved. No open source licence is granted. The US EIA data are public domain under [EIA reuse terms](https://www.eia.gov/about/copyrights_reuse.php). Source is the US Energy Information Administration, December 2026 workbook, 2024 monthly residential observations. Coffee and turnover inputs are synthetic. Test dependencies retain their own licences.

## 简体中文

五款咖啡期末的价格和销量都回到了起点，但以 100 为基期的连锁指数只回到 **88.54**。TillDrift 对比直接、逐月连锁与固定窗口 GEKS-Törnqvist 指数，将差距拆到商品和月份，再逐款剔除并重新计算支出权重。数据在当前设备上处理。

**真实案例**　使用 Node 24 运行 `node cli.mjs audit examples/power.csv`，即可复算美国能源信息署 2024 年 50 个州与华盛顿特区共 612 条住宅售电记录。以 1 月为 100，12 月连锁指数为 104.03，GEKS-T 为 104.22，相差 −0.1752 对数点。地区平均售电单价也受用量和用户结构影响，不能直接当作居民通胀率。

**交互体验**　按上方命令启动静态页面，切换为简体中文。先在模拟咖啡案例中点击“查看单品”。Espresso 降价时权重为 35.4%，涨价时仅为 15.6%，剔除后差距从 −12.17 缩至 −3.00 对数点。House 的价格始终不变，贡献为零，剔除后差距反而扩大到 −15.07。在商品换代案例中，尝试剔除 Core，查看失去匹配的月份。

**输入与复现**　按上方 CSV 示例准备连续 2–24 个月、最多 5000 个商品、8 MB 以内的 UTF-8 文件。每个商品每月一行，销量与销售额均为正数，不超过十亿，最多四位小数。保持币种和规格一致，缺席商品省略。任意两个月均须有共同商品。使用 `export` 导出四份报告，`check` 重算核对，`trace` 查看单品权重，`node --test test.mjs` 运行回归测试。导出变化量以自然对数表示，乘 100 即为对数点。新增月份可能修订历史结果。

[技术报告](REPORT.md)包含算法、复现、失败案例、实测和数据来源。工具不做质量调整、季节调整或滚动拼接。原创代码和文字保留所有权利，美国能源信息署数据属公有领域。
