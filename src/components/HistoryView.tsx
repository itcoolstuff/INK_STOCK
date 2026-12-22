import { useMemo, useState } from 'react';
import { History, RotateCcw, Search } from 'lucide-react';
import type { MovementType, Product, SettingsMap, StockMovement } from '../types/inventory';
import { formatDate } from '../utils/format';

interface HistoryViewProps {
  products: Product[];
  movements: StockMovement[];
  settings: SettingsMap;
}

export function HistoryView({ products, movements, settings }: HistoryViewProps) {
  const [productFilter, setProductFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState<'all' | MovementType>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');

  const productOptions = useMemo(
    () => [...products].sort((a, b) => a.name.localeCompare(b.name)),
    [products],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...movements]
      .filter((m) => {
        if (productFilter !== 'all' && m.productId !== productFilter) return false;
        if (typeFilter !== 'all' && m.type !== typeFilter) return false;
        if (dateFrom && m.date < dateFrom) return false;
        if (dateTo && m.date > dateTo) return false;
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
  }, [movements, productFilter, typeFilter, dateFrom, dateTo, search]);

  const totals = useMemo(() => {
    let received = 0;
    let issued = 0;
    for (const m of filtered) {
      if (m.type === 'receive') received += m.quantity;
      else issued += m.quantity;
    }
    return { received, issued };
  }, [filtered]);

  const hasFilters =
    productFilter !== 'all' || typeFilter !== 'all' || dateFrom !== '' || dateTo !== '' || search !== '';

  const resetFilters = () => {
    setProductFilter('all');
    setTypeFilter('all');
    setDateFrom('');
    setDateTo('');
    setSearch('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            Movement history
          </h2>
          <p className="mt-0.5 text-sm text-slate-500 tabular-nums">
            {filtered.length} {filtered.length === 1 ? 'record' : 'records'} shown ·{' '}
            <span className="text-emerald-700 font-medium">+{totals.received} received</span> ·{' '}
            <span className="text-red-700 font-medium">-{totals.issued} issued</span>
          </p>
        </div>
        {hasFilters && (
          <button
            type="button"
            onClick={resetFilters}
            className="min-h-[38px] px-3 flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap self-start sm:self-auto"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Clear filters</span>
          </button>
        )}
      </div>

      {/* Filters */}
      <section aria-label="Movement history filters" className="border border-slate-200 rounded-xl p-4 bg-[#F8FAFC] space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ID, supplier, recipient, ref..."
              aria-label="Search transactions"
              className="w-full min-h-[42px] pl-9 pr-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400"
            />
          </div>

          <div className="md:col-span-4">
            <select
              value={productFilter}
              onChange={(e) => setProductFilter(e.target.value)}
              aria-label="Filter by product"
              className="w-full min-h-[42px] px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900"
            >
              <option value="all">All products</option>
              {productOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.code})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3 flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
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
                onClick={() => setTypeFilter(opt.id)}
                className={`flex-1 min-h-[34px] px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  typeFilter === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2">
            <label htmlFor="hist-from" className="text-xs font-medium text-slate-600 whitespace-nowrap">
              From
            </label>
            <input
              id="hist-from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="min-h-[40px] px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono text-xs text-slate-900"
            />
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2">
            <label htmlFor="hist-to" className="text-xs font-medium text-slate-600 whitespace-nowrap">
              To
            </label>
            <input
              id="hist-to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="min-h-[40px] px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono text-xs text-slate-900"
            />
          </div>
        </div>
      </section>

      {/* Ledger */}
      {filtered.length === 0 ? (
        <div className="border border-slate-200 rounded-xl p-10 text-center bg-white">
          <History className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="mt-2.5 text-sm font-medium text-slate-800">
            {movements.length === 0 ? 'No movement history yet' : 'No transactions match these filters'}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            {movements.length === 0
              ? 'Incoming receptions and outgoing issuances will appear here permanently.'
              : 'Clear or adjust the product, type, or date filters to view more records.'}
          </p>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden lg:block border border-slate-200 rounded-xl overflow-hidden bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-[#F8FAFC] text-xs font-semibold text-slate-600">
                    <th className="py-3 px-3">Transaction ID</th>
                    <th className="py-3 px-3">Date</th>
                    <th className="py-3 px-3">Product</th>
                    <th className="py-3 px-3">Type</th>
                    <th className="py-3 px-3 text-right">Qty</th>
                    <th className="py-3 px-3 text-right">Prev</th>
                    <th className="py-3 px-3 text-right">New</th>
                    <th className="py-3 px-3">Supplier / recipient</th>
                    <th className="py-3 px-3">Ref / printer</th>
                    <th className="py-3 px-3">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filtered.map((m) => {
                    const isReceive = m.type === 'receive';
                    return (
                      <tr key={m.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-3 font-mono text-slate-700 whitespace-nowrap">
                          {m.txId}
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {formatDate(m.date, settings.dateFormat)}
                        </td>
                        <td className="py-3 px-3 max-w-[200px]">
                          <p className="font-medium text-slate-900 truncate">{m.productName}</p>
                          <p className="font-mono text-[11px] text-slate-500">{m.productCode}</p>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className={isReceive ? 'font-semibold text-emerald-700' : 'font-semibold text-red-700'}>
                            {isReceive ? 'Received' : 'Issued'}
                          </span>
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                            isReceive ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {isReceive ? '+' : '-'}
                          {m.quantity}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-500">
                          {m.previousBalance}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                          {m.newBalance}
                        </td>
                        <td className="py-3 px-3 max-w-[160px]">
                          <p className="text-slate-800 truncate">{m.party}</p>
                          {m.department && (
                            <p className="text-[11px] text-slate-500 truncate">{m.department}</p>
                          )}
                        </td>
                        <td className="py-3 px-3 max-w-[140px] text-slate-600 truncate">
                          {isReceive ? m.referenceNumber || '—' : m.printerModel || '—'}
                        </td>
                        <td className="py-3 px-3 max-w-[160px] text-slate-500 truncate">
                          {m.remarks || '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile / Tablet Card Ledger */}
          <div className="lg:hidden space-y-3">
            {filtered.map((m) => {
              const isReceive = m.type === 'receive';
              return (
                <article key={m.id} className="border border-slate-200 rounded-xl p-4 bg-white space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {m.productName}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        <span className={isReceive ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'}>
                          {isReceive ? 'Received' : 'Issued'}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono tabular-nums">{formatDate(m.date, settings.dateFormat)}</span>
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p
                        className={`text-base font-semibold font-mono tabular-nums leading-none ${
                          isReceive ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {isReceive ? '+' : '-'}
                        {m.quantity}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
                        {m.previousBalance} → {m.newBalance}
                      </p>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-slate-100 text-xs text-slate-600 space-y-1">
                    <p>
                      <span className="text-slate-500">{isReceive ? 'Supplier:' : 'Recipient:'}</span>{' '}
                      <span className="text-slate-800 font-medium">{m.party}</span>
                      {m.department ? ` · ${m.department}` : ''}
                    </p>
                    {(m.referenceNumber || m.printerModel) && (
                      <p>
                        <span className="text-slate-500">
                          {isReceive ? 'Reference:' : 'Printer:'}
                        </span>{' '}
                        <span className={isReceive ? 'font-mono text-slate-800' : 'text-slate-800'}>
                          {isReceive ? m.referenceNumber : m.printerModel}
                        </span>
                      </p>
                    )}
                    {m.remarks && (
                      <p>
                        <span className="text-slate-500">Remarks:</span> {m.remarks}
                      </p>
                    )}
                    <p className="pt-0.5 font-mono text-[11px] text-slate-500">
                      {m.txId} · {m.productCode}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
