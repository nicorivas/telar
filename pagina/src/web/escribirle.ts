// Escribirle a un hilo como si se tecleara en él: lo que usa la barra de mensaje cuando lo que se mira es un hilo
// (web/barra-unica.ts), y las teclas y la voz de su conversación (web/conversacion.ts). A uno de aquí, telar lo teclea en su
// ventana (`POST /hilos/escribir`): un «/skill» se ejecuta y no lleva contexto, y con un permiso o una pregunta en su
// pantalla no teclea nada, que lo contestaría, y queda en su casilla. Lo escrito no va nunca por la terminal de la página
// (`/pty`), que no mira la pantalla: por ahí van solo las teclas que la persona aprieta para contestar un diálogo. A uno de
// otra máquina, o al de un agente residente que está cerrado (`abreAlEscribir`), como mensaje de la persona
// (`/api/mensajes`, por el bus): le llega al terminar su turno, o lo abre.
//
// No es la instrucción (`POST /actuar`): esa encarga, y al hilo de un agente residente le abriría un hilo aparte en vez de
// escribirle ahí.

import { modelo } from '../modelo';
import { abreAlEscribir } from './dormidos';
import { maquinaDeLectura, type RutasVista } from './vistas-hilo';

/** Cuánto queda abierto el canal sin que se le escriba nada. */
const OCIO = 2 * 60_000;
/** A los cuántos ms, si lo escrito no aparece en la conversación, se da el ⏎ otra vez. */
const REPUESTO = 6000;

/** Para reconocer lo escrito en una conversación: sin espacios de más, y el principio. */
export const comparable = (t: string): string => t.replace(/\s+/g, ' ').trim().slice(0, 60);

/** Lo que se dice cuando no se tecleó porque el hilo tiene un diálogo abierto. */
export const POR_UN_DIALOGO = 'en su casilla: el hilo espera un permiso o una respuesta tuya';

/** Cómo quedó: `error` si no salió, o en qué va, en palabras (vacío si no hay nada que agregar: salió); `enCasilla`: no se
 *  tecleó, y le llega al terminar su turno. */
export type Salio = { error: string } | { dicho: string; enCasilla: boolean };

export interface Canal {
    /** como mensaje (por el bus): sin terminal, no hay teclas que apretar */
    readonly porMensaje: boolean;
    /** una tecla o un texto, tal cual, a su terminal */
    teclear(d: string): void;
    enviar(texto: string): Promise<Salio>;
    /** algo va en camino (recargar la página lo perdería) */
    ocupado(): boolean;
    cerrar(): void;
}

/** La dirección de un WebSocket de esta página (`/pty?…`). */
function enchufe(ruta: string): string {
    const u = new URL(ruta, location.href);
    u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
    return u.href;
}

/** Si lo escrito ya está en la conversación del hilo. */
async function enSuConversacion(r: RutasVista, texto: string): Promise<boolean> {
    const de = maquinaDeLectura(r);
    try {
        const x = await fetch(`/api/hilos/leer?hilo=${encodeURIComponent(r.hilo)}&ultimos=2${de ? `&maquina=${encodeURIComponent(de)}` : ''}`, { cache: 'no-store' });
        const d = await x.json() as { turnos?: { quien: string; texto?: string }[][] };
        // sin poder leerla no se sabe: no se da otro ⏎ a ciegas
        return !x.ok || !d.turnos || d.turnos.some(t => t.some(m => m.quien === 'usuario' && comparable(m.texto ?? '').includes(comparable(texto))));
    } catch { return true; }
}

/** El canal hacia un hilo. `aparecio`: si lo escrito ya se ve en su conversación (la vista que la lee lo sabe; sin ella, se
 *  pregunta); `fallo`: una tecla que no llegó, porque su terminal no abrió. */
