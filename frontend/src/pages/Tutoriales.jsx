import { useEffect, useRef, useState } from 'react';
import Navbar from '../components/Navbar';
import api from '../services/api';
import { VERSION_ACUERDO_TUTORIALES } from './CondicionesTutoriales';
import '../styles/Tutoriales.css';

const ejemplos = [
  { titulo: 'Cómo comprobar y cambiar una batería', autor: 'ChrisFix', url: 'https://www.youtube.com/watch?v=YC--MLNIbik' },
  { titulo: 'Cómo cambiar el aceite del auto', autor: 'ChrisFix', url: 'https://www.youtube.com/watch?v=JBNUYoGRapA' },
  { titulo: 'Cómo cambiar pastillas y discos de freno', autor: 'ChrisFix', url: 'https://www.youtube.com/watch?v=6RQ9UabOIPg' }
];
const mensajeError = (error) => error.response?.data?.mensaje || 'No fue posible completar la operación.';

export default function Tutoriales() {
  const [catalogo, setCatalogo] = useState([]);
  const [propios, setPropios] = useState([]);
  const [compras, setCompras] = useState([]);
  const [ingresos, setIngresos] = useState(null);
  const [pagosDisponibles, setPagosDisponibles] = useState(false);
  const [versionTerminos, setVersionTerminos] = useState(null);
  const [aceptacionPago, setAceptacionPago] = useState({});
  const [entornoPagos, setEntornoPagos] = useState('prueba');
  const [form, setForm] = useState({ titulo: '', descripcion: '', categoria: '', acceso: 'gratuito', precio: '', autorizacion: false });
  const [archivo, setArchivo] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [video, setVideo] = useState(null);
  const archivoRef = useRef(null);

  const cargar = async () => {
    const [a, b, c, d] = await Promise.all([api.get('/tutoriales'), api.get('/tutoriales/mios'), api.get('/tutoriales/mis-compras'), api.get('/tutoriales/configuracion')]);
    setCatalogo(a.data.tutoriales || []);
    setPropios(b.data.tutoriales || []);
    setCompras(c.data.compras || []);
    setPagosDisponibles(Boolean(d.data.compras_habilitadas));
    setVersionTerminos(d.data.version_terminos); setEntornoPagos(d.data.entorno);
    const e = await api.get('/tutoriales/mis-ingresos'); setIngresos(e.data);
  };
  useEffect(() => {
    let activo = true;
    api.post('/tutoriales/pagos/reconciliar').catch(() => null).then(() => Promise.all([api.get('/tutoriales'), api.get('/tutoriales/mios'), api.get('/tutoriales/mis-compras'), api.get('/tutoriales/configuracion')])).then(([a, b, c, d]) => {
      if (activo) { setCatalogo(a.data.tutoriales || []); setPropios(b.data.tutoriales || []); setCompras(c.data.compras || []); setPagosDisponibles(Boolean(d.data.compras_habilitadas)); setVersionTerminos(d.data.version_terminos); setEntornoPagos(d.data.entorno); api.get('/tutoriales/mis-ingresos').then(({ data }) => { if (activo) setIngresos(data); }).catch(() => null); }
    }).catch((err) => { if (activo) setError(mensajeError(err)); })
      .finally(() => { if (activo) setCargando(false); });
    return () => { activo = false; };
  }, []);

  const publicar = async (event) => {
    event.preventDefault(); setError(''); setAviso(''); setGuardando(true);
    try {
      if (!archivo) throw new Error('Selecciona un video.');
      if (archivo.size > 100 * 1024 * 1024) throw new Error('El video supera 100 MiB.');
      const centavos = form.acceso === 'pago' ? Math.round(Number(form.precio) * 100) : null;
      if (form.acceso === 'pago' && (!Number.isSafeInteger(centavos) || centavos < 100 || centavos > 1000000)) throw new Error('Fija un precio entre $1 y $10,000 MXN.');
      const datos = new FormData();
      Object.entries(form).filter(([key]) => key !== 'precio').forEach(([key, value]) => datos.append(key, String(value)));
      if (centavos !== null) datos.append('precio_centavos', String(centavos));
      datos.append('video', archivo);
      const { data } = await api.post('/tutoriales', datos);
      setAviso(data.mensaje);
      setForm({ titulo: '', descripcion: '', categoria: '', acceso: 'gratuito', precio: '', autorizacion: false });
      setArchivo(null); if (archivoRef.current) archivoRef.current.value = '';
      await cargar();
    } catch (err) { setError(err.response ? mensajeError(err) : err.message); }
    finally { setGuardando(false); }
  };
  const eliminar = async (item) => {
    if (!window.confirm(`¿Eliminar «${item.titulo}»?`)) return;
    setError(''); setAviso('');
    try { await api.delete(`/tutoriales/${item.id}`); setAviso('Tutorial eliminado.'); await cargar(); }
    catch (err) { setError(mensajeError(err)); }
  };
  const retirar = async (item) => {
    if (!window.confirm(`¿Retirar «${item.titulo}» de nuevas ventas? Los compradores conservarán acceso.`)) return;
    setError(''); setAviso('');
    try { await api.patch(`/tutoriales/${item.id}/retirar`); setAviso('Tutorial retirado de nuevas ventas.'); await cargar(); }
    catch (err) { setError(mensajeError(err)); }
  };
  const publicarPago = async (item) => {
    if (!versionTerminos || (entornoPagos === 'produccion' && (versionTerminos !== VERSION_ACUERDO_TUTORIALES || !aceptacionPago[item.id]))) { setError('Lee y acepta el acuerdo de creadores vigente antes de publicar.'); return; }
    if (!window.confirm(`¿Publicar este video de pago bajo el acuerdo de creadores versión ${versionTerminos}?`)) return;
    setError(''); setAviso('');
    try { const { data } = await api.patch(`/tutoriales/${item.id}/publicar`, { acepto_terminos: true, version_terminos: versionTerminos }); setAviso(data.mensaje); await cargar(); }
    catch (err) { setError(mensajeError(err)); }
  };
  const comprar = async (item) => {
    setError(''); setAviso('');
    try {
      const { data } = await api.post(`/tutoriales/${item.id}/comprar`);
      if (!data.checkout_url?.startsWith('https://')) throw new Error('Enlace de pago inválido');
      window.location.assign(data.checkout_url);
    } catch (err) { setError(err.response ? mensajeError(err) : err.message); }
  };
  const reproducir = async (item) => {
    setError('');
    try {
      const { data: acceso } = await api.get(`/tutoriales/${item.id}/video?formato=url`);
      if (video?.local) URL.revokeObjectURL(video.url);
      if (acceso.url) { setVideo({ titulo: item.titulo, url: acceso.url, local: false }); return; }
      const { data } = await api.get(`/tutoriales/${item.id}/video`, { responseType: 'blob' });
      setVideo({ titulo: item.titulo, url: URL.createObjectURL(data), local: true });
    } catch (err) { setError(mensajeError(err)); }
  };
  useEffect(() => () => { if (video?.local) URL.revokeObjectURL(video.url); }, [video]);

  return <><Navbar /><main className="tutoriales-pagina">
    <header className="tutoriales-hero"><span>Academia FixGo</span><h1>Tutoriales para talleres y mecánicos</h1><p>Comparte tu experiencia con otros profesionales. Los videos gratuitos se publican al subirlos. Los de pago requieren precio, confirmación de condiciones y configuración de cobros; los de pago se publican tras aceptar las condiciones de venta vigentes.</p></header>
    {error && <p className="tutoriales-alerta error" role="alert">{error}</p>}
    {aviso && <p className="tutoriales-alerta ok" role="status">{aviso}</p>}
    <div className="tutoriales-layout"><section className="tutoriales-panel"><h2>Subir mi tutorial</h2>
      <form onSubmit={publicar} className="tutoriales-form">
        <label>Título<input required maxLength="150" value={form.titulo} onChange={e => setForm({ ...form, titulo: e.target.value })} /></label>
        <label>Descripción<textarea required rows="4" maxLength="2000" value={form.descripcion} onChange={e => setForm({ ...form, descripcion: e.target.value })} /></label>
        <label>Categoría<input required maxLength="80" placeholder="Ej. electricidad, frenos" value={form.categoria} onChange={e => setForm({ ...form, categoria: e.target.value })} /></label>
        <label>Acceso<select value={form.acceso} onChange={e => setForm({ ...form, acceso: e.target.value })}><option value="gratuito">Gratuito</option><option value="pago">De pago (borrador)</option></select></label>
        {form.acceso === 'pago' && <label>Precio en MXN<input type="number" min="1" max="10000" step="0.01" required value={form.precio} onChange={e => setForm({ ...form, precio: e.target.value })} /></label>}
        <label>Video MP4 o WebM, máximo 100 MiB<input ref={archivoRef} required type="file" accept="video/mp4,video/webm" onChange={e => setArchivo(e.target.files?.[0] || null)} /></label>
        <label className="tutoriales-consent"><input type="checkbox" checked={form.autorizacion} onChange={e => setForm({ ...form, autorizacion: e.target.checked })} required /><span>Confirmo que tengo los derechos del video y autorizo a FixGo a alojarlo y mostrarlo. La comercialización y comisión requerirán un acuerdo adicional.</span></label>
        <button disabled={guardando || !form.autorizacion}>{guardando ? 'Subiendo...' : form.acceso === 'pago' ? 'Guardar borrador' : 'Publicar tutorial'}</button>
      </form>
    </section><section className="tutoriales-panel"><h2>Mis videos</h2>{cargando ? <p>Cargando...</p> : propios.length ? <div className="tutoriales-lista">{propios.map(item => <article key={item.id}><div className="tutoriales-meta"><span>{item.estado === 'publicado' ? 'Publicado' : item.estado === 'retirado' ? 'Retirado' : 'Borrador'}</span><span>{item.acceso === 'pago' ? 'De pago' : 'Gratuito'}</span></div><h3>{item.titulo}</h3><p>{item.descripcion}</p>{item.precio_centavos != null && <p>Precio previsto: ${(item.precio_centavos / 100).toFixed(2)} MXN</p>}<div className="tutoriales-acciones"><button type="button" onClick={() => reproducir(item)}>Ver mi video</button>{item.acceso === 'pago' && item.estado === 'borrador' && pagosDisponibles && <>{entornoPagos === 'produccion' && <label className="tutoriales-consent"><input type="checkbox" checked={Boolean(aceptacionPago[item.id])} onChange={e => setAceptacionPago({ ...aceptacionPago, [item.id]: e.target.checked })} /><span>Leí y acepto el <a href="/condiciones-tutoriales" target="_blank" rel="noopener noreferrer">acuerdo completo de creadores, versión {VERSION_ACUERDO_TUTORIALES}</a>.</span></label>}<button type="button" disabled={entornoPagos === 'produccion' && !aceptacionPago[item.id]} onClick={() => publicarPago(item)}>{entornoPagos === 'prueba' ? 'Publicar en prueba' : 'Publicar video de pago'}</button></>}{item.estado === 'publicado' && <button type="button" onClick={() => retirar(item)}>Retirar</button>}<button className="peligro" type="button" onClick={() => eliminar(item)}>Eliminar</button></div></article>)}</div> : <p>Aún no has subido tutoriales.</p>}</section></div>
    <section className="tutoriales-panel tutoriales-catalogo"><h2>Mis ingresos por tutoriales</h2><p>Participación ganada: {((ingresos?.ganado_centavos || 0) / 100).toFixed(2)} MXN · Transferido: {((ingresos?.liquidado_centavos || 0) / 100).toFixed(2)} MXN · Retenido: {((ingresos?.retenido_centavos || 0) / 100).toFixed(2)} MXN · Pendiente de liquidar: {((ingresos?.disponible_centavos || 0) / 100).toFixed(2)} MXN</p>{ingresos?.ventas?.some(v => v.estado === 'aprobado' && v.creador_centavos == null) && <p>Hay ventas pendientes de conciliación de tarifas y liberación de fondos.</p>}</section>
    {video && <section className="tutoriales-panel tutoriales-reproductor"><div><h2>{video.titulo}</h2><button type="button" onClick={() => setVideo(null)}>Cerrar</button></div><video controls src={video.url} /></section>}
    <section className="tutoriales-panel tutoriales-catalogo"><h2>Mis compras</h2>{compras.filter(c => c.estado === 'aprobado').length ? <div className="tutoriales-lista">{compras.filter(c => c.estado === 'aprobado').map(c => <article key={c.id}><h3>{c.titulo}</h3><p>Acceso permanente</p><button type="button" onClick={() => reproducir({ id: c.tutorial_id, titulo: c.titulo })}>Ver video</button></article>)}</div> : <p>Aún no has comprado tutoriales.</p>}</section>
    <section className="tutoriales-panel tutoriales-catalogo"><h2>Tutoriales de la comunidad</h2>{cargando ? <p>Cargando...</p> : catalogo.length ? <div className="tutoriales-lista">{catalogo.map(item => <article key={item.id}><span className="tutoriales-etiqueta">{item.acceso === 'pago' ? `$${(item.precio_centavos / 100).toFixed(2)} MXN` : 'Gratuito'}</span><h3>{item.titulo}</h3><p>{item.descripcion}</p><small>{item.creador} · {item.taller} · {item.categoria}</small>{item.acceso === 'gratuito' || item.comprado || propios.some(propio => propio.id === item.id) ? <button type="button" onClick={() => reproducir(item)}>Ver tutorial</button> : <button type="button" disabled={!pagosDisponibles} onClick={() => comprar(item)}>{pagosDisponibles ? 'Comprar acceso' : 'Pago no disponible'}</button>}</article>)}</div> : <p>Pronto habrá tutoriales de la comunidad.</p>}</section>
    <section className="tutoriales-panel tutoriales-catalogo"><h2>Para empezar: videos gratuitos de YouTube</h2><p>Contenido externo de sus autores originales, disponible en YouTube.</p><div className="tutoriales-lista">{ejemplos.map(item => <article key={item.url}><span className="tutoriales-etiqueta">YouTube · gratis</span><h3>{item.titulo}</h3><p>Por {item.autor}</p><a href={item.url} target="_blank" rel="noopener noreferrer">Ver en YouTube</a></article>)}</div></section>
  </main></>;
}
