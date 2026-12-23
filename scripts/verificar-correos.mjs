// Herramienta de una sola vez para las cuentas que YA existen en Firebase Auth.
// Se ejecuta en tu computador con el Admin SDK; nunca desde el navegador.
//
// Uso:
//   node scripts/verificar-correos.mjs                          → solo consulta el estado
//   node scripts/verificar-correos.mjs --enlaces                 → exporta enlaces de verificación a CSV
//   node scripts/verificar-correos.mjs --aplicar correo@x.com   → marca ese correo como verificado
//   node scripts/verificar-correos.mjs --aplicar --todos         → marca TODOS los no verificados
//
// Credenciales aceptadas, en este orden:
//   1. Clave de servicio en service-account.json (o SERVICE_ACCOUNT_PATH).
//      Si la organización prohíbe crear claves, usa la opción 2.
//   2. Credenciales de usuario de gcloud: `gcloud auth application-default login`.
// Ninguna credencial se versiona: service-account.json está ignorado por git.
import { readFileSync, writeFileSync } from 'node:fs';
import { applicationDefault, cert, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const RUTA_CUENTA = process.env.SERVICE_ACCOUNT_PATH || 'service-account.json';
const ARCHIVO_ENLACES = 'verificacion-enlaces.csv';

const leerProyecto = () => {
  if (process.env.FIREBASE_PROJECT_ID) return process.env.FIREBASE_PROJECT_ID;
  try { return JSON.parse(readFileSync('.firebaserc', 'utf8')).projects?.default || ''; } catch { return ''; }
};

const rutaCuenta = (() => {
  try { return readFileSync(RUTA_CUENTA, 'utf8'); } catch { return null; }
})();

if (rutaCuenta) {
  initializeApp({ credential: cert(JSON.parse(rutaCuenta)), projectId: leerProyecto() || undefined });
  console.log(`Credenciales: clave de servicio (${RUTA_CUENTA})`);
} else {
  initializeApp({ credential: applicationDefault(), projectId: leerProyecto() || undefined });
  console.log('Credenciales: usuario de gcloud (application default)');
}

const auth = getAuth();

const args = process.argv.slice(2);
const aplicar = args.includes('--aplicar');
const todos = args.includes('--todos');
const exportarEnlaces = args.includes('--enlaces');
const correosPedidos = args
  .filter((arg) => !arg.startsWith('--'))
  .map((correo) => correo.trim().toLowerCase());

if (aplicar && !todos && correosPedidos.length === 0) {
  console.error('Para marcar correos como verificados indica cuáles: --aplicar correo@dominio.com ...');
  console.error('O usa --aplicar --todos si ya confirmaste que TODAS esas cuentas controlan su buzón.');
  process.exit(1);
}

// Recorre todas las cuentas (la API devuelve páginas de 1000).
const cuentas = [];
let pagina;
try {
  pagina = await auth.listUsers(1000);
} catch (error) {
  console.error(`No se pudieron leer las cuentas: ${error?.message || error}`);
  console.error('Sin clave de servicio, inicia sesión primero con: gcloud auth application-default login');
  process.exit(1);
}
cuentas.push(...pagina.users);
while (pagina.pageToken) {
  pagina = await auth.listUsers(1000, pagina.pageToken);
  cuentas.push(...pagina.users);
}

const sinVerificar = cuentas.filter((u) => u.email && u.emailVerified !== true);
const verificadas = cuentas.filter((u) => u.emailVerified === true);
const deshabilitadas = cuentas.filter((u) => u.disabled);

console.log(`Cuentas totales: ${cuentas.length}`);
console.log(`  verificadas:   ${verificadas.length}`);
console.log(`  sin verificar: ${sinVerificar.length}`);
console.log(`  deshabilitadas: ${deshabilitadas.length}`);

if (sinVerificar.length) {
  console.log('\nCorreos pendientes de verificación:');
  for (const usuario of sinVerificar) {
    console.log(`  - ${usuario.email}${usuario.disabled ? ' (deshabilitada)' : ''}`);
  }
}

if (exportarEnlaces) {
  const filas = ['correo,enlace'];
  for (const usuario of sinVerificar) {
    if (usuario.disabled) continue;
    try {
      const enlace = await auth.generateEmailVerificationLink(usuario.email);
      filas.push(`${usuario.email},"${enlace}"`);
    } catch (error) {
      console.error(`No se pudo generar enlace para ${usuario.email}: ${error?.code || error?.message || 'error'}`);
    }
  }
  writeFileSync(ARCHIVO_ENLACES, filas.join('\n'), 'utf8');
  console.log(`\nEnlaces guardados en ${ARCHIVO_ENLACES} (ignorado por git). Son enlaces sensibles: solo para su dueño.`);
}

if (aplicar) {
  const objetivos = todos
    ? sinVerificar
    : sinVerificar.filter((u) => correosPedidos.includes((u.email || '').toLowerCase()));

  if (correosPedidos.length && !todos) {
    const faltantes = correosPedidos.filter(
      (correo) => !sinVerificar.some((u) => (u.email || '').toLowerCase() === correo));
    if (faltantes.length) console.warn(`No están pendientes o no existen: ${faltantes.join(', ')}`);
  }

  console.log(`\nMarcando ${objetivos.length} correo(s) como verificados…`);
  for (const usuario of objetivos) {
    await auth.updateUser(usuario.uid, { emailVerified: true });
    console.log(`  verificado: ${usuario.email}`);
  }
  console.log('Listo. Hazlo solo cuando hayas confirmado por otro medio que la cuenta controla su buzón.');
}
