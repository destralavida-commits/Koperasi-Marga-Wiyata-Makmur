import ExcelJS from 'exceljs';
import {
  DEFAULT_COOP_LOGO_URL,
  formatDateID,
  formatDateTimeID,
  generateItemCode,
  OFFICIAL_APP_TITLE,
  OFFICIAL_COOP_NAME,
} from './formatters';
import {
  AppSettings,
  Category,
  InventoryMovement,
  Item,
  StockAdjustment,
  WarehouseStockSummary,
  WarehouseTransaction,
} from '../types/inventory';

function triggerExcelDownload(buffer: ArrayBuffer, fileName: string) {
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

async function fetchImageAsBase64(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

async function resolveLogoBase64(settings?: AppSettings): Promise<string | null> {
  if (settings?.logoDataUrl && settings.logoDataUrl.startsWith('data:image/')) {
    return settings.logoDataUrl;
  }
  if (settings?.logoUrl) {
    const custom = await fetchImageAsBase64(settings.logoUrl);
    if (custom) return custom;
  }
  return await fetchImageAsBase64(DEFAULT_COOP_LOGO_URL);
}

function styleTableSheet(
  workbook: ExcelJS.Workbook,
  sheetName: string,
  opts: {
    settings: AppSettings;
    title: string;
    periodLabel: string;
    headers: string[];
    rows: (string | number)[][];
    currencyCols?: number[];
    numberCols?: number[];
    summaryRow?: (string | number)[];
    logoImageId?: number;
  }
) {
  const ws = workbook.addWorksheet(sheetName, {
    pageSetup: {
      paperSize: 9, // A4
      orientation: opts.headers.length > 7 ? 'landscape' : 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  const colCount = Math.max(opts.headers.length, 4);
  const lastColLetter = ws.getColumn(colCount).letter;

  if (opts.logoImageId !== undefined) {
    ws.addImage(opts.logoImageId, {
      tl: { col: 0, row: 0 },
      ext: { width: 52, height: 52 },
    });
  }

  const coopName = (opts.settings.cooperativeName || OFFICIAL_COOP_NAME).toUpperCase();
  ws.mergeCells(`B1:${lastColLetter}1`);
  ws.getCell('B1').value = coopName;
  ws.getCell('B1').font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FF142D50' } };

  ws.mergeCells(`B2:${lastColLetter}2`);
  ws.getCell('B2').value = opts.settings.appTitle || OFFICIAL_APP_TITLE;
  ws.getCell('B2').font = { name: 'Calibri', size: 10, color: { argb: 'FF475569' } };

  ws.mergeCells(`A4:${lastColLetter}4`);
  ws.getCell('A4').value = opts.title.toUpperCase();
  ws.getCell('A4').font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FF142D50' } };

  ws.mergeCells(`A5:${lastColLetter}5`);
  ws.getCell('A5').value = `Periode: ${opts.periodLabel}   |   Tanggal Cetak: ${formatDateTimeID(new Date())}`;
  ws.getCell('A5').font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF64748B' } };

  const headerRowIdx = 7;
  const headerRow = ws.getRow(headerRowIdx);
  headerRow.values = opts.headers;
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF142D50' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF142D50' } },
      left: { style: 'thin', color: { argb: 'FF334155' } },
      bottom: { style: 'thin', color: { argb: 'FF142D50' } },
      right: { style: 'thin', color: { argb: 'FF334155' } },
    };
  });

  opts.rows.forEach((r, idx) => {
    const row = ws.addRow(r);
    row.eachCell((cell, colNumber) => {
      const colIdx = colNumber - 1;
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1E293B' } };
      if (idx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
      if (opts.currencyCols?.includes(colIdx)) {
        cell.numFmt = '"Rp "#,##0';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (opts.numberCols?.includes(colIdx)) {
        cell.numFmt = '#,##0.##';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      }
    });
  });

  if (opts.summaryRow) {
    const sumRow = ws.addRow(opts.summaryRow);
    sumRow.height = 22;
    sumRow.eachCell((cell, colNumber) => {
      const colIdx = colNumber - 1;
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF142D50' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
      cell.border = {
        top: { style: 'medium', color: { argb: 'FF2878C8' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'medium', color: { argb: 'FF142D50' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };
      if (opts.currencyCols?.includes(colIdx)) {
        cell.numFmt = '"Rp "#,##0';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (opts.numberCols?.includes(colIdx)) {
        cell.numFmt = '#,##0.##';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      }
    });
  }

  // Freeze header & AutoFilter
  ws.views = [{ state: 'frozen', ySplit: headerRowIdx }];
  ws.autoFilter = {
    from: { row: headerRowIdx, column: 1 },
    to: { row: headerRowIdx, column: opts.headers.length },
  };

  // Auto-size columns safely
  opts.headers.forEach((h, i) => {
    let maxLen = h.length + 4;
    opts.rows.forEach((r) => {
      const val = r[i] !== undefined && r[i] !== null ? String(r[i]) : '';
      if (val.length + 3 > maxLen) maxLen = val.length + 3;
    });
    ws.getColumn(i + 1).width = Math.min(Math.max(maxLen, 10), 42);
  });
}

// =============================================================================
// 1. Template & Impor Excel Stok Awal
// =============================================================================
export async function downloadInitialStockTemplate(items: Item[]): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = OFFICIAL_COOP_NAME;

  const ws = wb.addWorksheet('Template_Stok_Awal');
  ws.addRow([`TEMPLATE IMPOR STOK AWAL - ${OFFICIAL_COOP_NAME.toUpperCase()}`]).font = {
    bold: true,
    size: 12,
    color: { argb: 'FF142D50' },
  };
  ws.addRow(['Petunjuk: Isi baris mulai baris ke-4. Jangan ubah nama kolom di baris ke-3.']);
  const header = ws.addRow([
    'Kode Barang',
    'Nama Barang',
    'Satuan',
    'Jumlah Stok',
    'Harga Beli Satuan',
    'Keterangan',
  ]);
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF142D50' } };
  });

  // Pre-fill active items with 0 qty as helpful starting rows (up to 50)
  items
    .filter((i) => i.isActive)
    .slice(0, 50)
    .forEach((item) => {
      ws.addRow([
        item.code,
        item.name,
        item.unit,
        0,
        item.referencePrice || 0,
        '',
      ]);
    });

  [18, 34, 12, 14, 20, 32].forEach((w, i) => {
    ws.getColumn(i + 1).width = w;
  });

  const wsRef = wb.addWorksheet('Referensi_Master_Barang');
  wsRef.addRow(['Kode Barang', 'Nama Barang', 'Kategori', 'Satuan', 'Harga Referensi']).font = {
    bold: true,
  };
  items.forEach((item) => {
    wsRef.addRow([item.code, item.name, item.categoryName, item.unit, item.referencePrice]);
  });
  [18, 34, 22, 12, 18].forEach((w, i) => {
    wsRef.getColumn(i + 1).width = w;
  });

  const buf = await wb.xlsx.writeBuffer();
  triggerExcelDownload(buf as ArrayBuffer, 'Template_Stok_Awal_Koperasi_Marga_Wiyata_Makmur.xlsx');
}

export interface ParsedInitialStockRow {
  rowNumber: number;
  code: string;
  name: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  notes: string;
  matchedItem?: Item;
  errors: string[];
}

export async function parseInitialStockExcel(
  file: File,
  items: Item[],
  selectedPeriod: string
): Promise<ParsedInitialStockRow[]> {
  const wb = new ExcelJS.Workbook();
  const arrayBuffer = await file.arrayBuffer();
  await wb.xlsx.load(arrayBuffer);

  const ws = wb.worksheets[0];
  if (!ws) throw new Error('File Excel tidak memiliki lembar kerja (sheet).');

  // Find header row containing "Kode Barang"
  let headerRowIdx = 1;
  ws.eachRow((row, idx) => {
    const firstVal = String(row.getCell(1).value || '').toLowerCase();
    if (firstVal.includes('kode barang')) {
      headerRowIdx = idx;
    }
  });

  const byCode = new Map<string, Item>();
  items.forEach((i) => byCode.set(i.code.trim().toUpperCase(), i));

  const seenCodes = new Map<string, number>();
  const parsed: ParsedInitialStockRow[] = [];

  ws.eachRow((row, rowNumber) => {
    if (rowNumber <= headerRowIdx) return;

    const code = String(row.getCell(1).value || '').trim().toUpperCase();
    const name = String(row.getCell(2).value || '').trim();
    const unit = String(row.getCell(3).value || '').trim().toUpperCase();
    const qtyRaw = row.getCell(4).value;
    const priceRaw = row.getCell(5).value;
    const notes = String(row.getCell(6).value || '').trim();

    if (!code && !name && !qtyRaw) return; // empty row

    const quantity = Number(qtyRaw);
    const unitPrice = Number(priceRaw);
    const errors: string[] = [];

    const matchedItem = byCode.get(code);
    if (!code) {
      errors.push('Kode barang wajib diisi');
    } else if (!matchedItem) {
      errors.push(`Kode barang "${code}" tidak ditemukan di master data`);
    } else {
      if (!matchedItem.isActive) {
        errors.push('Barang berstatus nonaktif');
      }
      if (name && matchedItem.name.trim().toLowerCase() !== name.toLowerCase()) {
        errors.push(`Nama barang tidak cocok dengan master ("${matchedItem.name}")`);
      }
      if (unit && matchedItem.unit.trim().toUpperCase() !== unit) {
        errors.push(`Satuan tidak cocok dengan master ("${matchedItem.unit}")`);
      }
      if (matchedItem.initialStockPeriod === selectedPeriod) {
        errors.push(`Sudah memiliki stok awal pada periode ${selectedPeriod}`);
      }
    }

    if (!Number.isFinite(quantity) || quantity <= 0) {
      errors.push('Jumlah stok harus angka > 0');
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      errors.push('Harga beli satuan tidak valid (< 0)');
    }

    if (code) {
      if (seenCodes.has(code)) {
        errors.push(`Duplikat kode barang pada baris ${seenCodes.get(code)}`);
      } else {
        seenCodes.set(code, rowNumber);
      }
    }

    parsed.push({
      rowNumber,
      code,
      name,
      unit,
      quantity: Number.isFinite(quantity) ? quantity : 0,
      unitPrice: Number.isFinite(unitPrice) ? unitPrice : 0,
      notes,
      matchedItem,
      errors,
    });
  });

  return parsed;
}

// =============================================================================
// 2. Ekspor Tabel Tunggal ke Excel
// =============================================================================
export async function exportSingleSheetExcel(opts: {
  settings: AppSettings;
  sheetName: string;
  title: string;
  periodLabel: string;
  headers: string[];
  rows: (string | number)[][];
  currencyCols?: number[];
  numberCols?: number[];
  summaryRow?: (string | number)[];
  fileName: string;
}): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = OFFICIAL_COOP_NAME;
  const logoBase64 = await resolveLogoBase64(opts.settings);
  let logoId: number | undefined;
  if (logoBase64) {
    const ext = logoBase64.includes('image/jpeg') ? 'jpeg' : 'png';
    logoId = wb.addImage({ base64: logoBase64, extension: ext });
  }

  styleTableSheet(wb, opts.sheetName, { ...opts, logoImageId: logoId });
  const buf = await wb.xlsx.writeBuffer();
  triggerExcelDownload(buf as ArrayBuffer, opts.fileName);
}

// =============================================================================
// 3. Ekspor Workbook Laporan Lengkap Multi-Sheet
// =============================================================================
export async function exportComprehensiveReportExcel(opts: {
  settings: AppSettings;
  periodLabel: string;
  startDate: string;
  endDate: string;
  transactions: WarehouseTransaction[];
  stockSummary: WarehouseStockSummary[];
  movements: InventoryMovement[];
  adjustments: StockAdjustment[];
  fileName: string;
}): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = OFFICIAL_COOP_NAME;
  const logoBase64 = await resolveLogoBase64(opts.settings);
  let logoId: number | undefined;
  if (logoBase64) {
    const ext = logoBase64.includes('image/jpeg') ? 'jpeg' : 'png';
    logoId = wb.addImage({ base64: logoBase64, extension: ext });
  }

  const inPeriodTx = opts.transactions.filter(
    (t) => t.status === 'SELESAI' && t.transactionDate >= opts.startDate && t.transactionDate <= opts.endDate
  );
  const incomingTx = inPeriodTx.filter((t) => t.type === 'BARANG_MASUK');
  const outgoingTx = inPeriodTx.filter((t) => t.type === 'BARANG_KELUAR');
  const inPeriodMovs = opts.movements.filter(
    (m) => m.movementDate >= opts.startDate && m.movementDate <= opts.endDate
  );
  const inPeriodAdj = opts.adjustments.filter(
    (a) => a.adjustmentDate >= opts.startDate && a.adjustmentDate <= opts.endDate
  );

  const totalMasukQty = incomingTx.reduce((s, t) => s + t.totalQuantity, 0);
  const totalMasukVal = incomingTx.reduce((s, t) => s + t.totalAmount, 0);
  const totalKeluarQty = outgoingTx.reduce((s, t) => s + t.totalQuantity, 0);
  const totalKeluarVal = outgoingTx.reduce((s, t) => s + t.totalAmount, 0);
  const totalStokAkhir = opts.stockSummary.reduce((s, r) => s + r.stokAkhir, 0);
  const totalNilaiAkhir = opts.stockSummary.reduce((s, r) => s + r.nilaiPersediaan, 0);

  // Sheet 1: Ringkasan
  styleTableSheet(wb, 'Ringkasan', {
    settings: opts.settings,
    title: 'Ringkasan Administrasi Persediaan Gudang',
    periodLabel: opts.periodLabel,
    headers: ['Indikator Persediaan', 'Nilai / Jumlah', 'Keterangan'],
    rows: [
      ['Total Jenis Barang Aktif', opts.stockSummary.filter((s) => s.item.isActive).length, 'Jenis barang terdaftar'],
      ['Jumlah Transaksi Periode', inPeriodTx.length, 'Transaksi selesai pada periode'],
      ['Total Kuantitas Barang Masuk', totalMasukQty, 'Penerimaan dari pemasok'],
      ['Total Nilai Pembelian Barang Masuk', totalMasukVal, 'Nilai perolehan barang masuk'],
      ['Total Kuantitas Barang Keluar', totalKeluarQty, 'Distribusi operasional internal'],
      ['Total Nilai Barang Keluar', totalKeluarVal, 'Berdasarkan harga rata-rata tertimbang'],
      ['Total Stok Akhir Periode', totalStokAkhir, `Posisi per ${formatDateID(opts.endDate)}`],
      ['Total Nilai Persediaan Akhir', totalNilaiAkhir, 'Penilaian rata-rata tertimbang bergerak'],
    ],
    numberCols: [],
    logoImageId: logoId,
  });

  // Format numeric & currency cells manually on Ringkasan sheet
  const sumWs = wb.getWorksheet('Ringkasan');
  if (sumWs) {
    [11, 13, 15].forEach((rIdx) => {
      const cell = sumWs.getRow(rIdx).getCell(2);
      cell.numFmt = '"Rp "#,##0';
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
    });
    [8, 9, 10, 12, 14].forEach((rIdx) => {
      const cell = sumWs.getRow(rIdx).getCell(2);
      cell.numFmt = '#,##0.##';
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
    });
  }

  // Sheet 2: Barang Masuk
  styleTableSheet(wb, 'Barang Masuk', {
    settings: opts.settings,
    title: 'Laporan Transaksi Barang Masuk',
    periodLabel: opts.periodLabel,
    headers: ['No', 'Nomor Transaksi', 'Tanggal', 'Pemasok / Asal', 'No. Referensi', 'Jumlah Item', 'Total Qty', 'Total Nilai', 'Petugas'],
    rows: incomingTx.map((t, i) => [
      i + 1,
      t.transactionNumber,
      formatDateID(t.transactionDate),
      t.supplierOrUnit || '-',
      t.referenceNumber || '-',
      t.itemCount,
      t.totalQuantity,
      t.totalAmount,
      t.createdByName,
    ]),
    numberCols: [0, 5, 6],
    currencyCols: [7],
    summaryRow: ['', 'TOTAL', '', '', '', incomingTx.length, totalMasukQty, totalMasukVal, ''],
    logoImageId: logoId,
  });

  // Sheet 3: Barang Keluar
  styleTableSheet(wb, 'Barang Keluar', {
    settings: opts.settings,
    title: 'Laporan Transaksi Barang Keluar Internal',
    periodLabel: opts.periodLabel,
    headers: ['No', 'Nomor Transaksi', 'Tanggal', 'Unit Tujuan', 'Penerima', 'Keperluan', 'Total Qty', 'Total Nilai', 'Petugas'],
    rows: outgoingTx.map((t, i) => [
      i + 1,
      t.transactionNumber,
      formatDateID(t.transactionDate),
      t.supplierOrUnit || '-',
      t.recipientName || '-',
      t.purpose || '-',
      t.totalQuantity,
      t.totalAmount,
      t.createdByName,
    ]),
    numberCols: [0, 6],
    currencyCols: [7],
    summaryRow: ['', 'TOTAL', '', '', '', '', totalKeluarQty, totalKeluarVal, ''],
    logoImageId: logoId,
  });

  // Sheet 4: Stok Akhir
  styleTableSheet(wb, 'Stok Akhir', {
    settings: opts.settings,
    title: 'Laporan Posisi Stok Akhir & Nilai Persediaan',
    periodLabel: opts.periodLabel,
    headers: [
      'No',
      'Kode Barang',
      'Nama Barang',
      'Kategori',
      'Satuan',
      'Stok Awal',
      'Masuk',
      'Keluar',
      'Penyesuaian',
      'Stok Akhir',
      'Harga Rata-Rata',
      'Nilai Persediaan',
      'Status',
    ],
    rows: opts.stockSummary.map((r, i) => [
      i + 1,
      r.item.code,
      r.item.name,
      r.item.categoryName,
      r.item.unit,
      r.stokAwal,
      r.totalMasuk,
      r.totalKeluar,
      r.penyesuaianNet,
      r.stokAkhir,
      Math.round(r.hargaRataRata),
      Math.round(r.nilaiPersediaan),
      r.status,
    ]),
    numberCols: [0, 5, 6, 7, 8, 9],
    currencyCols: [10, 11],
    summaryRow: [
      '',
      'TOTAL',
      '',
      '',
      '',
      opts.stockSummary.reduce((s, r) => s + r.stokAwal, 0),
      opts.stockSummary.reduce((s, r) => s + r.totalMasuk, 0),
      opts.stockSummary.reduce((s, r) => s + r.totalKeluar, 0),
      opts.stockSummary.reduce((s, r) => s + r.penyesuaianNet, 0),
      totalStokAkhir,
      '',
      Math.round(totalNilaiAkhir),
      '',
    ],
    logoImageId: logoId,
  });

  // Sheet 5: Mutasi Barang
  styleTableSheet(wb, 'Mutasi Barang', {
    settings: opts.settings,
    title: 'Laporan Mutasi Persediaan Gudang',
    periodLabel: opts.periodLabel,
    headers: [
      'No',
      'Tanggal',
      'No. Transaksi',
      'Jenis Mutasi',
      'Kode Barang',
      'Nama Barang',
      'Perubahan',
      'Stok Sebelum',
      'Stok Sesudah',
      'Harga Satuan',
      'Nilai Mutasi',
      'Petugas',
    ],
    rows: inPeriodMovs.map((m, i) => [
      i + 1,
      formatDateID(m.movementDate),
      m.transactionNumber,
      m.movementType,
      m.itemCode,
      m.itemName,
      m.quantityChange,
      m.stockBefore,
      m.stockAfter,
      Math.round(m.unitCost),
      Math.round(m.totalCost),
      m.createdByName,
    ]),
    numberCols: [0, 6, 7, 8],
    currencyCols: [9, 10],
    logoImageId: logoId,
  });

  // Sheet 6: Penyesuaian Stok
  if (inPeriodAdj.length > 0) {
    styleTableSheet(wb, 'Penyesuaian Stok', {
      settings: opts.settings,
      title: 'Laporan Penyesuaian Stok Gudang',
      periodLabel: opts.periodLabel,
      headers: [
        'No',
        'No. Penyesuaian',
        'Tanggal',
        'Kode Barang',
        'Nama Barang',
        'Stok Sistem',
        'Stok Aktual',
        'Selisih',
        'Alasan',
        'Status',
        'Petugas',
      ],
      rows: inPeriodAdj.map((a, i) => [
        i + 1,
        a.adjustmentNumber,
        formatDateID(a.adjustmentDate),
        a.itemCode,
        a.itemName,
        a.systemStock,
        a.actualStock,
        a.difference,
        a.reason,
        a.approvalStatus,
        a.officerName,
      ]),
      numberCols: [0, 5, 6, 7],
      logoImageId: logoId,
    });
  }

  const buf = await wb.xlsx.writeBuffer();
  triggerExcelDownload(buf as ArrayBuffer, opts.fileName);
}

// =============================================================================
// 4. Template & Impor Master Barang Baru dari Excel (Non-Destruktif)
// =============================================================================
function extractExcelCellString(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number' || typeof val === 'boolean') return String(val).trim();
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  if (typeof val === 'object') {
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((r) => r.text || '').join('').trim();
    }
    if ('result' in val) {
      return extractExcelCellString(val.result as ExcelJS.CellValue);
    }
    if ('text' in val && typeof val.text === 'string') {
      return val.text.trim();
    }
  }
  return String(val).trim();
}

