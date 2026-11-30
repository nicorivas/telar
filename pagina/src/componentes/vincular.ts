// Vincular una lectura a una nota (la ficha de una lectura, vistas/dashboard/leer.ts): la ventana donde se arma el
// vínculo, y la frase con que se lee uno hecho (la sección «vínculos» de la ficha). Un vínculo es una arista del grafo de
// conocimiento, de la lectura a una nota de la casa, con su tipo y su porqué (`lecturas vincular ID '{nota,tipo,porque}'`).
// Se lee como una frase, en este orden, y así se arma:
//
//      esta lectura → [tipo de relación] → [la nota], porque [la razón]
//
// La ventana (`ventana()`, abierta con `abrirVentana`; en el teléfono, la pantalla entera) tiene dos variantes, que el
// catálogo muestra lado a lado (/componentes#vincular). La que va en la página es **la frase** (`'frase'`):
//
//   ┌────────────────────────────────────────────────────────────┐
//   │ vincular esta lectura                                       │
//   │ esta lectura  ● complementa · amplía con lo que le falta  ⌄ │  cada parte de la frase es un campo de la casa
//   │ a la nota     El eslabón más lento manda                  ⌄ │  (campo-editable: etiqueta y valor; ⌄ abre su
//   │ porque        ┃los casos del modelo son la versión…          │  lista, el porqué se escribe aquí mismo)
//   │               se apoya en «el modelo sigue sin decidir…»    │
//   │ LA NOTA ─────────────────────────────────────────────────── │  la nota destino, rotulada: de quién es el texto
//   │ El eslabón más lento manda                                  │
//   │ notas/obra/eslabones.md ↗                                   │
//   │ Acelerar una parte de un proceso no acelera el proceso…     │  su comienzo: tenue, cortado, en la letra de telar
//   │ ya tiene 23 conexiones en el grafo                          │
//   │──────────────────────────────────────────────────────────── │
//   │                                 ⏎ vincular  │  ⎋ cancelar   │
//   └────────────────────────────────────────────────────────────┘
//
// La otra, **el formulario** (`'formulario'`), es lo de siempre ordenado: arriba la frase que se arma en vivo (la ayuda
// de la ventana), después la nota y después «el vínculo» con sus campos («relación», «por qué»). Quedó en el catálogo para
// compararla: la frase gana porque el orden de los campos es el de la frase, y la nota pasa a ser lo que es, el contexto
// del destino, y no lo primero que se lee.
//
// Las reglas: una sola letra (la de telar) en toda la ventana, del mismo tamaño; lo que distingue es el color (el del
// tipo, en su campo y en el botón) y el ícono; una idea por bloque (la frase; la nota); cada bloque con su título.
// Es puro: da el HTML de un estado. Abrirla, elegir y mandar lo hace vistas/dashboard/vincular.ts; sus estilos,
// media/css/vincular.css.

import type * as cli from '../cli';
import { esc } from '../estilo';
import { C, I } from '../web/iconos';
import { cancelar, pieBotones, type Boton } from './boton';
import { campoFila, campos, type Campo } from './campo-editable';
import { circulo } from './circulo';
import { item } from './item';
import { ventana, type PropsVentana } from './ventana';

export type VarianteVincular = 'frase' | 'formulario';

/** Lo que se sabe de la nota destino, cuando llega (leer.ts la lee: su documento y el grafo). */
export interface NotaDestino {
    /** su ruta desde la raíz del repositorio (el destino de la arista) */
    ruta: string;
    titulo: string;
    /** su comienzo, ya en HTML (markdown simple); vacío si no tiene texto; undefined mientras se lee */
    comienzo?: string;
    /** cuántas conexiones tiene ya en el grafo; undefined si no se sabe */
    conexiones?: number;
}

export interface EstadoVincular {
    variante?: VarianteVincular;
    /** la nota destino; sin ella, la ventana pide elegirla */
    nota?: NotaDestino;
    tipo: string;
    porque: string;
    /** el vocabulario de tipos que trae la ficha (`tipos`): el color y lo que es cada uno */
    tipos: cli.JsonTipoArista[];
    /** la frase del texto en que se apoya (la de una propuesta) */
    ancla?: string;
    /** ya está vinculada: la ventana la edita (vincular de nuevo la reemplaza) y se puede quitar */
    vinculada?: boolean;
    /** lo que se está mandando: su botón gira y los demás esperan */
    enCurso?: 'vincular' | 'quitar';
    /** por qué no se pudo (lo que dijo telar), en el color de peligro, sobre el pie */
    falla?: string;
}

const tipoDe = (tipos: cli.JsonTipoArista[], t: string) => tipos.find(x => x.tipo === t);
/** El color de un tipo: el de su vocabulario, o violeta (el de los vínculos en el resto de la página). */
export const colorTipo = (tipos: cli.JsonTipoArista[], t: string): string => tipoDe(tipos, t)?.color || C.agente;

