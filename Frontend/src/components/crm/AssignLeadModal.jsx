import { useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { ROLE_LABELS, ROLES } from "../../services/authService";
import { assignLead, bulkAssignLeads } from "../../services/leadService";
import Modal from "../common/Modal";

function AssignLeadFormBody({ lead, leadIds, employees, onClose, onAssigned }) {
    const { user } = useAuth();
    const isBulk = !lead && leadIds.length > 0;
    const canUnassign = user?.role === ROLES.SUPER_ADMIN || user?.role === ROLES.BRANCH_ADMIN;

    const [assignedToId, setAssignedToId] = useState(
        lead?.assignedToId ? String(lead.assignedToId) : ""
    );
    const [reason, setReason] = useState("");
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);

    const eligibleEmployees = employees.filter((emp) => {
        if (!emp.isActive) return false;
        if (!emp.organizationId || !emp.branchId) return false;
        if (lead && user?.role === ROLES.BRANCH_ADMIN && emp.branchId !== lead.branchId) {
            return false;
        }
        if (user?.role === ROLES.TEAM_LEADER && emp.teamId !== user.teamId) {
            return false;
        }
        return true;
    });

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError("");

        if (isBulk && !assignedToId) {
            setError("Please select an active employee for bulk assignment.");
            return;
        }

        setSaving(true);
        try {
            if (isBulk) {
                const res = await bulkAssignLeads({
                    leadIds,
                    assignedToId: Number(assignedToId),
                    reason: reason.trim() || undefined,
                });
                onAssigned(res?.data || [], true);
            } else if (lead) {
                const res = await assignLead(lead.id, {
                    assignedToId: assignedToId ? Number(assignedToId) : null,
                    reason: reason.trim() || undefined,
                });
                onAssigned(res?.data, false);
            }
            onClose();
        } catch (err) {
            setError(err.message || "Failed to assign lead.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <>
            {error && <div className="mc-alert mc-alert-error">{error}</div>}
            <form className="mc-form" onSubmit={handleSubmit}>
                <div className="mc-field">
                    <label htmlFor="assign-lead-employee">Target Employee</label>
                    <select
                        id="assign-lead-employee"
                        value={assignedToId}
                        onChange={(e) => setAssignedToId(e.target.value)}
                        required={isBulk || !canUnassign}
                        disabled={saving}
                    >
                        <option value="">
                            {isBulk || !canUnassign ? "Select active employee" : "Unassigned"}
                        </option>
                        {eligibleEmployees.map((emp) => (
                            <option key={emp.id} value={emp.id}>
                                {emp.name} · {ROLE_LABELS[emp.role] || emp.role}
                                {emp.branch?.name ? ` (${emp.branch.name})` : ""}
                            </option>
                        ))}
                    </select>
                </div>

                <div className="mc-field">
                    <label htmlFor="assign-lead-reason">Reason / Notes (Optional)</label>
                    <input
                        id="assign-lead-reason"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="e.g. Regional language follow-up"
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
                        {saving ? "Assigning..." : isBulk ? "Assign Selected" : "Save Assignment"}
                    </button>
                </div>
            </form>
        </>
    );
}

export default function AssignLeadModal({
    isOpen,
    lead = null,
    leadIds = [],
    employees = [],
    onClose,
    onAssigned,
}) {
    const isBulk = !lead && leadIds.length > 0;

    return (
        <Modal
            isOpen={isOpen}
            title={
                isBulk
                    ? `Bulk Assign ${leadIds.length} Lead(s)`
                    : `Assign Lead · ${lead?.leadNumber || ""}`
            }
            subtitle="Assignment updates the lead's branch/team scope and records an immutable audit trail."
            onClose={onClose}
            size="sm"
        >
            {isOpen && (
                <AssignLeadFormBody
                    key={lead ? `assign-${lead.id}-${lead.assignedToId || "none"}` : `bulk-${leadIds.join(",")}`}
                    lead={lead}
                    leadIds={leadIds}
                    employees={employees}
                    onClose={onClose}
                    onAssigned={onAssigned}
                />
            )}
        </Modal>
    );
}
