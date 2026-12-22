import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, ArrowUpFromLine, CheckCircle2, Package } from 'lucide-react';
import type { IssueStockInput, NavTab, Product, SettingsMap, StockMovement } from '../types/inventory';
import { formatDate, getTodayLocal, parsePositiveInt } from '../utils/format';
import { generateId } from '../utils/id';

interface IssueStockViewProps {
  products: Product[];
  settings: SettingsMap;
  initialProductId?: string;
  onIssue: (input: IssueStockInput) => Promise<{ product: Product; movement: StockMovement }>;
  onNavigate: (tab: NavTab) => void;
}

export function IssueStockView({
  products,
  settings,
  initialProductId,
  onIssue,
  onNavigate,
}: IssueStockViewProps) {
  const activeProducts = useMemo(
    () => products.filter((p) => p.active).sort((a, b) => a.name.localeCompare(b.name)),
    [products],
  );

  const [productId, setProductId] = useState(initialProductId ?? '');
  const [quantity, setQuantity] = useState('');
  const [date, setDate] = useState(getTodayLocal());
  const [requestedBy, setRequestedBy] = useState('');
  const [department, setDepartment] = useState('');
  const [printerModel, setPrinterModel] = useState('');
  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState<{
    product: Product;
    movement: StockMovement;
  } | null>(null);

  const requestIdRef = useRef<string>(generateId());

  useEffect(() => {
    if (initialProductId && activeProducts.some((p) => p.id === initialProductId)) {
      setProductId(initialProductId);
    } else if (!productId && activeProducts.length > 0) {
      const firstInStock = activeProducts.find((p) => p.currentQuantity > 0) ?? activeProducts[0];
      setProductId(firstInStock.id);
    }
  }, [initialProductId, activeProducts, productId]);

  const selectedProduct = activeProducts.find((p) => p.id === productId);
  const parsedQty = parsePositiveInt(quantity);
  const isInsufficient =
    selectedProduct !== undefined &&
    parsedQty !== null &&
    parsedQty > selectedProduct.currentQuantity;
  const projectedBalance =
    selectedProduct && parsedQty !== null && !isInsufficient
      ? selectedProduct.currentQuantity - parsedQty
      : null;

  const handleProductChange = (nextId: string) => {
    setProductId(nextId);
    setError(null);
    const nextProd = activeProducts.find((p) => p.id === nextId);
    if (nextProd && !printerModel.trim()) {
      setPrinterModel(nextProd.compatiblePrinter.split('/')[0].trim());
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    if (!selectedProduct) {
      setError('Please select a product.');
      return;
    }
    if (parsedQty === null) {
      setError('Quantity issued must be a positive whole number.');
      return;
    }
    if (parsedQty > selectedProduct.currentQuantity) {
      setError(
        `Insufficient stock for ${selectedProduct.name}. Available: ${selectedProduct.currentQuantity}, requested: ${parsedQty}.`,
      );
      return;
    }
    if (!date) {
      setError('Please enter the date issued.');
      return;
    }
    if (!requestedBy.trim()) {
      setError('Requested by / recipient is required.');
      return;
    }
    if (!department.trim()) {
      setError('Department or destination is required.');
      return;
    }
    if (!printerModel.trim()) {
      setError('Printer model is required.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await onIssue({
        productId: selectedProduct.id,
        quantity: parsedQty,
        date,
        requestedBy: requestedBy.trim(),
        department: department.trim(),
        printerModel: printerModel.trim(),
        remarks: remarks.trim(),
        clientRequestId: requestIdRef.current,
      });

      setConfirmation(result);
      requestIdRef.current = generateId();
      setQuantity('');
      setRequestedBy('');
      setDepartment('');
      setPrinterModel('');
      setRemarks('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record stock issuance.');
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
          Register an ink product and receive stock before issuing supplies.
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
        <h2 className="text-xl font-semibold tracking-tight text-slate-900">Issue stock</h2>
        <p className="mt-0.5 text-sm text-slate-500">
          Deduct ink or toner issued to a recipient. Insufficient-stock requests are always rejected.
        </p>
      </div>

      {confirmation && (
        <div
          className="border border-slate-300 bg-[#F0F5FA] rounded-xl p-4 space-y-3"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-[#0F2942] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">
                Stock issuance recorded
              </p>
              <p className="mt-1 text-sm text-slate-700">
                Issued <span className="font-mono font-semibold text-red-700">{confirmation.movement.quantity}</span>{' '}
                {confirmation.product.unit} of {confirmation.product.name} (
                <span className="font-mono">{confirmation.product.code}</span>) to{' '}
                {confirmation.movement.party}. Remaining balance:{' '}
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  {confirmation.movement.newBalance}
                </span>{' '}
                (was <span className="font-mono tabular-nums">{confirmation.movement.previousBalance}</span>).
              </p>
              <p className="mt-1 text-xs text-slate-600 font-mono">
                {confirmation.movement.txId} · {formatDate(confirmation.movement.date, settings.dateFormat)}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pl-8">
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="min-h-[38px] px-3 text-xs font-medium text-[#0F2942] bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              View in history
            </button>
            <button
              type="button"
              onClick={() => setConfirmation(null)}
              className="min-h-[38px] px-3 text-xs font-medium text-slate-700 hover:underline"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="border border-slate-200 rounded-xl bg-white p-5 sm:p-6 space-y-5">
        {error && (
          <div
            className="p-3 flex items-start gap-2.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg"
            role="alert"
          >
            <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label htmlFor="iss-product" className="block text-sm font-medium text-slate-800">
            Product <span className="text-red-700">*</span>
          </label>
          <select
            id="iss-product"
            required
            value={productId}
            onChange={(e) => handleProductChange(e.target.value)}
            className="mt-1.5 w-full min-h-[46px] px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900"
          >
            {activeProducts.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.code}) — Available: {p.currentQuantity}
              </option>
            ))}
          </select>
          {selectedProduct && (
            <p className="mt-1.5 text-xs text-slate-500">
              {selectedProduct.color} · {selectedProduct.inkType} · Available stock:{' '}
              <span
                className={`font-mono font-semibold tabular-nums ${
                  selectedProduct.currentQuantity <= 0
                    ? 'text-red-700'
                    : selectedProduct.currentQuantity <= selectedProduct.minStockThreshold
                      ? 'text-amber-800'
                      : 'text-slate-900'
                }`}
              >
                {selectedProduct.currentQuantity}
              </span>{' '}
              {selectedProduct.unit}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="iss-qty" className="block text-sm font-medium text-slate-800">
              Quantity issued <span className="text-red-700">*</span>
            </label>
            <input
              id="iss-qty"
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              required
              value={quantity}
              onChange={(e) => {
                setQuantity(e.target.value);
                setError(null);
              }}
              placeholder="e.g., 3"
              className={`mt-1.5 w-full min-h-[46px] px-3 py-2 border rounded-lg bg-white font-mono tabular-nums text-slate-900 placeholder:text-slate-400 ${
                isInsufficient ? 'border-red-500' : 'border-slate-300'
              }`}
            />
          </div>

          <div>
            <label htmlFor="iss-date" className="block text-sm font-medium text-slate-800">
              Date issued <span className="text-red-700">*</span>
            </label>
            <input
              id="iss-date"
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-1.5 w-full min-h-[46px] px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono tabular-nums text-slate-900"
            />
          </div>
        </div>

        {isInsufficient && selectedProduct && (
          <div className="px-3.5 py-2.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            <span>
              Insufficient stock: only{' '}
              <span className="font-mono font-semibold">{selectedProduct.currentQuantity}</span>{' '}
              {selectedProduct.unit} available. Requested{' '}
              <span className="font-mono font-semibold">{parsedQty}</span>.
            </span>
          </div>
        )}

        {selectedProduct && projectedBalance !== null && (
          <div
            className={`px-3.5 py-2.5 border rounded-lg flex items-center justify-between text-sm ${
              projectedBalance === 0
                ? 'bg-red-50/70 border-red-200 text-red-900'
                : projectedBalance <= selectedProduct.minStockThreshold
                  ? 'bg-amber-50/70 border-amber-200 text-amber-900'
                  : 'bg-[#F8FAFC] border-slate-200 text-slate-800'
            }`}
          >
            <span>
              Remaining after issuance
              {projectedBalance === 0
                ? ' (will be out of stock)'
                : projectedBalance <= selectedProduct.minStockThreshold
                  ? ' (low stock warning)'
                  : ''}
            </span>
            <span className="font-mono font-semibold tabular-nums">
              {selectedProduct.currentQuantity} - {parsedQty} = {projectedBalance} {selectedProduct.unit}
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="iss-recipient" className="block text-sm font-medium text-slate-800">
              Requested by / recipient <span className="text-red-700">*</span>
            </label>
            <input
              id="iss-recipient"
              type="text"
              required
              value={requestedBy}
              onChange={(e) => setRequestedBy(e.target.value)}
              placeholder="e.g., Daniel Okafor"
              className="mt-1.5 w-full min-h-[46px] px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400"
            />
          </div>

          <div>
            <label htmlFor="iss-dept" className="block text-sm font-medium text-slate-800">
              Department or destination <span className="text-red-700">*</span>
            </label>
            <input
              id="iss-dept"
              type="text"
              required
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder="e.g., Finance & Accounting"
              className="mt-1.5 w-full min-h-[46px] px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400"
            />
          </div>
        </div>

        <div>
          <label htmlFor="iss-printer" className="block text-sm font-medium text-slate-800">
            Printer model <span className="text-red-700">*</span>
          </label>
          <input
            id="iss-printer"
            type="text"
            required
            value={printerModel}
            onChange={(e) => setPrinterModel(e.target.value)}
            placeholder={
              selectedProduct
                ? `e.g., ${selectedProduct.compatiblePrinter}`
                : 'Target printer model'
            }
            className="mt-1.5 w-full min-h-[46px] px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400"
          />
        </div>

        <div>
          <label htmlFor="iss-remarks" className="block text-sm font-medium text-slate-800">
            Remarks (optional)
          </label>
          <textarea
            id="iss-remarks"
            rows={2}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="Reason for replacement or print room ticket"
            className="mt-1.5 w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 resize-none"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full min-h-[48px] px-5 flex items-center justify-center gap-2 text-sm font-semibold text-white bg-[#0F2942] hover:bg-[#173A5C] rounded-lg transition-colors disabled:opacity-60"
        >
          <ArrowUpFromLine className="w-4 h-4" />
          <span>{submitting ? 'Recording issuance...' : 'Issue stock'}</span>
        </button>
      </form>
    </div>
  );
}
