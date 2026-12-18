import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Filter,
  Search,
  Upload,
} from 'lucide-react';
import type { EnrichedStockRow } from '../types/warehouse';

interface AvailabilityCheckViewProps {
  rows: EnrichedStockRow[];
  maxSkuThreshold: number;
  onChangeMaxSku: (val: number) => void;
  onStartCount: (codigo: string) => void;
  onGoToUploads: () => void;
}

type StatusFilter = 'todos' | 'pendentes' | 'conferidos' | 'corte';

export function AvailabilityCheckView({
  rows,
  maxSkuThreshold,
  onChangeMaxSku,
  onStartCount,
  onGoToUploads,
}: AvailabilityCheckViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('todos');
  const [includeAboveLimit, setIncludeAboveLimit] = useState(false);

  // Strict rule: items with Saída (Col. G) === 0 never enter Availability Check
  const activeSaidaRows = useMemo(
    () => rows.filter((r) => r.saida > 0),
    [rows]
  );

  const scopeRows = useMemo(
    () =>
      activeSaidaRows.filter((r) =>
        includeAboveLimit ? true : r.saldoDisponivel <= maxSkuThreshold
      ),
    [activeSaidaRows, includeAboveLimit, maxSkuThreshold]
  );

  const stats = useMemo(() => {
    const toCheck = activeSaidaRows.filter((r) => r.saldoDisponivel <= maxSkuThreshold).length;
    const pending = scopeRows.filter((r) => !r.physicalCount).length;
    const cutsRequired = scopeRows.filter(
      (r) => r.physicalCount && r.physicalCount.totalSkusFisico < r.saida
    ).length;
    return {
      withSaidaTotal: activeSaidaRows.length,
      toCheck,
      pending,
      cutsRequired,
    };
  }, [activeSaidaRows, scopeRows, maxSkuThreshold]);

  const filteredRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return scopeRows
      .filter((r) => {
        if (statusFilter === 'pendentes' && r.physicalCount) return false;
        if (statusFilter === 'conferidos' && !r.physicalCount) return false;
        if (
          statusFilter === 'corte' &&
          (!r.physicalCount || r.physicalCount.totalSkusFisico >= r.saida)
        ) {
          return false;
        }
        if (term) {
          return (
            r.codigo.toLowerCase().includes(term) ||
            r.descricao.toLowerCase().includes(term)
          );
        }
        return true;
      })
      .sort((a, b) => a.saldoDisponivel - b.saldoDisponivel);
  }, [scopeRows, statusFilter, search]);

  function exportCsv() {
    const header =
      'Codigo;Descricao;Entrada_Grade;Saida_ColG;SaldoDisponivel_ColH;Fiscal_020502;Fisico_Contado;Qtd_Cortar;Status\n';
    const lines = filteredRows
      .map((r) => {
        const pc = r.physicalCount;
        const cutQty = pc ? Math.max(0, r.saida - pc.totalSkusFisico) : '';
        const statusText = !pc ? 'pendente' : Number(cutQty) > 0 ? 'cortado' : 'conferido';
        return [
          r.codigo,
          `"${r.descricao.replace(/"/g, '""')}"`,
          r.gradeCadastrada,
          r.saida,
          r.saldoDisponivel,
          r.fiscal ? r.fiscal.fiscalSkuFechado : '',
          pc ? pc.totalSkusFisico : '',
          cutQty,
          statusText,
        ].join(';');
      })
      .join('\n');

    const blob = new Blob(['\uFEFF' + header + lines], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `checagem_disponibilidade_ate_${maxSkuThreshold}sku.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (rows.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
          Nenhum relatório STOCK_PRODUCT carregado
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-md mx-auto">
          Envie o arquivo de grade na guia Relatórios para iniciar a checagem de entrada, saída e
          saldo disponível.
        </p>
        <button
          type="button"
          onClick={onGoToUploads}
          className="mt-5 min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-sm font-semibold rounded-xl hover:bg-slate-800 dark:hover:bg-amber-400 transition-colors"
        >
          <Upload className="w-4 h-4" />
          Atualizar Relatórios
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Compact Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Checagem de Disponibilidade
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Confronto de Entrada, Saída (Col. G &gt; 0), Disponível (Col. H) e Fiscal 02.05.02.
          </p>
        </div>

        <button
          type="button"
          disabled={filteredRows.length === 0}
          onClick={exportCsv}
          className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white text-xs sm:text-sm font-medium rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          Exportar ({filteredRows.length})
        </button>
      </div>

      {/* Streamlined 3-Metric Strip */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4">
          <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
            Até {maxSkuThreshold} SKUs
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono-num text-amber-700 dark:text-amber-400 mt-0.5">
            {stats.toCheck}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4">
          <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
            Pendentes
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono-num text-slate-900 dark:text-white mt-0.5">
            {stats.pending}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4">
          <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
            Alertas Físico &lt; Saída
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono-num text-red-700 dark:text-red-400 mt-0.5">
            {stats.cutsRequired}
          </div>
        </div>
      </div>

      {/* Simplified Filter Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar código ou produto..."
              className="w-full min-h-[44px] pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div className="flex items-center gap-2">
            <label className="inline-flex items-center gap-2 text-xs sm:text-sm text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 min-h-[44px] flex-1 sm:flex-initial">
              <Filter className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
              <span className="whitespace-nowrap">Até</span>
              <input
                type="number"
                min={0}
                max={10000}
                value={maxSkuThreshold}
                onChange={(e) => onChangeMaxSku(Math.max(0, Number(e.target.value) || 0))}
                disabled={includeAboveLimit}
                className="w-16 px-2 py-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono-num text-center text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500 disabled:opacity-50"
              />
              <span className="whitespace-nowrap">SKUs</span>
            </label>

            <button
              type="button"
              onClick={() => setIncludeAboveLimit(!includeAboveLimit)}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium border transition-colors whitespace-nowrap ${
                includeAboveLimit
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {includeAboveLimit ? 'Todos c/ Saída' : 'Acima do limite'}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-xl overflow-x-auto">
          {(
            [
              ['todos', `Todos (${scopeRows.length})`],
              ['pendentes', `Pendentes (${stats.pending})`],
              ['conferidos', `Conferidos (${scopeRows.length - stats.pending})`],
              ['corte', `Cortes (${stats.cutsRequired})`],
            ] as Array<[StatusFilter, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === key
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Empty State */}
      {filteredRows.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center space-y-3">
          <CheckCircle2 className="w-8 h-8 text-emerald-600 dark:text-emerald-400 mx-auto" />
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Nenhum item com saída pendente até {maxSkuThreshold} SKUs
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-lg mx-auto">
              Produtos com Saída = 0 na Coluna G foram ocultados automaticamente.{' '}
              {stats.withSaidaTotal > 0
                ? `Existem ${stats.withSaidaTotal} produto(s) com saída acima de ${maxSkuThreshold} SKUs.`
                : 'Nenhum produto possui saída registrada na Coluna G deste relatório.'}
            </p>
          </div>
          {!includeAboveLimit && stats.withSaidaTotal > 0 && (
            <button
              type="button"
              onClick={() => setIncludeAboveLimit(true)}
              className="min-h-[44px] px-4 py-2 bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-sm font-semibold rounded-xl hover:bg-slate-800 dark:hover:bg-amber-400 transition-colors"
            >
              Ver os {stats.withSaidaTotal} itens com saída &gt; 0
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Desktop Table (lg+ only so tablets stay spacious with cards) */}
          <div className="hidden lg:block bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-600 dark:text-slate-400">
                    <th className="py-3 px-4">Código</th>
                    <th className="py-3 px-4">Produto</th>
                    <th className="py-3 px-4 text-right">Entrada</th>
                    <th className="py-3 px-4 text-right">Saída (Col. G)</th>
                    <th className="py-3 px-4 text-right">
                      <span className="inline-flex items-center gap-1 text-slate-900 dark:text-white">
                        Disponível (Col. H)
                        <ArrowUpDown className="w-3.5 h-3.5" />
                      </span>
                    </th>
                    <th className="py-3 px-4 text-right">Fiscal 02.05.02</th>
                    <th className="py-3 px-4">Conferência</th>
                    <th className="py-3 px-4 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {filteredRows.map((row) => {
                    const pc = row.physicalCount;
                    const cutVsSaida = pc ? Math.max(0, row.saida - pc.totalSkusFisico) : 0;
                    const isCritical = row.saldoDisponivel <= 3;
                    const fiscalSku = row.fiscal?.fiscalSkuFechado;
                    return (
                      <tr
                        key={row.codigo}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 px-4 font-mono-num text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {row.codigo}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-900 dark:text-white max-w-xs truncate">
                          {row.descricao}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num text-slate-600 dark:text-slate-400">
                          {row.gradeCadastrada}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num font-semibold text-slate-900 dark:text-white">
                          {row.saida}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono-num font-bold ${
                            isCritical
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {row.saldoDisponivel}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono-num text-xs font-semibold ${
                            fiscalSku !== undefined && fiscalSku < row.saida
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {fiscalSku !== undefined ? fiscalSku : '—'}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          {!pc ? (
                            <span className="text-slate-500 dark:text-slate-400">Pendente</span>
                          ) : cutVsSaida > 0 ? (
                            <span className="inline-flex items-center gap-1.5 font-semibold text-red-700 dark:text-red-400">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              Cortar {cutVsSaida} · Físico {pc.totalSkusFisico}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              OK · Físico {pc.totalSkusFisico}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => onStartCount(row.codigo)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-semibold rounded-lg hover:bg-slate-800 dark:hover:bg-amber-400 transition-colors whitespace-nowrap"
                          >
                            <ClipboardCheck className="w-3.5 h-3.5" />
                            {pc ? 'Recontar' : 'Conferir'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile & Tablet Responsive Cards (1 col mobile, 2 cols sm/md) */}
          <div className="lg:hidden grid grid-cols-1 sm:grid-cols-2 gap-3">
            {filteredRows.map((row) => {
              const pc = row.physicalCount;
              const cutVsSaida = pc ? Math.max(0, row.saida - pc.totalSkusFisico) : 0;
              const isCritical = row.saldoDisponivel <= 3;
              const fiscalSku = row.fiscal?.fiscalSkuFechado;
              return (
                <div
                  key={row.codigo}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white leading-snug line-clamp-2">
                          <span className="font-mono-num text-amber-700 dark:text-amber-400">
                            {row.codigo}
                          </span>
                          <span className="text-slate-400 dark:text-slate-500 font-normal mx-1">
                            -
                          </span>
                          <span>{row.descricao}</span>
                        </h3>
                        {fiscalSku !== undefined && (
                          <span className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400 block mt-0.5">
                            Fiscal 02.05.02: {fiscalSku}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onStartCount(row.codigo)}
                        className="min-h-[40px] px-3.5 bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-semibold rounded-xl active:scale-[0.98] transition-transform whitespace-nowrap shrink-0"
                      >
                        {pc ? 'Recontar' : 'Conferir'}
                      </button>
                    </div>

                    {/* Entrada · Saída · Disponível Strip */}
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                          Entrada
                        </span>
                        <span className="font-mono-num font-semibold text-slate-900 dark:text-white">
                          {row.gradeCadastrada}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                          Saída (G)
                        </span>
                        <span className="font-mono-num font-bold text-slate-900 dark:text-white">
                          {row.saida}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                          Disp. (H)
                        </span>
                        <span
                          className={`font-mono-num font-bold ${
                            isCritical
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {row.saldoDisponivel}
                        </span>
                      </div>
                    </div>
                  </div>

                  {pc && (
                    <div
                      className={`text-xs font-semibold flex items-center gap-1.5 pt-1 ${
                        cutVsSaida > 0
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {cutVsSaida > 0 ? (
                        <>
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Físico {pc.totalSkusFisico} &lt; Saída {row.saida} · Cortar{' '}
                            {cutVsSaida} SKU(s)
                          </span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Atende saída · Físico {pc.totalSkusFisico}</span>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
