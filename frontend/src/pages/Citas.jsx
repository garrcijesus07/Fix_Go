import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../services/api";
import Navbar from "../components/Navbar";
import EvidenciasHistorial from "../components/EvidenciasHistorial";
import AccionesCita from "../components/AccionesCita";
import "../styles/Citas.css";

const estadoVisual = (cita) => {
  if (cita.estado === "cancelada") return { clave: "cancelada", etiqueta: "Cancelada" };
  if (cita.estado === "finalizada") return { clave: "finalizada", etiqueta: "Finalizada" };
  if (cita.estado === "pendiente") return { clave: "pendiente", etiqueta: "Pendiente" };
  if (cita.estado === "aceptada" && cita.confirmada_mecanico) return { clave: "confirmada", etiqueta: "Confirmada" };
  if (cita.estado === "aceptada") return { clave: "aceptada", etiqueta: "Aceptada - pendiente de confirmación" };
  return { clave: "pendiente", etiqueta: cita.estado };
};
const formatearFecha = (valor) => { const fecha = new Date(valor); if (Number.isNaN(fecha.getTime())) return { fecha: "Fecha no disponible", hora: "" }; return { fecha: fecha.toLocaleDateString("es-MX", { day: "2-digit", month: "long", year: "numeric" }), hora: fecha.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" }) }; };

function ProgresoVehiculo({ citaId }) {
  const [abierto, setAbierto] = useState(false);
  const [progreso, setProgreso] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const cargar = async () => {
    setCargando(true); setError("");
    try { const { data } = await api.get(`/citas/${citaId}/historial`); setProgreso(data); }
    catch (requestError) {
      setProgreso(null);
      const status = requestError.response?.status;
      if (status !== 401) setError([400, 403, 404, 409].includes(status) ? requestError.response.data.mensaje : "No fue posible consultar el progreso. Inténtalo nuevamente.");
    } finally { setCargando(false); }
  };
  const alternar = () => { setAbierto(!abierto); if (!abierto) cargar(); };
  return <section className="cita-progreso">
    <button type="button" aria-expanded={abierto} aria-controls={`progreso-${citaId}`} onClick={alternar}>{abierto ? "Ocultar progreso" : "Ver progreso"}</button>
    {abierto && <div id={`progreso-${citaId}`}>
      <h3>Progreso del vehículo</h3>
      <button type="button" onClick={cargar} disabled={cargando}>{cargando ? "Consultando..." : "Actualizar progreso"}</button>
      {error && <p className="cita-progreso-error" role="alert">{error}</p>}
      {progreso && <>
        <p aria-live="polite">Estado actual: <strong>{progreso.estado_actual?.nombre || "Sin avances registrados"}</strong></p>
        {progreso.historial.length === 0 ? <p>El mecánico aún no ha registrado avances para esta cita.</p> :
          <ol className="cita-linea-tiempo">{progreso.historial.map((registro, indice) => <li key={registro.id} className={indice === progreso.historial.length - 1 ? "actual" : ""}>
            <strong>{registro.estado.nombre}</strong>
            {indice === progreso.historial.length - 1 && <span className="cita-progreso-actual">Última actualización</span>}
            {registro.comentario && <p>{registro.comentario}</p>}
            <time dateTime={registro.fecha}>{new Date(registro.fecha).toLocaleString("es-MX")}</time>
            {registro.evidencias?.length > 0 && <EvidenciasHistorial evidencias={registro.evidencias} />}
          </li>)}</ol>}
      </>}
    </div>}
  </section>;
}

function Citas() {
  const [citas, setCitas] = useState([]); const [cargando, setCargando] = useState(true); const [error, setError] = useState("");
  const cargarCitas = useCallback(async () => { try { const response = await api.get("/citas/mias"); setCitas(response.data); setError(""); } catch (requestError) { const status = requestError.response?.status; if (status === 401) return; setError(status === 403 ? "No tienes permiso para consultar estas citas." : "No fue posible cargar tus citas. Inténtalo nuevamente."); } finally { setCargando(false); } }, []);
  useEffect(() => { const cargarInicial = async () => { try { const response = await api.get("/citas/mias"); setCitas(response.data); } catch (requestError) { const status = requestError.response?.status; if (status !== 401) setError(status === 403 ? "No tienes permiso para consultar estas citas." : "No fue posible cargar tus citas. Inténtalo nuevamente."); } finally { setCargando(false); } }; cargarInicial(); }, []);
  return <><Navbar /><main className="citas-container"><header className="citas-header"><p>Tu agenda</p><h1>Mis citas</h1><span>Consulta rápidamente el progreso de tus servicios.</span></header>
    {cargando ? <p className="citas-estado-pagina">Cargando citas...</p> : error ? <p className="citas-error">{error}</p> : citas.length === 0 ? <p className="citas-vacias">No tienes citas registradas.</p> :
      <div className="citas-grid">{citas.map((cita) => { const momento = formatearFecha(cita.fecha); const visual = estadoVisual(cita); return <article className="cita-card" key={cita.id}>
        <div className="cita-card-cabecera"><div><span>Taller</span><h2>{cita.taller_nombre}</h2></div><strong className={`cita-estado cita-estado-${visual.clave}`}>{visual.etiqueta}</strong></div>
        <div className="cita-card-datos"><p><span>Vehículo</span><strong>{cita.marca} {cita.modelo}</strong><small>{cita.placas}</small></p><p><span>Fecha</span><strong>{momento.fecha}</strong><small>{momento.hora}</small></p></div>
        <Link className="cita-detalle-link" to={`/cliente/citas/${cita.id}`}>Ver detalle</Link>
        <AccionesCita cita={cita} onActualizada={cargarCitas} />
        <ProgresoVehiculo citaId={cita.id} />
      </article>; })}</div>}
  </main></>;
}
export default Citas;
