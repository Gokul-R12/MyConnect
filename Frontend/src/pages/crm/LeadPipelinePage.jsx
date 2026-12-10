import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AppLayout from "../../components/AppLayout";
import { LeadPriorityBadge } from "../../components/crm/LeadBadges";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { ROLES } from "../../services/authService";
import {
    LEAD_STATUS_LIST,
    listLeads,
    updateLeadStatus,
} from "../../services/leadService";

export default function LeadPipelinePage() {
    const { user } = useAuth();
    const { showToast } = useToast();
    const isEmployee = user?.role === ROLES.EMPLOYEE;

    const [leads, setLeads] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [search, setSearch] = useState("");
    const [draggingLeadId, setDraggingLeadId] = useState(null);
    const [dragOverColumn, setDragOverColumn] = useState(null);
    const [movingLeadId, setMovingLeadId] = useState(null);
    const [refreshKey, setRefreshKey] = useState(0);

    useEffect(() => {
        let cancelled = false;

        listLeads({
            page: 1,
            limit: 100,
            isArchived: false,
            search: search.trim(),
            sortBy: "updatedAt",
            sortOrder: "desc",
        })
            .then((res) => {
                if (!cancelled) {
                    setLeads(res?.data || []);
                    setError("");
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err.message || "Failed to load pipeline leads.");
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
    }, [search, refreshKey]);

    const moveLeadToStage = async (leadId, targetStatus) => {
        const currentLead = leads.find((item) => item.id === leadId);
        if (!currentLead || currentLead.status === targetStatus) {
            return;
        }

        const previousStatus = currentLead.status;
        setMovingLeadId(leadId);
        setLeads((prev) =>
            prev.map((item) => (item.id === leadId ? { ...item, status: targetStatus } : item))
        );

        try {
            const res = await updateLeadStatus(leadId, targetStatus);
            const updated = res?.data;
            if (updated) {
                setLeads((prev) => prev.map((item) => (item.id === leadId ? updated : item)));
            }
            showToast(`Moved ${currentLead.leadNumber} to ${targetStatus}.`);
        } catch (err) {
            setLeads((prev) =>
                prev.map((item) => (item.id === leadId ? { ...item, status: previousStatus } : item))
            );
            showToast(err.message || "Failed to update lead stage.", "error");
        } finally {
            setMovingLeadId(null);
        }
    };

    const handleDragStart = (event, leadId) => {
        setDraggingLeadId(leadId);
        event.dataTransfer.setData("text/plain", String(leadId));
        event.dataTransfer.effectAllowed = "move";
    };

    const handleDrop = (event, targetStatus) => {
        event.preventDefault();
        setDragOverColumn(null);
        const rawId = event.dataTransfer.getData("text/plain");
        const parsedId = Number(rawId || draggingLeadId);
        setDraggingLeadId(null);
        if (Number.isInteger(parsedId) && parsedId > 0) {
            moveLeadToStage(parsedId, targetStatus);
        }
    };

    return (
        <AppLayout>
            <div className="mc-page-header">
                <div>
                    <span className="mc-pill">CRM · Pipeline</span>
                    <h1>Lead Pipeline</h1>
                    <p>
                        Drag leads between stages or use the stage selector to persist status updates
                        and activity logs.
                    </p>
                </div>
                <div className="mc-quick-actions">
                    <input
                        type="search"
                        className="mc-search-input mc-pipeline-search"
                        placeholder="Filter pipeline leads..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                    <button
                        type="button"
                        className="mc-btn-secondary"
                        onClick={() => {
                            setLoading(true);
                            setRefreshKey((k) => k + 1);
                        }}
                    >
                        Refresh
                    </button>
                    <Link to="/crm/leads" className="mc-btn-secondary mc-link-btn">
                        {isEmployee ? "My Leads" : "Table View"}
                    </Link>
                </div>
            </div>

            {error && (
                <div className="mc-alert mc-alert-error" role="alert">
                    {error}
                </div>
            )}

            {loading ? (
                <div className="mc-table-state">
                    <div className="mc-spinner" aria-hidden="true" />
                    <p>Loading pipeline...</p>
                </div>
            ) : (
                <div className="mc-kanban-board">
                    {LEAD_STATUS_LIST.map((col) => {
                        const columnLeads = leads.filter((l) => l.status === col.value);
                        const isOver = dragOverColumn === col.value;

                        return (
                            <section
                                key={col.value}
                                className={`mc-kanban-col ${isOver ? "mc-kanban-col-over" : ""}`}
                                onDragOver={(e) => {
                                    e.preventDefault();
                                    if (dragOverColumn !== col.value) {
                                        setDragOverColumn(col.value);
                                    }
                                }}
                                onDragLeave={() => {
                                    if (dragOverColumn === col.value) {
                                        setDragOverColumn(null);
                                    }
                                }}
                                onDrop={(e) => handleDrop(e, col.value)}
                                aria-label={`${col.label} stage`}
                            >
                                <header className="mc-kanban-col-header">
                                    <h2>{col.label}</h2>
                                    <span className="mc-code-chip">{columnLeads.length}</span>
                                </header>

                                <div className="mc-kanban-cards">
                                    {columnLeads.length === 0 ? (
                                        <p className="mc-kanban-empty">No leads in {col.label}</p>
                                    ) : (
                                        columnLeads.map((lead) => (
                                            <article
                                                key={lead.id}
                                                className={`mc-kanban-card ${
                                                    movingLeadId === lead.id ? "mc-kanban-card-busy" : ""
                                                }`}
                                                draggable={movingLeadId !== lead.id}
                                                onDragStart={(e) => handleDragStart(e, lead.id)}
                                                onDragEnd={() => {
                                                    setDraggingLeadId(null);
                                                    setDragOverColumn(null);
                                                }}
                                            >
                                                <div className="mc-kanban-card-top">
                                                    <span className="mc-code-chip">{lead.leadNumber}</span>
                                                    <LeadPriorityBadge priority={lead.priority} />
                                                </div>

                                                <Link to={`/crm/leads/${lead.id}`} className="mc-lead-link">
                                                    {lead.firstName} {lead.lastName}
                                                </Link>

                                                <p className="mc-text-muted">{lead.phone}</p>
                                                {lead.companyName && (
                                                    <p className="mc-text-muted">{lead.companyName}</p>
                                                )}

                                                <div className="mc-kanban-card-meta">
                                                    <span>{lead.assignedTo?.name || "Unassigned"}</span>
                                                    {lead.estimatedValue !== null &&
                                                        lead.estimatedValue !== undefined && (
                                                            <strong>
                                                                ₹{Number(lead.estimatedValue).toLocaleString()}
                                                            </strong>
                                                        )}
                                                </div>

                                                <select
                                                    className="mc-mini-select mc-kanban-move-select"
                                                    value={lead.status}
                                                    disabled={movingLeadId === lead.id}
                                                    onChange={(e) =>
                                                        moveLeadToStage(lead.id, e.target.value)
                                                    }
                                                    aria-label={`Move ${lead.leadNumber} to stage`}
                                                >
                                                    {LEAD_STATUS_LIST.map((stage) => (
                                                        <option key={stage.value} value={stage.value}>
                                                            Stage: {stage.label}
                                                        </option>
                                                    ))}
                                                </select>
                                            </article>
                                        ))
                                    )}
                                </div>
                            </section>
                        );
                    })}
                </div>
            )}
        </AppLayout>
    );
}
