// La tarjeta: una cosa entera que se mira y se decide de a una, entre pocas. Es un ítem que no se corta, con sus mismas
// piezas repartidas en tres partes, como la tarjeta de shadcn/ui (CardHeader con su CardAction, CardContent,
// CardFooter). Su anatomía, con lo que responde cada parte, está en su lámina (componentes/laminas/tarjeta.ts):
//
//   ┌ .tarjeta-cabecera ─────────────────────────────────────────────────────────────────┐
//   │ inicio      título: entero, en varias líneas (hasta --tarjeta-lineas;     acciones ⋯ │
//   │ ● ○         holgada, sin tope), cortado con «…» si no cabe                           │
//   ├ .tarjeta-cuerpo (si tiene) ─────────────────────────────────────────────────────────┤
//   │             lo que se lee además del título                                          │
//   ├ .tarjeta-pie (si tiene) ────────────────────────────────────────────────────────────┤
//   │             dato   dato   dato                                        aviso   meta   │
//   └──────────────────────────────────────────────────────────────────────────────────────┘
//
// Las tres partes comparten las columnas de la tarjeta (inicio · contenido · acciones): el cuerpo y el pie empiezan donde
// empieza el título, y lo que va pegado a la derecha del pie queda bajo las acciones.
//
// En la gramática visual es una fila (una de varias iguales) más alta, no una caja: no lleva marco (un marco es de lo que
// se abre aparte, una ventana) ni fondo propio. Las tarjetas de una lista se apartan con aire (--tarjeta-aire); la elegida
// lleva el fondo de la selección, como el ítem activo. Lo que dice cada pieza sale de las señales (componentes/senales.ts):
// un estado es un círculo en su ranura, algo que no cuadra va en el color de su alerta; nunca una raya de color ni un borde.
//
// La de decisión (con `filas`) es la excepción, con nombre: se decide ahí mismo lo que antes pedía abrir una ventana (la de
// «Contestar»), así que lleva lo de una ventana, y solo eso:
//
//   ┌ marco (--ventana-borde; sin fondo ni sombra: no está encima de nada) ──────────────────────────────────────────┐
//   │ ● título: la pregunta entera                                                                            ⎘ ↗   │
//   │   el contexto, en unas líneas                                                                                 │
//   │   datos: de dónde viene, desde cuándo, lo que está en juego                               por qué está aquí  │
//   │   ▸ leer más (plegado: la propuesta entera y la ficha de «Contestar»)                                         │
//   ├ .tarjeta-filas: la banda, tras aire y una línea de borde a borde ─────────────────────────────────────────────┤
//   │ ○ una acción, entera: la opción, partida en las líneas que pida            responder                          │
//   ├───────────────────────────────────────────────────────────────────────────────────────────────────────────────┤
//   │ ✎ [otra respuesta: un campo, se escribe ahí; ⏎ la manda]                                            ⧉  ➤    │
//   └───────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
//
// El marco no es de adorno: la banda de filas, como el pie de una ventana, va de borde a borde, y sin un borde que la
// cierre las filas de una tarjeta se leerían como el principio de la siguiente. Una fila por acción (no celdas en una
// línea, como el pie de una ventana): las opciones suelen ser frases. Sin fondo (un corte, un solo medio: el marco), sin
// el hover de la tarjeta entera (lo que se aprieta son sus filas), y apartada de la siguiente con aire, como todas. Lo
// demás sigue la regla de arriba: es la única tarjeta con marco, y solo porque trae la banda de una ventana.
//
// Da HTML, como el ítem, y lleva también su clase (`item`): toma de él el hover, la selección y el arrastre. Cómo se ve:
// media/css/tarjeta.css, sobre los tokens --tarjeta-… (tokens.css, densidades.css). Su página en /componentes,
// «tarjeta». La usa «tareas» (vistas/dashboard/lista-tareas.ts), una por fila, y Táctica (componentes/tactica.ts), la de decisión
// para lo que espera a la persona.

import { esc } from '../estilo';
import { I } from '../web/iconos';
import { circulo } from './circulo';
import { accion, pieza, type Accion, type Pieza } from './item';

