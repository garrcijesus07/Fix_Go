const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 20;
const attempts = new Map();

const ipDe = (req) => req.ip || req.socket?.remoteAddress || 'unknown';

const estadoActual = (ip, ahora = Date.now()) => {
    const estado = attempts.get(ip);
    if (!estado || ahora - estado.inicio >= WINDOW_MS) {
        attempts.delete(ip);
        return null;
    }
    return estado;
};

const verificarLimiteLogin = (req, res, next) => {
    const estado = estadoActual(ipDe(req));
    if (estado?.fallos >= MAX_FAILURES) {
        const restante = Math.max(1, Math.ceil((WINDOW_MS - (Date.now() - estado.inicio)) / 1000));
        res.set('Retry-After', String(restante));
        return res.status(429).json({ mensaje: 'Demasiados intentos. Inténtalo de nuevo más tarde.' });
    }
    return next();
};

verificarLimiteLogin.registrarFallo = (req) => {
    const ip = ipDe(req);
    const estado = estadoActual(ip) || { inicio: Date.now(), fallos: 0 };
    estado.fallos += 1;
    attempts.set(ip, estado);
    if (attempts.size > 10000) {
        for (const [clave, valor] of attempts) if (Date.now() - valor.inicio >= WINDOW_MS) attempts.delete(clave);
        while (attempts.size > 10000) attempts.delete(attempts.keys().next().value);
    }
    return estado.fallos;
};
verificarLimiteLogin.limpiar = (req) => attempts.delete(ipDe(req));
verificarLimiteLogin._resetForTests = () => attempts.clear();

module.exports = verificarLimiteLogin;
