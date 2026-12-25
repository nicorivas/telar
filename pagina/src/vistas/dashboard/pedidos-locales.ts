// Lo que el lienzo de un módulo pide (`window.lienzo.pedir`) y la página atiende sola, sin llegar al servidor ni pedir
// permiso: lo que solo muestra o lleva a algo, y no cambia nada. `menu` abre el menú de una entidad junto al punto donde
// se hizo clic; `abrir` la abre en la página, como un clic en un enlace a esa dirección (la ficha de una tarea, el
// hilo, la vista de un objeto); `instruccion` abre la ventana de la instrucción con un contexto (un chat): nada sale
// hasta que la persona la manda ahí, y puede cambiar a quién o qué; `opciones` abre el menú de la casa con las opciones
// que trae el lienzo (las pestañas que no caben, un filtro plegado: src/lienzo/componentes.ts) y le dice cuál se eligió;
// `prosa` dibuja un markdown como el visor de documentos (web/fuente.ts), para que el lienzo lo lea en la prosa de telar
// (`C.prosa` de los componentes), sin cargar markdown-it en cada lienzo; `editar` abre el editor de un campo (una lista,
// una persona o una fecha: web/campos.ts, `elegirValor`) junto al punto y dice qué se eligió, sin guardar nada (guardar es
// `campo`, que va al servidor); `elegido` dice qué entidad tiene elegida el lienzo (o que ya no tiene ninguna), y la
// página pone bajo su pestaña el pie de lo elegido, con la barra de mensaje sobre ella; `enlace` abre una dirección web
// en otra pestaña del navegador (el lienzo no tiene red ni la sigue). Lo demás (`fecha`, `idea`, `campo`, `consulta`) va al servidor
// (telar.servicios.lienzos), que pide permiso para lo que cambia tus documentos. Está aparte, sin la página,
// para probarlo solo (pruebas/lienzo.mjs).

import type * as CE from '../../componentes/campo-editable';
import * as fuente from '../../web/fuente';

/** Un punto de la página: donde se hizo clic, ya en sus coordenadas. */
export interface Punto { x: number; y: number }

/** Lo que pide un lienzo con `instruccion`, ya leído: de qué se habla (un texto, una entidad o los dos), a quién
 *  (`agente:<nombre>`, `hilo:<nombre>` o un nombre; vacío: el de la configuración) y lo que viene escrito. */
export interface PedidoDeLienzo {
    contexto: { texto: string; titulo: string; direccion: string };
    destino: string;
    texto: string;
}

/** Lo que la página sabe hacer con una dirección: lo da quien la tiene (panel.ts). `instruccion` termina cuando la
 *  ventana se cierra, con lo que se le contesta al lienzo: a quién llegó, o null si se canceló. */
export interface Hacer {
    menu(direccion: string, donde?: Punto): Promise<unknown> | unknown;
    abrir(direccion: string): Promise<unknown> | unknown;
    instruccion(pedido: PedidoDeLienzo): Promise<unknown> | unknown;
    /** el menú de la casa con esas opciones, junto al punto: el índice de la elegida, o undefined si no se eligió */
    opciones?(pedido: PedidoDeOpciones, donde?: Punto): Promise<number | undefined> | number | undefined;
    /** el editor de un campo junto al punto (web/campos.ts): lo elegido, o undefined si se cerró sin elegir */
    editar?(pedido: PedidoDeEditar, donde?: Punto): Promise<string | undefined> | string | undefined;
    /** lo que el lienzo tiene elegido (null: nada), para el pie de su pestaña: por qué no se pudo, o undefined si se pudo */
    elegido?(elegido: Elegido | null): string | undefined;
    /** abrir una dirección web (http o https) en otra pestaña del navegador */
    enlace?(url: string): Promise<unknown> | unknown;
}

/** Lo que un lienzo dice que tiene elegido (`elegido`): una entidad, por su dirección, y cómo se llama. */
export interface Elegido { direccion: string; titulo: string }

/** Lo que trae `elegido`, leído: `{direccion, titulo?}`, o null (o `{}`, o una dirección vacía) si ya no hay nada elegido;
 *  o por qué no sirve. */
