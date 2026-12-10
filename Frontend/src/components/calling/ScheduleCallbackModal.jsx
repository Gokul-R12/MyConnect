import { useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { ROLE_LABELS, ROLES } from "../../services/authService";
import { createFollowUp } from "../../services/callService";
import { listEmployees } from "../../services/employeeService";
import { listLeads } from "../../services/leadService";
import Modal from "../common/Modal";

const toLocalDatetimeInput = (date = new Date(Date.now() + 24 * 60 * 60 * 1000)) => {
    const pad = (n) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
        date.getHours()
    )}:${pad(date.getMinutes())}`;
};

function ScheduleCallbackBody({ preselectedLead, preselectedCallId, onClose, onSaved }) {
    const { user } = useAuth();
    const canAssignOther = user?.role !== ROLES.EMPLOYEE;

    const [leadId, setLeadId] = useState(preselectedLead?.id ? String(preselectedLead.id) : "");
    const [leadSearch, setLeadSearch] = useState("");
    const [leads, setLeads] = useState(preselectedLead ? [preselectedLead] : []);
    const [employees, setEmployees] = useState([]);
    const [assignedToId, setAssignedToId] = useState(user?.id ? String(user.id) : "");
    const [scheduledAt, setScheduledAt] = useState(() => toLocalDatetimeInput());
    const [notes, setNotes] = useState("");
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (preselectedLead) {
            return;
        }
        let cancelled = false;
        listLeads({ page: 1, limit: 30, search: leadSearch.trim(), isArchived: false })
            .then((res) => {
                if (!cancelled) {
                    setLeads(res?.data || []);
                }
            })
            .catch(() => {});

        return () => {
            cancelled = true;
        };
    }, [leadSearch, preselectedLead]);

    useEffect(() => {
        if (!canAssignOther) {
            return;
        }
        let cancelled = false;
        listEmployees({ page: 1, limit: 100, isActive: true })
            .then((res) => {
                if (!cancelled) {
                    setEmployees(res?.data || []);
                }
            })
            .catch(() => {});

        return () => {
            cancelled = true;
        };
    }, [canAssignOther]);

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError("");

        if (!leadId) {
            setError("Please select a lead.");
            return;
        }

        setSaving(true);
        try {
            const res = await createFollowUp({
                leadId: Number(leadId),
                ...(preselectedCallId ? { callId: Number(preselectedCallId) } : {}),
                ...(canAssignOther && assignedToId ? { assignedToId: Number(assignedToId) } : {}),
                scheduledAt: new Date(scheduledAt).toISOString(),
                notes: notes.trim() || null,
            });
            onSaved(res?.data);
            onClose();
        } catch (err) {
            setError(err.message || "Failed to schedule callback.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <>
            {error && <div className="mc-alert mc-alert-error">{error}</div>}
            <form className="mc-form" onSubmit={handleSubmit}>
                {!preselectedLead && (
                    <div className="mc-field">
                        <label htmlFor="cb-lead-search">Search Lead</label>
                        <input
                            id="cb-lead-search"
                            value={leadSearch}
                            onChange={(e) => setLeadSearch(e.target.value)}
                            placeholder="Search lead by name, phone, or #..."
                            disabled={saving}
                        />
                    </div>
                )}

                <div className="mc-field">
                    <label htmlFor="cb-lead-select">Lead *</label>
                    <select
                        id="cb-lead-select"
                        value={leadId}
                        onChange={(e) => setLeadId(e.target.value)}
                        required
                        disabled={saving || Boolean(preselectedLead)}
                    >
                        <option value="">Select lead</option>
                        {leads.map((l) => (
                            <option key={l.id} value={l.id}>
                                {l.leadNumber} · {l.firstName} {l.lastName} ({l.phone})
                            </option>
                        ))}
                    </select>
                </div>

                {canAssignOther && (
                    <div className="mc-field">
                        <label htmlFor="cb-assignee">Assign To</label>
                        <select
                            id="cb-assignee"
                            value={assignedToId}
                            onChange={(e) => setAssignedToId(e.target.value)}
                            disabled={saving}
                        >
                            <option value={user?.id || ""}>Self ({user?.name})</option>
                            {employees
                                .filter((e) => e.id !== user?.id && e.organizationId && e.branchId)
                                .map((emp) => (
                                    <option key={emp.id} value={emp.id}>
                                        {emp.name} · {ROLE_LABELS[emp.role] || emp.role}
                                    </option>
                                ))}
                        </select>
                    </div>
                )}

                <div className="mc-field">
                    <label htmlFor="cb-scheduled-at">Scheduled Date &amp; Time *</label>
                    <input
                        id="cb-scheduled-at"
                        type="datetime-local"
                        value={scheduledAt}
                        onChange={(e) => setScheduledAt(e.target.value)}
                        required
                        disabled={saving}
                    />
                </div>

                <div className="mc-field">
                    <label htmlFor="cb-notes">Notes</label>
                    <textarea
                        id="cb-notes"
                        rows={3}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Reminder or context for callback..."
                        disabled={saving}
                    />
                </div>

                <div className="mc-modal-actions">
                    <button
                        type="button"
                        className="mc-btn-secondary"
                        onClick={onClose}
                        disabled={saving}
                    >
                        Cancel
                    </button>
                    <button type="submit" className="mc-btn-primary mc-btn-inline" disabled={saving}>
                        {saving ? "Scheduling..." : "Schedule Callback"}
                    </button>
                </div>
            </form>
        </>
    );
}

export default function ScheduleCallbackModal({
    isOpen,
    preselectedLead = null,
    preselectedCallId = null,
    onClose,
    onSaved,
}) {
    return (
        <Modal
            isOpen={isOpen}
            title="Schedule Follow-Up Callback"
            subtitle="Overdue status is tracked automatically if a pending callback passes its scheduled time."
            onClose={onClose}
            size="sm"
        >
            {isOpen && (
                <ScheduleCallbackBody
                    key={preselectedLead ? `cb-lead-${preselectedLead.id}` : "cb-new"}
                    preselectedLead={preselectedLead}
                    preselectedCallId={preselectedCallId}
                    onClose={onClose}
                    onSaved={onSaved}
                />
            )}
        </Modal>
    );
}
