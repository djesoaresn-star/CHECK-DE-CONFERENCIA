import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  AlertTriangle,
  ChevronRight,
  ClipboardCheck,
  FileSpreadsheet,
  FolderPlus,
  FolderUp,
  ListChecks,
  LogIn,
  LogOut,
  Menu,
  Moon,
  PackageSearch,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Sun,
  X,
} from 'lucide-react';
import { AvailabilityCheckView } from './components/AvailabilityCheckView';
import { CadastrosView } from './components/CadastrosView';
import { ConferenteCountView } from './components/ConferenteCountView';
import { DivergencesView } from './components/DivergencesView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FiscalReconciliationView } from './components/FiscalReconciliationView';
import { UploadReportsView } from './components/UploadReportsView';
import { auth, googleProvider } from './lib/firebase';
import {
  deletePhysicalCount,
  deleteSingleCatalogItem,
  deleteSingleStockItem,
  deleteTeamMember,
  ensureUserAndWarehouse,
  fetchWarehouseDatasets,
  saveBrandingSetting,
  saveCatalogDataset,
  saveFiscalDataset,
  saveStockDataset,
  subscribePhysicalCounts,
  updateWarehouseSettings,
  upsertPhysicalCount,
  upsertSingleCatalogItem,
  upsertSingleStockItem,
  upsertTeamMember,
} from './services/warehouseService';
import type {
  ActiveTab,
  BrandingSetting,
  CatalogItem,
  CountStatus,
  EnrichedStockRow,
  FiscalItem,
  PhysicalCount,
  StockItem,
  TeamMember,
  WarehouseMeta,
} from './types/warehouse';
import { loadBundledSampleData, SAMPLE_FILES } from './utils/sampleLoader';

const DEFAULT_META: WarehouseMeta = {
  id: 'local_preview',
  ownerId: 'local',
  name: 'Armazém Ambev',
  maxSkuThreshold: 10,
  onlyWithSaida: true,
  stockCount: 0,
  cadastroCount: 0,
  fiscalCount: 0,
};

const DEFAULT_BRANDING: BrandingSetting = {
  companyName: 'Distribuidora Ambev',
  unitCode: 'CDD PRINCIPAL',
  logoDataUrl: '',
};

const BRANDING_CACHE_KEY = 'gradecheck_branding_v1';
const TEAM_CACHE_KEY = 'gradecheck_team_v1';
const THEME_CACHE_KEY = 'gradecheck_theme_v1';

function readCachedBranding(): BrandingSetting {
  try {
    const raw = localStorage.getItem(BRANDING_CACHE_KEY);
    if (!raw) return DEFAULT_BRANDING;
    const parsed = JSON.parse(raw) as Partial<BrandingSetting>;
    return {
      companyName: parsed.companyName || DEFAULT_BRANDING.companyName,
      unitCode: parsed.unitCode || DEFAULT_BRANDING.unitCode,
      logoDataUrl: parsed.logoDataUrl || '',
    };
  } catch {
    return DEFAULT_BRANDING;
  }
}

