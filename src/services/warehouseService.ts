import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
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
  FiscalItem,
  PhysicalCount,
  StockItem,
  TeamMember,
  WarehouseMeta,
} from '../types/warehouse';

export async function ensureUserAndWarehouse(user: User): Promise<WarehouseMeta> {
  const uid = user.uid;
  const userPath = `users/${uid}`;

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
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  const whQueryPath = 'warehouses';
  try {
    const q = query(collection(db, 'warehouses'), where('ownerId', '==', uid), limit(1));
    const snap = await getDocs(q);
    if (!snap.empty) {
      const data = snap.docs[0].data();
      return {
        id: data.id,
        ownerId: data.ownerId,
        name: data.name,
        stockFileName: data.stockFileName,
        cadastroFileName: data.cadastroFileName,
        fiscalFileName: data.fiscalFileName,
        stockUpdatedAt: data.stockUpdatedAt,
        cadastroUpdatedAt: data.cadastroUpdatedAt,
        fiscalUpdatedAt: data.fiscalUpdatedAt,
        maxSkuThreshold: data.maxSkuThreshold ?? 10,
        onlyWithSaida: data.onlyWithSaida ?? true,
        stockCount: data.stockCount ?? 0,
        cadastroCount: data.cadastroCount ?? 0,
        fiscalCount: data.fiscalCount ?? 0,
      };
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

export async function fetchWarehouseDatasets(
  warehouseId: string,
  uid: string
): Promise<{
  catalog: CatalogItem[];
  stock: StockItem[];
  fiscal: FiscalItem[];
  branding: BrandingSetting | null;
  teamMembers: TeamMember[];
}> {
  try {
    const [catSnap, stockSnap, fiscalSnap, brandSnap, teamSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, `warehouses/${warehouseId}/catalogItems`),
          where('ownerId', '==', uid),
          limit(1000)
        )
      ),
      getDocs(
        query(
          collection(db, `warehouses/${warehouseId}/stockItems`),
          where('ownerId', '==', uid),
          limit(1000)
        )
      ),
      getDocs(
        query(
          collection(db, `warehouses/${warehouseId}/fiscalItems`),
          where('ownerId', '==', uid),
          limit(1000)
        )
      ),
      getDoc(doc(db, `warehouses/${warehouseId}/settings`, 'branding')),
      getDocs(
        query(
          collection(db, `warehouses/${warehouseId}/teamMembers`),
          where('ownerId', '==', uid),
          limit(200)
        )
      ),
    ]);

    const catalog = catSnap.docs.map((d) => {
      const x = d.data();
      return {
        codigo: x.codigo,
        descricao: x.descricao,
        fatorSku: x.fatorSku,
        fatorPallet: x.fatorPallet,
        lastro: x.lastro,
      } satisfies CatalogItem;
    });

    const stock = stockSnap.docs.map((d) => {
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

    const fiscal = fiscalSnap.docs.map((d) => {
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

    let branding: BrandingSetting | null = null;
    if (brandSnap.exists()) {
      const b = brandSnap.data();
      branding = {
        companyName: b.companyName,
        unitCode: b.unitCode || '',
        logoDataUrl: b.logoDataUrl || '',
      };
    }

    const teamMembers = teamSnap.docs.map((d) => {
      const m = d.data();
      return {
        id: m.id,
        nome: m.nome,
        email: m.email || '',
        funcao: m.funcao,
        unidade: m.unidade || '',
        ativo: Boolean(m.ativo),
      } satisfies TeamMember;
    });

    return { catalog, stock, fiscal, branding, teamMembers };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `warehouses/${warehouseId}/datasets`);
  }
}

export async function saveBrandingSetting(
  warehouseId: string,
  uid: string,
  branding: BrandingSetting
): Promise<void> {
  const path = `warehouses/${warehouseId}/settings/branding`;
  const ref = doc(db, `warehouses/${warehouseId}/settings`, 'branding');
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        companyName: branding.companyName.slice(0, 120),
        unitCode: branding.unitCode.slice(0, 40),
        logoDataUrl: branding.logoDataUrl.slice(0, 200000),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        companyName: branding.companyName.slice(0, 120),
        unitCode: branding.unitCode.slice(0, 40),
        logoDataUrl: branding.logoDataUrl.slice(0, 200000),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function upsertTeamMember(
  warehouseId: string,
  uid: string,
  member: TeamMember
): Promise<void> {
  const path = `warehouses/${warehouseId}/teamMembers/${member.id}`;
  const ref = doc(db, `warehouses/${warehouseId}/teamMembers`, member.id);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        nome: member.nome.slice(0, 120),
        email: member.email.slice(0, 254),
        funcao: member.funcao,
        unidade: member.unidade.slice(0, 40),
        ativo: member.ativo,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        id: member.id,
        nome: member.nome.slice(0, 120),
        email: member.email.slice(0, 254),
        funcao: member.funcao,
        unidade: member.unidade.slice(0, 40),
        ativo: member.ativo,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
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

export async function upsertSingleCatalogItem(
  warehouseId: string,
  uid: string,
  item: CatalogItem
): Promise<void> {
  const path = `warehouses/${warehouseId}/catalogItems/${item.codigo}`;
  try {
    await setDoc(doc(db, `warehouses/${warehouseId}/catalogItems`, item.codigo), {
      ownerId: uid,
      codigo: item.codigo,
      descricao: item.descricao.slice(0, 200),
      fatorSku: item.fatorSku,
      fatorPallet: item.fatorPallet,
      lastro: item.lastro,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSingleCatalogItem(warehouseId: string, codigo: string): Promise<void> {
  const path = `warehouses/${warehouseId}/catalogItems/${codigo}`;
  try {
    await deleteDoc(doc(db, `warehouses/${warehouseId}/catalogItems`, codigo));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function upsertSingleStockItem(
  warehouseId: string,
  uid: string,
  item: StockItem
): Promise<void> {
  const path = `warehouses/${warehouseId}/stockItems/${item.codigo}`;
  try {
    await setDoc(doc(db, `warehouses/${warehouseId}/stockItems`, item.codigo), {
      ownerId: uid,
      codigo: item.codigo,
      descricao: item.descricao.slice(0, 200),
      unidadeMedida: item.unidadeMedida.slice(0, 32),
      gradeEstoque: item.gradeEstoque,
      gradeCadastrada: item.gradeCadastrada,
      reserva: item.reserva,
      saida: item.saida,
      saldoDisponivel: item.saldoDisponivel,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSingleStockItem(warehouseId: string, codigo: string): Promise<void> {
  const path = `warehouses/${warehouseId}/stockItems/${codigo}`;
  try {
    await deleteDoc(doc(db, `warehouses/${warehouseId}/stockItems`, codigo));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribePhysicalCounts(
  warehouseId: string,
  uid: string,
  onData: (counts: Record<string, PhysicalCount>) => void
): Unsubscribe {
  const path = `warehouses/${warehouseId}/counts`;
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(500));

  return onSnapshot(
    q,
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
          updatedAtIso: d.updatedAt?.toDate ? d.updatedAt.toDate().toISOString() : undefined,
        };
      });
      onData(map);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

async function commitInChunks(
  ops: Array<(batch: ReturnType<typeof writeBatch>) => void>,
  path: string
) {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const chunk = ops.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    chunk.forEach((fn) => fn(batch));
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }
}

export async function saveCatalogDataset(
  warehouseId: string,
  uid: string,
  items: CatalogItem[],
  fileName: string,
  updatedAtIso: string
): Promise<void> {
  const colPath = `warehouses/${warehouseId}/catalogItems`;
  const ops = items.map((item) => (batch: ReturnType<typeof writeBatch>) => {
    batch.set(doc(db, colPath, item.codigo), {
      ownerId: uid,
      codigo: item.codigo,
      descricao: item.descricao.slice(0, 200),
      fatorSku: item.fatorSku,
      fatorPallet: item.fatorPallet,
      lastro: item.lastro,
      updatedAt: serverTimestamp(),
    });
  });

  await commitInChunks(ops, colPath);
  await updateWarehouseSettings(warehouseId, {
    cadastroFileName: fileName.slice(0, 200),
    cadastroUpdatedAt: updatedAtIso,
    cadastroCount: items.length,
  });
}

export async function saveStockDataset(
  warehouseId: string,
  uid: string,
  items: StockItem[],
  existingCodes: string[],
  fileName: string,
  updatedAtIso: string
): Promise<void> {
  const colPath = `warehouses/${warehouseId}/stockItems`;
  const incomingSet = new Set(items.map((i) => i.codigo));
  const staleCodes = existingCodes.filter((c) => !incomingSet.has(c));

  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [
    ...staleCodes.map((code) => (batch: ReturnType<typeof writeBatch>) => {
      batch.delete(doc(db, colPath, code));
    }),
    ...items.map((item) => (batch: ReturnType<typeof writeBatch>) => {
      batch.set(doc(db, colPath, item.codigo), {
        ownerId: uid,
        codigo: item.codigo,
        descricao: item.descricao.slice(0, 200),
        unidadeMedida: item.unidadeMedida.slice(0, 32),
        gradeEstoque: item.gradeEstoque,
        gradeCadastrada: item.gradeCadastrada,
        reserva: item.reserva,
        saida: item.saida,
        saldoDisponivel: item.saldoDisponivel,
        updatedAt: serverTimestamp(),
      });
    }),
  ];

  await commitInChunks(ops, colPath);
  await updateWarehouseSettings(warehouseId, {
    stockFileName: fileName.slice(0, 200),
    stockUpdatedAt: updatedAtIso,
    stockCount: items.length,
  });
}

export async function saveFiscalDataset(
  warehouseId: string,
  uid: string,
  items: FiscalItem[],
  existingCodes: string[],
  fileName: string,
  updatedAtIso: string
): Promise<void> {
  const colPath = `warehouses/${warehouseId}/fiscalItems`;
  const incomingSet = new Set(items.map((i) => i.codigo));
  const staleCodes = existingCodes.filter((c) => !incomingSet.has(c));

  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [
    ...staleCodes.map((code) => (batch: ReturnType<typeof writeBatch>) => {
      batch.delete(doc(db, colPath, code));
    }),
    ...items.map((item) => (batch: ReturnType<typeof writeBatch>) => {
      batch.set(doc(db, colPath, item.codigo), {
        ownerId: uid,
        codigo: item.codigo,
        descricao: item.descricao.slice(0, 200),
        unidade: item.unidade.slice(0, 24),
        rawDisponivel: item.rawDisponivel.slice(0, 32),
        fiscalSkuFechado: item.fiscalSkuFechado,
        fiscalUnidadeAvulsa: item.fiscalUnidadeAvulsa,
        transitoSku: item.transitoSku,
        saldoAtualSku: item.saldoAtualSku,
        updatedAt: serverTimestamp(),
      });
    }),
  ];

  await commitInChunks(ops, colPath);
  await updateWarehouseSettings(warehouseId, {
    fiscalFileName: fileName.slice(0, 200),
    fiscalUpdatedAt: updatedAtIso,
    fiscalCount: items.length,
  });
}

export async function upsertPhysicalCount(
  warehouseId: string,
  uid: string,
  count: PhysicalCount
): Promise<void> {
  const path = `warehouses/${warehouseId}/counts/${count.codigo}`;
  const ref = doc(db, `warehouses/${warehouseId}/counts`, count.codigo);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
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
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        warehouseId,
        codigo: count.codigo,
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
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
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
