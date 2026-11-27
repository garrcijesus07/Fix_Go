import { useCallback, useEffect, useState } from "react";
import { Link, NavLink } from "react-router-dom";
import Navbar from "../components/Navbar";
import api from "../services/api";
import "../styles/AdminGestion.css";

const config = {
    usuarios: { titulo: "Usuarios y clientes", descripcion: "Consulta las cuentas, sus permisos y su estado.", endpoint: "/admin/usuarios" },
    talleres: { titulo: "Talleres", descripcion: "Administra establecimientos y consulta sus relaciones.", endpoint: "/admin/talleres" },
    mecanicos: { titulo: "Mecánicos", descripcion: "Consulta la afiliación y el estado de los mecánicos registrados.", endpoint: "/admin/mecanicos" }
};
const roles = ["cliente", "taller", "mecanico"];
const altaVacia = () => ({ nombre: "", correo: "", telefono: "", password: "", rol: "cliente", taller_nombre: "", taller_descripcion: "", taller_direccion: "", taller_telefono: "", categoria_ids: [], taller_id: "" });
const fecha = (valor) => valor ? new Date(valor).toLocaleDateString("es-MX", { year: "numeric", month: "short", day: "numeric" }) : "—";
const errorTexto = (error) => error.response?.data?.mensaje || "No fue posible completar la operación.";

