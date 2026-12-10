import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AppLayout from "../../components/AppLayout";
import CallDetailsModal from "../../components/calling/CallDetailsModal";
import CallDuration from "../../components/calling/CallDuration";
import CallOutcomeBadge from "../../components/calling/CallOutcomeBadge";
import CallStatusBadge from "../../components/calling/CallStatusBadge";
import LogCallModal from "../../components/calling/LogCallModal";
import DataTable from "../../components/common/DataTable";
import Pagination from "../../components/common/Pagination";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { ROLES } from "../../services/authService";
import { listBranches } from "../../services/branchService";
import {
    CALL_DIRECTION_LIST,
    CALL_OUTCOME_LIST,
    CALL_SOURCE_LIST,
    CALL_STATUS_LIST,
    exportCallsCsv,
    listCalls,
} from "../../services/callService";
import { listEmployees } from "../../services/employeeService";
import { getTelephonyConfig, initiateProviderDial } from "../../services/telephonyService";
import Modal from "../../components/common/Modal";

export default function CallsPage() {
    const { user } = useAuth();
    const { showToast } = useToast();

    const isSuperAdmin = user?.role === ROLES.SUPER_ADMIN;
    const isEmployee = user?.role === ROLES.EMPLOYEE;

    const [calls, setCalls] = useState([]);
    const [pagination, setPagination] = useState(null);
    const [branches, setBranches] = useState([]);
    const [employees, setEmployees] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [exporting, setExporting] = useState(false);

    const [search, setSearch] = useState("");
    const [directionFilter, setDirectionFilter] = useState("");
    const [statusFilter, setStatusFilter] = useState("");
    const [outcomeFilter, setOutcomeFilter] = useState("");
    const [sourceFilter, setSourceFilter] = useState("");
    const [branchFilter, setBranchFilter] = useState("");
    const [employeeFilter, setEmployeeFilter] = useState("");
    const [dateFrom, setDateFrom] = useState("");
    const [dateTo, setDateTo] = useState("");
    const [sortBy, setSortBy] = useState("startedAt");
    const [sortOrder, setSortOrder] = useState("desc");
    const [page, setPage] = useState(1);
    const [refreshKey, setRefreshKey] = useState(0);

    const [logModalOpen, setLogModalOpen] = useState(false);
    const [dialModalOpen, setDialModalOpen] = useState(false);
    const [telephonyInfo, setTelephonyInfo] = useState(null);
    const [dialPhone, setDialPhone] = useState("");
    const [dialSlot, setDialSlot] = useState("primary");
    const [dialing, setDialing] = useState(false);
    const [dialError, setDialError] = useState("");
    const [previewCall, setPreviewCall] = useState(null);

    const activeFilters = {
        search: search.trim(),
        direction: directionFilter,
        status: statusFilter,
        outcome: outcomeFilter,
        source: sourceFilter,
        branchId: isSuperAdmin ? branchFilter : "",
        employeeId: !isEmployee ? employeeFilter : "",
        dateFrom,
        dateTo,
    };

    useEffect(() => {
        let cancelled = false;

        listCalls({
            page,
            limit: 10,
            search: search.trim(),
            direction: directionFilter,
            status: statusFilter,
            outcome: outcomeFilter,
            source: sourceFilter,
            branchId: isSuperAdmin ? branchFilter : "",
            employeeId: !isEmployee ? employeeFilter : "",
            dateFrom,
            dateTo,
            sortBy,
            sortOrder,
        })
            .then((res) => {
                if (!cancelled) {
                    setCalls(res?.data || []);
                    setPagination(res?.pagination || null);
                    setError("");
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err.message || "Failed to load call logs.");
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
        directionFilter,
        statusFilter,
        outcomeFilter,
        sourceFilter,
        branchFilter,
        employeeFilter,
        dateFrom,
        dateTo,
        sortBy,
        sortOrder,
        isSuperAdmin,
        isEmployee,
        refreshKey,
    ]);

    useEffect(() => {
        if (isSuperAdmin) {
            listBranches({ page: 1, limit: 100 })
                .then((res) => setBranches(res?.data || []))
                .catch(() => {});
        }
        if (!isEmployee) {
            listEmployees({ page: 1, limit: 100 })
                .then((res) => setEmployees(res?.data || []))
                .catch(() => {});
        }
    }, [isSuperAdmin, isEmployee]);

    const handleReset = () => {
        setLoading(true);
        setSearch("");
        setDirectionFilter("");
        setStatusFilter("");
        setOutcomeFilter("");
        setSourceFilter("");
        setBranchFilter("");
        setEmployeeFilter("");
        setDateFrom("");
        setDateTo("");
        setSortBy("startedAt");
        setSortOrder("desc");
        setPage(1);
    };

    const openDialModal = async () => {
        setDialError("");
        setDialModalOpen(true);
        try {
            const res = await getTelephonyConfig();
            setTelephonyInfo(res?.data || null);
        } catch (err) {
            setDialError(err.message || "Unable to load telephony status.");
        }
    };

    const handleDialSubmit = async (e) => {
        e.preventDefault();
        setDialError("");
        setDialing(true);
        try {
            const res = await initiateProviderDial({
                phoneNumber: dialPhone.trim(),
                virtualNumberSlot: dialSlot,
            });
            showToast(res?.message || "Outbound provider call initiated.");
            setDialModalOpen(false);
            setDialPhone("");
            setLoading(true);
            setRefreshKey((k) => k + 1);
        } catch (err) {
            setDialError(err.message || "Outbound call failed.");
        } finally {
            setDialing(false);
        }
    };

    const handleExport = async () => {
        setExporting(true);
        try {
            await exportCallsCsv(activeFilters);
            showToast("Call logs CSV exported.");
        } catch (err) {
            showToast(err.message || "Failed to export CSV.", "error");
        } finally {
            setExporting(false);
        }
    };

    const columns = [
        {
            key: "callNumber",
            header: "Call",
            render: (row) => (
                <div className="mc-cell-stack">
                    <Link to={`/calls/${row.id}`} className="mc-lead-link">
                        {row.callNumber}
                    </Link>
                    <span className="mc-code-chip">{row.direction}</span>
                </div>
            ),
        },
        {
            key: "contact",
            header: "Phone & Lead",
            render: (row) => (
                <div className="mc-cell-stack">
                    <strong>{row.phoneNumber}</strong>
                    {row.lead ? (
                        <Link to={`/crm/leads/${row.lead.id}`} className="mc-text-muted">
                            {row.lead.leadNumber} · {row.lead.firstName} {row.lead.lastName}
                        </Link>
                    ) : (
                        <span className="mc-text-muted">Unlinked call</span>
                    )}
                </div>
            ),
        },
        {
            key: "status",
            header: "Status",
            render: (row) => <CallStatusBadge status={row.status} />,
        },
        {
            key: "outcome",
            header: "Outcome",
            render: (row) => <CallOutcomeBadge outcome={row.outcome} />,
        },
        {
            key: "duration",
            header: "Duration",
            render: (row) => <CallDuration seconds={row.durationSeconds} />,
        },
        {
            key: "employee",
            header: "Employee",
            render: (row) => (
                <div className="mc-cell-stack">
                    <span>{row.employee?.name || "—"}</span>
                    <span className="mc-text-muted">{row.branch?.name || "—"}</span>
                </div>
            ),
        },
        {
            key: "startedAt",
            header: "Started At",
            render: (row) => new Date(row.startedAt).toLocaleString(),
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
                        onClick={() => setPreviewCall(row)}
                    >
                        Quick View
                    </button>
                    <Link to={`/calls/${row.id}`} className="mc-btn-link">
                        Details
                    </Link>
                </div>
            ),
        },
    ];

    return (
        <AppLayout>
            <div className="mc-page-header">
                <div>
                    <span className="mc-pill">Calling · History</span>
                    <h1>{isEmployee ? "My Call History" : "Call History"}</h1>
                    <p>Search, filter, audit, and export telecalling records across your permitted scope.</p>
                </div>
                <div className="mc-quick-actions">
                    {isSuperAdmin ? (
                        <Link to="/calls/settings" className="mc-btn-secondary mc-link-btn">
                            Telephony Settings
                        </Link>
                    ) : null}
                    <button
                        type="button"
                        className="mc-btn-secondary"
                        onClick={openDialModal}
                    >
                        Provider Dial
                    </button>
                    <button
                        type="button"
                        className="mc-btn-secondary"
                        onClick={handleExport}
                        disabled={exporting}
                    >
                        {exporting ? "Exporting..." : "Export CSV"}
                    </button>
                    <button
                        type="button"
                        className="mc-btn-primary mc-btn-inline"
                        onClick={() => setLogModalOpen(true)}
                    >
                        + Log Call
                    </button>
                </div>
            </div>

            <section className="mc-panel">
                <div className="mc-toolbar">
                    <input
                        type="search"
                        className="mc-search-input"
                        placeholder="Search call #, phone, lead name, or notes..."
                        value={search}
                        onChange={(e) => {
                            setLoading(true);
                            setSearch(e.target.value);
                            setPage(1);
                        }}
                    />
                    <select
                        className="mc-select"
                        value={directionFilter}
                        onChange={(e) => {
                            setLoading(true);
                            setDirectionFilter(e.target.value);
                            setPage(1);
                        }}
                        aria-label="Filter by direction"
                    >
                        <option value="">All Directions</option>
                        {CALL_DIRECTION_LIST.map((d) => (
                            <option key={d.value} value={d.value}>
                                {d.label}
                            </option>
                        ))}
                    </select>
                    <select
                        className="mc-select"
                        value={statusFilter}
                        onChange={(e) => {
                            setLoading(true);
                            setStatusFilter(e.target.value);
                            setPage(1);
                        }}
                        aria-label="Filter by status"
                    >
                        <option value="">All Statuses</option>
                        {CALL_STATUS_LIST.map((s) => (
                            <option key={s.value} value={s.value}>
                                {s.label}
                            </option>
                        ))}
                    </select>
                    <select
                        className="mc-select"
                        value={outcomeFilter}
                        onChange={(e) => {
                            setLoading(true);
                            setOutcomeFilter(e.target.value);
                            setPage(1);
                        }}
                        aria-label="Filter by outcome"
                    >
                        <option value="">All Outcomes</option>
                        {CALL_OUTCOME_LIST.map((o) => (
                            <option key={o.value} value={o.value}>
                                {o.label}
                            </option>
                        ))}
                    </select>
                    <select
                        className="mc-select"
                        value={sourceFilter}
                        onChange={(e) => {
                            setLoading(true);
                            setSourceFilter(e.target.value);
                            setPage(1);
                        }}
                        aria-label="Filter by source"
                    >
                        <option value="">All Sources</option>
                        {CALL_SOURCE_LIST.map((s) => (
                            <option key={s.value} value={s.value}>
                                {s.label}
                            </option>
                        ))}
                    </select>
                    {isSuperAdmin && (
                        <select
                            className="mc-select"
                            value={branchFilter}
                            onChange={(e) => {
                                setLoading(true);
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
                            value={employeeFilter}
                            onChange={(e) => {
                                setLoading(true);
                                setEmployeeFilter(e.target.value);
                                setPage(1);
                            }}
                            aria-label="Filter by employee"
                        >
                            <option value="">All Employees</option>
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
                            setLoading(true);
                            setDateFrom(e.target.value);
                            setPage(1);
                        }}
                        aria-label="From date"
                    />
                    <input
                        type="date"
                        className="mc-select"
                        value={dateTo}
                        onChange={(e) => {
                            setLoading(true);
                            setDateTo(e.target.value);
                            setPage(1);
                        }}
                        aria-label="To date"
                    />
                    <select
                        className="mc-select"
                        value={`${sortBy}:${sortOrder}`}
                        onChange={(e) => {
                            const [f, o] = e.target.value.split(":");
                            setLoading(true);
                            setSortBy(f);
                            setSortOrder(o);
                            setPage(1);
                        }}
                        aria-label="Sort calls"
                    >
                        <option value="startedAt:desc">Most Recent</option>
                        <option value="startedAt:asc">Oldest First</option>
                        <option value="durationSeconds:desc">Longest Duration</option>
                        <option value="durationSeconds:asc">Shortest Duration</option>
                    </select>
                    <button type="button" className="mc-btn-secondary mc-btn-sm" onClick={handleReset}>
                        Reset
                    </button>
                </div>

                <DataTable
                    columns={columns}
                    rows={calls}
                    loading={loading}
                    error={error}
                    emptyMessage="No call records match your current filters."
                />
                <Pagination
                    pagination={pagination}
                    onPageChange={(nextPage) => {
                        setLoading(true);
                        setPage(nextPage);
                    }}
                />
            </section>

            <LogCallModal
                isOpen={logModalOpen}
                onClose={() => setLogModalOpen(false)}
                onSaved={(created) => {
                    showToast(`Call ${created?.callNumber || ""} logged.`);
                    setLoading(true);
                    setRefreshKey((k) => k + 1);
                }}
            />

            <CallDetailsModal
                isOpen={Boolean(previewCall)}
                call={previewCall}
                onClose={() => setPreviewCall(null)}
            />

            <Modal
                isOpen={dialModalOpen}
                title="Initiate Outbound Provider Call"
                subtitle="Place a live outbound call using an organization central virtual number."
                onClose={() => setDialModalOpen(false)}
            >
                <form className="mc-form" onSubmit={handleDialSubmit}>
                    {dialError ? (
                        <div className="mc-alert mc-alert-error" role="alert">
                            {dialError}
                        </div>
                    ) : null}

                    {telephonyInfo?.config ? (
                        <div className="mc-sublist" style={{ marginBottom: "12px" }}>
                            <p className="mc-text-muted">
                                Provider: <strong>{telephonyInfo.config.provider?.toUpperCase()}</strong>{" "}
                                ({telephonyInfo.providers?.[telephonyInfo.config.provider]?.configured
                                    ? "Credentials Active"
                                    : "Awaiting Provider Server Credentials"})
                            </p>
                        </div>
                    ) : (
                        <div className="mc-alert mc-alert-error" role="status">
                            Telephony virtual numbers are not configured yet. Ask a Super Admin to set them up in Telephony Settings.
                        </div>
                    )}

                    <div className="mc-field">
                        <label htmlFor="dial-virtual-slot">Outgoing Virtual Number</label>
                        <select
                            id="dial-virtual-slot"
                            value={dialSlot}
                            onChange={(e) => setDialSlot(e.target.value)}
                            disabled={dialing}
                        >
                            <option value="primary">
                                Primary: {telephonyInfo?.config?.primaryVirtualNumber || "Not set"}
                            </option>
                            {telephonyInfo?.config?.secondaryVirtualNumber ? (
                                <option value="secondary">
                                    Secondary: {telephonyInfo.config.secondaryVirtualNumber}
                                </option>
                            ) : null}
                        </select>
                    </div>

                    <div className="mc-field">
                        <label htmlFor="dial-phone-input">Destination Phone Number *</label>
                        <input
                            id="dial-phone-input"
                            type="text"
                            required
                            placeholder="+919876543210"
                            value={dialPhone}
                            onChange={(e) => setDialPhone(e.target.value)}
                            disabled={dialing}
                        />
                    </div>

                    <div className="mc-modal-actions">
                        <button
                            type="button"
                            className="mc-btn-secondary"
                            onClick={() => setDialModalOpen(false)}
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            className="mc-btn-primary mc-btn-inline"
                            disabled={dialing || !telephonyInfo?.config}
                        >
                            {dialing ? "Dialing..." : "Start Call"}
                        </button>
                    </div>
                </form>
            </Modal>
        </AppLayout>
    );
}
