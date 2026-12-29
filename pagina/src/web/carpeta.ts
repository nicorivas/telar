// El visor de un documento: un archivo que la página puede leer, en una ventana encima de lo que se estaba mirando (la
// conversación, la lectura o la terminal de un hilo, el dashboard). Se abre con `abrir` (lo que la página llama `arch:<ruta>`
// y `doc:<hilo>`: navegador/app.ts), y se cierra con la ✕ de arriba a la derecha o con ⎋: queda todo como estaba, con el
// foco donde estaba. Es una ventana de verdad (`abrirVentana`, web/ventana.ts), como ⌘K o el menú ⋯; en el teléfono ocupa
// la pantalla entera.
//
// Lo que se ve: la primera fila es la barra de una pantalla (componentes/pantalla.ts), del alto de siempre, con el nombre
// del archivo en gris y, a la derecha, lo que se le puede hacer (el modo lectura, el código de un .html) y la ✕; abajo, el
// contenido, que se desplaza solo, y a su derecha la barra del documento (web/documento-lado.ts: sus comentarios, sus
// conexiones y, si es un .md con frontmatter, sus datos, cada uno en su pestaña, plegable). Un clic en un enlace a otro
// archivo lo abre aquí mismo; «‹», delante del nombre (o ⌫), vuelve al anterior. De qué está hecho:
//
// · Un archivo, de esta máquina o de otra («servidor:docs/x.md»: el backend se la pide por el bus, y sus enlaces siguen
//   allá), de un hilo (`/api/hilos/documento`, relativo a su carpeta) o de lo que la página puede leer (`arch:<ruta>`). Un
//   .md, dibujado (sin su frontmatter: va en la pestaña «datos» de la barra); un .html, en un iframe aislado
//   (`/api/archivos/ver`: sus scripts corren en un origen propio, sin la llave ni la API de la página), con su código a un clic («código» en la barra); el resto, como texto; un binario o uno
//   grande, para bajarlo.
// · Una carpeta (la de un proyecto, la de un hilo sin documento), como la lista de lo que tiene, uno por línea.
// · Varios que se llaman igual (una ruta que nombró un agente), para elegir uno.
// · Lo que no se pudo mostrar (componentes/estado-documento.ts): no está (ni en las otras máquinas donde lo buscó la API),
//   es secreto, su máquina no contesta, o no se pudo leer. En el lugar del archivo, el estado de una falla: la animación de
//   fondo y una ventana con lo que pasó, la ruta entera y lo que se puede hacer (abrir la carpeta más cercana que sí está,
//   reintentar, copiar la ruta, volver o cerrar), con ⏎ para lo primero.
// · Uno que no estaba donde se pidió y la API halló en otra máquina (lo que un agente de una dejó en la entrada de otra):
//   se abre, con esa máquina delante del nombre y una línea que lo dice.
// · Su pestaña propia (`/ver?ruta=…`, la de `telar abrir`: a todo el ancho, para una gantt o un .md largo): el ícono de
//   abrir afuera en la barra (o la tecla p) abre ahí el mismo archivo, en una pestaña nueva del navegador, y la ventana
//   sigue donde estaba. En `/ver` misma no está (no tiene ✕: no hay a qué volver), ni en el teléfono (media/css).
// · Uno de fuera de la raíz: se lee y se recorre desde su carpeta; no se guarda (el lápiz apagado dice por qué).
// · Sus comentarios (web/comentarios.ts): en el texto, el tramo marcado apenas y su número; en la barra, la lista en el
//   orden del documento, con su estado y lo respondido. Se comenta seleccionando texto (la tecla c o el botón que
//   aparece). Un .md y un texto; un .html no.
// · El modo lectura (el modo revisión): un .md en la prosa (media/css/prosa.css, la misma de la lectura de un hilo), con
//   serifa, más grande y en una columna al medio de una ventana más grande; los comentarios, iguales, y la barra a la
//   derecha sin correr la columna si cabe. En el modo foco va de entrada; fuera de él, la letra de la página. Su ícono en
//   la barra (o la tecla l) lo pone y lo saca, y cada uno (foco, lo demás) recuerda lo último que se eligió en este
//   navegador.
// · Sus conexiones en el grafo de conocimiento (el módulo «grafo», si la máquina del archivo lo tiene: GRAFO.md en la
//   raíz): lo que sale y lo que llega, en su pestaña de la barra.
//
// · Editar un .md (web/editar.ts): el lápiz de la barra (o la tecla e) cambia lo dibujado por su texto fuente en un editor
//   (CodeMirror), el disquete (o ⌘S) lo guarda y el lápiz otra vez (o ⎋) vuelve a leer, con los comentarios anclados en el
//   texto nuevo. Solo un .md de la raíz (de esta máquina o de otra, por el bus); los demás, con el lápiz apagado, que dice
//   por qué. Salir con cambios sin guardar, por donde sea, pregunta.
// · Editar un fragmento donde se lee (web/fragmento.ts): un párrafo, un título, un ítem, un bloque de código o una celda, con
//   el lápiz que aparece a su lado; el resto del documento sigue dibujado.
//
// Fuera de editar, solo lee el archivo: lo único que escribe es el de sus comentarios, al lado. Sus estilos, en
// media/css/documento.css (con @scope, en `.v-documento`).

import { esc } from '../estilo';
import { modelo } from '../modelo';
import * as rutas from '../rutas';
import { barra as barraPantalla } from '../componentes/pantalla';
import { capaFallaDocumento, fondoDe, type CasoDocumento } from '../componentes/estado-documento';
import { abrir as abrirPestana } from './abrir';
import { ofrecidosPara } from './candidatos';
import { Capa } from './comentarios';
import { CapaHtml } from './comentarios-html';
import { delHtml } from './html-protocolo';
import { Lado, type Cuenta } from './documento-lado';
import * as barraUnica from './barra-unica';
import { Edicion } from './editar';
import { Fragmentos, type Generado } from './fragmento';
import * as frontmatter from './frontmatter';
import * as fuente from './fuente';
import { deLineas, escribir as escribirDireccion } from '../componentes/direccion';
import { I } from './iconos';
import { abrirImagen } from './imagen-grande';
import { copiar } from './portapapeles';
import * as ui from './ui';
import { abrirVentana } from './ventana';

/** La carpeta de un hilo y uno de sus archivos, como la da `/api/hilos/documento`. */
export interface Documento {
    hilo: string; titulo: string; error?: string;
    carpeta?: string; archivo?: string; subir?: string;
    archivos?: { nombre: string; ruta: string }[];
    /** el archivo, como lo da la API: su markdown (sin convertir) o su texto */
    markdown?: string; texto?: string;
    /** la ruta del archivo cuando no se muestra entero (un binario, el resto de uno muy grande): se ofrece bajarlo */
    descarga?: string;
    /** una imagen que la página muestra: su ruta, para pedirla a `/api/archivos/bajar` con `ver` */
    imagen?: string;
    /** lo que pesa el archivo, en bytes: lo dice mientras llega un .html grande */
    bytes?: number;
    /** lo que hay que saber de lo que se muestra (que se cortó) */
    aviso?: string;
    /** un .html, para verlo dibujado: su ruta como la entiende `/api/archivos/ver` (con «máquina:» si es de otra) */
    ver?: string;
    maquina?: string;
    /** un .md que se muestra entero: la versión de lo que se leyó (para guardarlo sin pisar un cambio de afuera) y por
     *  qué no se guarda desde aquí ("" si se puede) */
    version?: string;
    solo_lectura?: string;
    /** los tramos que escribe un programa, que no se editan en su lugar; sin ellos, un telar de antes, que no sabe */
    generados?: Generado[] | null;
    /** no estaba donde se pidió y se halló en otra máquina: cuál (también si es esta) */
    hallado_en?: string;
    /** lo que no se pudo (con `error`, la frase): qué pasó, la ruta, dónde se buscó y la carpeta más cercana que sí está */
    falla?: Falla | null;
}

