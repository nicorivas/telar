// El markdown de la página: el único lugar que configura markdown-it y el único que lo dibuja. Lo usan el visor de un archivo
// (web/carpeta.ts), la barra de la derecha de un hilo (web/lado.ts, web/codigos.ts), los detalles del dashboard (una tarea, un
// proyecto, una idea, una lectura), lo que trae un módulo, los comentarios, la conversación y la lectura de un hilo, y la prosa
// de un lienzo (vistas/dashboard/pedidos-locales.ts). Así, un texto se ve igual donde sea que se abra:
//
// · `caja` da un documento en su caja, con el formato del visor (media/css/md.css, `.md`) y de dónde salen sus enlaces
//   relativos (`data-base`: una carpeta). Es lo que usa quien muestra un texto largo.
// · `dibujar` da solo el HTML, para quien ya tiene su caja; con `data-src`, las líneas de cada bloque, para comentarlo o
//   editarlo (web/fuente.ts, web/fragmento.ts).
// · `linea` da una línea sin bloques (el valor de un dato), con el mismo aspecto para lo que sí muestra.
// · `destinoDe` dice adónde lleva un enlace escrito en un documento. Quien atiende el clic lo abre en telar.
//
// El modo lectura del visor (`lecturaPuesta`) es el mismo documento con la letra de la prosa (media/css/prosa.css). Un ajuste
// de un lugar (uno angosto, uno que se recorta) va en el CSS de su contenedor, no aquí. Sin DOM: se prueba en Node
// (pruebas/markdown.mjs, pruebas/documento.mjs).

import MarkdownIt from 'markdown-it';
import { esc } from '../estilo';
import * as rutas from '../rutas';
import * as frontmatter from './frontmatter';

/** Las reglas, las mismas en todas partes: el HTML que traiga el texto se muestra como texto (menos los comentarios, que no
 *  se ven), y una dirección web suelta es
 *  un enlace. */
const REGLAS = { html: false, linkify: true };
const md = new MarkdownIt(REGLAS).use(sinComentarios);
/** El de lo que escribe un agente (`saltos`): un salto de línea simple se respeta, como en la terminal. */
const mdSaltos = new MarkdownIt({ ...REGLAS, breaks: true }).use(sinComentarios);

/** Un comentario HTML (`<!-- id: f-01 -->`, la marca de un programa) no se dibuja: ni solo en sus líneas, ni dentro de un
 *  texto o de una celda. En código, y sin su `-->`, es texto. Es lo único del HTML que se reconoce, y solo para callarlo; en
 *  la fuente sigue (editar un fragmento lo muestra), y web/fuente.ts (`ocultos`) lo salta al anclar un comentario. */
function sinComentarios(m: InstanceType<typeof MarkdownIt>): void {
    m.inline.ruler.before('html_inline', 'comentario_html', s => {
        if (!s.src.startsWith('<!--', s.pos)) return false;
        const fin = s.src.indexOf('-->', s.pos + 4);
        if (fin < 0 || fin + 3 > s.posMax) return false;
        s.pos = fin + 3;
        return true;
    });
    // las líneas que son solo comentarios, aunque tengan una en blanco adentro. Uno pegado a un párrafo es parte de él (como
    // texto, lo calla la regla de arriba), salvo que tenga una línea en blanco, que cortaría el párrafo a la mitad
    m.block.ruler.before('html_block', 'comentario_html', (s, desde, hasta, callado) => {
        const renglon = (n: number) => s.src.slice(s.bMarks[n] + s.tShift[n], s.eMarks[n]);
        if (s.sCount[desde] - s.blkIndent >= 4) return false;
        let n = desde, resto = renglon(n), enBlanco = false;
        do {
            if (!resto.startsWith('<!--')) return false;
            let fin = resto.indexOf('-->', 4);
            while (fin < 0) {
                n++;
                if (n >= hasta || (!s.isEmpty(n) && s.sCount[n] < s.blkIndent)) return false;
                enBlanco ||= s.isEmpty(n);
                resto = renglon(n);
                fin = resto.indexOf('-->');
            }
            resto = resto.slice(fin + 3).trim();
        } while (resto);
        if (callado) return enBlanco;
        s.line = n + 1;
        return true;
    }, { alt: ['paragraph'] });
}

