import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  Product,
  ProductGroup,
  SettingsMap,
  StockMovement,
} from '../types/inventory';
import {
  formatDate,
  formatDateTime,
  formatFileSize,
  formatUnitLabel,
  getTodayLocal,
} from '../utils/format';

export interface ExportFileResult {
  filename: string;
  sizeBytes: number;
  method: 'android-share' | 'android-file' | 'web-download';
  message: string;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

async function saveOrShareBinary(
  bytes: Uint8Array,
  filename: string,
  mimeType: string,
  shareTitle: string,
  shareText: string,
): Promise<ExportFileResult> {
  const sizeBytes = bytes.byteLength;

  if (Capacitor.isNativePlatform()) {
    const base64Data = uint8ArrayToBase64(bytes);
    const writeResult = await Filesystem.writeFile({
      path: filename,
      data: base64Data,
      directory: Directory.Cache,
    });

    try {
      await Share.share({
        title: shareTitle,
        text: shareText,
        url: writeResult.uri,
        dialogTitle: `Save or share ${filename}`,
      });
      return {
        filename,
        sizeBytes,
        method: 'android-share',
        message: `Report ready: ${filename} (${formatFileSize(sizeBytes)})`,
      };
    } catch (shareErr) {
      const msg = shareErr instanceof Error ? shareErr.message.toLowerCase() : '';
      if (msg.includes('cancel')) {
        return {
          filename,
          sizeBytes,
          method: 'android-share',
          message: 'Share dialog closed.',
        };
      }
      await Filesystem.writeFile({
        path: filename,
        data: base64Data,
        directory: Directory.Documents,
      });
      return {
        filename,
        sizeBytes,
        method: 'android-file',
        message: `Saved to Documents/${filename} (${formatFileSize(sizeBytes)})`,
      };
    }
  }

  // Browser download
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return {
    filename,
    sizeBytes,
    method: 'web-download',
    message: `Downloaded ${filename} (${formatFileSize(sizeBytes)})`,
  };
}

function buildGroupNameMap(groups: ProductGroup[]): Map<string, string> {
  return new Map(groups.map((g) => [g.id, g.name]));
}

function autoColumnWidths(rows: Array<Array<string | number>>): Array<{ wch: number }> {
  const colCount = rows.reduce((max, r) => Math.max(max, r.length), 0);
  const widths: Array<{ wch: number }> = [];
  for (let c = 0; c < colCount; c += 1) {
    let maxLen = 10;
    for (const r of rows) {
      const cell = r[c];
      const len = cell === undefined || cell === null ? 0 : String(cell).length;
      if (len > maxLen) maxLen = len;
    }
    widths.push({ wch: Math.min(maxLen + 3, 46) });
  }
  return widths;
}

function addPdfHeaderAndFooter(
  doc: jsPDF,
  title: string,
  subtitle: string,
  organizationName: string,
): void {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const generatedText = `Generated ${formatDateTime(new Date().toISOString())}`;

  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    if (i > 1) {
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.setFont('helvetica', 'bold');
      doc.text(`INK_STOCK · ${title}`, 14, 11);
      doc.setFont('helvetica', 'normal');
      doc.text(subtitle, pageWidth - 14, 11, { align: 'right' });
    }
    doc.setDrawColor(226, 232, 240);
    doc.line(14, pageHeight - 13, pageWidth - 14, pageHeight - 13);
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'normal');
    doc.text(`${organizationName} · ${generatedText}`, 14, pageHeight - 8);
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - 14, pageHeight - 8, { align: 'right' });
  }
}

/* -------------------------------------------------------------------------- */
/* 1. STOCK ALERT REQUISITION REPORTS (Out of stock / Low stock)              */
/* -------------------------------------------------------------------------- */