/** Lo que no se pudo leer, como lo da la API (telar.servicios.documentos, `Falla`). */
export interface Falla { caso: CasoDocumento; ruta?: string; maquina?: string; buscado?: string[]; carpeta?: string }

/** Adónde vuelve la vista de un objeto (web/objeto.ts): cómo se nombra («Telar · conversación») y cómo se va. */
export interface Vuelta { nombre: string; ir: () => void }

const ES_HTML = /\.html?$/i;
/** La máquina delante de una ruta («servidor:» en «servidor:docs/x.md»), como la entiende `/api/archivos`. */
const MAQUINA = /^[A-Za-z0-9][\w-]*:(?!\/\/)/;

/** Cómo se nombra un documento en una línea: su archivo, sin la carpeta ni `.md`. */
const nombreDe = (ruta: string): string => (ruta.split('/').pop() ?? ruta).replace(/\.(md|markdown)$/i, '');

/** Lo que sabe cada visor dibujado: lo que muestra, por dónde pasó (para volver), cómo cerrarlo y sus comentarios. */
interface Estado {
    hilo: string; archivo: string;
    historial: { hilo: string; archivo: string }[];
    markdown: (texto: string) => string;
    cerrar?: () => void;
    capa?: Capa;
    /** la barra de la derecha (sus comentarios y sus conexiones): una por visor, que sigue de un archivo al otro */
    lado?: Lado;
    /** el número de la lectura que va: una que llega tarde (se pidió otro mientras) no se dibuja */
    n: number;
    /** el .md que se muestra, para editarlo: su ruta como la quiere la API, su texto y su versión; o por qué no se puede */
    editable?: { ruta: string; texto: string; version: string; razon: string };
    /** editándolo (web/editar.ts) */
    edicion?: Edicion;
    /** lo que se edita en su lugar, de a un fragmento (web/fragmento.ts) */
    fragmentos?: Fragmentos;
    /** vuelve a dibujar la primera fila del documento que se muestra (al entrar y salir de editar) */
    pintarBarra?: () => void;
    /** lo que no se pudo mostrar (la ruta que se copia, la carpeta que se abre) y la animación de su fondo */
    falla?: { ruta: string; carpeta: string; descarga: string; alHtml?: boolean };
    /** deja de escuchar al iframe de un .html dibujado (lo que avisa si no llegó) */
    soltarMarco?: () => void;
    fondo?: { parar(): void };
    /** el archivo que se muestra, desde la raíz o entero (con «máquina:» si es de otra); y lo marcado en él */
    ruta?: string;
    marcado?: string;
    /** las líneas de la fuente de lo marcado, desde 1 (las de sus bloques: `data-src`, web/fuente.ts); sin ellas, no se sabe */
    lineas?: [number, number];
    /** el archivo que se muestra, como lo quiere `/ver?ruta=…` (su pestaña propia): solo en la ventana, no en `/ver` */
    pestana?: string;
}
const estados = new WeakMap<HTMLElement, Estado>();

/** Una conexión del grafo (`/api/modulos/grafo/vecinos`): «origen —tipo→ destino», con dónde del destino (`locus`)
 *  y por qué. Las rutas `_abs` son de la máquina del documento. */
interface Arista {
    origen: string; tipo: string; destino: string; titulo_destino?: string; titulo_origen?: string;
    locus?: string; porque?: string; estado: 'ok' | 'roto' | 'externo'; origen_abs?: string; destino_abs?: string;
}

/** Las máquinas que no tienen el módulo «grafo» ('' esta): no se les vuelve a preguntar. */
const sinGrafo = new Set<string>();

// ── el modo lectura ───────────────────────────────────────────────────────────────────────────────────────────────

/** Si se lee en la prosa: lo elegido en este navegador para el modo puesto (foco, o lo demás); sin elegir, en foco sí. */
const enFoco = (): boolean => (globalThis.document?.body?.dataset.modo ?? '') === 'foco';
const llaveLectura = (): string => `telar.visor.lectura.${enFoco() ? 'foco' : 'otro'}`;
export function lecturaPuesta(): boolean {
    try {
        const v = globalThis.localStorage?.getItem(llaveLectura());
        if (v === 'si' || v === 'no') return v === 'si';
    } catch { /* sin almacén */ }
    return enFoco();
}
function recordarLectura(si: boolean): void {
    try { globalThis.localStorage?.setItem(llaveLectura(), si ? 'si' : 'no'); } catch { /* sin almacén */ }
}

/** Pone o saca el modo lectura en el visor que se ve: la prosa en el markdown, la ventana más grande, el ícono encendido. */
function ponerLectura(el: HTMLElement, si: boolean): void {
    el.classList.toggle('lectura', si);
    el.closest('dialog')?.classList.toggle('lectura', si);
    el.closest('.ventana')?.classList.toggle('lectura', si);
    el.querySelector('.md')?.classList.toggle('prosa', si);
    el.querySelector('.md')?.classList.toggle('prosa-md', si);
    el.querySelector('[data-accion="doc-lectura"]')?.classList.toggle('si', si);
}

// ── la ventana ────────────────────────────────────────────────────────────────────────────────────────────────────

/** Lo de adentro del visor: la primera fila; abajo, el contenido y la barra de la derecha. */
export const ESQUELETO = '<div class="v-documento"><div class="doc-barra"></div><div class="doc-medio">'
    + '<div class="doc-cuerpo" tabindex="-1"></div><aside class="doc-lado" hidden></aside></div></div>';

/** El visor abierto, si hay uno: se abre uno solo, y abrir otro archivo con él abierto lo muestra en el mismo. */
let abierto: { el: HTMLElement; cerrar: (devolverFoco: boolean) => void } | undefined;

/** Abre el archivo (`archivo`, de la carpeta de `hilo`, o sin hilo, uno que la página puede leer) en el visor: en una
 *  ventana nueva, o en la que ya está abierta (y «‹» vuelve al que se veía). `markdown`: cómo se convierte el markdown de
 *  lo que no es el documento (el porqué de una conexión). */
export function abrir(hilo: string, archivo: string, markdown: (texto: string) => string): void {
    if (abierto) { ir(abierto.el, hilo, archivo); return; }
    // lo que tenía el foco: vuelve ahí al cerrar (la terminal, la caja de escribir, una fila del dashboard)
    const antes = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    let devolver = true;
    // seleccionar arrastrando (para comentar) y soltar fuera de la ventana no es un clic fuera: no la cierra
    let desdeAdentro = false;
    void abrirVentana({ clase: 'ventana-documento', cuerpo: ESQUELETO }, {
        clase: 'ventana-documento',
        foco: '.doc-cuerpo',
        puedeCerrar: () => {
            const si = !desdeAdentro; desdeAdentro = false;
            if (!si) return false;
            // editando con cambios sin guardar: pregunta, y cierra solo si se descartaron o se guardaron
            const ed = abierto && enEdicion(abierto.el);
            if (ed?.sucia) { const cerrarla = abierto!.cerrar; void ed.salir().then(ok => { if (ok) cerrarla(true); }); return false; }
            return true;
        },
        montar: (d, cerrar) => {
            d.addEventListener('pointerdown', e => { desdeAdentro = !!(e.target as Element).closest?.('.ventana'); }, true);
            d.addEventListener('keydown', () => { desdeAdentro = false; }, true);
            const el = d.querySelector<HTMLElement>('.v-documento')!;
            abierto = { el, cerrar: f => { devolver = f; cerrar(undefined); } };
            void montar(el, hilo, archivo, markdown, { cerrar: () => cerrar(undefined) });
            // la barra de mensaje de la página, adentro: la ventana deja quieto lo de abajo
            const soltarBarra = barraUnica.encima(el.parentElement!, () => loAbierto(el));
            return () => {
                soltarBarra();
                estados.get(el)?.capa?.soltar();
                estados.get(el)?.edicion?.soltar();
                estados.get(el)?.fragmentos?.soltar();
                estados.get(el)?.fondo?.parar();
                if (abierto?.el === el) abierto = undefined;
            };
        },
    }).then(() => { if (devolver && antes?.isConnected) antes.focus({ preventScroll: true }); });
}

