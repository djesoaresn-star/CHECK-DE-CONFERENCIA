import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  AlertTriangle,
  ChevronRight,
  ClipboardCheck,
  Cloud,
  CloudOff,
  FileSpreadsheet,
  FolderPlus,
  FolderUp,
  History,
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
import { CutHistoryView } from './components/CutHistoryView';
import { DivergencesView } from './components/DivergencesView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FiscalReconciliationView } from './components/FiscalReconciliationView';
import { UploadReportsView } from './components/UploadReportsView';
import { auth, googleProvider } from './lib/firebase';
import {
  checkOrMigrateSnapshots,
  clearAllPhysicalCounts,
  createDailyClosingRecord,
  deleteCutHistoryEntry,
  deleteDailyClosingRecord,
  deletePhysicalCount,
  deleteTeamMember,
  ensureUserAndWarehouse,
  getLocalDateKey,
  saveBrandingSetting,
  saveCatalogDataset,
  saveFiscalDataset,
  saveStockDataset,
  subscribeBrandingSetting,
  subscribeClosingHistory,
  subscribeCutHistory,
  subscribeDatasetSnapshots,
  subscribePhysicalCounts,
  subscribeTeamMembers,
  subscribeWarehouseMeta,
  updateWarehouseSettings,
  upsertCutHistoryEntry,
  upsertPhysicalCount,
  upsertTeamMember,
} from './services/warehouseService';
import type {
  ActiveTab,
  BrandingSetting,
  CatalogItem,
  CountStatus,
  CutHistoryEntry,
  DailyClosingRecord,
  EnrichedStockRow,
  FiscalItem,
  LocalBackupBundle,
  PhysicalCount,
  StockItem,
  TeamMember,
  WarehouseMeta,
} from './types/warehouse';
import { exportDailyCheckPdf } from './utils/pdfReport';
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
const WORKSPACE_MIRROR_KEY = 'gradecheck_workspace_mirror_v1';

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

