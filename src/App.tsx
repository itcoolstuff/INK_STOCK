import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  clearInventoryData,
  createGroup,
  createProduct,
  db,
  DEFAULT_SETTINGS,
  deleteGroup,
  initializeDatabase,
  issueStock,
  loadDemoData,
  parseSettingsMap,
  receiveStock,
  saveSettings,
  setProductActive,
  updateGroup,
  updateProduct,
} from './db/database';
import { configureNativeUI, registerBackButtonHandler } from './services/native';
import type {
  HistoryFilters,
  IssueStockInput,
  NavTab,
  Product,
  ProductInput,
  ReceiveStockInput,
  SettingsMap,
  StockFilters,
  StockMovement,
} from './types/inventory';
import { BackupSettingsView } from './components/BackupSettingsView';
import { DashboardView } from './components/DashboardView';
import { HistoryView } from './components/HistoryView';
import { InventoryView } from './components/InventoryView';
import { IssueStockView } from './components/IssueStockView';
import { Layout } from './components/Layout';
import { MovementDetailModal } from './components/MovementDetailModal';
import { ReceiveStockView } from './components/ReceiveStockView';
import { DashboardSkeleton } from './components/Skeletons';
import { StockAlertModal } from './components/StockAlertModal';
import { WelcomeScreen } from './components/WelcomeScreen';

const INITIAL_STOCK_FILTERS: StockFilters = {
  search: '',
  status: 'active',
  groupId: 'all',
  color: 'all',
};

const INITIAL_HISTORY_FILTERS: HistoryFilters = {
  search: '',
  productId: 'all',
  groupId: 'all',
  type: 'all',
  dateFrom: '',
  dateTo: '',
  department: '',
  person: '',
  reference: '',
};

