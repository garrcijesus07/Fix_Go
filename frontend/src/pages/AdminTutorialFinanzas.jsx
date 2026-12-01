import { useEffect, useState } from 'react';
import Navbar from '../components/Navbar';
import api from '../services/api';
import '../styles/Tutoriales.css';

const dinero = centavos => `$${((Number(centavos) || 0) / 100).toFixed(2)} MXN`;
const centavos = valor => {
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(String(valor))) return null;
  return Math.round(Number(valor) * 100);
};
const mensajeError = error => error.response?.data?.mensaje || 'No fue posible completar la operación.';

export default function AdminTutorialFinanzas() {
  const [resumen, setResumen] = useState({ creadores: [], sin_conciliar: [] });
  const [orden, setOrden] = useState('');
  const [reporte, setReporte] = useState({ orden_id: '', movimiento_id: '', reporte_id: '', bruto: '', tarifa: '', neto: '' });
  const [liquidacion, setLiquidacion] = useState({ creador_id: '', participacion: '', retencion: '0', referencia_transferencia: '', comprobante: '', comprobante_fiscal: '', fecha_transferencia: '' });
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const cargar = async () => {
    const { data } = await api.get('/admin/tutoriales/finanzas');
    setResumen(data);
  };
  useEffect(() => { cargar().catch(err => setError(mensajeError(err))); }, []);

  const ejecutar = async (ruta, datos, texto) => {
    setError(''); setAviso(''); setOcupado(true);
    try {
      await api.post(ruta, datos);
      setAviso(texto);
      await cargar();
    } catch (err) { setError(mensajeError(err)); }
    finally { setOcupado(false); }
  };
  const revisar = event => { event.preventDefault(); ejecutar('/admin/tutoriales/revisar-orden', { orden_id: orden.trim() }, 'Estado de la orden actualizado.'); };
  const conciliar = event => {
    event.preventDefault();
    const bruto = centavos(reporte.bruto); const tarifa = centavos(reporte.tarifa); const neto = centavos(reporte.neto);
    if (bruto == null || tarifa == null || neto == null || bruto - tarifa !== neto) { setError('El neto debe coincidir con el bruto menos la tarifa real del reporte.'); return; }
    ejecutar('/admin/tutoriales/conciliar', { orden_id: reporte.orden_id.trim(), movimiento_id: reporte.movimiento_id.trim(), reporte_id: reporte.reporte_id.trim(),
      bruto_centavos: bruto, tarifa_centavos: tarifa, neto_centavos: neto }, 'Venta conciliada y reparto 55/45 registrado.');
  };
  const liquidar = event => {
    event.preventDefault();
    const participacion = centavos(liquidacion.participacion);
    const retencion = centavos(liquidacion.retencion);
    if (!participacion || retencion == null || retencion >= participacion) { setError('La retención debe ser menor que la participación del creador.'); return; }
    if (retencion > 0 && !liquidacion.comprobante_fiscal.trim()) { setError('Indica el comprobante fiscal de la retención.'); return; }
    const importe = participacion - retencion;
    if (!window.confirm(`Confirma que ya transferiste ${dinero(importe)} y conservas los comprobantes de la operación.`)) return;
    ejecutar('/admin/tutoriales/liquidaciones', { creador_id: Number(liquidacion.creador_id), participacion_centavos: participacion,
      retencion_centavos: retencion, importe_centavos: importe, referencia_transferencia: liquidacion.referencia_transferencia.trim(),
      comprobante: liquidacion.comprobante.trim(), comprobante_fiscal: liquidacion.comprobante_fiscal.trim(),
      fecha_transferencia: liquidacion.fecha_transferencia }, 'Liquidación registrada.');
  };

  return <><Navbar /><main className="tutoriales-pagina">
    <header className="tutoriales-hero"><span>Administración</span><h1>Finanzas de tutoriales</h1><p>Consulta órdenes en Mercado Pago, registra el neto del reporte oficial y documenta transferencias ya realizadas.</p></header>
    {error && <p className="tutoriales-alerta error" role="alert">{error}</p>}
    {aviso && <p className="tutoriales-alerta ok" role="status">{aviso}</p>}
    <div className="tutoriales-layout">
      <section className="tutoriales-panel"><h2>Revisar orden</h2><form className="tutoriales-form" onSubmit={revisar}>
        <label>ID de order<input required value={orden} onChange={e => setOrden(e.target.value)} /></label>
        <button disabled={ocupado}>Consultar estado y actualizar acceso</button>
      </form></section>
      <section className="tutoriales-panel"><h2>Conciliar venta</h2><p>Copia los importes de una línea SETTLEMENT del reporte de Mercado Pago. Usa el identificador único del movimiento y el nombre del reporte.</p>
        <form className="tutoriales-form" onSubmit={conciliar}>
          {['orden_id', 'movimiento_id', 'reporte_id', 'bruto', 'tarifa', 'neto'].map(nombre => <label key={nombre}>{({ orden_id: 'ID de order', movimiento_id: 'ID del movimiento del reporte', reporte_id: 'Reporte', bruto: 'Bruto MXN', tarifa: 'Tarifa MXN', neto: 'Neto MXN' })[nombre]}<input required value={reporte[nombre]} onChange={e => setReporte({ ...reporte, [nombre]: e.target.value })} /></label>)}
          <button disabled={ocupado}>Registrar neto y reparto</button>
        </form>
      </section>
    </div>
    <section className="tutoriales-panel tutoriales-catalogo"><h2>Ventas aprobadas sin conciliar</h2>
      {resumen.sin_conciliar.length ? <div className="tutoriales-lista">{resumen.sin_conciliar.map(v => <article key={v.id}><h3>{v.titulo}</h3><p>Order: {v.orden_id} · Pago: {v.pago_id} · Bruto: {dinero(v.precio_centavos)}</p><button type="button" onClick={() => setReporte({ ...reporte, orden_id: v.orden_id, bruto: (v.precio_centavos / 100).toFixed(2) })}>Usar esta venta</button></article>)}</div> : <p>No hay ventas aprobadas pendientes de conciliación.</p>}
    </section>
    <div className="tutoriales-layout"><section className="tutoriales-panel"><h2>Saldos de creadores</h2>
      {resumen.creadores.length ? <div className="tutoriales-lista">{resumen.creadores.map(c => <article key={c.creador_id}><h3>{c.nombre} · ID {c.creador_id}</h3><p>Participación ganada: {dinero(c.ganado_centavos)} · Transferido: {dinero(c.liquidado_centavos)} · Retenido: {dinero(c.retenido_centavos)} · Pendiente de liquidar: {dinero(c.disponible_centavos)}</p><small>{c.sin_conciliar} ventas pendientes de conciliar</small><button type="button" onClick={() => setLiquidacion({ ...liquidacion, creador_id: String(c.creador_id) })}>Seleccionar creador</button></article>)}</div> : <p>Aún no hay ventas.</p>}
    </section><section className="tutoriales-panel"><h2>Registrar liquidación</h2><p>El 55 % es la participación antes de retenciones. Ingresa la retención calculada por tu asesor fiscal y registra la operación solo después de transferir el importe neto. Conserva los comprobantes originales fuera de FixGo.</p>
      <form className="tutoriales-form" onSubmit={liquidar}>
        <label>ID del creador<input required type="number" min="1" value={liquidacion.creador_id} onChange={e => setLiquidacion({ ...liquidacion, creador_id: e.target.value })} /></label>
        <label>Participación del creador (55 % conciliado) MXN<input required type="number" min="0.01" step="0.01" value={liquidacion.participacion} onChange={e => setLiquidacion({ ...liquidacion, participacion: e.target.value })} /></label>
        <label>Retenciones aplicables MXN<input required type="number" min="0" step="0.01" value={liquidacion.retencion} onChange={e => setLiquidacion({ ...liquidacion, retencion: e.target.value })} /></label>
        <p>Importe a transferir: {dinero(Math.max(0, (centavos(liquidacion.participacion) || 0) - (centavos(liquidacion.retencion) || 0)))}</p>
        <label>Fecha de transferencia<input required type="date" value={liquidacion.fecha_transferencia} onChange={e => setLiquidacion({ ...liquidacion, fecha_transferencia: e.target.value })} /></label>
        <label>Referencia bancaria<input required maxLength="120" value={liquidacion.referencia_transferencia} onChange={e => setLiquidacion({ ...liquidacion, referencia_transferencia: e.target.value })} /></label>
        <label>Ubicación del comprobante bancario<input required maxLength="500" value={liquidacion.comprobante} onChange={e => setLiquidacion({ ...liquidacion, comprobante: e.target.value })} /></label>
        <label>Ubicación del comprobante fiscal (obligatorio si hay retención)<input maxLength="500" value={liquidacion.comprobante_fiscal} onChange={e => setLiquidacion({ ...liquidacion, comprobante_fiscal: e.target.value })} /></label>
        <button disabled={ocupado}>Registrar transferencia realizada</button>
      </form>
    </section></div>
  </main></>;
}
