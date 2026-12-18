import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Lock,
  Trash2,
} from 'lucide-react';
import type { CountStatus, PhysicalCount } from '../types/warehouse';

interface DivergencesViewProps {
  counts: PhysicalCount[];
  onEditCount: (codigo: string) => void;
  onUpdateStatus: (count: PhysicalCount, nextStatus: CountStatus) => Promise<void>;
  onDeleteCount: (codigo: string) => Promise<void>;
}

type FilterMode = 'todos' | 'corte' | 'divergente' | 'conferido' | 'fechado';

export function DivergencesView({
  counts,
  onEditCount,
  onUpdateStatus,
  onDeleteCount,
}: DivergencesViewProps) {
  const [filter, setFilter] = useState<FilterMode>('todos');

  const summary = useMemo(() => {
    const totalCortar = counts.reduce((acc, c) => acc + c.qtdCortar, 0);
    const itemsComCorte = counts.filter((c) => c.qtdCortar > 0).length;
    const itemsDivergentes = counts.filter((c) => c.divergencia !== 0).length;
    const itemsOk = counts.filter((c) => c.divergencia === 0).length;
    return { totalCortar, itemsComCorte, itemsDivergentes, itemsOk };
  }, [counts]);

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

  function exportCortesCsv() {
    const header =
      'Codigo;Descricao;Pallets;Lastros;Caixas;Fisico_SKU;Saldo_Sistema;Divergencia;Qtd_Cortar;Status;Motivo;Conferente\n';
    const lines = filtered
      .map((c) =>
        [
          c.codigo,
          `"${c.descricao.replace(/"/g, '""')}"`,
          c.pallets,
          c.lastros,
          c.caixas,
          c.totalSkusFisico,
          c.saldoSistema,
          c.divergencia,
          c.qtdCortar,
          c.status,
          `"${c.motivo.replace(/"/g, '""')}"`,
          `"${c.conferenteNome.replace(/"/g, '""')}"`,
        ].join(';')
      )
      .join('\n');

    const blob = new Blob(['\uFEFF' + header + lines], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'divergencias_e_cortes_armazem.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Divergências e Alertas de Corte
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Acompanhe as faltas físicas identificadas pelo conferente e exporte a relação de cortes
            antes do faturamento.
          </p>
        </div>

        <button
          type="button"
          disabled={filtered.length === 0}
          onClick={exportCortesCsv}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-sm font-semibold rounded-xl hover:bg-slate-800 dark:hover:bg-amber-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          Exportar Cortes ({filtered.length})
        </button>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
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
            Conferidos OK
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono-num text-emerald-700 dark:text-emerald-400 mt-0.5">
            {summary.itemsOk}
          </div>
        </div>
      </div>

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
            Realize contagens na guia Conferente para visualizar divergências e alertas de corte.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const isLocked = item.status === 'fechado';
            return (
              <div
                key={item.codigo}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white leading-snug">
                    <span className="font-mono-num text-amber-700 dark:text-amber-400">
                      {item.codigo}
                    </span>
                    <span className="text-slate-400 dark:text-slate-500 font-normal mx-1.5">-</span>
                    <span>{item.descricao}</span>
                  </h3>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>Conferente: {item.conferenteNome}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num">
                      {item.pallets}P / {item.lastros}L / {item.caixas}Cx
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-sm pt-1 text-slate-700 dark:text-slate-300">
                    <span>
                      Saída Exigida:{' '}
                      <strong className="font-mono-num text-slate-900 dark:text-white">
                        {item.saldoSistema}
                      </strong>
                    </span>
                    <span>
                      Físico:{' '}
                      <strong className="font-mono-num text-slate-900 dark:text-white">
                        {item.totalSkusFisico}
                      </strong>
                    </span>
                    {item.qtdCortar > 0 ? (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-red-700 dark:text-red-400">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        Cortar {item.qtdCortar} SKU(s)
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
                      onClick={() => onUpdateStatus(item, 'fechado')}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-semibold rounded-xl hover:bg-slate-800 dark:hover:bg-amber-400 transition-colors whitespace-nowrap"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      Fechar p/ Faturamento
                    </button>
                  )}

                  {isLocked && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-400">
                      <Lock className="w-3.5 h-3.5" />
                      Fechado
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
    </div>
  );
}
