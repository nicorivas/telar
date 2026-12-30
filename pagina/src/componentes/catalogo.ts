// El catálogo del sistema de diseño (/componentes, src/telar/web/componentes.html): la vista de desarrollo de la página.
// Cada componente en todos sus estados, con cada tema y cada densidad al lado, para cambiar un token o una regla y
// verlo al tiro (con `scripts/dev.py` se recarga sola). Qué páginas hay, en qué nivel, qué dice cada una y de qué está
// hecha son datos (componentes/sistema/); sus láminas, también (componentes/laminas/). Aquí solo se dibujan: la lista, la
// página de cada nivel y la de cada cosa, con sus pestañas (DIBUJOS).
// La dirección dice cuál: sin nada, el sistema entero; #componentes, un nivel; #item, #item/anatomia, una página y su
// pestaña. Una pestaña que falta sale apagada.
//
// Arriba se eligen los temas y las densidades que se comparan (una columna por cada par), el ancho (el de la barra, o
// el de un teléfono, donde no hay mouse) y si se dibujan los bordes de cada sección del ítem sobre las muestras. Lo
// que se aprieta aquí no hace nada: dice qué haría.

import { elegirUna, marcaUna } from './elegir-una';
import { siNo } from './si-no';
import { direccion as dirPieza } from './direccion';
import { tecla } from './tecla';
import * as IH from './ir-hilo';
import * as PR from './prioridad';
import { filasMenu, opcionesEditor } from './campo-editable';
import { propsVentanaIconos } from './iconos-grilla';
import { modelo } from '../modelo';
import { BarraHilos, type Guardado, type PestanaDashboard } from '../vistas/hilos';
import { esc } from '../estilo';
import { accion, item, type Accion, type Item, type Pieza } from './item';
import { BARRA, HISTORIAS } from './muestras';
import { ESCENAS_BANDEJA, type EscenaBandeja } from './muestras-bandeja';
import { ATENCION_I, C, ETAPA_I, I, PRIO_I } from '../web/iconos';
import { MINIMO, TEMAS, TEXTOS, medir, todos as todosLosTemas, type Tema } from './temas';
import * as colores from '../web/colores';
import { DENSIDADES, type Densidad } from './densidades';
import { FICHAS, NIVELES, RAIZ, delNivel, deudas, ficha as fichaDe, nivel as nivelDe, texto, usadaEn, type ClaveNivel, type Ficha, type Nivel } from './sistema/index';
import { LAMINAS } from './laminas/index';
import { hecha as laminaHecha, type Lamina, type Parte } from './laminas/comun';
import { circulo, FIGURAS, MOVIMIENTOS, TAMANOS, type Circulo } from './circulo';
import { DERIVADAS, PARTES, RECTO, REDONDO, SIGNOS, type Trazo, type Valor, type Variable } from './gramatica';
import * as S from './senales';
import * as A from './acciones';
import { orden, type OpcionOrden } from './orden';
import { MUESTRA_TABLA } from './muestras-tabla';
import { encabezado, type ColumnaEncabezado, type PropsEncabezado } from './encabezado';
import * as globo from '../web/globo';
import { BORDES, barraBuscar } from './buscador';
import * as BU from './catalogo-buscador';
import { cabecera as cabeceraDeSeccion, herramientas, seccion, secciones, separador, submenu } from './seccion';
import { ventana, paleta, pieVentana } from './ventana';
import { contestable, estadoInicial, ventanaContestar, type EstadoContestar } from './contestar';
import { detallesDeMuestra, entregablesDeMuestra, esperasDeMuestra } from './muestras-contestar';
import { entregasDe } from './entregable';
import { filtros, type GrupoFiltro } from './filtros';
import { accionDePantalla, barra as barraPantalla } from './pantalla';
import { enCursoDe } from './operando';
import { pestanas as filaPestanas } from './pestanas';
import { listaTarjetas, tarjeta, type FilaTarjeta, type Tarjeta } from './tarjeta';
import { fichaHtml } from './ficha-contestar';
import { casillas, type Casilla } from './casillas';
import { partes, type Parte as ParteDeTotal } from './partes';
import { jornada } from './jornada';
import { izquierda } from './cabecera';
import { DIA_EJEMPLO, JORNADA_EJEMPLO, MOMENTOS } from './muestras';
import { DISPOSICIONES, TOPE_DECIDIR, TOPE_HACER, barraTactica, tactica, type Disposicion, type Envio, type Tactica } from './tactica';
import { ESTADOS as ESTADOS_TACTICA, esperaDe, tablaUrgencia } from './muestras-tactica';
import { CERRADAS, barraDecisiones, decisiones, type VistaDecisiones } from './decisiones';
import { armarDecisiones } from '../vistas/dashboard/decisiones';
import { repartir } from '../vistas/dashboard/tactica';
import * as MM from './catalogo-modos';
import * as AV from './catalogo-avisos';
import * as BT from './catalogo-botones';
import * as CM from './catalogo-mundos';
import * as CMV from './catalogo-modos-ventana';
import * as CA from './catalogo-animaciones';
import * as CI from './catalogo-iconos';
import * as CF from './catalogo-campo';
import * as CP from './catalogo-pestanas';
import * as CMS from './catalogo-mensaje';
import * as CD from './catalogo-dormido';
import * as CDE from './catalogo-decision';
import * as CC from './catalogo-carga';
import * as CR from './catalogo-respuestas';
import * as RU from './catalogo-rutinas';
import * as EQ from './catalogo-equipo';
import * as CE from './catalogo-campos';
import * as VI from './catalogo-vincular';
import { alPintar as mensajesAlPintar } from '../web/mensaje';
import * as campoTarjeta from '../web/tarjeta-campo';
import { atender as atenderPestanas, acomodarTodas } from '../web/pestanas';

interface Opciones { temas: string[]; densidades: string[]; ancho: 'barra' | 'telefono'; anatomia: boolean }
const CLAVE = 'telar.catalogo';
const ANCHOS = { barra: 300, telefono: 390 } as const;

function leer(): Opciones {
    const de = { temas: TEMAS.map(t => t.clave), densidades: ['compacta'], ancho: 'barra', anatomia: false } as Opciones;
    try { return { ...de, ...JSON.parse(localStorage.getItem(CLAVE) ?? '{}') as Partial<Opciones> }; } catch { return de; }
}
let op = leer();
// el globo de la casa (web/globo.ts): el mismo de la página, para ver aquí lo que dice cada cosa
globo.montar();
const guardar = () => { try { localStorage.setItem(CLAVE, JSON.stringify(op)); } catch { /* sin almacén */ } };
/** Las columnas que se comparan: cada tema elegido con cada densidad elegida. */
interface Columna { tema: Tema; densidad: Densidad }
const columnasElegidas = (): Columna[] => todosLosTemas().filter(t => op.temas.includes(t.clave))
    .flatMap(tema => DENSIDADES.filter(d => op.densidades.includes(d.clave)).map(densidad => ({ tema, densidad })));
const nombreColumna = (c: Columna) => op.densidades.length > 1 || c.densidad.clave !== 'compacta' ? `${c.tema.nombre} · ${c.densidad.nombre}` : c.tema.nombre;

// ── los hilos de mentira, en el modelo que lee la barra ──
modelo.viva = true;
modelo.sesion = 'telar';
modelo.hilos = BARRA.hilos;
modelo.secciones = BARRA.secciones;
modelo.apps = BARRA.apps;
for (const [h, m] of BARRA.mudando) modelo.mudando.set(h, m);
for (const [h, s] of BARRA.saliendo) modelo.saliendo.set(h, s);

/** Lo que una barra recuerda (el orden de cada grupo, la columna de máquinas): aquí, solo mientras dura la página. */
function memoria(): Guardado {
    const m = new Map<string, unknown>();
    return { get: <T>(k: string) => m.get(k) as T | undefined, update: (k, v) => { m.set(k, v); return Promise.resolve(); } };
}

const barras: BarraHilos[] = [];

function cabecera(): string {
    const chip = (activo: boolean, datos: string, texto: string, ayuda = '') =>
        `<a class="chip${activo ? ' si' : ''}" ${datos}${ayuda ? ` title="${esc(ayuda)}"` : ''}>${esc(texto)}</a>`;
    return '<header class="cat-cabecera"><span><b>telar</b> <span class="dim">sistema de diseño</span></span>'
        + '<span class="cat-controles"><span class="dim">temas</span>'
        + todosLosTemas().map(t => chip(op.temas.includes(t.clave), `data-tema-sel="${t.clave}"`, t.nombre, t.descripcion)).join('')
        + '<span class="dim">densidad</span>'
        + DENSIDADES.map(d => chip(op.densidades.includes(d.clave), `data-dens-sel="${d.clave}"`, d.nombre, d.descripcion)).join('')
        + '<span class="dim">ancho</span>'
        + chip(op.ancho === 'barra', 'data-ancho="barra"', 'barra', `la barra de hilos en un computador: ${ANCHOS.barra}px`)
        + chip(op.ancho === 'telefono', 'data-ancho="telefono"', 'teléfono', `un teléfono (${ANCHOS.telefono}px): sin mouse, el ⋯ siempre a la vista (con densidad «auto», ahí va amplia)`)
        + chip(op.anatomia, 'data-anatomia', 'bordes', 'los bordes de cada sección del ítem sobre las muestras: inicio, texto, fin')
        + '</span></header>';
}

/** Una celda con un tema y una densidad: lo de adentro se ve con sus colores y sus medidas. */
const celda = (c: Columna, html: string, clase = '') =>
    `<div class="muestra barra-de-muestra${op.ancho === 'telefono' ? ' angosto' : ''}${clase ? ` ${clase}` : ''}" data-tema="${c.tema.clave}" data-densidad="${c.densidad.clave}">${html}</div>`;

/** Las columnas de una grilla: el nombre de cada fila (si lleva) y un par tema · densidad en cada una. */
function columnas(conNombre = true): string {
    return `grid-template-columns: ${conNombre ? 'minmax(18ch, 24ch) ' : ''}repeat(${columnasElegidas().length}, ${ANCHOS[op.ancho]}px)`;
}
const titulos = (conNombre = true) => `${conNombre ? '<div></div>' : ''}${columnasElegidas()
    .map(c => `<div class="cat-tema" title="${esc(`${c.tema.descripcion} · ${c.densidad.descripcion}`)}">${esc(nombreColumna(c))}</div>`).join('')}`;

// los íconos, por su nombre en web/iconos.ts (en la letra de la página son un cuadro)
const NOMBRE_ICONO = new Map<string, string>([
    ...Object.entries(I).map(([k, v]) => [v, `I.${k}`] as [string, string]),
    ...Object.entries(PRIO_I).map(([k, v]) => [v, `PRIO_I[${k}]`] as [string, string]),
    ...Object.entries(ATENCION_I).map(([k, v]) => [v, `ATENCION_I.${k}`] as [string, string]),
]);

