import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AppLayout from "../../components/AppLayout";
import ConfirmDialog from "../../components/common/ConfirmDialog";
import Pagination from "../../components/common/Pagination";
import { useToast } from "../../context/ToastContext";
import { getLabelFromList } from "../../services/leadService";
import {
    deleteNotification,
    listNotifications,
    markAllNotificationsRead,
    markNotificationRead,
    NOTIFICATION_TYPE_LIST,
} from "../../services/notificationService";

export default function NotificationsPage() {
    const navigate = useNavigate();
    const { showToast } = useToast();

    const [items, setItems] = useState([]);
    const [unreadCount, setUnreadCount] = useState(0);
    const [pagination, setPagination] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [typeFilter, setTypeFilter] = useState("");
    const [readFilter, setReadFilter] = useState("");
    const [page, setPage] = useState(1);
    const [refreshKey, setRefreshKey] = useState(0);

    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleting, setDeleting] = useState(false);

    useEffect(() => {
        let cancelled = false;

        listNotifications({
            page,
            limit: 15,
            type: typeFilter,
            isRead: readFilter,
        })
            .then((res) => {
                if (!cancelled) {
                    setItems(res?.data || []);
                    setUnreadCount(res?.unreadCount ?? 0);
                    setPagination(res?.pagination || null);
                    setError("");
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err.message || "Failed to load notifications.");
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
    }, [page, typeFilter, readFilter, refreshKey]);

    const reload = () => {
        setLoading(true);
        setRefreshKey((k) => k + 1);
    };

    const handleMarkRead = async (notif) => {
        try {
            await markNotificationRead(notif.id);
            reload();
        } catch (err) {
            showToast(err.message || "Failed to mark read.", "error");
        }
    };

    const handleMarkAll = async () => {
        try {
            await markAllNotificationsRead();
            showToast("All notifications marked as read.");
            reload();
        } catch (err) {
            showToast(err.message || "Failed to mark all read.", "error");
        }
    };

    const handleOpenTarget = async (notif) => {
        if (!notif.isRead) {
            await markNotificationRead(notif.id).catch(() => {});
        }
        if (notif.actionUrl) {
            navigate(notif.actionUrl);
        }
    };

    const handleDeleteConfirm = async () => {
        if (!deleteTarget) return;
        setDeleting(true);
        try {
            await deleteNotification(deleteTarget.id);
            showToast("Notification deleted.");
            setDeleteTarget(null);
            reload();
        } catch (err) {
            showToast(err.message || "Failed to delete notification.", "error");
            setDeleteTarget(null);
        } finally {
            setDeleting(false);
        }
    };

    return (
        <AppLayout>
            <div className="mc-page-header">
                <div>
                    <span className="mc-pill">Notifications</span>
                    <h1>Notification Center ({unreadCount} Unread)</h1>
                    <p>Review lead assignments, task reminders, overdue alerts, and callback updates.</p>
                </div>
                <div className="mc-quick-actions">
                    <Link to="/notifications/preferences" className="mc-btn-secondary mc-link-btn">
                        Notification Preferences
                    </Link>
                    <button
                        type="button"
                        className="mc-btn-primary mc-btn-inline"
                        onClick={handleMarkAll}
                        disabled={unreadCount === 0}
                    >
                        Mark All as Read
                    </button>
                </div>
            </div>

            <section className="mc-panel">
                <div className="mc-toolbar">
                    <select
                        className="mc-select"
                        value={typeFilter}
                        onChange={(e) => {
                            setLoading(true);
                            setTypeFilter(e.target.value);
                            setPage(1);
                        }}
                        aria-label="Filter by notification type"
                    >
                        <option value="">All Types</option>
                        {NOTIFICATION_TYPE_LIST.map((t) => (
                            <option key={t.value} value={t.value}>
                                {t.label}
                            </option>
                        ))}
                    </select>
                    <select
                        className="mc-select"
                        value={readFilter}
                        onChange={(e) => {
                            setLoading(true);
                            setReadFilter(e.target.value);
                            setPage(1);
                        }}
                        aria-label="Filter by read status"
                    >
                        <option value="">All (Read &amp; Unread)</option>
                        <option value="false">Unread Only</option>
                        <option value="true">Read Only</option>
                    </select>
                </div>

                {error && (
                    <div className="mc-alert mc-alert-error" role="alert">
                        {error}
                    </div>
                )}

                {loading ? (
                    <div className="mc-table-state">
                        <div className="mc-spinner" aria-hidden="true" />
                        <p>Loading notifications...</p>
                    </div>
                ) : items.length === 0 ? (
                    <div className="mc-table-empty">No notifications match your filters.</div>
                ) : (
                    <ul className="mc-timeline">
                        {items.map((notif) => (
                            <li
                                key={notif.id}
                                className={`mc-timeline-item ${notif.isRead ? "" : "mc-notif-card-unread"}`}
                            >
                                <div className="mc-notif-card-row">
                                    <div className="mc-timeline-head">
                                        {!notif.isRead && <span className="mc-unread-dot" />}
                                        <span className="mc-code-chip">
                                            {getLabelFromList(NOTIFICATION_TYPE_LIST, notif.type)}
                                        </span>
                                        <strong>{notif.title}</strong>
                                    </div>
                                    <div className="mc-row-actions">
                                        {notif.actionUrl && (
                                            <button
                                                type="button"
                                                className="mc-btn-link"
                                                onClick={() => handleOpenTarget(notif)}
                                            >
                                                Open
                                            </button>
                                        )}
                                        {!notif.isRead && (
                                            <button
                                                type="button"
                                                className="mc-btn-link"
                                                onClick={() => handleMarkRead(notif)}
                                            >
                                                Mark Read
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            className="mc-btn-link mc-btn-link-danger"
                                            onClick={() => setDeleteTarget(notif)}
                                        >
                                            Delete
                                        </button>
                                    </div>
                                </div>
                                <p className="mc-timeline-desc">{notif.message}</p>
                                <span className="mc-timeline-meta">
                                    {new Date(notif.createdAt).toLocaleString()}
                                    {notif.readAt ? ` · Read ${new Date(notif.readAt).toLocaleString()}` : ""}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}

                <Pagination
                    pagination={pagination}
                    onPageChange={(nextPage) => {
                        setLoading(true);
                        setPage(nextPage);
                    }}
                />
            </section>

            <ConfirmDialog
                isOpen={Boolean(deleteTarget)}
                title="Delete Notification"
                message={`Delete "${deleteTarget?.title}" from your notification center?`}
                confirmLabel="Delete"
                confirmTone="danger"
                loading={deleting}
                onConfirm={handleDeleteConfirm}
                onCancel={() => setDeleteTarget(null)}
            />
        </AppLayout>
    );
}
