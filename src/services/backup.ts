import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import {
  APP_ID,
  APP_NAME,
  APP_VERSION,
  CURRENT_SCHEMA_VERSION,
  db,
} from '../db/database';
import type {
  AppSettings,
  BackupPayload,
  BackupValidationResult,
  DuplicatePreview,
  InkType,
  Product,
  ProductGroup,
  RestoreMode,
  RestoreResult,
  StockMovement,
} from '../types/inventory';
import { INK_TYPES } from '../types/inventory';
import { getTodayLocal } from '../utils/format';
import { generateId } from '../utils/id';

const VALID_INK_TYPES = new Set<string>(INK_TYPES);

/**
 * Generate a meaningful filename with the app name and current date.
 */
export function getBackupFilename(): string {
  const dateStr = getTodayLocal();
  return `printer-ink-stock-manager-backup-${dateStr}.json`;
}

/**
 * Read the complete database state into a validated BackupPayload object.
 */
export async function buildBackupPayload(): Promise<BackupPayload> {
  const [groups, products, movements, settings] = await db.transaction(
    'r',
    [db.groups, db.products, db.movements, db.settings],
    async () =>
      Promise.all([
        db.groups.toArray(),
        db.products.toArray(),
        db.movements.toArray(),
        db.settings.toArray(),
      ]),
  );

  // Sort deterministically for readable, diff-friendly JSON backups.
  const sortedGroups = [...groups].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name),
  );
  const sortedProducts = [...products].sort((a, b) => a.code.localeCompare(b.code));
  const sortedMovements = [...movements].sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || a.txId.localeCompare(b.txId),
  );
  const sortedSettings = [...settings].sort((a, b) => a.key.localeCompare(b.key));

  return {
    appName: APP_NAME,
    appId: APP_ID,
    appVersion: APP_VERSION,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    groups: sortedGroups,
    products: sortedProducts,
    movements: sortedMovements,
    settings: sortedSettings,
  };
}

export interface ExportBackupResult {
  filename: string;
  method: 'android-share' | 'android-file' | 'web-download';
  message: string;
  sizeBytes: number;
  groupCount: number;
  productCount: number;
  movementCount: number;
}

/**
 * Export the entire database as a readable JSON file.
 * On Android, writes the file via Capacitor Filesystem and opens the native Share sheet.
 * On web browsers, triggers a standard file download.
 */
