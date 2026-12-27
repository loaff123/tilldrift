"""Independent decimal cross-check of TillDrift against literal pairwise definitions."""
from decimal import Decimal, localcontext
import json
from math import isfinite
from pathlib import Path
from random import Random
import subprocess
import sys

SEED = 701257
LIMIT = 1e-9


def panels():
    rng = Random(SEED)
    for case in range(150):
        mode = case % 6
        months = rng.randint(5, 10)
        count = rng.randint(3, 11)
        rows = {}
        for i in range(months):
            month = f"{2024 + (i + 9) // 12}-{(i + 9) % 12 + 1:02}"
            rows[month] = basket = {}
            for k in range(count):
                if mode == 1 and k and rng.random() < 0.58:
                    continue
                # Every pair matches, but no product spans the whole window.
                if mode == 2 and (i % count == k or k >= months):
                    continue
                # Only months 1 and 3 need SKU P0 for a nonempty intersection.
                if mode == 3 and k and ((i == 1 and k % 2 == 0) or (i == 3 and k % 2)):
                    continue
                units = rng.randint(1, 2000)
                revenue = rng.randint(1, 100000)
                if mode == 4:
                    revenue = 10**9 if k == 0 else rng.randint(1, 9)
                    units = rng.choice([1, 10**9])
                basket[f"P{k}"] = units, revenue
            if mode == 5 and i == months - 1:
                rows[month] = rows[min(rows)].copy()
        yield rows


def csv_text(rows):
    return "month,sku,units,revenue\n" + "".join(
        f"{month},{sku},{units},{revenue}\n"
        for month, basket in rows.items()
        for sku, (units, revenue) in basket.items()
    )


def recalculate(data, products):
    """Build all directed links afresh, then average two-leg paths via each month."""
    links = {}
    for a, left in data.items():
        for b, right in data.items():
            shared = sorted(left.keys() & right.keys())
            if not shared:
                return None
            ls = sum(left[k][0] for k in shared)
            rs = sum(right[k][0] for k in shared)
            links[a, b] = {
                k: (left[k][0] / ls + right[k][0] / rs) *
                   (right[k][1] - left[k][1]) / 2
                for k in shared
            }
    months = list(data)
    first = months[0]
    series = []
    chain = dict.fromkeys(products, Decimal(0))
    for i, month in enumerate(months):
        if i:
            for k, amount in links[months[i - 1], month].items():
                chain[k] += amount
        geks = {
            k: sum(links[first, via].get(k, 0) + links[via, month].get(k, 0)
                   for via in months) / Decimal(len(months))
            for k in products
        }
        series.append(dict(month=month, direct=sum(links[first, month].values()),
                           chain=sum(chain.values()), geks=sum(geks.values())))
    return series, {k: chain[k] - geks[k] for k in products}


def expected(rows):
    data = {
        month: {k: (Decimal(r), (Decimal(r) / q).ln())
                for k, (q, r) in basket.items()}
        for month, basket in rows.items()
    }
    products = sorted(set().union(*data.values()))
    series, gaps = recalculate(data, products)
    prior = recalculate(dict(list(data.items())[:-1]), products)[0]
    for i, row in enumerate(series):
        row['prior'] = prior[i]['geks'] if i < len(prior) else None
    steps = [
        dict(month=b['month'], gap=b['chain'] - a['chain'] - b['geks'] + a['geks'])
        for a, b in zip(series, series[1:])
    ]
    items = []
    for sku in products:
        reduced = {m: {k: v for k, v in basket.items() if k != sku}
                   for m, basket in data.items()}
        check = recalculate(reduced, [k for k in products if k != sku])
        without = None if check is None else sum(check[1].values())
        items.append(dict(sku=sku, gap=gaps[sku], without=without))
    return dict(series=series, items=items, steps=steps, gap=sum(gaps.values()))


def verify():
    tests = list(panels())
    if '--examples' in sys.argv:
        tests = []
        for name in ('sale', 'power', 'switch'):
            rows = {}
            path = Path(__file__).parent / 'examples' / (name + '.csv')
            for line in path.read_text(encoding='utf8').splitlines()[1:]:
                m, sku, q, v = line.split(',')
                rows.setdefault(m, {})[sku] = Decimal(q), Decimal(v)
            tests.append(dict(sorted(rows.items())))
    raw = subprocess.check_output(
        ['node', str(Path(__file__).with_name('bridge.mjs'))],
        input=json.dumps([csv_text(t) for t in tests]), text=True, timeout=60)
    actual = json.loads(raw)
    errors = []
    broken = exclusions = 0

    def compare(path, ref, value):
        if isinstance(ref, dict):
            for key, child in ref.items():
                compare(f"{path}.{key}", child, value[key])
        elif isinstance(ref, list):
            for i, (a, b) in enumerate(zip(ref, value, strict=True)):
                compare(f"{path}[{i}]", a, b)
        elif isinstance(ref, Decimal):
            if type(value) not in (int, float) or not isfinite(value):
                raise ValueError((path, ref, value))
            diff = abs(float(ref) - value)
            if diff > LIMIT:
                raise ValueError((path, ref, value, diff))
            errors.append(diff)
        elif value != ref:
            raise ValueError((path, ref, value))

    with localcontext() as ctx:
        ctx.prec = 45
        for i, (panel, result) in enumerate(zip(tests, actual, strict=True)):
            ref = expected(panel)
            result['items'].sort(key=lambda row: row['sku'])
            compare(f'case[{i}]', ref, result)
            exclusions += len(ref['items'])
            broken += sum(row['without'] is None for row in ref['items'])
    print(json.dumps(dict(seed=SEED, panels=len(tests), removals=exclusions,
                          broken=broken, numeric_checks=len(errors),
                          max_log_error=max(errors), limit=LIMIT)))


if __name__ == '__main__':
    verify()
