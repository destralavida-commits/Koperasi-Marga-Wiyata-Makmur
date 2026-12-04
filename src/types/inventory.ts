import { Timestamp } from 'firebase/firestore';

export type UserRole = 'ADMIN' | 'PETUGAS';

export type TransactionType =
  | 'STOK_AWAL'
  | 'BARANG_MASUK'
  | 'BARANG_KELUAR'
  | 'PENYESUAIAN'
  | 'PEMBATALAN';

export type TransactionStatus = 'SELESAI' | 'DIBATALKAN';

export type MovementType =
  | 'STOK_AWAL'
  | 'MASUK'
  | 'KELUAR'
  | 'PENYESUAIAN_TAMBAH'
  | 'PENYESUAIAN_KURANG'
  | 'KOREKSI_MASUK'
  | 'KOREKSI_KELUAR';

export type AdjustmentType = 'PENAMBAHAN' | 'PENGURANGAN';
export type AdjustmentApprovalStatus = 'MENUNGGU' | 'DISETUJUI' | 'DITOLAK';

export interface UserProfile {
  id: string;
  uid: string;
  email: string;
  username: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  phone?: string;
  position?: string;
  warehouseId: 'MAIN_GUDANG';
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface Category {
  id: string;
  name: string;
  codePrefix: string;
  description?: string;
  isActive: boolean;
  warehouseId: 'MAIN_GUDANG';
  createdByUid: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface Item {
  id: string;
  code: string;
  name: string;
  categoryId: string;
  categoryName: string;
  brand?: string;
  modelType?: string;
  specifications?: string;
  unit: string;
  referencePrice: number;
  minStock: number;
  rackLocation?: string;
  photoUrl?: string;
  notes?: string;
  isActive: boolean;
  currentStock: number;
  currentAvgCost: number;
  currentTotalValue: number;
  hasTransactions: boolean;
  initialStockPeriod?: string;
  warehouseId: 'MAIN_GUDANG';
  createdByUid: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface WarehouseTransaction {
  id: string;
  transactionNumber: string;
  type: TransactionType;
  transactionDate: string; // YYYY-MM-DD
  supplierOrUnit?: string;
  recipientName?: string;
  purpose?: string;
  referenceNumber?: string;
  notes?: string;
  totalQuantity: number;
  totalAmount: number;
  itemCount: number;
  status: TransactionStatus;
  reversedByTransactionId?: string;
  reversalOfTransactionId?: string;
  reversalReason?: string;
  warehouseId: 'MAIN_GUDANG';
  createdByUid: string;
  createdByName: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface TransactionDetail {
  id: string;
  transactionId: string;
  transactionNumber: string;
  transactionType: TransactionType;
  transactionDate: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  stockBefore: number;
  stockAfter: number;
  avgCostBefore: number;
  avgCostAfter: number;
  notes?: string;
  warehouseId: 'MAIN_GUDANG';
  createdByUid: string;
  createdAt: Timestamp | null;
}

export interface InventoryMovement {
  id: string;
  transactionId: string;
  transactionNumber: string;
  movementType: MovementType;
  movementDate: string; // YYYY-MM-DD
  sequence: number;
  itemId: string;
  itemCode: string;
  itemName: string;
  categoryName?: string;
  unit: string;
  quantityChange: number;
  quantityAbs: number;
  unitCost: number;
  totalCost: number;
  stockBefore: number;
  stockAfter: number;
  avgCostBefore: number;
  avgCostAfter: number;
  valueBefore: number;
  valueAfter: number;
  notes?: string;
  warehouseId: 'MAIN_GUDANG';
  createdByUid: string;
  createdByName: string;
  createdAt: Timestamp | null;
}

export interface StockAdjustment {
  id: string;
  adjustmentNumber: string;
  transactionId?: string;
  adjustmentDate: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  unit: string;
  systemStock: number;
  actualStock: number;
  difference: number;
  adjustmentType: AdjustmentType;
  reason: string;
  unitValueUsed: number;
  totalValueImpact: number;
  officerUid: string;
  officerName: string;
  approvalStatus: AdjustmentApprovalStatus;
  approvedByUid?: string;
  approvedByName?: string;
  approvedAt?: Timestamp | null;
  warehouseId: 'MAIN_GUDANG';
  createdAt: Timestamp | null;
}

export interface AppSettings {
  cooperativeName: string;
  address?: string;
  phone?: string;
  logoUrl?: string;
  logoDataUrl?: string;
  appTitle: string;
  reportIdentity?: string;
  signerLeftTitle: string;
  signerLeftName?: string;
  signerRightTitle: string;
  signerRightName?: string;
  currencyFormat?: string;
  dateFormat?: string;
  units: string[];
  lowStockAlertEnabled: boolean;
  updatedByUid: string;
  updatedAt: Timestamp | null;
}

export interface PublicBrandSettings {
  cooperativeName: string;
  appTitle: string;
  logoUrl?: string;
  logoDataUrl?: string;
  updatedByUid: string;
  updatedAt: Timestamp | null;
}

export interface AuditLog {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  beforeData?: string;
  afterData?: string;
  reason?: string;
  warehouseId: 'MAIN_GUDANG';
  performedByUid: string;
  performedByName: string;
  performedByRole: UserRole;
  createdAt: Timestamp | null;
}

export interface WarehouseStockSummary {
  item: Item;
  stokAwal: number;
  totalMasuk: number;
  totalKeluar: number;
  penyesuaianPositif: number;
  penyesuaianNegatif: number;
  penyesuaianNet: number;
  stokAkhir: number;
  hargaRataRata: number;
  nilaiPersediaan: number;
  status: 'Tersedia' | 'Stok Menipis' | 'Stok Habis';
}

export type NavSection =
  | 'dashboard'
  | 'items'
  | 'incoming'
  | 'outgoing'
  | 'stock'
  | 'adjustments'
  | 'history'
  | 'reports'
  | 'users'
  | 'settings';
