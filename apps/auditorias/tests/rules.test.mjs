// Suite de regresión local para las reglas de Auditorías.
// Ejecutar SOLO contra Firebase Emulator Suite con datos sintéticos:
//   firebase emulators:exec --only firestore "npm --prefix apps/auditorias run test:rules"
// No lee ni modifica datos de producción y no imprime tokens, correos reales ni payloads.
import test, { after, before, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  setLogLevel,
  updateDoc,
  where,
} from 'firebase/firestore';

setLogLevel('silent');

const AQUI = dirname(fileURLToPath(import.meta.url));
const RULES = readFileSync(process.env.RULES_PATH || resolve(AQUI, '../../../firestore.rules'), 'utf8');
const PROYECTO = 'demo-auditorias-regresion';
const HOST = '127.0.0.1';
const PUERTO = 8080;

// Registro mínimo: método, ruta lógica, rol sintético, resultado y correlation ID.
let correlacion = 0;
const registrar = (metodo, ruta, rol, permitido) => {
  correlacion += 1;
  const estado = permitido ? 'PERMITIDO' : 'DENEGADO';
  console.log(`[REG-${String(correlacion).padStart(4, '0')}] ${metodo} ${ruta} rol=${rol} => ${estado}`);
};
const verificar = async (promesa, metodo, ruta, rol, debePermitir) => {
  if (debePermitir) {
    await assertSucceeds(promesa);
  } else {
    await assertFails(promesa);
  }
  registrar(metodo, ruta, rol, debePermitir);
};

const CORREOS = {
  sinVerificar: 'sin-verificar@ejemplo.test',
  sinPermiso: 'sin-permiso@ejemplo.test',
  propietario: 'propietario@ejemplo.test',
  otro: 'otro-auditor@ejemplo.test',
  adminClaim: 'admin-claim@ejemplo.test',
  adminDoc: 'admin-doc@ejemplo.test',
  tallas: 'tallas@ejemplo.test',
  telas: 'telas@ejemplo.test',
};

const UIDS = {
  sinVerificar: 'syn-u-unverified',
  sinPermiso: 'syn-u-noperm',
  propietario: 'syn-u-owner',
  otro: 'syn-u-other',
  adminClaim: 'syn-u-admin-claim',
  adminDoc: 'syn-u-admin-doc',
  modUI: 'syn-u-ui-tampered',
  tallas: 'syn-u-tallas',
  telas: 'syn-u-telas',
};

let env;

const contexto = (rol, uid, token = {}) => env.authenticatedContext(uid, token);

const CTX = {
  anon: () => env.unauthenticatedContext(),
  sinVerificar: () => contexto('sin-verificar', UIDS.sinVerificar, {
    email: CORREOS.sinVerificar, email_verified: false,
  }),
  sinPermiso: () => contexto('sin-permiso', UIDS.sinPermiso, {
    email: CORREOS.sinPermiso, email_verified: true,
  }),
  propietario: () => contexto('propietario', UIDS.propietario, {
    email: CORREOS.propietario, email_verified: true,
  }),
  otro: () => contexto('otro', UIDS.otro, {
    email: CORREOS.otro, email_verified: true,
  }),
  adminClaim: () => contexto('admin-claim', UIDS.adminClaim, {
    email: CORREOS.adminClaim, email_verified: true, admin: true,
  }),
  adminDoc: () => contexto('admin-doc', UIDS.adminDoc, {
    email: CORREOS.adminDoc, email_verified: true,
  }),
  // Simula un navegador modificado: banderas locales no existen en el token.
  uiManipulada: () => contexto('ui-tampered', UIDS.modUI, {
    email: CORREOS.sinPermiso, email_verified: true, esAdmin: true, isAdmin: true, admin: false,
  }),
  tallas: () => contexto('tallas', UIDS.tallas, {
    email: CORREOS.tallas, email_verified: true,
  }),
  telas: () => contexto('telas', UIDS.telas, {
    email: CORREOS.telas, email_verified: true,
  }),
};

