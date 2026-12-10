import Modal from "./Modal";

export default function ConfirmDialog({
    isOpen,
    title,
    message,
    confirmLabel = "Confirm",
    confirmTone = "primary",
    loading = false,
    onConfirm,
    onCancel,
}) {
    return (
        <Modal isOpen={isOpen} title={title} onClose={onCancel} size="sm">
            <p className="mc-confirm-message">{message}</p>
            <div className="mc-modal-actions">
                <button
                    type="button"
                    className="mc-btn-secondary"
                    onClick={onCancel}
                    disabled={loading}
                >
                    Cancel
                </button>
                <button
                    type="button"
                    className={confirmTone === "danger" ? "mc-btn-danger" : "mc-btn-primary mc-btn-inline"}
                    onClick={onConfirm}
                    disabled={loading}
                >
                    {loading ? "Processing..." : confirmLabel}
                </button>
            </div>
        </Modal>
    );
}
