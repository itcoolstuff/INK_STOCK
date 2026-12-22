import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  ChevronRight,
  DatabaseBackup,
  Package,
} from 'lucide-react';
import type {
  NavTab,
  Product,
  ProductGroup,
  SettingsMap,
  StockMovement,
} from '../types/inventory';
import {
  formatDate,
  formatQuantityWithUnit,
  getColorHex,
  getStockStatus,
} from '../utils/format';
import { computeSupplyComparison, formatPeriodDelta } from '../utils/stats';

interface DashboardViewProps {
  products: Product[];
  movements: StockMovement[];
  groups: ProductGroup[];
  settings: SettingsMap;
  onNavigate: (tab: NavTab) => void;
  onQuickReceive: (productId?: string) => void;
  onQuickIssue: (productId?: string) => void;
  onOpenStockAlert: (kind: 'out' | 'low') => void;
  onOpenMovementDetail: (movement: StockMovement) => void;
}

export function DashboardView({
  products,
  movements,
  groups,
  settings,
  onNavigate,
  onQuickReceive,
  onQuickIssue,
  onOpenStockAlert,
  onOpenMovementDetail,
}: DashboardViewProps) {
  const activeProducts = useMemo(() => products.filter((p) => p.active), [products]);
  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const groupMap = useMemo(() => new Map(groups.map((g) => [g.id, g.name])), [groups]);

  const totalAvailableUnits = activeProducts.reduce((sum, p) => sum + p.currentQuantity, 0);
  const outOfStockProducts = useMemo(
    () =>
      activeProducts
        .filter((p) => p.currentQuantity <= 0)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [activeProducts],
  );
  const lowStockProducts = useMemo(
    () =>
      activeProducts
        .filter((p) => p.currentQuantity > 0 && p.currentQuantity <= p.minStockThreshold)
        .sort((a, b) => a.currentQuantity - b.currentQuantity || a.name.localeCompare(b.name)),
    [activeProducts],
  );

  const supply = useMemo(
    () => computeSupplyComparison(movements, products),
    [movements, products],
  );

  const recentMovements = useMemo(
    () =>
      [...movements]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 5),
    [movements],
  );

  const alertPreview = useMemo(
    () => [...outOfStockProducts, ...lowStockProducts].slice(0, 5),
    [outOfStockProducts, lowStockProducts],
  );
  const totalAlertCount = outOfStockProducts.length + lowStockProducts.length;

  const weekMax = Math.max(
    supply.currentWeek.received,
    supply.currentWeek.issued,
    supply.previousWeek.received,
    supply.previousWeek.issued,
    1,
  );
  const monthMax = Math.max(
    supply.currentMonth.received,
    supply.currentMonth.issued,
    supply.previousMonth.received,
    supply.previousMonth.issued,
    1,
  );

  const weekInDelta = formatPeriodDelta(
    supply.currentWeek.received,
    supply.previousWeek.received,
    supply.hasPreviousWeekData,
  );
  const weekOutDelta = formatPeriodDelta(
    supply.currentWeek.issued,
    supply.previousWeek.issued,
    supply.hasPreviousWeekData,
  );
  const monthInDelta = formatPeriodDelta(
    supply.currentMonth.received,
    supply.previousMonth.received,
    supply.hasPreviousMonthData,
  );
  const monthOutDelta = formatPeriodDelta(
    supply.currentMonth.issued,
    supply.previousMonth.issued,
    supply.hasPreviousMonthData,
  );

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Compact Header & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900">
            Inventory overview
          </h2>
          <p className="text-xs sm:text-sm text-slate-500">
            {supply.currentMonth.rangeLabel} · Local offline ledger
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2">
          <button
            type="button"
            onClick={() => onQuickReceive()}
            className="min-h-[44px] px-4 flex items-center justify-center gap-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <ArrowDownToLine className="w-4 h-4 shrink-0" />
            <span>Receive</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickIssue()}
            className="min-h-[44px] px-4 flex items-center justify-center gap-2 text-sm font-semibold text-white bg-[#0F2942] hover:bg-[#173A5C] rounded-lg transition-colors whitespace-nowrap"
          >
            <ArrowUpFromLine className="w-4 h-4 shrink-0" />
            <span>Issue</span>
          </button>
        </div>
      </div>

      {/* Compact KPI Grid */}
      <section aria-label="Inventory summary metrics" className="grid grid-cols-2 md:grid-cols-3 gap-2.5 sm:gap-3.5">
        <div className="border border-slate-200 rounded-xl p-3.5 sm:p-4 bg-white">
          <p className="text-xs font-medium text-slate-500">Active products</p>
          <p className="mt-1.5 text-2xl sm:text-3xl font-semibold text-slate-900 tabular-nums font-mono leading-none">
            {activeProducts.length}
          </p>
          <p className="mt-1.5 text-[11px] text-slate-500 tabular-nums">
            {products.length - activeProducts.length > 0
              ? `${products.length - activeProducts.length} inactive`
              : `${groups.length} ${groups.length === 1 ? 'group' : 'groups'}`}
          </p>
        </div>

        <div className="border border-slate-200 rounded-xl p-3.5 sm:p-4 bg-white">
          <p className="text-xs font-medium text-slate-500">Available stock</p>
          <p className="mt-1.5 text-2xl sm:text-3xl font-semibold text-[#0F2942] tabular-nums font-mono leading-none">
            {totalAvailableUnits}
          </p>
          <p className="mt-1.5 text-[11px] text-slate-500">Units on hand</p>
        </div>

        {/* Clickable Low-Stock KPI */}
        <button
          type="button"
          onClick={() => onOpenStockAlert('low')}
          className="text-left border border-amber-200 bg-amber-50/55 hover:bg-amber-50 active:scale-[0.99] rounded-xl p-3.5 sm:p-4 transition-all group"
          aria-label={`View all ${lowStockProducts.length} low-stock products`}
        >
          <div className="flex items-center justify-between gap-1">
            <p className="text-xs font-medium text-amber-900">Low stock</p>
            <ChevronRight className="w-3.5 h-3.5 text-amber-700 shrink-0 group-hover:translate-x-0.5 transition-transform" />
          </div>
          <p className="mt-1.5 text-2xl sm:text-3xl font-semibold text-amber-800 tabular-nums font-mono leading-none">
            {lowStockProducts.length}
          </p>
          <p className="mt-1.5 text-[11px] text-amber-800/90">Tap to view & export</p>
        </button>

        {/* Clickable Out-of-Stock KPI */}
        <button
          type="button"
          onClick={() => onOpenStockAlert('out')}
          className="text-left border border-red-200 bg-red-50/55 hover:bg-red-50 active:scale-[0.99] rounded-xl p-3.5 sm:p-4 transition-all group"
          aria-label={`View all ${outOfStockProducts.length} out-of-stock products`}
        >
          <div className="flex items-center justify-between gap-1">
            <p className="text-xs font-medium text-red-900">Out of stock</p>
            <ChevronRight className="w-3.5 h-3.5 text-red-700 shrink-0 group-hover:translate-x-0.5 transition-transform" />
          </div>
          <p className="mt-1.5 text-2xl sm:text-3xl font-semibold text-red-700 tabular-nums font-mono leading-none">
            {outOfStockProducts.length}
          </p>
          <p className="mt-1.5 text-[11px] text-red-700/90">Tap to view & export</p>
        </button>

        <div className="border border-slate-200 rounded-xl p-3.5 sm:p-4 bg-white">
          <p className="text-xs font-medium text-slate-500">Incoming (month)</p>
          <p className="mt-1.5 text-2xl sm:text-3xl font-semibold text-emerald-700 tabular-nums font-mono leading-none">
            +{supply.currentMonth.received}
          </p>
          <p className="mt-1.5 text-[11px] text-slate-500 tabular-nums">
            {supply.currentMonth.receivedCount}{' '}
            {supply.currentMonth.receivedCount === 1 ? 'entry' : 'entries'}
          </p>
        </div>

        <div className="border border-slate-200 rounded-xl p-3.5 sm:p-4 bg-white">
          <p className="text-xs font-medium text-slate-500">Outgoing (month)</p>
          <p className="mt-1.5 text-2xl sm:text-3xl font-semibold text-red-700 tabular-nums font-mono leading-none">
            -{supply.currentMonth.issued}
          </p>
          <p className="mt-1.5 text-[11px] text-slate-500 tabular-nums">
            {supply.currentMonth.issuedCount}{' '}
            {supply.currentMonth.issuedCount === 1 ? 'entry' : 'entries'}
          </p>
        </div>
      </section>

      {/* Weekly & Monthly Supply Monitoring */}
      <section className="border border-slate-200 rounded-xl bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
          <h3 className="text-sm font-semibold text-slate-900">Supply monitoring</h3>
          <p className="text-xs text-slate-500">
            Current vs previous period from recorded movements
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Weekly Comparison (Mon-Sun) */}
          <div className="rounded-lg bg-[#F8FAFC] border border-slate-200/80 p-3.5 space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-xs font-semibold text-slate-800">Weekly (Mon–Sun)</p>
              <span className="text-[11px] text-slate-500">{supply.currentWeek.rangeLabel}</span>
            </div>

            <div className="space-y-2.5 text-xs">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-slate-600">Incoming</span>
                  <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                    +{supply.currentWeek.received}
                    {weekInDelta ? (
                      <span className="ml-1.5 font-sans font-normal text-slate-500">
                        ({weekInDelta})
                      </span>
                    ) : null}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-200/80 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                    style={{ width: `${Math.min((supply.currentWeek.received / weekMax) * 100, 100)}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-slate-600">Outgoing</span>
                  <span className="font-mono font-semibold text-red-700 tabular-nums">
                    -{supply.currentWeek.issued}
                    {weekOutDelta ? (
                      <span className="ml-1.5 font-sans font-normal text-slate-500">
                        ({weekOutDelta})
                      </span>
                    ) : null}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-200/80 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-red-600 transition-all duration-300"
                    style={{ width: `${Math.min((supply.currentWeek.issued / weekMax) * 100, 100)}%` }}
                  />
                </div>
              </div>
            </div>

            <p className="text-[11px] text-slate-500 pt-1 border-t border-slate-200/70">
              {supply.hasPreviousWeekData
                ? `Last week (${supply.previousWeek.rangeLabel}): +${supply.previousWeek.received} in · -${supply.previousWeek.issued} out`
                : `No movements recorded last week (${supply.previousWeek.rangeLabel})`}
            </p>
          </div>

          {/* Monthly Comparison */}
          <div className="rounded-lg bg-[#F8FAFC] border border-slate-200/80 p-3.5 space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-xs font-semibold text-slate-800">Monthly</p>
              <span className="text-[11px] text-slate-500">{supply.currentMonth.rangeLabel}</span>
            </div>

            <div className="space-y-2.5 text-xs">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-slate-600">Incoming</span>
                  <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                    +{supply.currentMonth.received}
                    {monthInDelta ? (
                      <span className="ml-1.5 font-sans font-normal text-slate-500">
                        ({monthInDelta})
                      </span>
                    ) : null}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-200/80 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                    style={{ width: `${Math.min((supply.currentMonth.received / monthMax) * 100, 100)}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-slate-600">Outgoing</span>
                  <span className="font-mono font-semibold text-red-700 tabular-nums">
                    -{supply.currentMonth.issued}
                    {monthOutDelta ? (
                      <span className="ml-1.5 font-sans font-normal text-slate-500">
                        ({monthOutDelta})
                      </span>
                    ) : null}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-200/80 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-red-600 transition-all duration-300"
                    style={{ width: `${Math.min((supply.currentMonth.issued / monthMax) * 100, 100)}%` }}
                  />
                </div>
              </div>
            </div>

            <p className="text-[11px] text-slate-500 pt-1 border-t border-slate-200/70">
              {supply.hasPreviousMonthData
                ? `${supply.previousMonth.rangeLabel}: +${supply.previousMonth.received} in · -${supply.previousMonth.issued} out`
                : `No movements recorded in ${supply.previousMonth.rangeLabel}`}
            </p>
          </div>
        </div>

        {/* Most consumed products mini-list (only when issuances exist) */}
        {supply.topConsumed.length > 0 && (
          <div className="pt-3 border-t border-slate-100">
            <p className="text-xs font-semibold text-slate-700 mb-2">Most issued products</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {supply.topConsumed.map((item) => (
                <div
                  key={item.productId}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#F8FAFC] border border-slate-100"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-slate-300 shrink-0"
                      style={{ backgroundColor: getColorHex(item.color) }}
                      aria-hidden="true"
                    />
                    <span className="text-xs font-medium text-slate-800 truncate">
                      {item.productName}
                    </span>
                  </div>
                  <span className="text-xs font-mono font-semibold text-red-700 tabular-nums shrink-0">
                    -{formatQuantityWithUnit(item.issuedTotal, item.unit)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Alerts Preview + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
        {/* Reorder Attention Preview */}
        <section className="lg:col-span-5 border border-slate-200 rounded-xl bg-white overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>Reorder attention ({totalAlertCount})</span>
            </h3>
            <button
              type="button"
              onClick={() => onOpenStockAlert(outOfStockProducts.length > 0 ? 'out' : 'low')}
              className="text-xs font-medium text-[#0F2942] hover:underline whitespace-nowrap"
            >
              View all
            </button>
          </div>

          {alertPreview.length === 0 ? (
            <div className="p-5 text-xs sm:text-sm text-slate-500">
              {activeProducts.length === 0
                ? 'No products registered yet. Add your first cartridge from Stock or restore a JSON backup.'
                : 'All active products are currently above their minimum stock limits.'}
            </div>
          ) : (
            <>
              <ul className="divide-y divide-slate-100">
                {alertPreview.map((product) => {
                  const status = getStockStatus(
                    product.currentQuantity,
                    product.minStockThreshold,
                    product.active,
                  );
                  const groupName = product.groupId ? groupMap.get(product.groupId) : undefined;
                  return (
                    <li
                      key={product.id}
                      className="px-4 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span
                          className="w-3 h-3 rounded-full border border-slate-300 shrink-0 mt-1"
                          style={{ backgroundColor: getColorHex(product.color) }}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {product.name}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500 truncate">
                            <span className="font-mono">{product.code}</span>
                            {groupName ? <span> · {groupName}</span> : null}
                            <span> · </span>
                            <span
                              className={
                                status.tone === 'out'
                                  ? 'text-red-700 font-medium'
                                  : 'text-amber-800 font-medium'
                              }
                            >
                              {formatQuantityWithUnit(product.currentQuantity, product.unit)}
                            </span>
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onQuickReceive(product.id)}
                        className="min-h-[36px] px-2.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 whitespace-nowrap shrink-0"
                      >
                        Receive
                      </button>
                    </li>
                  );
                })}
              </ul>
              {totalAlertCount > alertPreview.length && (
                <div className="px-4 py-2.5 bg-[#F8FAFC] border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-500">
                    Showing {alertPreview.length} of {totalAlertCount} alert items
                  </span>
                  <div className="flex items-center gap-3">
                    {outOfStockProducts.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onOpenStockAlert('out')}
                        className="font-medium text-red-700 hover:underline"
                      >
                        Out ({outOfStockProducts.length})
                      </button>
                    )}
                    {lowStockProducts.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onOpenStockAlert('low')}
                        className="font-medium text-amber-800 hover:underline"
                      >
                        Low ({lowStockProducts.length})
                      </button>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </section>

        {/* Recent Transactions */}
        <section className="lg:col-span-7 border border-slate-200 rounded-xl bg-white overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-900">Recent movements</h3>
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
            <div className="p-7 text-center">
              <Package className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="mt-2 text-sm text-slate-600">No stock movements recorded yet.</p>
              <button
                type="button"
                onClick={() => onQuickReceive()}
                className="mt-3.5 min-h-[42px] px-4 text-sm font-medium text-white bg-[#0F2942] rounded-lg hover:bg-[#173A5C]"
              >
                Record first reception
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {recentMovements.map((mov) => {
                const isReceive = mov.type === 'receive';
                const product = productMap.get(mov.productId);
                const unit = product?.unit ?? 'cartridge';
                return (
                  <li key={mov.id}>
                    <button
                      type="button"
                      onClick={() => onOpenMovementDetail(mov)}
                      className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">
                          {mov.productName}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 truncate">
                          <span className={isReceive ? 'text-emerald-700 font-medium' : 'text-red-700 font-medium'}>
                            {isReceive ? 'Received' : 'Issued'}
                          </span>
                          <span> · </span>
                          <span className="tabular-nums">{formatDate(mov.date, settings.dateFormat)}</span>
                          <span> · </span>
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
                          {formatQuantityWithUnit(mov.quantity, unit)}
                        </p>
                        <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                          {mov.previousBalance} → {mov.newBalance}
                        </p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Quiet Backup Shortcut */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-4 py-3 bg-white border border-slate-200 rounded-xl">
        <div className="flex items-center gap-3 min-w-0">
          <DatabaseBackup className="w-4 h-4 text-[#0F2942] shrink-0" />
          <p className="text-xs sm:text-sm text-slate-600">
            Data is saved offline in IndexedDB. Export a JSON backup regularly.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('settings')}
          className="min-h-[38px] px-3.5 text-xs font-medium text-[#0F2942] bg-[#F8FAFC] border border-slate-300 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
        >
          Backup & restore
        </button>
      </div>
    </div>
  );
}
