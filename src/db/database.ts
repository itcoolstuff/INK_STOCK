import Dexie, { type Table } from 'dexie';
import type {
  AppSettings,
  DbMeta,
  IssueStockInput,
  Product,
  ProductGroup,
  ProductInput,
  ReceiveStockInput,
  SettingsMap,
  StockMovement,
} from '../types/inventory';
import { generateId, generateTransactionId } from '../utils/id';
import { getTodayLocal } from '../utils/format';

export const DB_NAME = 'PrinterInkStockManagerDB';
export const CURRENT_SCHEMA_VERSION = 2;
export const APP_VERSION = '2.0.0';
export const APP_ID = 'com.inkstock.manager';
export const APP_NAME = 'Printer Ink Stock Manager';

export const DEFAULT_SETTINGS: SettingsMap = {
  organizationName: 'IT & Office Supplies',
  defaultUnit: 'cartridge',
  defaultMinThreshold: 2,
  dateFormat: 'YYYY-MM-DD',
};

export class PrinterInkStockDB extends Dexie {
  products!: Table<Product, string>;
  movements!: Table<StockMovement, string>;
  groups!: Table<ProductGroup, string>;
  settings!: Table<AppSettings, string>;
  meta!: Table<DbMeta, string>;

  constructor() {
    super(DB_NAME);

    /**
     * Schema Version 1 (preserved verbatim for seamless upgrades)
     */
    this.version(1).stores({
      products: 'id, &code, name, inkType, color, compatiblePrinter, active, currentQuantity, minStockThreshold, updatedAt',
      movements: 'id, &txId, &clientRequestId, productId, type, date, createdAt, referenceNumber, party',
      settings: 'key',
      meta: 'key',
    });

    /**
     * Schema Version 2
     * Adds optional flexible `groups` table and indexes `groupId` on `products`.
     * Existing v1 products and movements are preserved untouched with `groupId` unset.
     */
    this.version(2)
      .stores({
        products: 'id, &code, name, inkType, color, compatiblePrinter, groupId, active, currentQuantity, minStockThreshold, updatedAt',
        movements: 'id, &txId, &clientRequestId, productId, type, date, createdAt, referenceNumber, party',
        groups: 'id, &name, sortOrder, updatedAt',
        settings: 'key',
        meta: 'key',
      })
      .upgrade(() => {
        // Non-destructive: do not force existing products into categories.
      });
  }
}

export const db = new PrinterInkStockDB();

/**
 * Custom error classes for predictable UI feedback.
 */
export class DuplicateTransactionError extends Error {
  constructor(message = 'This transaction has already been recorded.') {
    super(message);
    this.name = 'DuplicateTransactionError';
  }
}

export class InsufficientStockError extends Error {
  available: number;
  requested: number;

  constructor(available: number, requested: number, productName: string) {
    super(
      `Insufficient stock for ${productName}. Available: ${available}, requested: ${requested}.`,
    );
    this.name = 'InsufficientStockError';
    this.available = available;
    this.requested = requested;
  }
}

const CATALOG_REVISION = 'real-stock-limit2-2026-12-22';

const LEGACY_MOCK_PRODUCT_IDS = new Set([
  'prod-hp-58x-blk',
  'prod-epson-003-cyan',
  'prod-canon-054-mag',
  'prod-brother-tn2420',
]);

const STARTER_PRODUCT_IDS = new Set([
  'prod-hp-206a-blk',
  'prod-hp-206a-cyn',
  'prod-hp-206a-yel',
  'prod-hp-206a-mag',
  'prod-hp-215a-blk',
  'prod-hp-215a-cyn',
  'prod-hp-215a-yel',
  'prod-hp-215a-mag',
  'prod-hp-414a-blk',
  'prod-hp-414a-cyn',
  'prod-hp-414a-yel',
  'prod-hp-414a-mag',
  'prod-hp-508a-blk',
  'prod-hp-508a-cyn',
  'prod-hp-508a-yel',
  'prod-hp-508a-mag',
  'prod-hp-58a-blk',
  'prod-2822a-blk',
  'prod-hp-664-blk',
  'prod-hp-664-tri',
  'prod-canon-075h-blk',
  'prod-canon-075h-cyn',
  'prod-canon-075h-mag',
  'prod-canon-075h-yel',
]);

/**
 * Initialize database metadata and default settings on first boot.
 * Seeds the user's real cartridge catalog, printer/department mappings,
 * and opening stock reception movements. Safely upgrades untouched starter databases.
 */
