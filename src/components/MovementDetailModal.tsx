import { useEffect } from 'react';
import { ArrowDownLeft, ArrowUpRight, X } from 'lucide-react';
import type { Product, ProductGroup, SettingsMap, StockMovement } from '../types/inventory';
import { formatDate, formatDateTime, formatQuantityWithUnit, getColorHex } from '../utils/format';

interface MovementDetailModalProps {
  movement: StockMovement | null;
  products: Product[];
  groups: ProductGroup[];
  dateFormat: SettingsMap['dateFormat'];
  onClose: () => void;
}

export function MovementDetailModal({
  movement,
  products,
  groups,
  dateFormat,
  onClose,
}: MovementDetailModalProps) {
  useEffect(() => {
    if (!movement) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [movement, onClose]);

  if (!movement) return null;

  const product = products.find((p) => p.id === movement.productId);
  const groupName = product?.groupId
    ? groups.find((g) => g.id === product.groupId)?.name
    : undefined;
  const unit = product?.unit ?? 'cartridge';
  const isReceive = movement.type === 'receive';
  const colorHex = product ? getColorHex(product.color) : '#CBD5E1';

  const rows: Array<{ label: string; value: string; mono?: boolean }> = [
    { label: 'Transaction ID', value: movement.txId, mono: true },
    { label: 'Date', value: formatDate(movement.date, dateFormat) },
    { label: 'Recorded at', value: formatDateTime(movement.createdAt) },
    { label: 'Product code', value: movement.productCode, mono: true },
    ...(product ? [{ label: 'Color', value: product.color }] : []),
    ...(groupName ? [{ label: 'Group', value: groupName }] : []),
    {
      label: isReceive ? 'Supplier / Requisition Dept' : 'Requested by / Recipient',
      value: movement.party || '—',
    },
    ...(movement.department
      ? [{ label: 'Department / Destination', value: movement.department }]
      : []),
    ...(movement.printerModel
      ? [{ label: 'Printer model', value: movement.printerModel }]
      : []),
    ...(movement.referenceNumber
      ? [{ label: 'Reference number', value: movement.referenceNumber, mono: true }]
      : []),
    {
      label: 'Remarks',
      value: movement.remarks?.trim() || 'No remarks recorded',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 animate-ink-backdrop sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="movement-detail-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[90vh] bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 flex flex-col animate-ink-sheet pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                isReceive ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
              }`}
            >
              {isReceive ? (
                <ArrowDownLeft className="w-5 h-5" />
              ) : (
                <ArrowUpRight className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <p
                className={`text-xs font-semibold uppercase tracking-wide ${
                  isReceive ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {isReceive ? 'Stock received' : 'Stock issued'}
              </p>
              <h2
                id="movement-detail-title"
                className="text-base font-semibold text-slate-900 truncate flex items-center gap-2 mt-0.5"
              >
                <span
                  className="w-3 h-3 rounded-full border border-slate-300 shrink-0"
                  style={{ backgroundColor: colorHex }}
                  aria-hidden="true"
                />
                <span className="truncate">{movement.productName}</span>
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] -mr-2 -mt-1 flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
            aria-label="Close details"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Quantity & Balance strip */}
        <div className="px-5 py-4 bg-[#F8FAFC] border-b border-slate-200 grid grid-cols-2 gap-4 shrink-0">
          <div>
            <p className="text-xs text-slate-500">Quantity</p>
            <p
              className={`mt-1 text-xl font-semibold tabular-nums ${
                isReceive ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {isReceive ? '+' : '-'}
              {formatQuantityWithUnit(movement.quantity, unit)}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs text-slate-500">Balance change</p>
            <p className="mt-1 text-xl font-semibold text-slate-900 tabular-nums">
              {movement.previousBalance} → {movement.newBalance}
            </p>
          </div>
        </div>

        {/* Complete metadata */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          <dl className="divide-y divide-slate-100">
            {rows.map((row) => (
              <div key={row.label} className="py-2.5 flex items-start justify-between gap-4">
                <dt className="text-xs text-slate-500 shrink-0">{row.label}</dt>
                <dd
                  className={`text-sm text-slate-900 text-right break-words min-w-0 ${
                    row.mono ? 'font-mono text-xs pt-0.5' : ''
                  }`}
                >
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
