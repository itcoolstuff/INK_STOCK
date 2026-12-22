import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  clearInventoryData,
  createProduct,
  db,
  DEFAULT_SETTINGS,
  initializeDatabase,
  issueStock,
  loadDemoData,
  parseSettingsMap,
  receiveStock,
  saveSettings,
  setProductActive,
  updateProduct,
} from './db/database';
import { configureNativeUI, registerBackButtonHandler } from './services/native';
import type {
  IssueStockInput,
  NavTab,
  Product,
  ProductInput,
  ReceiveStockInput,
  SettingsMap,
} from './types/inventory';
import { BackupSettingsView } from './components/BackupSettingsView';
import { DashboardView } from './components/DashboardView';
import { HistoryView } from './components/HistoryView';
import { InventoryView } from './components/InventoryView';
import { IssueStockView } from './components/IssueStockView';
import { Layout } from './components/Layout';
import { ReceiveStockView } from './components/ReceiveStockView';

export default function App() {
  const [dbReady, setDbReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [preselectedProductId, setPreselectedProductId] = useState<string | undefined>(undefined);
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

  // Native Android back button integration
  useEffect(() => {
    return registerBackButtonHandler(() => {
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
  }, [activeTab]);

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
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-6">
        <p className="text-sm text-slate-600">Opening local inventory database...</p>
      </div>
    );
  }

  return (
    <Layout
      activeTab={activeTab}
      onSelectTab={(tab) => navigateTo(tab)}
      organizationName={settings.organizationName}
    >
      {activeTab === 'dashboard' && (
        <DashboardView
          products={products}
          movements={movements}
          settings={settings}
          onNavigate={(tab) => navigateTo(tab)}
          onQuickReceive={(id) => navigateTo('receive', id)}
          onQuickIssue={(id) => navigateTo('issue', id)}
        />
      )}

      {activeTab === 'inventory' && (
        <InventoryView
          products={products}
          movementCounts={movementCounts}
          settings={settings}
          onSaveProduct={handleSaveProduct}
          onToggleActive={handleToggleActive}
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
          movements={movements}
          settings={settings}
        />
      )}

      {activeTab === 'settings' && (
        <BackupSettingsView
          productCount={products.length}
          movementCount={movements.length}
          settings={settings}
          lastBackupAt={metaMap.get('lastBackupAt')}
          lastRestoreAt={metaMap.get('lastRestoreAt')}
          onSaveSettings={saveSettings}
          onClearData={clearInventoryData}
          onLoadDemoData={loadDemoData}
        />
      )}
    </Layout>
  );
}