/** Cómo se dibuja. */
export interface OpcionesDibujo {
    /** lo que escribió un agente para la terminal (sus respuestas): un salto de línea simple se respeta (`<br>`), y un
     *  párrafo que empieza con una línea entera en negrita lleva la clase `titulado` (es un título con su texto debajo) o,
     *  si no tiene más que esa línea, `titulo`; y un bloque escrito justo debajo de otro, sin una línea en blanco entre
     *  ellos, lleva `pegado` (se dibuja junto a él, como en la terminal). Lo que se ve no cambia de letras: los
     *  comentarios se anclan igual */
    saltos?: boolean;
    /** sin `data-src` en los bloques: para lo que no se comenta */
    sinLineas?: boolean;
    /** con `data-frag="desde-hasta"` en lo que se edita en su lugar (web/fragmento.ts): un título, un párrafo, el texto de
     *  un ítem (sin su lista de adentro) y un bloque de código. Son sus líneas enteras en la fuente, con su marca. Una celda
     *  no lo lleva: sale de su fila (`celdas`) */
    fragmentos?: boolean;
    /** lo que escribió otro (un correo, lo que trae un comando o un módulo): una imagen no se pide, se nombra. Pedirla le
     *  avisaría a su dueño que se leyó */
    ajeno?: boolean;
}

type Token = ReturnType<typeof md.parse>[number];

/** Las imágenes de un texto ajeno, por su nombre (o su dirección, si no tiene). */
function nombrarImagenes(tokens: Token[]): void {
    for (const t of tokens) for (const x of t.children ?? []) {
        if (x.type !== 'image') continue;
        x.type = 'text';
        x.content = `[imagen: ${x.content || x.attrGet('src') || ''}]`;
        x.children = null;
    }
}

/** Si el párrafo que abre `tokens[i]` empieza con una línea entera en negrita: `titulo` si no tiene más, `titulado` si
 *  sigue texto en la línea de abajo, '' si no. */
function titulo(tokens: Token[], i: number): '' | 'titulo' | 'titulado' {
    const hijos = tokens[i + 1]?.type === 'inline' ? tokens[i + 1].children ?? [] : [];
    const vacio = (t: Token) => t.type === 'text' && !t.content.trim();
    let k = 0;
    while (k < hijos.length && vacio(hijos[k])) k++;
    if (hijos[k]?.type !== 'strong_open') return '';
    let n = 0;
    for (; k < hijos.length; k++) {
        if (hijos[k].type === 'strong_open') n++;
        else if (hijos[k].type === 'strong_close' && --n === 0) break;
        else if (hijos[k].type === 'softbreak' || hijos[k].type === 'hardbreak') return '';
    }
    k++;
    while (k < hijos.length && vacio(hijos[k])) k++;
    if (k >= hijos.length) return 'titulo';
    return hijos[k].type === 'softbreak' || hijos[k].type === 'hardbreak' ? 'titulado' : '';
}

/** Los bloques que llevan sus líneas: todo el que markdown-it abre con un mapa (y los que no se abren: código, regla). */
const CON_MAPA = (t: { nesting: number; map: [number, number] | null; type: string }) =>
    !!t.map && (t.nesting === 1 || t.type === 'fence' || t.type === 'code_block' || t.type === 'hr');

/** El markdown en HTML (`o`: cómo), con `data-src="desde-hasta"` (líneas de la fuente, desde 0, sin incluir `hasta`) en cada bloque.
 *  Sin su frontmatter (web/frontmatter.ts: no es texto, va en la barra), pero las líneas siguen siendo las del archivo
 *  entero: las de lo dibujado se corren en las que ocupa el frontmatter, para que un comentario se ancle igual. */
export function dibujar(texto: string, o: OpcionesDibujo = {}): string {
    const m = o.saltos ? mdSaltos : md;
    const fm = frontmatter.leer(texto);
    const env = {};
    const cuerpo = fm ? texto.slice(fm.largo) : texto;
    const tokens = m.parse(cuerpo, env);
    if (o.ajeno) nombrarImagenes(tokens);
    const corre = fm?.lineas ?? 0;
    const renglones = o.saltos ? cuerpo.split('\n') : [];
    let hubo = false;
    /** los ítems abiertos: el texto de uno de una lista apretada va en un párrafo que no se dibuja, y sus líneas son del ítem */
    const items: Token[] = [];
    tokens.forEach((t, i) => {
        if (!o.sinLineas && CON_MAPA(t)) t.attrSet('data-src', `${t.map![0] + corre}-${t.map![1] + corre}`);
        if (o.fragmentos) {
            if (t.type === 'list_item_open') items.push(t);
            else if (t.type === 'list_item_close') items.pop();
            else if (t.map && ['heading_open', 'paragraph_open', 'fence', 'code_block'].includes(t.type)) {
                const de = t.hidden ? items.at(-1) : t;
                if (de && !de.attrGet('data-frag')) de.attrSet('data-frag', `${t.map[0] + corre}-${t.map[1] + corre}`);
            }
        }
        if (!o.saltos) return;
        if (t.type === 'paragraph_open') { const c = titulo(tokens, i); if (c) t.attrJoin('class', c); }
        // un bloque escrito en la línea siguiente del anterior, sin una en blanco entre ellos («Para mañana:» y su lista)
        if (t.level === 0 && CON_MAPA(t)) {
            if (hubo && t.map![0] > 0 && renglones[t.map![0] - 1].trim()) t.attrJoin('class', 'pegado');
            hubo = true;
        }
    });
    return m.renderer.render(tokens, m.options, env);
}

