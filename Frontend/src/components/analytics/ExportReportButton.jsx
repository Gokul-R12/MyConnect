import { useState } from "react";
import { exportReportFile } from "../../services/reportService";
import { useToast } from "../../context/ToastContext";

export default function ExportReportButton({
    reportType,
    format = "csv",
    filters = {},
    label = "Export CSV",
    disabled = false,
}) {
    const { showToast } = useToast();
    const [exporting, setExporting] = useState(false);

    const handleExport = async () => {
        setExporting(true);
        try {
            await exportReportFile(reportType, format, filters);
            showToast(`Exported ${reportType} report (${format.toUpperCase()}).`, "success");
        } catch (err) {
            showToast(err.message || "Failed to export report.", "error");
        } finally {
            setExporting(false);
        }
    };

    return (
        <button
            type="button"
            className="mc-btn mc-btn-secondary"
            disabled={disabled || exporting}
            onClick={handleExport}
        >
            {exporting ? "Exporting..." : label}
        </button>
    );
}