/** Una fila de la banda de una tarjeta de decisión: una acción, entera, y lo que hace un clic en ella. */
export interface FilaTarjeta {
    /** de quién es (la opción que contesta): para marcar la que se está mandando */
    id?: string;
    /** lo que dice: la opción entera (se parte en las líneas que pida) */
    texto: string;
    /** lo que hará, tenue, debajo (en la de otra respuesta, no: basta su placeholder) */
    nota?: string;
    /** la que recomienda quien pregunta: «★ recomendada», tenue, tras el texto */
    recomendada?: boolean;
    /** elegirla no se deshace: lo dice tras el texto */
    irreversible?: boolean;
    /** a la derecha, lo que hace un clic, en una palabra: «responder», «enviar», «abrir» */
    verbo: string;
    /** lo que quita (descartar): el verbo en el de peligro */
    peligro?: boolean;
    /** su ícono en la ranura, en vez del aro de una opción (la de escribir otra respuesta, la de ir a un hilo) */
    icono?: string;
    /** lo que corre un clic (`data-accion`) y su valor */
    accion: string;
    valor: string;
    ayuda?: string;
    /** mandándose: el círculo que gira en su ranura */
    enCurso?: boolean;
    /** no se aprieta (otra de la misma tarjeta se está mandando) */
    apagada?: boolean;
    /** la de otra respuesta, escrita ahí mismo: en vez de lo que dice, un campo (`texto` es su placeholder); enviar (la
     *  `accion` de la fila) a la derecha, y antes un ícono que la abre en «Contestar» (`abrir`) */
    campo?: CampoFila;
}

/** El campo de la fila de otra respuesta: de quién es lo escrito (`llave`: con ella se encuentra al repintar), lo escrito y
 *  no mandado, y lo que abre «Contestar» con todo a la vista. */
export interface CampoFila {
    llave: string;
    /** lo escrito se guarda además donde lo retoma «Contestar» (lo de verdad; el catálogo y un ensayo, no) */
    guardar?: boolean;
    escrito?: string;
    abrir: { accion: string; valor: string; ayuda: string };
}

export interface Tarjeta {
    // ── la cabecera: qué es y qué se le hace ──
    /** las ranuras del inicio, en orden, a la altura de la primera línea del título; `null` es una vacía */
    inicio?: (Pieza | null)[];
    /** antes del título, en su misma línea: de qué clase es, o lo que le pasó */
    prefijo?: Pieza[];
    /** el título, en texto (se escapa); o `tituloHtml`, ya armado */
    titulo?: string;
    tituloHtml?: string;
    /** las acciones, arriba a la derecha, en su columna; el ⋯ siempre al último */
    acciones?: Accion[];
    menu?: Accion;

    // ── el cuerpo, si tiene: lo que se lee además del título ──
    cuerpo?: string;
    cuerpoHtml?: string;

    // ── el pie: sus datos, y pegados a la derecha el aviso y la meta ──
    datos?: Pieza[];
    aviso?: Pieza;
    meta?: Pieza;

    // ── la de decisión (con marco: arriba, por qué), debajo del pie ──
    /** «leer más»: plegado, una línea; abierto, lo que se lee además (HTML de confianza). `accion` lo abre y lo pliega */
    leer?: { abierto: boolean; html?: string; accion: string; valor: string; ayuda?: string };
    /** las filas de la banda, una por acción: con ellas es una tarjeta de decisión */
    filas?: FilaTarjeta[];
    /** lo que pasó al apretar una (no salió, y por qué), sobre la banda */
    avisoFilas?: { texto: string; tono: 'falla' | 'info' };

    // ── cómo está ──
    /** la elegida: el fondo de la selección, y sus acciones a la vista */
    activa?: boolean;
    /** con más aire y el título sin tope de líneas: de a pocas, para leerlas enteras */
    holgada?: boolean;
    apagada?: boolean;
    saliendo?: boolean;
    /** se puede arrastrar (a una casilla, a otra lista) */
    arrastrable?: boolean;

    // ── lo que hace y lo que lleva ──
    /** lo que hace un clic en ella (las acciones llevan el suyo) */
    accion?: string;
    id?: string;
    /** más `data-*` de quien la usa (el `valor` de su acción, lo que lleva al arrastrarla) */
    datosHtml?: Record<string, string>;
    ayuda?: string;
    clases?: string[];
}

const atributo = (nombre: string, valor: string | undefined): string =>
    valor === undefined || valor === '' ? '' : ` ${nombre}="${esc(valor)}"`;