export async function initializeDatabase(): Promise<void> {
  await db.open();

  const existingInit = await db.meta.get('initialized');
  const now = new Date().toISOString();

  if (existingInit) {
    await db.transaction('rw', [db.products, db.movements, db.settings, db.meta], async () => {
      await db.meta.put({
        key: 'schemaVersion',
        value: String(CURRENT_SCHEMA_VERSION),
        updatedAt: now,
      });

      const revision = await db.meta.get('catalogRevision');
      if (revision?.value === CATALOG_REVISION) return;

      const demoFlag = await db.meta.get('demoLoaded');
      const existingProducts = await db.products.toArray();
      const existingMovementCount = await db.movements.count();

      const onlyLegacyMocks =
        existingProducts.length > 0 &&
        existingProducts.every((p) => LEGACY_MOCK_PRODUCT_IDS.has(p.id));

      const onlyUntouchedZeroCatalog =
        existingMovementCount === 0 &&
        existingProducts.length > 0 &&
        existingProducts.every(
          (p) => STARTER_PRODUCT_IDS.has(p.id) && p.currentQuantity === 0,
        );

      if ((demoFlag?.value === 'true' && onlyLegacyMocks) || onlyUntouchedZeroCatalog) {
        await db.movements.clear();
        await db.products.clear();
        await seedInitialCatalogInTransaction();
        await db.meta.put({ key: 'demoLoaded', value: 'false', updatedAt: now });
      } else if (revision?.value === 'real-stock-with-counts-2026-12-22') {
        // Non-destructive upgrade: clean confirmed notes & add Canon 075 standard-capacity variant
        const catalog = buildStarterCatalog();
        const cyan414 = await db.products.get('prod-hp-414a-cyn');
        if (cyan414 && cyan414.description?.includes('confirm count')) {
          await db.products.update('prod-hp-414a-cyn', {
            description: 'HP 414A series — shared by M480 and M479fdw',
            updatedAt: now,
          });
        }
        const cyanMov = await db.movements.get('mov-opening-prod-hp-414a-cyn');
        if (cyanMov && cyanMov.remarks?.includes('confirm if 3B')) {
          await db.movements.update('mov-opening-prod-hp-414a-cyn', {
            remarks: 'Initial opening stock count',
          });
        }
        for (const [id, label] of [
          ['prod-canon-075h-blk', 'Canon 075H Black Toner Cartridge (High-Capacity)'],
          ['prod-canon-075h-cyn', 'Canon 075H Cyan Toner Cartridge (High-Capacity)'],
          ['prod-canon-075h-mag', 'Canon 075H Magenta Toner Cartridge (High-Capacity)'],
          ['prod-canon-075h-yel', 'Canon 075H Yellow Toner Cartridge (High-Capacity)'],
        ] as const) {
          const item = await db.products.get(id);
          if (item && item.description?.includes('count pending')) {
            await db.products.update(id, {
              name: label,
              description: 'Canon CRG-075H high-capacity — out of stock',
              updatedAt: now,
            });
          }
        }
        const canon075Standard = catalog.products.filter((p) =>
          p.id.startsWith('prod-canon-075-'),
        );
        for (const p of canon075Standard) {
          const exists = await db.products.get(p.id);
          const codeExists = await db.products.where('code').equalsIgnoreCase(p.code).first();
          if (!exists && !codeExists) {
            await db.products.add(p);
          }
        }
      } else if (revision?.value === 'real-stock-canon-075-2026-12-22') {
        const allProducts = await db.products.toArray();
        for (const p of allProducts) {
          if (p.minStockThreshold !== 2) {
            await db.products.update(p.id, { minStockThreshold: 2, updatedAt: now });
          }
        }
        await db.settings.put({ key: 'defaultMinThreshold', value: '2', updatedAt: now });
      }

      await db.meta.put({ key: 'catalogRevision', value: CATALOG_REVISION, updatedAt: now });
    });
    return;
  }

  await db.transaction('rw', [db.products, db.movements, db.settings, db.meta], async () => {
    const stillUninitialized = await db.meta.get('initialized');
    if (stillUninitialized) return;

    const settingEntries: AppSettings[] = [
      { key: 'organizationName', value: DEFAULT_SETTINGS.organizationName, updatedAt: now },
      { key: 'defaultUnit', value: DEFAULT_SETTINGS.defaultUnit, updatedAt: now },
      { key: 'defaultMinThreshold', value: String(DEFAULT_SETTINGS.defaultMinThreshold), updatedAt: now },
      { key: 'dateFormat', value: DEFAULT_SETTINGS.dateFormat, updatedAt: now },
    ];
    await db.settings.bulkPut(settingEntries);

    await seedInitialCatalogInTransaction();

    await db.meta.bulkPut([
      { key: 'initialized', value: 'true', updatedAt: now },
      { key: 'schemaVersion', value: String(CURRENT_SCHEMA_VERSION), updatedAt: now },
      { key: 'appVersion', value: APP_VERSION, updatedAt: now },
      { key: 'createdAt', value: now, updatedAt: now },
      { key: 'catalogRevision', value: CATALOG_REVISION, updatedAt: now },
      { key: 'demoLoaded', value: 'false', updatedAt: now },
    ]);
  });
}

