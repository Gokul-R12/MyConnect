export default function DataTable({
    columns,
    rows,
    loading,
    error,
    emptyMessage = "No records found.",
    rowKey = "id",
}) {
    if (error) {
        return (
            <div className="mc-alert mc-alert-error" role="alert">
                {error}
            </div>
        );
    }

    if (loading) {
        return (
            <div className="mc-table-state" role="status" aria-live="polite">
                <div className="mc-spinner" aria-hidden="true" />
                <p>Loading records...</p>
            </div>
        );
    }

    if (!rows || rows.length === 0) {
        return <div className="mc-table-empty">{emptyMessage}</div>;
    }

    return (
        <div className="mc-table-wrapper">
            <table className="mc-table">
                <thead>
                    <tr>
                        {columns.map((col) => (
                            <th key={col.key} style={col.align ? { textAlign: col.align } : undefined}>
                                {col.header}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row) => (
                        <tr key={row[rowKey]}>
                            {columns.map((col) => (
                                <td key={col.key} style={col.align ? { textAlign: col.align } : undefined}>
                                    {col.render ? col.render(row) : row[col.key] ?? "—"}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
