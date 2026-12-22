import type { ReactNode } from "react";

import styles from "./charts.module.css";

/**
 * Server-drawn SVG charts for the reports (Phase 10, D28.7): no chart library, no client JavaScript and
 * no inline styles (the admin CSP), colours from CSS classes only. Each chart is one series in the
 * accent colour, so it needs no legend; every mark carries a native tooltip (<title>), and every
 * chart has a table view for screen readers and exact values.
 */

export interface Point {
  /** Axis and table label, e.g. "5 Nov". */
  label: string;
  value: number;
}

const WIDTH = 640;
const HEIGHT = 200;
const PAD = { top: 12, right: 8, bottom: 24, left: 56 };
const PLOT_W = WIDTH - PAD.left - PAD.right;
const PLOT_H = HEIGHT - PAD.top - PAD.bottom;

/** The smallest 1, 2 or 5 × 10^k at or above the value, so the axis reads in round numbers. */
export function niceMax(value: number): number {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 5, 10]) if (step * power >= value) return step * power;
  return 10 * power;
}

/** A bar with a 4px rounded data end, anchored square on the baseline. */
function barPath(x: number, width: number, top: number, bottom: number): string {
  const height = bottom - top;
  const r = Math.min(4, width / 2, height);
  return [
    `M${x},${bottom}`,
    `V${top + r}`,
    `Q${x},${top} ${x + r},${top}`,
    `H${x + width - r}`,
    `Q${x + width},${top} ${x + width},${top + r}`,
    `V${bottom}`,
    "Z",
  ].join("");
}

function Axes({
  max,
  format,
  labels,
}: {
  max: number;
  format: (value: number) => string;
  labels: ReactNode;
}) {
  const ticks = [0, max / 2, max];
  return (
    <g>
      {ticks.map((tick) => {
        const y = PAD.top + PLOT_H - (tick / max) * PLOT_H;
        return (
          <g key={tick}>
            <line
              className={tick === 0 ? styles.baseline : styles.grid}
              x1={PAD.left}
              x2={WIDTH - PAD.right}
              y1={y}
              y2={y}
            />
            <text
              className={styles.axisText}
              x={PAD.left - 8}
              y={y}
              textAnchor="end"
              dominantBaseline="middle"
            >
              {format(tick)}
            </text>
          </g>
        );
      })}
      {labels}
    </g>
  );
}

/** First, middle and last labels under the plot: enough to read the time axis without collisions. */
function xLabels(points: readonly Point[], xOf: (index: number) => number) {
  const picks = [...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])];
  return picks.map((index) => (
    <text
      key={index}
      className={styles.axisText}
      x={xOf(index)}
      y={HEIGHT - 6}
      textAnchor={index === 0 ? "start" : index === points.length - 1 ? "end" : "middle"}
    >
      {points[index]!.label}
    </text>
  ));
}

