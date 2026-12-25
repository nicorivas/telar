// Los grupos de una sección de ⚙: cada uno es la sección de lista de la casa (componentes/seccion.ts), y se pliega. Cómo
// quedó cada uno se recuerda en este navegador, con uno solo para toda la configuración: quien arma un grupo dice su clave
// (`terminal:ancho`), y el clic en la cabecera lo atiende configuracion.ts, que repinta.

import { esc } from '../../../estilo';
import { Plegado, seccion, submenu, type PropsSeccion, type PropsSubmenu } from '../../../componentes/seccion';
import { siNo } from '../../../componentes/si-no';
import { enNavegador } from '../../../web/memoria';

const plegado = new Plegado(() => enNavegador, 'telar.config.grupos');

/** La acción de la cabecera de un grupo. */
export const PLEGAR = 'config-plegar';

export interface PropsGrupo extends Omit<PropsSeccion, 'abierta' | 'accion' | 'datos'> {
    /** empieza plegado (lo que casi nunca se mira) */
    plegado?: boolean;
}

export const grupo = ({ plegado: empieza, ...p }: PropsGrupo): string =>
    seccion({ ...p, abierta: plegado.abierta(p.clave, !empieza), accion: PLEGAR, datos: { valor: p.clave } });

/** Un grupo dentro de otro (lo de cada mundo, en los ajustes de los mundos): la flecha en la columna de los íconos. */
export const subgrupo = ({ plegado: empieza, ...p }: Omit<PropsSubmenu, 'abierta' | 'accion' | 'datos' | 'ranuras'> & { plegado?: boolean }): string =>
    submenu({ ranuras: 1, ...p, abierta: plegado.abierta(p.clave, !empieza), accion: PLEGAR, datos: { valor: p.clave } });

/** Varias que se prenden cada una por su lado (los modos de un mundo, las pestañas de un modo): su «sí o no» (si-no.ts),
 *  una tras otra, en la columna de los nombres; bajan si no caben. `nula`: una que no rige de todos modos, apagada. */
export const varias = (nombre: string, accion: string, opciones: { valor: string; texto: string; si: boolean; ayuda?: string; nula?: boolean }[]): string =>
    `<div class="config-varias" role="group" aria-label="${esc(nombre)}">`
    + opciones.map(o => siNo({ si: o.si, texto: o.texto, accion, valor: o.valor, ayuda: o.ayuda, clases: o.nula ? ['nula'] : [] })).join('') + '</div>';

export const alternar = (clave: string): void => plegado.alternar(clave);

/** Abrirlo, si está plegado (algo que se acaba de crear adentro). */
export const abrirGrupo = (clave: string): void => { if (!plegado.abierta(clave, true)) plegado.alternar(clave); };