/** Cierra el visor, si está abierto. `devolverFoco`: false cuando la página se va a otra parte (un hilo, el dashboard), que
 *  pone el foco donde corresponde. Editando con cambios sin guardar, pregunta antes. */
export function cerrar(devolverFoco = true): void {
    const a = abierto;
    if (!a) return;
    void dejarDeEditar(a.el).then(ok => { if (ok) a.cerrar(devolverFoco); });
}

/** Lo que se está editando en el visor: el archivo entero o un fragmento. */
function enEdicion(el: HTMLElement): Edicion | Fragmentos | undefined {
    const st = estados.get(el);
    return st?.edicion ?? (st?.fragmentos?.abierto ? st.fragmentos : undefined);
}

/** Si se puede dejar lo que se muestra: no se está editando, o se salió de editar (preguntando, si había cambios). */
async function dejarDeEditar(el: HTMLElement): Promise<boolean> {
    const ed = enEdicion(el);
    return !ed || await ed.salir();
}

/** De qué se habla en un visor (`el`), para la barra de mensaje: el archivo que muestra (`archivo:<ruta>`) y, si hay algo
 *  marcado en él, sus líneas (`archivo:<ruta>#L12-L18`: componentes/direccion.ts, `deLineas`) y lo marcado, entero, como
 *  contexto. Una carpeta, o lo que no se pudo leer, por lo que se sabe: el archivo pedido, o el hilo de la carpeta. */
export function loAbierto(el: HTMLElement): barraUnica.Abierto {
    const st = estados.get(el);
    const ruta = st?.ruta ?? '', maquina = MAQUINA.exec(ruta)?.[0] ?? '', nombre = nombreVisible(ruta || st?.archivo || st?.hilo || '');
    if (!ruta) return { llave: `visor:${st?.hilo ?? ''}|${st?.archivo ?? ''}`, clase: 'pantalla', conversar: false,
        sobre: st?.archivo ? escribirDireccion('archivo', st.archivo) : escribirDireccion('hilo', st?.hilo ?? ''), titulo: nombre,
        contexto: { titulo: nombre, origen: 'el visor de archivos', texto: `la persona mira ${st?.archivo || `la carpeta del hilo ${st?.hilo ?? ''}`}` } };
    const direccion = escribirDireccion('archivo', ruta.slice(maquina.length), maquina.slice(0, -1)), marcado = st?.marcado ?? '';
    const corto = marcado.replace(/\s+/g, ' ').trim();
    const lineas = marcado && st?.lineas ? deLineas(direccion, ...st.lineas) : direccion;
    return { llave: direccion, direccion, clase: 'cosa', sobre: lineas,
        titulo: corto ? `${nombre}: «${corto.length > 60 ? `${corto.slice(0, 59).trimEnd()}…` : corto}»` : nombre,
        ...marcado ? { contexto: { titulo: nombre, origen: 'lo marcado en el visor', texto: marcado, direccion: lineas } } : {} };
}

/** Las líneas de la fuente (desde 1) de lo seleccionado en `cuerpo`: las de los bloques donde empieza y donde termina. */
function lineasDe(sel: Selection, cuerpo: HTMLElement): [number, number] | undefined {
    const bloque = (n: Node | null) => (n?.nodeType === Node.ELEMENT_NODE ? n as Element : n?.parentElement)?.closest<HTMLElement>('[data-src]');
    const r = sel.rangeCount ? sel.getRangeAt(0) : undefined;
    const a = fuente.lineas(bloque(r?.startContainer ?? null)?.dataset.src), b = fuente.lineas(bloque(r?.endContainer ?? null)?.dataset.src);
    if (!a || !b || !cuerpo.contains(bloque(r!.startContainer)!)) return undefined;
    // data-src: desde 0, la última sin contar
    return [Math.min(a[0], b[0]) + 1, Math.max(a[1], b[1])];
}

/** Lo marcado en el documento: de eso se habla en la barra de mensaje. Ir a escribir en ella se lleva la selección, y lo marcado
 *  se queda; marcar otra cosa lo cambia, y soltarlo (un clic en el texto) lo quita. */
function seguirMarcado(el: HTMLElement): void {
    el.ownerDocument?.addEventListener('selectionchange', () => {
        const st = estados.get(el);
        // en la barra, o en la lista de su destino (un menú, que se lleva el foco y colapsa la selección), lo marcado sigue
        if (!st || !el.isConnected || document.activeElement?.closest?.('.mensaje, .ventana-menu')) return;
        const sel = getSelection(), cuerpo = partes(el).cuerpo;
        const n = sel?.anchorNode, marcado = sel && !sel.isCollapsed && n && cuerpo?.contains(n) ? sel.toString().trim().slice(0, 8000) : '';
        if (marcado === (st.marcado ?? '')) return;
        st.marcado = marcado;
        st.lineas = marcado && sel && cuerpo ? lineasDe(sel, cuerpo) : undefined;
        barraUnica.alDia();
    });
}

/** Si el visor está abierto. */
export const estaAbierto = (): boolean => !!abierto;

// ── lo de adentro ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Otro archivo, desde el que se muestra: se anota este para volver. */
function ir(el: HTMLElement, hilo: string, archivo: string): void {
    const st = estados.get(el);
    if (!st) return;
    if (enEdicion(el)) { void dejarDeEditar(el).then(ok => { if (ok) ir(el, hilo, archivo); }); return; }
    st.historial.push({ hilo: st.hilo, archivo: st.archivo });
    void montar(el, hilo, archivo, st.markdown);
}

/** La dirección de la pestaña propia de un archivo (`/ver?ruta=…`, la de `telar abrir`), en esta página. */
export const direccionVer = (ruta: string): string => `${location.origin}/ver?ruta=${encodeURIComponent(ruta)}`;

/** Abre el archivo en su pestaña propia, a todo el ancho: en el gesto que lo pide, sin `await` antes (web/abrir.ts). */
function abrirEnPestana(ruta: string): void { void abrirPestana(direccionVer(ruta)); }

/** Al anterior; false si no hay. */
function atras(el: HTMLElement): boolean {
    const st = estados.get(el);
    if (st && enEdicion(el)) { if (st.historial.length) void dejarDeEditar(el).then(ok => { if (ok) atras(el); }); return !!st.historial.length; }
    // lo que no está, adonde navegó un .html dibujado: volver es volver a él
    if (st?.falla?.alHtml) { void montar(el, st.hilo, st.archivo, st.markdown); return true; }
    const previo = st?.historial.pop();
    if (!st || !previo) return false;
    void montar(el, previo.hilo, previo.archivo, st.markdown);
    return true;
}

/** Dónde se dibuja: la barra y el cuerpo del visor (o el visor entero, si no los tiene: una prueba). */
function partes(el: HTMLElement): { barra?: HTMLElement; cuerpo?: HTMLElement } {
    return { barra: el.querySelector?.<HTMLElement>('.doc-barra') ?? undefined, cuerpo: el.querySelector?.<HTMLElement>('.doc-cuerpo') ?? undefined };
}

function poner(el: HTMLElement, barra: string, cuerpo: string): void {
    const p = partes(el);
    if (p.barra && p.cuerpo) {
        p.barra.innerHTML = barra;
        p.cuerpo.innerHTML = cuerpo;
        p.cuerpo.scrollTop = 0;
    } else {
        el.innerHTML = barra + `<div class="doc-cuerpo">${cuerpo}</div>`;
    }
}

