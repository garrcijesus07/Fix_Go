// Sin MySQL ni .env: node --test backend/tests/mecanico.citas.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('listado del mecanico no usa subconsultas en ON (restriccion de TiDB)', async () => {
    const consultas = [];
    const db = { promise: () => ({ query: async (sql, parametros) => {
        consultas.push({ sql, parametros: Array.from(parametros) });
        // Simula la restriccion; la semantica SQL se verifica en MySQL aislado.
        if (/\bON\b(?:(?!\b(?:JOIN|WHERE|ORDER)\b)[\s\S])*?\bSELECT\b/i.test(sql)) {
            throw new Error("ON condition doesn't support subqueries yet");
        }
        return [[]];
    } }) };
    const contexto = { exports: {}, console: { error() {} }, require(nombre) {
        if (nombre === '../config/db') return db;
        if (nombre === '../services/notificaciones') return {};
        throw new Error(`Dependencia inesperada: ${nombre}`);
    } };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../controllers/citaController.js'), 'utf8'), contexto);
    const res = { statusCode: 200, status(codigo) { this.statusCode = codigo; return this; },
        json(body) { this.body = JSON.parse(JSON.stringify(body)); return this; } };
    await contexto.exports.obtenerCitasMecanico({ usuario: { id: 11 }, query: { mecanico_id: 99 } }, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, []);
    assert.deepEqual(consultas.map(c => c.parametros), [[11]]);
});
