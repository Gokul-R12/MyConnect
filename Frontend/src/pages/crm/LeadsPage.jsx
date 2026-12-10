import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AppLayout from "../../components/AppLayout";
import ConfirmDialog from "../../components/common/ConfirmDialog";
import DataTable from "../../components/common/DataTable";
import Pagination from "../../components/common/Pagination";
import AssignLeadModal from "../../components/crm/AssignLeadModal";
import { LeadPriorityBadge, LeadStatusBadge } from "../../components/crm/LeadBadges";
import LeadFormModal from "../../components/crm/LeadFormModal";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { ROLES } from "../../services/authService";
import { listBranches } from "../../services/branchService";
import { listEmployees } from "../../services/employeeService";
import {
    archiveLead,
    getLabelFromList,
    LEAD_PRIORITY_LIST,
    LEAD_SOURCE_LIST,
    LEAD_STATUS_LIST,
    listLeads,
    updateLeadPriority,
    updateLeadStatus,
} from "../../services/leadService";

export default function LeadsPage() {
    const { user } = useAuth();
    const { showToast } = useToast();

    const isSuperAdmin = user?.role === ROLES.SUPER_ADMIN;
    const isBranchAdmin = user?.role === ROLES.BRANCH_ADMIN;
    const isTeamLeader = user?.role === ROLES.TEAM_LEADER;
    const isEmployee = user?.role === ROLES.EMPLOYEE;

    const canCreateLead = isSuperAdmin || isBranchAdmin;
    const canAssignLead = isSuperAdmin || isBranchAdmin || isTeamLeader;
    const canArchiveLead = isSuperAdmin || isBranchAdmin;
    const canChangePriority = isSuperAdmin || isBranchAdmin || isTeamLeader;

    const [leads, setLeads] = useState([]);
    const [pagination, setPagination] = useState(null);
    const [branches, setBranches] = useState([]);
    const [employees, setEmployees] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("");
    const [priorityFilter, setPriorityFilter] = useState("");
    const [sourceFilter, setSourceFilter] = useState("");
    const [branchFilter, setBranchFilter] = useState("");
    const [assigneeFilter, setAssigneeFilter] = useState("");
    const [dateFrom, setDateFrom] = useState("");
    const [dateTo, setDateTo] = useState("");
    const [archivedFilter, setArchivedFilter] = useState("false");
    const [sortBy, setSortBy] = useState("createdAt");
    const [sortOrder, setSortOrder] = useState("desc");
    const [page, setPage] = useState(1);
    const [refreshKey, setRefreshKey] = useState(0);

    const [selectedIds, setSelectedIds] = useState([]);
    const [formModalOpen, setFormModalOpen] = useState(false);
    const [editingLead, setEditingLead] = useState(null);
    const [assignModalLead, setAssignModalLead] = useState(null);
    const [bulkAssignOpen, setBulkAssignOpen] = useState(false);
    const [archiveTarget, setArchiveTarget] = useState(null);
    const [archiving, setArchiving] = useState(false);

    useEffect(() => {
        let cancelled = false;

        listLeads({
            page,
            limit: 10,
            search: search.trim(),
            status: statusFilter,
            priority: priorityFilter,
            source: sourceFilter,
            branchId: isSuperAdmin ? branchFilter : "",
            assignedToId: !isEmployee ? assigneeFilter : "",
            dateFrom,
            dateTo,
            isArchived: archivedFilter,
            sortBy,
            sortOrder,
        })
            .then((response) => {
                if (!cancelled) {
                    setLeads(response?.data || []);
                    setPagination(response?.pagination || null);
                    setSelectedIds([]);
                    setError("");
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err.message || "Failed to load leads.");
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
    }, [
        page,
        search,
        statusFilter,
        priorityFilter,
        sourceFilter,
        branchFilter,
        assigneeFilter,
        dateFrom,
        dateTo,
        archivedFilter,
        sortBy,
        sortOrder,
        isSuperAdmin,
        isEmployee,
        refreshKey,
    ]);

    useEffect(() => {
        if (isSuperAdmin || isBranchAdmin) {
            listBranches({ page: 1, limit: 100 })
                .then((res) => setBranches(res?.data || []))
                .catch(() => {});
        }
        if (canAssignLead) {
            listEmployees({ page: 1, limit: 100, isActive: true })
                .then((res) => setEmployees(res?.data || []))
                .catch(() => {});
        }
    }, [isSuperAdmin, isBranchAdmin, canAssignLead]);

    const reloadLeads = () => {
        setLoading(true);
        setRefreshKey((k) => k + 1);
    };

    const handleResetFilters = () => {
        setSearch("");
        setStatusFilter("");
        setPriorityFilter("");
        setSourceFilter("");
        setBranchFilter("");
        setAssigneeFilter("");
        setDateFrom("");
        setDateTo("");
        setArchivedFilter("false");
        setSortBy("createdAt");
        setSortOrder("desc");
        setPage(1);
    };

    const handleStatusChange = async (lead, nextStatus) => {
        if (nextStatus === lead.status) return;
        try {
            await updateLeadStatus(lead.id, nextStatus);
            showToast(`Updated ${lead.leadNumber} status to ${nextStatus}.`);
            reloadLeads();
        } catch (err) {
            showToast(err.message || "Failed to update lead status.", "error");
        }
    };

    const handlePriorityChange = async (lead, nextPriority) => {
        if (nextPriority === lead.priority) return;
        try {
            await updateLeadPriority(lead.id, nextPriority);
            showToast(`Updated ${lead.leadNumber} priority to ${nextPriority}.`);
            reloadLeads();
        } catch (err) {
            showToast(err.message || "Failed to update lead priority.", "error");
        }
    };

    const handleArchiveConfirm = async () => {
        if (!archiveTarget) return;
        setArchiving(true);
        try {
            const nextArchived = !archiveTarget.isArchived;
            await archiveLead(archiveTarget.id, nextArchived);
            showToast(
                `${archiveTarget.leadNumber} ${nextArchived ? "archived" : "restored"} successfully.`
            );
            setArchiveTarget(null);
            reloadLeads();
        } catch (err) {
            showToast(err.message || "Failed to update archive state.", "error");
            setArchiveTarget(null);
        } finally {
            setArchiving(false);
        }
    };

    const toggleSelectAll = (checked) => {
        if (checked) {
            setSelectedIds(leads.map((l) => l.id));
        } else {
            setSelectedIds([]);
        }
    };

    const toggleSelectOne = (id) => {
        setSelectedIds((prev) =>
            prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
        );
    };

    const allSelected = leads.length > 0 && selectedIds.length === leads.length;

    const columns = [
        ...(canAssignLead
            ? [
                  {
                      key: "select",
                      header: (
                          <input
                              type="checkbox"
                              checked={allSelected}
                              onChange={(e) => toggleSelectAll(e.target.checked)}
                              aria-label="Select all visible leads"
                          />
                      ),
                      render: (row) => (
                          <input
                              type="checkbox"
                              checked={selectedIds.includes(row.id)}
                              onChange={() => toggleSelectOne(row.id)}
                              aria-label={`Select ${row.leadNumber}`}
                          />
                      ),
                  },
              ]
            : []),
        {
            key: "lead",
            header: "Lead",
            render: (row) => (
                <div className="mc-cell-stack">
                    <Link to={`/crm/leads/${row.id}`} className="mc-lead-link">
                        {row.firstName} {row.lastName}
                    </Link>
                    <span className="mc-code-chip">{row.leadNumber}</span>
                </div>
            ),
        },
        {
            key: "contact",
            header: "Contact",
            render: (row) => (
                <div className="mc-cell-stack">
                    <span>{row.phone}</span>
                    <span className="mc-text-muted">{row.email || row.companyName || "—"}</span>
                </div>
            ),
        },
        {
            key: "source",
            header: "Source",
            render: (row) => getLabelFromList(LEAD_SOURCE_LIST, row.source),
        },
        {
            key: "status",
            header: "Status",
            render: (row) => (
                <div className="mc-inline-control">
                    <LeadStatusBadge status={row.status} />
                    <select
                        className="mc-mini-select"
                        value={row.status}
                        onChange={(e) => handleStatusChange(row, e.target.value)}
                        aria-label={`Change status for ${row.leadNumber}`}
                    >
                        {LEAD_STATUS_LIST.map((item) => (
                            <option key={item.value} value={item.value}>
                                {item.label}
                            </option>
                        ))}
                    </select>
                </div>
            ),
        },
        {
            key: "priority",
            header: "Priority",
            render: (row) =>
                canChangePriority ? (
                    <div className="mc-inline-control">
                        <LeadPriorityBadge priority={row.priority} />
                        <select
                            className="mc-mini-select"
                            value={row.priority}
                            onChange={(e) => handlePriorityChange(row, e.target.value)}
                            aria-label={`Change priority for ${row.leadNumber}`}
                        >
                            {LEAD_PRIORITY_LIST.map((item) => (
                                <option key={item.value} value={item.value}>
                                    {item.label}
                                </option>
                            ))}
                        </select>
                    </div>
                ) : (
                    <LeadPriorityBadge priority={row.priority} />
                ),
        },
        {
            key: "assignee",
            header: "Assigned To",
            render: (row) => (
                <div className="mc-cell-stack">
                    <span>{row.assignedTo?.name || "Unassigned"}</span>
                    <span className="mc-text-muted">
                        {row.branch?.name || "—"}
                        {row.team?.name ? ` · ${row.team.name}` : ""}
                    </span>
                </div>
            ),
        },
        {
            key: "actions",
            header: "Actions",
            align: "right",
            render: (row) => (
                <div className="mc-row-actions">
                    <Link to={`/crm/leads/${row.id}`} className="mc-btn-link">
                        View
                    </Link>
                    <button
                        type="button"
                        className="mc-btn-link"
                        onClick={() => {
                            setEditingLead(row);
                            setFormModalOpen(true);
                        }}
                    >
                        Edit
                    </button>
                    {canAssignLead && (
                        <button
                            type="button"
                            className="mc-btn-link"
                            onClick={() => setAssignModalLead(row)}
                        >
                            Assign
                        </button>
                    )}
                    {canArchiveLead && (
                        <button
                            type="button"
                            className={`mc-btn-link ${!row.isArchived ? "mc-btn-link-danger" : ""}`}
                            onClick={() => setArchiveTarget(row)}
                        >
                            {row.isArchived ? "Restore" : "Archive"}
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
                    <span className="mc-pill">CRM · Leads</span>
                    <h1>{isEmployee ? "My Assigned Leads" : "Lead Management"}</h1>
                    <p>
                        {isEmployee
                            ? "Review your assigned leads, update statuses, and log customer notes."
                            : "Search, filter, assign, and manage telecalling leads across your permitted scope."}
                    </p>
                </div>
                <div className="mc-quick-actions">
                    {canCreateLead && (
                        <>
                            <Link to="/crm/import" className="mc-btn-secondary mc-link-btn">
                                Import CSV
                            </Link>
                            <button
                                type="button"
                                className="mc-btn-primary mc-btn-inline"
                                onClick={() => {
                                    setEditingLead(null);
                                    setFormModalOpen(true);
                                }}
                            >
                                + Add Lead
                            </button>
                        </>
                    )}
                </div>
            </div>

            {canAssignLead && selectedIds.length > 0 && (
                <div className="mc-bulk-bar">
                    <span>
                        <strong>{selectedIds.length}</strong> lead(s) selected
                    </span>
                    <div className="mc-quick-actions">
                        <button
                            type="button"
                            className="mc-btn-primary mc-btn-inline mc-btn-sm"
                            onClick={() => setBulkAssignOpen(true)}
                        >
                            Bulk Assign Selected
                        </button>
                        <button
                            type="button"
                            className="mc-btn-secondary mc-btn-sm"
                            onClick={() => setSelectedIds([])}
                        >
                            Clear Selection
                        </button>
                    </div>
                </div>
            )}

            <section className="mc-panel">
                <div className="mc-toolbar">
                    <input
                        type="search"
                        className="mc-search-input"
                        placeholder="Search name, phone, email, or lead #..."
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
                        {LEAD_STATUS_LIST.map((item) => (
                            <option key={item.value} value={item.value}>
                                {item.label}
                            </option>
                        ))}
                    </select>
                    <select
                        className="mc-select"
                        value={priorityFilter}
                        onChange={(e) => {
                            setPriorityFilter(e.target.value);
                            setPage(1);
                        }}
                        aria-label="Filter by priority"
                    >
                        <option value="">All Priorities</option>
                        {LEAD_PRIORITY_LIST.map((item) => (
                            <option key={item.value} value={item.value}>
                                {item.label}
                            </option>
                        ))}
                    </select>
                    <select
                        className="mc-select"
                        value={sourceFilter}
                        onChange={(e) => {
                            setSourceFilter(e.target.value);
                            setPage(1);
                        }}
                        aria-label="Filter by source"
                    >
                        <option value="">All Sources</option>
                        {LEAD_SOURCE_LIST.map((item) => (
                            <option key={item.value} value={item.value}>
                                {item.label}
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
                            {branches.map((b) => (
                                <option key={b.id} value={b.id}>
                                    {b.name}
                                </option>
                            ))}
                        </select>
                    )}
                    {!isEmployee && (
                        <select
                            className="mc-select"
                            value={assigneeFilter}
                            onChange={(e) => {
                                setAssigneeFilter(e.target.value);
                                setPage(1);
                            }}
                            aria-label="Filter by employee"
                        >
                            <option value="">All Employees</option>
                            <option value="unassigned">Unassigned Only</option>
                            {employees.map((emp) => (
                                <option key={emp.id} value={emp.id}>
                                    {emp.name}
                                </option>
                            ))}
                        </select>
                    )}
                    <input
                        type="date"
                        className="mc-select"
                        value={dateFrom}
                        onChange={(e) => {
                            setDateFrom(e.target.value);
                            setPage(1);
                        }}
                        aria-label="Created from date"
                    />
                    <input
                        type="date"
                        className="mc-select"
                        value={dateTo}
                        onChange={(e) => {
                            setDateTo(e.target.value);
                            setPage(1);
                        }}
                        aria-label="Created to date"
                    />
                    <select
                        className="mc-select"
                        value={`${sortBy}:${sortOrder}`}
                        onChange={(e) => {
                            const [field, order] = e.target.value.split(":");
                            setSortBy(field);
                            setSortOrder(order);
                            setPage(1);
                        }}
                        aria-label="Sort leads"
                    >
                        <option value="createdAt:desc">Newest First</option>
                        <option value="createdAt:asc">Oldest First</option>
                        <option value="estimatedValue:desc">Highest Value</option>
                        <option value="firstName:asc">Name (A–Z)</option>
                        <option value="updatedAt:desc">Recently Updated</option>
                    </select>
                    {canArchiveLead && (
                        <select
                            className="mc-select"
                            value={archivedFilter}
                            onChange={(e) => {
                                setArchivedFilter(e.target.value);
                                setPage(1);
                            }}
                            aria-label="Archive filter"
                        >
                            <option value="false">Active Leads</option>
                            <option value="true">Archived Leads</option>
                        </select>
                    )}
                    <button type="button" className="mc-btn-secondary mc-btn-sm" onClick={handleResetFilters}>
                        Reset
                    </button>
                </div>

                <DataTable
                    columns={columns}
                    rows={leads}
                    loading={loading}
                    error={error}
                    emptyMessage="No leads match your current filters."
                />
                <Pagination pagination={pagination} onPageChange={setPage} />
            </section>

            <LeadFormModal
                isOpen={formModalOpen}
                lead={editingLead}
                branches={branches}
                employees={employees}
                onClose={() => setFormModalOpen(false)}
                onSaved={(saved, isEdit) => {
                    showToast(
                        isEdit
                            ? `Updated lead ${saved?.leadNumber || ""}.`
                            : `Created lead ${saved?.leadNumber || ""}.`
                    );
                    reloadLeads();
                }}
            />

            <AssignLeadModal
                isOpen={Boolean(assignModalLead)}
                lead={assignModalLead}
                employees={employees}
                onClose={() => setAssignModalLead(null)}
                onAssigned={(updated) => {
                    showToast(
                        updated?.assignedTo
                            ? `Assigned ${updated.leadNumber} to ${updated.assignedTo.name}.`
                            : `Updated assignment for ${updated?.leadNumber || "lead"}.`
                    );
                    reloadLeads();
                }}
            />

            <AssignLeadModal
                isOpen={bulkAssignOpen}
                leadIds={selectedIds}
                employees={employees}
                onClose={() => setBulkAssignOpen(false)}
                onAssigned={(assignedList) => {
                    showToast(`Assigned ${assignedList.length} lead(s) successfully.`);
                    setSelectedIds([]);
                    reloadLeads();
                }}
            />

            <ConfirmDialog
                isOpen={Boolean(archiveTarget)}
                title={archiveTarget?.isArchived ? "Restore Lead" : "Archive Lead"}
                message={`Are you sure you want to ${
                    archiveTarget?.isArchived ? "restore" : "archive"
                } lead ${archiveTarget?.leadNumber} (${archiveTarget?.firstName} ${archiveTarget?.lastName})?`}
                confirmLabel={archiveTarget?.isArchived ? "Restore" : "Archive"}
                confirmTone={archiveTarget?.isArchived ? "primary" : "danger"}
                loading={archiving}
                onConfirm={handleArchiveConfirm}
                onCancel={() => setArchiveTarget(null)}
            />
        </AppLayout>
    );
}
