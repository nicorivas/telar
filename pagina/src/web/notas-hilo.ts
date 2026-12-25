// Las notas del hilo que se ve: lo que conviene recordar de su conversación — una decisión, un dato, un pendiente, una
// idea (telar.notas_hilo; `GET|POST|PATCH|DELETE /api/hilos/notas`, docs/notas-del-hilo.md). Las escribe la persona en la
// caja de abajo, o se las deja un hilo o un agente (`telar nota "…"`). Son memoria para ella, a la vista junto a la
// terminal: una pestaña de la barra de la derecha (#lado, web/lado.ts: «notas», con su ícono, su cuenta y el punto de lo
// nuevo); en el teléfono, donde esa barra no está, una ventana que abre su botón de la barra del hilo (o ⌥B).
//
//   ┌ [◎ ficha] [✎ notas 4•] [⌗ códigos] … ────────┐  la pestaña: cuántas a la vista, y el punto violeta si un hilo o un
//   │ ▸ MANDADAS COMO PROMPT                 2     │  agente dejó alguna que no has visto
//   │ AYER                                         │  arriba, plegadas, las que ya se mandaron como prompt; después, por
//   │ ◉ Decidimos dejar la migración para el       │  día, en el orden en que se escribieron: el texto entero, con sus
//   │   lunes: primero cerrar las pruebas.         │  líneas, en una tarjeta (componentes/tarjeta.ts); debajo, tenue,
//   │   tú · 18:05                                 │  quién y cuándo — la persona tenue, un hilo en azul y un agente en
//   │ HOY                                          │  violeta, cada uno con su ícono (nunca otro tamaño) —, si sale al
//   │ ⬡ Quedó agendada la revisión del jueves.     │  terminar el turno (◷) o es nueva (●), y sus acciones: ▷
//   │   ⬡ asistente · 10:31        ● nueva ▷ ✎ ⧉ ✕  │  mandarla como prompt, ✎ editarla en la caja, ⧉ copiarla, ✕ borrarla
//   │ ─────────────────────────────────────────────│
//   │ guardada 11:42                               │  la caja: la barra de mensaje de la casa (componentes/mensaje.ts, sus
//   │ anota algo de esta conversación…        [✓]  │  clases y su dibujo, sin su destino ni sus manejadores); lo escrito
//   └──────────────────────────────────────────────┘  se guarda solo (en el estado de la máquina del hilo, no en el
//                                                     navegador: sobrevive a una recarga y se ve desde el teléfono)
//
// En la caja, ⏎ la anota (la deja en la lista y la caja queda para otra) y ⇧⏎ es otra línea, la regla de la casa para lo
// que se escribe en una fila; ⌥⏎ la deja escrita en la entrada de Claude Code de su hilo, sin ⏎, y ⌘⏎ se la envía. Con el
// teclado de la pantalla (el teléfono), ⏎ es otra línea y se anota con su ícono (web/mensaje-campo.ts). Una nota
// a medio escribir no sale en la lista hasta que se anota (ya está guardada): no se repite arriba lo que se escribe abajo.
//
// Mandar una como prompt es una acción sobre cualquier nota (▷: un menú con dejarla escrita o enviarla, o, si su agente
// trabaja, que salga cuando termine su turno; ⌥ y clic la deja, ⌘ y clic la envía). Mandada, no se borra: pasa a las
// mandadas. Si el agente trabaja (o te pregunta algo) no se mezcla con su turno; en espera, sale sola al terminar el turno
// (lo hace telar, aunque la página esté cerrada).
//
// Las de un hilo o un agente llegan nuevas: la pestaña lo dice con su punto, y la fila del hilo en la lista, en violeta.
// Al verlas (la hoja a la vista) dejan de serlo para telar; aquí siguen marcadas mientras no se deje el hilo.
//
// Lo que se escribe en la caja no llega a los atajos del dashboard ni a la terminal (⌘ y ⌃ sí: ⌘K); ⎋ la suelta.
//
// Un ensayo sin notas de verdad: `window.telar.ensayoNotas()` (también `vacia` y `trabajando`) pone en la hoja del hilo
// que se ve unas de juguete, en memoria: nada de lo que se haga con ellas sale de la página (para medirla y fotografiarla).

import * as cli from '../cli';
import { esc } from '../estilo';
import { accion, item, type Pieza } from '../componentes/item';
import { tarjeta } from '../componentes/tarjeta';
import { maquinaDe } from './codigos';
import { I, C } from './iconos';
import { modelo } from '../modelo';
import * as modos from './modos';
import * as recarga from './recarga';
import * as ui from './ui';
import { copiarEnElGesto } from './portapapeles';
import { conTeclas, enterEnvia, tactil } from './mensaje-campo';
import { propia } from './teclado';

/** cada cuánto se relee la lista mientras se ve (lo que cambió en otro lado: el teléfono, la CLI, un agente, lo que salió solo) */
const CADA = 15 * 1000;
/** cuánto se espera después de la última tecla para guardar */
const GUARDAR_TRAS = 600;
/** hasta cuántas líneas crece la caja (las de la barra de mensaje, --mensaje-lineas) */
const LINEAS = 8;
/** cuánto tiene que estar a la vista la hoja para que lo nuevo cuente como visto (no al pasar por ella: al abrir un hilo,
 *  la barra muestra las notas un momento, hasta que llega la ficha de su agente) */
const VER_TRAS = 1200;