export function pedidoDeElegido(datos: unknown): Elegido | null | string {
    if (datos === null || datos === undefined) return null;
    if (typeof datos !== 'object') return 'lo elegido es {direccion, titulo?}, o null si no hay nada elegido';
    const d = datos as { direccion?: unknown; titulo?: unknown };
    if (d.direccion === undefined || d.direccion === null || d.direccion === '') return null;
    if (typeof d.direccion !== 'string') return 'la dirección es un texto: tipo:id, como proyecto:productos/radar';
    const direccion = d.direccion.trim();
    if (!DIRECCION.test(direccion)) return `«${direccion}» no es una dirección: se escribe tipo:id, como tarea:T84`;
    if (d.titulo !== undefined && typeof d.titulo !== 'string') return 'el título es un texto';
    return { direccion, titulo: (d.titulo ?? '').trim().slice(0, TOPE_TEXTO) };
}

/** Lo que trae `enlace` (`{url}`), leído: una dirección web, http o https; o por qué no sirve. */
export function enlaceDe(datos: unknown): { url: string } | string {
    const u = (datos as { url?: unknown } | null | undefined)?.url;
    if (typeof u !== 'string' || !u.trim()) return 'falta la dirección web: {url}';
    let x: URL;
    try { x = new URL(u.trim()); } catch { return `«${u.trim().slice(0, 120)}» no es una dirección web`; }
    if (x.protocol !== 'https:' && x.protocol !== 'http:') return `un enlace abre una dirección web (http o https), no ${x.protocol}`;
    return { url: x.href };
}

/** Lo que pide un lienzo con `editar`, ya leído: el campo como lo entrega telar (`editables` de un objeto: su tipo, su
 *  nombre, sus valores, si se quita y quién es «tú»), lo que dice ahora y el título del editor. */
export interface PedidoDeEditar { editable: CE.Editable; clave: string; valor: string; titulo: string }

/** Lo que trae `editar`, leído; o por qué no sirve: `{editable: {tipo, nombre, valores?, vacio?, plural?, yo?},
 *  campo?, valor?, titulo?}`. Solo una lista, una persona o una fecha (un texto o un número se escriben en el lienzo). */
export function pedidoDeEditar(datos: unknown): PedidoDeEditar | string {
    const d = datos as { editable?: unknown; campo?: unknown; valor?: unknown; titulo?: unknown } | null | undefined;
    const e = d?.editable as Record<string, unknown> | undefined;
    if (!e || typeof e !== 'object') return 'falta el campo: {editable: {tipo, nombre, valores?}, valor?, titulo?}';
    if (e.tipo !== 'lista' && e.tipo !== 'persona' && e.tipo !== 'fecha') return 'editar abre una lista, una persona o una fecha (un texto o un número se escriben en el lienzo)';
    const texto = (x: unknown, tope = TOPE_TEXTO) => (typeof x === 'string' ? x.slice(0, tope) : '');
    const valores = Array.isArray(e.valores) ? e.valores.slice(0, TOPE_OPCIONES).flatMap(v => {
        const o = v as { valor?: unknown; nombre?: unknown; clase?: unknown } | null;
        return o && typeof o.valor === 'string' && o.valor ? [{ valor: texto(o.valor), ...(typeof o.nombre === 'string' ? { nombre: texto(o.nombre) } : {}),
            ...(typeof o.clase === 'string' ? { clase: texto(o.clase, 20) } : {}) }] : [];
    }) : [];
    if (e.tipo === 'lista' && !valores.length) return 'una lista sin valores no ofrece nada que elegir';
    const sinonimos = e.sinonimos && typeof e.sinonimos === 'object'
        ? Object.fromEntries(Object.entries(e.sinonimos as Record<string, unknown>).filter(([, v]) => typeof v === 'string').map(([k, v]) => [texto(k), texto(v)])) : undefined;
    const editable: CE.Editable = { tipo: e.tipo, nombre: texto(e.nombre) || 'campo', ...(valores.length ? { valores } : {}),
        ...(texto(e.vacio) ? { vacio: texto(e.vacio) } : {}), ...(texto(e.plural) ? { plural: texto(e.plural) } : {}),
        ...(texto(e.yo) ? { yo: texto(e.yo) } : {}), ...(sinonimos ? { sinonimos } : {}) };
    return { editable, clave: texto(d?.campo, 80) || 'campo', valor: texto(d?.valor), titulo: texto(d?.titulo, 120) || editable.nombre };
}

