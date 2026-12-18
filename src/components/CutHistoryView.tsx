import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  ClipboardCheck,
  Download,
  History,
  Search,
  Trash2,
  TrendingDown,
} from 'lucide-react';
import type { CutHistoryEntry } from '../types/warehouse';
import { formatDateTimePtBr } from '../utils/imageUtils';

interface CutHistoryViewProps {
  entries: CutHistoryEntry[];
  onDeleteEntry: (id: string) => Promise<void>;
  onGoToConferente: () => void;
}

type PeriodFilter = 'hoje' | '7dias' | '30dias' | 'todos';

function getTodayKeyLocal(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function CutHistoryView({
  entries,
  onDeleteEntry,
  onGoToConferente,
}: CutHistoryViewProps) {
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState<PeriodFilter>('todos');
  const [motivoFilter, setMotivoFilter] = useState<string>('todos');

  const todayKey = useMemo(() => getTodayKeyLocal(), []);

  const periodFiltered = useMemo(() => {
    const nowMs = Date.now();
    return entries.filter((e) => {
      if (period === 'hoje') {
        return e.dateKey === todayKey;
      }
      if (period === '7dias' || period === '30dias') {
        const days = period === '7dias' ? 7 : 30;
        const ts = new Date(e.recordedAtIso).getTime();
        if (Number.isNaN(ts)) return true;
        return nowMs - ts <= days * 24 * 60 * 60 * 1000;
      }
      return true;
    });
  }, [entries, period, todayKey]);

  const reasonBreakdown = useMemo(() => {
    const map = new Map<string, { label: string; occurrences: number; totalCut: number }>();
    periodFiltered.forEach((e) => {
      const key = e.motivo.trim() || 'Sem motivo registrado';
      const current = map.get(key) || { label: key, occurrences: 0, totalCut: 0 };
      current.occurrences += 1;
      current.totalCut += e.qtdCortar;
      map.set(key, current);
    });
    return Array.from(map.values()).sort((a, b) => b.totalCut - a.totalCut);
  }, [periodFiltered]);

  const recurringSkus = useMemo(() => {
    const map = new Map<
      string,
      {
        codigo: string;
        descricao: string;
        occurrences: number;
        totalCut: number;
        lastDateKey: string;
        lastMotivo: string;
      }
    >();

    periodFiltered.forEach((e) => {
      const cur = map.get(e.codigo);
      if (!cur) {
        map.set(e.codigo, {
          codigo: e.codigo,
          descricao: e.descricao,
          occurrences: 1,
          totalCut: e.qtdCortar,
          lastDateKey: e.dateKey,
          lastMotivo: e.motivo,
        });
      } else {
        cur.occurrences += 1;
        cur.totalCut += e.qtdCortar;
        if (e.dateKey >= cur.lastDateKey) {
          cur.lastDateKey = e.dateKey;
          if (e.motivo) cur.lastMotivo = e.motivo;
        }
      }
    });

    return Array.from(map.values()).sort(
      (a, b) => b.occurrences - a.occurrences || b.totalCut - a.totalCut
    );
  }, [periodFiltered]);

  const visibleEntries = useMemo(() => {
    const term = search.trim().toLowerCase();
    return periodFiltered
      .filter((e) => {
        if (motivoFilter !== 'todos') {
          const label = e.motivo.trim() || 'Sem motivo registrado';
          if (label !== motivoFilter) return false;
        }
        if (!term) return true;
        return (
          e.codigo.toLowerCase().includes(term) ||
          e.descricao.toLowerCase().includes(term) ||
          e.motivo.toLowerCase().includes(term) ||
          e.conferenteNome.toLowerCase().includes(term)
        );
      })
      .sort(
        (a, b) => new Date(b.recordedAtIso).getTime() - new Date(a.recordedAtIso).getTime()
      );
  }, [periodFiltered, search, motivoFilter]);

  const summary = useMemo(() => {
    const totalOccurrences = periodFiltered.length;
    const totalCutSkus = periodFiltered.reduce((acc, e) => acc + e.qtdCortar, 0);
    const uniqueSkus = recurringSkus.length;
    const topReason = reasonBreakdown[0];
    return {
      totalOccurrences,
      totalCutSkus,
      uniqueSkus,
      topReasonLabel: topReason ? topReason.label : '—',
      topReasonCount: topReason ? topReason.occurrences : 0,
    };
  }, [periodFiltered, recurringSkus, reasonBreakdown]);

  function exportHistoryCsv() {
    const header =
      'Data;DataHora_ISO;Codigo;Descricao;Saida_Exigida;Fisico_Contado;Qtd_Cortada;Fiscal_020502;Motivo;Conferente\n';
    const lines = visibleEntries
      .map((e) =>
        [
          e.dateKey,
          e.recordedAtIso,
          e.codigo,
          `"${e.descricao.replace(/"/g, '""')}"`,
          e.saidaExigida,
          e.totalSkusFisico,
          e.qtdCortar,
          e.fiscalSkuFechado >= 0 ? e.fiscalSkuFechado : '',
          `"${e.motivo.replace(/"/g, '""')}"`,
          `"${e.conferenteNome.replace(/"/g, '""')}"`,
        ].join(';')
      )
      .join('\n');

    const blob = new Blob(['\uFEFF' + header + lines], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `historico_cortes_${todayKey}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Histórico de Cortes e Oportunidades
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
            Relatório histórico de cortes necessários para identificar SKUs reincidentes, causas de
            ruptura e oportunidades de melhoria operacional.
          </p>
        </div>

        <button
          type="button"
          disabled={visibleEntries.length === 0}
          onClick={exportHistoryCsv}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-sm font-semibold rounded-xl hover:bg-slate-800 dark:hover:bg-amber-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          Exportar Histórico ({visibleEntries.length})
        </button>
      </div>

      {/* Period Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 border border-transparent dark:border-slate-800 rounded-xl overflow-x-auto">
          {(
            [
              ['hoje', 'Hoje'],
              ['7dias', 'Últimos 7 dias'],
              ['30dias', 'Últimos 30 dias'],
              ['todos', 'Todo o histórico'],
            ] as Array<[PeriodFilter, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setPeriod(key)}
              className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                period === key
                  ? 'bg-white dark:bg-amber-500 text-slate-900 dark:text-slate-950 font-semibold shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative flex-1 sm:max-w-xs">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar SKU, motivo ou conferente..."
            className="w-full min-h-[42px] pl-9 pr-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Ocorrências de Corte</div>
          <div className="text-2xl font-bold font-mono-num text-slate-900 dark:text-white mt-0.5">
            {summary.totalOccurrences}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total SKUs Cortados</div>
          <div className="text-2xl font-bold font-mono-num text-red-700 dark:text-red-400 mt-0.5">
            {summary.totalCutSkus}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">SKUs Distintos</div>
          <div className="text-2xl font-bold font-mono-num text-amber-700 dark:text-amber-400 mt-0.5">
            {summary.uniqueSkus}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Principal Motivo</div>
          <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-white mt-1 truncate">
            {summary.topReasonLabel}
          </div>
          {summary.topReasonCount > 0 && (
            <div className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
              {summary.topReasonCount} ocorrência(s)
            </div>
          )}
        </div>
      </div>

      {periodFiltered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-3">
          <History className="w-9 h-9 text-slate-400 mx-auto" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Nenhum corte registrado neste período
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            Sempre que o conferente registrar uma quantidade física menor que a saída exigida na
            grade, o corte ficará gravado aqui para análise de melhoria.
          </p>
          <button
            type="button"
            onClick={onGoToConferente}
            className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-sm font-semibold rounded-xl hover:bg-slate-800 dark:hover:bg-amber-400 transition-colors"
          >
            <ClipboardCheck className="w-4 h-4" />
            Ir para Conferência Física
          </button>
        </div>
      ) : (
        <>
          {/* Improvement Opportunities Panel */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Top Recurring SKUs */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <TrendingDown className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Oportunidades de Melhoria · SKUs Reincidentes
                  </h2>
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                  Top {Math.min(6, recurringSkus.length)}
                </span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {recurringSkus.slice(0, 6).map((item) => (
                  <div
                    key={item.codigo}
                    className="py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="text-slate-900 dark:text-white font-semibold truncate">
                        <span className="font-mono-num text-amber-700 dark:text-amber-400">
                          {item.codigo}
                        </span>
                        <span className="text-slate-400 dark:text-slate-500 font-normal mx-1">-</span>
                        <span>{item.descricao}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        Último motivo: {item.lastMotivo || 'Não informado'} · {item.lastDateKey}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-mono-num font-bold text-red-700 dark:text-red-400">
                        -{item.totalCut} SKUs
                      </div>
                      <div className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                        {item.occurrences}× corte(s)
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Breakdown by Motivo */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Causas Raiz · Cortes por Motivo
                  </h2>
                </div>
                {motivoFilter !== 'todos' && (
                  <button
                    type="button"
                    onClick={() => setMotivoFilter('todos')}
                    className="text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline"
                  >
                    Limpar filtro
                  </button>
                )}
              </div>

              <div className="space-y-2.5">
                {reasonBreakdown.map((reason) => {
                  const pct =
                    summary.totalCutSkus > 0
                      ? Math.round((reason.totalCut / summary.totalCutSkus) * 100)
                      : 0;
                  const isActive = motivoFilter === reason.label;
                  return (
                    <button
                      key={reason.label}
                      type="button"
                      onClick={() =>
                        setMotivoFilter(isActive ? 'todos' : reason.label)
                      }
                      className={`w-full text-left p-2.5 rounded-xl border transition-colors ${
                        isActive
                          ? 'bg-amber-50/70 dark:bg-amber-500/10 border-amber-300 dark:border-amber-500/40'
                          : 'bg-slate-50/70 dark:bg-slate-950 border-slate-100 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                        <span className="font-semibold text-slate-900 dark:text-white truncate">
                          {reason.label}
                        </span>
                        <span className="font-mono-num text-slate-600 dark:text-slate-300 shrink-0">
                          {reason.totalCut} SKUs ({pct}%) · {reason.occurrences}×
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-amber-500 rounded-full transition-all"
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Chronological Table / Cards */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>
                Exibindo <strong className="font-mono-num text-slate-900 dark:text-white">{visibleEntries.length}</strong> registro(s)
                {motivoFilter !== 'todos' ? ` · Motivo: "${motivoFilter}"` : ''}
              </span>
            </div>

            {/* Mobile Cards */}
            <div className="lg:hidden space-y-2.5">
              {visibleEntries.map((item) => (
                <div
                  key={item.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1 font-mono-num">
                      <Calendar className="w-3 h-3" />
                      {formatDateTimePtBr(item.recordedAtIso)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onDeleteEntry(item.id)}
                      aria-label={`Remover histórico ${item.codigo}`}
                      className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                    <span className="font-mono-num text-amber-700 dark:text-amber-400">
                      {item.codigo}
                    </span>
                    <span className="text-slate-400 dark:text-slate-500 font-normal mx-1.5">-</span>
                    <span>{item.descricao}</span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                    <div className="bg-slate-50 dark:bg-slate-950 rounded-lg py-1.5 px-2">
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Saída</div>
                      <div className="text-sm font-bold font-mono-num text-slate-900 dark:text-white">
                        {item.saidaExigida}
                      </div>
                    </div>
                    <div className="bg-slate-50 dark:bg-slate-950 rounded-lg py-1.5 px-2">
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Físico</div>
                      <div className="text-sm font-bold font-mono-num text-slate-900 dark:text-white">
                        {item.totalSkusFisico}
                      </div>
                    </div>
                    <div className="bg-red-50 dark:bg-red-950/40 rounded-lg py-1.5 px-2">
                      <div className="text-[10px] text-red-700 dark:text-red-300">Cortado</div>
                      <div className="text-sm font-bold font-mono-num text-red-700 dark:text-red-400">
                        -{item.qtdCortar}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400 pt-1">
                    <span>{item.motivo || 'Sem motivo informado'}</span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {item.conferenteNome}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden lg:block bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/60">
                      <th className="py-3 px-4">Data / Hora</th>
                      <th className="py-3 px-3">Código</th>
                      <th className="py-3 px-3">Produto</th>
                      <th className="py-3 px-3 text-right">Saída</th>
                      <th className="py-3 px-3 text-right">Físico</th>
                      <th className="py-3 px-3 text-right">Cortado</th>
                      <th className="py-3 px-3 text-right">Fiscal</th>
                      <th className="py-3 px-3">Motivo</th>
                      <th className="py-3 px-3">Conferente</th>
                      <th className="py-3 px-4 text-right">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                    {visibleEntries.map((item) => (
                      <tr
                        key={item.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 px-4 font-mono-num text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {formatDateTimePtBr(item.recordedAtIso)}
                        </td>
                        <td className="py-3 px-3 font-mono-num text-xs font-semibold text-slate-900 dark:text-white">
                          {item.codigo}
                        </td>
                        <td className="py-3 px-3 font-medium text-slate-900 dark:text-slate-100 max-w-[260px] truncate">
                          {item.descricao}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num text-slate-700 dark:text-slate-300">
                          {item.saidaExigida}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num text-slate-700 dark:text-slate-300">
                          {item.totalSkusFisico}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num font-bold text-red-700 dark:text-red-400">
                          -{item.qtdCortar}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num text-slate-600 dark:text-slate-400">
                          {item.fiscalSkuFechado >= 0 ? item.fiscalSkuFechado : '—'}
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-300 max-w-[180px] truncate">
                          {item.motivo || '—'}
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {item.conferenteNome}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => onDeleteEntry(item.id)}
                            aria-label={`Excluir registro ${item.codigo}`}
                            className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
