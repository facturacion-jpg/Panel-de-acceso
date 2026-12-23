import { useEffect, useMemo, useState } from "react";
import { FileUp, FolderOpen, Trash2, X } from "lucide-react";
import {
  deleteProviderDocument,
  diagnosticarAccesoPlanos,
  openProviderDocument,
  subscribeProviderDocuments,
  tamanoLegible,
  uploadProviderDocument,
} from "../services/providerDocuments.js";
import "../styles/provider-planos.css";

const EXTENSIONES = ".pdf,.png,.jpg,.jpeg,.xls,.xlsx,.doc,.docx";

export default function ProviderPlanosDialog({ proveedores = [], user, onClose }) {
  const [documentos, setDocumentos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [exito, setExito] = useState("");
  const [proveedor, setProveedor] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [archivo, setArchivo] = useState(null);
  const [subiendo, setSubiendo] = useState(false);
  const [inputKey, setInputKey] = useState(0);

  useEffect(() => subscribeProviderDocuments(
    (lista) => { setDocumentos(lista); setCargando(false); },
    async (fallo) => {
      console.error("No se pudieron cargar los planos de proveedores:", fallo?.code || "error");
      if (fallo?.code === "permission-denied") {
        const tieneAcceso = await diagnosticarAccesoPlanos(user);
        setError(
          tieneAcceso === true
            ? "Tu cuenta sí tiene acceso a Telas, pero faltan publicar las reglas actualizadas de Firestore (colección provider_documents)."
            : tieneAcceso === false
            ? "Tu cuenta no tiene el aplicativo Telas habilitado en app_access. Pídele al administrador que active el acceso."
            : "Firestore rechazó la consulta de planos. Publica las reglas actualizadas (colección provider_documents) y confirma tu acceso a Telas."
        );
      } else {
        setError("No se pudieron cargar los planos. Revisa la conexión e inténtalo de nuevo.");
      }
      setCargando(false);
    }
  ), []);

  // Se muestran todos los proveedores activos (con telas en el master), tengan
  // o no planos cargados; los documentos de proveedores retirados quedan al final.
  const porProveedor = useMemo(() => {
    const mapa = new Map(proveedores.map((nombre) => [nombre, []]));
    documentos.forEach((documento) => {
      const clave = documento.proveedor || "Sin proveedor";
      if (!mapa.has(clave)) mapa.set(clave, []);
      mapa.get(clave).push(documento);
    });
    return [...mapa.entries()].sort(([a], [b]) => a.localeCompare(b, "es"));
  }, [documentos, proveedores]);

  const totalPlanos = documentos.length;

  const subir = async (event) => {
    event.preventDefault();
    setError("");
    setExito("");
    setSubiendo(true);
    try {
      await uploadProviderDocument({ proveedor, descripcion, archivo }, user);
      setExito(`Plano de ${proveedor} subido correctamente.`);
      setDescripcion("");
      setArchivo(null);
      setInputKey((clave) => clave + 1);
    } catch (fallo) {
      console.error("No se pudo subir el plano:", fallo?.code || "error");
      setError(fallo?.message || "No se pudo subir el plano.");
    } finally {
      setSubiendo(false);
    }
  };

  const abrir = async (documento) => {
    setError("");
    try {
      await openProviderDocument(documento);
    } catch (fallo) {
      console.error("No se pudo abrir el plano:", fallo?.code || "error");
      setError("No se pudo abrir el plano. Revisa la conexión y las reglas de Storage.");
    }
  };

  const eliminar = async (documento) => {
    if (!window.confirm(`¿Eliminar el plano "${documento.nombre}" de ${documento.proveedor || "sin proveedor"}?`)) return;
    setError("");
    setExito("");
    try {
      await deleteProviderDocument(documento);
    } catch (fallo) {
      console.error("No se pudo eliminar el plano:", fallo?.code || "error");
      setError("No se pudo eliminar el plano. Puede que no tengas permiso sobre él.");
    }
  };

  return (
    <div className="roll-dialog-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="roll-dialog provider-planos-dialog" role="dialog" aria-modal="true" aria-labelledby="pp-title">
        <header className="roll-dialog-header">
          <div className="roll-dialog-title">
            <span className="section-icon"><FolderOpen size={19} /></span>
            <div>
              <h2 id="pp-title">Planos de proveedores</h2>
              <p>Sube el plano o documento de cada proveedor activo y consúltalos aquí.</p>
            </div>
          </div>
          <button className="roll-dialog-close" type="button" onClick={onClose} aria-label="Cerrar"><X size={20} /></button>
        </header>

        <form className="pp-upload" onSubmit={subir}>
          <h3>Subir plano de proveedor</h3>
          <div className="pp-form-grid">
            <label className="pp-field">
              <span>Proveedor</span>
              <select value={proveedor} onChange={(event) => setProveedor(event.target.value)} required>
                <option value="">Selecciona un proveedor activo</option>
                {proveedores.map((nombre) => <option key={nombre} value={nombre}>{nombre}</option>)}
              </select>
            </label>
            <label className="pp-field">
              <span>Archivo (PDF, imagen, Excel o Word · máx. 10 MB)</span>
              <input
                key={inputKey}
                type="file"
                accept={EXTENSIONES}
                onChange={(event) => setArchivo(event.target.files?.[0] || null)}
                required
              />
            </label>
            <label className="pp-field pp-field-wide">
              <span>Descripción (opcional)</span>
              <input
                type="text"
                value={descripcion}
                onChange={(event) => setDescripcion(event.target.value)}
                placeholder="Ej.: plano de corte, ficha técnica, certificado..."
                maxLength={200}
              />
            </label>
          </div>
          <div className="pp-actions">
            {archivo && <span className="pp-file-name">{archivo.name} · {tamanoLegible(archivo.size)}</span>}
            <button className="button primary" type="submit" disabled={subiendo}>
              <FileUp size={15} /> {subiendo ? "Subiendo..." : "Subir plano"}
            </button>
          </div>
          {error && <p className="form-message error" role="alert">{error}</p>}
          {exito && <p className="form-message success" role="status">{exito}</p>}
        </form>

        <div className="pp-list">
          <h3>Planos por proveedor <small>({totalPlanos} en total)</small></h3>
          {cargando ? (
            <p className="pp-empty">Cargando planos…</p>
          ) : porProveedor.map(([nombre, lista]) => (
            <details className="pp-provider" key={nombre}>
              <summary>
                <strong>{nombre}</strong>
                <span>{lista.length ? `${lista.length} plano${lista.length === 1 ? "" : "s"}` : "Sin planos cargados"}</span>
              </summary>
              {lista.length > 0 && (
                <ul className="pp-docs">
                  {lista.map((documento) => (
                    <li key={documento.id}>
                      <div className="pp-doc-info">
                        <strong>{documento.nombre}</strong>
                        <small>
                          {[documento.descripcion, tamanoLegible(documento.tamano), documento.subidoPor,
                            documento.fechaTexto && new Date(documento.fechaTexto).toLocaleDateString("es-CO")]
                            .filter(Boolean).join(" · ")}
                        </small>
                      </div>
                      <button type="button" className="button ghost" onClick={() => abrir(documento)}>
                        <FolderOpen size={14} /> Abrir
                      </button>
                      <button type="button" className="button ghost pp-delete" onClick={() => eliminar(documento)}>
                        <Trash2 size={14} /> Eliminar
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
