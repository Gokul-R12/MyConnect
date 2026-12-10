import DataTable from "../common/DataTable";
import Pagination from "../common/Pagination";

export default function AnalyticsDataTable({
    title,
    subtitle,
    columns,
    rows,
    loading,
    error,
    emptyMessage = "No analytics records found for this scope.",
    rowKey = "id",
    pagination = null,
    onPageChange = null,
    headerAction = null,
}) {
    return (
        <section className="mc-card">
            {(title || headerAction) ? (
                <div className="mc-card-header mc-analytics-table-header">
                    <div>
                        {title ? <h3 className="mc-card-title">{title}</h3> : null}
                        {subtitle ? <p className="mc-chart-subtitle">{subtitle}</p> : null}
                    </div>
                    {headerAction}
                </div>
            ) : null}

            <DataTable
                columns={columns}
                rows={rows}
                loading={loading}
                error={error}
                emptyMessage={emptyMessage}
                rowKey={rowKey}
            />

            {pagination && onPageChange ? (
                <Pagination
                    page={pagination.page}
                    totalPages={pagination.totalPages}
                    total={pagination.total}
                    limit={pagination.limit}
                    onPageChange={onPageChange}
                />
            ) : null}
        </section>
    );
}
