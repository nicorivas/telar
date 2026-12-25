// Los avisos de telar (`/eventos`, docs/contratos.md «Los cambios»): una conexión abierta mientras viva la pestaña, que se
// rehace sola. Va por un WebSocket y no por un EventSource porque el navegador abre como mucho seis conexiones HTTP/1.1 a
// una misma dirección, entre todas sus pestañas, y un EventSource ocupa una para siempre: con la página y cinco documentos
// abiertos ningún otro pedido salía, y la página se quedaba muda (17 y 21-dic-2026). Los WebSocket tienen su propio tope
// (255 en Chrome), el de las terminales.
//
// No es una conexión compartida entre las pestañas (una líder con `navigator.locks`): eso existe solo por https o en
// localhost, y la página de un laptop va por http a su dirección de Tailscale; y una líder que el teléfono congela deja
// mudas a las demás. Así cada pestaña depende solo de sí misma. Lo prueba `npm run prueba:eventos`.

export interface Oyente {
    /** cada vez que se conecta: al cargar, y cuando telar vuelve de reiniciarse */
    alAbrir: () => void;
    /** cada aviso (`tareas:812:9f2c41ab`): al conectarse van los de todas las colecciones */
    alAviso: (texto: string) => void;
}

/** cuánto se espera para volver a conectarse */
const REINTENTO = 3000;

export function escuchar(o: Oyente): void {
    if (typeof WebSocket === 'undefined') return;
    let ws: WebSocket | undefined;
    let pendiente = 0;
    const conectar = (): void => {
        window.clearTimeout(pendiente);
        if (ws && ws.readyState <= WebSocket.OPEN) return;
        const nuevo = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/eventos`);
        ws = nuevo;
        nuevo.onopen = () => o.alAbrir();
        nuevo.onmessage = e => o.alAviso(String(e.data));
        nuevo.onclose = () => {
            if (ws !== nuevo) return;
            window.clearTimeout(pendiente);
            pendiente = window.setTimeout(conectar, REINTENTO);
        };
    };
    conectar();
    // cortada, no se espera el reintento al volver a mirarla (Chrome frena los relojes de una pestaña escondida, hasta uno
    // por minuto) ni al volver la red
    document.addEventListener('visibilitychange', () => { if (!document.hidden) conectar(); });
    window.addEventListener('online', conectar);
    window.addEventListener('pageshow', e => { if (e.persisted) conectar(); });
}
