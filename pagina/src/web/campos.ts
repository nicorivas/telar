// El campo editable en la página (componentes/campo-editable.ts; docs/propuestas/campos-editables.md): abrir el editor
// de un campo, guardarlo en telar al tiro (POST /objetos/<dirección>/campos/<campo>, telar.campos), decir cómo va y dejar
// deshacerlo por 8 segundos.
//
// Una pantalla que muestra campos se declara su «superficie» (`usar`): sabe dar un objeto por su dirección (sus
// `editables`, con su valor y su versión), poner lo que cambió en sus datos y repintarse. Lo demás es de aquí:
//
// - **Abrir**: un clic en un campo (o ⏎ o espacio con el foco en él) abre su editor junto al valor: el menú de la casa
//   para una lista, una persona o una fecha (con su filtro; la de ahora con ✓, y el menú abre en ella); aquí mismo, para
//   un texto o un número (en una lista o una tabla, en su celda: lo que no sirve lo dice el pie). El círculo de un estado abre el mismo menú junto a él (nunca cicla). Uno que no se cambia
//   dice por qué.
// - **Escribir** un texto o un número: ⏎ o ⌘⏎ guardan, si sirve (si no, dice por qué y sigue); ⎋, ⇥ o un clic afuera
//   dejan lo de antes: no se guarda a medias. En un número, ↑ ↓ suben y bajan de a uno.
// - **Guardar**: el campo ya dice lo nuevo y su final gira; después, ✓ y la línea de cambio, «cambiado · deshacer», por
//   8 segundos (⌘Z también). En un repositorio de equipo, «guardado solo en esta máquina · se sube con la próxima sincronización». Si no se
//   guardó, vuelve a lo de antes, con el porqué y, si pudo ser pasajero (la red, un 5xx), «reintentar»; si otro lo cambió (409), lo de ahora, de quién, y las dos
//   salidas: poner el mío (con la versión nueva) o dejar el suyo. Lo último es uno solo: cambiar otra cosa se lleva la
//   línea de antes.
// - **La línea va donde se cambió**: bajo el campo en un detalle (`fila`), al pie en una lista o una tabla (`celda`), o
//   bajo la línea de arriba de un detalle (`cab`, el círculo de «cómo va»).
//
// Los clics en lo de un campo (`[data-accion^="campo-"]`) y las teclas sobre un campo los atiende este módulo, en la fase
// de captura, solo si su objeto es de la superficie: así no llegan a los atajos del dashboard (una letra encarga trabajo
// de verdad), y el catálogo, que tiene los suyos de mentira, no se toca. Lo prueba npm run prueba:campos, con un DOM y un
// telar de mentira (`usar(…, { guardar })`). El menú de un editor está aparte (web/campos-menu.ts): el lienzo de un módulo
// no lo carga, se lo pide a la página.

import type * as cli from '../cli';
import * as CE from '../componentes/campo-editable';
import { esc } from '../estilo';

/** Un objeto como lo muestra una pantalla: su dirección, cómo se llama, su versión y sus campos, cada uno con su valor. */
export interface ObjetoCampos {
    direccion: string;
    /** su nombre: el título del editor («estado de Faro») y de la línea al pie («Faro · estado: en pausa») */
    titulo: string;
    version: string;
    editables: Record<string, CE.Editable>;
}

/** Dónde se cambió: en un detalle (la línea va bajo el campo), en una lista o una tabla (al pie), o en la línea de
 *  arriba de un detalle (bajo ella). */
export type Forma = 'fila' | 'celda' | 'cab';

/** Lo que una pantalla le da a los campos que muestra. */
export interface Superficie {
    objeto(direccion: string): ObjetoCampos | undefined;
    /** el valor que se ve cambió (al guardar, al deshacer, al volver de una falla, lo de otro): ponerlo en sus datos; con
     *  `version`, también la versión nueva del objeto */
    /** el valor que rige; con `capas` (un campo en capas), también las suyas: lo escrito en él es `capas.mano` */
    poner(direccion: string, campo: string, valor: string, version?: string, capas?: CE.Capas): void;
    /** volver a dibujar lo que muestra campos: `lista`, también las filas (un estado cambia su círculo), y no solo el
     *  detalle y el pie */
    repintar(o: { lista: boolean }): void;
}

/** `es_ahora`: guardarlo le cambió la dirección al objeto (una tarea que se mudó): lo que sigue, también deshacer, va a esa. */
export type Cambiado = cli.JsonCambiado & { es_ahora?: string };
export type Guardar = (direccion: string, campo: string, valor: string, version: string) => Promise<cli.Respuesta<Cambiado>>;