/** Lo que le falta para vincular, en palabras («la relación y el porqué»); '' si nada. */
export function falta(e: Pick<EstadoVincular, 'nota' | 'tipo' | 'porque'>): string {
    const xs = [e.nota ? '' : 'la nota', e.tipo ? '' : 'la relación', e.porque.trim() ? '' : 'el porqué'].filter(Boolean);
    return xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}` : xs[0] ?? '';
}

/** El tipo, en su color, con su círculo lleno: la parte de la frase que dice cómo se relacionan. */
const tipoHtml = (tipos: cli.JsonTipoArista[], t: string) =>
    `<span class="vinc-tipo" style="--c: var(--${esc(colorTipo(tipos, t))})">${circulo({ lleno: 1, tam: 'chico' })} ${esc(t)}</span>`;

/** La frase de un vínculo, en una línea de HTML: «esta lectura ● complementa El eslabón…, porque …». Es la misma en la
 *  ventana (la variante formulario, arriba) y en la sección «vínculos» de la ficha, con un vínculo hecho. Lo que falta,
 *  tenue y entre corchetes: «[la relación]». `sujeto: false`, sin «esta lectura»; `nota: false`, sin la nota (lo que
 *  propone la ficha, en la tarjeta de esa nota, que ya lleva su título). */
export function frase(e: Pick<EstadoVincular, 'nota' | 'tipo' | 'porque' | 'tipos'>, o: { sujeto?: boolean; nota?: boolean } = {}): string {
    const hueco = (t: string) => `<span class="vinc-hueco">[${esc(t)}]</span>`;
    const tipo = e.tipo ? tipoHtml(e.tipos, e.tipo) : hueco('la relación');
    const nota = o.nota === false ? '' : e.nota ? ` <span class="vinc-nota">${esc(e.nota.titulo || e.nota.ruta)}</span>` : ` ${hueco('la nota')}`;
    const porque = e.porque.trim() ? `<span class="vinc-porque">${esc(e.porque.trim())}</span>` : hueco('la razón');
    return `<span class="vinc-frase">${o.sujeto === false ? '' : '<span class="vinc-sujeto">esta lectura</span> '}${tipo}${nota}`
        + `<span class="vinc-coma">, porque</span> ${porque}</span>`;
}

/** Los campos de la frase: el tipo (lista), la nota (lista: el buscador de notas) y el porqué (aquí mismo). Sus etiquetas
 *  dicen la frase («esta lectura», «a la nota», «porque») o, en el formulario, lo que es cada uno. */
function camposDe(e: EstadoVincular, comoFrase: boolean): string {
    const t = tipoDe(e.tipos, e.tipo);
    const campoTipo: Campo = { clave: 'tipo', nombre: comoFrase ? 'esta lectura' : 'relación', tipo: 'lista', vacio: 'elegir cómo se relaciona' };
    const campoNota: Campo = { clave: 'nota', nombre: comoFrase ? 'a la nota' : 'con la nota', tipo: 'lista', vacio: 'elegir la nota' };
    const tipo = e.tipo
        ? `${tipoHtml(e.tipos, e.tipo)}${t?.que ? ` <span class="vinc-que">· ${esc(t.que.replace(/`/g, ''))}</span>` : ''}`
        : '<span class="vinc-elegir">elegir cómo se relaciona</span>';
    const nota = e.nota ? `<span class="vinc-nota">${esc(e.nota.titulo || e.nota.ruta)}</span>` : '<span class="vinc-elegir">elegir la nota</span>';
    const filas = [
        campoFila({ campo: campoTipo, valor: e.tipo, html: tipo }).replace('class="campo ', `class="campo vinc-campo-tipo${e.tipo ? '' : ' vacio'} `),
        campoFila({ campo: campoNota, valor: e.nota?.ruta ?? '', html: nota }).replace('class="campo ', `class="campo vinc-campo-nota${e.nota ? '' : ' vacio'} `),
    ];
    if (!comoFrase) filas.reverse();
    // el porqué: un campo de texto de varias líneas, siempre abierto (es lo que más se escribe); ⏎ vincula
    const color = e.tipo ? colorTipo(e.tipos, e.tipo) : 'acento';
    const ancla = e.ancla ? `<div class="vinc-ancla" title="la frase del texto en que se apoya la propuesta">se apoya en «${esc(e.ancla.replace(/`/g, ''))}»</div>` : '';
    filas.push(`<div class="campo tipo-texto vinc-campo-porque editando" data-campo="porque"><span class="campo-etiqueta">${comoFrase ? 'porque' : 'por qué'}</span>`
        + `<span class="campo-valor"><textarea class="vinc-porque-campo" data-vinc-porque rows="2" spellcheck="true" aria-label="por qué se relacionan"`
        + ` style="--c: var(--${esc(color)})" placeholder="por qué se relacionan, en una línea: el matiz va aquí, no en otro tipo">${esc(e.porque)}</textarea>`
        + `${ancla}</span><span class="campo-fin"></span></div>`);
    return campos(filas, 'vinc-campos');
}

/** La nota destino, rotulada: su título, dónde está (un clic la abre en el visor), su comienzo (tenue, cortado) y cuántas
 *  conexiones ya tiene. */
function bloqueNota(n: NotaDestino | undefined): string {
    const titulo = item({ titulo: 'la nota', variante: 'cabecera', clases: ['vinc-rotulo'] });
    if (!n) return `${titulo}<div class="vinc-bloque vinc-sin-nota">todavía ninguna: «a la nota» la busca entre las que propone, las que nombra el texto y las del grafo</div>`;
    const comienzo = n.comienzo === undefined ? '<div class="vinc-comienzo vinc-leyendo">leyendo la nota…</div>'
        : n.comienzo ? `<div class="vinc-comienzo">${n.comienzo}</div>` : '<div class="vinc-comienzo">la nota no tiene texto todavía</div>';
    const cuantas = n.conexiones === undefined ? '' : `<div class="vinc-cuantas">${n.conexiones ? `ya tiene ${n.conexiones} ${n.conexiones === 1 ? 'conexión' : 'conexiones'} en el grafo` : 'todavía sin conexiones en el grafo'}</div>`;
    return `${titulo}<div class="vinc-bloque">`
        + `<div class="vinc-nota-titulo">${esc(n.titulo || n.ruta)}</div>`
        + `<a class="vinc-ruta" data-vinc-abrir="${esc(n.ruta)}" title="abrirla entera en el visor">${esc(n.ruta)} <span class="i">${I.externo}</span></a>`
        + `${comienzo}${cuantas}</div>`;
}

/** El pie: vincular (en el color del tipo; apagado, con lo que le falta en su globo), quitar si ya está, y cancelar. */
function pie(e: EstadoVincular): string {
    const f = falta(e);
    const gira = circulo({ tam: 'chico', mov: 'gira' });
    const color = e.tipo ? colorTipo(e.tipos, e.tipo) : C.agente;
    const vincular: Boton = { texto: e.vinculada ? 'guardar el cambio' : 'vincular', accion: 'vincular', tecla: '⏎', color,
        ayuda: f ? `le falta ${f}` : e.vinculada ? 'reemplaza el vínculo con esta relación y este porqué' : 'queda en la ficha; entra al grafo con la nota, si la guardas en la biblioteca',
        ...(e.enCurso === 'vincular' ? { enCurso: gira } : f || e.enCurso ? { estado: 'deshabilitado' as const } : {}) };
    const quitar: Boton = { texto: 'quitar el vínculo', accion: 'quitar', tono: 'peligro', tecla: '⌘⌫', ayuda: 'la lectura deja de estar vinculada a esta nota',
        ...(e.enCurso === 'quitar' ? { enCurso: gira } : e.enCurso ? { estado: 'deshabilitado' as const } : {}) };
    const izq = f && !e.enCurso ? `<span class="vinc-falta">falta ${esc(f)}</span>` : '';
    return (e.falla ? `<div class="vinc-falla" role="alert"><span class="i">${I.alerta}</span> no se pudo: ${esc(e.falla)}</div>` : '')
        + pieBotones([vincular, ...(e.vinculada ? [quitar] : []), cancelar()], { izq });
}

/** Las propiedades de la ventana en un estado: para `abrirVentana` (la página) o `ventana()` (el catálogo). */
export function propsVincular(e: EstadoVincular): PropsVentana {
    const comoFrase = (e.variante ?? 'frase') === 'frase';
    const titulo = e.vinculada ? 'el vínculo de esta lectura' : 'vincular esta lectura';
    const cuerpo = comoFrase
        ? `<div class="vinc-bloque vinc-la-frase">${camposDe(e, true)}</div>${bloqueNota(e.nota)}`
        : `${bloqueNota(e.nota)}${item({ titulo: 'el vínculo', variante: 'cabecera', clases: ['vinc-rotulo'] })}<div class="vinc-bloque vinc-la-frase">${camposDe(e, false)}</div>`;
    return {
        lugar: 'centrada', titulo, clase: `vincular variante-${comoFrase ? 'frase' : 'formulario'}`,
        cuerpo: (comoFrase ? '' : `<div class="vinc-en-vivo">${frase(e)}</div>`) + cuerpo,
        pie: pie(e),
    };
}

/** La ventana en un estado, en HTML (el catálogo). */
export const ventanaVincular = (e: EstadoVincular): string => ventana(propsVincular(e));
