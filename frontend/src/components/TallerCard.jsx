import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../services/api";
import "../styles/TallerCard.css";

function useRecursoTaller(ruta) {
    const [url, setUrl] = useState(null);
    useEffect(() => {
        if (!ruta || /^https?:\/\//i.test(ruta)) return undefined;
        let vigente = true, temporal;
        const controller = new AbortController();
        api.get(ruta, { responseType: "blob", signal: controller.signal }).then(({ data }) => {
            if (vigente) { temporal = URL.createObjectURL(data); setUrl(temporal); }
        }).catch(() => { if (vigente) setUrl(null); });
        return () => { vigente = false; controller.abort(); if (temporal) URL.revokeObjectURL(temporal); };
    }, [ruta]);
    return /^https?:\/\//i.test(ruta || "") ? ruta : url;
}

function TallerCard({ taller }) {
    const portada = useRecursoTaller(taller.imagen);
    const logo = useRecursoTaller(taller.logo);
    return <article className="taller-card">
        <div className="taller-card-imagen" style={portada ? { backgroundImage: `url(${portada})` } : undefined}>
            <span className="taller-card-logo" aria-hidden={!logo}>{logo ? <img src={logo} alt={`Logo de ${taller.nombre}`} /> : "FG"}</span>
            <small>Servicio automotriz</small>
        </div>
        <div className="taller-card-contenido">
            <div className="taller-card-titulo"><h3>{taller.nombre}</h3></div>
            <div className="taller-card-categorias">{(taller.categorias || []).map((categoria) => <span key={categoria.id}>{categoria.nombre}</span>)}</div>
            <p className="taller-card-descripcion">{taller.descripcion || "Consulta información, horarios y disponibilidad del taller."}</p>
            {taller.direccion && <p className="taller-card-dato"><span aria-hidden="true">⌖</span>{taller.direccion}</p>}
            {taller.telefono && <p className="taller-card-dato"><span aria-hidden="true">◦</span>{taller.telefono}</p>}
            <div className="taller-card-acciones">
                <Link className="taller-card-secundario" to={`/cliente/taller/${taller.id}`}>Ver taller</Link>
                <Link className="taller-card-btn" to={`/cliente/taller/${taller.id}/agendar`}>Agendar cita</Link>
            </div>
        </div>
    </article>;
}

export default TallerCard;
