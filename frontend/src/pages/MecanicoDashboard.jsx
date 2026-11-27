import { useCallback, useEffect, useMemo, useState } from "react";
import Navbar from "../components/Navbar";
import api from "../services/api";
import "../styles/MecanicoDashboard.css";

const mensajeError = (error, operacion) => {
  const status = error.response?.status;
  if (status === 401) return "";
  if ([400, 404, 409, 413].includes(status)) return error.response?.data?.mensaje || "La operación no está disponible.";
  if (status === 403) return "No tienes permiso para realizar esta operación.";
  return `No fue posible ${operacion}. Inténtalo nuevamente.`;
};
const fechaPartes = (valor) => {
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return { fecha: valor, hora: "" };
  return { fecha: fecha.toLocaleDateString("es-MX", { weekday: "short", day: "2-digit", month: "short" }), hora: fecha.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" }) };
};

function ActualizarEstadoVehiculo({ cita, estados, onActualizado }) {
  const [estadoId, setEstadoId] = useState("");
  const [comentario, setComentario] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [imagenes, setImagenes] = useState([]);
  const seleccionarImagenes = (event) => {
    const nuevas = Array.from(event.target.files || []);
    event.target.value = "";
    if (imagenes.length + nuevas.length > 5) { setError("Puedes adjuntar como máximo 5 imágenes por actualización."); return; }
    if (nuevas.some((file) => !["image/jpeg", "image/png", "image/webp"].includes(file.type))) {
      setError("Sólo se permiten imágenes JPEG, PNG y WebP."); return;
    }
    if (nuevas.some((file) => file.size === 0 || file.size > 5 * 1024 * 1024)) {
      setError("Cada imagen debe contener datos y pesar como máximo 5 MiB."); return;
    }
    setError(""); setMensaje(""); setImagenes((actuales) => [...actuales, ...nuevas]);
  };
  const actualizar = async (event) => {
    event.preventDefault();
    setGuardando(true); setError(""); setMensaje("");
    try {
      let body = { estado_id: Number(estadoId), comentario };
      if (imagenes.length) {
        body = new FormData();
        body.append("estado_id", estadoId);
        body.append("comentario", comentario);
        imagenes.forEach((imagen) => body.append("imagenes", imagen));
      }
      const { data } = await api.post(`/mecanicos/citas/${cita.id}/historial`, body);
      onActualizado(data.historial);
      setComentario(""); setEstadoId(""); setImagenes([]);
      setMensaje(`${data.mensaje}${data.historial.evidencias?.length ? ` · ${data.historial.evidencias.length} fotografías guardadas.` : ""}`);
    } catch (requestError) {
      setError(mensajeError(requestError, "actualizar el estado del vehículo"));
    } finally { setGuardando(false); }
  };
  return <form className="mecanico-progreso-form" onSubmit={actualizar}>
    <h4>Actualizar progreso del vehículo</h4>
    <label htmlFor={`estado-vehiculo-${cita.id}`}>Nuevo estado</label>
    <select id={`estado-vehiculo-${cita.id}`} value={estadoId} onChange={(event) => setEstadoId(event.target.value)} required disabled={guardando || !estados.length}>
      <option value="">Selecciona un estado</option>
      {estados.map((estado) => <option key={estado.id} value={estado.id}>{estado.nombre}</option>)}
    </select>
    <label htmlFor={`comentario-vehiculo-${cita.id}`}>Comentario (opcional, máximo 1000 caracteres)</label>
    <textarea id={`comentario-vehiculo-${cita.id}`} value={comentario} onChange={(event) => setComentario(event.target.value)} maxLength={1000} rows={3} disabled={guardando} />
    <label htmlFor={`imagenes-vehiculo-${cita.id}`}>Fotografías (opcional)</label>
    <p id={`limites-imagenes-${cita.id}`}>Hasta 5 imágenes JPEG, PNG o WebP. Máximo 5 MiB por imagen.</p>
    <input id={`imagenes-vehiculo-${cita.id}`} type="file" accept="image/jpeg,image/png,image/webp" multiple
      aria-describedby={`limites-imagenes-${cita.id}`} onChange={seleccionarImagenes} disabled={guardando} />
    {imagenes.length > 0 && <ul className="mecanico-imagenes-seleccionadas">{imagenes.map((imagen, indice) => <li key={`${imagen.name}-${indice}`}>
      <span>{imagen.name} ({(imagen.size / 1024).toFixed(0)} KiB)</span>
      <button type="button" disabled={guardando} aria-label={`Quitar ${imagen.name}`} onClick={() => setImagenes((actuales) => actuales.filter((_, i) => i !== indice))}>Quitar</button>
    </li>)}</ul>}
    <button type="submit" disabled={guardando || !estadoId}>{guardando ? "Actualizando..." : "Actualizar estado"}</button>
    {error && <p className="mecanico-progreso-error" role="alert">{error}</p>}
    {mensaje && <p className="mecanico-progreso-exito" role="status">{mensaje}</p>}
  </form>;
}

export default function MecanicoDashboard() {
  const [citas, setCitas] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [confirmandoId, setConfirmandoId] = useState(null);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [estados, setEstados] = useState([]);
  const [errorEstados, setErrorEstados] = useState("");
  const cargarEstados = useCallback(async () => {
    try { const { data } = await api.get("/mecanicos/estados-vehiculo"); setEstados(data); setErrorEstados(data.length ? "" : "No hay estados de vehículo disponibles."); }
    catch (requestError) { setErrorEstados(mensajeError(requestError, "cargar los estados del vehículo")); }
  }, []);
  useEffect(() => { const iniciar = async () => cargarEstados(); iniciar(); }, [cargarEstados]);
  const cargarCitas = useCallback(async () => {
    setError("");
    try { const response = await api.get("/mecanicos/citas/mias"); setCitas(Array.isArray(response.data) ? response.data : []); }
    catch (requestError) { setCitas([]); setError(mensajeError(requestError, "cargar tus citas")); }
    finally { setCargando(false); }
  }, []);
  useEffect(() => { const iniciar = async () => cargarCitas(); iniciar(); }, [cargarCitas]);
  const confirmar = async (citaId) => {
    setConfirmandoId(citaId); setError(""); setMensaje("");
    try {
      const response = await api.patch(`/citas/${citaId}/confirmar-mecanico`);
      setCitas((actuales) => actuales.map((cita) => cita.id === citaId ? { ...cita, confirmada_mecanico: true, puede_actualizar_vehiculo: true, fecha_confirmacion_mecanico: response.data.cita.fecha_confirmacion_mecanico } : cita));
      setMensaje("Cita confirmada correctamente.");
    } catch (requestError) { setError(mensajeError(requestError, "confirmar la cita")); }
    finally { setConfirmandoId(null); }
  };
  const resumen = useMemo(() => ({
    pendientes: citas.filter((cita) => cita.estado === "aceptada" && !cita.confirmada_mecanico).length,
    confirmadas: citas.filter((cita) => cita.confirmada_mecanico && cita.estado === "aceptada").length,
    hoy: citas.filter((cita) => new Date(cita.fecha).toDateString() === new Date().toDateString()).length,
  }), [citas]);
  return <><Navbar /><main className="mecanico-dashboard-container">
    <section className="mecanico-dashboard-hero"><p>Panel del mecánico</p><h1>Hola, estas son tus citas</h1><span>Revisa los servicios asignados y confirma cuando estés listo.</span></section>
    <section className="mecanico-dashboard-card">
      <div className="mecanico-dashboard-resumen">
        <article><span>Pendientes</span><strong>{resumen.pendientes}</strong><small>Por confirmar</small></article>
        <article><span>Confirmadas</span><strong>{resumen.confirmadas}</strong><small>En agenda</small></article>
        <article><span>Hoy</span><strong>{resumen.hoy}</strong><small>Citas del día</small></article>
      </div>
      {error && <p className="mecanico-dashboard-error" role="alert">{error}</p>}
      {mensaje && <p className="mecanico-dashboard-exito" role="status">{mensaje}</p>}
      {errorEstados && <div className="mecanico-dashboard-error" role="alert">{errorEstados} <button type="button" onClick={cargarEstados}>Reintentar</button></div>}
      <header className="mecanico-dashboard-titulo"><div><p>Agenda de trabajo</p><h2>Mis citas asignadas</h2></div><span>{citas.length} total</span></header>
      {cargando ? <p className="mecanico-dashboard-estado">Cargando citas...</p> : citas.length === 0 ? <p className="mecanico-dashboard-estado">No tienes citas asignadas.</p> :
        <div className="mecanico-dashboard-lista">{citas.map((cita) => { const momento = fechaPartes(cita.fecha); return <article key={cita.id}>
          <div className="mecanico-cita-fecha"><strong>{momento.hora}</strong><span>{momento.fecha}</span></div>
          <div className="mecanico-cita-contenido"><div className="mecanico-cita-titulo"><h3>{cita.vehiculo.marca} {cita.vehiculo.modelo}</h3><span className={`mecanico-badge ${cita.confirmada_mecanico ? "confirmada" : "pendiente"}`}>{cita.confirmada_mecanico ? "Confirmada" : "Por confirmar"}</span></div>
            <p><strong>Taller:</strong> {cita.taller.nombre}</p><p><strong>Cliente:</strong> {cita.cliente.nombre}</p><p><strong>Placas:</strong> {cita.vehiculo.placas}</p><p><strong>Servicio:</strong> {cita.tipo_cita} · {cita.duracion_minutos} minutos</p>
            {cita.descripcion_falla && <p className="mecanico-cita-descripcion">{cita.descripcion_falla}</p>}
            <div className="mecanico-cita-pie"><span>Estado general: <strong>{cita.estado}</strong></span>{cita.estado === "aceptada" && !cita.confirmada_mecanico && <button type="button" onClick={() => confirmar(cita.id)} disabled={confirmandoId === cita.id}>{confirmandoId === cita.id ? "Confirmando..." : "Confirmar cita"}</button>}</div>
            <section className="mecanico-progreso">
              <p>Progreso del vehículo: <strong>{cita.estado_vehiculo?.nombre || "Sin avances registrados"}</strong></p>
              {cita.estado_vehiculo && <>
                {cita.estado_vehiculo.comentario && <p className="mecanico-progreso-comentario">{cita.estado_vehiculo.comentario}</p>}
                <p>Última actualización: {new Date(cita.estado_vehiculo.fecha).toLocaleString("es-MX")}</p>
              </>}
              {cita.estado === "aceptada" && cita.confirmada_mecanico && cita.puede_actualizar_vehiculo &&
                <ActualizarEstadoVehiculo cita={cita} estados={estados} onActualizado={(historial) => setCitas((actuales) => actuales.map((actual) => actual.id === cita.id ? { ...actual, estado_vehiculo: { ...historial.estado, comentario: historial.comentario, fecha: historial.fecha } } : actual))} />}
            </section>
          </div>
        </article>; })}</div>}
    </section>
  </main></>;
}
