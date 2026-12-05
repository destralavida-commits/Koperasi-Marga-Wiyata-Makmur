import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { db, storage, OperationType, handleFirestoreError } from './firebase';
import {
  generateItemCode,
  makeSafeId,
  makeTransactionNumber,
  OFFICIAL_APP_TITLE,
  OFFICIAL_COOP_NAME,
} from './formatters';
import {
  AppSettings,
  AuditLog,
  Category,
  InventoryMovement,
  Item,
  StockAdjustment,
  TransactionDetail,
  UserProfile,
  UserRole,
  WarehouseStockSummary,
  WarehouseTransaction,
} from '../types/inventory';

export interface ActorInfo {
  uid: string;
  fullName: string;
  role: UserRole;
}

function cleanStr(val: string | undefined | null, maxLen: number): string {
  return (val || '').trim().slice(0, maxLen);
}

function buildAuditPayload(
  actor: ActorInfo,
  action: string,
  entityType: string,
  entityId: string,
  summary: string,
  opts?: { beforeData?: unknown; afterData?: unknown; reason?: string }
) {
  const payload: Record<string, unknown> = {
    action: cleanStr(action, 80),
    entityType: cleanStr(entityType, 60),
    entityId: entityId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128),
    summary: cleanStr(summary, 300),
    warehouseId: 'MAIN_GUDANG',
    performedByUid: actor.uid,
    performedByName: cleanStr(actor.fullName, 120) || 'Pengguna',
    performedByRole: actor.role,
    createdAt: serverTimestamp(),
  };
  if (opts?.beforeData !== undefined) {
    payload.beforeData = JSON.stringify(opts.beforeData).slice(0, 3900);
  }
  if (opts?.afterData !== undefined) {
    payload.afterData = JSON.stringify(opts.afterData).slice(0, 3900);
  }
  if (opts?.reason) {
    payload.reason = cleanStr(opts.reason, 400);
  }
  return payload;
}

