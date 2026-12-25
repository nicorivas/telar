// Lo que telar no responde a tiempo, en la franja de avisos (web/avisos.ts): un solo aviso, con todo lo que no llegó, en vez
// de una línea roja en cada pantalla que lo pidió. Lo escucha en cli.ts (`alLeerse`) y lo pone web/vigia.ts.
//
// Solo lo que se pasó de tiempo: si no hay red o telar no corre, lo dice el aviso de la conexión (y este se calla,
// `conConexion`); y una lectura de los hilos que no llega es justo lo que ese aviso mira. Se va cuando lo que faltaba
// llega, o si nadie lo vuelve a pedir en un rato (la persona se fue de esa pantalla).

import type { Aviso } from './avisos';
import { I } from './iconos';

/** lo que no se vuelve a pedir en este rato deja de decirse (ms): más que lo que tarda en fallar otra vez */
export const OLVIDO = 3 * 60 * 1000;

/** cómo se llama lo que se pide, para la persona; de lo demás se dice la ruta */
const NOMBRES: Record<string, string> = {
    '/proyectos': 'los proyectos', '/objetos/tarea:': 'los pendientes', '/hoy': 'el día', '/esperas': 'lo que te espera',
    '/agentes': 'los agentes', '/fechas': 'las fechas', '/periodicos': 'los procesos periódicos', '/notas': 'las notas', '/config': 'la configuración',
    '/ventanas': 'las ventanas de los módulos', '/espejos': 'las otras máquinas',
};
const nombre = (ruta: string) => NOMBRES[ruta] ?? decodeURI(ruta).replace(/^\//, '');

export class Tarda {
    private readonly faltan = new Map<string, { desde: number; ultima: number }>();

    /** Cómo le fue a una lectura. Devuelve si cambió lo que falta. */
    leida(ruta: string, sinRespuesta?: 'tiempo' | 'red', ahora = Date.now()): boolean {
        if (!sinRespuesta) return this.faltan.delete(ruta);
        if (sinRespuesta !== 'tiempo' || ruta === '/hilos') return false;
        this.faltan.set(ruta, { desde: this.faltan.get(ruta)?.desde ?? ahora, ultima: ahora });
        return true;
    }

    /** El aviso de ahora, o nada si todo llega. */
    aviso(ahora = Date.now()): Aviso | undefined {
        for (const [k, f] of this.faltan) if (ahora - f.ultima > OLVIDO) this.faltan.delete(k);
        if (!this.faltan.size) return undefined;
        return { clave: 'tarda', nivel: 'aviso', icono: I.alerta, conConexion: true, texto: 'telar tarda en responder',
            desde: Math.min(...[...this.faltan.values()].map(f => f.desde)),
            detalle: `No llegó a tiempo: ${[...this.faltan.keys()].map(nombre).join(', ')}. Lo que se ve es lo último que se supo.`,
            hacer: 'La pantalla que lo muestra lo vuelve a pedir sola. Si sigue, mira la carga de la máquina donde corre telar serve.' };
    }
}