const auditoriaValida = (autor, sobreescrituras = {}) => ({
  id: 1700000000001,
  auditor: autor,
  empresa: 'EMPRESA-SINTETICA',
  referencia: 'REF-SYN-001',
  loteNum: 'LOTE-SYN-001',
  tamañoLote: 100,
  nivelInspeccion: 'II',
  aqlMayores: '2.5',
  aqlMenores: '4.0',
  criticosAcRe: 0,
  planMuestreo: { letra: 'F', muestraTotal: 20 },
  defectos: { criticos: 0, mayores: 0, menores: 0 },
  segundas: { tela: 0, confeccion: 0, proceso: 0, total: 0, porcentaje: 0 },
  decision: { estado: 'APROBADO', texto: 'APROBADO' },
  comentarios: '',
  correo: { enviado: false, destinatario: 'Sin envío' },
  fecha: '2026-12-23',
  cantidadFotos: 0,
  ...sobreescrituras,
});

const observacionValida = (autor, sobreescrituras = {}) => ({
  id: 1700000000002,
  auditor: autor,
  fecha: '2026-12-23',
  referencia: 'REF-SYN-001',
  loteNum: 'LOTE-SYN-001',
  creadoEn: '2026-12-23T00:00:00.000Z',
  apariencia: 'sin hallazgos',
  medidas: 'sin hallazgos',
  empaque: 'sin hallazgos',
  insumos: 'sin hallazgos',
  segundas: 'sin hallazgos',
  ...sobreescrituras,
});

const COLECCIONES = [
  { nombre: 'auditorias', docId: 'syn-aud-01', dato: auditoriaValida, editable: false },
  { nombre: 'acompanamientos', docId: 'syn-obs-01', dato: observacionValida, editable: true },
  { nombre: 'revisiones_aprobacion', docId: 'syn-rev-01', dato: observacionValida, editable: true },
];

before(async () => {
  env = await initializeTestEnvironment({
    projectId: PROYECTO,
    firestore: { host: HOST, port: PUERTO, rules: RULES },
  });
});

after(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const permisos = [
      [CORREOS.sinVerificar, { crearte: true, tallas: true }],
      [CORREOS.propietario, { crearte: true, tallas: true }],
      [CORREOS.otro, { crearte: true }],
      [CORREOS.tallas, { tallas: true }],
      [CORREOS.telas, { telas: true }],
    ];
    for (const [email, access] of permisos) {
      await setDoc(doc(db, 'app_access', email), { email, access });
    }
    await setDoc(doc(db, 'admin_roles', UIDS.adminDoc), {
      role: 'admin', uid: UIDS.adminDoc, email: CORREOS.adminDoc,
    });
    for (const col of COLECCIONES) {
      await setDoc(doc(db, col.nombre, col.docId), col.dato(CORREOS.propietario));
    }
    await setDoc(doc(db, 'app_records', 'syn-rec-tallas-01'), {
      appId: 'tallas', recordType: 'set',
      ownerUid: UIDS.propietario, ownerEmail: CORREOS.propietario,
    });
    await setDoc(doc(db, 'app_records', 'syn-rec-telas-01'), {
      appId: 'telas', recordType: 'inspection',
      ownerUid: UIDS.tallas, ownerEmail: CORREOS.tallas,
    });
    const metadatosPlano = (uid, email) => ({
      proveedor: 'Proveedor Sintético',
      nombre: 'plano-sintetico.pdf',
      descripcion: '',
      contentType: 'application/pdf',
      tamano: 1024,
      storagePath: `provider_documents/${uid}/syn-plano.pdf`,
      subidoPor: email,
      subidoPorUid: uid,
      fechaTexto: '2026-12-23T00:00:00.000Z',
    });
    await setDoc(doc(db, 'provider_documents', 'syn-doc-propio'), {
      ...metadatosPlano(UIDS.telas, CORREOS.telas), fecha: new Date(),
    });
    await setDoc(doc(db, 'provider_documents', 'syn-doc-ajeno'), {
      ...metadatosPlano(UIDS.otro, CORREOS.otro), fecha: new Date(),
    });
  });
});