let clave = '';
let hilo = '', maquina = '';
/** todas las del hilo, en el orden en que se crearon (las mandadas también) */
let lista: cli.JsonNotaHilo[] = [];
let ocupado = '';
let leida = 0;
let cargado = false;
let error = '';
/** La nota que está en la caja: su id ("" mientras lo escrito no se guarda: una nueva), y si nació en la caja (no se ve
 *  en la lista hasta anotarla). Un objeto, y uno nuevo cada vez que la caja pasa a otra (nueva, editar otra, mandarla,
 *  otro hilo): lo que se guarda aparte sabe a cuál va, aunque la caja ya tenga otra, y una nueva que se está creando
 *  recibe su id ahí. */
interface Ranura { id: string; nueva: boolean }
let ranura: Ranura = { id: '', nueva: true };
/** lo último guardado de lo que está en la caja: si la caja dice otra cosa, falta guardar */
let guardado = '';
let estado = '';
/** las que llegaron nuevas y se vieron ahora: siguen marcadas mientras no se deje el hilo */
const resaltadas = new Set<string>();
/** las mandadas, desplegadas */
let verMandadas = false;
/** lo que dicen de este hilo los números de la lista de hilos (cuántas, cuántas nuevas): si cambian, se relee */
let foto = '';
/** lo que se estaba editando en cada hilo, al dejarlo: al volver, la caja sigue en la misma */
const editandoEn = new Map<string, Ranura>();
let cola: Promise<unknown> = Promise.resolve();
let espera = 0;
const raices = new Set<HTMLElement>();

/** Lo que abre la pestaña de las notas (la pone web/lado.ts): ⌥B, ⌘K y el botón de la barra del hilo pasan por aquí. */
let pedir: () => void = () => undefined;
export function alPedir(f: () => void): void { pedir = f; }

const vivas = (): cli.JsonNotaHilo[] => lista.filter(n => !n.mandada);
/** Cuántas tiene a la vista el hilo que se ve (sin las mandadas). */
export const cuantos = (): number => vivas().length;
/** Cuántas de un hilo o un agente no ha visto la persona. */
export const nuevas = (): number => vivas().filter(n => n.nueva).length;
/** El hilo que se ve, si hay uno. */
export const deHilo = (): string => hilo;
/** La persona abrió la pestaña: las nuevas quedan vistas, si la deja a la vista un momento. */
export function visto(): void { programarVistas(); }
/** La pestaña se ve: la caja, que estaba escondida, se mide de nuevo, la lista va a lo último (escondida no tenía alto
 *  donde ir) y lo nuevo queda visto. */
export function alMostrar(): void { const c = campoDe(); if (c) crecer(c); alFinal(); visto(); }

/** Cada lista, a lo último (lo más nuevo está abajo), en el próximo cuadro: cuando ya tiene su alto. */
function alFinal(): void {
    requestAnimationFrame(() => { for (const r of raices) { const l = r.querySelector<HTMLElement>('.nh-lista'); if (l) l.scrollTop = l.scrollHeight; } });
}

// ── cómo se dice cada cosa ────────────────────────────────────────────────────

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const fechaDe = (iso = ''): Date | undefined => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? undefined : d; };
const hora = (iso = ''): string => /T(\d\d:\d\d)/.exec(iso)?.[1] ?? '';
const mismoDia = (a: Date, b: Date): boolean => a.toDateString() === b.toDateString();

/** «hoy», «ayer» o «lun 1 dic»; "" si no se sabe. */
function dia(iso = ''): string {
    const d = fechaDe(iso);
    if (!d) return '';
    const hoy = new Date();
    if (mismoDia(d, hoy)) return 'hoy';
    if (mismoDia(d, new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 1))) return 'ayer';
    return `${DIAS[d.getDay()]} ${d.getDate()} ${MESES[d.getMonth()]}`;
}

/** «10:31» si es de hoy; «ayer 10:31», «2 dic 10:31». */
function cuando(iso = ''): string {
    const d = dia(iso);
    return d === 'hoy' ? hora(iso) : [d.replace(/^\S+ (?=\d)/, ''), hora(iso)].filter(Boolean).join(' ');
}

/** Quién la dejó: su ícono, su nombre y su tinta (la persona tenue, un hilo en azul, un agente en violeta: los de ⌘K y la
 *  barra de mensaje). */
function autor(n: cli.JsonNotaHilo): { icono: string; nombre: string; color: string; tono: 'tenue' | 'agente' | 'remoto'; dice: string; clase: string } {
    const a = n.autor || 'persona';
    if (a.startsWith('agente:')) {
        const k = a.slice(7);
        return { icono: I.agente, nombre: k, color: C.agente, tono: 'agente', dice: `la dejó el agente ${k}`, clase: 'de-agente' };
    }
    if (a.startsWith('hilo:')) {
        const h = a.slice(5);
        return { icono: I.lleno, nombre: h, color: C.ir, tono: 'remoto', dice: h === hilo ? `la dejó el agente de este hilo («${h}»)` : `la dejó el hilo «${h}»`, clase: 'de-hilo' };
    }
    return { icono: I.persona, nombre: 'tú', color: '', tono: 'tenue', dice: 'la escribiste tú', clase: 'de-persona' };
}

const primeraLinea = (t: string): string => t.split('\n').find(l => l.trim())?.trim() ?? '';

// ── el dibujo ─────────────────────────────────────────────────────────────────

