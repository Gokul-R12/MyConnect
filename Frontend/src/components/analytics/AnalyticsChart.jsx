import { useState } from "react";

const TONE_COLORS = {
    primary: "#2563eb",
    success: "#059669",
    warning: "#d97706",
    danger: "#dc2626",
    info: "#0284c7",
    purple: "#7c3aed",
};

/**
 * Reusable chart component supporting horizontal proportion bars and SVG trend lines.
 * Renders an honest empty state when there is insufficient data.
 */
export default function AnalyticsChart({
    title,
    subtitle,
    type = "bar",
    data = [],
    labelKey = "label",
    valueKey = "value",
    secondaryKey = null,
    secondaryLabel = "Converted",
    primaryLabel = "Count",
    tone = "primary",
    emptyMessage = "No recorded activity for the selected period.",
    formatValue = (v) => String(v ?? 0),
}) {
    const [hoveredIndex, setHoveredIndex] = useState(null);

    const normalized = Array.isArray(data)
        ? data.map((item) => ({
              label: String(item?.[labelKey] ?? "—").replace(/_/g, " "),
              value: Number(item?.[valueKey] ?? 0),
              secondary: secondaryKey ? Number(item?.[secondaryKey] ?? 0) : null,
          }))
        : [];

    const totalSum = normalized.reduce((sum, item) => sum + item.value + (item.secondary || 0), 0);
    const hasData = normalized.length > 0 && totalSum > 0;
    const strokeColor = TONE_COLORS[tone] || TONE_COLORS.primary;

    return (
        <section className="mc-card mc-chart-card">
            <div className="mc-chart-header">
                <div>
                    <h3 className="mc-card-title">{title}</h3>
                    {subtitle ? <p className="mc-chart-subtitle">{subtitle}</p> : null}
                </div>
            </div>

            {!hasData ? (
                <div className="mc-chart-empty">{emptyMessage}</div>
            ) : type === "line" ? (
                <TrendSvgChart
                    items={normalized}
                    strokeColor={strokeColor}
                    primaryLabel={primaryLabel}
                    secondaryLabel={secondaryLabel}
                    hasSecondary={Boolean(secondaryKey)}
                    hoveredIndex={hoveredIndex}
                    onHover={setHoveredIndex}
                    formatValue={formatValue}
                />
            ) : (
                <HorizontalBarChart
                    items={normalized}
                    strokeColor={strokeColor}
                    totalSum={totalSum}
                    primaryLabel={primaryLabel}
                    formatValue={formatValue}
                />
            )}
        </section>
    );
}

