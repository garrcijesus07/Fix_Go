// Solo se invoca desde el runner tras verificar su MySQL efimero.
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { randomBytes, randomUUID } = require('node:crypto');
const readline = require('node:readline/promises');
const bcrypt = require('bcryptjs');

module.exports = async ({ app, db, url }) => {
    const password = randomBytes(12).toString('hex');
    const hash = await bcrypt.hash(password, 10);
    await db.query('INSERT INTO usuarios (id,nombre,correo,password,rol) VALUES (1,?,?,?,?), (2,?,?,?,?), (3,?,?,?,?)',
        ['Cliente QA','cliente@example.test',hash,'cliente','Taller QA','taller@example.test',hash,'taller',
            'Mecánico QA','mecanico@example.test',hash,'mecanico']);
    await db.query("INSERT INTO talleres (id,usuario_id,nombre,direccion) VALUES (1,2,'Taller QA Horarios','Entorno temporal de pruebas')");
    await db.query("INSERT INTO categorias (id,nombre,slug) VALUES (1,'Mecanica QA','mecanica_qa')");
    await db.query('INSERT INTO taller_categoria (taller_id,categoria_id) VALUES (1,1)');
    await db.query("INSERT INTO vehiculos (id,cliente_id,marca,modelo,placas,anio) VALUES (1,1,'Nissan','Versa QA','QA-UI',2020)");
    await db.query('INSERT INTO mecanicos_taller (mecanico_id,taller_id) VALUES (3,1)');
    await db.query(`INSERT INTO citas
        (id,cliente_id,vehiculo_id,taller_id,mecanico_id,fecha,tipo_cita,descripcion_falla,duracion_minutos,estado,confirmada_mecanico,fecha_confirmacion_mecanico)
        VALUES
        (1,1,1,1,3,'2026-10-30 10:00:00','reparacion','Ruido al frenar.',120,'finalizada',1,'2026-10-30 09:55:00'),
        (2,1,1,1,NULL,'2026-09-10 09:00:00','diagnostico','Revisión general.',60,'cancelada',0,NULL)`);
    const [estados] = await db.query("SELECT id,nombre FROM estados_vehiculo WHERE nombre IN ('Recibido','En diagnóstico','Listo para entrega')");
    const porNombre = Object.fromEntries(estados.map((estado) => [estado.nombre, estado.id]));
    await db.query(`INSERT INTO historial_vehiculo (id,cita_id,vehiculo_id,mecanico_id,estado_id,comentario,fecha)
        VALUES (1,1,1,3,?,'Vehículo recibido.','2026-10-30 09:58:00'),
               (2,1,1,3,?,'Se revisó el sistema de frenos.','2026-10-30 10:20:00'),
               (3,1,1,3,?,'Servicio terminado.','2026-10-30 11:30:00')`,
        [porNombre['Recibido'], porNombre['En diagnóstico'], porNombre['Listo para entrega']]);
    const nombreEvidencia = `${randomUUID()}.jpg`;
    fs.copyFileSync(path.join(__dirname,'fixtures/evidencias/muestra.jpg'), path.join(process.env.EVIDENCIAS_DIR,nombreEvidencia));
    await db.query('INSERT INTO evidencias (historial_id,imagen) VALUES (2,?)',[nombreEvidencia]);
    const fecha = new Date(); fecha.setDate(fecha.getDate() + 7);
    const dia = `${fecha.getFullYear()}-${String(fecha.getMonth()+1).padStart(2,'0')}-${String(fecha.getDate()).padStart(2,'0')}`;
    const abrir = async () => {
        await db.query('DELETE FROM horarios_taller WHERE taller_id=1');
        await db.query('INSERT INTO horarios_taller (taller_id,dia_semana,hora_inicio,hora_fin) VALUES (1,?,?,?),(1,?,?,?)',
            [fecha.getDay(),'09:00','13:00',fecha.getDay(),'15:00','18:00']);
    };
    await abrir();
    app.use('/api/auth',require('../routes/authRoutes'));
    app.use('/api/vehiculos',require('../routes/vehiculoRoutes'));
    app.use('/api/categorias',require('../routes/categoriaRoutes'));
    const root = path.resolve(__dirname,'../../frontend');
    const { createServer } = await import(pathToFileURL(path.join(root,'node_modules/vite/dist/node/index.js')).href);
    const { default: react } = await import(pathToFileURL(path.join(root,'node_modules/@vitejs/plugin-react/dist/index.js')).href);
    const vite = await createServer({ root, configFile:false, envFile:false, server:{middlewareMode:true},
        plugins:[react(), { name:'qa-api-aislada', enforce:'pre', transform(code,id) {
            if (id.replaceAll('\\','/').endsWith('/src/services/api.js')) {
                if (!code.includes('http://localhost:3000/api')) throw new Error('Revisar aislamiento del frontend: URL inesperada');
                return code.replace('http://localhost:3000/api','/api');
            }
        }}] });
    app.use(vite.middlewares);
    const entrada = readline.createInterface({ input:process.stdin, output:process.stdout });
    console.log(JSON.stringify({frontend:url.replace(/\/api$/,''), correo:'cliente@example.test',password,dia,
        comandos:['cerrar','abrir','ocupar','verificar','salir']}));
    try {
        while (true) {
            const comando = (await entrada.question('QA> ')).trim();
            if (comando === 'salir') break;
            if (comando === 'cerrar') await db.query('DELETE FROM horarios_taller WHERE taller_id=1');
            if (comando === 'abrir') await abrir();
            if (comando === 'ocupar') await db.query("INSERT INTO citas (cliente_id,vehiculo_id,taller_id,fecha,tipo_cita,duracion_minutos,estado) VALUES (1,1,1,?,'diagnostico',60,'pendiente')",[`${dia} 15:00:00`]);
            console.log(JSON.stringify((await db.query("SELECT id,DATE_FORMAT(fecha,'%Y-%m-%d %H:%i:%s') AS fecha,duracion_minutos,estado FROM citas"))[0]));
        }
    } finally { entrada.close(); await vite.close(); }
};
