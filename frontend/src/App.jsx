import {
  BrowserRouter,
  Routes,
  Route
} from "react-router-dom";
import ProtectedRoute from "./components/ProtectedRoute";
import PwaExperience from "./components/PwaExperience";

import Login from "./pages/Login";
import Register from "./pages/Register";
import CambioPasswordObligatorio from "./pages/CambioPasswordObligatorio";

import AdminDashboard from "./pages/AdminDashboard";
import AdminTutorialFinanzas from "./pages/AdminTutorialFinanzas";
import AdminCategorias from "./pages/AdminCategorias";
import AdminGestion from "./pages/AdminGestion";
import ClienteDashboard from "./pages/ClienteDashboard";
import MecanicoDashboard from "./pages/MecanicoDashboard";
import TallerDashboard from "./pages/TallerDashboard";
import HorariosTaller from "./pages/HorariosTaller";
import RegistrarTaller from "./pages/RegistrarTaller";
import MecanicosTaller from "./pages/MecanicosTaller";
import HorariosMecanico from "./pages/HorariosMecanico";
import CitasTaller from "./pages/CitasTaller";
import PerfilTaller from "./pages/PerfilTaller";
import MisVehiculos from "./pages/MisVehiculos";
import HistorialVehiculo from "./pages/HistorialVehiculo";
import NuevoVehiculo from "./pages/NuevoVehiculo";
import PerfilCliente from "./pages/PerfilCliente";
import Citas from "./pages/Citas";
import DetalleCita from "./pages/DetalleCita";
import AgendarCita from "./pages/AgendarCita";
import Notificaciones from "./pages/Notificaciones";
import Foro from "./pages/Foro";
import ForoPublicacion from "./pages/ForoPublicacion";
import Tutoriales from "./pages/Tutoriales";
import CondicionesTutoriales from "./pages/CondicionesTutoriales";
import "./styles/ModernPanels.css";

function App() {
  return (
    <BrowserRouter>
      <PwaExperience />

      <Routes>

        <Route
          path="/"
          element={<Login />}
        />

        <Route path="/condiciones-tutoriales" element={<CondicionesTutoriales />} />

        <Route
          path="/register"
          element={<Register />}
        />

        <Route element={<ProtectedRoute rolesPermitidos={["administrador", "taller", "mecanico", "cliente"]} />}>
          <Route path="/cambiar-password" element={<CambioPasswordObligatorio />} />
          <Route path="/foro" element={<Foro />} />
          <Route path="/foro/publicaciones/:id" element={<ForoPublicacion />} />
        </Route>

        <Route element={<ProtectedRoute rolesPermitidos={["administrador"]} />}>
          <Route path="/admin" element={<AdminDashboard />} />
          <Route path="/admin/categorias" element={<AdminCategorias />} />
          <Route path="/admin/tutoriales" element={<AdminTutorialFinanzas />} />
          <Route path="/admin/usuarios" element={<AdminGestion tipo="usuarios" />} />
          <Route path="/admin/talleres" element={<AdminGestion tipo="talleres" />} />
          <Route path="/admin/mecanicos" element={<AdminGestion tipo="mecanicos" />} />
        </Route>

        <Route element={<ProtectedRoute rolesPermitidos={["taller"]} />}>
          <Route path="/taller" element={<TallerDashboard />} />
          <Route path="/taller/perfil" element={<PerfilTaller />} />
          <Route path="/taller/horarios" element={<HorariosTaller />} />
          <Route path="/taller/nuevo" element={<RegistrarTaller />} />
          <Route path="/taller/mecanicos" element={<MecanicosTaller />} />
          <Route path="/taller/citas" element={<CitasTaller />} />
          <Route path="/taller/tutoriales" element={<Tutoriales />} />
          <Route path="/taller/notificaciones" element={<Notificaciones />} />
          <Route
            path="/taller/:tallerId/mecanicos/:mecanicoId/horarios"
            element={<HorariosMecanico />}
          />
        </Route>

        <Route element={<ProtectedRoute rolesPermitidos={["mecanico"]} />}>
          <Route path="/mecanico" element={<MecanicoDashboard />} />
          <Route path="/mecanico/notificaciones" element={<Notificaciones />} />
          <Route path="/mecanico/tutoriales" element={<Tutoriales />} />
        </Route>

        <Route element={<ProtectedRoute rolesPermitidos={["cliente"]} />}>
          <Route path="/cliente" element={<ClienteDashboard />} />
          <Route path="/cliente/taller/:id" element={<PerfilTaller />} />
          <Route path="/cliente/taller/:id/agendar" element={<AgendarCita />} />
          <Route path="/cliente/vehiculos" element={<MisVehiculos />} />
          <Route path="/cliente/vehiculos/nuevo" element={<NuevoVehiculo />} />
          <Route path="/cliente/vehiculos/:id/editar" element={<NuevoVehiculo />} />
          <Route path="/cliente/vehiculos/:id/historial" element={<HistorialVehiculo />} />
          <Route path="/cliente/citas" element={<Citas />} />
          <Route path="/cliente/citas/:id" element={<DetalleCita />} />
          <Route path="/cliente/notificaciones" element={<Notificaciones />} />
          <Route path="/cliente/perfil" element={<PerfilCliente />} />
        </Route>

      </Routes>

    </BrowserRouter>
  );
}

export default App;