function readWorkspaceMirror(): LocalBackupBundle | null {
  try {
    const raw = localStorage.getItem(WORKSPACE_MIRROR_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalBackupBundle>;
    if (!parsed || parsed.version !== 1) return null;
    return {
      version: 1,
      exportedAtIso: parsed.exportedAtIso || '',
      meta: parsed.meta || DEFAULT_META,
      branding: parsed.branding || DEFAULT_BRANDING,
      teamMembers: Array.isArray(parsed.teamMembers) ? parsed.teamMembers : [],
      catalogItems: Array.isArray(parsed.catalogItems) ? parsed.catalogItems : [],
      stockItems: Array.isArray(parsed.stockItems) ? parsed.stockItems : [],
      fiscalItems: Array.isArray(parsed.fiscalItems) ? parsed.fiscalItems : [],
      countsMap: parsed.countsMap && typeof parsed.countsMap === 'object' ? parsed.countsMap : {},
      cutHistory: Array.isArray(parsed.cutHistory) ? parsed.cutHistory : [],
      closingHistory: Array.isArray(parsed.closingHistory) ? parsed.closingHistory : [],
    };
  } catch {
    return null;
  }
}

function writeWorkspaceMirror(bundle: LocalBackupBundle) {
  try {
    localStorage.setItem(WORKSPACE_MIRROR_KEY, JSON.stringify(bundle));
  } catch {
    // Ignore storage quota errors cleanly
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

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [hasPendingSync, setHasPendingSync] = useState(false);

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
  const [cutHistory, setCutHistory] = useState<CutHistoryEntry[]>([]);
  const [closingHistory, setClosingHistory] = useState<DailyClosingRecord[]>([]);

  const [activeTab, setActiveTab] = useState<ActiveTab>('disponibilidade');
  const [selectedCodigo, setSelectedCodigo] = useState<string | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const hasExistingBrandingDocRef = useRef(false);
  const hydratedWorkspaceRef = useRef(false);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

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

  // Persist local hybrid mirror whenever workspace data changes after initial hydration
  useEffect(() => {
    if (!hydratedWorkspaceRef.current) return;
    if (!user && !demoMode) return;
    writeWorkspaceMirror({
      version: 1,
      exportedAtIso: new Date().toISOString(),
      meta,
      branding,
      teamMembers,
      catalogItems,
      stockItems,
      fiscalItems,
      countsMap,
      cutHistory,
      closingHistory,
    });
  }, [
    user,
    demoMode,
    meta,
    branding,
    teamMembers,
    catalogItems,
    stockItems,
    fiscalItems,
    countsMap,
    cutHistory,
    closingHistory,
  ]);

  // Real-time multi-device Firestore subscriptions + one-time legacy migration/seeding
  useEffect(() => {
    if (!authReady || !user) return;
    let active = true;
    const unsubs: Array<() => void> = [];

    async function initRealtimeWorkspace(currentUser: User) {
      setLoadingData(true);
      try {
        const whMeta = await ensureUserAndWarehouse(currentUser);
        if (!active) return;
        setMeta(whMeta);

        // Hydrate immediately from local mirror while Firestore stream connects so zero flicker or data gap occurs
        const localMirror = readWorkspaceMirror();
        if (
          localMirror &&
          (localMirror.stockItems.length > 0 ||
            localMirror.catalogItems.length > 0 ||
            localMirror.fiscalItems.length > 0 ||
            localMirror.cutHistory.length > 0 ||
            (localMirror.closingHistory?.length ?? 0) > 0)
        ) {
          setCatalogItems(localMirror.catalogItems);
          setStockItems(localMirror.stockItems);
          setFiscalItems(localMirror.fiscalItems);
          setCountsMap(localMirror.countsMap);
          setCutHistory(localMirror.cutHistory);
          setClosingHistory(localMirror.closingHistory || []);
        }

        const presentSnapshots = await checkOrMigrateSnapshots(
          whMeta.id,
          currentUser.uid,
          whMeta
        );
        if (!active) return;

        // If brand new warehouse with zero snapshots anywhere, seed either local mirror (if user imported before login) or bundled Ambev files (3 writes total)
        if (presentSnapshots.size === 0) {
          const nowIso = new Date().toISOString();
          if (
            localMirror &&
            (localMirror.stockItems.length > 0 ||
              localMirror.catalogItems.length > 0 ||
              localMirror.fiscalItems.length > 0)
          ) {
            await Promise.all([
              localMirror.catalogItems.length > 0
                ? saveCatalogDataset(
                    whMeta.id,
                    currentUser.uid,
                    localMirror.catalogItems,
                    localMirror.meta.cadastroFileName || 'Cadastro Local',
                    localMirror.meta.cadastroUpdatedAt || nowIso
                  )
                : Promise.resolve(),
              localMirror.stockItems.length > 0
                ? saveStockDataset(
                    whMeta.id,
                    currentUser.uid,
                    localMirror.stockItems,
                    localMirror.meta.stockFileName || 'Grade Local',
                    localMirror.meta.stockUpdatedAt || nowIso
                  )
                : Promise.resolve(),
              localMirror.fiscalItems.length > 0
                ? saveFiscalDataset(
                    whMeta.id,
                    currentUser.uid,
                    localMirror.fiscalItems,
                    localMirror.meta.fiscalFileName || '02.05.02 Local',
                    localMirror.meta.fiscalUpdatedAt || nowIso
                  )
                : Promise.resolve(),
            ]);
          } else {
            const sample = await loadBundledSampleData();
            if (!active) return;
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
                SAMPLE_FILES.stock.name,
                nowIso
              ),
              saveFiscalDataset(
                whMeta.id,
                currentUser.uid,
                sample.fiscal,
                SAMPLE_FILES.fiscal.name,
                nowIso
              ),
            ]);
          }
        }

        if (!active) return;
        hydratedWorkspaceRef.current = true;

        // 1. Live Warehouse Metadata
        unsubs.push(
          subscribeWarehouseMeta(whMeta.id, (nextMeta, metaFlags) => {
            if (!active) return;
            setMeta(nextMeta);
            if (metaFlags.hasPendingWrites) setHasPendingSync(true);
          })
        );

        // 2. Live Dataset Snapshots (3 compact docs max -> instant sync across devices)
        unsubs.push(
          subscribeDatasetSnapshots(whMeta.id, currentUser.uid, (payload) => {
            if (!active) return;
            if (payload.catalog) setCatalogItems(payload.catalog.items);
            if (payload.stock) setStockItems(payload.stock.items);
            if (payload.fiscal) setFiscalItems(payload.fiscal.items);
            setHasPendingSync(payload.hasPendingWrites);
          })
        );

        // 3. Live Branding (Logo + Company Name)
        unsubs.push(
          subscribeBrandingSetting(whMeta.id, currentUser.uid, (nextBranding) => {
            if (!active || !nextBranding) return;
            hasExistingBrandingDocRef.current = true;
            setBranding(nextBranding);
            try {
              localStorage.setItem(BRANDING_CACHE_KEY, JSON.stringify(nextBranding));
            } catch {
              // Ignore
            }
          })
        );

        // 4. Live Team Members
        unsubs.push(
          subscribeTeamMembers(whMeta.id, currentUser.uid, (members) => {
            if (!active) return;
            setTeamMembers(members);
            try {
              localStorage.setItem(TEAM_CACHE_KEY, JSON.stringify(members));
            } catch {
              // Ignore
            }
          })
        );

        // 5. Live Physical Counts
        unsubs.push(
          subscribePhysicalCounts(whMeta.id, currentUser.uid, (nextCounts, pending) => {
            if (!active) return;
            setCountsMap(nextCounts);
            setHasPendingSync(pending);
          })
        );

        // 6. Live Cut History Report
        unsubs.push(
          subscribeCutHistory(whMeta.id, currentUser.uid, (entries) => {
            if (!active) return;
            setCutHistory(entries);
          })
        );

        // 7. Live Daily Closings & Grade Accuracy History
        unsubs.push(
          subscribeClosingHistory(whMeta.id, currentUser.uid, (records) => {
            if (!active) return;
            setClosingHistory(records);
          })
        );
      } finally {
        if (active) setLoadingData(false);
      }
    }

    initRealtimeWorkspace(user);
    return () => {
      active = false;
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, user]);

  async function enterDemoMode() {
    setLoadingData(true);
    try {
      const mirror = readWorkspaceMirror();
      if (
        mirror &&
        (mirror.stockItems.length > 0 ||
          mirror.catalogItems.length > 0 ||
          mirror.fiscalItems.length > 0 ||
          Object.keys(mirror.countsMap).length > 0 ||
          mirror.cutHistory.length > 0 ||
          (mirror.closingHistory?.length ?? 0) > 0)
      ) {
        setMeta(mirror.meta);
        setBranding(mirror.branding);
        setTeamMembers(mirror.teamMembers);
        setCatalogItems(mirror.catalogItems);
        setStockItems(mirror.stockItems);
        setFiscalItems(mirror.fiscalItems);
        setCountsMap(mirror.countsMap);
        setCutHistory(mirror.cutHistory);
        setClosingHistory(mirror.closingHistory || []);
      } else {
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
      }
      hydratedWorkspaceRef.current = true;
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
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('unauthorized-domain')) {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'este domínio';
        setAuthError(
          `Domínio "${host}" ainda não autorizado no Firebase Authentication. Adicione "${host}" em Domínios Autorizados no console do Firebase ou acesse pelo Modo Local.`
        );
      } else {
        setAuthError(msg || 'Não foi possível concluir o login com Google.');
      }
    }
  }

  async function handleSignOut() {
    hydratedWorkspaceRef.current = false;
    await signOut(auth);
    setCatalogItems([]);
    setStockItems([]);
    setFiscalItems([]);
    setCountsMap({});
    setCutHistory([]);
    setClosingHistory([]);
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

  const liveGradeSummary = useMemo(() => {
    const itensLancados = stockItems.filter((s) => s.saida > 0).length;
    if (itensLancados === 0) return null;

    const latestCountIso = countsList.find((c) => c.updatedAtIso)?.updatedAtIso;
    const todayKey = getLocalDateKey();
    const dateKey = latestCountIso
      ? getLocalDateKey(latestCountIso)
      : cutHistory.some((e) => e.dateKey === todayKey) &&
          !closingHistory.some((r) => r.dateKey === todayKey)
        ? todayKey
        : getLocalDateKey(meta.stockUpdatedAt || undefined);

    const closedCortadosOnDate = closingHistory
      .filter((r) => r.dateKey === dateKey)
      .reduce((acc, r) => acc + r.itensCortados, 0);
    const closedSkusOnDate = closingHistory
      .filter((r) => r.dateKey === dateKey)
      .reduce((acc, r) => acc + r.skusCortados, 0);
    const historyEntriesOnDate = cutHistory.filter((e) => e.dateKey === dateKey);
    const historySkusOnDate = historyEntriesOnDate.reduce((acc, e) => acc + e.qtdCortar, 0);

    const countsCortados = countsList.filter((c) => c.qtdCortar > 0).length;
    const countsSkusCortados = countsList.reduce((acc, c) => acc + c.qtdCortar, 0);

    const itensCortados = Math.max(
      countsCortados,
      Math.max(0, historyEntriesOnDate.length - closedCortadosOnDate)
    );
    const skusCortados = Math.max(
      countsSkusCortados,
      Math.max(0, historySkusOnDate - closedSkusOnDate)
    );

    return {
      dateKey,
      itensLancados,
      itensConferidos: countsList.length,
      itensCortados,
      skusCortados,
      stockFileName: meta.stockFileName || '',
    };
  }, [stockItems, countsList, cutHistory, closingHistory, meta.stockUpdatedAt, meta.stockFileName]);

  const pendingCriticalRows = useMemo(
    () =>
      enrichedRows
        .filter(
          (r) => r.saida > 0 && r.saldoDisponivel <= meta.maxSkuThreshold && !r.physicalCount
        )
        .sort((a, b) => a.saldoDisponivel - b.saldoDisponivel),
    [enrichedRows, meta.maxSkuThreshold]
  );

  const pendingCheckCount = pendingCriticalRows.length;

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
      setStockItems(items);
      setMeta((prev) => ({
        ...prev,
        stockFileName: fileName,
        stockUpdatedAt: nowIso,
        stockCount: items.length,
      }));
      if (user) {
        await saveStockDataset(meta.id, user.uid, items, fileName, nowIso);
      }
    } finally {
      setIsSaving(false);
    }
  }

  async function handleUploadFiscal(items: FiscalItem[], fileName: string) {
    setIsSaving(true);
    const nowIso = new Date().toISOString();
    try {
      setFiscalItems(items);
      setMeta((prev) => ({
        ...prev,
        fiscalFileName: fileName,
        fiscalUpdatedAt: nowIso,
        fiscalCount: items.length,
      }));
      if (user) {
        await saveFiscalDataset(meta.id, user.uid, items, fileName, nowIso);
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
            SAMPLE_FILES.stock.name,
            nowIso
          ),
          saveFiscalDataset(
            meta.id,
            user.uid,
            sample.fiscal,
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

  async function syncCutHistoryForCount(count: PhysicalCount, recordedAtIso: string) {
    const dateKey = getLocalDateKey(recordedAtIso);
    const historyId = `${dateKey}_${count.codigo}`;
    const existingHistory = cutHistory.some((h) => h.id === historyId);
    const fiscalMatch = fiscalItems.find((f) => f.codigo === count.codigo);

    let historyEntry: CutHistoryEntry | null = null;
    if (count.qtdCortar > 0) {
      historyEntry = {
        id: historyId,
        codigo: count.codigo,
        descricao: (count.descricao || '').trim() || count.codigo,
        saidaExigida: Math.max(0, count.saldoSistema),
        totalSkusFisico: Math.max(0, count.totalSkusFisico),
        qtdCortar: Math.max(0, count.qtdCortar),
        fiscalSkuFechado: fiscalMatch ? fiscalMatch.fiscalSkuFechado : -1,
        motivo: count.motivo || '',
        conferenteNome: (count.conferenteNome || '').trim() || 'Conferente',
        cortadorNome: count.cortadorNome?.trim() || undefined,
        dateKey,
        recordedAtIso,
      };
      setCutHistory((prev) => {
        const filtered = prev.filter((h) => h.id !== historyId);
        return [historyEntry!, ...filtered];
      });
    } else if (existingHistory) {
      setCutHistory((prev) => prev.filter((h) => h.id !== historyId));
    }

    if (user) {
      if (historyEntry) {
        await upsertCutHistoryEntry(meta.id, user.uid, historyEntry, existingHistory);
      } else if (existingHistory) {
        await deleteCutHistoryEntry(meta.id, historyId);
      }
    }
  }

  async function handleSaveCount(count: PhysicalCount) {
    const isExistingCount = Boolean(countsMap[count.codigo]);
    setCountsMap((prev) => ({ ...prev, [count.codigo]: count }));

    const recordedAtIso = count.updatedAtIso || new Date().toISOString();
    if (user) {
      await upsertPhysicalCount(meta.id, user.uid, count, isExistingCount);
    }
    await syncCutHistoryForCount(count, recordedAtIso);
  }

  async function handleUpdateCountStatus(
    count: PhysicalCount,
    nextStatus: CountStatus,
    cortadorNome?: string
  ) {
    const nowIso = new Date().toISOString();
    const resolvedCortador =
      nextStatus === 'fechado'
        ? (cortadorNome || user?.displayName || teamMembers[0]?.nome || 'Operador').trim()
        : count.cortadorNome;
    const updated: PhysicalCount = {
      ...count,
      status: nextStatus,
      cortadorNome: resolvedCortador,
      fechadoAtIso: nextStatus === 'fechado' ? nowIso : count.fechadoAtIso,
      updatedAtIso: nowIso,
    };
    const isExistingCount = Boolean(countsMap[count.codigo]);
    setCountsMap((prev) => ({ ...prev, [count.codigo]: updated }));

    if (user) {
      await upsertPhysicalCount(meta.id, user.uid, updated, isExistingCount);
    }
    if (nextStatus === 'fechado') {
      await syncCutHistoryForCount(updated, nowIso);
    }
  }

  async function handleCloseDayAndReset({
    cortadorNome,
    finalizePendingCuts,
    exportPdf,
  }: {
    cortadorNome: string;
    finalizePendingCuts: boolean;
    exportPdf: boolean;
  }): Promise<string> {
    const nowIso = new Date().toISOString();
    const dateKey = getLocalDateKey(nowIso);
    const resolvedCortador =
      cortadorNome.trim() || user?.displayName || teamMembers[0]?.nome || 'Operador';

    const finalizedCounts: PhysicalCount[] = countsList.map((c) => {
      if (finalizePendingCuts && c.status !== 'fechado') {
        return {
          ...c,
          status: 'fechado',
          cortadorNome: c.cortadorNome || resolvedCortador,
          fechadoAtIso: c.fechadoAtIso || nowIso,
          updatedAtIso: nowIso,
        };
      }
      return c;
    });

    // Ensure every cut item is preserved in CutHistory (and mark cortadorNome if finalized)
    const existingHistoryIds = new Set(cutHistory.map((h) => h.id));
    const fiscalMap = new Map<string, FiscalItem>();
    fiscalItems.forEach((f) => fiscalMap.set(f.codigo, f));

    const cutEntriesToSave: Array<{ entry: CutHistoryEntry; isExisting: boolean }> = [];
    finalizedCounts.forEach((c) => {
      if (c.qtdCortar <= 0) return;
      const historyId = `${dateKey}_${c.codigo}`;
      const fiscalMatch = fiscalMap.get(c.codigo);
      const entry: CutHistoryEntry = {
        id: historyId,
        codigo: c.codigo,
        descricao: (c.descricao || '').trim() || c.codigo,
        saidaExigida: Math.max(0, c.saldoSistema),
        totalSkusFisico: Math.max(0, c.totalSkusFisico),
        qtdCortar: Math.max(0, c.qtdCortar),
        fiscalSkuFechado: fiscalMatch ? fiscalMatch.fiscalSkuFechado : -1,
        motivo: c.motivo || '',
        conferenteNome: (c.conferenteNome || '').trim() || 'Conferente',
        cortadorNome: c.cortadorNome || (c.status === 'fechado' ? resolvedCortador : undefined),
        dateKey,
        recordedAtIso: c.fechadoAtIso || c.updatedAtIso || nowIso,
      };
      cutEntriesToSave.push({ entry, isExisting: existingHistoryIds.has(historyId) });
    });

    if (cutEntriesToSave.length > 0) {
      setCutHistory((prev) => {
        const updatedMap = new Map(prev.map((h) => [h.id, h]));
        cutEntriesToSave.forEach(({ entry }) => updatedMap.set(entry.id, entry));
        return Array.from(updatedMap.values()).sort(
          (a, b) => new Date(b.recordedAtIso).getTime() - new Date(a.recordedAtIso).getTime()
        );
      });
    }

    // Compute accuracy & closing summary before resetting conference/grade state
    const itensLancados = stockItems.filter((s) => s.saida > 0).length || finalizedCounts.length;
    const itensConferidos = finalizedCounts.length;
    const closedCortadosToday = closingHistory
      .filter((r) => r.dateKey === dateKey)
      .reduce((acc, r) => acc + r.itensCortados, 0);
    const closedSkusToday = closingHistory
      .filter((r) => r.dateKey === dateKey)
      .reduce((acc, r) => acc + r.skusCortados, 0);
    const historyToday = cutHistory.filter((e) => e.dateKey === dateKey);
    const historySkusToday = historyToday.reduce((acc, e) => acc + e.qtdCortar, 0);
    const countsCortados = finalizedCounts.filter((c) => c.qtdCortar > 0).length;
    const countsSkus = finalizedCounts.reduce((acc, c) => acc + c.qtdCortar, 0);

    const itensCortados =
      countsCortados > 0
        ? countsCortados
        : Math.max(0, historyToday.length - closedCortadosToday);
    const skusCortados =
      countsSkus > 0 ? countsSkus : Math.max(0, historySkusToday - closedSkusToday);

    const closingRecord: DailyClosingRecord = {
      id: `close_${Date.now()}`,
      dateKey,
      closedAtIso: nowIso,
      responsavelNome: resolvedCortador,
      itensLancados,
      itensConferidos,
      itensCortados,
      skusCortados,
      stockFileName: meta.stockFileName || '',
    };

    setClosingHistory((prev) => [closingRecord, ...prev]);

    let exportedFileName = '';
    if (exportPdf) {
      exportedFileName = exportDailyCheckPdf({
        branding,
        meta,
        counts: finalizedCounts,
        stockItems,
        pendingCriticalRows,
        cortadorNome: resolvedCortador,
        exportedAtIso: nowIso,
      });
    }

    // Zero Conferência Física, Divergências, Disponibilidade and 02.05.02 while preserving CutHistory, ClosingHistory & Catalog
    const codigosToClear = Object.keys(countsMap);
    setCountsMap({});
    setStockItems([]);
    setFiscalItems([]);
    setSelectedCodigo(null);
    setMeta((prev) => ({
      ...prev,
      stockFileName: '',
      stockUpdatedAt: '',
      stockCount: 0,
      fiscalFileName: '',
      fiscalUpdatedAt: '',
      fiscalCount: 0,
    }));

    if (user) {
      await Promise.all([
        ...cutEntriesToSave.map(({ entry, isExisting }) =>
          upsertCutHistoryEntry(meta.id, user.uid, entry, isExisting)
        ),
        createDailyClosingRecord(meta.id, user.uid, closingRecord),
        codigosToClear.length > 0
          ? clearAllPhysicalCounts(meta.id, codigosToClear)
          : Promise.resolve(),
        saveStockDataset(meta.id, user.uid, [], '', ''),
        saveFiscalDataset(meta.id, user.uid, [], '', ''),
      ]);
    }

    return exportedFileName;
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

  async function handleDeleteCutHistoryEntry(id: string) {
    setCutHistory((prev) => prev.filter((h) => h.id !== id));
    if (user) {
      await deleteCutHistoryEntry(meta.id, id);
    }
  }

  async function handleDeleteClosingRecord(id: string) {
    setClosingHistory((prev) => prev.filter((r) => r.id !== id));
    if (user) {
      await deleteDailyClosingRecord(meta.id, id);
    }
  }

  async function handleSaveProduct(catalog: CatalogItem, stock?: StockItem) {
    const nextCatalog = catalogItems.some((c) => c.codigo === catalog.codigo)
      ? catalogItems.map((c) => (c.codigo === catalog.codigo ? catalog : c))
      : [catalog, ...catalogItems];

    const nextStock = stock
      ? stockItems.some((s) => s.codigo === stock.codigo)
        ? stockItems.map((s) => (s.codigo === stock.codigo ? stock : s))
        : [stock, ...stockItems]
      : null;

    const nowIso = new Date().toISOString();
    setCatalogItems(nextCatalog);
    if (nextStock) setStockItems(nextStock);

    if (user) {
      await saveCatalogDataset(
        meta.id,
        user.uid,
        nextCatalog,
        meta.cadastroFileName || 'Cadastro Avulso',
        nowIso
      );
      if (nextStock) {
        await saveStockDataset(
          meta.id,
          user.uid,
          nextStock,
          meta.stockFileName || 'Grade Atualizada',
          nowIso
        );
      }
    }
  }

  async function handleDeleteProduct(codigo: string) {
    const hadCat = catalogItems.some((c) => c.codigo === codigo);
    const hadStock = stockItems.some((s) => s.codigo === codigo);
    const nextCatalog = catalogItems.filter((c) => c.codigo !== codigo);
    const nextStock = stockItems.filter((s) => s.codigo !== codigo);
    const nowIso = new Date().toISOString();

    setCatalogItems(nextCatalog);
    setStockItems(nextStock);
    if (user) {
      if (hadCat) {
        await saveCatalogDataset(
          meta.id,
          user.uid,
          nextCatalog,
          meta.cadastroFileName || 'Cadastro Atualizado',
          nowIso
        );
      }
      if (hadStock) {
        await saveStockDataset(
          meta.id,
          user.uid,
          nextStock,
          meta.stockFileName || 'Grade Atualizada',
          nowIso
        );
      }
    }
  }

  async function handleSaveTeamMember(member: TeamMember) {
    const isExisting = teamMembers.some((m) => m.id === member.id);
    setTeamMembers((prev) => {
      const next = isExisting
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
      await upsertTeamMember(meta.id, user.uid, member, isExisting);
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
      await saveBrandingSetting(meta.id, user.uid, next, hasExistingBrandingDocRef.current);
      hasExistingBrandingDocRef.current = true;
    }
  }

  function handleExportBackup() {
    const bundle: LocalBackupBundle = {
      version: 1,
      exportedAtIso: new Date().toISOString(),
      meta,
      branding,
      teamMembers,
      catalogItems,
      stockItems,
      fiscalItems,
      countsMap,
      cutHistory,
      closingHistory,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: 'application/json;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gradecheck_backup_${getLocalDateKey()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImportBackup(bundle: LocalBackupBundle) {
    setIsSaving(true);
    const nowIso = new Date().toISOString();
    try {
      setCatalogItems(bundle.catalogItems);
      setStockItems(bundle.stockItems);
      setFiscalItems(bundle.fiscalItems);
      setCountsMap(bundle.countsMap || {});
      setCutHistory(bundle.cutHistory || []);
      setClosingHistory(bundle.closingHistory || []);
      if (bundle.branding) setBranding(bundle.branding);
      if (Array.isArray(bundle.teamMembers)) setTeamMembers(bundle.teamMembers);
      setMeta((prev) => ({
        ...prev,
        ...bundle.meta,
        id: user ? prev.id : bundle.meta?.id || prev.id,
        ownerId: user ? user.uid : bundle.meta?.ownerId || prev.ownerId,
      }));

      if (user) {
        await Promise.all([
          saveCatalogDataset(
            meta.id,
            user.uid,
            bundle.catalogItems,
            bundle.meta?.cadastroFileName || 'Backup Restaurado',
            bundle.meta?.cadastroUpdatedAt || nowIso
          ),
          saveStockDataset(
            meta.id,
            user.uid,
            bundle.stockItems,
            bundle.meta?.stockFileName || 'Backup Restaurado',
            bundle.meta?.stockUpdatedAt || nowIso
          ),
          saveFiscalDataset(
            meta.id,
            user.uid,
            bundle.fiscalItems,
            bundle.meta?.fiscalFileName || 'Backup Restaurado',
            bundle.meta?.fiscalUpdatedAt || nowIso
          ),
          ...(bundle.branding
            ? [
                saveBrandingSetting(
                  meta.id,
                  user.uid,
                  bundle.branding,
                  hasExistingBrandingDocRef.current
                ),
              ]
            : []),
          ...(bundle.teamMembers || []).map((member) =>
            upsertTeamMember(
              meta.id,
              user.uid,
              member,
              teamMembers.some((tm) => tm.id === member.id)
            )
          ),
          ...Object.values(bundle.countsMap || {}).map((c) =>
            upsertPhysicalCount(meta.id, user.uid, c, Boolean(countsMap[c.codigo]))
          ),
          ...(bundle.cutHistory || []).map((entry) =>
            upsertCutHistoryEntry(
              meta.id,
              user.uid,
              entry,
              cutHistory.some((h) => h.id === entry.id)
            )
          ),
          ...(bundle.closingHistory || []).map((record) =>
            createDailyClosingRecord(meta.id, user.uid, record)
          ),
        ]);
      }
    } finally {
      setIsSaving(false);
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
            Lastro e Caixa, histórico de cortes e conciliação fiscal 02.05.02 em tempo real.
          </p>

          <div className="space-y-2 text-sm text-slate-700 dark:text-slate-300 border-t border-b border-slate-100 dark:border-slate-800 py-4">
            <div>• Sincronização em tempo real entre computador e celular</div>
            <div>• Cache offline e cópia local para zero perda de dados</div>
            <div>• Contagem Pallet + Lastro + Caixa comparada à Saída da grade</div>
            <div>• Relatório de histórico de cortes e oportunidades de melhoria</div>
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
              {loadingData ? 'Carregando arquivos...' : 'Entrar no Modo Local / Demonstração'}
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
      id: 'historico',
      label: 'Histórico de Cortes',
      mobileLabel: 'Histórico',
      icon: History,
      iconBoxClass: 'bg-purple-500/15 text-purple-400 border-purple-500/25',
      badge: cutHistory.length > 0 ? cutHistory.length : undefined,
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

  const matchedLoggedMember = user?.email
    ? teamMembers.find(
        (m) => m.email && m.email.toLowerCase() === user.email!.toLowerCase()
      )
    : undefined;
  const operatorName =
    matchedLoggedMember?.nome ||
    user?.displayName ||
    user?.email ||
    teamMembers[0]?.nome ||
    'Operador Armazém';
  const operatorInitials = operatorName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase() || '')
    .join('');

  const mobileBottomItems = [
    sidebarNavItems[0],
    sidebarNavItems[1],
    sidebarNavItems[2],
    sidebarNavItems[3],
    sidebarNavItems[6],
  ];

  const syncLabel = !user
    ? 'Salvo Local'
    : !isOnline
      ? 'Offline · Local'
      : hasPendingSync || isSaving
        ? 'Sincronizando...'
        : 'Tempo Real';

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

        {/* Collaborator Profile Card */}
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
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 shrink-0">
                  {syncLabel}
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
              onClick={() => setActiveTab('relatorios')}
              title="Status da sincronização e backup"
              className={`min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-semibold border transition-colors whitespace-nowrap ${
                !user || !isOnline
                  ? 'bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300'
                  : 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
              }`}
            >
              {user && isOnline ? (
                <Cloud className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <CloudOff className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="hidden xs:inline sm:inline">{syncLabel}</span>
            </button>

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
              <div className="h-8 w-64 bg-slate-200 dark:bg-slate-800 rounded" />
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-24 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl"
                  />
                ))}
              </div>
              <div className="h-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl" />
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
                  onGoToDivergences={() => setActiveTab('divergencias')}
                  onSelectCodigo={(codigo) => setSelectedCodigo(codigo)}
                  onSaveCount={handleSaveCount}
                />
              )}

              {activeTab === 'divergencias' && (
                <DivergencesView
                  counts={countsList}
                  stockItems={stockItems}
                  pendingCriticalRows={pendingCriticalRows}
                  branding={branding}
                  meta={meta}
                  loggedUserName={operatorName}
                  onEditCount={(codigo) => {
                    setSelectedCodigo(codigo);
                    setActiveTab('conferente');
                  }}
                  onUpdateStatus={handleUpdateCountStatus}
                  onDeleteCount={handleDeleteCount}
                  onCloseDayAndReset={handleCloseDayAndReset}
                  onGoToHistory={() => setActiveTab('historico')}
                />
              )}

              {activeTab === 'historico' && (
                <CutHistoryView
                  entries={cutHistory}
                  closingHistory={closingHistory}
                  liveGradeSummary={liveGradeSummary}
                  onDeleteEntry={handleDeleteCutHistoryEntry}
                  onDeleteClosingRecord={handleDeleteClosingRecord}
                  onGoToConferente={() => setActiveTab('conferente')}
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
                  isFirebaseConnected={Boolean(user)}
                  isOnline={isOnline}
                  hasPendingSync={hasPendingSync}
                  onUploadCatalog={handleUploadCatalog}
                  onUploadStock={handleUploadStock}
                  onUploadFiscal={handleUploadFiscal}
                  onLoadSampleBundle={handleLoadSampleBundle}
                  onExportBackup={handleExportBackup}
                  onImportBackup={handleImportBackup}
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
