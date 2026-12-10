import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AppLayout from "../../components/AppLayout";
import CallDuration from "../../components/calling/CallDuration";
import CallOutcomeBadge from "../../components/calling/CallOutcomeBadge";
import CallStatusBadge from "../../components/calling/CallStatusBadge";
import LogCallModal from "../../components/calling/LogCallModal";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { ROLE_LABELS, ROLES } from "../../services/authService";
import {
    CALL_OUTCOME_LIST,
    formatDurationSeconds,
    getCallDashboard,
} from "../../services/callService";
import { getLabelFromList } from "../../services/leadService";

export default function CallsDashboardPage() {
    const { user } = useAuth();
    const { showToast } = useToast();

    const canViewBranches =
        user?.role === ROLES.SUPER_ADMIN || user?.role === ROLES.BRANCH_ADMIN;

    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [dateFrom, setDateFrom] = useState("");
    const [dateTo, setDateTo] = useState("");
    const [logOpen, setLogOpen] = useState(false);
    const [refreshKey, setRefreshKey] = useState(0);

    useEffect(() => {
        let cancelled = false;

        getCallDashboard({ dateFrom, dateTo })
            .then((result) => {
                if (!cancelled) {
                    setData(result);
                    setError("");
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err.message || "Failed to load calling analytics.");
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setLoading(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [dateFrom, dateTo, refreshKey]);

    const summary = data?.summary || {};
    const totalCalls = Math.max(1, summary.totalCalls || 0);
    const incomingPct = summary.totalCalls
        ? Math.round(((summary.incomingCalls || 0) / totalCalls) * 100)
        : 0;
    const outgoingPct = summary.totalCalls
        ? Math.round(((summary.outgoingCalls || 0) / totalCalls) * 100)
        : 0;

    const answeredPct = summary.totalCalls
        ? Math.round(((summary.answeredCalls || 0) / totalCalls) * 100)
        : 0;
    const missedPct = summary.totalCalls
        ? Math.round(((summary.missedCalls || 0) / totalCalls) * 100)
        : 0;
    const failedPct = summary.totalCalls
        ? Math.round(((summary.failedCalls || 0) / totalCalls) * 100)
        : 0;

    const kpiCards = [
        { label: "Total Calls", value: summary.totalCalls ?? 0 },
        { label: "Calls Today", value: summary.callsToday ?? 0 },
        { label: "This Week", value: summary.callsThisWeek ?? 0 },
        { label: "This Month", value: summary.callsThisMonth ?? 0 },
        { label: "Answered Calls", value: summary.answeredCalls ?? 0, tone: "positive" },
        { label: "Missed / Failed", value: (summary.missedCalls || 0) + (summary.failedCalls || 0), tone: "muted" },
        { label: "Avg Duration", value: formatDurationSeconds(summary.avgDurationSeconds ?? 0) },
        { label: "Pending / Overdue CB", value: `${summary.pendingCallbacks ?? 0} / ${summary.overdueCallbacks ?? 0}` },
    ];

    return (
        <AppLayout>
            <div className="mc-page-header">
                <div>
                    <span className="mc-pill">Calling &amp; Telephony</span>
                    <h1>Calling Dashboard</h1>
                    <p>
                        Live call volume, duration, outcome, and callback analytics scoped to{" "}
                        {ROLE_LABELS[user?.role] || user?.role}.
                    </p>
                </div>
                <div className="mc-quick-actions">
                    <Link to="/calls" className="mc-btn-secondary mc-link-btn">
                        Call History
                    </Link>
                    <Link to="/calls/follow-ups" className="mc-btn-secondary mc-link-btn">
                        Callbacks
                    </Link>
                    <Link to="/analytics/calls" className="mc-btn-secondary mc-link-btn">
                        Call Analytics
                    </Link>
                    <Link to="/calls/settings" className="mc-btn-secondary mc-link-btn">
                        Telephony Settings
                    </Link>
                    <button
                        type="button"
                        className="mc-btn-primary mc-btn-inline"
                        onClick={() => setLogOpen(true)}
                    >
                        + Log Call
                    </button>
                </div>
            </div>

            <section className="mc-panel mc-filter-bar">
                <div className="mc-toolbar mc-toolbar-compact">
                    <input
                        type="date"
                        className="mc-select"
                        value={dateFrom}
                        onChange={(e) => {
                            setLoading(true);
                            setDateFrom(e.target.value);
                        }}
                        aria-label="Filter from date"
                    />
                    <input
                        type="date"
                        className="mc-select"
                        value={dateTo}
                        onChange={(e) => {
                            setLoading(true);
                            setDateTo(e.target.value);
                        }}
                        aria-label="Filter to date"
                    />
                    {(dateFrom || dateTo) && (
                        <button
                            type="button"
                            className="mc-btn-secondary mc-btn-sm"
                            onClick={() => {
                                setLoading(true);
                                setDateFrom("");
                                setDateTo("");
                            }}
                        >
                            Clear Dates
                        </button>
                    )}
                    <span className="mc-text-muted">
                        Total Talk Time: <strong>{formatDurationSeconds(summary.totalDurationSeconds ?? 0)}</strong>
                    </span>
                </div>
            </section>

            {error && (
                <div className="mc-alert mc-alert-error" role="alert">
                    {error}
                </div>
            )}

            <section className="mc-crm-stats-grid" aria-label="Call summary KPIs">
                {kpiCards.map((card) => (
                    <article key={card.label} className="mc-stat-card">
                        <span className="mc-stat-label">{card.label}</span>
                        <strong className={`mc-stat-value ${card.tone ? `mc-stat-${card.tone}` : ""}`}>
                            {loading ? "…" : card.value}
                        </strong>
                    </article>
                ))}
            </section>

            <section className="mc-grid-two">
                <div className="mc-panel">
                    <h2>Incoming vs Outgoing &amp; Resolution</h2>
                    {loading ? (
                        <p className="mc-text-muted">Loading call breakdown...</p>
                    ) : (
                        <div className="mc-chart-bars">
                            <div className="mc-chart-row">
                                <div className="mc-chart-label">
                                    <span>Outgoing Calls</span>
                                    <strong>
                                        {summary.outgoingCalls ?? 0} ({outgoingPct}%)
                                    </strong>
                                </div>
                                <div className="mc-chart-track">
                                    <div className="mc-chart-fill mc-lead-fill-new" style={{ width: `${outgoingPct}%` }} />
                                </div>
                            </div>

                            <div className="mc-chart-row">
                                <div className="mc-chart-label">
                                    <span>Incoming Calls</span>
                                    <strong>
                                        {summary.incomingCalls ?? 0} ({incomingPct}%)
                                    </strong>
                                </div>
                                <div className="mc-chart-track">
                                    <div className="mc-chart-fill mc-lead-fill-interested" style={{ width: `${incomingPct}%` }} />
                                </div>
                            </div>

                            <div className="mc-chart-row">
                                <div className="mc-chart-label">
                                    <span>Answered / Completed</span>
                                    <strong>
                                        {summary.answeredCalls ?? 0} ({answeredPct}%)
                                    </strong>
                                </div>
                                <div className="mc-chart-track">
                                    <div className="mc-chart-fill mc-lead-fill-converted" style={{ width: `${answeredPct}%` }} />
                                </div>
                            </div>

                            <div className="mc-chart-row">
                                <div className="mc-chart-label">
                                    <span>Missed</span>
                                    <strong>
                                        {summary.missedCalls ?? 0} ({missedPct}%)
                                    </strong>
                                </div>
                                <div className="mc-chart-track">
                                    <div className="mc-chart-fill mc-lead-fill-follow_up" style={{ width: `${missedPct}%` }} />
                                </div>
                            </div>

                            <div className="mc-chart-row">
                                <div className="mc-chart-label">
                                    <span>Failed / Busy / Rejected</span>
                                    <strong>
                                        {summary.failedCalls ?? 0} ({failedPct}%)
                                    </strong>
                                </div>
                                <div className="mc-chart-track">
                                    <div className="mc-chart-fill mc-lead-fill-lost" style={{ width: `${failedPct}%` }} />
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                <div className="mc-panel">
                    <h2>Call Outcome Distribution</h2>
                    {loading ? (
                        <p className="mc-text-muted">Loading outcome distribution...</p>
                    ) : !data?.outcomeDistribution?.length ? (
                        <p className="mc-text-muted">No calls recorded yet.</p>
                    ) : (
                        <div className="mc-chart-bars">
                            {data.outcomeDistribution.map((item) => {
                                const pct = summary.totalCalls
                                    ? Math.round((item.count / totalCalls) * 100)
                                    : 0;
                                const label =
                                    item.outcome === "UNSPECIFIED"
                                        ? "Unspecified"
                                        : getLabelFromList(CALL_OUTCOME_LIST, item.outcome);
                                return (
                                    <div key={item.outcome} className="mc-chart-row">
                                        <div className="mc-chart-label">
                                            <span>{label}</span>
                                            <strong>
                                                {item.count} ({pct}%)
                                            </strong>
                                        </div>
                                        <div className="mc-chart-track">
                                            <div
                                                className="mc-chart-fill mc-lead-fill-contacted"
                                                style={{ width: `${pct}%` }}
                                            />
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </section>

            <section className="mc-grid-two">
                <div className="mc-panel">
                    <h2>Employee Call Performance</h2>
                    {loading ? (
                        <p className="mc-text-muted">Loading employee metrics...</p>
                    ) : !data?.employeePerformance?.length ? (
                        <p className="mc-text-muted">No employee call data available.</p>
                    ) : (
                        <div className="mc-table-wrapper">
                            <table className="mc-table">
                                <thead>
                                    <tr>
                                        <th>Employee</th>
                                        <th>Total</th>
                                        <th>Answered</th>
                                        <th>Avg Duration</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {data.employeePerformance.map((emp) => (
                                        <tr key={emp.employeeId}>
                                            <td>
                                                <div className="mc-cell-stack">
                                                    <strong>{emp.name}</strong>
                                                    <span className="mc-text-muted">{emp.email}</span>
                                                </div>
                                            </td>
                                            <td>{emp.totalCalls}</td>
                                            <td>{emp.answeredCalls}</td>
                                            <td>
                                                <CallDuration seconds={emp.avgDurationSeconds} />
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>

                {canViewBranches ? (
                    <div className="mc-panel">
                        <h2>Branch Call Performance</h2>
                        {loading ? (
                            <p className="mc-text-muted">Loading branch metrics...</p>
                        ) : !data?.branchPerformance?.length ? (
                            <p className="mc-text-muted">No branch call data available.</p>
                        ) : (
                            <div className="mc-table-wrapper">
                                <table className="mc-table">
                                    <thead>
                                        <tr>
                                            <th>Branch</th>
                                            <th>Total</th>
                                            <th>Answered</th>
                                            <th>Total Talk Time</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {data.branchPerformance.map((br) => (
                                            <tr key={br.branchId}>
                                                <td>
                                                    <strong>{br.branchName}</strong>
                                                    {br.branchCode && (
                                                        <span className="mc-text-muted"> ({br.branchCode})</span>
                                                    )}
                                                </td>
                                                <td>{br.totalCalls}</td>
                                                <td>{br.answeredCalls}</td>
                                                <td>
                                                    <CallDuration seconds={br.totalDurationSeconds} />
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="mc-panel">
                        <h2>Upcoming Callbacks</h2>
                        {loading ? (
                            <p className="mc-text-muted">Loading callbacks...</p>
                        ) : !data?.upcomingCallbacks?.length ? (
                            <p className="mc-text-muted">No upcoming callbacks scheduled.</p>
                        ) : (
                            <ul className="mc-timeline">
                                {data.upcomingCallbacks.map((cb) => (
                                    <li key={cb.id} className="mc-timeline-item">
                                        <div className="mc-timeline-head">
                                            <span className={`mc-lead-badge mc-callback-status-${cb.status.toLowerCase()}`}>
                                                {cb.status}
                                            </span>
                                            {cb.lead && (
                                                <Link to={`/crm/leads/${cb.lead.id}`} className="mc-timeline-lead">
                                                    {cb.lead.firstName} {cb.lead.lastName} ({cb.lead.phone})
                                                </Link>
                                            )}
                                        </div>
                                        <span className="mc-timeline-meta">
                                            Scheduled: {new Date(cb.scheduledAt).toLocaleString()}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                )}
            </section>

            <section className="mc-grid-two">
                <div className="mc-panel">
                    <h2>Recent Calls</h2>
                    {loading ? (
                        <p className="mc-text-muted">Loading recent calls...</p>
                    ) : !data?.recentCalls?.length ? (
                        <p className="mc-text-muted">No calls logged yet.</p>
                    ) : (
                        <div className="mc-table-wrapper">
                            <table className="mc-table">
                                <thead>
                                    <tr>
                                        <th>Call</th>
                                        <th>Phone / Lead</th>
                                        <th>Status</th>
                                        <th>Outcome</th>
                                        <th>Duration</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {data.recentCalls.map((c) => (
                                        <tr key={c.id}>
                                            <td>
                                                <Link to={`/calls/${c.id}`} className="mc-lead-link">
                                                    {c.callNumber}
                                                </Link>
                                                <div className="mc-text-muted">{c.direction}</div>
                                            </td>
                                            <td>
                                                <div>{c.phoneNumber}</div>
                                                <div className="mc-text-muted">
                                                    {c.lead
                                                        ? `${c.lead.firstName} ${c.lead.lastName}`
                                                        : "Unlinked"}
                                                </div>
                                            </td>
                                            <td>
                                                <CallStatusBadge status={c.status} />
                                            </td>
                                            <td>
                                                <CallOutcomeBadge outcome={c.outcome} />
                                            </td>
                                            <td>
                                                <CallDuration seconds={c.durationSeconds} />
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>

                {canViewBranches && (
                    <div className="mc-panel">
                        <h2>Upcoming &amp; Overdue Callbacks</h2>
                        {loading ? (
                            <p className="mc-text-muted">Loading callbacks...</p>
                        ) : !data?.upcomingCallbacks?.length ? (
                            <p className="mc-text-muted">No pending or overdue callbacks.</p>
                        ) : (
                            <ul className="mc-timeline">
                                {data.upcomingCallbacks.map((cb) => (
                                    <li key={cb.id} className="mc-timeline-item">
                                        <div className="mc-timeline-head">
                                            <span className={`mc-lead-badge mc-callback-status-${cb.status.toLowerCase()}`}>
                                                {cb.status}
                                            </span>
                                            {cb.lead && (
                                                <Link to={`/crm/leads/${cb.lead.id}`} className="mc-timeline-lead">
                                                    {cb.lead.firstName} {cb.lead.lastName}
                                                </Link>
                                            )}
                                        </div>
                                        <p className="mc-timeline-desc">{cb.notes || "Scheduled callback"}</p>
                                        <span className="mc-timeline-meta">
                                            {cb.assignedTo?.name || "—"} ·{" "}
                                            {new Date(cb.scheduledAt).toLocaleString()}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                )}
            </section>

            <LogCallModal
                isOpen={logOpen}
                onClose={() => setLogOpen(false)}
                onSaved={(created) => {
                    showToast(`Call ${created?.callNumber || ""} logged successfully.`);
                    setLoading(true);
                    setRefreshKey((k) => k + 1);
                }}
            />
        </AppLayout>
    );
}
