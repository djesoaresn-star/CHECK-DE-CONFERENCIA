import { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Cloud,
  Download,
  FileSpreadsheet,
  HardDrive,
  RefreshCw,
  Upload,
} from 'lucide-react';
import type {
  CatalogItem,
  FiscalItem,
  LocalBackupBundle,
  StockItem,
  WarehouseMeta,
} from '../types/warehouse';
import {
  decodeCsvFile,
  detectCsvType,
  parseCadastroCsv,
  parseFiscal020502Csv,
  parseStockProductCsv,
} from '../utils/csvParsers';
import { formatDateTimePtBr } from '../utils/imageUtils';

interface UploadReportsViewProps {
  meta: WarehouseMeta;
  catalogCount: number;
  stockCount: number;
  fiscalCount: number;
  isSaving: boolean;
  isFirebaseConnected: boolean;
  isOnline: boolean;
  hasPendingSync: boolean;
  onUploadCatalog: (items: CatalogItem[], fileName: string) => Promise<void>;
  onUploadStock: (items: StockItem[], fileName: string) => Promise<void>;
  onUploadFiscal: (items: FiscalItem[], fileName: string) => Promise<void>;
  onLoadSampleBundle: () => Promise<void>;
  onExportBackup: () => void;
  onImportBackup: (bundle: LocalBackupBundle) => Promise<void>;
}

interface UploadFeedback {
  type: 'success' | 'error';
  message: string;
}

