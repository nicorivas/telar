// Lo que quedó detenido sin que nada lo diga, como avisos de la franja (web/avisos.ts):
// - una cadena de mensajes entre hilos que un freno cortó (telar.cadenas). No es una decisión de la persona: la retoma el
//   hilo que la empezó. Se dice para que ella sepa y pueda reanudarla (la lee dashboard/tactica.ts);
// - un hilo detenido en la pregunta de Claude Code de confiar en una carpeta, antes de arrancar: mientras nadie la
//   conteste no hace nada, y sin ganchos no avisaba (telar.confiar lo marca; lo lee web/vigia.ts con los hilos).
// Sin aviso, un «listo» retenido dejó horas a un hijo y a su padre esperándose, y un hijo esperó tres horas una pregunta
// que nadie veía. Por eso esto va en la franja.
//
// Sin DOM ni red: arma los avisos con lo que ya se leyó. Lo prueba `npm run prueba:avisos`.

import type { JsonHilo, JsonMensajeBus } from '../cli';
import type { Aviso } from './avisos';
import { I } from './iconos';

/** Cuánto se dice en la franja una cadena cortada (ms): pasado eso, queda solo en ⚙ › mensajes. */
export const CORTADA_RECIENTE = 24 * 3600 * 1000;

/** Los avisos de las cadenas cortadas en las últimas horas, uno por cadena (el que se insiste no suma otro), de los
 *  mensajes retenidos (`/mensajes?retenidos=true`): entre quiénes, por qué y quién la retoma. La que siguió sola
 *  (`retomada`) no se dice. `reanudar` suelta los suyos, del más viejo al más nuevo. No es una decisión: no pide nada. */
export function avisosCortadas(lista: readonly JsonMensajeBus[], reanudar: (ids: string[]) => void, ahora = Date.now()): Aviso[] {
    const cadenas = new Map<string, JsonMensajeBus[]>();
    for (const m of lista) {
        if (m.retomada || !(ahora - Date.parse(m.creado) < CORTADA_RECIENTE)) continue;
        // uno retenido por un telar de antes no dice su cadena: es una por sí solo
        const clave = `cadena:${m.cadena?.id ?? m.id}`;
        cadenas.set(clave, [...cadenas.get(clave) ?? [], m]);
    }
    return [...cadenas].map(([clave, suyos]) => {
        const m = suyos[suyos.length - 1];
        const empezo = m.cadena?.empezo;
        const motivo = String(m.motivo ?? '').trim().replace(/[.]$/, '');
        return {
            clave, nivel: 'aviso' as const, icono: I.pausa, conConexion: true, cuando: 'hace' as const, desde: Date.parse(m.creado),
            texto: `cadena cortada: «${m.de}» → «${m.para}»`,
            detalle: `${motivo ? `${motivo[0].toUpperCase()}${motivo.slice(1)}. ` : ''}`
                + `${suyos.length === 1 ? 'Quedó un mensaje sin entregar' : `Quedaron ${suyos.length} mensajes sin entregar`}`
                + `${empezo ? `; lo sabe «${empezo}», que la empezó y puede retomarla.` : '.'}`,
            hacer: 'No hace falta que hagas nada. Si quieres que siga, reanúdala: sale lo que quedó, con la cuenta en cero.',
            acciones: [{ id: 'reanudar', texto: 'reanudarla', ayuda: `entregar lo que quedó retenido a «${m.para}»`, hacer: () => reanudar(suyos.map(x => x.id)) }],
        };
    });
}

/** Los avisos de los hilos de aquí detenidos en la pregunta de confiar en una carpeta (`espera.clase` «confiar»), uno
 *  por hilo: cuál, qué pide y qué hacer. `ir` lleva al hilo. Nunca la contesta: es de la persona. */
export function avisosConfiar(hilos: readonly JsonHilo[], ir: (hilo: string) => void): Aviso[] {
    return hilos.filter(h => h.vivo && !h.remoto && h.atencion === 'espera' && h.espera?.clase === 'confiar').map(h => {
        const desde = h.atencion_desde ? Date.parse(h.atencion_desde) : NaN;
        return {
            clave: `confiar:${h.nombre}`, nivel: 'aviso' as const, icono: I.carpeta, conConexion: true, cuando: 'hace' as const,
            desde: Number.isNaN(desde) ? undefined : desde,
            texto: `«${h.nombre}» espera que confíes en una carpeta`,
            detalle: `${(h.espera?.pide || 'Claude Code pregunta si confías en una carpeta antes de arrancar').replace(/[.]?$/, '.')} `
                + 'Mientras nadie la conteste, el hilo no hace nada.',
            hacer: 'Ve al hilo y contesta la pregunta de Claude Code (si es el worktree de su rama, «Yes, add it»). telar no la contesta: es tuya.',
            ir: { texto: `el hilo ${h.nombre}`, hacer: () => ir(h.nombre) },
        };
    });
}
