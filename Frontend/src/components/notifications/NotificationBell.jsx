import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useToast } from "../../context/ToastContext";
import {
    getUnreadNotificationCount,
    listNotifications,
    markAllNotificationsRead,
    markNotificationRead,
} from "../../services/notificationService";
import { IconBell } from "../common/Icons";
import NotificationDropdown from "./NotificationDropdown";

const POLL_INTERVAL_MS = 30000;

export default function NotificationBell() {
    const navigate = useNavigate();
    const { showToast } = useToast();
    const wrapperRef = useRef(null);

    const [open, setOpen] = useState(false);
    const [unreadCount, setUnreadCount] = useState(0);
    const [notifications, setNotifications] = useState([]);
    const [loadingList, setLoadingList] = useState(false);

    // Initial unread count + polling interval
    useEffect(() => {
        let cancelled = false;

        const fetchCount = () => {
            getUnreadNotificationCount()
                .then((count) => {
                    if (!cancelled) setUnreadCount(count);
                })
                .catch(() => {});
        };

        fetchCount();
        const timer = window.setInterval(fetchCount, POLL_INTERVAL_MS);

        return () => {
            cancelled = true;
            window.clearInterval(timer);
        };
    }, []);

    // Load latest notifications when dropdown opens
    useEffect(() => {
        if (!open) {
            return undefined;
        }
        let cancelled = false;

        listNotifications({ page: 1, limit: 8 })
            .then((res) => {
                if (!cancelled) {
                    setNotifications(res?.data || []);
                    if (typeof res?.unreadCount === "number") {
                        setUnreadCount(res.unreadCount);
                    }
                }
            })
            .catch(() => {})
            .finally(() => {
                if (!cancelled) setLoadingList(false);
            });

        return () => {
            cancelled = true;
        };
    }, [open]);

    // Close on outside click
    useEffect(() => {
        if (!open) return undefined;
        const handleOutside = (event) => {
            if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
                setOpen(false);
            }
        };
        document.addEventListener("mousedown", handleOutside);
        return () => document.removeEventListener("mousedown", handleOutside);
    }, [open]);

    const handleToggle = () => {
        setOpen((prev) => {
            const next = !prev;
            if (next) {
                setLoadingList(true);
            }
            return next;
        });
    };

    const handleMarkRead = async (id) => {
        try {
            await markNotificationRead(id);
            setNotifications((prev) =>
                prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
            );
            setUnreadCount((c) => Math.max(0, c - 1));
        } catch (err) {
            showToast(err.message || "Failed to mark notification read.", "error");
        }
    };

    const handleMarkAllRead = async () => {
        try {
            await markAllNotificationsRead();
            setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
            setUnreadCount(0);
        } catch (err) {
            showToast(err.message || "Failed to mark all read.", "error");
        }
    };

    const handleItemClick = async (notif) => {
        if (!notif.isRead) {
            await handleMarkRead(notif.id);
        }
        setOpen(false);
        if (notif.actionUrl) {
            navigate(notif.actionUrl);
        } else {
            navigate("/notifications");
        }
    };

    return (
        <div className="mc-notif-bell-wrapper" ref={wrapperRef}>
            <button
                type="button"
                className="mc-notif-bell-btn"
                onClick={handleToggle}
                aria-label={`Notifications (${unreadCount} unread)`}
                aria-expanded={open}
            >
                <IconBell size={17} />
                {unreadCount > 0 && (
                    <span className="mc-notif-count-badge">
                        {unreadCount > 99 ? "99+" : unreadCount}
                    </span>
                )}
            </button>

            {open && (
                <NotificationDropdown
                    notifications={notifications}
                    loading={loadingList}
                    onMarkRead={handleMarkRead}
                    onMarkAllRead={handleMarkAllRead}
                    onItemClick={handleItemClick}
                    onClose={() => setOpen(false)}
                />
            )}
        </div>
    );
}
