# Cobros de tutoriales: contrato de implementación

## Regla acordada

- Una compra confirmada da acceso permanente al video para la cuenta compradora. El acceso se revoca si hay reembolso o contracargo.
- El creador original, taller o mecánico, recibe 55 % del ingreso neto efectivo de cada venta; FixGo recibe 45 %.
- Neto efectivo = importe cobrado menos la tarifa real del procesador y ajustes de la transacción. Los importes se registran en centavos MXN, con el centavo residual asignado a FixGo.
- FixGo cobra primero y liquida cada 15 días el saldo conciliado disponible del creador. No se registra una liquidación sin transferencia y comprobante reales.
- Retirar un video impide nuevas ventas y conserva el acceso de compradores anteriores. No se permite borrar un video con compras.

## Implementación actual de prueba

- La aplicación de Mercado Pago usa **Checkout Pro vía Orders API**. `POST /api/tutoriales/:id/comprar` crea una order con precio fijado en servidor, referencia única y clave de idempotencia. El comprador recibe su `checkout_url`.
- `POST /api/tutoriales/pagos/webhook` acepta solo eventos Order firmados, consulta la order en Mercado Pago y verifica identificador, referencia, moneda, importe, estado y transacción antes de conceder acceso. Las repeticiones son idempotentes.
- `POST /api/tutoriales/pagos/reconciliar` es un respaldo para el comprador autenticado: consulta en Mercado Pago sus orders pendientes y aprobadas vigentes más recientes guardadas en servidor y aplica la misma validación, incluyendo reembolsos posteriores. El retorno del navegador por sí solo no concede acceso.
- Una order `processed/accredited` aprueba la compra. Reembolsos y contracargos revocan acceso. En producción, la creación de compras requiere `TUTORIAL_PAYMENTS_ENABLED=true`, almacenamiento R2 y una versión de acuerdo publicada; la consulta de órdenes y el webhook siguen activos si se pausa la venta.
- Orders API no documenta el neto recibido después de comisiones como campo directo de la order. La compra aprobada deja `tarifa_proveedor_centavos`, `neto_centavos`, `creador_centavos` y `fixgo_centavos` nulos hasta conciliar el reporte de Mercado Pago. El cálculo 55/45 está implementado y probado para el neto conocido, pero todavía no se ejecuta sobre ventas reales.

## Prueba local del 30 de noviembre de 2026

- API, frontend y MySQL efímeros funcionaron en localhost. Un túnel HTTPS temporal expuso exclusivamente el webhook y una página pública de retorno; el inicio de sesión no estuvo expuesto.
- Tres intentos con Preferences API fallaron en el checkout de Mercado Pago y no crearon pagos. El panel mostró que la aplicación usa Orders. Se creó entonces una order `ORDTST` por $100 MXN con Orders API.
- El comprador completó un pago de prueba. Mercado Pago confirmó `processed/accredited`, $100 MXN. El monitor de Webhooks no mostró una notificación automática. FixGo verificó la order directamente desde el servidor y aprobó la compra. El comprador confirmó que pudo reproducir el WebM.
- El webhook rechazó una notificación sin firma con HTTP 401 y aceptó una simulación firmada con HTTP 200. Repetir la conciliación no duplicó el acceso ni asignó una comisión estimada.
- Las migraciones 013–016 están aplicadas solo en MySQL local de desarrollo; la 016 se aplicó tras respaldar las tablas de compras e intentos. Producción no se modificó.

## Pendiente antes de producción

1. Crear y probar un bucket privado de R2; configurar sus cuatro variables en Render. La cuota gratuita requiere una cuenta R2 activa y puede generar cargos si se supera.
2. Activar las credenciales de Producción de Mercado Pago y configurar el webhook Order en la URL estable. Verificar una notificación automática real; durante QA el evento no llegó.
3. Respaldar y migrar la base de producción (013–018), desplegar el código y verificar subida, reproducción, reinicio, compra y revocación.
4. Revisar y aprobar el acuerdo comercial versionado, el procedimiento de facturación e impuestos y el pago manual de creadores antes de activar cobros reales.
5. Validar el reporte real de Mercado Pago en una venta piloto para confirmar la correspondencia de `SOURCE_ID` con el pago y el neto. Probar ajustes de reembolsos parciales y contracargos antes de liquidar esas ventas.

## Preparación de producción (1 de diciembre de 2026)