export async function exportBackupFile(): Promise<ExportBackupResult> {
  const payload = await buildBackupPayload();
  const jsonText = JSON.stringify(payload, null, 2);
  const filename = getBackupFilename();
  const sizeBytes = new Blob([jsonText], { type: 'application/json' }).size;
  const groupCount = payload.groups?.length ?? 0;
  const now = new Date().toISOString();

  if (Capacitor.isNativePlatform()) {
    try {
      const writeResult = await Filesystem.writeFile({
        path: filename,
        data: jsonText,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
      });

      try {
        await Share.share({
          title: 'Printer Ink Stock Backup',
          text: `Backup created on ${getTodayLocal()} (${payload.products.length} products, ${payload.movements.length} movements, ${groupCount} groups).`,
          url: writeResult.uri,
          dialogTitle: 'Save or share JSON backup',
        });

        await db.meta.put({ key: 'lastBackupAt', value: now, updatedAt: now });
        return {
          filename,
          method: 'android-share',
          message: `Backup ready to save or share: ${filename}`,
          sizeBytes,
          groupCount,
          productCount: payload.products.length,
          movementCount: payload.movements.length,
        };
      } catch (shareError) {
        const errMsg = shareError instanceof Error ? shareError.message.toLowerCase() : '';
        if (errMsg.includes('cancel')) {
          await db.meta.put({ key: 'lastBackupAt', value: now, updatedAt: now });
          return {
            filename,
            method: 'android-share',
            message: 'Share dialog was closed before saving.',
            sizeBytes,
            groupCount,
            productCount: payload.products.length,
            movementCount: payload.movements.length,
          };
        }

        await Filesystem.writeFile({
          path: filename,
          data: jsonText,
          directory: Directory.Documents,
          encoding: Encoding.UTF8,
        });

        await db.meta.put({ key: 'lastBackupAt', value: now, updatedAt: now });
        return {
          filename,
          method: 'android-file',
          message: `Backup saved to Documents/${filename}`,
          sizeBytes,
          groupCount,
          productCount: payload.products.length,
          movementCount: payload.movements.length,
        };
      }
    } catch (nativeErr) {
      throw new Error(
        `Failed to write backup on Android: ${nativeErr instanceof Error ? nativeErr.message : 'Unknown error'}`,
      );
    }
  }

  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  await db.meta.put({ key: 'lastBackupAt', value: now, updatedAt: now });

  return {
    filename,
    method: 'web-download',
    message: `Downloaded ${filename}`,
    sizeBytes,
    groupCount,
    productCount: payload.products.length,
    movementCount: payload.movements.length,
  };
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isNonNegativeSafeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isPositiveSafeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function isValidIsoDateOnly(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/**
 * Strictly validate an uploaded JSON backup string before showing the confirmation preview.
 * Accepts both schemaVersion 1 (legacy, no groups) and schemaVersion 2 (with optional groups).
 */
export function validateBackupJson(rawText: string): BackupValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!rawText || !rawText.trim()) {
    return { valid: false, errors: ['The selected file is empty.'], warnings };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      valid: false,
      errors: ['The selected file is not valid JSON. Please choose a valid backup file.'],
      warnings,
    };
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {
      valid: false,
      errors: ['Backup root must be a JSON object.'],
      warnings,
    };
  }

  const root = parsed as Record<string, unknown>;

  if (
    root.schemaVersion === undefined ||
    typeof root.schemaVersion !== 'number' ||
    !Number.isInteger(root.schemaVersion)
  ) {
    errors.push('Missing or invalid "schemaVersion" field.');
  } else if (root.schemaVersion < 1) {
    errors.push(`Unsupported schema version: ${root.schemaVersion}.`);
  } else if (root.schemaVersion > CURRENT_SCHEMA_VERSION) {
    errors.push(
      `This backup was created with a newer schema version (${root.schemaVersion}). Please update the app before restoring (supported: up to ${CURRENT_SCHEMA_VERSION}).`,
    );
  }

  if (root.appName !== undefined && root.appName !== APP_NAME) {
    warnings.push(`Backup appName "${String(root.appName)}" differs from "${APP_NAME}".`);
  }

  if (root.groups !== undefined && !Array.isArray(root.groups)) {
    errors.push('Invalid "groups" field (expected an array).');
  }
  if (!Array.isArray(root.products)) {
    errors.push('Missing or invalid "products" array.');
  }
  if (!Array.isArray(root.movements)) {
    errors.push('Missing or invalid "movements" array.');
  }
  if (root.settings !== undefined && !Array.isArray(root.settings)) {
    errors.push('Invalid "settings" field (expected an array).');
  }

  if (errors.length > 0) {
    return { valid: false, errors, warnings };
  }

  const rawGroups = (root.groups as unknown[]) ?? [];
  const rawProducts = root.products as unknown[];
  const rawMovements = root.movements as unknown[];
  const rawSettings = (root.settings as unknown[]) ?? [];

  if (root.schemaVersion === 1 && root.groups === undefined) {
    warnings.push('Legacy schema v1 backup detected (no product groups). All products will remain ungrouped and compatible.');
  }

  const validGroups: ProductGroup[] = [];
  const groupIds = new Set<string>();
  const groupNames = new Set<string>();
  const nowIso = new Date().toISOString();

  for (let i = 0; i < rawGroups.length; i += 1) {
    const item = rawGroups[i];
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      errors.push(`Group #${i + 1} is not a valid object.`);
      continue;
    }
    const g = item as Record<string, unknown>;
    if (!isNonEmptyString(g.id)) {
      errors.push(`Group #${i + 1} is missing a valid "id".`);
      continue;
    }
    const gId = g.id.trim();
    if (groupIds.has(gId)) {
      errors.push(`Duplicate group id "${gId}" found in backup.`);
      continue;
    }
    if (!isNonEmptyString(g.name)) {
      errors.push(`Group "${gId}" is missing a valid "name".`);
      continue;
    }
    const gName = g.name.trim();
    const gNameLower = gName.toLowerCase();
    if (groupNames.has(gNameLower)) {
      errors.push(`Duplicate group name "${gName}" found in backup.`);
      continue;
    }
    groupIds.add(gId);
    groupNames.add(gNameLower);

    validGroups.push({
      id: gId,
      name: gName,
      description: typeof g.description === 'string' ? g.description.trim() : '',
      sortOrder: typeof g.sortOrder === 'number' && Number.isFinite(g.sortOrder) ? g.sortOrder : i,
      createdAt: isNonEmptyString(g.createdAt) ? g.createdAt : nowIso,
      updatedAt: isNonEmptyString(g.updatedAt) ? g.updatedAt : nowIso,
    });
  }

  const validProducts: Product[] = [];
  const productIds = new Set<string>();
  const productCodes = new Set<string>();

  for (let i = 0; i < rawProducts.length; i += 1) {
    const item = rawProducts[i];
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      errors.push(`Product #${i + 1} is not a valid object.`);
      continue;
    }
    const p = item as Record<string, unknown>;
    if (!isNonEmptyString(p.id)) {
      errors.push(`Product #${i + 1} is missing a valid "id".`);
      continue;
    }
    const pId = p.id.trim();
    if (productIds.has(pId)) {
      errors.push(`Duplicate product id "${pId}" found in backup.`);
      continue;
    }
    if (!isNonEmptyString(p.name)) {
      errors.push(`Product "${pId}" is missing a valid "name".`);
      continue;
    }
    if (!isNonEmptyString(p.code)) {
      errors.push(`Product "${p.name}" is missing a valid "code".`);
      continue;
    }
    const upperCode = p.code.trim().toUpperCase();
    if (productCodes.has(upperCode)) {
      errors.push(`Duplicate product code "${upperCode}" found in backup.`);
      continue;
    }
    if (!isNonNegativeSafeInt(p.currentQuantity)) {
      errors.push(`Product "${upperCode}" has an invalid or negative "currentQuantity".`);
      continue;
    }
    if (!isNonNegativeSafeInt(p.minStockThreshold)) {
      errors.push(`Product "${upperCode}" has an invalid "minStockThreshold".`);
      continue;
    }
    if (typeof p.active !== 'boolean') {
      errors.push(`Product "${upperCode}" is missing boolean "active" status.`);
      continue;
    }

    const inkType: InkType =
      typeof p.inkType === 'string' && VALID_INK_TYPES.has(p.inkType)
        ? (p.inkType as InkType)
        : 'Other';
    if (inkType === 'Other' && p.inkType !== 'Other') {
      warnings.push(`Product "${upperCode}" had unknown inkType "${String(p.inkType)}"; mapped to "Other".`);
    }

    let resolvedGroupId: string | undefined;
    if (isNonEmptyString(p.groupId)) {
      const candidate = p.groupId.trim();
      if (groupIds.has(candidate)) {
        resolvedGroupId = candidate;
      } else {
        warnings.push(
          `Product "${upperCode}" references missing groupId "${candidate}"; it will be left ungrouped on restore.`,
        );
      }
    }

    productIds.add(pId);
    productCodes.add(upperCode);

    validProducts.push({
      id: pId,
      name: p.name.trim(),
      code: upperCode,
      inkType,
      color: isNonEmptyString(p.color) ? p.color.trim() : 'N/A',
      compatiblePrinter: isNonEmptyString(p.compatiblePrinter) ? p.compatiblePrinter.trim() : 'Unspecified',
      unit: isNonEmptyString(p.unit) ? p.unit.trim() : 'cartridge',
      currentQuantity: p.currentQuantity,
      minStockThreshold: p.minStockThreshold,
      description: typeof p.description === 'string' ? p.description.trim() : '',
      groupId: resolvedGroupId,
      active: p.active,
      createdAt: isNonEmptyString(p.createdAt) ? p.createdAt : nowIso,
      updatedAt: isNonEmptyString(p.updatedAt) ? p.updatedAt : nowIso,
    });
  }

  const validMovements: StockMovement[] = [];
  const movementIds = new Set<string>();
  const txIds = new Set<string>();
  const reqIds = new Set<string>();

  for (let i = 0; i < rawMovements.length; i += 1) {
    const item = rawMovements[i];
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      errors.push(`Movement #${i + 1} is not a valid object.`);
      continue;
    }
    const m = item as Record<string, unknown>;
    if (!isNonEmptyString(m.id)) {
      errors.push(`Movement #${i + 1} is missing a valid "id".`);
      continue;
    }
    const mId = m.id.trim();
    if (movementIds.has(mId)) {
      errors.push(`Duplicate movement id "${mId}" found in backup.`);
      continue;
    }
    if (!isNonEmptyString(m.txId)) {
      errors.push(`Movement "${mId}" is missing a valid "txId".`);
      continue;
    }
    const txId = m.txId.trim();
    if (txIds.has(txId)) {
      errors.push(`Duplicate transaction ID "${txId}" found in backup.`);
      continue;
    }
    if (!isNonEmptyString(m.productId)) {
      errors.push(`Movement "${txId}" is missing a valid "productId".`);
      continue;
    }
    const mProductId = m.productId.trim();
    if (!productIds.has(mProductId)) {
      errors.push(`Movement "${txId}" references missing productId "${mProductId}".`);
      continue;
    }
    if (m.type !== 'receive' && m.type !== 'issue') {
      errors.push(`Movement "${txId}" has invalid type "${String(m.type)}" (expected "receive" or "issue").`);
      continue;
    }
    if (!isPositiveSafeInt(m.quantity)) {
      errors.push(`Movement "${txId}" has invalid quantity (must be positive integer).`);
      continue;
    }
    if (!isNonNegativeSafeInt(m.previousBalance) || !isNonNegativeSafeInt(m.newBalance)) {
      errors.push(`Movement "${txId}" has invalid or negative balance values.`);
      continue;
    }
    const expectedBalance =
      m.type === 'receive' ? m.previousBalance + m.quantity : m.previousBalance - m.quantity;
    if (expectedBalance !== m.newBalance) {
      errors.push(
        `Movement "${txId}" balance mismatch (prev ${m.previousBalance}, qty ${m.quantity}, new ${m.newBalance}).`,
      );
      continue;
    }
    if (!isValidIsoDateOnly(m.date)) {
      errors.push(`Movement "${txId}" has invalid date "${String(m.date)}" (expected YYYY-MM-DD).`);
      continue;
    }

    const clientRequestId = isNonEmptyString(m.clientRequestId)
      ? m.clientRequestId.trim()
      : `restored-${mId}`;
    if (reqIds.has(clientRequestId)) {
      errors.push(`Duplicate clientRequestId "${clientRequestId}" found in backup.`);
      continue;
    }

    movementIds.add(mId);
    txIds.add(txId);
    reqIds.add(clientRequestId);

    const linkedProduct = validProducts.find((p) => p.id === mProductId);
    validMovements.push({
      id: mId,
      txId,
      productId: mProductId,
      productName: isNonEmptyString(m.productName)
        ? m.productName.trim()
        : (linkedProduct?.name ?? 'Unknown Product'),
      productCode: isNonEmptyString(m.productCode)
        ? m.productCode.trim()
        : (linkedProduct?.code ?? 'UNKNOWN'),
      type: m.type,
      quantity: m.quantity,
      previousBalance: m.previousBalance,
      newBalance: m.newBalance,
      date: m.date,
      party: isNonEmptyString(m.party) ? m.party.trim() : 'Unspecified',
      department: typeof m.department === 'string' ? m.department.trim() : undefined,
      printerModel: typeof m.printerModel === 'string' ? m.printerModel.trim() : undefined,
      referenceNumber: typeof m.referenceNumber === 'string' ? m.referenceNumber.trim() : undefined,
      remarks: typeof m.remarks === 'string' ? m.remarks.trim() : undefined,
      clientRequestId,
      createdAt: isNonEmptyString(m.createdAt) ? m.createdAt : `${m.date}T00:00:00.000Z`,
    });
  }

  const validSettings: AppSettings[] = [];
  const settingKeys = new Set<string>();
  for (let i = 0; i < rawSettings.length; i += 1) {
    const item = rawSettings[i];
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      errors.push(`Setting #${i + 1} is not a valid object.`);
      continue;
    }
    const s = item as Record<string, unknown>;
    if (!isNonEmptyString(s.key) || typeof s.value !== 'string') {
      errors.push(`Setting #${i + 1} must have string "key" and "value".`);
      continue;
    }
    if (!settingKeys.has(s.key)) {
      settingKeys.add(s.key);
      validSettings.push({
        key: s.key.trim(),
        value: s.value,
        updatedAt: isNonEmptyString(s.updatedAt) ? s.updatedAt : nowIso,
      });
    }
  }

  if (errors.length === 0) {
    const netByProduct = new Map<string, number>();
    for (const mov of validMovements) {
      const delta = mov.type === 'receive' ? mov.quantity : -mov.quantity;
      netByProduct.set(mov.productId, (netByProduct.get(mov.productId) ?? 0) + delta);
    }
    for (const p of validProducts) {
      const computed = netByProduct.get(p.id) ?? 0;
      if (computed < 0) {
        errors.push(`Product "${p.code}" movement history results in negative stock (${computed}).`);
      } else if (computed !== p.currentQuantity) {
        warnings.push(
          `Product "${p.code}" recorded stock (${p.currentQuantity}) differs from history total (${computed}); it will be reconciled on restore.`,
        );
      }
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors: errors.slice(0, 12), warnings };
  }

  const exportedAt = isNonEmptyString(root.exportedAt) ? root.exportedAt : 'Unknown';
  const payload: BackupPayload = {
    appName: isNonEmptyString(root.appName) ? root.appName : APP_NAME,
    appId: isNonEmptyString(root.appId) ? root.appId : APP_ID,
    appVersion: isNonEmptyString(root.appVersion) ? root.appVersion : '1.0.0',
    schemaVersion: root.schemaVersion as number,
    exportedAt,
    groups: validGroups,
    products: validProducts,
    movements: validMovements,
    settings: validSettings,
  };

  return {
    valid: true,
    errors: [],
    warnings,
    payload,
    summary: {
      appVersion: payload.appVersion,
      schemaVersion: payload.schemaVersion,
      exportedAt: payload.exportedAt,
      groupCount: validGroups.length,
      productCount: validProducts.length,
      activeProductCount: validProducts.filter((p) => p.active).length,
      movementCount: validMovements.length,
      settingsCount: validSettings.length,
    },
  };
}

