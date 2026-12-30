import Link from "next/link";
import { formatCurrency } from "@/lib/format";
import type { AdminOverviewData } from "@/lib/admin-overview";

const PIE_COLORS = ["#0b192c", "#c69c53"];

function MonthlyBookingsSvgChart({
  data,
}: {
  data: AdminOverviewData["charts"]["monthly"];
}) {
  const width = 520;
  const height = 220;
  const pad = { top: 24, right: 16, bottom: 32, left: 34 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const maxVal = Math.max(2, ...data.map((d) => Math.max(d.buy, d.rent)));
  const yTicks = Array.from({ length: Math.min(maxVal, 4) + 1 }, (_, i) =>
    Math.round((maxVal * i) / Math.min(maxVal, 4))
  );
  const groupW = plotW / Math.max(1, data.length);
  const barW = Math.min(20, groupW * 0.28);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4 text-[12px] text-[#3e5268]">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-[#0b192c]" />
          Purchase (Buy)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-[#c69c53]" />
          Rental (Rent)
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto block"
        role="img"
        aria-label="Monthly booking requests bar chart"
      >
        {/* Grid & Y axis */}
        {yTicks.map((tick) => {
          const y = pad.top + plotH - (tick / maxVal) * plotH;
          return (
            <g key={tick}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={y}
                y2={y}
                stroke="#e0d3bb"
                strokeDasharray="3 3"
              />
              <text
                x={pad.left - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="11"
                fill="#5c6e82"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {/* Grouped Bars */}
        {data.map((d, i) => {
          const cx = pad.left + i * groupW + groupW / 2;
          const buyH = (d.buy / maxVal) * plotH;
          const rentH = (d.rent / maxVal) * plotH;
          const buyY = pad.top + plotH - buyH;
          const rentY = pad.top + plotH - rentH;

          return (
            <g key={d.key}>
              <rect
                x={cx - barW - 2}
                y={buyY}
                width={barW}
                height={Math.max(0, buyH)}
                rx="3"
                fill="#0b192c"
                className="animate-bar-y"
                style={{ animationDelay: `${i * 70}ms` }}
              >
                <title>{`${d.label} Purchase: ${d.buy}`}</title>
              </rect>
              {d.buy > 0 && (
                <text
                  x={cx - barW / 2 - 2}
                  y={buyY - 5}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="600"
                  fill="#0b192c"
                >
                  {d.buy}
                </text>
              )}

              <rect
                x={cx + 2}
                y={rentY}
                width={barW}
                height={Math.max(0, rentH)}
                rx="3"
                fill="#c69c53"
                className="animate-bar-y"
                style={{ animationDelay: `${i * 70 + 60}ms` }}
              >
                <title>{`${d.label} Rental: ${d.rent}`}</title>
              </rect>
              {d.rent > 0 && (
                <text
                  x={cx + barW / 2 + 2}
                  y={rentY - 5}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="600"
                  fill="#6e4e18"
                >
                  {d.rent}
                </text>
              )}

              <text
                x={cx}
                y={height - 10}
                textAnchor="middle"
                fontSize="11"
                fill="#3e5268"
              >
                {d.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function MonthlyRevenueSvgChart({
  data,
}: {
  data: AdminOverviewData["charts"]["monthly"];
}) {
  const width = 520;
  const height = 220;
  const pad = { top: 26, right: 20, bottom: 32, left: 60 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const maxVal = Math.max(1000, ...data.map((d) => d.revenue));
  const ySteps = [0, 0.25, 0.5, 0.75, 1];
  const stepX = data.length > 1 ? plotW / (data.length - 1) : plotW;

  const points = data.map((d, i) => ({
    x: pad.left + i * stepX,
    y: pad.top + plotH - (d.revenue / maxVal) * plotH,
    ...d,
  }));

  const linePath = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${pad.top + plotH} L ${points[0].x.toFixed(1)} ${pad.top + plotH} Z`
      : "";

  const formatShort = (v: number) =>
    v >= 1000 ? `₹${Math.round(v / 1000)}k` : `₹${Math.round(v)}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-auto block"
      role="img"
      aria-label="Monthly verified revenue trend chart"
    >
      <defs>
        <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#dfc18b" stopOpacity="0.45" />
          <stop offset="55%" stopColor="#c69c53" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#c69c53" stopOpacity="0.02" />
        </linearGradient>
      </defs>

      {ySteps.map((s) => {
        const val = maxVal * s;
        const y = pad.top + plotH - s * plotH;
        return (
          <g key={s}>
            <line
              x1={pad.left}
              x2={width - pad.right}
              y1={y}
              y2={y}
              stroke="#e0d3bb"
              strokeDasharray="3 3"
            />
            <text
              x={pad.left - 8}
              y={y + 4}
              textAnchor="end"
              fontSize="11"
              fill="#5c6e82"
            >
              {formatShort(val)}
            </text>
          </g>
        );
      })}

      {areaPath && <path d={areaPath} fill="url(#revGrad)" />}
      {linePath && (
        <path
          d={linePath}
          fill="none"
          stroke="#8a6526"
          strokeWidth="2.75"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      )}

      {points.map((p) => (
        <g key={p.key}>
          <circle
            cx={p.x}
            cy={p.y}
            r="5.5"
            fill="#dfc18b"
            stroke="#0b192c"
            strokeWidth="2"
          >
            <title>{`${p.label}: ${formatCurrency(p.revenue)}`}</title>
          </circle>
          {p.revenue > 0 && (
            <text
              x={p.x}
              y={p.y - 10}
              textAnchor="middle"
              fontSize="10"
              fontWeight="600"
              fill="#0b192c"
            >
              {formatShort(p.revenue)}
            </text>
          )}
          <text
            x={p.x}
            y={height - 10}
            textAnchor="middle"
            fontSize="11"
            fill="#3e5268"
          >
            {p.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

function SalesVsRentalDonut({
  data,
}: {
  data: AdminOverviewData["charts"]["salesVsRental"];
}) {
  const total = data.reduce((s, d) => s + d.count, 0);
  const r = 64;
  const c = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center justify-center gap-8 py-2">
      <svg
        width="180"
        height="180"
        viewBox="0 0 180 180"
        className="shrink-0"
        role="img"
        aria-label="Sales versus rental bookings donut chart"
      >
        <circle cx="90" cy="90" r={r} fill="none" stroke="#e5d8c0" strokeWidth="26" />
        {total > 0 &&
          data.map((d, i) => {
            const dash = (d.count / total) * c;
            const seg = (
              <circle
                key={d.name}
                cx="90"
                cy="90"
                r={r}
                fill="none"
                stroke={PIE_COLORS[i % PIE_COLORS.length]}
                strokeWidth="26"
                strokeDasharray={`${dash} ${c - dash}`}
                strokeDashoffset={-offset}
                transform="rotate(-90 90 90)"
              >
                <title>{`${d.name}: ${d.count} (${Math.round((d.count / total) * 100)}%)`}</title>
              </circle>
            );
            offset += dash;
            return seg;
          })}
        <text x="90" y="86" textAnchor="middle" fontSize="24" fontWeight="700" fill="#0b192c">
          {total}
        </text>
        <text x="90" y="105" textAnchor="middle" fontSize="11" fill="#5c6e82">
          Total Requests
        </text>
      </svg>

      <div className="space-y-3 min-w-[190px]">
        {data.map((item, i) => {
          const pct = total > 0 ? Math.round((item.count / total) * 100) : 0;
          return (
            <div
              key={item.name}
              className="p-3 rounded-md border border-black/10 bg-[#f6f0e4] flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-2.5">
                <span
                  className="w-3 h-3 rounded-sm shrink-0"
                  style={{ backgroundColor: PIE_COLORS[i % PIE_COLORS.length] }}
                />
                <span className="text-[13px] font-medium text-[#0b192c]">{item.name}</span>
              </div>
              <div className="text-right">
                <p className="text-[15px] font-bold text-[#0b192c] leading-none">{item.count}</p>
                <p className="text-[11px] text-[#5c6e82] mt-0.5">{pct}%</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ProductUtilizationSvgChart({
  data,
}: {
  data: AdminOverviewData["charts"]["productUtilization"];
}) {
  return (
    <div className="space-y-3 pt-1">
      {data.length === 0 ? (
        <p className="text-[13px] text-[#5c6e82]">No product inventory records yet.</p>
      ) : (
        data.map((item) => (
          <div key={item.label} className="space-y-1">
            <div className="flex items-center justify-between text-[12px]">
              <span className="font-mono font-semibold text-[#0b192c]">
                {item.label}{" "}
                <span className="font-sans font-normal text-[#5c6e82]">
                  ({item.used}/{item.total} units allocated)
                </span>
              </span>
              <span className="font-semibold text-[#0b192c]">{item.utilization}%</span>
            </div>
            <div className="w-full h-3 rounded-full bg-[#e5d8c0] overflow-hidden">
              <div
                className="h-full rounded-full transition-all animate-bar-x"
                style={{
                  width: `${Math.min(100, Math.max(2, item.utilization))}%`,
                  background:
                    item.utilization >= 50
                      ? "linear-gradient(90deg, #8a6526, #dfc18b)"
                      : "linear-gradient(90deg, #0b192c, #8a6526)",
                }}
              />
            </div>
          </div>
        ))
      )}
      <div className="pt-2 flex justify-end">
        <Link
          href="/admin/inventory"
          prefetch={false}
          className="text-[12px] underline text-[#8a6526]"
        >
          Manage inventory allocation →
        </Link>
      </div>
    </div>
  );
}

export function AdminChartsSection({
  charts,
  verifiedRevenue,
}: {
  charts: AdminOverviewData["charts"];
  verifiedRevenue: number;
}) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="corner-card rounded-md p-5 bg-white">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-[15px] font-semibold text-[#0b192c]">Monthly Booking Requests</h2>
          <span className="text-[11px] uppercase tracking-wider text-[#5c6e82]">Last 6 months</span>
        </div>
        <MonthlyBookingsSvgChart data={charts.monthly} />
      </div>

      <div className="corner-card rounded-md p-5 bg-white">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-[15px] font-semibold text-[#0b192c]">Monthly Verified Revenue</h2>
          <span className="text-[12px] font-semibold text-[#8a6526]">
            {formatCurrency(verifiedRevenue)} total
          </span>
        </div>
        <MonthlyRevenueSvgChart data={charts.monthly} />
      </div>

      <div className="corner-card rounded-md p-5 bg-white">
        <h2 className="text-[15px] font-semibold text-[#0b192c] mb-3">
          Sales vs Rental Bookings
        </h2>
        <SalesVsRentalDonut data={charts.salesVsRental} />
      </div>

      <div className="corner-card rounded-md p-5 bg-white">
        <h2 className="text-[15px] font-semibold text-[#0b192c] mb-3">
          Product Utilisation (%)
        </h2>
        <ProductUtilizationSvgChart data={charts.productUtilization} />
      </div>
    </div>
  );
}
