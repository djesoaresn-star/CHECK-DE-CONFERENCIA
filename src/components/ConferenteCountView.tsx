import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Minus,
  PackageCheck,
  Plus,
  RotateCcw,
} from 'lucide-react';
import type {
  CountStatus,
  EnrichedStockRow,
  PhysicalCount,
  TeamMember,
} from '../types/warehouse';
import { calculatePhysicalSkus } from '../utils/csvParsers';

interface ConferenteCountViewProps {
  rows: EnrichedStockRow[];
  selectedCodigo: string | null;
  maxSkuThreshold: number;
  teamMembers: TeamMember[];
  defaultConferenteName: string;
  onGoToAvailability: () => void;
  onGoToDivergences?: () => void;
  onSelectCodigo: (codigo: string) => void;
  onSaveCount: (count: PhysicalCount) => Promise<void>;
}

const MOTIVOS_COMPACTOS = [
  'Falta física',
  'Avaria / Quebra',
  'Recebimento',
  'Vencido / Bloq.',
  'Movimentação',
];

const LAST_CONFERENTE_KEY = 'gradecheck_last_conferente_v1';

export function ConferenteCountView({
  rows,
  selectedCodigo,
  maxSkuThreshold,
  teamMembers,
  defaultConferenteName,
  onGoToAvailability,
  onGoToDivergences,
  onSelectCodigo,
  onSaveCount,
}: ConferenteCountViewProps) {
  const [queueFilter, setQueueFilter] = useState<'pendentes' | 'todos'>('todos');
  const [pallets, setPallets] = useState<number>(0);
  const [lastros, setLastros] = useState<number>(0);
  const [caixas, setCaixas] = useState<number>(0);
  const [motivo, setMotivo] = useState('');
  const [showMotivoInput, setShowMotivoInput] = useState(false);
  const [conferenteNome, setConferenteNome] = useState<string>(() => {
    try {
      return localStorage.getItem(LAST_CONFERENTE_KEY) || defaultConferenteName || 'Conferente';
    } catch {
      return defaultConferenteName || 'Conferente';
    }
  });
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const activeTeam = useMemo(
    () => teamMembers.filter((m) => m.ativo),
    [teamMembers]
  );

  // Only items with Saída (Col. G) > 0 AND Saldo Disponível (Col. H) <= threshold
  const checkItems = useMemo(() => {
    return [...rows]
      .filter((r) => r.saida > 0 && r.saldoDisponivel <= maxSkuThreshold)
      .sort((a, b) => a.saldoDisponivel - b.saldoDisponivel);
  }, [rows, maxSkuThreshold]);

  const doneCount = useMemo(
    () => checkItems.filter((r) => Boolean(r.physicalCount)).length,
    [checkItems]
  );

  const visibleQueue = useMemo(() => {
    if (queueFilter === 'pendentes') {
      return checkItems.filter((r) => !r.physicalCount);
    }
    return checkItems;
  }, [checkItems, queueFilter]);

  const activeRow = useMemo(() => {
    if (selectedCodigo) {
      const found = checkItems.find((r) => r.codigo === selectedCodigo);
      if (found) return found;
    }
    const firstPending = checkItems.find((r) => !r.physicalCount);
    return firstPending || visibleQueue[0] || checkItems[0] || null;
  }, [checkItems, visibleQueue, selectedCodigo]);

  const activeIndex = useMemo(() => {
    if (!activeRow) return -1;
    return checkItems.findIndex((r) => r.codigo === activeRow.codigo);
  }, [checkItems, activeRow]);

  useEffect(() => {
    if (!activeRow) return;
    const existing = activeRow.physicalCount;
    if (existing) {
      setPallets(existing.pallets);
      setLastros(existing.lastros);
      setCaixas(existing.caixas);
      setMotivo(existing.motivo);
      setShowMotivoInput(Boolean(existing.motivo));
      if (existing.conferenteNome) {
        setConferenteNome(existing.conferenteNome);
      }
    } else {
      setPallets(0);
      setLastros(0);
      setCaixas(0);
      setMotivo('');
      setShowMotivoInput(false);
    }
    setSavedNotice(null);
  }, [activeRow?.codigo]);

  useEffect(() => {
    if (conferenteNome.trim()) {
      try {
        localStorage.setItem(LAST_CONFERENTE_KEY, conferenteNome.trim());
      } catch {
        // Ignore
      }
    }
  }, [conferenteNome]);

  if (checkItems.length === 0 || !activeRow) {
    const withSaidaAbove = rows.filter((r) => r.saida > 0).length;
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 text-center max-w-xl mx-auto space-y-4">
        <PackageCheck className="w-10 h-10 text-emerald-600 dark:text-emerald-400 mx-auto" />
        <div className="space-y-1.5">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Nenhum item com saída para conferir até {maxSkuThreshold} SKUs
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Itens com Saída = 0 são ignorados automaticamente.{' '}
            {withSaidaAbove > 0
              ? `Há ${withSaidaAbove} item(ns) com saída acima de ${maxSkuThreshold} SKUs na guia Disponibilidade.`
              : 'Importe o relatório STOCK_PRODUCT atualizado para iniciar a conferência.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onGoToAvailability}
          className="min-h-[44px] px-5 py-2.5 bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-sm font-semibold rounded-xl hover:bg-slate-800 dark:hover:bg-amber-400 transition-colors"
        >
          Ir para Disponibilidade
        </button>
      </div>
    );
  }

  const catalog = activeRow.catalog;
  const fatorPallet = catalog?.fatorPallet ?? 0;
  const fatorLastro = catalog?.lastro ?? 0;
  const fatorSku = catalog?.fatorSku ?? 1;

  const totalSkusFisico = calculatePhysicalSkus(pallets, lastros, caixas, catalog);
  // Target to verify physically: the fiscal/order exit quantity (Saída Col. G)
  const saidaAlvo = activeRow.saida;
  const divergencia = totalSkusFisico - saidaAlvo;
  const qtdCortar = Math.max(0, saidaAlvo - totalSkusFisico);
  const hasShortage = totalSkusFisico < saidaAlvo;
  const hasSurplus = divergencia > 0;

  const fiscalSku = activeRow.fiscal?.fiscalSkuFechado;
  const fiscalBelowSaida = fiscalSku !== undefined && fiscalSku < saidaAlvo;

  const computedStatus: CountStatus = hasShortage
    ? 'cortado'
    : hasSurplus
      ? 'divergente'
      : 'conferido';

  const shouldShowDivergenceBox = hasShortage || hasSurplus || showMotivoInput;

  async function handleSaveAndNext(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRow) return;
    setSaving(true);
    setSavedNotice(null);
    try {
      await onSaveCount({
        codigo: activeRow.codigo,
        descricao: activeRow.descricao,
        pallets,
        lastros,
        caixas,
        totalSkusFisico,
        saldoSistema: saidaAlvo,
        divergencia,
        qtdCortar,
        status: computedStatus,
        motivo: motivo.trim(),
        conferenteNome: conferenteNome.trim() || 'Conferente',
        updatedAtIso: new Date().toISOString(),
      });

      const nextPending = checkItems.find(
        (item) => item.codigo !== activeRow.codigo && !item.physicalCount
      );
      const nextSequential =
        activeIndex >= 0 && activeIndex + 1 < checkItems.length
          ? checkItems[activeIndex + 1]
          : undefined;
      const target = nextPending || nextSequential;

      if (target) {
        onSelectCodigo(target.codigo);
      } else {
        setSavedNotice(
          hasShortage
            ? `Alerta registrado: Físico (${totalSkusFisico}) menor que a Saída (${saidaAlvo}) — faltam ${qtdCortar} SKU(s).`
            : `Contagem salva: ${totalSkusFisico} SKUs atendem a saída (${saidaAlvo}).`
        );
      }
    } finally {
      setSaving(false);
    }
  }

  const progressPct = Math.round((doneCount / checkItems.length) * 100);
  const stepperColsClass =
    fatorPallet > 0 && fatorLastro > 0
      ? 'grid-cols-1 sm:grid-cols-3'
      : fatorPallet > 0 || fatorLastro > 0
        ? 'grid-cols-1 sm:grid-cols-2'
        : 'grid-cols-1';

  return (
    <div className="space-y-3.5 sm:space-y-5 max-w-4xl mx-auto">
      {/* Compact Progress & Queue Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-xs font-bold font-mono-num text-slate-900 dark:text-white whitespace-nowrap">
              {doneCount}/{checkItems.length} conferidos
            </span>
            <div className="w-16 sm:w-28 h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-amber-500 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {doneCount > 0 && onGoToDivergences && (
              <button
                type="button"
                onClick={onGoToDivergences}
                className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 transition-colors whitespace-nowrap"
              >
                Fechar / PDF
              </button>
            )}
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-950 rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => setQueueFilter('pendentes')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                  queueFilter === 'pendentes'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Pendentes ({checkItems.length - doneCount})
              </button>
              <button
                type="button"
                onClick={() => setQueueFilter('todos')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                  queueFilter === 'todos'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Todos ({checkItems.length})
              </button>
            </div>
          </div>
        </div>

        {/* Horizontal Quick SKU Switcher */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {visibleQueue.map((item) => {
            const isSelected = item.codigo === activeRow.codigo;
            const pc = item.physicalCount;
            const itemShortage = pc ? pc.totalSkusFisico < item.saida : false;
            return (
              <button
                key={item.codigo}
                type="button"
                onClick={() => onSelectCodigo(item.codigo)}
                className={`min-h-[36px] px-2.5 py-1 rounded-xl text-xs font-mono-num border transition-colors whitespace-nowrap shrink-0 ${
                  isSelected
                    ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 border-slate-900 dark:border-amber-500 font-bold'
                    : itemShortage
                      ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800'
                      : pc
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                        : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                }`}
              >
                {item.codigo} · Saída {item.saida}
              </button>
            );
          })}
        </div>
      </div>

      {/* Focused Counting Card */}
      <form
        onSubmit={handleSaveAndNext}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4"
      >
        {/* Product Header + Prev/Next */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-mono-num font-semibold text-amber-700 dark:text-amber-400">
              Item {activeIndex + 1} de {checkItems.length}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={activeIndex <= 0}
                onClick={() => activeIndex > 0 && onSelectCodigo(checkItems[activeIndex - 1].codigo)}
                aria-label="Item anterior"
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={activeIndex < 0 || activeIndex >= checkItems.length - 1}
                onClick={() =>
                  activeIndex < checkItems.length - 1 &&
                  onSelectCodigo(checkItems[activeIndex + 1].codigo)
                }
                aria-label="Próximo item"
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug">
            <span className="font-mono-num text-amber-700 dark:text-amber-400">
              {activeRow.codigo}
            </span>
            <span className="text-slate-400 dark:text-slate-500 font-normal mx-1.5">-</span>
            <span>{activeRow.descricao}</span>
          </h2>

          <div className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
            {fatorPallet > 0 || fatorLastro > 0
              ? `1 Pallet = ${fatorPallet} cx · 1 Lastro = ${fatorLastro} cx · Fator SKU: ${fatorSku}`
              : `Contagem direta em ${activeRow.unidadeMedida} / SKU (Pallet e Lastro não cadastrados)`}
          </div>
        </div>

        {/* Entrada · Saída · Disponível + Fiscal 02.05.02 Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
          <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-2.5 sm:p-3">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Entrada (Grade)</div>
            <div className="text-base sm:text-lg font-bold font-mono-num text-slate-900 dark:text-white">
              {activeRow.gradeCadastrada}
            </div>
          </div>
          <div className="bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-xl p-2.5 sm:p-3">
            <div className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
              Saída
            </div>
            <div className="text-base sm:text-lg font-bold font-mono-num text-amber-900 dark:text-amber-400">
              {saidaAlvo}
            </div>
          </div>
          <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-2.5 sm:p-3">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Disponível</div>
            <div className="text-base sm:text-lg font-bold font-mono-num text-slate-900 dark:text-white">
              {activeRow.saldoDisponivel}
            </div>
          </div>
          <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-2.5 sm:p-3">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Fiscal 02.05.02</div>
            <div
              className={`text-base sm:text-lg font-bold font-mono-num ${
                fiscalBelowSaida
                  ? 'text-red-700 dark:text-red-400'
                  : 'text-slate-900 dark:text-white'
              }`}
            >
              {fiscalSku !== undefined ? `${fiscalSku}` : '—'}
            </div>
          </div>
        </div>

        {/* Live Comparison Alert: Físico Contado vs Saída */}
        <div
          className={`rounded-xl p-3.5 sm:p-4 border flex items-center justify-between gap-3 ${
            hasShortage
              ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900/80'
              : hasSurplus
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/70'
                : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/70'
          }`}
        >
          <div className="flex items-center gap-4 sm:gap-6">
            <div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400">Saída Exigida</div>
              <div className="text-xl sm:text-2xl font-bold font-mono-num text-slate-900 dark:text-white">
                {saidaAlvo}
              </div>
            </div>
            <div className="h-8 w-px bg-black/10 dark:bg-white/10" />
            <div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400">Físico Contado</div>
              <div className="text-xl sm:text-2xl font-bold font-mono-num text-slate-900 dark:text-white">
                {totalSkusFisico}
              </div>
            </div>
          </div>

          <div className="text-right">
            {hasShortage ? (
              <>
                <div className="inline-flex items-center gap-1.5 text-red-700 dark:text-red-400 font-bold text-sm sm:text-base">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Cortar {qtdCortar} SKU(s)</span>
                </div>
                <div className="text-[11px] text-red-700/80 dark:text-red-300">
                  Físico menor que a saída
                </div>
              </>
            ) : (
              <>
                <div className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-bold text-sm sm:text-base">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{hasSurplus ? `Atende (+${divergencia})` : 'Atende Saída'}</span>
                </div>
                <div className="text-[11px] text-emerald-700/80 dark:text-emerald-300">
                  Estoque físico cobre saída
                </div>
              </>
            )}
          </div>
        </div>

        {/* Touch Steppers — Completely empty when 0 (no 0 text inside inputs!) */}
        <div className={`grid ${stepperColsClass} gap-2.5 sm:gap-3`}>
          {fatorPallet > 0 && (
            <StepperField
              label="Pallets"
              hint={`× ${fatorPallet} SKUs`}
              value={pallets}
              onChange={setPallets}
            />
          )}
          {fatorLastro > 0 && (
            <StepperField
              label="Lastros"
              hint={`× ${fatorLastro} SKUs`}
              value={lastros}
              onChange={setLastros}
            />
          )}
          <StepperField
            label="Caixas / SKUs"
            hint="× 1 SKU fechado"
            value={caixas}
            onChange={setCaixas}
          />
        </div>

        {(pallets > 0 || lastros > 0 || caixas > 0) && (
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono-num">
              Fórmula: ({pallets}×{fatorPallet}) + ({lastros}×{fatorLastro}) + {caixas} ={' '}
              <strong className="text-slate-900 dark:text-white">{totalSkusFisico}</strong>
            </span>
            <button
              type="button"
              onClick={() => {
                setPallets(0);
                setLastros(0);
                setCaixas(0);
              }}
              className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 dark:hover:text-white font-medium"
            >
              <RotateCcw className="w-3 h-3" />
              Limpar
            </button>
          </div>
        )}

        {/* Progressive Disclosure: Divergence Motivo */}
        {shouldShowDivergenceBox ? (
          <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {hasShortage ? 'Motivo da Falta / Corte' : 'Observação (opcional)'}
              </label>
              {!hasShortage && !hasSurplus && (
                <button
                  type="button"
                  onClick={() => setShowMotivoInput(false)}
                  className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  Ocultar
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {MOTIVOS_COMPACTOS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMotivo(motivo === m ? '' : m)}
                  className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                    motivo === m
                      ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 border-slate-900 dark:border-amber-500 font-semibold'
                      : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              maxLength={300}
              placeholder="Rua, lote ou observação rápida..."
              className="w-full min-h-[42px] px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowMotivoInput(true)}
            className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
          >
            + Adicionar observação opcional
          </button>
        )}

        {/* Compact Conferente Selector */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">Conferente:</span>
          {activeTeam.length > 0 ? (
            <select
              value={conferenteNome}
              onChange={(e) => setConferenteNome(e.target.value)}
              className="flex-1 min-w-0 min-h-[40px] px-2.5 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
            >
              {activeTeam.map((m) => (
                <option key={m.id} value={m.nome}>
                  {m.nome}
                </option>
              ))}
              {!activeTeam.some((m) => m.nome === conferenteNome) && conferenteNome && (
                <option value={conferenteNome}>{conferenteNome}</option>
              )}
            </select>
          ) : (
            <input
              type="text"
              required
              value={conferenteNome}
              onChange={(e) => setConferenteNome(e.target.value)}
              maxLength={120}
              className="flex-1 min-w-0 min-h-[40px] px-2.5 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          )}
        </div>

        {savedNotice && (
          <div
            role="status"
            className={`p-3 rounded-xl border text-xs sm:text-sm flex items-center gap-2 ${
              hasShortage
                ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-900 dark:text-red-200'
                : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
            }`}
          >
            {hasShortage ? (
              <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            )}
            <span>{savedNotice}</span>
          </div>
        )}

        {/* Single Clear Primary CTA */}
        <button
          type="submit"
          disabled={saving}
          className={`w-full min-h-[50px] inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-bold rounded-xl disabled:opacity-50 active:scale-[0.99] transition-all ${
            hasShortage
              ? 'bg-red-600 hover:bg-red-700 text-white'
              : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
          }`}
        >
          <span>
            {saving
              ? 'Salvando...'
              : hasShortage
                ? `Gerar Alerta (Cortar ${qtdCortar}) e Próximo`
                : 'Confirmar e Próximo Item'}
          </span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}

interface StepperFieldProps {
  label: string;
  hint: string;
  value: number;
  onChange: (next: number) => void;
}

function StepperField({ label, hint, value, onChange }: StepperFieldProps) {
  return (
    <div className="min-w-0 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-2">
      <div className="flex items-center justify-between gap-1">
        <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
          {label}
        </span>
        <span className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400 shrink-0">
          {hint}
        </span>
      </div>
      <div className="flex items-center gap-1.5 min-w-0">
        <button
          type="button"
          disabled={value <= 0}
          onClick={() => onChange(Math.max(0, value - 1))}
          aria-label={`Diminuir ${label}`}
          className="min-h-[48px] min-w-[48px] inline-flex items-center justify-center rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 transition-colors shrink-0"
        >
          <Minus className="w-4 h-4" />
        </button>
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          value={value === 0 ? '' : String(value)}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '');
            if (!digits) {
              onChange(0);
              return;
            }
            onChange(Math.min(100000, parseInt(digits, 10)));
          }}
          aria-label={label}
          className="w-full min-w-0 min-h-[48px] text-center font-mono-num text-xl font-bold text-slate-900 dark:text-white bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
        />
        <button
          type="button"
          onClick={() => onChange(value + 1)}
          aria-label={`Aumentar ${label}`}
          className="min-h-[48px] min-w-[48px] inline-flex items-center justify-center rounded-xl bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 transition-colors shrink-0"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