/** Una nota, en su tarjeta: el texto entero; debajo quién, cuándo, si espera o es nueva, y sus acciones. */
function htmlNota(n: cli.JsonNotaHilo): string {
    const a = autor(n);
    const mandada = !!n.mandada;
    const nueva = !mandada && (!!n.nueva || resaltadas.has(n.id));
    const editada = n.editado && n.creado && n.editado.slice(0, 16) !== n.creado.slice(0, 16) ? ` · editada ${cuando(n.editado)}` : '';
    const datos: Pieza[] = [
        // su ícono va al inicio, junto al texto: aquí, su nombre en su tinta
        { texto: a.nombre, tono: a.tono, ayuda: `${a.dice}${n.autor && n.autor !== 'persona' ? ` (${n.autor})` : ''}` },
        { texto: `${mandada ? cuando(n.creado) : hora(n.creado) || cuando(n.creado)}${editada}`, tono: 'tenue',
            ayuda: `escrita ${n.creado?.replace('T', ' ') ?? ''}${n.editado && n.editado !== n.creado ? ` · editada ${n.editado.replace('T', ' ')}` : ''}` },
        ...mandada ? [{ texto: `${n.como === 'enviado' ? 'enviada' : 'dejada en su entrada'} ${cuando(n.mandada)}`, tono: 'tenue' as const }] : [],
    ];
    const aviso: Pieza | undefined = n.al_terminar
        ? { icono: I.reloj, texto: 'al terminar', tono: 'atencion', ayuda: `sale como prompt cuando su agente termine el turno${n.al_terminar === 'enviar' ? ', con ⏎' : ', sin ⏎'}: clic para que no` }
        : nueva ? { circulo: { tam: 'punto', lleno: 1 }, texto: 'nueva', tono: 'agente', ayuda: `${a.dice}, y no la habías visto` } : undefined;
    const acciones = [
        accion({ accion: 'nh-mandar', id: n.id, icono: I.enviar, tono: 'acento', ayuda: `mandarla como prompt a «${hilo}»: dejarla escrita en su entrada, enviarla o que salga al terminar su turno (⌥ y clic: dejarla; ⌘ y clic: enviarla)` }),
        mandada ? '' : accion({ accion: 'nh-editar', id: n.id, icono: I.editar, ayuda: 'editarla en la caja' }),
        accion({ accion: 'nh-copiar', id: n.id, icono: I.copiar, ayuda: 'copiarla' }),
        accion({ accion: 'nh-borrar', id: n.id, icono: I.descartar, peligro: true, ayuda: 'borrarla (pregunta antes)' }),
    ].join('');
    return tarjeta({
        id: n.id, holgada: true, activa: n.id === ranura.id && !ranura.nueva, apagada: mandada || !n.texto.trim(),
        clases: ['nh-nota', a.clase, nueva ? 'nueva' : '', n.al_terminar ? 'espera' : ''],
        inicio: [{ icono: a.icono, tono: a.tono, ayuda: a.dice }],
        tituloHtml: n.texto.trim() ? esc(n.texto.replace(/\s+$/, '')) : '(vacía)',
        datos, aviso,
        meta: { html: `<span class="nh-acciones">${acciones}</span>` },
    });
}

/** La lista: arriba, plegadas, las mandadas; después las demás por día, en el orden en que se escribieron. */
function htmlLista(): string {
    if (error && !lista.length) return `<div class="falla nh-vacio">${esc(error)}</div>`;
    const enCaja = (n: cli.JsonNotaHilo) => n.id === ranura.id && ranura.nueva;
    const aLaVista = vivas().filter(n => !enCaja(n));
    const mandadas = lista.filter(n => n.mandada);
    const h: string[] = [];
    if (mandadas.length) {
        h.push(item({ variante: 'cabecera', accion: 'nh-mandadas', titulo: 'mandadas como prompt', clases: ['nh-grupo'],
            inicio: [{ icono: verMandadas ? I.abierto : I.plegado }], meta: { texto: String(mandadas.length) },
            ayuda: verMandadas ? 'plegarlas' : 'las que ya se mandaron como prompt a su hilo: siguen aquí, por si hacen falta otra vez' }));
        if (verMandadas) h.push(...[...mandadas].sort((a, b) => (b.mandada ?? '').localeCompare(a.mandada ?? '')).map(htmlNota));
    }
    if (!aLaVista.length && cargado) {
        h.push('<p class="nh-vacio">Lo que conviene recordar de esta conversación: una decisión, un dato, un pendiente. Lo anotas'
            + ' aquí abajo, o te lo deja un hilo o un agente (<code>telar nota</code>). Cualquiera se le puede mandar después como prompt.</p>');
        return h.join('');
    }
    let antes = '';
    for (const n of aLaVista) {
        const d = dia(n.creado);
        if (d !== antes) { h.push(item({ variante: 'cabecera', titulo: d || 'sin fecha', clases: ['nh-dia'] })); antes = d; }
        h.push(htmlNota(n));
    }
    return h.join('');
}

/** Sobre la caja, en una línea (lo que no cabe, con «…» y entero al pasar el mouse): cómo está su agente, si importa
 *  para mandar, y si lo escrito se guardó o qué se está editando. */
function htmlEstado(): string {
    const turno = ocupado === 'trabajando' ? 'trabajando: lo mandado sale al terminar'
        : ocupado === 'espera' ? 'te pregunta algo: lo mandado espera' : '';
    const n = ranura.id && !ranura.nueva ? lista.find(x => x.id === ranura.id) : undefined;
    const editando = n ? conTeclas(`editando la de ${cuando(n.creado)}`, '⏎ listo') : '';
    const partes = [editando, estado, turno].filter(Boolean);
    const ayuda = ocupado === 'trabajando' ? 'su agente está trabajando: lo que le mandes como prompt sale cuando termine su turno'
        : ocupado === 'espera' ? 'su agente te está preguntando algo: lo que le mandes como prompt espera a que le contestes' : '';
    return partes.length ? `<span class="mensaje-dijo-como"${ayuda ? ` title="${esc(ayuda)}"` : ''}>${esc(partes.join(' · '))}</span>` : '';
}

