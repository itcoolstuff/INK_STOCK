import { useEffect, useMemo, useState } from 'react';
import {
  ChevronRight,
  FileSpreadsheet,
  FileText,
  History,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  HistoryFilters,
  Product,
  ProductGroup,
  SettingsMap,
  StockMovement,
} from '../types/inventory';
import { formatDate, formatQuantityWithUnit } from '../utils/format';
import { exportHistoryExcel, exportHistoryPdf } from '../services/exports';

interface HistoryViewProps {
  products: Product[];
  groups: ProductGroup[];
  movements: StockMovement[];
  settings: SettingsMap;
  filters: HistoryFilters;
  onFiltersChange: (next: HistoryFilters) => void;
  onSelectMovement: (movement: StockMovement) => void;
}

export function HistoryView({
  products,
  groups,
  movements,
  settings,
  filters,
  onFiltersChange,
  onSelectMovement,
}: HistoryViewProps) {
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [exporting, setExporting] = useState<'excel' | 'pdf' | null>(null);
  const [exportNotice, setExportNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(
    null,
  );

  useEffect(() => {
    if (!filterSheetOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFilterSheetOpen(false);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [filterSheetOpen]);

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const groupMap = useMemo(() => new Map(groups.map((g) => [g.id, g.name])), [groups]);

  const productOptions = useMemo(
    () => [...products].sort((a, b) => a.name.localeCompare(b.name)),
    [products],
  );

  const filtered = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    const deptQ = filters.department.trim().toLowerCase();
    const personQ = filters.person.trim().toLowerCase();
    const refQ = filters.reference.trim().toLowerCase();

    return [...movements]
      .filter((m) => {
        const product = productMap.get(m.productId);
        if (filters.productId !== 'all' && m.productId !== filters.productId) return false;
        if (filters.groupId === 'ungrouped' && product?.groupId) return false;
        if (
          filters.groupId !== 'all' &&
          filters.groupId !== 'ungrouped' &&
          product?.groupId !== filters.groupId
        ) {
          return false;
        }
        if (filters.type !== 'all' && m.type !== filters.type) return false;
        if (filters.dateFrom && m.date < filters.dateFrom) return false;
        if (filters.dateTo && m.date > filters.dateTo) return false;

        if (deptQ) {
          const inDept = (m.department ?? '').toLowerCase().includes(deptQ);
          const inParty = m.type === 'receive' && m.party.toLowerCase().includes(deptQ);
          if (!inDept && !inParty) return false;
        }
        if (personQ && !m.party.toLowerCase().includes(personQ)) return false;
        if (refQ && !(m.referenceNumber ?? '').toLowerCase().includes(refQ)) return false;

        if (!q) return true;
        return (
          m.txId.toLowerCase().includes(q) ||
          m.productName.toLowerCase().includes(q) ||
          m.productCode.toLowerCase().includes(q) ||
          m.party.toLowerCase().includes(q) ||
          (m.department ?? '').toLowerCase().includes(q) ||
          (m.referenceNumber ?? '').toLowerCase().includes(q) ||
          (m.printerModel ?? '').toLowerCase().includes(q) ||
          (m.remarks ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [movements, filters, productMap]);

  const totals = useMemo(() => {
    let received = 0;
    let issued = 0;
    for (const m of filtered) {
      if (m.type === 'receive') received += m.quantity;
      else issued += m.quantity;
    }
    return { received, issued };
  }, [filtered]);

  const activeFilterBadges = useMemo(() => {
    const badges: Array<{ key: string; label: string; onClear: () => void }> = [];
    if (filters.type !== 'all') {
      badges.push({
        key: 'type',
        label: filters.type === 'receive' ? 'Received only' : 'Issued only',
        onClear: () => onFiltersChange({ ...filters, type: 'all' }),
      });
    }
    if (filters.productId !== 'all') {
      const p = productMap.get(filters.productId);
      badges.push({
        key: 'product',
        label: `Product: ${p?.code ?? 'Selected'}`,
        onClear: () => onFiltersChange({ ...filters, productId: 'all' }),
      });
    }
    if (filters.groupId !== 'all') {
      const label =
        filters.groupId === 'ungrouped'
          ? 'Ungrouped'
          : (groupMap.get(filters.groupId) ?? 'Group');
      badges.push({
        key: 'group',
        label: `Group: ${label}`,
        onClear: () => onFiltersChange({ ...filters, groupId: 'all' }),
      });
    }
    if (filters.dateFrom || filters.dateTo) {
      badges.push({
        key: 'dates',
        label: `${filters.dateFrom || 'Start'} → ${filters.dateTo || 'Today'}`,
        onClear: () => onFiltersChange({ ...filters, dateFrom: '', dateTo: '' }),
      });
    }
    if (filters.department.trim()) {
      badges.push({
        key: 'department',
        label: `Dept: ${filters.department.trim()}`,
        onClear: () => onFiltersChange({ ...filters, department: '' }),
      });
    }
    if (filters.person.trim()) {
      badges.push({
        key: 'person',
        label: `Party: ${filters.person.trim()}`,
        onClear: () => onFiltersChange({ ...filters, person: '' }),
      });
    }
    if (filters.reference.trim()) {
      badges.push({
        key: 'reference',
        label: `Ref: ${filters.reference.trim()}`,
        onClear: () => onFiltersChange({ ...filters, reference: '' }),
      });
    }
    return badges;
  }, [filters, productMap, groupMap, onFiltersChange]);

  const clearAllFilters = () => {
    onFiltersChange({
      search: '',
      productId: 'all',
      groupId: 'all',
      type: 'all',
      dateFrom: '',
      dateTo: '',
      department: '',
      person: '',
      reference: '',
    });
  };

  const buildReportMeta = () => {
    const dateRangeLabel =
      filters.dateFrom || filters.dateTo
        ? `${filters.dateFrom || 'Earliest'} to ${filters.dateTo || 'Latest'}`
        : 'All dates';
    const parts: string[] = [];
    if (filters.search.trim()) parts.push(`Search="${filters.search.trim()}"`);
    for (const b of activeFilterBadges) {
      if (b.key !== 'dates') parts.push(b.label);
    }
    return {
      dateRangeLabel,
      appliedFiltersLabel: parts.length > 0 ? parts.join(' · ') : 'None (full history)',
      totalReceived: totals.received,
      totalIssued: totals.issued,
    };
  };

  const handleExportExcel = async () => {
    setExporting('excel');
    setExportNotice(null);
    try {
      const res = await exportHistoryExcel(
        filtered,
        products,
        groups,
        buildReportMeta(),
        settings.organizationName,
        settings.dateFormat,
      );
      setExportNotice({ tone: 'ok', text: res.message });
    } catch (err) {
      setExportNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to export Excel report.',
      });
    } finally {
      setExporting(null);
    }
  };

  const handleExportPdf = async () => {
    setExporting('pdf');
    setExportNotice(null);
    try {
      const res = await exportHistoryPdf(
        filtered,
        products,
        groups,
        buildReportMeta(),
        settings.organizationName,
        settings.dateFormat,
      );
      setExportNotice({ tone: 'ok', text: res.message });
    } catch (err) {
      setExportNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to export PDF report.',
      });
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header + Export buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900">
            Movement history
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 tabular-nums">
            {filtered.length} {filtered.length === 1 ? 'record' : 'records'} ·{' '}
            <span className="text-emerald-700 font-medium">+{totals.received} in</span> ·{' '}
            <span className="text-red-700 font-medium">-{totals.issued} out</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={exporting !== null || filtered.length === 0}
            onClick={() => void handleExportExcel()}
            className="min-h-[40px] px-3 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 bg-white border border-emerald-200 rounded-lg hover:bg-emerald-50 disabled:opacity-50 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" />
            <span>{exporting === 'excel' ? 'Exporting...' : 'Excel'}</span>
          </button>
          <button
            type="button"
            disabled={exporting !== null || filtered.length === 0}
            onClick={() => void handleExportPdf()}
            className="min-h-[40px] px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#0F2942] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <FileText className="w-4 h-4 shrink-0" />
            <span>{exporting === 'pdf' ? 'Exporting...' : 'PDF'}</span>
          </button>
        </div>
      </div>

      {exportNotice && (
        <div
          className={`px-3.5 py-2.5 text-xs rounded-lg border flex items-center justify-between gap-2 ${
            exportNotice.tone === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
          role={exportNotice.tone === 'error' ? 'alert' : 'status'}
        >
          <span>{exportNotice.text}</span>
          <button
            type="button"
            onClick={() => setExportNotice(null)}
            className="text-current opacity-70 hover:opacity-100"
            aria-label="Dismiss notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Compact Search + Overlay Filter Trigger */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={filters.search}
            onChange={(e) => onFiltersChange({ ...filters, search: e.target.value })}
            placeholder="Search ID, product, party, ref..."
            aria-label="Search transactions"
            className="w-full min-h-[44px] pl-9 pr-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400"
          />
        </div>
        <button
          type="button"
          onClick={() => setFilterSheetOpen(true)}
          className={`min-h-[44px] px-3.5 inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium rounded-lg border whitespace-nowrap shrink-0 transition-colors ${
            activeFilterBadges.length > 0
              ? 'bg-[#0F2942] text-white border-[#0F2942]'
              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
          }`}
          aria-label="Open history filters"
        >
          <SlidersHorizontal className="w-4 h-4" />
          <span>Filters</span>
          {activeFilterBadges.length > 0 && (
            <span className="ml-0.5 font-mono text-xs tabular-nums">
              ({activeFilterBadges.length})
            </span>
          )}
        </button>
      </div>

      {/* Active Filter Indicators */}
      {activeFilterBadges.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {activeFilterBadges.map((b) => (
            <button
              key={b.key}
              type="button"
              onClick={b.onClear}
              className="min-h-[32px] pl-2.5 pr-1.5 inline-flex items-center gap-1 text-xs font-medium text-[#0F2942] bg-[#F0F5FA] border border-slate-200 rounded-full hover:bg-slate-200/70"
            >
              <span>{b.label}</span>
              <X className="w-3.5 h-3.5 text-slate-500" />
            </button>
          ))}
          <button
            type="button"
            onClick={clearAllFilters}
            className="text-xs font-medium text-slate-600 hover:text-slate-900 underline px-1"
          >
            Clear all
          </button>
        </div>
      )}

      {/* Ledger */}
      {filtered.length === 0 ? (
        <div className="border border-slate-200 rounded-xl p-10 text-center bg-white">
          <History className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="mt-2.5 text-sm font-medium text-slate-800">
            {movements.length === 0 ? 'No movement history yet' : 'No transactions match these filters'}
          </p>
          <p className="mt-1 text-xs sm:text-sm text-slate-500">
            {movements.length === 0
              ? 'Incoming receptions and outgoing issuances will appear here permanently.'
              : 'Clear or adjust the filters to view more records.'}
          </p>
          {(activeFilterBadges.length > 0 || filters.search.trim().length > 0) && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="mt-4 min-h-[40px] px-4 text-xs font-medium text-[#0F2942] bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Desktop Table (clickable rows open MovementDetailModal) */}
          <div className="hidden lg:block border border-slate-200 rounded-xl overflow-hidden bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-[#F8FAFC] text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-3">Transaction ID</th>
                    <th className="py-3 px-3">Product</th>
                    <th className="py-3 px-3">Type</th>
                    <th className="py-3 px-3 text-right">Quantity</th>
                    <th className="py-3 px-3 text-right">Balance</th>
                    <th className="py-3 px-3">Supplier / recipient</th>
                    <th className="py-3 px-3">Ref / printer</th>
                    <th className="py-3 px-3" aria-label="Details" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filtered.map((m) => {
                    const isReceive = m.type === 'receive';
                    const product = productMap.get(m.productId);
                    const unit = product?.unit ?? 'cartridge';
                    return (
                      <tr
                        key={m.id}
                        onClick={() => onSelectMovement(m)}
                        className="hover:bg-slate-50 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {formatDate(m.date, settings.dateFormat)}
                        </td>
                        <td className="py-3 px-3 font-mono text-slate-700 whitespace-nowrap">
                          {m.txId}
                        </td>
                        <td className="py-3 px-3 max-w-[220px]">
                          <p className="font-medium text-slate-900 truncate">{m.productName}</p>
                          <p className="font-mono text-[11px] text-slate-500">{m.productCode}</p>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={
                              isReceive
                                ? 'font-semibold text-emerald-700'
                                : 'font-semibold text-red-700'
                            }
                          >
                            {isReceive ? 'Received' : 'Issued'}
                          </span>
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                            isReceive ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {isReceive ? '+' : '-'}
                          {formatQuantityWithUnit(m.quantity, unit)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {m.previousBalance} → <span className="font-semibold text-slate-900">{m.newBalance}</span>
                        </td>
                        <td className="py-3 px-3 max-w-[160px]">
                          <p className="text-slate-800 truncate">{m.party}</p>
                          {m.department && (
                            <p className="text-[11px] text-slate-500 truncate">{m.department}</p>
                          )}
                        </td>
                        <td className="py-3 px-3 max-w-[150px] text-slate-600 truncate">
                          {isReceive ? m.referenceNumber || '—' : m.printerModel || '—'}
                        </td>
                        <td className="py-3 px-3 text-right text-slate-400">
                          <ChevronRight className="w-4 h-4 inline" />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Streamlined Mobile / Tablet Cards (tap any card to open MovementDetailModal) */}
          <div className="lg:hidden space-y-2">
            {filtered.map((m) => {
              const isReceive = m.type === 'receive';
              const product = productMap.get(m.productId);
              const unit = product?.unit ?? 'cartridge';
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSelectMovement(m)}
                  className="w-full text-left border border-slate-200 rounded-xl px-3.5 py-3 bg-white hover:bg-slate-50 active:scale-[0.99] transition-all flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {m.productName}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 truncate">
                      <span
                        className={
                          isReceive ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'
                        }
                      >
                        {isReceive ? 'Received' : 'Issued'}
                      </span>
                      <span> · </span>
                      <span className="tabular-nums">{formatDate(m.date, settings.dateFormat)}</span>
                      <span> · </span>
                      <span>{m.department || m.party}</span>
                    </p>
                    {m.referenceNumber ? (
                      <p className="mt-0.5 text-[11px] font-mono text-slate-500 truncate">
                        Ref: {m.referenceNumber}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <div className="text-right">
                      <p
                        className={`text-sm font-semibold font-mono tabular-nums whitespace-nowrap ${
                          isReceive ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {isReceive ? '+' : '-'}
                        {formatQuantityWithUnit(m.quantity, unit)}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                        {m.previousBalance} → {m.newBalance}
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Overlay Advanced History Filter Sheet */}
      {filterSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 animate-ink-backdrop sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="history-filters-title"
          onClick={() => setFilterSheetOpen(false)}
        >
          <div
            className="w-full sm:max-w-lg max-h-[90vh] bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 flex flex-col animate-ink-sheet pb-safe overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <h2 id="history-filters-title" className="text-base font-semibold text-slate-900">
                Filter movement history
              </h2>
              <button
                type="button"
                onClick={() => setFilterSheetOpen(false)}
                className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-lg"
                aria-label="Close filters"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              <div>
                <p className="text-xs font-semibold text-slate-700 mb-2">Movement type</p>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'receive', label: 'Received' },
                      { id: 'issue', label: 'Issued' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onFiltersChange({ ...filters, type: opt.id })}
                      className={`min-h-[40px] px-2 text-xs font-medium rounded-lg border transition-colors ${
                        filters.type === opt.id
                          ? 'bg-[#0F2942] text-white border-[#0F2942]'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="hf-product" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Product
                  </label>
                  <select
                    id="hf-product"
                    value={filters.productId}
                    onChange={(e) => onFiltersChange({ ...filters, productId: e.target.value })}
                    className="w-full min-h-[42px] px-3 border border-slate-300 rounded-lg bg-white text-slate-900"
                  >
                    <option value="all">All products</option>
                    {productOptions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="hf-group" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Group
                  </label>
                  <select
                    id="hf-group"
                    value={filters.groupId}
                    onChange={(e) => onFiltersChange({ ...filters, groupId: e.target.value })}
                    className="w-full min-h-[42px] px-3 border border-slate-300 rounded-lg bg-white text-slate-900"
                  >
                    <option value="all">All groups</option>
                    <option value="ungrouped">Ungrouped only</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="hf-from" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    From date
                  </label>
                  <input
                    id="hf-from"
                    type="date"
                    value={filters.dateFrom}
                    onChange={(e) => onFiltersChange({ ...filters, dateFrom: e.target.value })}
                    className="w-full min-h-[42px] px-2.5 border border-slate-300 rounded-lg bg-white font-mono text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="hf-to" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    To date
                  </label>
                  <input
                    id="hf-to"
                    type="date"
                    value={filters.dateTo}
                    onChange={(e) => onFiltersChange({ ...filters, dateTo: e.target.value })}
                    className="w-full min-h-[42px] px-2.5 border border-slate-300 rounded-lg bg-white font-mono text-xs text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="hf-dept" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Department
                  </label>
                  <input
                    id="hf-dept"
                    type="text"
                    value={filters.department}
                    onChange={(e) => onFiltersChange({ ...filters, department: e.target.value })}
                    placeholder="e.g. HR, Credits..."
                    className="w-full min-h-[42px] px-3 border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400"
                  />
                </div>
                <div>
                  <label htmlFor="hf-person" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Supplier / recipient
                  </label>
                  <input
                    id="hf-person"
                    type="text"
                    value={filters.person}
                    onChange={(e) => onFiltersChange({ ...filters, person: e.target.value })}
                    placeholder="Name or supplier..."
                    className="w-full min-h-[42px] px-3 border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="hf-ref" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Reference number
                </label>
                <input
                  id="hf-ref"
                  type="text"
                  value={filters.reference}
                  onChange={(e) => onFiltersChange({ ...filters, reference: e.target.value })}
                  placeholder="e.g. OPENING, PO-1024..."
                  className="w-full min-h-[42px] px-3 border border-slate-300 rounded-lg bg-white font-mono text-slate-900 placeholder:text-slate-400"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 flex items-center justify-between gap-2.5 bg-[#F8FAFC] shrink-0">
              <button
                type="button"
                onClick={clearAllFilters}
                className="min-h-[42px] px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setFilterSheetOpen(false)}
                className="min-h-[42px] px-5 text-sm font-semibold text-white bg-[#0F2942] hover:bg-[#173A5C] rounded-lg"
              >
                Show {filtered.length} {filtered.length === 1 ? 'record' : 'records'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
