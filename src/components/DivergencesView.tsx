import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileText,
  History,
  Lock,
  RotateCcw,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  BrandingSetting,
  CountStatus,
  EnrichedStockRow,
  PhysicalCount,
  StockItem,
  WarehouseMeta,
} from '../types/warehouse';
import { exportDailyCheckPdf } from '../utils/pdfReport';

interface DivergencesViewProps {
  counts: PhysicalCount[];
  stockItems: StockItem[];
  pendingCriticalRows: EnrichedStockRow[];
  branding: BrandingSetting;
  meta: WarehouseMeta;
  loggedUserName: string;
  onEditCount: (codigo: string) => void;
  onUpdateStatus: (
    count: PhysicalCount,
    nextStatus: CountStatus,
    cortadorNome: string
  ) => Promise<void>;
  onDeleteCount: (codigo: string) => Promise<void>;
  onCloseDayAndReset: (options: {
    cortadorNome: string;
    finalizePendingCuts: boolean;
    exportPdf: boolean;
  }) => Promise<string>;
  onGoToHistory: () => void;
}

type FilterMode = 'todos' | 'corte' | 'divergente' | 'conferido' | 'fechado';

export function DivergencesView({
  counts,
  stockItems,
  pendingCriticalRows,
  branding,
  meta,
  loggedUserName,
  onEditCount,
  onUpdateStatus,
  onDeleteCount,
  onCloseDayAndReset,
  onGoToHistory,
}: DivergencesViewProps) {
  const [filter, setFilter] = useState<FilterMode>('todos');
  const [closingCodigo, setClosingCodigo] = useState<string | null>(null);
  const cortadorNome = loggedUserName.trim() || 'Operador Armazém';
  const [closeNotice, setCloseNotice] = useState<{
    codigo: string;
    descricao: string;
    qtdCortar: number;
  } | null>(null);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);
  const [dayClosedBanner, setDayClosedBanner] = useState<{
    fileName: string;
    clearedCount: number;
    cutsCount: number;
    itensLancados: number;
    accuracyPct: number;
  } | null>(null);

  const [showResetModal, setShowResetModal] = useState(false);
  const [finalizePendingCuts, setFinalizePendingCuts] = useState(true);
  const [closingDay, setClosingDay] = useState(false);

  const stockMap = useMemo(() => {
    const map = new Map<string, StockItem>();
    stockItems.forEach((s) => map.set(s.codigo, s));
    return map;
  }, [stockItems]);

  const itensLancados = useMemo(
    () => stockItems.filter((s) => s.saida > 0).length || counts.length,
    [stockItems, counts.length]
  );

  const summary = useMemo(() => {
    const totalCortar = counts.reduce((acc, c) => acc + c.qtdCortar, 0);
    const itemsComCorte = counts.filter((c) => c.qtdCortar > 0).length;
    const cortesFechados = counts.filter(
      (c) => c.qtdCortar > 0 && c.status === 'fechado'
    ).length;
    const cortesPendentes = itemsComCorte - cortesFechados;
    const itemsDivergentes = counts.filter((c) => c.divergencia !== 0).length;
    const itemsOk = counts.filter((c) => c.divergencia === 0).length;
    const cutRatePct =
      itensLancados > 0 ? Math.min(100, (itemsComCorte / itensLancados) * 100) : 0;
    const accuracyPct =
      itensLancados > 0 ? Math.max(0, ((itensLancados - itemsComCorte) / itensLancados) * 100) : 0;
    return {
      totalCortar,
      itemsComCorte,
      cortesFechados,
      cortesPendentes,
      itemsDivergentes,
      itemsOk,
      cutRatePct,
      accuracyPct,
    };
  }, [counts, itensLancados]);

  const distinctConferentes = useMemo(
    () => Array.from(new Set(counts.map((c) => c.conferenteNome.trim()).filter(Boolean))),
    [counts]
  );

  const filtered = useMemo(() => {
    return counts
      .filter((c) => {
        if (filter === 'corte') return c.qtdCortar > 0;
        if (filter === 'divergente') return c.divergencia !== 0;
        if (filter === 'conferido') return c.status === 'conferido';
        if (filter === 'fechado') return c.status === 'fechado';
        return true;
      })
      .sort((a, b) => b.qtdCortar - a.qtdCortar);
  }, [counts, filter]);

  function handleExportPdfOnly() {
    const nowIso = new Date().toISOString();
    const fileName = exportDailyCheckPdf({
      branding,
      meta,
      counts,
      stockItems,
      pendingCriticalRows,
      cortadorNome,
      exportedAtIso: nowIso,
    });
    setPdfNotice(`PDF "${fileName}" gerado com ${counts.length} item(ns) conferido(s).`);
  }

  function exportCortesCsv() {
    const header =
      'Codigo;Descricao;Entrada;Saida;Disponivel;Pallets;Lastros;Caixas;Fisico_SKU;Divergencia;Qtd_Cortar;Corte_Realizado;Status;Motivo;Conferiu;Realizou_Corte;Data_Fechamento\n';
    const lines = filtered
      .map((c) => {
        const stock = stockMap.get(c.codigo);
        const corteRealizado =
          c.qtdCortar > 0
            ? c.status === 'fechado'
              ? 'Sim'
              : 'Nao (Pendente)'
            : 'Sem corte';
        return [
          c.codigo,
          `"${c.descricao.replace(/"/g, '""')}"`,
          stock ? stock.gradeCadastrada : '',
          stock ? stock.saida : c.saldoSistema,
          stock ? stock.saldoDisponivel : '',
          c.pallets,
          c.lastros,
          c.caixas,
          c.totalSkusFisico,
          c.qtdCortar > 0 ? -c.qtdCortar : 0,
          c.qtdCortar,
          corteRealizado,
          c.status,
          `"${(c.motivo || '').replace(/"/g, '""')}"`,
          `"${(c.conferenteNome || '').replace(/"/g, '""')}"`,
          `"${(c.cortadorNome || '').replace(/"/g, '""')}"`,
          c.fechadoAtIso || '',
        ].join(';');
      })
      .join('\n');

    const blob = new Blob(['\uFEFF' + header + lines], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'grade_conferida_e_cortes.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleConfirmResetDay() {
    setClosingDay(true);
    try {
      const totalToClear = counts.length;
      const totalCuts = summary.itemsComCorte;
      const totalLaunched = itensLancados;
      const accPct = summary.accuracyPct;
      const fileName = await onCloseDayAndReset({
        cortadorNome,
        finalizePendingCuts,
        exportPdf: true,
      });
      setShowResetModal(false);
      setCloseNotice(null);
      setPdfNotice(null);
      setDayClosedBanner({
        fileName,
        clearedCount: totalToClear,
        cutsCount: totalCuts,
        itensLancados: totalLaunched,
        accuracyPct: accPct,
      });
    } finally {
      setClosingDay(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Divergências, Cortes e Fechamento do Dia
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Feche cada SKU para faturamento, exporte a grade conferida em PDF ou encerre as
            críticas do dia zerando a conferência e mantendo apenas o Histórico de Cortes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={counts.length === 0 && pendingCriticalRows.length === 0}
            onClick={handleExportPdfOnly}
            className="min-h-[42px] inline-flex items-center justify-center gap-2 px-3.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs sm:text-sm font-semibold rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <FileText className="w-4 h-4 text-red-600 dark:text-red-400" />
            Exportar PDF do Dia
          </button>

          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={exportCortesCsv}
            className="min-h-[42px] inline-flex items-center justify-center gap-2 px-3.5 py-2 bg-slate-900 dark:bg-slate-800 text-white text-xs sm:text-sm font-semibold rounded-xl hover:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            CSV ({filtered.length})
          </button>

          <button
            type="button"
            disabled={counts.length === 0 && itensLancados === 0}
            onClick={() => setShowResetModal(true)}
            className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-bold rounded-xl disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            Encerrar Críticas
          </button>
        </div>
      </div>

      {/* Responsible for Cuts / Daily Closing (automatically bound to logged user) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
          <UserCheck className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>Responsável pelos Cortes e Encerramento (usuário logado):</span>
        </div>
        <strong className="font-semibold text-slate-900 dark:text-white px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800">
          {cortadorNome}
        </strong>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4">
          <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
            SKUs a Cortar
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono-num text-red-700 dark:text-red-400 mt-0.5">
            {summary.totalCortar}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4">
          <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
            Itens c/ Corte
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono-num text-amber-700 dark:text-amber-400 mt-0.5">
            {summary.itemsComCorte}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4">
          <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
            Cortes Realizados
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono-num text-emerald-700 dark:text-emerald-400 mt-0.5">
            {summary.cortesFechados}/{summary.itemsComCorte}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4">
          <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
            Conferidos OK
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono-num text-slate-900 dark:text-white mt-0.5">
            {summary.itemsOk}
          </div>
        </div>
      </div>

      {/* Day Closed + Reset Confirmation Banner */}
      {dayClosedBanner && (
        <div
          role="status"
          className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start sm:items-center gap-2.5 text-xs sm:text-sm text-emerald-900 dark:text-emerald-200">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              Críticas encerradas! Relatório <strong>{dayClosedBanner.fileName}</strong> exportado.
              Conferência Física e Grade do dia zeradas ({dayClosedBanner.clearedCount} contagem(ns)
              limpa(s)). Acuracidade registrada:{' '}
              <strong className="font-mono-num">
                {dayClosedBanner.accuracyPct.toFixed(1).replace('.', ',')}%
              </strong>{' '}
              ({dayClosedBanner.cutsCount} corte(s) em {dayClosedBanner.itensLancados} itens
              lançados) salva no Histórico de Cortes.
            </span>
          </div>
          <button
            type="button"
            onClick={onGoToHistory}
            className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <History className="w-3.5 h-3.5" />
            Ver Histórico e Acuracidade
          </button>
        </div>
      )}

      {/* PDF Export Notice */}
      {pdfNotice && !dayClosedBanner && (
        <div
          role="status"
          className="bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-2xl p-3.5 flex items-center gap-2.5 text-xs sm:text-sm text-blue-900 dark:text-blue-200"
        >
          <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <span>{pdfNotice}</span>
        </div>
      )}

      {/* Close for Invoicing Feedback */}
      {closeNotice && (
        <div
          role="status"
          className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start sm:items-center gap-2.5 text-xs sm:text-sm text-emerald-900 dark:text-emerald-200">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              <strong className="font-mono-num">{closeNotice.codigo}</strong> -{' '}
              {closeNotice.descricao} fechado para faturamento
              {closeNotice.qtdCortar > 0
                ? ` e atualizado no Histórico de Cortes (-${closeNotice.qtdCortar} SKUs).`
                : ' sem necessidade de corte.'}
            </span>
          </div>
          {closeNotice.qtdCortar > 0 && (
            <button
              type="button"
              onClick={onGoToHistory}
              className="min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              <History className="w-3.5 h-3.5" />
              Ver Histórico de Cortes
            </button>
          )}
        </div>
      )}

      {/* Segmented Filter */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 border border-transparent dark:border-slate-800 rounded-xl overflow-x-auto">
        {(
          [
            ['todos', `Todos (${counts.length})`],
            ['corte', `Com Corte (${summary.itemsComCorte})`],
            ['divergente', `Divergentes (${summary.itemsDivergentes})`],
            ['conferido', 'Conferidos'],
            ['fechado', 'Fechados'],
          ] as Array<[FilterMode, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              filter === key
                ? 'bg-white dark:bg-amber-500 text-slate-900 dark:text-slate-950 font-semibold shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center">
          <ClipboardCheck className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Nenhum apontamento registrado neste filtro
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Realize contagens na guia Conferência Física para visualizar divergências, realizar
            cortes e encerrar as críticas do dia.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const isLocked = item.status === 'fechado';
            const stock = stockMap.get(item.codigo);
            return (
              <div
                key={item.codigo}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white leading-snug">
                      <span className="font-mono-num text-amber-700 dark:text-amber-400">
                        {item.codigo}
                      </span>
                      <span className="text-slate-400 dark:text-slate-500 font-normal mx-1.5">
                        -
                      </span>
                      <span>{item.descricao}</span>
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      Conferiu:{' '}
                      <strong className="text-slate-800 dark:text-slate-200">
                        {item.conferenteNome}
                      </strong>
                    </span>
                    {item.cortadorNome && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          Realizou corte:{' '}
                          <strong className="text-slate-800 dark:text-slate-200">
                            {item.cortadorNome}
                          </strong>
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num">
                      {item.pallets}P / {item.lastros}L / {item.caixas}Cx
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm pt-1 text-slate-700 dark:text-slate-300">
                    {stock && (
                      <span>
                        Entrada:{' '}
                        <strong className="font-mono-num text-slate-900 dark:text-white">
                          {stock.gradeCadastrada}
                        </strong>
                      </span>
                    )}
                    <span>
                      Saída:{' '}
                      <strong className="font-mono-num text-slate-900 dark:text-white">
                        {item.saldoSistema}
                      </strong>
                    </span>
                    {stock && (
                      <span>
                        Disp.:{' '}
                        <strong className="font-mono-num text-slate-900 dark:text-white">
                          {stock.saldoDisponivel}
                        </strong>
                      </span>
                    )}
                    <span>
                      Físico:{' '}
                      <strong className="font-mono-num text-slate-900 dark:text-white">
                        {item.totalSkusFisico}
                      </strong>
                    </span>
                    {item.qtdCortar > 0 ? (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-red-700 dark:text-red-400">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        Cortar {item.qtdCortar} SKU(s) ·{' '}
                        {isLocked ? 'Corte Realizado' : 'Corte Pendente'}
                      </span>
                    ) : item.divergencia > 0 ? (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-400">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        Sobra +{item.divergencia} SKU(s)
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        Sem divergência
                      </span>
                    )}
                  </div>

                  {item.motivo && (
                    <p className="text-xs text-slate-600 dark:text-slate-400 pt-1">
                      Motivo: {item.motivo}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isLocked}
                    onClick={() => onEditCount(item.codigo)}
                    className="min-h-[40px] px-3.5 py-2 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-medium rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 transition-colors whitespace-nowrap"
                  >
                    Recontar
                  </button>

                  {!isLocked && (
                    <button
                      type="button"
                      disabled={closingCodigo === item.codigo}
                      onClick={async () => {
                        setClosingCodigo(item.codigo);
                        try {
                          await onUpdateStatus(item, 'fechado', cortadorNome);
                          setCloseNotice({
                            codigo: item.codigo,
                            descricao: item.descricao,
                            qtdCortar: item.qtdCortar,
                          });
                        } finally {
                          setClosingCodigo(null);
                        }
                      }}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-semibold rounded-xl hover:bg-slate-800 dark:hover:bg-amber-400 disabled:opacity-50 transition-colors whitespace-nowrap"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      {closingCodigo === item.codigo ? 'Fechando...' : 'Fechar p/ Faturamento'}
                    </button>
                  )}

                  {isLocked && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                      <Lock className="w-3.5 h-3.5" />
                      {item.qtdCortar > 0 ? 'Corte Realizado' : 'Fechado'}
                    </span>
                  )}

                  {!isLocked && (
                    <button
                      type="button"
                      onClick={() => onDeleteCount(item.codigo)}
                      aria-label={`Remover apontamento ${item.codigo}`}
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:border-red-200 dark:hover:border-red-800 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Confirmation Modal: Encerrar Críticas */}
      {showResetModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-encerrar-criticas-title"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 flex items-center justify-center shrink-0">
                  <RotateCcw className="w-5 h-5 text-red-600 dark:text-red-400" />
                </div>
                <div>
                  <h2
                    id="modal-encerrar-criticas-title"
                    className="text-base sm:text-lg font-bold text-slate-900 dark:text-white"
                  >
                    Tem certeza que deseja encerrar as críticas?
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Exporta o PDF da grade conferida do dia e zera a conferência física.
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={closingDay}
                onClick={() => setShowResetModal(false)}
                aria-label="Fechar janela"
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">
                  Itens lançados na grade (Saída &gt; 0):
                </span>
                <strong className="font-mono-num text-slate-900 dark:text-white">
                  {itensLancados}
                </strong>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">SKUs conferidos hoje:</span>
                <strong className="font-mono-num text-slate-900 dark:text-white">
                  {counts.length}
                </strong>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">
                  Itens com necessidade de corte:
                </span>
                <strong className="font-mono-num text-red-700 dark:text-red-400">
                  {summary.itemsComCorte} (-{summary.totalCortar} SKUs ·{' '}
                  {summary.cutRatePct.toFixed(1).replace('.', ',')}% de corte)
                </strong>
              </div>
              <div className="flex justify-between gap-2 border-t border-slate-200 dark:border-slate-800 pt-2">
                <span className="text-slate-600 dark:text-slate-300 font-medium">
                  Acuracidade de Grade prevista:
                </span>
                <strong className="font-mono-num text-emerald-700 dark:text-emerald-400">
                  {summary.accuracyPct.toFixed(1).replace('.', ',')}%
                </strong>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Conferente(s):</span>
                <strong className="text-slate-900 dark:text-white text-right">
                  {distinctConferentes.join(', ') || '—'}
                </strong>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">
                  Responsável pelo Corte / Fechamento:
                </span>
                <strong className="text-amber-700 dark:text-amber-400 text-right">
                  {cortadorNome}
                </strong>
              </div>
            </div>

            {summary.cortesPendentes > 0 && (
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-xs text-amber-900 dark:text-amber-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={finalizePendingCuts}
                  onChange={(e) => setFinalizePendingCuts(e.target.checked)}
                  className="mt-0.5 rounded border-amber-400 text-amber-600 focus:ring-amber-500"
                />
                <span>
                  Há <strong>{summary.cortesPendentes}</strong> item(ns) com corte ainda aberto(s).
                  Finalizar como corte realizado por <strong>{cortadorNome}</strong> e atualizar no
                  Histórico de Cortes antes de gerar o PDF.
                </span>
              </label>
            )}

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Ao confirmar: (1) o PDF da conferência e cortes do dia será baixado automaticamente,
              (2) os cortes e a Acuracidade de Grade ficarão salvos no{' '}
              <strong>Histórico de Cortes</strong>, e (3) a Conferência Física, Disponibilidade e
              críticas atuais serão totalmente zeradas até a próxima importação de grade.
            </p>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={closingDay}
                onClick={() => setShowResetModal(false)}
                className="min-h-[42px] px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs sm:text-sm font-medium rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={closingDay}
                onClick={handleConfirmResetDay}
                className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-bold rounded-xl disabled:opacity-50 transition-colors"
              >
                <FileText className="w-4 h-4" />
                {closingDay ? 'Exportando e Zerando...' : 'Confirmar, Exportar PDF e Zerar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
