import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AppLayout from "../../components/AppLayout";
import { useToast } from "../../context/ToastContext";
import {
    getNotificationPreferences,
    updateNotificationPreferences,
} from "../../services/notificationService";

const PREFERENCE_OPTIONS = [
    {
        key: "inAppEnabled",
        label: "In-App Notifications",
        description: "Show real-time alerts in the MY CONNECT notification bell and inbox.",
    },
    {
        key: "emailEnabled",
        label: "Email Notifications",
        description: "Queue notification emails when an SMTP provider is configured.",
    },
    {
        key: "taskRemindersEnabled",
        label: "Task Reminders",
        description: "Receive alerts when tasks are approaching due time or become overdue.",
    },
    {
        key: "callbackRemindersEnabled",
        label: "Callback Reminders",
        description: "Receive alerts for upcoming and overdue scheduled call callbacks.",
    },
    {
        key: "leadAssignmentEnabled",
        label: "Lead Assignment Notifications",
        description: "Receive alerts when leads are assigned or reassigned to you.",
    },
    {
        key: "dailySummaryEnabled",
        label: "Daily Summary",
        description: "Opt into daily digest summaries when digest delivery is enabled.",
    },
];

export default function NotificationPreferencesPage() {
    const { showToast } = useToast();

    const [prefs, setPrefs] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        let cancelled = false;

        getNotificationPreferences()
            .then((data) => {
                if (!cancelled) {
                    setPrefs(data);
                    setError("");
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err.message || "Failed to load notification preferences.");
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
    }, []);

    const handleToggle = (key) => {
        setPrefs((prev) => (prev ? { ...prev, [key]: !prev[key] } : prev));
    };

    const handleSave = async (event) => {
        event.preventDefault();
        if (!prefs) return;
        setSaving(true);
        setError("");
        try {
            const updated = await updateNotificationPreferences({
                inAppEnabled: prefs.inAppEnabled,
                emailEnabled: prefs.emailEnabled,
                taskRemindersEnabled: prefs.taskRemindersEnabled,
                callbackRemindersEnabled: prefs.callbackRemindersEnabled,
                leadAssignmentEnabled: prefs.leadAssignmentEnabled,
                dailySummaryEnabled: prefs.dailySummaryEnabled,
            });
            setPrefs(updated);
            showToast("Notification preferences saved.");
        } catch (err) {
            setError(err.message || "Failed to save preferences.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <AppLayout>
            <div className="mc-page-header">
                <div>
                    <Link to="/notifications" className="mc-back-link">
                        ← Back to Notification Center
                    </Link>
                    <h1>Notification Preferences</h1>
                    <p>Configure which reminder and assignment notifications you receive.</p>
                </div>
            </div>

            <section className="mc-panel">
                {error && (
                    <div className="mc-alert mc-alert-error" role="alert">
                        {error}
                    </div>
                )}

                {loading || !prefs ? (
                    <div className="mc-table-state">
                        <div className="mc-spinner" aria-hidden="true" />
                        <p>Loading preferences...</p>
                    </div>
                ) : (
                    <form className="mc-form" onSubmit={handleSave}>
                        <div className="mc-pref-list">
                            {PREFERENCE_OPTIONS.map((opt) => (
                                <label key={opt.key} className="mc-pref-row">
                                    <div>
                                        <strong>{opt.label}</strong>
                                        <p className="mc-text-muted">{opt.description}</p>
                                    </div>
                                    <input
                                        type="checkbox"
                                        checked={Boolean(prefs[opt.key])}
                                        onChange={() => handleToggle(opt.key)}
                                        disabled={saving}
                                    />
                                </label>
                            ))}
                        </div>

                        <div className="mc-modal-actions">
                            <button
                                type="submit"
                                className="mc-btn-primary mc-btn-inline"
                                disabled={saving}
                            >
                                {saving ? "Saving..." : "Save Preferences"}
                            </button>
                        </div>
                    </form>
                )}
            </section>
        </AppLayout>
    );
}
