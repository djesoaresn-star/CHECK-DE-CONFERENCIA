import type React from 'react';
import { useMemo, useState } from 'react';
import {
  Award,
  Calculator,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Download,
  History,
  Layers,
  MessageSquareWarning,
  Percent,
  Search,
  Trash2,
} from 'lucide-react';
import type { CutHistoryEntry, DailyClosingRecord } from '../types/warehouse';
import { formatDateTimePtBr } from '../utils/imageUtils';

export interface LiveGradeSummary {
  dateKey: string;
  itensLancados: number;
  itensConferidos: number;
  itensCortados: number;
  skusCortados: number;
  stockFileName?: string;
}

interface CutHistoryViewProps {
  entries: CutHistoryEntry[];
  closingHistory: DailyClosingRecord[];
  liveGradeSummary?: LiveGradeSummary | null;
  onDeleteEntry: (id: string) => Promise<void>;
  onDeleteClosingRecord?: (id: string) => Promise<void>;
  onGoToConferente: () => void;
}

type CalendarViewMode = 'mensal' | 'anual' | 'geral';

const MONTH_SHORT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

const MONTH_FULL = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const WEEKDAYS_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function parseDateParts(
  dateKey?: string,
  iso?: string
): {
  year: number;
  monthIndex: number;
  day: number;
  dateKey: string;
} {
  const key = dateKey || (iso ? iso.slice(0, 10) : '');
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (match) {
    return {
      year: Number(match[1]),
      monthIndex: Math.max(0, Math.min(11, Number(match[2]) - 1)),
      day: Number(match[3]),
      dateKey: key,
    };
  }
  const d = iso ? new Date(iso) : new Date();
  const y = d.getFullYear();
  const m = d.getMonth();
  const day = d.getDate();
  return {
    year: y,
    monthIndex: m,
    day,
    dateKey: `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
  };
}

function calcAccuracyMetrics(itensLancados: number, itensCortados: number) {
  const hasData = itensLancados > 0;
  const cutRatePct = hasData ? Math.min(100, (itensCortados / itensLancados) * 100) : 0;
  const accuracyPct = hasData
    ? Math.max(0, ((itensLancados - itensCortados) / itensLancados) * 100)
    : 0;
  return { hasData, cutRatePct, accuracyPct };
}

function formatPct(val: number, decimals = 1): string {
  return `${val.toFixed(decimals).replace('.', ',')}%`;
}

function formatDayShort(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  return `${parts[2]}/${parts[1]}`;
}

export function CutHistoryView({
  entries,
  closingHistory,
  liveGradeSummary = null,
  onDeleteEntry,
  onDeleteClosingRecord,
  onGoToConferente,
}: CutHistoryViewProps) {
  const now = useMemo(() => new Date(), []);
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();

  const [viewMode, setViewMode] = useState<CalendarViewMode>('mensal');
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [selectedMonth, setSelectedMonth] = useState<number>(currentMonth);
  const [selectedDayKeys, setSelectedDayKeys] = useState<string[]>([]);
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [search, setSearch] = useState('');
  const [motivoFilter, setMotivoFilter] = useState<string>('todos');

  const parsedEntries = useMemo(
    () =>
      entries.map((entry) => ({
        entry,
        ...parseDateParts(entry.dateKey, entry.recordedAtIso),
      })),
    [entries]
  );

  const parsedClosings = useMemo(
    () =>
      closingHistory.map((record) => ({
        record,
        ...parseDateParts(record.dateKey, record.closedAtIso),
      })),
    [closingHistory]
  );

  const parsedLiveGrade = useMemo(() => {
    if (!liveGradeSummary || liveGradeSummary.itensLancados <= 0) return null;
    return {
      ...liveGradeSummary,
      ...parseDateParts(liveGradeSummary.dateKey),
    };
  }, [liveGradeSummary]);

  // Overall Accumulated Cut % & Grade Accuracy across ALL closed cycles + active open grade
  const accumulatedMetrics = useMemo(() => {
    const closedLancados = closingHistory.reduce((acc, r) => acc + r.itensLancados, 0);
    const closedCortados = closingHistory.reduce((acc, r) => acc + r.itensCortados, 0);
    const closedSkusCortados = closingHistory.reduce((acc, r) => acc + r.skusCortados, 0);

    const liveLancados = parsedLiveGrade?.itensLancados ?? 0;
    const liveCortados = parsedLiveGrade?.itensCortados ?? 0;
    const liveSkusCortados = parsedLiveGrade?.skusCortados ?? 0;

    const totalLancados = closedLancados + liveLancados;
    const totalCortados = closedCortados + liveCortados;
    const totalSkusCortados = closedSkusCortados + liveSkusCortados;
    const metrics = calcAccuracyMetrics(totalLancados, totalCortados);

    return {
      closingsCount: closingHistory.length,
      closedLancados,
      closedCortados,
      hasLive: Boolean(parsedLiveGrade),
      liveLancados,
      liveCortados,
      totalLancados,
      totalCortados,
      totalSkusCortados,
      ...metrics,
    };
  }, [closingHistory, parsedLiveGrade]);

  // Available years strictly from real records + live grade + current year
  const availableYears = useMemo(() => {
    const years = new Set<number>([currentYear]);
    parsedEntries.forEach((p) => years.add(p.year));
    parsedClosings.forEach((c) => years.add(c.year));
    if (parsedLiveGrade) years.add(parsedLiveGrade.year);
    return Array.from(years).sort((a, b) => b - a);
  }, [parsedEntries, parsedClosings, parsedLiveGrade, currentYear]);

  // Year-scoped entries, closings & live grade
  const yearEntries = useMemo(
    () => parsedEntries.filter((p) => p.year === selectedYear),
    [parsedEntries, selectedYear]
  );

  const yearClosings = useMemo(
    () => parsedClosings.filter((c) => c.year === selectedYear),
    [parsedClosings, selectedYear]
  );

  const yearLiveGrade = useMemo(
    () => (parsedLiveGrade && parsedLiveGrade.year === selectedYear ? parsedLiveGrade : null),
    [parsedLiveGrade, selectedYear]
  );

  // Month breakdown for selectedYear (Jan..Dez) combining cuts, closings & open grade
  const monthlyStats = useMemo(() => {
    const months = MONTH_FULL.map((name, idx) => ({
      monthIndex: idx,
      shortName: MONTH_SHORT[idx],
      fullName: name,
      occurrences: 0,
      totalCut: 0,
      uniqueCodes: new Set<string>(),
      closingsCount: 0,
      itensLancados: 0,
      itensCortados: 0,
      hasLive: false,
    }));

    yearEntries.forEach((p) => {
      const target = months[p.monthIndex];
      target.occurrences += 1;
      target.totalCut += p.entry.qtdCortar;
      target.uniqueCodes.add(p.entry.codigo);
    });

    yearClosings.forEach((c) => {
      const target = months[c.monthIndex];
      target.closingsCount += 1;
      target.itensLancados += c.record.itensLancados;
      target.itensCortados += c.record.itensCortados;
    });

    if (yearLiveGrade) {
      const target = months[yearLiveGrade.monthIndex];
      target.hasLive = true;
      target.itensLancados += yearLiveGrade.itensLancados;
      target.itensCortados += yearLiveGrade.itensCortados;
    }

    const maxCut = Math.max(1, ...months.map((m) => m.totalCut));
    return months.map((m) => {
      const acc = calcAccuracyMetrics(m.itensLancados, m.itensCortados);
      return {
        ...m,
        uniqueCount: m.uniqueCodes.size,
        pctOfPeak: m.totalCut > 0 ? Math.round((m.totalCut / maxCut) * 100) : 0,
        ...acc,
      };
    });
  }, [yearEntries, yearClosings, yearLiveGrade]);

  const selectedMonthStats = useMemo(
    () => monthlyStats[selectedMonth] || monthlyStats[0],
    [monthlyStats, selectedMonth]
  );

  // Yearly summary across all recorded years
  const yearlyStats = useMemo(() => {
    return availableYears.map((yr) => {
      const items = parsedEntries.filter((p) => p.year === yr);
      const closings = parsedClosings.filter((c) => c.year === yr);
      const liveForYr = parsedLiveGrade && parsedLiveGrade.year === yr ? parsedLiveGrade : null;
      const unique = new Set(items.map((p) => p.entry.codigo));
      const itensLancados =
        closings.reduce((acc, c) => acc + c.record.itensLancados, 0) +
        (liveForYr?.itensLancados ?? 0);
      const itensCortados =
        closings.reduce((acc, c) => acc + c.record.itensCortados, 0) +
        (liveForYr?.itensCortados ?? 0);
      const acc = calcAccuracyMetrics(itensLancados, itensCortados);
      return {
        year: yr,
        occurrences: items.length,
        totalCut: items.reduce((accSum, p) => accSum + p.entry.qtdCortar, 0),
        uniqueCount: unique.size,
        closingsCount: closings.length,
        hasLive: Boolean(liveForYr),
        itensLancados,
        itensCortados,
        ...acc,
      };
    });
  }, [availableYears, parsedEntries, parsedClosings, parsedLiveGrade]);

  // Day-by-day map for the selectedYear + selectedMonth
  const daysInSelectedMonth = useMemo(
    () => new Date(selectedYear, selectedMonth + 1, 0).getDate(),
    [selectedYear, selectedMonth]
  );

  const firstWeekdayOffset = useMemo(
    () => new Date(selectedYear, selectedMonth, 1).getDay(),
    [selectedYear, selectedMonth]
  );

  const dailyMap = useMemo(() => {
    const map = new Map<
      string,
      {
        occurrences: number;
        totalCut: number;
        closingsCount: number;
        itensLancados: number;
        itensCortados: number;
        hasLive: boolean;
      }
    >();

    const ensureDay = (key: string) => {
      const existing = map.get(key);
      if (existing) return existing;
      const fresh = {
        occurrences: 0,
        totalCut: 0,
        closingsCount: 0,
        itensLancados: 0,
        itensCortados: 0,
        hasLive: false,
      };
      map.set(key, fresh);
      return fresh;
    };

    yearEntries
      .filter((p) => p.monthIndex === selectedMonth)
      .forEach((p) => {
        const cur = ensureDay(p.dateKey);
        cur.occurrences += 1;
        cur.totalCut += p.entry.qtdCortar;
      });

    yearClosings
      .filter((c) => c.monthIndex === selectedMonth)
      .forEach((c) => {
        const cur = ensureDay(c.dateKey);
        cur.closingsCount += 1;
        cur.itensLancados += c.record.itensLancados;
        cur.itensCortados += c.record.itensCortados;
      });

    if (yearLiveGrade && yearLiveGrade.monthIndex === selectedMonth) {
      const cur = ensureDay(yearLiveGrade.dateKey);
      cur.hasLive = true;
      cur.itensLancados += yearLiveGrade.itensLancados;
      cur.itensCortados += yearLiveGrade.itensCortados;
    }

    return map;
  }, [yearEntries, yearClosings, yearLiveGrade, selectedMonth]);

  const activeDayKeysInMonth = useMemo(() => {
    const keys: string[] = [];
    for (let d = 1; d <= daysInSelectedMonth; d++) {
      const dk = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      if (dailyMap.has(dk)) keys.push(dk);
    }
    return keys;
  }, [daysInSelectedMonth, selectedYear, selectedMonth, dailyMap]);

  function handleDayClick(dateKey: string, event: React.MouseEvent<HTMLButtonElement>) {
    if (event.shiftKey && selectedDayKeys.length > 0) {
      const anchor = selectedDayKeys[selectedDayKeys.length - 1];
      const minKey = anchor <= dateKey ? anchor : dateKey;
      const maxKey = anchor <= dateKey ? dateKey : anchor;
      const rangeKeys = activeDayKeysInMonth.filter((dk) => dk >= minKey && dk <= maxKey);
      setSelectedDayKeys(Array.from(new Set([...selectedDayKeys, ...rangeKeys])).sort());
      return;
    }

    const isCtrlMulti = event.ctrlKey || event.metaKey || multiSelectMode;
    if (isCtrlMulti) {
      setSelectedDayKeys((prev) =>
        prev.includes(dateKey)
          ? prev.filter((k) => k !== dateKey)
          : [...prev, dateKey].sort()
      );
      return;
    }

    if (selectedDayKeys.length === 1 && selectedDayKeys[0] === dateKey) {
      setSelectedDayKeys([]);
    } else {
      setSelectedDayKeys([dateKey]);
    }
  }

  const selectedDaySet = useMemo(() => new Set(selectedDayKeys), [selectedDayKeys]);

  // Active scope entries, closings & live grade driving KPIs, Memória de Cálculo, Rankings & Tables
  const scopeEntries = useMemo(() => {
    if (viewMode === 'geral') {
      return parsedEntries.map((p) => p.entry);
    }
    if (viewMode === 'anual') {
      return yearEntries.map((p) => p.entry);
    }
    return yearEntries
      .filter((p) => {
        if (p.monthIndex !== selectedMonth) return false;
        if (selectedDaySet.size > 0 && !selectedDaySet.has(p.dateKey)) return false;
        return true;
      })
      .map((p) => p.entry);
  }, [viewMode, parsedEntries, yearEntries, selectedMonth, selectedDaySet]);

  const scopeClosings = useMemo(() => {
    const list =
      viewMode === 'geral'
        ? parsedClosings.map((c) => c.record)
        : viewMode === 'anual'
          ? yearClosings.map((c) => c.record)
          : yearClosings
              .filter((c) => {
                if (c.monthIndex !== selectedMonth) return false;
                if (selectedDaySet.size > 0 && !selectedDaySet.has(c.dateKey)) return false;
                return true;
              })
              .map((c) => c.record);

    return [...list].sort(
      (a, b) => new Date(b.closedAtIso).getTime() - new Date(a.closedAtIso).getTime()
    );
  }, [viewMode, parsedClosings, yearClosings, selectedMonth, selectedDaySet]);

  const scopeLiveGrade = useMemo(() => {
    if (!parsedLiveGrade) return null;
    if (viewMode === 'geral') return parsedLiveGrade;
    if (viewMode === 'anual') {
      return parsedLiveGrade.year === selectedYear ? parsedLiveGrade : null;
    }
    if (parsedLiveGrade.year !== selectedYear || parsedLiveGrade.monthIndex !== selectedMonth) {
      return null;
    }
    if (selectedDaySet.size > 0 && !selectedDaySet.has(parsedLiveGrade.dateKey)) {
      return null;
    }
    return parsedLiveGrade;
  }, [parsedLiveGrade, viewMode, selectedYear, selectedMonth, selectedDaySet]);

  // Top 10 Ranking of SKUs with most cuts
  const top10Items = useMemo(() => {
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

    scopeEntries.forEach((e) => {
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

    return Array.from(map.values())
      .sort((a, b) => b.occurrences - a.occurrences || b.totalCut - a.totalCut)
      .slice(0, 10);
  }, [scopeEntries]);

  // Ranking of Most Used Justifications
  const justificationRanking = useMemo(() => {
    const map = new Map<string, { label: string; occurrences: number; totalCut: number }>();
    scopeEntries.forEach((e) => {
      const key = e.motivo.trim() || 'Sem justificativa informada';
      const cur = map.get(key) || { label: key, occurrences: 0, totalCut: 0 };
      cur.occurrences += 1;
      cur.totalCut += e.qtdCortar;
      map.set(key, cur);
    });
    return Array.from(map.values()).sort(
      (a, b) => b.occurrences - a.occurrences || b.totalCut - a.totalCut
    );
  }, [scopeEntries]);

  const summary = useMemo(() => {
    const totalOccurrences = scopeEntries.length;
    const totalCutSkus = scopeEntries.reduce((acc, e) => acc + e.qtdCortar, 0);
    const uniqueSkus = new Set(scopeEntries.map((e) => e.codigo)).size;
    const topJustification = justificationRanking[0];

    const closedLancados = scopeClosings.reduce((acc, c) => acc + c.itensLancados, 0);
    const closedCortados = scopeClosings.reduce((acc, c) => acc + c.itensCortados, 0);
    const liveLancados = scopeLiveGrade?.itensLancados ?? 0;
    const liveCortados = scopeLiveGrade?.itensCortados ?? 0;

    const scopeLancados = closedLancados + liveLancados;
    const scopeCortados = closedCortados + liveCortados;
    const scopeAcc = calcAccuracyMetrics(scopeLancados, scopeCortados);

    return {
      totalOccurrences,
      totalCutSkus,
      uniqueSkus,
      topReasonLabel: topJustification ? topJustification.label : '—',
      topReasonCount: topJustification ? topJustification.occurrences : 0,
      closedLancados,
      closedCortados,
      liveLancados,
      liveCortados,
      scopeLancados,
      scopeCortados,
      scopeClosingsCount: scopeClosings.length,
      hasLive: Boolean(scopeLiveGrade),
      ...scopeAcc,
    };
  }, [scopeEntries, justificationRanking, scopeClosings, scopeLiveGrade]);

  const visibleEntries = useMemo(() => {
    const term = search.trim().toLowerCase();
    return scopeEntries
      .filter((e) => {
        if (motivoFilter !== 'todos') {
          const label = e.motivo.trim() || 'Sem justificativa informada';
          if (label !== motivoFilter) return false;
        }
        if (!term) return true;
        return (
          e.codigo.toLowerCase().includes(term) ||
          e.descricao.toLowerCase().includes(term) ||
          e.motivo.toLowerCase().includes(term) ||
          e.conferenteNome.toLowerCase().includes(term) ||
          (e.cortadorNome || '').toLowerCase().includes(term)
        );
      })
      .sort(
        (a, b) => new Date(b.recordedAtIso).getTime() - new Date(a.recordedAtIso).getTime()
      );
  }, [scopeEntries, search, motivoFilter]);

  function exportHistoryCsv() {
    const header =
      'Data;DataHora_ISO;Codigo;Descricao;Saida_Exigida;Fisico_Contado;Qtd_Cortada;Fiscal_020502;Justificativa;Conferente;Realizou_Corte\n';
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
          `"${(e.cortadorNome || '').replace(/"/g, '""')}"`,
        ].join(';')
      )
      .join('\n');

    const suffix =
      viewMode === 'geral'
        ? 'geral'
        : viewMode === 'anual'
          ? String(selectedYear)
          : selectedDayKeys.length === 1
            ? selectedDayKeys[0]
            : selectedDayKeys.length > 1
              ? `${selectedYear}_${String(selectedMonth + 1).padStart(2, '0')}_selecao_${selectedDayKeys.length}d`
              : `${selectedYear}_${String(selectedMonth + 1).padStart(2, '0')}`;

    const blob = new Blob(['\uFEFF' + header + lines], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `historico_cortes_${suffix}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const scopeTitle =
    viewMode === 'geral'
      ? 'Todo o histórico registrado'
      : viewMode === 'anual'
        ? `Visão Anual · ${selectedYear}`
        : selectedDayKeys.length === 1
          ? `Dia ${selectedDayKeys[0].split('-').reverse().join('/')}`
          : selectedDayKeys.length > 1
            ? `${selectedDayKeys.length} dias (${selectedDayKeys.slice(0, 4).map(formatDayShort).join(', ')}${selectedDayKeys.length > 4 ? '...' : ''})`
            : `${MONTH_FULL[selectedMonth]} de ${selectedYear}`;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Histórico de Cortes e Acuracidade de Grade
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
            Percentual de cortes mensal e acumulado, memória de cálculo detalhada, ranking Top 10 e
            filtro por dia único ou múltiplos dias (Ctrl + Clique).
          </p>
        </div>

        <button
          type="button"
          disabled={visibleEntries.length === 0}
          onClick={exportHistoryCsv}
          className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs sm:text-sm font-semibold rounded-xl hover:bg-slate-800 dark:hover:bg-amber-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          Exportar ({visibleEntries.length})
        </button>
      </div>

      {/* Top Strip: % de Corte Mensal vs % de Corte Acumulado + Memória de Cálculo */}
      <div className="bg-slate-900 dark:bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 text-white space-y-3.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-400">
            <Percent className="w-3.5 h-3.5" />
            Percentual de Cortes e Acuracidade · Mensal e Acumulado
          </div>
          {accumulatedMetrics.hasLive && (
            <span className="text-[11px] font-mono-num text-amber-300">
              Inclui grade em aberto ({accumulatedMetrics.liveCortados}/
              {accumulatedMetrics.liveLancados} itens)
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-6 gap-2.5">
          {/* Monthly Cut % */}
          <div className="bg-slate-950/75 border border-slate-800 rounded-xl px-3.5 py-2.5">
            <div className="text-[10px] uppercase tracking-wider text-slate-400 truncate">
              % Corte Mensal ({MONTH_SHORT[selectedMonth]}/{selectedYear})
            </div>
            <div className="text-xl sm:text-2xl font-bold font-mono-num text-red-400 mt-0.5">
              {selectedMonthStats.hasData ? formatPct(selectedMonthStats.cutRatePct) : '—'}
            </div>
            <div className="text-[10px] font-mono-num text-slate-400 mt-0.5">
              {selectedMonthStats.hasData
                ? `${selectedMonthStats.itensCortados} / ${selectedMonthStats.itensLancados} itens`
                : 'Sem base no mês'}
            </div>
          </div>

          {/* Monthly Accuracy % */}
          <div className="bg-slate-950/75 border border-slate-800 rounded-xl px-3.5 py-2.5">
            <div className="text-[10px] uppercase tracking-wider text-slate-400 truncate">
              Acuracidade Mensal
            </div>
            <div className="text-xl sm:text-2xl font-bold font-mono-num text-emerald-400 mt-0.5">
              {selectedMonthStats.hasData ? formatPct(selectedMonthStats.accuracyPct) : '—'}
            </div>
            <div className="text-[10px] font-mono-num text-slate-400 mt-0.5">
              {selectedMonthStats.hasData
                ? `${selectedMonthStats.itensLancados - selectedMonthStats.itensCortados} sem corte`
                : '—'}
            </div>
          </div>

          {/* Accumulated Cut % */}
          <div className="bg-slate-950/75 border border-amber-500/30 rounded-xl px-3.5 py-2.5">
            <div className="text-[10px] uppercase tracking-wider text-amber-300 truncate">
              % Corte Acumulado
            </div>
            <div className="text-xl sm:text-2xl font-bold font-mono-num text-red-400 mt-0.5">
              {accumulatedMetrics.hasData ? formatPct(accumulatedMetrics.cutRatePct) : '—'}
            </div>
            <div className="text-[10px] font-mono-num text-slate-400 mt-0.5">
              {accumulatedMetrics.hasData
                ? `${accumulatedMetrics.totalCortados} / ${accumulatedMetrics.totalLancados} itens`
                : '0 / 0'}
            </div>
          </div>

          {/* Accumulated Accuracy % */}
          <div className="bg-slate-950/75 border border-emerald-500/30 rounded-xl px-3.5 py-2.5">
            <div className="text-[10px] uppercase tracking-wider text-emerald-300 truncate">
              Acuracidade Acumulada
            </div>
            <div className="text-xl sm:text-2xl font-bold font-mono-num text-emerald-400 mt-0.5">
              {accumulatedMetrics.hasData ? formatPct(accumulatedMetrics.accuracyPct) : '—'}
            </div>
            <div className="text-[10px] font-mono-num text-slate-400 mt-0.5">
              {accumulatedMetrics.hasData
                ? `${accumulatedMetrics.totalLancados - accumulatedMetrics.totalCortados} sem corte`
                : '—'}
            </div>
          </div>

          {/* Cut / Launched */}
          <div className="bg-slate-950/75 border border-slate-800 rounded-xl px-3.5 py-2.5">
            <div className="text-[10px] uppercase tracking-wider text-slate-400 truncate">
              Cortados / Lançados
            </div>
            <div className="text-lg sm:text-xl font-bold font-mono-num text-white mt-1">
              {accumulatedMetrics.totalCortados} / {accumulatedMetrics.totalLancados}
            </div>
            <div className="text-[10px] font-mono-num text-slate-400 mt-0.5">
              -{accumulatedMetrics.totalSkusCortados} SKUs no total
            </div>
          </div>

          {/* Closings count */}
          <div className="bg-slate-950/75 border border-slate-800 rounded-xl px-3.5 py-2.5">
            <div className="text-[10px] uppercase tracking-wider text-slate-400 truncate">
              Ciclos / Fechamentos
            </div>
            <div className="text-lg sm:text-xl font-bold font-mono-num text-amber-400 mt-1">
              {accumulatedMetrics.closingsCount}
              {accumulatedMetrics.hasLive ? ' + 1 aberto' : ''}
            </div>
            <div className="text-[10px] font-mono-num text-slate-400 mt-0.5">
              {accumulatedMetrics.closingsCount} encerrado(s)
            </div>
          </div>
        </div>

        {/* Memória de Cálculo */}
        <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 text-xs space-y-1.5">
          <div className="flex items-center gap-1.5 font-semibold text-amber-400">
            <Calculator className="w-3.5 h-3.5 shrink-0" />
            <span>Memória de Cálculo</span>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 font-mono-num text-[11px] text-slate-300">
            <div>
              <span className="text-slate-400">Mensal ({MONTH_SHORT[selectedMonth]}/{selectedYear}): </span>
              {selectedMonthStats.hasData ? (
                <span>
                  ({selectedMonthStats.itensCortados} cortados ÷ {selectedMonthStats.itensLancados}{' '}
                  lançados) × 100 ={' '}
                  <strong className="text-red-400">
                    {formatPct(selectedMonthStats.cutRatePct)} de corte
                  </strong>{' '}
                  →{' '}
                  <strong className="text-emerald-400">
                    {formatPct(selectedMonthStats.accuracyPct)} acuracidade
                  </strong>
                </span>
              ) : (
                <span className="text-slate-500">Sem itens lançados neste mês.</span>
              )}
            </div>
            <div>
              <span className="text-slate-400">Acumulado Geral: </span>
              {accumulatedMetrics.hasData ? (
                <span>
                  ({accumulatedMetrics.totalCortados} cortados ÷ {accumulatedMetrics.totalLancados}{' '}
                  lançados) × 100 ={' '}
                  <strong className="text-red-400">
                    {formatPct(accumulatedMetrics.cutRatePct)} de corte
                  </strong>{' '}
                  →{' '}
                  <strong className="text-emerald-400">
                    {formatPct(accumulatedMetrics.accuracyPct)} acuracidade
                  </strong>
                  {accumulatedMetrics.closingsCount > 0 && accumulatedMetrics.hasLive
                    ? ` [${accumulatedMetrics.closedCortados}/${accumulatedMetrics.closedLancados} fechados + ${accumulatedMetrics.liveCortados}/${accumulatedMetrics.liveLancados} em aberto]`
                    : ''}
                </span>
              ) : (
                <span className="text-slate-500">
                  Importe uma grade ou encerre críticas para iniciar o cálculo.
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Calendar View Mode & Year Controls */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-xl overflow-x-auto">
            {(
              [
                ['mensal', 'Mês a Mês'],
                ['anual', 'Visão Anual'],
                ['geral', 'Todo Histórico'],
              ] as Array<[CalendarViewMode, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setViewMode(key);
                  setSelectedDayKeys([]);
                  setMotivoFilter('todos');
                }}
                className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  viewMode === key
                    ? 'bg-white dark:bg-amber-500 text-slate-900 dark:text-slate-950 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {viewMode !== 'geral' && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Ano:</span>
              <div className="flex items-center gap-1">
                {availableYears.map((yr) => (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => {
                      setSelectedYear(yr);
                      setSelectedDayKeys([]);
                      setMotivoFilter('todos');
                    }}
                    className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-mono-num font-bold border transition-colors ${
                      selectedYear === yr
                        ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 border-slate-900 dark:border-amber-500'
                        : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    {yr}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* MÊS A MÊS: Month Selector + Multi-Day Interactive Calendar Grid */}
        {viewMode === 'mensal' && (
          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {monthlyStats.map((m) => {
                const isSelected = m.monthIndex === selectedMonth;
                const hasActivity = m.occurrences > 0 || m.closingsCount > 0 || m.hasLive;
                return (
                  <button
                    key={m.monthIndex}
                    type="button"
                    onClick={() => {
                      setSelectedMonth(m.monthIndex);
                      setSelectedDayKeys([]);
                      setMotivoFilter('todos');
                    }}
                    className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                      isSelected
                        ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 border-slate-900 dark:border-amber-500 font-bold'
                        : m.occurrences > 0
                          ? 'bg-red-50/70 dark:bg-red-950/30 text-red-800 dark:text-red-300 border-red-200 dark:border-red-900/60'
                          : hasActivity
                            ? 'bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/60'
                            : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <span>{m.shortName}</span>
                    {m.hasData && (
                      <span
                        title={`% de corte mensal: ${formatPct(m.cutRatePct)}`}
                        className={`px-1.5 py-0.5 rounded font-mono-num text-[10px] font-bold ${
                          isSelected
                            ? 'bg-slate-950 text-red-400'
                            : 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                        }`}
                      >
                        {formatPct(m.cutRatePct)}
                      </span>
                    )}
                    {m.occurrences > 0 && (
                      <span
                        className={`px-1.5 py-0.5 rounded font-mono-num text-[10px] font-bold ${
                          isSelected
                            ? 'bg-amber-400 text-slate-950 dark:bg-slate-950 dark:text-amber-400'
                            : 'bg-red-600 text-white'
                        }`}
                      >
                        {m.occurrences}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Day-by-Day Calendar Grid (Supports Single Click + Ctrl+Click + Multi-select toggle) */}
            <div className="space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                    <CalendarDays className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    Calendário de {MONTH_FULL[selectedMonth]} {selectedYear}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    · Clique em 1 dia ou segure <strong className="text-slate-700 dark:text-slate-200">Ctrl + Clique</strong> para filtrar vários dias
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setMultiSelectMode(!multiSelectMode)}
                    className={`min-h-[30px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                      multiSelectMode
                        ? 'bg-amber-500 text-slate-950 border-amber-500'
                        : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-400'
                    }`}
                  >
                    <Layers className="w-3 h-3" />
                    {multiSelectMode ? 'Multi-dias Ativo' : 'Selecionar vários'}
                  </button>

                  {selectedDayKeys.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedDayKeys([])}
                      className="min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-semibold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 hover:underline"
                    >
                      Ver mês completo ({selectedDayKeys.length})
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold uppercase text-slate-400 dark:text-slate-500">
                {WEEKDAYS_PT.map((wd) => (
                  <div key={wd} className="py-1">
                    {wd}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
                {Array.from({ length: firstWeekdayOffset }).map((_, i) => (
                  <div key={`pad_${i}`} className="min-h-[48px] sm:min-h-[58px]" />
                ))}
                {Array.from({ length: daysInSelectedMonth }).map((_, idx) => {
                  const dayNum = idx + 1;
                  const dateKey = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
                  const dayInfo = dailyMap.get(dateKey);
                  const isDaySelected = selectedDaySet.has(dateKey);
                  const hasCuts = Boolean(dayInfo && dayInfo.occurrences > 0);
                  const hasBase = Boolean(dayInfo && dayInfo.itensLancados > 0);
                  const dayAcc =
                    dayInfo && dayInfo.itensLancados > 0
                      ? calcAccuracyMetrics(dayInfo.itensLancados, dayInfo.itensCortados)
                      : null;

                  return (
                    <button
                      key={dateKey}
                      type="button"
                      disabled={!hasCuts && !hasBase && !isDaySelected}
                      onClick={(e) => handleDayClick(dateKey, e)}
                      className={`min-h-[48px] sm:min-h-[58px] p-1 rounded-xl border flex flex-col items-center justify-center transition-colors ${
                        isDaySelected
                          ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold ring-2 ring-amber-400/50'
                          : hasCuts
                            ? 'bg-red-50 dark:bg-red-950/35 border-red-200 dark:border-red-900/70 text-red-800 dark:text-red-300 hover:border-red-400'
                            : hasBase
                              ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-900/70 text-emerald-800 dark:text-emerald-300 hover:border-emerald-400'
                              : 'bg-slate-50/70 dark:bg-slate-950/60 border-slate-100 dark:border-slate-800/80 text-slate-400 dark:text-slate-600'
                      }`}
                    >
                      <span className="text-xs font-mono-num font-semibold leading-none">
                        {dayNum}
                      </span>
                      {dayAcc && dayAcc.hasData && (
                        <span
                          className={`text-[9px] sm:text-[10px] font-mono-num font-bold mt-1 leading-none ${
                            isDaySelected
                              ? 'text-slate-950'
                              : dayAcc.cutRatePct > 0
                                ? 'text-red-700 dark:text-red-300'
                                : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {formatPct(dayAcc.cutRatePct)} corte
                        </span>
                      )}
                      {hasCuts && dayInfo && (
                        <span
                          className={`text-[9px] font-mono-num font-bold mt-0.5 leading-none ${
                            isDaySelected
                              ? 'text-slate-950'
                              : 'text-red-700 dark:text-red-400'
                          }`}
                        >
                          -{dayInfo.totalCut} SKUs
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* VISÃO ANUAL: 12-Month Breakdown Grid + Year-by-Year Summary */}
        {viewMode === 'anual' && (
          <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
              {monthlyStats.map((m) => (
                <button
                  key={m.monthIndex}
                  type="button"
                  onClick={() => {
                    setSelectedMonth(m.monthIndex);
                    setSelectedDayKeys([]);
                    setViewMode('mensal');
                  }}
                  className={`text-left p-3 rounded-xl border transition-colors ${
                    m.occurrences > 0
                      ? 'bg-red-50/50 dark:bg-red-950/25 border-red-200 dark:border-red-900/60 hover:border-red-400'
                      : m.closingsCount > 0 || m.hasLive
                        ? 'bg-emerald-50/50 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-900/60 hover:border-emerald-400'
                        : 'bg-slate-50/70 dark:bg-slate-950 border-slate-100 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-xs">
                    <span className="font-bold text-slate-900 dark:text-white">{m.shortName}</span>
                    <span className="font-mono-num text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                      {m.hasData ? formatPct(m.accuracyPct) : '—'}
                    </span>
                  </div>
                  <div
                    className={`text-sm font-bold font-mono-num mt-1 ${
                      m.hasData && m.cutRatePct > 0
                        ? 'text-red-700 dark:text-red-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {m.hasData ? `${formatPct(m.cutRatePct)} corte` : '0% corte'}
                  </div>
                  <div className="text-[10px] font-mono-num text-slate-500 dark:text-slate-400 mt-0.5">
                    {m.hasData
                      ? `${m.itensCortados}/${m.itensLancados} itens · -${m.totalCut} SKUs`
                      : `${m.occurrences}× · -${m.totalCut} SKUs`}
                  </div>
                  <div className="h-1.5 w-full bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden mt-2">
                    <div
                      className={`h-full rounded-full ${
                        m.hasData
                          ? 'bg-emerald-600 dark:bg-emerald-500'
                          : 'bg-red-600 dark:bg-red-500'
                      }`}
                      style={{
                        width: `${m.hasData ? m.accuracyPct : m.pctOfPeak}%`,
                      }}
                    />
                  </div>
                </button>
              ))}
            </div>

            {yearlyStats.length > 0 && (
              <div className="overflow-x-auto border border-slate-100 dark:border-slate-800 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-3 font-semibold">Ano</th>
                      <th className="py-2.5 px-3 text-right font-semibold">Fechamentos</th>
                      <th className="py-2.5 px-3 text-right font-semibold">Itens Lançados</th>
                      <th className="py-2.5 px-3 text-right font-semibold">Itens Cortados</th>
                      <th className="py-2.5 px-3 text-right font-semibold">% Corte</th>
                      <th className="py-2.5 px-3 text-right font-semibold">Acuracidade</th>
                      <th className="py-2.5 px-3 text-right font-semibold">SKUs Cortados</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {yearlyStats.map((ys) => (
                      <tr
                        key={ys.year}
                        onClick={() => setSelectedYear(ys.year)}
                        className={`cursor-pointer transition-colors ${
                          ys.year === selectedYear
                            ? 'bg-amber-50/70 dark:bg-amber-500/10 font-semibold'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-2.5 px-3 font-mono-num text-slate-900 dark:text-white">
                          {ys.year}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num text-slate-700 dark:text-slate-300">
                          {ys.closingsCount}
                          {ys.hasLive ? ' + 1 aberto' : ''}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num text-slate-700 dark:text-slate-300">
                          {ys.itensLancados}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num text-slate-700 dark:text-slate-300">
                          {ys.itensCortados}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num text-red-700 dark:text-red-400">
                          {ys.hasData ? formatPct(ys.cutRatePct) : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
                          {ys.hasData ? formatPct(ys.accuracyPct) : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num font-bold text-red-700 dark:text-red-400">
                          {ys.totalCut}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Scope Summary KPIs + Period Memória de Cálculo */}
      <div className="space-y-3">
        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          Resumo do filtro ativo: <span className="text-slate-900 dark:text-white">{scopeTitle}</span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-6 gap-2.5 sm:gap-3">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">% de Corte (Filtro)</div>
            <div className="text-xl sm:text-2xl font-bold font-mono-num text-red-700 dark:text-red-400 mt-0.5">
              {summary.hasData ? formatPct(summary.cutRatePct) : '—'}
            </div>
            {summary.hasData && (
              <div className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                {summary.scopeCortados}/{summary.scopeLancados} itens
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">Acuracidade (Filtro)</div>
            <div className="text-xl sm:text-2xl font-bold font-mono-num text-emerald-700 dark:text-emerald-400 mt-0.5">
              {summary.hasData ? formatPct(summary.accuracyPct) : '—'}
            </div>
            {summary.hasData && (
              <div className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                {summary.scopeLancados - summary.scopeCortados}/{summary.scopeLancados} sem corte
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">Ocorrências de Corte</div>
            <div className="text-xl sm:text-2xl font-bold font-mono-num text-slate-900 dark:text-white mt-0.5">
              {summary.totalOccurrences}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">Total SKUs Cortados</div>
            <div className="text-xl sm:text-2xl font-bold font-mono-num text-red-700 dark:text-red-400 mt-0.5">
              {summary.totalCutSkus}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">SKUs Distintos</div>
            <div className="text-xl sm:text-2xl font-bold font-mono-num text-amber-700 dark:text-amber-400 mt-0.5">
              {summary.uniqueSkus}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">Justificativa + Usada</div>
            <div className="text-sm font-bold text-slate-900 dark:text-white mt-1 truncate">
              {summary.topReasonLabel}
            </div>
            {summary.topReasonCount > 0 && (
              <div className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                {summary.topReasonCount} registro(s)
              </div>
            )}
          </div>
        </div>

        {/* Scope Memória de Cálculo Card */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-4 py-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
            <Calculator className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              <strong>Memória de Cálculo ({scopeTitle}):</strong>{' '}
              {summary.hasData ? (
                <span className="font-mono-num">
                  ({summary.scopeCortados} itens cortados ÷ {summary.scopeLancados} itens lançados)
                  × 100 ={' '}
                  <strong className="text-red-700 dark:text-red-400">
                    {formatPct(summary.cutRatePct)} de corte
                  </strong>{' '}
                  | Acuracidade ={' '}
                  <strong className="text-emerald-700 dark:text-emerald-400">
                    {formatPct(summary.accuracyPct)}
                  </strong>
                </span>
              ) : (
                <span className="text-slate-500 dark:text-slate-400">
                  Nenhum item lançado registrado para o filtro selecionado.
                </span>
              )}
            </span>
          </div>

          {summary.hasData && (
            <span className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400 shrink-0">
              {summary.scopeClosingsCount > 0
                ? `${summary.scopeClosingsCount} fechamento(s) (${summary.closedCortados}/${summary.closedLancados})`
                : ''}
              {summary.scopeClosingsCount > 0 && summary.hasLive ? ' + ' : ''}
              {summary.hasLive
                ? `Grade em aberto (${summary.liveCortados}/${summary.liveLancados})`
                : ''}
            </span>
          )}
        </div>
      </div>

      {/* Period Daily Closings / Open Grade Accuracy Table */}
      {(scopeClosings.length > 0 || scopeLiveGrade) && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Base Lançada e Fechamentos no Filtro ({scopeClosings.length + (scopeLiveGrade ? 1 : 0)})
              </h2>
            </div>
            <span className="text-xs font-mono-num font-bold text-red-700 dark:text-red-400">
              % Corte: {summary.hasData ? formatPct(summary.cutRatePct) : '—'}
            </span>
          </div>

          {/* Mobile cards */}
          <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {scopeLiveGrade && (
              <div className="p-3.5 space-y-2 text-xs bg-amber-50/40 dark:bg-amber-500/5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-num font-semibold text-amber-700 dark:text-amber-400">
                    {formatDayShort(scopeLiveGrade.dateKey)} · Grade em Aberto
                  </span>
                  <span className="font-mono-num font-bold text-red-700 dark:text-red-400">
                    {formatPct(
                      calcAccuracyMetrics(
                        scopeLiveGrade.itensLancados,
                        scopeLiveGrade.itensCortados
                      ).cutRatePct
                    )}{' '}
                    corte
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-slate-700 dark:text-slate-300">
                  <span>{scopeLiveGrade.stockFileName || 'Grade atual'}</span>
                  <span className="font-mono-num">
                    {scopeLiveGrade.itensCortados}/{scopeLiveGrade.itensLancados} itens · Acur.{' '}
                    {formatPct(
                      calcAccuracyMetrics(
                        scopeLiveGrade.itensLancados,
                        scopeLiveGrade.itensCortados
                      ).accuracyPct
                    )}
                  </span>
                </div>
              </div>
            )}

            {scopeClosings.map((rec) => {
              const m = calcAccuracyMetrics(rec.itensLancados, rec.itensCortados);
              return (
                <div key={rec.id} className="p-3.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-num text-slate-500 dark:text-slate-400">
                      {formatDateTimePtBr(rec.closedAtIso)}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
                        {m.hasData ? formatPct(m.accuracyPct) : '—'}
                      </span>
                      {onDeleteClosingRecord && (
                        <button
                          type="button"
                          onClick={() => onDeleteClosingRecord(rec.id)}
                          aria-label={`Remover fechamento ${rec.dateKey}`}
                          className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-slate-700 dark:text-slate-300">
                    <span>
                      Resp.:{' '}
                      <strong className="text-slate-900 dark:text-white">
                        {rec.responsavelNome}
                      </strong>
                    </span>
                    <span className="font-mono-num">
                      {rec.itensCortados}/{rec.itensLancados} ({m.hasData ? formatPct(m.cutRatePct) : '—'} corte)
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/70 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  <th className="py-2.5 px-4">Data / Hora</th>
                  <th className="py-2.5 px-3">Status / Responsável</th>
                  <th className="py-2.5 px-3 text-right">Itens Lançados</th>
                  <th className="py-2.5 px-3 text-right">Conferidos</th>
                  <th className="py-2.5 px-3 text-right">Itens Cortados</th>
                  <th className="py-2.5 px-3 text-right">SKUs Cortados</th>
                  <th className="py-2.5 px-3 text-right">% Corte</th>
                  <th className="py-2.5 px-3 text-right">Acuracidade</th>
                  {onDeleteClosingRecord && <th className="py-2.5 px-4 text-right">Ação</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {scopeLiveGrade && (() => {
                  const m = calcAccuracyMetrics(
                    scopeLiveGrade.itensLancados,
                    scopeLiveGrade.itensCortados
                  );
                  return (
                    <tr className="bg-amber-50/40 dark:bg-amber-500/5">
                      <td className="py-2.5 px-4 font-mono-num font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap">
                        {formatDayShort(scopeLiveGrade.dateKey)} · Em Aberto
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 dark:text-slate-200">
                        {scopeLiveGrade.stockFileName || 'Grade atual (antes de Encerrar Críticas)'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-slate-900 dark:text-white font-semibold">
                        {scopeLiveGrade.itensLancados}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-slate-700 dark:text-slate-300">
                        {scopeLiveGrade.itensConferidos}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-bold text-red-700 dark:text-red-400">
                        {scopeLiveGrade.itensCortados}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-slate-700 dark:text-slate-300">
                        {scopeLiveGrade.skusCortados}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-bold text-red-700 dark:text-red-400">
                        {formatPct(m.cutRatePct)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
                        {formatPct(m.accuracyPct)}
                      </td>
                      {onDeleteClosingRecord && (
                        <td className="py-2.5 px-4 text-right text-[11px] text-slate-400">Ativo</td>
                      )}
                    </tr>
                  );
                })()}

                {scopeClosings.map((rec) => {
                  const m = calcAccuracyMetrics(rec.itensLancados, rec.itensCortados);
                  return (
                    <tr
                      key={rec.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2.5 px-4 font-mono-num text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {formatDateTimePtBr(rec.closedAtIso)}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-white">
                        {rec.responsavelNome}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-slate-700 dark:text-slate-300">
                        {rec.itensLancados}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-slate-700 dark:text-slate-300">
                        {rec.itensConferidos}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-bold text-red-700 dark:text-red-400">
                        {rec.itensCortados}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-slate-700 dark:text-slate-300">
                        {rec.skusCortados}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-red-700 dark:text-red-400">
                        {m.hasData ? formatPct(m.cutRatePct) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
                        {m.hasData ? formatPct(m.accuracyPct) : '—'}
                      </td>
                      {onDeleteClosingRecord && (
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => onDeleteClosingRecord(rec.id)}
                            aria-label={`Remover fechamento ${rec.dateKey}`}
                            className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {scopeEntries.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-3">
          {scopeClosings.length > 0 || scopeLiveGrade ? (
            <>
              <CheckCircle2 className="w-9 h-9 text-emerald-500 mx-auto" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {formatPct(summary.accuracyPct)} de Acuracidade em {scopeTitle}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                Nenhum corte registrado para o filtro selecionado.
              </p>
            </>
          ) : (
            <>
              <History className="w-9 h-9 text-slate-400 mx-auto" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Nenhum corte ou fechamento registrado em {scopeTitle}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                Os rankings e indicadores de percentual de corte exibem exclusivamente registros
                reais gerados nas conferências físicas e no encerramento das críticas do dia.
              </p>
              <button
                type="button"
                onClick={onGoToConferente}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-sm font-semibold rounded-xl hover:bg-slate-800 dark:hover:bg-amber-400 transition-colors"
              >
                <ClipboardCheck className="w-4 h-4" />
                Ir para Conferência Física
              </button>
            </>
          )}
        </div>
      ) : (
        <>
          {/* Rankings: Top 10 Itens + Justificativas Mais Usadas */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Top 10 Items Ranking */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Award className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Ranking Top 10 · Itens com Mais Cortes
                  </h2>
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                  {top10Items.length} item(ns)
                </span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {top10Items.map((item, idx) => (
                  <div
                    key={item.codigo}
                    className="py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className={`w-6 h-6 rounded-lg font-mono-num text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                          idx < 3
                            ? 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-400'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {idx + 1}º
                      </span>
                      <div className="min-w-0">
                        <div className="text-slate-900 dark:text-white font-semibold truncate">
                          <span className="font-mono-num text-amber-700 dark:text-amber-400">
                            {item.codigo}
                          </span>
                          <span className="text-slate-400 dark:text-slate-500 font-normal mx-1">
                            -
                          </span>
                          <span>{item.descricao}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                          {item.lastMotivo || 'Sem justificativa'} · {item.lastDateKey}
                        </div>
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

            {/* Most Used Justifications Ranking */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MessageSquareWarning className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Ranking de Justificativas Mais Usadas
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
                {justificationRanking.map((reason, idx) => {
                  const pct =
                    summary.totalOccurrences > 0
                      ? Math.round((reason.occurrences / summary.totalOccurrences) * 100)
                      : 0;
                  const isActive = motivoFilter === reason.label;
                  return (
                    <button
                      key={reason.label}
                      type="button"
                      onClick={() => setMotivoFilter(isActive ? 'todos' : reason.label)}
                      className={`w-full text-left p-2.5 rounded-xl border transition-colors ${
                        isActive
                          ? 'bg-amber-50/70 dark:bg-amber-500/10 border-amber-300 dark:border-amber-500/40'
                          : 'bg-slate-50/70 dark:bg-slate-950 border-slate-100 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                        <span className="font-semibold text-slate-900 dark:text-white truncate">
                          <span className="font-mono-num text-amber-700 dark:text-amber-400 mr-1.5">
                            {idx + 1}º
                          </span>
                          {reason.label}
                        </span>
                        <span className="font-mono-num text-slate-600 dark:text-slate-300 shrink-0">
                          {reason.occurrences}× ({pct}%) · -{reason.totalCut} SKUs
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

          {/* Search & Chronological Table / Cards */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Exibindo{' '}
                <strong className="font-mono-num text-slate-900 dark:text-white">
                  {visibleEntries.length}
                </strong>{' '}
                ocorrência(s)
                {motivoFilter !== 'todos' ? ` · Justificativa: "${motivoFilter}"` : ''}
              </div>

              <div className="relative flex-1 sm:max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filtrar SKU, justificativa ou conferente..."
                  className="w-full min-h-[40px] pl-9 pr-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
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
                    <span>{item.motivo || 'Sem justificativa informada'}</span>
                    <div className="text-right">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        Conf.: {item.conferenteNome}
                      </span>
                      {item.cortadorNome && (
                        <span className="text-slate-500 dark:text-slate-400 ml-2">
                          · Corte: {item.cortadorNome}
                        </span>
                      )}
                    </div>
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
                      <th className="py-3 px-3">Código - Produto</th>
                      <th className="py-3 px-3 text-right">Saída</th>
                      <th className="py-3 px-3 text-right">Físico</th>
                      <th className="py-3 px-3 text-right">Cortado</th>
                      <th className="py-3 px-3 text-right">Fiscal</th>
                      <th className="py-3 px-3">Justificativa</th>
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
                        <td className="py-3 px-3 font-medium text-slate-900 dark:text-slate-100 max-w-[300px] truncate">
                          <span className="font-mono-num font-bold text-amber-700 dark:text-amber-400">
                            {item.codigo}
                          </span>
                          <span className="text-slate-400 dark:text-slate-500 font-normal mx-1.5">
                            -
                          </span>
                          <span>{item.descricao}</span>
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
                          <div>{item.conferenteNome}</div>
                          {item.cortadorNome && (
                            <div className="text-[11px] text-amber-700 dark:text-amber-400">
                              Corte: {item.cortadorNome}
                            </div>
                          )}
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
