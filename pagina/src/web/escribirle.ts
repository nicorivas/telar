// Escribirle a un hilo como si se tecleara en él: lo que usa la barra de mensaje cuando lo que se mira es un hilo
// (web/barra-unica.ts), y las teclas y la voz de su conversación (web/conversacion.ts). A uno de aquí, por el mismo canal
// que su terminal (`/pty`, una vista de `telar mirar`), con la misma llave: un «/skill» se ejecuta y no lleva contexto. A
// uno de otra máquina, o al de un agente residente que está cerrado (`abreAlEscribir`), como mensaje de la persona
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

/** Cómo quedó: `error` si no salió, o en qué va, en palabras (vacío si no hay nada que agregar: salió). */
export type Salio = { error: string } | { dicho: string; porBus: boolean };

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
    /** lo que espera a que abra: qué mandar y a quién avisarle si no abre */
    const cola: { d: string; salio?: (si: boolean) => void }[] = [];
    const abrir = (): WebSocket => {
        if (ws && ws.readyState <= 1) return ws;
        const nuevo = new WebSocket(enchufe(`/pty?hilo=${encodeURIComponent(hilo)}&cols=100&rows=30`));
        nuevo.onopen = () => { for (const x of cola.splice(0)) { nuevo.send(JSON.stringify({ d: x.d })); x.salio?.(true); } };
        nuevo.onclose = () => {
            if (ws === nuevo) ws = null;
            // se cerró sin haber abierto: lo que esperaba en la cola no salió
            const perdidas = cola.splice(0);
            for (const x of perdidas) x.salio?.(false);
            if (perdidas.some(x => !x.salio)) o.fallo?.('no se pudo abrir su terminal');
        };
        return ws = nuevo;
    };
    // al volver a primer plano (o recuperar la red) el socket puede estar muerto sin haberlo dicho: se descarta y el próximo
    // envío abre uno nuevo. Con algo esperando a que abra, no
    const soltar = () => { if (ws && !cola.length) { const v = ws; ws = null; v.onclose = null; v.close(); } };
    const refrescar = () => { if (!document.hidden) soltar(); };
    document.addEventListener('visibilitychange', refrescar);
    window.addEventListener('online', refrescar);
    const mandar = (d: string, salio?: (si: boolean) => void): void => {
        if (cerrado) { salio?.(false); return; }
        clearTimeout(ocio);
        ocio = window.setTimeout(soltar, OCIO);
        const c = abrir();
        if (c.readyState === 1) { c.send(JSON.stringify({ d })); salio?.(true); } else cola.push({ d, ...(salio ? { salio } : {}) });
    };
    /** Por el bus, como la persona; le llega al hilo al terminar su turno (o al tiro si espera). */
    const porBus = async (texto: string): Promise<Salio> => {
        try {
            const x = await fetch('/api/mensajes', { method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ para: hilo, texto, tipo: 'persona', de: 'el panel' }) });
            const d = await x.json() as { detail?: string; despertado?: string; sin_despertar?: string; en_cola?: string; cola?: boolean };
            if (!x.ok) return { error: d.detail || `telar respondió ${x.status}` };
            return { porBus: true, dicho: loAbre ? 'en su casilla: telar lo abre con su conversación, y lo lee ahora'
                : d.despertado ? `estaba ${d.despertado}: lo retomé con su conversación, y lo lee ahora`
                : d.en_cola ? `${d.en_cola}: espera en el bus y le llega cuando vuelva${d.cola ? ' (allá no estaba abierto: retomarlo quedó en cola)' : ''}`
                : d.sin_despertar ? `en su casilla; no está abierto y no pude retomarlo (${d.sin_despertar}): le llega cuando lo retomes`
                : 'en su casilla: le llega al terminar su turno, o al tiro si te espera' };
        } catch { return { error: 'sin conexión con telar' }; }
    };
    return {
        porMensaje,
        teclear: d => mandar(d),
        async enviar(texto) {
            enviando++;
            try {
                if (porMensaje) return await porBus(texto);
                // como un pegado (para que un salto de línea no envíe antes de tiempo), y después ⏎: con holgura, que casi
                // juntos el agente toma el ⏎ como parte del pegado y no envía
                if (!await new Promise<boolean>(si => mandar(`\u001b[200~${texto}\u001b[201~`, si))) return { error: 'no se pudo abrir su terminal' };
                const este = ++ultimo;
                setTimeout(() => mandar('\r'), 400);
                enviando++;
                // si no aparece en la conversación, el ⏎ se perdió o no se tomó: una vez más (en una caja vacía no hace nada)
                setTimeout(() => {
                    void (async () => { if (!cerrado && este === ultimo && !await (o.aparecio?.(texto) ?? enSuConversacion(r, texto))) mandar('\r'); })()
                        .finally(() => { enviando--; });
                }, REPUESTO);
                return { porBus: false, dicho: '' };
            } finally { enviando--; }
        },
        ocupado: () => cola.length > 0 || enviando > 0,
        cerrar() {
            cerrado = true;
            clearTimeout(ocio);
            document.removeEventListener('visibilitychange', refrescar);
            window.removeEventListener('online', refrescar);
            for (const x of cola.splice(0)) x.salio?.(false);
            ws?.close(); ws = null;
        },
    };
}