function extractExcelCellNumber(val: ExcelJS.CellValue): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'object' && 'result' in val) {
    return extractExcelCellNumber(val.result as ExcelJS.CellValue);
  }
  const str = extractExcelCellString(val)
    .replace(/^rp\.?\s*/i, '')
    .replace(/\s+/g, '');
  if (!str) return null;
  let normalized = str;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(str)) {
    normalized = str.replace(/\./g, '').replace(',', '.');
  } else if (/^\d+(,\d+)$/.test(str)) {
    normalized = str.replace(',', '.');
  } else {
    normalized = str.replace(/,/g, '');
  }
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

function deriveCategoryPrefix(categoryName: string, usedPrefixes: Set<string>): string {
  const words = categoryName
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  let base = '';
  if (words.length >= 2) {
    base = words.map((w) => w[0]).join('').slice(0, 6);
  } else if (words.length === 1) {
    base = words[0].replace(/[AIUEO]/g, '').slice(0, 4) || words[0].slice(0, 4);
  }
  if (base.length < 2) {
    base = (categoryName.toUpperCase().replace(/[^A-Z0-9]/g, '') + 'BRG').slice(0, 3);
  }
  base = base.slice(0, 6);

  let candidate = base;
  let counter = 2;
  while (usedPrefixes.has(candidate)) {
    const suffix = String(counter);
    candidate = base.slice(0, Math.max(2, 6 - suffix.length)) + suffix;
    counter++;
  }
  usedPrefixes.add(candidate);
  return candidate;
}

