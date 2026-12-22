import { useEffect, useState } from 'react';
import { ArrowDownToLine, FileSpreadsheet, FileText, X } from 'lucide-react';
import type { Product, ProductGroup } from '../types/inventory';
import { formatQuantityWithUnit, getColorHex } from '../utils/format';
import { exportStockAlertExcel, exportStockAlertPdf } from '../services/exports';

interface StockAlertModalProps {
  open: boolean;
  kind: 'out' | 'low';
  products: Product[];
  groups: ProductGroup[];
  organizationName: string;
  onClose: () => void;
  onQuickReceive: (productId: string) => void;
}

export function StockAlertModal({
  open,
  kind,
  products,
  groups,
  organizationName,
  onClose,
  onQuickReceive,
}: StockAlertModalProps) {
  const [exporting, setExporting] = useState<'excel' | 'pdf' | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!open) {
      setFeedback(null);
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const groupMap = new Map(groups.map((g) => [g.id, g.name]));
  const isOut = kind === 'out';
  const title = isOut ? 'Out-of-stock products' : 'Low-stock products';
  const subtitle = isOut
    ? 'All active items with zero units available'
    : 'All active items at or below minimum stock limit';

  const handleExportExcel = async () => {
    setExporting('excel');
    setFeedback(null);
    try {
      const res = await exportStockAlertExcel(kind, products, groups, organizationName);
      setFeedback({ tone: 'ok', text: res.message });
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to export Excel report.',
      });
    } finally {
      setExporting(null);
    }
  };

  const handleExportPdf = async () => {
    setExporting('pdf');
    setFeedback(null);
    try {
      const res = await exportStockAlertPdf(kind, products, groups, organizationName);
      setFeedback({ tone: 'ok', text: res.message });
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to export PDF report.',
      });
    } finally {
      setExporting(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 animate-ink-backdrop sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stock-alert-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[90vh] bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 flex flex-col animate-ink-sheet pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
          <div>
            <h2
              id="stock-alert-modal-title"
              className="text-base sm:text-lg font-semibold text-slate-900"
            >
              {title}
              <span
                className={`ml-2 text-sm font-mono tabular-nums ${
                  isOut ? 'text-red-700' : 'text-amber-700'
                }`}
              >
                ({products.length})
              </span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] -mr-2 -mt-1 flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
            aria-label="Close list"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Export actions */}
        <div className="px-5 py-3 bg-[#F8FAFC] border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <span className="text-xs text-slate-600">
            Requisition exports ({products.length} {products.length === 1 ? 'item' : 'items'})
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={exporting !== null || products.length === 0}
              onClick={() => void handleExportExcel()}
              className="min-h-[38px] px-3 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 bg-white border border-emerald-200 rounded-lg hover:bg-emerald-50 disabled:opacity-50 transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {exporting === 'excel' ? 'Preparing...' : 'Excel (.xlsx)'}
            </button>
            <button
              type="button"
              disabled={exporting !== null || products.length === 0}
              onClick={() => void handleExportPdf()}
              className="min-h-[38px] px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#0F2942] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors"
            >
              <FileText className="w-3.5 h-3.5" />
              {exporting === 'pdf' ? 'Preparing...' : 'PDF'}
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`px-5 py-2.5 text-xs border-b shrink-0 ${
              feedback.tone === 'ok'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-100'
                : 'bg-red-50 text-red-800 border-red-100'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Complete product list (not capped at 5) */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {products.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <p className="text-sm font-medium text-slate-700">
                {isOut ? 'No out-of-stock products' : 'No low-stock products'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                All active products are currently above this threshold.
              </p>
            </div>
          ) : (
            products.map((product) => {
              const groupName = product.groupId ? groupMap.get(product.groupId) : undefined;
              const hex = getColorHex(product.color);
              return (
                <div
                  key={product.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/70"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-slate-300/80 shrink-0 mt-1"
                      style={{ backgroundColor: hex }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {product.name}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 truncate">
                        <span className="font-mono">{product.code}</span>
                        <span> · {product.color}</span>
                        {groupName ? <span> · {groupName}</span> : null}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        <span
                          className={`font-semibold tabular-nums ${
                            isOut ? 'text-red-700' : 'text-amber-700'
                          }`}
                        >
                          {formatQuantityWithUnit(product.currentQuantity, product.unit)}
                        </span>
                        <span> · Min limit {product.minStockThreshold}</span>
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onQuickReceive(product.id);
                    }}
                    className="min-h-[38px] px-3 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 shrink-0 whitespace-nowrap"
                  >
                    <ArrowDownToLine className="w-3.5 h-3.5" />
                    Receive
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
