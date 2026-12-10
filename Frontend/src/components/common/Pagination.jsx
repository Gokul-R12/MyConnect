export default function Pagination({ pagination, onPageChange }) {
    if (!pagination || pagination.total === 0) {
        return null;
    }

    const { page, totalPages, total, limit, hasPrevPage, hasNextPage } = pagination;
    const start = (page - 1) * limit + 1;
    const end = Math.min(page * limit, total);

    return (
        <div className="mc-pagination">
            <span className="mc-pagination-summary">
                Showing {start}–{end} of {total}
            </span>
            <div className="mc-pagination-controls">
                <button
                    type="button"
                    className="mc-btn-secondary mc-btn-sm"
                    onClick={() => onPageChange(page - 1)}
                    disabled={!hasPrevPage}
                >
                    Previous
                </button>
                <span className="mc-pagination-page">
                    Page {page} of {totalPages}
                </span>
                <button
                    type="button"
                    className="mc-btn-secondary mc-btn-sm"
                    onClick={() => onPageChange(page + 1)}
                    disabled={!hasNextPage}
                >
                    Next
                </button>
            </div>
        </div>
    );
}
