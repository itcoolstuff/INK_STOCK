import { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowDownToLine,
  ArrowUpFromLine,
  FolderOpen,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  Product,
  ProductGroup,
  ProductInput,
  SettingsMap,
  StockFilters,
  StockStatusFilter,
} from '../types/inventory';
import { formatQuantityWithUnit, getColorHex, getStockStatus } from '../utils/format';
import { ConfirmDialog } from './ConfirmDialog';
import { GroupManagerModal } from './GroupManagerModal';
import { ProductFormModal } from './ProductFormModal';

interface InventoryViewProps {
  products: Product[];
  groups: ProductGroup[];
  movementCounts: Map<string, number>;
  settings: SettingsMap;
  filters: StockFilters;
  onFiltersChange: (next: StockFilters) => void;
  onSaveProduct: (input: ProductInput, productId?: string) => Promise<void>;
  onToggleActive: (product: Product) => Promise<void>;
  onCreateGroup: (name: string, description?: string) => Promise<void>;
  onUpdateGroup: (groupId: string, name: string, description?: string) => Promise<void>;
  onDeleteGroup: (groupId: string) => Promise<number>;
  onQuickReceive: (productId: string) => void;
  onQuickIssue: (productId: string) => void;
}

const STATUS_OPTIONS: Array<{ id: StockStatusFilter; label: string }> = [
  { id: 'active', label: 'Active' },
  { id: 'ok', label: 'In stock' },
  { id: 'low', label: 'Low stock' },
  { id: 'out', label: 'Out of stock' },
  { id: 'inactive', label: 'Inactive' },
  { id: 'all', label: 'All' },
];

