"""Merge benchmark shards into a Markdown summary and an SVG chart (paired base vs candidate)."""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
import statistics
from xml.sax.saxutils import escape

METRICS = [
    ("total", "energyImpact", "Energy Impact", "all processes"),
    ("total", "wakeupsPerSecond", "Wakeups/s", "all processes"),
    ("total", "cpuPercent", "CPU %", "all processes"),
    ("renderer", "energyImpact", "Energy Impact", "renderer"),
    ("renderer", "wakeupsPerSecond", "Wakeups/s", "renderer"),
    ("renderer", "cpuPercent", "CPU %", "renderer"),
]
BASE_COLOR = "#257de0"
CANDIDATE_COLOR = "#f47230"
TEXT = "#191919"
TEXT_SECONDARY = "#666666"
GRID = "#e6e6e6"
SURFACE = "#ffffff"


def value(result: dict, scope: str, key: str) -> float | None:
    if scope == "total":
        return result["total"][key]
    role = result["byRole"].get(scope)
    return role[key] if role else None


def wilcoxon_signed_rank(differences: list[float]) -> float:
    """Exact two-sided p of the Wilcoxon signed-rank test (zeros dropped, ties get average ranks)."""
    nonzero = [d for d in differences if d != 0]
    n = len(nonzero)
    if n == 0:
        return 1.0
    ordered = sorted(range(n), key=lambda i: abs(nonzero[i]))
    ranks = [0.0] * n
    i = 0
    while i < n:
        j = i
        while j + 1 < n and abs(nonzero[ordered[j + 1]]) == abs(nonzero[ordered[i]]):
            j += 1
        for k in range(i, j + 1):
            ranks[ordered[k]] = (i + j) / 2 + 1
        i = j + 1
    doubled = [round(r * 2) for r in ranks]
    w_plus = sum(d for d, x in zip(doubled, nonzero) if x > 0)
    # Distribution of the positive rank sum over all 2^n sign assignments.
    counts = {0: 1}
    for rank in doubled:
        nxt = dict(counts)
        for total, count in counts.items():
            nxt[total + rank] = nxt.get(total + rank, 0) + count
        counts = nxt
    all_signs = 2 ** n
    lower = sum(c for t, c in counts.items() if t <= w_plus) / all_signs
    upper = sum(c for t, c in counts.items() if t >= w_plus) / all_signs
    return min(1.0, 2 * min(lower, upper))


def collect(paths: list[Path]) -> tuple[list[dict], dict]:
    pairs, meta = [], {}
    for path in sorted(paths):
        data = json.loads(path.read_text())
        meta = {"refs": data["refs"], "protocol": data["protocol"], "host": data["host"]}
        for pair in data["pairs"]:
            if pair["base"]["valid"] and pair["candidate"]["valid"]:
                pairs.append({"shard": data["shard"], **pair})
    if not pairs:
        raise SystemExit("no complete pair")
    return pairs, meta


def analyze(pairs: list[dict]) -> list[dict]:
    rows = []
    for scope, key, title, subject in METRICS:
        complete = [(value(p["base"], scope, key), value(p["candidate"], scope, key)) for p in pairs]
        complete = [(b, c) for b, c in complete if b is not None and c is not None]
        if not complete:
            continue
        base = [b for b, _ in complete]
        candidate = [c for _, c in complete]
        base_median = statistics.median(base)
        candidate_median = statistics.median(candidate)
        rows.append({
            "scope": scope, "key": key, "title": title, "subject": subject,
            "base": base, "candidate": candidate, "n": len(complete),
            "baseMedian": base_median, "candidateMedian": candidate_median,
            "change": (candidate_median / base_median - 1) if base_median else None,
            "pairedMedianDiff": statistics.median(c - b for b, c in complete),
            "p": wilcoxon_signed_rank([c - b for b, c in complete]),
        })
    return rows


def fmt(number: float) -> str:
    return f"{number:.1f}" if abs(number) >= 10 else f"{number:.2f}"


def fmt_change(change: float | None) -> str:
    return "n/a" if change is None else f"{change * 100:+.1f}%"


def markdown(rows: list[dict], meta: dict, pairs: list[dict], run_url: str) -> str:
    protocol = meta["protocol"]
    shards = sorted({p["shard"] for p in pairs})
    lines = [
        "## Idle energy proxies: base vs candidate",
        "",
        f"- base: `{meta['refs']['base']}`",
        f"- candidate: `{meta['refs']['candidate']}`",
        f"- {len(pairs)} complete pairs from {len(shards)} macOS runners ({meta['host']['model']}). Each pair runs both "
        f"builds back to back on the same VM, alternating which build runs first.",
        f"- Each trial uses a fresh profile, opens a plain-text file with the editor focused, settles "
        f"{protocol['settleSeconds']:.0f} s, then samples {protocol['idleSeconds']} s with `{protocol['sampler']}`.",
        "- Values are means per trial; the table shows medians over trials. p is a two-sided exact Wilcoxon "
        "signed-rank test over the pairs. These are proxies, not joules: hosted runners have no power counters.",
        "",
        "| Metric | Processes | Base | Candidate | Change | Paired median diff | p |",
        "| --- | --- | --- | --- | --- | --- | --- |",
    ]
    for row in rows:
        lines.append(f"| {row['title']} | {row['subject']} | {fmt(row['baseMedian'])} | {fmt(row['candidateMedian'])} | "
                     f"{fmt_change(row['change'])} | {row['pairedMedianDiff']:+.2f} | {row['p']:.3f} |")
    if run_url:
        lines += ["", f"Run: {run_url}"]
    return "\n".join(lines) + "\n"