function TableView({
  points,
  valueLabel,
  format,
}: {
  points: readonly Point[];
  valueLabel: string;
  format: (value: number) => string;
}) {
  return (
    <details className={styles.tableView}>
      <summary>Show as table</summary>
      <table>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">{valueLabel}</th>
          </tr>
        </thead>
        <tbody>
          {points.map((point) => (
            <tr key={point.label}>
              <td>{point.label}</td>
              <td>{format(point.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

/** Daily counts as bars (2px gap between bars; none when the range is too long for gaps). */
export function BarChart({
  title,
  points,
  valueLabel,
  format = String,
}: {
  title: string;
  points: readonly Point[];
  valueLabel: string;
  format?: (value: number) => string;
}) {
  const max = niceMax(Math.max(0, ...points.map((point) => point.value)));
  const band = PLOT_W / Math.max(points.length, 1);
  const gap = band >= 6 ? 2 : 0;
  const width = Math.max(band - gap, 1);
  const xOf = (index: number) => PAD.left + index * band + gap / 2;
  const bottom = PAD.top + PLOT_H;
  return (
    <figure className={styles.figure}>
      <svg className={styles.svg} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={title}>
        <Axes max={max} format={format} labels={xLabels(points, (index) => xOf(index) + width / 2)} />
        {points.map((point, index) => {
          const top = bottom - (point.value / max) * PLOT_H;
          return (
            <g key={point.label} className={styles.hit}>
              {/* The hit target is the whole band, taller than the mark. */}
              <rect
                className={styles.hitArea}
                x={PAD.left + index * band}
                y={PAD.top}
                width={band}
                height={PLOT_H}
              />
              {point.value > 0 ? (
                <path className={styles.bar} d={barPath(xOf(index), width, top, bottom)} />
              ) : null}
              <title>{`${point.label}: ${format(point.value)} ${valueLabel.toLowerCase()}`}</title>
            </g>
          );
        })}
      </svg>
      <TableView points={points} valueLabel={valueLabel} format={format} />
    </figure>
  );
}

/** A daily series as a 2px line, with markers when there are few enough points to tell apart. */
export function LineChart({
  title,
  points,
  valueLabel,
  format = String,
}: {
  title: string;
  points: readonly Point[];
  valueLabel: string;
  format?: (value: number) => string;
}) {
  const max = niceMax(Math.max(0, ...points.map((point) => point.value)));
  const step = points.length > 1 ? PLOT_W / (points.length - 1) : 0;
  const xOf = (index: number) => PAD.left + index * step;
  const yOf = (value: number) => PAD.top + PLOT_H - (value / max) * PLOT_H;
  const line = points.map((point, index) => `${xOf(index)},${yOf(point.value)}`).join(" ");
  return (
    <figure className={styles.figure}>
      <svg className={styles.svg} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={title}>
        <Axes max={max} format={format} labels={xLabels(points, xOf)} />
        <polyline className={styles.line} points={line} />
        {points.map((point, index) => (
          <g key={point.label} className={styles.hit}>
            <rect
              className={styles.hitArea}
              x={xOf(index) - Math.max(step, 8) / 2}
              y={PAD.top}
              width={Math.max(step, 8)}
              height={PLOT_H}
            />
            <line
              className={styles.crosshair}
              x1={xOf(index)}
              x2={xOf(index)}
              y1={PAD.top}
              y2={PAD.top + PLOT_H}
            />
            <circle
              className={points.length <= 31 ? styles.marker : styles.markerHover}
              cx={xOf(index)}
              cy={yOf(point.value)}
              r={4}
            />
            <title>{`${point.label}: ${format(point.value)}`}</title>
          </g>
        ))}
      </svg>
      <TableView points={points} valueLabel={valueLabel} format={format} />
    </figure>
  );
}

/** Horizontal bars for a few categories (pipeline stages), labelled directly with their values. */
export function CategoryBars({
  title,
  rows,
  format = String,
}: {
  title: string;
  rows: readonly { label: string; value: number; note?: string }[];
  format?: (value: number) => string;
}) {
  const max = Math.max(0, ...rows.map((row) => row.value));
  return (
    <figure className={styles.figure}>
      <ul className={styles.categories} aria-label={title}>
        {rows.map((row) => (
          <li key={row.label}>
            <span className={styles.categoryLabel}>{row.label}</span>
            <svg
              className={styles.categorySvg}
              viewBox="0 0 200 12"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <rect className={styles.track} x={0} y={0} width={200} height={12} rx={4} />
              {row.value > 0 && max > 0 ? (
                <rect
                  className={styles.bar}
                  x={0}
                  y={0}
                  width={Math.max((row.value / max) * 200, 4)}
                  height={12}
                  rx={4}
                />
              ) : null}
            </svg>
            <span className={styles.categoryValue}>
              {format(row.value)}
              {row.note ? <span className={styles.categoryNote}> · {row.note}</span> : null}
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

/** A KPI stat tile: label, headline value, and a short note on what it counts. */
export function Kpi({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className={styles.kpi}>
      <p className={styles.kpiLabel}>{label}</p>
      <p className={styles.kpiValue}>{value}</p>
      {note ? <p className={styles.kpiNote}>{note}</p> : null}
    </div>
  );
}

export function KpiGrid({ children, label }: { children: ReactNode; label: string }) {
  return (
    <section className={styles.kpis} aria-label={label}>
      {children}
    </section>
  );
}