/** Si intentarlo otra vez daría lo mismo: telar lo leyó y dijo que no (un 409, un 422). La red, un 5xx o un pedido que se pasó de
 *  tiempo pudieron ser pasajeros. */
export const seRepetiria = (r: cli.Respuesta<unknown>): boolean => {
    const e = r.estado ?? 0;
    return e >= 400 && e < 500 && ![408, 425, 429].includes(e);
};

/** Resolver el conflicto de un campo en capas (telar.capas): `mano` y `capa`, los dos valores que se vieron. */
export type Resolver = (direccion: string, campo: string, x: { hacer: Hacer; mano: string; capa: string; version: string }) => Promise<cli.Respuesta<cli.JsonCambiado>>;
export type Hacer = 'actualizar' | 'a_proposito' | 'avisar';
/** Preguntar antes de algo que sale de telar: si se confirmó. */
export type Confirmar = (texto: string, detalle: string, boton: string) => Promise<boolean>;

/** Quién abre el editor de una lista, una persona o una fecha: el menú de la casa (`elegirValor`), aquí; en el lienzo de
 *  un módulo, la página (lienzo/componentes.ts). Lo elegido, o undefined. */
export type AbrirMenu = (c: CE.Campo, valor: string, junto: Element | { x: number; y: number }, titulo: string, yo: string,
    e: CE.Editable) => Promise<string | undefined>;

/** cuánto se puede deshacer (la ventana de telar es un poco más larga: telar.campos.ESPERA) */
export const DESHACER_MS = 8000;
/** cuánto dice la línea «deshecho» */
const DESHECHO_MS = 3000;

interface Ultimo { k: string; dir: string; campo: string; forma: Forma; cambio: CE.Cambio; hasta: number }
/** `previa`: la celda como estaba antes de escribir en ella (se vuelve a ella sin redibujar la lista) */
interface Editando { k: string; dir: string; campo: string; forma: Forma; escrito: string; problema?: string; previa?: string }

const clave = (dir: string, campo: string): string => `${dir}\u0000${campo}`;
const sel = (dir: string, campo: string): string => `.campo[data-de="${CSS.escape(dir)}"][data-campo="${CSS.escape(campo)}"]`;
const selCelda = (dir: string, campo: string): string => `.celda[data-de="${CSS.escape(dir)}"][data-campo="${CSS.escape(campo)}"]`;

/** La celda que se ve: la misma tarea puede estar en dos partes de la página (el resumen de un proyecto y sus pendientes), una escondida. */
const celdaALaVista = (dir: string, campo: string): HTMLElement | undefined => {
    const todas = [...document.querySelectorAll<HTMLElement>(selCelda(dir, campo))];
    return todas.find(x => x.getClientRects().length) ?? todas[0];
};

let sup: Superficie | null = null;
// cómo se guarda y quién abre el editor los da quien usa los campos (`usar`): en la página, telar (cli.cambiarCampo) y
// el menú de la casa (web/campos-menu.ts); en el lienzo de un módulo, la página por `window.lienzo.pedir`
// (lienzo/componentes.ts). Así este archivo no carga ni la API ni las ventanas en el lienzo
let guardarEn: Guardar = async () => ({ error: 'nadie dijo cómo guardar (campos.usar)' });
let abrirMenu: AbrirMenu = async () => undefined;
let avisar: (texto: string) => void = () => {};
// sin quien pregunte, no se confirma: nada sale de telar
let resolverEn: Resolver = async () => ({ error: 'nadie dijo cómo resolverlo (campos.usar)' });
let confirmar: Confirmar = async () => false;
const estados = new Map<string, CE.EstadoCampo>();
let ultimo: Ultimo | null = null;
let editando: Editando | null = null;
/** cuántas veces se guardó: el reloj de una vieja no apaga el ✓ de una nueva */
let vez = 0;
let relojLinea: ReturnType<typeof setTimeout> | undefined;

/** La pantalla que muestra campos ahora. `guardar`, otro telar (las pruebas, el catálogo); `avisar`, cómo decir una línea
 *  que se va sola (el porqué de uno que no se cambia). */
export function usar(s: Superficie | null, o: { guardar?: Guardar; avisar?: (texto: string) => void; menu?: AbrirMenu;
    resolver?: Resolver; confirmar?: Confirmar } = {}): void {
    sup = s;
    if (o.guardar) guardarEn = o.guardar;
    if (o.avisar) avisar = o.avisar;
    if (o.menu) abrirMenu = o.menu;
    if (o.resolver) resolverEn = o.resolver;
    if (o.confirmar) confirmar = o.confirmar;
    instalar();
}