/** Una opción del menú que pide un lienzo (`opciones`): como las del menú de la casa (web/interfaz.ts, OpcionMenu). */
export interface OpcionDeLienzo { label: string; description?: string; icono?: string; color?: string; apagada?: boolean; marcada?: boolean }

/** Lo que pide un lienzo con `opciones`, ya leído: las opciones y de qué son (lo que dice arriba del menú). */
export interface PedidoDeOpciones { opciones: OpcionDeLienzo[]; titulo: string }

/** Las tintas que puede pedir una opción para su ícono (las de la página: --azul…, y los semánticos). */
const TINTAS = ['azul', 'amarillo', 'verde', 'rojo', 'magenta', 'cian', 'violeta', 'acento', 'exito', 'atencion', 'peligro', 'texto', 'texto-tenue'];

/** Cuántas opciones caben en un menú pedido por un lienzo, y lo largo de cada cosa. */
const TOPE_OPCIONES = 500, TOPE_TEXTO = 300;

/** Lo que trae `opciones`, leído; o por qué no sirve. Cada opción es `{nombre, ayuda?, icono?, color?, apagada?, marcada?}`:
 *  un nombre (lo único obligatorio), lo que dice al lado, un ícono de la letra de la página (un carácter), su tinta (una
 *  de TINTAS) y si se ve apagada. El menú lo dibuja la página, que escapa todo: el lienzo no pone HTML. */
export function pedidoDeOpciones(datos: unknown): PedidoDeOpciones | string {
    const d = datos as { opciones?: unknown; titulo?: unknown } | null | undefined;
    if (!d || typeof d !== 'object' || !Array.isArray(d.opciones)) return 'faltan las opciones: {opciones: [{nombre}], titulo?}';
    if (!d.opciones.length) return 'las opciones vienen vacías';
    if (d.opciones.length > TOPE_OPCIONES) return `son demasiadas opciones (${d.opciones.length}; hasta ${TOPE_OPCIONES})`;
    if (d.titulo !== undefined && typeof d.titulo !== 'string') return 'el título es un texto';
    const opciones: OpcionDeLienzo[] = [];
    for (const [i, o] of d.opciones.entries()) {
        const x = o as { nombre?: unknown; ayuda?: unknown; icono?: unknown; color?: unknown; apagada?: unknown; marcada?: unknown } | null;
        if (!x || typeof x !== 'object' || typeof x.nombre !== 'string' || !x.nombre.trim()) return `la opción ${i + 1} no trae su nombre`;
        if (x.ayuda !== undefined && typeof x.ayuda !== 'string') return `la ayuda de «${x.nombre}» es un texto`;
        if (x.icono !== undefined && (typeof x.icono !== 'string' || [...x.icono].length > 2)) return `el ícono de «${x.nombre}» es un carácter de la letra de íconos`;
        if (x.color !== undefined && (typeof x.color !== 'string' || !TINTAS.includes(x.color))) return `la tinta de «${x.nombre}» es una de: ${TINTAS.join(', ')}`;
        opciones.push({
            label: x.nombre.slice(0, TOPE_TEXTO),
            ...(x.ayuda ? { description: (x.ayuda as string).slice(0, TOPE_TEXTO) } : {}),
            ...(x.icono ? { icono: x.icono as string } : {}), ...(x.color ? { color: x.color as string } : {}),
            ...(x.apagada === true ? { apagada: true } : {}),
            // la de ahora: su ✓ en el acento, y el menú abre en ella
            ...(x.marcada === true ? { marcada: true } : {}),
        });
    }
    return { opciones, titulo: (d.titulo ?? '').slice(0, 120) };
}

/** Lo que se le contesta al lienzo: la promesa de `pedir` se cumple con `datos`, o falla con `error`. */
export interface Respuesta { ok: boolean; datos?: unknown; error?: string }

/** Lo que el lienzo pide y la página atiende sola: no pide permiso ni llega al servidor. */
export const LOCALES = ['menu', 'abrir', 'instruccion', 'opciones', 'prosa', 'editar', 'elegido', 'enlace'] as const;

