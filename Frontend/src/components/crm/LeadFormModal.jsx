import { useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../services/authService";
import {
    createLead,
    LEAD_PRIORITY_LIST,
    LEAD_SOURCE_LIST,
    LEAD_STATUS_LIST,
    updateLead,
} from "../../services/leadService";
import Modal from "../common/Modal";

const buildInitialState = (lead, user) => ({
    firstName: lead?.firstName || "",
    lastName: lead?.lastName || "",
    phone: lead?.phone || "",
    alternatePhone: lead?.alternatePhone || "",
    email: lead?.email || "",
    companyName: lead?.companyName || "",
    address: lead?.address || "",
    city: lead?.city || "",
    state: lead?.state || "",
    pincode: lead?.pincode || "",
    source: lead?.source || "WEBSITE",
    status: lead?.status || "NEW",
    priority: lead?.priority || "MEDIUM",
    estimatedValue:
        lead?.estimatedValue !== null && lead?.estimatedValue !== undefined
            ? String(lead.estimatedValue)
            : "",
    description: lead?.description || "",
    branchId: lead?.branchId
        ? String(lead.branchId)
        : user?.branchId
          ? String(user.branchId)
          : "",
    assignedToId: lead?.assignedToId ? String(lead.assignedToId) : "",
});

function LeadFormBody({ lead, branches, employees, onClose, onSaved }) {
    const { user } = useAuth();
    const isSuperAdmin = user?.role === ROLES.SUPER_ADMIN;
    const isBranchAdmin = user?.role === ROLES.BRANCH_ADMIN;
    const isEmployee = user?.role === ROLES.EMPLOYEE;
    const isTeamLeader = user?.role === ROLES.TEAM_LEADER;

    const [form, setForm] = useState(() => buildInitialState(lead, user));
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);

    const filteredEmployees = employees.filter(
        (emp) =>
            emp.isActive &&
            (!form.branchId || String(emp.branchId) === String(form.branchId))
    );

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError("");
        setSaving(true);

        try {
            const payload = {
                firstName: form.firstName,
                lastName: form.lastName,
                phone: form.phone,
                alternatePhone: form.alternatePhone,
                email: form.email,
                companyName: form.companyName,
                address: form.address,
                city: form.city,
                state: form.state,
                pincode: form.pincode,
                source: form.source,
                status: form.status,
                estimatedValue: form.estimatedValue === "" ? null : Number(form.estimatedValue),
                description: form.description,
                ...(!isEmployee ? { priority: form.priority } : {}),
            };

            let result;
            if (lead) {
                if (isSuperAdmin && form.branchId) {
                    payload.branchId = Number(form.branchId);
                }
                result = await updateLead(lead.id, payload);
            } else {
                if (isSuperAdmin && form.branchId) {
                    payload.branchId = Number(form.branchId);
                }
                if (!isEmployee && !isTeamLeader && form.assignedToId) {
                    payload.assignedToId = Number(form.assignedToId);
                }
                result = await createLead(payload);
            }

            onSaved(result?.data, Boolean(lead));
            onClose();
        } catch (err) {
            setError(err.message || "Failed to save lead.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <>
            {error && <div className="mc-alert mc-alert-error">{error}</div>}
            <form className="mc-form" onSubmit={handleSubmit}>
                <div className="mc-form-grid">
                    <div className="mc-field">
                        <label htmlFor="lead-first-name">First Name *</label>
                        <input
                            id="lead-first-name"
                            value={form.firstName}
                            onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                            required
                            disabled={saving}
                        />
                    </div>
                    <div className="mc-field">
                        <label htmlFor="lead-last-name">Last Name *</label>
                        <input
                            id="lead-last-name"
                            value={form.lastName}
                            onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                            required
                            disabled={saving}
                        />
                    </div>
                    <div className="mc-field">
                        <label htmlFor="lead-phone">Phone *</label>
                        <input
                            id="lead-phone"
                            value={form.phone}
                            onChange={(e) => setForm({ ...form, phone: e.target.value })}
                            placeholder="+919876543210"
                            required
                            disabled={saving}
                        />
                    </div>
                    <div className="mc-field">
                        <label htmlFor="lead-alt-phone">Alternate Phone</label>
                        <input
                            id="lead-alt-phone"
                            value={form.alternatePhone}
                            onChange={(e) => setForm({ ...form, alternatePhone: e.target.value })}
                            disabled={saving}
                        />
                    </div>
                    <div className="mc-field">
                        <label htmlFor="lead-email">Email</label>
                        <input
                            id="lead-email"
                            type="email"
                            value={form.email}
                            onChange={(e) => setForm({ ...form, email: e.target.value })}
                            disabled={saving}
                        />
                    </div>
                    <div className="mc-field">
                        <label htmlFor="lead-company">Company Name</label>
                        <input
                            id="lead-company"
                            value={form.companyName}
                            onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                            disabled={saving}
                        />
                    </div>
                    <div className="mc-field">
                        <label htmlFor="lead-source">Source</label>
                        <select
                            id="lead-source"
                            value={form.source}
                            onChange={(e) => setForm({ ...form, source: e.target.value })}
                            disabled={saving}
                        >
                            {LEAD_SOURCE_LIST.map((item) => (
                                <option key={item.value} value={item.value}>
                                    {item.label}
                                </option>
                            ))}
                        </select>
                    </div>
                    <div className="mc-field">
                        <label htmlFor="lead-status">Status</label>
                        <select
                            id="lead-status"
                            value={form.status}
                            onChange={(e) => setForm({ ...form, status: e.target.value })}
                            disabled={saving}
                        >
                            {LEAD_STATUS_LIST.map((item) => (
                                <option key={item.value} value={item.value}>
                                    {item.label}
                                </option>
                            ))}
                        </select>
                    </div>
                    {!isEmployee && (
                        <div className="mc-field">
                            <label htmlFor="lead-priority">Priority</label>
                            <select
                                id="lead-priority"
                                value={form.priority}
                                onChange={(e) => setForm({ ...form, priority: e.target.value })}
                                disabled={saving}
                            >
                                {LEAD_PRIORITY_LIST.map((item) => (
                                    <option key={item.value} value={item.value}>
                                        {item.label}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}
                    <div className="mc-field">
                        <label htmlFor="lead-value">Estimated Value</label>
                        <input
                            id="lead-value"
                            type="number"
                            min="0"
                            step="0.01"
                            value={form.estimatedValue}
                            onChange={(e) => setForm({ ...form, estimatedValue: e.target.value })}
                            disabled={saving}
                        />
                    </div>
                    <div className="mc-field">
                        <label htmlFor="lead-city">City</label>
                        <input
                            id="lead-city"
                            value={form.city}
                            onChange={(e) => setForm({ ...form, city: e.target.value })}
                            disabled={saving}
                        />
                    </div>
                    <div className="mc-field">
                        <label htmlFor="lead-state">State</label>
                        <input
                            id="lead-state"
                            value={form.state}
                            onChange={(e) => setForm({ ...form, state: e.target.value })}
                            disabled={saving}
                        />
                    </div>
                    <div className="mc-field">
                        <label htmlFor="lead-pincode">Pincode</label>
                        <input
                            id="lead-pincode"
                            value={form.pincode}
                            onChange={(e) => setForm({ ...form, pincode: e.target.value })}
                            disabled={saving}
                        />
                    </div>
                    {(isSuperAdmin || (isBranchAdmin && !lead)) && (
                        <div className="mc-field">
                            <label htmlFor="lead-branch">Branch *</label>
                            <select
                                id="lead-branch"
                                value={form.branchId}
                                onChange={(e) =>
                                    setForm({
                                        ...form,
                                        branchId: e.target.value,
                                        assignedToId: "",
                                    })
                                }
                                required
                                disabled={saving || isBranchAdmin}
                            >
                                <option value="">Select branch</option>
                                {branches.map((branch) => (
                                    <option key={branch.id} value={branch.id}>
                                        {branch.name} ({branch.code})
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}
                    {!lead && (isSuperAdmin || isBranchAdmin) && (
                        <div className="mc-field">
                            <label htmlFor="lead-assignee">Assign To (Optional)</label>
                            <select
                                id="lead-assignee"
                                value={form.assignedToId}
                                onChange={(e) => setForm({ ...form, assignedToId: e.target.value })}
                                disabled={saving}
                            >
                                <option value="">Unassigned</option>
                                {filteredEmployees.map((emp) => (
                                    <option key={emp.id} value={emp.id}>
                                        {emp.name} ({emp.role})
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}
                </div>

                <div className="mc-field">
                    <label htmlFor="lead-address">Address</label>
                    <input
                        id="lead-address"
                        value={form.address}
                        onChange={(e) => setForm({ ...form, address: e.target.value })}
                        disabled={saving}
                    />
                </div>

                <div className="mc-field">
                    <label htmlFor="lead-description">Description / Requirements</label>
                    <textarea
                        id="lead-description"
                        rows={3}
                        value={form.description}
                        onChange={(e) => setForm({ ...form, description: e.target.value })}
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
                        {saving ? "Saving..." : lead ? "Save Changes" : "Create Lead"}
                    </button>
                </div>
            </form>
        </>
    );
}

export default function LeadFormModal({
    isOpen,
    lead = null,
    branches = [],
    employees = [],
    onClose,
    onSaved,
}) {
    const { user } = useAuth();
    const isEmployee = user?.role === ROLES.EMPLOYEE;

    return (
        <Modal
            isOpen={isOpen}
            title={lead ? `Edit Lead · ${lead.leadNumber}` : "Create New Lead"}
            subtitle={
                isEmployee
                    ? "Update customer contact details and lead status."
                    : "All fields are validated and recorded in the lead activity audit log."
            }
            onClose={onClose}
        >
            {isOpen && (
                <LeadFormBody
                    key={lead ? `edit-${lead.id}-${lead.updatedAt}` : "create-lead"}
                    lead={lead}
                    branches={branches}
                    employees={employees}
                    onClose={onClose}
                    onSaved={onSaved}
                />
            )}
        </Modal>
    );
}
