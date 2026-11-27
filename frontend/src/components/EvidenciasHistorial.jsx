import { useEffect, useRef, useState } from "react";
import api from "../services/api";
import "../styles/EvidenciasHistorial.css";

export default function EvidenciasHistorial({ evidencias }) {
  const [imagenes, setImagenes] = useState([]);
  const [ampliada, setAmpliada] = useState(null);
  const dialogo = useRef(null);
  useEffect(() => {
    let vigente = true;
    const urls = [];
    const abortar = new AbortController();
    const cargar = async () => {
      const resultados = await Promise.all(evidencias.map(async (evidencia) => {
        try {
          if (!/^\/citas\/\d+\/historial\/\d+\/evidencias\/\d+$/.test(evidencia.imagen)) throw new Error("Ruta inválida");
          const { data } = await api.get(evidencia.imagen, { responseType: "blob", signal: abortar.signal });
          if (!vigente) return null;
          const url = URL.createObjectURL(data); urls.push(url);
          return { id: evidencia.id, url };
        } catch { return { id: evidencia.id, error: true }; }
      }));
      if (vigente) setImagenes(resultados);
    };
    cargar();
    return () => { vigente = false; abortar.abort(); urls.forEach((url) => URL.revokeObjectURL(url)); };
  }, [evidencias]);
  if (!evidencias.length) return null;
  return <div className="historial-evidencias">
    <p>Fotografías de esta actualización</p>
    {imagenes.length === 0 && <p role="status">Cargando fotografías...</p>}
    <div className="historial-evidencias-miniaturas">{imagenes.map((imagen, indice) => imagen.error
      ? <p key={imagen.id} role="alert">No fue posible cargar la foto {indice + 1}. Actualiza el progreso para reintentar.</p>
      : <button key={imagen.id} type="button" aria-label={`Ampliar foto ${indice + 1}`} onClick={() => { setAmpliada(imagen); dialogo.current.showModal(); }}>
        <img src={imagen.url} alt={`Evidencia fotográfica ${indice + 1}`} />
      </button>)}</div>
    <dialog ref={dialogo} className="historial-evidencia-dialogo" aria-label="Fotografía ampliada">
      <button type="button" onClick={() => dialogo.current.close()} autoFocus>Cerrar fotografía</button>
      {ampliada && <img src={ampliada.url} alt="Evidencia fotográfica ampliada" />}
    </dialog>
  </div>;
}
