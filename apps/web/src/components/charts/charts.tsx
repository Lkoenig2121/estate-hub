"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatMoney, formatMoneyCompact, monthLabel } from "@/lib/format";

/** Shared palette: navy for primary series, emerald for money-in / positive. */
export const CHART_COLORS = {
  navy: "#1c2a47",
  green: "#10b981",
  blue: "#3468f5",
  amber: "#f59e0b",
  red: "#ef4444",
  violet: "#8b5cf6",
  slate: "#94a3b8",
  teal: "#14b8a6",
};
const SERIES = [CHART_COLORS.navy, CHART_COLORS.green, CHART_COLORS.blue, CHART_COLORS.amber, CHART_COLORS.violet, CHART_COLORS.teal, CHART_COLORS.slate, CHART_COLORS.red];

type Format = "money" | "percent" | "number";
const fmt = (f: Format, v: number) => (f === "money" ? formatMoney(v) : f === "percent" ? `${v.toFixed(1)}%` : v.toLocaleString());
const axisFmt = (f: Format) => (v: number) => (f === "money" ? formatMoneyCompact(v) : f === "percent" ? `${v}%` : String(v));

const axisProps = { tick: { fontSize: 11, fill: "#64748b" }, tickLine: false, axisLine: false } as const;

interface SeriesDef {
  key: string;
  label: string;
  color?: string;
}

function ChartTooltip({ format, monthKeyLabel }: { format: Format; monthKeyLabel?: boolean }) {
  return (
    <Tooltip
      cursor={{ fill: "rgba(148,163,184,0.12)", stroke: "#cbd5e1" }}
      contentStyle={{ borderRadius: 10, border: "1px solid #e2e8f0", boxShadow: "0 8px 24px -8px rgba(16,24,40,.2)", fontSize: 12, padding: "8px 10px" }}
      labelFormatter={(l) => (monthKeyLabel && typeof l === "string" && /^\d{4}-\d{2}$/.test(l) ? monthLabel(l, true) : String(l))}
      formatter={(value: number, name: string) => [fmt(format, Number(value)), name]}
    />
  );
}

export function TrendAreaChart({ data, series, format = "money", height = 260 }: { data: Record<string, unknown>[]; series: SeriesDef[]; format?: Format; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
        <defs>
          {series.map((s, i) => (
            <linearGradient key={s.key} id={`grad-${s.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color ?? SERIES[i]} stopOpacity={0.22} />
              <stop offset="100%" stopColor={s.color ?? SERIES[i]} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid vertical={false} stroke="#eef2f6" />
        <XAxis dataKey="month" {...axisProps} tickFormatter={(v: string) => monthLabel(v)} />
        <YAxis {...axisProps} tickFormatter={axisFmt(format)} width={56} />
        <ChartTooltip format={format} monthKeyLabel />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
        {series.map((s, i) => (
          <Area key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={s.color ?? SERIES[i]} strokeWidth={2} fill={`url(#grad-${s.key})`} />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function TrendLineChart({
  data,
  series,
  format = "percent",
  height = 260,
  domain,
}: {
  data: Record<string, unknown>[];
  series: SeriesDef[];
  format?: Format;
  height?: number;
  domain?: [number | "auto", number | "auto"];
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="#eef2f6" />
        <XAxis dataKey="month" {...axisProps} tickFormatter={(v: string) => monthLabel(v)} />
        <YAxis {...axisProps} tickFormatter={axisFmt(format)} width={48} domain={domain ?? ["auto", "auto"]} />
        <ChartTooltip format={format} monthKeyLabel />
        {series.length > 1 && <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />}
        {series.map((s, i) => (
          <Line key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={s.color ?? SERIES[i]} strokeWidth={2.25} dot={false} activeDot={{ r: 4 }} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

export function GroupedBarChart({
  data,
  series,
  xKey = "month",
  format = "money",
  height = 260,
  layout = "horizontal",
  stacked,
}: {
  data: Record<string, unknown>[];
  series: SeriesDef[];
  xKey?: string;
  format?: Format;
  height?: number;
  layout?: "horizontal" | "vertical";
  stacked?: boolean;
}) {
  const isMonth = xKey === "month";
  const vertical = layout === "vertical";
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout={vertical ? "vertical" : "horizontal"} margin={{ top: 8, right: 8, left: vertical ? 8 : -8, bottom: 0 }} barGap={2}>
        <CartesianGrid vertical={vertical} horizontal={!vertical} stroke="#eef2f6" />
        {/* Recharts only discovers axes that are direct children (not inside fragments). */}
        {vertical ? <XAxis type="number" {...axisProps} tickFormatter={axisFmt(format)} /> : <XAxis dataKey={xKey} {...axisProps} tickFormatter={isMonth ? (v: string) => monthLabel(v) : undefined} />}
        {vertical ? (
          <YAxis type="category" dataKey={xKey} {...axisProps} width={150} tickFormatter={(v: string) => (v.length > 22 ? v.slice(0, 21) + "…" : v)} />
        ) : (
          <YAxis {...axisProps} tickFormatter={axisFmt(format)} width={56} />
        )}
        <ChartTooltip format={format} monthKeyLabel={isMonth} />
        {series.length > 1 && <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />}
        {series.map((s, i) => (
          <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color ?? SERIES[i]} radius={stacked ? 0 : vertical ? [0, 4, 4, 0] : [4, 4, 0, 0]} maxBarSize={vertical ? 16 : 28} stackId={stacked ? "a" : undefined} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

export function DonutChart({ data, format = "money", height = 240 }: { data: { name: string; value: number }[]; format?: Format; height?: number }) {
  const total = data.reduce((n, d) => n + d.value, 0);
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div className="relative w-full max-w-[220px]" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="92%" paddingAngle={1.5} stroke="none">
              {data.map((_, i) => (
                <Cell key={i} fill={SERIES[i % SERIES.length]} />
              ))}
            </Pie>
            <ChartTooltip format={format} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xs uppercase tracking-wide text-slate-400">Total</span>
          <span className="text-sm font-semibold tabular-nums">{fmt(format, total)}</span>
        </div>
      </div>
      <ul className="w-full flex-1 space-y-1.5 text-xs">
        {data.map((d, i) => (
          <li key={d.name} className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-2 text-slate-600">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: SERIES[i % SERIES.length] }} />
              <span className="truncate">{d.name}</span>
            </span>
            <span className="tabular-nums text-slate-900">{fmt(format, d.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
