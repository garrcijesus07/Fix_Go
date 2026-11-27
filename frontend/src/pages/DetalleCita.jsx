import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import Navbar from "../components/Navbar";
import EvidenciasHistorial from "../components/EvidenciasHistorial";
import api from "../services/api";
import "../styles/DetalleCita.css";

const textoEstado = (cita) => {
    if (cita.estado === "aceptada" && cita.confirmada_mecanico) return "Confirmada";
    return cita.estado.replace(/^./, (letra) => letra.toUpperCase());
};

const textoTipo = (tipo) => tipo
    ? tipo.replaceAll("_", " ").replace(/^./, (letra) => letra.toUpperCase())
    : "No disponible";

const formatearFecha = (valor) => {
    const fecha = new Date(valor);
    if (Number.isNaN(fecha.getTime())) return "Fecha no disponible";
    return fecha.toLocaleString("es-MX", {
        day: "2-digit", month: "long", year: "numeric",
        hour: "2-digit", minute: "2-digit"
    });
};

export default function DetalleCita() {
    const { id } = useParams();
    const [cita, setCita] = useState(null);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState("");
    const [calificacion, setCalificacion] = useState(0);
    const [comentario, setComentario] = useState("");
    const [enviando, setEnviando] = useState(false);
    const [mensajeResena, setMensajeResena] = useState("");

    useEffect(() => {
        const cargar = async () => {
            try {
                const { data } = await api.get(`/citas/${id}/historial`);
                setCita(data.cita);
            } catch (requestError) {
                const status = requestError.response?.status;
                if (status !== 401) {
                    setError(status === 404
                        ? "No se encontró la cita."
                        : "No fue posible cargar el detalle. Inténtalo nuevamente.");
                }
            } finally {
                setCargando(false);
            }
        };
        cargar();
    }, [id]);

    const enviarResena = async (event) => {
        event.preventDefault();
        if (calificacion < 1) {
            setMensajeResena("Selecciona una calificación de 1 a 5 estrellas.");
            return;
        }
        setEnviando(true);
        setMensajeResena("");
        try {
            const { data } = await api.post(`/citas/${id}/resena`, { calificacion, comentario });
            setCita((actual) => ({ ...actual, resena: data.resena }));
            setComentario("");
            setMensajeResena(data.mensaje);
        } catch (requestError) {
            if (requestError.response?.status !== 401) {
                setMensajeResena(requestError.response?.data?.mensaje || "No fue posible registrar la reseña.");
            }
        } finally {
            setEnviando(false);
        }
    };

    return <><Navbar /><main className="detalle-cita-container">
        <Link className="detalle-cita-volver" to="/cliente/citas">← Volver a Mis citas</Link>
        {cargando ? <p className="detalle-cita-mensaje">Cargando detalle...</p>
            : error ? <p className="detalle-cita-mensaje detalle-cita-error" role="alert">{error}</p>
            : <>
                <header className="detalle-cita-header">
                    <div><p>Detalle de cita</p><h1>Cita #{cita.id}</h1><span>{formatearFecha(cita.fecha)}</span></div>
                    <strong className={`detalle-cita-estado estado-${cita.estado}`}>{textoEstado(cita)}</strong>
                </header>

                <section className="detalle-cita-resumen">
                    <article><span>Vehículo</span><h2>{cita.vehiculo.marca} {cita.vehiculo.modelo} {cita.vehiculo.anio}</h2><p>Placas: {cita.vehiculo.placas}</p>{cita.vehiculo.color && <p>Color: {cita.vehiculo.color}</p>}</article>
                    <article><span>Taller</span><h2>{cita.taller.nombre}</h2><p>{cita.taller.direccion || "Dirección no disponible"}</p><p>{cita.taller.telefono || "Teléfono no disponible"}</p></article>
                    <article><span>Mecánico</span><h2>{cita.mecanico?.nombre || "Sin asignar"}</h2></article>
                    <article><span>Servicio</span><h2>{textoTipo(cita.tipo_cita)}</h2><p>{cita.duracion_minutos} minutos</p></article>
                </section>

                <section className="detalle-cita-seccion">
                    <h2>Información del servicio</h2>
                    <div className="detalle-cita-estados">
                        <p><span>Estado general de la cita</span><strong>{textoEstado(cita)}</strong></p>
                        <p><span>Estado actual del vehículo</span><strong>{cita.estado_actual?.nombre || "Sin avances registrados"}</strong></p>
                    </div>
                    <div className="detalle-cita-falla"><strong>Descripción de falla</strong><p>{cita.descripcion_falla || "Sin descripción registrada."}</p></div>
                </section>

                <section className="detalle-cita-seccion">
                    <h2>Progreso del vehículo</h2>
                    {cita.historial.length === 0
                        ? <p className="detalle-cita-vacio">Todavía no hay actualizaciones del vehículo.</p>
                        : <ol className="detalle-cita-linea-tiempo">
                            {cita.historial.map((avance, indice) => <li key={avance.id}>
                                <strong>{avance.estado.nombre}</strong>
                                {indice === cita.historial.length - 1 && <span>Estado actual</span>}
                                <time dateTime={avance.fecha}>{formatearFecha(avance.fecha)}</time>
                                {avance.comentario && <p>{avance.comentario}</p>}
                                {avance.evidencias.length > 0 && <EvidenciasHistorial evidencias={avance.evidencias} />}
                            </li>)}
                        </ol>}
                </section>

                {cita.estado === "finalizada" && <section className="detalle-cita-seccion detalle-cita-resena">
                    <h2>{cita.resena ? "Tu reseña" : "¿Cómo fue tu experiencia?"}</h2>
                    {cita.resena
                        ? <div className="detalle-cita-resena-registrada">
                            <Estrellas valor={cita.resena.calificacion} />
                            {cita.resena.comentario && <p>“{cita.resena.comentario}”</p>}
                            <time dateTime={cita.resena.fecha}>{formatearFecha(cita.resena.fecha)}</time>
                        </div>
                        : <form onSubmit={enviarResena}>
                            <fieldset><legend>Calificación</legend><SelectorEstrellas valor={calificacion} cambiar={setCalificacion} /></fieldset>
                            <label htmlFor="comentario-resena">Comentario (opcional)</label>
                            <textarea id="comentario-resena" rows={4} maxLength={1000} value={comentario} onChange={(event) => setComentario(event.target.value)} />
                            <button type="submit" disabled={enviando}>{enviando ? "Enviando..." : "Enviar reseña"}</button>
                        </form>}
                    {mensajeResena && <p className="detalle-cita-resena-mensaje" role="status">{mensajeResena}</p>}
                </section>}
            </>}
    </main></>;
}

function Estrellas({ valor }) {
    return <span className="detalle-cita-estrellas" aria-label={`${valor} de 5 estrellas`}>
        {Array.from({ length: 5 }, (_, indice) => indice < valor ? "★" : "☆").join("")}
    </span>;
}

function SelectorEstrellas({ valor, cambiar }) {
    return <div className="detalle-cita-selector-estrellas">
        {Array.from({ length: 5 }, (_, indice) => indice + 1).map((estrella) => <button
            key={estrella}
            type="button"
            aria-label={`${estrella} ${estrella === 1 ? "estrella" : "estrellas"}`}
            aria-pressed={valor === estrella}
            onClick={() => cambiar(estrella)}
        >{estrella <= valor ? "★" : "☆"}</button>)}
    </div>;
}
