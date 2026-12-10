import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AppLayout from "../../components/AppLayout";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { ROLES } from "../../services/authService";
import { listBranches } from "../../services/branchService";
import { downloadSampleLeadCsv, importLeadsCsv } from "../../services/leadService";

export default function ImportLeadsPage() {
    const { user } = useAuth();
    const { showToast } = useToast();
    const isSuperAdmin = user?.role === ROLES.SUPER_ADMIN;

    const [branches, setBranches] = useState([]);
    const [branchId, setBranchId] = useState(user?.branchId ? String(user.branchId) : "");
    const [selectedFile, setSelectedFile] = useState(null);
    const [importing, setImporting] = useState(false);
    const [error, setError] = useState("");
    const [result, setResult] = useState(null);

    useEffect(() => {
        if (!isSuperAdmin) {
            return;
        }
        listBranches({ page: 1, limit: 100, isActive: true })
            .then((res) => setBranches(res?.data || []))
            .catch(() => {});
    }, [isSuperAdmin]);

    const handleImport = async (event) => {
        event.preventDefault();
        setError("");
        setResult(null);

        if (!selectedFile) {
            setError("Please select a .csv file to import.");
            return;
        }

        if (isSuperAdmin && !branchId) {
            setError("Please select a target branch for the imported leads.");
            return;
        }

        setImporting(true);
        try {
            const response = await importLeadsCsv({
                file: selectedFile,
                branchId: isSuperAdmin ? branchId : undefined,
            });
            setResult(response?.data || null);
            showToast(response?.message || "CSV import completed.");
        } catch (err) {
            setError(err.message || "CSV import failed.");
        } finally {
            setImporting(false);
        }
    };

    return (
        <AppLayout>
            <div className="mc-page-header">
                <div>
                    <span className="mc-pill">CRM · Bulk Ingestion</span>
                    <h1>Import Leads via CSV</h1>
                    <p>
                        Upload a CSV file with required columns (<code>firstName</code>,{" "}
                        <code>lastName</code>, <code>phone</code>). Duplicates and invalid rows are
                        reported line by line.
                    </p>
                </div>
                <div className="mc-quick-actions">
                    <button
                        type="button"
                        className="mc-btn-secondary"
                        onClick={downloadSampleLeadCsv}
                    >
                        Download Sample CSV Template
                    </button>
                    <Link to="/crm/leads" className="mc-btn-secondary mc-link-btn">
                        View All Leads
                    </Link>
                </div>
            </div>

            <section className="mc-grid-two">
                <div className="mc-panel">
                    <h2>Upload CSV File</h2>
                    {error && (
                        <div className="mc-alert mc-alert-error" role="alert">
                            {error}
                        </div>
                    )}

                    <form className="mc-form" onSubmit={handleImport}>
                        {isSuperAdmin ? (
                            <div className="mc-field">
                                <label htmlFor="import-branch">Target Branch *</label>
                                <select
                                    id="import-branch"
                                    value={branchId}
                                    onChange={(e) => setBranchId(e.target.value)}
                                    required
                                    disabled={importing}
                                >
                                    <option value="">Select active branch</option>
                                    {branches.map((branch) => (
                                        <option key={branch.id} value={branch.id}>
                                            {branch.name} ({branch.code})
                                        </option>
                                    ))}
                                </select>
                            </div>
                        ) : (
                            <div className="mc-field">
                                <label>Target Branch</label>
                                <input
                                    value={`Assigned Branch #${user?.branchId || "—"}`}
                                    disabled
                                />
                            </div>
                        )}

                        <div className="mc-field">
                            <label htmlFor="import-csv-file">CSV File (.csv, max 500 rows / 2MB) *</label>
                            <input
                                id="import-csv-file"
                                type="file"
                                accept=".csv,text/csv"
                                onChange={(e) => {
                                    setSelectedFile(e.target.files?.[0] || null);
                                    setError("");
                                }}
                                disabled={importing}
                                required
                            />
                        </div>

                        <div className="mc-modal-actions">
                            <button
                                type="submit"
                                className="mc-btn-primary mc-btn-inline"
                                disabled={importing || !selectedFile}
                            >
                                {importing ? "Importing..." : "Start CSV Import"}
                            </button>
                        </div>
                    </form>
                </div>

                <div className="mc-panel">
                    <h2>CSV Format &amp; Validation Rules</h2>
                    <ul className="mc-module-list">
                        <li>
                            <span>Required columns</span>
                            <span className="mc-code-chip">firstName, lastName, phone</span>
                        </li>
                        <li>
                            <span>Optional columns</span>
                            <span className="mc-text-muted">
                                email, alternatePhone, companyName, city, state, pincode, source,
                                status, priority, estimatedValue, description, assignedToEmail
                            </span>
                        </li>
                        <li>
                            <span>Duplicate protection</span>
                            <span className="mc-text-muted">
                                Rejects matching phone or email already present in the organization
                            </span>
                        </li>
                        <li>
                            <span>Assignee permissions</span>
                            <span className="mc-text-muted">
                                assignedToEmail must be an active employee in the target branch
                            </span>
                        </li>
                    </ul>
                </div>
            </section>

            {result && (
                <section className="mc-panel">
                    <h2>Import Summary</h2>
                    <div className="mc-stats-grid mc-import-summary-grid">
                        <article className="mc-stat-card">
                            <span className="mc-stat-label">Total Rows</span>
                            <strong className="mc-stat-value">{result.totalRows}</strong>
                        </article>
                        <article className="mc-stat-card">
                            <span className="mc-stat-label">Imported</span>
                            <strong className="mc-stat-value mc-stat-positive">
                                {result.successCount}
                            </strong>
                        </article>
                        <article className="mc-stat-card">
                            <span className="mc-stat-label">Failed</span>
                            <strong className="mc-stat-value">{result.failedCount}</strong>
                        </article>
                    </div>

                    {Array.isArray(result.errors) && result.errors.length > 0 && (
                        <div className="mc-sublist">
                            <h3>Row-Level Errors</h3>
                            <div className="mc-table-wrapper">
                                <table className="mc-table">
                                    <thead>
                                        <tr>
                                            <th>CSV Row</th>
                                            <th>Reason</th>
                                            <th>Row Preview</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {result.errors.map((item) => (
                                            <tr key={`${item.row}-${item.message}`}>
                                                <td>Row {item.row}</td>
                                                <td className="mc-text-danger">{item.message}</td>
                                                <td className="mc-text-muted">
                                                    {item.data?.firstName || ""} {item.data?.lastName || ""} ·{" "}
                                                    {item.data?.phone || "—"}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </section>
            )}
        </AppLayout>
    );
}
