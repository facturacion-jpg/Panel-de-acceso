import { arrayUnion, collection, deleteDoc, doc, getDocs, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { auth, db } from './firebase.js';

const COLLECTION = 'app_records';
const APP_ID = 'tallas';
const LEGACY_OWNER_KEY = 'tallas:legacy-import-owner';
const SHARED_PLAN_ID = 'tallas_shared_plan';
const recordId = (uid, id) => `tallas_${uid}_${String(id).replace(/\//g, '_')}`;
const planId = (uid) => `tallas_${uid}_plan`;

// Se activa cuando las reglas compartidas ya están publicadas. Mientras no lo
// estén, la app sigue guardando el plano en el documento propio de cada usuario.
let sharedWorkspace = false;

function readLegacy(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

function ownerFields(user) {
  if (!user?.uid || !user.email) throw new Error('Inicia sesión para guardar los datos de Tallas.');
  return { appId: APP_ID, ownerUid: user.uid, ownerEmail: user.email.trim() };
}

export const tallasKey = (item) => `${String(item?.oc ?? '').trim().toUpperCase()}|${String(item?.ref ?? '').trim().toUpperCase()}`;
const planKey = tallasKey;

// Une varias versiones del plano sin repetir OC/REF y conservando todos los colores.
function mergePlanRows(base, incoming) {
  const merged = base.map((item) => ({ ...item, colores: [...(item.colores || [])] }));
  const index = new Map(merged.map((item, position) => [planKey(item), position]));

  (incoming || []).forEach((item) => {
    if (!item) return;
    const key = planKey(item);
    const position = index.get(key);
    if (position === undefined) {
      index.set(key, merged.length);
      merged.push({ ...item, colores: [...(item.colores || [])] });
      return;
    }
    const existing = merged[position];
    if (!existing.marca && item.marca) existing.marca = item.marca;
    const colors = new Set((existing.colores || []).map((color) => String(color).trim().toUpperCase()));
    (item.colores || []).forEach((color) => {
      const normalized = String(color).trim().toUpperCase();
      if (!colors.has(normalized)) {
        existing.colores.push(color);
        colors.add(normalized);
      }
    });
  });

  return merged;
}

function mergePlans(plans) {
  return plans.reduce((merged, plan) => mergePlanRows(merged, Array.isArray(plan) ? plan : []), []);
}

async function fetchRecords(user) {
  try {
    // Los usuarios con acceso a Tallas comparten el mismo plano y los mismos sets.
    const snapshot = await getDocs(query(collection(db, COLLECTION), where('appId', '==', APP_ID)));
    return { records: snapshot.docs.map((item) => ({ docId: item.id, ...item.data() })), shared: true };
  } catch (error) {
    if (error?.code !== 'permission-denied') throw error;
    // Si las reglas nuevas aún no están publicadas, la app sigue funcionando con
    // los registros propios mientras el administrador las actualiza.
    const snapshot = await getDocs(query(
      collection(db, COLLECTION),
      where('ownerUid', '==', user.uid),
      where('appId', '==', APP_ID),
    ));
    return { records: snapshot.docs.map((item) => ({ docId: item.id, ...item.data() })), shared: false };
  }
}

export async function loadTallasData() {
  const user = auth.currentUser;
  ownerFields(user);
  const { records, shared } = await fetchRecords(user);
  sharedWorkspace = shared;
  const planRecords = [];
  const setRecords = [];

  records.forEach((item) => {
    if (item.recordType === 'plan') {
      planRecords.push(item);
    } else if (item.recordType === 'set' && item.record && item.record.id !== undefined && item.record.id !== null) {
      setRecords.push(item);
    }
  });

  const migrationOwner = localStorage.getItem(LEGACY_OWNER_KEY);
  const canReadLegacy = !migrationOwner || migrationOwner === user.uid;
  const userSets = readLegacy(`tallas:${user.uid}:sets`, null);
  const userPlan = readLegacy(`tallas:${user.uid}:plano`, null);
  const legacySets = userSets || (canReadLegacy ? readLegacy('sets', []) : []);
  const legacyPlan = userPlan || (canReadLegacy ? readLegacy('plano', []) : []);
  if (!migrationOwner) localStorage.setItem(LEGACY_OWNER_KEY, user.uid);

  const sharedPlanRecord = planRecords.find((item) => item.docId === SHARED_PLAN_ID);
  const ownPlanRecord = planRecords.find((item) => item.docId === planId(user.uid));
  const legacyPlanRows = Array.isArray(legacyPlan) ? legacyPlan : [];

  // Los ids eliminados se guardan en el plano como "lápidas" para que ninguna
  // copia antigua (de este o de otro navegador) vuelva a subir esos registros.
  const tombstoneSources = shared
    ? (sharedPlanRecord ? [sharedPlanRecord] : planRecords)
    : (ownPlanRecord ? [ownPlanRecord] : []);
  const deletedSetIds = new Set(tombstoneSources.flatMap((item) => (
    Array.isArray(item.deletedSetIds) ? item.deletedSetIds : []
  )).map(String));
  const deletedPlanKeys = new Set(tombstoneSources.flatMap((item) => (
    Array.isArray(item.deletedPlanKeys) ? item.deletedPlanKeys : []
  )));
  let plano;

  if (!shared) {
    // Reglas antiguas: no se tocan documentos ajenos. Se mantiene el plano
    // propio como hasta ahora para no perder nada mientras se publican.
    plano = Array.isArray(ownPlanRecord?.record) ? ownPlanRecord.record : legacyPlanRows;
    if (plano.length && !ownPlanRecord) {
      await saveTallasPlan(user, plano, undefined, [...deletedSetIds], [...deletedPlanKeys]);
    }
  } else if (sharedPlanRecord) {
    // El plano compartido es la fuente de verdad, así que las referencias
    // eliminadas no reaparecen. Solo se agregan los planos antiguos que todavía
    // no se hayan migrado, una única vez cada uno, y nunca se reincorporan las
    // referencias que ya se eliminaron.
    const migrated = Array.isArray(sharedPlanRecord.migratedSources) ? sharedPlanRecord.migratedSources : [];
    const pending = planRecords.filter((item) => item.docId !== SHARED_PLAN_ID && !migrated.includes(item.docId));
    // Si algún plano antiguo ya traía eliminaciones (por ejemplo, hechas antes
    // de publicar las reglas compartidas), se conservan al migrarlo.
    pending.forEach((item) => {
      (Array.isArray(item.deletedSetIds) ? item.deletedSetIds : []).forEach((id) => deletedSetIds.add(String(id)));
      (Array.isArray(item.deletedPlanKeys) ? item.deletedPlanKeys : []).forEach((key) => deletedPlanKeys.add(key));
    });
    const current = Array.isArray(sharedPlanRecord.record) ? sharedPlanRecord.record : [];
    if (pending.length) {
      const incoming = pending.map((item) => (Array.isArray(item.record) ? item.record : []).filter((row) => !deletedPlanKeys.has(planKey(row))));
      plano = mergePlans([current, ...incoming]);
      await saveTallasPlan(user, plano, [...migrated, ...pending.map((item) => item.docId)], [...deletedSetIds], [...deletedPlanKeys]);
    } else {
      plano = current;
    }
  } else {
    // Primera carga con las reglas compartidas: se unen todos los planos
    // existentes y la copia local, y se guarda el plano compartido. Se respetan
    // las referencias y sets que ya se habían eliminado antes de compartir.
    const sources = planRecords.map((item) => item.docId);
    const incoming = planRecords.map((item) => (
      Array.isArray(item.record) ? item.record : []
    ).filter((row) => !deletedPlanKeys.has(planKey(row))));
    plano = mergePlans([...incoming, legacyPlanRows.filter((row) => !deletedPlanKeys.has(planKey(row)))]);
    if (plano.length || sources.length) {
      await saveTallasPlan(user, plano, sources, [...deletedSetIds], [...deletedPlanKeys]);
    }
  }

  // El plano es la fuente de verdad: un set solo existe mientras su OC/REF siga
  // en el plano. Al eliminar una referencia, sus sets y auditorías desaparecen
  // también para el resto de usuarios y no se reimportan desde copias locales.
  const planKeys = new Set(plano.map(planKey));
  const setMap = new Map();
  setRecords.forEach((item) => {
    if (!planKeys.has(planKey(item.record))) return;
    // Si el set se eliminó junto con su referencia, no se vuelve a cargar aunque
    // alguna copia antigua haya quedado guardada en el navegador de otro usuario.
    if (deletedSetIds.has(String(item.record.id))) return;
    const key = String(item.record.id);
    // Al compartir puede haber copias del mismo set creadas antes por cada
    // usuario: se conserva una sola y se recuerda su documento original.
    if (!setMap.has(key)) setMap.set(key, { ...item.record, _docId: item.docId });
  });

  const missingLegacySets = [];
  (Array.isArray(legacySets) ? legacySets : []).forEach((record) => {
    if (record?.id === undefined || record?.id === null) return;
    if (!planKeys.has(planKey(record))) return;
    if (deletedSetIds.has(String(record.id))) return;
    const key = String(record.id);
    if (!setMap.has(key)) {
      setMap.set(key, { ...record });
      missingLegacySets.push(record);
    }
  });

  const sets = [...setMap.values()];
  if (missingLegacySets.length) {
    await Promise.all(missingLegacySets.map((record) => saveTallasSet(user, record)));
  }
  if (canReadLegacy && ((Array.isArray(legacySets) && legacySets.length) || legacyPlanRows.length)) {
    localStorage.setItem(LEGACY_OWNER_KEY, user.uid);
  }
  return { sets, plano, shared };
}

export function saveTallasSet(user, record) {
  // _docId identifica el documento original para que cualquier usuario con
  // acceso actualice el mismo set y no cree una copia con su propio uid.
  const { _docId, ...cleanRecord } = record || {};
  return setDoc(doc(db, COLLECTION, _docId || recordId(user.uid, cleanRecord.id)), {
    ...ownerFields(user), recordType: 'set', record: cleanRecord, updatedAt: serverTimestamp(),
  }, { merge: true });
}

export function deleteTallasSet(user, record) {
  if (!record) return Promise.resolve();
  // Igual que al guardar: se elimina el documento original, sin importar quién
  // lo haya creado, para que el registro desaparezca para todos.
  return deleteDoc(doc(db, COLLECTION, record._docId || recordId(user.uid, record.id)));
}

// Elimina una referencia del plano y, con ella, todos sus sets y auditorías.
// Se borran todos los documentos que coincidan con la OC/REF (incluidas copias
// duplicadas de otros usuarios) y se guardan sus ids como eliminados para que
// no reaparezcan al migrar datos antiguos guardados en el navegador.
export async function deleteTallasReference(user, planRow, nextPlan, knownSets = []) {
  const targetKey = planKey(planRow);
  const { records } = await fetchRecords(user);
  const setDocs = records.filter((item) => item.recordType === 'set' && item.record && planKey(item.record) === targetKey);
  const deletedIds = new Set(setDocs.map((item) => String(item.record?.id)));
  knownSets.forEach((record) => {
    if (record?.id !== undefined && record?.id !== null) deletedIds.add(String(record.id));
  });

  // Se borran primero los sets; si algo falla, la referencia sigue en el plano y
  // se puede volver a intentar. Luego se guarda el plano sin la referencia.
  await Promise.all(setDocs.map((item) => deleteDoc(doc(db, COLLECTION, item.docId))));
  const missingKnown = knownSets.filter((record) => {
    const docId = record?._docId || recordId(user.uid, record?.id);
    return !setDocs.some((item) => item.docId === docId);
  });
  await Promise.all(missingKnown.map((record) => deleteTallasSet(user, record)));
  await saveTallasPlan(user, nextPlan, undefined, [...deletedIds], [targetKey]);
  return deletedIds.size;
}

export function saveTallasPlan(user, record, migratedSources, deletedSetIds, deletedPlanKeys) {
  // Antes de publicar las reglas se guarda en el documento propio; después, en
  // el documento compartido que leen todas las cuentas con acceso a Tallas.
  const documentId = sharedWorkspace ? SHARED_PLAN_ID : planId(user.uid);
  const data = {
    ...ownerFields(user), recordType: 'plan', record: Array.isArray(record) ? record : [], updatedAt: serverTimestamp(),
  };
  if (Array.isArray(migratedSources)) data.migratedSources = migratedSources;
  if (Array.isArray(deletedSetIds) && deletedSetIds.length) {
    data.deletedSetIds = arrayUnion(...deletedSetIds.map(String));
  }
  if (Array.isArray(deletedPlanKeys) && deletedPlanKeys.length) {
    data.deletedPlanKeys = arrayUnion(...deletedPlanKeys.map(String));
  }
  return setDoc(doc(db, COLLECTION, documentId), data, { merge: true });
}