/** Un ensayo, sin escribir nada (`window.telar.ensayoCampos('bien')` en la consola): lo próximo que se guarde no va a
 *  telar, y contesta como si `bien` (guardado), `local` (guardado, sin subir: un repositorio de equipo), `falla` (no se
 *  guardó) o `choque` (otro lo cambió: dice «terminada», de Bruno). Lo cambiado queda solo en la página: se va al releer.
 *  Lo que dice. */
export function ensayo(como: 'bien' | 'local' | 'falla' | 'choque' = 'bien'): string {
    const real = guardarEn;
    guardarEn = async (dir, campo, valor, version) => {
        guardarEn = real;
        await new Promise(r => setTimeout(r, 600));
        const antes = campoDe(dir, campo)?.valor ?? '';
        if (como === 'falla') return { error: 'telar no contestó (ensayo: nada se escribió)' };
        if (como === 'choque') return { error: 'cambió', estado: 409, cuerpo: { valor: 'terminada', version, quien: 'Bruno, hace 2 minutos (ensayo)' } };
        return { datos: { direccion: dir, campo, valor, antes, version, cambio: true, deshecho: false, subir: como !== 'local', espera: 0, archivo: '' } };
    };
    return `lo próximo que guardes es de mentira (${como}): nada se escribe`;
}

/** Todo de vuelta a como al cargar (las pruebas). */
export function reiniciar(): void {
    estados.clear(); ultimo = null; editando = null; vez++;
    clearTimeout(relojLinea);
}

/** Un campo del objeto, en la forma del componente; undefined si no lo tiene. `valor`, lo escrito en él, que es lo que se
 *  cambia; `rige`, lo que se ve (en uno en capas, vacío, lo de su capa: telar.capas). */
export function campoDe(dir: string, campo: string): { c: CE.Campo; valor: string; rige: string; e: CE.Editable; o: ObjetoCampos } | undefined {
    const o = sup?.objeto(dir);
    const e = o?.editables[campo];
    return o && e ? { c: CE.desdeEditable(campo, e), valor: e.capas ? e.capas.mano : e.valor ?? '', rige: e.valor ?? '', e, o } : undefined;
}

/** Poner en los datos de la pantalla lo escrito en un campo. En uno en capas se ve lo que rige: `capas`, las que dijo telar, o
 *  las de ahora con lo nuevo a mano. */
function poner(dir: string, campo: string, escrito: string, version?: string, capas?: CE.Capas | null): void {
    const suyas = campoDe(dir, campo)?.e.capas;
    const cs = suyas ? capas ?? CE.conMano(suyas, escrito) : undefined;
    if (cs) sup?.poner(dir, campo, CE.loQueRige(cs), version, cs);
    else sup?.poner(dir, campo, escrito, version);
}

/** Si lo último que pasó todavía se dice (y no se fue su tiempo). */
const vigente = (): Ultimo | null => (ultimo && ultimo.hasta > Date.now() ? ultimo : null);

/** La fila de un campo en un detalle, con cómo va y su línea de cambio debajo (si se cambió aquí). `html`, lo que se ve
 *  en vez del valor (una fecha sin «venció» en un proyecto terminado), salvo mientras se escribe. */
export function fila(dir: string, campo: string, o: { html?: string } = {}): string {
    const x = campoDe(dir, campo);
    if (!x) return '';
    const k = clave(dir, campo);
    const u = vigente();
    // el editor abierto desde aquí (no desde la lista o la línea de arriba: ahí se marca lo suyo)
    const ed = editando?.k === k && editando.forma === 'fila' ? editando : null;
    return CE.campoFila({ campo: x.c, valor: x.rige, ...(x.e.capas ? { capas: x.e.capas } : {}), de: dir, estado: ed ? 'editando' : estados.get(k),
        ...(u?.k === k && u.forma === 'fila' ? { cambio: u.cambio } : {}),
        ...(o.html !== undefined && !ed ? { html: o.html } : {}),
        ...(ed && (x.c.tipo === 'texto' || x.c.tipo === 'numero') ? { escrito: ed.escrito, problema: ed.problema } : {}) });
}

/** La celda de un campo en una lista o una tabla (componentes/campo-editable.ts, `campoCelda`): un clic (o ⏎ con ella
 *  elegida) abre su editor junto a ella, y la línea de cambio va al pie. `html`, lo que se ve en vez del valor (la
 *  palabra de la fila: «lo llevo»); `vacio`, lo que se ve sin valor (el estado del PMO, sin corrección); `elegida`, la del
 *  teclado. "" si el objeto no tiene ese campo. */
