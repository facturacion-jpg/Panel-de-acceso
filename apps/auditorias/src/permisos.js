import { getIdTokenResult, sendEmailVerification } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { db } from './firebase.js';

// Espera mínima entre envíos del correo de verificación (limite de solicitudes en cliente).
const REENVIO_VERIFICACION_MS = 60_000;
let ultimoReenvio = 0;

export const limpiarCacheLocal = (email) => {
  const normalizado = String(email || '').trim().toLowerCase();
  if (!normalizado) return;
  [
    `auditorias_textil_local_db:${normalizado}`,
    `auditorias_acompanamientos_local_db:${normalizado}`,
    `auditorias_revisiones_local_db:${normalizado}`,
  ].forEach((clave) => {
    try { localStorage.removeItem(clave); } catch (_) {}
  });
};

export const esErrorAutorizacion = (error) => {
  const codigo = String(error?.code || '');
  return codigo.includes('permission-denied')
    || codigo.includes('unauthenticated')
    || codigo.includes('user-token-expired')
    || codigo.includes('user-disabled')
    || codigo.includes('user-deleted')
    || codigo === '401'
    || codigo === '403';
};

// El rol proviene del token firmado (Custom Claim asignada con Admin SDK) o de
// /admin_roles/{uid}, protegido por reglas. Nunca de una comparación de correo
// ni de una bandera escrita en el navegador.
export const consultarRolAdministrador = async (user) => {
  if (!user?.uid) return false;
  try {
    const resultado = await getIdTokenResult(user);
    if (resultado.claims?.admin === true) return true;
  } catch {
    return false;
  }
  try {
    const perfil = await getDoc(doc(db, 'admin_roles', user.uid));
    return perfil.exists() && perfil.data()?.role === 'admin';
  } catch {
    return false;
  }
};

export const enviarVerificacionConLimite = async (user) => {
  if (!user) throw new Error('No hay una sesión activa para verificar.');
  const ahora = Date.now();
  const espera = REENVIO_VERIFICACION_MS - (ahora - ultimoReenvio);
  if (espera > 0) {
    const error = new Error(`Espera ${Math.ceil(espera / 1000)} s antes de reenviar el correo.`);
    error.code = 'verificacion/limite-local';
    throw error;
  }
  await sendEmailVerification(user);
  ultimoReenvio = ahora;
};

// Comprueba identidad verificada y permisos en la fuente confiable antes de
// autorizar la interfaz. Las reglas de Firestore repiten esta comprobación en
// cada operación, aunque el JavaScript local sea modificado.
export const validarAccesoAuditorias = async (user) => {
  if (!user?.email) {
    return { autorizado: false, esAdmin: false, motivo: 'sin-sesion' };
  }

  try {
    await user.getIdToken();
  } catch {
    limpiarCacheLocal(user.email);
    return { autorizado: false, esAdmin: false, motivo: 'sesion-invalida' };
  }

  // Verificar el correo ocurre fuera de la app (enlace de Firebase). El objeto
  // de sesión y su token siguen diciendo "sin verificar" hasta recargarlos, así
  // que se refrescan aquí para que "Ya verifiqué mi correo" funcione sin tener
  // que cerrar y abrir sesión.
  if (user.emailVerified !== true) {
    try {
      await user.reload();
      if (user.emailVerified === true) await user.getIdToken(true);
    } catch { /* sin red: se mantiene el estado conocido */ }
  }

  if (user.emailVerified !== true) {
    limpiarCacheLocal(user.email);
    return { autorizado: false, esAdmin: false, motivo: 'correo-sin-verificar' };
  }

  const esAdmin = await consultarRolAdministrador(user);
  if (!esAdmin) {
    try {
      const perfil = await getDoc(doc(db, 'app_access', user.email.trim().toLowerCase()));
      if (!(perfil.exists() && perfil.data()?.access?.crearte === true)) {
        limpiarCacheLocal(user.email);
        return { autorizado: false, esAdmin: false, motivo: 'sin-permiso' };
      }
    } catch (error) {
      limpiarCacheLocal(user.email);
      throw error;
    }
  }

  return { autorizado: true, esAdmin, motivo: 'autorizado' };
};