function readCachedTeam(): TeamMember[] {
  try {
    const raw = localStorage.getItem(TEAM_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function BrandLogo({
  branding,
  sizeClass = 'w-9 h-9',
}: {
  branding: BrandingSetting;
  sizeClass?: string;
}) {
  if (branding.logoDataUrl) {
    return (
      <img
        src={branding.logoDataUrl}
        alt={branding.companyName || 'Logo da empresa'}
        referrerPolicy="no-referrer"
        className={`${sizeClass} rounded-full object-cover bg-white border border-slate-200 dark:border-slate-700 shrink-0`}
      />
    );
  }
  const initial = (branding.companyName || 'G').trim().charAt(0).toUpperCase() || 'G';
  return (
    <div
      className={`${sizeClass} rounded-full bg-white text-slate-900 font-bold text-sm flex items-center justify-center border border-slate-200 shrink-0`}
    >
      {initial}
    </div>
  );
}

function WarehouseApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_CACHE_KEY) === 'dark';
    } catch {
      return false;
    }
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [sidebarSearch, setSidebarSearch] = useState('');

  const [meta, setMeta] = useState<WarehouseMeta>(DEFAULT_META);
  const [branding, setBranding] = useState<BrandingSetting>(readCachedBranding);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>(readCachedTeam);
  const [catalogItems, setCatalogItems] = useState<CatalogItem[]>([]);
  const [stockItems, setStockItems] = useState<StockItem[]>([]);
  const [fiscalItems, setFiscalItems] = useState<FiscalItem[]>([]);
  const [countsMap, setCountsMap] = useState<Record<string, PhysicalCount>>({});

  const [activeTab, setActiveTab] = useState<ActiveTab>('disponibilidade');
  const [selectedCodigo, setSelectedCodigo] = useState<string | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem(THEME_CACHE_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage quota errors
    }
  }, [darkMode]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        setDemoMode(false);
      }
    });
    return unsub;
  }, []);

  // Load Firestore data only when authenticated
  useEffect(() => {
    if (!authReady || !user) return;
    let active = true;
    let unsubCounts: (() => void) | undefined;

    async function initWorkspace(currentUser: User) {
      setLoadingData(true);
      try {
        const whMeta = await ensureUserAndWarehouse(currentUser);
        if (!active) return;
        setMeta(whMeta);

        const datasets = await fetchWarehouseDatasets(whMeta.id, currentUser.uid);
        if (!active) return;

        if (datasets.branding) {
          setBranding(datasets.branding);
          try {
            localStorage.setItem(BRANDING_CACHE_KEY, JSON.stringify(datasets.branding));
          } catch {
            // Ignore
          }
        }
        setTeamMembers(datasets.teamMembers);

        // If brand new warehouse with no reports yet, auto-seed the 3 bundled Ambev reports once
        if (
          datasets.stock.length === 0 &&
          datasets.catalog.length === 0 &&
          datasets.fiscal.length === 0
        ) {
          const sample = await loadBundledSampleData();
          if (!active) return;
          const nowIso = new Date().toISOString();
          setCatalogItems(sample.catalog);
          setStockItems(sample.stock);
          setFiscalItems(sample.fiscal);
          await Promise.all([
            saveCatalogDataset(
              whMeta.id,
              currentUser.uid,
              sample.catalog,
              SAMPLE_FILES.cadastro.name,
              nowIso
            ),
            saveStockDataset(
              whMeta.id,
              currentUser.uid,
              sample.stock,
              [],
              SAMPLE_FILES.stock.name,
              nowIso
            ),
            saveFiscalDataset(
              whMeta.id,
              currentUser.uid,
              sample.fiscal,
              [],
              SAMPLE_FILES.fiscal.name,
              nowIso
            ),
          ]);
          if (active) {
            setMeta((prev) => ({
              ...prev,
              cadastroFileName: SAMPLE_FILES.cadastro.name,
              stockFileName: SAMPLE_FILES.stock.name,
              fiscalFileName: SAMPLE_FILES.fiscal.name,
              cadastroUpdatedAt: nowIso,
              stockUpdatedAt: nowIso,
              fiscalUpdatedAt: nowIso,
              cadastroCount: sample.catalog.length,
              stockCount: sample.stock.length,
              fiscalCount: sample.fiscal.length,
            }));
          }
        } else {
          setCatalogItems(datasets.catalog);
          setStockItems(datasets.stock);
          setFiscalItems(datasets.fiscal);
        }

        unsubCounts = subscribePhysicalCounts(whMeta.id, currentUser.uid, (nextCounts) => {
          if (active) setCountsMap(nextCounts);
        });
      } finally {
        if (active) setLoadingData(false);
      }
    }

    initWorkspace(user);
    return () => {
      active = false;
      if (unsubCounts) unsubCounts();
    };
  }, [authReady, user]);

  async function enterDemoMode() {
    setLoadingData(true);
    try {
      const sample = await loadBundledSampleData();
      const nowIso = new Date().toISOString();
      setCatalogItems(sample.catalog);
      setStockItems(sample.stock);
      setFiscalItems(sample.fiscal);
      setMeta({
        ...DEFAULT_META,
        cadastroFileName: SAMPLE_FILES.cadastro.name,
        stockFileName: SAMPLE_FILES.stock.name,
        fiscalFileName: SAMPLE_FILES.fiscal.name,
        cadastroUpdatedAt: nowIso,
        stockUpdatedAt: nowIso,
        fiscalUpdatedAt: nowIso,
        cadastroCount: sample.catalog.length,
        stockCount: sample.stock.length,
        fiscalCount: sample.fiscal.length,
      });
      setDemoMode(true);
    } finally {
      setLoadingData(false);
    }
  }

  async function handleGoogleLogin() {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Não foi possível concluir o login com Google.'
      );
    }
  }

  async function handleSignOut() {
    await signOut(auth);
    setCatalogItems([]);
    setStockItems([]);
    setFiscalItems([]);
    setCountsMap({});
    setDemoMode(false);
    setMeta(DEFAULT_META);
  }

  const enrichedRows = useMemo<EnrichedStockRow[]>(() => {
    const catMap = new Map<string, CatalogItem>();
    catalogItems.forEach((c) => catMap.set(c.codigo, c));

    const fiscalMap = new Map<string, FiscalItem>();
    fiscalItems.forEach((f) => fiscalMap.set(f.codigo, f));

    return stockItems.map((s) => ({
      ...s,
      catalog: catMap.get(s.codigo),
      fiscal: fiscalMap.get(s.codigo),
      physicalCount: countsMap[s.codigo],
    }));
  }, [stockItems, catalogItems, fiscalItems, countsMap]);

  const countsList = useMemo(() => {
    const stockMap = new Map<string, StockItem>();
    stockItems.forEach((s) => stockMap.set(s.codigo, s));

    return Object.values(countsMap).map((c) => {
      const s = stockMap.get(c.codigo);
      if (s && s.saida > 0) {
        const qtdCortar = Math.max(0, s.saida - c.totalSkusFisico);
        const divergencia = c.totalSkusFisico - s.saida;
        return {
          ...c,
          saldoSistema: s.saida,
          divergencia,
          qtdCortar,
          status:
            c.status === 'fechado'
              ? 'fechado'
              : qtdCortar > 0
                ? 'cortado'
                : divergencia > 0
                  ? 'divergente'
                  : 'conferido',
        } satisfies PhysicalCount;
      }
      return c;
    });
  }, [countsMap, stockItems]);

  const cutAlertsCount = useMemo(
    () => countsList.filter((c) => c.qtdCortar > 0).length,
    [countsList]
  );

  const pendingCheckCount = useMemo(
    () =>
      enrichedRows.filter(
        (r) => r.saida > 0 && r.saldoDisponivel <= meta.maxSkuThreshold && !r.physicalCount
      ).length,
    [enrichedRows, meta.maxSkuThreshold]
  );

  async function handleUploadCatalog(items: CatalogItem[], fileName: string) {
    setIsSaving(true);
    const nowIso = new Date().toISOString();
    try {
      setCatalogItems(items);
      setMeta((prev) => ({
        ...prev,
        cadastroFileName: fileName,
        cadastroUpdatedAt: nowIso,
        cadastroCount: items.length,
      }));
      if (user) {
        await saveCatalogDataset(meta.id, user.uid, items, fileName, nowIso);
      }
    } finally {
      setIsSaving(false);
    }
  }

  async function handleUploadStock(items: StockItem[], fileName: string) {
    setIsSaving(true);
    const nowIso = new Date().toISOString();
    try {
      const existingCodes = stockItems.map((s) => s.codigo);
      setStockItems(items);
      setMeta((prev) => ({
        ...prev,
        stockFileName: fileName,
        stockUpdatedAt: nowIso,
        stockCount: items.length,
      }));
      if (user) {
        await saveStockDataset(meta.id, user.uid, items, existingCodes, fileName, nowIso);
      }
    } finally {
      setIsSaving(false);
    }
  }

  async function handleUploadFiscal(items: FiscalItem[], fileName: string) {
    setIsSaving(true);
    const nowIso = new Date().toISOString();
    try {
      const existingCodes = fiscalItems.map((f) => f.codigo);
      setFiscalItems(items);
      setMeta((prev) => ({
        ...prev,
        fiscalFileName: fileName,
        fiscalUpdatedAt: nowIso,
        fiscalCount: items.length,
      }));
      if (user) {
        await saveFiscalDataset(meta.id, user.uid, items, existingCodes, fileName, nowIso);
      }
    } finally {
      setIsSaving(false);
    }
  }

  async function handleLoadSampleBundle() {
    setIsSaving(true);
    const nowIso = new Date().toISOString();
    try {
      const sample = await loadBundledSampleData();
      const prevStockCodes = stockItems.map((s) => s.codigo);
      const prevFiscalCodes = fiscalItems.map((f) => f.codigo);
      setCatalogItems(sample.catalog);
      setStockItems(sample.stock);
      setFiscalItems(sample.fiscal);
      setMeta((prev) => ({
        ...prev,
        cadastroFileName: SAMPLE_FILES.cadastro.name,
        stockFileName: SAMPLE_FILES.stock.name,
        fiscalFileName: SAMPLE_FILES.fiscal.name,
        cadastroUpdatedAt: nowIso,
        stockUpdatedAt: nowIso,
        fiscalUpdatedAt: nowIso,
        cadastroCount: sample.catalog.length,
        stockCount: sample.stock.length,
        fiscalCount: sample.fiscal.length,
      }));
      if (user) {
        await Promise.all([
          saveCatalogDataset(
            meta.id,
            user.uid,
            sample.catalog,
            SAMPLE_FILES.cadastro.name,
            nowIso
          ),
          saveStockDataset(
            meta.id,
            user.uid,
            sample.stock,
            prevStockCodes,
            SAMPLE_FILES.stock.name,
            nowIso
          ),
          saveFiscalDataset(
            meta.id,
            user.uid,
            sample.fiscal,
            prevFiscalCodes,
            SAMPLE_FILES.fiscal.name,
            nowIso
          ),
        ]);
      }
    } finally {
      setIsSaving(false);
    }
  }

  async function handleChangeMaxSku(val: number) {
    setMeta((prev) => ({ ...prev, maxSkuThreshold: val }));
    if (user) {
      await updateWarehouseSettings(meta.id, { maxSkuThreshold: val });
    }
  }

  async function handleSaveCount(count: PhysicalCount) {
    setCountsMap((prev) => ({ ...prev, [count.codigo]: count }));
    if (user) {
      await upsertPhysicalCount(meta.id, user.uid, count);
    }
  }

  async function handleUpdateCountStatus(count: PhysicalCount, nextStatus: CountStatus) {
    const updated: PhysicalCount = { ...count, status: nextStatus };
    setCountsMap((prev) => ({ ...prev, [count.codigo]: updated }));
    if (user) {
      await upsertPhysicalCount(meta.id, user.uid, updated);
    }
  }

  async function handleDeleteCount(codigo: string) {
    setCountsMap((prev) => {
      const next = { ...prev };
      delete next[codigo];
      return next;
    });
    if (user) {
      await deletePhysicalCount(meta.id, codigo);
    }
  }

  async function handleSaveProduct(catalog: CatalogItem, stock?: StockItem) {
    setCatalogItems((prev) => {
      const exists = prev.some((c) => c.codigo === catalog.codigo);
      return exists
        ? prev.map((c) => (c.codigo === catalog.codigo ? catalog : c))
        : [catalog, ...prev];
    });
    if (stock) {
      setStockItems((prev) => {
        const exists = prev.some((s) => s.codigo === stock.codigo);
        return exists
          ? prev.map((s) => (s.codigo === stock.codigo ? stock : s))
          : [stock, ...prev];
      });
    }
    if (user) {
      await upsertSingleCatalogItem(meta.id, user.uid, catalog);
      if (stock) {
        await upsertSingleStockItem(meta.id, user.uid, stock);
      }
    }
  }

  async function handleDeleteProduct(codigo: string) {
    const hadCat = catalogItems.some((c) => c.codigo === codigo);
    const hadStock = stockItems.some((s) => s.codigo === codigo);
    setCatalogItems((prev) => prev.filter((c) => c.codigo !== codigo));
    setStockItems((prev) => prev.filter((s) => s.codigo !== codigo));
    if (user) {
      if (hadCat) await deleteSingleCatalogItem(meta.id, codigo);
      if (hadStock) await deleteSingleStockItem(meta.id, codigo);
    }
  }

  async function handleSaveTeamMember(member: TeamMember) {
    setTeamMembers((prev) => {
      const exists = prev.some((m) => m.id === member.id);
      const next = exists
        ? prev.map((m) => (m.id === member.id ? member : m))
        : [...prev, member];
      try {
        localStorage.setItem(TEAM_CACHE_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
    if (user) {
      await upsertTeamMember(meta.id, user.uid, member);
    }
  }

  async function handleDeleteTeamMember(id: string) {
    setTeamMembers((prev) => {
      const next = prev.filter((m) => m.id !== id);
      try {
        localStorage.setItem(TEAM_CACHE_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
    if (user) {
      await deleteTeamMember(meta.id, id);
    }
  }

  async function handleSaveBranding(next: BrandingSetting) {
    setBranding(next);
    try {
      localStorage.setItem(BRANDING_CACHE_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
    if (user) {
      await saveBrandingSetting(meta.id, user.uid, next);
    }
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="text-sm text-slate-600 dark:text-slate-400">
          Carregando plataforma do armazém...
        </div>
      </div>
    );
  }

  // LOGIN SCREEN (with custom JPG/PNG company logo + dark mode support)
  if (!user && !demoMode) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4 sm:p-6">
        <div className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6 shadow-sm">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <BrandLogo branding={branding} sizeClass="w-14 h-14" />
              <div className="min-w-0">
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white truncate">
                  Grade<span className="text-amber-500">Check</span>
                </h1>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                  {branding.companyName} · {branding.unitCode}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setDarkMode(!darkMode)}
              aria-label={darkMode ? 'Ativar tema claro' : 'Ativar tema escuro'}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors shrink-0"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Controle de disponibilidade da grade Ambev, contagem física do conferente em Pallet,
            Lastro e Caixa, registro de cortes e conciliação fiscal 02.05.02 para web e celular.
          </p>

          <div className="space-y-2 text-sm text-slate-700 dark:text-slate-300 border-t border-b border-slate-100 dark:border-slate-800 py-4">
            <div>• Checagem da Coluna H (do menor para o maior, até 10 SKUs)</div>
            <div>• Filtro de saídas na Coluna G para foco nos itens relevantes</div>
            <div>• Cálculo automático de Pallet + Lastro + Caixa para SKU</div>
            <div>• Cruzamento Grade vs Estoque Fiscal 02.05.02 (Coluna L)</div>
          </div>

          {authError && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-800 dark:text-red-300">
              {authError}
            </div>
          )}

          <div className="space-y-3">
            <button
              type="button"
              onClick={handleGoogleLogin}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-sm font-semibold rounded-xl hover:bg-slate-800 dark:hover:bg-amber-400 transition-colors"
            >
              <LogIn className="w-4 h-4" />
              Entrar com Google (Sincronizar Web e Celular)
            </button>

            <button
              type="button"
              onClick={enterDemoMode}
              disabled={loadingData}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 text-sm font-medium rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4" />
              {loadingData ? 'Carregando arquivos...' : 'Testar Agora com Arquivos Base Ambev'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const sidebarNavItems: Array<{
    id: ActiveTab;
    label: string;
    mobileLabel: string;
    icon: typeof ListChecks;
    iconBoxClass: string;
    badge?: number;
  }> = [
    {
      id: 'disponibilidade',
      label: 'Disponibilidade',
      mobileLabel: 'Disponível',
      icon: PackageSearch,
      iconBoxClass: 'bg-blue-500/15 text-blue-400 border-blue-500/25',
    },
    {
      id: 'conferente',
      label: 'Conferência Física',
      mobileLabel: 'Conferir',
      icon: ClipboardCheck,
      iconBoxClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25',
      badge: pendingCheckCount > 0 ? pendingCheckCount : undefined,
    },
    {
      id: 'divergencias',
      label: 'Divergências / Cortes',
      mobileLabel: 'Alertas',
      icon: AlertTriangle,
      iconBoxClass: 'bg-rose-500/15 text-rose-400 border-rose-500/25',
      badge: cutAlertsCount > 0 ? cutAlertsCount : undefined,
    },
    {
      id: 'fiscal',
      label: 'Conciliação 02.05.02',
      mobileLabel: '02.05.02',
      icon: ListChecks,
      iconBoxClass: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/25',
    },
    {
      id: 'cadastros',
      label: 'Cadastros & Logo',
      mobileLabel: 'Cadastros',
      icon: FolderPlus,
      iconBoxClass: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/25',
    },
    {
      id: 'relatorios',
      label: 'Atualizar Relatórios',
      mobileLabel: 'Arquivos',
      icon: FolderUp,
      iconBoxClass: 'bg-amber-500/15 text-amber-400 border-amber-500/25',
    },
  ];

  const filteredNavItems = sidebarNavItems.filter((item) =>
    item.label.toLowerCase().includes(sidebarSearch.trim().toLowerCase())
  );

  const operatorName = user?.displayName || teamMembers[0]?.nome || 'Operador Armazém';
  const operatorInitials = operatorName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase() || '')
    .join('');

  const mobileBottomItems = sidebarNavItems.slice(0, 5);

  function renderSidebarContent(isMobileDrawer: boolean) {
    const collapsed = !isMobileDrawer && sidebarCollapsed;
    return (
      <div className="flex flex-col h-full bg-[#0B1220] text-slate-200 select-none">
        {/* Top Brand + Logo + Collapse/Close */}
        <div className="px-4 py-4 border-b border-slate-800/80 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo branding={branding} sizeClass="w-10 h-10" />
            {!collapsed && (
              <div className="min-w-0">
                <div className="text-base font-bold tracking-tight text-white truncate">
                  Grade<span className="text-amber-400">Check</span>
                </div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 truncate">
                  {branding.companyName}
                </div>
              </div>
            )}
          </div>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(false)}
              aria-label="Fechar menu"
              className="w-9 h-9 rounded-lg border border-slate-700/80 text-slate-300 hover:bg-slate-800 flex items-center justify-center shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              aria-label={sidebarCollapsed ? 'Expandir painel lateral' : 'Recolher painel lateral'}
              className="w-9 h-9 rounded-lg border border-slate-700/80 text-amber-400 hover:bg-slate-800 flex items-center justify-center shrink-0 transition-colors"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          )}
        </div>

        {/* Collaborator Profile Card (Inspired by reference screenshot) */}
        {!collapsed && (
          <div className="p-3.5">
            <div className="bg-[#111A2E] border border-slate-800 rounded-2xl p-3.5 space-y-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                  {operatorInitials || 'OP'}
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-400">
                    Colaborador
                  </div>
                  <div className="text-xs font-bold text-white uppercase truncate">
                    {operatorName}
                  </div>
                  <div className="text-[10px] text-slate-400 uppercase tracking-wide truncate">
                    • Conferência / Gestão
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 text-[10px] font-semibold uppercase">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  Ativo
                </span>
                <span className="px-2.5 py-1 rounded-md bg-slate-900 border border-slate-700/80 text-slate-300 truncate">
                  {branding.unitCode || 'CDD PRINCIPAL'}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Sidebar Search Input */}
        {!collapsed && (
          <div className="px-3.5 pb-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={sidebarSearch}
                onChange={(e) => setSidebarSearch(e.target.value)}
                placeholder="Buscar guia ou módulo..."
                className="w-full h-9 pl-8 pr-3 bg-[#0E1729] border border-slate-800 rounded-xl text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/70"
              />
            </div>
          </div>
        )}

        {/* Navigation Links with Colored Icon Boxes */}
        <nav
          aria-label="Navegação lateral"
          className="flex-1 overflow-y-auto px-3 py-1 space-y-1.5"
        >
          {filteredNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={collapsed ? item.label : undefined}
                onClick={() => {
                  setActiveTab(item.id);
                  if (isMobileDrawer) setMobileDrawerOpen(false);
                }}
                className={`w-full min-h-[46px] px-2.5 py-2 rounded-xl flex items-center justify-between gap-2.5 transition-all ${
                  isActive
                    ? 'bg-amber-500 text-slate-950 font-bold shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800/70 hover:text-white font-medium'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${
                      isActive
                        ? 'bg-slate-950 text-amber-400 border-slate-900'
                        : item.iconBoxClass
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  {!collapsed && (
                    <span className="text-xs uppercase tracking-wide truncate">{item.label}</span>
                  )}
                </div>

                {!collapsed && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    {item.badge !== undefined && (
                      <span
                        className={`px-2 py-0.5 rounded-md font-mono-num text-[11px] font-bold ${
                          isActive
                            ? 'bg-slate-950 text-amber-400'
                            : 'bg-amber-500 text-slate-950'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                    <ChevronRight
                      className={`w-3.5 h-3.5 ${isActive ? 'text-slate-950' : 'text-slate-500'}`}
                    />
                  </div>
                )}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Bottom Controls: Dark Mode & Auth */}
        <div className="p-3 border-t border-slate-800/80 space-y-2">
          <button
            type="button"
            onClick={() => setDarkMode(!darkMode)}
            title={darkMode ? 'Mudar para Tema Claro' : 'Mudar para Tema Escuro'}
            className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[#111A2E] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 flex items-center justify-center gap-2 transition-colors"
          >
            {darkMode ? (
              <Sun className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <Moon className="w-4 h-4 text-sky-400 shrink-0" />
            )}
            {!collapsed && <span>{darkMode ? 'Tema Claro' : 'Tema Escuro'}</span>}
          </button>

          {user ? (
            <button
              type="button"
              onClick={handleSignOut}
              title="Sair da conta"
              className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 flex items-center justify-center gap-2 transition-colors"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              {!collapsed && <span>Sair da Conta</span>}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleGoogleLogin}
              title="Entrar com Google"
              className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-bold text-slate-950 flex items-center justify-center gap-2 transition-colors"
            >
              <LogIn className="w-4 h-4 shrink-0" />
              {!collapsed && <span>Entrar com Google</span>}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex">
      {/* Desktop Left Sidebar */}
      <aside
        className={`hidden lg:flex flex-col sticky top-0 h-screen shrink-0 border-r border-slate-800/80 transition-all duration-200 ${
          sidebarCollapsed ? 'w-[78px]' : 'w-[272px]'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Slide-Over Sidebar Drawer */}
      {mobileDrawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <aside className="relative w-[285px] max-w-[85vw] h-full shadow-2xl z-10">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Top Bar */}
        <header className="sticky top-0 z-30 h-[52px] bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Abrir menu lateral"
              className="lg:hidden min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
            >
              <Menu className="w-5 h-5" />
            </button>

            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                setActiveTab('disponibilidade');
              }}
              className="flex items-center gap-2 min-w-0"
            >
              <BrandLogo branding={branding} sizeClass="w-8 h-8" />
              <span className="text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap truncate">
                Grade<span className="text-amber-500">Check</span>
              </span>
            </a>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDarkMode(!darkMode)}
              aria-label={darkMode ? 'Tema claro' : 'Tema escuro'}
              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
            >
              {darkMode ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>

            {user ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="hidden sm:inline-flex min-h-[38px] items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sair
              </button>
            ) : (
              <button
                type="button"
                onClick={handleGoogleLogin}
                className="hidden sm:inline-flex min-h-[38px] items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-500 rounded-xl hover:bg-slate-800 dark:hover:bg-amber-400 transition-colors whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                Entrar Google
              </button>
            )}
          </div>
        </header>

        {/* Main Workspace */}
        <main className="flex-1 w-full max-w-[1320px] mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-5 pb-24 lg:pb-10">
          {loadingData ? (
            <div className="space-y-4">
              <div className="h-8 w-64 bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-24 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl animate-pulse"
                  />
                ))}
              </div>
              <div className="h-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl animate-pulse" />
            </div>
          ) : (
            <>
              {activeTab === 'disponibilidade' && (
                <AvailabilityCheckView
                  rows={enrichedRows}
                  maxSkuThreshold={meta.maxSkuThreshold}
                  onChangeMaxSku={handleChangeMaxSku}
                  onStartCount={(codigo) => {
                    setSelectedCodigo(codigo);
                    setActiveTab('conferente');
                  }}
                  onGoToUploads={() => setActiveTab('relatorios')}
                />
              )}

              {activeTab === 'conferente' && (
                <ConferenteCountView
                  rows={enrichedRows}
                  selectedCodigo={selectedCodigo}
                  maxSkuThreshold={meta.maxSkuThreshold}
                  teamMembers={teamMembers}
                  defaultConferenteName={user?.displayName || 'Conferente'}
                  onGoToAvailability={() => setActiveTab('disponibilidade')}
                  onSelectCodigo={(codigo) => setSelectedCodigo(codigo)}
                  onSaveCount={handleSaveCount}
                />
              )}

              {activeTab === 'divergencias' && (
                <DivergencesView
                  counts={countsList}
                  onEditCount={(codigo) => {
                    setSelectedCodigo(codigo);
                    setActiveTab('conferente');
                  }}
                  onUpdateStatus={handleUpdateCountStatus}
                  onDeleteCount={handleDeleteCount}
                />
              )}

              {activeTab === 'fiscal' && (
                <FiscalReconciliationView
                  stockItems={stockItems}
                  fiscalItems={fiscalItems}
                  onGoToUploads={() => setActiveTab('relatorios')}
                />
              )}

              {activeTab === 'cadastros' && (
                <CadastrosView
                  catalogItems={catalogItems}
                  stockItems={stockItems}
                  fiscalItems={fiscalItems}
                  teamMembers={teamMembers}
                  branding={branding}
                  onSaveProduct={handleSaveProduct}
                  onDeleteProduct={handleDeleteProduct}
                  onSaveTeamMember={handleSaveTeamMember}
                  onDeleteTeamMember={handleDeleteTeamMember}
                  onSaveBranding={handleSaveBranding}
                />
              )}

              {activeTab === 'relatorios' && (
                <UploadReportsView
                  meta={meta}
                  catalogCount={catalogItems.length}
                  stockCount={stockItems.length}
                  fiscalCount={fiscalItems.length}
                  isSaving={isSaving}
                  onUploadCatalog={handleUploadCatalog}
                  onUploadStock={handleUploadStock}
                  onUploadFiscal={handleUploadFiscal}
                  onLoadSampleBundle={handleLoadSampleBundle}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (Fixed Thumb Zone) */}
      <nav
        aria-label="Navegação principal mobile"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          {mobileBottomItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  isActive
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-medium tracking-tight whitespace-nowrap">
                  {item.mobileLabel}
                </span>
                {item.badge !== undefined && (
                  <span className="absolute top-1.5 right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-slate-950 font-mono-num text-[9px] font-bold flex items-center justify-center">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WarehouseApp />
    </ErrorBoundary>
  );
}