/** Lo más largo que se dibuja con `prosa`: un documento, no un volcado. */
export const TOPE_PROSA = 2_000_000;

/** Lo que pide `prosa` (`{markdown}`), dibujado como en el visor (web/fuente.ts: markdown-it sin HTML propio, los enlaces
 *  sueltos como enlaces y sin el frontmatter); o por qué no se puede. */
export function prosaDe(datos: unknown): { html: string } | string {
    const md = (datos as { markdown?: unknown } | null | undefined)?.markdown;
    if (typeof md !== 'string') return 'falta el markdown: {markdown}';
    if (md.length > TOPE_PROSA) return `el markdown es demasiado largo (${md.length}; hasta ${TOPE_PROSA})`;
    return { html: fuente.dibujar(md) };
}

/** La forma de una dirección (`tipo:id[@máquina]`), como la lee telar.objetos: el tipo en minúsculas y algo de id. */
const DIRECCION = /^[a-z][a-z0-9-]*:\S/;

/** La dirección que trae lo que pidió el lienzo (`{direccion}`), sin espacios en los bordes; '' si no trae. */
export function direccionDe(datos: unknown): string {
    const d = (datos as { direccion?: unknown } | null | undefined)?.direccion;
    return typeof d === 'string' ? d.trim() : '';
}

/** A quién va un destino, como se nombra en la ventana: `agente:<carpeta o nombre>` es el nombre de ese agente (su
 *  sección se llama `agente:<carpeta>`), `hilo:<nombre>` y un nombre suelto, ese nombre. */
export function nombreDeDestino(destino: string, agentes: { clave: string; nombre: string }[]): string {
    const d = destino.trim();
    const [tipo, ...resto] = d.split(':');
    const nombre = resto.join(':').trim();
    if (tipo === 'agente' && nombre) return agentes.find(a => a.clave === `agente:${nombre}` || a.nombre === nombre)?.nombre ?? nombre;
    if (tipo === 'hilo' && nombre) return nombre;
    return d;
}

/** Lo que trae `instruccion`, leído; o por qué no sirve. El contexto es un texto, o `{texto, titulo, direccion}` (una
 *  entidad, si la hay, con la forma de una dirección); hace falta texto o dirección. */
export function pedidoDeInstruccion(datos: unknown): PedidoDeLienzo | string {
    if (!datos || typeof datos !== 'object') return 'falta el contexto: {contexto, destino?, texto?}';
    const d = datos as { contexto?: unknown; destino?: unknown; texto?: unknown };
    const c = typeof d.contexto === 'string' ? { texto: d.contexto } : d.contexto;
    if (!c || typeof c !== 'object') return 'falta el contexto: un texto, o {texto, titulo?, direccion?}';
    const { texto = '', titulo = '', direccion = '' } = c as { texto?: unknown; titulo?: unknown; direccion?: unknown };
    if (typeof texto !== 'string' || typeof titulo !== 'string' || typeof direccion !== 'string')
        return 'el contexto es {texto, titulo?, direccion?}, todos textos';
    if (!texto.trim() && !direccion.trim()) return 'el contexto viene vacío: hace falta su texto o una dirección';
    if (direccion.trim() && !DIRECCION.test(direccion.trim()))
        return `«${direccion.trim()}» no es una dirección: se escribe tipo:id, como tarea:T84`;
    if (d.destino !== undefined && typeof d.destino !== 'string') return 'el destino es un texto: agente:<nombre> o hilo:<nombre>';
    const destino = (d.destino ?? '').trim();
    if (/^[a-z][a-z0-9-]*:/.test(destino) && !/^(agente|hilo):\S/.test(destino))
        return `«${destino}» no es un destino: agente:<nombre> o hilo:<nombre>`;
    if (d.texto !== undefined && typeof d.texto !== 'string') return 'lo escrito (texto) es un texto';
    return { contexto: { texto, titulo: titulo.trim(), direccion: direccion.trim() }, destino, texto: d.texto ?? '' };
}

/** Atiende `orden` si es de las que la página atiende sola, y dice qué contestarle al lienzo; undefined si no es de esas
 *  (va al servidor). La respuesta de `menu` y `abrir` sale antes de hacerlo: el menú espera a que se elija, y el lienzo no
 *  tiene que esperar. La de `instruccion`, al cerrarse la ventana: el lienzo sabe si se mandó y a quién. La de
 *  `opciones`, al elegir: `{indice}`, o null si se cerró sin elegir. */