/** Las props de un ítem, una por línea, como se escribirían. */
function props(p: object): string {
    const json = (v: unknown) => JSON.stringify(v, (_, x) => typeof x === 'string' && NOMBRE_ICONO.has(x) ? `@@${NOMBRE_ICONO.get(x)}@@` : x)
        .replace(/"@@([^@]+)@@"/g, '$1').replace(/"(\w+)":/g, '$1: ').replace(/,(?=[{"\w])/g, ', ');
    return `{\n${Object.entries(p).map(([k, v]) => `  ${k}: ${json(v)},`).join('\n')}\n}`;
}

// ── la lámina: el componente grande, sus secciones arriba y cada pieza nombrada abajo ──

/** La lámina de una página, con lo que no se dibuja y los tokens abajo. */
function seccionAnatomia(de: string): string {
    const c = columnasElegidas()[0];
    const l = LAMINAS[de] as Lamina;
    const partes = l.secciones.flatMap(s => s.partes);
    const sueltas = partes.filter(p => !p.selector), conToken = partes.filter(p => p.token);
    const tabla = (titulo: string, filas: string) => `<h3>${titulo}</h3><table class="gr-tabla cat-tabla">${filas}</table>`;
    return '<section>'
        + `<div class="lamina-marco"><div class="muestra lamina ver-anatomia" data-de="${de}" data-tema="${c.tema.clave}" data-densidad="${c.densidad.clave}">`
        + `<div class="lamina-dibujo" style="${l.ancho ? `width: ${l.ancho}; ` : ''}font-size: ${l.escala ?? 1.5}em">${l.dibujo()}</div></div></div>`
        + '<div class="lamina-leyenda">'
        + l.secciones.map((s, i) => `<div><b class="sec-${i + 1}">${esc(s.nombre)}</b> · ${esc(s.pregunta)}<p class="dim">${texto(s.intencion)}</p></div>`).join('')
        + '</div>'
        + (sueltas.length ? tabla('lo que no se dibuja', sueltas.map(p => `<tr><td>${esc(p.nombre)}</td><td><code>${esc(p.prop)}</code></td><td class="dim">${texto(p.intencion)}</td></tr>`).join('')) : '')
        + (conToken.length ? tabla('sus tokens', conToken.map(p => `<tr><td>${esc(p.nombre)}</td><td><code>${esc(p.token!)}</code></td></tr>`).join('')) : '')
        + `<p class="dim">Con ${esc(nombreColumna(c))}, la primera columna elegida. La dibuja <code>${esc(l.funcion)}</code>; lo que dice está en <code>componentes/laminas/${de}.ts</code>.</p></section>`;
}

type Caja = { x: number; y: number; w: number; h: number };

/** Dónde está una pieza en el dibujo, relativo a la lámina: la que dice `n`, o todas juntas. */
function caja(dibujo: HTMLElement, base: DOMRect, p: { selector: string; n?: number; todas?: boolean }): Caja | null {
    const els = [...dibujo.querySelectorAll<HTMLElement>(p.selector)];
    const rs = (p.todas ? els : els.slice(p.n ?? 0, (p.n ?? 0) + 1)).map(e => e.getBoundingClientRect());
    if (!rs.length || rs.every(r => !r.width && !r.height)) return null;  // sin dibujar ahora: escondida por su CSS
    const izq = Math.min(...rs.map(r => r.left)), der = Math.max(...rs.map(r => r.right));
    const arr = Math.min(...rs.map(r => r.top)), aba = Math.max(...rs.map(r => r.bottom));
    return { x: izq - base.left, y: arr - base.top, w: der - izq, h: aba - arr };
}

/** Dónde hay algo escrito en el dibujo: una guía que baja no lo tacha, pasa por debajo. */
function escrito(dibujo: HTMLElement): DOMRect[] {
    const rs: DOMRect[] = [], nodos = document.createTreeWalker(dibujo, NodeFilter.SHOW_TEXT), rango = document.createRange();
    while (nodos.nextNode()) {
        const n = nodos.currentNode;
        if (!n.textContent?.trim() || getComputedStyle(n.parentElement!).visibility === 'hidden') continue;
        rango.selectNodeContents(n);
        rs.push(...[...rango.getClientRects()].filter(r => r.width));
    }
    // lo escrito en un campo no es un nodo de texto: se mide por sus letras, todas del mismo ancho
    for (const c of dibujo.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')) {
        const r = c.getBoundingClientRect(), letras = (c.value || c.placeholder).length;
        if (r.width && letras) rs.push(new DOMRect(r.x, r.y, Math.min(r.width, letras * parseFloat(getComputedStyle(c).fontSize) * .6), r.height));
    }
    return rs;
}

/** Las secciones, con un corchete arriba de cada una; las piezas, cada una con su guía hasta su rótulo, en escalera: la
 *  de más a la derecha en el primer renglón, así ninguna guía cruza un rótulo. */
function trazar(lamina: HTMLElement): void {
    for (const t of lamina.querySelectorAll('.lamina-traza')) t.remove();
    lamina.style.paddingBottom = lamina.style.minWidth = '';
    const dibujo = lamina.querySelector<HTMLElement>('.lamina-dibujo');
    const fila = dibujo?.querySelector<HTMLElement>('.lamina-entero') ?? dibujo?.firstElementChild as HTMLElement | null;
    const l = LAMINAS[lamina.dataset.de ?? ''];
    if (!dibujo || !fila || !laminaHecha(l)) return;
    const lh = parseFloat(getComputedStyle(lamina).lineHeight) || 17;
    // secciones una debajo de otra: el corchete a la izquierda, con su nombre al lado (hace falta lugar)
    const largo = Math.max(...l.secciones.map(s => s.nombre.length));
    lamina.style.paddingLeft = l.apiladas ? `max(${6 * lh}px, ${largo + 4}ch)` : '';
    // una al lado de otra: si un nombre no cabe sobre su corchete, sube un renglón para no pisar el de al lado
    const ch = parseFloat(getComputedStyle(lamina).fontSize) * .62;
    lamina.style.paddingTop = l.apiladas ? `${.8 * lh}px` : '';
    const cabe = l.secciones.map((s, i) => {
        const r = l.apiladas ? null : caja(dibujo, lamina.getBoundingClientRect(), s);
        return r && { i, x: r.x, fin: r.x + (s.nombre.length + 1) * ch };
    }).filter(r => !!r).sort((a, b) => b.x - a.x);
    // de derecha a izquierda: sube sobre los que pisaría, y así su línea baja sin cruzar el nombre de otro
    const sube: number[] = l.secciones.map(() => 0);
    cabe.forEach((r, k) => { sube[r.i] = Math.max(0, ...cabe.slice(0, k).filter(o => o.x < r.fin).map(o => sube[o.i] + 1)); });
    const alto = Math.max(...sube);
    if (alto) lamina.style.paddingTop = `${(2.2 + alto) * lh}px`;
    const base = lamina.getBoundingClientRect();
    const trazos: string[] = [];
    const borde = fila.getBoundingClientRect().left - base.left;  // el corchete de una apilada, afuera del componente
    l.secciones.forEach((s, i) => {
        const r = caja(dibujo, base, s);
        if (!r) return;
        trazos.push(l.apiladas
            ? `<div class="lamina-traza lamina-seccion apilada sec-${i + 1}" style="left: ${borde - .7 * lh}px; top: ${r.y}px; width: ${.4 * lh}px; height: ${r.h}px">`
                + `<span>${esc(s.nombre)}</span></div>`
            : `<div class="lamina-traza lamina-seccion sec-${i + 1}" style="left: ${r.x}px; top: ${r.y - .55 * lh}px; width: ${r.w}px; height: ${.4 * lh}px">`
                + `<span${sube[i] ? ` style="padding-bottom: ${sube[i] * lh}px; border-left: 1px solid; margin-left: 0; padding-left: .5ch"` : ''}>${esc(s.nombre)}</span></div>`);
    });
    const piezas: { sec: number; p: Parte; r: Caja; x: number }[] = [];
    l.secciones.forEach((s, i) => {
        for (const p of s.partes) {
            const r = p.selector ? caja(dibujo, base, p as Parte & { selector: string }) : null;
            if (r) piezas.push({ sec: i + 1, p, r, x: r.x + r.w * (p.en ?? .5) });
        }
    });
    piezas.sort((a, b) => b.x - a.x);
    const bajo = fila.getBoundingClientRect().bottom - base.top;
    trazos.push(...piezas.map(({ sec, p, x }) => `<div class="lamina-traza lamina-rotulo" style="left: calc(${x}px + 1.5ch)">`
        + `<b class="sec-${sec}">${esc(p.nombre)}</b> <code>${esc(p.prop)}</code> <span class="dim">${texto(p.intencion)}</span></div>`));
    lamina.insertAdjacentHTML('beforeend', trazos.join(''));
    // cada rótulo, hasta el borde de la página: el que no cabe se parte en renglones, y el siguiente baja lo que haga falta
    const hasta = Math.max(lamina.parentElement!.clientWidth, base.width);
    const letras = escrito(dibujo);
    let y = bajo + .7 * lh;
    lamina.querySelectorAll<HTMLElement>('.lamina-rotulo').forEach((e, i) => {
        const { sec, r, x } = piezas[i], desde = r.y + r.h + 2;
        e.style.top = `${y}px`;
        e.style.width = `max(${Math.floor(hasta - x - 2 * lh)}px, 48ch)`;
        // la guía se corta donde hay algo escrito, y sigue después
        const cortes = letras.filter(t => t.left - 1 < base.left + x && t.right + 1 > base.left + x && t.bottom - base.top > desde + 2)
            .map(t => [Math.max(0, t.top - base.top - desde), t.bottom - base.top - desde]).sort((a, b) => a[0] - b[0]);
        const mascara = cortes.length ? `; mask-image: linear-gradient(to bottom, #000 0, ${cortes.map(([a, b]) => `#000 ${a}px, #0000 ${a}px, #0000 ${b}px, #000 ${b}px`).join(', ')})` : '';
        e.insertAdjacentHTML('beforebegin', `<div class="lamina-traza lamina-guia sec-${sec}" style="left: ${x}px; top: ${desde}px; height: ${y + lh / 2 - desde}px${mascara}"></div>`);
        y += e.getBoundingClientRect().height;
    });
    lamina.style.paddingBottom = `${y - bajo + .7 * lh}px`;
    // el fondo es el de su tema: llega hasta donde llegan los rótulos, también cuando hay que correrla de lado
    lamina.style.minWidth = `max(100%, ${lamina.scrollWidth}px)`;
}

const trazarLaminas = () => { for (const l of document.querySelectorAll<HTMLElement>('.lamina')) trazar(l); };

// ── el círculo: la familia, y cómo se mueve lo que está en curso ──

function seccionCirculo(): string {
    const fila = (nombre: string, nota: string, html: string, clase = 'circulos') => [
        `<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}${nota ? `<span class="dim"> · ${esc(nota)}</span>` : ''}</div>`,
        ...columnasElegidas().map(c => celda(c, html, clase)),
    ].join('');
    const varios = (cs: Circulo[], tono = '') => `<span class="cat-circulos${tono ? ` tono-${tono}` : ''}">${cs.map(circulo).join('')}</span>`;
    const llenados = [0, .25, .5, .75, 1];
    const TONO: Record<string, string> = { vacia: 'tenue', llena: 'exito', gira: 'tenue' };
    const h = ['<section>',
        '<p class="dim">Quieto y en curso, en los tres tamaños.</p>',
        `<div class="cat-grilla" style="${columnas()}">${titulos()}`,
        '<div class="cat-grupo">quieto</div>',
        fila('tamaños', 'punto, chico, grande', varios(TAMANOS.map(tam => ({ tam })))),
        fila('llenado', 'grande: aro, ¼, ½, ¾, lleno', varios(llenados.map(lleno => ({ lleno })))),
        fila('llenado, chico', '', varios(llenados.map(lleno => ({ lleno, tam: 'chico' as const })))),
        '<div class="cat-grupo">en curso</div>',
        ...MOVIMIENTOS.map(m => fila(m.nombre, m.cuando, varios(TAMANOS.map(tam => ({ tam, mov: m.mov })), TONO[m.mov]))),
        '<div class="cat-grupo">figuras: lo que dicen, en fundamentos › composición</div>',
        fila('compuestas', FIGURAS.map(f => f.nombre).join(', '), varios(FIGURAS.map(f => ({ figura: f.figura })))),
        '</div></section>',
    ];
    return h.join('');
}

// ── la gramática visual (componentes/gramatica.ts): lo cualitativo de fundamentos ──

/** Una muestra con el tema y la densidad de la primera columna elegida: adentro, los colores son los de ese tema. */
function enTema(html: string, clase = ''): string {
    const c = columnasElegidas()[0];
    return `<div class="muestra${clase ? ` ${clase}` : ''}" data-tema="${c.tema.clave}" data-densidad="${c.densidad.clave}">${html}</div>`;
}
const trazo = (t: Trazo): string => `<span class="gr-trazo${t.tono ? ` tono-${t.tono}` : ''}">${circulo(t)}</span>`;
const dibujo = (ts: Trazo[]): string => `<span class="gr-dibujo">${ts.map(trazo).join('')}</span>`;
const vinetas = (xs: string[]): string => `<ul class="gr-sirve">${xs.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
const ficha = (v: Valor, demo: string): string =>
    `<div class="gr-ficha">${demo}<div><b>${esc(v.nombre)}</b> <span class="gr-dice">${esc(v.dice)}</span></div>${vinetas(v.sirve)}</div>`;
const intro = (html: string): string => `<p class="gr-intro">${html}</p>`;

/** Cada variable: su pregunta, qué es y sus valores, cada uno en su ficha. */
const variable = (x: Variable, demo: (v: Valor) => string): string =>
    `<h3 id="v-${x.clave}">${esc(x.nombre)} <span class="gr-pregunta">${esc(x.pregunta)}</span></h3><p>${esc(x.que)}</p>`
    + enTema(`<div class="gr-fichas">${x.valores.map(v => ficha(v, demo(v))).join('')}</div>`, 'gr-hoja');

/** Dónde vive cada concepto: su variable y la página que la muestra. */
const CONCEPTOS = new Map<string, { valor: Valor; variable: Variable; pagina: string }>([
    ...REDONDO.flatMap(x => x.valores.map(v => [v.clave, { valor: v, variable: x, pagina: 'redondo' }] as const)),
    ...RECTO.flatMap(x => x.valores.map(v => [v.clave, { valor: v, variable: x, pagina: 'recto' }] as const)),
]);

function seccionForma(): string {
    const tres = TAMANOS.map(tam => `<span class="gr-tam">${circulo({ tam })}<span class="dim">${tam}</span></span>`).join('');
    const juego = [
        item({ inicio: [S.prioridad(1), S.atencion('trabajando'), null], titulo: 'faro', meta: { texto: '3m' } }),
        item({ inicio: [S.prioridad(2), S.atencion('espera'), null], titulo: 'molino', meta: { texto: '1h' } }),
        item({ inicio: [S.prioridad(3), S.atencion('termino'), S.remoto()], titulo: 'cosecha', meta: { texto: '20m' } }),
        item({ inicio: [S.prioridad(0), null, null], titulo: 'cuaderno', meta: { texto: '12m' } }),
    ].join('');
    const tabla = (titulo: string, pagina: string, xs: Variable[]) => `<tr><th colspan="3">${titulo}</th></tr>`
        + xs.map(x => `<tr><td><a href="#${pagina}">${esc(x.nombre)}</a></td><td class="gr-pregunta">${esc(x.pregunta)}</td>`
            + `<td>${x.valores.map(v => `${esc(v.nombre)} <span class="gr-dice">${esc(v.dice)}</span>`).join(' · ')}</td></tr>`).join('');
    return '<section class="gr">'
        + intro('Se lee como una lengua: cada signo hace un trabajo, y lo que una vista necesita decir se arma combinando valores. Las combinaciones que ya se '
            + 'usan son las <a href="#senal/derivadas">señales</a>.')
        + '<h3>las clases de signos</h3><table class="gr-tabla gr-signos"><tbody>'
        + SIGNOS.map(s => `<tr><td><b>${esc(s.nombre)}</b></td><td class="gr-dice">${esc(s.dice)}</td><td class="dim">${esc(s.ejemplo)}</td></tr>`).join('')
        + '</tbody></table>'
        + '<h3>las variables</h3><table class="gr-tabla gr-variables"><tbody>'
        + tabla('lo redondo', 'redondo', REDONDO) + tabla('lo recto', 'recto', RECTO)
        + '</tbody></table>'
        + '<div class="gr-par">'
        + `<div><h3>lo redondo, en tres tamaños</h3><p>Lo único curvo. Tres tamaños y ninguno más.</p>${enTema(`<div class="gr-tres">${tres}</div>`, 'gr-hoja')}</div>`
        + '<div><h3>el juego</h3><p>El círculo vive dentro de un rectángulo: cada ranura del ítem es un cuadro de ancho fijo con su círculo '
        + `adentro, y por eso los títulos de una lista empiezan todos en la misma columna.</p>${enTema(juego, 'ver-anatomia gr-juego')}</div>`
        + '</div>'
        + '</section>';
}

function seccionRedondo(): string {
    return '<section class="gr">'
        + intro('Un círculo tiene siempre un valor de cada una, aunque sea el de siempre. Un hilo que terminó y no has visto es <i>dentro: algo lleno</i> · '
            + '<i>grande</i> · <i>de estado</i> · <i>pleno</i>.')
        + REDONDO.map(x => variable(x, v => dibujo(v.dibujo ?? []))).join('')
        + '</section>';
}

/** Cómo se ve cada valor de lo recto, y cada lugar de un círculo en él. */
function demoRecto(v: Valor): string {
    const t = (v.dibujo ?? []).map(trazo);
    switch (v.clave) {
        case 'en-ranura': return `<div class="gr-demo ver-anatomia">${item({ inicio: [S.atencion('trabajando')], titulo: 'faro', meta: { texto: '3m' } })}</div>`;
        case 'en-esquina': return `<div class="gr-demo"><span class="gr-esquina">mensajes<span class="gr-sobre">${t[0]}</span></span></div>`;
        case 'en-linea': return `<div class="gr-demo"><div class="gr-linea">${['abrió', 'trabajó', 'falta'].map((x, i) => `<div><span class="gr-sobre">${t[i]}</span>${x}</div>`).join('')}</div></div>`;
        case 'en-riel': return `<div class="gr-demo gr-rieles"><span class="gr-riel">${t[1]}</span><span class="dim">el primero</span><span class="gr-riel medio">${t[1]}</span><span class="dim">el segundo</span><span class="gr-riel si">${t[1]}</span><span class="dim">el tercero</span></div>`;
    }
    return `<div class="gr-demo"><div class="gr-r gr-r-${v.clave}">${v.clave === 'ranura' ? '' : 'faro'}</div></div>`;
}

/** Una sección de la barra armada con las reglas de cómo se parte: la línea entre secciones, la banda de herramientas con
 *  su grupo de ordenar, las filas (una elegida) y la siguiente sección. */
function seccionPartida(): string {
    const nuevo = A.nuevo({ accion: 'nuevo' }, 'hilo nuevo');
    return '<div class="pt">'
        + `<div class="pt-seccion">${item({ variante: 'cabecera', inicio: [{ icono: I.abierto }], titulo: 'hilos', sufijo: [{ texto: '14', tono: 'tenue' }], fijas: [nuevo] })}`
        + '<div class="pt-banda"><span class="pt-campo">buscar</span>'
        + `<span class="corte de-orden"></span><span class="pt-grupo" title="ordenar"><span class="i pt-padre pt-celda-c">${I.ordenar}</span>`
        + `<span class="i pt-celda-c">${I.urgencia}</span><span class="i pt-celda-c">${I.alfabetico}</span><span class="i pt-celda-c">${I.reloj}</span></span>`
        + '<span class="corte de-orden"></span>'
        + `<span class="i pt-celda-c">${I.maquinas}</span></div>`
        + item({ inicio: [S.prioridad(1), S.atencion('trabajando'), null], titulo: 'faro', meta: { texto: '3m' } })
        + item({ inicio: [S.prioridad(2), S.atencion('espera'), null], titulo: 'molino', meta: { texto: '1h' }, activa: true })
        + item({ inicio: [S.prioridad(0), S.atencion('termino'), S.remoto()], titulo: 'cosecha', meta: { texto: '20m' } })
        + item({ variante: 'submenu', inicio: [null, null, { icono: I.plegado }], titulo: 'archivo', sufijo: [{ texto: '2', tono: 'tenue' }] })
        + `</div><div class="pt-seccion">${item({ variante: 'cabecera', inicio: [{ icono: I.plegado }], titulo: 'equipo' })}</div>`
        + '</div>';
}

function seccionRecto(): string {
    const filas = PARTES.map(p => `<tr><td><b>${esc(p.nombre)}</b></td><td>${esc(p.es)}</td><td class="gr-dice-simple">${esc(p.marca)}</td><td class="dim">${esc(p.ejemplo)}</td></tr>`).join('');
    return '<section class="gr">'
        + RECTO.map(x => variable(x, demoRecto)).join('')
        + '<h3 id="partir">cómo se parte <span class="gr-pregunta">¿qué es esta parte respecto de las de al lado?</span></h3>'
        + `<table class="gr-tabla gr-partes"><thead><tr><th>parte</th><th>qué es</th><th>cómo se marca</th><th>ejemplo</th></tr></thead><tbody>${filas}</tbody></table>`
        + `<div class="cat-grilla gr-partida" style="${columnas(false)}">${titulos(false)}${columnasElegidas().map(c => celda(c, seccionPartida(), 'pt-celda')).join('')}</div>`
        + '</section>';
}

function seccionDerivadas(): string {
    const concepto = (k: string) => {
        const c = CONCEPTOS.get(k);
        return c ? `<a href="#${c.pagina}" title="${esc(`${c.variable.nombre}: ${c.valor.dice}`)}">${esc(c.valor.nombre)}</a>` : esc(k);
    };
    const filas = (xs: typeof DERIVADAS) => xs.map(d => `<tr class="${d.explorar ? 'explorar' : ''}"><td>${esc(d.uso)}</td>`
        + `<td>${d.dibujo.length ? enTema(dibujo(d.dibujo), 'gr-celda') : ''}</td>`
        + `<td>${d.conceptos.map(concepto).join(' · ')}</td><td>${esc(d.por)}</td><td class="dim">${esc(d.antes)}</td></tr>`).join('');
    const cab = '<thead><tr><th>uso</th><th>señal</th><th>conceptos</th><th>por qué</th><th>antes</th></tr></thead>';
    return '<section class="gr">'
        + intro('Para qué es cada señal, con qué valores se arma y por qué esos. Las de abajo son para cuando se hagan sus componentes.')
        + `<h3>en uso</h3><table class="gr-tabla">${cab}<tbody>${filas(DERIVADAS.filter(d => !d.explorar))}</tbody></table>`
        + `<h3>por hacer</h3><table class="gr-tabla">${cab}<tbody>${filas(DERIVADAS.filter(d => d.explorar))}</tbody></table>`
        + '</section>';
}

// ── contestar lo que te espera: la ventana que abre Táctica (componentes/contestar.ts) ──

function seccionContestar(): string {
    const M = esperasDeMuestra();
    const con = (clase: string, estado?: (s: EstadoContestar) => EstadoContestar, cambiar?: (e: typeof M.decide) => typeof M.decide) => {
        const c = contestable(cambiar ? cambiar(M[clase]) : M[clase]);
        const s = estadoInicial(c);
        return ventanaContestar(c, estado ? estado(s) : s);
    };
    const elegida = (id: string) => (s: EstadoContestar): EstadoContestar => ({ ...s, elegidas: [[id]] });
    const dos = (e: typeof M.decide) => ({ ...e, campos: { hilo: 'Vitrina', pregunta: 'p-2', preguntas: [
        { pregunta: '¿Qué foto va en la vitrina?', encabezado: 'Foto', varias: false, opciones: [{ etiqueta: 'La del árbol de libros' }, { etiqueta: 'La de la feria' }] },
        { pregunta: '¿Qué carteles le pongo?', encabezado: 'Carteles', varias: true, opciones: [{ etiqueta: 'Los precios' }, { etiqueta: 'Los autores' }] },
    ] } });
    // una tarea como queda cuando llega lo que se lee después de abrirla (la tarea entera, su proyecto, las otras del proyecto)
    const leida = (e: typeof M.decide) => {
        const d = detallesDeMuestra()[e.direccion];
        return d ? { ...e, campos: { ...e.campos, tarea: d.tarea, proyecto_ficha: d.proyecto, otras: d.otras } } : e;
    };
    // una decisión, cuando llega la tarea que detiene
    const deDecision = (e: typeof M.decide) => {
        const d = detallesDeMuestra()['tarea:T80'];
        return { ...e, campos: { ...e.campos, tarea_entera: d.tarea, proyecto_ficha: d.proyecto, otras: d.otras } };
    };
    // lo que se entrega de una decisión, ya leído: con algo corregido, y sobre qué versión
    const conEntregas = (escrito: Record<string, string> = {}, base = 'v7') => (s: EstadoContestar): EstadoContestar => {
        const datos = entregablesDeMuestra();
        return { ...s, entregas: entregasDe(contestable(M['decide-correo']).material).map((x, i) => ({ ...x, datos: datos[x.direccion], base, escrito: i ? {} : escrito, abierto: !i })) };
    };
    const muestra: [string, string, string, string][] = [
        ['tarea, una decisión con historia', 'a la derecha la ficha: de qué se trata (su contexto entero), cómo llegamos aquí (la creación y '
            + 'las últimas cuatro; lo del medio, plegado con su conteo; tú, el agente, lo que aplicó y una reunión, por ícono y color), qué '
            + 'está en juego y qué hay relacionado (enlaces que se abren en la página); a la izquierda, lo que se pide y las opciones enteras',
            'decision', con('decision', undefined, leida)],
        ['tarea, para aprobar', 'lo que dejó hecho, en lo relacionado; la fecha dura y el peso, en lo que está en juego', 'aprobar', con('aprobar', undefined, leida)],
        ['tarea, sin contexto escrito', 'su título y «sin contexto escrito»; el proyecto sin estado escrito y sin otras tareas', 'sin-contexto',
            con('sin-contexto', undefined, leida)],
        ['tarea, leyendo', 'recién abierta: lo que trajo la espera, mientras se lee la tarea entera', '', con('decision')],
        ['decide', 'una decisión de telar, en tres secciones: qué se decide (sus datos, qué pasa, por qué es suya, qué '
            + 'mirar), las opciones (con «Otra cosa…» siempre abierto) y lo que no es elegir; a la derecha, la tarea que detiene. La '
            + 'explicación de cada ícono, en su globo', 'decide', con('decide', undefined, deDecision)],
        ['decide, larga', 'cinco líneas de contexto, dos opciones que no se deshacen y el porqué de la recomendada; vence hoy', 'decide-larga', con('decide-larga', undefined, deDecision)],
        ['decide, con lo que se entrega', 'el borrador de un correo, para corregirlo ahí mismo: se guarda con un botón, o con lo que se elija; debajo, plegado, '
            + 'uno que solo se lee', 'decide-correo', con('decide-correo', conEntregas(), deDecision)],
        ['decide, corregido', 'con algo sin guardar: lo dice bajo los campos, y lo que se elija lo guarda primero', '', con('decide-correo', s => ({ ...conEntregas({ asunto: 'Las 500 bolsas' })(s), elegidas: [['enviar']] }), deDecision)],
        ['decide, corregido y cambió', 'lo editaron en otro lado mientras se corregía: no se pisa, y se elige con cuál seguir', '', con('decide-correo', conEntregas({ asunto: 'Las 500 bolsas' }, 'v6'), deDecision)],
        ['decide, corta', 'una línea y dos opciones: lo que no trae no deja hueco', 'decide-corta', con('decide-corta', undefined, deDecision)],
        ['decide, con la tarea', 'en una columna, la tarea es una línea; aquí, desplegada: de qué se trata, cómo se llegó aquí, qué está en juego y qué hay relacionado', '',
            con('decide-corta', s => ({ ...s, tarea: true }), deDecision)],
        ['decide, otra cosa', 'escribir en el campo lo elige; al elegir después una opción, lo escrito sigue ahí, sin su marca', '',
            con('decide-corta', s => ({ ...s, otras: ['El de siempre para los socios y reciclado para el resto.'] }), deDecision)],
        ['decide, con feedback', 'lo que la persona dice de cómo se la plantearon: sale con la respuesta, o solo (y entonces la decisión sigue '
            + 'esperando)', '', con('decide', s => ({ ...s, feedback: { que: 'falto-contexto', texto: 'cuántas personas abren el boletín' } }), deDecision)],
        ['decide, de antes', 'una de antes de que telar exigiera el contexto: sin tarea, con su detalle plegado y su archivo entre lo que hay '
            + 'que mirar, y lo dice', 'decide-antes', con('decide-antes')],
        ['decide, elegida', 'un clic elige (el círculo, con su centro) y el botón de abajo se enciende: el segundo clic responde', '', con('decide', elegida('boletin'))],
        ['decide, cambió', 'la contestaron o la editaron mientras la mirabas (409): se relee, se dice y no se manda nada', 'decide',
            con('decide', s => ({ ...elegida('boletin')(s), aviso: { tono: 'falla', texto: 'Cambió mientras la mirabas: esto es lo de ahora. No se mandó nada; míralo y vuelve a responder.' } }))],
        ['decide, mandando', 'mientras se manda: nada se aprieta y el círculo del botón gira', '', con('decide', s => ({ ...elegida('boletin')(s), enviando: true }))],
        ['tarea, propone cerrarla', 'el avance de una tarea: cerrarla como propone el agente, u «Otra cosa…» (responder; no le avisa)', 'tarea', con('tarea', undefined, leida)],
        ['tarea, otra cosa', 'lo escrito es la respuesta: queda en la historia de la tarea', '', con('tarea', s => ({ ...s, otras: ['Espera: falta pagar la factura; la cierro yo el viernes.'] }), leida)],
        ['tarea, para el agente', 'plegado bajo la respuesta, lo que se le deja al agente (una nota para esta tarea, para la próxima '
            + 'revisión o «hazte cargo ya», y cómo trabajar las de este tipo), y a quién le llega; se manda con la respuesta, o solo', 'tarea',
            con('tarea', s => ({ ...s, elegidas: [['cerrar']], agente: { cuando: 'ya', abierto: true, nota: 'Antes de cerrarla, pídele a la imprenta la factura con el RUT nuevo.',
                meta: 'En las de compras, pon el número de la factura en el resumen: así se cierra sin abrir la carpeta.' } }),
            e => leida({ ...e, campos: { ...e.campos, de: 'agente:compras' } }))],
        ['tarea, pregunta', 'sin opciones: el campo es la respuesta, con el foco de entrada', '',
            con('tarea', undefined, e => ({ ...e, clase: 'avance:pregunta', campos: { texto: '¿La parto en dos: pedir y pagar?', version: 'v' } }))],
        ['en vivo', 'la pregunta en vivo de un hilo: sus opciones con lo que dicen de sí, otra respuesta e ir al hilo', 'en-vivo', con('en-vivo', elegida('La de la feria'))],
        ['en vivo, dos preguntas', 'varias preguntas, una de varias opciones: cada una con su enunciado', '', con('en-vivo', s => ({ ...s, elegidas: [[], []] }), dos)],
        ['permiso', 'un permiso de la terminal: no se contesta aquí, y se ofrece ir al hilo', 'permiso', con('permiso')],
    ];
    const h = ['<section class="cat-contestar">',
        '<p class="dim">Una por cada clase de espera. «abrir» la abre de verdad, con datos de mentira: no contesta nada, dice qué haría.</p>',
        `<div class="cat-grilla" style="${columnas()}">${titulos()}`];
    for (const [nombre, nota, abrir, html] of muestra) {
        h.push(`<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}`
            + `${abrir ? ` <a class="cat-abrir" data-ensayo-contestar="${esc(abrir)}"${nombre.endsWith('cambió') ? ' data-cambio="1"' : ''} title="abrirla de verdad, sin contestar nada">abrir</a>` : ''}`
            + `<span class="dim"> · ${esc(nota)}</span></div>`);
        for (const c of columnasElegidas()) h.push(celda(c, html));
    }
    h.push('</div></section>');
    return h.join('');
}

// ── la ventana: el marco de lo que se abre aparte ──

function seccionVentana(): string {
    const filas = (n: number) => ['abrir el hilo faro', 'nueva tarea', 'ir a proyectos', 'cambiar de tema'].slice(0, n)
        .map(t => ({ titulo: t, inicio: [{ icono: I.documento }] as Item['inicio'], meta: { texto: '↵' } }));
    const muestra: [string, string, string][] = [
        ['centrada', 'un campo o un aviso con botones: titulo, ayuda, lo que pide y cómo se contesta',
            ventana({ titulo: 'cerrar «faro»', ayuda: 'se archiva y su tab se cierra; vuelve desde ARCHIVO',
                pie: pieVentana([{ texto: 'cerrar', tecla: '⏎', accion: 'x', color: C.cambiar }, { texto: 'cancelar', tecla: '⎋', accion: 'x', tono: 'callado' }]) })],
        ['paleta, arriba', 'campo + filas filtrables (↑ ↓ ⏎ ⎋): ⌘K', paleta({ lugar: 'arriba', placeholder: 'hilos, tareas, proyectos…', filas: filas(4), sel: 1 })],
        ['paleta, junto al clic', 'el menú ⋯: chica, sin fondo detrás', paleta({ lugar: 'junto', placeholder: 'acciones', titulo: 'faro', filas: filas(3), sel: 0 })],
        ['sin resultados', 'lo que dice cuando el filtro no deja nada', paleta({ lugar: 'arriba', placeholder: 'opciones', filas: [], vacia: 'nada calza' })],
        ['con detalle', 'la marcada, entera, bajo la lista (elegir una skill)', paleta({ lugar: 'arriba', filas: filas(3), sel: 2, detalle: 'cambiar de tema: pone el tema y la densidad de la página, sin recargar' })],
    ];
    const h = ['<section>',
        '<p class="dim">El marco con sus partes, en sus tres lugares. <code>paleta()</code> es la de campo y filas: ⌘K, «elegir» y el menú ⋯.</p>',
        `<div class="cat-grilla" style="${columnas()}">${titulos()}`];
    for (const [nombre, nota, html] of muestra) {
        h.push(`<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`);
        for (const c of columnasElegidas()) h.push(celda(c, html));
    }
    h.push('</div></section>');
    return h.join('');
}

// ── los botones con texto (catalogo-botones.ts): «la tecla en el pie», en las ventanas de confirmar ──

/** Las columnas de los botones: más anchas que la barra, para que quepa una ventana de confirmar. */
const ANCHO_BOTONES = () => (op.ancho === 'telefono' ? ANCHOS.telefono : 420);
/** Las columnas de lo que va de borde a borde de una pantalla (las pestañas, la barra de mensaje): más anchas que la barra. */
const anchas = () => `grid-template-columns: minmax(18ch, 24ch) repeat(${columnasElegidas().length}, ${op.ancho === 'telefono' ? ANCHOS.telefono : 640}px)`;
const columnasBotones = () => `grid-template-columns: minmax(18ch, 24ch) repeat(${columnasElegidas().length}, ${ANCHO_BOTONES()}px)`;
const probarBoton = (cual: string, texto = 'probar') =>
    `<a class="cat-abrir" data-probar-boton="${esc(cual)}" title="abrirla de verdad, con el tema de la primera columna: ⏎, ⇥, ⎋, su tecla y el mouse; no hace nada">${esc(texto)}</a>`;

function seccionBotones(): string {
    const h = ['<section class="cat-botones">',
        '<p class="dim">Cada escena es el pie de una ventana de la página. «probar» abre la ventana de verdad, sin hacer nada. En el ancho «teléfono», las celdas se reparten la fila y la tecla se calla.</p>',
        `<div class="cat-grilla" style="${columnasBotones()}">${titulos()}`];
    const probables: Record<string, string> = { borrar: 'borrar', archivar: 'archivar', varias: 'varias' };
    for (const e of BT.ESCENAS) {
        h.push(`<div class="cat-nombre" title="${esc(e.nota)}">${esc(e.nombre)}${probables[e.clave] ? ` ${probarBoton(probables[e.clave])}` : ''}`
            + `<span class="dim"> · ${esc(e.nota).replace(/`([^`]+)`/g, '<code>$1</code>')}</span></div>`);
        for (const c of columnasElegidas()) h.push(celda(c, e.html()));
    }
    h.push('</div></section>');
    return h.join('');
}

function seccionBotonesEstados(): string {
    const h = ['<section class="cat-botones">',
        '<p class="dim">El mouse y el foco van puestos a mano, salvo en «normal», donde se prueban de verdad, con el mouse y con ⇥.</p>',
        `<div class="cat-grilla" style="${columnasBotones()}">${titulos()}`];
    for (const e of BT.filasEstados()) {
        h.push(`<div class="cat-nombre" title="${esc(e.nota)}">${esc(e.nombre)}<span class="dim"> · ${esc(e.nota)}</span></div>`);
        for (const c of columnasElegidas()) h.push(celda(c, e.html));
    }
    h.push('</div></section>');
    return h.join('');
}

