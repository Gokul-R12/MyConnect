import { useEffect, useState } from "react";
import AppLayout from "../../components/AppLayout";
import ConfirmDialog from "../../components/common/ConfirmDialog";
import DataTable from "../../components/common/DataTable";
import Modal from "../../components/common/Modal";
import Pagination from "../../components/common/Pagination";
import StatusBadge from "../../components/common/StatusBadge";
import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../services/authService";
import {
    createBranch,
    getBranch,
    listBranches,
    updateBranch,
    updateBranchStatus,
} from "../../services/branchService";
import { listOrganizations } from "../../services/organizationService";

const INITIAL_FORM = {
    name: "",
    code: "",
    organizationId: "",
    email: "",
    phone: "",
    address: "",
};

export default function BranchesPage() {
    const { user } = useAuth();
    const isSuperAdmin = user?.role === ROLES.SUPER_ADMIN;

    const [items, setItems] = useState([]);
    const [organizations, setOrganizations] = useState([]);
    const [pagination, setPagination] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [actionMessage, setActionMessage] = useState("");

    const [search, setSearch] = useState("");
    const [orgFilter, setOrgFilter] = useState("");
    const [statusFilter, setStatusFilter] = useState("");
    const [page, setPage] = useState(1);
    const [refreshKey, setRefreshKey] = useState(0);

    const [formOpen, setFormOpen] = useState(false);
    const [editingBranch, setEditingBranch] = useState(null);
    const [formData, setFormData] = useState(INITIAL_FORM);
    const [formError, setFormError] = useState("");
    const [submitting, setSubmitting] = useState(false);

    const [detailBranch, setDetailBranch] = useState(null);
    const [detailLoading, setDetailLoading] = useState(false);

    const [confirmTarget, setConfirmTarget] = useState(null);
    const [confirmLoading, setConfirmLoading] = useState(false);

    useEffect(() => {
        let cancelled = false;

        listBranches({
            page,
            limit: 10,
            search: search.trim(),
            organizationId: isSuperAdmin ? orgFilter : "",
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
                    setError(err.message || "Failed to load branches.");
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
    }, [page, search, orgFilter, statusFilter, isSuperAdmin, refreshKey]);

    const reloadBranches = () => {
        setLoading(true);
        setRefreshKey((k) => k + 1);
    };

    useEffect(() => {
        if (!isSuperAdmin) {
            return;
        }
        listOrganizations({ page: 1, limit: 100 })
            .then((res) => setOrganizations(res?.data || []))
            .catch(() => {});
    }, [isSuperAdmin]);

    const openCreateModal = () => {
        setEditingBranch(null);
        setFormData({
            ...INITIAL_FORM,
            organizationId: user?.organizationId ? String(user.organizationId) : "",
        });
        setFormError("");
        setFormOpen(true);
    };

    const openEditModal = (branch) => {
        setEditingBranch(branch);
        setFormData({
            name: branch.name || "",
            code: branch.code || "",
            organizationId: String(branch.organizationId || ""),
            email: branch.email || "",
            phone: branch.phone || "",
            address: branch.address || "",
        });
        setFormError("");
        setFormOpen(true);
    };

    const openDetailModal = async (branch) => {
        setDetailLoading(true);
        setDetailBranch(branch);
        try {
            const res = await getBranch(branch.id);
            setDetailBranch(res?.data || branch);
        } catch (err) {
            setError(err.message || "Failed to load branch details.");
        } finally {
            setDetailLoading(false);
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
                email: formData.email,
                phone: formData.phone,
                address: formData.address,
                ...(isSuperAdmin && formData.organizationId
                    ? { organizationId: Number(formData.organizationId) }
                    : {}),
            };

            if (editingBranch) {
                await updateBranch(editingBranch.id, payload);
                setActionMessage(`Updated branch "${formData.name}".`);
            } else {
                await createBranch(payload);
                setActionMessage(`Created branch "${formData.name}".`);
            }
            setFormOpen(false);
            reloadBranches();
        } catch (err) {
            setFormError(err.message || "Failed to save branch.");
        } finally {
            setSubmitting(false);
        }
    };

    const handleToggleStatus = async () => {
        if (!confirmTarget) return;
        setConfirmLoading(true);
        setError("");
        try {
            const nextStatus = !confirmTarget.isActive;
            await updateBranchStatus(confirmTarget.id, nextStatus);
            setActionMessage(
                `Branch "${confirmTarget.name}" ${nextStatus ? "activated" : "deactivated"}.`
            );
            setConfirmTarget(null);
            reloadBranches();
        } catch (err) {
            setError(err.message || "Failed to update branch status.");
            setConfirmTarget(null);
        } finally {
            setConfirmLoading(false);
        }
    };

    const columns = [
        {
            key: "name",
            header: "Branch",
            render: (row) => (
                <div className="mc-cell-primary">
                    <strong>{row.name}</strong>
                    <span className="mc-code-chip">{row.code}</span>
                </div>
            ),
        },
        {
            key: "organization",
            header: "Organization",
            render: (row) => row.organization?.name || "—",
        },
        {
            key: "contact",
            header: "Contact",
            render: (row) => (
                <div className="mc-cell-stack">
                    <span>{row.email || "—"}</span>
                    <span className="mc-text-muted">{row.phone || "—"}</span>
                </div>
            ),
        },
        {
            key: "counts",
            header: "Teams / Users",
            render: (row) => `${row._count?.teams ?? 0} Teams · ${row._count?.users ?? 0} Users`,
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
                    <button
                        type="button"
                        className="mc-btn-link"
                        onClick={() => openEditModal(row)}
                    >
                        Edit
                    </button>
                    {isSuperAdmin && (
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
                    <span className="mc-pill">{isSuperAdmin ? "Organization Scope" : "Branch Scope"}</span>
                    <h1>Branch Management</h1>
                    <p>
                        {isSuperAdmin
                            ? "Create and manage operational branches across your organizations."
                            : "View and maintain profile details for your assigned branch."}
                    </p>
                </div>
                {isSuperAdmin && (
                    <button type="button" className="mc-btn-primary mc-btn-inline" onClick={openCreateModal}>
                        + New Branch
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
                        placeholder="Search by branch name, code, or email..."
                        value={search}
                        onChange={(e) => {
                            setSearch(e.target.value);
                            setPage(1);
                        }}
                    />
                    {isSuperAdmin && user?.organizationId === null && (
                        <select
                            className="mc-select"
                            value={orgFilter}
                            onChange={(e) => {
                                setOrgFilter(e.target.value);
                                setPage(1);
                            }}
                            aria-label="Filter by organization"
                        >
                            <option value="">All Organizations</option>
                            {organizations.map((org) => (
                                <option key={org.id} value={org.id}>
                                    {org.name}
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
                    emptyMessage="No branches match your current filters."
                />
                <Pagination pagination={pagination} onPageChange={setPage} />
            </section>

            <Modal
                isOpen={formOpen}
                title={editingBranch ? "Edit Branch" : "Create Branch"}
                subtitle="Branch codes are unique within an organization."
                onClose={() => setFormOpen(false)}
            >
                {formError && <div className="mc-alert mc-alert-error">{formError}</div>}
                <form className="mc-form" onSubmit={handleFormSubmit}>
                    <div className="mc-form-grid">
                        <div className="mc-field">
                            <label htmlFor="branch-name">Branch Name *</label>
                            <input
                                id="branch-name"
                                value={formData.name}
                                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                required
                                disabled={submitting}
                            />
                        </div>
                        <div className="mc-field">
                            <label htmlFor="branch-code">Code *</label>
                            <input
                                id="branch-code"
                                value={formData.code}
                                onChange={(e) =>
                                    setFormData({ ...formData, code: e.target.value.toUpperCase() })
                                }
                                placeholder="e.g. BLR_NORTH"
                                required
                                disabled={submitting}
                            />
                        </div>
                        {isSuperAdmin && (
                            <div className="mc-field">
                                <label htmlFor="branch-org">Organization *</label>
                                <select
                                    id="branch-org"
                                    value={formData.organizationId}
                                    onChange={(e) =>
                                        setFormData({ ...formData, organizationId: e.target.value })
                                    }
                                    required
                                    disabled={submitting || user?.organizationId !== null}
                                >
                                    <option value="">Select organization</option>
                                    {organizations.map((org) => (
                                        <option key={org.id} value={org.id}>
                                            {org.name} ({org.code})
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}
                        <div className="mc-field">
                            <label htmlFor="branch-email">Email</label>
                            <input
                                id="branch-email"
                                type="email"
                                value={formData.email}
                                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                                disabled={submitting}
                            />
                        </div>
                        <div className="mc-field">
                            <label htmlFor="branch-phone">Phone</label>
                            <input
                                id="branch-phone"
                                value={formData.phone}
                                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                                disabled={submitting}
                            />
                        </div>
                    </div>
                    <div className="mc-field">
                        <label htmlFor="branch-address">Address</label>
                        <textarea
                            id="branch-address"
                            rows={3}
                            value={formData.address}
                            onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                            disabled={submitting}
                        />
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
                            {submitting ? "Saving..." : editingBranch ? "Save Changes" : "Create Branch"}
                        </button>
                    </div>
                </form>
            </Modal>

            <Modal
                isOpen={Boolean(detailBranch)}
                title={detailBranch?.name || "Branch Details"}
                subtitle={detailBranch?.code ? `Code: ${detailBranch.code}` : ""}
                onClose={() => setDetailBranch(null)}
            >
                {detailLoading ? (
                    <p>Loading details...</p>
                ) : detailBranch ? (
                    <div className="mc-detail-wrapper">
                        <dl className="mc-detail-list">
                            <div>
                                <dt>Organization</dt>
                                <dd>{detailBranch.organization?.name || "—"}</dd>
                            </div>
                            <div>
                                <dt>Status</dt>
                                <dd>
                                    <StatusBadge isActive={detailBranch.isActive} />
                                </dd>
                            </div>
                            <div>
                                <dt>Email</dt>
                                <dd>{detailBranch.email || "—"}</dd>
                            </div>
                            <div>
                                <dt>Phone</dt>
                                <dd>{detailBranch.phone || "—"}</dd>
                            </div>
                            <div>
                                <dt>Address</dt>
                                <dd>{detailBranch.address || "—"}</dd>
                            </div>
                            <div>
                                <dt>Teams / Users</dt>
                                <dd>
                                    {detailBranch._count?.teams ?? 0} Teams ·{" "}
                                    {detailBranch._count?.users ?? 0} Users
                                </dd>
                            </div>
                        </dl>
                        {Array.isArray(detailBranch.teams) && detailBranch.teams.length > 0 && (
                            <div className="mc-sublist">
                                <h3>Branch Teams</h3>
                                <ul>
                                    {detailBranch.teams.map((team) => (
                                        <li key={team.id}>
                                            <span>
                                                {team.name} ({team.code})
                                            </span>
                                            <StatusBadge isActive={team.isActive} />
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </div>
                ) : null}
            </Modal>

            <ConfirmDialog
                isOpen={Boolean(confirmTarget)}
                title={confirmTarget?.isActive ? "Deactivate Branch" : "Activate Branch"}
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