/** El esqueleto de una raíz: la lista y, abajo, la caja (la barra de mensaje de la casa, sin destino). */
function armar(raiz: HTMLElement): void {
    raiz.classList.add('notas-hilo');
    raiz.innerHTML = '<div class="nh-lista"></div>'
        + '<div class="mensaje nh-escribir"><div class="mensaje-dijo nh-estado" role="status" hidden></div><div class="mensaje-fila">'
        + `<textarea class="mensaje-campo nh-campo" rows="1" spellcheck="true" aria-label="${tactil() ? 'una nota: su ícono la anota'
            : 'una nota: ⏎ la anota, ⇧⏎ otra línea, ⌥⏎ la deja en la entrada de su hilo, ⌘⏎ se la envía'}"`
        + ' placeholder="anota algo de esta conversación… (⌥B)"></textarea>'
        + `<a class="mensaje-enviar nh-anotar" data-accion="nh-anotar" role="button" tabindex="0" aria-label="anotarla" title="anotarla (⏎) · ⇧⏎ otra línea · ⌥⏎ dejarla en la entrada de su hilo · ⌘⏎ enviársela"><span class="i">${I.hecha}</span></a>`
        + '</div></div>';
}

const campoDe = (): HTMLTextAreaElement | null => {
    for (const r of raices) { const c = r.querySelector<HTMLTextAreaElement>('.nh-campo'); if (c && r.isConnected) return c; }
    return null;
};

/** Si alguna raíz está a la vista: la hoja abierta de la barra, o la ventana del teléfono. */
const aLaVista = (): boolean => document.visibilityState !== 'hidden'
    && [...raices].some(r => r.isConnected && !r.closest('[hidden]'));

function crecer(c: HTMLTextAreaElement): void {
    // sin dibujar (plegada, en otra pestaña) no tiene alto que medir: el de su CSS, hasta que se vea
    if (!c.isConnected || !c.getClientRects().length) { c.style.height = ''; return; }
    c.style.height = 'auto';
    const alto = parseFloat(getComputedStyle(c).lineHeight) || 17;
    c.style.height = `${Math.min(c.scrollHeight, alto * LINEAS)}px`;
}

/** Redibuja todo menos lo escrito en la caja. Con `alFinal`, la lista se va a lo último (lo recién anotado). */
function pintar(alFinal = false): void {
    for (const r of raices) {
        if (!hilo) continue;
        const lis = r.querySelector<HTMLElement>('.nh-lista'), est = r.querySelector<HTMLElement>('.nh-estado'),
            anotar = r.querySelector<HTMLElement>('.nh-anotar'), campo = r.querySelector<HTMLTextAreaElement>('.nh-campo');
        const l = htmlLista(), e = htmlEstado();
        if (est && est.innerHTML !== e) { est.innerHTML = e; est.hidden = !e; }
        if (lis && lis.dataset.html !== l) {
            const abajo = lis.scrollHeight - lis.scrollTop - lis.clientHeight < 8;
            lis.innerHTML = l; lis.dataset.html = l;
            if (alFinal || abajo) lis.scrollTop = lis.scrollHeight;
        }
        anotar?.classList.toggle('listo', !!campo?.value.trim());
        if (campo) crecer(campo);
    }
    window.dispatchEvent(new CustomEvent('telar:notas-hilo', { detail: { hilo, cuantos: cuantos(), nuevas: nuevas() } }));
}

function ponerEnLaCaja(texto: string): void {
    for (const r of raices) {
        const c = r.querySelector<HTMLTextAreaElement>('.nh-campo');
        if (c) { c.value = texto; crecer(c); }
    }
}

// ── leer y guardar ────────────────────────────────────────────────────────────

/** Lo que se ve cambió: carga las notas del hilo (`que`, la clave de la página) si no están o están viejas. El cambio de
 *  hilo es sincrónico (lo que faltaba guardar del de antes se guarda en ese, aparte): dos cambios seguidos quedan en el
 *  orden en que se pidieron. */
export async function cargar(que: string, h: string, m: string, forzar = false): Promise<void> {
    if (que !== clave) {
        soltarHilo();
        clave = que; hilo = que ? h : ''; maquina = que ? maquinaDe(h, m) : '';
        lista = []; ocupado = ''; leida = 0; cargado = false; error = ''; foto = '';
        resaltadas.clear(); verMandadas = false;
        ranura = editandoEn.get(que) ?? { id: '', nueva: true };
        guardado = ''; estado = '';
        ponerEnLaCaja('');
        pintar();
    }
    if (!que || (!forzar && Date.now() - leida < CADA)) return;
    leida = Date.now();
    const v = cambios;
    const r = await cli.notasHilo(hilo, maquina);
    // otro hilo, o algo cambió aquí mientras se leía (lo leído es de antes): la próxima lectura lo trae
    if (clave !== que || v !== cambios) return;
    if (!r.datos) { error = cli.motivo(r, 'no se pudieron leer'); if (r.sinRespuesta) leida = 0; pintar(); return; }
    error = '';
    const primera = !cargado;
    lista = r.datos.notas;
    ocupado = r.datos.ocupado ?? '';
    // lo que está en la caja: si se borró en otra parte, la caja queda como nueva; si cambió allá y aquí no hay nada por
    // guardar, se trae
    const enCaja = lista.find(n => n.id === ranura.id);
    const c = campoDe();
    if (ranura.id && (!enCaja || enCaja.mandada)) {
        ranura = { id: '', nueva: true }; editandoEn.delete(clave);
        if (c && c.value === guardado) { ponerEnLaCaja(''); guardado = ''; }
    } else if (enCaja && c && (c.value === guardado || primera) && document.activeElement !== c) { ponerEnLaCaja(enCaja.texto); guardado = enCaja.texto; }
    cargado = true;
    pintar(primera);
    programarVistas();
}

