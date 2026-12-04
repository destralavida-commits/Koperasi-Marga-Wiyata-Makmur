import ExcelJS from 'exceljs';
import {
  DEFAULT_COOP_LOGO_URL,
  formatDateID,
  formatDateTimeID,
  OFFICIAL_APP_TITLE,
  OFFICIAL_COOP_NAME,
} from './formatters';
import {
  AppSettings,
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
