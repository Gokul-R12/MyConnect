import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AppLayout from "../../components/AppLayout";
import { LeadStatusBadge } from "../../components/crm/LeadBadges";
import { useAuth } from "../../context/AuthContext";
import { ROLE_LABELS, ROLES } from "../../services/authService";
import { getCallDashboard } from "../../services/callService";
import {
    getCrmDashboard,
    getLabelFromList,
    LEAD_ACTIVITY_LABELS,
    LEAD_STATUS_LIST,
} from "../../services/leadService";

const SUMMARY_CARDS = [
    { key: "totalLeads", label: "Total Leads" },
    { key: "newLeads", label: "New Leads" },
    { key: "contactedLeads", label: "Contacted" },
    { key: "interestedLeads", label: "Interested" },
    { key: "followUpLeads", label: "Follow-up" },
    { key: "convertedLeads", label: "Converted", tone: "positive" },
    { key: "lostLeads", label: "Lost", tone: "muted" },
    { key: "unassignedLeads", label: "Unassigned" },
];

export default function CrmDashboardPage() {
    const { user } = useAuth();
    const [data, setData] = useState(null);
    const [callSummary, setCallSummary] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        let cancelled = false;

        Promise.all([getCrmDashboard(), getCallDashboard().catch(() => null)])
            .then(([crmResult, callResult]) => {
                if (!cancelled) {
                    setData(crmResult);
                    setCallSummary(callResult?.summary || null);
                    setError("");
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err.message || "Failed to load CRM analytics.");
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
    }, []);

    const summary = data?.summary || {};
    const statusDistribution = data?.statusDistribution || [];
    const totalForChart = Math.max(1, summary.totalLeads || 0);
    const branchPerformance = data?.branchPerformance || [];
    const employeePerformance = data?.employeePerformance || [];
    const recentActivities = data?.recentActivities || [];

    return (
        <AppLayout>
            <div className="mc-page-header">
                <div>
                    <span className="mc-pill">CRM Analytics</span>
                    <h1>CRM Dashboard</h1>
                    <p>
                        Live pipeline, conversion, and activity metrics scoped to your{" "}
                        {ROLE_LABELS[user?.role] || user?.role} permissions.
                    </p>
                </div>
                <div className="mc-quick-actions">
                    <Link to="/crm/leads" className="mc-btn-secondary mc-link-btn">
                        {user?.role === ROLES.EMPLOYEE ? "My Leads" : "All Leads"}
                    </Link>
                    <Link to="/crm/pipeline" className="mc-btn-secondary mc-link-btn">
                        Lead Pipeline
                    </Link>
                    <Link to="/analytics/leads" className="mc-btn-secondary mc-link-btn">
                        Lead Analytics
                    </Link>
                    {(user?.role === ROLES.SUPER_ADMIN || user?.role === ROLES.BRANCH_ADMIN) && (
                        <Link to="/crm/import" className="mc-btn-primary mc-btn-inline mc-link-btn">
                            Import CSV
                        </Link>
                    )}
                </div>
            </div>

            {error && (
                <div className="mc-alert mc-alert-error" role="alert">
                    {error}
                </div>
            )}

            <section className="mc-crm-stats-grid" aria-label="Lead summary statistics">
                {SUMMARY_CARDS.map((card) => (
                    <article key={card.key} className="mc-stat-card">
                        <span className="mc-stat-label">{card.label}</span>
                        <strong className={`mc-stat-value ${card.tone ? `mc-stat-${card.tone}` : ""}`}>
                            {loading ? "…" : summary[card.key] ?? 0}
                        </strong>
                    </article>
                ))}
            </section>

            {callSummary && (
                <section className="mc-crm-stats-grid" aria-label="Calling summary statistics">
                    <article className="mc-stat-card">
                        <span className="mc-stat-label">Total Calls</span>
                        <strong className="mc-stat-value">{callSummary.totalCalls ?? 0}</strong>
                    </article>
                    <article className="mc-stat-card">
                        <span className="mc-stat-label">Calls Today</span>
                        <strong className="mc-stat-value">{callSummary.callsToday ?? 0}</strong>
                    </article>
                    <article className="mc-stat-card">
                        <span className="mc-stat-label">Pending Callbacks</span>
                        <strong className="mc-stat-value">{callSummary.pendingCallbacks ?? 0}</strong>
                    </article>
                    <article className="mc-stat-card">
                        <span className="mc-stat-label">Overdue Callbacks</span>
                        <strong className="mc-stat-value mc-text-danger">
                            {callSummary.overdueCallbacks ?? 0}
                        </strong>
                    </article>
                </section>
            )}

            <section className="mc-grid-two">
                <div className="mc-panel">
                    <h2>Lead Status Distribution</h2>
                    {loading ? (
                        <p className="mc-text-muted">Loading chart...</p>
                    ) : (
                        <div className="mc-chart-bars">
                            {statusDistribution.map((item) => {
                                const pct = summary.totalLeads
                                    ? Math.round((item.count / totalForChart) * 100)
                                    : 0;
                                return (
                                    <div key={item.status} className="mc-chart-row">
                                        <div className="mc-chart-label">
                                            <span>{getLabelFromList(LEAD_STATUS_LIST, item.status)}</span>
                                            <strong>
                                                {item.count} ({pct}%)
                                            </strong>
                                        </div>
                                        <div className="mc-chart-track">
                                            <div
                                                className={`mc-chart-fill mc-lead-fill-${item.status.toLowerCase()}`}
                                                style={{ width: `${pct}%` }}
                                            />
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>

                <div className="mc-panel">
                    <h2>Branch Performance</h2>
                    {loading ? (
                        <p className="mc-text-muted">Loading branch performance...</p>
                    ) : branchPerformance.length === 0 ? (
                        <p className="mc-text-muted">No branch lead data available yet.</p>
                    ) : (
                        <div className="mc-table-wrapper">
                            <table className="mc-table">
                                <thead>
                                    <tr>
                                        <th>Branch</th>
                                        <th>Total</th>
                                        <th>Converted</th>
                                        <th>Rate</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {branchPerformance.map((row) => (
                                        <tr key={row.branchId}>
                                            <td>
                                                <strong>{row.branchName}</strong>
                                                {row.branchCode && (
                                                    <span className="mc-text-muted"> ({row.branchCode})</span>
                                                )}
                                            </td>
                                            <td>{row.totalLeads}</td>
                                            <td>{row.convertedLeads}</td>
                                            <td>{row.conversionRate}%</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </section>

            <section className="mc-grid-two">
                <div className="mc-panel">
                    <h2>Employee Performance</h2>
                    {loading ? (
                        <p className="mc-text-muted">Loading employee performance...</p>
                    ) : employeePerformance.length === 0 ? (
                        <p className="mc-text-muted">No assigned lead performance data yet.</p>
                    ) : (
                        <div className="mc-table-wrapper">
                            <table className="mc-table">
                                <thead>
                                    <tr>
                                        <th>Employee</th>
                                        <th>Assigned</th>
                                        <th>Converted</th>
                                        <th>Rate</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {employeePerformance.map((emp) => (
                                        <tr key={emp.userId}>
                                            <td>
                                                <div className="mc-cell-stack">
                                                    <strong>{emp.name}</strong>
                                                    <span className="mc-text-muted">{emp.email}</span>
                                                </div>
                                            </td>
                                            <td>{emp.totalLeads}</td>
                                            <td>{emp.convertedLeads}</td>
                                            <td>{emp.conversionRate}%</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>

                <div className="mc-panel">
                    <h2>Recent Activity Timeline</h2>
                    {loading ? (
                        <p className="mc-text-muted">Loading recent activity...</p>
                    ) : recentActivities.length === 0 ? (
                        <p className="mc-text-muted">No lead activity recorded yet.</p>
                    ) : (
                        <ul className="mc-timeline">
                            {recentActivities.map((act) => (
                                <li key={act.id} className="mc-timeline-item">
                                    <div className="mc-timeline-head">
                                        <span className="mc-code-chip">
                                            {LEAD_ACTIVITY_LABELS[act.activityType] || act.activityType}
                                        </span>
                                        {act.lead && (
                                            <Link to={`/crm/leads/${act.lead.id}`} className="mc-timeline-lead">
                                                {act.lead.leadNumber} · {act.lead.firstName} {act.lead.lastName}
                                            </Link>
                                        )}
                                        {act.lead?.status && <LeadStatusBadge status={act.lead.status} />}
                                    </div>
                                    <p className="mc-timeline-desc">{act.description}</p>
                                    <span className="mc-timeline-meta">
                                        By {act.user?.name || "System"} ·{" "}
                                        {new Date(act.createdAt).toLocaleString()}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </section>
        </AppLayout>
    );
}