let verEn = 0;
/** Si hay nuevas y la hoja está a la vista: en VER_TRAS, si sigue a la vista y en el mismo hilo, quedan vistas. */
function programarVistas(): void {
    window.clearTimeout(verEn);
    if (!nuevas() || !aLaVista()) return;
    const k = clave;
    verEn = window.setTimeout(() => { if (k === clave) void marcarVistas(); }, VER_TRAS);
}

/** Lo nuevo se vio: para telar deja de serlo; aquí sigue marcado mientras no se deje el hilo. */
async function marcarVistas(): Promise<void> {
    const ids = vivas().filter(n => n.nueva).map(n => n.id);
    if (!ids.length || !aLaVista()) return;
    for (const id of ids) resaltadas.add(id);
    for (const n of lista) if (ids.includes(n.id)) n.nueva = false;
    pintar();
    cambios++;
    await cli.verNotasHilo(hilo, maquina);
}

/** Al dejar un hilo: lo que falta guardar se guarda en ese (aparte), y se recuerda cuál estaba en la caja. */
function soltarHilo(): void {
    if (!clave) return;
    window.clearTimeout(espera);
    const c = campoDe();
    if (c && c.value !== guardado) void guardar();
    editandoEn.set(clave, ranura);
}

/** cuántas veces cambió aquí la lista: una lectura que empezó antes de un cambio no lo pisa */
let cambios = 0;

/** Guardar lo que dice la caja ahora, en orden (una nueva espera su id antes de la siguiente), en el hilo de ahora aunque
 *  después se vaya a otro. */
function guardar(): Promise<unknown> {
    const c = campoDe();
    if (!c || !clave) return cola;
    const h = hilo, m = maquina, k = clave, texto = c.value, mia = ranura;
    cola = cola.then(async () => {
        // sigue a la vista: el mismo hilo y la misma nota en la caja
        const enLaCaja = () => k === clave && mia === ranura;
        if (enLaCaja() && texto === guardado) return;
        if (!mia.id && !texto.trim()) { if (enLaCaja()) guardado = texto; return; }
        if (enLaCaja()) { estado = 'guardando…'; pintar(); }
        cambios++;
        let r = mia.id ? await cli.editarNotaHilo(h, m, mia.id, texto) : await cli.crearNotaHilo(h, m, texto);
        // se borró en otra parte mientras se escribía: lo escrito queda como una nueva
        if (!r.datos && r.estado === 404 && mia.id) { mia.id = ''; r = await cli.crearNotaHilo(h, m, texto); }
        cambios++;
        if (!r.datos) { if (enLaCaja()) { estado = `no se guardó: ${r.error ?? '?'}`; pintar(); } return; }
        const n = r.datos;
        mia.id = n.id;
        if (k !== clave) return;
        const i = lista.findIndex(x => x.id === n.id);
        if (i >= 0) lista[i] = n; else lista.push(n);
        if (mia !== ranura) { pintar(true); return; }
        guardado = texto;
        estado = `guardada ${new Date().toTimeString().slice(0, 5)}`;
        pintar();
    }).catch(() => undefined);
    return cola;
}

function alEscribir(c: HTMLTextAreaElement): void {
    crecer(c);
    window.clearTimeout(espera);
    espera = window.setTimeout(() => { void guardar(); }, GUARDAR_TRAS);
    // el botón de anotar se enciende con algo escrito, sin esperar a guardar
    for (const r of raices) r.querySelector('.nh-anotar')?.classList.toggle('listo', !!c.value.trim());
}

/** La caja pasa a otra nota (`id`; "" una nueva): lo que tenía se guarda en la suya, aparte, y si quedó vacía se va. */
function pasarA(id: string, texto: string): void {
    window.clearTimeout(espera);
    void guardar();
    const deja = ranura;
    ranura = { id, nueva: !id }; guardado = texto; estado = '';
    editandoEn.set(clave, ranura);
    ponerEnLaCaja(texto);
    void cola.then(() => quitarSiVacia(deja.id));
}

/** Anotarla: lo de la caja queda en la lista (ya estaba guardado, o se guarda ahora) y la caja, para otra. */
function anotar(): void {
    const c = campoDe();
    if (!c) return;
    if (!c.value.trim() && !ranura.id) { c.focus(); return; }
    pasarA('', '');
    pintar(true);
    c.focus();
}

async function quitarSiVacia(id: string): Promise<void> {
    const n = lista.find(x => x.id === id);
    if (!id || !n || n.texto.trim()) return;
    const r = await cli.borrarNotaHilo(hilo, maquina, id);
    if (r.datos || r.estado === 404) { cambios++; lista = lista.filter(x => x.id !== id); pintar(); }
}

function editar(id: string): void {
    const c0 = campoDe();
    if (id === ranura.id) { c0?.focus(); return; }
    const n = lista.find(x => x.id === id);
    if (!n) return;
    pasarA(id, n.texto);
    pintar();
    const c = campoDe();
    if (c) { c.focus(); c.setSelectionRange(c.value.length, c.value.length); }
}

async function borrar(id: string): Promise<void> {
    const n = lista.find(x => x.id === id);
    if (!n) return;
    const muestra = primeraLinea(n.texto).slice(0, 80) || '(vacía)';
    if (n.texto.trim() && await ui.aviso(`¿Borrar la nota «${muestra}»?`, 'Borrar', { destruye: true }) !== 'Borrar') return;
    const r = await cli.borrarNotaHilo(hilo, maquina, id);
    if (!r.datos && r.estado !== 404) { void ui.falla(`no se borró: ${r.error ?? '?'}`); return; }
    cambios++;
    lista = lista.filter(x => x.id !== id);
    resaltadas.delete(id);
    if (id === ranura.id) { ranura = { id: '', nueva: true }; guardado = ''; editandoEn.delete(clave); ponerEnLaCaja(''); }
    pintar();
}

