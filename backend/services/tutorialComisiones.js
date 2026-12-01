// La tarifa real del procesador se conoce al confirmar el pago.
// Trabajar en centavos evita discrepancias por punto flotante.
function calcularReparto(precioCentavos, tarifaCentavos) {
  if (!Number.isSafeInteger(precioCentavos) || precioCentavos <= 0
    || !Number.isSafeInteger(tarifaCentavos) || tarifaCentavos < 0
    || tarifaCentavos >= precioCentavos) {
    throw new RangeError('Importes de la venta inválidos');
  }
  const netoCentavos = precioCentavos - tarifaCentavos;
  const creadorCentavos = Math.floor((netoCentavos * 55 + 50) / 100);
  return { netoCentavos, creadorCentavos, fixgoCentavos: netoCentavos - creadorCentavos };
}
module.exports = { calcularReparto };
