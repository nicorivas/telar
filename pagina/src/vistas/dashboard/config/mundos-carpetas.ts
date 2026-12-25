// Las carpetas de la raíz en ⚙ mundos: de qué mundo es cada una, y cambiarlo con un clic (`GET` y `POST /mundos/carpetas`,
// telar.mundos_carpetas). Una fila por carpeta y una columna por mundo:
//
//                    trabajo   personal
//   ▸ casa              ○         ◉
//   ▾ empresa           ◉         ○      dentro, empresa/norte/ de personal
//       norte           ○         ◉
//       sur             ◉         ○      de empresa/          ← tenue: no la nombra nadie, es de la de arriba
//   ▸ consultoria       ○         ○      sin mundo            ← en atención
//
// Un clic en un aro la pone en ese mundo, y deja de ser del que la tenía; un clic en la que rige la quita, y queda como la de
// arriba. La flecha abre lo que tiene adentro: una subcarpeta puede ser de otro mundo que la que la contiene (gana la ruta más
// larga). Lo de un agente que dice su mundo en su agente.toml solo se mira: se cambia ahí. Debajo, las rutas de los mundos que no
// son una carpeta de la raíz (absolutas, el comienzo de un nombre, las que aquí no están), con su ×.
//
// En el teléfono las columnas no caben: se elige el mundo arriba y cada carpeta dice si es suya, con ✓ o punto (como los agentes).

import * as cli from '../../../cli';
import { circulo } from '../../../componentes/circulo';
import { marcaUna } from '../../../componentes/elegir-una';
import { item } from '../../../componentes/item';
import { tintaMundo, type Mundo } from '../../../componentes/modos-mundos';
import { siNo } from '../../../componentes/si-no';
import { esc } from '../../../estilo';
import { I } from '../../../web/iconos';

type Carpeta = cli.JsonCarpetaMundo;

/** Lo que una orden lleva: la carpeta y el mundo. */
const par = (ruta: string, mundo: string): string => JSON.stringify([ruta, mundo]);

const total = (c: Carpeta): number => Object.values(c.unidades).reduce((a, n) => a + n, 0);

/** Si lo de una carpeta queda sin mundo: nadie la nombra, ni a una de más arriba. */
export const sinMundo = (c: Carpeta): boolean => !c.mundo;

/** Por qué es de su mundo, en palabras, para el final de la fila; y lo de otro mundo que tiene dentro. */
function decir(c: Carpeta): string {
    const por = c.por === 'heredada' ? `<span class="dim">de ${esc(c.de)}</span>` : c.por === 'agente' ? '<span class="dim">lo dice su agente.toml</span>'
        : c.mundo ? '' : '<span class="tono-atencion">sin mundo</span>';
    const dentro = c.dentro.slice(0, 2).map(d => `${esc(d.ruta)} de ${esc(d.mundo)}`).join(', ');
    const mas = c.dentro.length > 2 ? ` y ${c.dentro.length - 2} más` : '';
    return [por, dentro ? `<span class="dim">dentro, ${dentro}${mas}</span>` : ''].filter(Boolean).join('<span class="dim"> · </span>');
}

/** Qué hace un clic en ese mundo, para el globo; «» si no hay nada que hacer. */
function queHace(c: Carpeta, m: string): string {
    if (c.por === 'agente') return '';
    if (c.mundo !== m) return `clic: ${c.ruta}/ pasa a ser de ${m}${c.por === 'suya' ? `, y deja de ser de ${c.mundo}` : ''}`;
    return c.por === 'suya' ? `clic: deja de ser de ${m}; queda como la carpeta que la contiene` : '';
}

const flecha = (c: Carpeta, abierta: boolean): string => c.tiene
    ? `<button type="button" class="mc-abrir" aria-expanded="${abierta}" data-accion="carpeta-abrir" data-valor="${esc(c.ruta)}" title="${abierta ? 'cerrarla' : 'lo que tiene adentro'}"><span class="i">${abierta ? I.abierto : I.plegado}</span>${esc(c.nombre)}</button>`
    : `<span class="mc-abrir"><span class="i"></span>${esc(c.nombre)}</span>`;