export default function App() {
  const [dbReady, setDbReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [showWelcome, setShowWelcome] = useState(true);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [preselectedProductId, setPreselectedProductId] = useState<string | undefined>(undefined);
  const [stockFilters, setStockFilters] = useState<StockFilters>(INITIAL_STOCK_FILTERS);
  const [historyFilters, setHistoryFilters] = useState<HistoryFilters>(INITIAL_HISTORY_FILTERS);
  const [stockAlertKind, setStockAlertKind] = useState<'out' | 'low' | null>(null);
  const [selectedMovement, setSelectedMovement] = useState<StockMovement | null>(null);
  const navStackRef = useRef<NavTab[]>(['dashboard']);

  useEffect(() => {
    void configureNativeUI();
    initializeDatabase()
      .then(() => setDbReady(true))
      .catch((err) => {
        setInitError(
          err instanceof Error
            ? err.message
            : 'Unable to open the local IndexedDB database.',
        );
      });
  }, []);

  const navigateTo = useCallback((tab: NavTab, productId?: string) => {
    setPreselectedProductId(productId);
    setActiveTab(tab);
    const stack = navStackRef.current;
    if (stack[stack.length - 1] !== tab) {
      if (tab === 'dashboard') {
        navStackRef.current = ['dashboard'];
      } else {
        navStackRef.current = [...stack.slice(-9), tab];
      }
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  // Native Android back button integration: dismiss modals/overlays first, then pop nav stack
  useEffect(() => {
    return registerBackButtonHandler(() => {
      if (selectedMovement) {
        setSelectedMovement(null);
        return true;
      }
      if (stockAlertKind) {
        setStockAlertKind(null);
        return true;
      }
      if (showWelcome) {
        return false;
      }
      const stack = navStackRef.current;
      if (stack.length > 1) {
        stack.pop();
        const prev = stack[stack.length - 1];
        setActiveTab(prev);
        setPreselectedProductId(undefined);
        window.scrollTo({ top: 0, behavior: 'auto' });
        return true;
      }
      if (activeTab !== 'dashboard') {
        setActiveTab('dashboard');
        navStackRef.current = ['dashboard'];
        window.scrollTo({ top: 0, behavior: 'auto' });
        return true;
      }
      return false;
    });
  }, [activeTab, selectedMovement, stockAlertKind, showWelcome]);

  const products = useLiveQuery(
    () => (dbReady ? db.products.toArray() : []),
    [dbReady],
    [],
  );

  const movements = useLiveQuery(
    () => (dbReady ? db.movements.toArray() : []),
    [dbReady],
    [],
  );

  const rawGroups = useLiveQuery(
    () => (dbReady ? db.groups.toArray() : []),
    [dbReady],
    [],
  );

  const groups = useMemo(
    () => [...rawGroups].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
    [rawGroups],
  );

  const settingRows = useLiveQuery(
    () => (dbReady ? db.settings.toArray() : []),
    [dbReady],
    [],
  );

  const metaRows = useLiveQuery(
    () => (dbReady ? db.meta.toArray() : []),
    [dbReady],
    [],
  );

  const settings = useMemo<SettingsMap>(
    () => (settingRows.length > 0 ? parseSettingsMap(settingRows) : DEFAULT_SETTINGS),
    [settingRows],
  );

  const metaMap = useMemo(() => new Map(metaRows.map((m) => [m.key, m.value])), [metaRows]);

  const movementCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of movements) {
      counts.set(m.productId, (counts.get(m.productId) ?? 0) + 1);
    }
    return counts;
  }, [movements]);

  const stockAlertProducts = useMemo(() => {
    if (!stockAlertKind) return [];
    const active = products.filter((p) => p.active);
    if (stockAlertKind === 'out') {
      return active
        .filter((p) => p.currentQuantity <= 0)
        .sort((a, b) => a.name.localeCompare(b.name));
    }
    return active
      .filter((p) => p.currentQuantity > 0 && p.currentQuantity <= p.minStockThreshold)
      .sort((a, b) => a.currentQuantity - b.currentQuantity || a.name.localeCompare(b.name));
  }, [products, stockAlertKind]);

  const handleSaveProduct = useCallback(async (input: ProductInput, productId?: string) => {
    if (productId) {
      await updateProduct(productId, input);
    } else {
      await createProduct(input);
    }
  }, []);

  const handleToggleActive = useCallback(async (product: Product) => {
    await setProductActive(product.id, !product.active);
  }, []);

  const handleCreateGroup = useCallback(async (name: string, description?: string) => {
    await createGroup(name, description);
  }, []);

  const handleUpdateGroup = useCallback(
    async (groupId: string, name: string, description?: string) => {
      await updateGroup(groupId, name, description);
    },
    [],
  );

  const handleDeleteGroup = useCallback(async (groupId: string) => {
    const clearedCount = await deleteGroup(groupId);
    setStockFilters((prev) => (prev.groupId === groupId ? { ...prev, groupId: 'all' } : prev));
    setHistoryFilters((prev) => (prev.groupId === groupId ? { ...prev, groupId: 'all' } : prev));
    return clearedCount;
  }, []);

  const handleReceive = useCallback(
    async (input: ReceiveStockInput) => receiveStock(input),
    [],
  );

  const handleIssue = useCallback(
    async (input: IssueStockInput) => issueStock(input),
    [],
  );

  if (initError) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-6">
        <div className="max-w-md w-full border border-red-200 bg-red-50 rounded-xl p-6 space-y-2">
          <h1 className="text-lg font-semibold text-red-900">Database unavailable</h1>
          <p className="text-sm text-red-800">{initError}</p>
          <p className="text-xs text-red-700">
            This app requires IndexedDB support. Check that private/incognito storage restrictions are disabled.
          </p>
        </div>
      </div>
    );
  }

  if (!dbReady) {
    return <DashboardSkeleton />;
  }

  if (showWelcome) {
    return (
      <WelcomeScreen
        organizationName={settings.organizationName}
        onEnter={() => setShowWelcome(false)}
      />
    );
  }

  return (
    <Layout
      activeTab={activeTab}
      onSelectTab={(tab) => navigateTo(tab)}
      onOpenWelcome={() => setShowWelcome(true)}
      organizationName={settings.organizationName}
    >
      {activeTab === 'dashboard' && (
        <DashboardView
          products={products}
          movements={movements}
          groups={groups}
          settings={settings}
          onNavigate={(tab) => navigateTo(tab)}
          onQuickReceive={(id) => navigateTo('receive', id)}
          onQuickIssue={(id) => navigateTo('issue', id)}
          onOpenStockAlert={(kind) => setStockAlertKind(kind)}
          onOpenMovementDetail={(mov) => setSelectedMovement(mov)}
        />
      )}

      {activeTab === 'inventory' && (
        <InventoryView
          products={products}
          groups={groups}
          movementCounts={movementCounts}
          settings={settings}
          filters={stockFilters}
          onFiltersChange={setStockFilters}
          onSaveProduct={handleSaveProduct}
          onToggleActive={handleToggleActive}
          onCreateGroup={handleCreateGroup}
          onUpdateGroup={handleUpdateGroup}
          onDeleteGroup={handleDeleteGroup}
          onQuickReceive={(id) => navigateTo('receive', id)}
          onQuickIssue={(id) => navigateTo('issue', id)}
        />
      )}

      {activeTab === 'receive' && (
        <ReceiveStockView
          products={products}
          settings={settings}
          initialProductId={preselectedProductId}
          onReceive={handleReceive}
          onNavigate={(tab) => navigateTo(tab)}
        />
      )}

      {activeTab === 'issue' && (
        <IssueStockView
          products={products}
          settings={settings}
          initialProductId={preselectedProductId}
          onIssue={handleIssue}
          onNavigate={(tab) => navigateTo(tab)}
        />
      )}

      {activeTab === 'history' && (
        <HistoryView
          products={products}
          groups={groups}
          movements={movements}
          settings={settings}
          filters={historyFilters}
          onFiltersChange={setHistoryFilters}
          onSelectMovement={(mov) => setSelectedMovement(mov)}
        />
      )}

      {activeTab === 'settings' && (
        <BackupSettingsView
          groupCount={groups.length}
          productCount={products.length}
          movementCount={movements.length}
          settings={settings}
          lastBackupAt={metaMap.get('lastBackupAt')}
          lastRestoreAt={metaMap.get('lastRestoreAt')}
          onSaveSettings={saveSettings}
          onClearData={clearInventoryData}
          onLoadDemoData={loadDemoData}
          onOpenWelcome={() => setShowWelcome(true)}
        />
      )}

      <StockAlertModal
        open={stockAlertKind !== null}
        kind={stockAlertKind ?? 'out'}
        products={stockAlertProducts}
        groups={groups}
        organizationName={settings.organizationName}
        onClose={() => setStockAlertKind(null)}
        onQuickReceive={(id) => navigateTo('receive', id)}
      />

      <MovementDetailModal
        movement={selectedMovement}
        products={products}
        groups={groups}
        dateFormat={settings.dateFormat}
        onClose={() => setSelectedMovement(null)}
      />
    </Layout>
  );
}