/** La primera fila: «‹» si hay a qué volver, el nombre del archivo como título (tal cual, gris, con su ruta entera al
 *  pasar el mouse) y, a la derecha, lo que se le hace y la ✕. */
function barra(nombre: string, ruta: string, previo: { hilo: string; archivo: string } | undefined,
    o: { html?: boolean; md?: boolean; editar?: { editando: boolean; razon: string }; pestana?: boolean } = {}): string {
    const volver = previo ? { accion: 'doc-atras', icono: I.atras, ayuda: `volver a ${nombreDe(previo.archivo) || previo.hilo || 'lo anterior'} (⌫)` } : undefined;
    const editando = !!o.editar?.editando;
    const editar = !o.editar ? [] : o.editar.razon
        ? [{ accion: 'doc-editar', icono: I.editar, clase: 'apagada', ayuda: `no se edita desde aquí: ${o.editar.razon}` }]
        : editando ? [{ accion: 'doc-guardar', icono: I.guardar, tono: 'amarillo', ayuda: 'guardar (⌘S): en el archivo, y queda en un commit; si cambió en el disco desde que lo abriste, no lo pisa' },
            { accion: 'doc-editar', icono: I.editar, tono: 'amarillo', si: true, ayuda: 'dejar de editar (⎋): vuelve a leer; si hay cambios sin guardar, pregunta' }]
        : [{ accion: 'doc-editar', icono: I.editar, tono: 'amarillo', ayuda: 'editar (e): el texto fuente del .md entero, en el lugar de lo dibujado. Para cambiar un párrafo, un ítem o una celda, el lápiz que aparece a su lado' }];
    return barraPantalla({
        volver,
        nombre, literal: true, ayuda: ruta || nombre,
        acciones: [
            ...(o.html ? [{ accion: 'doc-codigo', texto: 'código', ayuda: 'ver el código del .html, o de vuelta dibujado' }] : []),
            ...(o.md && !editando ? [{ accion: 'doc-lectura', icono: I.lectura, tono: 'violeta', si: lecturaPuesta(),
                ayuda: 'leer cómodo (l): la letra y el ancho de la lectura de un hilo, en una columna al medio; de entrada en el modo foco' }] : []),
            ...editar,
            ...(o.pestana ? [{ accion: 'doc-pestana', icono: I.externo,
                ayuda: 'abrirlo en una pestaña propia del navegador (p), a todo el ancho' }] : []),
            { accion: 'doc-cerrar', icono: I.cerrar, ayuda: 'cerrar (⎋)' },
        ],
    });
}

/** Cómo se nombra lo que se muestra en la primera fila: el archivo (de otra máquina, con ella delante), o la carpeta. */
function nombreVisible(ruta: string): string {
    const maquina = MAQUINA.exec(ruta)?.[0] ?? '', sin = ruta.slice(maquina.length).replace(/\/$/, '');
    return maquina + (sin.split('/').pop() || sin || '.');
}

/** El HTML de los candidatos a una ruta: cada uno con su carpeta tenue y su nombre, en una columna. */
function htmlCandidatos(ruta: string, { candidatos, mas }: { candidatos: string[]; mas: boolean }): string {
    const filas = candidatos.map(c => {
        const sin = c.slice((MAQUINA.exec(c)?.[0] ?? '').length), i = sin.lastIndexOf('/');
        return `<a data-hilo="" data-archivo="${esc(c)}" title="${esc(c)}"><span class="dir">${esc(sin.slice(0, i + 1))}</span>${esc(sin.slice(i + 1))}</a>`;
    }).join('');
    return `<nav class="candidatos"><p class="nada">hay ${candidatos.length}${mas ? ' o más' : ''}`
        + ` archivos que se llaman así, los más cercanos primero. ¿Cuál?</p>${filas}</nav>`;
}

/** El contenido: el archivo (o la carpeta, o lo que no se pudo: `fallaDe`). Los enlaces a otro archivo (o a la carpeta de
 *  arriba) llevan su hilo y su ruta en `data-*`: los atiende el visor, sin navegar. `o.pedido`: la ruta que se pidió (la de la
 *  falla, si la API no la dice); `o.volver`: el nombre del anterior, si hay. */
function contenido(d: Documento, o: { pedido?: string; volver?: string } = {}): string {
    const enlace = (ruta: string, texto: string, clase = '') =>
        `<a class="${clase}" data-hilo="${esc(d.hilo)}" data-archivo="${esc(ruta)}">${esc(texto)}</a>`;
    if (d.error) return capaFallaDocumento(fallaDe(d, o.pedido ?? '', o.volver));
    // hallado en otra máquina: lo dice primero, con el ícono de lo que vive en otra parte
    const hallado = d.hallado_en ? `<p class="nada doc-hallado"><span class="i tono-remoto">${I.remoto}</span> ${esc(d.aviso || `en ${d.hallado_en}`)}</p>` : '';
    const aviso = hallado || (d.aviso ? `<p class="nada">${esc(d.aviso)}</p>` : '');
    if (!d.archivo) {
        // una carpeta: lo que tiene, uno por línea (las carpetas primero, y la de arriba)
        return aviso + `<nav class="carpeta">${d.subir !== undefined ? enlace(d.subir, '../', 'dir') : ''}`
            + (d.archivos ?? []).map(a => enlace(a.ruta, a.nombre, a.nombre.endsWith('/') ? 'dir' : '')).join('')
            + (d.archivos?.length ? '' : '<p class="nada">vacía</p>') + '</nav>';
    }
    const archivo = d.imagen ? `<button type="button" class="doc-imagen" data-accion="doc-imagen" title="verla grande">`
            + `<img src="${esc(`${direccionBajar(d.imagen)}&ver=1`)}" alt="${esc(nombreDe(d.imagen))}"></button>`
        : d.ver ? marcoHtml(d)
        : d.markdown !== undefined && d.markdown !== '' ? `<div class="md doc-contenido${lecturaPuesta() ? ' prosa prosa-md' : ''}">${fuente.dibujar(d.markdown, { fragmentos: true })}</div>`
        : `<pre class="doc-texto doc-contenido" data-src="0-${(d.texto ?? '').split('\n').length}">${esc(d.texto ?? '')}</pre>`;
    return aviso + `<article${d.ver ? ` class="con-iframe${cargando(d) ? ' cargando' : ''}"` : ''}>${archivo}`
        + (d.descarga || d.imagen ? `<p><a href="${direccionBajar(d.descarga || d.imagen || '')}" download>bajar ${esc(d.archivo.split('/').pop() ?? '')}</a></p>` : '')
        + '</article>';
}

/** Lo que el navegador muestra solo, sin correr nada (una imagen, un PDF, un audio, un video): un binario así se ofrece
 *  abrir en una pestaña. Los mismos que manda para mostrarse `/api/archivos/bajar` con `ver` (telar.api, VER_EN_PESTANA). */
const SE_VE_SOLO = /\.(png|jpe?g|gif|webp|avif|pdf|mp3|m4a|ogg|wav|mp4|webm|mov)$/i;

/** Desde cuánto un .html dice lo que pesa mientras llega (uno de otra máquina, siempre: se trae por el bus antes). */
const AVISAR_DESDE = 2 * 1024 * 1024;

