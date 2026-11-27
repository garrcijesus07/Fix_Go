import { useEffect, useRef, useState } from "react";
import { Download, RefreshCw, WifiOff, X } from "lucide-react";
import { useRegisterSW } from "virtual:pwa-register/react";
import "../styles/PwaExperience.css";

const esIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export default function PwaExperience() {
    const [needRefresh, setNeedRefresh] = useState(false);
    const [offlineReady, setOfflineReady] = useState(false);
    const [sinConexion, setSinConexion] = useState(!navigator.onLine);
    const [instalada, setInstalada] = useState(false);
    const [promptInstalacion, setPromptInstalacion] = useState(null);
    const [instalando, setInstalando] = useState(false);
    const dialogoRef = useRef(null);
    const [actualizando, setActualizando] = useState(false);
    const { updateServiceWorker } = useRegisterSW({
        immediate: true,
        onNeedRefresh() { setNeedRefresh(true); },
        onOfflineReady() { setOfflineReady(true); },
    });

    useEffect(() => {
        const revisarModoInstalado = () => {
            const standalone = window.matchMedia("(display-mode: standalone)").matches;
            setInstalada(standalone || navigator.standalone === true);
        };
        const recibirPrompt = (event) => {
            event.preventDefault();
            setPromptInstalacion(event);
        };
        const instaladaPorNavegador = () => {
            setInstalada(true);
            setPromptInstalacion(null);
        };
        const mediaStandalone = window.matchMedia("(display-mode: standalone)");

        revisarModoInstalado();
        mediaStandalone.addEventListener?.("change", revisarModoInstalado);
        window.addEventListener("beforeinstallprompt", recibirPrompt);
        window.addEventListener("appinstalled", instaladaPorNavegador);

        return () => {
            mediaStandalone.removeEventListener?.("change", revisarModoInstalado);
            window.removeEventListener("beforeinstallprompt", recibirPrompt);
            window.removeEventListener("appinstalled", instaladaPorNavegador);
        };
    }, []);

    useEffect(() => {
        const sinRed = () => setSinConexion(true);
        const conRed = () => setSinConexion(false);
        window.addEventListener("offline", sinRed);
        window.addEventListener("online", conRed);
        window.addEventListener("fixgo:connection-lost", sinRed);
        window.addEventListener("fixgo:connection-restored", conRed);
        return () => {
            window.removeEventListener("offline", sinRed);
            window.removeEventListener("online", conRed);
            window.removeEventListener("fixgo:connection-lost", sinRed);
            window.removeEventListener("fixgo:connection-restored", conRed);
        };
    }, []);

    useEffect(() => {
        if (!("serviceWorker" in navigator)) return undefined;
        let timer;
        let cancelado = false;
        navigator.serviceWorker.ready.then((registration) => {
            if (cancelado) return;
            registration.update().catch(() => {});
            timer = window.setInterval(() => registration.update().catch(() => {}), 30 * 60 * 1000);
        }).catch(() => {});
        return () => {
            cancelado = true;
            window.clearInterval(timer);
        };
    }, []);

    const instalar = async () => {
        if (!promptInstalacion || instalando) return;
        const prompt = promptInstalacion;
        setInstalando(true);
        setPromptInstalacion(null);
        try {
            await prompt.prompt();
            const { outcome } = await prompt.userChoice;
            if (outcome === "accepted") setInstalada(true);
        } finally {
            setInstalando(false);
        }
    };

    const abrirInstrucciones = () => dialogoRef.current?.showModal();
    const actualizar = async () => {
        if (actualizando) return;
        setActualizando(true);
        try {
            await updateServiceWorker(true);
        } finally {
            setActualizando(false);
        }
    };

    return <>
        {sinConexion && <div className="pwa-conexion" role="status" aria-live="polite">
            <WifiOff size={18} aria-hidden="true" />
            <span><strong>Sin conexión con FixGo.</strong> Las funciones que requieren el servidor no están disponibles; no guardamos cambios sin confirmación. Al recuperar conexión, vuelve a intentarlo.</span>
        </div>}

        {offlineReady && !sinConexion && <div className="pwa-aviso" role="status" aria-live="polite">
            <span>FixGo está lista para abrirse sin conexión.</span>
            <button type="button" aria-label="Cerrar aviso" onClick={() => setOfflineReady(false)}><X size={17} /></button>
        </div>}

        {needRefresh && <div className="pwa-aviso pwa-aviso-actualizacion" role="status" aria-live="polite">
            <span>Hay una nueva versión. Al actualizar, FixGo volverá a cargar.</span>
            <button className="pwa-actualizar" type="button" onClick={actualizar} disabled={actualizando}>
                <RefreshCw size={16} aria-hidden="true" />{actualizando ? "Actualizando…" : "Actualizar FixGo"}
            </button>
        </div>}

        {!instalada && <button className="pwa-instalar" type="button" onClick={promptInstalacion ? instalar : abrirInstrucciones} disabled={instalando}>
            <Download size={17} aria-hidden="true" />
            {promptInstalacion ? (instalando ? "Abriendo…" : "Instalar FixGo") : "Cómo instalar"}
        </button>}

        <dialog className="pwa-dialogo" ref={dialogoRef} aria-labelledby="pwa-dialogo-titulo">
            <button className="pwa-dialogo-cerrar" type="button" aria-label="Cerrar instrucciones" onClick={() => dialogoRef.current?.close()}><X size={19} /></button>
            <p>FixGo en tu dispositivo</p>
            <h2 id="pwa-dialogo-titulo">Añadir FixGo a la pantalla de inicio</h2>
            {esIOS() ? <ol>
                <li>Abre FixGo en Safari.</li>
                <li>Toca el botón <strong>Compartir</strong> del navegador.</li>
                <li>Elige <strong>Añadir a pantalla de inicio</strong> y confirma.</li>
            </ol> : <ol>
                <li>Abre el menú del navegador (⋮ o ⋯).</li>
                <li>Elige <strong>Instalar FixGo</strong> o <strong>Añadir a pantalla de inicio</strong>.</li>
                <li>Confirma la instalación. En Chrome, también puede aparecer el icono de instalación en la barra de direcciones.</li>
            </ol>}
            <button className="pwa-dialogo-listo" type="button" onClick={() => dialogoRef.current?.close()}>Entendido</button>
        </dialog>
    </>;
}
