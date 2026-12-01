"use client";

import { useState } from "react";
import { compactRs, niceScale, type Bucket } from "@/analytics/ranges";
import { formatRs } from "@/storefront/types";

const WIDTH = 1000;
const PAD = { left: 52, right: 8, top: 10, bottom: 26 };

type Series = { key: "web" | "whatsapp" | "visitors" | "orders"; label: string; color: string };

const SALES: Series[] = [
  { key: "whatsapp", label: "WhatsApp", color: "var(--chart-whatsapp)" },
  { key: "web", label: "Online store", color: "var(--chart-web)" },
];

// Which columns get a date under them: first, last and a few between.
function labelled(count: number): Set<number> {
  const wanted = Math.min(count, 7);
  return new Set(Array.from({ length: wanted }, (_, index) => (wanted === 1 ? 0 : Math.round((index * (count - 1)) / (wanted - 1)))));
}

// A column with rounded top corners, square at the baseline.
function column(x: number, y: number, width: number, height: number, round: boolean): string {
  const radius = round ? Math.min(4, width / 2, height) : 0;
  return `M${x} ${y + height}V${y + radius}Q${x} ${y} ${x + radius} ${y}H${x + width - radius}Q${x + width} ${y} ${x + width} ${y + radius}V${y + height}Z`;
}

function Columns({ buckets, series, height, format, axis, unit, title }: { buckets: Bucket[]; series: Series[]; height: number; format: (value: number) => string; axis: (value: number) => string; unit: string; title: string }) {
  const [active, setActive] = useState<number | null>(null);
  const totals = buckets.map((bucket) => series.reduce((sum, item) => sum + bucket[item.key], 0));
  const { top, ticks } = niceScale(Math.max(0, ...totals));
  const plot = { width: WIDTH - PAD.left - PAD.right, height: height - PAD.top - PAD.bottom };
  const slot = plot.width / Math.max(1, buckets.length);
  const bar = Math.min(24, Math.max(2, slot * 0.62));
  const y = (value: number) => PAD.top + plot.height - (value / top) * plot.height;
  const marks = labelled(buckets.length);
  const shown = active === null ? null : buckets[active];

  return (
    <div className="chart" onPointerLeave={() => setActive(null)}>
      <svg
        viewBox={`0 0 ${WIDTH} ${height}`}
        role="img"
        aria-label={`${title}. ${buckets.length} ${unit}s; use the arrow keys to read each one, or open the table below.`}
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          const step = event.key === "ArrowRight" ? 1 : -1;
          setActive((current) => Math.min(buckets.length - 1, Math.max(0, current === null ? (step > 0 ? 0 : buckets.length - 1) : current + step)));
        }}
        onBlur={() => setActive(null)}
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <line className="grid-line" x1={PAD.left} x2={WIDTH - PAD.right} y1={y(tick)} y2={y(tick)} />
            <text x={PAD.left - 8} y={y(tick) + 4} textAnchor="end">{axis(tick)}</text>
          </g>
        ))}
        {buckets.map((bucket, index) => {
          const x = PAD.left + slot * index + (slot - bar) / 2;
          const last = series.reduce((found, item, at) => (bucket[item.key] > 0 ? at : found), -1);
          return (
            <g key={bucket.day}>
              {series.map((item, at) => {
                const value = bucket[item.key];
                if (value <= 0) return null;
                const base = series.slice(0, at).reduce((sum, below) => sum + bucket[below.key], 0);
                // A 2px gap between stacked parts, never eating a part whole.
                const gap = base > 0 ? 2 : 0;
                const bottom = y(base) - gap;
                return <path key={item.key} d={column(x, Math.min(y(base + value), bottom - 1), bar, Math.max(1, bottom - y(base + value)), at === last)} fill={item.color} />;
              })}
              {marks.has(index) ? (
                <text x={x + bar / 2} y={height - 6} textAnchor={index === 0 ? "start" : index === buckets.length - 1 ? "end" : "middle"}>
                  {bucket.label.split(" to ")[0]}
                </text>
              ) : null}
              <rect className={`hit${active === index ? " on" : ""}`} x={PAD.left + slot * index} y={PAD.top} width={slot} height={plot.height} onPointerEnter={() => setActive(index)} onPointerDown={() => setActive(index)} />
            </g>
          );
        })}
      </svg>
      {shown && active !== null ? (
        <div className="chart-tip" role="status" style={{ left: `clamp(80px, ${((PAD.left + slot * (active + 0.5)) / WIDTH) * 100}%, calc(100% - 80px))` }}>
          <p>{shown.label}</p>
          <dl>
            {[...series].reverse().map((item) => (
              <div key={item.key} style={{ display: "contents" }}>
                <dt>{series.length > 1 ? <i style={{ background: item.color }} /> : null}{item.label}</dt>
                <dd>{format(shown[item.key])}</dd>
              </div>
            ))}
            {series.length > 1 ? (
              <>
                <dt>Total</dt>
                <dd>{format(totals[active]!)}</dd>
                <dt>Orders</dt>
                <dd>{shown.orders}</dd>
              </>
            ) : null}
          </dl>
        </div>
      ) : null}
    </div>
  );
}

export function SalesChart({ buckets, unit }: { buckets: Bucket[]; unit: "day" | "week" }) {
  return (
    <>
      <div className="chart-head">
        <h2>Sales per {unit}</h2>
        <ul className="legend">
          {[...SALES].reverse().map((item) => <li key={item.key}><i style={{ background: item.color }} />{item.label}</li>)}
        </ul>
      </div>
      <Columns buckets={buckets} series={SALES} height={300} format={formatRs} axis={compactRs} unit={unit} title={`Sales per ${unit} by channel`} />
      <details className="chart-table">
        <summary>Show as a table</summary>
        <div>
          <table className="data-table">
            <thead><tr><th scope="col">{unit === "day" ? "Day" : "Week"}</th><th scope="col" className="num">Online store</th><th scope="col" className="num">WhatsApp</th><th scope="col" className="num">Orders</th><th scope="col" className="num">Visitors</th></tr></thead>
            <tbody>
              {[...buckets].reverse().map((bucket) => (
                <tr key={bucket.day}><td>{bucket.label}</td><td className="num">{formatRs(bucket.web)}</td><td className="num">{formatRs(bucket.whatsapp)}</td><td className="num">{bucket.orders}</td><td className="num">{bucket.visitors}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

const whole = (value: number) => value.toLocaleString("en-PK");

export function VisitorsChart({ buckets, unit }: { buckets: Bucket[]; unit: "day" | "week" }) {
  return (
    <>
      <div className="chart-head"><h2>Store visitors per {unit}</h2></div>
      <Columns buckets={buckets} series={[{ key: "visitors", label: "Visitors", color: "var(--chart-web)" }]} height={360} format={whole} axis={whole} unit={unit} title={`Store visitors per ${unit}`} />
    </>
  );
}
