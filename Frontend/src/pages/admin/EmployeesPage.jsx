import { useEffect, useState } from "react";
import AppLayout from "../../components/AppLayout";
import ConfirmDialog from "../../components/common/ConfirmDialog";
import DataTable from "../../components/common/DataTable";
import Modal from "../../components/common/Modal";
import Pagination from "../../components/common/Pagination";
import StatusBadge from "../../components/common/StatusBadge";
import { useAuth } from "../../context/AuthContext";
import { ROLE_LABELS, ROLES } from "../../services/authService";
import { listBranches } from "../../services/branchService";
import {
    createEmployee,
    getEmployee,
    listEmployees,
    updateEmployee,
    updateEmployeeAssignment,
    updateEmployeeStatus,
} from "../../services/employeeService";
import { listOrganizations } from "../../services/organizationService";
import { listTeams } from "../../services/teamService";

const INITIAL_FORM = {
    name: "",
    email: "",
    password: "",
    role: ROLES.EMPLOYEE,
    extension: "",
    organizationId: "",
    branchId: "",
    teamId: "",
};

export default function EmployeesPage() {
    const { user } = useAuth();
    const isSuperAdmin = user?.role === ROLES.SUPER_ADMIN;
    const isBranchAdmin = user?.role === ROLES.BRANCH_ADMIN;
    const isTeamLeader = user?.role === ROLES.TEAM_LEADER;
    const canManageUsers = isSuperAdmin || isBranchAdmin;

    const [items, setItems] = useState([]);
    const [organizations, setOrganizations] = useState([]);
    const [branches, setBranches] = useState([]);
    const [teams, setTeams] = useState([]);
    const [pagination, setPagination] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [actionMessage, setActionMessage] = useState("");

    const [search, setSearch] = useState("");
    const [roleFilter, setRoleFilter] = useState("");
    const [branchFilter, setBranchFilter] = useState("");
    const [teamFilter, setTeamFilter] = useState("");
    const [statusFilter, setStatusFilter] = useState("");
    const [page, setPage] = useState(1);
    const [refreshKey, setRefreshKey] = useState(0);

    const [formOpen, setFormOpen] = useState(false);
    const [editingEmp, setEditingEmp] = useState(null);
    const [formData, setFormData] = useState(INITIAL_FORM);
    const [formError, setFormError] = useState("");
    const [submitting, setSubmitting] = useState(false);

    const [assignModalEmp, setAssignModalEmp] = useState(null);
    const [assignData, setAssignData] = useState({
        organizationId: "",
        branchId: "",
        teamId: "",
    });
    const [assignError, setAssignError] = useState("");
    const [assignSaving, setAssignSaving] = useState(false);

    const [detailEmp, setDetailEmp] = useState(null);
    const [detailLoading, setDetailLoading] = useState(false);

    const [confirmTarget, setConfirmTarget] = useState(null);
    const [confirmLoading, setConfirmLoading] = useState(false);

    useEffect(() => {
        let cancelled = false;

        listEmployees({
            page,
            limit: 10,
            search: search.trim(),
            role: roleFilter,
            branchId: isSuperAdmin ? branchFilter : "",
            teamId: canManageUsers ? teamFilter : "",
            isActive: statusFilter,
        })
            .then((response) => {
                if (!cancelled) {
                    setItems(response?.data || []);
                    setPagination(response?.pagination || null);
                    setError("");
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err.message || "Failed to load employees.");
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
    }, [page, search, roleFilter, branchFilter, teamFilter, statusFilter, isSuperAdmin, canManageUsers, refreshKey]);

    const reloadEmployees = () => {
        setLoading(true);
        setRefreshKey((k) => k + 1);
    };

    useEffect(() => {
        if (!canManageUsers) {
            return;
        }
        if (isSuperAdmin) {
            listOrganizations({ page: 1, limit: 100 })
                .then((res) => setOrganizations(res?.data || []))
                .catch(() => {});
        }
        listBranches({ page: 1, limit: 100 })
            .then((res) => setBranches(res?.data || []))
            .catch(() => {});
        listTeams({ page: 1, limit: 100 })
            .then((res) => setTeams(res?.data || []))
            .catch(() => {});
    }, [canManageUsers, isSuperAdmin]);

    const filteredFormBranches = branches.filter(
        (b) => !formData.organizationId || String(b.organizationId) === String(formData.organizationId)
    );
    const filteredFormTeams = teams.filter(
        (t) => !formData.branchId || String(t.branchId) === String(formData.branchId)
    );

    const filteredAssignBranches = branches.filter(
        (b) => !assignData.organizationId || String(b.organizationId) === String(assignData.organizationId)
    );
    const filteredAssignTeams = teams.filter(
        (t) => !assignData.branchId || String(t.branchId) === String(assignData.branchId)
    );

    const openCreateModal = () => {
        setEditingEmp(null);
        setFormData({
            ...INITIAL_FORM,
            organizationId: user?.organizationId ? String(user.organizationId) : "",
            branchId: isBranchAdmin && user?.branchId ? String(user.branchId) : "",
        });
        setFormError("");
        setFormOpen(true);
    };

    const openEditModal = (emp) => {
        setEditingEmp(emp);
        setFormData({
            name: emp.name || "",
            email: emp.email || "",
            password: "",
            role: emp.role || ROLES.EMPLOYEE,
            extension: emp.extension || "",
            organizationId: emp.organizationId ? String(emp.organizationId) : "",
            branchId: emp.branchId ? String(emp.branchId) : "",
            teamId: emp.teamId ? String(emp.teamId) : "",
        });
        setFormError("");
        setFormOpen(true);
    };

    const openAssignModal = (emp) => {
        setAssignModalEmp(emp);
        setAssignData({
            organizationId: emp.organizationId ? String(emp.organizationId) : "",
            branchId: emp.branchId ? String(emp.branchId) : "",
            teamId: emp.teamId ? String(emp.teamId) : "",
        });
        setAssignError("");
    };

    const openDetailModal = async (emp) => {
        setDetailLoading(true);
        setDetailEmp(emp);
        try {
            const res = await getEmployee(emp.id);
            setDetailEmp(res?.data || emp);
        } catch (err) {
            setError(err.message || "Failed to load employee details.");
        } finally {
            setDetailLoading(false);
        }
    };

    const handleFormSubmit = async (event) => {
        event.preventDefault();
        setFormError("");
        setSubmitting(true);

        try {
            if (isTeamLeader && editingEmp) {
                await updateEmployee(editingEmp.id, {
                    name: formData.name,
                    extension: formData.extension,
                });
                setActionMessage(`Updated employee "${formData.name}".`);
            } else {
                const payload = {
                    name: formData.name,
                    email: formData.email,
                    role: formData.role,
                    extension: formData.extension,
                    organizationId: formData.organizationId ? Number(formData.organizationId) : null,
                    branchId: formData.branchId ? Number(formData.branchId) : null,
                    teamId: formData.teamId ? Number(formData.teamId) : null,
                    ...(formData.password ? { password: formData.password } : {}),
                };

                if (editingEmp) {
                    await updateEmployee(editingEmp.id, payload);
                    setActionMessage(`Updated employee "${formData.name}".`);
                } else {
                    await createEmployee(payload);
                    setActionMessage(`Created employee "${formData.name}".`);
                }
            }
            setFormOpen(false);
            reloadEmployees();
        } catch (err) {
            setFormError(err.message || "Failed to save employee.");
        } finally {
            setSubmitting(false);
        }
    };

    const handleAssignSubmit = async (event) => {
        event.preventDefault();
        if (!assignModalEmp) return;
        setAssignError("");
        setAssignSaving(true);
        try {
            await updateEmployeeAssignment(assignModalEmp.id, {
                organizationId: assignData.organizationId ? Number(assignData.organizationId) : null,
                branchId: assignData.branchId ? Number(assignData.branchId) : null,
                teamId: assignData.teamId ? Number(assignData.teamId) : null,
            });
            setActionMessage(`Updated assignment for "${assignModalEmp.name}".`);
            setAssignModalEmp(null);
            reloadEmployees();
        } catch (err) {
            setAssignError(err.message || "Failed to update employee assignment.");
        } finally {
            setAssignSaving(false);
        }
    };

    const handleToggleStatus = async () => {
        if (!confirmTarget) return;
        setConfirmLoading(true);
        setError("");
        try {
            const nextStatus = !confirmTarget.isActive;
            await updateEmployeeStatus(confirmTarget.id, nextStatus);
            setActionMessage(
                `Employee "${confirmTarget.name}" ${nextStatus ? "activated" : "deactivated"}.`
            );
            setConfirmTarget(null);
            reloadEmployees();
        } catch (err) {
            setError(err.message || "Failed to update employee status.");
            setConfirmTarget(null);
        } finally {
            setConfirmLoading(false);
        }
    };

    const allowedCreateRoles = isSuperAdmin
        ? Object.values(ROLES)
        : [ROLES.TEAM_LEADER, ROLES.EMPLOYEE];

    const canEditTarget = (row) => {
        if (isSuperAdmin) return true;
        if (isBranchAdmin) {
            return row.id === user?.id || (row.role !== ROLES.SUPER_ADMIN && row.role !== ROLES.BRANCH_ADMIN);
        }
        if (isTeamLeader) {
            return row.role === ROLES.EMPLOYEE;
        }
        return false;
    };

    const canReassignTarget = (row) => {
        if (isSuperAdmin) return true;
        if (isBranchAdmin) {
            return row.role === ROLES.TEAM_LEADER || row.role === ROLES.EMPLOYEE;
        }
        return false;
    };

    const canToggleTargetStatus = (row) => {
        if (row.id === user?.id) return false;
        if (isSuperAdmin) return true;
        if (isBranchAdmin) {
            return row.role === ROLES.TEAM_LEADER || row.role === ROLES.EMPLOYEE;
        }
        return false;
    };

    const columns = [
        {
            key: "name",
            header: "Employee",
            render: (row) => (
                <div className="mc-cell-stack">
                    <strong>{row.name}</strong>
                    <span className="mc-text-muted">{row.email}</span>
                </div>
            ),
        },
        {
            key: "role",
            header: "Role",
            render: (row) => (
                <span className="mc-role-badge">{ROLE_LABELS[row.role] || row.role}</span>
            ),
        },
        {
            key: "assignment",
            header: "Branch / Team",
            render: (row) => (
                <div className="mc-cell-stack">
                    <span>{row.branch?.name || "—"}</span>
                    <span className="mc-text-muted">
                        {row.team?.name || "No team"}
                        {row.extension ? ` · Ext ${row.extension}` : ""}
                    </span>
                </div>
            ),
        },
        {
            key: "isActive",
            header: "Status",
            render: (row) => <StatusBadge isActive={row.isActive} />,
        },
        {
            key: "actions",
            header: "Actions",
            align: "right",
            render: (row) => (
                <div className="mc-row-actions">
                    <button
                        type="button"
                        className="mc-btn-link"
                        onClick={() => openDetailModal(row)}
                    >
                        View
                    </button>
                    {canEditTarget(row) && (
                        <button
                            type="button"
                            className="mc-btn-link"
                            onClick={() => openEditModal(row)}
                        >
                            Edit
                        </button>
                    )}
                    {canReassignTarget(row) && (
                        <button
                            type="button"
                            className="mc-btn-link"
                            onClick={() => openAssignModal(row)}
                        >
                            Assign
                        </button>
                    )}
                    {canToggleTargetStatus(row) && (
                        <button
                            type="button"
                            className={`mc-btn-link ${row.isActive ? "mc-btn-link-danger" : ""}`}
                            onClick={() => setConfirmTarget(row)}
                        >
                            {row.isActive ? "Deactivate" : "Activate"}
                        </button>
                    )}
                </div>
            ),
        },
    ];

    return (
        <AppLayout>
            <div className="mc-page-header">
                <div>
                    <span className="mc-pill">
                        {isSuperAdmin ? "Organization Scope" : isBranchAdmin ? "Branch Scope" : "Team Scope"}
                    </span>
                    <h1>Employee Management</h1>
                    <p>
                        {canManageUsers
                            ? "Provision accounts, assign roles within authorized limits, and manage branch/team placement."
                            : "Review your team roster and update permitted telecaller contact details."}
                    </p>
                </div>
                {canManageUsers && (
                    <button type="button" className="mc-btn-primary mc-btn-inline" onClick={openCreateModal}>
                        + New Employee
                    </button>
                )}
            </div>

            {actionMessage && (
                <div className="mc-alert mc-alert-success" role="status">
                    {actionMessage}
                </div>
            )}

            <section className="mc-panel">
                <div className="mc-toolbar">
                    <input
                        type="search"
                        className="mc-search-input"
                        placeholder="Search by name, email, or extension..."
                        value={search}
                        onChange={(e) => {
                            setSearch(e.target.value);
                            setPage(1);
                        }}
                    />
                    <select
                        className="mc-select"
                        value={roleFilter}
                        onChange={(e) => {
                            setRoleFilter(e.target.value);
                            setPage(1);
                        }}
                        aria-label="Filter by role"
                    >
                        <option value="">All Roles</option>
                        {Object.values(ROLES).map((roleValue) => (
                            <option key={roleValue} value={roleValue}>
                                {ROLE_LABELS[roleValue]}
                            </option>
                        ))}
                    </select>
                    {isSuperAdmin && (
                        <select
                            className="mc-select"
                            value={branchFilter}
                            onChange={(e) => {
                                setBranchFilter(e.target.value);
                                setPage(1);
                            }}
                            aria-label="Filter by branch"
                        >
                            <option value="">All Branches</option>
                            {branches.map((branch) => (
                                <option key={branch.id} value={branch.id}>
                                    {branch.name}
                                </option>
                            ))}
                        </select>
                    )}
                    {canManageUsers && (
                        <select
                            className="mc-select"
                            value={teamFilter}
                            onChange={(e) => {
                                setTeamFilter(e.target.value);
                                setPage(1);
                            }}
                            aria-label="Filter by team"
                        >
                            <option value="">All Teams</option>
                            {teams.map((team) => (
                                <option key={team.id} value={team.id}>
                                    {team.name}
                                </option>
                            ))}
                        </select>
                    )}
                    <select
                        className="mc-select"
                        value={statusFilter}
                        onChange={(e) => {
                            setStatusFilter(e.target.value);
                            setPage(1);
                        }}
                        aria-label="Filter by status"
                    >
                        <option value="">All Statuses</option>
                        <option value="true">Active</option>
                        <option value="false">Inactive</option>
                    </select>
                </div>

                <DataTable
                    columns={columns}
                    rows={items}
                    loading={loading}
                    error={error}
                    emptyMessage="No employees match your current filters."
                />
                <Pagination pagination={pagination} onPageChange={setPage} />
            </section>

            <Modal
                isOpen={formOpen}
                title={editingEmp ? "Edit Employee" : "Create Employee"}
                subtitle={
                    isTeamLeader
                        ? "Team Leaders may update employee name and telephony extension."
                        : "Passwords are hashed securely via bcrypt and never displayed again."
                }
                onClose={() => setFormOpen(false)}
            >
                {formError && <div className="mc-alert mc-alert-error">{formError}</div>}
                <form className="mc-form" onSubmit={handleFormSubmit}>
                    <div className="mc-form-grid">
                        <div className="mc-field">
                            <label htmlFor="emp-name">Full Name *</label>
                            <input
                                id="emp-name"
                                value={formData.name}
                                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                required
                                disabled={submitting}
                            />
                        </div>

                        <div className="mc-field">
                            <label htmlFor="emp-ext">Telephony Extension</label>
                            <input
                                id="emp-ext"
                                value={formData.extension}
                                onChange={(e) => setFormData({ ...formData, extension: e.target.value })}
                                placeholder="e.g. 1042"
                                disabled={submitting}
                            />
                        </div>

                        {canManageUsers && (
                            <>
                                <div className="mc-field">
                                    <label htmlFor="emp-email">Work Email *</label>
                                    <input
                                        id="emp-email"
                                        type="email"
                                        value={formData.email}
                                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                                        required
                                        disabled={submitting}
                                    />
                                </div>

                                <div className="mc-field">
                                    <label htmlFor="emp-password">
                                        {editingEmp ? "New Password (Optional)" : "Password * (min 8 chars)"}
                                    </label>
                                    <input
                                        id="emp-password"
                                        type="password"
                                        value={formData.password}
                                        onChange={(e) =>
                                            setFormData({ ...formData, password: e.target.value })
                                        }
                                        required={!editingEmp}
                                        minLength={formData.password ? 8 : undefined}
                                        disabled={submitting}
                                    />
                                </div>

                                <div className="mc-field">
                                    <label htmlFor="emp-role">Role *</label>
                                    <select
                                        id="emp-role"
                                        value={formData.role}
                                        onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                                        disabled={submitting || editingEmp?.id === user?.id}
                                    >
                                        {allowedCreateRoles.map((roleVal) => (
                                            <option key={roleVal} value={roleVal}>
                                                {ROLE_LABELS[roleVal]}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                {isSuperAdmin && (
                                    <div className="mc-field">
                                        <label htmlFor="emp-org">
                                            Organization {formData.role !== ROLES.SUPER_ADMIN ? "*" : ""}
                                        </label>
                                        <select
                                            id="emp-org"
                                            value={formData.organizationId}
                                            onChange={(e) =>
                                                setFormData({
                                                    ...formData,
                                                    organizationId: e.target.value,
                                                    branchId: "",
                                                    teamId: "",
                                                })
                                            }
                                            required={formData.role !== ROLES.SUPER_ADMIN}
                                            disabled={submitting || user?.organizationId !== null}
                                        >
                                            <option value="">None / Select organization</option>
                                            {organizations.map((org) => (
                                                <option key={org.id} value={org.id}>
                                                    {org.name} ({org.code})
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                )}

                                <div className="mc-field">
                                    <label htmlFor="emp-branch">
                                        Branch {formData.role !== ROLES.SUPER_ADMIN ? "*" : ""}
                                    </label>
                                    <select
                                        id="emp-branch"
                                        value={formData.branchId}
                                        onChange={(e) =>
                                            setFormData({
                                                ...formData,
                                                branchId: e.target.value,
                                                teamId: "",
                                            })
                                        }
                                        required={formData.role !== ROLES.SUPER_ADMIN}
                                        disabled={submitting || isBranchAdmin}
                                    >
                                        <option value="">None / Select branch</option>
                                        {filteredFormBranches.map((branch) => (
                                            <option key={branch.id} value={branch.id}>
                                                {branch.name} ({branch.code})
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="mc-field">
                                    <label htmlFor="emp-team">Team (Optional)</label>
                                    <select
                                        id="emp-team"
                                        value={formData.teamId}
                                        onChange={(e) => setFormData({ ...formData, teamId: e.target.value })}
                                        disabled={submitting || !formData.branchId}
                                    >
                                        <option value="">Unassigned</option>
                                        {filteredFormTeams.map((team) => (
                                            <option key={team.id} value={team.id}>
                                                {team.name} ({team.code})
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </>
                        )}
                    </div>

                    <div className="mc-modal-actions">
                        <button
                            type="button"
                            className="mc-btn-secondary"
                            onClick={() => setFormOpen(false)}
                            disabled={submitting}
                        >
                            Cancel
                        </button>
                        <button type="submit" className="mc-btn-primary mc-btn-inline" disabled={submitting}>
                            {submitting ? "Saving..." : editingEmp ? "Save Changes" : "Create Employee"}
                        </button>
                    </div>
                </form>
            </Modal>

            <Modal
                isOpen={Boolean(assignModalEmp)}
                title={`Reassign · ${assignModalEmp?.name || ""}`}
                subtitle="Cross-organization and cross-branch mismatches are blocked on the server."
                onClose={() => setAssignModalEmp(null)}
            >
                {assignError && <div className="mc-alert mc-alert-error">{assignError}</div>}
                <form className="mc-form" onSubmit={handleAssignSubmit}>
                    {isSuperAdmin && (
                        <div className="mc-field">
                            <label htmlFor="assign-org">Organization</label>
                            <select
                                id="assign-org"
                                value={assignData.organizationId}
                                onChange={(e) =>
                                    setAssignData({
                                        organizationId: e.target.value,
                                        branchId: "",
                                        teamId: "",
                                    })
                                }
                                disabled={assignSaving || user?.organizationId !== null}
                            >
                                <option value="">None</option>
                                {organizations.map((org) => (
                                    <option key={org.id} value={org.id}>
                                        {org.name} ({org.code})
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}
                    <div className="mc-field">
                        <label htmlFor="assign-branch">Branch</label>
                        <select
                            id="assign-branch"
                            value={assignData.branchId}
                            onChange={(e) =>
                                setAssignData({
                                    ...assignData,
                                    branchId: e.target.value,
                                    teamId: "",
                                })
                            }
                            disabled={assignSaving || isBranchAdmin}
                        >
                            <option value="">None</option>
                            {filteredAssignBranches.map((branch) => (
                                <option key={branch.id} value={branch.id}>
                                    {branch.name} ({branch.code})
                                </option>
                            ))}
                        </select>
                    </div>
                    <div className="mc-field">
                        <label htmlFor="assign-team">Team</label>
                        <select
                            id="assign-team"
                            value={assignData.teamId}
                            onChange={(e) => setAssignData({ ...assignData, teamId: e.target.value })}
                            disabled={assignSaving || !assignData.branchId}
                        >
                            <option value="">Unassigned</option>
                            {filteredAssignTeams.map((team) => (
                                <option key={team.id} value={team.id}>
                                    {team.name} ({team.code})
                                </option>
                            ))}
                        </select>
                    </div>
                    <div className="mc-modal-actions">
                        <button
                            type="button"
                            className="mc-btn-secondary"
                            onClick={() => setAssignModalEmp(null)}
                            disabled={assignSaving}
                        >
                            Cancel
                        </button>
                        <button type="submit" className="mc-btn-primary mc-btn-inline" disabled={assignSaving}>
                            {assignSaving ? "Updating..." : "Save Assignment"}
                        </button>
                    </div>
                </form>
            </Modal>

            <Modal
                isOpen={Boolean(detailEmp)}
                title={detailEmp?.name || "Employee Details"}
                subtitle={detailEmp?.email || ""}
                onClose={() => setDetailEmp(null)}
            >
                {detailLoading ? (
                    <p>Loading details...</p>
                ) : detailEmp ? (
                    <dl className="mc-detail-list">
                        <div>
                            <dt>Role</dt>
                            <dd>{ROLE_LABELS[detailEmp.role] || detailEmp.role}</dd>
                        </div>
                        <div>
                            <dt>Status</dt>
                            <dd>
                                <StatusBadge isActive={detailEmp.isActive} />
                            </dd>
                        </div>
                        <div>
                            <dt>Organization</dt>
                            <dd>{detailEmp.organization?.name || "Not assigned"}</dd>
                        </div>
                        <div>
                            <dt>Branch</dt>
                            <dd>{detailEmp.branch?.name || "Not assigned"}</dd>
                        </div>
                        <div>
                            <dt>Team</dt>
                            <dd>{detailEmp.team?.name || "Not assigned"}</dd>
                        </div>
                        <div>
                            <dt>Extension</dt>
                            <dd>{detailEmp.extension || "Not assigned"}</dd>
                        </div>
                    </dl>
                ) : null}
            </Modal>

            <ConfirmDialog
                isOpen={Boolean(confirmTarget)}
                title={confirmTarget?.isActive ? "Deactivate Employee" : "Activate Employee"}
                message={`Are you sure you want to ${
                    confirmTarget?.isActive ? "deactivate" : "activate"
                } "${confirmTarget?.name}"?`}
                confirmLabel={confirmTarget?.isActive ? "Deactivate" : "Activate"}
                confirmTone={confirmTarget?.isActive ? "danger" : "primary"}
                loading={confirmLoading}
                onConfirm={handleToggleStatus}
                onCancel={() => setConfirmTarget(null)}
            />
        </AppLayout>
    );
}
