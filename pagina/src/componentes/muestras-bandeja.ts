// La bandeja de la barra de hilos en /componentes (vistas/hilos-bandeja.ts): las escenas de `#barra/ver/<escena>[/todos]`, la
// página entera, como la vería la persona. Todo inventado: nada de aquí es de nadie.

import type * as cli from '../cli';
import type { HiloDeFoto } from '../vistas/hilos';
import type { DeBandeja, DecisionDeHilo, PorQue } from '../vistas/hilos-bandeja';
import { hiloJson, hace } from './muestras';

const depto = (nombre: string, tipo: string, icono: string) => ({ ruta: `proyectos/${nombre.toLowerCase().replace(/\W+/g, '-')}`, nombre, tipo, icono });
const FARO = depto('Faro del norte', 'proyecto', 'tabla'), MOLINO = depto('Molino de viento', 'obra', 'chispa'), MUELLE = depto('Muelle nuevo', 'negocio', 'etiqueta'),
    HUERTO = depto('Huerto', 'iniciativa', 'casa'), RIOS = depto('Ríos del sur', 'experimento', 'chispa'), LUZ = depto('Lámpara nueva', 'idea', 'razonamiento'),
    TALLER = depto('Taller', 'negocio', 'etiqueta'), LIBROS = depto('Biblioteca', 'proyecto', 'tabla'), SUR = depto('Viaje al sur', 'iniciativa', 'casa');

const quieto: Partial<cli.JsonHilo> = { atencion: 'ninguna', bandeja: { estado: 'quieto', por: [] } };
const trabaja: Partial<cli.JsonHilo> = { atencion: 'trabajando', bandeja: { estado: 'trabaja', por: [] } };
const espera = (por: PorQue): Partial<cli.JsonHilo> => ({ bandeja: { estado: 'espera', por: [por] } satisfies DeBandeja,
    atencion: por === 'respuesta' ? 'termino' : por === 'decision' || por === 'escrito' ? 'ninguna' : 'espera', sin_ver: por === 'respuesta' });

/** Uno que planteó estas decisiones (lo que viaja con su bandeja: telar.bandeja.resumen). */
const decide = (...decisiones: DecisionDeHilo[]): Partial<cli.JsonHilo> => ({ ...espera('decision'), bandeja: { estado: 'espera', por: ['decision'], decisiones } });
const enDias = (n: number): string => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
export const DECISIONES_MUESTRA: DecisionDeHilo[] = [
    { direccion: 'pregunta:casa/puerta', titulo: '¿De qué color va la puerta del faro?', sobre: 'tarea:T12', vence: enDias(1) },
    { direccion: 'pregunta:casa/escalera', titulo: '¿Se cambia la escalera antes del invierno?', sobre: 'tarea:T15', vence: '' },
];

