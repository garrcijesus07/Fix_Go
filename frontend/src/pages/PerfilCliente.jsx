import { useEffect, useRef, useState } from "react";
import useAuth from "../hooks/useAuth";
import Navbar from "../components/Navbar";
import api from "../services/api";
import "../styles/PerfilCliente.css";

function PerfilCliente() {
    const { login: actualizarSesion } = useAuth();
    const [usuario, setUsuario] = useState(null);
    const [formulario, setFormulario] = useState({ nombre: "", telefono: "" });
    const [passwords, setPasswords] = useState({ actual: "", nueva: "", confirmacion: "" });
    const [editando, setEditando] = useState(false);
    const [cargando, setCargando] = useState(true);
    const [guardando, setGuardando] = useState(false);
    const [cambiandoPassword, setCambiandoPassword] = useState(false);
    const [mensajePerfil, setMensajePerfil] = useState("");
    const [errorPerfil, setErrorPerfil] = useState("");
    const [mensajePassword, setMensajePassword] = useState("");
    const [errorPassword, setErrorPassword] = useState("");
    const [fotoUrl, setFotoUrl] = useState(null);
    const [fotoSeleccionada, setFotoSeleccionada] = useState(null);
    const [fotoPreview, setFotoPreview] = useState(null);
    const [fotoVersion, setFotoVersion] = useState(() => Date.now());
    const [subiendoFoto, setSubiendoFoto] = useState(false);
    const [mensajeFoto, setMensajeFoto] = useState("");
    const [errorFoto, setErrorFoto] = useState("");
    const inputFoto = useRef(null);

    useEffect(() => {
        const cargarPerfil = async () => {
            try {
                const { data } = await api.get("/auth/perfil");
                setUsuario(data.usuario);
                setFormulario({ nombre: data.usuario.nombre, telefono: data.usuario.telefono || "" });
            } catch (error) {
                if (error.response?.status !== 401) {
                    setErrorPerfil(error.response?.data?.mensaje || "No fue posible cargar tu perfil.");
                }
            } finally {
                setCargando(false);
            }
        };
        cargarPerfil();
    }, []);

    useEffect(() => {
        if (!usuario?.foto_perfil) return undefined;
        let vigente = true;
        let urlTemporal;
        const abortar = new AbortController();
        const cargarFoto = async () => {
            try {
                const { data } = await api.get(`${usuario.foto_perfil}?v=${fotoVersion}`, {
                    responseType: "blob",
                    signal: abortar.signal
                });
                if (vigente) {
                    urlTemporal = URL.createObjectURL(data);
                    setFotoUrl(urlTemporal);
                }
            } catch (error) {
                if (vigente && error.response?.status !== 401) setErrorFoto("No fue posible cargar tu foto de perfil.");
            }
        };
        cargarFoto();
        return () => {
            vigente = false;
            abortar.abort();
            if (urlTemporal) URL.revokeObjectURL(urlTemporal);
        };
    }, [usuario?.foto_perfil, fotoVersion]);

    useEffect(() => () => {
        if (fotoPreview) URL.revokeObjectURL(fotoPreview);
    }, [fotoPreview]);

    const seleccionarFoto = (event) => {
        const archivo = event.target.files?.[0];
        setMensajeFoto("");
        setErrorFoto("");
        if (!archivo) return;
        if (!["image/jpeg", "image/png", "image/webp"].includes(archivo.type)) {
            setErrorFoto("Selecciona una imagen JPEG, PNG o WebP.");
            event.target.value = "";
            return;
        }
        if (!archivo.size || archivo.size > 5 * 1024 * 1024) {
            setErrorFoto("La imagen debe pesar como máximo 5 MiB.");
            event.target.value = "";
            return;
        }
        setFotoSeleccionada(archivo);
        setFotoPreview(URL.createObjectURL(archivo));
    };

    const cancelarFoto = () => {
        setFotoSeleccionada(null);
        setFotoPreview(null);
        setErrorFoto("");
        if (inputFoto.current) inputFoto.current.value = "";
    };

    const guardarFoto = async () => {
        if (!fotoSeleccionada) return;
        setSubiendoFoto(true);
        setMensajeFoto("");
        setErrorFoto("");
        try {
            const formData = new FormData();
            formData.append("foto", fotoSeleccionada);
            const { data } = await api.put("/auth/perfil/foto", formData);
            setUsuario((actual) => ({ ...actual, foto_perfil: data.foto_perfil }));
            setFotoVersion(Date.now());
            cancelarFoto();
            setMensajeFoto(data.mensaje);
        } catch (error) {
            if (error.response?.status !== 401) setErrorFoto(error.response?.data?.mensaje || "No fue posible guardar la foto.");
        } finally {
            setSubiendoFoto(false);
        }
    };

    const eliminarFoto = async () => {
        if (!window.confirm("¿Deseas eliminar tu foto de perfil?")) return;
        setSubiendoFoto(true);
        setMensajeFoto("");
        setErrorFoto("");
        try {
            const { data } = await api.delete("/auth/perfil/foto");
            setUsuario((actual) => ({ ...actual, foto_perfil: null }));
            setFotoUrl(null);
            cancelarFoto();
            setMensajeFoto(data.mensaje);
        } catch (error) {
            if (error.response?.status !== 401) setErrorFoto(error.response?.data?.mensaje || "No fue posible eliminar la foto.");
        } finally {
            setSubiendoFoto(false);
        }
    };

    const comenzarEdicion = () => {
        setFormulario({ nombre: usuario.nombre, telefono: usuario.telefono || "" });
        setErrorPerfil("");
        setMensajePerfil("");
        setEditando(true);
    };

    const cancelarEdicion = () => {
        setFormulario({ nombre: usuario.nombre, telefono: usuario.telefono || "" });
        setErrorPerfil("");
        setEditando(false);
    };

    const guardarPerfil = async (event) => {
        event.preventDefault();
        setGuardando(true);
        setErrorPerfil("");
        setMensajePerfil("");
        try {
            const { data } = await api.put("/auth/perfil", formulario);
            setUsuario(data.usuario);
            setFormulario({ nombre: data.usuario.nombre, telefono: data.usuario.telefono || "" });
            setEditando(false);
            setMensajePerfil(data.mensaje);
        } catch (error) {
            if (error.response?.status !== 401) {
                setErrorPerfil(error.response?.data?.mensaje || "No fue posible guardar los cambios.");
            }
        } finally {
            setGuardando(false);
        }
    };

    const cambiarPassword = async (event) => {
        event.preventDefault();
        setErrorPassword("");
        setMensajePassword("");
        if (passwords.nueva !== passwords.confirmacion) {
            setErrorPassword("La confirmación no coincide con la nueva contraseña.");
            return;
        }
        if (Array.from(passwords.nueva).length < 12 || new TextEncoder().encode(passwords.nueva).length > 72) {
            setErrorPassword("La nueva contraseña debe tener al menos 12 caracteres y no superar 72 bytes UTF-8.");
            return;
        }

        setCambiandoPassword(true);
        try {
            const { data } = await api.patch("/auth/password", {
                password_actual: passwords.actual,
                password_nueva: passwords.nueva
            });
            actualizarSesion(data.token, data.rol);
            setPasswords({ actual: "", nueva: "", confirmacion: "" });
            setMensajePassword(data.mensaje);
        } catch (error) {
            if (error.response?.status !== 401) {
                setErrorPassword(error.response?.data?.mensaje || "No fue posible cambiar la contraseña.");
            } else if (localStorage.getItem("token")) {
                setErrorPassword(error.response?.data?.mensaje || "Contraseña actual incorrecta.");
            }
        } finally {
            setCambiandoPassword(false);
        }
    };

    return <><Navbar /><main className="perfil-cliente-container">
        <header className="perfil-cliente-encabezado">
            <span>Cuenta de cliente</span><h1>Mi perfil</h1>
            <p>Consulta tus datos, actualiza tu información de contacto y protege tu cuenta.</p>
            {usuario && <div className="perfil-cliente-presentacion">
                <div className="perfil-cliente-avatar">
                    {fotoPreview || fotoUrl ? <img src={fotoPreview || fotoUrl} alt="Foto de perfil" /> : <span aria-label="Avatar sin foto">{usuario.nombre.trim().charAt(0).toUpperCase() || "?"}</span>}
                </div>
                <div className="perfil-cliente-foto-controles">
                    <strong>{usuario.nombre}</strong>
                    <label className="perfil-cliente-foto-selector" htmlFor="foto-perfil">Cambiar foto</label>
                    <input ref={inputFoto} id="foto-perfil" type="file" accept="image/jpeg,image/png,image/webp" onChange={seleccionarFoto} disabled={subiendoFoto} />
                    {fotoSeleccionada && <><small>{fotoSeleccionada.name}</small><div className="perfil-cliente-acciones">
                        <button type="button" onClick={guardarFoto} disabled={subiendoFoto}>{subiendoFoto ? "Guardando..." : "Guardar foto"}</button>
                        <button type="button" className="secundario" onClick={cancelarFoto} disabled={subiendoFoto}>Cancelar</button>
                    </div></>}
                    {usuario.foto_perfil && !fotoSeleccionada && <button type="button" className="perfil-cliente-eliminar-foto" onClick={eliminarFoto} disabled={subiendoFoto}>Eliminar foto</button>}
                    {mensajeFoto && <p className="perfil-cliente-exito" role="status">{mensajeFoto}</p>}
                    {errorFoto && <p className="perfil-cliente-error" role="alert">{errorFoto}</p>}
                </div>
            </div>}
        </header>
        {cargando && <p className="perfil-cliente-estado">Cargando perfil...</p>}
        {!cargando && errorPerfil && !usuario && <p className="perfil-cliente-error" role="alert">{errorPerfil}</p>}
        {usuario && <div className="perfil-cliente-grid">
            <section className="perfil-cliente-card">
                <div className="perfil-cliente-card-titulo">
                    <div><span>Datos personales</span><h2>Información de cuenta</h2></div>
                    {!editando && <button type="button" onClick={comenzarEdicion}>Editar perfil</button>}
                </div>
                {editando ? <form onSubmit={guardarPerfil} className="perfil-cliente-form">
                    <label htmlFor="perfil-nombre">Nombre</label>
                    <input id="perfil-nombre" value={formulario.nombre} maxLength={100} required onChange={(event) => setFormulario((actual) => ({ ...actual, nombre: event.target.value }))} />
                    <label htmlFor="perfil-correo">Correo</label>
                    <input id="perfil-correo" value={usuario.correo} readOnly aria-readonly="true" />
                    <label htmlFor="perfil-telefono">Teléfono</label>
                    <input id="perfil-telefono" value={formulario.telefono} maxLength={20} onChange={(event) => setFormulario((actual) => ({ ...actual, telefono: event.target.value }))} />
                    <div className="perfil-cliente-acciones">
                        <button type="submit" disabled={guardando}>{guardando ? "Guardando..." : "Guardar cambios"}</button>
                        <button type="button" className="secundario" onClick={cancelarEdicion} disabled={guardando}>Cancelar</button>
                    </div>
                </form> : <dl className="perfil-cliente-datos">
                    <div><dt>Nombre</dt><dd>{usuario.nombre}</dd></div>
                    <div><dt>Correo</dt><dd>{usuario.correo}</dd></div>
                    <div><dt>Teléfono</dt><dd>{usuario.telefono || "No registrado"}</dd></div>
                </dl>}
                {mensajePerfil && <p className="perfil-cliente-exito" role="status">{mensajePerfil}</p>}
                {errorPerfil && usuario && <p className="perfil-cliente-error" role="alert">{errorPerfil}</p>}
            </section>
            <section className="perfil-cliente-card">
                <div className="perfil-cliente-card-titulo"><div><span>Seguridad</span><h2>Cambiar contraseña</h2></div></div>
                <form onSubmit={cambiarPassword} className="perfil-cliente-form">
                    <label htmlFor="password-actual">Contraseña actual</label>
                    <input id="password-actual" type="password" autoComplete="current-password" required value={passwords.actual} onChange={(event) => setPasswords((actual) => ({ ...actual, actual: event.target.value }))} />
                    <label htmlFor="password-nueva">Nueva contraseña</label>
                    <input id="password-nueva" type="password" autoComplete="new-password" minLength={12} maxLength={72} required value={passwords.nueva} onChange={(event) => setPasswords((actual) => ({ ...actual, nueva: event.target.value }))} />
                    <label htmlFor="password-confirmacion">Confirmar nueva contraseña</label>
                    <input id="password-confirmacion" type="password" autoComplete="new-password" minLength={12} maxLength={72} required value={passwords.confirmacion} onChange={(event) => setPasswords((actual) => ({ ...actual, confirmacion: event.target.value }))} />
                    <button type="submit" disabled={cambiandoPassword}>{cambiandoPassword ? "Actualizando..." : "Cambiar contraseña"}</button>
                </form>
                {mensajePassword && <p className="perfil-cliente-exito" role="status">{mensajePassword}</p>}
                {errorPassword && <p className="perfil-cliente-error" role="alert">{errorPassword}</p>}
            </section>
        </div>}
    </main></>;
}

export default PerfilCliente;
