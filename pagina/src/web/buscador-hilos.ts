// Las dos fuentes de ⌘K que da la página misma (web/buscador.ts): los hilos (los de aquí y los de las fotos de las otras
// máquinas) y los agentes residentes. Salen de lo que la página ya tiene (el modelo, las fotos de la barra); abrir uno es
// lo de un clic en la barra.
//
// Solo lo del mundo puesto (web/mundo.ts, `seVe` y `agentesQueSeVen`), en todos los modos, y con ambos, todo: ⌘K se abre en
// cualquier momento a la vista de quien mire la pantalla (el 23-nov, en todo y en el trabajo, nombraba a un agente del
// mundo personal). Lo prueba `npm run prueba:barra`.

import * as cli from '../cli';
import { modelo } from '../modelo';
import { I } from './iconos';
import * as mundo from './mundo';
import type { Fuente } from './buscador';
import type { HiloDeFoto } from '../vistas/hilos';

/** Lo que las fuentes necesitan de la página: las fotos de las otras máquinas, cómo se muestra un hilo y cómo se manda una
 *  orden (las pruebas lo cambian). */
export interface DeLaPagina {
    otras: () => readonly { nombre: string; hilos: readonly HiloDeFoto[] }[];
    mostrar: (hilo: string) => unknown;
    orden: (orden: string, arg?: unknown) => unknown;
}

const recencia = (iso?: string | null) => {
    const t = iso ? Date.parse(iso) : NaN;
    return Number.isNaN(t) ? 0 : Math.max(0, 100 - (Date.now() - t) / 3600000);   // 100 recién, 0 hace 4 días o más
};

/** Un hilo o un agente como lo nombra ⌘K: su nombre, su ícono, lo que dice al lado y su peso (sin nada escrito, el
 *  orden: más alto, primero). Lo usan ⌘K y el selector de la barra de mensaje (web/mensaje.ts): el mismo orden y los
 *  mismos íconos en los dos. */
export interface Nombrado { nombre: string; titulo: string; icono: string; detalle: string; peso: number }
export type HiloNombrado = Nombrado & { hilo: cli.JsonHilo };
export type AgenteNombrado = Nombrado & { seccion: cli.JsonSeccion; suyo?: cli.JsonHilo };

const legible = (r?: string) => (r && !r.startsWith('..') ? r : '');

/** Los hilos del mundo puesto, de esta máquina (y los de otra que el modelo ya trae), sin los de un agente: van en los
 *  agentes. Los usan ⌘K y la barra de mensaje. */
export function hilosNombrados(): HiloNombrado[] {
    // (y sin una carpeta que desde aquí se ve como «../..»)
    const deAgentes = new Set(modelo.secciones.filter(x => x.grupo === 'agentes').map(x => x.nombre));
    return modelo.hilos.filter(h => !deAgentes.has(h.nombre) && (!h.agente || cli.nombreVisible(h) !== h.agente) && mundo.seVe(h.mundo)).map(h => ({
        hilo: h, nombre: h.nombre, titulo: cli.nombreVisible(h), icono: h.archivado ? I.archivar : h.vivo ? I.lleno : I.vacio,
        detalle: [legible(h.relativa), h.remoto ? `en ${h.remoto}` : h.dueno ? `de ${h.dueno}` : '', h.archivado ? 'archivado' : !h.vivo ? 'sin ventana' : ''].filter(Boolean).join(' · '),
        peso: (h.archivado ? 0 : h.vivo ? 50 : 20) + recencia(h.actividad || h.atencion_desde) / 2,
    }));
}

/** Los agentes residentes que se nombran con el mundo puesto (web/mundo.ts, `agentesQueSeVen`). */
export function agentesNombrados(): AgenteNombrado[] {
    const vistos = mundo.agentesQueSeVen(modelo.secciones.filter(s => s.grupo === 'agentes'), modelo.hilos);
    return vistos.map(s => {
        const suyo = modelo.hilos.find(h => h.nombre === s.nombre);
        return { seccion: s, suyo, nombre: s.nombre, titulo: s.nombre, icono: I.agente, detalle: suyo?.vivo ? 'su hilo, abierto' : 'su casa', peso: suyo?.vivo ? 60 : 30 };
    });
}

/** El orden de ⌘K sin nada escrito: el peso, más alto primero. */
export const porPeso = <T extends { peso: number }>(xs: T[]): T[] => [...xs].sort((a, b) => b.peso - a.peso);

export function fuentes(d: DeLaPagina): Fuente[] {
    return [{
        clave: 'hilos', nombre: 'hilos', orden: 1, color: 'azul',
        resultados: () => {
            const deAgentes = new Set(modelo.secciones.filter(x => x.grupo === 'agentes').map(x => x.nombre));
            const aqui = hilosNombrados().map(({ hilo: h, titulo, icono, detalle, peso }) => ({
                titulo, icono, detalle, claves: h.nombre, peso,
                abrir: () => (h.archivado || !h.vivo ? d.orden('telar.retomar', { hilo: h.nombre }) : d.mostrar(h.nombre)),
            }));
            // los de las otras máquinas, de su foto: se leen y se les escribe por el bus
            const ya = new Set(modelo.hilos.map(h => `${h.remoto ?? ''}|${h.nombre}`));
            const otras = d.otras().flatMap(m => m.hilos.filter(x => x.vivo && !ya.has(`${m.nombre}|${x.nombre}`) && !deAgentes.has(x.nombre) && mundo.seVe(x.mundo)).map(x => ({
                titulo: x.nombre, icono: I.remoto, detalle: [legible(x.relativa), `en ${m.nombre}`].filter(Boolean).join(' · '), peso: 35,
                abrir: () => d.orden('telar.irRemoto', `${m.nombre}|${x.nombre}`),
            })));
            return [...aqui, ...otras];
        },
    }, {
        clave: 'agentes', nombre: 'agentes', orden: 2, color: 'violeta',
        resultados: () => agentesNombrados().map(({ seccion: s, suyo, titulo, icono, detalle, peso }) => ({
            titulo, icono, detalle, peso,
            abrir: () => (suyo?.vivo ? d.mostrar(s.nombre) : d.orden('telar.seccion', s.clave)),
        })),
    }];
}
