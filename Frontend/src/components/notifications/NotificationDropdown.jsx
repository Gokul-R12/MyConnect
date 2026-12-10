import { Link } from "react-router-dom";

export default function NotificationDropdown({
    notifications,
    loading,
    onMarkRead,
    onMarkAllRead,
    onItemClick,
    onClose,
}) {
    return (
        <div className="mc-notif-dropdown" role="region" aria-label="Recent notifications">
            <div className="mc-notif-dropdown-header">
                <strong>Notifications</strong>
                <button
                    type="button"
                    className="mc-btn-link"
                    onClick={onMarkAllRead}
                    disabled={loading}
                >
                    Mark all read
                </button>
            </div>

            <div className="mc-notif-dropdown-list">
                {loading ? (
                    <p className="mc-notif-empty">Loading notifications...</p>
                ) : notifications.length === 0 ? (
                    <p className="mc-notif-empty">No notifications yet.</p>
                ) : (
                    notifications.map((notif) => (
                        <div
                            key={notif.id}
                            className={`mc-notif-item ${notif.isRead ? "" : "mc-notif-item-unread"}`}
                        >
                            <button
                                type="button"
                                className="mc-notif-item-body"
                                onClick={() => onItemClick(notif)}
                            >
                                <div className="mc-notif-item-top">
                                    <span className="mc-notif-item-title">{notif.title}</span>
                                    {!notif.isRead && <span className="mc-unread-dot" aria-label="Unread" />}
                                </div>
                                <p className="mc-notif-item-msg">{notif.message}</p>
                                <span className="mc-notif-item-time">
                                    {new Date(notif.createdAt).toLocaleString()}
                                </span>
                            </button>
                            {!notif.isRead && (
                                <button
                                    type="button"
                                    className="mc-btn-link mc-notif-mark-btn"
                                    onClick={() => onMarkRead(notif.id)}
                                >
                                    Read
                                </button>
                            )}
                        </div>
                    ))
                )}
            </div>

            <div className="mc-notif-dropdown-footer">
                <Link to="/notifications" className="mc-btn-link" onClick={onClose}>
                    View all notifications
                </Link>
                <Link to="/notifications/preferences" className="mc-btn-link" onClick={onClose}>
                    Preferences
                </Link>
            </div>
        </div>
    );
}