/** Un tamaño, como se le dice a la persona: «24,1 MB» (o «320 KB»). */
export function peso(bytes: number): string {
    return bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1048576).toFixed(1).replace('.', ',')} MB`;
}

/** La línea que dice que un .html todavía llega ("" si es chico y de aquí, que llega enseguida). */
function cargando(d: Documento): string {
    const pesa = d.bytes ?? 0;
    if (d.maquina) return `trayéndolo de ${d.maquina}${pesa ? ` (${peso(pesa)})` : ''}…`;
    return pesa > AVISAR_DESDE ? `cargando ${peso(pesa)}…` : '';
}

/** Un .html dibujado: su iframe aislado, que lo pide entero a `/api/archivos/ver` (sus scripts corren en un origen
 *  propio, sin la llave ni la API de la página); mientras llega uno grande, una línea que dice cuánto pesa (el iframe,
 *  escondido hasta que cargue: `vigilarMarco`); y el lugar de su código, que se pide al mirarlo (`alternarCodigo`). */
function marcoHtml(d: Documento): string {
    const linea = cargando(d);
    return (linea ? `<p class="nada doc-cargando">${esc(linea)}</p>` : '')
        + `<iframe sandbox="allow-scripts allow-popups" src="/api/archivos/ver?ruta=${encodeURIComponent(d.ver ?? '')}" title="${esc(d.archivo ?? '')}"></iframe>`
        + '<pre class="doc-texto" hidden></pre>';
}

/** El iframe de un .html dibujado: cuando carga, se quita la línea de «cargando»; si `/api/archivos/ver` dice que no
 *  llegó (una página suya que lo avisa por `postMessage`, web/html-protocolo.ts), el visor muestra el estado de esa falla
 *  en su lugar, como cualquier otra, y no la página de error en el iframe. La falla nombra lo que faltó: el .html, o la
 *  página a la que navegó (un enlace suyo); en ese caso, «volver» (⌫) vuelve al .html. Se suelta al mostrar otra cosa. */
function vigilarMarco(el: HTMLElement, st: Estado, n: number, d: Documento, volver?: string): void {
    const marco = partes(el).cuerpo?.querySelector<HTMLIFrameElement>('article iframe');
    if (!marco) return;
    const cargado = () => {
        marco.closest('article')?.classList.remove('cargando');
        marco.parentElement?.querySelector('.doc-cargando')?.remove();
    };
    const alMensaje = (e: MessageEvent) => {
        if (e.source !== marco.contentWindow || e.origin !== 'null' || st.n !== n) return;
        const m = delHtml(e.data);
        if (m?.tipo !== 'falla') return;
        const cuerpo = partes(el).cuerpo;
        if (!cuerpo) return;
        st.capa?.soltar();
        st.capa = undefined;
        st.lado?.ocultar();
        const propia = d.maquina && d.archivo && !MAQUINA.test(d.archivo) ? `${d.maquina}:${d.archivo}` : d.archivo || d.ver || '';
        // lo que falta no es el .html sino adonde fue después (un enlace suyo, otra dirección): se nombra eso, y
        // «volver» vuelve al .html
        const alHtml = m.navego === true || (!!m.ruta && m.ruta !== d.ver);
        const ruta = alHtml && m.ruta ? m.ruta : propia;
        const f = { caso: m.caso, ruta, porque: m.error, maquina: d.maquina ?? '',
            carpeta: d.carpeta && d.carpeta !== '.' ? d.carpeta : '', volver: alHtml ? nombreDe(propia) || propia : volver } as const;
        st.falla = { ruta, carpeta: f.carpeta, descarga: '', alHtml };
        cuerpo.innerHTML = capaFallaDocumento(f);
        animarFalla(el, st, n, m.caso);
    };
    marco.addEventListener('load', cargado, { once: true });
    window.addEventListener('message', alMensaje);
    st.soltarMarco = () => { window.removeEventListener('message', alMensaje); marco.removeEventListener('load', cargado); };
}

/** La dirección de un archivo para bajarlo entero (con «máquina:» delante, de otra: la API lo trae por trozos). */
const direccionBajar = (ruta: string): string => `/api/archivos/bajar?ruta=${encodeURIComponent(ruta)}`;

/** Baja un archivo entero, sin salir de la página. */
function bajar(ruta: string): void {
    const a = document.createElement('a');
    a.href = direccionBajar(ruta);
    a.download = ruta.split('/').pop() ?? '';
    document.body.appendChild(a);
    a.click();
    a.remove();
}

/** Las props del estado de una falla, de lo que dice la API: sin `falla` (una API de antes), «no se pudo leer» con su frase. */
export function fallaDe(d: Documento, pedido: string, volver?: string): Parameters<typeof capaFallaDocumento>[0] {
    const f = d.falla;
    return { caso: f?.caso ?? 'no-se-lee', ruta: f?.ruta || pedido || d.archivo || d.titulo, porque: d.error,
        maquina: f?.maquina || d.maquina || '', carpeta: f?.carpeta || '', volver,
        bajar: !!d.descarga, pestana: !!d.descarga && SE_VE_SOLO.test(d.descarga) };
}

/** Lee el archivo (o la carpeta) y lo dibuja en el visor `el`. Sin `o`, sigue en el que estaba (un clic adentro); con él,
 *  empieza de nuevo (sin a qué volver), y `o.cerrar` es la ✕. `quieto`: es el mismo, que se vuelve a leer después de editar un
 *  fragmento: lo de antes queda a la vista hasta que llega, y no se mueve de donde estaba. */
export async function montar(el: HTMLElement, hilo: string, archivo: string, markdown: (texto: string) => string,
    o?: { cerrar?: () => void }, quieto = false): Promise<void> {
    el.classList.add('v-documento');
    let st = estados.get(el);
    if (!st || o) {
        st?.capa?.soltar();
        st = { hilo, archivo, historial: [], markdown, cerrar: o?.cerrar, n: 0, lado: st?.lado };
        estados.set(el, st);
    }
    const aside = el.querySelector?.<HTMLElement>('aside.doc-lado');
    if (aside && !st.lado) st.lado = new Lado(aside, entornoLado(), el);
    st.capa?.soltar();
    st.capa = undefined;
    st.fondo?.parar();
    st.fondo = undefined;
    st.falla = undefined;
    st.soltarMarco?.();
    st.soltarMarco = undefined;
    st.pestana = undefined;
    st.ruta = undefined;
    st.marcado = st.lineas = undefined;
    st.edicion?.soltar();
    st.edicion = undefined;
    // el fragmento recién guardado sigue puesto hasta que llega lo nuevo: soltarlo ya mostraría un instante lo de antes
    const conFragmentos = st.fragmentos;
    if (!quieto) conFragmentos?.soltar();
    st.fragmentos = undefined;
    st.editable = undefined;
    st.pintarBarra = undefined;
    st.hilo = hilo; st.archivo = archivo;
    const n = ++st.n;
    if (!el.dataset.atendido) atender(el);
    el.dataset.hilo = hilo;
    el.dataset.archivo = archivo;
    delete el.dataset.listo;
    const previo = st.historial.at(-1);
    // una ruta que nombró un agente y tiene varios candidatos: se elige uno, sin pedir nada
    const ofrecido = !hilo ? ofrecidosPara(archivo) : undefined;
    if (ofrecido) {
        st.lado?.ocultar();
        poner(el, barra(nombreVisible(archivo), archivo, previo), htmlCandidatos(archivo, ofrecido));
        el.dataset.listo = '1';
        return;
    }
    if (!quieto && partes(el).cuerpo) poner(el, barra(nombreVisible(archivo || hilo), archivo, previo), '<p class="nada">leyendo…</p>');
    let d: Documento;
    try {
        const r = await fetch(`/api/hilos/documento?hilo=${encodeURIComponent(hilo)}&archivo=${encodeURIComponent(archivo)}`, { cache: 'no-store' });
        const j = await r.json() as Documento & { detail?: string };
        d = r.ok ? { ...j, subir: j.subir ?? undefined } : { hilo, titulo: hilo, error: typeof j.detail === 'string' ? j.detail : `la API respondió ${r.status}` };
    } catch (e) {
        d = { hilo, titulo: hilo, error: `la API no respondió: ${(e as Error).message}` };
    }
    if (st.n !== n) { conFragmentos?.soltar(); return; }
    // la ruta del archivo desde la raíz, o entera (con `~`, o con «máquina:» si es de otra), que es como la quieren
    // `/api/archivos/ver`, los comentarios y el grafo: la de uno de la carpeta de un hilo (`doc:`) es relativa a ella. «no
    // existe» es lo que dice la API de uno que no está
    const existe = !!d.archivo && !d.error && d.texto !== 'no existe';
    const enRaiz = !d.archivo ? '' : !hilo || MAQUINA.test(d.archivo) ? d.archivo : rutas.unir(modelo.porNombre(hilo)?.ruta ?? '', d.archivo);
    // un .html que se pudo leer se ve dibujado
    if (existe && d.texto !== undefined && !d.descarga && ES_HTML.test(d.archivo ?? '')) d.ver = enRaiz;
    // desde dónde se resuelven los enlaces relativos del documento: el archivo que se muestra, como lo dice la API (lo que
    // no se pudo, como se pidió: así «reintentar» y volver a él piden lo mismo)
    st.archivo = d.error ? archivo : d.archivo || d.carpeta || archivo;
    el.dataset.archivo = st.archivo;
    // uno de esta máquina hallado aquí (se pidió en otra): con ella delante, como los de allá
    const aqui = d.hallado_en && d.archivo && !MAQUINA.test(d.archivo) ? `${d.hallado_en}:` : '';
    const visible = d.error ? nombreVisible(d.falla?.ruta || archivo || d.titulo)
        : d.archivo ? aqui + nombreVisible(d.archivo) : `${nombreVisible(d.carpeta && d.carpeta !== '.' ? d.carpeta : d.titulo || archivo)}/`;
    const esMd = !!d.markdown && !d.error;
    // un .md entero se edita, si la API dice su versión y nada en contra (de otra máquina con un telar de antes, solo se lee)
    if (esMd && existe) st.editable = { ruta: enRaiz, texto: d.markdown!, version: d.version ?? '',
        razon: d.solo_lectura || (d.version ? '' : `${d.maquina ? `${d.maquina} tiene` : 'la API es de'} un telar de antes, que no sabe guardar`) };
    // su pestaña propia (`/ver`, la de `telar abrir`): desde la ventana, que tiene a qué volver; en `/ver` misma, no
    st.pestana = existe && st.cerrar ? enRaiz : undefined;
    st.ruta = existe ? enRaiz : undefined;
    barraUnica.alDia();
    const fila = () => barra(visible, d.archivo || d.carpeta || archivo, previo,
        { html: !!d.ver, md: esMd, editar: st.editable && { editando: !!st.edicion, razon: st.editable.razon }, pestana: !!st.pestana });
    st.pintarBarra = () => { const b = partes(el).barra; if (b) b.innerHTML = fila(); };
    const volver = previo ? nombreDe(previo.archivo) || previo.hilo || 'lo anterior' : undefined;
    const dondeIba = quieto ? partes(el).cuerpo?.scrollTop ?? 0 : 0;
    const conFoco = quieto && !!partes(el).cuerpo?.contains(document.activeElement);
    if (quieto) conFragmentos?.soltar();
    poner(el, fila(), contenido(d, { pedido: archivo, volver }));
    const alLugar = partes(el).cuerpo;
    if (quieto && alLugar) { alLugar.scrollTop = dondeIba; if (conFoco) alLugar.focus({ preventScroll: true }); }
    if (d.error) {
        const f = fallaDe(d, archivo, volver);
        st.falla = { ruta: f.ruta, carpeta: f.carpeta ?? '', descarga: d.descarga ?? '' };
        animarFalla(el, st, n, f.caso);
    }
    if (d.ver) vigilarMarco(el, st, n, d, volver);
    if (partes(el).cuerpo) ponerLectura(el, esMd && lecturaPuesta());
    // la barra de la derecha: con un archivo que se ve; no con una carpeta ni un error
    const lado = st.lado;
    if (!lado || !existe) lado?.ocultar(); else if (!quieto) lado.empezar();
    if (lado && existe && esMd) datos(lado, d.markdown!);
    el.dataset.listo = '1';
    // sus comentarios: un .md o un texto que se muestra entero, y un .html dibujado (sobre lo que se ve, por su iframe:
    // web/comentarios-html.ts)
    const cuerpo = partes(el).cuerpo;
    const cont = cuerpo?.querySelector<HTMLElement>(d.ver ? 'article' : '.doc-contenido');
    if (cuerpo && cont && st.editable && !st.editable.razon) {
        const { ruta, texto, version } = st.editable;
        st.fragmentos = new Fragmentos({ cuerpo, contenido: cont, ruta, texto, version, generados: d.generados ?? null, maquina: d.maquina,
            releer: () => { if (estados.get(el) === st && st.n === n) void montar(el, st.hilo, st.archivo, st.markdown, undefined, true); } });
    }
    const marco = d.ver ? cuerpo?.querySelector<HTMLIFrameElement>('article iframe') : undefined;
    if (lado && existe && cuerpo && cont && !d.descarga) {
        const texto = d.markdown || d.texto || '';
        const p = { visor: el, cuerpo, contenido: cont, ruta: enRaiz, fuente: d.ver ? '' : texto, md: !!d.markdown,
            lista: lado.lugar('comentarios'), markdown, lado: {
                mostrar: () => lado.mostrar('comentarios'),
                cuenta: (c: Cuenta) => lado.cuenta('comentarios', c),
                decidir: (abiertos: number) => lado.decidir(abiertos),
            } };
        st.capa = marco ? new CapaHtml(p, marco, { escape: () => escape(el) }) : new Capa(p);
        void st.capa.cargar();
    } else if (lado && existe) {
        lado.lugar('comentarios').innerHTML = `<p class="nada">${d.imagen ? 'una imagen' : 'este archivo no se muestra entero:'} no se comenta</p>`;
        lado.decidir(0);
    }
    if (existe) void conexiones(el, enRaiz, markdown, n);
}

/** La animación de fondo de una falla (la del estado de una terminal, web/animaciones.ts): se carga al usarla, y si para
 *  entonces el visor ya muestra otra cosa, no se pone. */
function animarFalla(el: HTMLElement, st: Estado, n: number, caso: CasoDocumento): void {
    const fondo = el.querySelector?.<HTMLElement>('.estado-documento .estado-fondo');
    if (!fondo) return;
    void Promise.all([import('../componentes/animaciones/index'), import('./animaciones')]).then(([, m]) => {
        if (st.n !== n || !fondo.isConnected) return;
        const { animacion, tinta } = fondoDe(caso);
        st.fondo = m.animacion(fondo, fondo.dataset.animacion || animacion, { semilla: Number(fondo.dataset.semilla) || 1, tinta });
    }, () => { /* sin animación: la ventana dice lo mismo */ });
}

/** Lo que se puede hacer con lo que no se pudo mostrar: abrir la carpeta más cercana, reintentar, copiar la ruta. */
function hacerFalla(el: HTMLElement, accion: string): void {
    const st = estados.get(el);
    if (!st?.falla) return;
    if (accion === 'falla-carpeta' && st.falla.carpeta) ir(el, '', st.falla.carpeta);
    else if (accion === 'falla-bajar' && st.falla.descarga) bajar(st.falla.descarga);
    else if (accion === 'falla-pestana' && st.falla.descarga) void abrirPestana(`${location.origin}${direccionBajar(st.falla.descarga)}&ver=1`);
    else if (accion === 'falla-reintentar') void montar(el, st.hilo, st.archivo, st.markdown);
    else if (accion === 'falla-copiar') {
        const ruta = st.falla.ruta;
        void copiar(ruta).then(ok => ui.estado(ok ? `copiada: ${ruta}` : `no se pudo copiar: ${ruta}`));
    }
}

/** Los datos del frontmatter de un .md (web/frontmatter.ts), en su hoja de la barra: cada clave con su valor, como está
 *  escrito. Sin frontmatter, la hoja no aparece. */
function datos(lado: Lado, texto: string): void {
    const fm = frontmatter.leer(texto);
    lado.tener('datos', !!fm);
    if (!fm) return;
    lado.lugar('datos').innerHTML = !fm.datos.length ? `<p class="nada">el frontmatter (${fm.formato.toUpperCase()}) no tiene datos</p>`
        : `<dl class="doc-datos" data-formato="${fm.formato}">${fm.datos.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
    lado.cuenta('datos', { n: fm.datos.length, ayuda: `los datos del frontmatter (${fm.formato.toUpperCase()}): ${fm.datos.length}` });
}