function buildStarterCatalog(): { products: Product[]; movements: StockMovement[] } {
  const today = getTodayLocal();
  const compactDate = today.replace(/-/g, '');
  const now = new Date().toISOString();

  const items: Array<{
    id: string;
    name: string;
    code: string;
    inkType: Product['inkType'];
    color: string;
    compatiblePrinter: string;
    quantity: number;
    minStockThreshold: number;
    description: string;
    openingRemarks?: string;
    txSuffix: string;
  }> = [
    // HP 206A — Color LaserJet Pro MFP M283cdw (Credits)
    {
      id: 'prod-hp-206a-blk',
      name: 'HP 206A Black Toner Cartridge',
      code: 'W2110A',
      inkType: 'Toner Cartridge',
      color: 'Black',
      compatiblePrinter: 'HP Color LaserJet Pro MFP M283cdw (Credits)',
      quantity: 2,
      minStockThreshold: 2,
      description: 'HP 206A series — Credits',
      txSuffix: '206ABK',
    },
    {
      id: 'prod-hp-206a-cyn',
      name: 'HP 206A Cyan Toner Cartridge',
      code: 'W2111A',
      inkType: 'Toner Cartridge',
      color: 'Cyan',
      compatiblePrinter: 'HP Color LaserJet Pro MFP M283cdw (Credits)',
      quantity: 2,
      minStockThreshold: 2,
      description: 'HP 206A series — Credits',
      txSuffix: '206ACN',
    },
    {
      id: 'prod-hp-206a-yel',
      name: 'HP 206A Yellow Toner Cartridge',
      code: 'W2112A',
      inkType: 'Toner Cartridge',
      color: 'Yellow',
      compatiblePrinter: 'HP Color LaserJet Pro MFP M283cdw (Credits)',
      quantity: 3,
      minStockThreshold: 2,
      description: 'HP 206A series — Credits',
      txSuffix: '206AYL',
    },
    {
      id: 'prod-hp-206a-mag',
      name: 'HP 206A Magenta Toner Cartridge',
      code: 'W2113A',
      inkType: 'Toner Cartridge',
      color: 'Magenta',
      compatiblePrinter: 'HP Color LaserJet Pro MFP M283cdw (Credits)',
      quantity: 1,
      minStockThreshold: 2,
      description: 'HP 206A series — Credits',
      txSuffix: '206AMG',
    },

    // HP 215A — Color LaserJet Pro MFP M182nw (Comptabilite)
    {
      id: 'prod-hp-215a-blk',
      name: 'HP 215A Black Toner Cartridge',
      code: 'W2310A',
      inkType: 'Toner Cartridge',
      color: 'Black',
      compatiblePrinter: 'HP Color LaserJet Pro MFP M182nw (Comptabilite)',
      quantity: 3,
      minStockThreshold: 2,
      description: 'HP 215A series — Comptabilite',
      txSuffix: '215ABK',
    },
    {
      id: 'prod-hp-215a-cyn',
      name: 'HP 215A Cyan Toner Cartridge',
      code: 'W2311A',
      inkType: 'Toner Cartridge',
      color: 'Cyan',
      compatiblePrinter: 'HP Color LaserJet Pro MFP M182nw (Comptabilite)',
      quantity: 2,
      minStockThreshold: 2,
      description: 'HP 215A series — Comptabilite',
      txSuffix: '215ACN',
    },
    {
      id: 'prod-hp-215a-yel',
      name: 'HP 215A Yellow Toner Cartridge',
      code: 'W2312A',
      inkType: 'Toner Cartridge',
      color: 'Yellow',
      compatiblePrinter: 'HP Color LaserJet Pro MFP M182nw (Comptabilite)',
      quantity: 3,
      minStockThreshold: 2,
      description: 'HP 215A series — Comptabilite',
      txSuffix: '215AYL',
    },
    {
      id: 'prod-hp-215a-mag',
      name: 'HP 215A Magenta Toner Cartridge',
      code: 'W2313A',
      inkType: 'Toner Cartridge',
      color: 'Magenta',
      compatiblePrinter: 'HP Color LaserJet Pro MFP M182nw (Comptabilite)',
      quantity: 3,
      minStockThreshold: 2,
      description: 'HP 215A series — Comptabilite',
      txSuffix: '215AMG',
    },

    // HP 414A — Color LaserJet Enterprise MFP M480 (Importation & Bureau DG) / Pro MFP M479fdw (Call Center)
    {
      id: 'prod-hp-414a-blk',
      name: 'HP 414A Black Toner Cartridge',
      code: 'W2020A',
      inkType: 'Toner Cartridge',
      color: 'Black',
      compatiblePrinter: 'HP Color LaserJet Enterprise MFP M480 (Importation & Bureau DG) / Pro MFP M479fdw (Call Center)',
      quantity: 2,
      minStockThreshold: 2,
      description: 'HP 414A series — shared by M480 and M479fdw',
      txSuffix: '414ABK',
    },
    {
      id: 'prod-hp-414a-cyn',
      name: 'HP 414A Cyan Toner Cartridge',
      code: 'W2021A',
      inkType: 'Toner Cartridge',
      color: 'Cyan',
      compatiblePrinter: 'HP Color LaserJet Enterprise MFP M480 (Importation & Bureau DG) / Pro MFP M479fdw (Call Center)',
      quantity: 3,
      minStockThreshold: 2,
      description: 'HP 414A series — shared by M480 and M479fdw',
      txSuffix: '414ACN',
    },
    {
      id: 'prod-hp-414a-yel',
      name: 'HP 414A Yellow Toner Cartridge',
      code: 'W2022A',
      inkType: 'Toner Cartridge',
      color: 'Yellow',
      compatiblePrinter: 'HP Color LaserJet Enterprise MFP M480 (Importation & Bureau DG) / Pro MFP M479fdw (Call Center)',
      quantity: 4,
      minStockThreshold: 2,
      description: 'HP 414A series — shared by M480 and M479fdw',
      txSuffix: '414AYL',
    },
    {
      id: 'prod-hp-414a-mag',
      name: 'HP 414A Magenta Toner Cartridge',
      code: 'W2023A',
      inkType: 'Toner Cartridge',
      color: 'Magenta',
      compatiblePrinter: 'HP Color LaserJet Enterprise MFP M480 (Importation & Bureau DG) / Pro MFP M479fdw (Call Center)',
      quantity: 2,
      minStockThreshold: 2,
      description: 'HP 414A series — shared by M480 and M479fdw',
      txSuffix: '414AMG',
    },

    // HP 508A — Color LaserJet Enterprise MFP M577 (Bureau DG Upstairs)
    {
      id: 'prod-hp-508a-blk',
      name: 'HP 508A Black Toner Cartridge',
      code: 'CF360A',
      inkType: 'Toner Cartridge',
      color: 'Black',
      compatiblePrinter: 'HP Color LaserJet Enterprise MFP M577 (Bureau DG Upstairs)',
      quantity: 3,
      minStockThreshold: 2,
      description: 'HP 508A series — Bureau DG Upstairs',
      txSuffix: '508ABK',
    },
    {
      id: 'prod-hp-508a-cyn',
      name: 'HP 508A Cyan Toner Cartridge',
      code: 'CF361A',
      inkType: 'Toner Cartridge',
      color: 'Cyan',
      compatiblePrinter: 'HP Color LaserJet Enterprise MFP M577 (Bureau DG Upstairs)',
      quantity: 1,
      minStockThreshold: 2,
      description: 'HP 508A series — Bureau DG Upstairs',
      txSuffix: '508ACN',
    },
    {
      id: 'prod-hp-508a-yel',
      name: 'HP 508A Yellow Toner Cartridge',
      code: 'CF362A',
      inkType: 'Toner Cartridge',
      color: 'Yellow',
      compatiblePrinter: 'HP Color LaserJet Enterprise MFP M577 (Bureau DG Upstairs)',
      quantity: 1,
      minStockThreshold: 2,
      description: 'HP 508A series — Bureau DG Upstairs',
      txSuffix: '508AYL',
    },
    {
      id: 'prod-hp-508a-mag',
      name: 'HP 508A Magenta Toner Cartridge',
      code: 'CF363A',
      inkType: 'Toner Cartridge',
      color: 'Magenta',
      compatiblePrinter: 'HP Color LaserJet Enterprise MFP M577 (Bureau DG Upstairs)',
      quantity: 1,
      minStockThreshold: 2,
      description: 'HP 508A series — Bureau DG Upstairs',
      txSuffix: '508AMG',
    },

    // HP 58A Black only — LaserJet Pro MFP M428fdw (HR Office)
    {
      id: 'prod-hp-58a-blk',
      name: 'HP 58A Black Toner Cartridge',
      code: 'CF258A',
      inkType: 'Toner Cartridge',
      color: 'Black',
      compatiblePrinter: 'HP LaserJet Pro MFP M428fdw (HR Office)',
      quantity: 2,
      minStockThreshold: 2,
      description: 'HP 58A Black only — HR Office',
      txSuffix: '58ABK0',
    },

    // Toshiba T-2822U Black — e-STUDIO 2822AF (Reception) / 2822AM (Caisse, Depot HQ, Depot5)
    {
      id: 'prod-2822a-blk',
      name: 'Toshiba T-2822U Black Toner Cartridge',
      code: 'T-2822U',
      inkType: 'Toner Cartridge',
      color: 'Black',
      compatiblePrinter: 'Toshiba e-STUDIO 2822AF (Reception) / 2822AM (Caisse, Depot HQ, Depot5)',
      quantity: 5,
      minStockThreshold: 2,
      description: 'Black toner for 4 Toshiba e-STUDIO printers (2 + 3 opening count)',
      openingRemarks: 'Opening stock count (2 + 3 = 5 units)',
      txSuffix: 'T2822U',
    },

    // HP 664 Black & Tri-Color — Ink Advantage DeskJet 5275 (Mme Anglade)
    {
      id: 'prod-hp-664-blk',
      name: 'HP 664 Black Ink Cartridge',
      code: '664-BK',
      inkType: 'Ink Cartridge',
      color: 'Black',
      compatiblePrinter: 'HP Ink Advantage DeskJet 5275 (Mme Anglade)',
      quantity: 0,
      minStockThreshold: 2,
      description: 'HP 664 Black — out of stock, reorder needed',
      txSuffix: '664BLK',
    },
    {
      id: 'prod-hp-664-tri',
      name: 'HP 664 Tri-Color Ink Cartridge',
      code: '664-TC',
      inkType: 'Ink Cartridge',
      color: 'Tri-Color',
      compatiblePrinter: 'HP Ink Advantage DeskJet 5275 (Mme Anglade)',
      quantity: 2,
      minStockThreshold: 2,
      description: 'HP 664 Tri-Color — Mme Anglade',
      txSuffix: '664TRI',
    },

    // Canon 075H High-Capacity — Color imageCLASS MF665Cdw (Bureau Controle)
    {
      id: 'prod-canon-075h-blk',
      name: 'Canon 075H Black Toner Cartridge (High-Capacity)',
      code: '6369C001',
      inkType: 'Toner Cartridge',
      color: 'Black',
      compatiblePrinter: 'Canon Color imageCLASS MF665Cdw (Bureau Controle)',
      quantity: 0,
      minStockThreshold: 2,
      description: 'Canon CRG-075H high-capacity (~3,500 pages) — out of stock',
      txSuffix: '075HBK',
    },
    {
      id: 'prod-canon-075h-cyn',
      name: 'Canon 075H Cyan Toner Cartridge (High-Capacity)',
      code: '6368C001',
      inkType: 'Toner Cartridge',
      color: 'Cyan',
      compatiblePrinter: 'Canon Color imageCLASS MF665Cdw (Bureau Controle)',
      quantity: 0,
      minStockThreshold: 2,
      description: 'Canon CRG-075H high-capacity (~2,500 pages) — out of stock',
      txSuffix: '075HCN',
    },
    {
      id: 'prod-canon-075h-mag',
      name: 'Canon 075H Magenta Toner Cartridge (High-Capacity)',
      code: '6367C001',
      inkType: 'Toner Cartridge',
      color: 'Magenta',
      compatiblePrinter: 'Canon Color imageCLASS MF665Cdw (Bureau Controle)',
      quantity: 0,
      minStockThreshold: 2,
      description: 'Canon CRG-075H high-capacity (~2,500 pages) — out of stock',
      txSuffix: '075HMG',
    },
    {
      id: 'prod-canon-075h-yel',
      name: 'Canon 075H Yellow Toner Cartridge (High-Capacity)',
      code: '6366C001',
      inkType: 'Toner Cartridge',
      color: 'Yellow',
      compatiblePrinter: 'Canon Color imageCLASS MF665Cdw (Bureau Controle)',
      quantity: 0,
      minStockThreshold: 2,
      description: 'Canon CRG-075H high-capacity (~2,500 pages) — out of stock',
      txSuffix: '075HYL',
    },

    // Canon 075 Standard-Capacity — Color imageCLASS MF665Cdw (Bureau Controle)
    {
      id: 'prod-canon-075-blk',
      name: 'Canon 075 Black Toner Cartridge (Standard)',
      code: '6365C001',
      inkType: 'Toner Cartridge',
      color: 'Black',
      compatiblePrinter: 'Canon Color imageCLASS MF665Cdw (Bureau Controle)',
      quantity: 0,
      minStockThreshold: 2,
      description: 'Canon CRG-075 standard capacity (~1,400 pages) — count pending',
      txSuffix: '075SBK',
    },
    {
      id: 'prod-canon-075-cyn',
      name: 'Canon 075 Cyan Toner Cartridge (Standard)',
      code: '6364C001',
      inkType: 'Toner Cartridge',
      color: 'Cyan',
      compatiblePrinter: 'Canon Color imageCLASS MF665Cdw (Bureau Controle)',
      quantity: 0,
      minStockThreshold: 2,
      description: 'Canon CRG-075 standard capacity (~1,300 pages) — count pending',
      txSuffix: '075SCN',
    },
    {
      id: 'prod-canon-075-mag',
      name: 'Canon 075 Magenta Toner Cartridge (Standard)',
      code: '6363C001',
      inkType: 'Toner Cartridge',
      color: 'Magenta',
      compatiblePrinter: 'Canon Color imageCLASS MF665Cdw (Bureau Controle)',
      quantity: 0,
      minStockThreshold: 2,
      description: 'Canon CRG-075 standard capacity (~1,300 pages) — count pending',
      txSuffix: '075SMG',
    },
    {
      id: 'prod-canon-075-yel',
      name: 'Canon 075 Yellow Toner Cartridge (Standard)',
      code: '6362C001',
      inkType: 'Toner Cartridge',
      color: 'Yellow',
      compatiblePrinter: 'Canon Color imageCLASS MF665Cdw (Bureau Controle)',
      quantity: 0,
      minStockThreshold: 2,
      description: 'Canon CRG-075 standard capacity (~1,300 pages) — count pending',
      txSuffix: '075SYL',
    },
  ];

  const products: Product[] = items.map((item) => ({
    id: item.id,
    name: item.name,
    code: item.code,
    inkType: item.inkType,
    color: item.color,
    compatiblePrinter: item.compatiblePrinter,
    unit: 'cartridge',
    currentQuantity: item.quantity,
    minStockThreshold: item.minStockThreshold,
    description: item.description,
    active: true,
    createdAt: `${today}T00:00:00.000Z`,
    updatedAt: now,
  }));

  const movements: StockMovement[] = items
    .filter((item) => item.quantity > 0)
    .map((item) => ({
      id: `mov-opening-${item.id}`,
      txId: `RCV-${compactDate}-${item.txSuffix}`,
      productId: item.id,
      productName: item.name,
      productCode: item.code,
      type: 'receive',
      quantity: item.quantity,
      previousBalance: 0,
      newBalance: item.quantity,
      date: today,
      party: 'Opening Stock Balance',
      referenceNumber: 'OPENING',
      remarks: item.openingRemarks ?? 'Initial opening stock count',
      clientRequestId: `opening-init-${item.id}`,
      createdAt: now,
    }));

  return { products, movements };
}

