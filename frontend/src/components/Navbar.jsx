import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { Bell, CalendarCheck, CarFront, CircleUserRound, House, LayoutDashboard, LogOut, MessagesSquare, Store, Tags, UserRound, UsersRound, Wrench, Clock3, Clapperboard } from "lucide-react";
import useAuth from "../hooks/useAuth";
import api from "../services/api";
import "../styles/Navbar.css";

function Navbar() {
    const navigate = useNavigate();
    const location = useLocation();
    const { logout, rol } = useAuth();
    const [noLeidas, setNoLeidas] = useState(0);
    const enlaces = {
        cliente: [
            ["/cliente", "Inicio", House],
            ["/cliente/vehiculos", "Vehículos", CarFront],
            ["/cliente/citas", "Mis citas", CalendarCheck],
            ["/cliente/perfil", "Perfil", CircleUserRound],
            ["/cliente/notificaciones", "Notificaciones", Bell],
            ["/foro", "Foro", MessagesSquare],
        ],
        taller: [
            ["/taller", "Inicio", LayoutDashboard],
            ["/taller/citas", "Citas", CalendarCheck],
            ["/taller/tutoriales", "Tutoriales", Clapperboard],
            ["/taller/mecanicos", "Mecánicos", UsersRound],
            ["/taller/horarios", "Horarios", Clock3],
            ["/taller/perfil", "Perfil", Store],
            ["/taller/notificaciones", "Notificaciones", Bell],
            ["/foro", "Foro", MessagesSquare],
        ],
        mecanico: [["/mecanico", "Mis citas", Wrench], ["/mecanico/tutoriales", "Tutoriales", Clapperboard], ["/mecanico/notificaciones", "Notificaciones", Bell], ["/foro", "Foro", MessagesSquare]],
        administrador: [
            ["/admin", "Inicio", LayoutDashboard],
            ["/admin/categorias", "Categorías", Tags],
            ["/admin/tutoriales", "Tutoriales", Clapperboard],
            ["/admin/usuarios", "Usuarios", UserRound],
            ["/admin/talleres", "Talleres", Store],
            ["/admin/mecanicos", "Mecánicos", UsersRound],
            ["/foro", "Foro", MessagesSquare],
        ],
    }[rol] || [];

    useEffect(() => {
        let activo = true;
        const cargar = async () => {
            try {
                const { data } = await api.get("/notificaciones/no-leidas");
                if (activo) setNoLeidas(Number(data.no_leidas) || 0);
            } catch {
                if (activo) setNoLeidas(0);
            }
        };
        const actualizar = () => cargar();
        cargar();
        window.addEventListener("focus", actualizar);
        window.addEventListener("fixgo:notificaciones-actualizadas", actualizar);
        return () => {
            activo = false;
            window.removeEventListener("focus", actualizar);
            window.removeEventListener("fixgo:notificaciones-actualizadas", actualizar);
        };
    }, [rol, location.pathname]);

    const cerrarSesion = () => {
        logout();
        navigate("/", { replace: true });
    };

    return <header className="app-navbar">
        <div className="app-navbar-inner">
            <NavLink className="app-brand" to={enlaces[0]?.[0] || "/"}>
                <span className="app-brand-mark" aria-hidden="true"><img src="/fixgo-192.png" alt="" /></span>
                <span>Fix<strong>Go</strong></span>
            </NavLink>
            <nav className="app-nav-links" aria-label="Navegación principal">
                {enlaces.map(([ruta, etiqueta, Icono]) => (
                    <NavLink key={ruta} to={ruta} end={ruta === enlaces[0]?.[0]} className={({ isActive }) => isActive ? "activo" : ""}>
                        <span className="app-nav-icono" aria-hidden="true"><Icono size={19} strokeWidth={1.9} /></span><span className="app-nav-etiqueta">{etiqueta}</span>
                        {etiqueta === "Notificaciones" && noLeidas > 0 && <span className="app-notificaciones-contador" aria-label={`${noLeidas} sin leer`}>{noLeidas > 99 ? "99+" : noLeidas}</span>}
                    </NavLink>
                ))}
            </nav>
            <button type="button" className="logout-btn" onClick={cerrarSesion}>
                <LogOut size={17} strokeWidth={1.9} aria-hidden="true" /><span>Salir</span>
            </button>
        </div>
    </header>;
}

export default Navbar;