export function atender(orden: string, datos: unknown, donde: Punto | undefined, hacer: Hacer,
    responder: (r: Respuesta) => void): Promise<void> | undefined {
    if (!(LOCALES as readonly string[]).includes(orden)) return undefined;
    if (orden === 'prosa') {
        const r = prosaDe(datos);
        responder(typeof r === 'string' ? { ok: false, error: r } : { ok: true, datos: r });
        return Promise.resolve();
    }
    if (orden === 'elegido') {
        // se contesta al tiro: el pie lo pone (o lo quita) la página, y no hay nada que esperar
        const e = pedidoDeElegido(datos);
        const falla = typeof e === 'string' ? e : hacer.elegido ? hacer.elegido(e) : 'esta página no pone el pie de lo elegido';
        responder(falla ? { ok: false, error: falla } : { ok: true });
        return Promise.resolve();
    }
    if (orden === 'enlace') {
        const e = enlaceDe(datos);
        if (typeof e === 'string') { responder({ ok: false, error: e }); return Promise.resolve(); }
        if (!hacer.enlace) { responder({ ok: false, error: 'esta página no abre enlaces' }); return Promise.resolve(); }
        responder({ ok: true });
        return Promise.resolve(hacer.enlace(e.url)).then(() => undefined);
    }
    if (orden === 'opciones') {
        // se contesta al elegir (o al cerrarse sin elegir: null), con el índice de la elegida en lo que mandó el lienzo
        const pedido = pedidoDeOpciones(datos);
        if (typeof pedido === 'string') { responder({ ok: false, error: pedido }); return Promise.resolve(); }
        if (!hacer.opciones) { responder({ ok: false, error: 'esta página no abre menús de opciones' }); return Promise.resolve(); }
        const abrir = hacer.opciones.bind(hacer);
        return Promise.resolve().then(() => abrir(pedido, donde)).then(
            i => responder({ ok: true, datos: typeof i === 'number' && i >= 0 && i < pedido.opciones.length ? { indice: i } : null }),
            (e: unknown) => responder({ ok: false, error: e instanceof Error ? e.message : String(e) }));
    }
    if (orden === 'editar') {
        // se contesta al elegir: {valor}, o null si se cerró sin elegir. No guarda: guardar es `campo`, en el servidor
        const pedido = pedidoDeEditar(datos);
        if (typeof pedido === 'string') { responder({ ok: false, error: pedido }); return Promise.resolve(); }
        if (!hacer.editar) { responder({ ok: false, error: 'esta página no abre el editor de un campo' }); return Promise.resolve(); }
        const abrir = hacer.editar.bind(hacer);
        return Promise.resolve().then(() => abrir(pedido, donde)).then(
            v => responder({ ok: true, datos: typeof v === 'string' ? { valor: v } : null }),
            (e: unknown) => responder({ ok: false, error: e instanceof Error ? e.message : String(e) }));
    }
    if (orden === 'instruccion') {
        const pedido = pedidoDeInstruccion(datos);
        if (typeof pedido === 'string') { responder({ ok: false, error: pedido }); return Promise.resolve(); }
        return Promise.resolve().then(() => hacer.instruccion(pedido)).then(
            r => responder({ ok: true, datos: r ?? null }),
            (e: unknown) => responder({ ok: false, error: e instanceof Error ? e.message : String(e) }));
    }
    const direccion = direccionDe(datos);
    if (orden === 'menu') {
        responder(direccion ? { ok: true } : { ok: false, error: 'falta la dirección' });
        return direccion ? Promise.resolve(hacer.menu(direccion, donde)).then(() => undefined) : Promise.resolve();
    }
    if (!direccion) { responder({ ok: false, error: 'falta la dirección' }); return Promise.resolve(); }
    if (!DIRECCION.test(direccion)) {
        responder({ ok: false, error: `«${direccion}» no es una dirección: se escribe tipo:id, como tarea:T84` });
        return Promise.resolve();
    }
    responder({ ok: true });
    return Promise.resolve(hacer.abrir(direccion)).then(() => undefined);
}
