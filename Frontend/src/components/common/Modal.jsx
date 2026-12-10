import { useEffect } from "react";

export default function Modal({ isOpen, title, subtitle, onClose, children, size = "md" }) {
    useEffect(() => {
        if (!isOpen) {
            return undefined;
        }
        const handleKeyDown = (event) => {
            if (event.key === "Escape") {
                onClose();
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [isOpen, onClose]);

    if (!isOpen) {
        return null;
    }

    return (
        <div className="mc-modal-backdrop" role="presentation" onClick={onClose}>
            <div
                className={`mc-modal mc-modal-${size}`}
                role="dialog"
                aria-modal="true"
                aria-labelledby="mc-modal-title"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="mc-modal-header">
                    <div>
                        <h2 id="mc-modal-title">{title}</h2>
                        {subtitle && <p>{subtitle}</p>}
                    </div>
                    <button
                        type="button"
                        className="mc-modal-close"
                        onClick={onClose}
                        aria-label="Close modal"
                    >
                        ×
                    </button>
                </div>
                <div className="mc-modal-body">{children}</div>
            </div>
        </div>
    );
}
