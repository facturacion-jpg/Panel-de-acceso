import { useMemo } from "react";
import { Save, X, RotateCcw, ClipboardList, ChevronDown, Ruler, TestTube2 } from "lucide-react";
import { summarizePlanilla } from "../utils/planilla4Puntos.js";
import "../styles/planilla-4puntos.css";

const blankRows = () => Array.from({ length: 40 }, (_, index) => ({
  id: index + 1, roll: String(index + 1), meters: "", width: "",
  d1: "", d2: "", d3: "", d4: "", packageWeight: "",
  realWeight: "", notes: "",
  // Campos de la matriz de chequeos internos (uno por rollo).
  pesoFicha: "", pesoRealGramaje: "", anchoM: "", rto: "",
  tipoCambio: "", cambioLargo: "", tipoCambioAncho: "", cambioAncho: "",
  viro: "",
  solidezLavadoManchado: "", solidezLavado: "",
  froteHumedo: "", froteSeco: "",
  accionesMejora: "", responsable: ""
}));

export const makeBlankPlanilla = () => ({
  // Datos generales del lote que vienen de la matriz de chequeos internos.
  proveedor: "",
  campana: "",
  tintoreria: "",
  colorCodigo: "",
  refLeonisa: "",
  maxPointsPerRoll: "",
  maxLotAverage: "",
  maxPercentOverLimit: "",
  nominalWeight: "",
  weightTolerance: "",
  minUsableWidth: "",
  maxWeightDifference: "",
  rows: blankRows()
});

const PLANILLA_KEYS = [
  "proveedor", "campana", "tintoreria", "colorCodigo", "refLeonisa",
  "maxPointsPerRoll", "maxLotAverage", "maxPercentOverLimit", "nominalWeight",
  "weightTolerance", "minUsableWidth", "maxWeightDifference"
];

export const restorePlanilla = (saved) => {
  const blank = makeBlankPlanilla();
  if (!saved || typeof saved !== "object") return blank;
  return {
    ...Object.fromEntries(PLANILLA_KEYS.map((key) => [key, saved[key] ?? ""])),
    rows: blankRows().map((row, index) => ({ ...row, ...(saved.rows?.[index] || {}) }))
  };
};

// Campos de estándar que se definen en la propia planilla (antes vivían en el
// módulo "Prueba de rollo de las telas", ya retirado).
const CAMPOS_ESTANDAR = [
  ["maxPointsPerRoll", "Límite por rollo (puntos/100 yd²)"],
  ["maxLotAverage", "Promedio máximo del lote"],
  ["maxPercentOverLimit", "Máximo % de rollos sobre el límite"],
  ["nominalWeight", "Gramaje nominal (g/m²)"],
  ["weightTolerance", "Tolerancia de gramaje (± %)"],
  ["minUsableWidth", "Ancho útil mínimo (cm)"],
  ["maxWeightDifference", "Diferencia máxima de peso (± %)"]
];

// Escala gris de solidez (AATCC): 5 = sin cambio, 1 = cambio severo; admite medios pasos.
const OPCIONES_SOLIDEZ = ["5", "4-5", "4", "3-4", "3", "2-3", "2", "1-2", "1"];
const OPCIONES_TIPO_CAMBIO = ["Sin cambio", "Encogimiento", "Estiramiento"];
// Proveedores de la hoja LISTAS del Excel.
const PROVEEDORES = ["Millar", "Promarcas", "Disex", "Suratex", "Sodimco", "Pamplona", "El Globo", "Microdenier", "Catnat", "Iblu", "Creajeans", "Crearte"];

// Campos de la matriz de chequeos internos del Excel, en el mismo orden de columnas.
const CAMPOS_CHEQUEO = [
  ["pesoFicha", "Peso por ficha (g/m²)", "number"],
  ["pesoRealGramaje", "Peso real (g/m²)", "number"],
  ["anchoM", "Ancho (m)", "number"],
  ["rto", "RTO", "number"],
  ["tipoCambio", "Tipo de cambio", "select", OPCIONES_TIPO_CAMBIO],
  ["cambioLargo", "% Largo", "number"],
  ["tipoCambioAncho", "Tipo de cambio", "select", OPCIONES_TIPO_CAMBIO],
  ["cambioAncho", "% Ancho", "number"],
  ["viro", "Viro %", "number"],
  ["solidezLavadoManchado", "Solidez lavado manchado", "select", OPCIONES_SOLIDEZ],
  ["solidezLavado", "Solidez lavado (tono/color)", "select", OPCIONES_SOLIDEZ],
  ["froteHumedo", "Frote húmedo (mín)", "select", OPCIONES_SOLIDEZ],
  ["froteSeco", "Frote seco (mín)", "select", OPCIONES_SOLIDEZ],
  ["accionesMejora", "Acciones de mejora", "text"],
  ["responsable", "Responsable", "text"]
];