export function canal(r: RutasVista, o: { aparecio?: (texto: string) => Promise<boolean>; fallo?: (que: string) => void } = {}): Canal {
    const { hilo, maquina } = r;
    const loAbre = !maquina && abreAlEscribir(modelo.porNombre(hilo), modelo.secciones, modelo.hayBus);
    const porMensaje = !!maquina || loAbre;
    let ws: WebSocket | null = null, ocio = 0, enviando = 0, ultimo = 0, cerrado = false;
    /** las teclas que esperan a que abra */
    const cola: string[] = [];
    const abrir = (): WebSocket => {
        if (ws && ws.readyState <= 1) return ws;
        const nuevo = new WebSocket(enchufe(`/pty?hilo=${encodeURIComponent(hilo)}&cols=100&rows=30`));
        nuevo.onopen = () => { for (const d of cola.splice(0)) nuevo.send(JSON.stringify({ d })); };
        nuevo.onclose = () => {
            if (ws === nuevo) ws = null;
            // se cerró sin haber abierto: lo que esperaba en la cola no salió
            if (cola.splice(0).length) o.fallo?.('no se pudo abrir su terminal');
        };
        return ws = nuevo;
    };
    // al volver a primer plano (o recuperar la red) el socket puede estar muerto sin haberlo dicho: se descarta y el próximo
    // envío abre uno nuevo. Con algo esperando a que abra, no
    const soltar = () => { if (ws && !cola.length) { const v = ws; ws = null; v.onclose = null; v.close(); } };
    const refrescar = () => { if (!document.hidden) soltar(); };
    document.addEventListener('visibilitychange', refrescar);
    window.addEventListener('online', refrescar);
    const teclear = (d: string): void => {
        if (cerrado) return;
        clearTimeout(ocio);
        ocio = window.setTimeout(soltar, OCIO);
        const c = abrir();
        if (c.readyState === 1) c.send(JSON.stringify({ d })); else cola.push(d);
    };
    /** Que telar lo teclee en su ventana, si no hay un diálogo (`servicios/actuar.escribirle`). `repuesto`: solo otro ⏎. */
    const escribir = async (pedido: { texto: string } | { repuesto: true }): Promise<Salio> => {
        try {
            const x = await fetch('/api/hilos/escribir', { method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ hilo, ...pedido }) });
            const d = await x.json() as { detail?: string; como?: string };
            if (!x.ok) return { error: d.detail || `telar respondió ${x.status}` };
            return d.como === 'en su casilla' ? { enCasilla: true, dicho: POR_UN_DIALOGO } : { enCasilla: false, dicho: '' };
        } catch { return { error: 'sin conexión con telar' }; }
    };
    /** Por el bus, como la persona; le llega al hilo al terminar su turno (o al tiro si espera). */
    const porBus = async (texto: string): Promise<Salio> => {
        try {
            const x = await fetch('/api/mensajes', { method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ para: hilo, texto, tipo: 'persona', de: 'el panel' }) });
            const d = await x.json() as { detail?: string; despertado?: string; sin_despertar?: string; en_cola?: string; cola?: boolean };
            if (!x.ok) return { error: d.detail || `telar respondió ${x.status}` };
            return { enCasilla: true, dicho: loAbre ? 'en su casilla: telar lo abre con su conversación, y lo lee ahora'
                : d.despertado ? `estaba ${d.despertado}: lo retomé con su conversación, y lo lee ahora`
                : d.en_cola ? `${d.en_cola}: espera en el bus y le llega cuando vuelva${d.cola ? ' (allá no estaba abierto: retomarlo quedó en cola)' : ''}`
                : d.sin_despertar ? `en su casilla; no está abierto y no pude retomarlo (${d.sin_despertar}): le llega cuando lo retomes`
                : 'en su casilla: le llega al terminar su turno, o al tiro si te espera' };
        } catch { return { error: 'sin conexión con telar' }; }
    };
    return {
        porMensaje,
        teclear,
        async enviar(texto) {
            enviando++;
            try {
                if (porMensaje) return await porBus(texto);
                const este = ++ultimo;
                const salio = await escribir({ texto });
                if ('error' in salio || salio.enCasilla) return salio;
                enviando++;
                // si no aparece en la conversación, el ⏎ se perdió o no se tomó: una vez más (en una caja vacía no hace nada;
                // y si entre medio apareció un diálogo, telar no lo aprieta)
                setTimeout(() => {
                    void (async () => { if (!cerrado && este === ultimo && !await (o.aparecio?.(texto) ?? enSuConversacion(r, texto))) await escribir({ repuesto: true }); })()
                        .finally(() => { enviando--; });
                }, REPUESTO);
                return salio;
            } finally { enviando--; }
        },
        ocupado: () => cola.length > 0 || enviando > 0,
        cerrar() {
            cerrado = true;
            clearTimeout(ocio);
            document.removeEventListener('visibilitychange', refrescar);
            window.removeEventListener('online', refrescar);
            cola.length = 0;
            ws?.close(); ws = null;
        },
    };
}
