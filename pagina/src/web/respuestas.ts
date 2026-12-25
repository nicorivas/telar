// Los comentarios de la persona sobre las respuestas del agente del hilo que se ve (telar.respuestas; `GET|POST
// /api/hilos/comentarios`, docs/contratos.md «Los comentarios sobre las respuestas»). Se comenta como un .md en el visor,
// con la misma capa (web/comentarios.ts, `Capa`, con el origen de aquí), en las vistas del hilo que muestran sus respuestas:
//
// · en la conversación (⌥C, web/conversacion.ts), la principal: cualquier respuesta suya que se vea es un trozo de la
//   capa, con su propia fuente. Se selecciona un tramo, «comentar» junto a la selección (o la tecla c, fuera de la caja),
//   se escribe y ⌘⏎ lo guarda; en el texto queda el tramo con su fondo tenue y su número chico. Lo que escribió la
//   persona no se comenta;
// · en la lectura (⌥L, web/lectura.ts), lo mismo sobre la respuesta que se ve.
//
// La terminal (⌥T) no comenta: no tiene la fuente de las respuestas ni puede marcarlas (lo que se selecciona ahí es el
// markdown como lo dibuja Claude Code). Mientras se ve, la hoja vacía dice que se comenta en la conversación, con un
// botón que la abre.
//
// Cada vista se registra (`registrar`, un `Lector`): qué texto muestra, si se ve y si ahí se comenta. La capa toma el de
// la que se ve.
//
// La lista, en la barra de la derecha del hilo (#lado, web/lado.ts): la hoja «comentarios», siempre, en todo hilo, con su
// cuenta (los que no se entregaron, en la tinta de los comentarios). Vacía, dice en una línea cómo se comenta en la vista
// que se ve (y, si ahí no se puede, un botón a la lectura). Es la de todo el hilo, de todas sus respuestas (y de sus
// conversaciones de antes de un /relevo), en el orden de la conversación: cada uno con su número (el mismo del texto), de
// qué respuesta es, la cita corta y lo que dice; arriba de la cita, si no se entregó, «va con tu próximo mensaje», y
// entregado, tenue, cuándo. Un clic lleva a su tramo: en la conversación, si la muestra (desde la terminal, la abre); si
// no, la lectura va a su respuesta. Antes de entregarse se edita o se borra; entregado, solo se borra de la lista (el agente ya lo tiene). No se responden ni se
// resuelven: el agente contesta en la conversación.
//
//   ┌ [◎ ficha] [✎ notas] [✎ comentarios 1] … ─────┐
//   │ 1 va con tu próximo mensaje    respuesta 2   │
//   │ en «Te propongo tres caminos: …»             │
//   │ «2. Un archivo por hilo.»                    │
//   │ esto no, prefiero lo otro                    │
//   └──────────────────────────────────────────────┘
//
// Le llegan al agente con el próximo mensaje de la persona, sin que telar teclee nada: los agrega el gancho de la casilla
// (telar.casilla.para_gancho). Un agente sin ese gancho no los recibe solo: la hoja lo dice, y los lee con
// `telar hilo comentarios --leer`. En el teléfono la barra no está y la lectura no se comenta: comentar queda para el
// escritorio (lo que se comentó le llega igual al agente con el mensaje que se escriba desde el teléfono).

import { esc, fechaCorta } from '../estilo';
import { Capa, type Comentarios, type Hilo, type Origen, type Respuesta, type Texto } from './comentarios';
import type { Cuenta } from './documento-lado';
import { teclasDeBotones } from './botonera';
import { boton } from '../componentes/boton';
import * as fuente from './fuente';
import * as ui from './ui';

/** Un comentario sobre una respuesta, como lo da la API: lo de uno de un archivo, y lo de su respuesta. */
export interface HiloRespuesta extends Hilo {
    conversacion: string;
    respuesta: { id: string; inicio: string; pregunta: string; hora: string; numero: number; total: number; hallada: boolean; actual: boolean | null };
    entregado: string;
    en_camino: boolean;
}
export interface DatosRespuestas { hilo: string; maquina: string; conversacion: string; autor: string; gancho: boolean; hilos: HiloRespuesta[]; hecho: string }

