import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  ImagePlus,
  KeyRound,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  BrandingSetting,
  CatalogItem,
  FiscalItem,
  StockItem,
  TeamMember,
} from '../types/warehouse';
import { normalizeCode } from '../utils/csvParsers';
import { compressLogoImage } from '../utils/imageUtils';
import { hashPassword, normalizeLoginUsuario } from '../utils/passwordUtils';

interface CadastrosViewProps {
  catalogItems: CatalogItem[];
  stockItems: StockItem[];
  fiscalItems: FiscalItem[];
  teamMembers: TeamMember[];
  branding: BrandingSetting;
  onSaveProduct: (catalog: CatalogItem, stock?: StockItem) => Promise<void>;
  onDeleteProduct: (codigo: string) => Promise<void>;
  onSaveTeamMember: (member: TeamMember) => Promise<void>;
  onDeleteTeamMember: (id: string) => Promise<void>;
  onSaveBranding: (next: BrandingSetting) => Promise<void>;
}

type CadastroSubTab = 'itens' | 'usuarios' | 'marca';
type ItemScopeFilter = 'todos' | 'com_cadastro' | 'na_grade' | 'sem_cadastro';

interface MergedPlatformItem {
  codigo: string;
  descricao: string;
  catalog?: CatalogItem;
  stock?: StockItem;
  fiscal?: FiscalItem;
}