/** Lo de la página que usa la barra de la derecha. */
function entornoLado(): ConstructorParameters<typeof Lado>[1] {
    let almacen: Storage | null = null;
    try { almacen = globalThis.localStorage ?? null; } catch { almacen = null; }
    return { body: document.body, almacen,
        pantalla: () => ({ width: window.screen?.width ?? window.innerWidth, height: window.screen?.height ?? window.innerHeight }) };
}

/** ⎋ que llega de adentro de un .html dibujado (su iframe tiene el foco, y la tecla no sube a la página): lo mismo que
 *  afuera, cierra el comentario abierto y, si no hay, el visor. */
function escape(el: HTMLElement): void {
    const st = estados.get(el);
    if (st?.capa?.cerrarTarjeta()) return;
    const c = st?.cerrar;
    if (c) void dejarDeEditar(el).then(ok => { if (ok) c(); });
}

/** Los clics y las teclas del visor: una vez por elemento. */
function atender(el: HTMLElement): void {
    el.dataset.atendido = '1';
    seguirMarcado(el);
    el.addEventListener('keydown', e => {
        const st = estados.get(el);
        // editando un fragmento, con el foco en otra parte: ⎋ deja el fragmento, no el documento
        if (e.key === 'Escape' && st?.fragmentos?.abierto) { e.preventDefault(); e.stopPropagation(); void st.fragmentos.salir(); return; }
        if (e.key === 'Escape' && st?.capa?.cerrarTarjeta()) { e.preventDefault(); e.stopPropagation(); return; }
        if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
        const t = e.target as HTMLElement;
        if (t.closest('input, textarea, select, [contenteditable]')) return;
        if (e.key === 'Backspace' && atras(el)) { e.preventDefault(); return; }
        // lo que no se pudo mostrar: ⏎ hace lo primero de su pie (el botón con el foco, si es uno de ellos)
        if (e.key === 'Enter' && st?.falla) {
            const b = t.closest<HTMLButtonElement>('.estado-documento button[data-accion]')
                ?? el.querySelector<HTMLButtonElement>('.estado-documento .ventana-pie button[aria-keyshortcuts="Enter"]');
            if (b) { e.preventDefault(); b.click(); return; }
        }
        if ((e.key === 'l' || e.key === 'L') && el.querySelector('[data-accion="doc-lectura"]')) { e.preventDefault(); alternarLectura(el); return; }
        if ((e.key === 'p' || e.key === 'P') && st?.pestana) { e.preventDefault(); e.stopPropagation(); abrirEnPestana(st.pestana); return; }
        if ((e.key === 'e' || e.key === 'E') && st?.editable && !st.edicion) { e.preventDefault(); void alternarEdicion(el); return; }
        if ((e.key === 'c' || e.key === 'C') && st?.capa?.comentarSeleccion()) e.preventDefault();
    });
    el.addEventListener('click', e => {
        const a = (e.target as HTMLElement).closest<HTMLElement>('a, [data-accion]');
        if (!a || !el.contains(a)) return;
        const st = estados.get(el);
        // lo de la barra (y lo de los comentarios, que lo atiende su capa): nunca sigue a la ventana, que se cerraría
        const accion = a.dataset.accion;
        if (accion) {
            e.preventDefault();
            if (accion === 'doc-cerrar') { const c = st?.cerrar; if (c) void dejarDeEditar(el).then(ok => { if (ok) c(); }); }
            else if (accion === 'doc-editar') void alternarEdicion(el);
            else if (accion === 'doc-guardar') void st?.edicion?.guardar().then(() => st.edicion?.enfocar());
            else if (accion === 'doc-releer') void st?.edicion?.releer();
            else if (accion === 'doc-atras') atras(el);
            else if (accion === 'doc-codigo') alternarCodigo(el, a);
            else if (accion === 'doc-pestana') { if (st?.pestana) abrirEnPestana(st.pestana); }
            else if (accion === 'doc-lectura') alternarLectura(el);
            else if (accion === 'doc-imagen') {
                const img = a.querySelector('img');
                if (img) void abrirImagen([{ src: img.src, pie: img.alt, ancho: img.naturalWidth, alto: img.naturalHeight }]);
            }
            else if (accion.startsWith('falla-')) hacerFalla(el, accion);
            return;
        }
        // una conexión: el otro documento, aquí (con su máquina delante si es de otra)
        if (a.dataset.conexion) { e.preventDefault(); ir(el, '', a.dataset.conexion); return; }
        // un enlace en el porqué de una conexión: uno de afuera, en otra pestaña; uno relativo, desde el
        // documento donde está escrita la conexión (su origen)
        const origen = a.closest<HTMLElement>('.porque')?.dataset.base;
        if (origen !== undefined) {
            const href = a.getAttribute('href') ?? '';
            e.preventDefault();
            if (/^https?:\/\//i.test(href)) void abrirPestana(href);
            else if (href && !href.startsWith('#') && !/^[a-z][a-z0-9+.-]*:/i.test(href)) {
                const maquina = MAQUINA.exec(origen)?.[0] ?? '', sin = origen.slice(maquina.length);
                const dest = decodeURIComponent(href.split('#')[0]);
                ir(el, '', maquina + (dest.startsWith('/') ? dest : rutas.unir(sin.slice(0, sin.lastIndexOf('/')), dest)));
            }
            return;
        }
        if (a.dataset.archivo !== undefined) {
            e.preventDefault();
            ir(el, a.dataset.hilo ?? '', a.dataset.archivo);
            return;
        }
        // un enlace del documento (o de un comentario): uno de afuera, en otra pestaña; uno relativo (otro archivo del
        // repositorio), aquí mismo, desde la carpeta del que se está leyendo
        const href = a.getAttribute('href') ?? '';
        if (!a.closest('.md, .coment-cuerpo') || !href || a.hasAttribute('download')) return;
        e.preventDefault();
        if (href.startsWith('#')) return;
        if (/^[a-z][a-z0-9+.-]*:/i.test(href)) { void abrirPestana(href); return; }
        const destino = decodeURIComponent(href.split('#')[0]);
        // en un documento de otra máquina, lo relativo y lo absoluto también son de allá
        const actual = el.dataset.archivo ?? '';
        const maquina = MAQUINA.exec(actual)?.[0] ?? '', sin = actual.slice(maquina.length);
        const base = sin.includes('/') ? sin.slice(0, sin.lastIndexOf('/')) : '';
        ir(el, el.dataset.hilo ?? '', maquina + (destino.startsWith('/') ? destino : rutas.unir(base, destino)));
    });
}

/** Editar el .md que se muestra, o dejar de editarlo (preguntando, si hay cambios sin guardar). Al salir, si algo se guardó,
 *  se vuelve a leer el archivo: lo dibujado y los comentarios, anclados en el texto nuevo como tras un cambio de afuera. */
async function alternarEdicion(el: HTMLElement): Promise<void> {
    const st = estados.get(el);
    const cuerpo = partes(el).cuerpo;
    if (!st?.editable || !cuerpo) return;
    if (st.edicion) { await st.edicion.salir(); return; }
    if (st.editable.razon) { ui.estado(`«${nombreDe(st.archivo)}» no se edita desde aquí: ${st.editable.razon}`); return; }
    if (st.fragmentos?.abierto && !await st.fragmentos.salir()) return;
    if (!st.editable) return; // salir del fragmento volvió a leer el archivo: el lápiz otra vez, sobre lo nuevo
    st.fragmentos?.esconder();
    const n = st.n;
    const releer = () => { if (estados.get(el) === st && st.n === n) void montar(el, st.hilo, st.archivo, st.markdown); };
    const ed = new Edicion(cuerpo, { ruta: st.editable.ruta, texto: st.editable.texto, version: st.editable.version, nombre: st.archivo.split('/').pop() || st.archivo }, {
        alSalir: guardo => {
            if (st.edicion === ed) st.edicion = undefined;
            if (guardo) releer();
            else { st.pintarBarra?.(); cuerpo.focus({ preventScroll: true }); }
        },
        releer: () => { if (st.edicion === ed) st.edicion = undefined; releer(); },
    });
    st.edicion = ed;
    if (!await ed.abrir()) { if (st.edicion === ed) st.edicion = undefined; return; }
    if (st.edicion === ed) st.pintarBarra?.();
}

/** El modo lectura, al revés de como está; se recuerda para el modo puesto. La selección y las marcas no cambian: es la
 *  misma página con otra letra. */
function alternarLectura(el: HTMLElement): void {
    const si = !el.classList.contains('lectura');
    recordarLectura(si);
    ponerLectura(el, si);
}

/** Un .html: dibujado o su código. El código se pide la primera vez que se muestra (`/api/archivos/ver` con `codigo`):
 *  el documento no lo trae, porque casi nunca se mira y puede pesar decenas de MB. */
function alternarCodigo(el: HTMLElement, a: HTMLElement): void {
    const marco = el.querySelector<HTMLIFrameElement>('article iframe'), codigo = el.querySelector<HTMLElement>('article pre');
    if (!marco || !codigo) return;
    const verCodigo = codigo.hidden;
    if (verCodigo && !codigo.dataset.pedido) {
        codigo.dataset.pedido = '1';
        codigo.textContent = 'leyendo el código…';
        void fetch(`${marco.getAttribute('src') ?? ''}&codigo=1`, { cache: 'no-store' })
            .then(async r => { codigo.textContent = r.ok ? await r.text() : `no se pudo leer el código (${r.status})`; })
            .catch((e: Error) => { codigo.textContent = `no se pudo leer el código: ${e.message}`; delete codigo.dataset.pedido; });
    }
    codigo.hidden = !verCodigo; marco.hidden = verCodigo;
    el.querySelector('article')?.classList.toggle('con-iframe', !verCodigo);
    const txt = a.querySelector('.txt');
    if (txt) txt.textContent = verCodigo ? 'dibujado' : 'código';
}

/** Pide al grafo las conexiones del archivo que muestra `el` (`ruta`, desde la raíz o absoluta, con «máquina:» si es
 *  de otra) y las pone en su pestaña de la barra, con su cuenta. Llegan después del archivo (el grafo lee el repositorio
 *  entero, y tarda): si para entonces el visor ya muestra otro, no se ponen. Sin el módulo, o sin conexiones, la hoja lo
 *  dice y la pestaña no cuenta. */
async function conexiones(el: HTMLElement, ruta: string, markdown: (texto: string) => string, n: number): Promise<void> {
    const maquina = MAQUINA.exec(ruta)?.[0].slice(0, -1) ?? '';
    const lado = estados.get(el)?.lado;
    const vigente = () => estados.get(el)?.n === n;
    const decir = (texto: string) => { if (lado && vigente()) { lado.lugar('conexiones').innerHTML = `<p class="nada">${esc(texto)}</p>`; lado.cuenta('conexiones', { n: null }); } };
    const SIN = `${maquina ? `${maquina} no tiene` : 'esta máquina no tiene'} el grafo de conocimiento (el módulo «grafo»)`;
    if (sinGrafo.has(maquina)) { decir(SIN); return; }
    let r: Response;
    try {
        r = await fetch(`/api/modulos/grafo/vecinos?ruta=${encodeURIComponent(ruta.slice(maquina ? maquina.length + 1 : 0))}`
            + (maquina ? `&maquina=${encodeURIComponent(maquina)}` : ''), { cache: 'no-store' });
    } catch (e) { decir(`el grafo no respondió: ${(e as Error).message}`); return; }
    if (r.status === 404) { sinGrafo.add(maquina); decir(SIN); return; }
    if (!vigente() || !lado) return;
    const lugar = lado.lugar('conexiones');
    if (!r.ok) { decir(`el grafo no pudo leer las conexiones (${r.status})`); return; }
    const v = await r.json() as { nodo?: { titulo?: string }; salientes?: Arista[]; entrantes?: Arista[] };
    const salen = v.salientes ?? [], llegan = v.entrantes ?? [];
    if (!vigente()) return;
    if (!salen.length && !llegan.length) { decir('ninguna conexión en el grafo: nada sale de este documento ni llega a él'); lado.cuenta('conexiones', { n: 0 }); return; }
    const en = (abs: string) => (maquina ? `${maquina}:${abs}` : abs);
    // el nombre que el otro le da a este documento, si dice algo más que su título o su archivo («mapa — el Fork»)
    const llano = (t: string) => t.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '');
    const propios = new Set([llano(v.nodo?.titulo ?? ''), llano(nombreDe(ruta))]);
    // las de un lado, una entrada por documento (el otro), con sus aristas debajo
    const grupo = (titulo: string, aristas: Arista[], sale: boolean): string => {
        if (!aristas.length) return '';
        const grupos = new Map<string, Arista[]>();
        for (const a of aristas) {
            const k = sale ? a.destino_abs ?? a.destino : a.origen_abs ?? a.origen;
            grupos.set(k, [...grupos.get(k) ?? [], a]);
        }
        const items = [...grupos].map(([abs, as]) => {
            const a = as[0], ruta = sale ? a.destino : a.origen;
            const nombre = (sale ? a.titulo_destino : a.titulo_origen) || nombreDe(ruta);
            const doc = sale && a.estado === 'roto' ? `<span class="roto" title="${esc(ruta)}: no existe">${esc(nombre)}</span>`
                : /^https?:\/\//i.test(ruta) ? `<a href="${esc(ruta)}" target="_blank" rel="noopener noreferrer">${esc(nombre)}</a>`
                : `<a data-conexion="${esc(en(abs))}" title="${esc(ruta)}">${esc(nombre)}</a>`;
            const aristasHtml = as.map(x => {
                // dónde del destino: en las que llegan, de este documento, con el nombre que le da el otro
                const aqui = !sale && x.titulo_destino && !propios.has(llano(x.titulo_destino)) ? x.titulo_destino : '';
                const donde = [x.locus, aqui].filter(Boolean).join(' · ');
                return `<div class="arista"><code>${esc(x.tipo)}</code>${donde ? ` <span class="locus">${esc(donde)}</span>` : ''}`
                    + (x.porque ? `<div class="porque" data-base="${esc(en(x.origen_abs ?? x.origen))}">${markdown(x.porque)}</div>` : '')
                    + '</div>';
            }).join('');
            return `<li>${doc}${aristasHtml}</li>`;
        }).join('');
        return `<h3>${titulo} <span class="n">${aristas.length}</span></h3><ul>${items}</ul>`;
    };
    lugar.innerHTML = `<div class="conexiones">${grupo('salen →', salen, true)}${grupo('llegan ←', llegan, false)}</div>`;
    const total = salen.length + llegan.length;
    lado.cuenta('conexiones', { n: total, ayuda: `conexiones en el grafo: ${salen.length} salen, ${llegan.length} llegan` });
}
