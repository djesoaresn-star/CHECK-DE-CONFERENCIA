import type { CatalogItem, FiscalItem, StockItem } from '../types/warehouse';

export type DetectedCsvType = 'cadastro' | 'stock' | 'fiscal' | 'unknown';

export function normalizeCode(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleaned) return '';
  const stripped = cleaned.replace(/^0+(?=\d)/, '');
  return stripped.slice(0, 32);
}

function parsePtNumber(raw: string | undefined): number {
  if (!raw) return 0;
  const cleaned = raw.trim();
  if (!cleaned || /não cadastrado/i.test(cleaned)) return 0;
  const normalized = cleaned.replace(/\./g, '').replace(',', '.');
  const n = Number(normalized);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Parses values from 02.05.02 report formatted like "02/01", "1.517/00", or "12/02-" (negative).
 * Extracts closed SKU integer (left side of '/') and loose units (right side of '/').
 */
export function parseSlashSku(raw: string | undefined): {
  rawText: string;
  skuFechado: number;
  unidadeAvulsa: number;
} {
  const rawText = (raw ?? '').trim();
  if (!rawText) {
    return { rawText: '0/00', skuFechado: 0, unidadeAvulsa: 0 };
  }

  const isNegative = rawText.endsWith('-');
  const withoutSign = isNegative ? rawText.slice(0, -1).trim() : rawText;
  const parts = withoutSign.split('/');

  const leftStr = (parts[0] ?? '0').replace(/\./g, '').replace(/\s+/g, '');
  const rightStr = (parts[1] ?? '0').replace(/\./g, '').replace(/\s+/g, '');

  const leftVal = parseInt(leftStr, 10);
  const rightVal = parseInt(rightStr, 10);

  const safeLeft = Number.isFinite(leftVal) ? leftVal : 0;
  const safeRight = Number.isFinite(rightVal) ? rightVal : 0;

  return {
    rawText,
    skuFechado: isNegative ? -safeLeft : safeLeft,
    unidadeAvulsa: safeRight,
  };
}

export async function decodeCsvFile(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const utf8 = new TextDecoder('utf-8').decode(buffer);
  if (utf8.includes('\uFFFD')) {
    return new TextDecoder('windows-1252').decode(buffer);
  }
  return utf8;
}

function splitCsvLines(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, '');
  const lines = cleaned.split(/\r?\n/).filter((line) => line.trim().length > 0);
  return lines.map((line) => line.split(';').map((cell) => cell.trim()));
}

export function detectCsvType(text: string): DetectedCsvType {
  const rows = splitCsvLines(text);
  if (rows.length === 0) return 'unknown';
  const header = rows[0].map((h) => h.toLowerCase()).join('|');

  if (header.includes('fator pallet') || header.includes('fator sku') || header.includes('lastro')) {
    return 'cadastro';
  }
  if (header.includes('codigoproduto') && header.includes('saldodisponivel')) {
    return 'stock';
  }
  if (header.includes('armazem') && header.includes('disponivel') && header.includes('produto')) {
    return 'fiscal';
  }
  return 'unknown';
}

export function parseCadastroCsv(text: string): CatalogItem[] {
  const rows = splitCsvLines(text);
  if (rows.length < 2) return [];

  const header = rows[0].map((h) => h.toLowerCase());
  const idxCode = header.findIndex((h) => h.includes('código') || h.includes('codigo'));
  const idxDesc = header.findIndex((h) => h.includes('descri'));
  const idxSku = header.findIndex((h) => h.includes('fator sku'));
  const idxPallet = header.findIndex((h) => h.includes('fator pallet'));
  const idxLastro = header.findIndex((h) => h.includes('lastro'));

  const cIdx = idxCode >= 0 ? idxCode : 0;
  const dIdx = idxDesc >= 0 ? idxDesc : 1;
  const sIdx = idxSku >= 0 ? idxSku : 2;
  const pIdx = idxPallet >= 0 ? idxPallet : 3;
  const lIdx = idxLastro >= 0 ? idxLastro : 4;

  const map = new Map<string, CatalogItem>();

  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i];
    const codigo = normalizeCode(cols[cIdx] ?? '');
    const descricao = (cols[dIdx] ?? '').trim().slice(0, 200);
    if (!codigo || !descricao) continue;

    const fatorSku = Math.max(1, Math.round(parsePtNumber(cols[sIdx])));
    const fatorPallet = Math.max(0, Math.round(parsePtNumber(cols[pIdx])));
    const lastro = Math.max(0, Math.round(parsePtNumber(cols[lIdx])));

    map.set(codigo, {
      codigo,
      descricao,
      fatorSku,
      fatorPallet,
      lastro,
    });
  }

  return Array.from(map.values());
}

