import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  DatabaseBackup,
  Package,
} from 'lucide-react';
import type { NavTab, Product, SettingsMap, StockMovement } from '../types/inventory';
import { formatDate, getCurrentMonthPrefix, getStockStatus } from '../utils/format';

interface DashboardViewProps {
  products: Product[];
  movements: StockMovement[];
  settings: SettingsMap;
  onNavigate: (tab: NavTab) => void;
  onQuickReceive: (productId?: string) => void;
  onQuickIssue: (productId?: string) => void;
}

export function DashboardView({
  products,
  movements,
  settings,
  onNavigate,
  onQuickReceive,
  onQuickIssue,
}: DashboardViewProps) {
  const activeProducts = products.filter((p) => p.active);
  const totalAvailableUnits = activeProducts.reduce((sum, p) => sum + p.currentQuantity, 0);
  const outOfStockProducts = activeProducts.filter((p) => p.currentQuantity <= 0);
  const lowStockProducts = activeProducts.filter(
    (p) => p.currentQuantity > 0 && p.currentQuantity <= p.minStockThreshold,
  );

  const monthPrefix = getCurrentMonthPrefix();
  const receivedThisMonth = movements
    .filter((m) => m.type === 'receive' && m.date.startsWith(monthPrefix))
    .reduce((sum, m) => sum + m.quantity, 0);
  const issuedThisMonth = movements
    .filter((m) => m.type === 'issue' && m.date.startsWith(monthPrefix))
    .reduce((sum, m) => sum + m.quantity, 0);

  const recentMovements = [...movements]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 6);

  const alertProducts = [...outOfStockProducts, ...lowStockProducts].slice(0, 5);

  const currentMonthLabel = new Date().toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="space-y-6">
      {/* Primary Action Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900">
            Inventory overview
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Offline local stock ledger · {currentMonthLabel}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => onQuickReceive()}
            className="min-h-[48px] px-4 flex items-center justify-center gap-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <ArrowDownToLine className="w-4 h-4 shrink-0" />
            <span>Receive stock</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickIssue()}
            className="min-h-[48px] px-4 flex items-center justify-center gap-2 text-sm font-semibold text-white bg-[#0F2942] hover:bg-[#173A5C] rounded-lg transition-colors whitespace-nowrap"
          >
            <ArrowUpFromLine className="w-4 h-4 shrink-0" />
            <span>Issue stock</span>
          </button>
        </div>
      </div>

      {/* KPI Metrics Grid */}
      <section aria-label="Inventory summary metrics" className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4">
        <div className="border border-slate-200 rounded-xl p-4 bg-white">
          <p className="text-xs font-medium text-slate-500">Registered ink products</p>
          <p className="mt-2 text-2xl sm:text-3xl font-semibold text-slate-900 tabular-nums font-mono">
            {activeProducts.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {products.length - activeProducts.length > 0
              ? `${products.length - activeProducts.length} inactive`
              : 'All active'}
          </p>
        </div>

        <div className="border border-slate-200 rounded-xl p-4 bg-white">
          <p className="text-xs font-medium text-slate-500">Total available stock</p>
          <p className="mt-2 text-2xl sm:text-3xl font-semibold text-[#0F2942] tabular-nums font-mono">
            {totalAvailableUnits}
          </p>
          <p className="mt-1 text-xs text-slate-500">Units on hand</p>
        </div>

        <div className="border border-amber-200 bg-amber-50/50 rounded-xl p-4">
          <p className="text-xs font-medium text-amber-900">Low-stock products</p>
          <p className="mt-2 text-2xl sm:text-3xl font-semibold text-amber-800 tabular-nums font-mono">
            {lowStockProducts.length}
          </p>
          <p className="mt-1 text-xs text-amber-800">At or below minimum</p>
        </div>

        <div className="border border-red-200 bg-red-50/50 rounded-xl p-4">
          <p className="text-xs font-medium text-red-900">Out-of-stock products</p>
          <p className="mt-2 text-2xl sm:text-3xl font-semibold text-red-700 tabular-nums font-mono">
            {outOfStockProducts.length}
          </p>
          <p className="mt-1 text-xs text-red-700">Needs immediate reorder</p>
        </div>

        <div className="border border-slate-200 rounded-xl p-4 bg-white">
          <p className="text-xs font-medium text-slate-500">Received this month</p>
          <p className="mt-2 text-2xl sm:text-3xl font-semibold text-emerald-700 tabular-nums font-mono">
            +{receivedThisMonth}
          </p>
          <p className="mt-1 text-xs text-slate-500">Incoming units</p>
        </div>

        <div className="border border-slate-200 rounded-xl p-4 bg-white">
          <p className="text-xs font-medium text-slate-500">Issued this month</p>
          <p className="mt-2 text-2xl sm:text-3xl font-semibold text-red-700 tabular-nums font-mono">
            -{issuedThisMonth}
          </p>
          <p className="mt-1 text-xs text-slate-500">Outgoing units</p>
        </div>
      </section>

      {/* Alerts + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Low / Out of Stock List */}
        <section className="lg:col-span-5 border border-slate-200 rounded-xl bg-white overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>Reorder attention</span>
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-medium text-[#0F2942] hover:underline whitespace-nowrap"
            >
              View inventory
            </button>
          </div>

          {alertProducts.length === 0 ? (
            <div className="p-6 text-sm text-slate-500">
              {activeProducts.length === 0
                ? 'No products registered yet. Add your first cartridge from Inventory or restore a JSON backup.'
                : 'All active products are currently above their minimum stock thresholds.'}
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {alertProducts.map((product) => {
                const status = getStockStatus(
                  product.currentQuantity,
                  product.minStockThreshold,
                  product.active,
                );
                return (
                  <li key={product.id} className="px-4 py-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{product.name}</p>
                      <p className="mt-0.5 text-xs text-slate-500 truncate">
                        <span className="font-mono">{product.code}</span>
                        <span aria-hidden="true"> · </span>
                        <span
                          className={
                            status.tone === 'out' ? 'text-red-700 font-medium' : 'text-amber-800 font-medium'
                          }
                        >
                          {status.label}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span className="tabular-nums">Min {product.minStockThreshold}</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`text-base font-semibold font-mono tabular-nums ${
                          status.tone === 'out' ? 'text-red-700' : 'text-amber-800'
                        }`}
                      >
                        {product.currentQuantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onQuickReceive(product.id)}
                        className="min-h-[38px] px-3 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 whitespace-nowrap"
                      >
                        Receive
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Recent Transactions */}
        <section className="lg:col-span-7 border border-slate-200 rounded-xl bg-white overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-900">Recent transactions</h3>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs font-medium text-[#0F2942] hover:underline flex items-center gap-1 whitespace-nowrap"
            >
              <span>Full history</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {recentMovements.length === 0 ? (
            <div className="p-8 text-center">
              <Package className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="mt-2 text-sm text-slate-600">No stock movements recorded yet.</p>
              <button
                type="button"
                onClick={() => onQuickReceive()}
                className="mt-4 min-h-[42px] px-4 text-sm font-medium text-white bg-[#0F2942] rounded-lg hover:bg-[#173A5C]"
              >
                Record first reception
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {recentMovements.map((mov) => {
                const isReceive = mov.type === 'receive';
                return (
                  <li key={mov.id} className="px-4 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {mov.productName}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 truncate">
                        <span className={isReceive ? 'text-emerald-700 font-medium' : 'text-red-700 font-medium'}>
                          {isReceive ? 'Received' : 'Issued'}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span className="tabular-nums">{formatDate(mov.date, settings.dateFormat)}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{mov.party}</span>
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p
                        className={`text-sm font-semibold font-mono tabular-nums ${
                          isReceive ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {isReceive ? '+' : '-'}
                        {mov.quantity}
                      </p>
                      <p className="text-xs text-slate-500 font-mono tabular-nums">
                        Bal {mov.newBalance}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Quiet Backup Shortcut */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-4 py-3.5 bg-[#F8FAFC] border border-slate-200 rounded-xl">
        <div className="flex items-center gap-3 min-w-0">
          <DatabaseBackup className="w-5 h-5 text-[#0F2942] shrink-0" />
          <p className="text-sm text-slate-700">
            All records are stored locally in IndexedDB on this device. Export a JSON backup regularly.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('settings')}
          className="min-h-[42px] px-4 text-sm font-medium text-[#0F2942] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
        >
          Backup & restore
        </button>
      </div>
    </div>
  );
}