describe('Matriz rol × operación × colección (solo datos sintéticos)', () => {
  for (const col of COLECCIONES) {
    describe(col.nombre, () => {
      const rutaCol = `/${col.nombre}`;
      const rutaDoc = `/${col.nombre}/${col.docId}`;

      test('anónimo: sin acceso a ninguna operación', async () => {
        const db = CTX.anon().firestore();
        await verificar(getDoc(doc(db, col.nombre, col.docId)), 'GET', rutaDoc, 'anon', false);
        await verificar(getDocs(collection(db, col.nombre)), 'LIST', rutaCol, 'anon', false);
        await verificar(setDoc(doc(db, col.nombre, 'syn-new-anon'), col.dato(CORREOS.propietario)), 'CREATE', rutaCol, 'anon', false);
        await verificar(updateDoc(doc(db, col.nombre, col.docId), { comentarios: 'x' }), 'UPDATE', rutaDoc, 'anon', false);
        await verificar(deleteDoc(doc(db, col.nombre, col.docId)), 'DELETE', rutaDoc, 'anon', false);
      });

      test('autenticado sin verificar correo (aunque tenga app_access): denegado', async () => {
        const db = CTX.sinVerificar().firestore();
        await verificar(getDoc(doc(db, col.nombre, col.docId)), 'GET', rutaDoc, 'sin-verificar', false);
        await verificar(getDocs(collection(db, col.nombre)), 'LIST', rutaCol, 'sin-verificar', false);
        await verificar(setDoc(doc(db, col.nombre, 'syn-new-unver'), col.dato(CORREOS.sinVerificar)), 'CREATE', rutaCol, 'sin-verificar', false);
        await verificar(deleteDoc(doc(db, col.nombre, col.docId)), 'DELETE', rutaDoc, 'sin-verificar', false);
      });

      test('autenticado verificado sin app_access: denegado', async () => {
        const db = CTX.sinPermiso().firestore();
        await verificar(getDoc(doc(db, col.nombre, col.docId)), 'GET', rutaDoc, 'sin-permiso', false);
        await verificar(getDocs(query(collection(db, col.nombre), where('auditor', '==', CORREOS.sinPermiso))), 'LIST', rutaCol, 'sin-permiso', false);
        await verificar(setDoc(doc(db, col.nombre, 'syn-new-noperm'), col.dato(CORREOS.sinPermiso)), 'CREATE', rutaCol, 'sin-permiso', false);
        await verificar(deleteDoc(doc(db, col.nombre, col.docId)), 'DELETE', rutaDoc, 'sin-permiso', false);
      });

      test('UI modificada localmente no concede acceso a datos', async () => {
        const db = CTX.uiManipulada().firestore();
        await verificar(getDocs(collection(db, col.nombre)), 'LIST', rutaCol, 'ui-tampered', false);
        await verificar(setDoc(doc(db, col.nombre, 'syn-new-ui'), col.dato(CORREOS.sinPermiso)), 'CREATE', rutaCol, 'ui-tampered', false);
      });

      test('propietario: lectura y escritura propia, sin falsificación de autor ni campos', async () => {
        const db = CTX.propietario().firestore();
        const cambio = col.nombre === 'auditorias'
          ? { comentarios: 'actualizado' }
          : { apariencia: 'actualizado' };
        await verificar(getDoc(doc(db, col.nombre, col.docId)), 'GET', rutaDoc, 'propietario', true);
        await verificar(getDocs(query(collection(db, col.nombre), where('auditor', '==', CORREOS.propietario))), 'LIST', rutaCol, 'propietario', true);
        await verificar(getDocs(collection(db, col.nombre)), 'LIST-ALL', rutaCol, 'propietario', false);
        await verificar(setDoc(doc(db, col.nombre, 'syn-new-owner'), col.dato(CORREOS.propietario)), 'CREATE', rutaCol, 'propietario', true);
        await verificar(setDoc(doc(db, col.nombre, 'syn-fake-author'), col.dato(CORREOS.otro)), 'CREATE-FAKE-AUTHOR', rutaCol, 'propietario', false);
        await verificar(setDoc(doc(db, col.nombre, 'syn-fake-fields'), col.dato(CORREOS.propietario, {
          appId: 'auditorias', ownerUid: UIDS.otro, role: 'admin',
        })), 'CREATE-EXTRA-FIELDS', rutaCol, 'propietario', false);
        await verificar(updateDoc(doc(db, col.nombre, col.docId), cambio), 'UPDATE', rutaDoc, 'propietario', col.editable);
        await verificar(deleteDoc(doc(db, col.nombre, col.docId)), 'DELETE', rutaDoc, 'propietario', true);
      });

      test('usuario ajeno con app_access: no lee, edita ni borra registros de otro', async () => {
        const db = CTX.otro().firestore();
        await verificar(getDoc(doc(db, col.nombre, col.docId)), 'GET', rutaDoc, 'otro', false);
        await verificar(getDocs(query(collection(db, col.nombre), where('auditor', '==', CORREOS.propietario))), 'LIST', rutaCol, 'otro', false);
        await verificar(updateDoc(doc(db, col.nombre, col.docId), { comentarios: 'intronso', apariencia: 'intronso' }), 'UPDATE', rutaDoc, 'otro', false);
        await verificar(deleteDoc(doc(db, col.nombre, col.docId)), 'DELETE', rutaDoc, 'otro', false);
      });

      test('admin con Custom Claim: acceso completo y append-only en auditorias', async () => {
        const db = CTX.adminClaim().firestore();
        await verificar(getDoc(doc(db, col.nombre, col.docId)), 'GET', rutaDoc, 'admin-claim', true);
        await verificar(getDocs(collection(db, col.nombre)), 'LIST-ALL', rutaCol, 'admin-claim', true);
        await verificar(setDoc(doc(db, col.nombre, 'syn-new-admin'), col.dato(CORREOS.propietario, { auditor: CORREOS.adminClaim })), 'CREATE', rutaCol, 'admin-claim', true);
        await verificar(updateDoc(doc(db, col.nombre, col.docId), col.nombre === 'auditorias' ? { comentarios: 'x' } : { apariencia: 'x' }), 'UPDATE', rutaDoc, 'admin-claim', col.editable);
        await verificar(deleteDoc(doc(db, col.nombre, col.docId)), 'DELETE', rutaDoc, 'admin-claim', true);
      });

      test('admin con documento /admin_roles/{uid}: consulta autorizada', async () => {
        const db = CTX.adminDoc().firestore();
        await verificar(getDocs(collection(db, col.nombre)), 'LIST-ALL', rutaCol, 'admin-doc', true);
        await verificar(getDoc(doc(db, col.nombre, col.docId)), 'GET', rutaDoc, 'admin-doc', true);
      });
    });
  }

  test('admin_roles: un usuario no puede autoasignarse rol de administrador', async () => {
    const propio = CTX.propietario().firestore();
    await verificar(getDoc(doc(propio, 'admin_roles', UIDS.propietario)), 'GET', `/admin_roles/${UIDS.propietario}`, 'propietario', true);
    await verificar(setDoc(doc(propio, 'admin_roles', UIDS.propietario), { role: 'admin' }), 'CREATE', '/admin_roles', 'propietario', false);
    await verificar(deleteDoc(doc(propio, 'admin_roles', UIDS.adminDoc)), 'DELETE', `/admin_roles/${UIDS.adminDoc}`, 'propietario', false);
    const admin = CTX.adminClaim().firestore();
    await verificar(setDoc(doc(admin, 'admin_roles', UIDS.propietario), { role: 'admin' }), 'CREATE', '/admin_roles', 'admin-claim', true);
  });

  test('regresión sin cambios en Tallas/Telas: reglas heredadas siguen vigentes', async () => {
    const tallas = CTX.tallas().firestore();
    await verificar(getDocs(query(collection(tallas, 'app_records'), where('appId', '==', 'tallas'))), 'LIST', '/app_records?appId=tallas', 'tallas', true);
    await verificar(getDoc(doc(tallas, 'app_records', 'syn-rec-telas-01')), 'GET', '/app_records/syn-rec-telas-01', 'tallas', false);
  });

  describe('provider_documents (planos de proveedores de Telas)', () => {
    const metadatos = (uid, email, sobreescrituras = {}) => ({
      proveedor: 'Proveedor Sintético',
      nombre: 'plano-sintetico.pdf',
      descripcion: '',
      contentType: 'application/pdf',
      tamano: 1024,
      storagePath: `provider_documents/${uid}/syn-plano.pdf`,
      subidoPor: email,
      subidoPorUid: uid,
      fecha: serverTimestamp(),
      fechaTexto: '2026-12-23T00:00:00.000Z',
      ...sobreescrituras,
    });

    test('anónimo: denegado', async () => {
      const db = CTX.anon().firestore();
      await verificar(getDoc(doc(db, 'provider_documents', 'syn-doc-ajeno')), 'GET', '/provider_documents/syn-doc-ajeno', 'anon', false);
      await verificar(setDoc(doc(db, 'provider_documents', 'syn-new-anon'), metadatos(UIDS.telas, CORREOS.telas)), 'CREATE', '/provider_documents', 'anon', false);
    });

    test('sin acceso a Telas: denegado', async () => {
      const db = CTX.otro().firestore();
      await verificar(getDocs(collection(db, 'provider_documents')), 'LIST', '/provider_documents', 'otro', false);
      await verificar(setDoc(doc(db, 'provider_documents', 'syn-new-otro'), metadatos(UIDS.otro, CORREOS.otro)), 'CREATE', '/provider_documents', 'otro', false);
    });

    test('con acceso a Telas: consulta compartida y subida propia', async () => {
      const db = CTX.telas().firestore();
      await verificar(getDocs(collection(db, 'provider_documents')), 'LIST', '/provider_documents', 'telas', true);
      await verificar(getDoc(doc(db, 'provider_documents', 'syn-doc-ajeno')), 'GET', '/provider_documents/syn-doc-ajeno', 'telas', true);
      await verificar(setDoc(doc(db, 'provider_documents', 'syn-doc-nuevo'), metadatos(UIDS.telas, CORREOS.telas)), 'CREATE', '/provider_documents', 'telas', true);
    });

    test('no se puede falsificar autor, uid ni la ruta del archivo', async () => {
      const db = CTX.telas().firestore();
      await verificar(setDoc(doc(db, 'provider_documents', 'syn-fake-autor'), metadatos(UIDS.telas, CORREOS.telas, { subidoPor: CORREOS.otro })), 'CREATE-FAKE-AUTHOR', '/provider_documents', 'telas', false);
      await verificar(setDoc(doc(db, 'provider_documents', 'syn-fake-uid'), metadatos(UIDS.telas, CORREOS.telas, { subidoPorUid: UIDS.otro })), 'CREATE-FAKE-UID', '/provider_documents', 'telas', false);
      await verificar(setDoc(doc(db, 'provider_documents', 'syn-fake-ruta'), metadatos(UIDS.telas, CORREOS.telas, { storagePath: `provider_documents/${UIDS.otro}/plano.pdf` })), 'CREATE-FAKE-PATH', '/provider_documents', 'telas', false);
    });

    test('no se puede editar ni borrar el plano de otro; sí borrar el propio', async () => {
      const db = CTX.telas().firestore();
      await verificar(updateDoc(doc(db, 'provider_documents', 'syn-doc-propio'), { descripcion: 'x' }), 'UPDATE', '/provider_documents/syn-doc-propio', 'telas', false);
      await verificar(deleteDoc(doc(db, 'provider_documents', 'syn-doc-ajeno')), 'DELETE', '/provider_documents/syn-doc-ajeno', 'telas', false);
      await verificar(deleteDoc(doc(db, 'provider_documents', 'syn-doc-propio')), 'DELETE', '/provider_documents/syn-doc-propio', 'telas', true);
    });
  });
});
