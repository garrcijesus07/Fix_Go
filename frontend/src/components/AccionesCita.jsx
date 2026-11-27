import { useState } from "react";
import api from "../services/api";

const fechaLocal = () => {
  const hoy = new Date();
  return `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-${String(hoy.getDate()).padStart(2, "0")}`;
};

export default function AccionesCita({ cita, tallerId, onActualizada, clase = "" }) {
  const [abierto, setAbierto] = useState(false);
  const [fecha, setFecha] = useState("");
  const [slots, setSlots] = useState([]);
  const [slot, setSlot] = useState("");
  const [cargandoSlots, setCargandoSlots] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const id = cita.id ?? cita.cita_id;
  const esActiva = ["pendiente", "aceptada"].includes(cita.estado);
  if (!esActiva || cita.tiene_avances) return null;

  const cambiarFecha = async (event) => {
    const nuevaFecha = event.target.value;
    setFecha(nuevaFecha);
    setSlot("");
    setSlots([]);
    setError("");
    if (!nuevaFecha) return;
    setCargandoSlots(true);
    try {
      const { data } = await api.get("/citas/disponibilidad", {
        params: { taller_id: tallerId ?? cita.taller_id, fecha: nuevaFecha,
          tipo_cita: cita.tipo_cita, cita_id: id },
      });
      setSlots(Array.isArray(data.slots) ? data.slots : []);
    } catch (requestError) {
      setError(requestError.response?.data?.mensaje || "No fue posible consultar los horarios disponibles.");
    } finally {
      setCargandoSlots(false);
    }
  };

  const reprogramar = async (event) => {
    event.preventDefault();
    if (!slot) return;
    setGuardando(true);
    setError("");
    setMensaje("");
    try {
      const { data } = await api.patch(`/citas/${id}/reprogramar`, { fecha: slot });
      setMensaje(data.mensaje || "Cita reprogramada correctamente.");
      setAbierto(false);
      setFecha("");
      setSlots([]);
      setSlot("");
      await onActualizada?.();
    } catch (requestError) {
      setError(requestError.response?.data?.mensaje || "No fue posible reprogramar la cita.");
    } finally {
      setGuardando(false);
    }
  };

  const cancelar = async () => {
    if (!window.confirm("¿Confirmas que deseas cancelar esta cita?")) return;
    setGuardando(true);
    setError("");
    setMensaje("");
    try {
      const { data } = await api.patch(`/citas/${id}/cancelar`);
      setMensaje(data.mensaje || "Cita cancelada correctamente.");
      await onActualizada?.();
    } catch (requestError) {
      setError(requestError.response?.data?.mensaje || "No fue posible cancelar la cita.");
    } finally {
      setGuardando(false);
    }
  };

  return <section className={`acciones-cita ${clase}`}>
    <div className="acciones-cita-botones">
      <button type="button" disabled={guardando} onClick={() => { setAbierto((actual) => !actual); setError(""); }}>
        {abierto ? "Cerrar reprogramación" : "Reprogramar"}
      </button>
      <button type="button" className="acciones-cita-cancelar" disabled={guardando} onClick={cancelar}>
        {guardando ? "Procesando..." : "Cancelar cita"}
      </button>
    </div>
    {abierto && <form className="acciones-cita-formulario" onSubmit={reprogramar}>
      <label> Nueva fecha
        <input type="date" min={fechaLocal()} value={fecha} onChange={cambiarFecha} required disabled={guardando} />
      </label>
      {fecha && <label>Horario disponible
        <select value={slot} onChange={(event) => setSlot(event.target.value)} required disabled={guardando || cargandoSlots}>
          <option value="">{cargandoSlots ? "Consultando horarios..." : slots.length ? "Selecciona un horario" : "Sin horarios disponibles"}</option>
          {slots.map((opcion) => <option key={opcion.inicio} value={opcion.inicio}>{new Date(opcion.inicio).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })}</option>)}
        </select>
      </label>}
      <button type="submit" disabled={guardando || cargandoSlots || !slot}>{guardando ? "Guardando..." : "Guardar nueva fecha"}</button>
    </form>}
    {error && <p className="acciones-cita-error" role="alert">{error}</p>}
    {mensaje && <p className="acciones-cita-mensaje" role="status">{mensaje}</p>}
  </section>;
}