export function UploadReportsView({
  meta,
  catalogCount,
  stockCount,
  fiscalCount,
  isSaving,
  isFirebaseConnected,
  isOnline,
  hasPendingSync,
  onUploadCatalog,
  onUploadStock,
  onUploadFiscal,
  onLoadSampleBundle,
  onExportBackup,
  onImportBackup,
}: UploadReportsViewProps) {
  const [feedback, setFeedback] = useState<UploadFeedback | null>(null);
  const [processingTarget, setProcessingTarget] = useState<string | null>(null);

  const smartInputRef = useRef<HTMLInputElement>(null);
  const stockInputRef = useRef<HTMLInputElement>(null);
  const cadastroInputRef = useRef<HTMLInputElement>(null);
  const fiscalInputRef = useRef<HTMLInputElement>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);

  async function processFile(file: File, expectedType?: 'stock' | 'cadastro' | 'fiscal') {
    setFeedback(null);
    setProcessingTarget(expectedType || 'smart');
    try {
      const text = await decodeCsvFile(file);
      const detected = detectCsvType(text);
      const targetType = expectedType || (detected !== 'unknown' ? detected : undefined);

      if (!targetType) {
        setFeedback({
          type: 'error',
          message: `Não foi possível identificar o layout de "${file.name}". Use o botão específico do relatório.`,
        });
        return;
      }

      if (targetType === 'stock') {
        const items = parseStockProductCsv(text);
        if (items.length === 0) {
          throw new Error('Nenhuma linha válida encontrada para STOCK_PRODUCT.');
        }
        await onUploadStock(items, file.name);
        setFeedback({
          type: 'success',
          message: `Grade STOCK_PRODUCT atualizada: ${items.length} produtos sincronizados de "${file.name}".`,
        });
      } else if (targetType === 'cadastro') {
        const items = parseCadastroCsv(text);
        if (items.length === 0) {
          throw new Error('Nenhuma linha válida encontrada para Cadastro de Produtos.');
        }
        await onUploadCatalog(items, file.name);
        setFeedback({
          type: 'success',
          message: `Cadastro de Fatores atualizado: ${items.length} SKUs sincronizados de "${file.name}".`,
        });
      } else if (targetType === 'fiscal') {
        const items = parseFiscal020502Csv(text);
        if (items.length === 0) {
          throw new Error('Nenhuma linha válida encontrada para 02.05.02.');
        }
        await onUploadFiscal(items, file.name);
        setFeedback({
          type: 'success',
          message: `Relatório Fiscal 02.05.02 atualizado: ${items.length} itens sincronizados de "${file.name}".`,
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Falha ao importar arquivo CSV.',
      });
    } finally {
      setProcessingTarget(null);
    }
  }

  async function handleMultiFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    for (let i = 0; i < files.length; i++) {
      await processFile(files[i]);
    }
  }

  async function handleRestoreBackupFile(file: File) {
    setFeedback(null);
    setProcessingTarget('backup');
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as Partial<LocalBackupBundle>;
      if (
        !parsed ||
        parsed.version !== 1 ||
        !Array.isArray(parsed.stockItems) ||
        !Array.isArray(parsed.catalogItems) ||
        !Array.isArray(parsed.fiscalItems)
      ) {
        throw new Error('Arquivo de backup inválido ou incompatível com o GradeCheck.');
      }
      await onImportBackup(parsed as LocalBackupBundle);
      setFeedback({
        type: 'success',
        message: `Backup restaurado com sucesso (${parsed.stockItems.length} itens da grade, ${parsed.catalogItems.length} cadastros e ${(parsed.cutHistory || []).length} registros de corte).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Falha ao restaurar arquivo de backup JSON.',
      });
    } finally {
      setProcessingTarget(null);
    }
  }

  const latestTimestamps = [
    meta.stockUpdatedAt,
    meta.cadastroUpdatedAt,
    meta.fiscalUpdatedAt,
  ].filter(Boolean) as string[];
  const mostRecentIso =
    latestTimestamps.length > 0
      ? [...latestTimestamps].sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0]
      : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Atualizar Relatórios CSV
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
            Importe os arquivos da grade (STOCK_PRODUCT), fatores de pallet/lastro e saldo fiscal
            02.05.02. As atualizações sincronizam em tempo real com todos os aparelhos.
          </p>
        </div>

        <button
          type="button"
          disabled={isSaving || processingTarget !== null}
          onClick={async () => {
            setFeedback(null);
            setProcessingTarget('sample');
            try {
              await onLoadSampleBundle();
              setFeedback({
                type: 'success',
                message: 'Os 3 arquivos padrão Ambev foram carregados e sincronizados com sucesso.',
              });
            } catch (err) {
              setFeedback({
                type: 'error',
                message: err instanceof Error ? err.message : 'Erro ao carregar arquivos base.',
              });
            } finally {
              setProcessingTarget(null);
            }
          }}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-sm font-semibold rounded-xl hover:bg-slate-800 dark:hover:bg-amber-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${processingTarget === 'sample' ? 'animate-spin' : ''}`} />
          Carregar Arquivos Base Ambev
        </button>
      </div>

      {/* Last Update Timestamp Summary Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Última atualização geral dos relatórios
            </div>
            <div className="text-sm sm:text-base font-bold font-mono-num text-slate-900 dark:text-white mt-0.5">
              {formatDateTimePtBr(mostRecentIso)}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-4 text-xs border-t md:border-t-0 pt-3 md:pt-0 border-slate-100 dark:border-slate-800">
          <div>
            <span className="text-slate-500 dark:text-slate-400 block">STOCK_PRODUCT</span>
            <span className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">
              {formatDateTimePtBr(meta.stockUpdatedAt)}
            </span>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400 block">Cadastro Fatores</span>
            <span className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">
              {formatDateTimePtBr(meta.cadastroUpdatedAt)}
            </span>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400 block">Fiscal 02.05.02</span>
            <span className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">
              {formatDateTimePtBr(meta.fiscalUpdatedAt)}
            </span>
          </div>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`flex items-start gap-3 p-4 rounded-xl border text-sm ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
              : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-900 dark:text-red-200'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Smart Multi-File Dropzone */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          handleMultiFiles(e.dataTransfer.files);
        }}
        className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-6 sm:p-8 text-center hover:border-amber-500 dark:hover:border-amber-400 transition-colors"
      >
        <input
          ref={smartInputRef}
          type="file"
          accept=".csv,text/csv"
          multiple
          className="hidden"
          onChange={(e) => {
            handleMultiFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <div className="mx-auto w-11 h-11 rounded-full bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 flex items-center justify-center mb-3">
          <Upload className="w-5 h-5" />
        </div>
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          Envio Rápido Automático
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-lg mx-auto">
          Selecione ou arraste um ou mais CSVs (STOCK_PRODUCT, Cadastro ou 02.05.02). O sistema
          identifica automaticamente o formato e envia em 1 gravação otimizada.
        </p>
        <button
          type="button"
          disabled={isSaving || processingTarget !== null}
          onClick={() => smartInputRef.current?.click()}
          className="mt-4 min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold rounded-xl disabled:opacity-50 transition-colors"
        >
          <Upload className="w-4 h-4" />
          Selecionar Arquivos CSV
        </button>
      </div>

      {/* Individual Report Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* 1. STOCK_PRODUCT */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Relatório 01 · Grade
              </span>
              <FileSpreadsheet className="w-4 h-4 text-slate-400 dark:text-slate-500" />
            </div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              STOCK_PRODUCT
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              Analisa a Coluna H (Saldo Disponível) e Coluna G (Saídas) para evitar faturamento sem
              estoque físico.
            </p>
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Itens carregados</span>
                <span className="font-mono-num font-semibold text-slate-900 dark:text-white">
                  {stockCount}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400 shrink-0">Arquivo</span>
                <span className="text-slate-700 dark:text-slate-300 truncate max-w-[160px]">
                  {meta.stockFileName || 'Não enviado'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400 shrink-0">Atualizado em</span>
                <span className="font-mono-num font-medium text-amber-700 dark:text-amber-400 text-right">
                  {formatDateTimePtBr(meta.stockUpdatedAt)}
                </span>
              </div>
            </div>
          </div>

          <input
            ref={stockInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) processFile(f, 'stock');
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={isSaving || processingTarget !== null}
            onClick={() => stockInputRef.current?.click()}
            className="mt-4 w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm font-medium rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors"
          >
            <Upload className="w-4 h-4" />
            Atualizar STOCK_PRODUCT
          </button>
        </div>

        {/* 2. CADASTRO */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Relatório 02 · Fatores
              </span>
              <FileSpreadsheet className="w-4 h-4 text-slate-400 dark:text-slate-500" />
            </div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Cadastro Pallet & Lastro
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              Fornece Fator SKU, Fator Pallet e Lastro para converter automaticamente a contagem do
              conferente em SKUs.
            </p>
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Produtos cadastrados</span>
                <span className="font-mono-num font-semibold text-slate-900 dark:text-white">
                  {catalogCount}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400 shrink-0">Arquivo</span>
                <span className="text-slate-700 dark:text-slate-300 truncate max-w-[160px]">
                  {meta.cadastroFileName || 'Não enviado'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400 shrink-0">Atualizado em</span>
                <span className="font-mono-num font-medium text-amber-700 dark:text-amber-400 text-right">
                  {formatDateTimePtBr(meta.cadastroUpdatedAt)}
                </span>
              </div>
            </div>
          </div>

          <input
            ref={cadastroInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) processFile(f, 'cadastro');
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={isSaving || processingTarget !== null}
            onClick={() => cadastroInputRef.current?.click()}
            className="mt-4 w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm font-medium rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors"
          >
            <Upload className="w-4 h-4" />
            Atualizar Cadastro
          </button>
        </div>

        {/* 3. 02.05.02 */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Relatório 03 · Fiscal
              </span>
              <FileSpreadsheet className="w-4 h-4 text-slate-400 dark:text-slate-500" />
            </div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Posição Fiscal 02.05.02
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              Extrai o SKU fechado da Coluna L (ex.: 02/01 → 2) para conciliar o saldo fiscal contra
              a grade lançada.
            </p>
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Itens fiscais</span>
                <span className="font-mono-num font-semibold text-slate-900 dark:text-white">
                  {fiscalCount}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400 shrink-0">Arquivo</span>
                <span className="text-slate-700 dark:text-slate-300 truncate max-w-[160px]">
                  {meta.fiscalFileName || 'Não enviado'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400 shrink-0">Atualizado em</span>
                <span className="font-mono-num font-medium text-amber-700 dark:text-amber-400 text-right">
                  {formatDateTimePtBr(meta.fiscalUpdatedAt)}
                </span>
              </div>
            </div>
          </div>

          <input
            ref={fiscalInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) processFile(f, 'fiscal');
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={isSaving || processingTarget !== null}
            onClick={() => fiscalInputRef.current?.click()}
            className="mt-4 w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm font-medium rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors"
          >
            <Upload className="w-4 h-4" />
            Atualizar 02.05.02
          </button>
        </div>
      </div>

      {/* Hybrid Sync & Zero Data Loss Backup Section */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
            {isFirebaseConnected ? <Cloud className="w-5 h-5" /> : <HardDrive className="w-5 h-5" />}
          </div>
          <div className="space-y-1 min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              Sincronização Mista (Firebase + Cache Local + Backup JSON)
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
              {isFirebaseConnected
                ? isOnline
                  ? hasPendingSync
                    ? 'Enviando alterações para a nuvem Firebase e mantendo cópia local em IndexedDB e navegador.'
                    : 'Conectado em tempo real via Firebase com cache local offline ativo. Qualquer alteração feita aqui aparece imediatamente nos outros aparelhos.'
                  : 'Aparelho sem internet no momento. Suas contagens e alterações ficam salvas localmente e serão enviadas ao Firebase assim que a rede retornar.'
                : 'Modo local ativo: seus relatórios, contagens e histórico ficam salvos no armazenamento local deste aparelho. Faça login com Google para sincronizar entre aparelhos ou exporte o backup abaixo.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={backupInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleRestoreBackupFile(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={isSaving || processingTarget !== null}
            onClick={onExportBackup}
            className="min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Exportar Backup (.json)
          </button>
          <button
            type="button"
            disabled={isSaving || processingTarget !== null}
            onClick={() => backupInputRef.current?.click()}
            className="min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            Restaurar Backup (.json)
          </button>
        </div>
      </div>
    </div>
  );
}
