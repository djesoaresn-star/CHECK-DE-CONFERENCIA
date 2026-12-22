import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  BrandingSetting,
  CatalogItem,
  CountStatus,
  CutHistoryEntry,
  DailyClosingRecord,
  FiscalItem,
  PhysicalCount,
  StockItem,
  TeamMember,
  WarehouseInvite,
  WarehouseMember,
  WarehouseMeta,
} from '../types/warehouse';

export interface SnapshotSyncPayload {
  catalog?: { items: CatalogItem[]; fileName: string; updatedAtIso: string };
  stock?: { items: StockItem[]; fileName: string; updatedAtIso: string };
  fiscal?: { items: FiscalItem[]; fileName: string; updatedAtIso: string };
  hasPendingWrites: boolean;
  fromCache: boolean;
  snapshotIdsPresent: Set<'catalog' | 'stock' | 'fiscal'>;
}

export function getLocalDateKey(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function mapWarehouseMeta(data: Record<string, unknown>): WarehouseMeta {
  return {
    id: String(data.id || ''),
    ownerId: String(data.ownerId || ''),
    name: String(data.name || 'Armazém Ambev Principal'),
    stockFileName: typeof data.stockFileName === 'string' ? data.stockFileName : undefined,
    cadastroFileName:
      typeof data.cadastroFileName === 'string' ? data.cadastroFileName : undefined,
    fiscalFileName: typeof data.fiscalFileName === 'string' ? data.fiscalFileName : undefined,
    stockUpdatedAt: typeof data.stockUpdatedAt === 'string' ? data.stockUpdatedAt : undefined,
    cadastroUpdatedAt:
      typeof data.cadastroUpdatedAt === 'string' ? data.cadastroUpdatedAt : undefined,
    fiscalUpdatedAt: typeof data.fiscalUpdatedAt === 'string' ? data.fiscalUpdatedAt : undefined,
    maxSkuThreshold: typeof data.maxSkuThreshold === 'number' ? data.maxSkuThreshold : 10,
    onlyWithSaida: typeof data.onlyWithSaida === 'boolean' ? data.onlyWithSaida : true,
    stockCount: typeof data.stockCount === 'number' ? data.stockCount : 0,
    cadastroCount: typeof data.cadastroCount === 'number' ? data.cadastroCount : 0,
    fiscalCount: typeof data.fiscalCount === 'number' ? data.fiscalCount : 0,
  };
}

export async function ensureUserAndWarehouse(user: User): Promise<WarehouseMeta> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  let activeWarehouseId: string | undefined;

  try {
    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      await setDoc(userRef, {
        uid,
        displayName: (user.displayName || user.email || 'Conferente').slice(0, 120),
        email: (user.email || 'sem-email@armazem.local').slice(0, 254),
        role: 'conferente',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const uData = userSnap.data();
      if (typeof uData.activeWarehouseId === 'string' && uData.activeWarehouseId.trim()) {
        activeWarehouseId = uData.activeWarehouseId.trim();
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  // If this user joined a shared warehouse via pairing code, open it directly
  if (activeWarehouseId) {
    try {
      const sharedSnap = await getDoc(doc(db, 'warehouses', activeWarehouseId));
      if (sharedSnap.exists()) {
        return mapWarehouseMeta(sharedSnap.data());
      }
    } catch {
      // Membership revoked or warehouse deleted; fall back cleanly to own warehouse
      try {
        await updateDoc(doc(db, 'users', uid), {
          activeWarehouseId: deleteField(),
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Ignore cleanup failure
      }
    }
  }

  const whQueryPath = 'warehouses';
  try {
    const q = query(collection(db, 'warehouses'), where('ownerId', '==', uid), limit(1));
    const snap = await getDocs(q);
    if (!snap.empty) {
      return mapWarehouseMeta(snap.docs[0].data());
    }

    const whId = `wh_${uid}`;
    const whRef = doc(db, 'warehouses', whId);
    const initialMeta: WarehouseMeta = {
      id: whId,
      ownerId: uid,
      name: 'Armazém Ambev Principal',
      maxSkuThreshold: 10,
      onlyWithSaida: true,
      stockCount: 0,
      cadastroCount: 0,
      fiscalCount: 0,
    };
    await setDoc(whRef, {
      ...initialMeta,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return initialMeta;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, whQueryPath);
  }
}

const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function createRandomInviteCode(length = 8): string {
  const bytes = new Uint8Array(length);
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let code = '';
  for (let i = 0; i < length; i++) {
    code += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
  }
  return code;
}

export async function generateWarehouseInvite(
  warehouseId: string,
  warehouseName: string,
  ownerId: string
): Promise<WarehouseInvite> {
  const code = createRandomInviteCode(8);
  const path = `warehouseInvites/${code}`;
  try {
    await setDoc(doc(db, 'warehouseInvites', code), {
      code,
      warehouseId,
      warehouseName: (warehouseName || 'Armazém').slice(0, 120),
      ownerId,
      active: true,
      createdAt: serverTimestamp(),
    });
    return {
      code,
      warehouseId,
      warehouseName: (warehouseName || 'Armazém').slice(0, 120),
      ownerId,
      active: true,
      createdAtIso: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function revokeWarehouseInvite(code: string): Promise<void> {
  const normalized = code.trim().toUpperCase();
  const path = `warehouseInvites/${normalized}`;
  try {
    await updateDoc(doc(db, 'warehouseInvites', normalized), {
      active: false,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeWarehouseInvites(
  ownerId: string,
  onData: (invites: WarehouseInvite[]) => void
): Unsubscribe {
  const q = query(collection(db, 'warehouseInvites'), where('ownerId', '==', ownerId), limit(20));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: WarehouseInvite[] = snapshot.docs
        .map((d) => {
          const x = d.data();
          return {
            code: String(x.code || d.id),
            warehouseId: String(x.warehouseId || ''),
            warehouseName: String(x.warehouseName || ''),
            ownerId: String(x.ownerId || ''),
            active: Boolean(x.active),
            createdAtIso: x.createdAt?.toDate ? x.createdAt.toDate().toISOString() : undefined,
          };
        })
        .filter((i) => i.active);
      onData(list);
    },
    (error) => {
      console.error('Erro ao listar códigos de conexão:', error);
    }
  );
}

export function subscribeWarehouseMembers(
  warehouseId: string,
  onData: (members: WarehouseMember[]) => void
): Unsubscribe {
  const path = `warehouses/${warehouseId}/members`;
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: WarehouseMember[] = snapshot.docs.map((d) => {
        const x = d.data();
        return {
          warehouseId: String(x.warehouseId || warehouseId),
          memberUid: String(x.memberUid || d.id),
          email: String(x.email || ''),
          displayName: String(x.displayName || 'Conferente'),
          role: x.role === 'supervisor' ? 'supervisor' : 'conferente',
          inviteCode: String(x.inviteCode || ''),
          joinedAtIso: x.joinedAt?.toDate ? x.joinedAt.toDate().toISOString() : undefined,
        };
      });
      onData(list);
    },
    (error) => {
      console.error('Erro ao listar dispositivos conectados:', error);
    }
  );
}

export async function removeWarehouseMember(
  warehouseId: string,
  memberUid: string
): Promise<void> {
  const path = `warehouses/${warehouseId}/members/${memberUid}`;
  try {
    await deleteDoc(doc(db, `warehouses/${warehouseId}/members`, memberUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function joinWarehouseByInvite(
  user: User,
  rawCode: string
): Promise<WarehouseMeta> {
  const code = rawCode
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (code.length < 6 || code.length > 24) {
    throw new Error('Código de conexão inválido. Informe o código gerado no computador principal.');
  }

  const invitePath = `warehouseInvites/${code}`;
  let inviteData: Record<string, unknown>;
  try {
    const inviteSnap = await getDocFromServer(doc(db, 'warehouseInvites', code));
    if (!inviteSnap.exists()) {
      throw new Error('Código de conexão não encontrado. Confira se foi digitado corretamente.');
    }
    inviteData = inviteSnap.data();
  } catch (error) {
    if (error instanceof Error && error.message.includes('Código de conexão')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, invitePath);
  }

  if (!inviteData.active) {
    throw new Error('Este código de conexão foi desativado pelo supervisor. Gere um novo código.');
  }

  const targetWarehouseId = String(inviteData.warehouseId || '');
  if (!targetWarehouseId) {
    throw new Error('Código de conexão sem armazém associado.');
  }

  // If the warehouse owner scans their own link, simply open their warehouse without creating a redundant member doc
  if (String(inviteData.ownerId || '') === user.uid) {
    const whSnap = await getDocFromServer(doc(db, 'warehouses', targetWarehouseId));
    if (!whSnap.exists()) {
      throw new Error('Armazém de destino não encontrado.');
    }
    return mapWarehouseMeta(whSnap.data());
  }

  const memberPath = `warehouses/${targetWarehouseId}/members/${user.uid}`;
  try {
    const memberRef = doc(db, `warehouses/${targetWarehouseId}/members`, user.uid);
    const existingMember = await getDoc(memberRef);
    if (!existingMember.exists()) {
      await setDoc(memberRef, {
        warehouseId: targetWarehouseId,
        memberUid: user.uid,
        email: (user.email || '').slice(0, 254),
        displayName: (user.displayName || user.email || 'Conferente').slice(0, 120),
        role: 'conferente',
        inviteCode: code,
        joinedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, memberPath);
  }

  const userPath = `users/${user.uid}`;
  try {
    await updateDoc(doc(db, 'users', user.uid), {
      activeWarehouseId: targetWarehouseId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }

  const whSnap = await getDocFromServer(doc(db, 'warehouses', targetWarehouseId));
  if (!whSnap.exists()) {
    throw new Error('Armazém de destino não encontrado.');
  }
  return mapWarehouseMeta(whSnap.data());
}

export async function leaveSharedWarehouse(user: User): Promise<void> {
  const userPath = `users/${user.uid}`;
  try {
    await updateDoc(doc(db, 'users', user.uid), {
      activeWarehouseId: deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function refreshWarehouseFromServer(warehouseId: string): Promise<{
  meta?: WarehouseMeta;
  catalog?: CatalogItem[];
  stock?: StockItem[];
  fiscal?: FiscalItem[];
  counts?: Record<string, PhysicalCount>;
}> {
  const [whSnap, snapDocs, countDocs] = await Promise.all([
    getDocFromServer(doc(db, 'warehouses', warehouseId)),
    getDocsFromServer(
      query(
        collection(db, `warehouses/${warehouseId}/snapshots`),
        where('warehouseId', '==', warehouseId),
        limit(5)
      )
    ),
    getDocsFromServer(
      query(
        collection(db, `warehouses/${warehouseId}/counts`),
        where('warehouseId', '==', warehouseId),
        limit(500)
      )
    ),
  ]);

  const result: {
    meta?: WarehouseMeta;
    catalog?: CatalogItem[];
    stock?: StockItem[];
    fiscal?: FiscalItem[];
    counts?: Record<string, PhysicalCount>;
  } = {};

  if (whSnap.exists()) {
    result.meta = mapWarehouseMeta(whSnap.data());
  }
  snapDocs.docs.forEach((docSnap) => {
    const d = docSnap.data();
    if (d.snapshotId === 'catalog') {
      result.catalog = Array.isArray(d.items) ? (d.items as CatalogItem[]) : [];
    } else if (d.snapshotId === 'stock') {
      result.stock = Array.isArray(d.items) ? (d.items as StockItem[]) : [];
    } else if (d.snapshotId === 'fiscal') {
      result.fiscal = Array.isArray(d.items) ? (d.items as FiscalItem[]) : [];
    }
  });

  const countsMap: Record<string, PhysicalCount> = {};
  countDocs.docs.forEach((docSnap) => {
    const d = docSnap.data();
    countsMap[d.codigo] = {
      codigo: d.codigo,
      descricao: d.descricao,
      pallets: d.pallets,
      lastros: d.lastros,
      caixas: d.caixas,
      totalSkusFisico: d.totalSkusFisico,
      saldoSistema: d.saldoSistema,
      divergencia: d.divergencia,
      qtdCortar: d.qtdCortar,
      status: d.status as CountStatus,
      motivo: d.motivo,
      conferenteNome: d.conferenteNome,
      cortadorNome: typeof d.cortadorNome === 'string' ? d.cortadorNome : undefined,
      fechadoAtIso: typeof d.fechadoAtIso === 'string' ? d.fechadoAtIso : undefined,
      updatedAtIso: d.updatedAt?.toDate ? d.updatedAt.toDate().toISOString() : undefined,
    };
  });
  result.counts = countsMap;

  return result;
}

export async function updateWarehouseSettings(
  warehouseId: string,
  patch: Partial<
    Pick<
      WarehouseMeta,
      | 'name'
      | 'maxSkuThreshold'
      | 'onlyWithSaida'
      | 'stockFileName'
      | 'cadastroFileName'
      | 'fiscalFileName'
      | 'stockUpdatedAt'
      | 'cadastroUpdatedAt'
      | 'fiscalUpdatedAt'
      | 'stockCount'
      | 'cadastroCount'
      | 'fiscalCount'
    >
  >
): Promise<void> {
  const path = `warehouses/${warehouseId}`;
  try {
    await updateDoc(doc(db, 'warehouses', warehouseId), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function sanitizeCatalogItem(item: CatalogItem) {
  return {
    codigo: String(item.codigo).slice(0, 32),
    descricao: String(item.descricao || item.codigo).slice(0, 200),
    fatorSku: Number(item.fatorSku) || 1,
    fatorPallet: Number(item.fatorPallet) || 0,
    lastro: Number(item.lastro) || 0,
  };
}

function sanitizeStockItem(item: StockItem) {
  return {
    codigo: String(item.codigo).slice(0, 32),
    descricao: String(item.descricao || item.codigo).slice(0, 200),
    unidadeMedida: String(item.unidadeMedida || 'Caixa').slice(0, 32),
    gradeEstoque: Number(item.gradeEstoque) || 0,
    gradeCadastrada: Number(item.gradeCadastrada) || 0,
    reserva: Number(item.reserva) || 0,
    saida: Number(item.saida) || 0,
    saldoDisponivel: Number(item.saldoDisponivel) || 0,
  };
}

function sanitizeFiscalItem(item: FiscalItem) {
  return {
    codigo: String(item.codigo).slice(0, 32),
    descricao: String(item.descricao || item.codigo).slice(0, 200),
    unidade: String(item.unidade || 'CX').slice(0, 24),
    rawDisponivel: String(item.rawDisponivel || '0/0').slice(0, 32),
    fiscalSkuFechado: Number(item.fiscalSkuFechado) || 0,
    fiscalUnidadeAvulsa: Number(item.fiscalUnidadeAvulsa) || 0,
    transitoSku: Number(item.transitoSku) || 0,
    saldoAtualSku: Number(item.saldoAtualSku) || 0,
  };
}

async function writeSnapshotDoc(
  warehouseId: string,
  uid: string,
  snapshotId: 'catalog' | 'stock' | 'fiscal',
  items: unknown[],
  fileName: string,
  updatedAtIso: string
): Promise<void> {
  const path = `warehouses/${warehouseId}/snapshots/${snapshotId}`;
  const ref = doc(db, `warehouses/${warehouseId}/snapshots`, snapshotId);
  const boundedItems = items.slice(0, 3000);

  // Guard against Firestore's 1 MiB document size ceiling so uploads never fail silently
  const approxBytes = new TextEncoder().encode(JSON.stringify(boundedItems)).length;
  if (approxBytes > 940000) {
    const kb = Math.round(approxBytes / 1024);
    throw new Error(
      `O arquivo "${fileName}" (${kb} KB) excede o limite de sincronização em nuvem (940 KB por relatório). Filtre colunas ou reduza o número de linhas e tente novamente.`
    );
  }

  const updatePayload = {
    fileName: fileName.slice(0, 200),
    updatedAtIso: updatedAtIso.slice(0, 64),
    itemCount: boundedItems.length,
    items: boundedItems,
    updatedAt: serverTimestamp(),
  };

  try {
    // Attempt updateDoc first so shared warehouse members preserve the immutable ownerId
    try {
      await updateDoc(ref, updatePayload);
      return;
    } catch (updateErr) {
      const msg = updateErr instanceof Error ? updateErr.message : '';
      const code =
        typeof updateErr === 'object' && updateErr !== null && 'code' in updateErr
          ? String((updateErr as { code?: unknown }).code)
          : '';
      if (code !== 'not-found' && !msg.includes('No document to update')) {
        throw updateErr;
      }
    }

    await setDoc(ref, {
      ownerId: uid,
      warehouseId,
      snapshotId,
      ...updatePayload,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveCatalogDataset(
  warehouseId: string,
  uid: string,
  items: CatalogItem[],
  fileName: string,
  updatedAtIso: string
): Promise<void> {
  const sanitized = items.map(sanitizeCatalogItem);
  await writeSnapshotDoc(warehouseId, uid, 'catalog', sanitized, fileName, updatedAtIso);
  await updateWarehouseSettings(warehouseId, {
    cadastroFileName: fileName.slice(0, 200),
    cadastroUpdatedAt: updatedAtIso,
    cadastroCount: sanitized.length,
  });
}

export async function saveStockDataset(
  warehouseId: string,
  uid: string,
  items: StockItem[],
  fileName: string,
  updatedAtIso: string
): Promise<void> {
  const sanitized = items.map(sanitizeStockItem);
  await writeSnapshotDoc(warehouseId, uid, 'stock', sanitized, fileName, updatedAtIso);
  await updateWarehouseSettings(warehouseId, {
    stockFileName: fileName.slice(0, 200),
    stockUpdatedAt: updatedAtIso,
    stockCount: sanitized.length,
  });
}

export async function saveFiscalDataset(
  warehouseId: string,
  uid: string,
  items: FiscalItem[],
  fileName: string,
  updatedAtIso: string
): Promise<void> {
  const sanitized = items.map(sanitizeFiscalItem);
  await writeSnapshotDoc(warehouseId, uid, 'fiscal', sanitized, fileName, updatedAtIso);
  await updateWarehouseSettings(warehouseId, {
    fiscalFileName: fileName.slice(0, 200),
    fiscalUpdatedAt: updatedAtIso,
    fiscalCount: sanitized.length,
  });
}

/**
 * Checks once at startup whether snapshots already exist.
 * If snapshots are missing while legacy per-item collections hold previously imported data,
 * migrates them into compact 1-doc snapshots so zero existing data is ever lost.
 */
export async function checkOrMigrateSnapshots(
  warehouseId: string,
  uid: string,
  meta: WarehouseMeta
): Promise<Set<'catalog' | 'stock' | 'fiscal'>> {
  const snapPath = `warehouses/${warehouseId}/snapshots`;
  try {
    const existingSnaps = await getDocs(
      query(collection(db, snapPath), where('warehouseId', '==', warehouseId), limit(5))
    );
    const present = new Set<'catalog' | 'stock' | 'fiscal'>();
    existingSnaps.docs.forEach((d) => {
      const sid = d.id;
      if (sid === 'catalog' || sid === 'stock' || sid === 'fiscal') {
        present.add(sid);
      }
    });

    const nowIso = new Date().toISOString();

    if (!present.has('catalog') && meta.cadastroCount > 0) {
      const catDocs = await getDocs(
        query(
          collection(db, `warehouses/${warehouseId}/catalogItems`),
          where('ownerId', '==', meta.ownerId || uid),
          limit(1500)
        )
      );
      if (!catDocs.empty) {
        const items = catDocs.docs.map((d) => {
          const x = d.data();
          return {
            codigo: x.codigo,
            descricao: x.descricao,
            fatorSku: x.fatorSku,
            fatorPallet: x.fatorPallet,
            lastro: x.lastro,
          } satisfies CatalogItem;
        });
        await writeSnapshotDoc(
          warehouseId,
          uid,
          'catalog',
          items.map(sanitizeCatalogItem),
          meta.cadastroFileName || 'Cadastro Migrado',
          meta.cadastroUpdatedAt || nowIso
        );
        present.add('catalog');
      }
    }

    if (!present.has('stock') && meta.stockCount > 0) {
      const stockDocs = await getDocs(
        query(
          collection(db, `warehouses/${warehouseId}/stockItems`),
          where('ownerId', '==', meta.ownerId || uid),
          limit(1500)
        )
      );
      if (!stockDocs.empty) {
        const items = stockDocs.docs.map((d) => {
          const x = d.data();
          return {
            codigo: x.codigo,
            descricao: x.descricao,
            unidadeMedida: x.unidadeMedida,
            gradeEstoque: x.gradeEstoque,
            gradeCadastrada: x.gradeCadastrada,
            reserva: x.reserva,
            saida: x.saida,
            saldoDisponivel: x.saldoDisponivel,
          } satisfies StockItem;
        });
        await writeSnapshotDoc(
          warehouseId,
          uid,
          'stock',
          items.map(sanitizeStockItem),
          meta.stockFileName || 'Grade Migrada',
          meta.stockUpdatedAt || nowIso
        );
        present.add('stock');
      }
    }

    if (!present.has('fiscal') && meta.fiscalCount > 0) {
      const fiscalDocs = await getDocs(
        query(
          collection(db, `warehouses/${warehouseId}/fiscalItems`),
          where('ownerId', '==', meta.ownerId || uid),
          limit(1500)
        )
      );
      if (!fiscalDocs.empty) {
        const items = fiscalDocs.docs.map((d) => {
          const x = d.data();
          return {
            codigo: x.codigo,
            descricao: x.descricao,
            unidade: x.unidade,
            rawDisponivel: x.rawDisponivel,
            fiscalSkuFechado: x.fiscalSkuFechado,
            fiscalUnidadeAvulsa: x.fiscalUnidadeAvulsa,
            transitoSku: x.transitoSku,
            saldoAtualSku: x.saldoAtualSku,
          } satisfies FiscalItem;
        });
        await writeSnapshotDoc(
          warehouseId,
          uid,
          'fiscal',
          items.map(sanitizeFiscalItem),
          meta.fiscalFileName || '02.05.02 Migrado',
          meta.fiscalUpdatedAt || nowIso
        );
        present.add('fiscal');
      }
    }

    return present;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, snapPath);
  }
}

// --- Real-Time Subscriptions (Bounded & Auth-Gated) ---

export function subscribeWarehouseMeta(
  warehouseId: string,
  onData: (meta: WarehouseMeta, metaState: { fromCache: boolean; hasPendingWrites: boolean }) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `warehouses/${warehouseId}`;
  return onSnapshot(
    doc(db, 'warehouses', warehouseId),
    { includeMetadataChanges: true },
    (docSnap) => {
      if (!docSnap.exists()) return;
      onData(mapWarehouseMeta(docSnap.data()), {
        fromCache: docSnap.metadata.fromCache,
        hasPendingWrites: docSnap.metadata.hasPendingWrites,
      });
    },
    (error) => {
      if (onError) {
        onError(error instanceof Error ? error : new Error(String(error)));
        return;
      }
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeDatasetSnapshots(
  warehouseId: string,
  onData: (payload: SnapshotSyncPayload) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `warehouses/${warehouseId}/snapshots`;
  const q = query(collection(db, path), where('warehouseId', '==', warehouseId), limit(5));

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      const payload: SnapshotSyncPayload = {
        hasPendingWrites: snapshot.metadata.hasPendingWrites,
        fromCache: snapshot.metadata.fromCache,
        snapshotIdsPresent: new Set(),
      };

      snapshot.docs.forEach((docSnap) => {
        const d = docSnap.data();
        const sid = d.snapshotId;
        if (sid === 'catalog') {
          payload.snapshotIdsPresent.add('catalog');
          payload.catalog = {
            items: Array.isArray(d.items) ? (d.items as CatalogItem[]) : [],
            fileName: d.fileName || '',
            updatedAtIso: d.updatedAtIso || '',
          };
        } else if (sid === 'stock') {
          payload.snapshotIdsPresent.add('stock');
          payload.stock = {
            items: Array.isArray(d.items) ? (d.items as StockItem[]) : [],
            fileName: d.fileName || '',
            updatedAtIso: d.updatedAtIso || '',
          };
        } else if (sid === 'fiscal') {
          payload.snapshotIdsPresent.add('fiscal');
          payload.fiscal = {
            items: Array.isArray(d.items) ? (d.items as FiscalItem[]) : [],
            fileName: d.fileName || '',
            updatedAtIso: d.updatedAtIso || '',
          };
        }
      });

      onData(payload);
    },
    (error) => {
      if (onError) {
        onError(error instanceof Error ? error : new Error(String(error)));
        return;
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeBrandingSetting(
  warehouseId: string,
  onData: (branding: BrandingSetting | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `warehouses/${warehouseId}/settings`;
  const q = query(collection(db, path), limit(5));

  return onSnapshot(
    q,
    (snapshot) => {
      const brandDoc = snapshot.docs.find((d) => d.id === 'branding') || snapshot.docs[0];
      if (!brandDoc) {
        onData(null);
        return;
      }
      const b = brandDoc.data();
      onData({
        companyName: b.companyName,
        unitCode: b.unitCode || '',
        logoDataUrl: b.logoDataUrl || '',
      });
    },
    (error) => {
      if (onError) {
        onError(error instanceof Error ? error : new Error(String(error)));
        return;
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeTeamMembers(
  warehouseId: string,
  onData: (members: TeamMember[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `warehouses/${warehouseId}/teamMembers`;
  const q = query(collection(db, path), limit(200));

  return onSnapshot(
    q,
    (snapshot) => {
      const members = snapshot.docs.map((d) => {
        const m = d.data();
        return {
          id: m.id,
          nome: m.nome,
          email: m.email || '',
          funcao: m.funcao,
          unidade: m.unidade || '',
          ativo: Boolean(m.ativo),
          loginUsuario: typeof m.loginUsuario === 'string' ? m.loginUsuario : undefined,
          passwordHash: typeof m.passwordHash === 'string' ? m.passwordHash : undefined,
          passwordSalt: typeof m.passwordSalt === 'string' ? m.passwordSalt : undefined,
        } satisfies TeamMember;
      });
      onData(members);
    },
    (error) => {
      if (onError) {
        onError(error instanceof Error ? error : new Error(String(error)));
        return;
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribePhysicalCounts(
  warehouseId: string,
  onData: (counts: Record<string, PhysicalCount>, hasPendingWrites: boolean) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `warehouses/${warehouseId}/counts`;
  const q = query(collection(db, path), where('warehouseId', '==', warehouseId), limit(500));

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      const map: Record<string, PhysicalCount> = {};
      snapshot.docs.forEach((docSnap) => {
        const d = docSnap.data();
        map[d.codigo] = {
          codigo: d.codigo,
          descricao: d.descricao,
          pallets: d.pallets,
          lastros: d.lastros,
          caixas: d.caixas,
          totalSkusFisico: d.totalSkusFisico,
          saldoSistema: d.saldoSistema,
          divergencia: d.divergencia,
          qtdCortar: d.qtdCortar,
          status: d.status as CountStatus,
          motivo: d.motivo,
          conferenteNome: d.conferenteNome,
          cortadorNome: typeof d.cortadorNome === 'string' ? d.cortadorNome : undefined,
          fechadoAtIso: typeof d.fechadoAtIso === 'string' ? d.fechadoAtIso : undefined,
          updatedAtIso: d.updatedAt?.toDate ? d.updatedAt.toDate().toISOString() : undefined,
        };
      });
      onData(map, snapshot.metadata.hasPendingWrites);
    },
    (error) => {
      if (onError) {
        onError(error instanceof Error ? error : new Error(String(error)));
        return;
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeCutHistory(
  warehouseId: string,
  onData: (entries: CutHistoryEntry[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `warehouses/${warehouseId}/cutHistory`;
  const q = query(collection(db, path), where('warehouseId', '==', warehouseId), limit(300));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: CutHistoryEntry[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id,
          codigo: d.codigo,
          descricao: d.descricao,
          saidaExigida: d.saidaExigida,
          totalSkusFisico: d.totalSkusFisico,
          qtdCortar: d.qtdCortar,
          fiscalSkuFechado: d.fiscalSkuFechado ?? -1,
          motivo: d.motivo || '',
          conferenteNome: d.conferenteNome || 'Conferente',
          cortadorNome: typeof d.cortadorNome === 'string' ? d.cortadorNome : undefined,
          dateKey: d.dateKey || '',
          recordedAtIso: d.recordedAtIso || '',
        };
      });
      list.sort(
        (a, b) => new Date(b.recordedAtIso).getTime() - new Date(a.recordedAtIso).getTime()
      );
      onData(list);
    },
    (error) => {
      if (onError) {
        onError(error instanceof Error ? error : new Error(String(error)));
        return;
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeClosingHistory(
  warehouseId: string,
  onData: (records: DailyClosingRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `warehouses/${warehouseId}/closingHistory`;
  const q = query(collection(db, path), where('warehouseId', '==', warehouseId), limit(400));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: DailyClosingRecord[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id,
          dateKey: d.dateKey || '',
          closedAtIso: d.closedAtIso || '',
          responsavelNome: d.responsavelNome || 'Operador',
          itensLancados: Number(d.itensLancados) || 0,
          itensConferidos: Number(d.itensConferidos) || 0,
          itensCortados: Number(d.itensCortados) || 0,
          skusCortados: Number(d.skusCortados) || 0,
          stockFileName: d.stockFileName || '',
        };
      });
      list.sort(
        (a, b) => new Date(b.closedAtIso).getTime() - new Date(a.closedAtIso).getTime()
      );
      onData(list);
    },
    (error) => {
      if (onError) {
        onError(error instanceof Error ? error : new Error(String(error)));
        return;
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

// --- Quota-Efficient Mutations (Zero Redundant Reads) ---

export async function saveBrandingSetting(
  warehouseId: string,
  uid: string,
  branding: BrandingSetting,
  isExisting = false
): Promise<void> {
  const path = `warehouses/${warehouseId}/settings/branding`;
  const ref = doc(db, `warehouses/${warehouseId}/settings`, 'branding');
  const payload = {
    companyName: branding.companyName.slice(0, 120),
    unitCode: branding.unitCode.slice(0, 40),
    logoDataUrl: branding.logoDataUrl.slice(0, 200000),
    updatedAt: serverTimestamp(),
  };

  try {
    if (isExisting) {
      try {
        await updateDoc(ref, payload);
        return;
      } catch {
        // Fallback to setDoc if doc didn't exist remotely yet
      }
    }
    await setDoc(ref, {
      ownerId: uid,
      ...payload,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function upsertTeamMember(
  warehouseId: string,
  uid: string,
  member: TeamMember,
  isExisting = false
): Promise<void> {
  const path = `warehouses/${warehouseId}/teamMembers/${member.id}`;
  const ref = doc(db, `warehouses/${warehouseId}/teamMembers`, member.id);
  const updatePayload: Record<string, unknown> = {
    nome: member.nome.slice(0, 120),
    email: member.email.slice(0, 254),
    funcao: member.funcao,
    unidade: member.unidade.slice(0, 40),
    ativo: member.ativo,
    updatedAt: serverTimestamp(),
  };
  if (typeof member.loginUsuario === 'string') {
    updatePayload.loginUsuario = member.loginUsuario.slice(0, 40);
  }
  if (typeof member.passwordHash === 'string' && member.passwordHash.length > 0) {
    updatePayload.passwordHash = member.passwordHash.slice(0, 128);
  }
  if (typeof member.passwordSalt === 'string' && member.passwordSalt.length > 0) {
    updatePayload.passwordSalt = member.passwordSalt.slice(0, 64);
  }

  try {
    if (isExisting) {
      try {
        await updateDoc(ref, updatePayload);
        return;
      } catch {
        // Fallback to setDoc
      }
    }
    await setDoc(ref, {
      ownerId: uid,
      id: member.id,
      ...updatePayload,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteTeamMember(warehouseId: string, memberId: string): Promise<void> {
  const path = `warehouses/${warehouseId}/teamMembers/${memberId}`;
  try {
    await deleteDoc(doc(db, `warehouses/${warehouseId}/teamMembers`, memberId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function upsertPhysicalCount(
  warehouseId: string,
  uid: string,
  count: PhysicalCount,
  isExisting = false
): Promise<void> {
  const path = `warehouses/${warehouseId}/counts/${count.codigo}`;
  const ref = doc(db, `warehouses/${warehouseId}/counts`, count.codigo);
  const updatePayload: Record<string, unknown> = {
    descricao: count.descricao.slice(0, 200),
    pallets: count.pallets,
    lastros: count.lastros,
    caixas: count.caixas,
    totalSkusFisico: count.totalSkusFisico,
    saldoSistema: count.saldoSistema,
    divergencia: count.divergencia,
    qtdCortar: count.qtdCortar,
    status: count.status,
    motivo: count.motivo.slice(0, 300),
    conferenteNome: count.conferenteNome.slice(0, 120),
    updatedAt: serverTimestamp(),
  };
  if (count.cortadorNome) {
    updatePayload.cortadorNome = count.cortadorNome.slice(0, 120);
  }
  if (count.fechadoAtIso) {
    updatePayload.fechadoAtIso = count.fechadoAtIso.slice(0, 64);
  }

  try {
    if (isExisting) {
      try {
        await updateDoc(ref, updatePayload);
        return;
      } catch {
        // Fallback to create if doc was deleted remotely
      }
    }
    await setDoc(ref, {
      ownerId: uid,
      warehouseId,
      codigo: count.codigo,
      ...updatePayload,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deletePhysicalCount(
  warehouseId: string,
  codigo: string
): Promise<void> {
  const path = `warehouses/${warehouseId}/counts/${codigo}`;
  try {
    await deleteDoc(doc(db, `warehouses/${warehouseId}/counts`, codigo));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearAllPhysicalCounts(
  warehouseId: string,
  codigos: string[]
): Promise<void> {
  if (codigos.length === 0) return;
  const path = `warehouses/${warehouseId}/counts`;
  try {
    for (let i = 0; i < codigos.length; i += 400) {
      const chunk = codigos.slice(i, i + 400);
      const batch = writeBatch(db);
      chunk.forEach((codigo) => {
        batch.delete(doc(db, path, codigo));
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function upsertCutHistoryEntry(
  warehouseId: string,
  uid: string,
  entry: CutHistoryEntry,
  isExisting = false
): Promise<void> {
  const path = `warehouses/${warehouseId}/cutHistory/${entry.id}`;
  const ref = doc(db, `warehouses/${warehouseId}/cutHistory`, entry.id);
  const updatePayload: Record<string, unknown> = {
    descricao: entry.descricao.slice(0, 200),
    saidaExigida: entry.saidaExigida,
    totalSkusFisico: entry.totalSkusFisico,
    qtdCortar: entry.qtdCortar,
    fiscalSkuFechado: entry.fiscalSkuFechado,
    motivo: entry.motivo.slice(0, 300),
    conferenteNome: entry.conferenteNome.slice(0, 120),
    dateKey: entry.dateKey.slice(0, 16),
    recordedAtIso: entry.recordedAtIso.slice(0, 64),
    updatedAt: serverTimestamp(),
  };
  if (entry.cortadorNome) {
    updatePayload.cortadorNome = entry.cortadorNome.slice(0, 120);
  }

  try {
    if (isExisting) {
      try {
        await updateDoc(ref, updatePayload);
        return;
      } catch {
        // Fallback to setDoc
      }
    }
    await setDoc(ref, {
      ownerId: uid,
      warehouseId,
      id: entry.id,
      codigo: entry.codigo.slice(0, 32),
      ...updatePayload,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCutHistoryEntry(
  warehouseId: string,
  entryId: string
): Promise<void> {
  const path = `warehouses/${warehouseId}/cutHistory/${entryId}`;
  try {
    await deleteDoc(doc(db, `warehouses/${warehouseId}/cutHistory`, entryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createDailyClosingRecord(
  warehouseId: string,
  uid: string,
  record: DailyClosingRecord
): Promise<void> {
  const path = `warehouses/${warehouseId}/closingHistory/${record.id}`;
  const ref = doc(db, `warehouses/${warehouseId}/closingHistory`, record.id);
  try {
    await setDoc(ref, {
      ownerId: uid,
      warehouseId,
      id: record.id.slice(0, 128),
      dateKey: record.dateKey.slice(0, 16),
      closedAtIso: record.closedAtIso.slice(0, 64),
      responsavelNome: (record.responsavelNome || 'Operador').slice(0, 120),
      itensLancados: Math.max(0, Number(record.itensLancados) || 0),
      itensConferidos: Math.max(0, Number(record.itensConferidos) || 0),
      itensCortados: Math.max(0, Number(record.itensCortados) || 0),
      skusCortados: Math.max(0, Number(record.skusCortados) || 0),
      stockFileName: (record.stockFileName || '').slice(0, 200),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteDailyClosingRecord(
  warehouseId: string,
  closingId: string
): Promise<void> {
  const path = `warehouses/${warehouseId}/closingHistory/${closingId}`;
  try {
    await deleteDoc(doc(db, `warehouses/${warehouseId}/closingHistory`, closingId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