- Se preparó el código para elegir credenciales de Mercado Pago por entorno: `MP_ACCESS_TOKEN_TEST`/`MP_WEBHOOK_SECRET_TEST` en desarrollo y `MP_ACCESS_TOKEN`/`MP_WEBHOOK_SECRET` en producción. Las órdenes de prueba y reales se distinguen por ID. La venta real exige `TUTORIAL_PAYMENTS_ENABLED=true` y una versión de términos comerciales en `TUTORIAL_TERMS_VERSION`.
- `render.yaml` conserva la API en Render gratis y configura `TUTORIAL_STORAGE=r2`. Los videos se guardan en un bucket privado de Cloudflare R2 y se reproducen con URLs firmadas de 30 minutos, emitidas solo tras verificar el acceso. R2 incluye una cuota gratuita mensual para almacenamiento Standard; el exceso puede generar cargos. Render gratis puede dormirse y tiene límites de transferencia.
- Las migraciones 017–018 agregan `tutorial_conciliaciones`, `tutorial_liquidaciones` y la fecha de aceptación comercial. Se aplicaron solo a MySQL local. El esquema inicial también incluye estas tablas.
- Administración dispone de `/admin/tutoriales`: revisar una order en Mercado Pago, conciliar una venta con el importe bruto, comisión y neto del renglón `SETTLEMENT` del reporte oficial y registrar una transferencia ya realizada con referencia y comprobante. La API comprueba la order acreditada, evita repetir conciliaciones y no permite liquidar más del saldo conciliado.
- El creador ve su saldo ganado, liquidado y disponible, así como ventas aún no conciliadas. Los reembolsos y contracargos retiran el importe del saldo disponible; si ya se liquidó, el saldo puede quedar negativo y requiere resolución operativa.

### Secuencia para salida real

1. Revisar y aprobar el texto comercial versionado que aceptará cada creador, junto con facturación, impuestos, devoluciones y procedimiento de pago al creador. El texto breve actual de la interfaz no sustituye un acuerdo legal completo.
2. Revisar la copia automática de TiDB y el esquema de producción. Si no existe ninguna tabla del módulo, ejecutar una sola vez `backend/migrations/instalacion_tutoriales_base_nueva.sql`; si existen algunas, revisar y aplicar solo las migraciones 013–018 necesarias. Comprobar tablas y permisos. No volver a aplicar una migración ya ejecutada.
3. Crear un bucket privado de Cloudflare R2 con clase Standard y credenciales limitadas al bucket. Configurar en Render `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID` y `R2_SECRET_ACCESS_KEY`. Verificar subida, reproducción y borrado antes y después de un redeploy de Render.
4. Configurar en Render `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET` y `TUTORIAL_TERMS_VERSION`, sin poner secretos en Git. En Mercado Pago Producción configurar Webhook `Order (Mercado Pago)` para `https://fixgo-api.onrender.com/api/tutoriales/pagos/webhook`. Verificar firma, entrega y reintentos con una operación real controlada.
5. Activar `TUTORIAL_PAYMENTS_ENABLED=true` solo tras los pasos anteriores. Comprobar pago, acceso permanente, conciliación del reporte, cálculo 55/45, reembolso, contracargo y registro de liquidación. El registro de liquidación es posterior a la transferencia bancaria real.

La conciliación exacta usa importes del reporte oficial ingresados por administración. No hay dispersión automática de dinero; FixGo hace la transferencia fuera de la aplicación y registra su comprobante. El webhook de prueba no llegó automáticamente durante QA, así que la entrega de producción sigue pendiente de validación.

## Estado del despliegue del 1 de diciembre de 2026

- Módulo integrado en `main` y desplegado en Render. API, rutas directas de talleres y mecánicos, subida y reproducción de un video gratuito en R2 verificadas en producción.
- Las cinco tablas iniciales existen en TiDB de producción. El webhook rechaza una notificación sin firma con HTTP 401 aun con nuevas ventas pausadas.
- `TUTORIAL_PAYMENTS_ENABLED=false` sigue siendo la configuración de producción. Todavía no se ha comprobado una notificación automática real de Mercado Pago en producción.
- La migración 019 añade participación del creador, retenciones, importe transferido y comprobante fiscal a las liquidaciones. Debe aplicarse a TiDB **antes** de desplegar el código que la utiliza.
- El acuerdo versión 2026-12-01 fue aprobado por el responsable de FixGo. Su aceptación se enlaza al texto completo y se guarda por cuenta y video. Para abrir ventas, el responsable debe aprobarlo, configurar `TUTORIAL_TERMS_VERSION=2026-12-01` y cambiar el interruptor de pagos a `true`.
- El 55 % se calcula después de la comisión real de Mercado Pago y antes de las retenciones fiscales aplicables. La administración introduce las retenciones determinadas por su asesor fiscal; el sistema registra la transferencia neta y exige comprobante fiscal si hubo retención. La aplicación no calcula tasas fiscales automáticamente.
