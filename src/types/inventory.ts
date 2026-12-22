export type InkType = 'Ink Cartridge' | 'Ink Bottle' | 'Toner Cartridge' | 'Drum Unit' | 'Waste Toner' | 'Other';

export type MovementType = 'receive' | 'issue';

export type NavTab = 'dashboard' | 'inventory' | 'receive' | 'issue' | 'history' | 'settings';

export type RestoreMode = 'replace' | 'merge';

export interface Product {
  id: string;
  name: string;
  code: string;
  inkType: InkType;
  color: string;
  compatiblePrinter: string;
  unit: string;
  currentQuantity: number;
  minStockThreshold: number;
  description?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProductInput {
  name: string;
  code: string;
  inkType: InkType;
  color: string;
  compatiblePrinter: string;
  unit: string;
  minStockThreshold: number;
  description?: string;
  initialQuantity?: number;
}

export interface StockMovement {
  id: string;
  txId: string;
  productId: string;
  productName: string;
  productCode: string;
  type: MovementType;
  quantity: number;
  previousBalance: number;
  newBalance: number;
  date: string; // YYYY-MM-DD
  party: string; // Supplier/Requisition Dept (receive) or Requested by/Recipient (issue)
  department?: string; // Department or destination (issue)
  printerModel?: string; // Printer model (issue)
  referenceNumber?: string; // Purchase or requisition ref (receive)
  remarks?: string;
  clientRequestId: string; // Idempotency key to prevent duplicate submissions
  createdAt: string;
}

export interface ReceiveStockInput {
  productId: string;
  quantity: number;
  date: string;
  supplier: string;
  referenceNumber?: string;
  remarks?: string;
  clientRequestId: string;
}

export interface IssueStockInput {
  productId: string;
  quantity: number;
  date: string;
  requestedBy: string;
  department: string;
  printerModel: string;
  remarks?: string;
  clientRequestId: string;
}

export interface AppSettings {
  key: string;
  value: string;
  updatedAt: string;
}

export interface DbMeta {
  key: string;
  value: string;
  updatedAt: string;
}

export interface SettingsMap {
  organizationName: string;
  defaultUnit: string;
  defaultMinThreshold: number;
  dateFormat: 'YYYY-MM-DD' | 'DD/MM/YYYY' | 'MM/DD/YYYY';
}

export interface BackupPayload {
  appName: string;
  appId: string;
  appVersion: string;
  schemaVersion: number;
  exportedAt: string;
  products: Product[];
  movements: StockMovement[];
  settings: AppSettings[];
}

export interface BackupValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  payload?: BackupPayload;
  summary?: {
    appVersion: string;
    schemaVersion: number;
    exportedAt: string;
    productCount: number;
    activeProductCount: number;
    movementCount: number;
    settingsCount: number;
  };
}

export interface RestoreResult {
  mode: RestoreMode;
  productsRestored: number;
  movementsRestored: number;
  movementsSkipped: number;
  settingsRestored: number;
  reconciledProducts: number;
}

export const INK_TYPES: InkType[] = [
  'Ink Cartridge',
  'Ink Bottle',
  'Toner Cartridge',
  'Drum Unit',
  'Waste Toner',
  'Other',
];

export const COMMON_COLORS = [
  'Black',
  'Cyan',
  'Magenta',
  'Yellow',
  'Tri-Color',
  'Photo Black',
  'Light Cyan',
  'Light Magenta',
  'Gray',
  'N/A',
];

export const COMMON_UNITS = ['pcs', 'cartridge', 'bottle', 'pack', 'set', 'box'];
