import { useEffect, useState } from "react";
import AppLayout from "../../components/AppLayout";
import ConfirmDialog from "../../components/common/ConfirmDialog";
import DataTable from "../../components/common/DataTable";
import Modal from "../../components/common/Modal";
import Pagination from "../../components/common/Pagination";
import StatusBadge from "../../components/common/StatusBadge";
import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../services/authService";
import { listBranches } from "../../services/branchService";
import { listEmployees } from "../../services/employeeService";
import {
    assignTeamLeader,
    createTeam,
    getTeam,
    listTeams,
    updateTeam,
    updateTeamStatus,
} from "../../services/teamService";

const INITIAL_FORM = {
    name: "",
    code: "",
    branchId: "",
    teamLeaderId: "",
};

export default function TeamsPage() {
    const { user } = useAuth();
    const isSuperAdmin = user?.role === ROLES.SUPER_ADMIN;
    const isBranchAdmin = user?.role === ROLES.BRANCH_ADMIN;
    const canManageTeams = isSuperAdmin || isBranchAdmin;

    const [items, setItems] = useState([]);
    const [branches, setBranches] = useState([]);
    const [leaderCandidates, setLeaderCandidates] = useState([]);
    const [pagination, setPagination] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [actionMessage, setActionMessage] = useState("");

    const [search, setSearch] = useState("");
    const [branchFilter, setBranchFilter] = useState("");
    const [statusFilter, setStatusFilter] = useState("");
    const [page, setPage] = useState(1);
    const [refreshKey, setRefreshKey] = useState(0);

    const [formOpen, setFormOpen] = useState(false);
    const [editingTeam, setEditingTeam] = useState(null);
    const [formData, setFormData] = useState(INITIAL_FORM);
    const [formError, setFormError] = useState("");
    const [submitting, setSubmitting] = useState(false);

    const [detailTeam, setDetailTeam] = useState(null);
    const [detailLoading, setDetailLoading] = useState(false);

    const [leaderModalTeam, setLeaderModalTeam] = useState(null);
    const [selectedLeaderId, setSelectedLeaderId] = useState("");
    const [leaderModalCandidates, setLeaderModalCandidates] = useState([]);
    const [leaderSaving, setLeaderSaving] = useState(false);
    const [leaderError, setLeaderError] = useState("");

    const [confirmTarget, setConfirmTarget] = useState(null);
    const [confirmLoading, setConfirmLoading] = useState(false);

    useEffect(() => {
        let cancelled = false;

        listTeams({
            page,
            limit: 10,
            search: search.trim(),
            branchId: isSuperAdmin ? branchFilter : "",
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
                    setError(err.message || "Failed to load teams.");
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
    }, [page, search, branchFilter, statusFilter, isSuperAdmin, refreshKey]);

    const reloadTeams = () => {
        setLoading(true);
        setRefreshKey((k) => k + 1);
    };

    useEffect(() => {
        if (!canManageTeams) {
            return;
        }
        listBranches({ page: 1, limit: 100 })
            .then((res) => setBranches(res?.data || []))
            .catch(() => {});
    }, [canManageTeams]);

    const loadLeaderCandidatesForBranch = async (branchId) => {
        if (!branchId) {
            setLeaderCandidates([]);
            return;
        }
        try {
            const res = await listEmployees({
                page: 1,
                limit: 100,
                role: ROLES.TEAM_LEADER,
                branchId,
                isActive: true,
            });
            setLeaderCandidates(res?.data || []);
        } catch {
            setLeaderCandidates([]);
        }
    };

    const openCreateModal = () => {
        const defaultBranchId = isBranchAdmin && user?.branchId ? String(user.branchId) : "";
        setEditingTeam(null);
        setFormData({
            ...INITIAL_FORM,
            branchId: defaultBranchId,
        });
        setFormError("");
        setFormOpen(true);
        if (defaultBranchId) {
            loadLeaderCandidatesForBranch(defaultBranchId);
        } else {
            setLeaderCandidates([]);
        }
    };

    const openEditModal = (team) => {
        setEditingTeam(team);
        setFormData({
            name: team.name || "",
            code: team.code || "",
            branchId: String(team.branchId || ""),
            teamLeaderId: team.teamLeaderId ? String(team.teamLeaderId) : "",
        });
        setFormError("");
        setFormOpen(true);
        if (team.branchId) {
            loadLeaderCandidatesForBranch(team.branchId);
        }
    };

    const openDetailModal = async (team) => {
        setDetailLoading(true);
        setDetailTeam(team);
        try {
            const res = await getTeam(team.id);
            setDetailTeam(res?.data || team);
        } catch (err) {
            setError(err.message || "Failed to load team details.");
        } finally {
            setDetailLoading(false);
        }
    };

    const openLeaderModal = async (team) => {
        setLeaderModalTeam(team);
        setSelectedLeaderId(team.teamLeaderId ? String(team.teamLeaderId) : "");
        setLeaderError("");
        try {
            const res = await listEmployees({
                page: 1,
                limit: 100,
                role: ROLES.TEAM_LEADER,
                branchId: team.branchId,
                isActive: true,
            });
            setLeaderModalCandidates(res?.data || []);
        } catch {
            setLeaderModalCandidates([]);
        }
    };

    const handleFormSubmit = async (event) => {
        event.preventDefault();
        setFormError("");
        setSubmitting(true);

        try {
            const payload = {
                name: formData.name,
                code: formData.code,
                branchId: Number(formData.branchId),
                teamLeaderId: formData.teamLeaderId ? Number(formData.teamLeaderId) : null,
            };

            if (editingTeam) {
                await updateTeam(editingTeam.id, payload);
                setActionMessage(`Updated team "${formData.name}".`);
            } else {
                await createTeam(payload);
                setActionMessage(`Created team "${formData.name}".`);
            }
            setFormOpen(false);
            reloadTeams();
        } catch (err) {
            setFormError(err.message || "Failed to save team.");
        } finally {
            setSubmitting(false);
        }
    };

    const handleLeaderSubmit = async (event) => {
        event.preventDefault();
        if (!leaderModalTeam) return;
        setLeaderError("");
        setLeaderSaving(true);
        try {
            await assignTeamLeader(
                leaderModalTeam.id,
                selectedLeaderId ? Number(selectedLeaderId) : null
            );
            setActionMessage(
                selectedLeaderId
                    ? `Updated team leader for "${leaderModalTeam.name}".`
                    : `Unassigned team leader from "${leaderModalTeam.name}".`
            );
            setLeaderModalTeam(null);
            reloadTeams();
        } catch (err) {
            setLeaderError(err.message || "Failed to assign team leader.");
        } finally {
            setLeaderSaving(false);
        }
    };

    const handleToggleStatus = async () => {
        if (!confirmTarget) return;
        setConfirmLoading(true);
        setError("");
        try {
            const nextStatus = !confirmTarget.isActive;
            await updateTeamStatus(confirmTarget.id, nextStatus);
            setActionMessage(
                `Team "${confirmTarget.name}" ${nextStatus ? "activated" : "deactivated"}.`
            );
            setConfirmTarget(null);
            reloadTeams();
        } catch (err) {
            setError(err.message || "Failed to update team status.");
            setConfirmTarget(null);
        } finally {
            setConfirmLoading(false);
        }
    };

    const columns = [
        {
            key: "name",
            header: "Team",
            render: (row) => (
                <div className="mc-cell-primary">
                    <strong>{row.name}</strong>
                    <span className="mc-code-chip">{row.code}</span>
                </div>
            ),
        },
        {
            key: "branch",
            header: "Branch / Org",
            render: (row) => (
                <div className="mc-cell-stack">
                    <span>{row.branch?.name || "—"}</span>
                    <span className="mc-text-muted">{row.organization?.name || "—"}</span>
                </div>
            ),
        },
        {
            key: "leader",
            header: "Team Leader",
            render: (row) =>
                row.teamLeader ? (
                    <div className="mc-cell-stack">
                        <span>{row.teamLeader.name}</span>
                        <span className="mc-text-muted">{row.teamLeader.email}</span>
                    </div>
                ) : (
                    <span className="mc-text-muted">Unassigned</span>
                ),
        },
        {
            key: "members",
            header: "Members",
            render: (row) => `${row._count?.members ?? 0} Members`,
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
                    {canManageTeams && (
                        <>
                            <button
                                type="button"
                                className="mc-btn-link"
                                onClick={() => openEditModal(row)}
                            >
                                Edit
                            </button>
                            <button
                                type="button"
                                className="mc-btn-link"
                                onClick={() => openLeaderModal(row)}
                            >
                                Leader
                            </button>
                            <button
                                type="button"
                                className={`mc-btn-link ${row.isActive ? "mc-btn-link-danger" : ""}`}
                                onClick={() => setConfirmTarget(row)}
                            >
                                {row.isActive ? "Deactivate" : "Activate"}
                            </button>
                        </>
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
                    <h1>Team Management</h1>
                    <p>
                        {canManageTeams
                            ? "Organize branch telecalling teams and assign validated Team Leaders."
                            : "Review your assigned team structure and active roster."}
                    </p>
                </div>
                {canManageTeams && (
                    <button type="button" className="mc-btn-primary mc-btn-inline" onClick={openCreateModal}>
                        + New Team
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
                        placeholder="Search by team name or code..."
                        value={search}
                        onChange={(e) => {
                            setSearch(e.target.value);
                            setPage(1);
                        }}
                    />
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
                    emptyMessage="No teams match your current filters."
                />
                <Pagination pagination={pagination} onPageChange={setPage} />
            </section>

            <Modal
                isOpen={formOpen}
                title={editingTeam ? "Edit Team" : "Create Team"}
                subtitle="Team codes must be unique within their branch. Only TEAM_LEADER users in the same branch can lead."
                onClose={() => setFormOpen(false)}
            >
                {formError && <div className="mc-alert mc-alert-error">{formError}</div>}
                <form className="mc-form" onSubmit={handleFormSubmit}>
                    <div className="mc-form-grid">
                        <div className="mc-field">
                            <label htmlFor="team-name">Team Name *</label>
                            <input
                                id="team-name"
                                value={formData.name}
                                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                required
                                disabled={submitting}
                            />
                        </div>
                        <div className="mc-field">
                            <label htmlFor="team-code">Code *</label>
                            <input
                                id="team-code"
                                value={formData.code}
                                onChange={(e) =>
                                    setFormData({ ...formData, code: e.target.value.toUpperCase() })
                                }
                                placeholder="e.g. SALES_ALPHA"
                                required
                                disabled={submitting}
                            />
                        </div>
                        <div className="mc-field">
                            <label htmlFor="team-branch">Branch *</label>
                            <select
                                id="team-branch"
                                value={formData.branchId}
                                onChange={(e) => {
                                    const nextBranchId = e.target.value;
                                    setFormData({
                                        ...formData,
                                        branchId: nextBranchId,
                                        teamLeaderId: "",
                                    });
                                    loadLeaderCandidatesForBranch(nextBranchId);
                                }}
                                required
                                disabled={submitting || isBranchAdmin}
                            >
                                <option value="">Select branch</option>
                                {branches.map((branch) => (
                                    <option key={branch.id} value={branch.id}>
                                        {branch.name} ({branch.code})
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div className="mc-field">
                            <label htmlFor="team-leader">Team Leader (Optional)</label>
                            <select
                                id="team-leader"
                                value={formData.teamLeaderId}
                                onChange={(e) =>
                                    setFormData({ ...formData, teamLeaderId: e.target.value })
                                }
                                disabled={submitting || !formData.branchId}
                            >
                                <option value="">Unassigned</option>
                                {leaderCandidates.map((candidate) => (
                                    <option key={candidate.id} value={candidate.id}>
                                        {candidate.name} ({candidate.email})
                                    </option>
                                ))}
                            </select>
                        </div>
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
                            {submitting ? "Saving..." : editingTeam ? "Save Changes" : "Create Team"}
                        </button>
                    </div>
                </form>
            </Modal>

            <Modal
                isOpen={Boolean(leaderModalTeam)}
                title={`Assign Team Leader · ${leaderModalTeam?.name || ""}`}
                subtitle="Only active TEAM_LEADER accounts in the same branch are eligible."
                onClose={() => setLeaderModalTeam(null)}
                size="sm"
            >
                {leaderError && <div className="mc-alert mc-alert-error">{leaderError}</div>}
                <form className="mc-form" onSubmit={handleLeaderSubmit}>
                    <div className="mc-field">
                        <label htmlFor="assign-leader-select">Team Leader</label>
                        <select
                            id="assign-leader-select"
                            value={selectedLeaderId}
                            onChange={(e) => setSelectedLeaderId(e.target.value)}
                            disabled={leaderSaving}
                        >
                            <option value="">Unassigned (No leader)</option>
                            {leaderModalCandidates.map((candidate) => (
                                <option key={candidate.id} value={candidate.id}>
                                    {candidate.name} ({candidate.email})
                                </option>
                            ))}
                        </select>
                    </div>
                    <div className="mc-modal-actions">
                        <button
                            type="button"
                            className="mc-btn-secondary"
                            onClick={() => setLeaderModalTeam(null)}
                            disabled={leaderSaving}
                        >
                            Cancel
                        </button>
                        <button type="submit" className="mc-btn-primary mc-btn-inline" disabled={leaderSaving}>
                            {leaderSaving ? "Updating..." : "Save Leader"}
                        </button>
                    </div>
                </form>
            </Modal>

            <Modal
                isOpen={Boolean(detailTeam)}
                title={detailTeam?.name || "Team Details"}
                subtitle={detailTeam?.code ? `Code: ${detailTeam.code}` : ""}
                onClose={() => setDetailTeam(null)}
            >
                {detailLoading ? (
                    <p>Loading details...</p>
                ) : detailTeam ? (
                    <div className="mc-detail-wrapper">
                        <dl className="mc-detail-list">
                            <div>
                                <dt>Organization</dt>
                                <dd>{detailTeam.organization?.name || "—"}</dd>
                            </div>
                            <div>
                                <dt>Branch</dt>
                                <dd>{detailTeam.branch?.name || "—"}</dd>
                            </div>
                            <div>
                                <dt>Team Leader</dt>
                                <dd>{detailTeam.teamLeader?.name || "Unassigned"}</dd>
                            </div>
                            <div>
                                <dt>Status</dt>
                                <dd>
                                    <StatusBadge isActive={detailTeam.isActive} />
                                </dd>
                            </div>
                        </dl>
                        {Array.isArray(detailTeam.members) && (
                            <div className="mc-sublist">
                                <h3>Team Members ({detailTeam.members.length})</h3>
                                {detailTeam.members.length === 0 ? (
                                    <p className="mc-text-muted">No employees assigned to this team.</p>
                                ) : (
                                    <ul>
                                        {detailTeam.members.map((member) => (
                                            <li key={member.id}>
                                                <span>
                                                    {member.name} · {member.role}
                                                    {member.extension ? ` (Ext ${member.extension})` : ""}
                                                </span>
                                                <StatusBadge isActive={member.isActive} />
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                        )}
                    </div>
                ) : null}
            </Modal>

            <ConfirmDialog
                isOpen={Boolean(confirmTarget)}
                title={confirmTarget?.isActive ? "Deactivate Team" : "Activate Team"}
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
