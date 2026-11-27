import { useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api";
import useAuth from "../hooks/useAuth";
import "../styles/Login.css";

const rutasPorRol = {
    administrador: "/admin",
    taller: "/taller",
    mecanico: "/mecanico",
    cliente: "/cliente"
};

export default function CambioPasswordObligatorio() {
    const navigate = useNavigate();
    const { login } = useAuth();
    const [actual, setActual] = useState("");
    const [nueva, setNueva] = useState("");
    const [confirmacion, setConfirmacion] = useState("");
    const [error, setError] = useState("");
    const [guardando, setGuardando] = useState(false);

    const guardar = async (event) => {
        event.preventDefault();
        setError("");
        if (nueva !== confirmacion) {
            setError("La confirmación no coincide con la nueva contraseña.");
            return;
        }
        if (Array.from(nueva).length < 12 || new TextEncoder().encode(nueva).length > 72) {
            setError("La nueva contraseña debe tener al menos 12 caracteres y no superar 72 bytes UTF-8.");
            return;
        }

        setGuardando(true);
        try {
            const { data } = await api.patch("/auth/password", {
                password_actual: actual,
                password_nueva: nueva
            });
            login(data.token, data.rol);
            navigate(rutasPorRol[data.rol] || "/", { replace: true });
        } catch (requestError) {
            setError(requestError.response?.data?.mensaje || "No fue posible cambiar la contraseña.");
        } finally {
            setGuardando(false);
        }
    };

    return <main className="login-container">
        <section className="login-card">
            <div className="logo-section"><h1>Fix-Go</h1><p>Seguridad de la cuenta</p></div>
            <h2>Crea una nueva contraseña</h2>
            <p>Por seguridad, debes reemplazar la contraseña temporal antes de continuar.</p>
            {error && <p role="alert">{error}</p>}
            <form onSubmit={guardar}>
                <label htmlFor="password-temporal">Contraseña temporal</label>
                <input id="password-temporal" type="password" autoComplete="current-password" value={actual} onChange={(event) => setActual(event.target.value)} required />
                <label htmlFor="password-nueva-obligatoria">Nueva contraseña</label>
                <input id="password-nueva-obligatoria" type="password" autoComplete="new-password" value={nueva} onChange={(event) => setNueva(event.target.value)} minLength={12} required />
                <label htmlFor="password-confirmacion-obligatoria">Confirmar nueva contraseña</label>
                <input id="password-confirmacion-obligatoria" type="password" autoComplete="new-password" value={confirmacion} onChange={(event) => setConfirmacion(event.target.value)} minLength={12} required />
                <small>Usa al menos 12 caracteres y un máximo de 72 bytes UTF-8.</small>
                <button type="submit" disabled={guardando}>{guardando ? "Guardando…" : "Guardar contraseña"}</button>
            </form>
        </section>
    </main>;
}
