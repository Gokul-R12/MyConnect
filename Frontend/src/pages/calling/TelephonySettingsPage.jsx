import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AppLayout from "../../components/AppLayout";
import DataTable from "../../components/common/DataTable";
import StatusBadge from "../../components/common/StatusBadge";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { ROLES } from "../../services/authService";
import {
    getTelephonyConfig,
    listTelephonyExtensions,
    ROUTING_STRATEGY_OPTIONS,
    saveTelephonyConfig,
    TELEPHONY_PROVIDER_OPTIONS,
} from "../../services/telephonyService";

export default function TelephonySettingsPage() {
    const { user } = useAuth();
    const { showToast } = useToast();
    const isSuperAdmin = user?.role === ROLES.SUPER_ADMIN;

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [providers, setProviders] = useState({});
    const [extensions, setExtensions] = useState([]);

    const [provider, setProvider] = useState("twilio");
    const [primaryVirtualNumber, setPrimaryVirtualNumber] = useState("");
    const [secondaryVirtualNumber, setSecondaryVirtualNumber] = useState("");
    const [routingStrategy, setRoutingStrategy] = useState("LEAD_OWNER_FIRST");
    const [recordingEnabled, setRecordingEnabled] = useState(true);
    const [autoDispositionEnabled, setAutoDispositionEnabled] = useState(true);
    const [defaultCallbackMinutes, setDefaultCallbackMinutes] = useState(60);
    const [isActive, setIsActive] = useState(true);

    useEffect(() => {
        let cancelled = false;
        Promise.all([getTelephonyConfig(), listTelephonyExtensions()])
            .then(([cfgRes, extRes]) => {
                if (cancelled) return;
                const cfg = cfgRes?.data?.config;
                setProviders(cfgRes?.data?.providers || {});
                setExtensions(extRes?.data || []);
                if (cfg) {
                    setProvider(cfg.provider || "twilio");
                    setPrimaryVirtualNumber(cfg.primaryVirtualNumber || "");
                    setSecondaryVirtualNumber(cfg.secondaryVirtualNumber || "");
                    setRoutingStrategy(cfg.routingStrategy || "LEAD_OWNER_FIRST");
                    setRecordingEnabled(Boolean(cfg.recordingEnabled));
                    setAutoDispositionEnabled(Boolean(cfg.autoDispositionEnabled));
                    setDefaultCallbackMinutes(cfg.defaultCallbackMinutes || 60);
                    setIsActive(Boolean(cfg.isActive));
                }
                setError("");
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err.message || "Failed to load telephony configuration.");
                }
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, []);

    const handleSave = async (e) => {
        e.preventDefault();
        setSaving(true);
        try {
            const res = await saveTelephonyConfig({
                provider,
                primaryVirtualNumber: primaryVirtualNumber.trim(),
                secondaryVirtualNumber: secondaryVirtualNumber.trim() || null,
                routingStrategy,
                recordingEnabled,
                autoDispositionEnabled,
                defaultCallbackMinutes: Number(defaultCallbackMinutes) || 60,
                isActive,
            });
            setProviders(res?.data?.providers || providers);
            showToast("Telephony virtual numbers & routing settings saved.");
        } catch (err) {
            showToast(err.message || "Failed to save telephony settings.", "error");
        } finally {
            setSaving(false);
        }
    };

    const providerList = Object.values(providers);

    return (
        <AppLayout>
            <div className="mc-page-header">
                <div>
                    <Link to="/calls" className="mc-back-link">
                        ← Back to Call History
                    </Link>
                    <h1>Telephony Configuration &amp; Virtual Numbers</h1>
                    <p>
                        Manage central virtual numbers, incoming routing rules, recording policy, and employee extensions.
                    </p>
                </div>
            </div>

            {error ? (
                <div className="mc-alert mc-alert-error" role="alert">
                    {error}
                </div>
            ) : null}

            <section className="mc-stats-grid mc-analytics-kpi-grid">
                {providerList.map((p) => (
                    <div key={p.name} className={`mc-stat-card mc-kpi-card ${p.configured ? "mc-kpi-success" : "mc-kpi-warning"}`}>
                        <span className="mc-stat-label">Provider: {p.name.toUpperCase()}</span>
                        <strong className="mc-stat-value" style={{ fontSize: "1.1rem" }}>
                            {p.configured ? "Credentials Active" : "Awaiting Server Env Credentials"}
                        </strong>
                        {!p.configured && p.missingEnv?.length ? (
                            <span className="mc-kpi-subtitle">
                                Missing Backend env: {p.missingEnv.join(", ")}
                            </span>
                        ) : (
                            <span className="mc-kpi-subtitle">Server credentials detected securely in env</span>
                        )}
                    </div>
                ))}
            </section>

            <section className="mc-panel" style={{ marginBottom: "20px" }}>
                <h2>Central Virtual Numbers &amp; Routing Policy</h2>
                {loading ? (
                    <div className="mc-table-state">
                        <div className="mc-spinner" aria-hidden="true" />
                        <p>Loading telephony settings...</p>
                    </div>
                ) : (
                    <form className="mc-form" onSubmit={handleSave}>
                        <div className="mc-form-grid">
                            <div className="mc-field">
                                <label htmlFor="tel-provider">Active Provider Adapter</label>
                                <select
                                    id="tel-provider"
                                    value={provider}
                                    onChange={(e) => setProvider(e.target.value)}
                                    disabled={!isSuperAdmin || saving}
                                >
                                    {TELEPHONY_PROVIDER_OPTIONS.map((opt) => (
                                        <option key={opt.value} value={opt.value}>
                                            {opt.label}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className="mc-field">
                                <label htmlFor="tel-routing">Incoming Routing Strategy</label>
                                <select
                                    id="tel-routing"
                                    value={routingStrategy}
                                    onChange={(e) => setRoutingStrategy(e.target.value)}
                                    disabled={!isSuperAdmin || saving}
                                >
                                    {ROUTING_STRATEGY_OPTIONS.map((opt) => (
                                        <option key={opt.value} value={opt.value}>
                                            {opt.label}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className="mc-field">
                                <label htmlFor="tel-primary">Primary Central Virtual Number *</label>
                                <input
                                    id="tel-primary"
                                    type="text"
                                    required
                                    placeholder="+918040001001"
                                    value={primaryVirtualNumber}
                                    onChange={(e) => setPrimaryVirtualNumber(e.target.value)}
                                    disabled={!isSuperAdmin || saving}
                                />
                            </div>

                            <div className="mc-field">
                                <label htmlFor="tel-secondary">Secondary Central Virtual Number</label>
                                <input
                                    id="tel-secondary"
                                    type="text"
                                    placeholder="+918040001002"
                                    value={secondaryVirtualNumber}
                                    onChange={(e) => setSecondaryVirtualNumber(e.target.value)}
                                    disabled={!isSuperAdmin || saving}
                                />
                            </div>

                            <div className="mc-field">
                                <label htmlFor="tel-cb-min">Default Callback Delay (Minutes)</label>
                                <input
                                    id="tel-cb-min"
                                    type="number"
                                    min={5}
                                    max={10080}
                                    value={defaultCallbackMinutes}
                                    onChange={(e) => setDefaultCallbackMinutes(e.target.value)}
                                    disabled={!isSuperAdmin || saving}
                                />
                            </div>
                        </div>

                        <div className="mc-badge-row" style={{ marginTop: "12px", gap: "20px" }}>
                            <label className="mc-checkbox-label">
                                <input
                                    type="checkbox"
                                    checked={recordingEnabled}
                                    onChange={(e) => setRecordingEnabled(e.target.checked)}
                                    disabled={!isSuperAdmin || saving}
                                />
                                <span>Automatic Call Recording</span>
                            </label>
                            <label className="mc-checkbox-label">
                                <input
                                    type="checkbox"
                                    checked={autoDispositionEnabled}
                                    onChange={(e) => setAutoDispositionEnabled(e.target.checked)}
                                    disabled={!isSuperAdmin || saving}
                                />
                                <span>Automatic Post-Call Disposition Mapping</span>
                            </label>
                            <label className="mc-checkbox-label">
                                <input
                                    type="checkbox"
                                    checked={isActive}
                                    onChange={(e) => setIsActive(e.target.checked)}
                                    disabled={!isSuperAdmin || saving}
                                />
                                <span>Telephony Integration Enabled</span>
                            </label>
                        </div>

                        {isSuperAdmin ? (
                            <div className="mc-modal-actions" style={{ marginTop: "16px" }}>
                                <button
                                    type="submit"
                                    className="mc-btn-primary mc-btn-inline"
                                    disabled={saving}
                                >
                                    {saving ? "Saving..." : "Save Telephony Settings"}
                                </button>
                            </div>
                        ) : (
                            <p className="mc-text-muted" style={{ marginTop: "12px" }}>
                                Only Super Admins can modify organization virtual numbers and routing policies.
                            </p>
                        )}
                    </form>
                )}
            </section>

            <section className="mc-panel">
                <h2>Employee Extension Directory</h2>
                <p className="mc-text-muted">
                    Unique extensions used for inbound routing, click-to-dial, and live call transfers.
                </p>
                <DataTable
                    columns={[
                        { key: "name", header: "Employee" },
                        { key: "role", header: "Role" },
                        {
                            key: "extension",
                            header: "Extension",
                            render: (r) =>
                                r.extension ? (
                                    <span className="mc-code-chip">{r.extension}</span>
                                ) : (
                                    <span className="mc-text-muted">Unassigned</span>
                                ),
                        },
                        {
                            key: "branch",
                            header: "Branch",
                            render: (r) => r.branch?.name || "—",
                        },
                        {
                            key: "team",
                            header: "Team",
                            render: (r) => r.team?.name || "—",
                        },
                        {
                            key: "status",
                            header: "Status",
                            render: () => <StatusBadge active activeLabel="Active" />,
                        },
                    ]}
                    rows={extensions}
                    loading={loading}
                    emptyMessage="No active employees found in scope."
                />
            </section>
        </AppLayout>
    );
}