function HorizontalBarChart({ items, strokeColor, totalSum, primaryLabel, formatValue }) {
    const maxVal = Math.max(...items.map((i) => i.value), 1);

    return (
        <div className="mc-bar-chart" role="list" aria-label={primaryLabel}>
            {items.map((item, idx) => {
                const widthPct = Math.max(2, Math.round((item.value / maxVal) * 100));
                const sharePct = totalSum > 0 ? ((item.value / totalSum) * 100).toFixed(1) : "0.0";
                return (
                    <div
                        key={`${item.label}-${idx}`}
                        className="mc-bar-row"
                        role="listitem"
                        title={`${item.label}: ${formatValue(item.value)} (${sharePct}%)`}
                    >
                        <div className="mc-bar-meta">
                            <span className="mc-bar-label">{item.label}</span>
                            <span className="mc-bar-value">
                                {formatValue(item.value)} <small>({sharePct}%)</small>
                            </span>
                        </div>
                        <div className="mc-bar-track">
                            <div
                                className="mc-bar-fill"
                                style={{
                                    width: `${item.value === 0 ? 0 : widthPct}%`,
                                    backgroundColor: strokeColor,
                                }}
                            />
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

function TrendSvgChart({
    items,
    strokeColor,
    primaryLabel,
    secondaryLabel,
    hasSecondary,
    hoveredIndex,
    onHover,
    formatValue,
}) {
    if (items.length < 2) {
        // With a single time bucket, render a single clear metric bar rather than a misleading line
        return (
            <HorizontalBarChart
                items={items}
                strokeColor={strokeColor}
                totalSum={items.reduce((acc, i) => acc + i.value, 0)}
                primaryLabel={primaryLabel}
                formatValue={formatValue}
            />
        );
    }

    const width = 620;
    const height = 210;
    const padLeft = 40;
    const padRight = 20;
    const padTop = 18;
    const padBottom = 34;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const maxVal = Math.max(
        ...items.map((i) => Math.max(i.value, i.secondary ?? 0)),
        1
    );

    const points = items.map((item, idx) => {
        const x = padLeft + (idx / (items.length - 1)) * plotW;
        const y = padTop + plotH - (item.value / maxVal) * plotH;
        const y2 =
            item.secondary !== null
                ? padTop + plotH - (item.secondary / maxVal) * plotH
                : null;
        return { ...item, x, y, y2, idx };
    });

    const primaryPath = points
        .map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
        .join(" ");

    const areaPath =
        `${primaryPath} L${points[points.length - 1].x.toFixed(1)},${(padTop + plotH).toFixed(1)} ` +
        `L${points[0].x.toFixed(1)},${(padTop + plotH).toFixed(1)} Z`;

    const secondaryPath = hasSecondary
        ? points
              .map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y2.toFixed(1)}`)
              .join(" ")
        : null;

    const activePoint = hoveredIndex !== null ? points[hoveredIndex] : null;
    const labelStep = Math.max(1, Math.ceil(points.length / 6));

    return (
        <div className="mc-svg-chart-wrap">
            {activePoint ? (
                <div className="mc-chart-tooltip">
                    <strong>{activePoint.label}</strong>
                    <span>
                        {primaryLabel}: {formatValue(activePoint.value)}
                    </span>
                    {hasSecondary ? (
                        <span>
                            {secondaryLabel}: {formatValue(activePoint.secondary)}
                        </span>
                    ) : null}
                </div>
            ) : null}

            <svg
                viewBox={`0 0 ${width} ${height}`}
                className="mc-svg-chart"
                role="img"
                aria-label={primaryLabel}
            >
                {[0, 0.5, 1].map((ratio) => {
                    const y = padTop + plotH - ratio * plotH;
                    const tick = Math.round(maxVal * ratio);
                    return (
                        <g key={ratio}>
                            <line
                                x1={padLeft}
                                y1={y}
                                x2={width - padRight}
                                y2={y}
                                stroke="#e2e8f0"
                                strokeDasharray="3 3"
                            />
                            <text x={padLeft - 8} y={y + 4} textAnchor="end" fontSize="11" fill="#64748b">
                                {tick}
                            </text>
                        </g>
                    );
                })}

                <path d={areaPath} fill={strokeColor} fillOpacity="0.1" />
                <path d={primaryPath} fill="none" stroke={strokeColor} strokeWidth="2.5" />

                {secondaryPath ? (
                    <path d={secondaryPath} fill="none" stroke="#059669" strokeWidth="2" strokeDasharray="4 3" />
                ) : null}

                {points.map((p) => (
                    <g key={p.idx}>
                        <circle
                            cx={p.x}
                            cy={p.y}
                            r={hoveredIndex === p.idx ? 5.5 : 3.5}
                            fill={strokeColor}
                            stroke="#ffffff"
                            strokeWidth="1.5"
                            onMouseEnter={() => onHover(p.idx)}
                            onMouseLeave={() => onHover(null)}
                            style={{ cursor: "pointer" }}
                        />
                        {hasSecondary ? (
                            <circle cx={p.x} cy={p.y2} r={3} fill="#059669" />
                        ) : null}
                        {p.idx % labelStep === 0 || p.idx === points.length - 1 ? (
                            <text
                                x={p.x}
                                y={height - 10}
                                textAnchor="middle"
                                fontSize="10.5"
                                fill="#64748b"
                            >
                                {p.label.slice(-5)}
                            </text>
                        ) : null}
                    </g>
                ))}
            </svg>

            <div className="mc-chart-legend">
                <span className="mc-legend-item">
                    <span className="mc-legend-swatch" style={{ backgroundColor: strokeColor }} />
                    {primaryLabel}
                </span>
                {hasSecondary ? (
                    <span className="mc-legend-item">
                        <span className="mc-legend-swatch" style={{ backgroundColor: "#059669" }} />
                        {secondaryLabel}
                    </span>
                ) : null}
            </div>
        </div>
    );
}