/**
 * Seed the user's real 24-cartridge catalog and consistent opening stock movements inside an active tx.
 */
async function seedInitialCatalogInTransaction(): Promise<void> {
  const existingProducts = await db.products.count();
  if (existingProducts > 0) return;
  const { products, movements } = buildStarterCatalog();
  await db.products.bulkAdd(products);
  if (movements.length > 0) {
    await db.movements.bulkAdd(movements);
  }
}

export async function loadDemoData(): Promise<void> {
  await db.transaction('rw', [db.products, db.meta], async () => {
    await seedInitialCatalogInTransaction();
    await db.meta.bulkPut([
      { key: 'catalogRevision', value: CATALOG_REVISION, updatedAt: new Date().toISOString() },
      { key: 'demoLoaded', value: 'false', updatedAt: new Date().toISOString() },
    ]);
  });
}

/**
 * Create a new product. If initialQuantity > 0, atomically records an opening
 * stock reception movement so stock remains 100% consistent with transaction history.
 */
export async function createProduct(input: ProductInput): Promise<Product> {
  const name = input.name.trim();
  const code = input.code.trim().toUpperCase();
  const color = input.color.trim();
  const compatiblePrinter = input.compatiblePrinter.trim();
  const unit = input.unit.trim() || 'cartridge';
  const minStockThreshold = Math.max(0, Math.floor(input.minStockThreshold));
  const initialQuantity = Math.max(0, Math.floor(input.initialQuantity ?? 0));

  if (!name) throw new Error('Product name is required.');
  if (!code) throw new Error('Product code / cartridge reference is required.');
  if (!color) throw new Error('Color is required.');
  if (!compatiblePrinter) throw new Error('Compatible printer model is required.');

  const now = new Date().toISOString();
  const today = getTodayLocal();
  const normalizedGroupId = input.groupId?.trim() || undefined;
  const product: Product = {
    id: generateId(),
    name,
    code,
    inkType: input.inkType,
    color,
    compatiblePrinter,
    unit,
    currentQuantity: initialQuantity,
    minStockThreshold,
    description: input.description?.trim() || '',
    groupId: normalizedGroupId,
    active: true,
    createdAt: now,
    updatedAt: now,
  };

  await db.transaction('rw', [db.products, db.movements], async () => {
    const duplicate = await db.products.where('code').equalsIgnoreCase(code).first();
    if (duplicate) {
      throw new Error(`A product with code "${code}" already exists (${duplicate.name}).`);
    }

    await db.products.add(product);

    if (initialQuantity > 0) {
      const openingMovement: StockMovement = {
        id: generateId(),
        txId: generateTransactionId('receive', today),
        productId: product.id,
        productName: product.name,
        productCode: product.code,
        type: 'receive',
        quantity: initialQuantity,
        previousBalance: 0,
        newBalance: initialQuantity,
        date: today,
        party: 'Opening Stock Balance',
        referenceNumber: 'OPENING',
        remarks: 'Initial stock recorded when product was registered',
        clientRequestId: `opening-${product.id}`,
        createdAt: now,
      };
      await db.movements.add(openingMovement);
    }
  });

  return product;
}