export function celda(dir: string, campo: string, o: { html?: string; vacio?: string; elegida?: boolean } = {}): string {
    const x = campoDe(dir, campo);
    if (!x) return '';
    const k = clave(dir, campo);
    const html = o.html ?? (!x.rige && o.vacio !== undefined ? `<span class="campo-vacio">${esc(o.vacio)}</span>` : undefined);
    const ed = editando?.k === k && editando.forma === 'celda' ? editando : null;
    return CE.campoCelda({ campo: x.c, valor: x.rige, ...(x.e.capas ? { capas: x.e.capas } : {}), de: dir, estado: ed ? 'editando' : estados.get(k),
        ...(ed && seEscribe(x.c) ? { escrito: ed.escrito, problema: ed.problema } : {}),
        ...(html !== undefined ? { html } : {}), ...(o.elegida ? { elegida: true } : {}) });
}

/** Los campos de un objeto en un detalle, en la grilla que comparten; `extra`, filas ya armadas que van después (los
 *  datos que no se declaran). */
export function detalle(dir: string, campos: string[], extra: string[] = []): string {
    return CE.campos([...campos.map(c => fila(dir, c)), ...extra]);
}

/** Si se está escribiendo en esa celda: quien la dibuja a su manera (el nombre de una tarea) pone entonces la de aquí. */
export const escribiendo = (dir: string, campo: string): boolean => editando?.k === clave(dir, campo) && editando.forma === 'celda';

/** De qué objeto habla la línea de cambio de una celda, o cuál se está escribiendo; "" si ninguno. */
export const deQuien = (): string => editando?.dir ?? vigente()?.dir ?? '';

/** Si se escribe ahí mismo (un texto, un número); los demás se eligen en el menú. */
const seEscribe = (c: CE.Campo): boolean => c.tipo === 'texto' || c.tipo === 'numero';

/** La línea de cambio de lo que se cambió en una lista o una tabla (al pie), o en la línea de arriba de un detalle (de
 *  ese objeto); lo que no está bien de lo que se escribe en una celda, también al pie; "" si no hay. */
export function linea(forma: 'celda' | 'cab', dir?: string): string {
    if (forma === 'celda' && editando?.forma === 'celda' && editando.problema) {
        return `<div class="campo-linea al-pie tono-peligro" role="alert">${esc(campoDe(editando.dir, editando.campo)?.o.titulo ?? '')} · ${esc(editando.problema)}</div>`;
    }
    const u = vigente();
    if (!u || u.forma !== forma || (dir && u.dir !== dir)) return '';
    const x = campoDe(u.dir, u.campo);
    if (!x) return '';
    const html = CE.lineaCambio(x.c, u.cambio, { de: u.dir, ...(forma === 'celda' ? { titulo: x.o.titulo } : {}) });
    return html.replace('class="campo-linea', `class="campo-linea ${forma === 'celda' ? 'al-pie' : 'en-cab'}`);
}

/** Cómo va un campo (gira, guardado, falla), para una celda o un círculo que lo quiera decir. */
export const estadoDe = (dir: string, campo: string): CE.EstadoCampo | undefined => estados.get(clave(dir, campo));

// ── repintar sin perder el foco ──

function repintar(lista: boolean, foco?: { dir: string; campo: string; entrada?: boolean }): void {
    if (!sup) return;
    const antes = foco ?? focoActual();
    sup.repintar({ lista });
    if (editando?.forma === 'celda') { enfocarEscrito(); return; }
    if (!antes) return;
    const el = document.querySelector<HTMLElement>(sel(antes.dir, antes.campo));
    if (!el) return;
    const input = antes.entrada ? el.querySelector<HTMLInputElement>('.campo-input') : null;
    if (input) { input.focus({ preventScroll: true }); input.setSelectionRange(input.value.length, input.value.length); }
    else el.focus({ preventScroll: true });
}

function focoActual(): { dir: string; campo: string; entrada?: boolean } | undefined {
    const a = document.activeElement as HTMLElement | null;
    const f = a?.closest<HTMLElement>('.campo[data-de][data-campo]');
    return f ? { dir: f.dataset.de!, campo: f.dataset.campo!, entrada: a?.classList.contains('campo-input') } : undefined;
}

/** La celda en que se escribe, dibujada en su lugar (sin redibujar la lista). Guarda cómo estaba, para volver. */
function dibujarCelda(): void {
    const ed = editando;
    const el = ed && celdaALaVista(ed.dir, ed.campo);
    if (!ed || !el) return;
    if (ed.previa === undefined) {
        // el globo guarda aparte el `title` de lo que está bajo el mouse (web/globo.ts): que no se pierda
        const c = el.cloneNode(true) as HTMLElement;
        const de = [el, ...el.querySelectorAll<HTMLElement>('*')];
        [c, ...c.querySelectorAll<HTMLElement>('*')].forEach((x, i) => { if (de[i].title) x.setAttribute('title', de[i].title); });
        ed.previa = c.outerHTML;
    }
    el.outerHTML = celda(ed.dir, ed.campo);
}