/** Una carpeta: su nombre, su círculo en cada mundo y por qué. */
export function filaCarpeta(c: Carpeta, mundos: readonly Mundo[], hondo: number, abierta: boolean): string {
    const celda = (m: Mundo) => {
        const rige = c.mundo === m.clave;
        const ayuda = queHace(c, m.clave), clases = `mc-celda${rige ? ` si${c.por === 'suya' ? ' suya' : ''}` : ''}`;
        const marca = circulo(marcaUna(rige).circulo);
        return ayuda
            ? `<button type="button" class="${clases}"${tintaMundo(m)} aria-pressed="${rige}" aria-label="${esc(`${c.ruta}: ${m.nombre}`)}" data-accion="carpeta-mundo" data-valor="${esc(par(c.ruta, c.por === 'suya' && rige ? '' : m.clave))}" title="${esc(ayuda)}">${marca}</button>`
            : `<span class="${clases}"${tintaMundo(m)}>${c.por === 'agente' && !rige ? '' : marca}</span>`;
    };
    const n = total(c);
    return `<div class="ma-fila${sinMundo(c) ? ' mc-sin' : ''}" style="--hondo: ${hondo}">${flecha(c, abierta)}${mundos.map(celda).join('')}`
        + `<span class="mc-por">${decir(c)}</span><span class="dim" title="${n ? `${n} ${n === 1 ? 'unidad' : 'unidades'} (proyectos, documentos)` : ''}">${n || ''}</span></div>`;
}

/** Las carpetas abiertas, en su orden, cada una con qué tan adentro está. */
export function enOrden(hay: Record<string, Carpeta[]>, abiertas: ReadonlySet<string>, en = '', hondo = 0): { c: Carpeta; hondo: number; abierta: boolean }[] {
    return (hay[en] ?? []).flatMap(c => {
        const abierta = abiertas.has(c.ruta) && !!hay[c.ruta];
        return [{ c, hondo, abierta }, ...abierta ? enOrden(hay, abiertas, c.ruta, hondo + 1) : []];
    });
}

const QUE = {
    fuera: 'fuera de la raíz: es de esta máquina',
    prefijo: 'todo lo que empieza así',
    falta: 'esa carpeta no está en esta máquina',
} as const;

export interface PropsCarpetas { datos: cli.JsonCarpetasMundo; mundos: readonly Mundo[]; abiertas: ReadonlySet<string>;
    /** en el teléfono: el mundo elegido, y las pestañas para elegirlo */
    ver: string; elegir: string }

export function htmlCarpetas({ datos, mundos, abiertas, ver, elegir }: PropsCarpetas): string {
    const filas = enOrden(datos.carpetas, abiertas);
    const sin = (datos.carpetas[''] ?? []).filter(sinMundo).length;
    const h = [sin ? item({ titulo: sin === 1 ? '1 carpeta sin mundo' : `${sin} carpetas sin mundo`, inicio: [{ icono: I.alerta, tono: 'atencion' }],
        sufijo: [{ texto: 'lo suyo sale en todos los mundos', tono: 'tenue' }] }) : ''];
    h.push(`<div class="ma-grilla mc-grilla" style="--fijas: ${mundos.length}"><div class="ma-fila ma-cab"><span></span>`
        + mundos.map(m => `<span class="ma-modo mu-mundo"${tintaMundo(m)}>${esc(m.nombre)}</span>`).join('') + '<span></span><span></span></div>'
        + filas.map(f => filaCarpeta(f.c, mundos, f.hondo, f.abierta)).join('') + '</div>');
    // en el teléfono: el mundo arriba, y cada carpeta dice si es suya
    const m = mundos.find(x => x.clave === ver) ?? mundos[0];
    if (m) h.push(`<div class="ma-telefono">${elegir}${filas.map(({ c, hondo, abierta }) => {
        const si = c.mundo === m.clave, ayuda = queHace(c, m.clave);
        const va = par(c.ruta, si ? '' : m.clave);
        return `<div class="mc-telefono" style="--hondo: ${hondo}">${item({ ...ayuda ? { tituloHtml: siNo({ si, texto: c.nombre, accion: 'carpeta-mundo', valor: va }), accion: 'carpeta-mundo', datos: { valor: va } }
            : { titulo: c.nombre, inicio: [{ icono: si ? I.hecha : I.punto, tono: 'tenue' }] }, ayuda: ayuda || `${c.ruta}/: ${c.mundo ? `de ${c.mundo}` : 'sin mundo'}`,
            sufijo: [{ texto: si ? c.por === 'heredada' ? `de ${c.de}` : c.por === 'agente' ? 'su agente.toml' : '' : c.mundo || 'sin mundo', tono: c.mundo ? 'tenue' : 'atencion' }],
            fijas: c.tiene ? [{ accion: 'carpeta-abrir', icono: abierta ? I.abierto : I.plegado, ayuda: abierta ? 'cerrarla' : 'lo que tiene adentro', datos: { valor: c.ruta } }] : [] })}</div>`;
    }).join('')}</div>`);
    h.push(...datos.sueltas.map(s => item({ titulo: s.ruta, inicio: [{ icono: I.carpeta, tono: 'tenue' }], sufijo: [{ texto: `${s.mundo} · ${QUE[s.que]}`, tono: 'tenue' }],
        fijas: [{ accion: 'carpeta-suelta', icono: I.cerrar, ayuda: `quitarla de ${s.mundo}`, datos: { valor: par(s.ruta, s.mundo) } }] })));
    return h.join('');
}