export async function exportStockAlertExcel(
  kind: 'out' | 'low',
  products: Product[],
  groups: ProductGroup[],
  organizationName: string,
): Promise<ExportFileResult> {
  const today = getTodayLocal();
  const groupNames = buildGroupNameMap(groups);
  const label = kind === 'out' ? 'Out-of-Stock Products' : 'Low-Stock Products';
  const slug = kind === 'out' ? 'out-of-stock' : 'low-stock';

  const headerRows: Array<Array<string | number>> = [
    [`INK_STOCK — ${label} Requisition Report`],
    [`Organization: ${organizationName}`, `Generated: ${today}`, `Items: ${products.length}`],
    [],
    [
      'Product Name',
      'Product Code',
      'Group',
      'Ink Color',
      'Ink Type',
      'Current Stock',
      'Min Threshold',
      'Unit',
      'Compatible Printer',
      'Suggested Order Qty',
    ],
  ];

  const dataRows: Array<Array<string | number>> = products.map((p) => {
    const suggested = Math.max(p.minStockThreshold - p.currentQuantity, kind === 'out' ? Math.max(p.minStockThreshold, 1) : 1);
    return [
      p.name,
      p.code,
      p.groupId ? groupNames.get(p.groupId) ?? 'Ungrouped' : 'Ungrouped',
      p.color,
      p.inkType,
      p.currentQuantity,
      p.minStockThreshold,
      formatUnitLabel(p.unit, p.currentQuantity),
      p.compatiblePrinter,
      suggested,
    ];
  });

  const allRows = [...headerRows, ...dataRows];
  const sheet = XLSX.utils.aoa_to_sheet(allRows);
  sheet['!cols'] = autoColumnWidths(allRows);
  sheet['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 9 } }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, kind === 'out' ? 'Out of Stock' : 'Low Stock');

  const outArray = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  const bytes = new Uint8Array(outArray);
  const filename = `ink-stock-${slug}-${today}.xlsx`;

  return saveOrShareBinary(
    bytes,
    filename,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    label,
    `${label} report (${products.length} items) generated on ${today}.`,
  );
}

export async function exportStockAlertPdf(
  kind: 'out' | 'low',
  products: Product[],
  groups: ProductGroup[],
  organizationName: string,
): Promise<ExportFileResult> {
  const today = getTodayLocal();
  const groupNames = buildGroupNameMap(groups);
  const title = kind === 'out' ? 'Out-of-Stock Products Report' : 'Low-Stock Products Report';
  const slug = kind === 'out' ? 'out-of-stock' : 'low-stock';

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Top title band
  doc.setFillColor(15, 41, 66);
  doc.rect(0, 0, pageWidth, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(`INK_STOCK — ${title}`, 14, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(`${organizationName} · Prepared for stock requisition`, 14, 18);
  doc.text(`Date: ${today}`, pageWidth - 14, 11, { align: 'right' });
  doc.text(`Total items: ${products.length}`, pageWidth - 14, 18, { align: 'right' });

  const body = products.map((p) => {
    const suggested = Math.max(
      p.minStockThreshold - p.currentQuantity,
      kind === 'out' ? Math.max(p.minStockThreshold, 1) : 1,
    );
    return [
      p.name,
      p.code,
      p.groupId ? groupNames.get(p.groupId) ?? 'Ungrouped' : 'Ungrouped',
      p.color,
      `${p.currentQuantity} ${formatUnitLabel(p.unit, p.currentQuantity)}`,
      String(p.minStockThreshold),
      String(suggested),
      p.compatiblePrinter,
    ];
  });

  autoTable(doc, {
    startY: 31,
    margin: { left: 14, right: 14, bottom: 18, top: 18 },
    head: [['Product', 'Code', 'Group', 'Color', 'Current Stock', 'Min Limit', 'Order Qty', 'Compatible Printer']],
    body: body.length > 0 ? body : [['No matching products found.', '', '', '', '', '', '', '']],
    styles: {
      fontSize: 8.5,
      cellPadding: 2.8,
      textColor: [15, 23, 42],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 41, 66],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      1: { cellWidth: 24 },
      3: { cellWidth: 20 },
      4: { cellWidth: 26, halign: 'right' },
      5: { cellWidth: 18, halign: 'right' },
      6: { cellWidth: 18, halign: 'right' },
    },
  });

  addPdfHeaderAndFooter(doc, title, `${products.length} items`, organizationName);

  const bytes = new Uint8Array(doc.output('arraybuffer'));
  const filename = `ink-stock-${slug}-${today}.pdf`;

  return saveOrShareBinary(
    bytes,
    filename,
    'application/pdf',
    title,
    `${title} (${products.length} items) generated on ${today}.`,
  );
}

/* -------------------------------------------------------------------------- */
/* 2. FILTERED MOVEMENT HISTORY REPORTS (Excel / PDF)                         */
/* -------------------------------------------------------------------------- */

export interface HistoryReportMeta {
  dateRangeLabel: string;
  appliedFiltersLabel: string;
  totalReceived: number;
  totalIssued: number;
}

export async function exportHistoryExcel(
  movements: StockMovement[],
  products: Product[],
  groups: ProductGroup[],
  meta: HistoryReportMeta,
  organizationName: string,
  dateFormat: SettingsMap['dateFormat'],
): Promise<ExportFileResult> {
  const today = getTodayLocal();
  const productMap = new Map(products.map((p) => [p.id, p]));
  const groupNames = buildGroupNameMap(groups);

  const headerRows: Array<Array<string | number>> = [
    ['INK_STOCK — Stock Movement History Report'],
    [`Organization: ${organizationName}`, `Generated: ${today}`, `Records: ${movements.length}`],
    [`Date range: ${meta.dateRangeLabel}`, `Filters: ${meta.appliedFiltersLabel}`],
    [`Total Incoming: +${meta.totalReceived}`, `Total Outgoing: -${meta.totalIssued}`],
    [],
    [
      'Transaction ID',
      'Date',
      'Type',
      'Product Name',
      'Product Code',
      'Group',
      'Quantity',
      'Unit',
      'Prev Balance',
      'New Balance',
      'Supplier / Recipient',
      'Department',
      'Reference / Printer',
      'Remarks',
    ],
  ];

  const dataRows: Array<Array<string | number>> = movements.map((m) => {
    const product = productMap.get(m.productId);
    const groupLabel = product?.groupId ? groupNames.get(product.groupId) ?? 'Ungrouped' : 'Ungrouped';
    const unit = product?.unit ?? 'cartridge';
    return [
      m.txId,
      formatDate(m.date, dateFormat),
      m.type === 'receive' ? 'Received' : 'Issued',
      m.productName,
      m.productCode,
      groupLabel,
      m.quantity,
      formatUnitLabel(unit, m.quantity),
      m.previousBalance,
      m.newBalance,
      m.party,
      m.department ?? '',
      m.type === 'receive' ? m.referenceNumber ?? '' : m.printerModel ?? '',
      m.remarks ?? '',
    ];
  });

  const allRows = [...headerRows, ...dataRows];
  const sheet = XLSX.utils.aoa_to_sheet(allRows);
  sheet['!cols'] = autoColumnWidths(allRows);
  sheet['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 13 } },
    { s: { r: 2, c: 1 }, e: { r: 2, c: 13 } },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, 'Movement History');

  const outArray = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  const bytes = new Uint8Array(outArray);
  const filename = `ink-stock-history-${today}.xlsx`;

  return saveOrShareBinary(
    bytes,
    filename,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Movement History Report',
    `Filtered movement history (${movements.length} records) generated on ${today}.`,
  );
}

export async function exportHistoryPdf(
  movements: StockMovement[],
  products: Product[],
  groups: ProductGroup[],
  meta: HistoryReportMeta,
  organizationName: string,
  dateFormat: SettingsMap['dateFormat'],
): Promise<ExportFileResult> {
  const today = getTodayLocal();
  const productMap = new Map(products.map((p) => [p.id, p]));
  const groupNames = buildGroupNameMap(groups);

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header band
  doc.setFillColor(15, 41, 66);
  doc.rect(0, 0, pageWidth, 25, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('INK_STOCK — Stock Movement History Report', 14, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`${organizationName} · Date range: ${meta.dateRangeLabel}`, 14, 18.5);
  doc.text(`Generated: ${today}`, pageWidth - 14, 11, { align: 'right' });
  doc.text(`${movements.length} records`, pageWidth - 14, 18.5, { align: 'right' });

  // Applied filters & summary strip
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(14, 29, pageWidth - 28, 13, 2, 2, 'FD');

  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.setFont('helvetica', 'bold');
  doc.text('Filters:', 18, 35);
  doc.setFont('helvetica', 'normal');
  doc.text(doc.splitTextToSize(meta.appliedFiltersLabel, pageWidth - 110)[0] ?? 'None', 31, 35);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(21, 128, 61);
  doc.text(`Incoming: +${meta.totalReceived}`, 18, 40);
  doc.setTextColor(185, 28, 28);
  doc.text(`Outgoing: -${meta.totalIssued}`, 55, 40);
  doc.setTextColor(15, 41, 66);
  const net = meta.totalReceived - meta.totalIssued;
  doc.text(`Net change: ${net >= 0 ? `+${net}` : net}`, 92, 40);

  const body = movements.map((m) => {
    const product = productMap.get(m.productId);
    const groupLabel = product?.groupId ? groupNames.get(product.groupId) ?? '—' : '—';
    const unit = product?.unit ?? 'cartridge';
    const refOrPrinter = m.type === 'receive' ? m.referenceNumber || '—' : m.printerModel || '—';
    const partyInfo = m.department ? `${m.party} (${m.department})` : m.party;

    return [
      formatDate(m.date, dateFormat),
      m.txId,
      m.type === 'receive' ? 'Received' : 'Issued',
      `${m.productName}\n${m.productCode}`,
      groupLabel,
      `${m.type === 'receive' ? '+' : '-'}${m.quantity} ${formatUnitLabel(unit, m.quantity)}`,
      `${m.previousBalance} → ${m.newBalance}`,
      partyInfo,
      refOrPrinter,
      m.remarks || '—',
    ];
  });

  autoTable(doc, {
    startY: 47,
    margin: { left: 14, right: 14, bottom: 18, top: 18 },
    head: [['Date', 'Transaction ID', 'Type', 'Product', 'Group', 'Qty', 'Balance', 'Party / Dept', 'Ref / Printer', 'Remarks']],
    body: body.length > 0 ? body : [['', '', '', 'No movements match the selected filters.', '', '', '', '', '', '']],
    styles: {
      fontSize: 7.5,
      cellPadding: 2.3,
      textColor: [15, 23, 42],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      valign: 'top',
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 41, 66],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 20 },
      1: { cellWidth: 31 },
      2: { cellWidth: 16 },
      4: { cellWidth: 22 },
      5: { cellWidth: 23, halign: 'right' },
      6: { cellWidth: 19, halign: 'right' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 2) {
        const text = String(data.cell.raw ?? '');
        if (text === 'Received') data.cell.styles.textColor = [21, 128, 61];
        if (text === 'Issued') data.cell.styles.textColor = [185, 28, 28];
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  addPdfHeaderAndFooter(doc, 'Movement History Report', meta.dateRangeLabel, organizationName);

  const bytes = new Uint8Array(doc.output('arraybuffer'));
  const filename = `ink-stock-history-${today}.pdf`;

  return saveOrShareBinary(
    bytes,
    filename,
    'application/pdf',
    'Movement History Report',
    `Movement history report (${movements.length} records, ${meta.dateRangeLabel}).`,
  );
}
