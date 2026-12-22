import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import {
  COMMON_COLORS,
  COMMON_UNITS,
  INK_TYPES,
  type InkType,
  type Product,
  type ProductGroup,
  type ProductInput,
} from '../types/inventory';
import { parseNonNegativeInt } from '../utils/format';

interface ProductFormModalProps {
  open: boolean;
  editingProduct: Product | null;
  groups: ProductGroup[];
  defaultUnit: string;
  defaultMinThreshold: number;
  onClose: () => void;
  onManageGroups?: () => void;
  onSubmit: (data: ProductInput, productId?: string) => Promise<void>;
}

export function ProductFormModal({
  open,
  editingProduct,
  groups,
  defaultUnit,
  defaultMinThreshold,
  onClose,
  onManageGroups,
  onSubmit,
}: ProductFormModalProps) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [inkType, setInkType] = useState<InkType>('Toner Cartridge');
  const [color, setColor] = useState('Black');
  const [groupId, setGroupId] = useState('');
  const [compatiblePrinter, setCompatiblePrinter] = useState('');
  const [unit, setUnit] = useState(defaultUnit);
  const [initialQuantity, setInitialQuantity] = useState('0');
  const [minThreshold, setMinThreshold] = useState(String(defaultMinThreshold));
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSaving(false);
    if (editingProduct) {
      setName(editingProduct.name);
      setCode(editingProduct.code);
      setInkType(editingProduct.inkType);
      setColor(editingProduct.color);
      setGroupId(editingProduct.groupId ?? '');
      setCompatiblePrinter(editingProduct.compatiblePrinter);
      setUnit(editingProduct.unit);
      setInitialQuantity(String(editingProduct.currentQuantity));
      setMinThreshold(String(editingProduct.minStockThreshold));
      setDescription(editingProduct.description ?? '');
    } else {
      setName('');
      setCode('');
      setInkType('Toner Cartridge');
      setColor('Black');
      setGroupId('');
      setCompatiblePrinter('');
      setUnit(defaultUnit);
      setInitialQuantity('0');
      setMinThreshold(String(defaultMinThreshold));
      setDescription('');
    }
  }, [open, editingProduct, defaultUnit, defaultMinThreshold]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, saving, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Product name is required.');
      return;
    }
    if (!code.trim()) {
      setError('Product code / cartridge reference is required.');
      return;
    }
    if (!color.trim()) {
      setError('Color is required.');
      return;
    }
    if (!compatiblePrinter.trim()) {
      setError('Compatible printer model is required.');
      return;
    }
    if (!unit.trim()) {
      setError('Unit of measurement is required.');
      return;
    }

    const parsedMin = parseNonNegativeInt(minThreshold);
    if (parsedMin === null) {
      setError('Minimum stock threshold must be 0 or a positive whole number.');
      return;
    }

    let parsedInitial = 0;
    if (!editingProduct) {
      const val = parseNonNegativeInt(initialQuantity);
      if (val === null) {
        setError('Initial quantity must be 0 or a positive whole number.');
        return;
      }
      parsedInitial = val;
    }

    setSaving(true);
    try {
      await onSubmit(
        {
          name: name.trim(),
          code: code.trim().toUpperCase(),
          inkType,
          color: color.trim(),
          compatiblePrinter: compatiblePrinter.trim(),
          unit: unit.trim(),
          minStockThreshold: parsedMin,
          description: description.trim(),
          groupId: groupId || undefined,
          initialQuantity: parsedInitial,
        },
        editingProduct?.id,
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save product.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-form-title"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        className="w-full sm:max-w-xl max-h-[92vh] flex flex-col bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <h2 id="product-form-title" className="text-lg font-semibold text-slate-900">
            {editingProduct ? 'Edit product' : 'Add ink product'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-lg"
            aria-label="Close form"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {error && (
            <div className="p-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg" role="alert">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="prod-name" className="block text-sm font-medium text-slate-800">
              Product name <span className="text-red-700">*</span>
            </label>
            <input
              id="prod-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., HP 58X High-Yield Black Toner"
              className="mt-1.5 w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prod-code" className="block text-sm font-medium text-slate-800">
                Product code / reference <span className="text-red-700">*</span>
              </label>
              <input
                id="prod-code"
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g., CF258X"
                className="mt-1.5 w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono uppercase text-slate-900 placeholder:text-slate-400"
              />
            </div>

            <div>
              <label htmlFor="prod-ink-type" className="block text-sm font-medium text-slate-800">
                Ink type <span className="text-red-700">*</span>
              </label>
              <select
                id="prod-ink-type"
                value={inkType}
                onChange={(e) => setInkType(e.target.value as InkType)}
                className="mt-1.5 w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900"
              >
                {INK_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prod-color" className="block text-sm font-medium text-slate-800">
                Color <span className="text-red-700">*</span>
              </label>
              <input
                id="prod-color"
                type="text"
                required
                list="ink-color-options"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="Black, Cyan, Magenta..."
                className="mt-1.5 w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400"
              />
              <datalist id="ink-color-options">
                {COMMON_COLORS.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="prod-unit" className="block text-sm font-medium text-slate-800">
                Unit of measurement <span className="text-red-700">*</span>
              </label>
              <input
                id="prod-unit"
                type="text"
                required
                list="ink-unit-options"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="cartridge, bottle, pcs..."
                className="mt-1.5 w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400"
              />
              <datalist id="ink-unit-options">
                {COMMON_UNITS.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="prod-group" className="block text-sm font-medium text-slate-800">
                Group (optional)
              </label>
              {onManageGroups && (
                <button
                  type="button"
                  onClick={onManageGroups}
                  className="text-xs font-medium text-[#0F2942] hover:underline"
                >
                  Manage groups
                </button>
              )}
            </div>
            <select
              id="prod-group"
              value={groupId}
              onChange={(e) => setGroupId(e.target.value)}
              className="mt-1.5 w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900"
            >
              <option value="">No group (ungrouped)</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="prod-printer" className="block text-sm font-medium text-slate-800">
              Compatible printer model <span className="text-red-700">*</span>
            </label>
            <input
              id="prod-printer"
              type="text"
              required
              value={compatiblePrinter}
              onChange={(e) => setCompatiblePrinter(e.target.value)}
              placeholder="e.g., HP LaserJet Pro M404dn / M428fdw"
              className="mt-1.5 w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="prod-qty" className="block text-sm font-medium text-slate-800">
                {editingProduct ? 'Current quantity' : 'Opening quantity'}
              </label>
              <input
                id="prod-qty"
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                disabled={Boolean(editingProduct)}
                value={initialQuantity}
                onChange={(e) => setInitialQuantity(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono tabular-nums text-slate-900 disabled:bg-slate-100 disabled:text-slate-500"
              />
              {editingProduct ? (
                <p className="mt-1 text-xs text-slate-500">Adjust via Receive or Issue stock.</p>
              ) : (
                <p className="mt-1 text-xs text-slate-500">Creates opening record if &gt; 0.</p>
              )}
            </div>

            <div>
              <label htmlFor="prod-min" className="block text-sm font-medium text-slate-800">
                Minimum threshold <span className="text-red-700">*</span>
              </label>
              <input
                id="prod-min"
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                required
                value={minThreshold}
                onChange={(e) => setMinThreshold(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono tabular-nums text-slate-900"
              />
            </div>
          </div>

          <div>
            <label htmlFor="prod-desc" className="block text-sm font-medium text-slate-800">
              Description (optional)
            </label>
            <textarea
              id="prod-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Page yield, shelf location, or handling notes"
              className="mt-1.5 w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 resize-none"
            />
          </div>

          <div className="pt-2 pb-safe flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0F2942] hover:bg-[#173A5C] rounded-lg whitespace-nowrap disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingProduct ? 'Save changes' : 'Add product'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
