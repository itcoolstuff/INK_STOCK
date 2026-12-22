import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Download,
  ShieldCheck,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import {
  APP_VERSION,
  CURRENT_SCHEMA_VERSION,
  DB_NAME,
  verifyStockIntegrity,
} from '../db/database';
import {
  analyzeBackupDuplicates,
  exportBackupFile,
  restoreBackup,
  validateBackupJson,
} from '../services/backup';
import type {
  BackupValidationResult,
  DuplicatePreview,
  RestoreMode,
  SettingsMap,
} from '../types/inventory';
import { COMMON_UNITS } from '../types/inventory';
import { formatDateTime, formatFileSize, parseNonNegativeInt } from '../utils/format';
import { ConfirmDialog } from './ConfirmDialog';

interface BackupSettingsViewProps {
  groupCount: number;
  productCount: number;
  movementCount: number;
  settings: SettingsMap;
  lastBackupAt?: string;
  lastRestoreAt?: string;
  onSaveSettings: (next: SettingsMap) => Promise<void>;
  onClearData: () => Promise<void>;
  onLoadDemoData: () => Promise<void>;
  onOpenWelcome: () => void;
}

export function BackupSettingsView({
  groupCount,
  productCount,
  movementCount,
  settings,
  lastBackupAt,
  lastRestoreAt,
  onSaveSettings,
  onClearData,
  onLoadDemoData,
  onOpenWelcome,
}: BackupSettingsViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [exporting, setExporting] = useState(false);
  const [backupNotice, setBackupNotice] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const [pendingFilename, setPendingFilename] = useState<string | null>(null);
  const [pendingFileSize, setPendingFileSize] = useState<number | null>(null);
  const [validation, setValidation] = useState<BackupValidationResult | null>(null);
  const [duplicatePreview, setDuplicatePreview] = useState<DuplicatePreview | null>(null);
  const [restoreMode, setRestoreMode] = useState<RestoreMode>('merge');
  const [restoring, setRestoring] = useState(false);

  const [orgName, setOrgName] = useState(settings.organizationName);
  const [defaultUnit, setDefaultUnit] = useState(settings.defaultUnit);
  const [defaultThreshold, setDefaultThreshold] = useState(String(settings.defaultMinThreshold));
  const [dateFormat, setDateFormat] = useState<SettingsMap['dateFormat']>(settings.dateFormat);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSaved, setSettingsSaved] = useState(false);

  const [integrityMsg, setIntegrityMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [checkingIntegrity, setCheckingIntegrity] = useState(false);
  const [clearDialogOpen, setClearDialogOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [loadingDemo, setLoadingDemo] = useState(false);

  useEffect(() => {
    setOrgName(settings.organizationName);
    setDefaultUnit(settings.defaultUnit);
    setDefaultThreshold(String(settings.defaultMinThreshold));
    setDateFormat(settings.dateFormat);
  }, [settings]);

  const handleExport = async () => {
    setExporting(true);
    setBackupNotice(null);
    try {
      const res = await exportBackupFile();
      setBackupNotice({
        tone: 'success',
        text: `${res.message} (${res.productCount} products, ${res.movementCount} movements, ${res.groupCount} groups, ${formatFileSize(res.sizeBytes)}).`,
      });
    } catch (err) {
      setBackupNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to export JSON backup.',
      });
    } finally {
      setExporting(false);
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBackupNotice(null);
    setDuplicatePreview(null);
    setPendingFilename(file.name);
    setPendingFileSize(file.size);
    try {
      const text = await file.text();
      const result = validateBackupJson(text);
      setValidation(result);
      if (result.valid && result.payload) {
        const preview = await analyzeBackupDuplicates(result.payload);
        setDuplicatePreview(preview);
      }
    } catch {
      setValidation({
        valid: false,
        errors: ['Could not read the selected file. Please try again.'],
        warnings: [],
      });
    }
  };

  const handleConfirmRestore = async () => {
    if (!validation?.valid || !validation.payload || restoring) return;
    setRestoring(true);
    setBackupNotice(null);
    try {
      const res = await restoreBackup(validation.payload, restoreMode);
      const summary =
        res.mode === 'replace'
          ? `Restored ${res.productsRestored} products, ${res.movementsRestored} movements, ${res.groupsRestored} groups, and ${res.settingsRestored} settings.`
          : `Merged ${res.productsRestored} new products, ${res.movementsRestored} new movements, and ${res.groupsRestored} new groups (${res.movementsSkipped} duplicate ${res.movementsSkipped === 1 ? 'movement' : 'movements'} skipped).`;
      const verified = `Verified database: ${res.verifiedCounts.products} products, ${res.verifiedCounts.movements} movements, ${res.verifiedCounts.groups} groups.`;
      setBackupNotice({
        tone: 'success',
        text:
          res.reconciledProducts > 0
            ? `${summary} Reconciled ${res.reconciledProducts} product balance(s). ${verified}`
            : `${summary} ${verified}`,
      });
      setValidation(null);
      setDuplicatePreview(null);
      setPendingFilename(null);
      setPendingFileSize(null);
    } catch (err) {
      setBackupNotice({
        tone: 'error',
        text:
          err instanceof Error
            ? `Restore failed — existing data was preserved. ${err.message}`
            : 'Restore failed — existing data was preserved.',
      });
    } finally {
      setRestoring(false);
    }
  };

  const handleCancelRestore = () => {
    setValidation(null);
    setDuplicatePreview(null);
    setPendingFilename(null);
    setPendingFileSize(null);
  };

  const handleSaveSettingsSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const parsedThreshold = parseNonNegativeInt(defaultThreshold);
    if (parsedThreshold === null) {
      setBackupNotice({
        tone: 'error',
        text: 'Default minimum threshold must be 0 or a positive whole number.',
      });
      return;
    }

    setSavingSettings(true);
    setSettingsSaved(false);
    try {
      await onSaveSettings({
        organizationName: orgName.trim() || 'IT & Office Supplies',
        defaultUnit: defaultUnit.trim() || 'cartridge',
        defaultMinThreshold: parsedThreshold,
        dateFormat,
      });
      setSettingsSaved(true);
      setTimeout(() => setSettingsSaved(false), 2500);
    } finally {
      setSavingSettings(false);
    }
  };

  const handleVerifyIntegrity = async () => {
    setCheckingIntegrity(true);
    setIntegrityMsg(null);
    try {
      const result = await verifyStockIntegrity();
      if (result.consistent) {
        setIntegrityMsg({
          tone: 'success',
          text: `All ${productCount} product balances match their transaction history with zero discrepancies.`,
        });
      } else {
        setIntegrityMsg({
          tone: 'error',
          text: `Found ${result.discrepancies.length} mismatch(es): ${result.discrepancies
            .map((d) => `${d.code} (recorded ${d.recorded}, history ${d.computed})`)
            .join(', ')}.`,
        });
      }
    } finally {
      setCheckingIntegrity(false);
    }
  };

  const handleConfirmClear = async () => {
    setClearing(true);
    try {
      await onClearData();
      setClearDialogOpen(false);
      setIntegrityMsg(null);
      setBackupNotice({
        tone: 'success',
        text: 'All products, groups, and movement records have been cleared. You can restore a JSON backup or add new products.',
      });
    } finally {
      setClearing(false);
    }
  };

  const handleLoadDemo = async () => {
    setLoadingDemo(true);
    try {
      await onLoadDemoData();
      setBackupNotice({
        tone: 'success',
        text: 'Starter catalog (28 products with opening balances) loaded.',
      });
    } finally {
      setLoadingDemo(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900">
            Backup, restore & settings
          </h2>
          <p className="text-xs sm:text-sm text-slate-500">
            JSON backup v{CURRENT_SCHEMA_VERSION} (compatible with v1 & v2 backups)
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenWelcome}
          className="min-h-[40px] px-3.5 inline-flex items-center gap-2 text-xs font-medium text-[#0F2942] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 self-start sm:self-auto whitespace-nowrap"
        >
          <User className="w-4 h-4" />
          <span>Return to welcome screen</span>
        </button>
      </div>

      {backupNotice && (
        <div
          className={`p-4 rounded-xl border flex items-start gap-3 text-sm ${
            backupNotice.tone === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
          role={backupNotice.tone === 'error' ? 'alert' : 'status'}
        >
          {backupNotice.tone === 'success' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
          )}
          <span className="leading-relaxed text-xs sm:text-sm">{backupNotice.text}</span>
        </div>
      )}

      {/* Backup & Restore Card */}
      <section className="border border-slate-200 rounded-xl bg-white p-5 space-y-5">
        <div>
          <h3 className="text-base font-semibold text-slate-900">JSON backup and restoration</h3>
          <p className="mt-1 text-xs sm:text-sm text-slate-500">
            Exports products, product groups, full movement history, settings, schema version{' '}
            <span className="font-mono">{CURRENT_SCHEMA_VERSION}</span>, and timestamp.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-600 py-3 px-4 bg-[#F8FAFC] border border-slate-200 rounded-lg">
          <div>
            <span className="text-slate-500">Last backup:</span>{' '}
            <span className="font-medium text-slate-800">{formatDateTime(lastBackupAt)}</span>
          </div>
          <div>
            <span className="text-slate-500">Last restore:</span>{' '}
            <span className="font-medium text-slate-800">{formatDateTime(lastRestoreAt)}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => void handleExport()}
            disabled={exporting}
            className="min-h-[46px] px-4 flex items-center justify-center gap-2 text-sm font-semibold text-white bg-[#0F2942] hover:bg-[#173A5C] rounded-lg transition-colors disabled:opacity-60"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>{exporting ? 'Preparing backup...' : 'Export JSON backup'}</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[46px] px-4 flex items-center justify-center gap-2 text-sm font-semibold text-[#0F2942] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span>Import JSON backup</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json,text/json"
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
            aria-label="Select JSON backup file to import"
          />
        </div>

        {/* Validation Preview & Duplicate Analysis */}
        {validation && (
          <div className="border-t border-slate-200 pt-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h4 className="text-sm font-semibold text-slate-900">
                  {validation.valid ? 'Confirm backup restoration' : 'Backup validation failed'}
                </h4>
                {pendingFilename && (
                  <p className="mt-0.5 text-xs font-mono text-slate-500 break-all">
                    {pendingFilename}
                    {pendingFileSize !== null ? ` · ${formatFileSize(pendingFileSize)}` : ''}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={handleCancelRestore}
                disabled={restoring}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
              >
                Cancel
              </button>
            </div>

            {!validation.valid && (
              <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg space-y-1.5">
                <p className="text-xs font-semibold text-red-900">
                  The existing database was not modified. Please fix or choose another file:
                </p>
                <ul className="list-disc list-inside text-xs text-red-800 space-y-1">
                  {validation.errors.map((err, idx) => (
                    <li key={idx}>{err}</li>
                  ))}
                </ul>
              </div>
            )}

            {validation.warnings.length > 0 && (
              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg space-y-1">
                <p className="text-xs font-semibold text-amber-900">Validation notes</p>
                <ul className="list-disc list-inside text-xs text-amber-800 space-y-0.5">
                  {validation.warnings.map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            {validation.valid && validation.summary && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs p-3.5 bg-[#F8FAFC] border border-slate-200 rounded-lg">
                  <div>
                    <p className="text-slate-500">Products</p>
                    <p className="mt-0.5 text-base font-mono font-semibold text-slate-900 tabular-nums">
                      {validation.summary.productCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Movements</p>
                    <p className="mt-0.5 text-base font-mono font-semibold text-slate-900 tabular-nums">
                      {validation.summary.movementCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Groups</p>
                    <p className="mt-0.5 text-base font-mono font-semibold text-slate-900 tabular-nums">
                      {validation.summary.groupCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Settings</p>
                    <p className="mt-0.5 text-base font-mono font-semibold text-slate-900 tabular-nums">
                      {validation.summary.settingsCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Schema</p>
                    <p className="mt-0.5 text-base font-mono font-semibold text-slate-900 tabular-nums">
                      v{validation.summary.schemaVersion}
                    </p>
                  </div>
                </div>

                {duplicatePreview && (
                  <div className="p-3.5 bg-[#F0F5FA] border border-slate-200 rounded-lg text-xs text-slate-700 space-y-1">
                    <p className="font-semibold text-[#0F2942]">Comparison with current device data</p>
                    <p>
                      Products: <span className="font-mono font-semibold">{duplicatePreview.newProducts}</span> new ·{' '}
                      <span className="font-mono font-semibold">{duplicatePreview.matchingProducts}</span> already exist
                    </p>
                    <p>
                      Movements: <span className="font-mono font-semibold">{duplicatePreview.newMovements}</span> new ·{' '}
                      <span className="font-mono font-semibold">{duplicatePreview.duplicateMovements}</span> duplicate (skipped in merge mode)
                    </p>
                    {(duplicatePreview.newGroups > 0 || duplicatePreview.matchingGroups > 0) && (
                      <p>
                        Groups: <span className="font-mono font-semibold">{duplicatePreview.newGroups}</span> new ·{' '}
                        <span className="font-mono font-semibold">{duplicatePreview.matchingGroups}</span> already exist
                      </p>
                    )}
                  </div>
                )}

                <p className="text-xs text-slate-500">
                  Backup created:{' '}
                  <span className="font-medium text-slate-700">
                    {formatDateTime(validation.summary.exportedAt)}
                  </span>
                </p>

                <fieldset className="space-y-2.5">
                  <legend className="text-sm font-medium text-slate-800">Restoration mode</legend>
                  <label
                    className={`flex items-start gap-3 p-3.5 border rounded-lg cursor-pointer transition-colors ${
                      restoreMode === 'merge'
                        ? 'border-[#0F2942] bg-[#F0F5FA]'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="restoreMode"
                      value="merge"
                      checked={restoreMode === 'merge'}
                      onChange={() => setRestoreMode('merge')}
                      className="mt-1 accent-[#0F2942]"
                    />
                    <div className="text-xs leading-relaxed">
                      <p className="font-semibold text-slate-900 text-sm">Merge data (safer)</p>
                      <p className="text-slate-600 mt-0.5">
                        Adds missing groups, products, and movements using unique IDs while skipping duplicates and preserving existing history.
                      </p>
                    </div>
                  </label>

                  <label
                    className={`flex items-start gap-3 p-3.5 border rounded-lg cursor-pointer transition-colors ${
                      restoreMode === 'replace'
                        ? 'border-[#0F2942] bg-[#F0F5FA]'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="restoreMode"
                      value="replace"
                      checked={restoreMode === 'replace'}
                      onChange={() => setRestoreMode('replace')}
                      className="mt-1 accent-[#0F2942]"
                    />
                    <div className="text-xs leading-relaxed">
                      <p className="font-semibold text-slate-900 text-sm">Replace existing data</p>
                      <p className="text-slate-600 mt-0.5">
                        Replaces all current groups, products, movements, and settings with the validated backup inside one atomic transaction.
                      </p>
                    </div>
                  </label>
                </fieldset>

                <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={handleCancelRestore}
                    disabled={restoring}
                    className="min-h-[44px] px-4 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleConfirmRestore()}
                    disabled={restoring}
                    className={`min-h-[44px] px-5 text-sm font-semibold text-white rounded-lg disabled:opacity-60 ${
                      restoreMode === 'replace'
                        ? 'bg-red-700 hover:bg-red-800'
                        : 'bg-[#0F2942] hover:bg-[#173A5C]'
                    }`}
                  >
                    {restoring
                      ? 'Restoring...'
                      : restoreMode === 'replace'
                        ? 'Replace data and restore'
                        : 'Merge backup data'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Application Settings */}
      <form
        onSubmit={(e) => void handleSaveSettingsSubmit(e)}
        className="border border-slate-200 rounded-xl bg-white p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-slate-900">Application preferences</h3>
          {settingsSaved && <span className="text-xs font-medium text-emerald-700">Saved</span>}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label htmlFor="set-org" className="block text-sm font-medium text-slate-800">
              Organization / department name
            </label>
            <input
              id="set-org"
              type="text"
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              className="mt-1.5 w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="set-unit" className="block text-sm font-medium text-slate-800">
              Default unit
            </label>
            <input
              id="set-unit"
              type="text"
              list="default-unit-options"
              value={defaultUnit}
              onChange={(e) => setDefaultUnit(e.target.value)}
              className="mt-1.5 w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900"
            />
            <datalist id="default-unit-options">
              {COMMON_UNITS.map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>
          </div>

          <div>
            <label htmlFor="set-min" className="block text-sm font-medium text-slate-800">
              Default minimum stock threshold
            </label>
            <input
              id="set-min"
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              value={defaultThreshold}
              onChange={(e) => setDefaultThreshold(e.target.value)}
              className="mt-1.5 w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono tabular-nums text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="set-date-format" className="block text-sm font-medium text-slate-800">
              Date display format
            </label>
            <select
              id="set-date-format"
              value={dateFormat}
              onChange={(e) => setDateFormat(e.target.value as SettingsMap['dateFormat'])}
              className="mt-1.5 w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900"
            >
              <option value="YYYY-MM-DD">YYYY-MM-DD (2026-12-22)</option>
              <option value="DD/MM/YYYY">DD/MM/YYYY (22/12/2026)</option>
              <option value="MM/DD/YYYY">MM/DD/YYYY (12/22/2026)</option>
            </select>
          </div>
        </div>

        <div className="pt-1 flex justify-end">
          <button
            type="submit"
            disabled={savingSettings}
            className="min-h-[44px] px-5 text-sm font-semibold text-white bg-[#0F2942] hover:bg-[#173A5C] rounded-lg disabled:opacity-60"
          >
            {savingSettings ? 'Saving...' : 'Save preferences'}
          </button>
        </div>
      </form>

      {/* Local Database Info & Maintenance */}
      <section className="border border-slate-200 rounded-xl bg-white p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <Database className="w-5 h-5 text-[#0F2942]" />
          <h3 className="text-base font-semibold text-slate-900">Local database</h3>
        </div>

        <dl className="grid grid-cols-2 sm:grid-cols-5 gap-4 text-xs">
          <div>
            <dt className="text-slate-500">Engine</dt>
            <dd className="mt-0.5 font-medium text-slate-900">IndexedDB</dd>
          </div>
          <div>
            <dt className="text-slate-500">Schema</dt>
            <dd className="mt-0.5 font-mono font-medium text-slate-900">v{CURRENT_SCHEMA_VERSION}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Products</dt>
            <dd className="mt-0.5 font-mono font-medium text-slate-900 tabular-nums">{productCount}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Movements</dt>
            <dd className="mt-0.5 font-mono font-medium text-slate-900 tabular-nums">{movementCount}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Groups</dt>
            <dd className="mt-0.5 font-mono font-medium text-slate-900 tabular-nums">{groupCount}</dd>
          </div>
        </dl>

        <p className="text-xs text-slate-500 font-mono">
          {DB_NAME} · App v{APP_VERSION}
        </p>

        {integrityMsg && (
          <div
            className={`p-3 rounded-lg border text-xs ${
              integrityMsg.tone === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {integrityMsg.text}
          </div>
        )}

        <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => void handleVerifyIntegrity()}
            disabled={checkingIntegrity}
            className="min-h-[42px] px-3.5 flex items-center gap-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <ShieldCheck className="w-4 h-4 text-[#0F2942]" />
            <span>{checkingIntegrity ? 'Checking...' : 'Verify stock consistency'}</span>
          </button>

          {productCount === 0 && (
            <button
              type="button"
              onClick={() => void handleLoadDemo()}
              disabled={loadingDemo}
              className="min-h-[42px] px-3.5 text-xs font-medium text-[#0F2942] bg-[#F0F5FA] border border-slate-300 rounded-lg hover:bg-slate-100"
            >
              {loadingDemo ? 'Loading...' : 'Load starter catalog'}
            </button>
          )}

          <button
            type="button"
            onClick={() => setClearDialogOpen(true)}
            disabled={productCount === 0 && movementCount === 0 && groupCount === 0}
            className="min-h-[42px] px-3.5 flex items-center gap-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 disabled:opacity-40"
          >
            <Trash2 className="w-4 h-4" />
            <span>Clear inventory data</span>
          </button>
        </div>
      </section>

      <ConfirmDialog
        open={clearDialogOpen}
        title="Clear all inventory data?"
        description="This permanently removes all products, groups, and stock movement history from IndexedDB on this device. Export a JSON backup first if you plan to restore your records later."
        confirmLabel="Clear all data"
        tone="danger"
        busy={clearing}
        onConfirm={() => void handleConfirmClear()}
        onCancel={() => setClearDialogOpen(false)}
      />
    </div>
  );
}
