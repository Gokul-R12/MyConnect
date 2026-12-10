import { useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../services/authService";
import { listBranches } from "../../services/branchService";
import {
    CALL_DIRECTION_LIST,
    CALL_OUTCOME_LIST,
    CALL_STATUS_LIST,
    createCall,
} from "../../services/callService";
import { listLeads } from "../../services/leadService";
import Modal from "../common/Modal";

const toLocalDatetimeInput = (date = new Date()) => {
    const pad = (n) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
        date.getHours()
    )}:${pad(date.getMinutes())}`;
};

function LogCallFormBody({ preselectedLead, onClose, onSaved }) {
    const { user } = useAuth();
    const needsBranchFallback =
        user?.role === ROLES.SUPER_ADMIN && (!user?.organizationId || !user?.branchId);

    const [direction, setDirection] = useState("OUTGOING");
    const [phoneNumber, setPhoneNumber] = useState(preselectedLead?.phone || "");
    const [leadId, setLeadId] = useState(preselectedLead?.id ? String(preselectedLead.id) : "");
    const [leadSearch, setLeadSearch] = useState("");
    const [leadOptions, setLeadOptions] = useState(preselectedLead ? [preselectedLead] : []);
    const [branches, setBranches] = useState([]);
    const [branchId, setBranchId] = useState(user?.branchId ? String(user.branchId) : "");

    const [startedAt, setStartedAt] = useState(() => toLocalDatetimeInput(new Date(Date.now() - 120000)));
    const [endedAt, setEndedAt] = useState(() => toLocalDatetimeInput(new Date()));
    const [status, setStatus] = useState("COMPLETED");
    const [outcome, setOutcome] = useState("INTERESTED");
    const [notes, setNotes] = useState("");

    const [scheduleCallback, setScheduleCallback] = useState(false);
    const [callbackScheduledAt, setCallbackScheduledAt] = useState(() =>
        toLocalDatetimeInput(new Date(Date.now() + 24 * 60 * 60 * 1000))
    );
    const [callbackNotes, setCallbackNotes] = useState("");

    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (preselectedLead) {
            return;
        }
        let cancelled = false;
        listLeads({ page: 1, limit: 25, search: leadSearch.trim(), isArchived: false })
            .then((res) => {
                if (!cancelled) {
                    setLeadOptions(res?.data || []);
                }
            })
            .catch(() => {});

        return () => {
            cancelled = true;
        };
    }, [leadSearch, preselectedLead]);

    useEffect(() => {
        if (!needsBranchFallback) {
            return;
        }
        let cancelled = false;
        listBranches({ page: 1, limit: 100, isActive: true })
            .then((res) => {
                if (!cancelled) {
                    setBranches(res?.data || []);
                }
            })
            .catch(() => {});

        return () => {
            cancelled = true;
        };
    }, [needsBranchFallback]);

    const handleLeadSelect = (nextLeadId) => {
        setLeadId(nextLeadId);
        const match = leadOptions.find((l) => String(l.id) === String(nextLeadId));
        if (match?.phone) {
            setPhoneNumber(match.phone);
        }
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError("");

        if (!phoneNumber.trim()) {
            setError("Phone number is required.");
            return;
        }

        const startIso = startedAt ? new Date(startedAt).toISOString() : new Date().toISOString();
        const endIso = endedAt ? new Date(endedAt).toISOString() : null;

        if (endIso && new Date(endIso).getTime() < new Date(startIso).getTime()) {
            setError("End time cannot be earlier than start time.");
            return;
        }

        if (scheduleCallback && !leadId) {
            setError("Please select a lead to schedule a follow-up callback.");
            return;
        }

        setSaving(true);
        try {
            const payload = {
                direction,
                phoneNumber: phoneNumber.trim(),
                leadId: leadId ? Number(leadId) : null,
                ...(needsBranchFallback && !leadId && branchId ? { branchId: Number(branchId) } : {}),
                startedAt: startIso,
                endedAt: endIso,
                status,
                outcome: outcome || null,
                notes: notes.trim() || null,
                ...(scheduleCallback
                    ? {
                          scheduleCallback: true,
                          callback: {
                              scheduledAt: new Date(callbackScheduledAt).toISOString(),
                              notes: callbackNotes.trim() || null,
                          },
                      }
                    : {}),
            };

            const res = await createCall(payload);
            onSaved(res?.data);
            onClose();
        } catch (err) {
            setError(err.message || "Failed to log call.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <>
            {error && <div className="mc-alert mc-alert-error">{error}</div>}
            <form className="mc-form" onSubmit={handleSubmit}>
                <div className="mc-field">
                    <label>Logging Employee</label>
                    <input value={`${user?.name || ""} (${user?.email || ""})`} disabled />
                </div>

                <div className="mc-form-grid">
                    <div className="mc-field">
                        <label htmlFor="call-direction">Direction *</label>
                        <select
                            id="call-direction"
                            value={direction}
                            onChange={(e) => setDirection(e.target.value)}
                            disabled={saving}
                        >
                            {CALL_DIRECTION_LIST.map((item) => (
                                <option key={item.value} value={item.value}>
                                    {item.label}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="mc-field">
                        <label htmlFor="call-phone">Phone Number *</label>
                        <input
                            id="call-phone"
                            value={phoneNumber}
                            onChange={(e) => setPhoneNumber(e.target.value)}
                            placeholder="+919876543210"
                            required
                            disabled={saving}
                        />
                    </div>

                    {!preselectedLead && (
                        <div className="mc-field">
                            <label htmlFor="call-lead-search">Search Lead</label>
                            <input
                                id="call-lead-search"
                                value={leadSearch}
                                onChange={(e) => setLeadSearch(e.target.value)}
                                placeholder="Type lead name, phone, or #..."
                                disabled={saving}
                            />
                        </div>
                    )}

                    <div className="mc-field">
                        <label htmlFor="call-lead-select">Associated Lead</label>
                        <select
                            id="call-lead-select"
                            value={leadId}
                            onChange={(e) => handleLeadSelect(e.target.value)}
                            disabled={saving || Boolean(preselectedLead)}
                        >
                            <option value="">No lead linked</option>
                            {leadOptions.map((lead) => (
                                <option key={lead.id} value={lead.id}>
                                    {lead.leadNumber} · {lead.firstName} {lead.lastName} ({lead.phone})
                                </option>
                            ))}
                        </select>
                    </div>

                    {needsBranchFallback && !leadId && (
                        <div className="mc-field">
                            <label htmlFor="call-branch-select">Branch *</label>
                            <select
                                id="call-branch-select"
                                value={branchId}
                                onChange={(e) => setBranchId(e.target.value)}
                                required
                                disabled={saving}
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

                    <div className="mc-field">
                        <label htmlFor="call-status">Call Status *</label>
                        <select
                            id="call-status"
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
                        <label htmlFor="call-outcome">Call Outcome</label>
                        <select
                            id="call-outcome"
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

                    <div className="mc-field">
                        <label htmlFor="call-started-at">Start Time *</label>
                        <input
                            id="call-started-at"
                            type="datetime-local"
                            value={startedAt}
                            onChange={(e) => setStartedAt(e.target.value)}
                            required
                            disabled={saving}
                        />
                    </div>

                    <div className="mc-field">
                        <label htmlFor="call-ended-at">End Time</label>
                        <input
                            id="call-ended-at"
                            type="datetime-local"
                            value={endedAt}
                            onChange={(e) => setEndedAt(e.target.value)}
                            disabled={saving}
                        />
                    </div>
                </div>

                <div className="mc-field">
                    <label htmlFor="call-notes">Call Notes</label>
                    <textarea
                        id="call-notes"
                        rows={3}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Summarize conversation, objections, and next steps..."
                        disabled={saving}
                    />
                </div>

                <div className="mc-sublist">
                    <label className="mc-checkbox-label">
                        <input
                            type="checkbox"
                            checked={scheduleCallback}
                            onChange={(e) => setScheduleCallback(e.target.checked)}
                            disabled={saving}
                        />
                        <span>Schedule a follow-up callback (requires an associated lead)</span>
                    </label>

                    {scheduleCallback && (
                        <div className="mc-form-grid mc-callback-fields">
                            <div className="mc-field">
                                <label htmlFor="call-cb-at">Callback Date &amp; Time *</label>
                                <input
                                    id="call-cb-at"
                                    type="datetime-local"
                                    value={callbackScheduledAt}
                                    onChange={(e) => setCallbackScheduledAt(e.target.value)}
                                    required
                                    disabled={saving}
                                />
                            </div>
                            <div className="mc-field">
                                <label htmlFor="call-cb-notes">Callback Notes</label>
                                <input
                                    id="call-cb-notes"
                                    value={callbackNotes}
                                    onChange={(e) => setCallbackNotes(e.target.value)}
                                    placeholder="Topic for follow-up call"
                                    disabled={saving}
                                />
                            </div>
                        </div>
                    )}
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
                        {saving ? "Logging Call..." : "Save Call Log"}
                    </button>
                </div>
            </form>
        </>
    );
}

export default function LogCallModal({ isOpen, preselectedLead = null, onClose, onSaved }) {
    return (
        <Modal
            isOpen={isOpen}
            title="Log Manual Call"
            subtitle="Call duration is calculated on the backend and linked lead activities are updated automatically."
            onClose={onClose}
        >
            {isOpen && (
                <LogCallFormBody
                    key={preselectedLead ? `call-lead-${preselectedLead.id}` : "call-new"}
                    preselectedLead={preselectedLead}
                    onClose={onClose}
                    onSaved={onSaved}
                />
            )}
        </Modal>
    );
}