/** Un mensaje de la conversación, como lo da `/api/hilos/leer`: lo que hace falta para saber cuál es una respuesta. */
export interface MensajeLeido { quien: string; id?: string; texto?: string; arnes?: boolean }

/** La respuesta de un turno: lo que el agente escribió después de su último llamado a una herramienta (si todavía no
 *  escribió nada después, lo último que dijo). La misma que lee telar.respuestas (y telar.historia.finales). */
export function finales<M extends MensajeLeido>(turno: M[]): M[] {
    const ultimaHerramienta = turno.map(m => m.quien).lastIndexOf('herramienta');
    const final = turno.slice(ultimaHerramienta + 1).filter(m => m.quien === 'agente' && m.texto);
    return final.length ? final : turno.filter(m => m.quien === 'agente' && m.texto).slice(-1);
}
/** El texto de una respuesta: el de sus mensajes, unidos por una línea en blanco (la fuente donde se ancla). */
export const textoDeFinales = (final: MensajeLeido[]): string => final.map(m => m.texto ?? '').join('\n\n');

/** Lo que muestra una vista: las respuestas (sus ids: las claves de sus trozos) de la conversación (la de ahora). */
export interface Mostrada { respuestas: Set<string>; conversacion: string }

/** Las vistas de un hilo (web/vistas-hilo.ts), como las sabe la capa: en las dos primeras se comenta. */
export type VistaComenta = 'lectura' | 'conv' | 'term';

/** Una vista de un hilo, como la ve la capa (cada una se registra al montarse): cuál es, el texto que muestra (con un
 *  trozo por respuesta, cada uno con el id de la suya de clave; null si no muestra ninguna que se comente), de qué
 *  conversación, si se ve, si ahí se comenta, y cómo ir a otra respuesta (la lectura; false si no la tiene). */
export interface Lector {
    vista: VistaComenta;
    texto(): Texto | null;
    conversacion(): string;
    visible(): boolean;
    comenta(): boolean;
    ir?(respuesta: string): boolean;
}

/** cada cuánto se relee mientras haya alguno sin entregar (para ver que se entregó); si no, la relee la barra cada 30 s.
 *  No tiene que ver con el largo de una respuesta: una se comenta entera, en todas las vistas */
const CADA = 4000;

let hoja: HTMLElement | undefined;
let avisoEl: HTMLElement | undefined;
let listaEl: HTMLElement | undefined;
let clave = '', hilo = '', maquina = '';
let capa: Capa | undefined;
let datos: DatosRespuestas | undefined;
let firma = '';
let cuenta: Cuenta = { n: null };
let mostrada: Mostrada | undefined;
/** la vista que la capa tomó la última vez, y lo que la hoja vacía decía entonces (para repintarla si cambia) */
let usado: Lector | undefined;
let dichaVacia = '';
/** a qué comentario ir cuando la lectura muestre su respuesta (un clic en la lista con la lectura en otra respuesta) */
let pendiente: { id: string; respuesta: string } | undefined;
let pedir: () => void = () => {};
let alCambiar: () => void = () => {};
let abrirVista: (v: 'lectura' | 'conv') => void = () => {};
/** las vistas montadas, por hilo (`hilo\0máquina`) y por vista */
const lectores = new Map<string, Map<VistaComenta, Lector>>();
const llave = (h: string, m: string) => `${h}\0${m}`;
/** la vista del hilo de la barra que se ve (una a la vez) */
const lector = (): Lector | undefined => [...lectores.get(llave(hilo, maquina))?.values() ?? []].find(l => l.visible());

const deHilo = (h: Hilo) => h as HiloRespuesta;
/** lo que, si cambia, se vuelve a pintar: los comentarios y si su agente los recibe solo */
const firmaDe = (d: DatosRespuestas) => JSON.stringify([d.gancho, d.hilos]);
const sinEntregar = (h: HiloRespuesta) => !h.entregado;

/** Lo que dice su estado en la lista: entregado (cuándo), en camino o va con el próximo mensaje. */
export function estadoDe(h: HiloRespuesta): { clase: string; texto: string } {
    if (h.entregado) return { clase: 'entregado', texto: `entregado ${fechaCorta(h.entregado)}` };
    if (h.en_camino) return { clase: 'camino', texto: 'en camino' };
    return { clase: 'va', texto: 'va con tu próximo mensaje' };
}

