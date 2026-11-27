import { useEffect, useRef, useState } from "react";
import useAuth from "../hooks/useAuth";
import { Link, useNavigate, useParams } from "react-router-dom";
import api from "../services/api";
import Navbar from "../components/Navbar";
import "../styles/PerfilTaller.css";

const TIPOS = ["image/jpeg", "image/png", "image/webp"];
const MAX = 5 * 1024 * 1024;

function useBlob(ruta, version = 0) {
    const [url, setUrl] = useState(null);
    useEffect(() => {
        if (!ruta || /^https?:\/\//i.test(ruta)) return undefined;
        let vigente = true, temporal;
        const controller = new AbortController();
        api.get(`${ruta}?v=${version}`, { responseType: "blob", signal: controller.signal }).then(({ data }) => {
            if (vigente) { temporal = URL.createObjectURL(data); setUrl(temporal); }
        }).catch(() => { if (vigente) setUrl(null); });
        return () => { vigente = false; controller.abort(); if (temporal) URL.revokeObjectURL(temporal); };
    }, [ruta, version]);
    return /^https?:\/\//i.test(ruta || "") ? ruta : ruta ? url : null;
}

const datosFormularioTaller = (taller) => ({
    nombre: taller?.nombre || "", descripcion: taller?.descripcion || "", direccion: taller?.direccion || "",
    telefono: taller?.telefono || "", categoria_ids: (taller?.categorias || []).map((c) => Number(c.id))
});

function DetalleCliente({ id }) {
    const navigate = useNavigate();
    const [taller, setTaller] = useState(null);
    const [error, setError] = useState("");
    const [resenas, setResenas] = useState({ promedio: null, total: 0, resenas: [] });
    const portada = useBlob(taller?.imagen);
    const logo = useBlob(taller?.logo);
    useEffect(() => { Promise.all([api.get(`/talleres/${id}`), api.get(`/talleres/${id}/resenas`)])
        .then(([tallerResponse, resenasResponse]) => { setTaller(tallerResponse.data); setResenas(resenasResponse.data); })
        .catch((e) => setError(e.response?.data?.mensaje || "No fue posible cargar el taller.")); }, [id]);
    return <><Navbar /><main className="perfil-taller-publico">
        {error && <p className="perfil-taller-error">{error}</p>}
        {!taller && !error && <p className="perfil-taller-estado">Cargando taller...</p>}
        {taller && <><header className="perfil-taller-banner" style={portada ? { backgroundImage: `linear-gradient(rgba(7,43,87,.45),rgba(7,43,87,.72)),url(${portada})` } : undefined}><Logo src={logo} nombre={taller.nombre} /><div><span>Taller</span><h1>{taller.nombre}</h1></div></header>
            <section className="perfil-taller-card"><Categorias items={taller.categorias} /><DatosTaller taller={taller} /><button className="perfil-taller-primario" onClick={() => navigate(`/cliente/taller/${id}/agendar`)}>Agendar cita</button></section>
            <ResenasTaller datos={resenas} /></>}
    </main></>;
}

const Logo = ({ src, nombre, avatar = false }) => <div className={avatar ? "perfil-taller-avatar" : "perfil-taller-logo"}>{src ? <img src={src} alt={avatar ? "Foto de cuenta" : `Imagen de ${nombre}`} /> : <span>{nombre?.trim().charAt(0).toUpperCase() || "?"}</span>}</div>;
const Categorias = ({ items = [] }) => <div className="perfil-taller-categorias">{items.map((c) => <span key={c.id}>{c.nombre}</span>)}</div>;
const DatosTaller = ({ taller }) => <dl className="perfil-taller-datos"><div><dt>Nombre</dt><dd>{taller.nombre}</dd></div><div><dt>Descripción</dt><dd>{taller.descripcion || "Sin descripción"}</dd></div><div><dt>Dirección</dt><dd>{taller.direccion || "Sin dirección"}</dd></div><div><dt>Teléfono</dt><dd>{taller.telefono || "Sin teléfono"}</dd></div></dl>;
const estrellas = (valor) => Array.from({ length: 5 }, (_, indice) => indice < valor ? "★" : "☆").join("");
function ResenasTaller({ datos }) { return <section className="perfil-taller-card perfil-taller-resenas"><h2>Reseñas</h2>{datos.total === 0 ? <p className="perfil-taller-resenas-vacio">Este taller todavía no tiene reseñas.</p> : <><p className="perfil-taller-resumen-resenas"><strong>{datos.promedio} ★</strong><span>{datos.total} {datos.total === 1 ? "opinión" : "opiniones"}</span></p><div className="perfil-taller-lista-resenas">{datos.resenas.map((resena) => <article key={resena.id}><span className="perfil-taller-estrellas" aria-label={`${resena.calificacion} de 5 estrellas`}>{estrellas(resena.calificacion)}</span><strong>{resena.cliente_nombre}</strong>{resena.comentario && <p>“{resena.comentario}”</p>}<time dateTime={resena.fecha}>{new Date(resena.fecha).toLocaleDateString("es-MX")}</time></article>)}</div></>}</section>; }

function PerfilPropio() {
    const { login: actualizarSesion } = useAuth();
    const inputCuenta = useRef(null), inputTaller = useRef(null), inputPortada = useRef(null);
    const [cuenta, setCuenta] = useState(null), [talleres, setTalleres] = useState([]), [categorias, setCategorias] = useState([]);
    const [tallerId, setTallerId] = useState(null), [editCuenta, setEditCuenta] = useState(false), [editTaller, setEditTaller] = useState(false);
    const [formCuenta, setFormCuenta] = useState({ nombre: "", telefono: "" });
    const [formTaller, setFormTaller] = useState({ nombre: "", descripcion: "", direccion: "", telefono: "", categoria_ids: [] });
    const [passwords, setPasswords] = useState({ actual: "", nueva: "", confirmacion: "" });
    const [archivoCuenta, setArchivoCuenta] = useState(null), [archivoLogo, setArchivoLogo] = useState(null), [archivoPortada, setArchivoPortada] = useState(null);
    const [previewCuenta, setPreviewCuenta] = useState(null), [previewLogo, setPreviewLogo] = useState(null), [previewPortada, setPreviewPortada] = useState(null);
    const [versionCuenta, setVersionCuenta] = useState(0), [versionLogo, setVersionLogo] = useState(0), [versionPortada, setVersionPortada] = useState(0);
    const [cargando, setCargando] = useState(true), [mensaje, setMensaje] = useState(""), [error, setError] = useState("");
    const taller = talleres.find((t) => Number(t.id) === Number(tallerId)) || null;
    const fotoCuenta = useBlob(cuenta?.foto_perfil, versionCuenta);
    const logoTaller = useBlob(taller?.id ? `/talleres/${taller.id}/logo` : null, versionLogo);
    const portadaTaller = useBlob(taller?.id ? `/talleres/${taller.id}/imagen` : null, versionPortada);

    useEffect(() => { Promise.all([api.get("/auth/perfil"), api.get("/talleres/mios"), api.get("/categorias")]).then(([p, t, c]) => {
        const usuario = p.data.usuario, lista = Array.isArray(t.data) ? t.data : [];
        setCuenta(usuario); setFormCuenta({ nombre: usuario.nombre, telefono: usuario.telefono || "" }); setTalleres(lista); setTallerId(lista[0]?.id || null); setFormTaller(datosFormularioTaller(lista[0])); setCategorias(c.data || []);
    }).catch((e) => { if (e.response?.status !== 401) setError(e.response?.data?.mensaje || "No fue posible cargar el perfil."); }).finally(() => setCargando(false)); }, []);

    useEffect(() => () => { if (previewCuenta) URL.revokeObjectURL(previewCuenta); if (previewLogo) URL.revokeObjectURL(previewLogo); if (previewPortada) URL.revokeObjectURL(previewPortada); }, [previewCuenta, previewLogo, previewPortada]);

    const limpiarAvisos = () => { setError(""); setMensaje(""); };
    const seleccionar = (event, tipo) => {
        limpiarAvisos(); const archivo = event.target.files?.[0]; if (!archivo) return;
        if (!TIPOS.includes(archivo.type)) { setError("Selecciona una imagen JPEG, PNG o WebP."); event.target.value = ""; return; }
        if (!archivo.size || archivo.size > MAX) { setError("La imagen debe pesar como máximo 5 MiB."); event.target.value = ""; return; }
        const preview = URL.createObjectURL(archivo);
        if (tipo === "cuenta") { setArchivoCuenta(archivo); setPreviewCuenta(preview); }
        else if (tipo === "logo") { setArchivoLogo(archivo); setPreviewLogo(preview); }
        else { setArchivoPortada(archivo); setPreviewPortada(preview); }
    };
    const cancelarArchivo = (tipo) => { if (tipo === "cuenta") { setArchivoCuenta(null); setPreviewCuenta(null); if (inputCuenta.current) inputCuenta.current.value = ""; } else if (tipo === "logo") { setArchivoLogo(null); setPreviewLogo(null); if (inputTaller.current) inputTaller.current.value = ""; } else { setArchivoPortada(null); setPreviewPortada(null); if (inputPortada.current) inputPortada.current.value = ""; } };
    const guardarArchivo = async (tipo) => {
        const archivo = tipo === "cuenta" ? archivoCuenta : tipo === "logo" ? archivoLogo : archivoPortada; if (!archivo) return; limpiarAvisos();
        const formData = new FormData(); formData.append(tipo === "cuenta" ? "foto" : "imagen", archivo);
        const ruta = tipo === "cuenta" ? "/auth/perfil/foto" : `/talleres/${taller.id}/${tipo === "logo" ? "logo" : "imagen"}`;
        try { const { data } = await api.put(ruta, formData);
            if (tipo === "cuenta") { setCuenta((v) => ({ ...v, foto_perfil: data.foto_perfil })); setVersionCuenta(Date.now()); }
            else if (tipo === "logo") { setTalleres((v) => v.map((t) => t.id === taller.id ? { ...t, logo: data.logo } : t)); setVersionLogo(Date.now()); }
            else { setTalleres((v) => v.map((t) => t.id === taller.id ? { ...t, imagen: data.imagen } : t)); setVersionPortada(Date.now()); }
            cancelarArchivo(tipo); setMensaje(data.mensaje);
        } catch (e) { if (e.response?.status !== 401) setError(e.response?.data?.mensaje || "No fue posible guardar la imagen."); }
    };
    const eliminarArchivo = async (tipo) => { if (!window.confirm(tipo === "cuenta" ? "¿Eliminar la foto de tu cuenta?" : `¿Eliminar ${tipo === "logo" ? "el logo" : "la portada"} del taller?`)) return;
        const ruta = tipo === "cuenta" ? "/auth/perfil/foto" : `/talleres/${taller.id}/${tipo === "logo" ? "logo" : "imagen"}`;
        try { const { data } = await api.delete(ruta);
            if (tipo === "cuenta") setCuenta((v) => ({ ...v, foto_perfil: null }));
            else if (tipo === "logo") { setTalleres((v) => v.map((t) => t.id === taller.id ? { ...t, logo: null } : t)); setVersionLogo(Date.now()); }
            else { setTalleres((v) => v.map((t) => t.id === taller.id ? { ...t, imagen: null } : t)); setVersionPortada(Date.now()); } setMensaje(data.mensaje); setError("");
        } catch (e) { if (e.response?.status !== 401) setError(e.response?.data?.mensaje || "No fue posible eliminar la imagen."); }
    };
    const guardarCuenta = async (event) => { event.preventDefault(); limpiarAvisos(); try { const { data } = await api.put("/auth/perfil", formCuenta); setCuenta(data.usuario); setFormCuenta({ nombre: data.usuario.nombre, telefono: data.usuario.telefono || "" }); setEditCuenta(false); setMensaje(data.mensaje); } catch (e) { if (e.response?.status !== 401) setError(e.response?.data?.mensaje || "No fue posible actualizar la cuenta."); } };
    const guardarTaller = async (event) => { event.preventDefault(); limpiarAvisos(); try { const body = { ...formTaller, descripcion: formTaller.descripcion.trim() || null, direccion: formTaller.direccion.trim() || null, telefono: formTaller.telefono.trim() || null }; const { data } = await api.put(`/talleres/${taller.id}`, body); const elegidas = categorias.filter((c) => formTaller.categoria_ids.includes(Number(c.id))); setTalleres((v) => v.map((t) => t.id === taller.id ? { ...t, ...body, categorias: elegidas } : t)); setEditTaller(false); setMensaje(data.mensaje); } catch (e) { if (e.response?.status !== 401) setError(e.response?.data?.mensaje || "No fue posible actualizar el taller."); } };
    const cambiarPassword = async (event) => { event.preventDefault(); limpiarAvisos(); if (passwords.nueva !== passwords.confirmacion) { setError("La confirmación no coincide con la nueva contraseña."); return; } if (Array.from(passwords.nueva).length < 12 || new TextEncoder().encode(passwords.nueva).length > 72) { setError("La nueva contraseña debe tener al menos 12 caracteres y no superar 72 bytes UTF-8."); return; } try { const { data } = await api.patch("/auth/password", { password_actual: passwords.actual, password_nueva: passwords.nueva }); actualizarSesion(data.token, data.rol); setPasswords({ actual: "", nueva: "", confirmacion: "" }); setMensaje(data.mensaje); } catch (e) { setError(e.response?.data?.mensaje || "No fue posible cambiar la contraseña."); } };
    const alternar = (id) => setFormTaller((v) => ({ ...v, categoria_ids: v.categoria_ids.includes(id) ? v.categoria_ids.filter((x) => x !== id) : [...v.categoria_ids, id] }));
    const seleccionarTaller = (id) => { const seleccionado = talleres.find((item) => Number(item.id) === id); setTallerId(id); setFormTaller(datosFormularioTaller(seleccionado)); setEditTaller(false); cancelarArchivo("logo"); cancelarArchivo("portada"); };

    if (cargando) return <><Navbar /><main className="perfil-taller-propio"><p className="perfil-taller-estado">Cargando perfil...</p></main></>;
    return <><Navbar /><main className="perfil-taller-propio"><header><span>Panel del taller</span><h1>Mi perfil</h1><p>Administra por separado tu cuenta y tus establecimientos.</p></header>
        {mensaje && <p className="perfil-taller-exito">{mensaje}</p>}{error && <p className="perfil-taller-error">{error}</p>}
        {cuenta && <section className="perfil-taller-seccion"><Titulo etiqueta="Mi cuenta" titulo="Datos del usuario" accion={!editCuenta && <button onClick={() => setEditCuenta(true)}>Editar cuenta</button>} />
            <div className="perfil-taller-grid"><PanelImagen tipo="cuenta" src={previewCuenta || fotoCuenta} nombre={cuenta.nombre} inputRef={inputCuenta} archivo={archivoCuenta} existe={cuenta.foto_perfil} seleccionar={seleccionar} guardar={guardarArchivo} cancelar={cancelarArchivo} eliminar={eliminarArchivo} />
                {editCuenta ? <form className="perfil-taller-form" onSubmit={guardarCuenta}><label>Nombre<input value={formCuenta.nombre} maxLength={100} required onChange={(e) => setFormCuenta((v) => ({ ...v, nombre: e.target.value }))} /></label><label>Correo<input value={cuenta.correo} readOnly /></label><label>Teléfono<input value={formCuenta.telefono} maxLength={20} onChange={(e) => setFormCuenta((v) => ({ ...v, telefono: e.target.value }))} /></label><Acciones cancelar={() => { setEditCuenta(false); setFormCuenta({ nombre: cuenta.nombre, telefono: cuenta.telefono || "" }); }} texto="Guardar cuenta" /></form>
                    : <dl className="perfil-taller-datos"><div><dt>Nombre</dt><dd>{cuenta.nombre}</dd></div><div><dt>Correo</dt><dd>{cuenta.correo}</dd></div><div><dt>Teléfono</dt><dd>{cuenta.telefono || "No registrado"}</dd></div></dl>}</div>
            <form className="perfil-taller-form perfil-taller-password" onSubmit={cambiarPassword}><h3>Cambiar contraseña</h3><label>Contraseña actual<input type="password" required autoComplete="current-password" value={passwords.actual} onChange={(e) => setPasswords((v) => ({ ...v, actual: e.target.value }))} /></label><label>Nueva contraseña<input type="password" required minLength={12} maxLength={72} autoComplete="new-password" value={passwords.nueva} onChange={(e) => setPasswords((v) => ({ ...v, nueva: e.target.value }))} /></label><label>Confirmar contraseña<input type="password" required minLength={12} maxLength={72} autoComplete="new-password" value={passwords.confirmacion} onChange={(e) => setPasswords((v) => ({ ...v, confirmacion: e.target.value }))} /></label><button>Cambiar contraseña</button></form>
        </section>}
        <section className="perfil-taller-seccion"><Titulo etiqueta="Mi taller" titulo="Datos del establecimiento" accion={taller && !editTaller && <button onClick={() => setEditTaller(true)}>Editar taller</button>} />
            {!taller ? <div className="perfil-taller-vacio"><p>Todavía no has registrado tu taller.</p><Link to="/taller/nuevo">Registrar taller</Link></div> : <>{talleres.length > 1 && <label className="perfil-taller-selector">Establecimiento<select value={tallerId} onChange={(e) => seleccionarTaller(Number(e.target.value))}>{talleres.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}</select></label>}
                <div className="perfil-taller-medios">
                    <PanelImagen tipo="logo" src={previewLogo || logoTaller} nombre={taller.nombre} inputRef={inputTaller} archivo={archivoLogo} existe={Boolean(taller.logo || logoTaller)} seleccionar={seleccionar} guardar={guardarArchivo} cancelar={cancelarArchivo} eliminar={eliminarArchivo} />
                    <PanelImagen tipo="portada" src={previewPortada || portadaTaller} nombre={taller.nombre} inputRef={inputPortada} archivo={archivoPortada} existe={Boolean(taller.imagen || portadaTaller)} seleccionar={seleccionar} guardar={guardarArchivo} cancelar={cancelarArchivo} eliminar={eliminarArchivo} />
                </div>
                <div className="perfil-taller-grid perfil-taller-grid-datos">
                    <div aria-hidden="true"></div>
                    {editTaller ? <form className="perfil-taller-form" onSubmit={guardarTaller}><label>Nombre<input value={formTaller.nombre} maxLength={150} required onChange={(e) => setFormTaller((v) => ({ ...v, nombre: e.target.value }))} /></label><label>Descripción<textarea rows={4} value={formTaller.descripcion} onChange={(e) => setFormTaller((v) => ({ ...v, descripcion: e.target.value }))} /></label><label>Dirección<textarea rows={3} value={formTaller.direccion} onChange={(e) => setFormTaller((v) => ({ ...v, direccion: e.target.value }))} /></label><label>Teléfono<input value={formTaller.telefono} maxLength={20} onChange={(e) => setFormTaller((v) => ({ ...v, telefono: e.target.value }))} /></label><fieldset><legend>Categorías</legend><div className="perfil-taller-checks">{categorias.map((c) => <label key={c.id}><input type="checkbox" checked={formTaller.categoria_ids.includes(Number(c.id))} onChange={() => alternar(Number(c.id))} />{c.nombre}</label>)}</div></fieldset><Acciones texto="Guardar taller" disabled={!formTaller.categoria_ids.length} cancelar={() => { setEditTaller(false); setFormTaller(datosFormularioTaller(taller)); }} /></form> : <div><DatosTaller taller={taller} /><Categorias items={taller.categorias} /></div>}</div></>}
        </section></main></>;
}

function Titulo({ etiqueta, titulo, accion }) { return <div className="perfil-taller-seccion-titulo"><div><span>{etiqueta}</span><h2>{titulo}</h2></div>{accion}</div>; }
function Acciones({ texto, cancelar, disabled }) { return <div className="perfil-taller-acciones"><button type="submit" disabled={disabled}>{texto}</button><button type="button" className="secundario" onClick={cancelar}>Cancelar</button></div>; }
function PanelImagen({ tipo, src, nombre, inputRef, archivo, existe, seleccionar, guardar, cancelar, eliminar }) { const portada = tipo === "portada"; return <div className={`perfil-taller-imagen-panel${portada ? " portada" : ""}`}><strong>{tipo === "cuenta" ? "Foto de cuenta" : portada ? "Imagen de portada" : "Logo del taller"}</strong>{portada ? <div className="perfil-taller-portada">{src ? <img src={src} alt={`Portada de ${nombre}`} /> : <span>Sin portada</span>}</div> : <Logo src={src} nombre={nombre} avatar={tipo === "cuenta"} />}<label htmlFor={`imagen-${tipo}`}>{portada ? "Cambiar portada" : tipo === "cuenta" ? "Cambiar foto de cuenta" : "Cambiar logo"}</label><input ref={inputRef} id={`imagen-${tipo}`} type="file" accept={TIPOS.join(",")} onChange={(e) => seleccionar(e, tipo)} />{archivo && <div className="perfil-taller-acciones"><button onClick={() => guardar(tipo)}>Guardar</button><button className="secundario" onClick={() => cancelar(tipo)}>Cancelar</button></div>}{existe && !archivo && <button className="peligro" onClick={() => eliminar(tipo)}>Eliminar {portada ? "portada" : "imagen"}</button>}</div>; }

export default function PerfilTaller() { const { id } = useParams(); return id ? <DetalleCliente id={id} /> : <PerfilPropio />; }
