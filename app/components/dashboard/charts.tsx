import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart as ReLineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Skeleton } from "~/components/ui/skeleton";
import { useHydrated } from "~/hooks/use-hydrated";
import { formatCompactNumber, formatNumber, formatRupiah } from "~/lib/utils/format";
import { cn } from "~/lib/utils/cn";

export const CHART_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
];

const axisProps = {
  stroke: "var(--chart-axis)",
  fontSize: 11,
  tickLine: false,
  axisLine: false,
} as const;

/** Wrapper yang menampilkan Skeleton sebelum hidrasi atau saat loading. */
function ChartFrame({
  height,
  loading,
  children,
}: {
  height: number;
  loading?: boolean;
  children: React.ReactNode;
}) {
  const hydrated = useHydrated();
  if (!hydrated || loading) return <Skeleton style={{ height }} className="rounded-xl" />;
  return <div style={{ height }} className="w-full">{children}</div>;
}

type TipPayloadItem = {
  value: number;
  name: string;
  color?: string;
  payload?: Record<string, unknown>;
};
type TipProps = {
  active?: boolean;
  payload?: TipPayloadItem[];
  label?: string;
};

function makeTooltip(money: boolean, unit?: string) {
  return function ChartTooltip({ active, payload, label }: TipProps) {
    if (!active || !payload?.length) return null;
    return (
      <div className="rounded-xl border border-border bg-popover px-3 py-2 text-xs shadow-xl">
        <p className="mb-1 font-medium text-foreground">
          {label ?? (payload[0]?.payload?.name as string | undefined)}
        </p>
        {payload.map((p) => (
          <p key={p.name} className="flex items-center gap-2 text-muted-foreground">
            <span
              className="size-2 rounded-full"
              style={{ background: p.color ?? "var(--chart-1)" }}
            />
            {p.name}:{" "}
            <span className="font-semibold text-foreground">
              {money
                ? formatRupiah(p.value)
                : `${formatNumber(p.value)}${unit ? ` ${unit}` : ""}`}
            </span>
          </p>
        ))}
      </div>
    );
  };
}