/**
 * Update product metadata without altering stock quantity (all stock changes go through movements).
 */
export async function updateProduct(
  productId: string,
  input: Omit<ProductInput, 'initialQuantity'>,
): Promise<Product> {
  const name = input.name.trim();
  const code = input.code.trim().toUpperCase();
  const color = input.color.trim();
  const compatiblePrinter = input.compatiblePrinter.trim();
  const unit = input.unit.trim() || 'cartridge';
  const minStockThreshold = Math.max(0, Math.floor(input.minStockThreshold));

  if (!name) throw new Error('Product name is required.');
  if (!code) throw new Error('Product code / cartridge reference is required.');
  if (!color) throw new Error('Color is required.');
  if (!compatiblePrinter) throw new Error('Compatible printer model is required.');

  return db.transaction('rw', [db.products], async () => {
    const existing = await db.products.get(productId);
    if (!existing) throw new Error('Product not found.');

    const duplicate = await db.products.where('code').equalsIgnoreCase(code).first();
    if (duplicate && duplicate.id !== productId) {
      throw new Error(`Another product already uses code "${code}" (${duplicate.name}).`);
    }

    const normalizedGroupId = input.groupId?.trim() || undefined;
    const updated: Product = {
      ...existing,
      name,
      code,
      inkType: input.inkType,
      color,
      compatiblePrinter,
      unit,
      minStockThreshold,
      description: input.description?.trim() || '',
      groupId: normalizedGroupId,
      updatedAt: new Date().toISOString(),
    };

    await db.products.put(updated);
    return updated;
  });
}