/** El foco en lo que se escribe (en una celda o en la fila de un detalle), con el cursor al final: lo pide también el
 *  dashboard, que redibuja todo cada tanto (vistas/dashboard/vista.ts). */
export function enfocarEscrito(): void {
    if (!editando) return;
    const { dir, campo, forma } = editando;
    const i = (forma === 'celda' ? celdaALaVista(dir, campo) : document.querySelector(sel(dir, campo)))?.querySelector<HTMLInputElement>('.campo-input');
    if (!i || document.activeElement === i) return;
    i.focus({ preventScroll: true });
    i.setSelectionRange(i.value.length, i.value.length);
}

// ── guardar y deshacer ──

/** Lo último que pasó, y que se apague solo a su tiempo. */
function ponerUltimo(u: Ultimo): void {
    ultimo = u;
    clearTimeout(relojLinea);
    if (Number.isFinite(u.hasta)) {
        const v = vez;
        relojLinea = setTimeout(() => {
            if (v !== vez || ultimo !== u) return;
            ultimo = null;
            if (estados.get(u.k) === 'guardado') estados.delete(u.k);
            repintar(false);
        }, Math.max(0, u.hasta - Date.now()) + 30);
    }
}

/** Lo de antes se va: el ✓ o el ⚠ de lo último, y su línea (lo que no se guardó ya volvió a lo de antes). */
function soltarUltimo(): void {
    for (const [k, e] of estados) if (e === 'guardado' || e === 'error') estados.delete(k);
    ultimo = null;
}

/** Guardar un valor en telar: lo nuevo se ve al tiro, girando; después, guardado (con deshacer), no se guardó o chocó. */
export async function guardar(dir: string, campo: string, valor: string, forma: Forma): Promise<void> {
    const x = campoDe(dir, campo);
    if (!x || !sup) return;
    const antes = x.valor, capas = x.e.capas;
    if (valor === antes) return;
    const k = clave(dir, campo);
    soltarUltimo();
    const v = ++vez;
    estados.set(k, 'guardando');
    poner(dir, campo, valor);
    repintar(true);
    const r = await guardarEn(dir, campo, valor, x.o.version);
    if (v !== vez && estados.get(k) !== 'guardando') return;
    if (r.datos) {
        const es = r.datos.es_ahora ?? dir, suya = clave(es, campo);
        poner(es, campo, r.datos.valor, r.datos.version, r.datos.capas);
        if (!r.datos.cambio) { estados.delete(k); repintar(true); return; }
        estados.delete(k);
        estados.set(suya, 'guardado');
        ponerUltimo({ k: suya, dir: es, campo, forma, cambio: { antes: r.datos.antes, ahora: r.datos.valor, ...(r.datos.subir ? {} : { local: true }),
            ...(r.datos.orden ? { fuente: r.datos.orden } : {}) },
            hasta: Date.now() + DESHACER_MS });
    } else if (r.estado === 409 && r.cuerpo?.valor !== undefined) {
        // otro lo cambió mientras se miraba: se ve lo suyo, y nada se pisó
        const suyo = String(r.cuerpo?.valor ?? '');
        poner(dir, campo, suyo, String(r.cuerpo?.version ?? '') || undefined, r.cuerpo?.capas as CE.Capas | undefined);
        estados.set(k, 'error');
        ponerUltimo({ k, dir, campo, forma, hasta: Infinity,
            cambio: { antes, ahora: valor, choque: { valor: suyo, ...(r.cuerpo?.quien ? { quien: String(r.cuerpo.quien) } : {}) } } });
    } else {
        poner(dir, campo, antes, undefined, capas);
        estados.set(k, 'error');
        ponerUltimo({ k, dir, campo, forma, hasta: Infinity, cambio: { antes, ahora: valor, falla: r.error ?? 'telar no contestó', ...(seRepetiria(r) ? { definitiva: true } : {}) } });
    }
    repintar(true);
}

/** Si lo último se puede deshacer: se guardó, y no es lo de un conflicto (`resolver`). */
const seDeshace = (c: CE.Cambio): boolean => !c.falla && !c.choque && !c.deshecho && !c.nota;

