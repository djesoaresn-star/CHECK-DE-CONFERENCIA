import type { CatalogItem, FiscalItem, StockItem } from '../types/warehouse';
import {
  parseCadastroCsv,
  parseFiscal020502Csv,
  parseStockProductCsv,
} from './csvParsers';

const BASE_URL = import.meta.env.BASE_URL || './';

export const SAMPLE_FILES = {
  cadastro: {
    url: `${BASE_URL}assets/aistudio/CADASTRO_DE_PRODUTOS_E_INVERS_ES_29c8853f.csv`,
    name: 'CADASTRO_DE_PRODUTOS_E_INVERS_ES.csv',
  },
  stock: {
    url: `${BASE_URL}assets/aistudio/STOCK_PRODUCT-20261218-23481036580-20261218-074953274_a738cfca.csv`,
    name: 'STOCK_PRODUCT-20261218.csv',
  },
  fiscal: {
    url: `${BASE_URL}assets/aistudio/02.05.02_PW03064R_G10002_07465780_feb392f6.csv`,
    name: '02.05.02_PW03064R_G10002.csv',
  },
};

async function fetchCsvText(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Falha ao carregar arquivo modelo: ${url}`);
  }
  const buffer = await res.arrayBuffer();
  const utf8 = new TextDecoder('utf-8').decode(buffer);
  if (utf8.includes('\uFFFD')) {
    return new TextDecoder('windows-1252').decode(buffer);
  }
  return utf8;
}

export async function loadBundledSampleData(): Promise<{
  catalog: CatalogItem[];
  stock: StockItem[];
  fiscal: FiscalItem[];
}> {
  const [cadastroText, stockText, fiscalText] = await Promise.all([
    fetchCsvText(SAMPLE_FILES.cadastro.url),
    fetchCsvText(SAMPLE_FILES.stock.url),
    fetchCsvText(SAMPLE_FILES.fiscal.url),
  ]);

  return {
    catalog: parseCadastroCsv(cadastroText),
    stock: parseStockProductCsv(stockText),
    fiscal: parseFiscal020502Csv(fiscalText),
  };
}