function seccionBotonesFoco(): string {
    return '<section class="cat-botones"><p class="dim">⏎ es lo más rápido y lo que se aprieta sin mirar. Por eso el foco tiene reglas. Las revisa <code>npm run prueba:confirmar</code>.</p>'
        + '<table class="gr-tabla cat-tabla"><tr><th>regla</th><th>por qué</th></tr>'
        + BT.REGLAS_FOCO.map(r => `<tr><td>${esc(r.regla)}</td><td>${esc(r.por).replace(/`([^`]+)`/g, '<code>$1</code>')}</td></tr>`).join('')
        + '</table></section>';
}

function seccionBotonesHoy(): string {
    const clase: Record<string, string> = { destruye: 'destruye: ⌘⌫, foco en cancelar', mira: 'pide mirar: foco en cancelar', hace: 'hace: foco en lo que hace' };
    const tabla = (titulo: string, cabeza: string[], filas: string[][]) =>
        `<h3>${esc(titulo)}</h3><table class="gr-tabla cat-tabla"><tr>${cabeza.map(c => `<th>${esc(c)}</th>`).join('')}</tr>`
        + filas.map(f => `<tr>${f.map(x => `<td>${esc(x).replace(/`([^`]+)`/g, '<code>$1</code>')}</td>`).join('')}</tr>`).join('') + '</table>';
    return '<section class="cat-botones"><p class="dim">Cada confirmación de la página y de qué clase es. Las rutas, relativas a <code>pagina/src</code>; la lista la revisa <code>npm run prueba:confirmar</code>.</p>'
        + tabla('las confirmaciones', ['dónde', 'qué pregunta', 'botones', 'clase', 'por qué'],
            BT.CONFIRMACIONES.map(c => [c.archivo, c.que, c.botones, clase[c.clase], c.por]))
        + `<p class="dim">${esc(BT.NOTA_HOY)}</p></section>`;
}

/** Las tres formas del botón que no quedaron. */
const seccionBotonesFormas = (): string => '<section class="cat-botones"><table class="gr-tabla cat-tabla"><tr><th>forma</th><th>cómo era</th><th>por qué no</th></tr>'
    + BT.DESCARTADAS.map(f => `<tr><td>${esc(f.nombre)}</td><td>${esc(f.como)}</td><td>${esc(f.por)}</td></tr>`).join('') + '</table></section>';

// ── nuevo: el + de crear uno, y su lugar en la cabecera ──

/** La dirección: una de cada clase que la página nombra, en cada tema y densidad. */
function seccionDireccion(): string {
    const filas: [string, string, string][] = [
        ['tarea', 'una tarea con su archivo', dirPieza({ direccion: 'tarea:T18', titulo: 'T18 · Cerrar el acuerdo de precios' })],
        ['proyecto', 'su carpeta', dirPieza({ direccion: 'proyecto:proyectos/informe', titulo: 'Informe trimestral' })],
        ['hilo', 'en otra máquina, con @', dirPieza({ direccion: 'hilo:Faro@servidor', titulo: 'el hilo «Faro»' })],
        ['pestaña', 'con sus filtros y lo buscado', dirPieza({ direccion: 'pestana:tareas?área=Norte&buscar=libros', titulo: 'tareas · área Norte · «libros»' })],
        ['líneas', 'lo marcado en el visor', dirPieza({ direccion: 'archivo:docs/plan.md#L12-L18', titulo: 'plan.md: «las tres etapas»' })],
        ['reunión', 'por su título; otro día, al final', dirPieza({ direccion: 'reunion:Comité#2026-12-26', titulo: 'la reunión «Comité» del 2026-12-26' })],
        ['otra', 'un tipo que no se conoce: el ícono de una dirección', dirPieza({ direccion: 'correo:3c4d' })],
    ];
    const h = ['<section>',
        '<p class="dim">La usa la barra de mensaje para decir de qué se habla (de qué tarea, qué pestaña con qué filtros, qué líneas). Se ve la dirección; cómo se llama, en el globo.</p>',
        `<div class="cat-grilla" style="${columnas()}">${titulos()}`];
    for (const [nombre, nota, html] of filas) {
        h.push(`<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`);
        for (const c of columnasElegidas()) h.push(celda(c, html));
    }
    h.push('</div></section>');
    return h.join('');
}

/** La tecla: una de cada símbolo, del mismo lado, y las combinaciones. */
function seccionTecla(): string {
    const filas: [string, string, string][] = [
        ['una', 'el mismo cuadrado con cualquier símbolo', `<span class="lm-grupo">${['h', 'p', '⏎', '⎋', '1'].map(t => tecla(t)).join('')}</span>`],
        ['una combinación', 'una tecla por cada una que se aprieta', `<span class="lm-grupo">${['⌘K', '⌘⌫', '⌥⇧F'].map(t => tecla(t)).join('')}</span>`],
    ];
    const h = ['<section>', `<div class="cat-grilla" style="${columnas()}">${titulos()}`];
    for (const [nombre, nota, html] of filas) {
        h.push(`<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`);
        for (const c of columnasElegidas()) h.push(celda(c, html));
    }
    h.push('</div></section>');
    return h.join('');
}

/** El «sí o no»: en sí y en no, en cada tema y densidad, y dónde está. */
function seccionSiNo(): string {
    const filas: [string, string, string][] = [
        ['sí', 'la ✓ en el acento', siNo({ si: true, texto: 'corre solo' })],
        ['no', 'el punto, tenue; el nombre no cambia', siNo({ si: false, texto: 'corre solo' })],
    ];
    const h = ['<section>',
        '<p class="dim">Lo usan ⚙ glifos, un proceso periódico («corre solo») y la instrucción. La marca sola, las grillas de agentes de ⚙ modos y ⚙ mundos.</p>',
        `<div class="cat-grilla" style="${columnas()}">${titulos()}`];
    for (const [nombre, nota, html] of filas) {
        h.push(`<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`);
        for (const c of columnasElegidas()) h.push(celda(c, html));
    }
    h.push('</div></section>');
    return h.join('');
}

/** La prioridad: su señal en cada nivel, la que no se cambia aquí, la de una lista propia, y el menú que abre. */
function seccionPrioridad(): string {
    const fila = (titulo: string, p: Parameters<typeof PR.senal>) => item({ titulo, inicio: [PR.senal(...p)] });
    const hace = { accion: 'x', id: 'x' };
    const propias = ['urgente', 'este mes', 'puede esperar'];
    const menu = (valor: string) => ventana({ lugar: 'junto', clase: 'ventana-menu',
        cuerpo: `<div class="ventana-lista m-lista">${filasMenu(opcionesEditor(PR.PRIORIDAD, valor), valor ? Number(valor) - 1 : 3)}</div>` });
    const filas: [string, string, string][] = [
        ['los cuatro niveles', 'un clic en la señal abre el menú; el resto de la fila la abre a ella',
            [...PR.NIVELES.map(n => fila(n.valor, [n.nivel, { hace }])), fila('ninguna', [0, { hace }])].join('')],
        ['no se cambia aquí', 'se ve igual; el globo dice por qué', fila('faro', [1, { porque: 'es de otra máquina: se cambia allá' }])],
        ['archivada', 'tenue', fila('faro', [2, { tenue: true }])],
        ['una lista propia', 'la que declara un perfil: por su lugar, la primera como alta y la última como baja',
            propias.map(v => fila(v, [PR.nivelDe(v, propias), { nombre: v, hace }])).join('')],
        ['el menú', 'junto a la señal, con la de ahora marcada', menu('2')],
        ['sin prioridad', '«ninguna» es una más, y lleva la ✓', menu('')],
    ];
    const h = ['<section>',
        '<p class="dim">Está en la barra de hilos y en las listas, el tablero y el detalle de proyectos.</p>',
        `<div class="cat-grilla" style="${columnas()}">${titulos()}`];
    for (const [nombre, nota, html] of filas) {
        h.push(`<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`);
        for (const c of columnasElegidas()) h.push(celda(c, html));
    }
    h.push('</div></section>');
    return h.join('');
}

/** El hilo de una cosa: su ícono en cada estado, y junto a una prioridad. */
function seccionIrHilo(): string {
    const hace = { accion: 'x', id: 'x' };
    const fila = (titulo: string, h: IH.DeHilo, antes: Pieza[] = []) => item({ titulo, inicio: [...antes, IH.senalHilo(h, hace)] });
    const filas: [string, string, string][] = [
        ['abierto', 'el clic va a él', fila('faro', { hilo: 'Faro', vivo: true })],
        ['dormido', 'va a él; lo despierta su ⏎', fila('molino', { hilo: 'Molino', vivo: true, dormido: true })],
        ['cerrado', 'lo retoma con su última conversación', fila('huerto', { hilo: 'Huerto' })],
        ['archivado', 'sale del archivo y se retoma', fila('imprenta', { hilo: 'Imprenta', archivado: true })],
        ['en otra máquina', 'abierto allá, en su color; cerrado o dormido, tenue',
            fila('vivero', { hilo: 'Vivero', vivo: true, maquina: 'servidor' }) + fila('informe', { hilo: 'Informe', maquina: 'servidor' })],
        ['ninguno', 'le abre uno', fila('almanaque', { hilo: '' })],
        ['en su fila', 'la última ranura, después de la prioridad', fila('faro', { hilo: 'Faro', vivo: true }, [PR.senal(1, { hace })])],
    ];
    const h = ['<section>', `<div class="cat-grilla" style="${columnas()}">${titulos()}`];
    for (const [nombre, nota, html] of filas) {
        h.push(`<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`);
        for (const c of columnasElegidas()) h.push(celda(c, html));
    }
    h.push('</div></section>');
    return h.join('');
}

/** Elegir una entre pocas: con dos y tres opciones, y con cada opción en su fila cuando se explica. */
function seccionElegirUna(): string {
    const o = (...xs: string[]) => xs.map(x => ({ valor: x, texto: x }));
    const filas: [string, string, string][] = [
        ['tres opciones', 'el círculo señalado es la que rige', elegirUna({ nombre: 'posición', elegida: 'centro', accion: 'x', opciones: o('izquierda', 'centro', 'derecha') })],
        ['dos opciones', 'que se excluyen: no es un sí o no', elegirUna({ nombre: 'orden', elegida: 'fecha', accion: 'x', opciones: o('fecha', 'nombre') })],
        ['en filas', 'cada opción se explica: su círculo va en la ranura', [['el mes', 'de corrido'], ['la semana', 'con sus horas'], ['nada', 'solo la lista']]
            .map(([titulo, texto], i) => item({ titulo, inicio: [marcaUna(i === 1)], sufijo: [{ texto, tono: 'tenue' }], accion: 'x' })).join('')],
    ];
    const h = ['<section>', `<div class="cat-grilla" style="${columnas()}">${titulos()}`];
    for (const [nombre, nota, html] of filas) {
        h.push(`<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`);
        for (const c of columnasElegidas()) h.push(celda(c, html));
    }
    h.push('</div></section>');
    return h.join('');
}

/** #campo: las tres formas de hoy (catalogo-campo.ts), de una línea y de varias, quietas y con el foco, en cada tema. */
function seccionCampo(): string {
    const h = ['<section>',
        '<p class="dim">Las tres formas que tiene hoy la página, de una línea y de varias. La que rige es la primera. La barra a la izquierda queda para lo que cuelga de otra cosa; la caja se va.</p>',
        `<div class="cat-grilla cat-campos" style="${columnas()}">${titulos()}`];
    for (const f of CF.FORMAS) for (const alta of [false, true]) for (const foco of [false, true]) {
        const nombre = `${f.clave === 'izquierda' ? 'barra' : f.clave}${alta ? ' · varias' : ''}${foco ? ' · foco' : ''}`;
        h.push(`<div class="cat-nombre" title="${esc(f.nota)}">${esc(nombre)}</div>`);
        for (const c of columnasElegidas()) h.push(celda(c, CF.muestra(f.clave, alta, foco)));
    }
    h.push('</div></section>');
    return h.join('');
}

function seccionNuevo(): string {
    const verTodos: Accion = { accion: 'cmd', id: 'telar.agentesVer', icono: I.lista, ayuda: 'todos los agentes' };
    const agente = A.nuevo({ accion: 'cmd', id: 'telar.agenteNuevo' }, 'agente nuevo: un agente residente');
    const cab = (titulo: string, cuenta: number, fijas: Accion[]) => item({ variante: 'cabecera', inicio: [{ icono: I.abierto }], titulo,
        sufijo: cuenta ? [{ texto: String(cuenta), tono: 'tenue' }] : [], fijas });
    const filas: [string, string, string][] = [
        ['solo', 'la sección no tiene otra acción', cab('hilos', 14, [A.nuevo({ accion: 'cmd', id: 'telar.nuevo' }, 'hilo nuevo: un tab con su agente')])],
        ['con otras', 'las suyas antes, el + al final (el ‹ que pliega la barra entera no va aquí: es de la barra, y va en su franja de avisos)', cab('agentes', 0, [verTodos, agente])],
    ];
    const h = ['<section>',
        '',
        `<div class="cat-grilla" style="${columnas()}">${titulos()}`];
    for (const [nombre, nota, html] of filas) {
        h.push(`<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`);
        for (const c of columnasElegidas()) h.push(celda(c, html));
    }
    h.push('</div></section>');
    return h.join('');
}

function seccionPartes(): string {
    // lo que carga el contexto de un hilo (web/carga.ts): cada grupo con el color de su token, --carga-<grupo>
    const g = (clave: string, valor: number, activa = false): ParteDeTotal => ({ clave, valor, tinta: `carga-${clave}`, activa, ayuda: `${clave}: ${valor} k` });
    const contexto = [g('claude', 37), g('inicio', 30), g('carpetas', 2), g('leido', 51), g('repetido', 4), g('hilos', 1), g('conversacion', 240)];
    const filas: [string, string, string][] = [
        ['un total y sus partes', 'el contexto de un hilo: lo de Claude Code, lo que carga al empezar, al entrar a carpetas, lo que leyó, '
            + 'lo que se repite, lo de otros hilos y la conversación', partes({ partes: contexto, accion: 'abrir' })],
        ['con una abierta', 'la que se ve abajo (un grupo abierto) lleva la raya del texto debajo',
            partes({ partes: contexto.map(x => ({ ...x, activa: x.clave === 'inicio' })), accion: 'abrir' })],
        ['partes chicas', 'lo que pesa tan poco que no se vería ocupa igual una raya: está, aunque no se mida',
            partes({ partes: [g('inicio', 1), g('leido', 1), g('conversacion', 400)] })],
        ['sin nada', 'todavía no hay qué partir: la franja, en la línea', partes({ partes: [] })],
    ];
    const h = ['<section>',
        '<p class="dim">El ejemplo es el contexto de un hilo. Un clic en una parte la abre.</p>',
        `<div class="cat-grilla" style="${columnas()}">${titulos()}`];
    for (const [nombre, nota, html] of filas) {
        h.push(`<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`);
        for (const c of columnasElegidas()) h.push(celda(c, html));
    }
    h.push('</div></section>');
    return h.join('');
}

// ── el día en una línea: la jornada, sola y en la cabecera de la página ──

/** El día de mentira a una hora. */
const diaDeMuestra = (ahora: number, tramos = DIA_EJEMPLO) => jornada({ ...JORNADA_EJEMPLO, ahora, tramos });

/** La cabecera de la página, armada con sus clases (marco.css) y la jornada adentro: como se vería a ese ancho. Con
 *  `visto`, viendo un hilo; en un teléfono, eso es «‹» en vez de la marca. */
function cabeceraDeMuestra(px: number, html: string, visto = ''): string {
    const c = columnasElegidas()[0];
    return `<div class="muestra cat-cab-marco" style="width: ${px}px" data-tema="${c.tema.clave}" data-densidad="${c.densidad.clave}">`
        + `${cabeceraInterna(html, visto, !!visto && px <= 700)}</div>`;
}

/** La cabecera misma, sin su marco: a la izquierda dónde se está («‹ hilos» antes del logo, en el detalle de un
 *  teléfono; componentes/cabecera.ts), la jornada y los botones. Sin `visto`, en el dashboard (proyectos). */
function cabeceraInterna(html: string, visto: string, detalle: boolean, punto = ''): string {
    return `<header class="cabecera cat-cab${detalle ? ' en-detalle' : ''}"><div class="cab-fila">`
        + `<div class="cab-izq"><a class="cab-volver"><span class="i">${I.atras}</span><span class="txt"> hilos</span>${punto ? `<span class="franja-punto-lugar">${punto}</span>` : ''}</a>`
        + `${izquierda({ version: '0.16.0', maquina: 'laptop', pantalla: visto || 'proyectos' })}</div>`
        + `<div class="cab-jornada">${html}</div>`
        + `<div class="cab-der"><a class="config i">${I.apps}</a><a class="config i">${I.modo}</a><a class="config i">${I.maquinas}</a><a class="config i">${I.sol}</a><a class="config i">${I.config}</a></div>`
        + '</div></header>';
}

function seccionJornadaEnCabecera(): string {
    const h = ['<section>',
        '<p class="dim">Un día de mentira, antes de una reunión y en una, a lo ancho de un laptop y de un teléfono.</p>'];
    for (const [nombre, ahora] of [['antes de una reunión', MOMENTOS[0].ahora], ['en una reunión', MOMENTOS[2].ahora]] as [string, number][]) {
        h.push(`<h3>${esc(nombre)}</h3><div class="cat-cabs">`
            + `<div class="cat-tema">laptop · 1440px, viendo un hilo</div>${cabeceraDeMuestra(1440, diaDeMuestra(ahora), 'Informe')}`
            + `<div class="cat-tema">teléfono · 412px, en la lista y viendo un hilo</div>${cabeceraDeMuestra(412, diaDeMuestra(ahora))}`
            + `${cabeceraDeMuestra(412, diaDeMuestra(ahora), 'Informe')}</div>`);
    }
    h.push('</section>');
    return h.join('');
}

function seccionJornada(): string {
    const c = columnasElegidas()[0];
    const anchos: [string, string][] = [['con holgura', '84ch'], ['menos', '50ch'], ['poco', '30ch'], ['muy poco', '16ch'], ['lo mínimo', '7ch']];
    const h = ['<section>',
        '<p class="dim">Un día de mentira, de 8:30 a 18:00, a distintas horas y en cinco anchos. Los últimos cinco, con lo que la persona respondió a cada invitación: aceptada, rechazada, tentativa, sin responder.</p>',
        `<div class="cat-grilla" style="grid-template-columns: minmax(18ch, 24ch) ${anchos.map(([, w]) => w).join(' ')}">`,
        `<div></div>${anchos.map(([n, w]) => `<div class="cat-tema">${esc(n)} · ${w}</div>`).join('')}`];
    for (const m of MOMENTOS) {
        const html = diaDeMuestra(m.ahora, m.tramos) || '<span class="dim">(nada)</span>';
        h.push(`<div class="cat-nombre" title="${esc(m.nota)}">${esc(m.nombre)}<span class="dim"> · ${esc(m.nota)}</span></div>`
            + anchos.map(() => `<div class="muestra cat-jornada" data-tema="${c.tema.clave}" data-densidad="${c.densidad.clave}">${html}</div>`).join(''));
    }
    h.push('</div></section>');
    return h.join('');
}

function seccionOrden(): string {
    const opciones: OpcionOrden[] = [
        { clave: 'urgencia', icono: I.urgencia, ayuda: 'urgencia: prioridad alta primero' },
        { clave: 'nombre', icono: I.alfabetico, ayuda: 'nombre, alfabético' },
        { clave: 'reciente', icono: I.reloj, ayuda: 'última modificación' },
    ];
    const filas: [string, string, string][] = [
        ['como lo da telar', 'ninguna opción rige', orden({ grupo: 'muestra', opciones, activa: '' })],
        ['una rige', 'la de la marca; otro clic en ella vuelve al orden de telar', orden({ grupo: 'muestra', opciones, activa: 'nombre' })],
        ['dos opciones', 'el grupo se ajusta a lo que ordena', orden({ grupo: 'muestra', opciones: opciones.slice(0, 2), activa: 'urgencia' })],
    ];
    const h = ['<section>',
        '',
        `<div class="cat-grilla" style="${columnas()}">${titulos()}`];
    for (const [nombre, nota, html] of filas) {
        h.push(`<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`);
        for (const c of columnasElegidas()) h.push(celda(c, html));
    }
    h.push('</div></section>');
    return h.join('');
}

/** El encabezado de una tabla: arriba de unas filas de muestra, en sus dos formas y con lo que no cabe. */
function seccionEncabezado(): string {
    // tres columnas al final de cada fila: el plazo (8 letras, cabe), cuántas tareas (3: su ícono) y el avance (4, sin
    // ícono obvio: se corta)
    const cols: (ColumnaEncabezado & { valor: (i: number) => string })[] = [
        { clave: 'plazo', nombre: 'plazo', ayuda: 'el fin, o lo que venció', letras: 8, ancho: '8ch', icono: I.fecha, orden: 'plazo', valor: i => ['→ 4-dic', 'venció 2', ''][i] },
        { clave: 'tareas', nombre: 'tareas', ayuda: 'cuántos pendientes', letras: 3, ancho: '3ch', icono: I.lista, orden: 'pend', valor: i => ['2', '', '11'][i] },
        { clave: 'avance', nombre: 'avance', ayuda: 'cuánto avanzó', letras: 4, ancho: '4ch', valor: i => ['40%', '', '90%'][i] },
    ];
    const titulo: ColumnaEncabezado = { clave: 'nombre', nombre: 'proyecto', ayuda: 'el nombre', orden: 'nombre' };
    const nombres = ['Faro de la costa', 'Molino', 'Bodega del puerto'];
    const celdaFila = (c: (typeof cols)[number], i: number) => `<span class="cat-enc-celda" style="width: ${c.ancho}">${esc(c.valor(i))}</span>`;
    const filas = (n = 3) => nombres.slice(0, n).map((t, i) => item({ inicio: [{ icono: I.etapa, tono: 'tenue' }], titulo: t,
        meta: { html: cols.map(c => celdaFila(c, i)).join('') } })).join('');
    const ordenP = (activa: string): PropsEncabezado['orden'] => ({ grupo: 'cat', activa, ayuda: { plazo: 'plazo', pend: 'pendientes', nombre: 'nombre' } });
    const enc = (o?: PropsEncabezado['orden']) => encabezado({ forma: 'item', ranuras: 1, titulo, columnas: cols, ...o ? { orden: o } : {}, clases: ['cat-enc-fila'] });
    // la grilla: las filas comparten sus columnas; el nombre se lleva lo que sobra
    const grilla = () => `<div class="cat-enc-grilla" style="grid-template-columns: 2ch minmax(0, 1fr) ${cols.map(c => `fit-content(${c.ancho})`).join(' ')}">`
        + encabezado({ forma: 'grilla', titulo, columnas: cols, inicio: '<span></span>', orden: ordenP('') })
        + nombres.map((t, i) => `<div class="cat-enc-gfila"><span class="i tono-tenue">${I.etapa}</span><span>${esc(t)}</span>${cols.map(c => `<span>${esc(c.valor(i))}</span>`).join('')}</div>`).join('')
        + '</div>';
    const casos: [string, string, string][] = [
        ['sin orden', 'los nombres, en tinta tenue, de su ancho; «tareas» no cabe en 3 letras: su ícono; «avance», sin ícono obvio, se corta', enc() + filas()],
        ['ordena', 'donde la columna ordena, un clic ordena por ella; la que rige, en el color del orden puesto (el de «orden»)', enc(ordenP('plazo')) + filas()],
        ['en una grilla', 'la tabla a lo ancho: cada nombre, una celda de la grilla, que su nombre no ensancha', grilla()],
    ];
    const h = ['<section class="cat-enc">',
        '<p class="dim">Dos formas: sobre una lista de ítems, o como una fila más de la grilla que comparten las filas.</p>',
        `<div class="cat-grilla" style="${columnas()}">${titulos()}`];
    for (const [nombre, nota, html] of casos) {
        h.push(`<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`);
        for (const c of columnasElegidas()) h.push(celda(c, html));
    }
    h.push('</div></section>');
    return h.join('');
}

/** La tabla que corre de lado: la misma, donde cabe y donde no. */
function seccionTabla(): string {
    const casos: [string, string, string][] = [
        ['no caben', 'las columnas guardan su ancho y la tabla corre; el nombre y el encabezado quedan fijos', MUESTRA_TABLA()],
        ['caben', 'con lugar, nada corre', MUESTRA_TABLA(1)],
    ];
    return `<section class="cat-enc"><p class="dim">Una lista con columnas en su marco. Se prueba corriéndola.</p>`
        + `<div class="cat-grilla" style="${columnas()}">${titulos()}${casos.map(([nombre, nota, html]) =>
            `<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`
            + columnasElegidas().map(c => celda(c, `<div class="barra-de-muestra">${html}</div>`)).join('')).join('')}</div></section>`;
}

function seccionBuscador(): string {
    const h = ['<section>',
        '<p class="dim">Aquí no se escribe: lo escrito y el foco van puestos.</p>',
        `<div class="cat-grilla" style="${columnas()}">${titulos()}`];
    for (const f of BU.filasEstados()) {
        h.push(`<div class="cat-nombre" title="${esc(f.nota)}">${esc(f.nombre)}<span class="dim"> · ${esc(f.nota)}</span></div>`);
        for (const c of columnasElegidas()) h.push(celda(c, f.html));
    }
    h.push('</div></section>');
    return h.join('');
}

/** Las cuatro maneras de dibujar el campo dentro de su barra, una al lado de otra, en un trozo de la barra de hilos. Una
 *  grilla por tema elegido arriba. */
function seccionBordesBuscador(): string {
    const h = ['<section>', BU.notaBordes()];
    for (const c of columnasElegidas()) {
        // las cuatro, una al lado de otra (un poco más angostas que la barra, para que quepan); cada estado, con su nombre arriba
        h.push(`<div class="cat-tema cat-bordes-tema">${esc(nombreColumna(c))}</div>`,
            `<div class="cat-grilla cat-bordes" style="grid-template-columns: repeat(${BORDES.length}, 280px)">`
            + BORDES.map(b => `<div class="cat-tema" title="${esc(b.nota)}">${esc(b.nombre)}${b.elegida ? ' · <span class="cat-elegida">la elegida</span>' : ''}</div>`).join(''));
        for (const f of BU.filasBordes()) {
            h.push(`<div class="cat-nombre cat-bordes-estado" title="${esc(f.nota)}">${esc(f.nombre)}<span class="dim"> · ${esc(f.nota)}</span></div>`);
            for (const b of BORDES) h.push(celda(c, f.html, `borde-${b.clave}`));
        }
        h.push('</div>');
    }
    h.push('</section>');
    return h.join('');
}

/** Elegir un ícono: la ventana con todos, filtrada, y sin ninguno que calce. */
function seccionElegirIcono(): string {
    const filas: [string, string, string][] = [['todos', 'el de ahora, marcado', ''], ['buscando', 'solo los que calzan', 'venta'], ['ninguno', 'lo dice', 'zzz']];
    const h = ['<section><p class="dim">Lo usa ⚙ proyectos, para el ícono de cada pestaña de proyectos.</p>', `<div class="cat-grilla" style="${columnas()}">${titulos()}`];
    for (const [nombre, nota, texto] of filas) {
        h.push(`<div class="cat-nombre">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`);
        for (const c of columnasElegidas()) h.push(celda(c, ventana(propsVentanaIconos({ titulo: 'el ícono de «ventas»', elegido: 'etiqueta', texto }))));
    }
    return [...h, '</div></section>'].join('');
}

/** Dónde se usa: cada buscador de la página, cómo era antes y cómo es ahora. */
function seccionDondeBuscador(): string {
    return '<section><p class="dim">Cada campo de buscar o de filtrar por texto que tenía la página, cómo se veía antes (18-nov-2026) y '
        + 'cómo es ahora: todos son este componente, en su barra.</p>'
        + '<table class="gr-tabla cat-tabla"><tr><th>dónde</th><th>de dónde sale</th><th>antes</th><th>ahora</th></tr>'
        + BU.DONDE.map(d => `<tr><td>${esc(d.lugar)}</td><td><code>${esc(d.archivo)}</code></td><td>${esc(d.antes)}</td><td>${esc(d.ahora)}</td></tr>`).join('')
        + '</table></section>';
}

/** Los filtros de mentira: los de la pestaña «tareas», con nombres que no son de nadie. */
function gruposMuestra(o: { modo?: string; mundo?: string; dueno?: string; plegar?: string[] } = {}): GrupoFiltro[] {
    const pl = (k: string) => o.plegar?.includes(k) ?? false;
    return [
        { clave: 'modo', nombre: 'cuáles', activa: o.modo ?? 'todas', siempre: 'todas', plegado: pl('modo'), opciones: [
            { clave: 'todas', nombre: 'todas', cuenta: 159 },
            { clave: 'revisar', nombre: 'por revisar', cuenta: 51 }, { clave: 'vencidas', nombre: 'vencidas', cuenta: 42 },
            { clave: 'deuda', nombre: 'deuda', cuenta: 31 },
            { clave: 'estrella', nombre: I.estrella, cuenta: 0, ayuda: 'con estrella' }, { clave: 'encurso', nombre: 'en curso', cuenta: 0 },
            { clave: 'sinfecha', nombre: 'sin fecha', cuenta: 86 }] },
        { clave: 'mundo', nombre: 'mundo', activa: o.mundo ?? '', plegado: pl('mundo'), opciones: [
            { clave: 'trabajo', nombre: 'trabajo', cuenta: 52 }, { clave: 'personal', nombre: 'personal', cuenta: 13 },
            { clave: 'voluntariado', nombre: 'voluntariado', cuenta: 2 }, { clave: 'estudio', nombre: 'estudio', cuenta: 0 }] },
        { clave: 'dueno', nombre: 'responsable', activa: o.dueno ?? '', plegado: pl('dueno'), opciones: [
            { clave: 'mias', nombre: 'mías', cuenta: 13 }, { clave: 'otros', nombre: 'las demás', cuenta: 39 },
            { clave: 'fuera', nombre: 'fuera de formato', cuenta: 15 }] },
    ];
}

/** Filtros de solo íconos (`icono` y `tinta`), como los de proyectos: el área plegada y tres que se prenden. */
function gruposIconos(): GrupoFiltro[] {
    return [
        { clave: 'area', nombre: 'área', activa: '', plegado: true, opciones: [
            { clave: '', nombre: 'todas', cuenta: 117 }, { clave: 'taller', nombre: 'taller', cuenta: 64 }, { clave: 'obras', nombre: 'obras', cuenta: 53 }] },
        { clave: 'ver', nombre: 'ver', activa: '', activas: [], opciones: [
            { clave: 'cerrados', nombre: 'cerrados', cuenta: 36, icono: ETAPA_I.cerrado, tinta: 'verde', ayuda: 'ver también los cerrados' }] },
        { clave: 'desacuerdo', nombre: 'no calza con su fuente', activa: 'si', opciones: [
            { clave: 'si', nombre: 'no calza con su fuente', cuenta: 6, icono: I.desacuerdo, tinta: 'amarillo', ayuda: 'solo los de estado a mano distinto' }] },
        { clave: 'papel', nombre: 'mi papel', activa: '', opciones: [
            { clave: 'llevo', nombre: 'me toca', cuenta: 0, icono: I.persona, tinta: 'cian', ayuda: 'las que llevo' }] },
    ];
}

/** Los de «tareas» que salen del proyecto: dos grupos plegados de varias, uno con dos elegidas. */
const gruposVarias = (): GrupoFiltro[] => [
    { clave: 'area', nombre: 'área', activa: '', activas: ['taller', 'obras'], plegado: true, opciones: [
        { clave: 'taller', nombre: 'taller', cuenta: 64 }, { clave: 'obras', nombre: 'obras', cuenta: 53 }, { clave: '-', nombre: 'sin área', cuenta: 21 }] },
    { clave: 'estado', nombre: 'estado', activa: '', activas: [], plegado: true, opciones: [
        { clave: 'curso', nombre: 'en ejecución', cuenta: 88, marca: ETAPA_I.desarrollo }, { clave: 'partir', nombre: 'por partir', cuenta: 29, marca: ETAPA_I.inicio }] },
];

function seccionFiltros(): string {
    const filas: [string, string, string][] = [
        ['como abre', 'como en «tareas»: «todas» a la vista; mundo y responsable plegados, sin filtrar',
            filtros({ grupos: gruposMuestra({ plegar: ['mundo', 'dueno'] }) })],
        ['dos rigen', 'la de cada grupo en el acento, también plegada; un clic en ella la suelta',
            filtros({ grupos: gruposMuestra({ modo: 'vencidas', mundo: 'trabajo', plegar: ['mundo', 'dueno'] }) })],
        ['a la vista', 'sin plegar: todas las opciones con su cuenta; si no cabe, baja el grupo entero',
            filtros({ grupos: gruposMuestra({ mundo: 'personal' }) })],
        ['plegados', 'todo plegado, para una columna angosta: lo que rige, o el nombre del grupo; un clic abre su menú',
            filtros({ grupos: gruposMuestra({ mundo: 'personal', plegar: ['modo', 'mundo', 'dueno'] }) })],
        ['de varias', 'las que rigen se leen todas, cada una con su cuenta; el menú sigue abierto mientras se eligen, y cada clic suma o suelta una',
            filtros({ grupos: gruposVarias() })],
        ['de íconos', 'cada opción, solo un ícono en su tinta con su cuenta (la palabra, en su globo), como en el tablero y en '
            + 'proyectos; lo que no tiene un ícono obvio, plegado en su grupo. Rige «no calza»',
            filtros({ grupos: gruposIconos() })],
    ];
    const h = ['<section>',
        '<p class="dim">Una cuenta en cero va apagada. Una opción puede ser un ícono con su cuenta, y entonces su palabra va en el globo.</p>',
        `<div class="cat-grilla" style="${columnas()}">${titulos()}`];
    for (const [nombre, nota, html] of filas) {
        h.push(`<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`);
        for (const c of columnasElegidas()) h.push(celda(c, html));
    }
    h.push('</div></section>');
    return h.join('');
}

/** Cómo van en «tareas», bajo su barra: las herramientas (buscar y ordenar), los filtros y las primeras filas, en tres
 *  anchos. Se eligió entre tres maneras (docs/propuestas/componentes.md, «Lo que se eligió»). */
function seccionFiltrosEnTareas(): string {
    const c = columnasElegidas()[0];
    const herram = barraBuscar({ grupo: 'muestra', placeholder: 'tareas', atajo: '/', cuenta: { texto: '67 de 159' }, ayuda: 'buscar', claseBarra: 'cat-herram',
        herramientas: orden({ grupo: 'muestra', activa: '', opciones: [
            { clave: 'dias', icono: I.fecha, ayuda: 'fecha' }, { clave: 'pri', icono: I.urgencia, ayuda: 'prioridad' },
            { clave: 'est', icono: I.estrella, ayuda: 'estrella' }, { clave: 'proy', icono: I.carpeta, ayuda: 'proyecto' },
            { clave: 'resp', icono: I.persona, ayuda: 'responsable' }, { clave: 'ref', icono: I.etiqueta, ayuda: 'código' },
            { clave: 'alfa', icono: I.alfabetico, ayuda: 'alfabético' }] }) });
    const filas = ['T375 · Preparar la propuesta del taller y mandarla a revisión', 'T433 · Revisar el informe de octubre con el equipo',
        'T454 · Pagar la cuenta de la luz']
        .map(t => `<div class="cat-tarea">${esc(t)}</div>`).join('');
    const lista = `${herram}<div class="cat-filtros">${filtros({ grupos: gruposMuestra({ mundo: 'trabajo', plegar: ['mundo', 'dueno'] }) })}</div>${filas}`;
    const anchos: [string, number][] = [['el dashboard en el computador', 1100], ['media pantalla', 620], ['teléfono', 390]];
    const h = ['<section><p class="dim">El modo a la vista; el mundo y el responsable, plegados. Aquí, «mundo: trabajo» está elegida.</p><div class="cat-anchos">'];
    for (const [que, px] of anchos) h.push(`<div><div class="cat-tema">${esc(que)} · ${px}px</div>`
        + `<div class="muestra cat-lista-tareas" style="width:${px}px" data-tema="${c.tema.clave}" data-densidad="${c.densidad.clave}">${lista}</div></div>`);
    h.push('</div></section>');
    return h.join('');
}

function seccionItem(): string {
    const h: string[] = ['<section>',
        '<p class="dim">Un clic en el nombre de un estado muestra sus props.</p>',
        `<div class="cat-grilla" style="${columnas()}">${titulos()}`];
    let grupo = '';
    HISTORIAS.forEach((x, i) => {
        if (x.grupo !== grupo) { grupo = x.grupo; h.push(`<div class="cat-grupo">${esc(grupo)}</div>`); }
        h.push(`<div class="cat-nombre" data-props="${i}" title="${esc(x.nota ?? '')}">${esc(x.nombre)}${x.nota ? `<span class="dim"> · ${esc(x.nota)}</span>` : ''}</div>`);
        for (const c of columnasElegidas()) h.push(celda(c, item(x.props)));
        h.push(`<pre class="cat-props" data-props-de="${i}" hidden>${esc(props(x.props))}</pre>`);
    });
    h.push('</div></section>');
    return h.join('');
}

function seccionTarjeta(): string {
    // tareas de mentira, como las de «tareas»
    const corto = 'Revisar con Ana el borrador del informe mensual antes de mandarlo';
    const medio = 'Contestarle a Ana cómo seguimos con las plataformas de generación de cursos y coordinar la reunión para acordar la recomendación';
    const largo = `${medio} entre las dos que quedaron, con lo que cuesta cada una en un año, lo que pide soporte para operarla y qué pasa con los cursos que ya están hechos en la otra`;
    const datos = (codigo: string, proyecto: string, ...mas: Pieza[]): Pieza[] => [{ texto: codigo }, { texto: proyecto, tono: 'acento' }, ...mas];
    const acciones: Accion[] = [
        { accion: 'x', icono: I.sinEstrella, ayuda: 'ponerle estrella' }, { accion: 'x', icono: I.fecha, ayuda: 'otra fecha' },
        { accion: 'x', icono: I.instruccion, tono: 'agente', ayuda: 'instrucción' }, { accion: 'x', icono: I.hecha, ayuda: 'marcarla hecha' },
    ];
    const menu: Accion = { accion: 'x', icono: I.menu, ayuda: 'más' };
    const base: Tarjeta = { inicio: [S.prioridad(1), null], titulo: medio, datos: datos('T457', 'faro'), meta: { texto: '3d' }, acciones, menu };
    const espera: Tarjeta = { inicio: [S.prioridad(2), S.atencion('espera')], prefijo: [{ texto: 'pregunta', tono: 'atencion' }] };
    const filas: [string, string, string][] = [
        ['quieta', 'la cabecera (sus círculos, el título entero, sus acciones escondidas) y el pie, con sus datos y la meta', tarjeta(base)],
        ['te espera', 'un aro en la ranura del estado, y lo que le pasó en una palabra antes del título',
            tarjeta({ ...base, ...espera })],
        ['con cuerpo', 'lo que se lee además del título, tenue y donde empieza el título', tarjeta({ ...base, ...espera,
            cuerpo: 'Propone la segunda: cuesta menos en un año y soporte ya la conoce. Falta saber qué pasa con los cursos hechos en la otra.' })],
        ['en curso', 'algo pasa ahora: lleno, como un hilo trabajando', tarjeta({ ...base, inicio: [S.prioridad(1), S.atencion('trabajando')], titulo: corto })],
        ['elegida', 'el fondo de la selección, como el ítem donde estás, y sus acciones a la vista', tarjeta({ ...base, activa: true })],
        ['al pasar el mouse', 'sus acciones aparecen arriba a la derecha, en su columna: el título no queda tapado; el ⋯ al último', tarjeta({ ...base, clases: ['hover'] })],
        ['con alertas', 'lo que no cuadra, en el color de su alerta: aquí, la meta vencida en rojo y un dato que falta. Ni rayas ni bordes de color',
            tarjeta({ ...base, inicio: [S.urgente(), null], datos: datos('T454', 'faro', { texto: 'sin tamaño', tono: 'atencion' }), meta: { texto: '-14d', tono: 'peligro' } })],
        ['señalada', 'un aro con un punto, en el aviso', tarjeta({ ...base, aviso: S.estrella('con estrella') })],
        ['larga', 'el título se corta con «…» a las tres líneas; entero al pasar el mouse', tarjeta({ ...base, titulo: largo, ayuda: largo })],
        ['holgada', 'de a pocas, para leerlas enteras: más aire y el título sin tope', tarjeta({ ...base, titulo: largo, holgada: true })],
        ['arrastrándose', 'tenue mientras va a donde se suelta', tarjeta({ ...base, titulo: corto, clases: ['arrastrando'] })],
        ['una lista', 'varias, una debajo de otra, apartadas con aire; la del medio, elegida', listaTarjetas([
            tarjeta({ ...base, titulo: corto, datos: datos('T405', 'faro'), meta: { texto: '-4d', tono: 'peligro' } }),
            tarjeta({ ...base, activa: true, ...espera }),
            tarjeta({ ...base, inicio: [S.prioridad(3), null], titulo: 'Pagar la factura vencida antes de que corten el servicio', datos: datos('T503', 'casa', { texto: 'sin tamaño', tono: 'atencion' }), meta: { texto: 'hoy', tono: 'atencion' } }),
        ])],
        ...escenasDecision(),
    ];
    const ancho = op.ancho === 'telefono' ? ANCHOS.telefono : 480;
    const h = ['<section>',
        '<p class="dim">El ejemplo es una tarea.</p>'
        + '<p class="dim">La de decisión lleva marco, porque termina en filas y sin un borde se leerían como el comienzo de la siguiente. Nada adentro lleva otro.</p>',
        `<div class="cat-grilla" style="grid-template-columns: minmax(18ch, 24ch) repeat(${columnasElegidas().length}, ${ancho}px)">${titulos()}`];
    for (const [nombre, nota, html] of filas) {
        h.push(`<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`);
        for (const c of columnasElegidas()) h.push(celda(c, html));
    }
    h.push('</div></section>');
    return h.join('');
}

/** La tarjeta de decisión (tarjeta.ts, con `filas`), de mentira: lo que espera en Táctica, con dos, tres y cinco opciones
 *  largas, aprobar (lo que destruye, en peligro), «leer más» abierto, mandándose y lo que no salió. */
function escenasDecision(): [string, string, string][] {
    const fila = (texto: string, mas: Partial<FilaTarjeta> = {}): FilaTarjeta => ({ id: texto, texto, verbo: 'responder', accion: 'x', valor: texto, ...mas });
    const enlace = (texto: string) => `<a class="tac-enlace" title="abrirla donde vive">${esc(texto)}</a>`;
    /** la de otra respuesta, escrita ahí (tarjeta.ts, `campo`): su placeholder (lo único que dice) y lo que se le escribió */
    const campo = (placeholder: string, escrito: string): FilaTarjeta => ({
        id: 'escrita', texto: placeholder, verbo: 'responder', icono: I.escribir, accion: 'x', valor: '', ayuda: 'responder (⏎; ⇧⏎, una línea nueva)',
        campo: { llave: `muestra:${placeholder}:${escrito.length}`, escrito, abrir: { accion: 'x', valor: '', ayuda: 'abrirla en «Contestar», con todo a la vista (y lo escrito)' } } });
    const otra = () => campo('otra respuesta', '');
    const considerar = (escrito = '') => campo('considera esto…', escrito);
    const d: Tarjeta = {
        clases: ['tac-tarjeta'], holgada: true, inicio: [{ circulo: { tam: 'chico', lleno: 1 }, ayuda: 'peso alto: el pedido del año' }, null],
        titulo: '¿Aceptamos el 12% de descuento o contraofertamos un 8%?',
        cuerpo: 'El colegio pide 300 ejemplares de los ocho títulos del plan lector y un 12% de descuento; con el 12% el margen queda en 9%.',
        datos: [{ texto: 'peso alto: el pedido del año' }, { html: enlace('T70') }, { texto: 'hace 19 h' }],
        meta: { texto: 'el colegio espera hoy', tono: 'espera' },
        acciones: [{ accion: 'x', icono: I.ver, ayuda: 'abrirla donde vive' }],
        leer: { abierto: false, accion: 'x', valor: '' },
        filas: [fila('aceptar el 12%'), fila('contraofertar un 8%', { recomendada: true }), otra()],
    };
    const tres = [
        fila('Aceptar el 12% y entregar los 300 en dos partes, la mitad antes del 15 de diciembre y el resto en marzo', { nota: 'corre «pedido confirmar»: le avisa al colegio y reserva el stock' }),
        fila('Contraofertar un 8% con despacho gratis a las dos sedes, que les cuesta más que el descuento', { recomendada: true }),
        fila('Consultarlo con la contadora antes de contestar, aunque el colegio espera la respuesta hoy', { nota: 'se queda esperando: el colegio no sabe nada hasta mañana' }),
    ];
    const cinco = [...tres,
        fila('Ofrecer el 10% solo si pagan por adelantado la primera mitad del pedido'),
        fila('No hacer descuento y ofrecer a cambio dos talleres de lectura en el colegio durante el año')];
    const ficha = fichaHtml({ estado: 'lista', historia: [],
        trata: { texto: 'El colegio pide 300 ejemplares de los ocho títulos del plan lector para marzo, con un 12% de descuento sobre el precio de lista. Es el pedido más grande del año y el primero de este colegio.', escrito: true, partes: [] },
        juego: [{ icono: I.fecha, texto: 'el colegio espera la respuesta hoy', tono: 'atencion' }, { icono: I.documento, texto: 'margen con el 12%: 9%; con el 8%: 13%' }],
        relacion: [{ icono: I.documento, texto: 'la cotización', enlace: { texto: 'cotizacion.md', direccion: 'archivo:casa/colegio/cotizacion.md' } }] }, {}, 'data-accion="x"');
    const leer = '<div class="contestar-resumen clase-tarea"><span class="contestar-marca-clase">decide</span>'
        + '<p>Revisé el correo del colegio y la lista de precios: con el 12% el margen queda en 9%, con el 8% en 13%. Falta: ¿aceptamos el 12% o contraofertamos un 8%?</p></div>'
        + `${ficha}<p class="tac-leer-donde">tarea:T70 · colegio · hace 19 h</p>`;
    const aprobar: Tarjeta = { ...d, inicio: [{ circulo: { tam: 'chico', lleno: .5 }, ayuda: 'peso medio' }, null], titulo: 'El texto de la vitrina de diciembre',
        cuerpo: 'Lo dejé listo para imprimir: cuatro líneas y la lista de los diez libros.',
        datos: [{ html: `<a class="tac-enlace"><span class="i">${I.documento}</span> vitrina.md</a>` }, { html: enlace('T41') }, { texto: 'hace 2 d' }], meta: { texto: 'vence el jue', tono: 'atencion' },
        filas: [fila('Enviar', { verbo: 'enviar', nota: 'lo apruebas: el agente lo manda como está' }), fila('Ahora no', { verbo: 'posponer', icono: I.aplazar, nota: 'sale de táctica hasta mañana; la tarea y la propuesta quedan como están' }),
            considerar()] };
    return [
        ['de decisión', 'lo que espera en Táctica: con un marco (sus acciones, en una banda abajo, una fila por acción, de borde a borde), el contexto, lo que está en juego, «leer más» y, al final, otra respuesta', tarjeta(d)],
        ['de decisión, tres largas', 'cada fila dice la opción entera, con lo que hará debajo; la recomendada, con su estrella', tarjeta({ ...d, filas: [...tres, otra()] })],
        ['de decisión, cinco largas', 'todas a la vista: la banda crece, nada se pliega', tarjeta({ ...d, filas: [...cinco, otra()] })],
        ['de decisión: aprobar', 'lo que dejó hecho, para abrirlo; «ahora no», en el color de siempre: no contesta, la saca de táctica hasta mañana', tarjeta(aprobar)],
        ['de decisión, leer más', 'abierto: la propuesta entera y la ficha de «Contestar» (de qué se trata, qué está en juego, qué hay relacionado), sin abrir nada', tarjeta({ ...d, leer: { abierto: true, html: leer, accion: 'x', valor: '' } })],
        ['de decisión, mandándose', 'la fila apretada gira; las demás esperan', tarjeta({ ...d, clases: ['tac-tarjeta'], filas: d.filas!.map((f, i) => ({ ...f, enCurso: i === 1, apagada: true })) })],
        ['de decisión, no salió', 'lo dice sobre la banda, y se puede volver a apretar', tarjeta({ ...d, avisoFilas: { tono: 'falla', texto: 'No se hizo: el servidor no contestó' } })],
        ['de decisión: otra respuesta, escrita', 'la última fila es un campo, ahí mismo (sin escribir, una línea con lo que se espera): crece con lo escrito '
            + '(hasta seis líneas, después corre por dentro), sin nota debajo (el placeholder dice para qué es), y enviar va en el acento. ⏎ la manda '
            + '(tal cual: el agente lo lee como una indicación), ⇧⏎ es una línea nueva; el ícono de antes la abre en «Contestar», con lo escrito',
            tarjeta({ ...aprobar, filas: [...aprobar.filas!.slice(0, 2),
                considerar('Que la tercera línea diga «hasta el 24 de diciembre» en vez de «todo diciembre».\nY saca el título que está repetido en la lista.')] })],
        ['de decisión: otra respuesta, mandándose', 'gira, el campo queda quieto con lo escrito, y las demás esperan',
            tarjeta({ ...d, filas: [...d.filas!.slice(0, 2).map(f => ({ ...f, apagada: true })), { ...campo('otra respuesta', 'Ninguna: que lo decida la contadora el lunes.'), enCurso: true, apagada: true }] })],
    ];
}

// ── las casillas de la elegida en «tareas» ──

/** Las casillas de la tarea elegida, como las arma lista-tareas.ts: en grupos, por lo que hacen. */
function casillasDeMentira(o: { concentracion?: boolean; vencida?: boolean; sinTamano?: boolean }): Casilla[][] {
    const fecha: Casilla = { valor: 'fecha', nombre: 'cuándo vence', icono: I.fecha, color: 'amarillo', ayuda: 'cambiarle el plazo: hoy, mañana, el lunes…',
        rapidas: o.vencida ? [{ valor: 'hoy', texto: 'hoy', nombre: 'va hoy', ayuda: 'la haces hoy: su plazo pasa a hoy' }] : [] };
    const posponer: Casilla = { valor: 'posponer', nombre: 'posponer', icono: I.aplazar, color: 'amarillo', ayuda: 'que no se muestre hasta otro día; cuándo vence no cambia',
        rapidas: [
            { valor: 'aplazar:+1', texto: '+1 · sáb 14', nombre: 'un día más', ayuda: '2026-11-14' },
            { valor: 'aplazar:vie', texto: 'vie 20', nombre: 'el viernes', ayuda: '2026-11-20' },
            { valor: 'aplazar:lun', texto: 'lun 16', nombre: 'el lunes', ayuda: '2026-11-16' },
        ] };
    const instruccion: Casilla = { valor: 'instruccion', nombre: 'instrucción', icono: I.instruccion, color: 'violeta',
        ayuda: 'mandársela a su hilo, a uno nuevo, a otro o a un agente, con una skill o lo que le pidas',
        rapidas: [{ valor: 'trabajar', texto: 'trabajarla', nombre: 'trabajar en un hilo',
            ayuda: 'a su hilo, con «Veamos …» escrito: te lleva a él para trabajarla ahí' },
            ...(o.concentracion ? [{ valor: 'bloque', texto: 'bloquear tiempo', nombre: 'bloquear tiempo',
                ayuda: 'una instrucción hecha, a su hilo: /tarea con «busca un bloque de 2 a 3 horas en mi calendario y créalo»' }] : [])] };
    const rapida = { valor: 'rapida', texto: 'rápida', nombre: 'es rápida', ayuda: 'media hora o menos: va en gestión' };
    const larga = { valor: 'larga', texto: 'larga', nombre: 'es larga', ayuda: 'horas o días: va en concentración' };
    const tamano: Casilla = { valor: 'tamano', nombre: 'tamaño', icono: I.tamano, color: 'amarillo', padre: true,
        ayuda: 'cuánto toma: rápida, media hora o menos (gestión); larga, horas o días (concentración)',
        rapidas: o.sinTamano ? [rapida, larga] : o.concentracion ? [rapida] : [larga] };
    return [
        [{ valor: 'ver', nombre: 'ver el detalle', icono: I.documento, color: 'azul', ayuda: 'su ficha entera: el contexto, la historia y todas sus acciones' }],
        [{ valor: 'hecha', nombre: 'hecha', icono: I.hecha, color: 'verde', ayuda: 'ya está: se marca hecha' }],
        [posponer, fecha, tamano],
        [instruccion, { valor: 'asignar', nombre: 'de otra persona', icono: I.persona, color: 'amarillo', ayuda: 'asignarla: sale de tu foco' }],
        [...(o.concentracion ? [{ valor: 'paso', nombre: 'sacar el primer paso', icono: I.nuevo, color: 'verde', ayuda: 'una tarea rápida que la empieza: va a gestión; esta espera su bloque' }] : []),
            { valor: 'unir', nombre: 'es la misma que…', icono: I.unir, color: 'cian', ayuda: 'otra tarea dice lo mismo: esta se le une y se descarta' }],
        [{ valor: 'descartar', nombre: 'descartar', icono: I.descartar, color: 'rojo', ayuda: 'no se va a hacer: sale de la lista' }],
    ];
}

function seccionCasillas(): string {
    const t = (pri: number, titulo: string, codigo: string, proyecto: string, meta: Pieza, mas: Partial<Tarjeta> = {}): Tarjeta => ({
        inicio: [S.prioridad(pri), null], titulo, datos: [{ texto: codigo }, { texto: proyecto, tono: 'acento' }], meta,
        acciones: [{ accion: 'x', icono: I.sinEstrella, ayuda: 'ponerle estrella' }, { accion: 'x', icono: I.aplazar, ayuda: 'posponerla' },
            { accion: 'x', icono: I.instruccion, tono: 'agente', ayuda: 'instrucción' }, { accion: 'x', icono: I.hecha, ayuda: 'marcarla hecha' }],
        menu: { accion: 'x', icono: I.menu, ayuda: 'más' }, ...mas });
    const gestion = (o: { activa?: number; arrastrada?: number } = {}) => listaTarjetas([
        t(1, 'Contestarle a Ana cómo seguimos con las plataformas de cursos y coordinar la reunión', 'T454', 'faro', { texto: '-9d', tono: 'peligro' },
            { inicio: [S.prioridad(1), S.atencion('espera')], prefijo: [{ texto: 'pregunta', tono: 'atencion' }] }),
        t(2, 'Revisar con Ana el borrador del informe mensual antes de mandarlo', 'T405', 'faro', { texto: '-4d', tono: 'peligro' }),
        t(3, 'Pagar la factura vencida antes de que corten el servicio', 'T503', 'casa', { texto: 'hoy', tono: 'atencion' },
            { datos: [{ texto: 'T503' }, { texto: 'casa', tono: 'acento' }, { texto: 'sin tamaño', tono: 'atencion' }] }),
    ].map((x, i) => tarjeta({ ...x, activa: i === (o.activa ?? 0), clases: i === o.arrastrada ? ['arrastrando'] : [] })));
    const concentracion = () => listaTarjetas([
        tarjeta({ ...t(1, 'Escribir la propuesta de gobierno de datos con lo que salió del diagnóstico y lo que cuesta operarla', 'T433', 'faro',
            { texto: 'vie' }), activa: true, holgada: true }),
        tarjeta({ ...t(2, 'Preparar el taller de la próxima semana: el temario, los ejercicios y la invitación', 'T375', 'academia', { texto: '6d' }), holgada: true }),
    ]);
    const gira = `${circulo({ mov: 'gira' })} marcándola hecha…`;
    const base = { accion: 'tareas-soltar' };
    const filas: [string, string, string][] = [
        ['gestión, vencida', 'la elegida venció: «hoy» va junto a cuándo vence, y los aplazamientos junto a posponer; «larga», junto al tamaño',
            casillas({ ...base, grupos: casillasDeMentira({ vencida: true }) }) + gestion()],
        ['sin tamaño', 'el reloj del tamaño trae las dos: rápida y larga',
            casillas({ ...base, grupos: casillasDeMentira({ sinTamano: true }) }) + gestion({ activa: 2 })],
        ['mouse encima', 'el globo dice su nombre y qué hace (aquí, el fondo del hover sobre hecha)',
            casillas({ ...base, grupos: casillasDeMentira({ vencida: true }), hover: 'hecha' }) + gestion()],
        ['arrastrando', 'la del medio va hacia «hecha»: mientras dura, cada casilla dice su nombre; donde caería, marcada',
            casillas({ ...base, grupos: casillasDeMentira({ vencida: true }), arrastrando: true, encima: 'hecha' }) + gestion({ arrastrada: 1 })],
        ['concentración', 'bloquear tiempo es una instrucción hecha: va junto a la instrucción, en su violeta; y sacar el primer paso',
            casillas({ ...base, grupos: casillasDeMentira({ concentracion: true }) }) + concentracion()],
        ['haciendo', 'mientras una acción va a telar: lo dice, y no se aprietan',
            casillas({ ...base, grupos: casillasDeMentira({ vencida: true }), ocupadas: true, haciendo: gira }) + gestion()],
    ];
    const ancho = op.ancho === 'telefono' ? ANCHOS.telefono : 760;
    const h = ['<section>',
        '<p class="dim">Las de una tarea, en su orden: verla, darla por hecha, la fecha y el tamaño, pasarla a otro, partirla o unirla, descartarla. En el teléfono, la misma fila, abajo.</p>',
        `<div class="cat-grilla" style="grid-template-columns: minmax(18ch, 24ch) repeat(${columnasElegidas().length}, ${ancho}px)">${titulos()}`];
    for (const [nombre, nota, html] of filas) {
        h.push(`<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`);
        for (const c of columnasElegidas()) h.push(celda(c, `<div class="cat-foco">${html}</div>`));
    }
    h.push('</div></section>');
    return h.join('');
}

// ── submenú: una sección dentro de otra, con su cabecera plegable (decidido el 13-nov-2026) ──

/** HILOS con su submenú ARCHIVO, plegado o abierto, y APPS debajo para comparar con una cabecera grande. */
function listaSubmenu(abierto: boolean): string {
    const ordenes: OpcionOrden[] = [{ clave: 'urgencia', icono: I.urgencia, ayuda: 'urgencia' },
        { clave: 'nombre', icono: I.alfabetico, ayuda: 'nombre' }, { clave: 'reciente', icono: I.reloj, ayuda: 'reciente' }];
    const menu = (id: string): Accion => ({ accion: 'menu', id, icono: I.menu, ayuda: 'más' });
    const hilo = (titulo: string, inicio: (Pieza | null)[], meta: string, o: Partial<Parameters<typeof item>[0]> = {}) =>
        item({ inicio, titulo, meta: { texto: meta }, menu: menu(titulo), ...o });
    const archivados = () => hilo('puente', [S.prioridad(1, true), null, null], '2d', { apagada: true })
        + hilo('huerto', [S.prioridad(0, true), null, S.remoto('vive en servidor')], '5d', { apagada: true })
        + hilo('ensayo', [S.prioridad(2, true), null, null], '3sem', { apagada: true })
        + hilo('riego', [S.prioridad(0, true), null, null], '2m', { apagada: true });
    return secciones([seccion({ clave: '__hilos', titulo: 'hilos', cuenta: 4, ayuda: 'los hilos abiertos', abierta: true,
        nuevo: A.nuevo({ accion: 'nuevo' }, 'hilo nuevo'),
        herramientas: { grupo: 'hilos', placeholder: 'hilos', ayuda: 'buscar, también en el archivo', orden: { opciones: ordenes, activa: '' } },
        filas: () => hilo('faro', [S.prioridad(1), S.atencion('trabajando'), null], '3m')
            + hilo('molino', [S.prioridad(2), S.atencion('espera'), null], '1h', { activa: true })
            + hilo('bitácora', [null, S.atencion('termino'), null], '25m', { hondo: 1, prefijo: [{ icono: I.hijo }] })
            + hilo('cosecha', [S.prioridad(0), null, S.remoto('vive en servidor')], '1d')
            + submenu({ clave: '__archivo', titulo: 'archivo', cuenta: 4, ayuda: 'los hilos archivados', abierta: abierto, filas: archivados }) }),
    cabeceraDeSeccion({ clave: '__equipo', titulo: 'equipo', ayuda: 'las otras personas', abierta: false })]);
}

// ── el grupo entero: seccion() en cada estado ──

function seccionGrupo(): string {
    const c = columnasElegidas()[0];
    const nuevo = A.nuevo({ accion: 'nuevo' }, 'agente nuevo');
    const base = { clave: 'muestra', titulo: 'agentes', ayuda: 'los agentes', nuevo };
    const filas = () => item({ variante: 'agente', inicio: [null, S.atencion('trabajando'), null], titulo: 'Archivista', meta: { texto: '3m' } })
        + item({ variante: 'agente', apagada: true, inicio: [null, null, null], titulo: 'Cartero' });
    const vacia: Item = { apagada: true, inicio: [null], titulo: 'no tienes agentes residentes' };
    const conBanda = { grupo: 'muestra', placeholder: 'agentes', ayuda: 'buscar por nombre' };
    const muestras: [string, string, string][] = [
        ['abierta', 'la cabecera y sus filas', seccion({ ...base, cuenta: 2, abierta: true, filas })],
        ['plegada', 'solo la cabecera: las filas ni se arman', seccion({ ...base, cuenta: 2, abierta: false, filas })],
        ['con herramientas', 'la banda del buscador entre la cabecera y las filas', seccion({ ...base, cuenta: 2, abierta: true, herramientas: conBanda, filas })],
        ['vacía', 'sin filas, la fila que lo dice; sin cuenta', seccion({ ...base, abierta: true, filas: () => '', vacia })],
        ['dos seguidas', 'secciones(): el separador entre ellas; tras una plegada, nada de aire',
            secciones([seccion({ ...base, cuenta: 2, abierta: true, filas }), seccion({ ...base, titulo: 'equipo', nuevo: undefined, abierta: false, filas }),
                seccion({ ...base, titulo: 'pedidos', nuevo: undefined, abierta: true, filas: () => '', vacia: { ...vacia, titulo: 'nada esperando' } })])],
    ];
    const h = ['<section>',
        '<p class="dim">Aquí no se pliegan: cómo dejó la persona cada cabecera lo lleva <code>Plegado</code>, en la página.</p><div class="cat-anchos">'];
    for (const [nombre, nota, html] of muestras) {
        h.push(`<div><div class="cat-tema">${esc(nombre)} · ${esc(nota)}</div>`
            + `<div class="muestra barra-de-muestra" style="width:${ANCHOS.barra}px" data-tema="${c.tema.clave}" data-densidad="${c.densidad.clave}">${html}</div></div>`);
    }
    h.push('</div></section>');
    return h.join('');
}

function seccionHerramientas(): string {
    const c = columnasElegidas()[0];
    const ordenes: OpcionOrden[] = [{ clave: 'urgencia', icono: I.urgencia, ayuda: 'urgencia' }, { clave: 'nombre', icono: I.alfabetico, ayuda: 'nombre' }];
    const ayuda = 'buscar por nombre', placeholder = 'hilos';
    const muestras: [string, string, string][] = [
        ['con buscador y orden', 'lo de siempre bajo la cabecera de un grupo', herramientas({ grupo: 'muestra', placeholder, ayuda, orden: { opciones: ordenes, activa: 'nombre' } })],
        ['solo el buscador', 'sin orden: la banda es el campo', herramientas({ grupo: 'muestra', placeholder, ayuda })],
        ['nada calza', 'la fila que la vista muestra cuando el filtro no deja nada (aquí, sin ocultar)', herramientas({ grupo: 'muestra', placeholder, ayuda }).replace(' hidden>', '>')],
        ['el separador', 'el aire bajo un grupo y, de borde a borde, la línea de arriba de la cabecera que sigue, en el borde de su fondo',
            item({ inicio: [null], titulo: 'la última fila de un grupo' }) + separador() + item({ variante: 'cabecera', inicio: [{ icono: I.plegado }], titulo: 'equipo' })],
    ];
    const h = ['<section>',
        '<p class="dim">Lo que va entre la cabecera y las filas: la barra del buscador, la fila que sale cuando nada calza y el separador. Aquí no se escribe.</p><div class="cat-anchos">'];
    for (const [nombre, nota, html] of muestras) {
        h.push(`<div><div class="cat-tema">${esc(nombre)} · ${esc(nota)}</div>`
            + `<div class="muestra barra-de-muestra" style="width:${ANCHOS.barra}px" data-tema="${c.tema.clave}" data-densidad="${c.densidad.clave}">${html}</div></div>`);
    }
    h.push('</div></section>');
    return h.join('');
}

function seccionSubmenu(): string {
    const c = columnasElegidas()[0];
    // en tres anchos: la barra (plegado y abierto), la barra angosta y el teléfono (plegado y abierto), este con la
    // densidad del dedo
    const anchos: { que: string; px: number; abierto: boolean; densidad?: string; angosto?: boolean }[] = [
        { que: 'plegado', px: ANCHOS.barra, abierto: false }, { que: 'abierto', px: ANCHOS.barra, abierto: true },
        { que: 'barra angosta', px: 240, abierto: true },
        { que: 'teléfono, plegado', px: ANCHOS.telefono, abierto: false, densidad: 'amplia', angosto: true },
        { que: 'teléfono, abierto', px: ANCHOS.telefono, abierto: true, densidad: 'amplia', angosto: true },
    ];
    const h = ['<section class="submenu-pagina">',
        '<p class="dim">La flecha va en la última ranura, justo antes de los nombres, y el nombre en la columna de los nombres, en la tinta de las cabeceras.</p><ul class="dim">'
        + '<li><b>sus filas</b> van en la misma grilla que las de arriba (la prioridad, el estado, dónde vive y el nombre, en las mismas '
        + 'columnas): son hilos. Los archivados, tenues. No se sangran: la sangría con ↳ sigue queriendo decir «hijo de».</li>'
        + '<li><b>su cuenta</b>, tenue, después del título, como en las cabeceras grandes.</li>'
        + '<li><b>se pliega</b> con un clic en toda su fila; empieza plegado; al plegar HILOS se pliega con ella. Como toda cabecera, se '
        + 'recuerda como la dejó la persona, también al recargar.</li>'
        + '<li><b>sin herramientas propias</b>: el buscar y el orden de la sección valen para él (dos buscadores en la misma '
        + 'sección confundían). Con algo escrito, se ve abierto con solo lo que calza, y esa cuenta; al borrarlo, vuelve a como '
        + 'lo dejó la persona. La cuenta de HILOS es la de los abiertos.</li>'
        + '<li><b>un solo nivel</b>: un submenú no lleva submenús adentro.</li></ul>'
        + '<p class="dim">Se eligió entre tres maneras; las otras eran una cabecera como las '
        + `grandes, en gris y un paso adentro, y una fila con el ícono de lo que es y la flecha al final. Aquí, con el tema «${esc(c.tema.nombre)}» `
        + '(el primero elegido arriba).</p><div class="cat-anchos">'];
    for (const a of anchos) {
        h.push(`<div><div class="cat-tema">${esc(a.que)} · ${a.px}px</div>`
            + `<div class="muestra barra-de-muestra sub-muestra${a.angosto ? ' angosto' : ''}" style="width:${a.px}px" data-ancho="${esc(a.que)}"`
            + ` data-tema="${c.tema.clave}" data-densidad="${a.densidad ?? c.densidad.clave}">${listaSubmenu(a.abierto)}</div></div>`);
    }
    h.push('</div></section>');
    return h.join('');
}

/** Las escenas de la bandeja, cada una en su página entera. */
const enlacesBandeja = (): string => Object.entries(ESCENAS_BANDEJA).map(([k, e]) =>
    `<a href="#barra/ver/${k}" target="_blank">${esc(e.nombre)}</a>`).join(' · ') + ' · <a href="#barra/ver/esperan/todos" target="_blank">todos, sin plegar</a>';

function seccionBarra(): string {
    const grilla = (datos = '') => `<div class="cat-grilla" style="${columnas(false)}"${datos}>${titulos(false)}`
        + `${columnasElegidas().map(c => celda(c, '<div class="lista-de-muestra"></div>', 'barra-completa')).join('')}</div>`;
    return '<section>'
        + '<p class="dim">La de verdad, con hilos de mentira. De fábrica es una bandeja: a la vista, los que te esperan y, tenues, los que trabajan; los quietos, tras su contador. '
        + `El botón junto a buscar muestra todos. En la página entera: ${enlacesBandeja()}.</p>`
        + grilla()
        + '<h3>todos, sin plegar</h3><p class="dim">Agentes con y sin hilo, hijos, de otra máquina, viajando, cerrándose, archivados. Las cabeceras se pliegan; lo demás dice qué haría.</p>'
        + `${grilla(' data-todos="1"')}</section>`;
}

function seccionAvisos(): string {
    const h = ['<section>',
        '<p class="dim">Los avisos son de mentira (<code>componentes/muestras-avisos.ts</code>).</p>',
        `<div class="cat-grilla" style="${columnas()}">${titulos()}`];
    for (const f of AV.filasEstados()) {
        h.push(`<div class="cat-nombre" title="${esc(f.nota)}">${esc(f.nombre)}<span class="dim"> · ${esc(f.nota)}</span></div>`);
        for (const c of columnasElegidas()) h.push(celda(c, f.html, f.alto ? 'cat-franja-alta' : 'cat-franja'));
    }
    h.push('</div></section>');
    return h.join('');
}

function seccionPantalla(): string {
    // una pantalla de mentira: su barra (la de verdad, componentes/pantalla.ts) y un cuerpo con una sección y sus filas
    const cuerpo = '<div class="cat-pantalla-cuerpo">'
        + '<div class="fila">lo de la app, con el aire dentro de cada fila</div><div class="fila dim">una fila tenue</div>'
        + '<div class="cat-pantalla-sec"><b>otra sección</b> <span class="dim">3</span></div>'
        + '<div class="fila">su línea llega a los bordes</div></div>';
    const filas: [string, string, string][] = [
        ['una app', 'su nombre en su tinta a la izquierda; a la derecha sus vistas (la que se ve, en violeta) y sus acciones', barraPantalla({
            nombre: 'tareas', color: 'cian', ayuda: '56 tareas',
            vistas: [{ accion: 'x', icono: I.lista, nombre: 'pendientes', si: true }, { accion: 'x', icono: I.persona, nombre: 'esperando' }],
            acciones: [{ accion: 'x', icono: I.filtro, ayuda: 'un filtro', tono: 'amarillo' }, { accion: 'x', icono: I.config, ayuda: 'configurar' },
                { accion: 'x', icono: I.releer, ayuda: 'releer (r)' }] })],
        ['la de un módulo', 'una vista sin ícono propio va con su nombre; un atajo, con el ícono del agente', barraPantalla({
            nombre: 'proyectos', color: 'verde', ayuda: '86 proyectos',
            vistas: [{ accion: 'x', icono: I.tabla, nombre: 'proyectos' }, { accion: 'x', nombre: 'gantt', si: true }],
            acciones: [{ accion: 'x', icono: I.agente, ayuda: 'un atajo: lanza un agente', tono: 'violeta' }, { accion: 'x', icono: I.releer, ayuda: 'releer (r)' }] })],
        ['una ficha', '«‹» vuelve a de donde se vino; ← → pasan a otra (cuál de cuántas, en su globo)', barraPantalla({
            volver: { accion: 'x', icono: I.atras, ayuda: 'volver a leer (⎋)' }, nombre: 'leer', color: 'magenta',
            acciones: [{ accion: 'x', icono: I.anterior, ayuda: 'la anterior (←) · 1 de 10' }, { accion: 'x', icono: I.adelante, ayuda: 'la siguiente (→) · 1 de 10' }] })],
        ['un archivo', 'el visor: su nombre tal cual, tenue (la ruta, en su globo)', barraPantalla({
            nombre: 'README.md', literal: true, ayuda: 'casa/vitrina/README.md',
            acciones: [{ accion: 'x', icono: I.lectura, tono: 'violeta', ayuda: 'leer cómodo (l)' }, { accion: 'x', icono: I.cerrar, ayuda: 'cerrar (⎋)' }] })],
        ['un hilo', 'sin nombre (lo dice la cabecera de la página): sus vistas y su carpeta, que es una ruta', barraPantalla({
            vistas: [{ accion: 'x', icono: I.terminal, nombre: 'terminal', si: true }, { accion: 'x', icono: I.lectura, nombre: 'lectura' },
                { accion: 'x', icono: I.conversacion, nombre: 'conversación' }],
            acciones: [{ accion: 'x', icono: I.carpeta, texto: 'proyectos/faro', tono: 'azul', ayuda: 'la carpeta del hilo' }] })],
        // en curso (componentes/operando.ts): telar opera la terminal del hilo; datos de juguete
        ['un hilo, en curso', 'telar opera su terminal (un /relevo): a la izquierda lo que hace, la animación en lo que queda, y nada más',
            barraPantalla({ enCurso: enCursoDe({ operacion: 'relevo', origen: 'persona', paso: 'limpiar', espera: '',
                desde: '2026-12-12T10:02:11', paso_desde: '2026-12-12T10:03:40' }, { semilla: 7 }) })],
        ['en curso, esperando la caja', 'el paso está listo y la persona tiene algo escrito: telar espera a que la vacíe',
            barraPantalla({ enCurso: enCursoDe({ operacion: 'relevo', origen: 'persona', paso: 'retomar', espera: 'caja',
                desde: '2026-12-12T10:02:11', paso_desde: '2026-12-12T10:04:02' }, { semilla: 31 }) })],
        ['una rotación, en curso', 'la conversación de un residente rota con relevo: las mismas palabras, con «rotación»',
            barraPantalla({ enCurso: enCursoDe({ operacion: 'rotacion', origen: 'tope', paso: 'escribiendo', espera: '',
                desde: '2026-12-12T09:40:00', paso_desde: '2026-12-12T09:40:00' }, { semilla: 113 }) })],
    ];
    const h = ['<section>',
        '<p class="dim">La barra cambia con lo que sostiene; el cuerpo es siempre el mismo. En curso, telar opera la terminal y la barra dice solo eso.</p>',
        `<div class="cat-grilla" style="${columnas()}">${titulos()}`];
    for (const [nombre, nota, barra] of filas) {
        h.push(`<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`);
        for (const c of columnasElegidas()) h.push(celda(c, `<div class="cat-pantalla">${barra}${cuerpo}</div>`));
    }
    h.push('</div></section>');
    return h.join('');
}

const TOKENS: [string, string[]][] = [
    ['primitivos', ['bg', 'bg-barra', 'fg', 'dim', 'azul', 'amarillo', 'verde', 'rojo', 'magenta', 'cian', 'violeta', 'negro', 'blanco', 'blanco-claro', 'cursor']],
    ['semánticos', ['superficie', 'texto', 'texto-tenue', 'texto-apagado', 'acento', 'titulo', 'exito', 'atencion', 'peligro', 'remoto', 'agente',
        'estado-trabajando', 'estado-espera', 'estado-termino', 'prioridad-alta', 'prioridad-media', 'prioridad-baja', 'linea', 'hover', 'sel', 'seleccion']],
    ['ítem', ['item-fondo', 'item-fondo-hover', 'item-fondo-activa', 'item-enlace', 'item-agente', 'item-meta', 'item-accion', 'item-cabecera', 'item-submenu', 'item-destino']],
    ['pantalla', ['pantalla-barra-fondo', 'pantalla-nombre', 'pantalla-boton', 'pantalla-boton-hover', 'pantalla-vista-si', 'pantalla-literal', 'pantalla-curso']],
];

const MEDIDAS: [string, string[]][] = [
    ['a lo alto: partes de una línea', ['e-1', 'e-2', 'e-3']],
    ['a lo ancho: letras', ['h-1', 'h-2']],
    ['la fila: lo que cambia la densidad', ['item-alto', 'item-pad-x', 'item-ranura', 'item-texto-sangria', 'item-hondo', 'item-hueco', 'item-accion-pad']],
    ['la pantalla', ['pantalla-margen', 'pantalla-barra-alto', 'entre-iconos']],
];

/** Una tabla de tokens, con el valor que resuelve cada columna; los de color, con su muestra. */
function tablaTokens(grupos: [string, string[]][], color: boolean): string {
    const h = [`<section><div class="cat-grilla" style="${columnas()}">${titulos()}`];
    for (const [grupo, nombres] of grupos) {
        h.push(`<div class="cat-grupo">${esc(grupo)}</div>`);
        for (const n of nombres) {
            h.push(`<div class="cat-nombre"><code>--${n}</code></div>`);
            const muestra = color ? `<span class="color" style="background: var(--${n})"></span>` : '';
            for (const c of columnasElegidas()) h.push(celda(c, `${muestra}<span class="valor" data-token="${n}"></span>`, 'token'));
        }
    }
    h.push('</div></section>');
    return h.join('');
}

/** Filas de muestra: su nombre, su nota y lo mismo en cada columna. */
function filasDeMuestra(filas: [string, string, string][]): string {
    return `<section class="cat-filas"><div class="cat-grilla" style="${columnas()}">${titulos()}`
        + filas.map(([nombre, nota, html]) => `<div class="cat-nombre entero">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`
            + columnasElegidas().map(c => celda(c, html)).join('')).join('') + '</div></section>';
}

const seccionLetra = (): string => filasDeMuestra([
    ['cabecera', 'el nombre de una parte: la única negrita', item({ variante: 'cabecera', titulo: 'tareas' })],
    ['texto', 'todo lo demás', item({ titulo: 'Revisar el plano' })],
    ['tenue', 'lo que acompaña', item({ titulo: 'Revisar el plano', meta: { texto: '12m' } })],
    ['cortado', 'lo que no cabe', item({ titulo: 'Revisar la propuesta del faro de la costa con el equipo' })],
    ['serifa', 'solo para leer con calma', '<p style="margin: 0; padding: 0 var(--item-pad-x); font-family: var(--serifa); font-size: var(--prosa-tam); line-height: var(--prosa-alto)">La costa se ve de noche por sus faros.</p>'],
]);

/** Las acciones de la página: las de una fila y las de una barra, que todavía son dos funciones. */
const seccionAccion = (): string => filasDeMuestra([
    ['en una fila', 'accion(), del ítem: el ícono en su celda', accion({ accion: 'x', icono: I.archivar, ayuda: 'archivar' }) + accion({ accion: 'x', icono: I.menu, ayuda: 'más' })],
    ['que quita', 'en rojo al pasar el mouse', accion({ accion: 'x', icono: I.descartar, peligro: true, ayuda: 'descartar' })],
    ['con palabra', 'mide lo que la palabra', accion({ accion: 'x', texto: 'home', ayuda: 'su casa' })],
    ['en una barra', 'accionDePantalla(): la tinta de lo que hace, al pasar el mouse', accionDePantalla({ accion: 'x', icono: I.releer, ayuda: 'releer (r)' }) + accionDePantalla({ accion: 'x', icono: I.config, ayuda: 'configurar', tono: 'amarillo' })],
    ['encendida', 'algo que quedó puesto', accionDePantalla({ accion: 'x', icono: I.filtro, ayuda: 'un filtro', tono: 'amarillo', si: true })],
].map(([a, b, c]) => [a, b, `<div class="lm-fila">${c}</div>`] as [string, string, string]));

// ── el contraste de cada tema: lo que mide `npm run prueba:temas`, con las mismas cuentas (componentes/temas.ts) ──

const FONDOS_CONTRASTE = ['bg', 'bg-barra', 'fila activa'];

function seccionContraste(): string {
    const h = ['<section><p class="dim">Cuánto se lee cada texto sobre el fondo de la página, el de las barras y la fila activa: el contraste de WCAG, de 1 a 21 (✓ desde 4,5). Debajo, las tintas con significado más parecidas entre sí, por su distancia en OKLab (bajo 2 no se distinguen), y cuánto de la luz es azul: los temas de la noche tienen que bajarla. Lo mide <code>npm run prueba:temas</code>, con las mismas cuentas.</p>',
        `<div class="cat-grilla" style="${columnas()}">${titulos()}`];
    const fila = (nombre: string, muestra: string, dato: string) => {
        h.push(`<div class="cat-nombre">${nombre}</div>`);
        for (const c of columnasElegidas()) h.push(celda(c, `${muestra}<span class="valor" data-contraste="${dato}"></span>`, 'token'));
    };
    h.push(`<div class="cat-grupo">texto sobre ${FONDOS_CONTRASTE.join(' · ')}</div>`);
    for (const t of TEXTOS) fila(`<code>--${t}</code>`, `<span class="color" style="background: var(--${t})"></span>`, `texto:${t}`);
    h.push('<div class="cat-grupo">las tintas más parecidas</div>');
    for (const i of [0, 1, 2]) fila(`${i + 1}.ª`, '', `par:${i}`);
    h.push('<div class="cat-grupo">luz azul</div>');
    fila('fondo · texto', '', 'azul');
    h.push('</div></section>');
    return h.join('');
}

/** Llena las celdas de «contraste» con lo que mide el tema de cada una (sus colores, como los resuelve). */
function llenarContraste(raiz: ParentNode): void {
    const claves = ['bg', 'bg-barra', ...TEXTOS];
    for (const v of raiz.querySelectorAll<HTMLElement>('[data-contraste]')) {
        const css = getComputedStyle(v);
        let m;
        try { m = medir(Object.fromEntries(claves.map(k => [k, css.getPropertyValue(`--${k}`).trim()]))); } catch (e) { v.textContent = String(e); continue; }
        const [que, cual] = v.dataset.contraste!.split(':');
        if (que === 'texto') {
            const razones = m.contrastes.filter(x => x.texto === cual).map(x => x.razon);
            const bien = Math.min(...razones) >= MINIMO;
            v.innerHTML = `<span class="i" style="color: var(--${bien ? 'exito' : 'peligro'})">${bien ? I.hecha : I.cerrar}</span> `
                + razones.map(r => r.toFixed(1).replace('.', ',')).join(' · ');
        } else if (que === 'par') {
            const p = m.pares[Number(cual)];
            v.innerHTML = p ? `<span style="color: var(--${p.a})">${p.a}</span> / <span style="color: var(--${p.b})">${p.b}</span> `
                + p.distancia.toFixed(1).replace('.', ',') : '';
        } else {
            const pc = (x: number) => `${Math.round(x * 100)}%`;
            v.textContent = `${pc(m.luzAzul.fondo)} · ${pc(m.luzAzul.texto)}`;
        }
    }
}

// ── táctica: el prototipo de la vista de partida (componentes/tactica.ts, docs/propuestas/orden-por-modos.md, paso 3) ──

/** La disposición que se recomienda a la persona (la primera que se ve en «estados»). */
const RECOMENDADA: Disposicion = 'lado';
/** Los anchos que se comparan: la columna de la derecha de un laptop de 1440 (la barra de hilos ocupa 22vw) y un
 *  teléfono. */
const ANCHO_LAPTOP = 1120, ANCHO_TELEFONO = 412;
/** Lo que se eligió en el catálogo: la disposición de «estados» y si Ahora está desplegada (en la franja, abierta), solo
 *  mientras dura la página. */
let dispEstados: Disposicion = RECOMENDADA;
let ahoraAbierta = false;
/** Lo desplegado en el catálogo (sus claves; las mismas en todas las muestras). */
const cuentasAbiertas = new Set<string>();
/** Lo de las tarjetas de los hilos detenidos en el catálogo, como en la página (vistas/dashboard/tactica.ts): los «leer más» abiertos y
 *  lo que se les sumó (la tarea de mentira), y la que se está contestando (de mentira) o no salió. */
const tarjetasCat = { leer: new Set<string>(), completas: new Map<string, Record<string, unknown>>(), envios: new Map<string, Envio>(),
    // lo escrito en el campo de otra respuesta (web/tarjeta-campo.ts), solo aquí: nunca en lo guardado de la página
    escrito: (d: string) => campoTarjeta.escrito(d) };

/** Táctica en un marco: su pantalla (la barra con el número y el cuerpo), con el primer tema elegido; en el teléfono, la
 *  densidad amplia (la que pone «auto» con el dedo), y en el laptop la compacta. */
function marcoTactica(t: Tactica, px: number, abierta = ahoraAbierta): string {
    const c = columnasElegidas()[0];
    const tel = px <= 700;
    return `<div class="muestra cat-tac-marco${tel ? ' angosto' : ''}" style="width: ${px}px" data-tema="${c.tema.clave}" data-densidad="${tel ? 'amplia' : 'compacta'}">`
        + `${barraPantalla(barraTactica(t))}${tactica({ ...t, abierta })}</div>`;
}

/** Una fila de muestras: el laptop y el teléfono, cada uno con su rótulo y su enlace a pantalla completa; con `abierta`,
 *  Ahora desplegada (o plegada) sin mirar lo que se eligió con un clic. */
function parDeMarcos(disp: Disposicion, estado: string, abierta = ahoraAbierta): string {
    const e = ESTADOS_TACTICA.find(x => x.clave === estado) ?? ESTADOS_TACTICA[0];
    const t = e.tactica(disp, [...cuentasAbiertas], tarjetasCat);
    const fig = (px: number, nombre: string) => `<figure class="cat-tac-fig"><figcaption class="dim">${esc(nombre)} · ${px}px · `
        + `<a href="#tactica/ver/${disp}/${e.clave}${abierta ? '/desplegada' : ''}" target="_blank" title="la página entera, con la cabecera${px > 700 ? ' y la barra de hilos' : ''}: abrirla en una ventana de ${px}px de ancho">pantalla completa</a></figcaption>`
        + `${marcoTactica(t, px, abierta)}</figure>`;
    return `<div class="cat-tac-par">${fig(ANCHO_LAPTOP, 'laptop')}${fig(ANCHO_TELEFONO, 'teléfono')}</div>`;
}

const parrafo = (html: string) => `<p class="dim">${html}</p>`;

function seccionTactica(): string {
    const h = ['<section class="cat-tactica">',
        parrafo('<b>Prototipo.</b> Táctica es la vista de partida: contesta «¿qué hago ahora?» (<code>componentes/tactica.ts</code>, '
            + '<code>media/css/tactica.css</code>; la propuesta, <code>docs/propuestas/orden-por-modos.md</code>, paso 3). Absorbe «ahora» y «te esperan» '
            + '(que ya se fueron) y el foco de tareas: <b>Ahora</b> (el bloque en curso: una reunión con su ficha, un bloque del plan con su paso, o lo libre y lo que '
            + 'cabe en ello; un clic la despliega: pestaña «Ahora desplegada»); <b>Decidir</b> (tecla 1: las recorre en «Contestar»), lo que solo ella puede '
            + 'elegir: '
            + `las ${TOPE_DECIDIR} primeras, <b>una línea</b> cada una (por qué es suya en una palabra, lo que hay que decidir y la tarea que detiene), y «+N más en `
            + 'decisiones», que abre su pestaña. Un clic la abre en «Contestar», con su contexto: desde la línea no se contesta, solo se puede decir que «ya no '
            + 'aplica». Un hilo detenido en su turno va arriba, en su <b>tarjeta</b>, y sí se contesta ahí. Debajo, lo contestado y lo que hizo el agente con eso. Al lado, <b>Hacer</b>: primero las tareas que '
            + `son suyas por un impedimento (un pago, una firma, un acceso…), con él a la vista; después lo de hoy (hasta ${TOPE_HACER}: la reunión si hay algo `
            + 'que preparar, el bloque del plan y las tareas, con su tamaño). Al pie, todo lo demás. En toda la '
            + 'página, cada cabecera cuenta lo que lista. El orden lo da la urgencia (pestaña «la urgencia»); el color, solo una fecha dura y '
            + 'una persona que espera hoy.'),
        parrafo('Con un día inventado, a las 11:45, en una reunión. Una fila de la tarjeta de un hilo contesta de mentira (pregunta lo que preguntaría, '
            + 'gira y dice qué haría); una línea de Decidir o de Hacer abre la ventana de «Contestar» de verdad, sin contestar nada; '
            + '«leer más» trae la tarea de mentira; lo demás solo dice qué haría. «pantalla completa» abre la página entera (con la cabecera y su '
            + 'línea del día): para verla como se vería, en una ventana de ese ancho.')];
    for (const d of DISPOSICIONES) {
        h.push(`<h3 class="cat-tac-h">${esc(d.nombre)}${d.clave === RECOMENDADA ? ' <span class="cat-tac-reco">· la que recomiendo</span>' : ''}</h3>`,
            parrafo(esc(d.que)), parDeMarcos(d.clave, 'reunion'));
    }
    h.push('</section>');
    return h.join('');
}

/** Ahora plegada y desplegada, en una reunión y en un bloque estratégico: lo que era la pestaña «ahora» (se fue el
 *  3-dic-2026), debajo de la ficha. */
function seccionTacticaAhora(): string {
    const h = ['<section class="cat-tactica">',
        parrafo('<b>Ahora desplegada.</b> Un clic en la cabecera de Ahora o en su ficha (o Tab hasta la cabecera y ⏎) despliega lo demás del '
            + 'bloque: lo que mostraba la pestaña «ahora», que se fue el 3-dic-2026. En el orden de «ahora»: lo que viene (en lo libre), '
            + 'prepararla y entrar, la ficha entera del plan (llevar, pedir, el riesgo), con quién y dónde, el foco del día (entero en un bloque '
            + 'estratégico), la última preparación y lo que la minuta anterior dejó para la próxima (cada una con «abrir»), las tareas que el '
            + 'plan pone en el bloque, y el proyecto: su Estado y sus pendientes (los primeros seis; el resto, en proyectos). Lo del proyecto se '
            + 'lee la primera vez que se despliega (mientras, «leyendo el proyecto…»). La página recuerda si quedó desplegada (en este navegador). '
            + 'Con el día inventado: la reunión de las 11:45 y el bloque estratégico de las 10:10.')];
    for (const [estado, nombre] of [['reunion', 'en una reunión'], ['bloque', 'en un bloque estratégico']] as const) {
        h.push(`<h3 class="cat-tac-h">${esc(nombre)} · plegada</h3>`, parDeMarcos(RECOMENDADA, estado, false),
            `<h3 class="cat-tac-h">${esc(nombre)} · desplegada</h3>`, parDeMarcos(RECOMENDADA, estado, true));
    }
    h.push('</section>');
    return h.join('');
}

function seccionTacticaEstados(): string {
    const chips = DISPOSICIONES.map(d => `<a class="chip${d.clave === dispEstados ? ' si' : ''}" data-tactica-disp="${d.clave}" title="${esc(d.que)}">${esc(d.nombre)}</a>`).join(' ');
    const h = ['<section class="cat-tactica">',
        parrafo('Táctica en cada momento del día inventado (la jornada de 8:30 a 18:00 de «el día en una línea»), con la disposición que se elija '
            + 'aquí arriba. La cabecera de la página dice la hora y lo que viene; Ahora dice lo que ella no: la ficha, el paso, lo que cabe.'),
        `<p class="cat-tac-chips"><span class="dim">disposición</span> ${chips}</p>`];
    for (const e of ESTADOS_TACTICA) {
        h.push(`<h3 class="cat-tac-h">${esc(e.nombre)}</h3>`, parrafo(esc(e.nota)), parDeMarcos(dispEstados, e.clave));
    }
    h.push('</section>');
    return h.join('');
}

/** La pestaña «decisiones» con el día inventado, armada como en la página (vistas/dashboard/decisiones.ts). */
function vistaDecisiones(estado: string, abiertas: readonly string[] = [...cuentasAbiertas]): VistaDecisiones {
    const d = (ESTADOS_TACTICA.find(x => x.clave === estado) ?? ESTADOS_TACTICA[0]).datos;
    return armarDecisiones({ reparto: repartir(d), abiertas, ahora: d.ahora, cerradas: d.cerradas, franjas: d.franjas });
}

function seccionDecisiones(): string {
    const c = columnasElegidas()[0];
    const marco = (v: VistaDecisiones, px: number, nombre: string) => `<figure class="cat-tac-fig"><figcaption class="dim">${esc(nombre)} · ${px}px</figcaption>`
        + `<div class="muestra cat-tac-marco${px <= 700 ? ' angosto' : ''}" style="width: ${px}px" data-tema="${c.tema.clave}" data-densidad="${px <= 700 ? 'amplia' : 'compacta'}">`
        + `${barraPantalla(barraDecisiones(v))}${decisiones(v)}</div></figure>`;
    const par = (v: VistaDecisiones) => `<div class="cat-tac-par">${marco(v, ANCHO_LAPTOP, 'laptop')}${marco(v, ANCHO_TELEFONO, 'teléfono')}</div>`;
    return '<section class="cat-tactica">'
        + parrafo('<b>Decisiones</b> (<code>componentes/decisiones.ts</code>) es todo lo que espera a la persona y es elegir, una línea cada una: su peso, por qué es suya en una '
            + 'palabra, lo que hay que decidir, la tarea que detiene, quién la plantea y cuándo vence. Una de antes dice que no tiene tarea o que llegó sin contexto; y si ella le '
            + 'escribió al hilo después de que la planteó, va el hecho, sin suponer que se resolvió. Arriba, lo que un módulo tiene para mirar, en una línea. Plegadas, las de '
            + 'los últimos siete días, con cómo terminó cada una.')
        + `<h3 class="cat-tac-h">las que esperan</h3>${par(vistaDecisiones('reunion'))}`
        + `<h3 class="cat-tac-h">con las cerradas a la vista</h3>${par(vistaDecisiones('reunion', [CERRADAS]))}`
        + `<h3 class="cat-tac-h">nada por decidir</h3>${par(vistaDecisiones('nada'))}</section>`;
}

function seccionTacticaUrgencia(): string {
    const si = (x: boolean | undefined) => (x ? '<span class="tono-espera">sí</span>' : '<span class="dim">—</span>');
    const o = (x: string | number | null | undefined) => (x === null || x === undefined || x === '' ? '<span class="dim">—</span>' : esc(String(x)));
    const filas = tablaUrgencia().map(f => {
        const s = f.senales;
        return `<div>${esc(f.espera.titulo)}</div><div class="dim">${esc(f.espera.clase)}</div><div>${si(s.espera)}</div><div>${o(s.peso)}</div>`
            + `<div>${o(s.persona)}</div><div>${o(s.dura)}</div><div>${o(s.dias)}</div><div>${si(s.plan)}</div>`
            + `<div class="dim">${esc(f.espera.desde.replace('T', ' ').slice(0, 16))}</div><div>${esc(f.porque)}</div>`;
    }).join('');
    return '<section class="cat-tactica">'
        + parrafo('<b>La urgencia</b> (<code>vistas/dashboard/urgencia.ts</code>) ordena con lo que declara el agente al proponer (en una tarea, al '
            + 'principio de su línea <code>[avance]</code>: <code>pide=aprobar · peso=alto (porqué) · …</code>; en una pregunta, '
            + '<code>peso: alto (porqué)</code> en su resumen; los nombres, en <code>CAMPOS</code>) y después con lo que ya sabía telar: '
            + '<b>0.</b> un hilo detenido en su turno · <b>1.</b> el peso (alto, medio, bajo; sin peso, como medio) · <b>2.</b> una persona espera · '
            + '<b>3.</b> la fecha dura más próxima · <b>4.</b> el orden de siempre: vence hoy (o venció hace 30 días o menos), el plan la puso hoy, '
            + 'vence esta semana, lo demás; y a igual cosa, lo que espera hace más. Sin nada declarado, queda el orden de siempre. Ni la prioridad de '
            + 'una tarea cuenta; la <code>urgencia</code> con que se plantea una decisión es su peso si no declara otro. Lo vencido hace más de 30 días es deuda y no entra (va al filtro «deuda» de tareas), '
            + 'salvo con estrella, si alguien espera, con peso alto o con fecha dura. <b>Las decisiones</b> van en su propio orden, más corto (<code>compararDecision</code>): la fecha dura más próxima, el peso y la que espera hace más; y entran todas, también las viejas.')
        + parrafo('Las esperas del día inventado a las 11:45, con lo que declaran sus agentes, en el orden que salen:')
        + '<div class="cat-tac-tabla"><b>qué</b><b>clase</b><b>un hilo espera</b><b>peso</b><b>persona</b><b>días a la dura</b><b>días al vence</b>'
        + `<b>el plan, hoy</b><b>desde</b><b>por qué</b>${filas}</div></section>`;
}

/** Un modo a pantalla completa (#<modo>/ver/…): su nombre en la cabecera, la hora del día inventado, su pantalla (la barra
 *  y el cuerpo) y su pestaña en DASHBOARD, la que se ve, con las que absorbe fuera de la lista. */
interface ModoEntero {
    nombre: string;
    /** la hora del día de muestra, en minutos: la dice la línea del día de la cabecera */
    ahora: number;
    /** la barra de su pantalla y su cuerpo, ya armados */
    pantalla: string;
    titulo: string;
    /** las pestañas de DASHBOARD en la barra de hilos de muestra, y la que se ve (la suya) */
    pestanas: PestanaDashboard[];
    activa: string;
    /** arriba de la barra, la franja de avisos (componentes/franja.ts), ya armada; y su punto, en «‹ hilos» del teléfono */
    franja?: string;
    punto?: string;
    /** la barra plegada (sin montar la de verdad: plegarla cambiaría el modo de la página de verdad) */
    plegada?: boolean;
    /** en el teléfono, la lista (la barra) en vez del detalle */
    lista?: boolean;
    /** los hilos de la barra, si no son los de siempre (muestras.ts); y si se ven todos, sin plegar */
    bandeja?: EscenaBandeja;
    todos?: boolean;
}

/** La página entera de un modo, a lo ancho de la ventana (para las capturas): la cabecera con su línea del día y, en un
 *  laptop, la barra de hilos (la de verdad, con hilos de mentira) a la izquierda de la pantalla del modo; en un teléfono,
 *  el detalle (o la lista). */
function paginaDeModo(m: ModoEntero, tel: boolean): string {
    const c = columnasElegidas()[0];
    const lista = tel && !!m.lista;
    const filas = m.plegada
        ? '<div class="lista-plegada"><div id="lista"><div class="plegada" data-accion="franja-desplegar" title="mostrar la barra de hilos"><span class="pliegue-barra">›</span><span class="vertical">hilos</span></div></div></div>'
        : '<div class="lista-de-muestra"></div>';
    const barra = `<div class="muestra barra-de-muestra cat-tac-barra" data-modo-entero="1">${m.franja ?? ''}${filas}</div>`;
    return `<div class="muestra cat-tac-pagina${tel ? ' angosto' : ''}${m.plegada && !tel ? ' con-plegada' : ''}" data-tema="${c.tema.clave}" data-densidad="${tel ? 'amplia' : 'compacta'}">`
        + cabeceraInterna(diaDeMuestra(m.ahora), lista ? '' : m.nombre, tel && !lista, tel && !lista ? m.punto : '')
        + `<div class="cat-tac-cuerpo">${!tel || lista ? barra : ''}`
        + `${lista ? '' : `<div class="cat-tac-columna">${m.pantalla}</div>`}</div></div>`;
}


/** Los modos que se ven a pantalla completa: cada uno arma lo suyo con lo que sigue a #<modo>/ver/ (`null`, si no le
 *  sirve). */
const MODOS_ENTEROS: Record<string, (resto: string[]) => ModoEntero | null> = {
    // #tactica/ver/<disposición>/<estado>[/desplegada]
    tactica: ([disp, estado, extra]) => {
        if (!DISPOSICIONES.some(d => d.clave === disp)) return null;
        const e = ESTADOS_TACTICA.find(x => x.clave === estado) ?? ESTADOS_TACTICA[0];
        const t = { ...e.tactica(disp as Disposicion, [...cuentasAbiertas], tarjetasCat), abierta: extra === 'desplegada' || ahoraAbierta };
        const hora = new Date(e.datos.ahora);
        return { nombre: 'táctica', ahora: hora.getHours() * 60 + hora.getMinutes(), pantalla: `${barraPantalla(barraTactica(t))}${tactica(t)}`,
            titulo: `táctica · ${disp} · ${e.clave}`, pestanas: BARRA.pestanas, activa: 'tactica' };
    },
};

// #avisos/ver/<escena>[/abierta|/plegada|/hilo]: la página entera con la franja de avisos de una escena, y Táctica (en una
// reunión) a la derecha. En el teléfono, la lista con la franja arriba; con «/hilo», un hilo a la vista y el punto en «‹ hilos»
MODOS_ENTEROS.avisos = ([clave, extra = '']) => {
    const f = AV.enLaPagina(clave, extra);
    const tac = MODOS_ENTEROS.tactica(['lado', 'reunion']);
    if (!f || !tac) return null;
    return { ...tac, titulo: `avisos · ${f.nombre}${extra ? ` · ${extra}` : ''}`, franja: f.franja, punto: f.punto,
        plegada: extra === 'plegada', lista: extra !== 'hilo' };
};

// #barra/ver/<escena>[/todos]: la página entera con la bandeja de hilos en una de sus escenas (muestras-bandeja.ts), o con la
// lista entera; en el teléfono, la lista
MODOS_ENTEROS.barra = ([clave, extra = '']) => {
    const e = ESCENAS_BANDEJA[clave], tac = MODOS_ENTEROS.tactica(['lado', 'reunion']);
    return e && tac ? { ...tac, titulo: `la barra de hilos · ${e.nombre}${extra ? ` · ${extra}` : ''}`, lista: true, bandeja: e, todos: extra === 'todos' } : null;
};

/** Una barra del catálogo: la bandeja o todos, y con quién se habla, sin tocar lo de la página de verdad. */
function barraDeMuestra(todos = false, e?: EscenaBandeja): BarraHilos {
    const b = new BarraHilos();
    let como = todos ? 'todos' : 'bandeja';
    b.comoSeVe = { es: () => como, poner: v => { como = v; } };
    b.interlocutores = () => e?.interlocutores ?? [];
    b.estado = memoria();
    if (e?.abiertas) void b.estado.update('telar.cabeceras', Object.fromEntries(e.abiertas.map(k => [k, true])));
    b.aqui = BARRA.aqui;
    b.mostrado = e ? e.mostrado ?? '' : BARRA.mostrado;
    b.otras = e?.otras ?? BARRA.otras;
    return b;
}

// #rutinas/ver/vista: «tareas › rutinas» con rutinas inventadas (catalogo-rutinas.ts) como la página entera, el jueves inventado a las
// 10:30: en un laptop con la barra de hilos, en un teléfono la pantalla sola
MODOS_ENTEROS.rutinas = () => ({ nombre: 'tareas', ahora: RU.AHORA_MIN, pantalla: `<div class="cat-rut-pantalla">${RU.pantalla()}</div>`,
    titulo: 'tareas · rutinas', pestanas: BARRA.pestanas, activa: 'tareas' });

/** «tareas › rutinas» en un marco (catalogo-rutinas.ts), como Táctica: el primer tema elegido; en el teléfono, la densidad
 *  amplia. */
function marcoRutinas(html: string, px: number): string {
    const c = columnasElegidas()[0];
    const tel = px <= 700;
    return `<div class="muestra cat-tac-marco cat-rut-pantalla${tel ? ' angosto' : ''}" style="width: ${px}px" data-tema="${c.tema.clave}" data-densidad="${tel ? 'amplia' : 'compacta'}">${html}</div>`;
}

// #equipo/ver/<persona|lista>/<ficha|apreciaciones>[/traidas]: el prototipo de la vista «equipo» (catalogo-equipo.ts), con
// su pestaña en DASHBOARD
const PESTANA_EQUIPO: PestanaDashboard = { clave: 'equipo', accion: 'pantalla', valor: 'equipo', nombre: 'equipo' };
MODOS_ENTEROS.equipo = resto => {
    const e = conEquipo(() => EQ.entera(resto, window.innerWidth <= 700));
    return e ? { nombre: 'equipo', ahora: 11 * 60 + 40, pantalla: e.pantalla, titulo: e.titulo, pestanas: [...BARRA.pestanas, PESTANA_EQUIPO], activa: 'equipo' } : null;
};

/** Lo que pide la dirección para la página entera de un modo: #<modo>/ver/…. */
function modoEntero(): ModoEntero | null {
    const m = /^#([a-z]+)\/ver\/(.*)$/.exec(decodeURIComponent(location.hash));
    return m ? MODOS_ENTEROS[m[1]]?.(m[2].split('/')) ?? null : null;
}

/** Lo que dice un clic en Táctica que no abre nada de verdad. */
const DICE_TACTICA: Record<string, (id: string) => string> = {
    'tactica-todo': id => (id === 'decidir' ? 'abriría la pestaña «decisiones», con todas' : `iría a Todo${id ? ` (${id})` : ''}: sin filtros ni topes, con un buscador`),
    'tactica-ver': id => `abriría ${id} donde vive`,
    'tactica-conversar': id => `abriría la instrucción con ${id} como contexto, para conversarla con quien preguntó`,
    'tactica-tarea': id => `abriría la ficha de ${id}`,
    'tactica-hecha': id => `marcaría ${id} hecha`,
    'tactica-evento': () => 'abriría la reunión en el calendario, con su preparación',
    'tactica-entrar': () => 'entraría a la llamada',
    'tactica-preparacion': () => 'abriría la preparación',
    'tactica-minuta': () => 'abriría la minuta anterior',
    'tactica-trabajar': () => 'llevaría el bloque a su hilo, con el paso escrito',
    'tactica-releer': () => 'volvería a leer',
    'decisiones-releer': () => 'volvería a leer',
    bloque: v => `abriría la pestaña de «${v}»`,
    'tactica-posponer': v => `pospondría ${(/"([A-Za-z]+\d+)"/.exec(v) ?? [])[1] ?? 'la tarea'}`,
    'tactica-fecha': v => `elegiría otra fecha para ${(/"([A-Za-z]+\d+)"/.exec(v) ?? [])[1] ?? 'la tarea'} (la lista de siempre)`,
    'tactica-ensayo': () => 'ensayo: no se hizo nada',
    'tactica-revisar': id => `le encargaría ${id} ahora al agente que escribe los avances, sin esperar la próxima pasada (en la tarea queda «prompt: revisar ya»)`,
    'tactica-via': via => `recorrería ${via === 'decidir' ? 'lo que tienes que decidir' : via} en «Contestar», una tras otra (también con su tecla)`,
};

/** Lo que llega elegido en «Contestar» desde una fila de una tarjeta de Táctica (una opción que no se contesta de un clic,
 *  otra respuesta), como en la página. */
function inicialDe(accion: string, valor: string): { id: string; inicial: { opcion?: string; otra?: boolean; texto?: string } } | null {
    if (accion === 'tactica-otra') return { id: valor, inicial: { otra: true, texto: campoTarjeta.escrito(valor) } };
    if (accion !== 'tactica-opcion') return null;
    const [id, opcion] = JSON.parse(valor) as string[];
    return { id, inicial: { opcion } };
}

/** Una fila de una tarjeta, de un clic: por el camino de la página (web/contestar.ts, `contestarDeUnClic`), de mentira
 *  (pregunta lo que pregunta, gira mientras «se manda» y dice qué haría). */
async function responderEnCatalogo(valor: string): Promise<void> {
    const [id, opcion] = JSON.parse(valor) as string[];
    const e = esperaDe(id);
    if (!e || tarjetasCat.envios.get(id)?.estado === 'enviando') return;
    const m = await import('../web/contestar');
    tarjetasCat.envios.delete(id);
    const r = await m.contestarDeUnClic(e, opcion, m.hacerDeEnsayo({ decir: avisar }), Date.now(),
        () => { tarjetasCat.envios.set(id, { estado: 'enviando', fila: opcion }); pintar(); });
    tarjetasCat.envios.delete(id);
    pintar();
    if (r) avisar(r.ok ? r.dice : r.error);
}

/** Lo escrito en el campo de una tarjeta, por el camino de la página (web/contestar.ts, `contestarConTexto`), de mentira:
 *  gira mientras «se manda», dice qué haría y lo escrito se olvida. Sin nada escrito, nada. */
async function escritoEnCatalogo(id: string): Promise<void> {
    const texto = campoTarjeta.escrito(id)?.trim();
    const e = esperaDe(id);
    if (!texto || !e || tarjetasCat.envios.get(id)?.estado === 'enviando') return;
    const m = await import('../web/contestar');
    const { CAMPO } = await import('../vistas/dashboard/tactica');
    tarjetasCat.envios.delete(id);
    const r = await m.contestarConTexto(e, texto, m.hacerDeEnsayo({ decir: avisar }), Date.now(),
        () => { tarjetasCat.envios.set(id, { estado: 'enviando', fila: CAMPO }); pintar(); });
    tarjetasCat.envios.delete(id);
    if (r?.ok) campoTarjeta.escribir(id, undefined);
    pintar();
    if (r) avisar(r.ok ? r.dice : r.error);
}

/** «ya no aplica» desde una línea, de mentira: pregunta por qué y dice qué haría. */
async function noAplicaEnCatalogo(id: string): Promise<void> {
    const e = esperaDe(id);
    if (!e) return;
    const m = await import('../web/contestar');
    const r = await m.yaNoAplica(e, m.hacerDeEnsayo({ decir: avisar }));
    if (r) avisar(r.ok ? r.dice : r.error);
}

/** «leer más» de una tarjeta en el catálogo: se pliega, o se abre y su tarea de mentira llega como de verdad (al rato). */
async function leerEnCatalogo(id: string): Promise<void> {
    if (tarjetasCat.leer.delete(id)) { pintar(); return; }
    tarjetasCat.leer.add(id);
    pintar();
    const e = esperaDe(id);
    if (!e || e.tipo !== 'tarea' || tarjetasCat.completas.has(id)) return;
    tarjetasCat.completas.set(id, {});
    const { hacerDeEnsayo } = await import('../web/contestar');
    const sumar = (mas: Record<string, unknown> | undefined) => { if (mas) { tarjetasCat.completas.set(id, { ...tarjetasCat.completas.get(id), ...mas }); pintar(); } };
    await hacerDeEnsayo().completar?.(e, sumar).then(sumar);
}

/** Un clic en Táctica: una fila de una tarjeta contesta de mentira (o abre «Contestar» de verdad, en ensayo: no contesta
 *  nada); «leer más» se abre con la tarea de mentira; la franja se abre y se cierra, y una cuenta se despliega; lo demás
 *  dice qué haría. */
function atenderTactica(el: HTMLElement): void {
    const accion = el.dataset.accion ?? '', id = el.dataset.id ?? el.dataset.valor ?? '';
    if (accion === 'tactica-franja' || accion === 'tactica-ahora') { ahoraAbierta = id === 'abrir'; pintar(); return; }
    if (accion === 'tactica-cuenta') { if (cuentasAbiertas.has(id)) cuentasAbiertas.delete(id); else cuentasAbiertas.add(id); pintar(); return; }
    if (accion === 'tactica-responder') { void responderEnCatalogo(id); return; }
    if (accion === 'tactica-escrito') { void escritoEnCatalogo(id); return; }
    if (accion === 'tactica-leer') { void leerEnCatalogo(id); return; }
    if (accion === 'tactica-no-aplica') { void noAplicaEnCatalogo(id); return; }
    const desdeFila = inicialDe(accion, id);
    if (accion === 'tactica-contestar' || desdeFila) {
        const dir = desdeFila?.id ?? id;
        if (dir.startsWith('via:')) { avisar(DICE_TACTICA['tactica-via'](dir.slice(4))); return; }
        const e = esperaDe(dir);
        if (!e) { avisar(`abriría «Contestar» con ${dir}`); return; }
        void import('../web/contestar').then(m => m.abrirContestar(e, m.hacerDeEnsayo({ decir: avisar }), Date.now(), desdeFila?.inicial ?? {}))
            .then(dice => { if (dice) avisar(dice); });
        return;
    }
    avisar(DICE_TACTICA[accion]?.(id) ?? `haría «${accion}»${id ? ` con ${id}` : ''}`);
}

// ── las páginas: qué hay en cada una, además de lo que dice su ficha (componentes/sistema/) ──

/** Una pestaña de una página; sin `dibujar`, está por hacer (`falta` dice qué mostrará). */
interface Pestana { clave: string; nombre: string; dibujar?: () => string; falta?: string }
const pes = (clave: string, nombre: string, dibujar: () => string): Pestana => ({ clave, nombre, dibujar });
const estados = (dibujar: () => string): Pestana => pes('estados', 'estados', dibujar);

/** Lo que muestra cada página: sus estados y lo demás. La lámina va sola, primero; una página sin nada aquí tiene solo eso. */
const DIBUJOS: Record<string, Pestana[]> = {
    forma: [pes('signos', 'los signos', seccionForma)],
    redondo: [pes('valores', 'los valores', seccionRedondo)],
    recto: [pes('valores', 'los valores', seccionRecto)],
    color: [pes('valores', 'las tintas', () => tablaTokens(TOKENS, true)), pes('contraste', 'contraste', seccionContraste)],
    letra: [estados(seccionLetra)],
    medida: [pes('valores', 'los valores', () => tablaTokens(MEDIDAS, false))],
    movimiento: [
        pes('coleccion', 'la colección', () => CA.seccionColeccion(columnasElegidas()[0], celda)),
        pes('capas', 'las capas', () => CA.seccionCapas(columnasElegidas()[0], celda)),
        pes('barra', 'en la barra', () => CA.seccionBarra(columnasElegidas(), celda, nombreColumna)),
        pes('temas', 'en cada tema', () => CA.seccionTemas(columnasElegidas(), celda, nombreColumna)),
        pes('motor', 'el motor', CA.seccionMotor)],
    icono: [pes('letra', 'la letra', CI.seccionLetra), pes('repetidos', 'repetidos', CI.seccionRepetidos)],
    circulo: [estados(seccionCirculo)],
    senal: [pes('derivadas', 'las señales', seccionDerivadas)],
    accion: [estados(seccionAccion)],
    nuevo: [estados(seccionNuevo)],
    botones: [pes('forma', 'en su pie', seccionBotones), estados(seccionBotonesEstados), pes('foco', 'el foco y ⏎', seccionBotonesFoco), pes('hoy', 'las que destruyen', seccionBotonesHoy)],
    campo: [pes('formas', 'las formas de hoy', seccionCampo), pes('donde', 'dónde está', CF.seccionDonde)],
    'si-no': [estados(seccionSiNo)],
    tecla: [estados(seccionTecla)],
    direccion: [estados(seccionDireccion)],
    'elegir-una': [estados(seccionElegirUna)],
    item: [estados(seccionItem)],
    tarjeta: [estados(seccionTarjeta)],
    decision: [estados(() => CDE.seccionEstados(columnasElegidas(), celda, titulos(), anchas())), pes('queda', 'cuánto le queda', CDE.seccionQueda), pes('donde', 'dónde está', CDE.seccionDonde)],
    partes: [estados(seccionPartes)],
    jornada: [estados(seccionJornada)],
    buscador: [estados(seccionBuscador), pes('donde', 'dónde está', seccionDondeBuscador)],
    'elegir-icono': [estados(seccionElegirIcono)],
    orden: [estados(seccionOrden)],
    filtros: [estados(seccionFiltros), pes('tareas', 'en «tareas»', seccionFiltrosEnTareas)],
    pestanas: [estados(() => CP.seccionEstados(columnasElegidas(), celda, titulos(), anchas())), pes('donde', 'dónde está', CP.seccionDonde)],
    encabezado: [estados(seccionEncabezado)],
    tabla: [estados(seccionTabla)],
    casillas: [estados(seccionCasillas)],
    mensaje: [estados(() => CMS.seccionEstados(columnasElegidas(), celda, titulos(), anchas())),
        pes('lista', 'la lista', () => CMS.seccionLista(columnasElegidas(), celda, titulos(), anchas())), pes('donde', 'dónde va', CMS.seccionDonde)],
    'ir-hilo': [estados(seccionIrHilo)],
    prioridad: [estados(seccionPrioridad)],
    'campo-editable': [estados(() => CE.seccionEstados(columnasElegidas(), celda, titulos(), anchas(), op.ancho === 'telefono')),
        pes('editores', 'editores', () => CE.seccionEditores(columnasElegidas(), celda, titulos(), anchas())),
        pes('probar', 'probar', () => CE.seccionProbar(html => celda(columnasElegidas()[0], html), op.ancho === 'telefono', avisar)),
        pes('teclado', 'teclado', CE.seccionTeclado), pes('declaracion', 'la declaración', CE.seccionDeclaracion), pes('donde', 'dónde está', CE.seccionDonde)],
    'modo-mundo': [pes('mundo', 'el mundo', () => conModos(MM.seccionMundo))],
    seccion: [pes('grupo', 'el grupo', seccionGrupo), pes('submenu', 'submenú', seccionSubmenu), pes('herramientas', 'herramientas', seccionHerramientas)],
    avisos: [estados(seccionAvisos), pes('pagina', 'en la página', AV.seccionPagina), pes('fuentes', 'de dónde sale', AV.seccionFuentes)],
    cabecera: [estados(seccionJornadaEnCabecera)],
    barra: [estados(seccionBarra)],
    pantalla: [estados(seccionPantalla)],
    ventana: [estados(seccionVentana)],
    contestar: [estados(seccionContestar)],
    vincular: [estados(() => VI.seccionEstados(columnasElegidas(), celda, titulos(), anchas())), pes('ficha', 'en la ficha', () => VI.seccionFicha(columnasElegidas(), celda, titulos(), columnas()))],
    mundos: [estados(() => CM.seccionEstados(columnasElegidas(), celda, nombreColumna)),
        pes('artes', 'los artes', () => CM.seccionArtes(columnasElegidas()[0], celda)), pes('probar', 'probar uno', () => CM.seccionProbar(columnasElegidas()[0], celda))],
    'modos-ventana': [estados(() => CMV.seccionEstados(columnasElegidas(), celda, nombreColumna))],
    contexto: [estados(() => CC.seccionEstados(columnasElegidas(), celda, titulos(), columnas()))],
    'comentarios-respuestas': [estados(() => CR.seccionEstados(columnasElegidas(), celda, titulos(), columnas()))],
    dormido: [estados(() => CD.seccionEstados(columnasElegidas(), celda, titulos(), anchas()))],
    tactica: [estados(seccionTacticaEstados), pes('ahora', 'Ahora desplegada', seccionTacticaAhora), pes('urgencia', 'la urgencia', seccionTacticaUrgencia)],
    decisiones: [estados(seccionDecisiones)],
    todo: [estados(() => conModos(MM.seccionTodo))],
    // el taller
    'por-hacer': [pes('lista', 'lo que falta', seccionPorHacer)],
    rutinas: [pes('vista', 'la vista', () => RU.seccionVista(marcoRutinas)), pes('archivo', 'el archivo', RU.seccionArchivo)],
    equipo: [pes('vista', 'la vista', () => conEquipo(EQ.seccionVista)), estados(() => conEquipo(EQ.seccionEstados)), pes('privacidad', 'privacidad', () => conEquipo(EQ.seccionPrivacidad)),
        pes('fuentes', 'de dónde sale', () => conEquipo(EQ.seccionFuentes)), pes('donde', 'dónde vive', () => conEquipo(EQ.seccionDonde))],
    'modos-mundos': [pes('controles', 'los tres lugares', () => conModos(MM.seccionControles)), pes('cambia', 'qué cambiaba cada modo', () => conModos(MM.seccionCambia)),
        pes('migracion', 'los modos de antes', () => conModos(MM.seccionMigracion))],
    'tactica-disposiciones': [pes('tres', 'las tres', seccionTactica)],
    'buscador-bordes': [pes('cuatro', 'los cuatro', seccionBordesBuscador)],
    'botones-formas': [pes('tres', 'las tres', seccionBotonesFormas)],
    'vincular-variantes': [pes('dos', 'las dos', () => VI.seccionDos(columnasElegidas()[0], celda)), pes('porque', 'lo que confundía', VI.seccionPorQue)],
};

/** Las pestañas de una página: la lámina primero (apagada si falta) y lo suyo. Las del taller no llevan lámina. */
function pestanasDe(f: Ficha): Pestana[] {
    const l = LAMINAS[f.clave];
    const lamina: Pestana[] = !l ? [] : [{ clave: 'anatomia', nombre: 'lámina', ...(laminaHecha(l) ? { dibujar: () => seccionAnatomia(f.clave) } : { falta: l.falta }) }];
    return [...lamina, ...DIBUJOS[f.clave] ?? []];
}

// las direcciones de antes, enteras o por su página: lo que sigue a la página se conserva (#tokens/contraste)
const ANTES: Record<string, string> = {
    anatomia: 'item/anatomia', 'circulo/decidir': 'senal/derivadas', palabras: 'redondo', composicion: 'redondo', modos: 'redondo', rectangulos: 'recto',
    'jornada/propuesta': 'cabecera', 'jornada/cabecera': 'cabecera', 'filtros/propuesta': 'filtros/tareas', derivadas: 'senal/derivadas',
    'buscador/bordes': 'buscador-bordes', 'vincular/dos': 'vincular-variantes', 'vincular/porque': 'vincular-variantes/porque',
    'tactica/disposiciones': 'tactica-disposiciones', 'modos-mundos/mundo': 'modo-mundo/mundo', 'modos-mundos/todo': 'todo',
    tokens: 'color', animaciones: 'movimiento',
};
function deAntes(h: string): string {
    if (ANTES[h]) return ANTES[h];
    const [k, ...resto] = h.split('/');
    return resto.length && ANTES[k] && !ANTES[k].includes('/') ? [ANTES[k], ...resto].join('/') : h;
}

/** Lo que pide la dirección: el sistema entero, un nivel, o una página y su pestaña (sin decirla, la primera hecha). */
type Elegida = { f: Ficha; p?: Pestana } | { n?: Nivel };
function elegida(): Elegida {
    const [k, cual] = deAntes(decodeURIComponent(location.hash.slice(1))).split('/');
    const f = fichaDe(k);
    if (!f) return { n: nivelDe(k) };
    const hechas = pestanasDe(f).filter(x => x.dibujar);
    return { f, p: hechas.find(x => x.clave === cual) ?? hechas[0] };
}

const enlaceA = (f: Ficha): string => `<a href="#${f.clave}">${esc(f.nombre)}</a>`;

function lista(e: Elegida): string {
    const actual = 'f' in e ? e.f.clave : e.n?.clave ?? '';
    return `<nav class="cat-lista"><a href="#" class="cat-lista-raiz${actual ? '' : ' si'}">el sistema</a>` + NIVELES.map(n =>
        `<a href="#${n.clave}" class="cat-lista-grupo${n.clave === actual ? ' si' : ''}" title="${esc(n.que)}">${esc(n.nombre)}</a>`
        + delNivel(n.clave).map(f => `<a href="#${f.clave}" class="${f.clave === actual ? 'si' : ''}${f.padre ? ' n2' : ''}">${esc(f.nombre)}</a>`).join('')
    ).join('') + '</nav>';
}

/** Dónde está una página: el sistema, su nivel, la página de la que cuelga. En el teléfono reemplaza a la lista. */
const migas = (partes: string[]): string => `<p class="cat-migas">${['<a href="#">el sistema</a>', ...partes].join(' <span class="dim">›</span> ')}</p>`;

/** Las páginas de un nivel, cada una con su línea. */
const indice = (clave: ClaveNivel): string => `<dl class="cat-indice">${delNivel(clave).map(f =>
    `<dt class="${f.padre ? 'n2' : ''}">${enlaceA(f)}</dt><dd>${texto(f.pregunta ?? f.que)}</dd>`).join('')}</dl>`;
const parrafos = (ps: readonly string[]): string => ps.map(x => `<p class="cat-abre">${texto(x)}</p>`).join('');
const puntos = (xs: readonly string[]): string => `<ul class="cat-reglas">${xs.map(x => `<li>${texto(x)}</li>`).join('')}</ul>`;

/** El sistema entero: lo que es, y los niveles con lo que tiene cada uno. */
const paginaSistema = (): string => `<h2>${esc(RAIZ.nombre)}</h2>${parrafos(RAIZ.abre)}`
    + NIVELES.map(n => `<section class="cat-nivel"><h3><a href="#${n.clave}">${esc(n.nombre)}</a> <span class="dim">${esc(n.que)}</span></h3>${indice(n.clave)}</section>`).join('');

/** La página de un nivel: qué es, de qué se hace, qué puede y qué no. */
const paginaNivel = (n: Nivel): string => `${migas([])}<h2>${esc(n.nombre)}</h2>${parrafos(n.abre)}`
    + `<h3>de qué se hace</h3><p class="cat-abre">${texto(n.de)}</p>`
    + `<div class="cat-puede"><div><h3>puede</h3>${puntos(n.puede)}</div><div><h3>no puede</h3>${puntos(n.no)}</div></div>`
    + `<section><h3>lo que hay</h3>${indice(n.clave)}</section>`;

/** La página de una cosa: lo que dice su ficha, y abajo sus pestañas. */
function pagina(f: Ficha, p?: Pestana): string {
    const n = nivelDe(f.nivel)!, padre = f.padre ? fichaDe(f.padre) : undefined;
    const usan = usadaEn(f.clave), de = FICHAS.filter(x => f.hecho.includes(x.clave)).map(enlaceA);  // de abajo arriba
    const dato = (nombre: string, html: string) => `<dt>${nombre}</dt><dd>${html}</dd>`;
    const ps = pestanasDe(f);
    const falta = ps.find(x => !x.dibujar);
    return migas([`<a href="#${n.clave}">${esc(n.nombre)}</a>`, ...(padre ? [enlaceA(padre)] : [])])
        + `<h2>${esc(f.nombre)}</h2>`
        + (f.pregunta ? `<p class="cat-pregunta">${esc(f.pregunta)}</p>` : '')
        + parrafos([f.abre])
        + (f.reglas ? puntos(f.reglas) : '')
        + '<dl class="cat-ficha">'
        + (f.descarte ? dato('por qué no', texto(f.descarte.por)) + dato('qué quedó', texto(f.descarte.quedo)) : '')
        + (de.length ? dato(f.nivel === 'taller' ? 'usa' : 'se hace de', de.join(' · ')) : '')
        + (f.nivel === 'taller' ? '' : dato('se usa en', usan.length ? usan.map(enlaceA).join(' · ') : f.nivel === 'vistas' ? 'nada: se abre' : 'ninguna página todavía'))
        + (f.archivos.length ? dato('su código', f.archivos.map(a => `<code>${esc(a)}</code>`).join(' · ')) : '')
        + (f.deudas ?? []).map(d => dato('debe', `usa ${enlaceA(fichaDe(d.de)!)}, que es de más arriba: ${texto(d.por)}`)).join('')
        + '</dl>'
        + (ps.length > 1 && p ? filaPestanas({ nombre: `pestañas de ${f.nombre}`, activa: p.clave, clases: ['cat-pestanas'],
            pestanas: ps.map(x => ({ valor: x.clave, nombre: x.nombre, href: `#${f.clave}/${x.clave}`,
                ...(x.dibujar ? {} : { apagada: true, ayuda: `por hacer${x.falta ? `: ${x.falta}` : ''}` }) })) }) : '')
        + (p?.dibujar?.() ?? (falta ? `<section><p class="dim">Su lámina está por hacer. Tendrá ${esc(falta.falta ?? '')}.</p></section>` : ''));
}

/** Lo que falta, sacado de los datos: las láminas, las páginas que no muestran nada suyo y las reglas rotas. */
function seccionPorHacer(): string {
    const orden = FICHAS.filter(f => f.nivel !== 'taller');
    const laminas = orden.filter(f => !laminaHecha(LAMINAS[f.clave])), sin = orden.filter(f => !DIBUJOS[f.clave]);
    return `<section><h3>láminas · faltan ${laminas.length} de ${orden.length}</h3>`
        + NIVELES.map(n => {
            const de = laminas.filter(f => f.nivel === n.clave);
            return de.length ? `<p class="dim">${esc(n.nombre)} · ${de.length}</p><dl class="cat-indice">${de.map(f =>
                `<dt>${enlaceA(f)}</dt><dd>${esc((LAMINAS[f.clave] as { falta: string }).falta)}</dd>`).join('')}</dl>` : '';
        }).join('')
        + `<h3>sin sus estados · ${sin.length}</h3><p class="cat-abre">${sin.map(enlaceA).join(' · ')}</p>`
        + `<h3>reglas rotas · ${deudas().length}</h3><dl class="cat-indice">${deudas().map(d => `<dt>${enlaceA(d.en)}</dt><dd>usa ${enlaceA(d.de)}: ${texto(d.por)}</dd>`).join('')}</dl></section>`;
}

function pintar(): void {
    const raiz = document.getElementById('catalogo')!;
    // escribiendo en el campo de una tarjeta: el foco y el cursor vuelven ahí después (web/tarjeta-campo.ts)
    const enCampo = campoTarjeta.foco(raiz);
    // la barra lleva a la vista su fila marcada: aquí eso movería la página entera, así que se vuelve adonde estaba
    const y = window.scrollY;
    barras.length = 0;
    // una animación a pantalla completa (#animaciones/ver/<clave>, catalogo-animaciones.ts)
    const anim = CA.entera();
    if (anim) {
        document.body.classList.add('cat-entera');
        raiz.innerHTML = `${CA.paginaEntera(anim, columnasElegidas()[0], celda)}<div id="cat-aviso" hidden></div>`;
        document.title = `telar · animaciones · ${anim.a?.nombre ?? 'diez filas'}`;
        CA.despuesDePintar(raiz, avisar);
        return;
    }
    // modos y mundos a pantalla completa (#modos-mundos/ver/…, catalogo-modos.ts): la barra, con el mundo puesto
    MM.antesDePintar();
    if (MM.entera()) { pintarModos(MM.entera()!); return; }
    // un modo a pantalla completa (#<modo>/ver/…): la página entera, sin el catálogo alrededor
    const entera = modoEntero();
    document.body.classList.toggle('cat-entera', !!entera);
    if (entera?.bandeja) { modelo.hilos = entera.bandeja.hilos; modelo.secciones = entera.bandeja.secciones; }
    if (entera) {
        raiz.innerHTML = `${paginaDeModo(entera, window.innerWidth <= 700)}<div id="cat-aviso" hidden></div>`;
        document.title = `telar · ${entera.titulo}`;
    } else {
        const e = elegida();
        raiz.innerHTML = cabecera()
            + `<div class="cat-cuerpo">${lista(e)}<main class="${op.anatomia ? 'ver-anatomia' : ''}">${'f' in e ? pagina(e.f, e.p) : e.n ? paginaNivel(e.n) : paginaSistema()}</main></div>`
            + '<div id="cat-aviso" hidden></div>';
        document.title = `telar · sistema de diseño${'f' in e ? ` · ${e.f.nombre}${e.p ? ` · ${e.p.nombre}` : ''}` : e.n ? ` · ${e.n.nombre}` : ''}`;
    }
    // las barras de verdad, una por tema; la de un modo a pantalla completa, con su pestaña a la vista en DASHBOARD
    for (const el of raiz.querySelectorAll<HTMLElement>('.lista-de-muestra')) {
        const b = barraDeMuestra(entera ? entera.todos : !!el.closest('[data-todos]'), entera?.bandeja);
        b.pestanasDashboard = () => BARRA.pestanas;
        if (entera && el.closest('[data-modo-entero]')) {
            b.pestanasDashboard = () => entera.pestanas;
            b.dashboardActivo = !entera.bandeja?.mostrado;
            b.pestanaActiva = entera.activa;
        }
        b.montar(el);
        barras.push(b);
    }
    window.scrollTo(0, y);
    // las pestañas que no caben (las de la página y las de muestra que no las fuerzan) y el alto de cada barra de mensaje
    acomodarTodas(raiz);
    mensajesAlPintar(raiz);
    campoTarjeta.alPintar(raiz, enCampo);
    // la lámina se traza con el ítem ya dibujado, y de nuevo cuando llega la letra de los íconos (cambia los anchos)
    trazarLaminas();
    void document.fonts?.ready.then(trazarLaminas);
    // el valor de cada token, como lo resuelve su tema
    for (const v of raiz.querySelectorAll<HTMLElement>('[data-token]')) {
        v.textContent = getComputedStyle(v).getPropertyValue(`--${v.dataset.token}`).trim();
    }
    // y lo que mide cada tema: su contraste, sus tintas más parecidas, su luz azul
    llenarContraste(raiz);
    // el arte de la ventana de mundos, vivo (y el de antes, quieto)
    CM.despuesDePintar(raiz);
    // y las animaciones (catalogo-animaciones.ts)
    CA.despuesDePintar(raiz, avisar);
}

let avisoHasta = 0;
function avisar(texto: string): void {
    const a = document.getElementById('cat-aviso');
    if (!a) return;
    a.textContent = texto;
    a.hidden = false;
    avisoHasta = Date.now() + 2500;
    setTimeout(() => { if (Date.now() >= avisoHasta) a.hidden = true; }, 2600);
}

// lo que la barra hace sola (plegar un grupo, ordenar, la columna de máquinas) se deja pasar; lo demás (ir a un hilo,
// archivar, plegar la barra, que cambiaría el modo de la página de verdad) se para aquí y se dice
const DE_LA_BARRA = new Set(['seccion', 'orden-grupo', 'ver-maquina', 'ver-bandeja']);

document.addEventListener('click', e => {
    const t = e.target as HTMLElement;
    const sel = t.closest<HTMLElement>('[data-tema-sel]');
    if (sel) {
        const k = sel.dataset.temaSel!;
        op.temas = op.temas.includes(k) ? op.temas.filter(x => x !== k) : todosLosTemas().map(x => x.clave).filter(x => x === k || op.temas.includes(x));
        if (!op.temas.length) op.temas = [k];
        guardar(); pintar(); return;
    }
    const dens = t.closest<HTMLElement>('[data-dens-sel]');
    if (dens) {
        const k = dens.dataset.densSel!;
        op.densidades = op.densidades.includes(k) ? op.densidades.filter(x => x !== k) : DENSIDADES.map(x => x.clave).filter(x => x === k || op.densidades.includes(x));
        if (!op.densidades.length) op.densidades = [k];
        guardar(); pintar(); return;
    }
    const ancho = t.closest<HTMLElement>('[data-ancho]');
    if (ancho) { op.ancho = ancho.dataset.ancho as Opciones['ancho']; guardar(); pintar(); return; }
    if (t.closest('[data-anatomia]')) { op.anatomia = !op.anatomia; guardar(); pintar(); return; }
    const props = t.closest<HTMLElement>('[data-props]');
    if (props) {
        const pre = document.querySelector<HTMLElement>(`[data-props-de="${props.dataset.props}"]`);
        if (pre) pre.hidden = !pre.hidden;
        return;
    }
    // la ventana de contestar, de verdad, con una espera de mentira: no contesta nada, dice qué haría
    const ensayo = t.closest<HTMLElement>('[data-ensayo-contestar]');
    if (ensayo) {
        const clase = ensayo.dataset.ensayoContestar ?? 'decide', cambio = !!ensayo.dataset.cambio;
        void import('../web/contestar').then(m => m.abrirContestar(esperasDeMuestra()[clase], m.hacerDeEnsayo({ cambio, decir: avisar })))
            .then(dice => { if (dice) avisar(dice); });
        return;
    }
    // una ventana de confirmar de verdad (`preguntar`): no hace nada, dice qué se apretó
    const pb = t.closest<HTMLElement>('[data-probar-boton]');
    if (pb) {
        const c = columnasElegidas()[0];
        void BT.probar(pb.dataset.probarBoton ?? 'borrar', c.tema.clave, c.densidad.clave, avisar);
        return;
    }
    const disp = t.closest<HTMLElement>('[data-tactica-disp]');
    if (disp) { dispEstados = disp.dataset.tacticaDisp as Disposicion; pintar(); return; }
    const fr = t.closest<HTMLElement>('[data-accion^="franja-"]');
    if (fr?.closest('.muestra')) {
        e.stopPropagation(); e.preventDefault();
        // en la página entera, la franja se abre y se cierra de verdad (en la dirección: /abierta)
        const m = /^#avisos\/ver\/([^/]+)(?:\/([a-z]+))?$/.exec(decodeURIComponent(location.hash));
        if (m && fr.dataset.accion === 'franja-abrir') { history.replaceState(null, '', `#avisos/ver/${m[1]}${m[2] === 'abierta' ? '' : '/abierta'}`); pintar(); return; }
        // y la barra se pliega con el ‹ de la franja y se abre con su franja angosta (en la dirección: /plegada)
        if (m && (fr.dataset.accion === 'franja-plegar' || fr.dataset.accion === 'franja-desplegar')) {
            history.replaceState(null, '', `#avisos/ver/${m[1]}${fr.dataset.accion === 'franja-plegar' ? '/plegada' : ''}`); pintar(); return;
        }
        avisar(AV.dice(fr));
        return;
    }
    // las ventanas de modos y de mundos: una fila, una tarjeta o un botón de muestra dicen qué harían; «probar» la abre de
    // verdad (la de modos primero: sus filas también son `.mt-tarjeta`)
    if (CMV.atender(t, avisar)) { e.stopPropagation(); e.preventDefault(); return; }
    if (CM.atender(t, avisar)) { e.stopPropagation(); e.preventDefault(); return; }
    // una barra de mensaje de muestra: enviar, elegir a quién y abrir a quién fue dicen qué harían
    const ms = CMS.dice(t);
    if (ms) { e.stopPropagation(); e.preventDefault(); avisar(ms); return; }
    const vi = VI.dice(t);
    if (vi) { e.stopPropagation(); e.preventDefault(); avisar(vi); return; }
    const eq = t.closest<HTMLElement>('[data-accion^="eq-"]');
    if (eq?.closest('.muestra') && conEquipo(() => EQ.atender(eq))) { e.stopPropagation(); e.preventDefault(); return; }
    // una decisión de muestra: contesta de mentira o dice qué haría
    if (CDE.atender(t, avisar)) { e.stopPropagation(); e.preventDefault(); return; }
    const tac = t.closest<HTMLElement>('[data-accion^="tactica-"], [data-accion="decisiones-releer"], .dec-franja');
    if (tac?.closest('.muestra')) { e.stopPropagation(); e.preventDefault(); atenderTactica(tac); return; }
    // las rutinas de muestra: una sección se pliega y el filtro rige; lo demás dice qué haría
    if (t.closest('.muestra') && RU.atender(t, avisar, pintar)) { e.stopPropagation(); e.preventDefault(); return; }
    // el campo editable (prototipo): lo vivo se edita de verdad (guardar es de mentira); lo quieto dice qué haría
    if (CE.atender(t, avisar)) { e.stopPropagation(); e.preventDefault(); return; }
    const mm = t.closest<HTMLElement>('[data-accion^="modos-"],[data-accion^="todo-"]');
    if (mm && conModos(() => MM.atender(mm))) { e.stopPropagation(); e.preventDefault(); return; }
    const muestra = t.closest('.muestra');
    if (!muestra) return;
    const f = t.closest<HTMLElement>('[data-hilo],[data-accion]');
    const accion = f?.dataset.accion;
    if (accion && DE_LA_BARRA.has(accion) && muestra.classList.contains('barra-completa')) {
        // el archivo se abre con una orden de la página: aquí, en todas las barras
        if (accion === 'seccion' && f?.dataset.id === '__archivo') { e.stopPropagation(); for (const b of barras) b.alternarArchivo(); }
        return;
    }
    e.stopPropagation();
    e.preventDefault();
    if (f) avisar(accion ? `haría «${accion}»${f.dataset.id ? ` con ${f.dataset.id}` : ''}` : `iría al hilo ${f.dataset.hilo}`);
}, true);

// el menú del clic derecho, arrastrar y escribir en un buscador: no aquí (escribir guardaría lo buscado en la página de verdad)
for (const ev of ['contextmenu', 'dragstart', 'input', 'keydown']) {
    document.addEventListener(ev, e => {
        if (!(e.target as HTMLElement).closest?.('.muestra')) return;
        e.stopPropagation();
        if (ev !== 'keydown') e.preventDefault();
    }, true);
}

// los temas propios de esta máquina (⚙ temas) también se comparan, con sus colores; los de fábrica, como vienen. Cuando
// llegan de la configuración (o cambian), la barra de temas y las columnas se rehacen
colores.alCambiar(() => pintar());
colores.montar({ soloPropios: true });
// las pestañas de cada componente, con ← → (web/pestanas.ts, el mismo de la página)
atenderPestanas();
// el campo de otra respuesta de las tarjetas: escribir, ⏎ (sin guardar nada: es de mentira)
campoTarjeta.atender();
// las teclas y lo escrito del campo editable vivo (catalogo-campos.ts), que el catálogo no deja pasar a sus muestras
CE.montar();
pintar();
window.addEventListener('hashchange', () => { pintar(); window.scrollTo(0, 0); });
// un modo a pantalla completa: el laptop o el teléfono los decide el ancho de la ventana
let anchoAntes = window.innerWidth;
window.addEventListener('resize', () => {
    const cruzo = (anchoAntes <= 700) !== (window.innerWidth <= 700);
    anchoAntes = window.innerWidth;
    if (cruzo && modoEntero()) pintar();
});

// ── equipo (prototipo, catalogo-equipo.ts): lo suyo, con el tema elegido, el aviso y cómo repintar ──

function conEquipo<T>(hacer: () => T): T {
    EQ.usar({ tema: () => columnasElegidas()[0].tema.clave, avisar, pintar });
    return hacer();
}

// ── modos y mundos (prototipo, catalogo-modos.ts): lo suyo, con el tema elegido y el aviso del catálogo ──

function conModos<T>(hacer: () => T): T {
    MM.usar({ tema: () => columnasElegidas()[0].tema.clave, avisar });
    return hacer();
}

/** La página entera de un modo: la de catalogo-modos.ts, con la barra de verdad (las filas de DASHBOARD del modo y los
 *  hilos del mundo puesto). */
function pintarModos(r: MM.Ruta): void {
    const raiz = document.getElementById('catalogo')!;
    document.body.classList.add('cat-entera');
    raiz.innerHTML = `${conModos(() => MM.pagina(r))}<div id="cat-aviso" hidden></div>`;
    document.title = MM.titulo(r);
    for (const el of raiz.querySelectorAll<HTMLElement>('.lista-de-muestra')) {
        const b = barraDeMuestra();
        MM.prepararBarra(el, b);
        b.montar(el);
        barras.push(b);
    }
}

// las teclas de los modos (⌥⇧1–4, ⌥⇧F, ⌥⇧M, ⌥⇧0), en la página entera; y el laptop o el teléfono, por el ancho
window.addEventListener('keydown', e => { if (MM.tecla(e)) e.stopPropagation(); }, true);
let anchoModos = window.innerWidth;
window.addEventListener('resize', () => {
    const cruzo = (anchoModos <= 700) !== (window.innerWidth <= 700);
    anchoModos = window.innerWidth;
    if (cruzo && MM.entera()) pintar();
});
