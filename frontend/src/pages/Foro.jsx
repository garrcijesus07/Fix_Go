import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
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

export default function Foro() {
  const { rol } = useAuth();
  const [publicaciones, setPublicaciones] = useState([]);
  const [pagina, setPagina] = useState(1);
  const [paginas, setPaginas] = useState(0);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [exito, setExito] = useState("");
  const [titulo, setTitulo] = useState("");
  const [contenido, setContenido] = useState("");
  const usuarioId = idDeSesion();

  const cargar = useCallback(async (numero = pagina) => {
    setCargando(true); setError("");
    try {
      const { data } = await api.get("/foro/publicaciones", { params: { pagina: numero, limite: 10 } });
      setPublicaciones(data.publicaciones || []); setPagina(data.pagina); setPaginas(data.paginas);
    } catch (requestError) { setError(errorTexto(requestError)); }
    finally { setCargando(false); }
  }, [pagina]);

  useEffect(() => {
    let vigente = true;
    api.get("/foro/publicaciones", { params: { pagina, limite: 10 } }).then(({ data }) => {
      if (vigente) { setPublicaciones(data.publicaciones || []); setPagina(data.pagina); setPaginas(data.paginas); }
    }).catch((requestError) => { if (vigente) setError(errorTexto(requestError)); })
      .finally(() => { if (vigente) setCargando(false); });
    return () => { vigente = false; };
  }, [pagina]);

  const publicar = async (event) => {
    event.preventDefault(); setError(""); setExito(""); setGuardando(true);
    try {
      await api.post("/foro/publicaciones", { titulo, contenido });
      setTitulo(""); setContenido(""); setExito("Tu publicacion se agrego al foro.");
      await cargar(1);
    } catch (requestError) { setError(errorTexto(requestError)); }
    finally { setGuardando(false); }
  };

  const eliminar = async (publicacion) => {
    if (!window.confirm(`Eliminar "${publicacion.titulo}" y todos sus comentarios?`)) return;
    setError(""); setExito("");
    try {
      await api.delete(`/foro/publicaciones/${publicacion.id}`);
      setExito("La publicacion y sus comentarios se eliminaron.");
      await cargar(publicaciones.length === 1 && pagina > 1 ? pagina - 1 : pagina);
    } catch (requestError) { setError(errorTexto(requestError)); }
  };

  return <><Navbar /><main className="foro-pagina">
    <header className="foro-encabezado"><div><p>Comunidad Fix_Go</p><h1>Foro de automoviles</h1><span>Comparte experiencias, preguntas y consejos de mantenimiento.</span></div></header>
    <form className="foro-formulario-publicar" onSubmit={publicar}>
      <h2>Crear publicacion</h2>
      <label>Titulo<input value={titulo} onChange={(event) => setTitulo(event.target.value)} maxLength={255} required /></label>
      <label>Contenido<textarea value={contenido} onChange={(event) => setContenido(event.target.value)} maxLength={10000} rows={5} required /></label>
      <div className="foro-formulario-pie"><span>{contenido.length}/10000</span><button type="submit" disabled={guardando || !titulo.trim() || !contenido.trim()}>{guardando ? "Publicando..." : "Publicar"}</button></div>
    </form>
    {error && <p className="foro-alerta error" role="alert">{error}</p>}
    {exito && <p className="foro-alerta exito" role="status">{exito}</p>}
    <section className="foro-lista"><div className="foro-lista-encabezado"><h2>Publicaciones recientes</h2><button type="button" onClick={() => cargar()} disabled={cargando}>Actualizar</button></div>
      {cargando ? <p className="foro-vacio">Cargando publicaciones...</p>
        : publicaciones.length === 0 ? <p className="foro-vacio">Aun no hay publicaciones. Inicia la conversacion.</p>
          : <div className="foro-tarjetas">{publicaciones.map((publicacion) => {
            const puedeEliminar = Number(publicacion.usuario_id) === usuarioId || rol === "administrador";
            return <article className="foro-tarjeta" key={publicacion.id}>
              <div className="foro-meta"><span>{publicacion.autor}</span><time dateTime={publicacion.fecha}>{fechaTexto(publicacion.fecha)}</time></div>
              <h3><Link to={`/foro/publicaciones/${publicacion.id}`}>{publicacion.titulo || "Publicacion sin titulo"}</Link></h3>
              <p className="foro-extracto">{publicacion.contenido || ""}</p>
              <footer><Link to={`/foro/publicaciones/${publicacion.id}`}>{publicacion.cantidad_comentarios} comentarios</Link>
                {puedeEliminar && <button type="button" className="foro-boton-peligro" onClick={() => eliminar(publicacion)}>Eliminar</button>}
              </footer>
            </article>;
          })}</div>}
    </section>
    {paginas > 1 && <nav className="foro-paginacion" aria-label="Paginacion de publicaciones">
      <button type="button" disabled={pagina <= 1 || cargando} onClick={() => setPagina((actual) => actual - 1)}>Anterior</button>
      <span>Pagina {pagina} de {paginas}</span>
      <button type="button" disabled={pagina >= paginas || cargando} onClick={() => setPagina((actual) => actual + 1)}>Siguiente</button>
    </nav>}
  </main></>;
}
