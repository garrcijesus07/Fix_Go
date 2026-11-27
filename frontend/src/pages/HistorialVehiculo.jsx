import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import Navbar from "../components/Navbar";
import EvidenciasHistorial from "../components/EvidenciasHistorial";
import api from "../services/api";
import "../styles/HistorialVehiculo.css";

const etiqueta = (valor) => valor
    ? valor.replaceAll("_", " ").replace(/^./, (letra) => letra.toUpperCase())
    : "No disponible";

const fechaServicio = (valor) => {
    const fecha = new Date(valor);
    if (Number.isNaN(fecha.getTime())) return "Fecha no disponible";
    return fecha.toLocaleString("es-MX", {
        day: "2-digit", month: "long", year: "numeric",
        hour: "2-digit", minute: "2-digit"
    });
};

function DetalleServicio({ servicio }) {
    const [abierto, setAbierto] = useState(false);
    const detalleId = `servicio-${servicio.cita_id}`;

    return <>
        <button
            type="button"
            className="historial-detalle-btn"
            aria-expanded={abierto}
            aria-controls={detalleId}
            onClick={() => setAbierto((actual) => !actual)}
        >
            {abierto ? "Ocultar detalle" : "Ver detalle"}
        </button>
        <Link className="historial-detalle-completo" to={`/cliente/citas/${servicio.cita_id}`}>
            Ver detalle completo
        </Link>
        {abierto && <div id={detalleId} className="historial-servicio-detalle">
            <h3>Progreso del vehículo</h3>
            {servicio.historial.length === 0
                ? <p>No hay avances registrados para este servicio.</p>
                : <ol className="historial-linea-tiempo">
                    {servicio.historial.map((avance, indice) => <li key={avance.id}>
                        <strong>{avance.estado.nombre}</strong>
                        {indice === servicio.historial.length - 1 && <span>Estado actual</span>}
                        <time dateTime={avance.fecha}>{fechaServicio(avance.fecha)}</time>
                        {avance.comentario && <p>{avance.comentario}</p>}
                        {avance.evidencias.length > 0 && <EvidenciasHistorial evidencias={avance.evidencias} />}
                    </li>)}
                </ol>}
        </div>}
    </>;
}

export default function HistorialVehiculo() {
    const { id } = useParams();
    const [datos, setDatos] = useState(null);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        const cargar = async () => {
            try {
                const response = await api.get(`/vehiculos/${id}/historial`);
                setDatos(response.data);
            } catch (requestError) {
                const status = requestError.response?.status;
                if (status !== 401) {
                    setError(status === 404
                        ? "No se encontró el vehículo."
                        : "No fue posible cargar el historial. Inténtalo nuevamente.");
                }
            } finally {
                setCargando(false);
            }
        };
        cargar();
    }, [id]);

    return <><Navbar /><main className="historial-vehiculo-container">
        <Link className="historial-volver" to="/cliente/vehiculos">← Volver a Mis vehículos</Link>
        {cargando ? <p className="historial-mensaje">Cargando historial...</p>
            : error ? <p className="historial-mensaje historial-error" role="alert">{error}</p>
            : <>
                <header className="historial-vehiculo-header">
                    <p>Historial de servicios</p>
                    <h1>{datos.vehiculo.marca} {datos.vehiculo.modelo} {datos.vehiculo.anio}</h1>
                    <span>{datos.vehiculo.placas}</span>
                    <strong>{datos.servicios.length} {datos.servicios.length === 1 ? "servicio" : "servicios"}</strong>
                </header>
                {datos.servicios.length === 0
                    ? <p className="historial-mensaje">Este vehículo todavía no tiene servicios registrados.</p>
                    : <div className="historial-servicios">
                        {datos.servicios.map((servicio) => <article key={servicio.cita_id} className="historial-servicio-card">
                            <div className="historial-servicio-cabecera">
                                <div><time dateTime={servicio.fecha}>{fechaServicio(servicio.fecha)}</time><h2>{servicio.taller.nombre}</h2></div>
                                <span className={`historial-cita-estado estado-${servicio.estado}`}>{etiqueta(servicio.estado)}</span>
                            </div>
                            <dl className="historial-servicio-datos">
                                <div><dt>Tipo</dt><dd>{etiqueta(servicio.tipo_cita)}</dd></div>
                                <div><dt>Duración</dt><dd>{servicio.duracion_minutos} minutos</dd></div>
                                <div><dt>Mecánico</dt><dd>{servicio.mecanico?.nombre || "Sin asignar"}</dd></div>
                                <div><dt>Estado del vehículo</dt><dd>{servicio.estado_actual?.nombre || "Sin avances"}</dd></div>
                            </dl>
                            {servicio.descripcion_falla && <div className="historial-falla"><strong>Problema reportado</strong><p>{servicio.descripcion_falla}</p></div>}
                            <DetalleServicio servicio={servicio} />
                        </article>)}
                    </div>}
            </>}
    </main></>;
}
