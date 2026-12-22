import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowDownToLine, CheckCircle2, Package } from 'lucide-react';
import type { NavTab, Product, ReceiveStockInput, SettingsMap, StockMovement } from '../types/inventory';
import { formatDate, getTodayLocal, parsePositiveInt } from '../utils/format';
import { generateId } from '../utils/id';

interface ReceiveStockViewProps {
  products: Product[];
  settings: SettingsMap;
  initialProductId?: string;
  onReceive: (input: ReceiveStockInput) => Promise<{ product: Product; movement: StockMovement }>;
  onNavigate: (tab: NavTab) => void;
}

export function ReceiveStockView({
  products,
  settings,
  initialProductId,
  onReceive,
  onNavigate,
}: ReceiveStockViewProps) {
  const activeProducts = useMemo(
    () => products.filter((p) => p.active).sort((a, b) => a.name.localeCompare(b.name)),
    [products],
  );

  const [productId, setProductId] = useState(initialProductId ?? '');
  const [quantity, setQuantity] = useState('');
  const [date, setDate] = useState(getTodayLocal());
  const [supplier, setSupplier] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState<{
    product: Product;
    movement: StockMovement;
  } | null>(null);

  // Unique request key per draft submission to prevent accidental double-tap duplicates
  const requestIdRef = useRef<string>(generateId());

  useEffect(() => {
    if (initialProductId && activeProducts.some((p) => p.id === initialProductId)) {
      setProductId(initialProductId);
    } else if (!productId && activeProducts.length > 0) {
      setProductId(activeProducts[0].id);
    }
  }, [initialProductId, activeProducts, productId]);

  const selectedProduct = activeProducts.find((p) => p.id === productId);
  const parsedQty = parsePositiveInt(quantity);
  const projectedBalance =
    selectedProduct && parsedQty !== null ? selectedProduct.currentQuantity + parsedQty : null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    if (!selectedProduct) {
      setError('Please select a product.');
      return;
    }
    if (parsedQty === null) {
      setError('Quantity received must be a positive whole number.');
      return;
    }
    if (!date) {
      setError('Please enter the date received.');
      return;
    }
    if (!supplier.trim()) {
      setError('Supplier or requisition department is required.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await onReceive({
        productId: selectedProduct.id,
        quantity: parsedQty,
        date,
        supplier: supplier.trim(),
        referenceNumber: referenceNumber.trim(),
        remarks: remarks.trim(),
        clientRequestId: requestIdRef.current,
      });

      setConfirmation(result);
      // Reset draft fields and issue a fresh idempotency key for the next transaction
      requestIdRef.current = generateId();
      setQuantity('');
      setSupplier('');
      setReferenceNumber('');
      setRemarks('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record stock reception.');
    } finally {
      setSubmitting(false);
    }
  };

  if (activeProducts.length === 0) {
    return (
      <div className="max-w-2xl border border-slate-200 rounded-xl p-8 bg-white text-center">
        <Package className="w-8 h-8 text-slate-300 mx-auto" />
        <h2 className="mt-3 text-base font-semibold text-slate-900">No active products available</h2>
        <p className="mt-1 text-sm text-slate-500">
          Add or reactivate an ink product in Inventory before receiving stock.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="mt-4 min-h-[44px] px-4 text-sm font-semibold text-white bg-[#0F2942] rounded-lg hover:bg-[#173A5C]"
        >
          Go to Inventory
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-slate-900">Receive stock</h2>
        <p className="mt-0.5 text-sm text-slate-500">
          Record incoming ink bottles or toner cartridges and update the on-hand balance atomically.
        </p>
      </div>

      {confirmation && (
        <div
          className="border border-emerald-200 bg-emerald-50 rounded-xl p-4 space-y-3"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-emerald-900">
                Stock reception recorded
              </p>
              <p className="mt-1 text-sm text-emerald-800">
                Added <span className="font-mono font-semibold">{confirmation.movement.quantity}</span>{' '}
                {confirmation.product.unit} to {confirmation.product.name} (
                <span className="font-mono">{confirmation.product.code}</span>). Balance updated from{' '}
                <span className="font-mono tabular-nums">{confirmation.movement.previousBalance}</span> to{' '}
                <span className="font-mono font-semibold tabular-nums">
                  {confirmation.movement.newBalance}
                </span>
                .
              </p>
              <p className="mt-1 text-xs text-emerald-800 font-mono">
                {confirmation.movement.txId} · {formatDate(confirmation.movement.date, settings.dateFormat)}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pl-8">
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="min-h-[38px] px-3 text-xs font-medium text-emerald-900 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-100/50"
            >
              View in history
            </button>
            <button
              type="button"
              onClick={() => setConfirmation(null)}
              className="min-h-[38px] px-3 text-xs font-medium text-emerald-800 hover:underline"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="border border-slate-200 rounded-xl bg-white p-5 sm:p-6 space-y-5">
        {error && (
          <div className="p-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg" role="alert">
            {error}
          </div>
        )}

        <div>
          <label htmlFor="recv-product" className="block text-sm font-medium text-slate-800">
            Product <span className="text-red-700">*</span>
          </label>
          <select
            id="recv-product"
            required
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
            className="mt-1.5 w-full min-h-[46px] px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900"
          >
            {activeProducts.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.code}) — On hand: {p.currentQuantity}
              </option>
            ))}
          </select>
          {selectedProduct && (
            <p className="mt-1.5 text-xs text-slate-500">
              {selectedProduct.color} · {selectedProduct.inkType} · Current balance:{' '}
              <span className="font-mono font-semibold text-slate-800 tabular-nums">
                {selectedProduct.currentQuantity}
              </span>{' '}
              {selectedProduct.unit}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="recv-qty" className="block text-sm font-medium text-slate-800">
              Quantity received <span className="text-red-700">*</span>
            </label>
            <input
              id="recv-qty"
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              required
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              placeholder="e.g., 10"
              className="mt-1.5 w-full min-h-[46px] px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono tabular-nums text-slate-900 placeholder:text-slate-400"
            />
          </div>

          <div>
            <label htmlFor="recv-date" className="block text-sm font-medium text-slate-800">
              Date received <span className="text-red-700">*</span>
            </label>
            <input
              id="recv-date"
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-1.5 w-full min-h-[46px] px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono tabular-nums text-slate-900"
            />
          </div>
        </div>

        {selectedProduct && projectedBalance !== null && (
          <div className="px-3.5 py-2.5 bg-emerald-50/70 border border-emerald-200 rounded-lg flex items-center justify-between text-sm">
            <span className="text-emerald-900">Balance after reception</span>
            <span className="font-mono font-semibold text-emerald-800 tabular-nums">
              {selectedProduct.currentQuantity} + {parsedQty} = {projectedBalance} {selectedProduct.unit}
            </span>
          </div>
        )}

        <div>
          <label htmlFor="recv-supplier" className="block text-sm font-medium text-slate-800">
            Supplier / requisition department <span className="text-red-700">*</span>
          </label>
          <input
            id="recv-supplier"
            type="text"
            required
            value={supplier}
            onChange={(e) => setSupplier(e.target.value)}
            placeholder="e.g., OfficePrint Supplies Ltd or Central Procurement"
            className="mt-1.5 w-full min-h-[46px] px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400"
          />
        </div>

        <div>
          <label htmlFor="recv-ref" className="block text-sm font-medium text-slate-800">
            Purchase or requisition reference (optional)
          </label>
          <input
            id="recv-ref"
            type="text"
            value={referenceNumber}
            onChange={(e) => setReferenceNumber(e.target.value)}
            placeholder="e.g., PO-2026-0412"
            className="mt-1.5 w-full min-h-[46px] px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono text-slate-900 placeholder:text-slate-400"
          />
        </div>

        <div>
          <label htmlFor="recv-remarks" className="block text-sm font-medium text-slate-800">
            Remarks (optional)
          </label>
          <textarea
            id="recv-remarks"
            rows={2}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="Delivery note details, batch number, or storage shelf"
            className="mt-1.5 w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 resize-none"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full min-h-[48px] px-5 flex items-center justify-center gap-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors disabled:opacity-60"
        >
          <ArrowDownToLine className="w-4 h-4" />
          <span>{submitting ? 'Recording reception...' : 'Record stock reception'}</span>
        </button>
      </form>
    </div>
  );
}