def nice_scale(value: float) -> tuple[float, int]:
    """A round tick step (1, 2, 2.5 or 5 x 10^k) and the tick count that covers ``value``."""
    if value <= 0:
        return 1.0, 4
    raw = value / 4
    magnitude = 10 ** math.floor(math.log10(raw))
    step = next(m * magnitude for m in (1, 2, 2.5, 5, 10) if raw <= m * magnitude)
    return step, max(1, math.ceil(value / step - 1e-9))


def tick(value: float) -> str:
    return f"{value:.10g}"


def svg(rows: list[dict], base_label: str, candidate_label: str) -> str:
    columns, panel_w, panel_h, top = 3, 360, 260, 56
    width = columns * panel_w + 40
    height = top + panel_h * ((len(rows) + columns - 1) // columns) + 16
    out = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}" '
        f'font-family="-apple-system, Segoe UI, Helvetica, Arial, sans-serif">',
        f'<rect width="{width}" height="{height}" fill="{SURFACE}"/>',
        f'<text x="20" y="28" font-size="17" font-weight="600" fill="{TEXT}">Idle energy proxies per trial, macOS runner '
        f'(lower is better)</text>',
        f'<text x="20" y="46" font-size="12" fill="{TEXT_SECONDARY}">Dots are trials, the bar is the median. '
        f'p: two-sided Wilcoxon signed-rank test over paired trials.</text>',
    ]
    for index, row in enumerate(rows):
        x0 = 20 + (index % columns) * panel_w
        y0 = top + (index // columns) * panel_h
        plot_left, plot_right = x0 + 52, x0 + panel_w - 24
        plot_top, plot_bottom = y0 + 52, y0 + panel_h - 40
        step, ticks = nice_scale(max(row["base"] + row["candidate"]))
        y_max = step * ticks

        def y(v: float) -> float:
            return plot_bottom - (v / y_max) * (plot_bottom - plot_top)

        out.append(f'<text x="{x0}" y="{y0 + 18}" font-size="14" font-weight="600" fill="{TEXT}">'
                   f'{escape(row["title"])} <tspan font-weight="400" fill="{TEXT_SECONDARY}">· {escape(row["subject"])}</tspan></text>')
        out.append(f'<text x="{x0}" y="{y0 + 36}" font-size="12" fill="{TEXT}">median {fmt(row["baseMedian"])} → '
                   f'{fmt(row["candidateMedian"])} ({fmt_change(row["change"])}, p={row["p"]:.2f}, n={row["n"]})</text>')
        for index_tick in range(ticks + 1):
            v = step * index_tick
            gy = y(v)
            out.append(f'<line x1="{plot_left}" x2="{plot_right}" y1="{gy:.1f}" y2="{gy:.1f}" stroke="{GRID}" stroke-width="1"/>')
            out.append(f'<text x="{plot_left - 8}" y="{gy + 4:.1f}" font-size="11" fill="{TEXT_SECONDARY}" '
                       f'text-anchor="end">{tick(v)}</text>')
        centers = [plot_left + (plot_right - plot_left) * 0.28, plot_left + (plot_right - plot_left) * 0.72]
        for center, values, color, label in ((centers[0], row["base"], BASE_COLOR, base_label),
                                             (centers[1], row["candidate"], CANDIDATE_COLOR, candidate_label)):
            count = len(values)
            for i, v in enumerate(values):
                # Deterministic spread, so overlapping trials stay visible.
                offset = ((i % 7) - 3) * 7 if count > 1 else 0
                out.append(f'<circle cx="{center + offset:.1f}" cy="{y(v):.1f}" r="4.5" fill="{color}" '
                           f'fill-opacity="0.85" stroke="{SURFACE}" stroke-width="1.5"/>')
            median_y = y(statistics.median(values))
            out.append(f'<line x1="{center - 32:.1f}" x2="{center + 32:.1f}" y1="{median_y:.1f}" y2="{median_y:.1f}" '
                       f'stroke="{TEXT}" stroke-width="2" stroke-linecap="round"/>')
            out.append(f'<text x="{center:.1f}" y="{plot_bottom + 20}" font-size="12" fill="{TEXT}" '
                       f'text-anchor="middle">{escape(label)}</text>')
        out.append(f'<line x1="{plot_left}" x2="{plot_right}" y1="{plot_bottom}" y2="{plot_bottom}" stroke="{TEXT_SECONDARY}" stroke-width="1"/>')
    out.append("</svg>")
    return "\n".join(out) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("results", type=Path, help="folder with shard-*.json")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--base-label", default="main")
    parser.add_argument("--candidate-label", default="PR")
    parser.add_argument("--run-url", default="")
    args = parser.parse_args()
    paths = list(args.results.rglob("shard-*.json"))
    if not paths:
        raise SystemExit(f"no shard-*.json under {args.results}")
    pairs, meta = collect(paths)
    rows = analyze(pairs)
    args.output.mkdir(parents=True, exist_ok=True)
    (args.output / "summary.md").write_text(markdown(rows, meta, pairs, args.run_url))
    (args.output / "energy.svg").write_text(svg(rows, args.base_label, args.candidate_label))
    (args.output / "stats.json").write_text(json.dumps({"meta": meta, "pairs": len(pairs), "rows": rows}, indent=2) + "\n")
    print((args.output / "summary.md").read_text())


if __name__ == "__main__":
    main()