/** Deshacer lo último, mientras su línea se ve: vuelve a lo de antes (dentro de la ventana de telar, sin commit). */
export async function deshacer(): Promise<boolean> {
    const u = vigente();
    if (!u || !seDeshace(u.cambio)) return false;
    const x = campoDe(u.dir, u.campo);
    if (!x || !sup) return false;
    const v = ++vez;
    estados.set(u.k, 'guardando');
    const capas = x.e.capas;
    poner(u.dir, u.campo, u.cambio.antes);
    ultimo = null;
    repintar(true);
    const r = await guardarEn(u.dir, u.campo, u.cambio.antes, x.o.version);
    if (v !== vez) return true;
    if (r.datos) {
        const es = r.datos.es_ahora ?? u.dir;
        poner(es, u.campo, r.datos.valor, r.datos.version, r.datos.capas);
        estados.delete(u.k);
        ponerUltimo({ ...u, dir: es, k: clave(es, u.campo), cambio: { ...u.cambio, deshecho: true }, hasta: Date.now() + DESHECHO_MS });
    } else {
        // no se pudo volver: sigue lo nuevo, y se dice
        poner(u.dir, u.campo, u.cambio.ahora, undefined, capas);
        estados.set(u.k, 'error');
        ponerUltimo({ ...u, hasta: Infinity, cambio: { antes: u.cambio.ahora, ahora: u.cambio.antes, falla: `no se deshizo: ${r.error ?? 'telar no contestó'}`,
            ...(seRepetiria(r) ? { definitiva: true } : {}) } });
    }
    repintar(true);
    return true;
}

// ── el conflicto de un campo en capas ──

/** Resolver el conflicto de un campo en capas, con el par de valores que se ve: `actualizar` lleva lo dicho a mano a la otra
 *  fuente (pregunta antes: sale de telar, y de ahí no se deshace); `a_proposito` no avisa más de ese par, y `avisar` vuelve a
 *  hacerlo. Lo que pasó lo dice la línea del campo; si no se pudo, sus salidas siguen ahí. */
export async function resolver(dir: string, campo: string, hacer: Hacer): Promise<void> {
    const x = campoDe(dir, campo), cs = x?.e.capas, conflicto = cs?.conflicto;
    if (!x || !sup || !cs || !conflicto) return;
    const k = clave(dir, campo);
    if (estados.get(k) === 'guardando') return;
    const suya = cs.pila.find(p => p.campo === conflicto.actualiza);
    const nuevo = CE.valorTexto(x.c, cs.mano);
    if (hacer === 'actualizar') {
        if (!suya) return;
        const ahora = suya.valor ? `Ahora dice «${CE.valorTexto(x.c, suya.valor)}»` : 'Ahora no dice nada';
        if (!await confirmar(`¿Poner «${nuevo}» en ${suya.nombre}, de «${x.o.titulo}»?`,
            `${ahora}. El cambio sale de telar a ese sistema, y no se deshace desde aquí.`, 'actualizar')) return;
        // mientras se preguntaba pudo llegar otro guardado
        if (estados.get(k) === 'guardando') return;
    }
    soltarUltimo();
    const v = ++vez;
    estados.set(k, 'guardando');
    repintar(false);
    const r = await resolverEn(dir, campo, { hacer, mano: cs.mano, capa: conflicto.valor, version: x.o.version });
    if (estados.get(k) === 'guardando') estados.delete(k);
    const nota = (texto: string, mal: boolean) => {
        if (v !== vez) return;
        if (mal) estados.set(k, 'error');
        ponerUltimo({ k, dir, campo, forma: 'fila', hasta: mal ? Infinity : Date.now() + DESHACER_MS, cambio: { antes: cs.mano, ahora: cs.mano, nota: texto, ...(mal ? { mal } : {}) } });
    };
    if (r.datos) {
        poner(dir, campo, r.datos.capas?.mano ?? cs.mano, r.datos.version, r.datos.capas);
        // dejarlo a propósito, o volver a avisar, ya se ve en la línea del conflicto
        if (hacer === 'actualizar') nota(`${suya!.nombre} ahora dice «${nuevo}»${r.datos.orden ? ` · ${r.datos.orden}` : ''}`, false);
    } else {
        const ahora = r.estado === 409 ? r.cuerpo?.capas as CE.Capas | undefined : undefined;
        if (ahora) poner(dir, campo, ahora.mano, String(r.cuerpo?.version ?? '') || undefined, ahora);
        nota(ahora ? r.error ?? 'cambió mientras lo mirabas' : `${hacer === 'actualizar' ? `${suya!.nombre} no se actualizó` : 'no se guardó'}: ${r.error ?? 'telar no contestó'}`, true);
    }
    repintar(true);
}

// ── los editores ──

/** Abrir el editor de un campo: el menú junto a `junto` (una lista, una persona, una fecha) o aquí mismo (un texto, un
 *  número). Uno que no se cambia dice por qué. */