// ── mandarla como prompt ──────────────────────────────────────────────────────

/** Mandársela a su hilo: escrita en su entrada, sin ⏎ (o con `enviar`), o en espera del fin de su turno. Ocupado y sin
 *  esperar, pregunta si esperar a que termine. */
async function mandar(id: string, enviar: boolean, esperar = false): Promise<void> {
    const h = hilo, m = maquina, k = clave;
    const r = await cli.mandarNotaHilo(h, m, id, { enviar, esperar });
    if (k !== clave) return;
    if (!r.datos) {
        const que = r.cuerpo?.ocupado;
        if (r.estado === 409 && (que === 'trabajando' || que === 'espera') && !esperar) {
            const dice = que === 'trabajando'
                ? `«${h}» está trabajando: si se la mandas ahora, se mezcla con su turno.`
                : `«${h}» te está preguntando algo: lo que le escribas ahora caería en su pregunta.`;
            const si = await ui.aviso(dice, 'Esperar a que termine', {
                detalle: enviar ? 'Sale con ⏎ apenas termine su turno (aunque cierres la página).'
                    : 'Queda escrita en su entrada apenas termine su turno, sin ⏎ (aunque cierres la página).' });
            if (si === 'Esperar a que termine') await mandar(id, enviar, true);
            return;
        }
        void ui.falla(`no se mandó: ${r.error ?? '?'}`);
        void cargar(clave, hilo, maquina, true);
        return;
    }
    const d = r.datos;
    cambios++;
    const n = lista.find(x => x.id === id);
    if (d.como === 'en espera') {
        if (n) n.al_terminar = d.al_terminar;
        void ui.estado(`sale cuando «${h}» termine su turno${enviar ? ', con ⏎' : ''}`);
    } else {
        if (n) { n.mandada = new Date().toISOString().slice(0, 19); n.como = d.como; n.al_terminar = ''; }
        void ui.estado(d.como === 'enviado' ? `enviada a «${h}»` : `quedó escrita en la entrada de «${h}», sin ⏎: revísala y mándala ahí`);
    }
    if (id === ranura.id) { ranura = { id: '', nueva: true }; guardado = ''; editandoEn.delete(clave); ponerEnLaCaja(''); }
    pintar();
}

/** ▷: cómo mandarla, en el menú de la casa junto al botón. Con ⌥, dejarla sin preguntar; con ⌘, enviarla. */
async function elegirComo(id: string, junto: Element, e: MouseEvent): Promise<void> {
    if (e.metaKey || e.ctrlKey) { await mandar(id, true); return; }
    if (e.altKey) { await mandar(id, false); return; }
    const n = lista.find(x => x.id === id);
    if (!n) return;
    type Op = ui.Opcion & { que: 'dejar' | 'enviar' | 'esperar-dejar' | 'esperar-enviar' | 'no-esperar' };
    const ops: Op[] = ocupado
        ? [{ label: 'dejarla escrita cuando termine su turno', description: 'sin ⏎: la revisas y la mandas tú', icono: I.reloj, color: C.ir, que: 'esperar-dejar' },
            { label: 'enviarla cuando termine su turno', description: 'con ⏎, aunque cierres la página', icono: I.reloj, color: C.agente, que: 'esperar-enviar' }]
        : [{ label: 'dejarla escrita en su entrada', description: 'sin ⏎: la revisas y la mandas tú (⌥ y clic)', icono: I.escribir, color: C.ir, que: 'dejar' },
            { label: 'enviarla', description: 'con ⏎ (⌘ y clic)', icono: I.enviar, color: C.agente, que: 'enviar' }];
    if (n.al_terminar) ops.push({ label: 'que no espere', description: 'ya no sale sola al terminar su turno', icono: I.descartar, color: C.quitar, que: 'no-esperar' });
    const o = await ui.menu(ops, junto, `mandarla como prompt a «${hilo}»${ocupado === 'trabajando' ? ' · está trabajando' : ocupado === 'espera' ? ' · te pregunta algo' : ''}`);
    if (!o) return;
    if (o.que === 'no-esperar') await noEsperar(id);
    else await mandar(id, o.que.endsWith('enviar'), o.que.startsWith('esperar'));
}

/** Lo de la caja (⌥⏎, ⌘⏎): se guarda primero (si falta) y se manda la que es. */
async function mandarLaCaja(enviar: boolean): Promise<void> {
    const c = campoDe();
    if (!c?.value.trim()) return;
    window.clearTimeout(espera);
    await guardar();
    if (ranura.id) await mandar(ranura.id, enviar);
}

async function noEsperar(id: string): Promise<void> {
    const r = await cli.mandarNotaHilo(hilo, maquina, id, { no_esperar: true });
    if (!r.datos) { void ui.falla(`no se pudo: ${r.error ?? '?'}`); return; }
    const n = lista.find(x => x.id === id);
    if (n) n.al_terminar = '';
    pintar();
}

// ── lo que se hace en una raíz ────────────────────────────────────────────────