/**
 * Group / Category CRUD helpers (optional organization; never alters stock quantities).
 */
export async function createGroup(nameRaw: string, descriptionRaw?: string): Promise<ProductGroup> {
  const name = nameRaw.trim();
  if (!name) throw new Error('Group name is required.');

  const now = new Date().toISOString();
  return db.transaction('rw', [db.groups], async () => {
    const existing = await db.groups.where('name').equalsIgnoreCase(name).first();
    if (existing) {
      throw new Error(`A group named "${existing.name}" already exists.`);
    }
    const count = await db.groups.count();
    const group: ProductGroup = {
      id: generateId(),
      name,
      description: descriptionRaw?.trim() || '',
      sortOrder: count,
      createdAt: now,
      updatedAt: now,
    };
    await db.groups.add(group);
    return group;
  });
}

export async function updateGroup(
  groupId: string,
  nameRaw: string,
  descriptionRaw?: string,
): Promise<ProductGroup> {
  const name = nameRaw.trim();
  if (!name) throw new Error('Group name is required.');

  return db.transaction('rw', [db.groups], async () => {
    const existing = await db.groups.get(groupId);
    if (!existing) throw new Error('Group not found.');

    const duplicate = await db.groups.where('name').equalsIgnoreCase(name).first();
    if (duplicate && duplicate.id !== groupId) {
      throw new Error(`Another group is already named "${duplicate.name}".`);
    }

    const updated: ProductGroup = {
      ...existing,
      name,
      description: descriptionRaw?.trim() || '',
      updatedAt: new Date().toISOString(),
    };
    await db.groups.put(updated);
    return updated;
  });
}

