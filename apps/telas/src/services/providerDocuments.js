// Planos/documentos por proveedor de Telas.
// El archivo se guarda en Firebase Storage y los metadatos en Firestore
// (colección provider_documents), protegidos por reglas.
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { auth, db, storage } from '../firebase.js';

const COLLECTION = 'provider_documents';
const MAX_BYTES = 10 * 1024 * 1024;
const EXTENSIONES = ['.pdf', '.png', '.jpg', '.jpeg', '.xls', '.xlsx', '.doc', '.docx'];

const nombreSeguro = (nombre) => String(nombre || 'archivo')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-zA-Z0-9._-]+/g, '-');

const usuarioActual = (user) => {
  const sesion = user || auth.currentUser;
  if (!sesion?.uid || !sesion.email) throw new Error('Inicia sesión para gestionar los planos de proveedores.');
  return sesion;
};

export function subscribeProviderDocuments(onDocuments, onError) {
  return onSnapshot(
    collection(db, COLLECTION),
    (snapshot) => {
      const documentos = snapshot.docs
        .map((item) => ({ id: item.id, ...item.data() }))
        .sort((a, b) => String(a.proveedor || '').localeCompare(String(b.proveedor || ''), 'es')
          || String(b.fechaTexto || '').localeCompare(String(a.fechaTexto || '')));
      onDocuments(documentos);
    },
    onError
  );
}

export async function uploadProviderDocument({ proveedor, descripcion, archivo }, user) {
  const sesion = usuarioActual(user);
  if (!proveedor) throw new Error('Selecciona el proveedor.');
  if (!archivo) throw new Error('Selecciona el archivo del plano.');

  const extension = `.${String(archivo.name || '').split('.').pop().toLowerCase()}`;
  if (!EXTENSIONES.includes(extension)) {
    throw new Error(`Formato no permitido. Usa: ${EXTENSIONES.join(', ')}.`);
  }
  if (archivo.size > MAX_BYTES) throw new Error('El archivo supera el límite de 10 MB.');

  const documento = doc(collection(db, COLLECTION));
  const ruta = `provider_documents/${sesion.uid}/${documento.id}-${nombreSeguro(archivo.name)}`;

  try {
    await uploadBytes(ref(storage, ruta), archivo, {
      contentType: archivo.type || 'application/octet-stream',
      customMetadata: { proveedor, subidoPor: sesion.email },
    });
  } catch (error) {
    if (error?.code === 'storage/unauthorized' || error?.code === 'storage/unknown') {
      throw new Error('Firebase Storage rechazó la subida. Revisa que Storage esté habilitado y sus reglas publicadas.');
    }
    throw new Error(`No se pudo subir el archivo (${error?.code || 'error'}).`);
  }

  await setDoc(documento, {
    proveedor,
    nombre: archivo.name,
    descripcion: String(descripcion || '').trim(),
    contentType: archivo.type || 'application/octet-stream',
    tamano: archivo.size,
    storagePath: ruta,
    subidoPor: sesion.email,
    subidoPorUid: sesion.uid,
    fecha: serverTimestamp(),
    fechaTexto: new Date().toISOString(),
  });

  return documento.id;
}

export async function deleteProviderDocument(documento) {
  if (!documento?.id) return;
  if (documento.storagePath) {
    try {
      await deleteObject(ref(storage, documento.storagePath));
    } catch (error) {
      // Si el archivo ya no existe se continúa con los metadatos.
      if (error?.code !== 'storage/object-not-found') throw error;
    }
  }
  await deleteDoc(doc(db, COLLECTION, documento.id));
}

export async function openProviderDocument(documento) {
  if (!documento?.storagePath) return;
  const url = await getDownloadURL(ref(storage, documento.storagePath));
  window.open(url, '_blank', 'noopener');
}

// Para el mensaje de error: distingue entre "falta publicar reglas" y
// "la cuenta no tiene Telas habilitado". Devuelve true/false/null.
export async function diagnosticarAccesoPlanos(user) {
  const sesion = user || auth.currentUser;
  if (!sesion?.email) return null;
  try {
    const perfil = await getDoc(doc(db, 'app_access', sesion.email.trim().toLowerCase()));
    return perfil.exists() && perfil.data()?.access?.telas === true;
  } catch {
    return null;
  }
}

export const tamanoLegible = (bytes) => {
  const valor = Number(bytes) || 0;
  if (valor < 1024) return `${valor} B`;
  if (valor < 1024 * 1024) return `${Math.round(valor / 1024)} KB`;
  return `${(valor / (1024 * 1024)).toFixed(1)} MB`;
};