export function InventoryView({
  products,
  groups,
  movementCounts,
  settings,
  filters,
  onFiltersChange,
  onSaveProduct,
  onToggleActive,
  onCreateGroup,
  onUpdateGroup,
  onDeleteGroup,
  onQuickReceive,
  onQuickIssue,
}: InventoryViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [groupManagerOpen, setGroupManagerOpen] = useState(false);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [pendingToggle, setPendingToggle] = useState<Product | null>(null);
  const [toggleBusy, setToggleBusy] = useState(false);

  useEffect(() => {
    if (!filterSheetOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFilterSheetOpen(false);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [filterSheetOpen]);

  const groupMap = useMemo(() => new Map(groups.map((g) => [g.id, g.name])), [groups]);

  const colorOptions = useMemo(() => {
    const unique = new Set<string>();
    for (const p of products) {
      if (p.color.trim()) unique.add(p.color.trim());
    }
    return [...unique].sort((a, b) => a.localeCompare(b));
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    return [...products]
      .filter((p) => {
        if (filters.status === 'active' && !p.active) return false;
        if (filters.status === 'inactive' && p.active) return false;
        if (filters.status === 'out' && (!p.active || p.currentQuantity > 0)) return false;
        if (
          filters.status === 'low' &&
          (!p.active || p.currentQuantity <= 0 || p.currentQuantity > p.minStockThreshold)
        ) {
          return false;
        }
        if (
          filters.status === 'ok' &&
          (!p.active || p.currentQuantity <= p.minStockThreshold)
        ) {
          return false;
        }

        if (filters.groupId === 'ungrouped' && p.groupId) return false;
        if (
          filters.groupId !== 'all' &&
          filters.groupId !== 'ungrouped' &&
          p.groupId !== filters.groupId
        ) {
          return false;
        }

        if (
          filters.color !== 'all' &&
          p.color.trim().toLowerCase() !== filters.color.toLowerCase()
        ) {
          return false;
        }

        if (!q) return true;
        const groupName = p.groupId ? (groupMap.get(p.groupId) ?? '') : '';
        return (
          p.name.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q) ||
          p.color.toLowerCase().includes(q) ||
          p.inkType.toLowerCase().includes(q) ||
          p.compatiblePrinter.toLowerCase().includes(q) ||
          groupName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [products, filters, groupMap]);

  const activeFilterBadges = useMemo(() => {
    const badges: Array<{ key: string; label: string; onClear: () => void }> = [];
    if (filters.status !== 'active') {
      const label = STATUS_OPTIONS.find((s) => s.id === filters.status)?.label ?? filters.status;
      badges.push({
        key: 'status',
        label: `Status: ${label}`,
        onClear: () => onFiltersChange({ ...filters, status: 'active' }),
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
    if (filters.color !== 'all') {
      badges.push({
        key: 'color',
        label: `Color: ${filters.color}`,
        onClear: () => onFiltersChange({ ...filters, color: 'all' }),
      });
    }
    return badges;
  }, [filters, groupMap, onFiltersChange]);

  const hasAnyFilter = activeFilterBadges.length > 0 || filters.search.trim().length > 0;

  const clearAllFilters = () => {
    onFiltersChange({ search: '', status: 'active', groupId: 'all', color: 'all' });
  };

  const handleOpenAdd = () => {
    setEditingProduct(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (product: Product) => {
    setEditingProduct(product);
    setModalOpen(true);
  };

  const handleConfirmToggle = async () => {
    if (!pendingToggle) return;
    setToggleBusy(true);
    try {
      await onToggleActive(pendingToggle);
      setPendingToggle(null);
    } finally {
      setToggleBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900">
            Ink & toner stock
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 tabular-nums">
            {filteredProducts.length} of {products.length}{' '}
            {products.length === 1 ? 'product' : 'products'} shown
            {groups.length > 0 ? ` · ${groups.length} ${groups.length === 1 ? 'group' : 'groups'}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setGroupManagerOpen(true)}
            className="min-h-[42px] px-3.5 inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-[#0F2942] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <FolderOpen className="w-4 h-4 shrink-0" />
            <span>Groups</span>
          </button>
          <button
            type="button"
            onClick={handleOpenAdd}
            className="min-h-[42px] px-3.5 inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-white bg-[#0F2942] hover:bg-[#173A5C] rounded-lg whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Add product</span>
          </button>
        </div>
      </div>

      {/* Compact Search + Overlay Filter Trigger */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={filters.search}
            onChange={(e) => onFiltersChange({ ...filters, search: e.target.value })}
            placeholder="Search name, code, color, group..."
            aria-label="Search inventory products"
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
          aria-label="Open stock filters"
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

      {/* Active Filter Indicators (only shown when non-default filters are active) */}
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

      {/* Results */}
      {filteredProducts.length === 0 ? (
        <div className="border border-slate-200 rounded-xl p-10 text-center bg-white">
          <Package className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="mt-2.5 text-sm font-medium text-slate-800">
            {products.length === 0 ? 'No products in your catalog yet' : 'No matching products'}
          </p>
          <p className="mt-1 text-xs sm:text-sm text-slate-500">
            {products.length === 0
              ? 'Register your first ink bottle or toner cartridge to start tracking stock.'
              : 'Try adjusting your search or clearing the active filters.'}
          </p>
          {products.length === 0 ? (
            <button
              type="button"
              onClick={handleOpenAdd}
              className="mt-4 min-h-[42px] px-4 text-sm font-semibold text-white bg-[#0F2942] hover:bg-[#173A5C] rounded-lg"
            >
              Add first product
            </button>
          ) : (
            hasAnyFilter && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="mt-4 min-h-[40px] px-4 text-xs font-medium text-[#0F2942] bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Clear filters
              </button>
            )
          )}
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block border border-slate-200 rounded-xl overflow-hidden bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-[#F8FAFC] text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Product</th>
                    <th className="py-3 px-3">Code</th>
                    <th className="py-3 px-3">Group</th>
                    <th className="py-3 px-3 text-right">Quantity</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredProducts.map((product) => {
                    const status = getStockStatus(
                      product.currentQuantity,
                      product.minStockThreshold,
                      product.active,
                    );
                    const groupName = product.groupId ? groupMap.get(product.groupId) : undefined;
                    return (
                      <tr
                        key={product.id}
                        className={`hover:bg-slate-50/70 transition-colors ${!product.active ? 'opacity-65' : ''}`}
                      >
                        <td className="py-3 px-4 max-w-[280px]">
                          <div className="flex items-start gap-2.5">
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0 mt-0.5"
                              style={{ backgroundColor: getColorHex(product.color) }}
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <p className="font-medium text-slate-900 truncate">{product.name}</p>
                              <p className="text-xs text-slate-500 truncate mt-0.5">
                                {product.color} · {product.inkType} · {product.compatiblePrinter}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                          {product.code}
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-600 whitespace-nowrap">
                          {groupName ?? <span className="text-slate-400">Ungrouped</span>}
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <span
                            className={`text-sm font-semibold tabular-nums ${
                              status.tone === 'out'
                                ? 'text-red-700'
                                : status.tone === 'low'
                                  ? 'text-amber-700'
                                  : 'text-slate-900'
                            }`}
                          >
                            {formatQuantityWithUnit(product.currentQuantity, product.unit)}
                          </span>
                          <span className="block text-[11px] text-slate-500 tabular-nums">
                            Min {product.minStockThreshold}
                          </span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`text-xs font-medium ${
                              status.tone === 'out'
                                ? 'text-red-700'
                                : status.tone === 'low'
                                  ? 'text-amber-700'
                                  : status.tone === 'inactive'
                                    ? 'text-slate-500'
                                    : 'text-emerald-700'
                            }`}
                          >
                            {status.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {product.active && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onQuickReceive(product.id)}
                                  aria-label={`Receive stock for ${product.name}`}
                                  className="min-h-[34px] px-2.5 text-xs font-medium text-emerald-800 hover:bg-emerald-50 rounded-md"
                                >
                                  Receive
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onQuickIssue(product.id)}
                                  aria-label={`Issue stock for ${product.name}`}
                                  disabled={product.currentQuantity <= 0}
                                  className="min-h-[34px] px-2.5 text-xs font-medium text-[#0F2942] hover:bg-slate-100 rounded-md disabled:opacity-40"
                                >
                                  Issue
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(product)}
                              aria-label={`Edit ${product.name}`}
                              className="min-h-[34px] min-w-[34px] flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingToggle(product)}
                              aria-label={
                                product.active
                                  ? `Deactivate ${product.name}`
                                  : `Reactivate ${product.name}`
                              }
                              className="min-h-[34px] min-w-[34px] flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                            >
                              {product.active ? (
                                <Archive className="w-4 h-4" />
                              ) : (
                                <RotateCcw className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Compact Mobile Cards (color circle, name, code, group, clear quantity + unit) */}
          <div className="md:hidden space-y-2.5">
            {filteredProducts.map((product) => {
              const status = getStockStatus(
                product.currentQuantity,
                product.minStockThreshold,
                product.active,
              );
              const groupName = product.groupId ? groupMap.get(product.groupId) : undefined;
              const colorHex = getColorHex(product.color);
              return (
                <article
                  key={product.id}
                  className={`border border-slate-200 rounded-xl p-3.5 bg-white ${!product.active ? 'opacity-70' : ''}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className="w-4 h-4 rounded-full border border-slate-300 shrink-0 mt-0.5"
                        style={{ backgroundColor: colorHex }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-slate-900 leading-snug">
                          {product.name}
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500 truncate">
                          <span className="font-mono">{product.code}</span>
                          <span> · {product.color}</span>
                          {groupName ? <span> · {groupName}</span> : null}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <p
                        className={`text-sm font-semibold tabular-nums whitespace-nowrap ${
                          status.tone === 'out'
                            ? 'text-red-700'
                            : status.tone === 'low'
                              ? 'text-amber-700'
                              : status.tone === 'inactive'
                                ? 'text-slate-500'
                                : 'text-emerald-700'
                        }`}
                      >
                        {formatQuantityWithUnit(product.currentQuantity, product.unit)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                        Min {product.minStockThreshold}
                      </p>
                    </div>
                  </div>

                  <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                    <span
                      className={`text-xs font-medium ${
                        status.tone === 'out'
                          ? 'text-red-700'
                          : status.tone === 'low'
                            ? 'text-amber-700'
                            : status.tone === 'inactive'
                              ? 'text-slate-500'
                              : 'text-emerald-700'
                      }`}
                    >
                      {status.label}
                    </span>

                    <div className="flex items-center gap-1.5">
                      {product.active && (
                        <>
                          <button
                            type="button"
                            onClick={() => onQuickReceive(product.id)}
                            className="min-h-[38px] px-2.5 flex items-center gap-1 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg whitespace-nowrap"
                          >
                            <ArrowDownToLine className="w-3.5 h-3.5" />
                            <span>In</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onQuickIssue(product.id)}
                            disabled={product.currentQuantity <= 0}
                            className="min-h-[38px] px-2.5 flex items-center gap-1 text-xs font-medium text-[#0F2942] bg-slate-50 border border-slate-300 rounded-lg whitespace-nowrap disabled:opacity-40"
                          >
                            <ArrowUpFromLine className="w-3.5 h-3.5" />
                            <span>Out</span>
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(product)}
                        aria-label={`Edit ${product.name}`}
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center text-slate-600 border border-slate-200 rounded-lg"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingToggle(product)}
                        aria-label={
                          product.active ? `Deactivate ${product.name}` : `Reactivate ${product.name}`
                        }
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center text-slate-600 border border-slate-200 rounded-lg"
                      >
                        {product.active ? (
                          <Archive className="w-4 h-4" />
                        ) : (
                          <RotateCcw className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      {/* Overlay Multi-Filter Bottom Sheet / Dialog */}
      {filterSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 animate-ink-backdrop sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="stock-filters-title"
          onClick={() => setFilterSheetOpen(false)}
        >
          <div
            className="w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 animate-ink-sheet pb-safe overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <h2 id="stock-filters-title" className="text-base font-semibold text-slate-900">
                Filter stock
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

            <div className="px-5 py-4 space-y-4">
              <div>
                <p className="text-xs font-semibold text-slate-700 mb-2">Stock status</p>
                <div className="grid grid-cols-3 gap-2">
                  {STATUS_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onFiltersChange({ ...filters, status: opt.id })}
                      className={`min-h-[40px] px-2 text-xs font-medium rounded-lg border transition-colors ${
                        filters.status === opt.id
                          ? 'bg-[#0F2942] text-white border-[#0F2942]'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="stock-filter-group" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Product group
                </label>
                <select
                  id="stock-filter-group"
                  value={filters.groupId}
                  onChange={(e) => onFiltersChange({ ...filters, groupId: e.target.value })}
                  className="w-full min-h-[44px] px-3 border border-slate-300 rounded-lg bg-white text-slate-900"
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

              <div>
                <label htmlFor="stock-filter-color" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Ink color
                </label>
                <select
                  id="stock-filter-color"
                  value={filters.color}
                  onChange={(e) => onFiltersChange({ ...filters, color: e.target.value })}
                  className="w-full min-h-[44px] px-3 border border-slate-300 rounded-lg bg-white text-slate-900"
                >
                  <option value="all">All colors</option>
                  {colorOptions.map((color) => (
                    <option key={color} value={color}>
                      {color}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 flex items-center justify-between gap-2.5 bg-[#F8FAFC]">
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
                Show {filteredProducts.length} {filteredProducts.length === 1 ? 'item' : 'items'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ProductFormModal
        open={modalOpen}
        editingProduct={editingProduct}
        groups={groups}
        defaultUnit={settings.defaultUnit}
        defaultMinThreshold={settings.defaultMinThreshold}
        onClose={() => setModalOpen(false)}
        onManageGroups={() => setGroupManagerOpen(true)}
        onSubmit={onSaveProduct}
      />

      <GroupManagerModal
        open={groupManagerOpen}
        groups={groups}
        products={products}
        onClose={() => setGroupManagerOpen(false)}
        onCreateGroup={onCreateGroup}
        onUpdateGroup={onUpdateGroup}
        onDeleteGroup={onDeleteGroup}
      />

      <ConfirmDialog
        open={Boolean(pendingToggle)}
        title={pendingToggle?.active ? 'Deactivate product?' : 'Reactivate product?'}
        description={
          pendingToggle?.active
            ? `"${pendingToggle.name}" (${pendingToggle.code}) will be hidden from stock reception and issuance forms. All historical transactions (${movementCounts.get(pendingToggle.id) ?? 0}) remain permanently preserved.`
            : `"${pendingToggle?.name ?? ''}" (${pendingToggle?.code ?? ''}) will become active again for receiving and issuing stock.`
        }
        confirmLabel={pendingToggle?.active ? 'Deactivate' : 'Reactivate'}
        tone={pendingToggle?.active ? 'danger' : 'primary'}
        busy={toggleBusy}
        onConfirm={handleConfirmToggle}
        onCancel={() => setPendingToggle(null)}
      />
    </div>
  );
}