// =============================================================================
// Categories CRUD
// =============================================================================
export async function saveCategory(
  actor: ActorInfo,
  input: { id?: string; name: string; codePrefix: string; description?: string; isActive: boolean },
  existingCat?: Category
): Promise<string> {
  const id = input.id || makeSafeId('CAT');
  const path = `categories/${id}`;
  try {
    if (existingCat) {
      await updateDoc(doc(db, 'categories', id), {
        name: cleanStr(input.name, 100),
        codePrefix: cleanStr(input.codePrefix, 10).toUpperCase(),
        description: cleanStr(input.description, 300),
        isActive: input.isActive,
        updatedAt: serverTimestamp(),
      });
      await setDoc(
        doc(db, 'audit_logs', makeSafeId('LOG')),
        buildAuditPayload(actor, 'UBAH_KATEGORI', 'category', id, `Mengubah kategori ${input.name}`, {
          beforeData: { name: existingCat.name, codePrefix: existingCat.codePrefix, isActive: existingCat.isActive },
          afterData: { name: input.name, codePrefix: input.codePrefix, isActive: input.isActive },
        })
      );
    } else {
      await setDoc(doc(db, 'categories', id), {
        name: cleanStr(input.name, 100),
        codePrefix: cleanStr(input.codePrefix, 10).toUpperCase(),
        description: cleanStr(input.description, 300),
        isActive: input.isActive,
        warehouseId: 'MAIN_GUDANG',
        createdByUid: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(
        doc(db, 'audit_logs', makeSafeId('LOG')),
        buildAuditPayload(actor, 'TAMBAH_KATEGORI', 'category', id, `Menambah kategori ${input.name}`, {
          afterData: { name: input.name, codePrefix: input.codePrefix },
        })
      );
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, existingCat ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function removeCategory(actor: ActorInfo, category: Category): Promise<void> {
  const path = `categories/${category.id}`;
  try {
    await deleteDoc(doc(db, 'categories', category.id));
    await setDoc(
      doc(db, 'audit_logs', makeSafeId('LOG')),
      buildAuditPayload(actor, 'HAPUS_KATEGORI', 'category', category.id, `Menghapus kategori ${category.name}`, {
        beforeData: { name: category.name, codePrefix: category.codePrefix },
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// =============================================================================
// Items Master CRUD
// =============================================================================
export interface ItemInput {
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
}

export async function createItem(actor: ActorInfo, input: ItemInput): Promise<string> {
  const id = makeSafeId('ITM');
  const path = `items/${id}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'items', id), {
      code: cleanStr(input.code, 40).toUpperCase(),
      name: cleanStr(input.name, 160),
      categoryId: input.categoryId,
      categoryName: cleanStr(input.categoryName, 100),
      brand: cleanStr(input.brand, 100),
      modelType: cleanStr(input.modelType, 100),
      specifications: cleanStr(input.specifications, 1000),
      unit: cleanStr(input.unit, 30).toUpperCase(),
      referencePrice: Math.max(0, Number(input.referencePrice) || 0),
      minStock: Math.max(0, Number(input.minStock) || 0),
      rackLocation: cleanStr(input.rackLocation, 100),
      photoUrl: cleanStr(input.photoUrl, 1000),
      notes: cleanStr(input.notes, 500),
      isActive: input.isActive,
      currentStock: 0,
      currentAvgCost: 0,
      currentTotalValue: 0,
      hasTransactions: false,
      warehouseId: 'MAIN_GUDANG',
      createdByUid: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(
      doc(db, 'audit_logs', makeSafeId('LOG')),
      buildAuditPayload(actor, 'TAMBAH_BARANG', 'item', id, `Menambah master barang ${input.code} - ${input.name}`, {
        afterData: { code: input.code, name: input.name, unit: input.unit, minStock: input.minStock },
      })
    );
    await batch.commit();
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateItem(actor: ActorInfo, item: Item, input: ItemInput): Promise<void> {
  const path = `items/${item.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'items', item.id), {
      code: cleanStr(input.code, 40).toUpperCase(),
      name: cleanStr(input.name, 160),
      categoryId: input.categoryId,
      categoryName: cleanStr(input.categoryName, 100),
      brand: cleanStr(input.brand, 100),
      modelType: cleanStr(input.modelType, 100),
      specifications: cleanStr(input.specifications, 1000),
      unit: cleanStr(input.unit, 30).toUpperCase(),
      referencePrice: Math.max(0, Number(input.referencePrice) || 0),
      minStock: Math.max(0, Number(input.minStock) || 0),
      rackLocation: cleanStr(input.rackLocation, 100),
      photoUrl: cleanStr(input.photoUrl, 1000),
      notes: cleanStr(input.notes, 500),
      isActive: input.isActive,
      updatedAt: serverTimestamp(),
    });
    batch.set(
      doc(db, 'audit_logs', makeSafeId('LOG')),
      buildAuditPayload(actor, 'UBAH_BARANG', 'item', item.id, `Memperbarui data barang ${input.code} - ${input.name}`, {
        beforeData: {
          code: item.code,
          name: item.name,
          unit: item.unit,
          minStock: item.minStock,
          referencePrice: item.referencePrice,
          isActive: item.isActive,
        },
        afterData: {
          code: input.code,
          name: input.name,
          unit: input.unit,
          minStock: input.minStock,
          referencePrice: input.referencePrice,
          isActive: input.isActive,
        },
      })
    );
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function toggleItemActive(actor: ActorInfo, item: Item): Promise<void> {
  const path = `items/${item.id}`;
  const nextActive = !item.isActive;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'items', item.id), {
      isActive: nextActive,
      updatedAt: serverTimestamp(),
    });
    batch.set(
      doc(db, 'audit_logs', makeSafeId('LOG')),
      buildAuditPayload(
        actor,
        nextActive ? 'AKTIFKAN_BARANG' : 'NONAKTIFKAN_BARANG',
        'item',
        item.id,
        `${nextActive ? 'Mengaktifkan' : 'Menonaktifkan'} barang ${item.code} - ${item.name}`,
        { beforeData: { isActive: item.isActive }, afterData: { isActive: nextActive } }
      )
    );
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteUnusedItem(actor: ActorInfo, item: Item): Promise<void> {
  if (item.hasTransactions) {
    throw new Error('Barang yang sudah memiliki riwayat transaksi tidak boleh dihapus permanen. Gunakan fitur Nonaktifkan Barang.');
  }
  const path = `items/${item.id}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'items', item.id));
    batch.set(
      doc(db, 'audit_logs', makeSafeId('LOG')),
      buildAuditPayload(actor, 'HAPUS_BARANG', 'item', item.id, `Menghapus barang belum bertransaksi ${item.code} - ${item.name}`, {
        beforeData: { code: item.code, name: item.name },
      })
    );
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteUnusedItemsBatch(
  actor: ActorInfo,
  itemsToDelete: Item[]
): Promise<{ deletedCount: number; skippedWithTxCount: number }> {
  const deletable = itemsToDelete.filter((it) => !it.hasTransactions);
  const skippedWithTxCount = itemsToDelete.length - deletable.length;
  if (deletable.length === 0) {
    throw new Error(
      'Semua barang yang dipilih sudah memiliki riwayat transaksi sehingga tidak dapat dihapus permanen. Gunakan fitur Nonaktifkan Barang.'
    );
  }

  try {
    for (let i = 0; i < deletable.length; i += 400) {
      const chunk = deletable.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const item of chunk) {
        batch.delete(doc(db, 'items', item.id));
      }
      batch.set(
        doc(db, 'audit_logs', makeSafeId('LOG')),
        buildAuditPayload(
          actor,
          'HAPUS_BARANG_MASSAL',
          'item',
          makeSafeId('DEL'),
          `Menghapus ${chunk.length} barang yang belum memiliki riwayat transaksi`,
          {
            beforeData: {
              jumlahDihapus: chunk.length,
              contohKode: chunk.slice(0, 15).map((x) => `${x.code} (${x.name})`),
            },
          }
        )
      );
      await batch.commit();
    }
    return { deletedCount: deletable.length, skippedWithTxCount };
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'items/batch_delete');
  }
}

export interface ResetWarehouseResult {
  deletedItems: number;
  deletedTransactions: number;
  deletedDetails: number;
  deletedMovements: number;
  deletedAdjustments: number;
  deletedCategories: number;
}

export async function resetAllWarehouseItemsAndTransactions(
  actor: ActorInfo,
  opts?: { includeCategories?: boolean }
): Promise<ResetWarehouseResult> {
  if (actor.role !== 'ADMIN') {
    throw new Error('Hanya Admin yang dapat melakukan reset dan pengosongan seluruh data barang.');
  }

  try {
    const queries = [
      getDocs(query(collection(db, 'transaction_details'), where('warehouseId', '==', 'MAIN_GUDANG'))),
      getDocs(query(collection(db, 'inventory_movements'), where('warehouseId', '==', 'MAIN_GUDANG'))),
      getDocs(query(collection(db, 'stock_adjustments'), where('warehouseId', '==', 'MAIN_GUDANG'))),
      getDocs(query(collection(db, 'transactions'), where('warehouseId', '==', 'MAIN_GUDANG'))),
      getDocs(query(collection(db, 'items'), where('warehouseId', '==', 'MAIN_GUDANG'))),
    ];
    if (opts?.includeCategories) {
      queries.push(
        getDocs(query(collection(db, 'categories'), where('warehouseId', '==', 'MAIN_GUDANG')))
      );
    }

    const snaps = await Promise.all(queries);
    const [detailSnap, movSnap, adjSnap, txSnap, itemSnap, catSnap] = snaps;

    const allRefs = [
      ...detailSnap.docs.map((d) => d.ref),
      ...movSnap.docs.map((d) => d.ref),
      ...adjSnap.docs.map((d) => d.ref),
      ...txSnap.docs.map((d) => d.ref),
      ...itemSnap.docs.map((d) => d.ref),
      ...(catSnap ? catSnap.docs.map((d) => d.ref) : []),
    ];

    for (let i = 0; i < allRefs.length; i += 400) {
      const chunk = allRefs.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const refDoc of chunk) {
        batch.delete(refDoc);
      }
      await batch.commit();
    }

    const result: ResetWarehouseResult = {
      deletedItems: itemSnap.size,
      deletedTransactions: txSnap.size,
      deletedDetails: detailSnap.size,
      deletedMovements: movSnap.size,
      deletedAdjustments: adjSnap.size,
      deletedCategories: catSnap ? catSnap.size : 0,
    };

    await setDoc(
      doc(db, 'audit_logs', makeSafeId('LOG')),
      buildAuditPayload(
        actor,
        'RESET_SEMUA_BARANG',
        'warehouse',
        'MAIN_GUDANG',
        `Mengosongkan seluruh data gudang (${result.deletedItems} barang, ${result.deletedTransactions} transaksi, ${result.deletedMovements} mutasi)`,
        {
          afterData: result,
          reason: 'Reset seluruh data barang baik yang sudah bertransaksi maupun yang belum',
        }
      )
    );

    return result;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'items/reset_all');
  }
}

export interface ExcelNewItemPayload {
  code: string;
  isAutoCode: boolean;
  name: string;
  categoryInputName: string;
  matchedCategoryId?: string;
  matchedCategoryName?: string;
  suggestedCategoryPrefix: string;
  brand?: string;
  modelType?: string;
  specifications?: string;
  unit: string;
  referencePrice: number;
  minStock: number;
  rackLocation?: string;
  notes?: string;
  isActive: boolean;
}

export interface ImportItemsBatchResult {
  createdItemsCount: number;
  createdItems: Array<{ id: string; code: string; name: string }>;
  skippedExistingCount: number;
  createdCategoriesCount: number;
  addedUnits: string[];
}

export async function importItemsFromExcelBatch(
  actor: ActorInfo,
  rows: ExcelNewItemPayload[],
  opts?: { currentSettings?: AppSettings }
): Promise<ImportItemsBatchResult> {
  if (rows.length === 0) {
    throw new Error('Tidak ada baris barang baru untuk disimpan.');
  }

  try {
    // 1. Fresh read of categories & items to guarantee existing items are NEVER overwritten or duplicated
    const [catSnap, itemSnap] = await Promise.all([
      getDocs(query(collection(db, 'categories'), where('warehouseId', '==', 'MAIN_GUDANG'))),
      getDocs(query(collection(db, 'items'), where('warehouseId', '==', 'MAIN_GUDANG'))),
    ]);

    const categoryMap = new Map<string, { id: string; name: string; codePrefix: string }>();
    const existingPrefixes = new Set<string>();
    catSnap.docs.forEach((d) => {
      const data = d.data() as Category;
      const entry = { id: d.id, name: data.name, codePrefix: data.codePrefix };
      categoryMap.set(data.name.trim().toLowerCase(), entry);
      categoryMap.set(data.codePrefix.trim().toUpperCase(), entry);
      existingPrefixes.add(data.codePrefix.trim().toUpperCase());
    });

    const existingCodes = new Set<string>();
    const existingSignatures = new Set<string>();
    const makeSig = (name: string, catName: string, unit: string, brand: string, model: string) =>
      [
        name.trim().toLowerCase(),
        catName.trim().toLowerCase(),
        unit.trim().toUpperCase(),
        brand.trim().toLowerCase(),
        model.trim().toLowerCase(),
      ].join('||');

    itemSnap.docs.forEach((d) => {
      const data = d.data() as Item;
      existingCodes.add(data.code.trim().toUpperCase());
      existingSignatures.add(
        makeSig(data.name, data.categoryName, data.unit, data.brand || '', data.modelType || '')
      );
    });

    // 2. Create any missing categories first (Firestore rules check exists(categories/$(categoryId)))
    const pendingCategories: Array<{ id: string; name: string; codePrefix: string }> = [];
    for (const r of rows) {
      if (r.matchedCategoryId) continue;
      const key = r.categoryInputName.trim().toLowerCase();
      if (categoryMap.has(key)) continue;

      let prefix = (r.suggestedCategoryPrefix || 'BRG').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
      if (prefix.length < 2) prefix = 'BRG';
      let uniquePrefix = prefix;
      let n = 2;
      while (existingPrefixes.has(uniquePrefix)) {
        const sfx = String(n);
        uniquePrefix = prefix.slice(0, Math.max(2, 6 - sfx.length)) + sfx;
        n++;
      }
      existingPrefixes.add(uniquePrefix);

      const newCatId = makeSafeId('CAT');
      const cleanName = cleanStr(r.categoryInputName, 100);
      const entry = { id: newCatId, name: cleanName, codePrefix: uniquePrefix };
      categoryMap.set(key, entry);
      categoryMap.set(uniquePrefix, entry);
      pendingCategories.push(entry);
    }

    for (let i = 0; i < pendingCategories.length; i += 400) {
      const chunk = pendingCategories.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const c of chunk) {
        batch.set(doc(db, 'categories', c.id), {
          name: c.name,
          codePrefix: c.codePrefix,
          description: 'Dibuat otomatis saat impor barang dari Excel',
          isActive: true,
          warehouseId: 'MAIN_GUDANG',
          createdByUid: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      batch.set(
        doc(db, 'audit_logs', makeSafeId('LOG')),
        buildAuditPayload(
          actor,
          'TAMBAH_KATEGORI_EXCEL',
          'category',
          chunk[0].id,
          `Menambah ${chunk.length} kategori otomatis dari impor Excel`
        )
      );
      await batch.commit();
    }

    // 3. Prepare new items (skipping any existing code/identical item without modifying them)
    const itemsToCreate: Array<{ id: string; payload: Record<string, unknown>; code: string; name: string }> = [];
    let skippedExistingCount = 0;
    const discoveredUnits = new Set<string>();

    for (const r of rows) {
      const catEntry =
        (r.matchedCategoryId
          ? {
              id: r.matchedCategoryId,
              name: r.matchedCategoryName || r.categoryInputName,
              codePrefix: r.suggestedCategoryPrefix,
            }
          : undefined) ||
        categoryMap.get(r.categoryInputName.trim().toLowerCase()) ||
        categoryMap.get(r.categoryInputName.trim().toUpperCase());

      if (!catEntry) continue;

      const cleanUnit = cleanStr(r.unit, 30).toUpperCase() || 'PCS';
      const sig = makeSig(r.name, catEntry.name, cleanUnit, r.brand || '', r.modelType || '');

      let finalCode = cleanStr(r.code, 40).toUpperCase();
      if (r.isAutoCode) {
        if (existingSignatures.has(sig)) {
          skippedExistingCount++;
          continue;
        }
        if (!finalCode || existingCodes.has(finalCode)) {
          finalCode = generateItemCode(catEntry.codePrefix || 'BRG', Array.from(existingCodes));
        }
      } else {
        if (existingCodes.has(finalCode)) {
          skippedExistingCount++;
          continue;
        }
      }

      existingCodes.add(finalCode);
      existingSignatures.add(sig);
      discoveredUnits.add(cleanUnit);

      const itemId = makeSafeId('ITM');
      itemsToCreate.push({
        id: itemId,
        code: finalCode,
        name: cleanStr(r.name, 160),
        payload: {
          code: finalCode,
          name: cleanStr(r.name, 160),
          categoryId: catEntry.id,
          categoryName: cleanStr(catEntry.name, 100),
          brand: cleanStr(r.brand, 100),
          modelType: cleanStr(r.modelType, 100),
          specifications: cleanStr(r.specifications, 1000),
          unit: cleanUnit,
          referencePrice: Math.max(0, Number(r.referencePrice) || 0),
          minStock: Math.max(0, Number(r.minStock) || 0),
          rackLocation: cleanStr(r.rackLocation, 100),
          photoUrl: '',
          notes: cleanStr(r.notes, 500),
          isActive: r.isActive,
          currentStock: 0,
          currentAvgCost: 0,
          currentTotalValue: 0,
          hasTransactions: false,
          warehouseId: 'MAIN_GUDANG',
          createdByUid: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
    }

    // 4. Commit new items in Firestore-safe batches (max 400 per batch)
    for (let i = 0; i < itemsToCreate.length; i += 400) {
      const chunk = itemsToCreate.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const item of chunk) {
        batch.set(doc(db, 'items', item.id), item.payload);
      }
      batch.set(
        doc(db, 'audit_logs', makeSafeId('LOG')),
        buildAuditPayload(
          actor,
          'IMPOR_BARANG_EXCEL',
          'item',
          makeSafeId('IMP'),
          `Menambahkan ${chunk.length} barang baru dari file Excel tanpa mengubah data barang lama`,
          {
            afterData: {
              jumlahDitambahkan: chunk.length,
              contohKode: chunk.slice(0, 15).map((x) => `${x.code} (${x.name})`),
            },
          }
        )
      );
      await batch.commit();
    }

    // 5. Register any newly used units into app settings if capacity permits (max 30)
    const addedUnits: string[] = [];
    if (opts?.currentSettings && itemsToCreate.length > 0) {
      const existingUnitsUpper = opts.currentSettings.units.map((u) => u.trim().toUpperCase());
      const missingUnits = Array.from(discoveredUnits).filter(
        (u) => !existingUnitsUpper.includes(u)
      );
      if (missingUnits.length > 0 && existingUnitsUpper.length < 30) {
        const mergedUnits = [...existingUnitsUpper, ...missingUnits].slice(0, 30);
        const actuallyAdded = mergedUnits.slice(existingUnitsUpper.length);
        if (actuallyAdded.length > 0) {
          const s = opts.currentSettings;
          await setDoc(doc(db, 'settings', 'app'), {
            cooperativeName: cleanStr(s.cooperativeName, 160) || OFFICIAL_COOP_NAME,
            address: cleanStr(s.address, 300),
            phone: cleanStr(s.phone, 60),
            logoUrl: cleanStr(s.logoUrl, 1500),
            logoDataUrl: (s.logoDataUrl || '').slice(0, 290000),
            appTitle: cleanStr(s.appTitle, 200) || OFFICIAL_APP_TITLE,
            reportIdentity: cleanStr(s.reportIdentity, 250),
            signerLeftTitle: cleanStr(s.signerLeftTitle, 100) || 'Pengelola Koperasi',
            signerLeftName: cleanStr(s.signerLeftName, 120),
            signerRightTitle: cleanStr(s.signerRightTitle, 100) || 'Petugas Gudang',
            signerRightName: cleanStr(s.signerRightName, 120),
            currencyFormat: cleanStr(s.currencyFormat || 'IDR', 20),
            dateFormat: cleanStr(s.dateFormat || 'DD MMMM YYYY', 30),
            units: mergedUnits,
            lowStockAlertEnabled: Boolean(s.lowStockAlertEnabled),
            updatedByUid: actor.uid,
            updatedAt: serverTimestamp(),
          });
          addedUnits.push(...actuallyAdded);
        }
      }
    }

    return {
      createdItemsCount: itemsToCreate.length,
      createdItems: itemsToCreate.map((x) => ({ id: x.id, code: x.code, name: x.name })),
      skippedExistingCount,
      createdCategoriesCount: pendingCategories.length,
      addedUnits,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'items/excel_import');
  }
}

// =============================================================================
// Stok Awal (Manual & Impor Excel)
// =============================================================================
export interface InitialStockRowInput {
  itemId: string;
  quantity: number;
  unitPrice: number;
  notes?: string;
}

export async function recordInitialStockBatch(
  actor: ActorInfo,
  initialDate: string,
  rows: InitialStockRowInput[],
  notes?: string
): Promise<string> {
  if (rows.length === 0) throw new Error('Minimal satu barang harus dipilih untuk stok awal.');
  const periodKey = initialDate.slice(0, 7); // YYYY-MM
  const baseTxNumber = makeTransactionNumber('SA', initialDate);
  const CHUNK_SIZE = 120; // 120 * 3 writes + 2 = 362 <= 500 Firestore transaction limit

  const chunks: InitialStockRowInput[][] = [];
  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    chunks.push(rows.slice(i, i + CHUNK_SIZE));
  }

  let firstTxId = '';

  for (let chunkIdx = 0; chunkIdx < chunks.length; chunkIdx++) {
    const chunkRows = chunks[chunkIdx];
    const txId = makeSafeId('TX_SA');
    if (chunkIdx === 0) firstTxId = txId;
    const txNumber = chunks.length > 1 ? `${baseTxNumber}-${chunkIdx + 1}` : baseTxNumber;
    const path = `transactions/${txId}`;

    try {
      await runTransaction(db, async (tx) => {
        // 1. READ ALL ITEMS IN CHUNK FIRST
        const itemSnaps = await Promise.all(
          chunkRows.map((r) => tx.get(doc(db, 'items', r.itemId)))
        );
        const baseSeq = Date.now() * 100 + chunkIdx * 1000;

        let totalQuantity = 0;
        let totalAmount = 0;

        const computedRows = chunkRows.map((row, idx) => {
          const snap = itemSnaps[idx];
          if (!snap.exists()) throw new Error('Barang tidak ditemukan di database.');
          const itemData = snap.data() as Item;
          if (itemData.initialStockPeriod === periodKey) {
            throw new Error(
              `Stok awal ganda dicegah: Barang ${itemData.code} (${itemData.name}) sudah memiliki pencatatan stok awal pada periode ${periodKey}.`
            );
          }
          if (row.quantity <= 0) {
            throw new Error(`Jumlah stok awal untuk ${itemData.name} harus lebih dari 0.`);
          }
          if (row.unitPrice < 0) {
            throw new Error(`Harga beli untuk ${itemData.name} tidak boleh negatif.`);
          }

          const stockBefore = Number(itemData.currentStock) || 0;
          const avgCostBefore = Number(itemData.currentAvgCost) || 0;
          const valueBefore = Number(itemData.currentTotalValue) || 0;

          const rowValue = row.quantity * row.unitPrice;
          const stockAfter = stockBefore + row.quantity;
          const valueAfter = valueBefore + rowValue;
          const avgCostAfter = stockAfter > 0 ? valueAfter / stockAfter : 0;

          totalQuantity += row.quantity;
          totalAmount += rowValue;

          return {
            row,
            itemId: snap.id,
            itemData,
            stockBefore,
            stockAfter,
            avgCostBefore,
            avgCostAfter,
            valueBefore,
            valueAfter,
            rowValue,
            seq: baseSeq + idx,
          };
        });

        // 2. WRITE TRANSACTION HEADER
        tx.set(doc(db, 'transactions', txId), {
          transactionNumber: txNumber,
          type: 'STOK_AWAL',
          transactionDate: initialDate,
          supplierOrUnit: 'Saldo Awal Periode ' + periodKey,
          notes: cleanStr(
            notes ||
              `Pencatatan stok awal periode ${periodKey}${
                chunks.length > 1 ? ` (Bagian ${chunkIdx + 1}/${chunks.length})` : ''
              }`,
            500
          ),
          totalQuantity,
          totalAmount,
          itemCount: computedRows.length,
          status: 'SELESAI',
          warehouseId: 'MAIN_GUDANG',
          createdByUid: actor.uid,
          createdByName: cleanStr(actor.fullName, 120),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        // 3. WRITE DETAILS, MOVEMENTS, UPDATE ITEMS
        for (const c of computedRows) {
          tx.update(doc(db, 'items', c.itemId), {
            currentStock: c.stockAfter,
            currentAvgCost: c.avgCostAfter,
            currentTotalValue: c.valueAfter,
            hasTransactions: true,
            initialStockPeriod: periodKey,
            updatedAt: serverTimestamp(),
          });

          tx.set(doc(db, 'transaction_details', makeSafeId('DET')), {
            transactionId: txId,
            transactionNumber: txNumber,
            transactionType: 'STOK_AWAL',
            transactionDate: initialDate,
            itemId: c.itemId,
            itemCode: c.itemData.code,
            itemName: c.itemData.name,
            unit: c.itemData.unit,
            quantity: c.row.quantity,
            unitPrice: c.row.unitPrice,
            totalPrice: c.rowValue,
            stockBefore: c.stockBefore,
            stockAfter: c.stockAfter,
            avgCostBefore: c.avgCostBefore,
            avgCostAfter: c.avgCostAfter,
            notes: cleanStr(c.row.notes || notes, 400),
            warehouseId: 'MAIN_GUDANG',
            createdByUid: actor.uid,
            createdAt: serverTimestamp(),
          });

          tx.set(doc(db, 'inventory_movements', makeSafeId('MOV')), {
            transactionId: txId,
            transactionNumber: txNumber,
            movementType: 'STOK_AWAL',
            movementDate: initialDate,
            sequence: c.seq,
            itemId: c.itemId,
            itemCode: c.itemData.code,
            itemName: c.itemData.name,
            categoryName: c.itemData.categoryName || '',
            unit: c.itemData.unit,
            quantityChange: c.row.quantity,
            quantityAbs: c.row.quantity,
            unitCost: c.row.unitPrice,
            totalCost: c.rowValue,
            stockBefore: c.stockBefore,
            stockAfter: c.stockAfter,
            avgCostBefore: c.avgCostBefore,
            avgCostAfter: c.avgCostAfter,
            valueBefore: c.valueBefore,
            valueAfter: c.valueAfter,
            notes: cleanStr(c.row.notes || `Stok awal periode ${periodKey}`, 400),
            warehouseId: 'MAIN_GUDANG',
            createdByUid: actor.uid,
            createdByName: cleanStr(actor.fullName, 120),
            createdAt: serverTimestamp(),
          });
        }

        tx.set(
          doc(db, 'audit_logs', makeSafeId('LOG')),
          buildAuditPayload(
            actor,
            'STOK_AWAL',
            'transaction',
            txId,
            `Mencatat stok awal ${txNumber} (${computedRows.length} jenis barang, total nilai ${Math.round(totalAmount)})`,
            {
              afterData: {
                transactionNumber: txNumber,
                itemCount: computedRows.length,
                totalQuantity,
                totalAmount,
              },
            }
          )
        );
      });
    } catch (err) {
      if (
        err instanceof Error &&
        !err.message.includes('permission-denied') &&
        !err.message.includes('Missing or insufficient')
      ) {
        throw err;
      }
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }

  return firstTxId;
}

// =============================================================================
// Barang Masuk (Atomic Moving Weighted Average)
// =============================================================================
export interface IncomingLineInput {
  itemId: string;
  quantity: number;
  unitPrice: number;
  notes?: string;
}

export async function recordBarangMasuk(
  actor: ActorInfo,
  payload: {
    transactionDate: string;
    supplier: string;
    referenceNumber?: string;
    notes?: string;
    lines: IncomingLineInput[];
  }
): Promise<{ txId: string; txNumber: string }> {
  if (payload.lines.length === 0) throw new Error('Tambahkan minimal satu barang pada transaksi barang masuk.');
  const txId = makeSafeId('TX_BM');
  const txNumber = makeTransactionNumber('BM', payload.transactionDate);
  const path = `transactions/${txId}`;

  try {
    await runTransaction(db, async (tx) => {
      // Aggregate duplicate item rows if user picked same item twice or validate unique
      const uniqueItemIds = Array.from(new Set(payload.lines.map((l) => l.itemId)));
      const itemSnaps = await Promise.all(uniqueItemIds.map((id) => tx.get(doc(db, 'items', id))));
      const itemMap = new Map<string, Item>();
      itemSnaps.forEach((snap) => {
        if (!snap.exists()) throw new Error('Salah satu barang tidak ditemukan.');
        itemMap.set(snap.id, { ...(snap.data() as Item), id: snap.id });
      });

      const workingState = new Map<
        string,
        { stock: number; avgCost: number; totalValue: number; item: Item }
      >();
      itemMap.forEach((item, id) => {
        workingState.set(id, {
          stock: Number(item.currentStock) || 0,
          avgCost: Number(item.currentAvgCost) || 0,
          totalValue: Number(item.currentTotalValue) || 0,
          item,
        });
      });

      const baseSeq = Date.now() * 100;
      let totalQuantity = 0;
      let totalAmount = 0;

      const computedLines = payload.lines.map((line, idx) => {
        const state = workingState.get(line.itemId);
        if (!state) throw new Error('Barang tidak ditemukan.');
        if (!state.item.isActive) throw new Error(`Barang ${state.item.name} berstatus nonaktif.`);
        if (line.quantity <= 0) throw new Error(`Jumlah masuk untuk ${state.item.name} harus lebih dari 0.`);
        if (line.unitPrice < 0) throw new Error(`Harga beli untuk ${state.item.name} tidak boleh negatif.`);

        const stockBefore = state.stock;
        const avgCostBefore = state.avgCost;
        const valueBefore = state.totalValue;

        const lineTotal = line.quantity * line.unitPrice;
        const stockAfter = stockBefore + line.quantity;
        const valueAfter = valueBefore + lineTotal;
        const avgCostAfter = stockAfter > 0 ? valueAfter / stockAfter : 0;

        state.stock = stockAfter;
        state.avgCost = avgCostAfter;
        state.totalValue = valueAfter;

        totalQuantity += line.quantity;
        totalAmount += lineTotal;

        return {
          line,
          item: state.item,
          stockBefore,
          stockAfter,
          avgCostBefore,
          avgCostAfter,
          valueBefore,
          valueAfter,
          lineTotal,
          seq: baseSeq + idx,
        };
      });

      tx.set(doc(db, 'transactions', txId), {
        transactionNumber: txNumber,
        type: 'BARANG_MASUK',
        transactionDate: payload.transactionDate,
        supplierOrUnit: cleanStr(payload.supplier, 160),
        referenceNumber: cleanStr(payload.referenceNumber, 80),
        notes: cleanStr(payload.notes, 500),
        totalQuantity,
        totalAmount,
        itemCount: computedLines.length,
        status: 'SELESAI',
        warehouseId: 'MAIN_GUDANG',
        createdByUid: actor.uid,
        createdByName: cleanStr(actor.fullName, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      workingState.forEach((st, itemId) => {
        tx.update(doc(db, 'items', itemId), {
          currentStock: st.stock,
          currentAvgCost: st.avgCost,
          currentTotalValue: st.totalValue,
          hasTransactions: true,
          updatedAt: serverTimestamp(),
        });
      });

      for (const c of computedLines) {
        tx.set(doc(db, 'transaction_details', makeSafeId('DET')), {
          transactionId: txId,
          transactionNumber: txNumber,
          transactionType: 'BARANG_MASUK',
          transactionDate: payload.transactionDate,
          itemId: c.item.id,
          itemCode: c.item.code,
          itemName: c.item.name,
          unit: c.item.unit,
          quantity: c.line.quantity,
          unitPrice: c.line.unitPrice,
          totalPrice: c.lineTotal,
          stockBefore: c.stockBefore,
          stockAfter: c.stockAfter,
          avgCostBefore: c.avgCostBefore,
          avgCostAfter: c.avgCostAfter,
          notes: cleanStr(c.line.notes || payload.notes, 400),
          warehouseId: 'MAIN_GUDANG',
          createdByUid: actor.uid,
          createdAt: serverTimestamp(),
        });

        tx.set(doc(db, 'inventory_movements', makeSafeId('MOV')), {
          transactionId: txId,
          transactionNumber: txNumber,
          movementType: 'MASUK',
          movementDate: payload.transactionDate,
          sequence: c.seq,
          itemId: c.item.id,
          itemCode: c.item.code,
          itemName: c.item.name,
          categoryName: c.item.categoryName || '',
          unit: c.item.unit,
          quantityChange: c.line.quantity,
          quantityAbs: c.line.quantity,
          unitCost: c.line.unitPrice,
          totalCost: c.lineTotal,
          stockBefore: c.stockBefore,
          stockAfter: c.stockAfter,
          avgCostBefore: c.avgCostBefore,
          avgCostAfter: c.avgCostAfter,
          valueBefore: c.valueBefore,
          valueAfter: c.valueAfter,
          notes: cleanStr(c.line.notes || `Masuk dari ${payload.supplier}`, 400),
          warehouseId: 'MAIN_GUDANG',
          createdByUid: actor.uid,
          createdByName: cleanStr(actor.fullName, 120),
          createdAt: serverTimestamp(),
        });
      }

      tx.set(
        doc(db, 'audit_logs', makeSafeId('LOG')),
        buildAuditPayload(
          actor,
          'BARANG_MASUK',
          'transaction',
          txId,
          `Mencatat barang masuk ${txNumber} dari ${payload.supplier} (${computedLines.length} baris)`,
          { afterData: { transactionNumber: txNumber, supplier: payload.supplier, totalQuantity, totalAmount } }
        )
      );
    });

    return { txId, txNumber };
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission-denied') && !err.message.includes('Missing or insufficient')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// =============================================================================
// Barang Keluar (Internal Operational Distribution, Moving Avg Deduction)
// =============================================================================
export interface OutgoingLineInput {
  itemId: string;
  quantity: number;
  notes?: string;
}

export async function recordBarangKeluar(
  actor: ActorInfo,
  payload: {
    transactionDate: string;
    targetUnit: string;
    recipientName: string;
    purpose: string;
    notes?: string;
    lines: OutgoingLineInput[];
  }
): Promise<{ txId: string; txNumber: string }> {
  if (payload.lines.length === 0) throw new Error('Tambahkan minimal satu barang pada transaksi barang keluar.');
  const txId = makeSafeId('TX_BK');
  const txNumber = makeTransactionNumber('BK', payload.transactionDate);
  const path = `transactions/${txId}`;

  try {
    await runTransaction(db, async (tx) => {
      const uniqueItemIds = Array.from(new Set(payload.lines.map((l) => l.itemId)));
      const itemSnaps = await Promise.all(uniqueItemIds.map((id) => tx.get(doc(db, 'items', id))));
      const workingState = new Map<
        string,
        { stock: number; avgCost: number; totalValue: number; item: Item }
      >();
      itemSnaps.forEach((snap) => {
        if (!snap.exists()) throw new Error('Salah satu barang tidak ditemukan.');
        const item = { ...(snap.data() as Item), id: snap.id };
        workingState.set(snap.id, {
          stock: Number(item.currentStock) || 0,
          avgCost: Number(item.currentAvgCost) || 0,
          totalValue: Number(item.currentTotalValue) || 0,
          item,
        });
      });

      const baseSeq = Date.now() * 100;
      let totalQuantity = 0;
      let totalAmount = 0;

      const computedLines = payload.lines.map((line, idx) => {
        const state = workingState.get(line.itemId);
        if (!state) throw new Error('Barang tidak ditemukan.');
        if (!state.item.isActive) throw new Error(`Barang ${state.item.name} berstatus nonaktif.`);
        if (line.quantity <= 0) throw new Error(`Jumlah keluar untuk ${state.item.name} harus lebih dari 0.`);
        if (line.quantity > state.stock) {
          throw new Error(
            `Stok tidak mencukupi untuk ${state.item.name} (${state.item.code}). Stok tersedia: ${state.stock} ${state.item.unit}, diminta: ${line.quantity} ${state.item.unit}.`
          );
        }

        const stockBefore = state.stock;
        const avgCostBefore = state.avgCost;
        const valueBefore = state.totalValue;

        const unitCostUsed = avgCostBefore;
        const lineValue = line.quantity * unitCostUsed;
        const stockAfter = stockBefore - line.quantity;
        const valueAfter = stockAfter === 0 ? 0 : Math.max(0, valueBefore - lineValue);
        const avgCostAfter = stockAfter === 0 ? 0 : avgCostBefore;

        state.stock = stockAfter;
        state.avgCost = avgCostAfter;
        state.totalValue = valueAfter;

        totalQuantity += line.quantity;
        totalAmount += lineValue;

        return {
          line,
          item: state.item,
          stockBefore,
          stockAfter,
          avgCostBefore,
          avgCostAfter,
          valueBefore,
          valueAfter,
          unitCostUsed,
          lineValue,
          seq: baseSeq + idx,
        };
      });

      tx.set(doc(db, 'transactions', txId), {
        transactionNumber: txNumber,
        type: 'BARANG_KELUAR',
        transactionDate: payload.transactionDate,
        supplierOrUnit: cleanStr(payload.targetUnit, 160),
        recipientName: cleanStr(payload.recipientName, 120),
        purpose: cleanStr(payload.purpose, 200),
        notes: cleanStr(payload.notes, 500),
        totalQuantity,
        totalAmount,
        itemCount: computedLines.length,
        status: 'SELESAI',
        warehouseId: 'MAIN_GUDANG',
        createdByUid: actor.uid,
        createdByName: cleanStr(actor.fullName, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      workingState.forEach((st, itemId) => {
        tx.update(doc(db, 'items', itemId), {
          currentStock: st.stock,
          currentAvgCost: st.avgCost,
          currentTotalValue: st.totalValue,
          hasTransactions: true,
          updatedAt: serverTimestamp(),
        });
      });

      for (const c of computedLines) {
        tx.set(doc(db, 'transaction_details', makeSafeId('DET')), {
          transactionId: txId,
          transactionNumber: txNumber,
          transactionType: 'BARANG_KELUAR',
          transactionDate: payload.transactionDate,
          itemId: c.item.id,
          itemCode: c.item.code,
          itemName: c.item.name,
          unit: c.item.unit,
          quantity: c.line.quantity,
          unitPrice: c.unitCostUsed,
          totalPrice: c.lineValue,
          stockBefore: c.stockBefore,
          stockAfter: c.stockAfter,
          avgCostBefore: c.avgCostBefore,
          avgCostAfter: c.avgCostAfter,
          notes: cleanStr(c.line.notes || payload.purpose, 400),
          warehouseId: 'MAIN_GUDANG',
          createdByUid: actor.uid,
          createdAt: serverTimestamp(),
        });

        tx.set(doc(db, 'inventory_movements', makeSafeId('MOV')), {
          transactionId: txId,
          transactionNumber: txNumber,
          movementType: 'KELUAR',
          movementDate: payload.transactionDate,
          sequence: c.seq,
          itemId: c.item.id,
          itemCode: c.item.code,
          itemName: c.item.name,
          categoryName: c.item.categoryName || '',
          unit: c.item.unit,
          quantityChange: -c.line.quantity,
          quantityAbs: c.line.quantity,
          unitCost: c.unitCostUsed,
          totalCost: c.lineValue,
          stockBefore: c.stockBefore,
          stockAfter: c.stockAfter,
          avgCostBefore: c.avgCostBefore,
          avgCostAfter: c.avgCostAfter,
          valueBefore: c.valueBefore,
          valueAfter: c.valueAfter,
          notes: cleanStr(c.line.notes || `${payload.targetUnit} - ${payload.purpose}`, 400),
          warehouseId: 'MAIN_GUDANG',
          createdByUid: actor.uid,
          createdByName: cleanStr(actor.fullName, 120),
          createdAt: serverTimestamp(),
        });
      }

      tx.set(
        doc(db, 'audit_logs', makeSafeId('LOG')),
        buildAuditPayload(
          actor,
          'BARANG_KELUAR',
          'transaction',
          txId,
          `Mencatat barang keluar ${txNumber} untuk ${payload.targetUnit} (${payload.recipientName})`,
          { afterData: { transactionNumber: txNumber, targetUnit: payload.targetUnit, totalQuantity, totalAmount } }
        )
      );
    });

    return { txId, txNumber };
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission-denied') && !err.message.includes('Missing or insufficient')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// =============================================================================
// Penyesuaian Stok (Admin Direct or Staff Request -> Admin Approval)
// =============================================================================
export async function createStockAdjustment(
  actor: ActorInfo,
  payload: {
    adjustmentDate: string;
    itemId: string;
    actualStock: number;
    reason: string;
  }
): Promise<string> {
  if (payload.actualStock < 0) throw new Error('Stok aktual tidak boleh bernilai negatif.');
  if (payload.reason.trim().length < 5) throw new Error('Alasan penyesuaian wajib diisi minimal 5 karakter.');

  const adjId = makeSafeId('ADJ');
  const adjNumber = makeTransactionNumber('PS', payload.adjustmentDate);
  const path = `stock_adjustments/${adjId}`;

  try {
    await runTransaction(db, async (tx) => {
      const itemSnap = await tx.get(doc(db, 'items', payload.itemId));
      if (!itemSnap.exists()) throw new Error('Barang tidak ditemukan.');
      const item = { ...(itemSnap.data() as Item), id: itemSnap.id };

      const systemStock = Number(item.currentStock) || 0;
      const difference = payload.actualStock - systemStock;
      if (difference === 0) throw new Error('Stok aktual sama dengan stok sistem. Tidak ada selisih untuk disesuaikan.');

      const adjustmentType = difference > 0 ? 'PENAMBAHAN' : 'PENGURANGAN';
      const absDiff = Math.abs(difference);
      const unitValueUsed =
        Number(item.currentAvgCost) > 0
          ? Number(item.currentAvgCost)
          : Number(item.referencePrice) || 0;
      const totalValueImpact = absDiff * unitValueUsed;

      if (actor.role === 'ADMIN') {
        const txId = makeSafeId('TX_PS');
        const stockBefore = systemStock;
        const avgCostBefore = Number(item.currentAvgCost) || 0;
        const valueBefore = Number(item.currentTotalValue) || 0;

        const stockAfter = payload.actualStock;
        const valueAfter =
          difference > 0
            ? valueBefore + totalValueImpact
            : stockAfter === 0
            ? 0
            : Math.max(0, valueBefore - totalValueImpact);
        const avgCostAfter = stockAfter > 0 ? valueAfter / stockAfter : 0;

        tx.set(doc(db, 'transactions', txId), {
          transactionNumber: adjNumber,
          type: 'PENYESUAIAN',
          transactionDate: payload.adjustmentDate,
          supplierOrUnit: 'Stock Opname / Penyesuaian Gudang',
          purpose: adjustmentType === 'PENAMBAHAN' ? 'Penyesuaian Penambahan Stok' : 'Penyesuaian Pengurangan Stok',
          notes: cleanStr(payload.reason, 500),
          totalQuantity: absDiff,
          totalAmount: totalValueImpact,
          itemCount: 1,
          status: 'SELESAI',
          warehouseId: 'MAIN_GUDANG',
          createdByUid: actor.uid,
          createdByName: cleanStr(actor.fullName, 120),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        tx.update(doc(db, 'items', item.id), {
          currentStock: stockAfter,
          currentAvgCost: avgCostAfter,
          currentTotalValue: valueAfter,
          hasTransactions: true,
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(db, 'transaction_details', makeSafeId('DET')), {
          transactionId: txId,
          transactionNumber: adjNumber,
          transactionType: 'PENYESUAIAN',
          transactionDate: payload.adjustmentDate,
          itemId: item.id,
          itemCode: item.code,
          itemName: item.name,
          unit: item.unit,
          quantity: absDiff,
          unitPrice: unitValueUsed,
          totalPrice: totalValueImpact,
          stockBefore,
          stockAfter,
          avgCostBefore,
          avgCostAfter,
          notes: cleanStr(payload.reason, 400),
          warehouseId: 'MAIN_GUDANG',
          createdByUid: actor.uid,
          createdAt: serverTimestamp(),
        });

        tx.set(doc(db, 'inventory_movements', makeSafeId('MOV')), {
          transactionId: txId,
          transactionNumber: adjNumber,
          movementType: difference > 0 ? 'PENYESUAIAN_TAMBAH' : 'PENYESUAIAN_KURANG',
          movementDate: payload.adjustmentDate,
          sequence: Date.now() * 100,
          itemId: item.id,
          itemCode: item.code,
          itemName: item.name,
          categoryName: item.categoryName || '',
          unit: item.unit,
          quantityChange: difference,
          quantityAbs: absDiff,
          unitCost: unitValueUsed,
          totalCost: totalValueImpact,
          stockBefore,
          stockAfter,
          avgCostBefore,
          avgCostAfter,
          valueBefore,
          valueAfter,
          notes: cleanStr(payload.reason, 400),
          warehouseId: 'MAIN_GUDANG',
          createdByUid: actor.uid,
          createdByName: cleanStr(actor.fullName, 120),
          createdAt: serverTimestamp(),
        });

        tx.set(doc(db, 'stock_adjustments', adjId), {
          adjustmentNumber: adjNumber,
          transactionId: txId,
          adjustmentDate: payload.adjustmentDate,
          itemId: item.id,
          itemCode: item.code,
          itemName: item.name,
          unit: item.unit,
          systemStock,
          actualStock: payload.actualStock,
          difference,
          adjustmentType,
          reason: cleanStr(payload.reason, 500),
          unitValueUsed,
          totalValueImpact,
          officerUid: actor.uid,
          officerName: cleanStr(actor.fullName, 120),
          approvalStatus: 'DISETUJUI',
          approvedByUid: actor.uid,
          approvedByName: cleanStr(actor.fullName, 120),
          approvedAt: serverTimestamp(),
          warehouseId: 'MAIN_GUDANG',
          createdAt: serverTimestamp(),
        });

        tx.set(
          doc(db, 'audit_logs', makeSafeId('LOG')),
          buildAuditPayload(
            actor,
            'PENYESUAIAN_STOK',
            'stock_adjustment',
            adjId,
            `Penyesuaian stok ${adjNumber} untuk ${item.name}: ${systemStock} -> ${payload.actualStock} ${item.unit}`,
            {
              beforeData: { stock: systemStock, value: valueBefore },
              afterData: { stock: stockAfter, value: valueAfter },
              reason: payload.reason,
            }
          )
        );
      } else {
        // Petugas mengajukan penyesuaian untuk persetujuan Admin
        tx.set(doc(db, 'stock_adjustments', adjId), {
          adjustmentNumber: adjNumber,
          adjustmentDate: payload.adjustmentDate,
          itemId: item.id,
          itemCode: item.code,
          itemName: item.name,
          unit: item.unit,
          systemStock,
          actualStock: payload.actualStock,
          difference,
          adjustmentType,
          reason: cleanStr(payload.reason, 500),
          unitValueUsed,
          totalValueImpact,
          officerUid: actor.uid,
          officerName: cleanStr(actor.fullName, 120),
          approvalStatus: 'MENUNGGU',
          warehouseId: 'MAIN_GUDANG',
          createdAt: serverTimestamp(),
        });
      }
    });
    return adjId;
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission-denied') && !err.message.includes('Missing or insufficient')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function decideStockAdjustment(
  actor: ActorInfo,
  adjustment: StockAdjustment,
  decision: 'DISETUJUI' | 'DITOLAK'
): Promise<void> {
  if (actor.role !== 'ADMIN') throw new Error('Hanya Admin yang dapat menyetujui atau menolak penyesuaian stok.');
  const path = `stock_adjustments/${adjustment.id}`;

  try {
    await runTransaction(db, async (tx) => {
      const adjSnap = await tx.get(doc(db, 'stock_adjustments', adjustment.id));
      const itemSnap = await tx.get(doc(db, 'items', adjustment.itemId));
      if (!adjSnap.exists() || !itemSnap.exists()) throw new Error('Data penyesuaian atau barang tidak ditemukan.');

      const adjData = adjSnap.data() as StockAdjustment;
      if (adjData.approvalStatus !== 'MENUNGGU') {
        throw new Error('Penyesuaian ini sudah diproses sebelumnya.');
      }

      if (decision === 'DITOLAK') {
        tx.update(doc(db, 'stock_adjustments', adjustment.id), {
          approvalStatus: 'DITOLAK',
          approvedByUid: actor.uid,
          approvedByName: cleanStr(actor.fullName, 120),
          approvedAt: serverTimestamp(),
        });
        tx.set(
          doc(db, 'audit_logs', makeSafeId('LOG')),
          buildAuditPayload(
            actor,
            'TOLAK_PENYESUAIAN',
            'stock_adjustment',
            adjustment.id,
            `Menolak pengajuan penyesuaian ${adjustment.adjustmentNumber} (${adjustment.itemName})`,
            { reason: adjustment.reason }
          )
        );
        return;
      }

      const item = { ...(itemSnap.data() as Item), id: itemSnap.id };
      const stockBefore = Number(item.currentStock) || 0;
      const avgCostBefore = Number(item.currentAvgCost) || 0;
      const valueBefore = Number(item.currentTotalValue) || 0;

      const diff = adjData.actualStock - stockBefore;
      const absDiff = Math.abs(diff);
      const stockAfter = adjData.actualStock;
      const unitValueUsed = avgCostBefore > 0 ? avgCostBefore : Number(item.referencePrice) || 0;
      const impact = absDiff * unitValueUsed;

      const valueAfter =
        diff >= 0
          ? valueBefore + impact
          : stockAfter === 0
          ? 0
          : Math.max(0, valueBefore - impact);
      const avgCostAfter = stockAfter > 0 ? valueAfter / stockAfter : 0;

      const txId = makeSafeId('TX_PS');

      tx.set(doc(db, 'transactions', txId), {
        transactionNumber: adjData.adjustmentNumber,
        type: 'PENYESUAIAN',
        transactionDate: adjData.adjustmentDate,
        supplierOrUnit: 'Stock Opname / Penyesuaian Gudang',
        purpose: diff >= 0 ? 'Penyesuaian Penambahan Stok' : 'Penyesuaian Pengurangan Stok',
        notes: cleanStr(adjData.reason, 500),
        totalQuantity: absDiff,
        totalAmount: impact,
        itemCount: 1,
        status: 'SELESAI',
        warehouseId: 'MAIN_GUDANG',
        createdByUid: actor.uid,
        createdByName: cleanStr(actor.fullName, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.update(doc(db, 'items', item.id), {
        currentStock: stockAfter,
        currentAvgCost: avgCostAfter,
        currentTotalValue: valueAfter,
        hasTransactions: true,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'transaction_details', makeSafeId('DET')), {
        transactionId: txId,
        transactionNumber: adjData.adjustmentNumber,
        transactionType: 'PENYESUAIAN',
        transactionDate: adjData.adjustmentDate,
        itemId: item.id,
        itemCode: item.code,
        itemName: item.name,
        unit: item.unit,
        quantity: absDiff > 0 ? absDiff : 1,
        unitPrice: unitValueUsed,
        totalPrice: impact,
        stockBefore,
        stockAfter,
        avgCostBefore,
        avgCostAfter,
        notes: cleanStr(adjData.reason, 400),
        warehouseId: 'MAIN_GUDANG',
        createdByUid: actor.uid,
        createdAt: serverTimestamp(),
      });

      if (absDiff > 0) {
        tx.set(doc(db, 'inventory_movements', makeSafeId('MOV')), {
          transactionId: txId,
          transactionNumber: adjData.adjustmentNumber,
          movementType: diff > 0 ? 'PENYESUAIAN_TAMBAH' : 'PENYESUAIAN_KURANG',
          movementDate: adjData.adjustmentDate,
          sequence: Date.now() * 100,
          itemId: item.id,
          itemCode: item.code,
          itemName: item.name,
          categoryName: item.categoryName || '',
          unit: item.unit,
          quantityChange: diff,
          quantityAbs: absDiff,
          unitCost: unitValueUsed,
          totalCost: impact,
          stockBefore,
          stockAfter,
          avgCostBefore,
          avgCostAfter,
          valueBefore,
          valueAfter,
          notes: cleanStr(adjData.reason, 400),
          warehouseId: 'MAIN_GUDANG',
          createdByUid: actor.uid,
          createdByName: cleanStr(actor.fullName, 120),
          createdAt: serverTimestamp(),
        });
      }

      tx.update(doc(db, 'stock_adjustments', adjustment.id), {
        approvalStatus: 'DISETUJUI',
        transactionId: txId,
        approvedByUid: actor.uid,
        approvedByName: cleanStr(actor.fullName, 120),
        approvedAt: serverTimestamp(),
      });

      tx.set(
        doc(db, 'audit_logs', makeSafeId('LOG')),
        buildAuditPayload(
          actor,
          'SETUJUI_PENYESUAIAN',
          'stock_adjustment',
          adjustment.id,
          `Menyetujui penyesuaian ${adjData.adjustmentNumber} (${item.name}): ${stockBefore} -> ${stockAfter} ${item.unit}`,
          { beforeData: { stock: stockBefore }, afterData: { stock: stockAfter }, reason: adjData.reason }
        )
      );
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission-denied') && !err.message.includes('Missing or insufficient')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// =============================================================================
// Pembatalan / Reversal Transaksi (Tanpa Hapus Permanen)
// =============================================================================
export async function reverseTransaction(
  actor: ActorInfo,
  originalTx: WarehouseTransaction,
  reason: string
): Promise<string> {
  if (actor.role !== 'ADMIN') throw new Error('Hanya Admin yang dapat membatalkan transaksi.');
  if (originalTx.status !== 'SELESAI') throw new Error('Transaksi ini sudah berstatus dibatalkan.');
  if (originalTx.type === 'PEMBATALAN') throw new Error('Transaksi pembatalan tidak dapat dibatalkan ulang.');
  if (reason.trim().length < 5) throw new Error('Alasan pembatalan wajib diisi minimal 5 karakter.');

  const detailsSnap = await getDocs(
    query(
      collection(db, 'transaction_details'),
      where('warehouseId', '==', 'MAIN_GUDANG'),
      where('transactionId', '==', originalTx.id)
    )
  );
  const details = detailsSnap.docs.map((d) => ({ ...(d.data() as TransactionDetail), id: d.id }));
  if (details.length === 0) throw new Error('Detail transaksi tidak ditemukan.');

  const reversalTxId = makeSafeId('TX_PB');
  const reversalTxNumber = makeTransactionNumber('PB', originalTx.transactionDate);
  const path = `transactions/${originalTx.id}`;

  try {
    await runTransaction(db, async (tx) => {
      const origRef = doc(db, 'transactions', originalTx.id);
      const origSnap = await tx.get(origRef);
      if (!origSnap.exists()) throw new Error('Transaksi asli tidak ditemukan.');
      const origData = origSnap.data() as WarehouseTransaction;
      if (origData.status !== 'SELESAI') throw new Error('Transaksi sudah dibatalkan.');

      const uniqueItemIds = Array.from(new Set(details.map((d) => d.itemId)));
      const itemSnaps = await Promise.all(uniqueItemIds.map((id) => tx.get(doc(db, 'items', id))));
      const workingState = new Map<
        string,
        { stock: number; avgCost: number; totalValue: number; item: Item; clearInitialPeriod: boolean }
      >();
      itemSnaps.forEach((snap) => {
        if (!snap.exists()) throw new Error('Barang terkait transaksi tidak ditemukan.');
        const item = { ...(snap.data() as Item), id: snap.id };
        workingState.set(snap.id, {
          stock: Number(item.currentStock) || 0,
          avgCost: Number(item.currentAvgCost) || 0,
          totalValue: Number(item.currentTotalValue) || 0,
          item,
          clearInitialPeriod: originalTx.type === 'STOK_AWAL',
        });
      });

      const isIncomingType = originalTx.type === 'BARANG_MASUK' || originalTx.type === 'STOK_AWAL';
      const baseSeq = Date.now() * 100;
      let totalQuantity = 0;
      let totalAmount = 0;

      const computedLines = details.map((det, idx) => {
        const st = workingState.get(det.itemId);
        if (!st) throw new Error('Barang tidak ditemukan.');

        const stockBefore = st.stock;
        const avgCostBefore = st.avgCost;
        const valueBefore = st.totalValue;

        let stockAfter = stockBefore;
        let valueAfter = valueBefore;
        let avgCostAfter = avgCostBefore;
        let qtyChange = 0;
        let movementType: InventoryMovement['movementType'] = 'KOREKSI_KELUAR';

        if (isIncomingType) {
          // Reversing an incoming / initial stock means deducting stock
          if (stockBefore < det.quantity) {
            throw new Error(
              `Pembatalan ditolak: Stok terkini ${st.item.name} (${stockBefore} ${st.item.unit}) lebih kecil dari jumlah yang akan dikoreksi (${det.quantity} ${det.unit}).`
            );
          }
          stockAfter = stockBefore - det.quantity;
          valueAfter = stockAfter === 0 ? 0 : Math.max(0, valueBefore - det.totalPrice);
          avgCostAfter = stockAfter > 0 ? valueAfter / stockAfter : 0;
          qtyChange = -det.quantity;
          movementType = 'KOREKSI_KELUAR';
        } else if (originalTx.type === 'BARANG_KELUAR') {
          // Reversing an outgoing transaction returns stock
          stockAfter = stockBefore + det.quantity;
          valueAfter = valueBefore + det.totalPrice;
          avgCostAfter = stockAfter > 0 ? valueAfter / stockAfter : 0;
          qtyChange = det.quantity;
          movementType = 'KOREKSI_MASUK';
        } else {
          // Reversing PENYESUAIAN
          const wasAdd = det.stockAfter > det.stockBefore;
          if (wasAdd) {
            if (stockBefore < det.quantity) {
              throw new Error(`Pembatalan ditolak: Stok terkini ${st.item.name} tidak mencukupi untuk dikoreksi.`);
            }
            stockAfter = stockBefore - det.quantity;
            valueAfter = stockAfter === 0 ? 0 : Math.max(0, valueBefore - det.totalPrice);
            avgCostAfter = stockAfter > 0 ? valueAfter / stockAfter : 0;
            qtyChange = -det.quantity;
            movementType = 'KOREKSI_KELUAR';
          } else {
            stockAfter = stockBefore + det.quantity;
            valueAfter = valueBefore + det.totalPrice;
            avgCostAfter = stockAfter > 0 ? valueAfter / stockAfter : 0;
            qtyChange = det.quantity;
            movementType = 'KOREKSI_MASUK';
          }
        }

        st.stock = stockAfter;
        st.avgCost = avgCostAfter;
        st.totalValue = valueAfter;

        totalQuantity += det.quantity;
        totalAmount += det.totalPrice;

        return {
          det,
          item: st.item,
          stockBefore,
          stockAfter,
          avgCostBefore,
          avgCostAfter,
          valueBefore,
          valueAfter,
          qtyChange,
          movementType,
          seq: baseSeq + idx,
        };
      });

      const today = new Date().toISOString().slice(0, 10);

      // Mark original transaction as DIBATALKAN
      tx.update(origRef, {
        status: 'DIBATALKAN',
        reversedByTransactionId: reversalTxId,
        reversalReason: cleanStr(reason, 400),
        updatedAt: serverTimestamp(),
      });

      // Create reversal transaction header
      tx.set(doc(db, 'transactions', reversalTxId), {
        transactionNumber: reversalTxNumber,
        type: 'PEMBATALAN',
        transactionDate: today,
        supplierOrUnit: `Pembatalan ${originalTx.transactionNumber}`,
        reversalOfTransactionId: originalTx.id,
        reversalReason: cleanStr(reason, 400),
        notes: cleanStr(`Koreksi pembatalan atas transaksi ${originalTx.transactionNumber}: ${reason}`, 500),
        totalQuantity,
        totalAmount,
        itemCount: computedLines.length,
        status: 'SELESAI',
        warehouseId: 'MAIN_GUDANG',
        createdByUid: actor.uid,
        createdByName: cleanStr(actor.fullName, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      workingState.forEach((st, itemId) => {
        const updatePayload: Record<string, unknown> = {
          currentStock: st.stock,
          currentAvgCost: st.avgCost,
          currentTotalValue: st.totalValue,
          hasTransactions: true,
          updatedAt: serverTimestamp(),
        };
        if (st.clearInitialPeriod) {
          updatePayload.initialStockPeriod = '';
        }
        tx.update(doc(db, 'items', itemId), updatePayload);
      });

      for (const c of computedLines) {
        tx.set(doc(db, 'transaction_details', makeSafeId('DET')), {
          transactionId: reversalTxId,
          transactionNumber: reversalTxNumber,
          transactionType: 'PEMBATALAN',
          transactionDate: today,
          itemId: c.item.id,
          itemCode: c.item.code,
          itemName: c.item.name,
          unit: c.item.unit,
          quantity: c.det.quantity,
          unitPrice: c.det.unitPrice,
          totalPrice: c.det.totalPrice,
          stockBefore: c.stockBefore,
          stockAfter: c.stockAfter,
          avgCostBefore: c.avgCostBefore,
          avgCostAfter: c.avgCostAfter,
          notes: cleanStr(`Pembatalan ${originalTx.transactionNumber}: ${reason}`, 400),
          warehouseId: 'MAIN_GUDANG',
          createdByUid: actor.uid,
          createdAt: serverTimestamp(),
        });

        tx.set(doc(db, 'inventory_movements', makeSafeId('MOV')), {
          transactionId: reversalTxId,
          transactionNumber: reversalTxNumber,
          movementType: c.movementType,
          movementDate: today,
          sequence: c.seq,
          itemId: c.item.id,
          itemCode: c.item.code,
          itemName: c.item.name,
          categoryName: c.item.categoryName || '',
          unit: c.item.unit,
          quantityChange: c.qtyChange,
          quantityAbs: c.det.quantity,
          unitCost: c.det.unitPrice,
          totalCost: c.det.totalPrice,
          stockBefore: c.stockBefore,
          stockAfter: c.stockAfter,
          avgCostBefore: c.avgCostBefore,
          avgCostAfter: c.avgCostAfter,
          valueBefore: c.valueBefore,
          valueAfter: c.valueAfter,
          notes: cleanStr(`Koreksi pembatalan ${originalTx.transactionNumber}: ${reason}`, 400),
          warehouseId: 'MAIN_GUDANG',
          createdByUid: actor.uid,
          createdByName: cleanStr(actor.fullName, 120),
          createdAt: serverTimestamp(),
        });
      }

      tx.set(
        doc(db, 'audit_logs', makeSafeId('LOG')),
        buildAuditPayload(
          actor,
          'PEMBATALAN_TRANSAKSI',
          'transaction',
          originalTx.id,
          `Membatalkan transaksi ${originalTx.transactionNumber} dengan dokumen koreksi ${reversalTxNumber}`,
          {
            beforeData: { transactionNumber: originalTx.transactionNumber, status: 'SELESAI' },
            afterData: { status: 'DIBATALKAN', reversalTxNumber },
            reason,
          }
        )
      );
    });
    return reversalTxNumber;
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission-denied') && !err.message.includes('Missing or insufficient')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// =============================================================================
// Settings & Logo Upload
// =============================================================================
export async function uploadOfficialLogo(file: File): Promise<{ logoUrl: string; logoDataUrl: string }> {
  // Convert compressed data URL for reliable PDF/Excel/offline embedding (max ~240KB)
  const logoDataUrl = await fileToCompressedDataUrl(file, 360, 360);
  let logoUrl = '';
  try {
    const ext = file.name.split('.').pop() || 'png';
    const storageRef = ref(storage, `branding/official_logo_${Date.now()}.${ext}`);
    await uploadBytes(storageRef, file, { contentType: file.type });
    logoUrl = await getDownloadURL(storageRef);
  } catch (err) {
    console.warn('Firebase Storage upload gagal/belum aktif, menggunakan logoDataUrl terkompresi:', err);
  }
  return { logoUrl, logoDataUrl };
}

function fileToCompressedDataUrl(file: File, maxW: number, maxH: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const ratio = Math.min(maxW / img.width, maxH / img.height, 1);
        const w = Math.max(1, Math.round(img.width * ratio));
        const h = Math.max(1, Math.round(img.height * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png', 0.92));
      };
      img.onerror = () => reject(new Error('Gagal membaca berkas gambar logo.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca berkas logo.'));
    reader.readAsDataURL(file);
  });
}

export async function saveAppSettings(
  actor: ActorInfo,
  settingsInput: Omit<AppSettings, 'updatedByUid' | 'updatedAt'>,
  previousSettings?: AppSettings | null
): Promise<void> {
  const path = 'settings/app';
  const cleanUnits = settingsInput.units
    .map((u) => cleanStr(u, 20).toUpperCase())
    .filter(Boolean)
    .slice(0, 30);
  if (cleanUnits.length === 0) cleanUnits.push('PCS');

  const safeCoopName = cleanStr(settingsInput.cooperativeName, 160) || OFFICIAL_COOP_NAME;
  const safeAppTitle = cleanStr(settingsInput.appTitle, 200) || OFFICIAL_APP_TITLE;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'settings', 'app'), {
      cooperativeName: safeCoopName,
      address: cleanStr(settingsInput.address, 300),
      phone: cleanStr(settingsInput.phone, 60),
      logoUrl: cleanStr(settingsInput.logoUrl, 1500),
      logoDataUrl: (settingsInput.logoDataUrl || '').slice(0, 290000),
      appTitle: safeAppTitle,
      reportIdentity: cleanStr(settingsInput.reportIdentity, 250),
      signerLeftTitle: cleanStr(settingsInput.signerLeftTitle, 100) || 'Pengelola Koperasi',
      signerLeftName: cleanStr(settingsInput.signerLeftName, 120),
      signerRightTitle: cleanStr(settingsInput.signerRightTitle, 100) || 'Petugas Gudang',
      signerRightName: cleanStr(settingsInput.signerRightName, 120),
      currencyFormat: cleanStr(settingsInput.currencyFormat || 'IDR', 20),
      dateFormat: cleanStr(settingsInput.dateFormat || 'DD MMMM YYYY', 30),
      units: cleanUnits,
      lowStockAlertEnabled: Boolean(settingsInput.lowStockAlertEnabled),
      updatedByUid: actor.uid,
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'settings', 'public_brand'), {
      cooperativeName: safeCoopName,
      appTitle: safeAppTitle,
      logoUrl: cleanStr(settingsInput.logoUrl, 1500),
      logoDataUrl: (settingsInput.logoDataUrl || '').slice(0, 290000),
      updatedByUid: actor.uid,
      updatedAt: serverTimestamp(),
    });

    batch.set(
      doc(db, 'audit_logs', makeSafeId('LOG')),
      buildAuditPayload(
        actor,
        'UBAH_PENGATURAN',
        'settings',
        'app',
        'Memperbarui pengaturan aplikasi dan identitas laporan koperasi',
        {
          beforeData: previousSettings ? { cooperativeName: previousSettings.cooperativeName, signerLeftName: previousSettings.signerLeftName } : undefined,
          afterData: { cooperativeName: safeCoopName, signerLeftName: settingsInput.signerLeftName, signerRightName: settingsInput.signerRightName },
        }
      )
    );

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// =============================================================================
// User Governance
// =============================================================================
export async function updateUserProfileByAdmin(
  actor: ActorInfo,
  targetUser: UserProfile,
  updates: { fullName: string; username: string; phone?: string; position?: string; role: UserRole; isActive: boolean }
): Promise<void> {
  const path = `users/${targetUser.uid}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', targetUser.uid), {
      fullName: cleanStr(updates.fullName, 120),
      username: cleanStr(updates.username, 60),
      phone: cleanStr(updates.phone, 40),
      position: cleanStr(updates.position, 100),
      role: updates.role,
      isActive: updates.isActive,
      updatedAt: serverTimestamp(),
    });
    batch.set(
      doc(db, 'audit_logs', makeSafeId('LOG')),
      buildAuditPayload(
        actor,
        'UBAH_PENGGUNA',
        'user',
        targetUser.uid,
        `Memperbarui akun ${targetUser.email} (${updates.role}, ${updates.isActive ? 'Aktif' : 'Nonaktif'})`,
        {
          beforeData: { role: targetUser.role, isActive: targetUser.isActive },
          afterData: { role: updates.role, isActive: updates.isActive },
        }
      )
    );
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// =============================================================================
// Historical Moving-Average Warehouse Ledger Calculator
// =============================================================================
export function computeHistoricalWarehouseState(
  items: Item[],
  movements: InventoryMovement[],
  startDate: string,
  endDate: string
): WarehouseStockSummary[] {
  // Sort movements chronologically by movementDate ASC, then sequence ASC
  const sortedMovements = [...movements].sort((a, b) => {
    if (a.movementDate !== b.movementDate) return a.movementDate.localeCompare(b.movementDate);
    return (a.sequence || 0) - (b.sequence || 0);
  });

  // Group movements by itemId up to endDate
  const movByItem = new Map<string, InventoryMovement[]>();
  for (const m of sortedMovements) {
    if (m.movementDate > endDate) continue;
    const list = movByItem.get(m.itemId) || [];
    list.push(m);
    movByItem.set(m.itemId, list);
  }

  return items.map((item) => {
    const itemMovs = movByItem.get(item.id) || [];

    // Opening balance before startDate
    let openingStock = 0;
    let runningStock = 0;
    let runningValue = 0;
    let runningAvgCost = 0;

    let stokAwalPeriod = 0;
    let totalMasuk = 0;
    let totalKeluar = 0;
    let penyesuaianPositif = 0;
    let penyesuaianNegatif = 0;

    for (const m of itemMovs) {
      const inPeriod = m.movementDate >= startDate && m.movementDate <= endDate;

      // Update running moving-average state chronologically
      if (m.movementType === 'STOK_AWAL' || m.movementType === 'MASUK' || m.movementType === 'KOREKSI_MASUK') {
        runningStock += m.quantityAbs;
        runningValue += m.totalCost;
        runningAvgCost = runningStock > 0 ? runningValue / runningStock : 0;
      } else if (m.movementType === 'KELUAR' || m.movementType === 'KOREKSI_KELUAR') {
        const outCost = m.quantityAbs * (m.movementType === 'KOREKSI_KELUAR' ? m.unitCost : runningAvgCost);
        runningStock = Math.max(0, runningStock - m.quantityAbs);
        runningValue = runningStock === 0 ? 0 : Math.max(0, runningValue - outCost);
        runningAvgCost = runningStock > 0 ? runningValue / runningStock : 0;
      } else if (m.movementType === 'PENYESUAIAN_TAMBAH') {
        runningStock += m.quantityAbs;
        runningValue += m.totalCost;
        runningAvgCost = runningStock > 0 ? runningValue / runningStock : 0;
      } else if (m.movementType === 'PENYESUAIAN_KURANG') {
        const outCost = m.quantityAbs * runningAvgCost;
        runningStock = Math.max(0, runningStock - m.quantityAbs);
        runningValue = runningStock === 0 ? 0 : Math.max(0, runningValue - outCost);
        runningAvgCost = runningStock > 0 ? runningValue / runningStock : 0;
      }

      if (m.movementDate < startDate) {
        openingStock = runningStock;
      } else if (inPeriod) {
        if (m.movementType === 'STOK_AWAL') {
          stokAwalPeriod += m.quantityAbs;
        } else if (m.movementType === 'MASUK') {
          totalMasuk += m.quantityAbs;
        } else if (m.movementType === 'KELUAR') {
          totalKeluar += m.quantityAbs;
        } else if (m.movementType === 'PENYESUAIAN_TAMBAH') {
          penyesuaianPositif += m.quantityAbs;
        } else if (m.movementType === 'PENYESUAIAN_KURANG') {
          penyesuaianNegatif += m.quantityAbs;
        } else if (m.movementType === 'KOREKSI_MASUK') {
          // Reversal of outgoing reduces net outgoing or counts in penyesuaian/masuk
          totalKeluar = Math.max(0, totalKeluar - m.quantityAbs);
        } else if (m.movementType === 'KOREKSI_KELUAR') {
          totalMasuk = Math.max(0, totalMasuk - m.quantityAbs);
        }
      }
    }

    const effectiveStokAwal = openingStock + stokAwalPeriod;
    const penyesuaianNet = penyesuaianPositif - penyesuaianNegatif;
    const stokAkhir = runningStock;
    const hargaRataRata = runningAvgCost;
    const nilaiPersediaan = runningValue;

    let status: WarehouseStockSummary['status'] = 'Tersedia';
    if (stokAkhir <= 0) {
      status = 'Stok Habis';
    } else if (stokAkhir <= item.minStock) {
      status = 'Stok Menipis';
    }

    return {
      item,
      stokAwal: effectiveStokAwal,
      totalMasuk,
      totalKeluar,
      penyesuaianPositif,
      penyesuaianNegatif,
      penyesuaianNet,
      stokAkhir,
      hargaRataRata,
      nilaiPersediaan,
      status,
    };
  });
}

// =============================================================================
// Backup & Restore (Admin)
// =============================================================================
export function buildBackupPayload(data: {
  categories: Category[];
  items: Item[];
  transactions: WarehouseTransaction[];
  details: TransactionDetail[];
  movements: InventoryMovement[];
  adjustments: StockAdjustment[];
  settings: AppSettings | null;
}) {
  return {
    cooperativeName: OFFICIAL_COOP_NAME,
    appTitle: OFFICIAL_APP_TITLE,
    exportedAt: new Date().toISOString(),
    version: '1.0',
    data,
  };
}