export async function editar(dir: string, campo: string, forma: Forma, junto?: Element | { x: number; y: number }): Promise<void> {
    const x = campoDe(dir, campo);
    if (!x) return;
    if (x.c.soloLectura) { avisar(`${x.c.nombre}: ${x.c.soloLectura}`); return; }
    if (editando) cancelarEscrito(false);
    const k = clave(dir, campo);
    if (seEscribe(x.c) && forma === 'celda' && celdaALaVista(dir, campo)) {
        // en una lista o una tabla, en su celda: la lista no se redibuja (no se corre ni pierde su lugar)
        editando = { k, dir, campo, forma, escrito: x.valor };
        dibujarCelda();
        enfocarEscrito();
        celdaALaVista(dir, campo)?.querySelector<HTMLInputElement>('.campo-input')?.select();
        return;
    }
    if (seEscribe(x.c)) {
        editando = { k, dir, campo, forma: 'fila', escrito: x.valor };
        repintar(false, { dir, campo, entrada: true });
        document.querySelector<HTMLInputElement>(`${sel(dir, campo)} .campo-input`)?.select();
        return;
    }
    editando = { k, dir, campo, forma, escrito: '' };
    repintar(false);
    // junto al valor: el de su fila en un detalle, o su celda en una lista o una tabla (sin ella, el menú caía abajo a la
    // izquierda, junto al body)
    const fila = () => document.querySelector(`${sel(dir, campo)} .campo-valor`) ?? document.querySelector(sel(dir, campo));
    const celda = () => celdaALaVista(dir, campo);
    const ancla = junto ?? (forma === 'celda' ? celda() ?? fila() : fila() ?? celda()) ?? document.body;
    const elegido = await abrirMenu(x.c, x.valor, ancla, `${x.c.nombre} de ${x.o.titulo}`, x.e.yo ?? '', x.e);
    editando = null;
    if (elegido === undefined || elegido === x.valor) { repintar(false, forma === 'fila' ? { dir, campo } : undefined); return; }
    await guardar(dir, campo, elegido, forma);
    if (forma === 'fila') document.querySelector<HTMLElement>(sel(dir, campo))?.focus({ preventScroll: true });
}

/** Lo escrito en un texto o un número: si sirve, se guarda (⏎); si no, lo dice debajo y se sigue escribiendo. */
function terminarEscrito(): void {
    const ed = editando;
    const x = ed && campoDe(ed.dir, ed.campo);
    if (!ed || !x) return;
    const v = CE.validar(x.c, ed.escrito);
    if (ed.forma === 'celda') {
        if ('problema' in v) { ed.problema = v.problema; dibujarCelda(); repintar(false); return; }
        if (v.valor === x.valor) { cancelarEscrito(false); return; }
        editando = null;
        void guardar(ed.dir, ed.campo, v.valor, 'celda');
        return;
    }
    if ('problema' in v) { ed.problema = v.problema; repintar(false, { dir: ed.dir, campo: ed.campo, entrada: true }); return; }
    editando = null;
    if (v.valor === x.valor) { repintar(false, { dir: ed.dir, campo: ed.campo }); return; }
    void guardar(ed.dir, ed.campo, v.valor, 'fila').then(() => document.querySelector<HTMLElement>(sel(ed.dir, ed.campo))?.focus({ preventScroll: true }));
}

/** Soltar lo escrito sin guardar (⎋, ⇥ o un clic afuera): queda lo de antes. `foco`: vuelve al campo. */
function cancelarEscrito(foco = true): void {
    const ed = editando;
    if (!ed) return;
    editando = null;
    if (ed.forma === 'celda' && ed.previa !== undefined) {
        // vuelve como estaba, sin redibujar la lista: el clic que la soltó sigue a donde iba
        for (const el of document.querySelectorAll<HTMLElement>(`${selCelda(ed.dir, ed.campo)}.editando`)) el.outerHTML = ed.previa;
        if (ed.problema) repintar(false);
        return;
    }
    repintar(false, foco ? { dir: ed.dir, campo: ed.campo } : undefined);
}

// ── los clics y las teclas ──

let instalado = false;

function instalar(): void {
    if (instalado || typeof document === 'undefined') return;
    instalado = true;
    // en la fase de captura: antes que el dashboard, que mandaría la acción a sus pantallas o la tomaría por un atajo
    document.addEventListener('click', alClic, true);
    document.addEventListener('keydown', alTeclear, true);
    document.addEventListener('input', alEscribir, true);
    // un clic afuera mientras se escribe deja lo de antes (no se guarda a medias)
    document.addEventListener('pointerdown', e => {
        if (!editando) return;
        const t = e.target as HTMLElement;
        if (t.closest?.('.campo-input')) return;
        const x = campoDe(editando.dir, editando.campo);
        if (x && seEscribe(x.c)) cancelarEscrito(false);
    }, true);
}

