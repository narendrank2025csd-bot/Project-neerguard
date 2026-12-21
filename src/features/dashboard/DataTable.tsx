import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Card } from '../../components/ui/Card.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { ErrorState } from '../../components/ui/ErrorState.tsx';
import { Skeleton } from '../../components/ui/Skeleton.tsx';
import { cn } from '../../components/ui/cn.ts';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right' | 'center';
  sortable?: boolean;
  sortValue?: (row: T) => string | number;
  render: (row: T) => ReactNode;
  className?: string;
}

export interface DataTableProps<T> {
  caption: string;
  columns: readonly DataTableColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  skeletonRows?: number;
  error?: string | null;
  retryLabel?: string;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  className?: string;
}

type SortState = { key: string; direction: 'asc' | 'desc' } | null;

export function DataTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  loading = false,
  skeletonRows = 4,
  error = null,
  retryLabel,
  onRetry,
  emptyTitle = 'No records found',
  emptyDescription = 'Adjust your filters or return once operational records are available.',
  className,
}: DataTableProps<T>) {
  const [sort, setSort] = useState<SortState>(null);

  const sortedRows = useMemo(() => {
    if (!sort) {
      return rows;
    }
    const column = columns.find((col) => col.key === sort.key);
    if (!column || !column.sortValue) {
      return rows;
    }
    const getter = column.sortValue;
    return [...rows].sort((a, b) => {
      const av = getter(a);
      const bv = getter(b);
      if (av < bv) {
        return sort.direction === 'asc' ? -1 : 1;
      }
      if (av > bv) {
        return sort.direction === 'asc' ? 1 : -1;
      }
      return 0;
    });
  }, [rows, columns, sort]);

  const handleSort = (column: DataTableColumn<T>) => {
    if (!column.sortable || !column.sortValue) {
      return;
    }
    setSort((prev) => {
      if (!prev || prev.key !== column.key) {
        return { key: column.key, direction: 'asc' };
      }
      if (prev.direction === 'asc') {
        return { key: column.key, direction: 'desc' };
      }
      return null;
    });
  };

  if (error) {
    return (
      <ErrorState
        title={caption}
        description={error}
        retryLabel={retryLabel}
        onRetry={onRetry}
        className={className}
      />
    );
  }

  return (
    <Card className={cn('overflow-hidden', className)}>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead className="border-b border-border-subtle bg-surface-subtle text-xs font-semibold text-ink-secondary">
            <tr>
              {columns.map((column) => {
                const isSorted = sort?.key === column.key;
                const alignClass =
                  column.align === 'right'
                    ? 'text-right'
                    : column.align === 'center'
                      ? 'text-center'
                      : 'text-left';

                return (
                  <th
                    key={column.key}
                    scope="col"
                    aria-sort={
                      column.sortable
                        ? isSorted
                          ? sort.direction === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : 'none'
                        : undefined
                    }
                    className={cn('px-4 py-3 leading-snug', alignClass, column.className)}
                  >
                    {column.sortable && column.sortValue ? (
                      <button
                        type="button"
                        onClick={() => handleSort(column)}
                        className={cn(
                          'inline-flex items-center gap-1 hover:text-civic-navy cursor-pointer',
                          column.align === 'right' ? 'flex-row-reverse' : undefined,
                        )}
                      >
                        <span>{column.header}</span>
                        {isSorted ? (
                          sort.direction === 'asc' ? (
                            <ArrowUp className="h-3.5 w-3.5 text-water-teal" aria-hidden="true" />
                          ) : (
                            <ArrowDown className="h-3.5 w-3.5 text-water-teal" aria-hidden="true" />
                          )
                        ) : (
                          <ArrowUpDown className="h-3.5 w-3.5 text-ink-disabled" aria-hidden="true" />
                        )}
                      </button>
                    ) : (
                      column.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle bg-surface-card">
            {loading ? (
              Array.from({ length: skeletonRows }, (_, rowIndex) => (
                <tr key={`skeleton-${rowIndex}`}>
                  {columns.map((column) => (
                    <td key={column.key} className="px-4 py-3">
                      <Skeleton className="h-4 w-full" />
                    </td>
                  ))}
                </tr>
              ))
            ) : sortedRows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="p-6">
                  <EmptyState title={emptyTitle} description={emptyDescription} />
                </td>
              </tr>
            ) : (
              sortedRows.map((row) => (
                <tr
                  key={rowKey(row)}
                  className="transition-colors duration-100 hover:bg-surface-hover"
                >
                  {columns.map((column) => (
                    <td
                      key={column.key}
                      className={cn(
                        'px-4 py-3 text-ink-primary',
                        column.align === 'right'
                          ? 'text-right tabular-nums'
                          : column.align === 'center'
                            ? 'text-center'
                            : 'text-left',
                        column.className,
                      )}
                    >
                      {column.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
