import { createContext, useCallback, useContext, useState } from "react";

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
    const [toasts, setToasts] = useState([]);

    const dismissToast = useCallback((id) => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
    }, []);

    const showToast = useCallback(
        (message, tone = "success", durationMs = 4000) => {
            const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
            setToasts((prev) => [...prev, { id, message, tone }]);

            if (durationMs > 0) {
                window.setTimeout(() => {
                    dismissToast(id);
                }, durationMs);
            }
        },
        [dismissToast]
    );

    return (
        <ToastContext.Provider value={{ showToast, dismissToast }}>
            {children}
            <div className="mc-toast-container" aria-live="polite" aria-atomic="true">
                {toasts.map((toast) => (
                    <div key={toast.id} className={`mc-toast mc-toast-${toast.tone}`} role="status">
                        <span>{toast.message}</span>
                        <button
                            type="button"
                            className="mc-toast-close"
                            onClick={() => dismissToast(toast.id)}
                            aria-label="Dismiss notification"
                        >
                            ×
                        </button>
                    </div>
                ))}
            </div>
        </ToastContext.Provider>
    );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useToast() {
    const ctx = useContext(ToastContext);
    if (!ctx) {
        throw new Error("useToast must be used within a ToastProvider");
    }
    return ctx;
}