/* ─────────────────────────────────────────────
   Area Trend
───────────────────────────────────────────── */
export function AreaTrend({
  data,
  xKey,
  series,
  height = 260,
  money = false,
  loading,
}: {
  data: Record<string, string | number>[];
  xKey: string;
  series: { key: string; name: string; color?: string }[];
  height?: number;
  money?: boolean;
  loading?: boolean;
}) {
  const Tip = makeTooltip(money);
  return (
    <ChartFrame height={height} loading={loading}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            {series.map((s, i) => (
              <linearGradient key={s.key} id={`grad-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="0%"
                  stopColor={s.color ?? CHART_COLORS[i % 5]}
                  stopOpacity={0.55}
                />
                <stop
                  offset="100%"
                  stopColor={s.color ?? CHART_COLORS[i % 5]}
                  stopOpacity={0.02}
                />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid
            stroke="var(--chart-grid)"
            strokeDasharray="3 3"
            vertical={false}
          />
          <XAxis
            dataKey={xKey}
            {...axisProps}
            interval="preserveStartEnd"
            minTickGap={24}
          />
          <YAxis
            {...axisProps}
            width={44}
            tickFormatter={(v: number) => formatCompactNumber(v)}
          />
          <Tooltip
            content={<Tip />}
            cursor={{ stroke: "var(--chart-axis)", strokeDasharray: "4 4" }}
          />
          {series.map((s, i) => (
            <Area
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.name}
              stroke={s.color ?? CHART_COLORS[i % 5]}
              strokeWidth={2.5}
              fill={`url(#grad-${s.key})`}
              activeDot={{ r: 5, strokeWidth: 0 }}
              animationDuration={800}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

/* ─────────────────────────────────────────────
   Bar Chart
───────────────────────────────────────────── */
export function BarsChart({
  data,
  xKey,
  series,
  height = 260,
  money = false,
  layout = "horizontal",
  stacked = false,
  loading,
}: {
  data: Record<string, string | number>[];
  xKey: string;
  series: { key: string; name: string; color?: string }[];
  height?: number;
  money?: boolean;
  layout?: "horizontal" | "vertical";
  stacked?: boolean;
  loading?: boolean;
}) {
  const Tip = makeTooltip(money);
  const vertical = layout === "vertical";
  return (
    <ChartFrame height={height} loading={loading}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout={layout}
          margin={{ top: 8, right: 8, left: vertical ? 8 : 0, bottom: 0 }}
        >
          <defs>
            {series.map((s, i) => (
              <linearGradient
                key={s.key}
                id={`bar-${s.key}`}
                x1="0"
                y1="0"
                x2={vertical ? "1" : "0"}
                y2={vertical ? "0" : "1"}
              >
                <stop
                  offset="0%"
                  stopColor={s.color ?? CHART_COLORS[i % 5]}
                  stopOpacity={1}
                />
                <stop
                  offset="100%"
                  stopColor={s.color ?? CHART_COLORS[i % 5]}
                  stopOpacity={0.45}
                />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid
            stroke="var(--chart-grid)"
            strokeDasharray="3 3"
            horizontal={!vertical}
            vertical={vertical}
          />
          {vertical ? (
            <>
              <XAxis
                type="number"
                {...axisProps}
                tickFormatter={(v: number) => formatCompactNumber(v)}
              />
              <YAxis type="category" dataKey={xKey} {...axisProps} width={110} />
            </>
          ) : (
            <>
              <XAxis dataKey={xKey} {...axisProps} interval="preserveStartEnd" />
              <YAxis
                {...axisProps}
                width={40}
                tickFormatter={(v: number) => formatCompactNumber(v)}
                allowDecimals={false}
              />
            </>
          )}
          <Tooltip
            content={<Tip />}
            cursor={{ fill: "hsl(var(--primary) / 0.08)" }}
          />
          {series.map((s, i) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              name={s.name}
              fill={`url(#bar-${s.key})`}
              radius={vertical ? [0, 6, 6, 0] : [6, 6, 0, 0]}
              maxBarSize={36}
              stackId={stacked ? "a" : undefined}
              stroke={s.color ?? CHART_COLORS[i % 5]}
              strokeOpacity={0}
              animationDuration={800}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

/* ─────────────────────────────────────────────
   Donut Chart
───────────────────────────────────────────── */
export function DonutChart({
  data,
  height = 220,
  loading,
}: {
  data: { name: string; value: number }[];
  height?: number;
  loading?: boolean;
}) {
  const total = data.reduce((a, d) => a + d.value, 0);
  const Tip = makeTooltip(false);

  if (loading) return <Skeleton style={{ height }} className="rounded-xl" />;

  if (total === 0) {
    return (
      <div
        className="flex items-center justify-center text-sm text-muted-foreground"
        style={{ height }}
      >
        Belum ada data
      </div>
    );
  }

  return (
    <div>
      <ChartFrame height={height}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              innerRadius="58%"
              outerRadius="88%"
              paddingAngle={3}
              stroke="none"
              animationDuration={800}
            >
              {data.map((d, i) => (
                <Cell key={d.name} fill={CHART_COLORS[i % 5]} />
              ))}
            </Pie>
            <Tooltip content={<Tip />} />
          </PieChart>
        </ResponsiveContainer>
      </ChartFrame>
      <ul className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {data.map((d, i) => (
          <li key={d.name} className="flex items-center gap-1.5">
            <span
              className="size-2 rounded-full"
              style={{ background: CHART_COLORS[i % 5] }}
            />
            {d.name}{" "}
            <b className="text-foreground">{formatNumber(d.value)}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ─────────────────────────────────────────────
   Ring Gauge (cincin persentase)
───────────────────────────────────────────── */
export function RingGauge({
  value,
  label,
  size = 148,
  trend,
  loading,
}: {
  value: number;
  label: string;
  size?: number;
  /** Persentase tren — positif = naik, negatif = turun. */
  trend?: number;
  loading?: boolean;
}) {
  if (loading) return <Skeleton style={{ width: size, height: size }} className="rounded-full" />;

  const v = Math.max(0, Math.min(100, value));
  const r = 52;
  const c = 2 * Math.PI * r;

  const trendPositive = trend !== undefined && trend >= 0;
  const trendLabel = trend !== undefined
    ? `${trendPositive ? "▲" : "▼"} ${Math.abs(trend).toFixed(1)}%`
    : null;

  return (
    <div
      className="relative inline-flex items-center justify-center"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${label} ${Math.round(v)} persen`}
    >
      <svg viewBox="0 0 128 128" className="-rotate-90" width={size} height={size}>
        <defs>
          <linearGradient id="ring-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#8b5cf6" />
            <stop offset="100%" stopColor="#d946ef" />
          </linearGradient>
        </defs>
        <circle
          cx="64"
          cy="64"
          r={r}
          fill="none"
          stroke="hsl(var(--muted))"
          strokeWidth="12"
        />
        <circle
          cx="64"
          cy="64"
          r={r}
          fill="none"
          stroke="url(#ring-grad)"
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v / 100)}
          style={{ transition: "stroke-dashoffset 0.8s ease" }}
        />
      </svg>
      <div className="absolute text-center">
        <p className="text-3xl font-bold">{Math.round(v)}%</p>
        <p className="text-xs text-muted-foreground">{label}</p>
        {trendLabel && (
          <p
            className={cn(
              "mt-0.5 text-[11px] font-medium",
              trendPositive ? "metric-up" : "metric-down",
            )}
          >
            {trendLabel}
          </p>
        )}
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────
   Heatmap (jam × hari)
───────────────────────────────────────────── */
const DAYS = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

export function Heatmap({
  data,
  fromHour = 6,
  toHour = 22,
}: {
  data: number[][];
  fromHour?: number;
  toHour?: number;
}) {
  const max = Math.max(1, ...data.flat());
  const hours = Array.from({ length: toHour - fromHour + 1 }, (_, i) => fromHour + i);
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[560px]">
        <div
          className="grid gap-1"
          style={{ gridTemplateColumns: `2.5rem repeat(${hours.length}, minmax(0,1fr))` }}
        >
          <span />
          {hours.map((h) => (
            <span key={h} className="text-center text-[10px] text-muted-foreground">
              {h}
            </span>
          ))}
          {[1, 2, 3, 4, 5, 6, 0].map((dow) => (
            <div key={dow} className="contents">
              <span className="pr-1 text-right text-[11px] leading-6 text-muted-foreground">
                {DAYS[dow]}
              </span>
              {hours.map((h) => {
                const n = data[dow]?.[h] ?? 0;
                return (
                  <span
                    key={h}
                    title={`${DAYS[dow]} ${String(h).padStart(2, "0")}:00 — ${n} booking`}
                    className={cn("h-6 rounded-[5px]", n === 0 && "bg-muted/60")}
                    style={
                      n ? { background: `hsl(var(--primary) / ${0.18 + 0.82 * (n / max)})` } : undefined
                    }
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────
   Line Chart (komparasi 2 metrik)
───────────────────────────────────────────── */
export function LineChart({
  data,
  xKey,
  series,
  height = 260,
  money = false,
  loading,
}: {
  data: Record<string, string | number>[];
  xKey: string;
  series: { key: string; name: string; color?: string }[];
  height?: number;
  money?: boolean;
  loading?: boolean;
}) {
  const Tip = makeTooltip(money);
  return (
    <ChartFrame height={height} loading={loading}>
      <ResponsiveContainer width="100%" height="100%">
        <ReLineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid
            stroke="var(--chart-grid)"
            strokeDasharray="3 3"
            vertical={false}
          />
          <XAxis
            dataKey={xKey}
            {...axisProps}
            interval="preserveStartEnd"
            minTickGap={24}
          />
          <YAxis
            {...axisProps}
            width={44}
            tickFormatter={(v: number) => formatCompactNumber(v)}
          />
          <Tooltip
            content={<Tip />}
            cursor={{ stroke: "var(--chart-axis)", strokeDasharray: "4 4" }}
          />
          <Legend
            wrapperStyle={{ fontSize: 11, paddingTop: 8 }}
            iconType="circle"
            iconSize={8}
          />
          {series.map((s, i) => (
            <Line
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.name}
              stroke={s.color ?? CHART_COLORS[i % 5]}
              strokeWidth={2.5}
              dot={false}
              activeDot={{ r: 5, strokeWidth: 0 }}
              animationDuration={800}
            />
          ))}
        </ReLineChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