export async function downloadItemImportTemplate(opts: {
  categories: Category[];
  units: string[];
  items: Item[];
  settings?: AppSettings;
}): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = OFFICIAL_COOP_NAME;
  const logoBase64 = await resolveLogoBase64(opts.settings);
  let logoId: number | undefined;
  if (logoBase64) {
    const ext = logoBase64.includes('image/jpeg') ? 'jpeg' : 'png';
    logoId = wb.addImage({ base64: logoBase64, extension: ext });
  }

  // Sheet 1: Template Utama Tambah Barang
  const ws = wb.addWorksheet('Template_Tambah_Barang', {
    views: [{ state: 'frozen', ySplit: 5 }],
  });

  if (logoId !== undefined) {
    ws.addImage(logoId, {
      tl: { col: 0, row: 0 },
      ext: { width: 44, height: 44 },
    });
  }

  ws.mergeCells('B1:L1');
  ws.getCell('B1').value = `TEMPLATE TAMBAH DATA BARANG BARU - ${OFFICIAL_COOP_NAME.toUpperCase()}`;
  ws.getCell('B1').font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FF142D50' } };

  ws.mergeCells('B2:L2');
  ws.getCell('B2').value = opts.settings?.appTitle || OFFICIAL_APP_TITLE;
  ws.getCell('B2').font = { name: 'Calibri', size: 10, color: { argb: 'FF475569' } };

  ws.mergeCells('A4:L4');
  ws.getCell('A4').value =
    'Petunjuk: Isi data barang baru mulai baris ke-6. Kolom bertanda (*) wajib diisi. Kolom "Kode Barang" boleh dikosongkan agar dibuat otomatis oleh sistem. Barang yang kode/identitasnya sudah ada akan otomatis dilewati tanpa mengubah data lama.';
  ws.getCell('A4').font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF1E40AF' } };
  ws.getCell('A4').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
  ws.getRow(4).height = 24;
  ws.getCell('A4').alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };

  const headers = [
    'Kode Barang',
    'Nama Barang *',
    'Kategori Barang *',
    'Merek',
    'Tipe / Model',
    'Spesifikasi Lengkap',
    'Satuan *',
    'Harga Referensi (Rp)',
    'Stok Minimum',
    'Lokasi Rak',
    'Keterangan',
    'Status',
  ];

  const headerRow = ws.getRow(5);
  headerRow.values = headers;
  headerRow.height = 26;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF142D50' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF142D50' } },
      left: { style: 'thin', color: { argb: 'FF334155' } },
      bottom: { style: 'thin', color: { argb: 'FF142D50' } },
      right: { style: 'thin', color: { argb: 'FF334155' } },
    };
  });

  const colWidths = [18, 32, 24, 18, 18, 34, 14, 20, 15, 18, 28, 13];
  colWidths.forEach((w, idx) => {
    ws.getColumn(idx + 1).width = w;
  });

  const activeCats = opts.categories.filter((c) => c.isActive);
  const catNames = (activeCats.length > 0 ? activeCats : opts.categories).map((c) => c.name);
  const unitList = opts.units.length > 0 ? opts.units : ['PCS', 'UNIT', 'BOX', 'DUS', 'PACK'];

  // Style 200 entry rows (rows 6..205) + dropdown validations
  for (let r = 6; r <= 205; r++) {
    const row = ws.getRow(r);
    row.height = 20;
    for (let c = 1; c <= headers.length; c++) {
      const cell = row.getCell(c);
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1E293B' } };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
      if (c === 8) {
        cell.numFmt = '#,##0';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (c === 9) {
        cell.numFmt = '#,##0.##';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      }
    }

    if (catNames.length > 0) {
      row.getCell(3).dataValidation = {
        type: 'list',
        allowBlank: true,
        formulae: [`'Referensi_Kategori_Satuan'!$A$2:$A$${catNames.length + 1}`],
        showErrorMessage: false,
      };
    }
    row.getCell(7).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: [`'Referensi_Kategori_Satuan'!$D$2:$D$${unitList.length + 1}`],
      showErrorMessage: false,
    };
    row.getCell(12).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"AKTIF,NONAKTIF"'],
      showErrorMessage: true,
      errorStyle: 'warning',
      errorTitle: 'Status Tidak Valid',
      error: 'Pilih AKTIF atau NONAKTIF (atau kosongkan untuk default AKTIF).',
    };
  }

  // Sheet 2: Referensi Kategori & Satuan + Panduan Kolom
  const wsRef = wb.addWorksheet('Referensi_Kategori_Satuan');
  const refHeader = wsRef.getRow(1);
  refHeader.values = [
    'Nama Kategori Terdaftar',
    'Awalan Kode',
    '',
    'Satuan Terdaftar',
    '',
    'Nama Kolom Template',
    'Aturan & Contoh Pengisian',
  ];
  refHeader.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  [1, 2, 4, 6, 7].forEach((cIdx) => {
    refHeader.getCell(cIdx).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF142D50' } };
  });

  const catSource = activeCats.length > 0 ? activeCats : opts.categories;
  const guideRows: [string, string][] = [
    ['Kode Barang', 'Opsional. Kosongkan untuk dibuat otomatis oleh sistem (contoh: ATK-0001).'],
    ['Nama Barang *', 'Wajib diisi, minimal 2 karakter (contoh: Kertas HVS A4 80 Gram).'],
    ['Kategori Barang *', 'Wajib diisi sesuai daftar kategori atau tulis nama kategori baru.'],
    ['Merek', 'Opsional (contoh: Sinar Dunia).'],
    ['Tipe / Model', 'Opsional (contoh: A4 80gsm).'],
    ['Spesifikasi Lengkap', 'Opsional (ukuran, berat, warna, atau detail teknis barang).'],
    ['Satuan *', 'Wajib diisi (contoh: PCS, RIM, BOX, UNIT, DUS).'],
    ['Harga Referensi (Rp)', 'Opsional, isi angka tanpa titik/huruf (default: 0).'],
    ['Stok Minimum', 'Opsional, isi angka batas minimum stok (default: 5).'],
    ['Lokasi Rak', 'Opsional (contoh: Rak A-02).'],
    ['Keterangan', 'Opsional catatan tambahan barang.'],
    ['Status', 'Opsional: AKTIF atau NONAKTIF (kosong = otomatis AKTIF).'],
  ];

  const maxRefRows = Math.max(catSource.length, unitList.length, guideRows.length);
  for (let i = 0; i < maxRefRows; i++) {
    const row = wsRef.getRow(i + 2);
    const cat = catSource[i];
    const unit = unitList[i];
    const guide = guideRows[i];
    if (cat) {
      row.getCell(1).value = cat.name;
      row.getCell(2).value = cat.codePrefix;
    }
    if (unit) {
      row.getCell(4).value = unit;
    }
    if (guide) {
      row.getCell(6).value = guide[0];
      row.getCell(7).value = guide[1];
    }
  }
  [28, 16, 4, 20, 4, 24, 58].forEach((w, i) => {
    wsRef.getColumn(i + 1).width = w;
  });

  // Sheet 3: Daftar Barang Sudah Terdaftar (Referensi Read-Only)
  const wsExisting = wb.addWorksheet('Barang_Sudah_Terdaftar');
  wsExisting.addRow(['REFERENSI BARANG YANG SUDAH TERDAFTAR DI SISTEM (TIDAK DIUBAH SAAT IMPOR)']).font = {
    bold: true,
    size: 11,
    color: { argb: 'FF142D50' },
  };
  const exHeader = wsExisting.addRow([
    'Kode Barang',
    'Nama Barang',
    'Kategori',
    'Satuan',
    'Merek',
    'Tipe / Model',
    'Lokasi Rak',
    'Status',
  ]);
  exHeader.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF142D50' } };
  });
  opts.items.forEach((it) => {
    wsExisting.addRow([
      it.code,
      it.name,
      it.categoryName,
      it.unit,
      it.brand || '-',
      it.modelType || '-',
      it.rackLocation || '-',
      it.isActive ? 'AKTIF' : 'NONAKTIF',
    ]);
  });
  [18, 34, 24, 12, 18, 18, 18, 14].forEach((w, i) => {
    wsExisting.getColumn(i + 1).width = w;
  });

  const buf = await wb.xlsx.writeBuffer();
  triggerExcelDownload(buf as ArrayBuffer, 'Template_Tambah_Barang_Koperasi_Marga_Wiyata_Makmur.xlsx');
}

