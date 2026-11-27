import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import useAuth from "../hooks/useAuth";
import api from "../services/api";
import "../styles/Notificaciones.css";

const enviarActualizacion = () => window.dispatchEvent(new Event("fixgo:notificaciones-actualizadas"));

function Notificaciones() {
  const navigate = useNavigate();
  const { rol } = useAuth();
  const [notificaciones, setNotificaciones] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(null);
  const [error, setError] = useState("");

  const cargar = useCallback(async () => {
    setError("");
    try {
      const { data } = await api.get("/notificaciones");
      setNotificaciones(Array.isArray(data) ? data : []);
    } catch (requestError) {
      setError(requestError.response?.data?.mensaje || "No fue posible cargar las notificaciones.");
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    let vigente = true;
    api.get("/notificaciones")
      .then(({ data }) => { if (vigente) setNotificaciones(Array.isArray(data) ? data : []); })
      .catch((requestError) => {
        if (vigente) setError(requestError.response?.data?.mensaje || "No fue posible cargar las notificaciones.");
      })
      .finally(() => { if (vigente) setCargando(false); });
    return () => { vigente = false; };
  }, []);

  const marcarTodas = async () => {
    setGuardando("todas");
    setError("");
    try {
      await api.patch("/notificaciones/leidas");
      setNotificaciones((actuales) => actuales.map((item) => ({ ...item, leida: true })));
      enviarActualizacion();
    } catch (requestError) {
      setError(requestError.response?.data?.mensaje || "No fue posible actualizar las notificaciones.");
    } finally {
      setGuardando(null);
    }
  };

  const abrir = async (notificacion) => {
    setGuardando(notificacion.id);
    setError("");
    try {
      if (!notificacion.leida) await api.patch(`/notificaciones/${notificacion.id}/leida`);
      setNotificaciones((actuales) => actuales.map((item) => item.id === notificacion.id ? { ...item, leida: true } : item));
      enviarActualizacion();
      if (notificacion.cita_id) {
        const destino = rol === "cliente" ? `/cliente/citas/${notificacion.cita_id}`
          : rol === "taller" ? "/taller/citas" : "/mecanico";
        navigate(destino);
      }
    } catch (requestError) {
      setError(requestError.response?.data?.mensaje || "No fue posible actualizar la notificacion.");
    } finally {
      setGuardando(null);
    }
  };

  const sinLeer = notificaciones.some((item) => !item.leida);
  return <><Navbar /><main className="notificaciones-pagina">
    <header className="notificaciones-encabezado">
      <div><p>Tu actividad</p><h1>Notificaciones</h1><span>Avisos sobre tus citas y servicios.</span></div>
      <button type="button" onClick={cargar} disabled={cargando}>Actualizar</button>
    </header>
    {sinLeer && <button className="notificaciones-marcar-todas" type="button" onClick={marcarTodas} disabled={guardando !== null}>
      {guardando === "todas" ? "Actualizando..." : "Marcar todas como leídas"}
    </button>}
    {error && <p className="notificaciones-error" role="alert">{error}</p>}
    {cargando ? <p className="notificaciones-vacias">Cargando notificaciones...</p>
      : notificaciones.length === 0 ? <p className="notificaciones-vacias">No tienes notificaciones.</p>
        : <ol className="notificaciones-lista">{notificaciones.map((item) => <li key={item.id} className={item.leida ? "leida" : "sin-leer"}>
          <button type="button" onClick={() => abrir(item)} disabled={guardando !== null}>
            <span className="notificaciones-cabecera"><strong>{item.titulo}</strong><time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString("es-MX")}</time></span>
            <span className="notificaciones-mensaje">{item.mensaje}</span>
            <span className="notificaciones-pie">{item.cita_id ? "Consultar cita" : item.leida ? "Leída" : "Marcar como leída"}</span>
          </button>
        </li>)}</ol>}
  </main></>;
}

export default Notificaciones;
