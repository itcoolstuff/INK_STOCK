import { useMemo, useState } from 'react';
import {
  Archive,
  ArrowDownToLine,
  ArrowUpFromLine,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Search,
} from 'lucide-react';
import type { Product, ProductInput, SettingsMap } from '../types/inventory';
import { getColorHex, getStockStatus } from '../utils/format';
import { ConfirmDialog } from './ConfirmDialog';
import { ProductFormModal } from './ProductFormModal';

interface InventoryViewProps {
  products: Product[];
  movementCounts: Map<string, number>;
  settings: SettingsMap;
  onSaveProduct: (input: ProductInput, productId?: string) => Promise<void>;
  onToggleActive: (product: Product) => Promise<void>;
  onQuickReceive: (productId: string) => void;
  onQuickIssue: (productId: string) => void;
}

type StatusFilter = 'active' | 'low' | 'out' | 'inactive' | 'all';

export function InventoryView({
  products,
  movementCounts,
  settings,
  onSaveProduct,
  onToggleActive,
  onQuickReceive,
  onQuickIssue,
}: InventoryViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [pendingToggle, setPendingToggle] = useState<Product | null>(null);
  const [toggleBusy, setToggleBusy] = useState(false);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...products]
      .filter((p) => {
        if (statusFilter === 'active' && !p.active) return false;
        if (statusFilter === 'inactive' && p.active) return false;
        if (statusFilter === 'out' && (!p.active || p.currentQuantity > 0)) return false;
        if (
          statusFilter === 'low' &&
          (!p.active || p.currentQuantity <= 0 || p.currentQuantity > p.minStockThreshold)
        ) {
          return false;
        }
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q) ||
          p.color.toLowerCase().includes(q) ||
          p.inkType.toLowerCase().includes(q) ||
          p.compatiblePrinter.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [products, search, statusFilter]);

  const filterTabs: Array<{ id: StatusFilter; label: string }> = [
    { id: 'active', label: 'Active' },
    { id: 'low', label: 'Low stock' },
    { id: 'out', label: 'Out of stock' },
    { id: 'inactive', label: 'Inactive' },
    { id: 'all', label: 'All' },
  ];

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
    <div className="space-y-5">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            Ink & toner catalog
          </h2>
          <p className="mt-0.5 text-sm text-slate-500 tabular-nums">
            {products.length} registered {products.length === 1 ? 'product' : 'products'} · History is preserved when deactivating
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenAdd}
          className="min-h-[44px] px-4 flex items-center justify-center gap-2 text-sm font-semibold text-white bg-[#0F2942] hover:bg-[#173A5C] rounded-lg whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add product</span>
        </button>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, code, color, or printer model..."
            aria-label="Search inventory products"
            className="w-full min-h-[44px] pl-9 pr-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {filterTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`min-h-[36px] px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Results */}
      {filteredProducts.length === 0 ? (
        <div className="border border-slate-200 rounded-xl p-10 text-center bg-white">
          <Package className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="mt-2.5 text-sm font-medium text-slate-800">
            {products.length === 0 ? 'No products in your catalog yet' : 'No matching products'}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            {products.length === 0
              ? 'Register your first ink bottle or toner cartridge to start tracking stock.'
              : 'Try adjusting your search query or switching the status filter.'}
          </p>
          {products.length === 0 && (
            <button
              type="button"
              onClick={handleOpenAdd}
              className="mt-4 min-h-[44px] px-4 text-sm font-semibold text-white bg-[#0F2942] hover:bg-[#173A5C] rounded-lg"
            >
              Add first product
            </button>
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
                    <th className="py-3 px-3">Color & type</th>
                    <th className="py-3 px-3">Compatible printer</th>
                    <th className="py-3 px-3 text-right">Stock</th>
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
                    return (
                      <tr
                        key={product.id}
                        className={`hover:bg-slate-50/70 transition-colors ${!product.active ? 'opacity-65' : ''}`}
                      >
                        <td className="py-3 px-4 max-w-[260px]">
                          <p className="font-medium text-slate-900 truncate">{product.name}</p>
                          {product.description && (
                            <p className="text-xs text-slate-500 truncate mt-0.5">{product.description}</p>
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                          {product.code}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-2 text-slate-700">
                            <span
                              className="w-2.5 h-2.5 rounded-full border border-slate-300 shrink-0"
                              style={{ backgroundColor: getColorHex(product.color) }}
                              aria-hidden="true"
                            />
                            <span className="text-xs">{product.color} · {product.inkType}</span>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-600 max-w-[200px] truncate">
                          {product.compatiblePrinter}
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <span
                            className={`font-mono font-semibold tabular-nums ${
                              status.tone === 'out'
                                ? 'text-red-700'
                                : status.tone === 'low'
                                  ? 'text-amber-800'
                                  : 'text-slate-900'
                            }`}
                          >
                            {product.currentQuantity}
                          </span>
                          <span className="ml-1 text-xs text-slate-500">
                            {product.unit} · min {product.minStockThreshold}
                          </span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`text-xs font-medium ${
                              status.tone === 'out'
                                ? 'text-red-700'
                                : status.tone === 'low'
                                  ? 'text-amber-800'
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
                                  title="Receive stock"
                                  aria-label={`Receive stock for ${product.name}`}
                                  className="min-h-[34px] px-2.5 text-xs font-medium text-emerald-800 hover:bg-emerald-50 rounded-md"
                                >
                                  Receive
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onQuickIssue(product.id)}
                                  title="Issue stock"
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
                              title="Edit product"
                              aria-label={`Edit ${product.name}`}
                              className="min-h-[34px] min-w-[34px] flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingToggle(product)}
                              title={product.active ? 'Deactivate product' : 'Reactivate product'}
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

          {/* Mobile Touch List */}
          <div className="md:hidden space-y-3">
            {filteredProducts.map((product) => {
              const status = getStockStatus(
                product.currentQuantity,
                product.minStockThreshold,
                product.active,
              );
              const txCount = movementCounts.get(product.id) ?? 0;
              return (
                <article
                  key={product.id}
                  className={`border border-slate-200 rounded-xl p-4 bg-white ${!product.active ? 'opacity-70' : ''}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900 leading-snug">
                        {product.name}
                      </h3>
                      <p className="mt-1 text-xs text-slate-500">
                        <span className="font-mono">{product.code}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{product.color}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{product.inkType}</span>
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 truncate">
                        {product.compatiblePrinter}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p
                        className={`text-xl font-semibold font-mono tabular-nums leading-none ${
                          status.tone === 'out'
                            ? 'text-red-700'
                            : status.tone === 'low'
                              ? 'text-amber-800'
                              : 'text-slate-900'
                        }`}
                      >
                        {product.currentQuantity}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500 whitespace-nowrap">
                        {product.unit} · min {product.minStockThreshold}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <span
                      className={`text-xs font-medium ${
                        status.tone === 'out'
                          ? 'text-red-700'
                          : status.tone === 'low'
                            ? 'text-amber-800'
                            : status.tone === 'inactive'
                              ? 'text-slate-500'
                              : 'text-emerald-700'
                      }`}
                    >
                      {status.label}
                      {txCount > 0 ? ` · ${txCount} tx` : ''}
                    </span>

                    <div className="flex items-center gap-1.5">
                      {product.active && (
                        <>
                          <button
                            type="button"
                            onClick={() => onQuickReceive(product.id)}
                            className="min-h-[40px] px-3 flex items-center gap-1 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg whitespace-nowrap"
                          >
                            <ArrowDownToLine className="w-3.5 h-3.5" />
                            <span>In</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onQuickIssue(product.id)}
                            disabled={product.currentQuantity <= 0}
                            className="min-h-[40px] px-3 flex items-center gap-1 text-xs font-medium text-[#0F2942] bg-slate-50 border border-slate-300 rounded-lg whitespace-nowrap disabled:opacity-40"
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
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-600 border border-slate-200 rounded-lg"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingToggle(product)}
                        aria-label={
                          product.active ? `Deactivate ${product.name}` : `Reactivate ${product.name}`
                        }
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-600 border border-slate-200 rounded-lg"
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

      <ProductFormModal
        open={modalOpen}
        editingProduct={editingProduct}
        defaultUnit={settings.defaultUnit}
        defaultMinThreshold={settings.defaultMinThreshold}
        onClose={() => setModalOpen(false)}
        onSubmit={onSaveProduct}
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
