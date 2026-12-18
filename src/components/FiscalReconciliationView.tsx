import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileWarning,
  Search,
  Upload,
} from 'lucide-react';
import type { FiscalComparisonRow, FiscalItem, StockItem } from '../types/warehouse';

interface FiscalReconciliationViewProps {
  stockItems: StockItem[];
  fiscalItems: FiscalItem[];
  onGoToUploads: () => void;
}

type FiscalFilter = 'todos' | 'ruptura_fiscal' | 'saldo_negativo' | 'sem_fiscal' | 'conciliado';

export function FiscalReconciliationView({
  stockItems,
  fiscalItems,
  onGoToUploads,
}: FiscalReconciliationViewProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FiscalFilter>('todos');
  const [compareTarget, setCompareTarget] = useState<'grade' | 'disponivel'>('grade');

  const comparisonRows = useMemo<FiscalComparisonRow[]>(() => {
    const stockMap = new Map<string, StockItem>();
    stockItems.forEach((s) => stockMap.set(s.codigo, s));

    const fiscalMap = new Map<string, FiscalItem>();
    fiscalItems.forEach((f) => fiscalMap.set(f.codigo, f));

    const allCodes = new Set<string>([...stockMap.keys(), ...fiscalMap.keys()]);
    const result: FiscalComparisonRow[] = [];

    allCodes.forEach((codigo) => {
      const s = stockMap.get(codigo);
      const f = fiscalMap.get(codigo);

      const gradeCadastrada = s?.gradeCadastrada ?? 0;
      const reserva = s?.reserva ?? 0;
      const saida = s?.saida ?? 0;
      const saldoDisponivelGrade = s?.saldoDisponivel ?? 0;

      const fiscalSkuFechado = f?.fiscalSkuFechado ?? 0;
      const transitoSku = f?.transitoSku ?? 0;
      const saldoAtualFiscalSku = f?.saldoAtualSku ?? 0;
      const rawFiscalDisponivel = f?.rawDisponivel ?? '—';

      const diferencaVsGrade = fiscalSkuFechado - gradeCadastrada;
      const diferencaVsDisponivel = fiscalSkuFechado - saldoDisponivelGrade;
      const activeDiff =
        compareTarget === 'grade' ? diferencaVsGrade : diferencaVsDisponivel;

      let statusFiscal: FiscalComparisonRow['statusFiscal'] = 'conciliado';
      if (!f && s) {
        statusFiscal = 'sem_fiscal';
      } else if (!s && f) {
        statusFiscal = fiscalSkuFechado < 0 ? 'saldo_negativo' : 'sem_grade';
      } else if (fiscalSkuFechado < 0) {
        statusFiscal = 'saldo_negativo';
      } else if (activeDiff < 0) {
        statusFiscal = 'ruptura_fiscal';
      }

      result.push({
        codigo,
        descricao: s?.descricao || f?.descricao || '',
        unidade: s?.unidadeMedida || f?.unidade || 'cx',
        gradeCadastrada,
        reserva,
        saida,
        saldoDisponivelGrade,
        rawFiscalDisponivel,
        fiscalSkuFechado,
        transitoSku,
        saldoAtualFiscalSku,
        diferencaVsGrade,
        diferencaVsDisponivel,
        statusFiscal,
      });
    });

    return result.sort((a, b) => {
      const aDiff = compareTarget === 'grade' ? a.diferencaVsGrade : a.diferencaVsDisponivel;
      const bDiff = compareTarget === 'grade' ? b.diferencaVsGrade : b.diferencaVsDisponivel;
      return aDiff - bDiff;
    });
  }, [stockItems, fiscalItems, compareTarget]);

  const stats = useMemo(() => {
    const rupturas = comparisonRows.filter((r) => r.statusFiscal === 'ruptura_fiscal').length;
    const negativos = comparisonRows.filter((r) => r.statusFiscal === 'saldo_negativo').length;
    const semFiscal = comparisonRows.filter((r) => r.statusFiscal === 'sem_fiscal').length;
    const conciliados = comparisonRows.filter((r) => r.statusFiscal === 'conciliado').length;
    return { rupturas, negativos, semFiscal, conciliados };
  }, [comparisonRows]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return comparisonRows.filter((r) => {
      if (filter !== 'todos' && r.statusFiscal !== filter) return false;
      if (term) {
        return (
          r.codigo.toLowerCase().includes(term) ||
          r.descricao.toLowerCase().includes(term)
        );
      }
      return true;
    });
  }, [comparisonRows, filter, search]);

  function exportFiscalCsv() {
    const header =
      'Codigo;Descricao;Unidade;Grade_Lancada;Reserva;Saida;Disp_Grade;ColunaL_Bruto;Fiscal_SKU_Fechado;Transito;Diferenca_vs_Alvo;Status_Fiscal\n';
    const lines = filtered
      .map((r) => {
        const diff = compareTarget === 'grade' ? r.diferencaVsGrade : r.diferencaVsDisponivel;
        return [
          r.codigo,
          `"${r.descricao.replace(/"/g, '""')}"`,
          r.unidade,
          r.gradeCadastrada,
          r.reserva,
          r.saida,
          r.saldoDisponivelGrade,
          r.rawFiscalDisponivel,
          r.fiscalSkuFechado,
          r.transitoSku,
          diff,
          r.statusFiscal,
        ].join(';');
      })
      .join('\n');

    const blob = new Blob(['\uFEFF' + header + lines], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'conciliacao_fiscal_02_05_02.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  if (fiscalItems.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center">
        <FileWarning className="w-8 h-8 text-slate-400 mx-auto mb-3" />
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
          Relatório Fiscal 02.05.02 não carregado
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-md mx-auto">
          Envie o arquivo 02.05.02 na guia Atualizar Relatórios para validar se a quantidade lançada
          na grade possui lastro na Coluna L (SKU fechado).
        </p>
        <button
          type="button"
          onClick={onGoToUploads}
          className="mt-5 min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-sm font-semibold rounded-xl hover:bg-slate-800 dark:hover:bg-amber-400 transition-colors"
        >
          <Upload className="w-4 h-4" />
          Atualizar Relatório 02.05.02
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Conciliação Fiscal 02.05.02 (Coluna L)
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Extração exclusiva do SKU fechado da Coluna L (ex.:{' '}
            <span className="font-mono-num">02/01 → 2</span>) para garantir que a grade lançada
            tenha cobertura fiscal no fechamento.
          </p>
        </div>

        <button
          type="button"
          disabled={filtered.length === 0}
          onClick={exportFiscalCsv}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-sm font-semibold rounded-xl hover:bg-slate-800 dark:hover:bg-amber-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          Exportar Conciliação ({filtered.length})
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4">
          <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
            Ruptura Fiscal
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono-num text-red-700 dark:text-red-400 mt-0.5">
            {stats.rupturas}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4">
          <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
            Negativos Col. L
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono-num text-red-700 dark:text-red-400 mt-0.5">
            {stats.negativos}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4">
          <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
            Sem 02.05.02
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono-num text-amber-700 dark:text-amber-400 mt-0.5">
            {stats.semFiscal}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4">
          <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
            Conciliados
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono-num text-emerald-700 dark:text-emerald-400 mt-0.5">
            {stats.conciliados}
          </div>
        </div>
      </div>

      {/* Filters & Target Switch */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar produto na conciliação fiscal..."
              className="w-full min-h-[44px] pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-xl shrink-0">
            <button
              type="button"
              onClick={() => setCompareTarget('grade')}
              className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                compareTarget === 'grade'
                  ? 'bg-white dark:bg-amber-500 text-slate-900 dark:text-slate-950 font-semibold shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Fiscal vs Grade Lançada
            </button>
            <button
              type="button"
              onClick={() => setCompareTarget('disponivel')}
              className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                compareTarget === 'disponivel'
                  ? 'bg-white dark:bg-amber-500 text-slate-900 dark:text-slate-950 font-semibold shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Fiscal vs Disp. Grade
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-xl overflow-x-auto">
          {(
            [
              ['todos', `Todos (${comparisonRows.length})`],
              ['ruptura_fiscal', `Ruptura Fiscal (${stats.rupturas})`],
              ['saldo_negativo', `Negativos (${stats.negativos})`],
              ['sem_fiscal', `Sem 02.05.02 (${stats.semFiscal})`],
              ['conciliado', `Conciliados (${stats.conciliados})`],
            ] as Array<[FiscalFilter, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                filter === key
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Desktop Table */}
      <div className="hidden lg:block bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-600 dark:text-slate-400">
                <th className="py-3 px-4">Código</th>
                <th className="py-3 px-4">Produto</th>
                <th className="py-3 px-4 text-right">Grade Lançada</th>
                <th className="py-3 px-4 text-right">Disp. Grade</th>
                <th className="py-3 px-4 text-right">Col. L Bruto</th>
                <th className="py-3 px-4 text-right">Fiscal SKU Fechado</th>
                <th className="py-3 px-4 text-right">Trânsito</th>
                <th className="py-3 px-4 text-right">Diferença</th>
                <th className="py-3 px-4">Situação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {filtered.map((row) => {
                const diff =
                  compareTarget === 'grade' ? row.diferencaVsGrade : row.diferencaVsDisponivel;
                return (
                  <tr
                    key={row.codigo}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono-num text-xs font-medium text-slate-700 dark:text-slate-300">
                      {row.codigo}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900 dark:text-white max-w-xs truncate">
                      {row.descricao}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-slate-900 dark:text-white font-semibold">
                      {row.gradeCadastrada}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-slate-600 dark:text-slate-400">
                      {row.saldoDisponivelGrade}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-xs text-slate-500 dark:text-slate-400">
                      {row.rawFiscalDisponivel}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-bold text-slate-900 dark:text-white">
                      {row.fiscalSkuFechado}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-slate-600 dark:text-slate-400">
                      {row.transitoSku}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono-num font-bold ${
                        diff < 0
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {diff > 0 ? `+${diff}` : diff}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <FiscalStatusText status={row.statusFiscal} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile & Tablet Cards */}
      <div className="lg:hidden grid grid-cols-1 sm:grid-cols-2 gap-3">
        {filtered.map((row) => {
          const diff =
            compareTarget === 'grade' ? row.diferencaVsGrade : row.diferencaVsDisponivel;
          return (
            <div
              key={row.codigo}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                    <span className="font-mono-num text-amber-700 dark:text-amber-400">
                      {row.codigo}
                    </span>
                    <span className="text-slate-400 dark:text-slate-500 font-normal mx-1">-</span>
                    <span>{row.descricao}</span>
                  </h3>
                </div>
                <div
                  className={`text-lg font-bold font-mono-num shrink-0 ${
                    diff < 0
                      ? 'text-red-700 dark:text-red-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {diff > 0 ? `+${diff}` : diff}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Grade</div>
                  <div className="font-mono-num font-semibold text-slate-900 dark:text-white">
                    {row.gradeCadastrada}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Fiscal Col. L</div>
                  <div className="font-mono-num font-semibold text-slate-900 dark:text-white">
                    {row.fiscalSkuFechado}{' '}
                    <span className="text-slate-400 font-normal">({row.rawFiscalDisponivel})</span>
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Trânsito</div>
                  <div className="font-mono-num font-semibold text-slate-900 dark:text-white">
                    {row.transitoSku}
                  </div>
                </div>
              </div>

              <div className="pt-1 text-xs">
                <FiscalStatusText status={row.statusFiscal} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function FiscalStatusText({ status }: { status: FiscalComparisonRow['statusFiscal'] }) {
  if (status === 'ruptura_fiscal') {
    return (
      <span className="inline-flex items-center gap-1.5 font-medium text-red-700 dark:text-red-400">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        Grade maior que Fiscal
      </span>
    );
  }
  if (status === 'saldo_negativo') {
    return (
      <span className="inline-flex items-center gap-1.5 font-medium text-red-700 dark:text-red-400">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        Saldo Fiscal negativo
      </span>
    );
  }
  if (status === 'sem_fiscal') {
    return (
      <span className="inline-flex items-center gap-1.5 font-medium text-amber-700 dark:text-amber-400">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        Sem registro na 02.05.02
      </span>
    );
  }
  if (status === 'sem_grade') {
    return (
      <span className="text-slate-500 dark:text-slate-400">Apenas no Fiscal (fora da Grade)</span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
      Lastro Fiscal OK
    </span>
  );
}