/** Una línea de markdown (el valor de un dato), sin párrafo alrededor. */
export function linea(texto: string, o: Pick<OpcionesDibujo, 'ajeno'> = {}): string {
    const tokens = md.parseInline(texto, {});
    if (o.ajeno) nombrarImagenes(tokens);
    return md.renderer.render(tokens, md.options, {});
}

/** Lo que cambia de una caja: `base`, la carpeta desde donde salen sus enlaces relativos («máquina:carpeta», de otra);
 *  `clase`, la de su contenedor; `lectura`, en la letra de la prosa; `datos`, sus otros `data-*`. */
export interface OpcionesCaja extends OpcionesDibujo {
    base?: string;
    clase?: string;
    lectura?: boolean;
    datos?: Record<string, string>;
}

/** Las clases de un documento: el formato del visor, y en modo lectura la prosa. */
export const clases = (lectura = false): string => (lectura ? 'md prosa prosa-md' : 'md');

/** La caja de un documento con lo ya dibujado adentro. */
export function cajaDe(html: string, o: Pick<OpcionesCaja, 'base' | 'clase' | 'lectura' | 'datos'> = {}): string {
    const datos = { ...o.datos, ...(o.base === undefined ? {} : { base: o.base }) };
    return `<div class="${clases(o.lectura)}${o.clase ? ` ${o.clase}` : ''}"${Object.entries(datos).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('')}>${html}</div>`;
}

/** Un texto largo o un archivo, dibujado y en su caja. No se comenta ni se edita ahí: sin las líneas de sus bloques. */
export const caja = (texto: string, o: OpcionesCaja = {}): string => cajaDe(dibujar(texto, { sinLineas: true, ...o }), o);

/** Si un documento se lee en la prosa: lo elegido en este navegador para el modo puesto (foco, o lo demás) con el ícono del
 *  visor; sin elegir, en foco sí. */
const enFoco = (): boolean => (globalThis.document?.body?.dataset.modo ?? '') === 'foco';
const llaveLectura = (): string => `telar.visor.lectura.${enFoco() ? 'foco' : 'otro'}`;
export function lecturaPuesta(): boolean {
    try {
        const v = globalThis.localStorage?.getItem(llaveLectura());
        if (v === 'si' || v === 'no') return v === 'si';
    } catch { /* sin almacén */ }
    return enFoco();
}
export function recordarLectura(si: boolean): void {
    try { globalThis.localStorage?.setItem(llaveLectura(), si ? 'si' : 'no'); } catch { /* sin almacén */ }
}

/** La máquina con que empieza una ruta de otra («servidor:docs/x.md»), con sus dos puntos. */
const MAQUINA = /^[A-Za-z0-9][\w-]*:(?!\/\/)/;

/** Adónde lleva un enlace de un documento cuya carpeta es `base`: `afuera`, una dirección (se abre en otra pestaña);
 *  `archivo`, otro archivo, en la máquina del documento (se abre en el visor); undefined, a ninguna parte (un `#título`). */
export function destinoDe(href: string, base = ''): { afuera: string } | { archivo: string } | undefined {
    if (!href || href.startsWith('#')) return undefined;
    if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return { afuera: href };
    let ruta = href.split('#')[0];
    try { ruta = decodeURIComponent(ruta); } catch { /* un % suelto: tal cual */ }
    const maquina = MAQUINA.exec(base)?.[0] ?? '', carpeta = base.slice(maquina.length);
    return { archivo: maquina + (ruta.startsWith('/') ? ruta : rutas.unir(carpeta, ruta)) };
}