export function parseStockProductCsv(text: string): StockItem[] {
  const rows = splitCsvLines(text);
  if (rows.length < 2) return [];

  const header = rows[0].map((h) => h.toLowerCase());
  const idxCode = header.findIndex((h) => h.includes('codigoproduto'));
  const idxDesc = header.findIndex((h) => h.includes('descricaoproduto'));
  const idxUn = header.findIndex((h) => h.includes('unidademedida'));
  const idxGe = header.findIndex((h) => h.includes('gradeestoque'));
  const idxGc = header.findIndex((h) => h.includes('gradecadastrada'));
  const idxRes = header.findIndex((h) => h.includes('reserva'));
  const idxSaida = header.findIndex((h) => h.includes('saida'));
  const idxDisp = header.findIndex((h) => h.includes('saldodisponivel'));

  const cIdx = idxCode >= 0 ? idxCode : 0;
  const dIdx = idxDesc >= 0 ? idxDesc : 1;
  const uIdx = idxUn >= 0 ? idxUn : 2;
  const geIdx = idxGe >= 0 ? idxGe : 3;
  const gcIdx = idxGc >= 0 ? idxGc : 4;
  const rIdx = idxRes >= 0 ? idxRes : 5;
  const sIdx = idxSaida >= 0 ? idxSaida : 6;
  const dispIdx = idxDisp >= 0 ? idxDisp : 7;

  const map = new Map<string, StockItem>();

  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i];
    const codigo = normalizeCode(cols[cIdx] ?? '');
    const descricao = (cols[dIdx] ?? '').trim().slice(0, 200);
    if (!codigo || !descricao) continue;

    map.set(codigo, {
      codigo,
      descricao,
      unidadeMedida: (cols[uIdx] ?? 'Caixa').trim().slice(0, 32) || 'Caixa',
      gradeEstoque: parsePtNumber(cols[geIdx]),
      gradeCadastrada: parsePtNumber(cols[gcIdx]),
      reserva: parsePtNumber(cols[rIdx]),
      saida: parsePtNumber(cols[sIdx]),
      saldoDisponivel: parsePtNumber(cols[dispIdx]),
    });
  }

  return Array.from(map.values());
}

export function parseFiscal020502Csv(text: string): FiscalItem[] {
  const rows = splitCsvLines(text);
  if (rows.length < 2) return [];

  const header = rows[0].map((h) => h.toLowerCase());
  const idxProd = header.findIndex((h) => h === 'produto');
  const idxDesc = header.findIndex((h) => h === 'descricao');
  const idxUn = header.findIndex((h) => h === 'unidade');
  const idxSaldoAtual = header.findIndex((h) => h === 'saldo atual');
  const idxTransito = header.findIndex((h) => h === 'transito');
  const idxDisponivel = header.findIndex((h) => h === 'disponivel');

  // Column L is index 11 in 02.05.02 layout
  const pIdx = idxProd >= 0 ? idxProd : 3;
  const dIdx = idxDesc >= 0 ? idxDesc : 4;
  const uIdx = idxUn >= 0 ? idxUn : 5;
  const saIdx = idxSaldoAtual >= 0 ? idxSaldoAtual : 9;
  const tIdx = idxTransito >= 0 ? idxTransito : 10;
  const lIdx = idxDisponivel >= 0 ? idxDisponivel : 11;

  const map = new Map<string, FiscalItem>();

  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i];
    const codigo = normalizeCode(cols[pIdx] ?? '');
    const descricao = (cols[dIdx] ?? '').trim().slice(0, 200);
    if (!codigo || !descricao) continue;

    const dispParsed = parseSlashSku(cols[lIdx]);
    const transitoParsed = parseSlashSku(cols[tIdx]);
    const saldoAtualParsed = parseSlashSku(cols[saIdx]);

    map.set(codigo, {
      codigo,
      descricao,
      unidade: (cols[uIdx] ?? 'cx').trim().slice(0, 24) || 'cx',
      rawDisponivel: dispParsed.rawText,
      fiscalSkuFechado: dispParsed.skuFechado,
      fiscalUnidadeAvulsa: dispParsed.unidadeAvulsa,
      transitoSku: transitoParsed.skuFechado,
      saldoAtualSku: saldoAtualParsed.skuFechado,
    });
  }

  return Array.from(map.values());
}

export function calculatePhysicalSkus(
  pallets: number,
  lastros: number,
  caixas: number,
  catalog?: CatalogItem
): number {
  const safePallets = Math.max(0, pallets || 0);
  const safeLastros = Math.max(0, lastros || 0);
  const safeCaixas = Math.max(0, caixas || 0);

  const fatorPallet = catalog?.fatorPallet ?? 0;
  const lastro = catalog?.lastro ?? 0;

  return safePallets * fatorPallet + safeLastros * lastro + safeCaixas;
}