export default function AdminGestion({ tipo }) {
    const actual = config[tipo] || config.usuarios;
    const [registros, setRegistros] = useState([]);
    const [categorias, setCategorias] = useState([]);
    const [filtros, setFiltros] = useState({ q: "", rol: "", estado: "", categoria_id: "" });
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState("");
    const [exito, setExito] = useState("");
    const [idPropio, setIdPropio] = useState(null);
    const [detalle, setDetalle] = useState(null);
    const [edicion, setEdicion] = useState(null);
    const [guardando, setGuardando] = useState(false);
    const [creando, setCreando] = useState(false);
    const [nuevo, setNuevo] = useState(altaVacia);
    const [talleresDisponibles, setTalleresDisponibles] = useState([]);
    const [restableciendo, setRestableciendo] = useState(null);
    const [passwordTemporal, setPasswordTemporal] = useState(null);
    const [copiada, setCopiada] = useState(false);
    const [errorCopia, setErrorCopia] = useState("");

    const cargar = useCallback(async (criterios = filtros) => {
        setCargando(true); setError("");
        try {
            const params = Object.fromEntries(Object.entries(criterios).filter(([, value]) => value));
            const { data } = await api.get(actual.endpoint, { params });
            setRegistros(Array.isArray(data) ? data : []);
        } catch (requestError) { setRegistros([]); setError(errorTexto(requestError)); }
        finally { setCargando(false); }
    }, [actual.endpoint, filtros]);

    useEffect(() => {
        let vigente = true;
        api.get(actual.endpoint).then(({ data }) => {
            if (vigente) setRegistros(Array.isArray(data) ? data : []);
        }).catch((requestError) => {
            if (vigente) { setRegistros([]); setError(errorTexto(requestError)); }
        }).finally(() => { if (vigente) setCargando(false); });
        return () => { vigente = false; };
    }, [actual.endpoint]);
    useEffect(() => {
        api.get("/auth/perfil").then(({ data }) => setIdPropio(Number(data.usuario.id))).catch(() => {});
        if (["talleres", "usuarios"].includes(tipo)) {
            api.get("/categorias/admin").then(({ data }) => setCategorias(data.filter((categoria) => categoria.activo))).catch(() => setCategorias([]));
        }
        if (tipo === "usuarios") {
            api.get("/admin/talleres", { params: { estado: "activo" } }).then(({ data }) => setTalleresDisponibles(data)).catch(() => setTalleresDisponibles([]));
        }
    }, [tipo]);

    const abrirAlta = () => {
        setError(""); setExito(""); setNuevo(altaVacia()); setCreando(true);
    };

    const crearUsuario = async (event) => {
        event.preventDefault();
        setError(""); setExito("");
        if (Array.from(nuevo.password).length < 12 || new TextEncoder().encode(nuevo.password).length > 72) {
            setError("La contraseña debe tener al menos 12 caracteres y no superar 72 bytes UTF-8.");
            return;
        }
        if (nuevo.rol === "taller" && !nuevo.categoria_ids.length) {
            setError("Selecciona al menos una categoría para el taller.");
            return;
        }
        if (nuevo.rol === "mecanico" && !nuevo.taller_id) {
            setError("Selecciona un taller para asociar al mecánico.");
            return;
        }
        const body = {
            nombre: nuevo.nombre, correo: nuevo.correo, telefono: nuevo.telefono,
            password: nuevo.password, rol: nuevo.rol
        };
        if (nuevo.rol === "taller") body.taller = {
            nombre: nuevo.taller_nombre, descripcion: nuevo.taller_descripcion,
            direccion: nuevo.taller_direccion, telefono: nuevo.taller_telefono,
            categoria_ids: nuevo.categoria_ids
        };
        if (nuevo.rol === "mecanico") body.taller_id = Number(nuevo.taller_id);

        setGuardando(true);
        try {
            const { data } = await api.post("/admin/usuarios", body);
            setCreando(false); setNuevo(altaVacia()); setExito(data.mensaje); await cargar();
        } catch (requestError) { setError(errorTexto(requestError)); }
        finally { setGuardando(false); }
    };

    const restablecerPassword = async (item) => {
        if (item.rol === "administrador") return;
        if (!window.confirm(`¿Generar una contraseña temporal para ${item.nombre}? Sus sesiones actuales se cerrarán y deberá crear una contraseña nueva al iniciar sesión.`)) return;
        setError(""); setExito(""); setPasswordTemporal(null); setRestableciendo(item.id);
        try {
            const { data } = await api.post(`/admin/usuarios/${item.id}/restablecer-password`);
            setPasswordTemporal({ nombre: item.nombre, password: data.contrasena_temporal });
            setCopiada(false);
            setErrorCopia("");
        } catch (requestError) { setError(errorTexto(requestError)); }
        finally { setRestableciendo(null); }
    };

    const copiarPasswordTemporal = async () => {
        try {
            await navigator.clipboard.writeText(passwordTemporal.password);
            setCopiada(true);
        } catch {
            setErrorCopia("No se pudo copiar automáticamente. Selecciona la contraseña y cópiala manualmente.");
        }
    };

    const cerrarModal = () => {
        setDetalle(null); setEdicion(null); setCreando(false); setPasswordTemporal(null); setCopiada(false); setErrorCopia("");
    };

    const consultarDetalle = async (item) => {
        setError(""); setExito("");
        try {
            const endpoint = tipo === "talleres" ? `/admin/talleres/${item.id}` : `/admin/usuarios/${item.id}`;
            const { data } = await api.get(endpoint);
            setDetalle(data);
        } catch (requestError) { setError(errorTexto(requestError)); }
    };

    const abrirEdicion = (item) => setEdicion(tipo === "talleres"
        ? { tipo, ...item, categoria_ids: (item.categorias || []).map((categoria) => Number(categoria.id)) }
        : { tipo, ...item });

    const guardar = async (event) => {
        event.preventDefault(); if (!edicion) return;
        setGuardando(true); setError(""); setExito("");
        try {
            if (tipo === "talleres") {
                await api.put(`/admin/talleres/${edicion.id}`, {
                    nombre: edicion.nombre, descripcion: edicion.descripcion || "", direccion: edicion.direccion || "",
                    telefono: edicion.telefono || "", categoria_ids: edicion.categoria_ids
                });
            } else {
                await api.put(`/admin/usuarios/${edicion.id}`, {
                    nombre: edicion.nombre, correo: edicion.correo, telefono: edicion.telefono || "",
                    rol: tipo === "mecanicos" ? "mecanico" : edicion.rol
                });
            }
            setEdicion(null); setExito("Cambios guardados correctamente."); await cargar();
        } catch (requestError) { setError(errorTexto(requestError)); }
        finally { setGuardando(false); }
    };

    const cambiarEstado = async (item) => {
        const esTaller = tipo === "talleres";
        const activo = Boolean(item.activo);
        const descripcion = esTaller
            ? "El taller dejará de aparecer en el catálogo y no aceptará nuevas citas. Sus citas existentes, afiliaciones e historial se conservarán. La cuenta propietaria no cambiará."
            : "La cuenta perderá acceso hasta que se reactive. Sus datos y relaciones se conservarán.";
        if (!window.confirm(`${activo ? "Desactivar" : "Activar"} ${esTaller ? "taller" : "cuenta"} «${item.nombre}»?\n\n${descripcion}`)) return;
        setError(""); setExito("");
        try {
            const endpoint = esTaller ? `/admin/talleres/${item.id}/estado` : `/admin/usuarios/${item.id}/estado`;
            const { data } = await api.patch(endpoint, { activo: !activo });
            setExito(data.mensaje); await cargar();
        } catch (requestError) { setError(errorTexto(requestError)); }
    };

    const cambiarFiltro = (event) => setFiltros((current) => ({ ...current, [event.target.name]: event.target.value }));
    const titulo = tipo === "usuarios" ? "Usuarios y clientes" : tipo === "talleres" ? "Talleres" : "Mecánicos";

    return <>
        <Navbar />
        <main className="admin-gestion">
            <header className="admin-gestion-header"><div><p>Administración</p><h1>{titulo}</h1><span>{actual.descripcion}</span></div><Link to="/admin">Volver al panel</Link></header>
            <nav className="admin-gestion-tabs" aria-label="Secciones administrativas">
                <NavLink to="/admin/usuarios">Usuarios</NavLink><NavLink to="/admin/talleres">Talleres</NavLink><NavLink to="/admin/mecanicos">Mecánicos</NavLink>
            </nav>
            {error && <p className="admin-gestion-alerta error" role="alert">{error}</p>}
            {exito && <p className="admin-gestion-alerta exito" role="status">{exito}</p>}
            <form className="admin-gestion-filtros" onSubmit={(event) => { event.preventDefault(); cargar(); }}>
                <label>Buscar por {tipo === "talleres" ? "nombre del taller" : "nombre o correo"}<input name="q" value={filtros.q} onChange={cambiarFiltro} maxLength={150} placeholder={tipo === "talleres" ? "Nombre del establecimiento" : "Nombre o correo"} /></label>
                {tipo === "usuarios" && <label>Rol<select name="rol" value={filtros.rol} onChange={cambiarFiltro}><option value="">Todos los roles</option><option value="administrador">Administrador</option><option value="cliente">Cliente</option><option value="taller">Taller</option><option value="mecanico">Mecánico</option></select></label>}
                {tipo === "talleres" && <label>Categoría<select name="categoria_id" value={filtros.categoria_id} onChange={cambiarFiltro}><option value="">Todas las categorías</option>{categorias.map((categoria) => <option key={categoria.id} value={categoria.id}>{categoria.nombre}{categoria.activo ? "" : " (inactiva)"}</option>)}</select></label>}
                <label>Estado<select name="estado" value={filtros.estado} onChange={cambiarFiltro}><option value="">Todos</option><option value="activo">Activo</option><option value="inactivo">Inactivo</option></select></label>
                <div className="admin-gestion-filtro-acciones"><button type="submit">Buscar</button><button type="button" className="secundario" onClick={() => { const limpio = { q: "", rol: "", estado: "", categoria_id: "" }; setFiltros(limpio); cargar(limpio); }}>Limpiar</button></div>
            </form>
            <section className="admin-gestion-lista">
                <header><div><span>Directorio</span><h2>{actual.titulo}</h2></div><div className="admin-gestion-modal-acciones">{tipo === "usuarios" && <button type="button" onClick={abrirAlta}>Registrar usuario</button>}<button type="button" className="secundario" onClick={() => cargar()}>Actualizar</button></div></header>
                {cargando ? <p className="admin-gestion-vacio">Cargando registros…</p> : registros.length === 0 ? <p className="admin-gestion-vacio">No hay registros que coincidan con estos filtros.</p> :
                    <div className="admin-gestion-tabla">
                        <div className="admin-gestion-fila encabezado"><span>Nombre</span><span>{tipo === "talleres" ? "Responsable" : "Correo"}</span><span>{tipo === "talleres" ? "Categorías" : tipo === "mecanicos" ? "Taller asociado" : "Rol"}</span><span>Estado</span><span>Registro</span><span>Acciones</span></div>
                        {registros.map((item) => {
                            const propio = item.id === idPropio;
                            const correoResponsable = item.propietario_correo;
                            const contacto = tipo === "talleres" ? `${item.propietario_nombre || "—"}${correoResponsable ? ` · ${correoResponsable}` : ""}` : item.correo;
                            const relacion = tipo === "talleres" ? (item.categorias || []).map((c) => c.nombre).join(", ") || "Sin categorías" : tipo === "mecanicos" ? item.talleres?.map((t) => t.nombre).join(", ") || "Sin afiliación" : item.rol;
                            return <article className="admin-gestion-fila" key={item.id}>
                                <div data-label="Nombre"><strong>{item.nombre}</strong>{tipo === "talleres" && <small>Cuenta propietaria: {item.propietario_activo ? "activa" : "inactiva"}</small>}</div>
                                <div data-label={tipo === "talleres" ? "Responsable" : "Correo"}>{contacto}</div>
                                <div data-label={tipo === "talleres" ? "Categorías" : tipo === "mecanicos" ? "Taller asociado" : "Rol"}>{relacion}</div>
                                <div data-label="Estado"><span className={`admin-gestion-badge ${item.activo ? "activo" : "inactivo"}`}>{item.activo ? "Activo" : "Inactivo"}</span></div>
                                <div data-label="Registro">{fecha(item.created_at)}</div>
                                <div data-label="Acciones" className="admin-gestion-acciones">
                                    <button type="button" className="secundario" onClick={() => consultarDetalle(item)}>Detalles</button>
                                    {tipo !== "mecanicos" && <button type="button" className="secundario" onClick={() => abrirEdicion(item)}>Editar</button>}
                                    {tipo === "mecanicos" && <button type="button" className="secundario" onClick={() => abrirEdicion(item)}>Editar cuenta</button>}
                                    {(tipo === "usuarios" || tipo === "mecanicos") && item.rol !== "administrador" && <button type="button" className="secundario" disabled={restableciendo === item.id} onClick={() => restablecerPassword(item)}>{restableciendo === item.id ? "Generando…" : "Restablecer contraseña"}</button>}
                                    <button type="button" className={item.activo ? "peligro" : "activar"} disabled={propio} title={propio ? "No puedes cambiar el estado de tu propia cuenta" : undefined} onClick={() => cambiarEstado(item)}>{item.activo ? "Desactivar" : "Activar"}</button>
                                </div>
                            </article>;
                        })}
                    </div>}
            </section>
        </main>

        {(detalle || edicion || creando || passwordTemporal) && <div className="admin-gestion-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) cerrarModal(); }}>
            <section className="admin-gestion-modal" role="dialog" aria-modal="true" aria-labelledby="admin-modal-titulo">
                <button type="button" className="admin-gestion-cerrar" aria-label="Cerrar" onClick={cerrarModal}>×</button>
                {creando && <><p>Alta administrativa</p><h2 id="admin-modal-titulo">Registrar usuario</h2>
                    <form className="admin-gestion-form" onSubmit={crearUsuario}>
                        {error && <p className="admin-gestion-alerta error" role="alert">{error}</p>}
                        <label>Tipo de usuario<select value={nuevo.rol} onChange={(event) => setNuevo((v) => ({ ...v, rol: event.target.value }))}><option value="cliente">Cliente</option><option value="taller">Propietario de taller</option><option value="mecanico">Mecánico</option></select></label>
                        <label>Nombre<input value={nuevo.nombre} maxLength={100} required onChange={(event) => setNuevo((v) => ({ ...v, nombre: event.target.value }))} /></label>
                        <label>Correo<input type="email" value={nuevo.correo} maxLength={100} required onChange={(event) => setNuevo((v) => ({ ...v, correo: event.target.value }))} /></label>
                        <label>Teléfono de la cuenta<input value={nuevo.telefono} maxLength={20} onChange={(event) => setNuevo((v) => ({ ...v, telefono: event.target.value }))} /></label>
                        <label>Contraseña inicial<input type="password" value={nuevo.password} minLength={12} maxLength={72} autoComplete="new-password" required onChange={(event) => setNuevo((v) => ({ ...v, password: event.target.value }))} /><small>Al menos 12 caracteres y máximo 72 bytes UTF-8.</small></label>
                        {nuevo.rol === "taller" && <>
                            <label>Nombre del taller<input value={nuevo.taller_nombre} maxLength={150} required onChange={(event) => setNuevo((v) => ({ ...v, taller_nombre: event.target.value }))} /></label>
                            <label>Descripción<textarea value={nuevo.taller_descripcion} maxLength={10000} rows={3} onChange={(event) => setNuevo((v) => ({ ...v, taller_descripcion: event.target.value }))} /></label>
                            <label>Dirección<textarea value={nuevo.taller_direccion} maxLength={5000} rows={2} onChange={(event) => setNuevo((v) => ({ ...v, taller_direccion: event.target.value }))} /></label>
                            <label>Teléfono del taller<input value={nuevo.taller_telefono} maxLength={20} onChange={(event) => setNuevo((v) => ({ ...v, taller_telefono: event.target.value }))} /></label>
                            <fieldset><legend>Categorías</legend>{categorias.length === 0 ? <small>No hay categorías activas disponibles.</small> : categorias.map((categoria) => <label className="admin-gestion-check" key={categoria.id}><input type="checkbox" checked={nuevo.categoria_ids.includes(Number(categoria.id))} onChange={() => setNuevo((v) => ({ ...v, categoria_ids: v.categoria_ids.includes(Number(categoria.id)) ? v.categoria_ids.filter((id) => id !== Number(categoria.id)) : [...v.categoria_ids, Number(categoria.id)] }))} />{categoria.nombre}</label>)}</fieldset>
                        </>}
                        {nuevo.rol === "mecanico" && <label>Taller asociado<select value={nuevo.taller_id} required onChange={(event) => setNuevo((v) => ({ ...v, taller_id: event.target.value }))}><option value="">Selecciona un taller</option>{talleresDisponibles.map((taller) => <option key={taller.id} value={taller.id}>{taller.nombre}</option>)}</select>{talleresDisponibles.length === 0 && <small>No hay talleres activos disponibles.</small>}</label>}
                        <div className="admin-gestion-modal-acciones"><button type="button" className="secundario" onClick={cerrarModal}>Cancelar</button><button type="submit" disabled={guardando}>{guardando ? "Creando…" : "Crear cuenta"}</button></div>
                    </form>
                </>}
                {passwordTemporal && <><p>Restablecimiento completado</p><h2 id="admin-modal-titulo">Contraseña temporal para {passwordTemporal.nombre}</h2><div className="admin-gestion-password-temporal"><p>Compártela con el usuario por un canal seguro. Se muestra una sola vez; al iniciar sesión deberá crear una contraseña nueva.</p><code>{passwordTemporal.password}</code>{errorCopia && <p className="admin-gestion-alerta error" role="alert">{errorCopia}</p>}<div className="admin-gestion-modal-acciones"><button type="button" className="secundario" onClick={copiarPasswordTemporal}>{copiada ? "Copiada" : "Copiar contraseña"}</button><button type="button" onClick={cerrarModal}>Cerrar</button></div></div></>}
                {detalle && <><p>Registro #{detalle.usuario?.id || detalle.id}</p><h2 id="admin-modal-titulo">{detalle.usuario?.nombre || detalle.nombre}</h2>
                    {detalle.usuario ? <dl className="admin-gestion-detalle"><div><dt>Correo</dt><dd>{detalle.usuario.correo}</dd></div><div><dt>Rol</dt><dd>{detalle.usuario.rol}</dd></div><div><dt>Estado de cuenta</dt><dd>{detalle.usuario.activo ? "Activa" : "Inactiva"}</dd></div><div><dt>Teléfono</dt><dd>{detalle.usuario.telefono || "No registrado"}</dd></div><div><dt>Fecha de registro</dt><dd>{fecha(detalle.usuario.created_at)}</dd></div><div><dt>Talleres propietarios</dt><dd>{detalle.talleres?.map((t) => `${t.nombre} (${t.activo ? "activo" : "inactivo"})`).join(", ") || "Ninguno"}</dd></div><div><dt>Afiliaciones</dt><dd>{detalle.afiliaciones?.map((t) => `${t.nombre} (${t.activo ? "activo" : "inactivo"})`).join(", ") || "Ninguna"}</dd></div></dl>
                        : <dl className="admin-gestion-detalle"><div><dt>Propietario</dt><dd>{detalle.propietario_nombre} · {detalle.propietario_correo}</dd></div><div><dt>Cuenta del propietario</dt><dd>{detalle.propietario_activo ? "Activa" : "Inactiva"}</dd></div><div><dt>Estado del taller</dt><dd>{detalle.activo ? "Activo" : "Inactivo"}</dd></div><div><dt>Descripción</dt><dd>{detalle.descripcion || "Sin descripción"}</dd></div><div><dt>Dirección</dt><dd>{detalle.direccion || "Sin dirección"}</dd></div><div><dt>Teléfono</dt><dd>{detalle.telefono || "Sin teléfono"}</dd></div><div><dt>Categorías</dt><dd>{detalle.categorias?.map((c) => c.nombre).join(", ") || "Ninguna"}</dd></div><div><dt>Mecánicos</dt><dd>{detalle.mecanicos?.map((m) => `${m.nombre} (${m.activo ? "activo" : "inactivo"})`).join(", ") || "Ninguno"}</dd></div></dl>}
                </>}
                {edicion && <><p>Edición administrativa</p><h2 id="admin-modal-titulo">{tipo === "talleres" ? "Editar taller" : "Editar cuenta"}</h2>
                    <form className="admin-gestion-form" onSubmit={guardar}>
                        <label>Nombre<input value={edicion.nombre || ""} maxLength={tipo === "talleres" ? 150 : 100} required onChange={(e) => setEdicion((v) => ({ ...v, nombre: e.target.value }))} /></label>
                        {tipo !== "talleres" && <><label>Correo<input type="email" value={edicion.correo || ""} maxLength={100} required onChange={(e) => setEdicion((v) => ({ ...v, correo: e.target.value }))} /></label><label>Teléfono<input value={edicion.telefono || ""} maxLength={20} onChange={(e) => setEdicion((v) => ({ ...v, telefono: e.target.value }))} /></label><label>Rol<select value={tipo === "mecanicos" ? "mecanico" : edicion.rol} disabled={edicion.id === idPropio || edicion.rol === "administrador" || tipo === "mecanicos"} onChange={(e) => setEdicion((v) => ({ ...v, rol: e.target.value }))}>{roles.map((rol) => <option key={rol} value={rol}>{rol}</option>)}{edicion.rol === "administrador" && <option value="administrador">administrador</option>}</select>{edicion.id === idPropio && <small>Tu propio rol está bloqueado para evitar perder acceso.</small>}</label></>}
                        {tipo === "talleres" && <><label>Descripción<textarea rows={4} maxLength={10000} value={edicion.descripcion || ""} onChange={(e) => setEdicion((v) => ({ ...v, descripcion: e.target.value }))} /></label><label>Dirección<textarea rows={3} maxLength={5000} value={edicion.direccion || ""} onChange={(e) => setEdicion((v) => ({ ...v, direccion: e.target.value }))} /></label><label>Teléfono<input maxLength={20} value={edicion.telefono || ""} onChange={(e) => setEdicion((v) => ({ ...v, telefono: e.target.value }))} /></label><fieldset><legend>Categorías</legend>{categorias.map((categoria) => <label className="admin-gestion-check" key={categoria.id}><input type="checkbox" checked={edicion.categoria_ids.includes(Number(categoria.id))} onChange={() => setEdicion((v) => ({ ...v, categoria_ids: v.categoria_ids.includes(Number(categoria.id)) ? v.categoria_ids.filter((id) => id !== Number(categoria.id)) : [...v.categoria_ids, Number(categoria.id)] }))} />{categoria.nombre}{categoria.activo ? "" : " (inactiva)"}</label>)}</fieldset></>}
                        <div className="admin-gestion-modal-acciones"><button type="button" className="secundario" onClick={() => setEdicion(null)}>Cancelar</button><button type="submit" disabled={guardando}>{guardando ? "Guardando…" : "Guardar cambios"}</button></div>
                    </form>
                </>}
            </section>
        </div>}
    </>;
}