export type ParsedItemImportStatus = 'NEW' | 'SKIP_EXISTS' | 'ERROR';

export interface ParsedItemImportRow {
  rowNumber: number;
  rawCode: string;
  resolvedCode: string;
  isAutoCode: boolean;
  name: string;
  categoryInput: string;
  matchedCategoryId?: string;
  resolvedCategoryName: string;
  willCreateCategory: boolean;
  suggestedCategoryPrefix: string;
  brand: string;
  modelType: string;
  specifications: string;
  unit: string;
  isNewUnit: boolean;
  referencePrice: number;
  minStock: number;
  rackLocation: string;
  notes: string;
  isActive: boolean;
  status: ParsedItemImportStatus;
  messages: string[];
  matchedExistingItem?: Item;
}

export async function parseItemImportExcel(
  file: File,
  existingItems: Item[],
  existingCategories: Category[],
  registeredUnits: string[],
  opts: { autoCreateCategory: boolean }
): Promise<ParsedItemImportRow[]> {
  const wb = new ExcelJS.Workbook();
  const arrayBuffer = await file.arrayBuffer();
  await wb.xlsx.load(arrayBuffer);

  const ws = wb.worksheets[0];
  if (!ws) throw new Error('File Excel tidak memiliki lembar kerja (sheet).');

  let headerRowIdx = 5;
  let foundHeader = false;
  const colMap: Record<string, number> = {};

  const normalizeHeader = (s: string) =>
    s
      .toLowerCase()
      .replace(/\*/g, '')
      .replace(/\(.*?\)/g, '')
      .replace(/\s+/g, ' ')
      .trim();

  for (let r = 1; r <= Math.min(12, ws.rowCount); r++) {
    const row = ws.getRow(r);
    const rowTexts: string[] = [];
    for (let c = 1; c <= 20; c++) {
      rowTexts.push(normalizeHeader(extractExcelCellString(row.getCell(c).value)));
    }
    const hasName = rowTexts.some((t) => t === 'nama barang' || t === 'nama');
    const hasCatOrUnit = rowTexts.some(
      (t) => t === 'kategori barang' || t === 'kategori' || t === 'satuan' || t === 'kode barang'
    );
    if (hasName && hasCatOrUnit) {
      headerRowIdx = r;
      foundHeader = true;
      rowTexts.forEach((t, idx) => {
        if (!t) return;
        const colNum = idx + 1;
        if (t === 'kode barang' || t === 'kode') colMap.code = colNum;
        else if (t === 'nama barang' || t === 'nama') colMap.name = colNum;
        else if (t === 'kategori barang' || t === 'kategori') colMap.category = colNum;
        else if (t === 'merek' || t === 'merk') colMap.brand = colNum;
        else if (t === 'tipe / model' || t === 'tipe' || t === 'model') colMap.modelType = colNum;
        else if (t === 'spesifikasi lengkap' || t === 'spesifikasi') colMap.specifications = colNum;
        else if (t === 'satuan' || t === 'unit') colMap.unit = colNum;
        else if (t.includes('harga')) colMap.referencePrice = colNum;
        else if (t.includes('stok min') || t === 'min stok') colMap.minStock = colNum;
        else if (t.includes('lokasi') || t.includes('rak')) colMap.rackLocation = colNum;
        else if (t === 'keterangan' || t === 'catatan') colMap.notes = colNum;
        else if (t === 'status' || t === 'status aktif') colMap.status = colNum;
      });
      break;
    }
  }

  if (!foundHeader) {
    throw new Error(
      'Format kolom Excel tidak dikenali. Pastikan menggunakan Template Tambah Barang resmi atau sertakan kolom "Nama Barang", "Kategori Barang", dan "Satuan".'
    );
  }

  const existingByCode = new Map<string, Item>();
  const existingBySignature = new Map<string, Item>();
  const usedCodes = new Set<string>();

  const buildSignature = (
    name: string,
    catName: string,
    unit: string,
    brand: string,
    modelType: string
  ) =>
    [
      name.trim().toLowerCase(),
      catName.trim().toLowerCase(),
      unit.trim().toUpperCase(),
      brand.trim().toLowerCase(),
      modelType.trim().toLowerCase(),
    ].join('||');

  existingItems.forEach((it) => {
    const upCode = it.code.trim().toUpperCase();
    existingByCode.set(upCode, it);
    usedCodes.add(upCode);
    existingBySignature.set(
      buildSignature(it.name, it.categoryName, it.unit, it.brand || '', it.modelType || ''),
      it
    );
  });

  const catByKey = new Map<string, Category>();
  const usedPrefixes = new Set<string>();
  existingCategories.forEach((c) => {
    catByKey.set(c.name.trim().toLowerCase(), c);
    catByKey.set(c.codePrefix.trim().toUpperCase(), c);
    usedPrefixes.add(c.codePrefix.trim().toUpperCase());
  });

  const queuedNewCategories = new Map<string, { name: string; prefix: string }>();
  const registeredUnitSet = new Set(registeredUnits.map((u) => u.trim().toUpperCase()));
  const seenCodesInFile = new Map<string, number>();
  const seenSignaturesInFile = new Map<string, number>();

  const getVal = (row: ExcelJS.Row, key: string, fallbackCol: number) => {
    const col = colMap[key] ?? fallbackCol;
    return row.getCell(col).value;
  };

  const results: ParsedItemImportRow[] = [];

  for (let rowNumber = headerRowIdx + 1; rowNumber <= ws.rowCount; rowNumber++) {
    const row = ws.getRow(rowNumber);

    const rawCode = extractExcelCellString(getVal(row, 'code', 1)).toUpperCase();
    const name = extractExcelCellString(getVal(row, 'name', 2));
    const categoryInput = extractExcelCellString(getVal(row, 'category', 3));
    const brand = extractExcelCellString(getVal(row, 'brand', 4));
    const modelType = extractExcelCellString(getVal(row, 'modelType', 5));
    const specifications = extractExcelCellString(getVal(row, 'specifications', 6));
    const unit = extractExcelCellString(getVal(row, 'unit', 7)).toUpperCase();
    const rawPriceVal = getVal(row, 'referencePrice', 8);
    const rawMinStockVal = getVal(row, 'minStock', 9);
    const rackLocation = extractExcelCellString(getVal(row, 'rackLocation', 10));
    const notes = extractExcelCellString(getVal(row, 'notes', 11));
    const rawStatus = extractExcelCellString(getVal(row, 'status', 12)).toUpperCase();

    // Skip blank template rows
    if (
      !rawCode &&
      !name &&
      !categoryInput &&
      !brand &&
      !modelType &&
      !specifications &&
      !unit &&
      !rackLocation &&
      !notes
    ) {
      continue;
    }

    const messages: string[] = [];
    let isSkipExists = false;
    let matchedExistingItem: Item | undefined;

    const parsedPrice = extractExcelCellNumber(rawPriceVal);
    const parsedMinStock = extractExcelCellNumber(rawMinStockVal);
    const priceStr = extractExcelCellString(rawPriceVal);
    const minStockStr = extractExcelCellString(rawMinStockVal);

    const referencePrice = parsedPrice ?? 0;
    const minStock = parsedMinStock ?? 5;

    if (priceStr && parsedPrice === null) {
      messages.push('Harga Referensi harus berupa angka');
    } else if (referencePrice < 0) {
      messages.push('Harga Referensi tidak boleh negatif');
    }

    if (minStockStr && parsedMinStock === null) {
      messages.push('Stok Minimum harus berupa angka');
    } else if (minStock < 0) {
      messages.push('Stok Minimum tidak boleh negatif');
    }

    let isActive = true;
    if (!rawStatus || rawStatus === 'AKTIF' || rawStatus === 'ACTIVE' || rawStatus === 'YA' || rawStatus === 'TRUE') {
      isActive = true;
    } else if (rawStatus === 'NONAKTIF' || rawStatus === 'NON AKTIF' || rawStatus === 'INACTIVE' || rawStatus === 'TIDAK' || rawStatus === 'FALSE') {
      isActive = false;
    } else {
      messages.push('Status harus AKTIF atau NONAKTIF');
    }

    if (!name || name.length < 2) {
      messages.push('Nama barang wajib diisi (minimal 2 karakter)');
    } else if (name.length > 160) {
      messages.push('Nama barang maksimal 160 karakter');
    }

    if (!unit) {
      messages.push('Satuan barang wajib diisi');
    } else if (unit.length > 30) {
      messages.push('Satuan maksimal 30 karakter');
    }

    let matchedCat: Category | undefined;
    let resolvedCategoryName = categoryInput;
    let willCreateCategory = false;
    let suggestedCategoryPrefix = '';

    if (!categoryInput || categoryInput.length < 2) {
      messages.push('Kategori barang wajib diisi (minimal 2 karakter)');
    } else {
      matchedCat =
        catByKey.get(categoryInput.toLowerCase()) ||
        catByKey.get(categoryInput.toUpperCase());

      if (matchedCat) {
        resolvedCategoryName = matchedCat.name;
        suggestedCategoryPrefix = matchedCat.codePrefix;
      } else {
        const queued = queuedNewCategories.get(categoryInput.toLowerCase());
        if (queued) {
          resolvedCategoryName = queued.name;
          suggestedCategoryPrefix = queued.prefix;
          willCreateCategory = opts.autoCreateCategory;
          if (!opts.autoCreateCategory) {
            messages.push(`Kategori "${categoryInput}" belum terdaftar`);
          }
        } else if (opts.autoCreateCategory) {
          const cleanCatName = categoryInput.slice(0, 100);
          const prefix = deriveCategoryPrefix(cleanCatName, usedPrefixes);
          queuedNewCategories.set(cleanCatName.toLowerCase(), { name: cleanCatName, prefix });
          resolvedCategoryName = cleanCatName;
          suggestedCategoryPrefix = prefix;
          willCreateCategory = true;
        } else {
          messages.push(`Kategori "${categoryInput}" belum terdaftar di aplikasi`);
        }
      }
    }

    // Existing Item Non-Destructive Guard
    if (rawCode) {
      if (rawCode.length < 2 || rawCode.length > 40) {
        messages.push('Kode barang harus 2-40 karakter');
      }
      const existingCodeMatch = existingByCode.get(rawCode);
      if (existingCodeMatch) {
        isSkipExists = true;
        matchedExistingItem = existingCodeMatch;
        messages.push(
          `Kode "${rawCode}" sudah terdaftar (${existingCodeMatch.name}) — dilewati tanpa mengubah data lama`
        );
      } else {
        const prevRow = seenCodesInFile.get(rawCode);
        if (prevRow) {
          messages.push(`Duplikat kode barang dengan baris ${prevRow}`);
        } else {
          seenCodesInFile.set(rawCode, rowNumber);
        }
      }
    } else if (name && resolvedCategoryName && unit) {
      const sig = buildSignature(name, resolvedCategoryName, unit, brand, modelType);
      const existingSigMatch = existingBySignature.get(sig);
      if (existingSigMatch) {
        isSkipExists = true;
        matchedExistingItem = existingSigMatch;
        messages.push(
          `Barang identik sudah terdaftar (${existingSigMatch.code}) — dilewati tanpa mengubah data lama`
        );
      }
    }

    if (!isSkipExists && name && resolvedCategoryName && unit) {
      const sig = buildSignature(name, resolvedCategoryName, unit, brand, modelType);
      const prevSigRow = seenSignaturesInFile.get(sig);
      if (prevSigRow) {
        messages.push(`Duplikat barang yang sama dengan baris ${prevSigRow}`);
      } else {
        seenSignaturesInFile.set(sig, rowNumber);
      }
    }

    let status: ParsedItemImportStatus = 'NEW';
    if (isSkipExists) {
      status = 'SKIP_EXISTS';
    } else if (messages.length > 0) {
      status = 'ERROR';
    }

    let resolvedCode = rawCode;
    let isAutoCode = false;
    if (!rawCode && status === 'NEW') {
      resolvedCode = generateItemCode(suggestedCategoryPrefix || 'BRG', Array.from(usedCodes));
      usedCodes.add(resolvedCode.toUpperCase());
      isAutoCode = true;
    } else if (rawCode && status === 'NEW') {
      usedCodes.add(rawCode.toUpperCase());
    }

    results.push({
      rowNumber,
      rawCode,
      resolvedCode,
      isAutoCode,
      name,
      categoryInput,
      matchedCategoryId: matchedCat?.id,
      resolvedCategoryName,
      willCreateCategory,
      suggestedCategoryPrefix,
      brand,
      modelType,
      specifications,
      unit,
      isNewUnit: Boolean(unit && !registeredUnitSet.has(unit)),
      referencePrice,
      minStock,
      rackLocation,
      notes,
      isActive,
      status,
      messages,
      matchedExistingItem,
    });
  }

  return results;
}
