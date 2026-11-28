// Sin MySQL ni .env: node --test backend/tests/taller.citas.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('listado del taller no usa subconsultas en ON (restriccion de TiDB)', async () => {
    const consultas = [];
    const db = { promise: () => ({ query: async (sql, parametros) => {
        consultas.push({ sql, parametros: Array.from(parametros) });
        // Reproduce el rechazo de TiDB; la semantica SQL se prueba en MySQL aislado.
        if (/\bON\b(?:(?!\b(?:JOIN|WHERE|ORDER)\b)[\s\S])*?\bSELECT\b/i.test(sql)) {
            throw new Error("ON condition doesn't support subqueries yet");
        }
        return consultas.length === 1 ? [[{ id: 7, nombre: 'Taller QA' }]] : [[]];
    } }) };
    const contexto = { exports: {}, console: { error() {} }, require(nombre) {
        if (nombre === '../config/db') return db;
        if (['bcryptjs', '../services/talleresImagen'].includes(nombre)) return {};
        throw new Error(`Dependencia inesperada: ${nombre}`);
    } };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../controllers/tallerController.js'), 'utf8'), contexto);
    const res = { statusCode: 200, status(codigo) { this.statusCode = codigo; return this; },
        json(body) { this.body = JSON.parse(JSON.stringify(body)); return this; } };
    await contexto.exports.obtenerCitasTaller({ params: { tallerId: '7' }, usuario: { id: 11 } }, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { taller: { id: 7, nombre: 'Taller QA' }, citas: [] });
    assert.deepEqual(consultas.map(c => c.parametros), [[7, 11], [7]]);
});
