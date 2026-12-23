import {
  collection,
  addDoc,
  setDoc,
  getDocs,
  deleteDoc,
  doc,
  query,
  where,
} from 'firebase/firestore';
import { db } from './firebase.js';

// La decisión de mostrar el historial completo no se toma por correo en el
// cliente: App.jsx la obtiene de la fuente confiable (`permisos.js`) y la pasa
// explícitamente; las reglas de Firestore vuelven a validarla en cada lectura.
const consultaHistorial = (coleccion, emailUsuario, esAdministrador) =>
  esAdministrador
    ? collection(db, coleccion)
    : query(collection(db, coleccion), where('auditor', '==', String(emailUsuario || '').trim().toLowerCase()));

export const guardarEnFirestore = async (registro) => {
  const { fotos, ...sinFotos } = registro;
  const ref = await addDoc(collection(db, 'auditorias'), {
    ...sinFotos,
    cantidadFotos: fotos?.length || 0,
  });
  return ref.id;
};

export const cargarDeFirestore = async (emailUsuario, esAdministrador = false) => {
  try {
    // Evita pedir un índice compuesto para auditor + id; el orden se aplica
    // después de leer los documentos autorizados.
    const consulta = consultaHistorial('auditorias', emailUsuario, esAdministrador);
    const snapshot = await getDocs(consulta);
    return snapshot.docs
      .map((item) => ({ ...item.data(), _firestoreId: item.id }))
      .sort((a, b) => (Number(b.id) || Date.parse(b.fecha || '') || 0)
        - (Number(a.id) || Date.parse(a.fecha || '') || 0));
  } catch (error) {
    console.error('Error cargando Firestore:', error);
    throw error;
  }
};

export const eliminarDeFirestore = async (firestoreId) => {
  await deleteDoc(doc(db, 'auditorias', firestoreId));
};

// Los acompañamientos son observaciones previas a la auditoría final. Se guardan
// en su propia colección para no mezclarlos con los registros AQL existentes.
export const guardarAcompanamiento = async (registro) => {
  const { _firestoreId, ...datos } = registro;
  if (_firestoreId) {
    await setDoc(doc(db, 'acompanamientos', _firestoreId), datos);
    return _firestoreId;
  }
  const ref = await addDoc(collection(db, 'acompanamientos'), datos);
  return ref.id;
};

export const cargarAcompanamientos = async (emailUsuario, esAdministrador = false) => {
  try {
    const consulta = consultaHistorial('acompanamientos', emailUsuario, esAdministrador);
    const snapshot = await getDocs(consulta);
    return snapshot.docs
      .map((item) => ({ ...item.data(), _firestoreId: item.id }))
      .sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0)
        || String(b.fecha || '').localeCompare(String(a.fecha || '')));
  } catch (error) {
    console.error('Error cargando acompañamientos de Firestore:', error);
    throw error;
  }
};

export const eliminarAcompanamiento = async (firestoreId) => {
  await deleteDoc(doc(db, 'acompanamientos', firestoreId));
};

// Revisión y aprobación: segunda etapa de observaciones. Usa su propia colección
// para que sus registros no se mezclen con los acompañamientos previos.
export const guardarRevision = async (registro) => {
  const { _firestoreId, ...datos } = registro;
  if (_firestoreId) {
    await setDoc(doc(db, 'revisiones_aprobacion', _firestoreId), datos);
    return _firestoreId;
  }
  const ref = await addDoc(collection(db, 'revisiones_aprobacion'), datos);
  return ref.id;
};

export const cargarRevisiones = async (emailUsuario, esAdministrador = false) => {
  try {
    const consulta = consultaHistorial('revisiones_aprobacion', emailUsuario, esAdministrador);
    const snapshot = await getDocs(consulta);
    return snapshot.docs
      .map((item) => ({ ...item.data(), _firestoreId: item.id }))
      .sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0)
        || String(b.fecha || '').localeCompare(String(a.fecha || '')));
  } catch (error) {
    console.error('Error cargando revisiones de Firestore:', error);
    throw error;
  }
};

export const eliminarRevision = async (firestoreId) => {
  await deleteDoc(doc(db, 'revisiones_aprobacion', firestoreId));
};