export async function deleteGroup(groupId: string): Promise<number> {
  const now = new Date().toISOString();
  return db.transaction('rw', [db.groups, db.products], async () => {
    const existing = await db.groups.get(groupId);
    if (!existing) throw new Error('Group not found.');

    const assigned = await db.products.filter((p) => p.groupId === groupId).toArray();
    for (const product of assigned) {
      await db.products.update(product.id, { groupId: undefined, updatedAt: now });
    }
    await db.groups.delete(groupId);
    return assigned.length;
  });
}

/**
 * Activate or deactivate a product. Historical records are always preserved.
 */
export async function setProductActive(productId: string, active: boolean): Promise<Product> {
  return db.transaction('rw', [db.products], async () => {
    const existing = await db.products.get(productId);
    if (!existing) throw new Error('Product not found.');
    const updated: Product = {
      ...existing,
      active,
      updatedAt: new Date().toISOString(),
    };
    await db.products.put(updated);
    return updated;
  });
}

/**
 * Transaction-safe stock reception. Prevents duplicate submissions via clientRequestId.
 */
export async function receiveStock(input: ReceiveStockInput): Promise<{
  product: Product;
  movement: StockMovement;
}> {
  const quantity = Math.floor(input.quantity);
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    throw new Error('Quantity received must be a positive whole number.');
  }
  const supplier = input.supplier.trim();
  if (!supplier) {
    throw new Error('Supplier or requisition department is required.');
  }
  const date = input.date.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error('Please enter a valid date.');
  }
  if (!input.clientRequestId) {
    throw new Error('Missing transaction request identifier.');
  }

  return db.transaction('rw', [db.products, db.movements], async () => {
    const existingReq = await db.movements
      .where('clientRequestId')
      .equals(input.clientRequestId)
      .first();
    if (existingReq) {
      throw new DuplicateTransactionError();
    }

    const product = await db.products.get(input.productId);
    if (!product) {
      throw new Error('Selected product was not found.');
    }
    if (!product.active) {
      throw new Error('Cannot receive stock for an inactive product. Reactivate it first.');
    }

    const previousBalance = product.currentQuantity;
    const newBalance = previousBalance + quantity;
    const now = new Date().toISOString();

    const updatedProduct: Product = {
      ...product,
      currentQuantity: newBalance,
      updatedAt: now,
    };

    const movement: StockMovement = {
      id: generateId(),
      txId: generateTransactionId('receive', date),
      productId: product.id,
      productName: product.name,
      productCode: product.code,
      type: 'receive',
      quantity,
      previousBalance,
      newBalance,
      date,
      party: supplier,
      referenceNumber: input.referenceNumber?.trim() || '',
      remarks: input.remarks?.trim() || '',
      clientRequestId: input.clientRequestId,
      createdAt: now,
    };

    await db.products.put(updatedProduct);
    await db.movements.add(movement);

    return { product: updatedProduct, movement };
  });
}

/**
 * Transaction-safe stock issuance. Strictly rejects insufficient stock and prevents duplicates.
 */
