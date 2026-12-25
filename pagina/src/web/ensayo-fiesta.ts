// La fiesta de una tarea hecha, de ensayo: `window.telar.ensayoFiesta()` en la consola de la página. No marca nada. Si
// «tareas» se ve, la hace sobre la fila elegida (que se esconde mientras y vuelve después); si no, sobre una lista de
// juguete de cuatro tareas que aparece al medio de la pantalla y se va sola. Suena como la de verdad (salvo con ⚙ sonido
// callado). Con un instante, `ensayoFiesta({ quieta: .3 })`, queda detenida ahí (sin sonido) para mirarla o
// fotografiarla, hasta `ensayoFiesta('quitar')`. Y `ensayoFiesta('sonido')` lo graba sin que suene y dice cómo es (cuándo
// golpea, cuánto dura, qué tan fuerte llega), con el WAV en base64 para escucharlo aparte.

import { listaTarjetas, tarjeta } from '../componentes/tarjeta';
import * as S from '../componentes/senales';
import { CHISPAS_MS, ensayar, type OpcionesFiesta } from './fiesta';
import { grabar, TIEMPOS } from './sonido';

let quitar: (() => void) | undefined;

const JUGUETE = [
    ['T41', 'revisar el borrador del informe', 'hoy'],
    ['T42', 'mandar el resumen de la semana', 'hoy'],
    ['T43', 'ordenar las notas de la reunión', 'mañana'],
    ['T44', 'responder la consulta pendiente', 'viernes'],
];

/** La lista de juguete, al medio de la pantalla: devuelve la fila sobre la que va la fiesta (la segunda). */
function juguete(): HTMLElement {
    const caja = document.createElement('div');
    caja.className = 'fiesta-ensayo';
    caja.innerHTML = listaTarjetas(JUGUETE.map(([id, titulo, cuando]) => tarjeta({
        inicio: [S.atencion('ninguna')], titulo: `${id} · ${titulo}`, datos: [{ texto: id }], meta: { texto: cuando }, clases: ['fiesta-ensayo-fila'],
    })));
    document.body.appendChild(caja);
    return caja.querySelectorAll<HTMLElement>('.fiesta-ensayo-fila')[1];
}

/** El sonido, grabado y medido: en el primer grado de la racha y en el quinto. */
async function sonido(): Promise<string> {
    const medir = async (grado: number) => {
        const b = await grabar(grado);
        if (!b) return undefined;
        const d = [b.getChannelData(0), b.getChannelData(1)];
        let pico = 0, cuando = 0, ultimo = 0, suma = 0;
        for (let i = 0; i < b.length; i++) {
            const x = Math.max(Math.abs(d[0][i]), Math.abs(d[1][i]));
            if (x > pico) { pico = x; cuando = i; }
            if (x > .001) ultimo = i;
            suma += d[0][i] ** 2;
        }
        const db = (x: number) => Math.round(20 * Math.log10(Math.max(x, 1e-9)) * 10) / 10;
        return { b, grado, pico_dbfs: db(pico), pico_s: +(cuando / b.sampleRate).toFixed(3), dura_s: +(ultimo / b.sampleRate).toFixed(3),
            rms_dbfs: db(Math.sqrt(suma / b.length)), golpe_s: TIEMPOS.GOLPE };
    };
    const [a, b] = [await medir(0), await medir(7)];
    if (!a || !b) return JSON.stringify({ error: 'sin OfflineAudioContext' });
    return JSON.stringify({ medidas: [a, b].map(({ b: _, ...x }) => x), wav: wavBase64(a.b) });
}

/** Un AudioBuffer como WAV de 16 bits, en base64. */
function wavBase64(b: AudioBuffer): string {
    const n = b.length, canales = b.numberOfChannels, bytes = 44 + n * canales * 2;
    const v = new DataView(new ArrayBuffer(bytes));
    const txt = (o: number, t: string) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
    txt(0, 'RIFF'); v.setUint32(4, bytes - 8, true); txt(8, 'WAVE'); txt(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, canales, true); v.setUint32(24, b.sampleRate, true);
    v.setUint32(28, b.sampleRate * canales * 2, true); v.setUint16(32, canales * 2, true); v.setUint16(34, 16, true);
    txt(36, 'data'); v.setUint32(40, n * canales * 2, true);
    const d = Array.from({ length: canales }, (_, c) => b.getChannelData(c));
    for (let i = 0, o = 44; i < n; i++) for (let c = 0; c < canales; c++, o += 2) v.setInt16(o, Math.max(-1, Math.min(1, d[c][i])) * 32767, true);
    let s = '';
    const u = new Uint8Array(v.buffer);
    for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192));
    return btoa(s);
}

export async function ensayo(o: OpcionesFiesta | 'quitar' | 'sonido' = {}): Promise<string> {
    if (o === 'sonido') return sonido();
    quitar?.();
    quitar = undefined;
    document.querySelector('.fiesta-ensayo')?.remove();
    if (o === 'quitar') return 'quitada';
    const filas = [...document.querySelectorAll<HTMLElement>('#tareas-t .tarea')].filter(x => !x.hidden && x.offsetParent !== null);
    const fila = filas.find(x => x.classList.contains('activa')) ?? filas[0];
    const sobre = fila ?? juguete();
    const q = ensayar(sobre, o);
    const caja = fila ? undefined : sobre.closest('.fiesta-ensayo');
    quitar = () => { q(); caja?.remove(); };
    if (caja && o.quieta === undefined) setTimeout(() => { if (caja.isConnected) { caja.remove(); quitar = undefined; } }, CHISPAS_MS + 500);
    return `${fila ? 'sobre la fila elegida de «tareas»' : 'sobre una lista de juguete'}${o.quieta !== undefined ? `, quieta en ${o.quieta} s (ensayoFiesta('quitar'))` : ''}`;
}
