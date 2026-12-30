// components/ui/Pagination.jsx
import { ChevronLeft, ChevronRight } from 'lucide-react';

const Pagination = ({ currentPage = 1, totalPages = 1, onPageChange, totalItems, itemsPerPage = 10 }) => {
  const safeItemsPerPage = Math.max(1, Number(itemsPerPage) || 10);
  const safeTotalItems = totalItems !== undefined ? Math.max(0, Number(totalItems) || 0) : null;
  if (safeTotalItems === 0) return null;

  const computedTotalPages = safeTotalItems !== null
    ? Math.max(1, Math.ceil(safeTotalItems / safeItemsPerPage))
    : Math.max(1, Number(totalPages) || 1);
  const safeCurrentPage = Math.min(Math.max(1, Number(currentPage) || 1), computedTotalPages);

  const from = safeTotalItems !== null ? (safeCurrentPage - 1) * safeItemsPerPage + 1 : null;
  const to = safeTotalItems !== null ? Math.min(safeCurrentPage * safeItemsPerPage, safeTotalItems) : null;

  const pages = [];
  for (let i = 1; i <= computedTotalPages; i++) {
    if (i === 1 || i === computedTotalPages || Math.abs(i - safeCurrentPage) <= 1) {
      pages.push(i);
    } else if (pages[pages.length - 1] !== '...') {
      pages.push('...');
    }
  }

  return (
    <div className="pagination" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
      <span style={{ fontSize: 13, color: '#64748b', fontWeight: 500 }}>
        {safeTotalItems !== null ? (
          <>Showing <strong style={{ color: '#334155' }}>{from}–{to}</strong> of <strong style={{ color: '#334155' }}>{safeTotalItems}</strong> records</>
        ) : (
          <>Page <strong style={{ color: '#334155' }}>{safeCurrentPage}</strong> of <strong style={{ color: '#334155' }}>{computedTotalPages}</strong></>
        )}
      </span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <button
          type="button"
          className="page-btn"
          aria-label="Previous page"
          onClick={() => onPageChange?.(safeCurrentPage - 1)}
          disabled={safeCurrentPage <= 1}
        >
          <ChevronLeft size={14} />
        </button>
        {pages.map((p, i) =>
          p === '...' ? (
            <span key={`ellipsis-${i}`} style={{ padding: '0 4px', color: '#64748b', display: 'flex', alignItems: 'center' }}>...</span>
          ) : (
            <button
              key={p}
              type="button"
              aria-current={safeCurrentPage === p ? 'page' : undefined}
              className={`page-btn ${safeCurrentPage === p ? 'active' : ''}`}
              onClick={() => onPageChange?.(p)}
            >
              {p}
            </button>
          )
        )}
        <button
          type="button"
          className="page-btn"
          aria-label="Next page"
          onClick={() => onPageChange?.(safeCurrentPage + 1)}
          disabled={safeCurrentPage >= computedTotalPages}
        >
          <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
};

export default Pagination;
