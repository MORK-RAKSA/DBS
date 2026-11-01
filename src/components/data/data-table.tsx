import * as React from 'react';
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from '@tanstack/react-table';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/primitives';
import { EmptyState } from '@/components/feedback/empty-state';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

export interface DataTableProps<T> {
  data: T[];
  columns: ColumnDef<T, unknown>[];
  searchPlaceholder?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  toolbar?: React.ReactNode;
  initialPageSize?: number;
  onRowClick?: (row: T) => void;
  getRowId?: (row: T) => string;
  hideSearch?: boolean;
  footer?: React.ReactNode;
  className?: string;
}

export function DataTable<T>({
  data,
  columns,
  searchPlaceholder,
  emptyTitle,
  emptyDescription,
  emptyAction,
  toolbar,
  initialPageSize = 10,
  onRowClick,
  getRowId,
  hideSearch,
  footer,
  className,
}: DataTableProps<T>) {
  const { t } = useTranslation();
  const [sorting, setSorting] = React.useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = React.useState('');
  const [detailRowId, setDetailRowId] = React.useState<string | null>(null);

  const table = useReactTable({
    data,
    columns,
    state: { sorting, globalFilter },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    globalFilterFn: (row, _columnId, filterValue) => {
      const needle = String(filterValue).toLowerCase().trim();
      if (!needle) return true;
      try {
        return JSON.stringify(row.original).toLowerCase().includes(needle);
      } catch {
        return false;
      }
    },
    initialState: { pagination: { pageSize: initialPageSize } },
    getRowId: getRowId ? (row) => getRowId(row) : undefined,
  });

  const rows = table.getRowModel().rows;
  const detailRow = detailRowId ? table.getRowModel().rows.find((r) => r.id === detailRowId) : null;
  const detailCells = detailRow
    ? detailRow.getVisibleCells().filter((cell) => cell.column.id !== 'actions')
    : [];
  const INTERACTIVE = 'button,a,input,select,textarea,label,[role="menuitem"],[role="checkbox"],[role="combobox"],[data-no-row-click]';

  return (
    <div className={cn('space-y-3', className)}>
      {!hideSearch || toolbar ? (
        <div className="flex flex-wrap items-center gap-2">
          {!hideSearch ? (
            <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={globalFilter}
                onChange={(event) => setGlobalFilter(event.target.value)}
                placeholder={searchPlaceholder ?? t('common.searchPlaceholder')}
                className="pl-9"
                aria-label={t('common.search')}
              />
            </div>
          ) : null}
          {toolbar}
        </div>
      ) : null}

      {rows.length === 0 && data.length === 0 ? (
        <EmptyState title={emptyTitle ?? t('common.noData')} description={emptyDescription} action={emptyAction} />
      ) : rows.length === 0 ? (
        <EmptyState title={t('common.noResults')} description={t('common.noResultsHint')} />
      ) : (
        <div className="rounded-lg border bg-card">
          <Table>
            <TableHeader>
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id} className="bg-muted/40 hover:bg-muted/40">
                  {headerGroup.headers.map((header) => {
                    const canSort = header.column.getCanSort();
                    return (
                      <TableHead key={header.id} style={{ width: header.getSize() }}>
                        {header.isPlaceholder ? null : canSort ? (
                          <button
                            type="button"
                            onClick={header.column.getToggleSortingHandler()}
                            className="inline-flex items-center gap-1 hover:text-foreground"
                          >
                            {flexRender(header.column.columnDef.header, header.getContext())}
                            {header.column.getIsSorted() === 'asc' ? (
                              <ChevronUp className="size-3" />
                            ) : header.column.getIsSorted() === 'desc' ? (
                              <ChevronDown className="size-3" />
                            ) : null}
                          </button>
                        ) : (
                          flexRender(header.column.columnDef.header, header.getContext())
                        )}
                      </TableHead>
                    );
                  })}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow
                  key={row.id}
                  onClick={(event) => {
                    if ((event.target as HTMLElement).closest(INTERACTIVE)) return;
                    if (onRowClick) onRowClick(row.original);
                    else setDetailRowId(row.id);
                  }}
                  className="cursor-pointer"
                  tabIndex={0}
                  onKeyDown={(event) => {
                    if (event.target !== event.currentTarget) return;
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      if (onRowClick) onRowClick(row.original);
                      else setDetailRowId(row.id);
                    }
                  }}
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {footer}

      {table.getPageCount() > 1 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <span>
            {t('common.page')} {table.getState().pagination.pageIndex + 1} {t('common.of')}{' '}
            {table.getPageCount()}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => table.previousPage()}
              disabled={!table.getCanPreviousPage()}
            >
              <ChevronLeft className="size-4" />
              {t('common.previous')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => table.nextPage()}
              disabled={!table.getCanNextPage()}
            >
              {t('common.next')}
              <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>
      ) : null}
      <Dialog open={Boolean(detailRow)} onOpenChange={(open) => !open && setDetailRowId(null)}>
        {detailRow ? (
          <DialogContent className="sm:max-w-xl">
            <DialogHeader>
              <DialogTitle>
                {flexRender(detailCells[0]?.column.columnDef.cell, detailCells[0]?.getContext() as never)}
              </DialogTitle>
            </DialogHeader>
            <dl className="max-h-[65vh] space-y-3 overflow-y-auto pr-1">
              {detailCells.map((cell) => {
                const header = cell.column.columnDef.header;
                return (
                  <div key={cell.id} className="grid gap-1 border-b pb-2 last:border-0 sm:grid-cols-3 sm:gap-3">
                    <dt className="text-xs font-medium text-muted-foreground">
                      {typeof header === 'string' ? header : cell.column.id}
                    </dt>
                    <dd className="text-sm sm:col-span-2">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}
