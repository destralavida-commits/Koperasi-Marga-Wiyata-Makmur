import jsPDF from 'jspdf';
import autoTable, { RowInput, Styles } from 'jspdf-autotable';
import {
  DEFAULT_COOP_LOGO_URL,
  formatDateID,
  formatDateTimeID,
  formatRupiah,
  OFFICIAL_COOP_NAME,
} from './formatters';
import { AppSettings, TransactionDetail, WarehouseTransaction } from '../types/inventory';

export interface PdfColumn {
  header: string;
  align?: 'left' | 'center' | 'right';
  width?: number;
}

export interface PdfSummaryItem {
  label: string;
  value: string;
}

export interface PdfReportOptions {
  settings: AppSettings;
  title: string;
  periodLabel: string;
  orientation?: 'portrait' | 'landscape';
  columns: PdfColumn[];
  rows: (string | number)[][];
  summary?: PdfSummaryItem[];
  fileName: string;
  printedBy?: string;
}

async function fetchImageAsDataUrl(url: string): Promise<string | null> {
  try {
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const blob = await resp.blob();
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

async function resolveLogoDataUrl(settings: AppSettings): Promise<string | null> {
  if (settings.logoDataUrl && settings.logoDataUrl.startsWith('data:image/')) {
    return settings.logoDataUrl;
  }
  if (settings.logoUrl) {
    const custom = await fetchImageAsDataUrl(settings.logoUrl);
    if (custom) return custom;
  }
  return await fetchImageAsDataUrl(DEFAULT_COOP_LOGO_URL);
}

function drawPlaceholderEmblem(doc: jsPDF, x: number, y: number, size: number) {
  doc.setFillColor(20, 45, 80);
  doc.roundedRect(x, y, size, size, 2, 2, 'F');
  doc.setDrawColor(24, 166, 160);
  doc.setLineWidth(0.7);
  doc.rect(x + 2.5, y + 2.5, size - 5, size - 5);
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('KOPERASI', x + size / 2, y + size / 2 + 1, { align: 'center' });
}

export async function exportOfficialPdfReport(opts: PdfReportOptions): Promise<void> {
  const orientation = opts.orientation || 'portrait';
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const usableWidth = pageWidth - marginX * 2;

  const coopName = (opts.settings.cooperativeName || OFFICIAL_COOP_NAME).toUpperCase();
  const printedDate = formatDateTimeID(new Date());
  const logoData = await resolveLogoDataUrl(opts.settings);

  // Header Letterhead
  const logoSize = 16;
  if (logoData) {
    try {
      const fmt = logoData.includes('image/jpeg') || logoData.includes('image/jpg') ? 'JPEG' : 'PNG';
      doc.addImage(logoData, fmt, marginX, 12, logoSize, logoSize);
    } catch {
      drawPlaceholderEmblem(doc, marginX, 12, logoSize);
    }
  } else {
    drawPlaceholderEmblem(doc, marginX, 12, logoSize);
  }

  const textStartX = marginX + logoSize + 5;
  doc.setTextColor(20, 45, 80);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(coopName, textStartX, 16.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    opts.settings.appTitle || 'Sistem Informasi Manajemen Persediaan Gudang',
    textStartX,
    21
  );
  const contactParts = [opts.settings.address, opts.settings.phone ? `Telp: ${opts.settings.phone}` : '']
    .filter(Boolean)
    .join(' | ');
  if (contactParts) {
    doc.text(contactParts, textStartX, 25.2, { maxWidth: usableWidth - logoSize - 8 });
  }

  // Divider line
  doc.setDrawColor(20, 45, 80);
  doc.setLineWidth(0.6);
  doc.line(marginX, 31, pageWidth - marginX, 31);
  doc.setDrawColor(40, 120, 200);
  doc.setLineWidth(0.25);
  doc.line(marginX, 32, pageWidth - marginX, 32);

  // Title & Period Metadata
  doc.setTextColor(20, 45, 80);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(opts.title.toUpperCase(), marginX, 39);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(`Periode Laporan : ${opts.periodLabel}`, marginX, 44.5);
  doc.text(`Tanggal Cetak   : ${printedDate}`, marginX, 49);
  if (opts.printedBy) {
    doc.text(`Dicetak Oleh    : ${opts.printedBy}`, pageWidth - marginX, 49, { align: 'right' });
  }

  // Column Styles
  const columnStyles: Record<number, Partial<Styles>> = {};
  const totalSpecified = opts.columns.reduce((s, c) => s + (c.width || 0), 0);
  opts.columns.forEach((col, idx) => {
    const style: Partial<Styles> = {
      halign: col.align || 'left',
      valign: 'middle',
      overflow: 'linebreak',
    };
    if (col.width && totalSpecified > 0) {
      style.cellWidth = (col.width / totalSpecified) * usableWidth;
    }
    columnStyles[idx] = style;
  });

  autoTable(doc, {
    startY: 53,
    margin: { left: marginX, right: marginX, bottom: 22 },
    head: [opts.columns.map((c) => c.header)],
    body: opts.rows as RowInput[],
    showHead: 'everyPage',
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: orientation === 'landscape' ? 7.8 : 8.2,
      cellPadding: 2.2,
      textColor: [30, 41, 59],
      lineColor: [203, 213, 225],
      lineWidth: 0.15,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [20, 45, 80],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: orientation === 'landscape' ? 7.8 : 8.2,
      halign: 'left',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles,
  });

  let finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 65;

  // Summary section
  if (opts.summary && opts.summary.length > 0) {
    const summaryHeight = 10 + Math.ceil(opts.summary.length / 2) * 7;
    if (finalY + summaryHeight > pageHeight - 55) {
      doc.addPage();
      finalY = 20;
    } else {
      finalY += 6;
    }

    doc.setFillColor(244, 247, 251);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(marginX, finalY, usableWidth, summaryHeight, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(20, 45, 80);
    doc.text('RINGKASAN LAPORAN', marginX + 4, finalY + 5.5);

    doc.setFontSize(8.5);
    const colW = (usableWidth - 8) / 2;
    opts.summary.forEach((item, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const sx = marginX + 4 + col * colW;
      const sy = finalY + 11.5 + row * 6;
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text(`${item.label}:`, sx, sy);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(20, 45, 80);
      doc.text(item.value, sx + colW - 6, sy, { align: 'right' });
    });

    finalY += summaryHeight;
  }

  // Signature block
  const sigHeight = 38;
  if (finalY + sigHeight + 12 > pageHeight - 16) {
    doc.addPage();
    finalY = 20;
  } else {
    finalY += 10;
  }

  const leftCenterX = marginX + usableWidth * 0.22;
  const rightCenterX = marginX + usableWidth * 0.78;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text('Mengetahui,', leftCenterX, finalY, { align: 'center' });
  doc.text(
    opts.settings.signerLeftTitle || 'Pengelola Koperasi',
    leftCenterX,
    finalY + 4.5,
    { align: 'center' }
  );
  doc.text(
    opts.settings.signerRightTitle || 'Petugas Gudang',
    rightCenterX,
    finalY + 4.5,
    { align: 'center' }
  );

  const lineY = finalY + 24;
  doc.setFont('helvetica', 'bold');
  const leftName = opts.settings.signerLeftName
    ? `( ${opts.settings.signerLeftName} )`
    : '(________________________)';
  const rightName = opts.settings.signerRightName
    ? `( ${opts.settings.signerRightName} )`
    : '(________________________)';
  doc.text(leftName, leftCenterX, lineY, { align: 'center' });
  doc.text(rightName, rightCenterX, lineY, { align: 'center' });

  // Add consistent page footer & page numbers across all pages
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13);

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Dicetak melalui Sistem Informasi Manajemen Persediaan Gudang ${OFFICIAL_COOP_NAME}.`,
      marginX,
      pageHeight - 8.5
    );
    doc.setFont('helvetica', 'normal');
    doc.text(`Halaman ${i} dari ${totalPages}`, pageWidth - marginX, pageHeight - 8.5, {
      align: 'right',
    });
  }

  doc.save(opts.fileName.endsWith('.pdf') ? opts.fileName : `${opts.fileName}.pdf`);
}

export async function exportTransactionReceiptPdf(
  settings: AppSettings,
  tx: WarehouseTransaction,
  details: TransactionDetail[]
): Promise<void> {
  const typeLabels: Record<WarehouseTransaction['type'], string> = {
    STOK_AWAL: 'BUKTI PENCATATAN STOK AWAL',
    BARANG_MASUK: 'BUKTI PENERIMAAN BARANG MASUK',
    BARANG_KELUAR: 'BUKTI PENGELUARAN BARANG INTERNAL',
    PENYESUAIAN: 'BUKTI PENYESUAIAN STOK GUDANG',
    PEMBATALAN: 'BUKTI PEMBATALAN / KOREKSI TRANSAKSI',
  };

  const rows = details.map((d, idx) => [
    String(idx + 1),
    d.itemCode,
    d.itemName,
    `${d.quantity} ${d.unit}`,
    formatRupiah(d.unitPrice),
    formatRupiah(d.totalPrice),
    d.notes || '-',
  ]);

  const summary: PdfSummaryItem[] = [
    { label: 'Nomor Transaksi', value: tx.transactionNumber },
    { label: 'Status Dokumen', value: tx.status },
    { label: 'Tanggal Transaksi', value: formatDateID(tx.transactionDate) },
    { label: 'Petugas Pencatat', value: tx.createdByName },
    { label: 'Asal / Unit Tujuan', value: tx.supplierOrUnit || '-' },
    { label: 'Penerima / Referensi', value: tx.recipientName || tx.referenceNumber || '-' },
    { label: 'Total Kuantitas', value: String(tx.totalQuantity) },
    { label: 'Total Nilai Transaksi', value: formatRupiah(tx.totalAmount) },
  ];

  if (tx.purpose) {
    summary.push({ label: 'Keperluan', value: tx.purpose });
  }
  if (tx.reversalReason) {
    summary.push({ label: 'Alasan Pembatalan', value: tx.reversalReason });
  }

  await exportOfficialPdfReport({
    settings,
    title: typeLabels[tx.type],
    periodLabel: `Tanggal Transaksi ${formatDateID(tx.transactionDate)}`,
    orientation: 'portrait',
    columns: [
      { header: 'No', align: 'center', width: 8 },
      { header: 'Kode', align: 'left', width: 22 },
      { header: 'Nama Barang', align: 'left', width: 45 },
      { header: 'Jumlah', align: 'right', width: 22 },
      { header: 'Harga Satuan', align: 'right', width: 26 },
      { header: 'Total Harga', align: 'right', width: 28 },
      { header: 'Keterangan', align: 'left', width: 31 },
    ],
    rows,
    summary,
    fileName: `Bukti_${tx.transactionNumber}.pdf`,
    printedBy: tx.createdByName,
  });
}
