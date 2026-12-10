import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import AppLayout from "../../components/AppLayout";
import CallDuration from "../../components/calling/CallDuration";
import CallOutcomeBadge from "../../components/calling/CallOutcomeBadge";
import CallStatusBadge from "../../components/calling/CallStatusBadge";
import ScheduleCallbackModal from "../../components/calling/ScheduleCallbackModal";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { ROLES } from "../../services/authService";
import {
    CALL_OUTCOME_LIST,
    CALL_STATUS_LIST,
    getCall,
    getRecordingStreamUrl,
    transferCall,
    updateCall,
} from "../../services/callService";
import { listTelephonyExtensions } from "../../services/telephonyService";
import Modal from "../../components/common/Modal";
import { LEAD_ACTIVITY_LABELS } from "../../services/leadService";

export default function CallDetailsPage() {
    const { id } = useParams();
    const { user } = useAuth();
    const { showToast } = useToast();

    const [call, setCall] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [refreshKey, setRefreshKey] = useState(0);

    const [status, setStatus] = useState("");
    const [outcome, setOutcome] = useState("");
    const [notes, setNotes] = useState("");
    const [saving, setSaving] = useState(false);
    const [callbackModalOpen, setCallbackModalOpen] = useState(false);
    const [transferModalOpen, setTransferModalOpen] = useState(false);
    const [extensions, setExtensions] = useState([]);
    const [transferTargetId, setTransferTargetId] = useState("");
    const [transferReason, setTransferReason] = useState("");
    const [transferring, setTransferring] = useState(false);

    useEffect(() => {
        let cancelled = false;

        getCall(id)
            .then((res) => {
                if (!cancelled) {
                    const loaded = res?.data || null;
                    setCall(loaded);
                    setStatus(loaded?.status || "");
                    setOutcome(loaded?.outcome || "");
                    setNotes(loaded?.notes || "");
                    setError("");
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err.message || "Failed to load call details.");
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
    }, [id, refreshKey]);

    const canEditCall =
        call &&
        (user?.role !== ROLES.EMPLOYEE || call.employeeId === user?.id);

    const openTransferModal = async () => {
        setTransferModalOpen(true);
        try {
            const res = await listTelephonyExtensions();
            const list = (res?.data || []).filter((emp) => emp.id !== call?.employeeId);
            setExtensions(list);
            setTransferTargetId(list[0]?.id ? String(list[0].id) : "");
        } catch {
            setExtensions([]);
        }
    };

    const handleTransferSubmit = async (e) => {
        e.preventDefault();
        if (!call || !transferTargetId) return;
        setTransferring(true);
        try {
            const res = await transferCall(call.id, {
                targetEmployeeId: Number(transferTargetId),
                reason: transferReason.trim() || undefined,
            });
            showToast(res?.message || "Call transferred successfully.");
            setTransferModalOpen(false);
            setTransferReason("");
            setLoading(true);
            setRefreshKey((k) => k + 1);
        } catch (err) {
            showToast(err.message || "Failed to transfer call.", "error");
        } finally {
            setTransferring(false);
        }
    };

    const handleSaveChanges = async (event) => {
        event.preventDefault();
        if (!call) return;
        setSaving(true);
        try {
            await updateCall(call.id, {
                status,
                outcome: outcome || null,
                notes: notes.trim() || null,
            });
            showToast("Call log updated.");
            setLoading(true);
            setRefreshKey((k) => k + 1);
        } catch (err) {
            showToast(err.message || "Failed to update call.", "error");
        } finally {
            setSaving(false);
        }
    };

    return (
        <AppLayout>
            <div className="mc-page-header">
                <div>
                    <Link to="/calls" className="mc-back-link">
                        ← Back to Call History
                    </Link>
                    <h1>
                        {call ? `Call ${call.callNumber}` : "Call Details"}{" "}
                        {call && <span className="mc-code-chip">{call.direction}</span>}
                    </h1>
                    {call && (
                        <div className="mc-badge-row">
                            <CallStatusBadge status={call.status} />
                            <CallOutcomeBadge outcome={call.outcome} />
                            <span className="mc-code-chip">{call.source}</span>
                        </div>
                    )}
                </div>
                <div className="mc-quick-actions">
                    {canEditCall ? (
                        <button
                            type="button"
                            className="mc-btn-secondary"
                            onClick={openTransferModal}
                        >
                            Transfer Call
                        </button>
                    ) : null}
                    {call?.lead && (
                        <>
                            <button
                                type="button"
                                className="mc-btn-secondary"
                                onClick={() => setCallbackModalOpen(true)}
                            >
                                + Schedule Callback
                            </button>
                            <Link to={`/crm/leads/${call.lead.id}`} className="mc-btn-primary mc-btn-inline mc-link-btn">
                                Open Lead
                            </Link>
                        </>
                    )}
                </div>
            </div>

            {error && (
                <div className="mc-alert mc-alert-error" role="alert">
                    {error}
                </div>
            )}

            {loading && !call ? (
                <div className="mc-table-state">
                    <div className="mc-spinner" aria-hidden="true" />
                    <p>Loading call details...</p>
                </div>
            ) : call ? (
                <>
                    <section className="mc-grid-two">
                        <div className="mc-panel">
                            <h2>Call Metadata</h2>
                            <dl className="mc-detail-list">
                                <div>
                                    <dt>Call Number</dt>
                                    <dd>{call.callNumber}</dd>
                                </div>
                                <div>
                                    <dt>Phone Number</dt>
                                    <dd>{call.phoneNumber}</dd>
                                </div>
                                <div>
                                    <dt>Started At</dt>
                                    <dd>{new Date(call.startedAt).toLocaleString()}</dd>
                                </div>
                                <div>
                                    <dt>Ended At</dt>
                                    <dd>{call.endedAt ? new Date(call.endedAt).toLocaleString() : "—"}</dd>
                                </div>
                                <div>
                                    <dt>Duration</dt>
                                    <dd>
                                        <CallDuration seconds={call.durationSeconds} />
                                    </dd>
                                </div>
                                <div>
                                    <dt>Source / Provider</dt>
                                    <dd>
                                        {call.source}
                                        {call.providerName ? ` (${call.providerName})` : ""}
                                    </dd>
                                </div>
                                <div>
                                    <dt>Employee</dt>
                                    <dd>
                                        {call.employee?.name || "—"}
                                        {call.employee?.extension ? ` (Ext ${call.employee.extension})` : ""}
                                    </dd>
                                </div>
                                <div>
                                    <dt>Branch / Team</dt>
                                    <dd>
                                        {call.branch?.name || "—"}
                                        {call.team?.name ? ` · ${call.team.name}` : ""}
                                    </dd>
                                </div>
                                {call.virtualNumber ? (
                                    <div>
                                        <dt>Virtual Number</dt>
                                        <dd>{call.virtualNumber}</dd>
                                    </div>
                                ) : null}
                                {call.transferredTo ? (
                                    <div>
                                        <dt>Transfer History</dt>
                                        <dd>
                                            {call.transferredFrom?.name || "Previous Agent"} →{" "}
                                            {call.transferredTo?.name}
                                            {call.transferredAt
                                                ? ` (${new Date(call.transferredAt).toLocaleString()})`
                                                : ""}
                                        </dd>
                                    </div>
                                ) : null}
                            </dl>

                            {(call.hasRecording || call.recordingUrl) && (
                                <div className="mc-sublist">
                                    <h3>Authorized Call Recording</h3>
                                    <audio
                                        controls
                                        preload="none"
                                        crossOrigin="use-credentials"
                                        src={getRecordingStreamUrl(call.id)}
                                        style={{ width: "100%", marginTop: "8px" }}
                                    />
                                    <div style={{ marginTop: "8px" }}>
                                        <a
                                            href={getRecordingStreamUrl(call.id, { download: true })}
                                            className="mc-btn-secondary mc-btn-sm mc-link-btn"
                                        >
                                            Download Recording
                                        </a>
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="mc-panel">
                            <h2>Customer / Lead &amp; Update</h2>
                            <dl className="mc-detail-list">
                                <div>
                                    <dt>Linked Lead</dt>
                                    <dd>
                                        {call.lead ? (
                                            <Link to={`/crm/leads/${call.lead.id}`} className="mc-lead-link">
                                                {call.lead.leadNumber} · {call.lead.firstName} {call.lead.lastName}
                                            </Link>
                                        ) : (
                                            "Not linked"
                                        )}
                                    </dd>
                                </div>
                                <div>
                                    <dt>Lead Phone</dt>
                                    <dd>{call.lead?.phone || "—"}</dd>
                                </div>
                            </dl>

                            {canEditCall && (
                                <form className="mc-form mc-sublist" onSubmit={handleSaveChanges}>
                                    <div className="mc-form-grid">
                                        <div className="mc-field">
                                            <label htmlFor="call-detail-status">Status</label>
                                            <select
                                                id="call-detail-status"
                                                value={status}
                                                onChange={(e) => setStatus(e.target.value)}
                                                disabled={saving}
                                            >
                                                {CALL_STATUS_LIST.map((item) => (
                                                    <option key={item.value} value={item.value}>
                                                        {item.label}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                        <div className="mc-field">
                                            <label htmlFor="call-detail-outcome">Outcome</label>
                                            <select
                                                id="call-detail-outcome"
                                                value={outcome}
                                                onChange={(e) => setOutcome(e.target.value)}
                                                disabled={saving}
                                            >
                                                <option value="">Unspecified</option>
                                                {CALL_OUTCOME_LIST.map((item) => (
                                                    <option key={item.value} value={item.value}>
                                                        {item.label}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>
                                    <div className="mc-field">
                                        <label htmlFor="call-detail-notes">Notes</label>
                                        <textarea
                                            id="call-detail-notes"
                                            rows={3}
                                            value={notes}
                                            onChange={(e) => setNotes(e.target.value)}
                                            disabled={saving}
                                        />
                                    </div>
                                    <div className="mc-modal-actions">
                                        <button
                                            type="submit"
                                            className="mc-btn-primary mc-btn-inline"
                                            disabled={saving}
                                        >
                                            {saving ? "Saving..." : "Update Call"}
                                        </button>
                                    </div>
                                </form>
                            )}
                        </div>
                    </section>

                    <section className="mc-grid-two">
                        <div className="mc-panel">
                            <h2>Associated Callbacks</h2>
                            {!call.followUps?.length ? (
                                <p className="mc-text-muted">No callbacks scheduled from this call.</p>
                            ) : (
                                <ul className="mc-timeline">
                                    {call.followUps.map((cb) => (
                                        <li key={cb.id} className="mc-timeline-item">
                                            <div className="mc-timeline-head">
                                                <span className={`mc-lead-badge mc-callback-status-${cb.status.toLowerCase()}`}>
                                                    {cb.status}
                                                </span>
                                                <span className="mc-text-muted">
                                                    {new Date(cb.scheduledAt).toLocaleString()}
                                                </span>
                                            </div>
                                            <p className="mc-timeline-desc">{cb.notes || "Scheduled callback"}</p>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>

                        <div className="mc-panel">
                            <h2>Related Lead Call Activities</h2>
                            {!call.relatedLeadActivities?.length ? (
                                <p className="mc-text-muted">No related lead call activities.</p>
                            ) : (
                                <ul className="mc-timeline">
                                    {call.relatedLeadActivities.map((act) => (
                                        <li key={act.id} className="mc-timeline-item">
                                            <div className="mc-timeline-head">
                                                <span className="mc-code-chip">
                                                    {LEAD_ACTIVITY_LABELS[act.activityType] || act.activityType}
                                                </span>
                                            </div>
                                            <p className="mc-timeline-desc">{act.description}</p>
                                            <span className="mc-timeline-meta">
                                                {act.user?.name || "System"} ·{" "}
                                                {new Date(act.createdAt).toLocaleString()}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </section>

                    {call.lead && (
                        <ScheduleCallbackModal
                            isOpen={callbackModalOpen}
                            preselectedLead={call.lead}
                            preselectedCallId={call.id}
                            onClose={() => setCallbackModalOpen(false)}
                            onSaved={() => {
                                showToast("Callback scheduled.");
                                setLoading(true);
                                setRefreshKey((k) => k + 1);
                            }}
                        />
                    )}

                    <Modal
                        isOpen={transferModalOpen}
                        title={`Transfer Call ${call.callNumber}`}
                        subtitle="Assign this call to another active employee in your permitted scope."
                        onClose={() => setTransferModalOpen(false)}
                    >
                        <form className="mc-form" onSubmit={handleTransferSubmit}>
                            <div className="mc-field">
                                <label htmlFor="transfer-target-emp">Target Employee</label>
                                <select
                                    id="transfer-target-emp"
                                    required
                                    value={transferTargetId}
                                    onChange={(e) => setTransferTargetId(e.target.value)}
                                >
                                    {extensions.length === 0 ? (
                                        <option value="">No eligible active employees available</option>
                                    ) : null}
                                    {extensions.map((emp) => (
                                        <option key={emp.id} value={emp.id}>
                                            {emp.name}
                                            {emp.extension ? ` (Ext ${emp.extension})` : ""} · {emp.role}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div className="mc-field">
                                <label htmlFor="transfer-reason">Transfer Note (Optional)</label>
                                <textarea
                                    id="transfer-reason"
                                    rows={2}
                                    value={transferReason}
                                    onChange={(e) => setTransferReason(e.target.value)}
                                    placeholder="Context for receiving agent..."
                                />
                            </div>
                            <div className="mc-modal-actions">
                                <button
                                    type="button"
                                    className="mc-btn-secondary"
                                    onClick={() => setTransferModalOpen(false)}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="mc-btn-primary mc-btn-inline"
                                    disabled={transferring || !transferTargetId}
                                >
                                    {transferring ? "Transferring..." : "Confirm Transfer"}
                                </button>
                            </div>
                        </form>
                    </Modal>
                </>
            ) : null}
        </AppLayout>
    );
}