/** De qué respuesta es, corto: su número en la conversación de ahora, o que es de otra. */
export function dondeDe(h: HiloRespuesta): string {
    const r = h.respuesta;
    if (!r.actual) return 'conversación anterior';
    return r.hallada ? `respuesta ${r.numero}` : 'ya no está';
}

/** La cuenta de la pestaña: los que no se entregaron, en la tinta; si no, cuántos hay, tenue. */
export function cuentaDe(hilos: HiloRespuesta[], gancho = true): Cuenta {
    const van = hilos.filter(sinEntregar).length;
    const sin = gancho ? '' : '\nsu agente no los recibe solo: que corra `telar hilo comentarios --leer`';
    return { n: van || hilos.length || null, tinta: van > 0,
        ayuda: (van ? `${van} ${van === 1 ? 'va' : 'van'} con tu próximo mensaje al agente`
            : hilos.length ? 'comentarios sobre sus respuestas, entregados' : 'comentarios sobre sus respuestas: ninguno')
            + `\ncomentar: en la conversación (⌥C) o la lectura (⌥L), selecciona lo que respondió el agente y «comentar»${sin}` };
}

/** El origen de la capa: los comentarios del hilo que se ve, y lo que la lectura muestra. */
function origen(): Origen {
    const leerJson = async (r: Response): Promise<Respuesta> => {
        const j = await r.json() as DatosRespuestas & { detail?: unknown };
        if (!r.ok) return { error: typeof j.detail === 'string' ? j.detail : `la API respondió ${r.status}` };
        datos = j; firma = firmaDe(j);
        pintarAviso();
        return { datos: j as unknown as Comentarios };
    };
    const de = { hilo, maquina };
    return {
        leer: async () => leerJson(await fetch(`/api/hilos/comentarios?hilo=${encodeURIComponent(de.hilo)}${de.maquina ? `&maquina=${encodeURIComponent(de.maquina)}` : ''}`, { cache: 'no-store' })),
        mandar: async p => {
            const trozo = String(p.trozo ?? '');
            const pedido = p.accion === 'comentar'
                ? { accion: 'comentar', conversacion: mostrada?.conversacion ?? '', respuesta: trozo, texto: p.texto,
                    inicio: p.inicio, fin: p.fin, cita: p.cita, antes: p.antes, despues: p.despues }
                : { accion: p.accion, id: p.hilo, texto: p.texto ?? '' };
            return leerJson(await fetch('/api/hilos/comentarios', { method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ ...de, ...pedido }) }));
        },
        enTexto: h => trozoDe(deHilo(h)) !== undefined,
        trozo: h => trozoDe(deHilo(h)),
        ir: h => ir(deHilo(h)),
        vaciaHtml: () => htmlVacia(lector()),
        ...como(() => datos?.gancho ?? true),
    };
}

/** En qué trozo de lo que se ve está un comentario: el de su respuesta, si la vista la muestra (de su conversación). */
function trozoDe(h: HiloRespuesta): string | undefined {
    return mostrada && h.respuesta.hallada && h.conversacion === mostrada.conversacion && mostrada.respuestas.has(h.respuesta.id)
        ? h.respuesta.id : undefined;
}

/** Cómo se comenta en cada vista que comenta, en una frase. */
export const COMO: Record<'lectura' | 'conv', string> = {
    conv: 'selecciona lo que respondió el agente y aprieta «comentar», junto a la selección (o c)',
    lectura: 'selecciona un tramo de la respuesta y aprieta «comentar», junto a la selección (o c)',
};

/** La hoja vacía: ninguno todavía, y cómo se comenta en la vista que se ve; si ahí no se comenta (la terminal, o una
 *  vista sin una respuesta que comentar), que se comenta en la conversación, con un botón que la abre. */