/** Los clics y las teclas de una raíz. */
function atender(raiz: HTMLElement): void {
    raiz.addEventListener('click', e => {
        const t = e.target as HTMLElement;
        if (t.closest('.nh-campo')) return;
        // el reloj de una en espera (su aviso): un clic le quita la espera
        const reloj = t.closest<HTMLElement>('.nh-nota.espera .item-aviso');
        const deReloj = reloj?.closest<HTMLElement>('.nh-nota')?.dataset.id;
        if (deReloj) { e.preventDefault(); e.stopPropagation(); void noEsperar(deReloj); return; }
        const a = t.closest<HTMLElement>('[data-accion]');
        if (!a || !raiz.contains(a)) return;
        // una ventana (la del teléfono) se cerraría con el clic en un [data-accion]: es de aquí
        e.preventDefault(); e.stopPropagation();
        const id = a.dataset.id ?? '';
        switch (a.dataset.accion) {
            case 'nh-mandar': void elegirComo(id, a, e); break;
            case 'nh-editar': editar(id); break;
            case 'nh-copiar': {
                const n = lista.find(x => x.id === id);
                if (n) void copiarEnElGesto(n.texto).then(ok => ui.estado(ok ? 'copiada' : 'no se pudo copiar'));
                break;
            }
            case 'nh-borrar': void borrar(id); break;
            case 'nh-mandadas': verMandadas = !verMandadas; pintar(); break;
            case 'nh-anotar': anotar(); break;
        }
    });
    raiz.addEventListener('input', e => { const t = e.target as HTMLElement; if (t.matches('.nh-campo')) alEscribir(t as HTMLTextAreaElement); });
    raiz.addEventListener('focusout', e => { if ((e.target as HTMLElement).matches('.nh-campo')) { window.clearTimeout(espera); void guardar(); } });
    raiz.addEventListener('keydown', e => {
        const t = e.target as HTMLElement;
        if (t.matches('.nh-anotar') && e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); anotar(); return; }
        if (!t.matches('.nh-campo')) return;
        if (e.key === 'Enter' && !e.isComposing && (e.metaKey || e.ctrlKey)) { e.preventDefault(); e.stopPropagation(); void mandarLaCaja(true); return; }
        if (e.key === 'Enter' && !e.isComposing && e.altKey) { e.preventDefault(); e.stopPropagation(); void mandarLaCaja(false); return; }
        // ⏎ la anota; con el teclado de la pantalla, ⏎ es otra línea y se anota con su ícono (web/mensaje-campo.ts)
        if (enterEnvia(e)) { e.preventDefault(); e.stopPropagation(); anotar(); return; }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); (t as HTMLTextAreaElement).blur(); return; }
        // lo demás es escribir: no sigue a los atajos de la página ni a la terminal (⌘ y ⌃ sí: ⌘K, ⌘M)
        if (!e.metaKey && !e.ctrlKey) e.stopPropagation();
    });
}

/** Pone las notas en `raiz` (la hoja de #lado, o la de la ventana del teléfono). Devuelve cómo sacarlas. */
export function montarEn(raiz: HTMLElement): () => void {
    armar(raiz);
    atender(raiz);
    raices.add(raiz);
    const c = raiz.querySelector<HTMLTextAreaElement>('.nh-campo');
    const enLaCaja = lista.find(n => n.id === ranura.id);
    if (c) { c.value = enLaCaja ? enLaCaja.texto : ''; crecer(c); }
    pintar(true);
    alFinal();
    return () => { raices.delete(raiz); };
}

/** Ir a la caja del hilo que se ve (⌥B, ⌘K, el botón de la barra del hilo): la pestaña de las notas, abierta, con el
 *  foco en la caja. Si ya está ahí, vuelve a donde estaba. Sin la barra (el teléfono, o un modo que la oculta), en su
 *  ventana. */
let antes: HTMLElement | null = null;
export function enfocar(): void {
    if (!hilo) return;
    const c = campoDe();
    if (c && document.activeElement === c) { c.blur(); antes?.focus?.(); antes = null; return; }
    antes = document.activeElement as HTMLElement | null;
    if (document.body.classList.contains('angosto') || modos.valor('lado') === 'oculto') { void abrirEnVentana(); return; }
    pedir();
    pintar();
    requestAnimationFrame(() => {
        const x = campoDe();
        if (!x) return;
        x.focus();
        x.setSelectionRange(x.value.length, x.value.length);
    });
}

/** En el teléfono: la hoja en una ventana. */
async function abrirEnVentana(): Promise<void> {
    const { abrirVentana } = await import('./ventana');
    await abrirVentana({ titulo: `notas · ${hilo}`, cuerpo: '<section class="nh-en-ventana"></section>' }, {
        foco: '.nh-campo', clase: 'nh-ventana',
        montar: d => {
            const r = d.querySelector<HTMLElement>('.nh-en-ventana');
            if (!r) return;
            const soltar = montarEn(r);
            visto();
            return () => { window.clearTimeout(espera); void guardar(); soltar(); };
        },
    });
}

/** Una vez, al arrancar: ⌥B desde cualquier parte (antes que la terminal, que se lo comería), y que lo que cambie en el hilo
 *  que se ve (una nota que dejó un agente, un turno que termina con una en espera) se relea al tiro. */
export function montar(): void {
    window.addEventListener('keydown', e => {
        if (!e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || e.code !== 'KeyB' || !hilo || propia(e)) return;
        e.preventDefault(); e.stopPropagation();
        enfocar();
    }, true);
    let antesAtencion = '';
    modelo.cambio.event(() => {
        if (!hilo || maquina) return;
        const h = modelo.porNombre(hilo);
        const at = h?.atencion ?? '';
        const ahora = JSON.stringify([h?.notas ?? h?.borradores ?? 0, h?.notas_nuevas ?? 0]);
        if (antesAtencion === 'trabajando' && at !== 'trabajando' && at !== 'espera') {
            // terminó un turno: lo que estaba en espera salió (o no), y se relee
            void cargar(clave, hilo, maquina, true);
        } else if (cargado && foto && ahora !== foto && document.activeElement !== campoDe()) {
            void cargar(clave, hilo, maquina, true);
        }
        foto = ahora;
        antesAtencion = at;
    });
    // recargar la página no pierde lo que falta guardar (web/recarga.ts)
    recarga.enUso(() => { const c = campoDe(); return !!c && c.value !== guardado; });
}