/** La tarjeta, en HTML: su cabecera, su cuerpo si tiene y su pie si tiene. */
export function tarjeta(p: Tarjeta): string {
    const clases = ['item', 'tarjeta', p.filas ? 'decision' : '', p.activa ? 'activa' : '', p.holgada ? 'holgada' : '', p.apagada ? 'apagada' : '',
        p.saliendo ? 'saliendo' : '', p.filas?.some(f => f.enCurso) ? 'enviando' : '', ...(p.clases ?? [])].filter(Boolean).join(' ');
    const datos = Object.entries(p.datosHtml ?? {}).map(([k, v]) => atributo(`data-${k}`, v)).join('');
    const abre = `<div class="${clases}"${atributo('data-accion', p.accion)}${atributo('data-id', p.id)}${datos}`
        + `${p.arrastrable ? ' draggable="true"' : ''}${atributo('title', p.ayuda)}>`;
    return `${abre}${cabecera(p)}${cuerpo(p)}${pie(p)}${leer(p)}${filas(p)}</div>`;
}

/** La cabecera: el inicio (las ranuras), el título con su prefijo, y las acciones con el ⋯. */
function cabecera(p: Tarjeta): string {
    const inicio = p.inicio?.length
        ? `<span class="item-inicio">${p.inicio.map(r => r ? pieza(r, 'item-ranura') : '<span class="item-ranura"></span>').join('')}</span>` : '';
    const titulo = '<div class="tarjeta-titulo">'
        + (p.prefijo ?? []).map(x => `${pieza(x, 'item-prefijo')} `).join('')
        + `<span class="item-titulo">${p.tituloHtml ?? esc(p.titulo ?? '')}</span></div>`;
    const botones = [...(p.acciones ?? []).map(a => accion(a)), ...(p.menu ? [accion(p.menu, 'item-menu')] : [])];
    const acciones = botones.length ? `<span class="tarjeta-acciones">${botones.join('')}</span>` : '';
    return `<div class="tarjeta-cabecera">${inicio}${titulo}${acciones}</div>`;
}

/** El cuerpo, si tiene. */
function cuerpo(p: Tarjeta): string {
    const html = p.cuerpoHtml ?? (p.cuerpo ? esc(p.cuerpo) : '');
    return html ? `<div class="tarjeta-cuerpo">${html}</div>` : '';
}

/** El pie, si tiene: los datos, y al final (pegados a la derecha) el aviso y la meta. */
function pie(p: Tarjeta): string {
    const fin = (p.aviso ? pieza(p.aviso, 'item-aviso') : '') + (p.meta ? pieza(p.meta, 'item-meta') : '');
    if (!p.datos?.length && !fin) return '';
    return `<div class="tarjeta-pie">${(p.datos ?? []).map(x => pieza(x, 'tarjeta-dato')).join('')}`
        + `${fin ? `<span class="tarjeta-fin">${fin}</span>` : ''}</div>`;
}

/** «leer más», si lo lleva: una línea que lo abre (▸) o lo pliega (▾) y, abierto, lo que se lee, donde empieza el título. */
function leer(p: Tarjeta): string {
    const l = p.leer;
    if (!l) return '';
    return `<div class="tarjeta-leer${l.abierto ? ' abierta' : ''}">`
        + `<button type="button" class="tarjeta-leer-boton" data-accion="${esc(l.accion)}" data-valor="${esc(l.valor)}" aria-expanded="${l.abierto}" `
        + `title="${esc(l.ayuda ?? (l.abierto ? 'plegarlo' : 'lo demás que hay que saber, sin abrir nada'))}"><span class="i">${l.abierto ? I.abierto : I.plegado}</span> leer más</button>`
        + `${l.abierto ? `<div class="tarjeta-leer-cuerpo">${l.html ?? ''}</div>` : ''}</div>`;
}

/** Una fila de la banda: un botón entero (se aprieta con un clic, o con ⏎ teniendo el foco) con su ranura (el aro de una
 *  opción, su ícono, o el círculo que gira mientras se manda), lo que dice y lo que hará debajo, y el verbo a la derecha. */