/**
 * Inspect how a validated backup compares against the current local database
 * so the user sees duplicate/new counts before confirming a restore.
 */
export async function analyzeBackupDuplicates(payload: BackupPayload): Promise<DuplicatePreview> {
  const [existingGroups, existingProducts, existingMovements] = await Promise.all([
    db.groups.toArray(),
    db.products.toArray(),
    db.movements.toArray(),
  ]);

  const groupIds = new Set(existingGroups.map((g) => g.id));
  const groupNames = new Set(existingGroups.map((g) => g.name.toLowerCase()));
  let matchingGroups = 0;
  let newGroups = 0;
  for (const bg of payload.groups ?? []) {
    if (groupIds.has(bg.id) || groupNames.has(bg.name.toLowerCase())) {
      matchingGroups += 1;
    } else {
      newGroups += 1;
    }
  }

  const productIds = new Set(existingProducts.map((p) => p.id));
  const productCodes = new Set(existingProducts.map((p) => p.code.toUpperCase()));
  let matchingProducts = 0;
  let newProducts = 0;
  for (const bp of payload.products) {
    if (productIds.has(bp.id) || productCodes.has(bp.code.toUpperCase())) {
      matchingProducts += 1;
    } else {
      newProducts += 1;
    }
  }

  const movIds = new Set(existingMovements.map((m) => m.id));
  const txIds = new Set(existingMovements.map((m) => m.txId));
  const reqIds = new Set(existingMovements.map((m) => m.clientRequestId));
  let duplicateMovements = 0;
  let newMovements = 0;
  for (const bm of payload.movements) {
    if (movIds.has(bm.id) || txIds.has(bm.txId) || reqIds.has(bm.clientRequestId)) {
      duplicateMovements += 1;
    } else {
      newMovements += 1;
    }
  }

  return {
    matchingProducts,
    newProducts,
    matchingGroups,
    newGroups,
    duplicateMovements,
    newMovements,
  };
}