export function CadastrosView({
  catalogItems,
  stockItems,
  fiscalItems,
  teamMembers,
  branding,
  onSaveProduct,
  onDeleteProduct,
  onSaveTeamMember,
  onDeleteTeamMember,
  onSaveBranding,
}: CadastrosViewProps) {
  const [subTab, setSubTab] = useState<CadastroSubTab>('itens');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // --- Items state ---
  const [itemSearch, setItemSearch] = useState('');
  const [itemFilter, setItemFilter] = useState<ItemScopeFilter>('todos');
  const [showItemForm, setShowItemForm] = useState(false);
  const [editingCodigo, setEditingCodigo] = useState<string | null>(null);
  const [confirmDeleteCodigo, setConfirmDeleteCodigo] = useState<string | null>(null);

  const [codigoInput, setCodigoInput] = useState('');
  const [descricaoInput, setDescricaoInput] = useState('');
  const [fatorSkuInput, setFatorSkuInput] = useState<number>(1);
  const [fatorPalletInput, setFatorPalletInput] = useState<number>(0);
  const [lastroInput, setLastroInput] = useState<number>(0);
  const [includeInGrade, setIncludeInGrade] = useState(true);
  const [unidadeInput, setUnidadeInput] = useState('Caixa');
  const [gradeCadastradaInput, setGradeCadastradaInput] = useState<number>(0);
  const [reservaInput, setReservaInput] = useState<number>(0);
  const [saidaInput, setSaidaInput] = useState<number>(0);
  const [saldoDisponivelInput, setSaldoDisponivelInput] = useState<number>(0);
  const [savingItem, setSavingItem] = useState(false);

  // --- Users state ---
  const [showUserForm, setShowUserForm] = useState(false);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [confirmDeleteMemberId, setConfirmDeleteMemberId] = useState<string | null>(null);
  const [userName, setUserName] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [userLogin, setUserLogin] = useState('');
  const [userPassword, setUserPassword] = useState('');
  const [userPasswordConfirm, setUserPasswordConfirm] = useState('');
  const [showUserPassword, setShowUserPassword] = useState(false);
  const [userRole, setUserRole] = useState<TeamMember['funcao']>('conferente');
  const [userUnit, setUserUnit] = useState(branding.unitCode || 'CDD PRINCIPAL');
  const [userActive, setUserActive] = useState(true);
  const [savingUser, setSavingUser] = useState(false);

  // --- Branding state ---
  const [companyName, setCompanyName] = useState(branding.companyName);
  const [unitCode, setUnitCode] = useState(branding.unitCode);
  const [logoPreview, setLogoPreview] = useState(branding.logoDataUrl);
  const [savingBrand, setSavingBrand] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setCompanyName(branding.companyName);
    setUnitCode(branding.unitCode);
    setLogoPreview(branding.logoDataUrl);
  }, [branding.companyName, branding.unitCode, branding.logoDataUrl]);

  const mergedItems = useMemo<MergedPlatformItem[]>(() => {
    const map = new Map<string, MergedPlatformItem>();

    catalogItems.forEach((c) => {
      map.set(c.codigo, { codigo: c.codigo, descricao: c.descricao, catalog: c });
    });

    stockItems.forEach((s) => {
      const prev = map.get(s.codigo);
      map.set(s.codigo, {
        codigo: s.codigo,
        descricao: s.descricao || prev?.descricao || '',
        catalog: prev?.catalog,
        stock: s,
        fiscal: prev?.fiscal,
      });
    });

    fiscalItems.forEach((f) => {
      const prev = map.get(f.codigo);
      map.set(f.codigo, {
        codigo: f.codigo,
        descricao: prev?.descricao || f.descricao,
        catalog: prev?.catalog,
        stock: prev?.stock,
        fiscal: f,
      });
    });

    return Array.from(map.values()).sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt-BR', { numeric: true }));
  }, [catalogItems, stockItems, fiscalItems]);

  const filteredItems = useMemo(() => {
    const term = itemSearch.trim().toLowerCase();
    return mergedItems.filter((item) => {
      if (itemFilter === 'com_cadastro' && !item.catalog) return false;
      if (itemFilter === 'na_grade' && !item.stock) return false;
      if (itemFilter === 'sem_cadastro' && item.catalog) return false;
      if (term) {
        return (
          item.codigo.toLowerCase().includes(term) ||
          item.descricao.toLowerCase().includes(term)
        );
      }
      return true;
    });
  }, [mergedItems, itemFilter, itemSearch]);

  function openNewItemForm() {
    setEditingCodigo(null);
    setCodigoInput('');
    setDescricaoInput('');
    setFatorSkuInput(1);
    setFatorPalletInput(0);
    setLastroInput(0);
    setIncludeInGrade(true);
    setUnidadeInput('Caixa');
    setGradeCadastradaInput(0);
    setReservaInput(0);
    setSaidaInput(0);
    setSaldoDisponivelInput(0);
    setShowItemForm(true);
    setFeedback(null);
  }

  function openEditItemForm(item: MergedPlatformItem) {
    setEditingCodigo(item.codigo);
    setCodigoInput(item.codigo);
    setDescricaoInput(item.descricao);
    setFatorSkuInput(item.catalog?.fatorSku ?? 1);
    setFatorPalletInput(item.catalog?.fatorPallet ?? 0);
    setLastroInput(item.catalog?.lastro ?? 0);
    setIncludeInGrade(Boolean(item.stock));
    setUnidadeInput(item.stock?.unidadeMedida || item.fiscal?.unidade || 'Caixa');
    setGradeCadastradaInput(item.stock?.gradeCadastrada ?? 0);
    setReservaInput(item.stock?.reserva ?? 0);
    setSaidaInput(item.stock?.saida ?? 0);
    setSaldoDisponivelInput(item.stock?.saldoDisponivel ?? 0);
    setShowItemForm(true);
    setFeedback(null);
  }

  async function handleSubmitItem(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const normalized = normalizeCode(editingCodigo || codigoInput);
    if (!normalized) {
      setFeedback({ type: 'error', text: 'Informe um código de produto válido (letras ou números).' });
      return;
    }
    if (!descricaoInput.trim()) {
      setFeedback({ type: 'error', text: 'Informe a descrição do produto.' });
      return;
    }

    setSavingItem(true);
    try {
      const cat: CatalogItem = {
        codigo: normalized,
        descricao: descricaoInput.trim().slice(0, 200),
        fatorSku: Math.max(1, Math.round(fatorSkuInput || 1)),
        fatorPallet: Math.max(0, Math.round(fatorPalletInput || 0)),
        lastro: Math.max(0, Math.round(lastroInput || 0)),
      };

      const stock: StockItem | undefined = includeInGrade
        ? {
            codigo: normalized,
            descricao: cat.descricao,
            unidadeMedida: unidadeInput.trim() || 'Caixa',
            gradeEstoque: Number(gradeCadastradaInput) || 0,
            gradeCadastrada: Number(gradeCadastradaInput) || 0,
            reserva: Number(reservaInput) || 0,
            saida: Number(saidaInput) || 0,
            saldoDisponivel: Number(saldoDisponivelInput) || 0,
          }
        : undefined;

      await onSaveProduct(cat, stock);
      setShowItemForm(false);
      setEditingCodigo(null);
      setFeedback({
        type: 'success',
        text: editingCodigo
          ? `Produto ${normalized} atualizado com sucesso.`
          : `Produto ${normalized} cadastrado de forma avulsa.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao salvar item.',
      });
    } finally {
      setSavingItem(false);
    }
  }

  async function handleConfirmDeleteItem(codigo: string) {
    setFeedback(null);
    try {
      await onDeleteProduct(codigo);
      setConfirmDeleteCodigo(null);
      setFeedback({
        type: 'success',
        text: `Item ${codigo} removido do cadastro e da grade.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao excluir item.',
      });
    }
  }

  function openNewUserForm() {
    setEditingMemberId(null);
    setUserName('');
    setUserEmail('');
    setUserLogin('');
    setUserPassword('');
    setUserPasswordConfirm('');
    setShowUserPassword(false);
    setUserRole('conferente');
    setUserUnit(branding.unitCode || 'CDD PRINCIPAL');
    setUserActive(true);
    setShowUserForm(true);
    setFeedback(null);
  }

  function openEditUserForm(member: TeamMember) {
    setEditingMemberId(member.id);
    setUserName(member.nome);
    setUserEmail(member.email);
    setUserLogin(member.loginUsuario || '');
    setUserPassword('');
    setUserPasswordConfirm('');
    setShowUserPassword(false);
    setUserRole(member.funcao);
    setUserUnit(member.unidade);
    setUserActive(member.ativo);
    setShowUserForm(true);
    setFeedback(null);
  }

  async function handleSubmitUser(e: React.FormEvent) {
    e.preventDefault();
    if (!userName.trim()) {
      setFeedback({ type: 'error', text: 'Informe o nome do usuário.' });
      return;
    }

    const normalizedLogin = normalizeLoginUsuario(userLogin);
    if (userLogin.trim() && normalizedLogin.length < 3) {
      setFeedback({
        type: 'error',
        text: 'O usuário de login deve ter ao menos 3 caracteres (letras, números, ponto, traço ou sublinhado).',
      });
      return;
    }
    if (normalizedLogin) {
      const duplicate = teamMembers.find(
        (m) =>
          m.id !== editingMemberId &&
          m.loginUsuario &&
          normalizeLoginUsuario(m.loginUsuario) === normalizedLogin
      );
      if (duplicate) {
        setFeedback({
          type: 'error',
          text: `O usuário "${normalizedLogin}" já está em uso por ${duplicate.nome}.`,
        });
        return;
      }
    }

    if (userPassword || userPasswordConfirm) {
      if (!normalizedLogin) {
        setFeedback({
          type: 'error',
          text: 'Informe um Usuário (Login) antes de definir a senha.',
        });
        return;
      }
      if (userPassword.length < 6) {
        setFeedback({
          type: 'error',
          text: 'A senha deve ter no mínimo 6 caracteres.',
        });
        return;
      }
      if (userPassword !== userPasswordConfirm) {
        setFeedback({
          type: 'error',
          text: 'As senhas digitadas não coincidem.',
        });
        return;
      }
    }

    setSavingUser(true);
    setFeedback(null);
    try {
      const existingMember = editingMemberId
        ? teamMembers.find((m) => m.id === editingMemberId)
        : undefined;
      const id =
        editingMemberId ||
        `usr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

      let passwordHash = existingMember?.passwordHash;
      let passwordSalt = existingMember?.passwordSalt;
      if (userPassword) {
        const hashed = await hashPassword(userPassword);
        passwordHash = hashed.passwordHash;
        passwordSalt = hashed.passwordSalt;
      }

      await onSaveTeamMember({
        id,
        nome: userName.trim().slice(0, 120),
        email: userEmail.trim().slice(0, 254),
        funcao: userRole,
        unidade: userUnit.trim().slice(0, 40) || 'ARMAZÉM',
        ativo: userActive,
        loginUsuario: normalizedLogin || undefined,
        passwordHash,
        passwordSalt,
      });
      setShowUserForm(false);
      setEditingMemberId(null);
      setUserPassword('');
      setUserPasswordConfirm('');
      setFeedback({
        type: 'success',
        text: editingMemberId
          ? `Usuário "${userName.trim()}" atualizado.${userPassword ? ' Nova senha salva com criptografia.' : ''}`
          : `Usuário "${userName.trim()}" cadastrado${normalizedLogin ? ` (login: ${normalizedLogin})` : ''}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Não foi possível salvar o usuário.',
      });
    } finally {
      setSavingUser(false);
    }
  }

  async function handleSelectLogoFile(file: File) {
    setFeedback(null);
    try {
      const dataUrl = await compressLogoImage(file);
      setLogoPreview(dataUrl);
      setFeedback({
        type: 'success',
        text: 'Imagem processada! Clique em "Salvar Identidade da Empresa" para aplicar no Login e no cabeçalho GradeCheck.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao carregar imagem.',
      });
    }
  }

  async function handleSubmitBranding(e: React.FormEvent) {
    e.preventDefault();
    setSavingBrand(true);
    setFeedback(null);
    try {
      await onSaveBranding({
        companyName: companyName.trim() || 'Distribuidora Ambev',
        unitCode: unitCode.trim() || 'CDD PRINCIPAL',
        logoDataUrl: logoPreview,
      });
      setFeedback({
        type: 'success',
        text: 'Logo e identidade da empresa atualizados na tela de Login e ao lado do GradeCheck.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao salvar identidade.',
      });
    } finally {
      setSavingBrand(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Cadastros, Usuários e Marca
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Cadastre itens avulsos, edite ou exclua produtos da plataforma, gerencie conferentes e
            personalize a logomarca da empresa.
          </p>
        </div>

        {/* Sub-tab Switcher */}
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 border border-transparent dark:border-slate-800 rounded-xl overflow-x-auto">
          <button
            type="button"
            onClick={() => {
              setSubTab('itens');
              setFeedback(null);
            }}
            className={`min-h-[40px] inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              subTab === 'itens'
                ? 'bg-white dark:bg-amber-500 text-slate-900 dark:text-slate-950 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Package className="w-4 h-4" />
            Produtos ({mergedItems.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('usuarios');
              setFeedback(null);
            }}
            className={`min-h-[40px] inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              subTab === 'usuarios'
                ? 'bg-white dark:bg-amber-500 text-slate-900 dark:text-slate-950 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Users className="w-4 h-4" />
            Usuários ({teamMembers.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('marca');
              setFeedback(null);
            }}
            className={`min-h-[40px] inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              subTab === 'marca'
                ? 'bg-white dark:bg-amber-500 text-slate-900 dark:text-slate-950 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ImagePlus className="w-4 h-4" />
            Logo e Empresa
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border text-sm ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
              : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-900 dark:text-red-200'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Fechar aviso"
            className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* SUBTAB 1: PRODUTOS AVULSOS & LISTA COMPLETA */}
      {subTab === 'itens' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={itemSearch}
                  onChange={(e) => setItemSearch(e.target.value)}
                  placeholder="Buscar entre todos os itens por código ou descrição..."
                  className="w-full min-h-[44px] pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <button
                type="button"
                onClick={openNewItemForm}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Cadastrar Item Avulso
              </button>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-xl overflow-x-auto">
              {(
                [
                  ['todos', `Todos (${mergedItems.length})`],
                  ['com_cadastro', `Com Fatores (${mergedItems.filter((i) => i.catalog).length})`],
                  ['na_grade', `Na Grade (${mergedItems.filter((i) => i.stock).length})`],
                  ['sem_cadastro', `Sem Fatores (${mergedItems.filter((i) => !i.catalog).length})`],
                ] as Array<[ItemScopeFilter, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setItemFilter(key)}
                  className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    itemFilter === key
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Standalone Item Add/Edit Form */}
          {showItemForm && (
            <form
              onSubmit={handleSubmitItem}
              className="bg-white dark:bg-slate-900 border-2 border-amber-500/70 rounded-2xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {editingCodigo ? `Editar Produto ${editingCodigo}` : 'Novo Cadastro Avulso de Item'}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowItemForm(false)}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Código SKU *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingCodigo)}
                    value={codigoInput}
                    onChange={(e) => setCodigoInput(e.target.value)}
                    placeholder="Ex.: 9024"
                    className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-mono-num text-slate-900 dark:text-white disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Descrição do Produto *
                  </label>
                  <input
                    type="text"
                    required
                    value={descricaoInput}
                    onChange={(e) => setDescricaoInput(e.target.value)}
                    placeholder="Ex.: SKOL PILSEN LATA 350ML C/12"
                    className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Fator SKU (un/cx)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={fatorSkuInput}
                    onChange={(e) => setFatorSkuInput(Number(e.target.value) || 1)}
                    className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-mono-num text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Fator Pallet (cx/plt)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={fatorPalletInput}
                    onChange={(e) => setFatorPalletInput(Number(e.target.value) || 0)}
                    className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-mono-num text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Lastro (cx/camada)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={lastroInput}
                    onChange={(e) => setLastroInput(Number(e.target.value) || 0)}
                    className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-mono-num text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <label className="inline-flex items-center gap-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeInGrade}
                    onChange={(e) => setIncludeInGrade(e.target.checked)}
                    className="w-4 h-4 rounded accent-amber-600"
                  />
                  Incluir / Atualizar também na Grade de Disponibilidade (STOCK_PRODUCT)
                </label>

                {includeInGrade && (
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 bg-slate-50 dark:bg-slate-950 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                        Unidade
                      </label>
                      <input
                        type="text"
                        value={unidadeInput}
                        onChange={(e) => setUnidadeInput(e.target.value)}
                        className="w-full min-h-[40px] px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                        Entrada / Grade
                      </label>
                      <input
                        type="number"
                        value={gradeCadastradaInput}
                        onChange={(e) => setGradeCadastradaInput(Number(e.target.value) || 0)}
                        className="w-full min-h-[40px] px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono-num text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                        Reserva
                      </label>
                      <input
                        type="number"
                        value={reservaInput}
                        onChange={(e) => setReservaInput(Number(e.target.value) || 0)}
                        className="w-full min-h-[40px] px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono-num text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                        Saída
                      </label>
                      <input
                        type="number"
                        value={saidaInput}
                        onChange={(e) => setSaidaInput(Number(e.target.value) || 0)}
                        className="w-full min-h-[40px] px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono-num text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                        Disponível
                      </label>
                      <input
                        type="number"
                        value={saldoDisponivelInput}
                        onChange={(e) => setSaldoDisponivelInput(Number(e.target.value) || 0)}
                        className="w-full min-h-[40px] px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono-num text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowItemForm(false)}
                  className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingItem}
                  className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-slate-900 dark:bg-amber-500 dark:text-slate-950 rounded-xl hover:bg-slate-800 dark:hover:bg-amber-400 disabled:opacity-50"
                >
                  {savingItem ? 'Salvando...' : editingCodigo ? 'Salvar Alterações' : 'Cadastrar Item'}
                </button>
              </div>
            </form>
          )}

          {/* Complete Item List — Desktop Table */}
          <div className="hidden lg:block bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-600 dark:text-slate-400">
                    <th className="py-3 px-4">Código</th>
                    <th className="py-3 px-4">Descrição do Item</th>
                    <th className="py-3 px-4 text-right">Fator SKU</th>
                    <th className="py-3 px-4 text-right">Pallet</th>
                    <th className="py-3 px-4 text-right">Lastro</th>
                    <th className="py-3 px-4 text-right">Grade / Disponível</th>
                    <th className="py-3 px-4">Origem</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {filteredItems.map((item) => {
                    const isDeleting = confirmDeleteCodigo === item.codigo;
                    return (
                      <tr
                        key={item.codigo}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 px-4 font-mono-num text-xs font-semibold text-slate-800 dark:text-slate-200">
                          {item.codigo}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-900 dark:text-white max-w-xs truncate">
                          {item.descricao}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num text-slate-600 dark:text-slate-300">
                          {item.catalog ? item.catalog.fatorSku : '—'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num text-slate-600 dark:text-slate-300">
                          {item.catalog ? item.catalog.fatorPallet : '—'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num text-slate-600 dark:text-slate-300">
                          {item.catalog ? item.catalog.lastro : '—'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num text-slate-700 dark:text-slate-300">
                          {item.stock
                            ? `${item.stock.gradeCadastrada} / ${item.stock.saldoDisponivel}`
                            : '—'}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400">
                          {[
                            item.catalog && 'Fatores',
                            item.stock && 'Grade',
                            item.fiscal && '02.05.02',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {isDeleting ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleConfirmDeleteItem(item.codigo)}
                                className="px-2.5 py-1 bg-red-600 text-white text-xs font-medium rounded-lg hover:bg-red-700"
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteCodigo(null)}
                                className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs rounded-lg"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditItemForm(item)}
                                aria-label={`Editar ${item.codigo}`}
                                className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteCodigo(item.codigo)}
                                aria-label={`Excluir ${item.codigo}`}
                                className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Complete Item List — Mobile & Tablet Cards */}
          <div className="lg:hidden grid grid-cols-1 sm:grid-cols-2 gap-3">
            {filteredItems.map((item) => {
              const isDeleting = confirmDeleteCodigo === item.codigo;
              return (
                <div
                  key={item.codigo}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                        <span className="font-mono-num text-amber-700 dark:text-amber-400">
                          {item.codigo}
                        </span>
                        <span className="text-slate-400 dark:text-slate-500 font-normal mx-1">-</span>
                        <span>{item.descricao}</span>
                      </h3>
                      <div className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400 mt-0.5">
                        {[item.catalog && 'Fatores', item.stock && 'Grade', item.fiscal && 'Fiscal']
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-2 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">SKU</span>
                      <span className="font-mono-num font-semibold text-slate-900 dark:text-white">
                        {item.catalog?.fatorSku ?? '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">Pallet</span>
                      <span className="font-mono-num font-semibold text-slate-900 dark:text-white">
                        {item.catalog?.fatorPallet ?? '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">Lastro</span>
                      <span className="font-mono-num font-semibold text-slate-900 dark:text-white">
                        {item.catalog?.lastro ?? '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">Disponível</span>
                      <span className="font-mono-num font-semibold text-slate-900 dark:text-white">
                        {item.stock?.saldoDisponivel ?? '—'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    {isDeleting ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleConfirmDeleteItem(item.codigo)}
                          className="flex-1 min-h-[40px] bg-red-600 text-white text-xs font-semibold rounded-xl"
                        >
                          Confirmar Exclusão
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCodigo(null)}
                          className="flex-1 min-h-[40px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-medium rounded-xl"
                        >
                          Cancelar
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditItemForm(item)}
                          className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold rounded-xl"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCodigo(item.codigo)}
                          className="min-h-[40px] px-4 inline-flex items-center justify-center gap-1.5 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-400 text-xs font-semibold rounded-xl"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Excluir
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SUBTAB 2: USUÁRIOS DA EQUIPE */}
      {subTab === 'usuarios' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Equipe e Conferentes do Armazém
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Os usuários ativos aparecem automaticamente para seleção rápida na tela de contagem do Conferente.
              </p>
            </div>
            <button
              type="button"
              onClick={openNewUserForm}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-4 h-4" />
              Cadastrar Usuário
            </button>
          </div>

          {showUserForm && (
            <form
              onSubmit={handleSubmitUser}
              className="bg-white dark:bg-slate-900 border-2 border-amber-500/70 rounded-2xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {editingMemberId ? 'Editar Usuário' : 'Novo Usuário da Operação'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowUserForm(false)}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Nome Completo *
                  </label>
                  <input
                    type="text"
                    required
                    value={userName}
                    onChange={(e) => setUserName(e.target.value)}
                    placeholder="Ex.: Carlos Eduardo Silva"
                    className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    E-mail
                  </label>
                  <input
                    type="email"
                    value={userEmail}
                    onChange={(e) => setUserEmail(e.target.value)}
                    placeholder="colaborador@empresa.com.br"
                    className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Função
                  </label>
                  <select
                    value={userRole}
                    onChange={(e) => setUserRole(e.target.value as TeamMember['funcao'])}
                    className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    <option value="conferente">Conferente</option>
                    <option value="supervisor">Supervisor de Armazém</option>
                    <option value="coordenador">Coordenador / Gestor</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Unidade / CDD
                  </label>
                  <input
                    type="text"
                    value={userUnit}
                    onChange={(e) => setUserUnit(e.target.value)}
                    placeholder="Ex.: CDD PB"
                    className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <KeyRound className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  Acesso por Usuário e Senha
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Usuário (Login)
                    </label>
                    <input
                      type="text"
                      value={userLogin}
                      onChange={(e) => setUserLogin(e.target.value.toUpperCase())}
                      placeholder="Ex.: G1088"
                      maxLength={40}
                      autoComplete="off"
                      className="w-full min-h-[44px] px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-mono-num text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {editingMemberId ? 'Nova Senha (opcional)' : 'Senha (mín. 6 caracteres)'}
                    </label>
                    <div className="relative">
                      <input
                        type={showUserPassword ? 'text' : 'password'}
                        value={userPassword}
                        onChange={(e) => setUserPassword(e.target.value)}
                        placeholder={editingMemberId ? 'Deixe em branco p/ manter' : '••••••••'}
                        autoComplete="new-password"
                        className="w-full min-h-[44px] pl-3 pr-10 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowUserPassword((prev) => !prev)}
                        aria-label={showUserPassword ? 'Ocultar senha' : 'Mostrar senha'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                      >
                        {showUserPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Confirmar Senha
                    </label>
                    <input
                      type={showUserPassword ? 'text' : 'password'}
                      value={userPasswordConfirm}
                      onChange={(e) => setUserPasswordConfirm(e.target.value)}
                      placeholder="Repita a senha"
                      autoComplete="new-password"
                      className="w-full min-h-[44px] px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  A senha é salva exclusivamente como hash criptografado (PBKDF2-SHA256) e nunca é exibida em texto puro.
                </p>
              </div>

              <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={userActive}
                  onChange={(e) => setUserActive(e.target.checked)}
                  className="w-4 h-4 rounded accent-amber-600"
                />
                Usuário ativo na operação
              </label>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowUserForm(false)}
                  className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingUser}
                  className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-slate-900 dark:bg-amber-500 dark:text-slate-950 rounded-xl disabled:opacity-50"
                >
                  {savingUser ? 'Salvando...' : editingMemberId ? 'Atualizar Usuário' : 'Salvar Usuário'}
                </button>
              </div>
            </form>
          )}

          {teamMembers.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center">
              <Users className="w-8 h-8 text-slate-400 mx-auto mb-3" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Nenhum usuário cadastrado na equipe
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                Adicione conferentes e supervisores para agilizar a identificação nas contagens físicas.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {teamMembers.map((member) => {
                const initials = member.nome
                  .split(/\s+/)
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((p) => p[0]?.toUpperCase() || '')
                  .join('');
                const isDeleting = confirmDeleteMemberId === member.id;
                return (
                  <div
                    key={member.id}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-full bg-indigo-600 text-white font-bold text-sm flex items-center justify-center shrink-0">
                        {initials || 'OP'}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {member.nome}
                          </h3>
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                              member.ativo
                                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                            }`}
                          >
                            {member.ativo ? 'Ativo' : 'Inativo'}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wide mt-0.5">
                          {member.funcao} · {member.unidade || 'ARMAZÉM'}
                        </div>
                        {member.loginUsuario && (
                          <div className="flex flex-wrap items-center gap-2 mt-1 text-xs">
                            <span className="font-mono-num font-semibold text-slate-700 dark:text-slate-200">
                              Login: {member.loginUsuario}
                            </span>
                            <span
                              className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${
                                member.passwordHash && member.passwordSalt
                                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
                                  : 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              {member.passwordHash && member.passwordSalt
                                ? 'Senha definida'
                                : 'Definir no 1º acesso'}
                            </span>
                          </div>
                        )}
                        {member.email && (
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {member.email}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isDeleting ? (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              await onDeleteTeamMember(member.id);
                              setConfirmDeleteMemberId(null);
                            }}
                            className="px-2.5 py-1.5 bg-red-600 text-white text-xs font-semibold rounded-lg"
                          >
                            Excluir
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteMemberId(null)}
                            className="px-2.5 py-1.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs rounded-lg"
                          >
                            Não
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditUserForm(member)}
                            aria-label={`Editar usuário ${member.nome}`}
                            className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteMemberId(member.id)}
                            aria-label={`Remover usuário ${member.nome}`}
                            className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-red-600 dark:hover:text-red-400"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 3: MARCA & LOGO DA EMPRESA */}
      {subTab === 'marca' && (
        <form
          onSubmit={handleSubmitBranding}
          className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
        >
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 flex items-center justify-center">
                <Building2 className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Logomarca e Identidade da Distribuidora
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  A imagem enviada aparece na tela de Login e ao lado do título GradeCheck.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Nome da Distribuidora / Empresa
                </label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  maxLength={120}
                  placeholder="Ex.: Distribuidora Ambev"
                  className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Sigla / Unidade (CDD)
                </label>
                <input
                  type="text"
                  value={unitCode}
                  onChange={(e) => setUnitCode(e.target.value)}
                  maxLength={40}
                  placeholder="Ex.: CDD PB"
                  className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Logomarca da Empresa (JPG ou PNG)
              </label>
              <input
                ref={logoInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleSelectLogoFile(f);
                  e.target.value = '';
                }}
              />
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                >
                  <ImagePlus className="w-4 h-4" />
                  Importar Foto (.JPG ou .PNG)
                </button>
                {logoPreview && (
                  <button
                    type="button"
                    onClick={() => setLogoPreview('')}
                    className="min-h-[44px] px-3.5 py-2 text-xs font-medium text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 rounded-xl hover:bg-red-100 dark:hover:bg-red-950/70"
                  >
                    Remover Logo
                  </button>
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={savingBrand}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold rounded-xl disabled:opacity-50 transition-colors"
            >
              {savingBrand ? 'Salvando identidade...' : 'Salvar Identidade da Empresa'}
            </button>
          </div>

          {/* Live Preview */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Pré-visualização (Cabeçalho e Login)
            </h3>

            <div className="bg-[#0B1220] rounded-xl p-4 flex items-center gap-3 border border-slate-800">
              {logoPreview ? (
                <img
                  src={logoPreview}
                  alt="Logo da empresa"
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-full object-cover bg-white shrink-0 border border-slate-700"
                />
              ) : (
                <div className="w-11 h-11 rounded-full bg-white text-slate-900 font-bold text-base flex items-center justify-center shrink-0">
                  {(companyName || 'G')[0]?.toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="text-sm font-bold text-white truncate">
                  Grade<span className="text-amber-400">Check</span>
                </div>
                <div className="text-[11px] font-medium text-slate-400 uppercase tracking-wider truncate">
                  {companyName || 'Distribuidora Ambev'}
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Esta mesma logomarca será exibida no topo do painel lateral, no cabeçalho mobile ao
              lado do nome GradeCheck e no cartão inicial da tela de Login.
            </p>
          </div>
        </form>
      )}
    </div>
  );
}
