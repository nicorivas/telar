// Los hilos dormidos (telar.dormir) vistos desde la página: decirle a telar qué se muestra, para que lo que se mira no se
// duerma, y lo que hace falta para el modal de uno dormido en otra máquina.
//
// La página guarda abiertas las terminales de los últimos hilos que se miraron (navegador/app.ts, `TOPE`): cada una es
// una terminal enganchada a la ventana de su hilo, y sin más noticias telar las contaría como «a la vista» y no
// dormiría a ninguno de esos. Por eso la página dice qué muestra (`POST /mirando`), al cambiar y cada 30 s mientras se
// ve (oculta, no muestra nada): lo que la página no muestra no se mira, aunque su terminal siga abierta. Si la página se
// cierra, deja de decirlo, y en 90 s telar ya no lo cuenta.
//
// Mostrar un hilo dormido no lo despierta: se ve su modal (web/dormido.ts), y lo
// despierta su ⏎ o su botón. El de otra máquina, igual, si su foto dice desde cuándo duerme (`sueno`): `dormidoAlla`
// lo lee de las fotos que la página ya trae (`fotos`, que pone navegador/app.ts), y despertarlo va a su máquina.
//
// Un hilo cerrado no se despierta: se retoma. Salvo el de un agente residente que se abre cuando le llega algo: su
// conversación deja escribirle en la barra de mensaje, y va como mensaje, que su nodo le entrega abriéndolo (`abreAlEscribir`).

import type { JsonHilo, JsonSeccion } from '../cli';
import type { DatosDormido } from './dormido';
import type { HiloDeFoto } from '../vistas/hilos';

/** Lo que muestra la página, como lo dice `mostrar` (navegador/app.ts): un hilo de aquí por su nombre, uno de otra
 *  máquina como `rem:<máquina>:<hilo>`, y lo demás (el dashboard, un archivo, un objeto) no es un hilo. */
export function hiloDe(que: string): { hilo: string; maquina: string } {
    if (!que || que === 'dashboard' || que === 'compartir' || que === 'config' || /^(doc|arch|obj):/.test(que)) return { hilo: '', maquina: '' };
    if (que.startsWith('rem:')) {
        const resto = que.slice(4), i = resto.indexOf(':');
        return i < 0 ? { hilo: '', maquina: '' } : { hilo: resto.slice(i + 1), maquina: resto.slice(0, i) };
    }
    return { hilo: que, maquina: '' };
}

/** Las otras máquinas, como las lee la página: su foto, y si está en línea (sin decirlo, en línea). */
type Otra = { nombre: string; en_linea?: boolean; hilos: HiloDeFoto[] };

/** Lo que dice la foto de otra máquina de `hilo` si duerme allá: desde cuándo y por qué (`sueno`), para su modal; null
 *  si no duerme, si su máquina no está en línea (lo que dice es de antes de que se fuera) o si su foto no lo trae (un
 *  telar de antes: se ve su ventana que espera, como siempre). */
export function dormidoAlla(hilo: string, maquina: string, otras: readonly Otra[]): DatosDormido | null {
    const m = otras.find(y => y.nombre === maquina);
    if (!m || m.en_linea === false) return null;
    const x = m.hilos.find(y => y.nombre === hilo);
    return x?.vivo && x.dormido && x.sueno ? { ...x.sueno } : null;
}

/** Las fotos de las otras máquinas, como las tiene la página (navegador/app.ts las pone cada vez que las lee): de ahí
 *  sale el modal de un hilo que duerme allá. */
export class Fotos {
    otras: readonly Otra[] = [];
    private oyentes = new Set<() => void>();
    /** los hilos de todas (para saber de qué mundo es uno que aquí solo se nombra: web/mundo.ts, `seVeNombre`) */
    hilos(): HiloDeFoto[] { return this.otras.flatMap(m => m.hilos); }
    poner(otras: readonly Otra[]): void {
        this.otras = otras;
        for (const f of this.oyentes) f();
    }
    /** avisar cuando llegan fotos nuevas; devuelve con qué dejar de hacerlo */
    alCambiar(f: () => void): () => void {
        this.oyentes.add(f);
        return () => { this.oyentes.delete(f); };
    }
}
export const fotos = new Fotos();

/** Cada cuánto se repite lo que se muestra (ms): telar lo da por viejo a los 90 s. */
export const CADA = 30_000;

/** Lo que dice la página a telar: qué muestra. `enviar` es la API (cli.mirando); en las pruebas, de mentira. */
export class Mirador {
    /** un id por página abierta: dos pestañas del navegador dicen cada una lo suyo */
    readonly pagina = Math.random().toString(36).slice(2, 10);
    private dicho = '';
    private cuando = 0;

    constructor(private enviar: (pagina: string, hilo: string, maquina: string) => Promise<unknown>, private ahora = () => Date.now()) {}

    /** Decir lo que se muestra: al cambiar, o si pasaron CADA ms. `oculta`: la página no se ve (nada se muestra). */
    decir(que: string, oculta = false, forzar = false): boolean {
        const { hilo, maquina } = oculta ? { hilo: '', maquina: '' } : hiloDe(que);
        const clave = `${maquina}|${hilo}`;
        if (!forzar && clave === this.dicho && this.ahora() - this.cuando < CADA) return false;
        this.dicho = clave;
        this.cuando = this.ahora();
        void this.enviar(this.pagina, hilo, maquina).catch(() => undefined);
        return true;
    }
}

/** Si escribirle a un hilo cerrado (o archivado) de aquí lo abre: es el hilo de siempre de un agente residente que se
 *  abre cuando le llega algo (`residente` siempre o a-pedido en su agente.toml) y hay bus. Lo que se le escribe va
 *  como mensaje (como a uno de otra máquina) y su nodo lo abre con su conversación y se lo entrega: así el teléfono
 *  le escribe a un agente cerrado sin pasar antes por «retomar». Con `presencia = no`, o sin bus, no: lo de siempre. */
export function abreAlEscribir(h: Pick<JsonHilo, 'nombre' | 'vivo' | 'archivado'> | undefined,
    secciones: readonly JsonSeccion[], hayBus: boolean): boolean {
    if (!h || (h.vivo && !h.archivado) || !hayBus) return false;
    const s = secciones.find(x => x.grupo === 'agentes' && x.nombre === h.nombre);
    return !!s && (s.presencia ?? 'a-pedido') !== 'no';
}