// ── el ensayo: notas de juguete, sin tocar las de verdad ──────────────────────

let fetchOriginal: typeof fetch | null = null;
let deJuguete: cli.JsonNotaHilo[] = [];
let ocupadoDeJuguete = '';

/** `window.telar.ensayoNotas(escena)`: la hoja del hilo que se ve con notas de juguete, en memoria (`varias`, de fábrica;
 *  `vacia`; `trabajando`, con su agente en su turno y una que espera). Lo que se haga con ellas no sale de la página, y las
 *  de verdad no se piden mientras dure (hasta recargar). */
export async function ensayo(escena: 'varias' | 'vacia' | 'trabajando' = 'varias'): Promise<string> {
    if (!hilo) return 'no hay un hilo a la vista';
    const hoy = new Date();
    const iso = (diasAtras: number, h: number, m: number) => {
        const d = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - diasAtras, h, m);
        const p = (x: number) => String(x).padStart(2, '0');
        return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(h)}:${p(m)}:00`;
    };
    deJuguete = escena === 'vacia' ? [] : [
        { id: 'j1', texto: 'Revisa el plan y dime qué falta, con fechas.', autor: 'persona', creado: iso(1, 17, 10), editado: iso(1, 17, 10), mandada: iso(1, 17, 12), como: 'enviado' },
        { id: 'j2', texto: 'Decidimos dejar la migración del índice para el lunes: primero cerrar las pruebas de la API.', autor: 'persona', creado: iso(1, 18, 5), editado: iso(1, 18, 5) },
        { id: 'j3', texto: 'El endpoint viejo sigue respondiendo; lo apago cuando el cliente pase a la versión 2.', autor: 'hilo:Faro', creado: iso(1, 18, 40), editado: iso(1, 18, 40) },
        { id: 'j4', texto: 'Pendiente: confirmar con finanzas el tope del presupuesto antes del jueves.\nSi no responden, llevarlo a la reunión del viernes.', autor: 'persona', creado: iso(0, 9, 12), editado: iso(0, 9, 30) },
        { id: 'j5', texto: 'Quedó agendada la revisión para el jueves a las 10:00. La invitación está en tu calendario.', autor: 'agente:asistente', creado: iso(0, 10, 31), editado: iso(0, 10, 31), nueva: true },
        { id: 'j6', texto: 'Cuando termines, corre la suite completa en el servidor y dime el commit.', autor: 'persona', creado: iso(0, 11, 2), editado: iso(0, 11, 2), al_terminar: escena === 'trabajando' ? 'enviar' : '' },
        { id: 'j7', texto: 'Dato: el servidor tiene 8 GB; las pruebas en paralelo usan cerca de 5.', autor: `hilo:${hilo}`, creado: iso(0, 11, 20), editado: iso(0, 11, 20), nueva: true },
    ];
    ocupadoDeJuguete = escena === 'trabajando' ? 'trabajando' : '';
    if (!fetchOriginal) {
        fetchOriginal = globalThis.fetch.bind(globalThis);
        const original = fetchOriginal;
        let n = 0;
        globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
            const u = new URL(String(url instanceof Request ? url.url : url), location.href);
            if (!u.pathname.startsWith('/api/hilos/notas')) return original(url, init);
            const metodo = init?.method ?? 'GET';
            const p = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};
            const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'Content-Type': 'application/json' } });
            const ahora = new Date().toISOString().slice(0, 19);
            const id = String(p.id ?? u.searchParams.get('id') ?? '');
            const nota = deJuguete.find(x => x.id === id);
            if (u.pathname === '/api/hilos/notas/vistas') {
                const vistas = deJuguete.filter(x => x.nueva).length;
                for (const x of deJuguete) x.nueva = false;
                return json({ hilo, vistas });
            }
            if (u.pathname === '/api/hilos/notas/mandar') {
                if (!nota) return json({ detail: 'ya no está' }, 404);
                if (p.no_esperar) { nota.al_terminar = ''; return json(nota); }
                if (ocupadoDeJuguete && !p.esperar) return json({ detail: `«${hilo}» está trabajando (ensayo)`, ocupado: ocupadoDeJuguete }, 409);
                if (ocupadoDeJuguete) { nota.al_terminar = p.enviar ? 'enviar' : 'escribir'; return json({ hilo, id, como: 'en espera', al_terminar: nota.al_terminar }); }
                Object.assign(nota, { mandada: ahora, como: p.enviar ? 'enviado' : 'escrito', al_terminar: '' });
                return json({ hilo, id, como: nota.como });
            }
            if (metodo === 'GET') return json({ hilo, notas: deJuguete.map(x => ({ ...x })), ocupado: ocupadoDeJuguete });
            if (metodo === 'DELETE') { if (!nota) return json({ detail: 'ya no está' }, 404); deJuguete = deJuguete.filter(x => x !== nota); return json(nota); }
            if (metodo === 'PATCH') { if (!nota) return json({ detail: 'ya no está' }, 404); Object.assign(nota, { texto: String(p.texto ?? ''), editado: ahora }); return json(nota); }
            const nueva = { id: `jn${++n}`, texto: String(p.texto ?? ''), autor: 'persona', creado: ahora, editado: ahora };
            deJuguete.push(nueva);
            return json(nueva);
        }) as typeof fetch;
    }
    leida = 0;
    resaltadas.clear();
    await cargar(clave, hilo, maquina, true);
    return `ensayo «${escena}» en las notas de «${hilo}»: son de juguete, y nada de lo que se haga con ellas sale de la página`;
}
