import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import Navbar from "../components/Navbar";
import useAuth from "../hooks/useAuth";
import api from "../services/api";
import "../styles/Foro.css";

const errorTexto = (error) => error.response?.data?.mensaje || "No fue posible completar la operacion.";
const fechaTexto = (valor) => valor ? new Date(valor).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" }) : "Fecha no disponible";
const idDeSesion = () => {
  try {
    const token = localStorage.getItem("token");
    const payload = JSON.parse(decodeURIComponent(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")).split("").map((char) => `%${char.charCodeAt(0).toString(16).padStart(2, "0")}`).join("")));
    return Number(payload.id);
  } catch { return null; }
};

export default function ForoPublicacion() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { rol } = useAuth();
  const [publicacion, setPublicacion] = useState(null);
  const [comentarios, setComentarios] = useState([]);
  const [comentario, setComentario] = useState("");
  const [editando, setEditando] = useState(false);
  const [tituloEditado, setTituloEditado] = useState("");
  const [contenidoEditado, setContenidoEditado] = useState("");
  const [comentarioEditado, setComentarioEditado] = useState(null);
  const [error, setError] = useState("");
  const [exito, setExito] = useState("");
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const usuarioId = idDeSesion();

  const cargar = useCallback(async () => {
    setCargando(true); setError("");
    try {
      const { data } = await api.get(`/foro/publicaciones/${id}`);
      setPublicacion(data.publicacion); setComentarios(data.comentarios || []);
      setTituloEditado(data.publicacion.titulo || ""); setContenidoEditado(data.publicacion.contenido || "");
    } catch (requestError) { setError(errorTexto(requestError)); }
    finally { setCargando(false); }
  }, [id]);

  useEffect(() => {
    let vigente = true;
    api.get(`/foro/publicaciones/${id}`).then(({ data }) => {
      if (vigente) {
        setPublicacion(data.publicacion); setComentarios(data.comentarios || []);
        setTituloEditado(data.publicacion.titulo || ""); setContenidoEditado(data.publicacion.contenido || "");
      }
    }).catch((requestError) => { if (vigente) setError(errorTexto(requestError)); })
      .finally(() => { if (vigente) setCargando(false); });
    return () => { vigente = false; };
  }, [id]);

  const agregarComentario = async (event) => {
    event.preventDefault(); setGuardando(true); setError(""); setExito("");
    try {
      await api.post(`/foro/publicaciones/${id}/comentarios`, { comentario });
      setComentario(""); setExito("Comentario agregado."); await cargar();
    } catch (requestError) { setError(errorTexto(requestError)); }
    finally { setGuardando(false); }
  };

  const guardarPublicacion = async (event) => {
    event.preventDefault(); setGuardando(true); setError(""); setExito("");
    try {
      await api.patch(`/foro/publicaciones/${id}`, { titulo: tituloEditado, contenido: contenidoEditado });
      setEditando(false); setExito("Publicacion actualizada."); await cargar();
    } catch (requestError) { setError(errorTexto(requestError)); }
    finally { setGuardando(false); }
  };

  const eliminarPublicacion = async () => {
    if (!window.confirm("Eliminar esta publicacion y todos sus comentarios?")) return;
    setGuardando(true); setError("");
    try { await api.delete(`/foro/publicaciones/${id}`); navigate("/foro", { replace: true }); }
    catch (requestError) { setError(errorTexto(requestError)); setGuardando(false); }
  };

  const eliminarComentario = async (item) => {
    if (!window.confirm("Eliminar este comentario?")) return;
    setGuardando(true); setError(""); setExito("");
    try { await api.delete(`/foro/comentarios/${item.id}`); setExito("Comentario eliminado."); await cargar(); }
    catch (requestError) { setError(errorTexto(requestError)); }
    finally { setGuardando(false); }
  };

  const guardarComentario = async (event) => {
    event.preventDefault(); setGuardando(true); setError(""); setExito("");
    try { await api.patch(`/foro/comentarios/${comentarioEditado.id}`, { comentario: comentarioEditado.comentario }); setComentarioEditado(null); setExito("Comentario actualizado."); await cargar(); }
    catch (requestError) { setError(errorTexto(requestError)); }
    finally { setGuardando(false); }
  };

  return <><Navbar /><main className="foro-pagina foro-detalle-pagina">
    <Link className="foro-volver" to="/foro">← Volver al foro</Link>
    {error && <p className="foro-alerta error" role="alert">{error}</p>}
    {exito && <p className="foro-alerta exito" role="status">{exito}</p>}
    {cargando ? <p className="foro-vacio">Cargando publicacion...</p>
      : !publicacion ? <p className="foro-vacio">No se encontro la publicacion.</p>
        : <>
          <article className="foro-publicacion-completa">
            <div className="foro-meta"><span>{publicacion.autor}</span><time dateTime={publicacion.fecha}>{fechaTexto(publicacion.fecha)}</time></div>
            {editando ? <form className="foro-formulario-edicion" onSubmit={guardarPublicacion}>
              <label>Titulo<input value={tituloEditado} onChange={(event) => setTituloEditado(event.target.value)} maxLength={255} required /></label>
              <label>Contenido<textarea value={contenidoEditado} onChange={(event) => setContenidoEditado(event.target.value)} maxLength={10000} rows={8} required /></label>
              <div className="foro-acciones"><button type="submit" disabled={guardando || !tituloEditado.trim() || !contenidoEditado.trim()}>{guardando ? "Guardando..." : "Guardar cambios"}</button><button type="button" className="secundario" onClick={() => setEditando(false)}>Cancelar</button></div>
            </form> : <><h1>{publicacion.titulo || "Publicacion sin titulo"}</h1><p className="foro-contenido-completo">{publicacion.contenido || ""}</p></>}
            {!editando && (Number(publicacion.usuario_id) === usuarioId || rol === "administrador") && <div className="foro-acciones">
              {Number(publicacion.usuario_id) === usuarioId && <button type="button" className="secundario" onClick={() => setEditando(true)}>Editar</button>}
              <button type="button" className="foro-boton-peligro" onClick={eliminarPublicacion} disabled={guardando}>Eliminar publicacion</button>
            </div>}
          </article>
          <section className="foro-comentarios"><h2>Comentarios <span>({comentarios.length})</span></h2>
            {comentarios.length === 0 ? <p className="foro-vacio compacto">Todavia no hay comentarios.</p>
              : <div className="foro-comentarios-lista">{comentarios.map((item) => <article className="foro-comentario" key={item.id}>
                <div className="foro-meta"><span>{item.autor}</span><time dateTime={item.fecha}>{fechaTexto(item.fecha)}</time></div>
                {comentarioEditado?.id === item.id ? <form onSubmit={guardarComentario} className="foro-formulario-edicion">
                  <label>Comentario<textarea value={comentarioEditado.comentario} onChange={(event) => setComentarioEditado({ ...comentarioEditado, comentario: event.target.value })} maxLength={5000} rows={3} required /></label>
                  <div className="foro-acciones"><button type="submit" disabled={guardando || !comentarioEditado.comentario.trim()}>Guardar</button><button type="button" className="secundario" onClick={() => setComentarioEditado(null)}>Cancelar</button></div>
                </form> : <p className="foro-contenido-completo">{item.comentario}</p>}
                {comentarioEditado?.id !== item.id && <div className="foro-acciones">
                  {Number(item.usuario_id) === usuarioId && <button type="button" className="secundario" onClick={() => setComentarioEditado({ id: item.id, comentario: item.comentario })}>Editar</button>}
                  {(Number(item.usuario_id) === usuarioId || rol === "administrador") && <button type="button" className="foro-boton-peligro" onClick={() => eliminarComentario(item)} disabled={guardando}>Eliminar</button>}
                </div>}
              </article>)}</div>}
          </section>
          <form className="foro-formulario-comentario" onSubmit={agregarComentario}>
            <h2>Agregar comentario</h2><label>Tu comentario<textarea value={comentario} onChange={(event) => setComentario(event.target.value)} maxLength={5000} rows={4} required /></label>
            <div className="foro-formulario-pie"><span>{comentario.length}/5000</span><button type="submit" disabled={guardando || !comentario.trim()}>{guardando ? "Enviando..." : "Comentar"}</button></div>
          </form>
        </>}
  </main></>;
}