export function filaTarjeta(f: FilaTarjeta): string {
    if (f.campo) return filaCampo(f, f.campo);
    const marca = f.enCurso ? circulo({ mov: 'gira' }) : f.icono ? `<span class="i">${f.icono}</span>` : circulo({ lleno: 0 });
    const rec = f.recomendada ? ` <span class="tarjeta-fila-rec" title="la que recomienda quien pregunta"><span class="i">${I.estrella}</span> recomendada</span>` : '';
    const firme = f.irreversible ? ' <span class="tarjeta-fila-firme" title="elegirla es irreversible: pregunta antes">no se deshace</span>' : '';
    return `<button type="button" class="tarjeta-fila${f.peligro ? ' peligro' : ''}${f.enCurso ? ' en-curso' : ''}${f.icono ? ' con-icono' : ''}" `
        + `data-accion="${esc(f.accion)}" data-valor="${esc(f.valor)}"${f.ayuda ? ` title="${esc(f.ayuda)}"` : ''}${f.apagada ? ' disabled' : ''}>`
        + `<span class="item-inicio"><span class="item-ranura tarjeta-fila-marca">${marca}</span><span class="item-ranura"></span></span>`
        + `<span class="tarjeta-fila-txt"><span class="tarjeta-fila-texto">${esc(f.texto)}${rec}${firme}</span>`
        + `${f.nota ? `<span class="tarjeta-fila-nota">${esc(f.nota)}</span>` : ''}</span>`
        + `<span class="tarjeta-fila-verbo">${esc(f.verbo)}</span></button>`;
}

/** La fila de otra respuesta, para escribirla ahí: su ícono en la ranura (o el círculo que gira mientras se manda), el
 *  campo donde empieza el título (en el teléfono, a todo el ancho, y los íconos en una fila debajo) (crece con lo escrito, hasta su tope: tarjeta.css; ⏎ envía y ⇧⏎ es una línea nueva, como
 *  la barra de mensaje: web/tarjeta-campo.ts; en el teléfono, ⏎ es una línea nueva y se envía con el ícono), sin nota (lo dice su placeholder), y a la derecha abrirla en «Contestar» y enviar (un
 *  ícono, en el acento con algo escrito). No es un botón: se escribe en ella. */
function filaCampo(f: FilaTarjeta, c: CampoFila): string {
    const marca = f.enCurso ? circulo({ mov: 'gira' }) : `<span class="i">${f.icono ?? I.escribir}</span>`;
    const no = f.apagada ? ' disabled' : '';
    const listo = !!c.escrito?.trim();
    return `<div class="tarjeta-fila tarjeta-fila-campo${f.enCurso ? ' en-curso' : ''}${f.apagada ? ' apagada' : ''}">`
        + `<span class="item-inicio"><span class="item-ranura tarjeta-fila-marca">${marca}</span><span class="item-ranura"></span></span>`
        + `<span class="tarjeta-fila-txt"><textarea class="tarjeta-campo" rows="1" data-campo="${esc(c.llave)}"${c.guardar ? ' data-guardar' : ''} aria-label="${esc(f.texto)}" `
        + `placeholder="${esc(f.texto)}"${no}>${esc(c.escrito ?? '')}</textarea></span>`
        // los íconos: en el escritorio, a la derecha del campo (tarjeta.css); en el teléfono, en una fila bajo él. Sin nota
        // debajo: el placeholder dice para qué es
        + '<span class="tarjeta-campo-pie">'
        + '<span class="tarjeta-campo-fin">'
        + `<button type="button" class="tarjeta-campo-abrir" data-accion="${esc(c.abrir.accion)}" data-valor="${esc(c.abrir.valor)}" title="${esc(c.abrir.ayuda)}" `
        + `aria-label="${esc(c.abrir.ayuda)}"${no}><span class="i">${I.ventana}</span></button>`
        + `<button type="button" class="tarjeta-campo-enviar${listo ? ' listo' : ''}" data-accion="${esc(f.accion)}" data-valor="${esc(f.valor)}" `
        + `title="${esc(f.ayuda ?? `${f.verbo} (⏎)`)}" aria-label="${esc(f.verbo)}"${no}><span class="i">${I.enviar}</span></button>`
        + '</span></span></div>';
}

/** La banda de una de decisión: lo que pasó al apretar una (si algo), y sus filas, una por acción. */
function filas(p: Tarjeta): string {
    if (!p.filas) return '';
    const aviso = p.avisoFilas ? `<p class="tarjeta-filas-aviso ${p.avisoFilas.tono}" role="status">${esc(p.avisoFilas.texto)}</p>` : '';
    return `${aviso}<div class="tarjeta-filas">${p.filas.map(filaTarjeta).join('')}</div>`;
}

/** Varias tarjetas, una debajo de otra, apartadas con aire. */
export const listaTarjetas = (tarjetas: string[], clase = ''): string =>
    `<div class="lista-tarjetas${clase ? ` ${clase}` : ''}">${tarjetas.join('')}</div>`;