/**
 * Restore a validated BackupPayload into IndexedDB inside a single atomic rw transaction.
 * If any validation or write fails, IndexedDB rolls back automatically so existing data stays intact.
 */
export async function restoreBackup(
  payload: BackupPayload,
  mode: RestoreMode,
): Promise<RestoreResult> {
  const now = new Date().toISOString();
  const backupGroups = payload.groups ?? [];

  return db.transaction(
    'rw',
    [db.groups, db.products, db.movements, db.settings, db.meta],
    async () => {
      let groupsRestored = 0;
      let productsRestored = 0;
      let movementsRestored = 0;
      let movementsSkipped = 0;
      let settingsRestored = 0;
      let reconciledProducts = 0;

      if (mode === 'replace') {
        await db.movements.clear();
        await db.products.clear();
        await db.groups.clear();
        if (payload.settings.length > 0) {
          await db.settings.clear();
        }

        const validGroupIds = new Set(backupGroups.map((g) => g.id));
        if (backupGroups.length > 0) {
          await db.groups.bulkAdd(backupGroups);
          groupsRestored = backupGroups.length;
        }

        const netByProduct = new Map<string, number>();
        for (const mov of payload.movements) {
          const delta = mov.type === 'receive' ? mov.quantity : -mov.quantity;
          netByProduct.set(mov.productId, (netByProduct.get(mov.productId) ?? 0) + delta);
        }

        const sanitizedProducts = payload.products.map((p) => {
          const computed = netByProduct.get(p.id) ?? 0;
          if (computed < 0) {
            throw new Error(`Restore aborted: negative stock detected for ${p.code}.`);
          }
          if (computed !== p.currentQuantity) reconciledProducts += 1;
          return {
            ...p,
            groupId: p.groupId && validGroupIds.has(p.groupId) ? p.groupId : undefined,
            currentQuantity: computed,
          };
        });

        if (sanitizedProducts.length > 0) {
          await db.products.bulkAdd(sanitizedProducts);
          productsRestored = sanitizedProducts.length;
        }
        if (payload.movements.length > 0) {
          await db.movements.bulkAdd(payload.movements);
          movementsRestored = payload.movements.length;
        }
        if (payload.settings.length > 0) {
          await db.settings.bulkPut(payload.settings);
          settingsRestored = payload.settings.length;
        }
      } else {
        // MERGE MODE: Preserve existing records & prevent duplicates across groups/products/movements
        const existingGroups = await db.groups.toArray();
        const existingProducts = await db.products.toArray();
        const existingMovements = await db.movements.toArray();

        const groupById = new Map(existingGroups.map((g) => [g.id, g]));
        const groupByName = new Map(existingGroups.map((g) => [g.name.toLowerCase(), g]));
        const groupIdRemap = new Map<string, string>();
        const groupsToAdd: ProductGroup[] = [];

        for (const bg of backupGroups) {
          const byId = groupById.get(bg.id);
          const byName = groupByName.get(bg.name.toLowerCase());
          if (byId) {
            groupIdRemap.set(bg.id, byId.id);
          } else if (byName) {
            groupIdRemap.set(bg.id, byName.id);
          } else {
            groupIdRemap.set(bg.id, bg.id);
            groupsToAdd.push(bg);
            groupById.set(bg.id, bg);
            groupByName.set(bg.name.toLowerCase(), bg);
            groupsRestored += 1;
          }
        }
        if (groupsToAdd.length > 0) {
          await db.groups.bulkAdd(groupsToAdd);
        }

        const productById = new Map(existingProducts.map((p) => [p.id, p]));
        const productByCode = new Map(existingProducts.map((p) => [p.code.toUpperCase(), p]));
        const idRemap = new Map<string, string>();
        const productsToPut = new Map<string, Product>();

        for (const bp of payload.products) {
          const byId = productById.get(bp.id);
          const byCode = productByCode.get(bp.code.toUpperCase());
          const remappedGroupId = bp.groupId ? groupIdRemap.get(bp.groupId) : undefined;

          if (byId) {
            idRemap.set(bp.id, byId.id);
            productsToPut.set(byId.id, {
              ...byId,
              ...(bp.updatedAt > byId.updatedAt
                ? {
                    name: bp.name,
                    inkType: bp.inkType,
                    color: bp.color,
                    compatiblePrinter: bp.compatiblePrinter,
                    unit: bp.unit,
                    minStockThreshold: bp.minStockThreshold,
                    description: bp.description,
                    groupId: remappedGroupId ?? byId.groupId,
                    active: bp.active,
                    updatedAt: bp.updatedAt,
                  }
                : {}),
            });
          } else if (byCode) {
            idRemap.set(bp.id, byCode.id);
            productsToPut.set(byCode.id, byCode);
          } else {
            idRemap.set(bp.id, bp.id);
            const newProd: Product = {
              ...bp,
              groupId: remappedGroupId,
              currentQuantity: 0,
            };
            productsToPut.set(bp.id, newProd);
            productById.set(bp.id, newProd);
            productByCode.set(bp.code.toUpperCase(), newProd);
            productsRestored += 1;
          }
        }

        const existingMovIds = new Set(existingMovements.map((m) => m.id));
        const existingTxIds = new Set(existingMovements.map((m) => m.txId));
        const existingReqIds = new Set(existingMovements.map((m) => m.clientRequestId));

        const addedMovements: StockMovement[] = [];
        for (const bm of payload.movements) {
          if (
            existingMovIds.has(bm.id) ||
            existingTxIds.has(bm.txId) ||
            existingReqIds.has(bm.clientRequestId)
          ) {
            movementsSkipped += 1;
            continue;
          }
          const targetProductId = idRemap.get(bm.productId) ?? bm.productId;
          const targetProduct =
            productById.get(targetProductId) ?? productsToPut.get(targetProductId);
          if (!targetProduct) {
            throw new Error(`Restore aborted: could not resolve product for movement ${bm.txId}.`);
          }

          const remapped: StockMovement = {
            ...bm,
            id: existingMovIds.has(bm.id) ? generateId() : bm.id,
            productId: targetProductId,
            productName: targetProduct.name,
            productCode: targetProduct.code,
          };
          addedMovements.push(remapped);
          existingMovIds.add(remapped.id);
          existingTxIds.add(remapped.txId);
          existingReqIds.add(remapped.clientRequestId);
        }

        const allProductsMap = new Map(existingProducts.map((p) => [p.id, p]));
        for (const [id, prod] of productsToPut.entries()) {
          allProductsMap.set(id, prod);
        }

        const combinedMovements = [...existingMovements, ...addedMovements];
        const netByProduct = new Map<string, number>();
        for (const m of combinedMovements) {
          const delta = m.type === 'receive' ? m.quantity : -m.quantity;
          netByProduct.set(m.productId, (netByProduct.get(m.productId) ?? 0) + delta);
        }

        const updatedProducts: Product[] = [];
        for (const prod of allProductsMap.values()) {
          const computed = netByProduct.get(prod.id) ?? 0;
          if (computed < 0) {
            throw new Error(
              `Merge aborted: combined transaction history would create negative stock (${computed}) for ${prod.code}.`,
            );
          }
          if (productsToPut.has(prod.id) || prod.currentQuantity !== computed) {
            if (
              prod.currentQuantity !== computed &&
              existingProducts.some((ep) => ep.id === prod.id)
            ) {
              reconciledProducts += 1;
            }
            updatedProducts.push({ ...prod, currentQuantity: computed });
          }
        }

        if (updatedProducts.length > 0) {
          await db.products.bulkPut(updatedProducts);
        }
        if (addedMovements.length > 0) {
          await db.movements.bulkAdd(addedMovements);
          movementsRestored = addedMovements.length;
        }
        if (payload.settings.length > 0) {
          for (const s of payload.settings) {
            const existingSetting = await db.settings.get(s.key);
            if (!existingSetting) {
              await db.settings.put(s);
              settingsRestored += 1;
            }
          }
        }
      }

      await db.meta.bulkPut([
        { key: 'initialized', value: 'true', updatedAt: now },
        { key: 'schemaVersion', value: String(CURRENT_SCHEMA_VERSION), updatedAt: now },
        { key: 'lastRestoreAt', value: now, updatedAt: now },
        { key: 'lastRestoreMode', value: mode, updatedAt: now },
      ]);

      const [verifiedGroups, verifiedProducts, verifiedMovements, verifiedSettings] =
        await Promise.all([
          db.groups.count(),
          db.products.count(),
          db.movements.count(),
          db.settings.count(),
        ]);

      return {
        mode,
        groupsRestored,
        productsRestored,
        movementsRestored,
        movementsSkipped,
        settingsRestored,
        reconciledProducts,
        verifiedCounts: {
          groups: verifiedGroups,
          products: verifiedProducts,
          movements: verifiedMovements,
          settings: verifiedSettings,
        },
      };
    },
  );
}