export function htmlVacia(l: Lector | undefined): string {
    const llega = 'Le llega con tu próximo mensaje.';
    if (l?.comenta() && l.vista !== 'term') return `<p class="nada coment-vacia">Ninguno todavía. ${esc(mayuscula(COMO[l.vista]))}. ${llega}</p>`;
    const aqui = l?.vista === 'term' ? 'En la terminal no se comenta: en' : l ? 'Aquí no hay una respuesta que comentar: en' : 'En';
    return `<p class="nada coment-vacia">Ninguno todavía. ${aqui} la conversación (⌥C), ${esc(COMO.conv)}. ${llega}</p>`
        + (l?.vista === 'conv' ? '' : `<div class="coment-ir">${boton({ texto: 'abrir la conversación', tecla: '⌥C', datos: { resp: 'conv' } })}</div>`);
}
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Lo que cambia de la capa para las respuestas (sin de dónde salen): cómo se dicen, el orden (el de la conversación, que
 *  ya trae la API), y que solo se editan o se borran. */
function como(gancho: () => boolean): Partial<Origen> {
    return {
        ordenar: hs => hs,
        estado: h => estadoDe(deHilo(h)),
        donde: h => dondeDe(deHilo(h)),
        sobre: h => { const r = deHilo(h).respuesta; return r.inicio ? `en «${r.inicio}»` : ''; },
        acciones: 'respuesta',
        editable: h => { const x = deHilo(h); return !x.entregado && !x.en_camino; },
        cuenta: hs => cuentaDe(hs as HiloRespuesta[], gancho()),
        vacia: `ninguno todavía. Para comentar, ${COMO.conv}. Le llega con tu próximo mensaje.`,
        pide: 'qué quieres decirle de esto (le llega con tu próximo mensaje)',
        noEsta: 'no encuentro eso en la respuesta: selecciona un poco menos, o solo texto de una respuesta del agente',
    };
}

/** El aviso de arriba de la hoja si el agente no los recibe solo (sin el gancho de telar), con alguno sin entregar. */
function htmlAviso(d: DatosRespuestas | undefined): string {
    return d && !d.gancho && d.hilos.some(sinEntregar)
        ? 'su agente no los recibe con tu próximo mensaje (no tiene el gancho de telar): que corra <code>telar hilo comentarios --leer</code>, o díselo'
        : '';
}

/** Una muestra para el catálogo (/componentes): la hoja con esos comentarios y, si se da `texto`, la respuesta con sus
 *  marcas; `abierto`, el que se ve entero. Con la capa de verdad, sobre elementos sueltos: nada se pide ni se guarda. */
export function muestra(d: DatosRespuestas, o: { abierto?: string; texto?: { fuente: string; respuesta: string } } = {}): { hoja: string; texto: string } {
    const lista = document.createElement('div');
    const cont = document.createElement('div');
    cont.className = 'respuesta prosa-md';
    const visor = document.createElement('div');
    visor.appendChild(cont);
    if (o.texto) cont.innerHTML = fuente.dibujar(o.texto.fuente, { saltos: true });
    const enEsta = (h: Hilo) => !!o.texto && deHilo(h).respuesta.id === o.texto.respuesta && deHilo(h).conversacion === d.conversacion;
    const c = new Capa({ visor, cuerpo: visor, contenido: cont, ruta: '', fuente: o.texto?.fuente ?? '', md: true, lista, markdown: t => ui.markdown(t),
        origen: { leer: async () => ({ datos: d as unknown as Comentarios }), mandar: async () => ({ error: 'es una muestra' }),
            enTexto: enEsta, trozo: h => (enEsta(h) ? '' : undefined),
            ...como(() => d.gancho) },
        lado: { mostrar() {}, cuenta() {}, decidir() {} } });
    c.aplicar(d as unknown as Comentarios);
    if (o.abierto) c.abrir(o.abierto, 'texto');
    c.soltar();
    const aviso = htmlAviso(d);
    return { hoja: (aviso ? `<p class="coment-aviso">${aviso}</p>` : '') + `<div class="coment-lista">${lista.innerHTML}</div>`, texto: cont.innerHTML };
}

/** Un clic en uno que no está en lo que se ve: a su respuesta. Desde la terminal (o sin vista), a la conversación; si no
 *  la muestra (es más vieja que sus últimos turnos), a la lectura, que va a ella. */
