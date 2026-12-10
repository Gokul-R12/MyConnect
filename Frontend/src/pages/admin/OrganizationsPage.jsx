import { useEffect, useState } from "react";
import AppLayout from "../../components/AppLayout";
import ConfirmDialog from "../../components/common/ConfirmDialog";
import DataTable from "../../components/common/DataTable";
import Modal from "../../components/common/Modal";
import Pagination from "../../components/common/Pagination";
import StatusBadge from "../../components/common/StatusBadge";
import { useAuth } from "../../context/AuthContext";
import {
    createOrganization,
    getOrganization,
    listOrganizations,
    updateOrganization,
    updateOrganizationStatus,
} from "../../services/organizationService";

const INITIAL_FORM = {
    name: "",
    code: "",
    email: "",
    phone: "",
    address: "",
};

export default function OrganizationsPage() {
    const { user } = useAuth();
    const canCreateOrg = user?.organizationId === null || user?.organizationId === undefined;

    const [items, setItems] = useState([]);
    const [pagination, setPagination] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [actionMessage, setActionMessage] = useState("");

    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("");
    const [page, setPage] = useState(1);
    const [refreshKey, setRefreshKey] = useState(0);

    const [formOpen, setFormOpen] = useState(false);
    const [editingOrg, setEditingOrg] = useState(null);
    const [formData, setFormData] = useState(INITIAL_FORM);
    const [formError, setFormError] = useState("");
    const [submitting, setSubmitting] = useState(false);

    const [detailOrg, setDetailOrg] = useState(null);
    const [detailLoading, setDetailLoading] = useState(false);

    const [confirmTarget, setConfirmTarget] = useState(null);
    const [confirmLoading, setConfirmLoading] = useState(false);

    useEffect(() => {
        let cancelled = false;

        listOrganizations({
            page,
            limit: 10,
            search: search.trim(),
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
                    setError(err.message || "Failed to load organizations.");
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
    }, [page, search, statusFilter, refreshKey]);

    const reloadOrganizations = () => {
        setLoading(true);
        setRefreshKey((k) => k + 1);
    };

    const openCreateModal = () => {
        setEditingOrg(null);
        setFormData(INITIAL_FORM);
        setFormError("");
        setFormOpen(true);
    };

    const openEditModal = (org) => {
        setEditingOrg(org);
        setFormData({
            name: org.name || "",
            code: org.code || "",
            email: org.email || "",
            phone: org.phone || "",
            address: org.address || "",
        });
        setFormError("");
        setFormOpen(true);
    };

    const openDetailModal = async (org) => {
        setDetailLoading(true);
        setDetailOrg(org);
        try {
            const res = await getOrganization(org.id);
            setDetailOrg(res?.data || org);
        } catch (err) {
            setError(err.message || "Failed to load organization details.");
        } finally {
            setDetailLoading(false);
        }
    };

    const handleFormSubmit = async (event) => {
        event.preventDefault();
        setFormError("");
        setSubmitting(true);

        try {
            if (editingOrg) {
                await updateOrganization(editingOrg.id, formData);
                setActionMessage(`Updated organization "${formData.name}".`);
            } else {
                await createOrganization(formData);
                setActionMessage(`Created organization "${formData.name}".`);
            }
            setFormOpen(false);
            reloadOrganizations();
        } catch (err) {
            setFormError(err.message || "Failed to save organization.");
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
            await updateOrganizationStatus(confirmTarget.id, nextStatus);
            setActionMessage(
                `Organization "${confirmTarget.name}" ${nextStatus ? "activated" : "deactivated"}.`
            );
            setConfirmTarget(null);
            reloadOrganizations();
        } catch (err) {
            setError(err.message || "Failed to update organization status.");
            setConfirmTarget(null);
        } finally {
            setConfirmLoading(false);
        }
    };

    const columns = [
        {
            key: "name",
            header: "Organization",
            render: (row) => (
                <div className="mc-cell-primary">
                    <strong>{row.name}</strong>
                    <span className="mc-code-chip">{row.code}</span>
                </div>
            ),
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
            header: "Structure",
            render: (row) => (
                <span>
                    {row._count?.branches ?? 0} Branches · {row._count?.teams ?? 0} Teams ·{" "}
                    {row._count?.users ?? 0} Users
                </span>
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
                    <button
                        type="button"
                        className="mc-btn-link"
                        onClick={() => openEditModal(row)}
                    >
                        Edit
                    </button>
                    <button
                        type="button"
                        className={`mc-btn-link ${row.isActive ? "mc-btn-link-danger" : ""}`}
                        onClick={() => setConfirmTarget(row)}
                    >
                        {row.isActive ? "Deactivate" : "Activate"}
                    </button>
                </div>
            ),
        },
    ];

    return (
        <AppLayout>
            <div className="mc-page-header">
                <div>
                    <span className="mc-pill">Administration</span>
                    <h1>Organization Management</h1>
                    <p>Manage enterprise organizations, contact metadata, and active status.</p>
                </div>
                {canCreateOrg && (
                    <button type="button" className="mc-btn-primary mc-btn-inline" onClick={openCreateModal}>
                        + New Organization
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
                        placeholder="Search by name, code, or email..."
                        value={search}
                        onChange={(e) => {
                            setSearch(e.target.value);
                            setPage(1);
                        }}
                    />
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
                    emptyMessage="No organizations match your current filters."
                />
                <Pagination pagination={pagination} onPageChange={setPage} />
            </section>

            <Modal
                isOpen={formOpen}
                title={editingOrg ? "Edit Organization" : "Create Organization"}
                subtitle="Organization codes must be unique and use letters, numbers, hyphens, or underscores."
                onClose={() => setFormOpen(false)}
            >
                {formError && <div className="mc-alert mc-alert-error">{formError}</div>}
                <form className="mc-form" onSubmit={handleFormSubmit}>
                    <div className="mc-form-grid">
                        <div className="mc-field">
                            <label htmlFor="org-name">Organization Name *</label>
                            <input
                                id="org-name"
                                value={formData.name}
                                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                required
                                disabled={submitting}
                            />
                        </div>
                        <div className="mc-field">
                            <label htmlFor="org-code">Code *</label>
                            <input
                                id="org-code"
                                value={formData.code}
                                onChange={(e) =>
                                    setFormData({ ...formData, code: e.target.value.toUpperCase() })
                                }
                                placeholder="e.g. MYCONNECT_HQ"
                                required
                                disabled={submitting}
                            />
                        </div>
                        <div className="mc-field">
                            <label htmlFor="org-email">Email</label>
                            <input
                                id="org-email"
                                type="email"
                                value={formData.email}
                                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                                disabled={submitting}
                            />
                        </div>
                        <div className="mc-field">
                            <label htmlFor="org-phone">Phone</label>
                            <input
                                id="org-phone"
                                value={formData.phone}
                                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                                disabled={submitting}
                            />
                        </div>
                    </div>
                    <div className="mc-field">
                        <label htmlFor="org-address">Address</label>
                        <textarea
                            id="org-address"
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
                            {submitting ? "Saving..." : editingOrg ? "Save Changes" : "Create Organization"}
                        </button>
                    </div>
                </form>
            </Modal>

            <Modal
                isOpen={Boolean(detailOrg)}
                title={detailOrg?.name || "Organization Details"}
                subtitle={detailOrg?.code ? `Code: ${detailOrg.code}` : ""}
                onClose={() => setDetailOrg(null)}
            >
                {detailLoading ? (
                    <p>Loading details...</p>
                ) : detailOrg ? (
                    <div className="mc-detail-wrapper">
                        <dl className="mc-detail-list">
                            <div>
                                <dt>Status</dt>
                                <dd>
                                    <StatusBadge isActive={detailOrg.isActive} />
                                </dd>
                            </div>
                            <div>
                                <dt>Email</dt>
                                <dd>{detailOrg.email || "—"}</dd>
                            </div>
                            <div>
                                <dt>Phone</dt>
                                <dd>{detailOrg.phone || "—"}</dd>
                            </div>
                            <div>
                                <dt>Address</dt>
                                <dd>{detailOrg.address || "—"}</dd>
                            </div>
                            <div>
                                <dt>Branches</dt>
                                <dd>{detailOrg._count?.branches ?? 0}</dd>
                            </div>
                            <div>
                                <dt>Teams / Users</dt>
                                <dd>
                                    {detailOrg._count?.teams ?? 0} Teams · {detailOrg._count?.users ?? 0} Users
                                </dd>
                            </div>
                        </dl>
                        {Array.isArray(detailOrg.branches) && detailOrg.branches.length > 0 && (
                            <div className="mc-sublist">
                                <h3>Assigned Branches</h3>
                                <ul>
                                    {detailOrg.branches.map((branch) => (
                                        <li key={branch.id}>
                                            <span>
                                                {branch.name} ({branch.code})
                                            </span>
                                            <StatusBadge isActive={branch.isActive} />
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
                title={confirmTarget?.isActive ? "Deactivate Organization" : "Activate Organization"}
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
