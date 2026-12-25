// El sistema de diseño entero, en su orden, y lo que se calcula de él: qué usa a qué, y qué queda debido. Cada nivel en su
// archivo; la forma de una ficha, en tipos.ts; cómo se escribe, en docs/diseno.md.

import { esc } from '../../estilo';
import type { ClaveNivel, Ficha, Nivel } from './tipos';
import * as fundamentos from './fundamentos';
import * as elementos from './elementos';
import * as componentes from './componentes';
import * as conjuntos from './conjuntos';
import * as vistas from './vistas';
import * as taller from './taller';

export type { ClaveNivel, Ficha, Nivel } from './tipos';

/** La página del sistema entero. */
export const RAIZ = {
    nombre: 'el sistema de diseño',
    abre: [
        'telar se construye de abajo arriba. Primero la materia, después lo que tiene función, después lo que dice algo entero, lo que lo sostiene '
            + 'y, al final, lo que se abre. Son cinco niveles. Cada uno se hace con los de abajo y no sabe nada de los de arriba.',
        'Lo que está aquí rige. Lo que se prueba, lo que se descartó y lo que falta están en el [taller](#taller), fuera de la casa.',
    ],
};

const PARTES = [fundamentos, elementos, componentes, conjuntos, vistas, taller];

/** Los niveles, de abajo arriba; el taller, al final y aparte. */
export const NIVELES: readonly Nivel[] = PARTES.map(p => p.NIVEL);
/** Todas las páginas, por nivel y en el orden de la lista. */
export const FICHAS: readonly Ficha[] = PARTES.flatMap(p => p.FICHAS);

const POR_CLAVE = new Map(FICHAS.map(f => [f.clave, f]));
export const ficha = (clave: string): Ficha | undefined => POR_CLAVE.get(clave);
export const nivel = (clave: string): Nivel | undefined => NIVELES.find(n => n.clave === clave);
export const delNivel = (clave: ClaveNivel): Ficha[] => FICHAS.filter(f => f.nivel === clave);
/** La altura de un nivel: lo de más abajo, 0. */
export const altura = (clave: ClaveNivel): number => NIVELES.findIndex(n => n.clave === clave);

/** Las páginas del orden que usan esta sin nada de por medio. Lo del taller no cuenta: no rige. */
export const usadaEn = (clave: string): Ficha[] => FICHAS.filter(f => f.nivel !== 'taller' && f.hecho.includes(clave));

/** Las reglas rotas que se conocen. */
export const deudas = (): { en: Ficha; de: Ficha; por: string }[] =>
    FICHAS.flatMap(f => (f.deudas ?? []).map(d => ({ en: f, de: POR_CLAVE.get(d.de)!, por: d.por })));

/** Un texto de una ficha, en HTML: `código`, **negrita** y [enlaces](#clave). */
export const texto = (t: string): string => esc(t)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/\[([^\]]+)\]\(#([a-z0-9/-]+)\)/g, '<a href="#$2">$1</a>');