/** De fábrica, nada espera: unos trabajan y los demás terminaron. */
const hilos = (cambios: Record<string, Partial<cli.JsonHilo>> = {}): cli.JsonHilo[] => [
    hiloJson('Oficina', { agente: 'oficina', actividad: hace(18), ...quieto }),
    hiloJson('Archivista', { agente: 'archivista', actividad: hace(3), ...trabaja }),
    hiloJson('Cartero', { agente: 'cartero', actividad: hace(55), ...quieto }),
    hiloJson('Faro', { proyecto: FARO, de_unidad: true, prioridad: 1, actividad: hace(30), ...quieto }),
    hiloJson('Techo del faro', { proyecto: FARO, padre: 'Faro', actividad: hace(6), ...quieto }),
    hiloJson('Lente', { proyecto: FARO, padre: 'Faro', actividad: hace(2), ...trabaja }),
    hiloJson('Pintura', { proyecto: FARO, padre: 'Faro', actividad: hace(60 * 7), ...quieto }),
    hiloJson('Molino', { proyecto: MOLINO, de_unidad: true, prioridad: 2, actividad: hace(4), ...trabaja }),
    hiloJson('Aspas', { proyecto: MOLINO, padre: 'Molino', actividad: hace(9), ...trabaja }),
    hiloJson('Muelle', { proyecto: MUELLE, de_unidad: true, prioridad: 2, actividad: hace(20), ...quieto }),
    hiloJson('Huerto', { proyecto: HUERTO, de_unidad: true, actividad: hace(60 * 30), ...quieto }),
    hiloJson('Ríos', { proyecto: RIOS, de_unidad: true, prioridad: 3, actividad: hace(60 * 26), ...quieto }),
    hiloJson('Cuencas', { proyecto: RIOS, padre: 'Ríos', actividad: hace(60 * 27), ...quieto }),
    hiloJson('Lámpara', { proyecto: LUZ, de_unidad: true, actividad: hace(60 * 5), ...quieto }),
    hiloJson('Taller', { proyecto: TALLER, de_unidad: true, actividad: hace(60 * 31), ...quieto }),
    hiloJson('Estantes', { proyecto: LIBROS, actividad: hace(60 * 48), ...quieto }),
    hiloJson('Viaje al sur', { proyecto: SUR, de_unidad: true, actividad: hace(60 * 50), ...quieto }),
    hiloJson('Apuntes', { sin_proyecto: true, relativa: 'docs', actividad: hace(60 * 2), ...quieto }),
    hiloJson('Notas del viaje', { sin_proyecto: true, vinculado: false, relativa: '.', actividad: hace(60 * 9), ...quieto }),
    hiloJson('Mudanza', { archivado: true, vivo: false, actividad: hace(60 * 24 * 5) }),
    hiloJson('Cuaderno', { archivado: true, vivo: false, actividad: hace(60 * 24 * 9) }),
].map(h => ({ ...h, ...cambios[h.nombre] }));

const secciones: cli.JsonSeccion[] = ['Oficina', 'Archivista', 'Cartero'].map(nombre =>
    ({ clave: `agente:${nombre.toLowerCase()}`, nombre, hilos: [nombre], home: true, grupo: 'agentes' }));

export interface EscenaBandeja {
    nombre: string;
    hilos: cli.JsonHilo[];
    secciones: cli.JsonSeccion[];
    otras: { nombre: string; en_linea: boolean; edad: number; hilos: HiloDeFoto[] }[];
    /** las cabeceras abiertas que de fábrica van plegadas */
    abiertas?: string[];
    /** la carpeta del agente con que se habla en el mundo puesto */
    interlocutores?: string[];
}
const otras: EscenaBandeja['otras'] = [{ nombre: 'servidor', en_linea: true, edad: 20, hilos: [
    { nombre: 'Riego', vivo: true, atencion: 'trabajando', relativa: 'proyectos/huerto', proyecto: HUERTO, bandeja: { estado: 'trabaja', por: [] } }] as HiloDeFoto[] }];
const conEspera = { 'Techo del faro': espera('respuesta'), Muelle: espera('permiso') };

export const ESCENAS_BANDEJA: Record<string, EscenaBandeja> = {
    nada: { nombre: 'nada pendiente', hilos: hilos(), secciones, otras },
    esperan: { nombre: 'dos esperan', hilos: hilos(conEspera), secciones, otras },
    quietos: { nombre: 'los quietos, abiertos', hilos: hilos(conEspera), secciones, otras, abiertas: ['__quietos'] },
    porques: { nombre: 'por qué espera cada uno', secciones, otras,
        hilos: hilos({ ...conEspera, Huerto: espera('decision'), Lámpara: espera('escrito'), Apuntes: espera('pregunta') }) },
    // lo que espera cada uno, en su línea tenue: dos decisiones (la primera, «+1»), una respuesta sin ver, un permiso con lo
    // que pide, algo escrito y una decisión de un telar de antes (sin títulos)
    queespera: { nombre: 'qué espera cada uno, debajo', secciones, otras,
        hilos: hilos({ Faro: decide(...DECISIONES_MUESTRA), 'Techo del faro': espera('respuesta'),
            Muelle: { ...espera('permiso'), espera: { clase: 'permiso', pide: 'Bash: npm run build' } }, Lámpara: espera('escrito'), Huerto: espera('decision') }) },
    interlocutor: { nombre: 'el interlocutor, y otro agente que espera', secciones, otras, interlocutores: ['oficina'],
        hilos: hilos({ ...conEspera, Cartero: espera('decision') }) },
};
