function calcularTransferencia(participacionCentavos, retencionCentavos) {
  if (!Number.isSafeInteger(participacionCentavos) || participacionCentavos < 1
    || !Number.isSafeInteger(retencionCentavos) || retencionCentavos < 0
    || retencionCentavos >= participacionCentavos) throw new Error('Participación y retención inválidas');
  return participacionCentavos - retencionCentavos;
}

module.exports = { calcularTransferencia };