function ir(h: HiloRespuesta): void {
    if (!h.respuesta.actual || !h.respuesta.hallada) {
        ui.estado(h.respuesta.actual ? 'su respuesta ya no está en la conversación: queda su cita' : 'es de una conversación anterior del hilo: queda su cita');
        return;
    }
    const l = lector();
    pendiente = { id: h.id, respuesta: h.respuesta.id };
    // en una vista que comenta, se resuelve ahí (lo que vuelve a pasar por ponerTexto); si no, se abre la conversación, y
    // al verse, avisa
    if (l && l.vista !== 'term') ponerTexto();
    else abrirVista('conv');
}

/** Lo de arriba de la lista: si su agente no los recibe solo, cómo los lee. */
function pintarAviso(): void {
    if (!avisoEl) return;
    const aviso = htmlAviso(datos);
    avisoEl.hidden = !aviso;
    avisoEl.innerHTML = aviso;
}

function nuevaCapa(): void {
    capa?.soltar();
    capa = undefined;
    datos = undefined; firma = ''; mostrada = undefined; pendiente = undefined;
    cuenta = { n: null };
    usado = undefined; dichaVacia = '';
    if (!listaEl || !hilo) return;
    const vacio = document.createElement('div');
    capa = new Capa({ visor: vacio, cuerpo: vacio, contenido: vacio, ruta: '', fuente: '', md: true, lista: listaEl,
        markdown: t => ui.markdown(t), origen: origen(),
        lado: { mostrar: () => pedir(), cuenta: c => { cuenta = c; alCambiar(); }, decidir: () => {} } });
    ponerTexto();
}

/** La capa toma lo que muestra la vista del hilo que se ve (si se comenta ahí) y, si había adónde ir, va. La hoja vacía
 *  dice cómo se comenta en ella. */
function ponerTexto(): void {
    if (!capa) return;
    const l = lector();
    usado = l;
    const t = l?.comenta() ? l.texto() : null;
    const conv = t ? l!.conversacion() : '';
    mostrada = t && conv ? { conversacion: conv, respuestas: new Set((t.trozos ?? []).map(x => x.clave)) } : undefined;
    capa.documento(mostrada ? t : null);
    // lo que dice la hoja vacía es de la vista que se ve, y de si ahí hay qué comentar: si cambió, se repinta
    const vacia = htmlVacia(l);
    if (vacia !== dichaVacia && !capa.lista().length && !capa.ocupada()) capa.repintar();
    dichaVacia = vacia;
    // un clic en uno de otra respuesta: con la vista leída, a su tramo; si no lo muestra, la lectura va a su respuesta
    // (lo que vuelve a pasar por aquí, ya en ella), y la conversación pasa a la lectura
    if (!pendiente || !mostrada || !l) return;
    const p = pendiente;
    if (mostrada.respuestas.has(p.respuesta)) {
        pendiente = undefined;
        if (capa.lista().some(h => h.id === p.id)) capa.abrir(p.id, 'lista');
        return;
    }
    if (l.vista === 'conv') { abrirVista('lectura'); return; }
    pendiente = undefined;
    if (l.ir?.(p.respuesta) && mostradaDe(l)?.has(p.respuesta)) { pendiente = p; ponerTexto(); return; }
    ui.estado('esa respuesta es más vieja que las que lee la lectura (las últimas 20): queda su cita');
}

const mostradaDe = (l: Lector): Set<string> | undefined => { const t = l.texto(); return t ? new Set((t.trozos ?? []).map(x => x.clave)) : undefined; };

// ── lo que usa la barra (web/lado.ts) ──