export async function issueStock(input: IssueStockInput): Promise<{
  product: Product;
  movement: StockMovement;
}> {
  const quantity = Math.floor(input.quantity);
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    throw new Error('Quantity issued must be a positive whole number.');
  }
  const requestedBy = input.requestedBy.trim();
  if (!requestedBy) {
    throw new Error('Requested by / recipient is required.');
  }
  const department = input.department.trim();
  if (!department) {
    throw new Error('Department or destination is required.');
  }
  const printerModel = input.printerModel.trim();
  if (!printerModel) {
    throw new Error('Printer model is required.');
  }
  const date = input.date.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error('Please enter a valid date.');
  }
  if (!input.clientRequestId) {
    throw new Error('Missing transaction request identifier.');
  }

  return db.transaction('rw', [db.products, db.movements], async () => {
    const existingReq = await db.movements
      .where('clientRequestId')
      .equals(input.clientRequestId)
      .first();
    if (existingReq) {
      throw new DuplicateTransactionError();
    }

    const product = await db.products.get(input.productId);
    if (!product) {
      throw new Error('Selected product was not found.');
    }
    if (!product.active) {
      throw new Error('Cannot issue stock for an inactive product.');
    }

    const previousBalance = product.currentQuantity;
    if (previousBalance < quantity) {
      throw new InsufficientStockError(previousBalance, quantity, product.name);
    }

    const newBalance = previousBalance - quantity;
    if (newBalance < 0) {
      throw new InsufficientStockError(previousBalance, quantity, product.name);
    }

    const now = new Date().toISOString();
    const updatedProduct: Product = {
      ...product,
      currentQuantity: newBalance,
      updatedAt: now,
    };

    const movement: StockMovement = {
      id: generateId(),
      txId: generateTransactionId('issue', date),
      productId: product.id,
      productName: product.name,
      productCode: product.code,
      type: 'issue',
      quantity,
      previousBalance,
      newBalance,
      date,
      party: requestedBy,
      department,
      printerModel,
      remarks: input.remarks?.trim() || '',
      clientRequestId: input.clientRequestId,
      createdAt: now,
    };

    await db.products.put(updatedProduct);
    await db.movements.add(movement);

    return { product: updatedProduct, movement };
  });
}

/**
 * Convert raw settings records into a typed SettingsMap with defaults.
 */
export function parseSettingsMap(rows: AppSettings[]): SettingsMap {
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const rawThreshold = Number.parseInt(map.get('defaultMinThreshold') ?? '', 10);
  const rawFormat = map.get('dateFormat');
  const dateFormat: SettingsMap['dateFormat'] =
    rawFormat === 'DD/MM/YYYY' || rawFormat === 'MM/DD/YYYY' || rawFormat === 'YYYY-MM-DD'
      ? rawFormat
      : DEFAULT_SETTINGS.dateFormat;

  return {
    organizationName: map.get('organizationName') || DEFAULT_SETTINGS.organizationName,
    defaultUnit: map.get('defaultUnit') || DEFAULT_SETTINGS.defaultUnit,
    defaultMinThreshold:
      Number.isFinite(rawThreshold) && rawThreshold >= 0
        ? rawThreshold
        : DEFAULT_SETTINGS.defaultMinThreshold,
    dateFormat,
  };
}

/**
 * Save user application settings into IndexedDB.
 */
export async function saveSettings(next: SettingsMap): Promise<void> {
  const now = new Date().toISOString();
  const entries: AppSettings[] = [
    { key: 'organizationName', value: next.organizationName.trim() || DEFAULT_SETTINGS.organizationName, updatedAt: now },
    { key: 'defaultUnit', value: next.defaultUnit.trim() || DEFAULT_SETTINGS.defaultUnit, updatedAt: now },
    { key: 'defaultMinThreshold', value: String(Math.max(0, Math.floor(next.defaultMinThreshold))), updatedAt: now },
    { key: 'dateFormat', value: next.dateFormat, updatedAt: now },
  ];
  await db.settings.bulkPut(entries);
}

/**
 * Clear all inventory products and stock movement records (retains app initialization flag
 * so refreshing does not silently re-seed deleted demonstration data).
 */
export async function clearInventoryData(): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction('rw', [db.products, db.movements, db.groups, db.meta], async () => {
    await db.movements.clear();
    await db.products.clear();
    await db.groups.clear();
    await db.meta.put({ key: 'demoLoaded', value: 'false', updatedAt: now });
    await db.meta.put({ key: 'lastClearedAt', value: now, updatedAt: now });
  });
}

/**
 * Verify that each product's currentQuantity matches the net sum of its movement history.
 */
export async function verifyStockIntegrity(): Promise<{
  consistent: boolean;
  discrepancies: Array<{ productId: string; code: string; recorded: number; computed: number }>;
}> {
  const [products, movements] = await Promise.all([
    db.products.toArray(),
    db.movements.toArray(),
  ]);

  const totals = new Map<string, number>();
  for (const mov of movements) {
    const delta = mov.type === 'receive' ? mov.quantity : -mov.quantity;
    totals.set(mov.productId, (totals.get(mov.productId) ?? 0) + delta);
  }

  const discrepancies: Array<{ productId: string; code: string; recorded: number; computed: number }> = [];
  for (const p of products) {
    const computed = totals.get(p.id) ?? 0;
    if (p.currentQuantity !== computed) {
      discrepancies.push({
        productId: p.id,
        code: p.code,
        recorded: p.currentQuantity,
        computed,
      });
    }
  }

  return { consistent: discrepancies.length === 0, discrepancies };
}
