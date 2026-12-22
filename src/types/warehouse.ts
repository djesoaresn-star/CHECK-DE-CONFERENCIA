export type CountStatus = 'pendente' | 'conferido' | 'divergente' | 'cortado' | 'fechado';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  role: 'conferente' | 'supervisor';
  activeWarehouseId?: string;
}

export interface WarehouseInvite {
  code: string;
  warehouseId: string;
  warehouseName: string;
  ownerId: string;
  active: boolean;
  createdAtIso?: string;
}

export interface WarehouseMember {
  warehouseId: string;
  memberUid: string;
  email: string;
  displayName: string;
  role: 'conferente' | 'supervisor';
  inviteCode: string;
  joinedAtIso?: string;
}

export interface WarehouseMeta {
  id: string;
  ownerId: string;
  name: string;
  stockFileName?: string;
  cadastroFileName?: string;
  fiscalFileName?: string;
  stockUpdatedAt?: string;
  cadastroUpdatedAt?: string;
  fiscalUpdatedAt?: string;
  maxSkuThreshold: number;
  onlyWithSaida: boolean;
  stockCount: number;
  cadastroCount: number;
  fiscalCount: number;
}

export interface BrandingSetting {
  companyName: string;
  unitCode: string;
  logoDataUrl: string;
}

export interface TeamMember {
  id: string;
  nome: string;
  email: string;
  funcao: 'conferente' | 'supervisor' | 'coordenador';
  unidade: string;
  ativo: boolean;
  loginUsuario?: string;
  passwordHash?: string;
  passwordSalt?: string;
}

export interface LocalOperatorSession {
  id: string;
  nome: string;
  loginUsuario: string;
  funcao: TeamMember['funcao'];
  unidade: string;
}

export interface CatalogItem {
  codigo: string;
  descricao: string;
  fatorSku: number;
  fatorPallet: number;
  lastro: number;
}

export interface StockItem {
  codigo: string;
  descricao: string;
  unidadeMedida: string;
  gradeEstoque: number;
  gradeCadastrada: number;
  reserva: number;
  saida: number;
  saldoDisponivel: number;
}

export interface FiscalItem {
  codigo: string;
  descricao: string;
  unidade: string;
  rawDisponivel: string;
  fiscalSkuFechado: number;
  fiscalUnidadeAvulsa: number;
  transitoSku: number;
  saldoAtualSku: number;
}

export interface PhysicalCount {
  codigo: string;
  descricao: string;
  pallets: number;
  lastros: number;
  caixas: number;
  totalSkusFisico: number;
  saldoSistema: number;
  divergencia: number;
  qtdCortar: number;
  status: CountStatus;
  motivo: string;
  conferenteNome: string;
  cortadorNome?: string;
  fechadoAtIso?: string;
  updatedAtIso?: string;
}

export interface CutHistoryEntry {
  id: string;
  codigo: string;
  descricao: string;
  saidaExigida: number;
  totalSkusFisico: number;
  qtdCortar: number;
  fiscalSkuFechado: number;
  motivo: string;
  conferenteNome: string;
  cortadorNome?: string;
  dateKey: string;
  recordedAtIso: string;
}

export interface DailyClosingRecord {
  id: string;
  dateKey: string;
  closedAtIso: string;
  responsavelNome: string;
  itensLancados: number;
  itensConferidos: number;
  itensCortados: number;
  skusCortados: number;
  stockFileName?: string;
}

export interface LocalBackupBundle {
  version: 1;
  exportedAtIso: string;
  meta: WarehouseMeta;
  branding: BrandingSetting;
  teamMembers: TeamMember[];
  catalogItems: CatalogItem[];
  stockItems: StockItem[];
  fiscalItems: FiscalItem[];
  countsMap: Record<string, PhysicalCount>;
  cutHistory: CutHistoryEntry[];
  closingHistory?: DailyClosingRecord[];
}

export interface EnrichedStockRow extends StockItem {
  catalog?: CatalogItem;
  fiscal?: FiscalItem;
  physicalCount?: PhysicalCount;
}

export interface FiscalComparisonRow {
  codigo: string;
  descricao: string;
  unidade: string;
  gradeCadastrada: number;
  reserva: number;
  saida: number;
  saldoDisponivelGrade: number;
  rawFiscalDisponivel: string;
  fiscalSkuFechado: number;
  transitoSku: number;
  saldoAtualFiscalSku: number;
  diferencaVsGrade: number;
  diferencaVsDisponivel: number;
  statusFiscal: 'conciliado' | 'ruptura_fiscal' | 'saldo_negativo' | 'sem_grade' | 'sem_fiscal';
}

export type ActiveTab =
  | 'disponibilidade'
  | 'conferente'
  | 'divergencias'
  | 'historico'
  | 'fiscal'
  | 'cadastros'
  | 'relatorios';