/** La hoja: la arma la barra una vez; aquí se llena. */
export function montarEn(el: HTMLElement): void {
    hoja = el;
    el.innerHTML = '<p class="coment-aviso" hidden></p><div class="coment-lista"></div>';
    avisoEl = el.querySelector<HTMLElement>('.coment-aviso')!;
    listaEl = el.querySelector<HTMLElement>('.coment-lista')!;
    teclasDeBotones(el);
    // el botón de la hoja vacía: a la conversación, donde se comenta
    el.addEventListener('click', e => {
        if ((e.target as HTMLElement).closest('[data-resp="conv"]')) { e.preventDefault(); abrirVista('conv'); }
    });
    // mientras haya alguno sin entregar, se relee seguido: el que se entrega se ve al tiro
    setInterval(() => {
        if (clave && !document.hidden && datos?.hilos.some(sinEntregar)) void releer();
    }, CADA);
    // ⎋ en la hoja cierra el abierto (o la caja de uno nuevo); las teclas de lo que se escribe no llegan a la página
    el.addEventListener('keydown', e => {
        if (e.key === 'Escape' && capa?.cerrarTarjeta()) { e.preventDefault(); e.stopPropagation(); return; }
        if ((e.target as HTMLElement).closest('textarea') && !e.metaKey && !e.ctrlKey) e.stopPropagation();
    });
}

/** La barra abre su hoja (al comentar, o un clic en un tramo). */
export function alPedir(f: () => void): void { pedir = f; }
/** La cuenta cambió: la pestaña se redibuja. */
export function alCambiarCuenta(f: () => void): void { alCambiar = f; }
/** Cómo se abre otra vista del hilo que se ve (app.ts): la conversación (desde la hoja vacía, o un clic en uno desde la
 *  terminal) o la lectura (uno más viejo que lo que muestra la conversación). */
export function alAbrirVista(f: (v: 'lectura' | 'conv') => void): void { abrirVista = f; }

/** La pestaña: cuántos (los sin entregar, en la tinta). */
export function cuentaPestana(): Cuenta { return cuenta; }

/** Si la pestaña va: en todo hilo, como «notas» (vacía, dice cómo se comenta). */
export function hay(): boolean { return !!capa; }

/** El hilo que se ve cambió (o se relee: `que` igual). Relee si no se está escribiendo en la hoja. */
export async function cargar(que: string, h: string, m: string): Promise<void> {
    if (que !== clave) {
        clave = que; hilo = h; maquina = m;
        nuevaCapa();
        if (!clave) { alCambiar(); return; }
        await capa?.cargar();
        alCambiar();
        return;
    }
    // otra vista del mismo hilo se mostró: la capa la toma
    if (lector() !== usado) ponerTexto();
    await releer();
}

/** Relee y, si algo cambió (se entregó, otro lo editó), lo pinta: no mientras se escribe uno. */
async function releer(): Promise<void> {
    if (!capa || capa.ocupada()) return;
    const c = capa;
    try {
        const r = await fetch(`/api/hilos/comentarios?hilo=${encodeURIComponent(hilo)}${maquina ? `&maquina=${encodeURIComponent(maquina)}` : ''}`, { cache: 'no-store' });
        if (!r.ok || c !== capa || c.ocupada()) return;
        const j = await r.json() as DatosRespuestas;
        if (firmaDe(j) === firma) return;
        datos = j; firma = firmaDe(j);
        pintarAviso();
        c.aplicar(j as unknown as Comentarios);
    } catch { /* sin conexión: la próxima vuelta */ }
}

// ── lo que usan las vistas (web/lectura.ts, web/conversacion.ts, web/terminal.ts) ──

/** Una vista se monta (o se cierra: `null`, con cuál). */
export function registrar(h: string, m: string, l: Lector | null, vista: VistaComenta = l?.vista ?? 'lectura'): void {
    const k = llave(h, m);
    const de = lectores.get(k) ?? new Map<VistaComenta, Lector>();
    if (l) de.set(l.vista, l); else de.delete(vista);
    if (de.size) lectores.set(k, de); else lectores.delete(k);
    if (h === hilo && m === maquina) ponerTexto();
}

/** Una vista de un hilo dibujó otra cosa, se mostró o se escondió: la capa lo toma si es el hilo de la barra. */
export function avisar(h: string, m: string): void {
    if (h === hilo && m === maquina) ponerTexto();
}

/** La tecla c en la lectura o la conversación: comentar lo seleccionado. */
export function comentarSeleccion(): boolean { return capa?.comentarSeleccion() ?? false; }

/** ⎋ en la lectura: cierra lo abierto en la hoja, si hay. */
export function cerrarTarjeta(): boolean { return capa?.cerrarTarjeta() ?? false; }

export const _prueba = { hojaEl: () => hoja, capa: () => capa };