/** El objeto y el campo de un elemento (`data-de`, `data-campo`), si son de la superficie. */
function deElemento(el: HTMLElement): { dir: string; campo: string } | undefined {
    const dir = el.dataset.de ?? '', campo = el.dataset.campo ?? '';
    return dir && campo && campoDe(dir, campo) ? { dir, campo } : undefined;
}

function alClic(e: MouseEvent): void {
    const t = e.target as HTMLElement;
    if (!t?.closest || t.closest('dialog')) return;
    if (t.closest('.campo-input')) { e.stopPropagation(); return; }
    const a = t.closest<HTMLElement>('[data-accion^="campo-"]');
    const de = a && deElemento(a);
    if (!a || !de) {
        // uno que no se cambia, de un objeto de la superficie: un clic dice por qué (en el teléfono no hay globo); un
        // enlace en su valor (un dato del README, el ↓ de un lienzo) sigue de largo
        const ro = t.closest<HTMLElement>('.campo.solo-lectura[data-de], .celda.solo-lectura[data-de]');
        // la celda de una fila que no se cambia dice por qué, y el clic sigue: la fila no hace nada con él
        if (ro && sup?.objeto(ro.dataset.de ?? '') && !t.closest('a') && ro.title) { if (ro.classList.contains('campo')) e.stopPropagation(); avisar(ro.title); }
        return;
    }
    e.preventDefault();
    e.stopPropagation();
    const u = ultimo;
    switch (a.dataset.accion) {
        case 'campo-editar': void editar(de.dir, de.campo, a.classList.contains('celda') ? 'celda' : 'fila'); return;
        case 'campo-deshacer': void deshacer(); return;
        case 'campo-reintentar': case 'campo-mio':
            if (u && u.k === clave(de.dir, de.campo)) { estados.delete(u.k); void guardar(u.dir, u.campo, u.cambio.ahora, u.forma); }
            return;
        case 'campo-suyo':
            if (u && u.k === clave(de.dir, de.campo)) { estados.delete(u.k); ultimo = null; repintar(true); }
            return;
        case 'campo-actualizar': void resolver(de.dir, de.campo, 'actualizar'); return;
        case 'campo-a-proposito': void resolver(de.dir, de.campo, 'a_proposito'); return;
        case 'campo-avisar': void resolver(de.dir, de.campo, 'avisar'); return;
    }
}

function alEscribir(e: Event): void {
    const t = e.target as HTMLElement;
    if (!editando || !(t instanceof HTMLInputElement) || !t.classList.contains('campo-input')) return;
    editando.escrito = t.value;
    if (editando.problema) editando.problema = undefined;
}

function alTeclear(e: KeyboardEvent): void {
    const t = e.target as HTMLElement;
    if (!t?.closest || t.closest('dialog')) return;
    // escribiendo un texto o un número: las teclas son del campo (no atajos)
    if (t instanceof HTMLInputElement && t.classList.contains('campo-input') && editando) {
        e.stopPropagation();
        // (⏎ de un teclado que todavía compone una letra no termina)
        if (e.key === 'Enter' && e.isComposing) return;
        if (e.key === 'Enter') { e.preventDefault(); terminarEscrito(); return; }
        if (e.key === 'Escape') { e.preventDefault(); cancelarEscrito(); return; }
        if (e.key === 'Tab') { cancelarEscrito(false); return; }
        const x = campoDe(editando.dir, editando.campo);
        if (x?.c.tipo === 'numero' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
            e.preventDefault();
            const n = Number((t.value || '0').replace(',', '.'));
            if (!Number.isNaN(n)) { t.value = String(n + (e.key === 'ArrowUp' ? 1 : -1)); editando.escrito = t.value; }
        }
        return;
    }
    // ⌘Z: deshacer lo último mientras su línea se ve (no si se escribe en otra parte: ahí es del campo)
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z' && vigente()
        && !(t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t.isContentEditable)) {
        const u = vigente()!;
        if (seDeshace(u.cambio)) { e.preventDefault(); e.stopPropagation(); void deshacer(); }
        return;
    }
    // con el foco en un campo: ⏎ o espacio abren su editor; ↑ ↓ pasan al de arriba o al de abajo
    const f = t.closest<HTMLElement>('.campo[data-de][data-campo]');
    const de = f && f === t ? deElemento(f) : undefined;
    if (!f || !de || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); void editar(de.dir, de.campo, 'fila'); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); e.stopPropagation();
        const todos = [...(f.closest('.campos') ?? document).querySelectorAll<HTMLElement>('.campo[tabindex]')];
        const i = todos.indexOf(f) + (e.key === 'ArrowDown' ? 1 : -1);
        todos[Math.max(0, Math.min(todos.length - 1, i))]?.focus();
    }
}
