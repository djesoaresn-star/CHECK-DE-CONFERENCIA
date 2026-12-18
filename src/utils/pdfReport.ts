import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  BrandingSetting,
  EnrichedStockRow,
  PhysicalCount,
  StockItem,
  WarehouseMeta,
} from '../types/warehouse';
import { getLocalDateKey } from '../services/warehouseService';
import { formatDateTimePtBr } from './imageUtils';

export interface DailyPdfReportParams {
  branding: BrandingSetting;
  meta: WarehouseMeta;
  counts: PhysicalCount[];
  stockItems: StockItem[];
  pendingCriticalRows: EnrichedStockRow[];
  cortadorNome: string;
  exportedAtIso: string;
}

function resolveCutStatusLabel(count: PhysicalCount): string {
  if (count.qtdCortar > 0) {
    return count.status === 'fechado' ? 'Sim (Fechado)' : 'Não (Pendente)';
  }
  return count.status === 'fechado' ? 'Sem corte (Fechado)' : 'Não necessário';
}

export function exportDailyCheckPdf({
  branding,
  meta,
  counts,
  stockItems,
  pendingCriticalRows,
  cortadorNome,
  exportedAtIso,
}: DailyPdfReportParams): string {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;

  const stockMap = new Map<string, StockItem>();
  stockItems.forEach((s) => stockMap.set(s.codigo, s));

  const sortedCounts = [...counts].sort((a, b) => {
    if (b.qtdCortar !== a.qtdCortar) return b.qtdCortar - a.qtdCortar;
    return a.codigo.localeCompare(b.codigo, 'pt-BR', { numeric: true });
  });

  const distinctConferentes = Array.from(
    new Set(counts.map((c) => c.conferenteNome.trim()).filter(Boolean))
  );

  const itemsWithCut = counts.filter((c) => c.qtdCortar > 0);
  const cutsDoneCount = itemsWithCut.filter((c) => c.status === 'fechado').length;
  const totalCortarSkus = counts.reduce((acc, c) => acc + c.qtdCortar, 0);
  const itemsOkCount = counts.filter((c) => c.qtdCortar === 0).length;

  // Header band
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 26, 'F');
  doc.setFillColor(245, 158, 11);
  doc.rect(0, 25, pageWidth, 1.5, 'F');

  let titleStartX = marginX;
  if (branding.logoDataUrl && branding.logoDataUrl.startsWith('data:image/')) {
    try {
      const format = branding.logoDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(branding.logoDataUrl, format, marginX, 4, 17, 17);
      titleStartX = marginX + 21;
    } catch {
      // Ignore invalid logo format cleanly
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('Grade Conferida do Dia - Fechamento e Cortes', titleStartX, 11.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `${branding.companyName || 'Armazém Ambev'} · ${branding.unitCode || 'CDD PRINCIPAL'}`,
    titleStartX,
    17.5
  );
  doc.text(
    `Base importada: ${meta.stockFileName || 'Grade atual'} (${formatDateTimePtBr(meta.stockUpdatedAt)})`,
    titleStartX,
    22
  );

  // Right side header date + responsible
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(`Emissão: ${formatDateTimePtBr(exportedAtIso)}`, pageWidth - marginX, 11, {
    align: 'right',
  });
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(253, 224, 71);
  doc.text(
    `Resp. Corte / Fechamento: ${cortadorNome || 'Operador'}`,
    pageWidth - marginX,
    16.5,
    { align: 'right' }
  );
  doc.setTextColor(203, 213, 225);
  const confText =
    distinctConferentes.length > 0 ? distinctConferentes.join(', ') : 'Sem conferência';
  doc.text(`Conferente(s): ${confText.slice(0, 65)}`, pageWidth - marginX, 22, {
    align: 'right',
  });

  // Summary strip
  const summaryY = 30.5;
  const cardGap = 3;
  const cardWidth = (pageWidth - marginX * 2 - cardGap * 4) / 5;
  const summaryCards = [
    { label: 'SKUs Conferidos', value: String(counts.length), color: [15, 23, 42] as const },
    {
      label: 'SKUs c/ Necessidade de Corte',
      value: String(itemsWithCut.length),
      color: [185, 28, 28] as const,
    },
    {
      label: 'Cortes Realizados (Fechados)',
      value: `${cutsDoneCount} / ${itemsWithCut.length}`,
      color: [4, 120, 87] as const,
    },
    {
      label: 'Total SKUs Cortados',
      value: String(totalCortarSkus),
      color: [180, 83, 9] as const,
    },
    {
      label: pendingCriticalRows.length > 0 ? 'Críticos Não Conferidos' : 'Conferidos Sem Corte',
      value:
        pendingCriticalRows.length > 0
          ? String(pendingCriticalRows.length)
          : String(itemsOkCount),
      color: pendingCriticalRows.length > 0 ? ([180, 83, 9] as const) : ([4, 120, 87] as const),
    },
  ];

  summaryCards.forEach((card, idx) => {
    const x = marginX + idx * (cardWidth + cardGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, summaryY, cardWidth, 14, 2, 2, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(card.label, x + 2.5, summaryY + 4.8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(card.color[0], card.color[1], card.color[2]);
    doc.text(card.value, x + 2.5, summaryY + 11.2);
  });

  // Table rows: all checked SKUs + any remaining uncounted critical SKUs
  const tableBody: string[][] = sortedCounts.map((c) => {
    const stock = stockMap.get(c.codigo);
    const entrada = stock ? String(stock.gradeCadastrada) : '—';
    const saida = String(stock ? stock.saida : c.saldoSistema);
    const disponivel = stock ? String(stock.saldoDisponivel) : '—';
    const fisicoStr = String(c.totalSkusFisico);
    const corteStr = c.qtdCortar > 0 ? `-${c.qtdCortar}` : '0';
    const corteRealizado = resolveCutStatusLabel(c);
    const realizouCorte =
      c.cortadorNome || (c.status === 'fechado' ? cortadorNome : c.qtdCortar > 0 ? 'Pendente' : '—');
    const motivoStr = c.motivo?.trim() || '—';

    return [
      `${c.codigo} - ${c.descricao}`,
      entrada,
      saida,
      disponivel,
      fisicoStr,
      corteStr,
      corteRealizado,
      c.conferenteNome || '—',
      realizouCorte,
      motivoStr,
    ];
  });

  pendingCriticalRows.forEach((row) => {
    tableBody.push([
      `${row.codigo} - ${row.descricao}`,
      String(row.gradeCadastrada),
      String(row.saida),
      String(row.saldoDisponivel),
      'Não conferido',
      '—',
      'Não conferido',
      '—',
      '—',
      'Pendente de contagem física',
    ]);
  });

  autoTable(doc, {
    startY: summaryY + 18,
    margin: { left: marginX, right: marginX, bottom: 14 },
    head: [
      [
        'Código - Produto',
        'Entrada',
        'Saída',
        'Disp.',
        'Físico (SKU)',
        'Corte',
        'Corte Realizado?',
        'Conferiu',
        'Realizou Corte',
        'Motivo / Obs.',
      ],
    ],
    body: tableBody,
    theme: 'grid',
    styles: {
      fontSize: 7.4,
      cellPadding: 2,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      overflow: 'linebreak',
      valign: 'middle',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
      halign: 'left',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 68 },
      1: { halign: 'right', cellWidth: 15 },
      2: { halign: 'right', cellWidth: 15 },
      3: { halign: 'right', cellWidth: 15 },
      4: { halign: 'right', cellWidth: 20, fontStyle: 'bold' },
      5: { halign: 'right', cellWidth: 16, fontStyle: 'bold' },
      6: { halign: 'center', cellWidth: 28, fontStyle: 'bold' },
      7: { cellWidth: 27 },
      8: { cellWidth: 27 },
      9: { cellWidth: 42 },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && Array.isArray(data.row.raw)) {
        const corteVal = String(data.row.raw[5] ?? '');
        const statusVal = String(data.row.raw[6] ?? '');
        if (data.column.index === 5 && corteVal.startsWith('-')) {
          data.cell.styles.textColor = [185, 28, 28];
        }
        if (data.column.index === 6) {
          if (statusVal === 'Sim (Fechado)') {
            data.cell.styles.textColor = [4, 120, 87];
            data.cell.styles.fillColor = [236, 253, 245];
          } else if (statusVal === 'Não (Pendente)') {
            data.cell.styles.textColor = [185, 28, 28];
            data.cell.styles.fillColor = [254, 242, 242];
          } else if (statusVal === 'Não conferido') {
            data.cell.styles.textColor = [180, 83, 9];
            data.cell.styles.fillColor = [255, 251, 235];
          } else if (statusVal === 'Sem corte (Fechado)') {
            data.cell.styles.textColor = [15, 23, 42];
          }
        }
      }
    },
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `GradeCheck Armazém · Relatório de Conferência e Cortes (${formatDateTimePtBr(exportedAtIso)})`,
        marginX,
        pageHeight - 6
      );
      doc.text(
        `Página ${data.pageNumber} de ${pageCount}`,
        pageWidth - marginX,
        pageHeight - 6,
        { align: 'right' }
      );
    },
  });

  const dateKey = getLocalDateKey(exportedAtIso);
  const fileName = `grade_conferida_${dateKey}.pdf`;
  doc.save(fileName);
  return fileName;
}
