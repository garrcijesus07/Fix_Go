import { Link } from "react-router-dom";
import { ArrowUpRight, Tags, Store, UsersRound, UserRound, Clapperboard } from "lucide-react";
import Navbar from "../components/Navbar";
import "../styles/AdminDashboard.css";

export default function AdminDashboard() {
    return <>
        <Navbar />
        <main className="admin-dashboard">
            <header className="admin-dashboard-hero">
                <p>Administración</p>
                <h1>Panel de Administrador</h1>
                <span>Gestiona la configuración general de Fix_Go</span>
            </header>
            <section className="admin-dashboard-grid" aria-label="Módulos administrativos">
                <Link className="admin-module-card admin-module-card--active" to="/admin/categorias">
                    <span className="admin-module-icon" aria-hidden="true"><Tags size={23} strokeWidth={1.8} /></span>
                    <div><span className="admin-module-status">Disponible</span><h2>Categorías</h2><p>Administra el catálogo que utilizan talleres y clientes.</p></div>
                    <strong>Gestionar <ArrowUpRight size={16} aria-hidden="true" /></strong>
                </Link>
                <Link className="admin-module-card admin-module-card--active" to="/admin/talleres">
                    <span className="admin-module-icon" aria-hidden="true"><Store size={23} strokeWidth={1.8} /></span>
                    <div><span className="admin-module-status">Disponible</span><h2>Talleres</h2><p>Consulta establecimientos, propietarios, categorías y mecánicos afiliados.</p></div>
                    <strong>Gestionar <ArrowUpRight size={16} aria-hidden="true" /></strong>
                </Link>
                <Link className="admin-module-card admin-module-card--active" to="/admin/usuarios">
                    <span className="admin-module-icon" aria-hidden="true"><UserRound size={23} strokeWidth={1.8} /></span>
                    <div><span className="admin-module-status">Disponible</span><h2>Usuarios y clientes</h2><p>Busca cuentas, edita datos y administra sus estados y roles.</p></div>
                    <strong>Gestionar <ArrowUpRight size={16} aria-hidden="true" /></strong>
                </Link>
                <Link className="admin-module-card admin-module-card--active" to="/admin/mecanicos">
                    <span className="admin-module-icon" aria-hidden="true"><UsersRound size={23} strokeWidth={1.8} /></span>
                    <div><span className="admin-module-status">Disponible</span><h2>Mecánicos</h2><p>Consulta mecánicos del sistema y sus talleres asociados.</p></div>
                    <strong>Consultar <ArrowUpRight size={16} aria-hidden="true" /></strong>
                </Link>
                <Link className="admin-module-card admin-module-card--active" to="/admin/tutoriales">
                    <span className="admin-module-icon" aria-hidden="true"><Clapperboard size={23} strokeWidth={1.8} /></span>
                    <div><span className="admin-module-status">Disponible</span><h2>Tutoriales</h2><p>Concilia ventas, revisa órdenes y registra liquidaciones a creadores.</p></div>
                    <strong>Gestionar <ArrowUpRight size={16} aria-hidden="true" /></strong>
                </Link>
            </section>
        </main>
    </>;
}
