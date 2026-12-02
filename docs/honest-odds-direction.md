# honest-odds forward test page: design direction

Revision 1, 02.12.2026. The page at `/work/honest-odds` shows the live, pre-registered paper-trading record of the honest-odds recalibration rule next to the study's backtest. Emilio agreed the references and their combination on 02.12. (Q-756 = A). The site tokens and type from `design-direction.md` stay; this note only adds what this one page needs.

**Audience:** the same recruiters as the home page (PE, consulting, applied AI), who look for half a minute, and technical readers, who click the proof links. In 30 seconds the page has to say: a rule was frozen, it picks markets in public before they resolve, here is how it is doing against the backtest, and here is where to check it.

**Data:** live from the public `forward-log` branch of CH4RL3I/honest-odds (`summary.json`, `picks.csv`, `results.csv`, `runs.csv`), read on the server and refreshed about hourly. No number on the page is typed in by hand except the backtest reference, which is pinned to a commit of `docs/results.md`.

---

## 1. The six references

Emilio's reference folder has the screenshots and measurements. No copy, logos or assets come from any of them.

| # | Reference | Taken | Avoided |
|---|---|---|---|
| 1 | Anthropic Economic Index | One big figure with a thin comparison bar and an "expected" tick; here the bar is the live 95% band and the tick is the backtest. A numbered ledger below: mono index, name, right-aligned mono value, 1px hairline, about 36 px rows. A mono "LAST UPDATED" line under the title. | The rounded explainer cards, the sticky left nav, the colourful treemap. |
| 2 | Ramp AI Index | One line, labelled at its end in mono instead of a legend. Mono axis ticks, faint horizontal gridlines, no vertical grid. A mono "DATA THROUGH" stamp and a small "use this data" column, which becomes picks CSV · commit log · rule.json. | The fully boxed table (it overflows on a phone) and the yellow button. |
| 3 | Epoch AI trends | The band as the line colour at about 18% opacity, the interval written on the chart with a thin pointer, a dashed line for the reference value. | Two loud colours, the pill tabs above the chart. |
| 4 | Nika Stern (Framer template) | Column hairlines through the page; a row of big figures, each with one short grey line under it; a numbered mono index on the left. | The red, the grain texture, the template badges. |
| 5 | Klim Type Foundry | A tiny grey metadata row snapped to the grid, then one huge figure. The jump in size does the work, with no boxes or colour. Here: "PROFIT PER CONTRACT · 95% BAND · N=…" over one big number. | The pure black page and the red button. |
| 6 | Distill, "Why Momentum Really Works" | Short notes on the chart with 1px pointers to exact points instead of a legend: "rule frozen", "verdict at 300 resolved". | The magenta palette and serif body text. |

## 2. How they combine

1. **Header** (1): back link, mono eyebrow, title, one plain paragraph (what is frozen, what is picked, paper trading only, not investment advice), then the mono stamp `FORWARD TEST · DAY n · LAST UPDATED 02 DEC 2026`. Day n counts from the first run in `runs.csv`.
2. **Figure row on column hairlines** (1, 4, 5): three columns drawn as 1px vertical rules. Each has a mono metadata row, one large Martian Mono figure and one grey line. Column one: profit per contract at threshold 0 with its bootstrap 95% band, and under it a thin bar on a fixed scale with the live band in accent and the backtest as a 1px tick. Column two: hit rate, backtest value in the grey line. Column three: resolved picks out of 300, with the open count. Before anything resolves the figures read "n/a" and the grey line says why; nothing is estimated.
3. **One chart** (2, 3, 6): running mean P&L per contract against the number of resolved picks, x from 0 to 300 (further once past 300). The line is the accent at 2 px, labelled at its end in mono; the band is the accent at 18%. The backtest mean is a dashed neutral line labelled at the right edge. Notes with 1px pointers: "rule frozen 02 Dec 2026" at 0 and "verdict at 300 resolved" at 300, plus the current interval written next to the line end. Hand-made SVG, no chart library. Day 1 is an honest empty state: the axes, the backtest line, the verdict marker and one sentence, "No pick has resolved yet. The first ones close from <date>."
4. **Ledger** (1): every pick, newest first, numbered in the order it was made: mono index, market question (a link to the Polymarket market), side, entry price, model probability, expected value, status, P&L. Hairlines only, no boxes. On a phone the row stacks: index and question on top, the numbers as one wrapped mono line below. Nothing scrolls sideways.
5. **Proof row** (2): `DATA THROUGH <last run>` and the links: picks.csv, results.csv, runs.csv on `forward-log`, the branch's commit history, `forward/rule.json` on main, and the study's `docs/results.md` at the pinned commit. Then the LegalLine, as on the other work pages.

## 3. Rules for this page

- **Tokens:** `--bg #0b111b`, `--text #e6ebf2`, `--body #9aa6b8`, `--muted`, `--stroke #1b2533`, `--stroke-strong`, accent `#89AACC` for the live series. One accent; the backtest is neutral grey, losses and gains are signed numbers, not red and green.
- **Type:** Schibsted Grotesk for the title, Inter for the paragraph and market names, Martian Mono for stamps, labels, indices, figures and axis ticks.
- **Charts and figures** are server-rendered SVG and text. Two SVG layouts (wide and narrow) so axis text stays legible at 390 px instead of shrinking with the viewBox.
- **Rejected on sight:** gradients, glass, glow, dot grids, bento grids, three cards in a row, cards in cards, drop shadows, badges above the headline, icons, chart-library defaults, fade-in on scroll, sticky side nav.
- **Accessibility:** the chart has a text alternative with the same figures; every link is a 44 px tap target; there is no motion, so reduced motion needs nothing; the SVGs have fixed aspect ratios, so nothing shifts on load.
- **Failure:** when GitHub cannot be read on a later refresh, the last good page stays up. If the very first build has no data, the page says plainly that live data is unavailable and links to the log branch; the rest of the site builds as usual.