const CAMPOS_LOTE = [
  ["campana", "Campaña"],
  ["tintoreria", "Tintorería"],
  ["colorCodigo", "Color - código"],
  ["refLeonisa", "Ref Leonisa"]
];

export default function Planilla4PuntosDialog({ value, info = {}, onChange, onClose, onReset }) {
  // El cálculo vive en utils/planilla4Puntos.js para que la decisión final use los mismos resultados.
  const {
    results, complete, overLimit, average, percentOver, overall
  } = useMemo(() => summarizePlanilla(value), [value]);

  const updateField = (key, fieldValue) => onChange({ ...value, [key]: fieldValue });
  const updateRow = (index, key, fieldValue) => {
    const rows = value.rows.map((row, i) => i === index ? { ...row, [key]: fieldValue } : row);
    onChange({ ...value, rows });
  };

  return (
    <div className="roll-dialog-backdrop p4-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="roll-dialog p4-dialog" role="dialog" aria-modal="true" aria-labelledby="p4-title">
        <header className="roll-dialog-header">
          <div className="roll-dialog-title">
            <span className="section-icon"><ClipboardList size={19} /></span>
            <div>
              <h2 id="p4-title">Planilla 4 puntos</h2>
              <p>Inspección por rollo, control de peso y chequeos internos de la tela.</p>
            </div>
          </div>
          <button className="roll-dialog-close" type="button" onClick={onClose} aria-label="Cerrar"><X size={20}/></button>
        </header>

        <div className="p4-summary-grid">
          <div className="p4-readonly-standard"><small>Tela</small><strong>{info.fabric || "—"}</strong></div>
          <label className="p4-readonly-standard">
            <small>Proveedor</small>
            <select value={value.proveedor ?? ""} onChange={(event) => updateField("proveedor", event.target.value)}>
              <option value="">{info.supplier ? `${info.supplier} (inspección)` : "Selecciona un proveedor"}</option>
              {PROVEEDORES.map((proveedor) => (
                <option key={proveedor} value={proveedor}>{proveedor}</option>
              ))}
            </select>
          </label>
          <div className="p4-readonly-standard"><small>Fecha</small><strong>{info.date || "—"}</strong></div>
          <div className="p4-readonly-standard"><small>Remisión</small><strong>{info.remision || "—"}</strong></div>
          {CAMPOS_LOTE.map(([key, label]) => (
            <label className="p4-readonly-standard" key={key}>
              <small>{label}</small>
              <input value={value[key] ?? ""} onChange={(event) => updateField(key, event.target.value)} />
            </label>
          ))}

          <div className="p4-standard-note">
            <strong>Estándares del lote</strong>
            <span>Define aquí los límites; se usan para calcular el resultado de cada rollo. Si falta alguno, se indica SIN ESTÁNDAR.</span>
          </div>
          {CAMPOS_ESTANDAR.map(([key, label]) => (
            <label className="p4-readonly-standard" key={key}>
              <small>{label}</small>
              <input
                type="number"
                min="0"
                step="any"
                value={value[key] ?? ""}
                onChange={(event) => updateField(key, event.target.value)}
              />
            </label>
          ))}

          <div className="p4-metric"><small>Rollos revisados</small><strong>{complete.length}</strong></div>
          <div className="p4-metric"><small>Promedio puntos/100 yd²</small><strong>{average ?? "—"}</strong></div>
          <div className="p4-metric"><small>Rollos sobre el límite</small><strong>{overLimit}</strong></div>
          <div className="p4-metric"><small>% sobre el límite</small><strong>{percentOver === null ? "—" : `${percentOver}%`}</strong></div>
          <div className={`p4-result ${overall.toLowerCase().replaceAll(" ", "-")}`}><small>Resultado del lote</small><strong>{overall}</strong></div>
        </div>

        <div className="p4-actions">
          <span>Registra únicamente los rollos inspeccionados. Los campos calculados se actualizan automáticamente.</span>
          <button className="button secondary" type="button" onClick={onReset}><RotateCcw size={15}/> Reiniciar planilla</button>
          <button className="button primary" type="button" onClick={onClose}><Save size={15}/> Listo</button>
        </div>

        <details className="p4-table-section">
          <summary className="p4-table-toggle">
            <span><Ruler size={15} aria-hidden="true" /> Detalle de rollos · 4 puntos</span>
            <span className="p4-table-toggle-hint">Mostrar u ocultar la tabla</span>
            <ChevronDown size={17} aria-hidden="true" />
          </summary>
          <div className="p4-table-wrap">
            <table className="p4-table">
            <thead><tr>
              {["Rollo","Metros","Ancho útil (cm)","Defectos 1 pt","Defectos 2 pts","Defectos 3 pts","Defectos 4 pts","Puntos totales","Puntos/100 yd²","Resultado 4 puntos","Peso empaque (kg)","Peso real (kg)","Dif. peso %","Gramaje (g/m²)","Gramaje y peso","Observaciones"].map((label) => <th key={label}>{label}</th>)}
            </tr></thead>
            <tbody>{value.rows.map((row, index) => {
              const result = results[index];
              return <tr key={row.id}>
                <td><input aria-label={`Rollo ${index+1}`} value={row.roll} onChange={(e) => updateRow(index,"roll",e.target.value)}/></td>
                {["meters","width","d1","d2","d3","d4"].map((key) => <td key={key}><input type="number" min="0" step="any" value={row[key]} onChange={(e) => updateRow(index,key,e.target.value)}/></td>)}
                <td className="p4-calculated">{result.totalPoints ?? "—"}</td>
                <td className="p4-calculated">{result.pointsPer100 ?? "—"}</td>
                <td><span className={`p4-status ${result.result4.toLowerCase().replaceAll(" ","-")}`}>{result.result4}</span></td>
                {["packageWeight","realWeight"].map((key) => <td key={key}><input type="number" min="0" step="any" value={row[key]} onChange={(e) => updateRow(index,key,e.target.value)}/></td>)}
                <td className="p4-calculated">{result.weightDifference === null ? "—" : `${result.weightDifference}%`}</td>
                <td className="p4-calculated">{result.gramaje ?? "—"}</td>
                <td><span className={`p4-status ${result.weightStatus.toLowerCase().replaceAll(" ","-")}`}>{result.weightStatus}</span></td>
                <td><input className="p4-notes" value={row.notes} onChange={(e) => updateRow(index,"notes",e.target.value)} placeholder="Defectos, tono..."/></td>
              </tr>;
            })}</tbody>
            </table>
          </div>
        </details>

        <details className="p4-table-section">
          <summary className="p4-table-toggle">
            <span><TestTube2 size={15} aria-hidden="true" /> Chequeos internos · cambios dimensionales y solidez</span>
            <span className="p4-table-toggle-hint">Mostrar u ocultar la tabla</span>
            <ChevronDown size={17} aria-hidden="true" />
          </summary>
          <div className="p4-table-wrap">
            <table className="p4-table p4-checks-table">
              <thead><tr>
                {["Rollo", ...CAMPOS_CHEQUEO.map(([, label]) => label)].map((label) => <th key={label}>{label}</th>)}
              </tr></thead>
              <tbody>{value.rows.map((row, index) => (
                <tr key={row.id}>
                  <td>{row.roll}</td>
                  {CAMPOS_CHEQUEO.map(([key, label, type, opciones]) => (
                    <td key={key}>
                      {type === "select" ? (
                        <select
                          aria-label={`${label} del rollo ${index + 1}`}
                          value={row[key] ?? ""}
                          onChange={(event) => updateRow(index, key, event.target.value)}
                        >
                          <option value="">—</option>
                          {opciones.map((opcion) => <option key={opcion} value={opcion}>{opcion}</option>)}
                        </select>
                      ) : (
                        <input
                          type={type}
                          min={type === "number" ? "0" : undefined}
                          step={type === "number" ? "any" : undefined}
                          className={key === "accionesMejora" || key === "responsable" ? "p4-check-wide" : undefined}
                          aria-label={`${label} del rollo ${index + 1}`}
                          value={row[key] ?? ""}
                          onChange={(event) => updateRow(index, key, event.target.value)}
                        />
                      )}
                    </td>
                  ))}
                </tr>
              ))}</tbody>
            </table>
          </div>
        </details>

        <p className="p4-footnote">El gramaje se calcula con peso real, metros y ancho útil. La evaluación usa los estándares definidos arriba; si falta alguno, se indica SIN ESTÁNDAR. Los chequeos internos se guardan junto con la planilla.</p>
      </section>
    </div>
  );
}
