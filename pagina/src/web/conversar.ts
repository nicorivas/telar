// «Conversar sobre esto»: preguntar, comentar o pensar con un agente sobre lo que se mira (una lectura, una tarea, un
// proyecto), y ver la conversación ahí mismo, en un panel del pie de lo elegido (vistas/dashboard/pie-elegido.ts), entre
// lo que se lee y la barra de mensaje (web/mensaje.ts, el destino «conversar»). Es tener el hilo abierto con lo que se
// lee arriba.
//
//   ┌ lo que se lee (la ficha, que corre) ─────────────────────────────────────────────┐
//   │ ◇ conversación · 4 mensajes · última hace 3m                       [⌃] [⌄] [↗]  │  la fila del panel
//   │   tú     ¿qué dice del costo?                                                    │  la conversación (la de
//   │   agente Que …                                                                   │  web/conversacion.ts, sin
//   ├ [relevante] [no relevante] [vincular] [guardar] ─────────────────────────────────┤  su caja)
//   └ [◇ conversación ▾] sigue la conversación sobre esta lectura…              [➤]  ┘
//
// · la conversación es de la cosa: la primera vez que se le escribe, telar abre un hilo nuevo con su contexto y lo deja
//   ligado a ella (telar.servicios.conversar, `POST /conversar`), por la llave de su barra (la de una lectura, su
//   `leer:<proveedor>:<id>`; una tarea, su dirección). La próxima vez, en la misma cosa, se le escribe a ese hilo. Lo
//   ligado se lee una vez al abrir la página (`GET /conversar`) y queda al día con cada envío.
// · el panel: la fila (de qué es, cuántos mensajes y hace cuánto el último; si el agente trabaja, su círculo gira) y,
//   abierto, la conversación, que se relee sola y muestra lo que el agente va contestando. Chico, grande o cerrado (solo
//   la fila): ⌃ lo sube un paso, ⌄ lo baja, y un clic en la fila lo abre o lo cierra. Cómo se deja, para todas las
//   cosas, en el navegador. ↗ abre el hilo entero.
// · cambiar de cosa (otra lectura, otra tarjeta) muestra la conversación de esa, o nada. Uno montado a la vez: su
//   elemento vive fuera del repintado de la vista y se pone en el hueco nuevo cada vez (`alPintar`), así que repintar no
//   lo vuelve a leer ni pierde dónde se estaba leyendo.
// · en el teléfono es una hoja sobre lo que se lee, que sale de arriba del pie sin moverlo: cerrada de entrada (su alto
//   se recuerda aparte del escritorio), la abre y la cierra el ícono de la barra de mensaje, con cuántos mensajes tiene
//   (`boton`, `alternar`), y se abre sola al enviarle algo, para ver lo que contesta. En el escritorio va arriba de
//   las acciones, bajo lo que se lee, y si la pantalla tiene una columna al lado (los vínculos de una lectura), solo en
//   la principal. Cómo se ve: media/css/mensaje.css («la conversación») y dia.css (dónde va en el pie).
//
// Un ensayo sin hilos de verdad: `window.telar.ensayoConversar('abierta')` en la consola (también `cerrada` y `grande`).

import * as cli from '../cli';
import { modelo } from '../modelo';
import { item, type Accion, type Pieza } from '../componentes/item';
import { convMensaje, type ConvMensaje } from '../componentes/mensaje';
import { esc, haceCorto } from '../estilo';
import { I } from './iconos';
// (la conversación, web/conversacion.ts, se carga al montar el primer panel: quien solo pone la barra no la necesita)
import type { Leido, VistaConversacion } from './conversacion';
import * as ui from './ui';

/** Cómo dejó la persona el panel, para todas las cosas: cerrado (solo su fila), chico o grande. En el teléfono, aparte y
 *  cerrado de entrada: ahí es una hoja sobre lo que se lee, que se abre con su ícono de la barra de mensaje. */
export type Alto = 'cerrado' | 'chico' | 'grande';
const ALTOS: Alto[] = ['cerrado', 'chico', 'grande'];
const CLAVE_ALTO = 'telar.conversar.alto';
type Donde = 'escritorio' | 'telefono';
let altoGuardado: Partial<Record<Donde, Alto>> = {};
/** el último abierto, para volver a él con el ícono (mientras dure la página) */
const abiertoAntes: Partial<Record<Donde, Alto>> = {};

const donde = (): Donde => (typeof document !== 'undefined' && document.body?.classList.contains('angosto') ? 'telefono' : 'escritorio');
const claveAlto = (d: Donde) => (d === 'telefono' ? `${CLAVE_ALTO}.telefono` : CLAVE_ALTO);

export function alto(): Alto {
    const d = donde();
    const ya = altoGuardado[d];
    if (ya) return ya;
    const deFabrica: Alto = d === 'telefono' ? 'cerrado' : 'chico';
    let a: Alto = deFabrica;
    try { const v = localStorage.getItem(claveAlto(d)) as Alto | null; if (v && ALTOS.includes(v)) a = v; } catch { /* sin almacén */ }
    altoGuardado[d] = a;
    return a;
}
function ponerAlto(a: Alto): void {
    const d = donde();
    altoGuardado[d] = a;
    if (a !== 'cerrado') abiertoAntes[d] = a;
    try { localStorage.setItem(claveAlto(d), a); } catch { /* sin almacén: dura lo que la página */ }
    if (montado) aplicar(montado);
}

// ── lo ligado ───────────────────────────────────────────────────────────────────

/** Las cosas con conversación, por la llave de su barra; undefined mientras no se lee. */
let ligadas: Record<string, cli.JsonLigada> | undefined;
let leyendo: Promise<void> | undefined;
const avisar: (() => void)[] = [];

/** Avisar cuando cambia lo ligado (se leyó, se abrió una conversación): la barra de mensaje cambia su destino. */
export function alCambiar(fn: () => void): void { avisar.push(fn); }
const cambio = () => { for (const fn of avisar) fn(); };

/** Leer lo ligado (una vez; `otra`, de nuevo). */
export function cargar(otra = false): Promise<void> {
    if (leyendo && !otra) return leyendo;
    leyendo = cli.conversaciones().then(r => {
        // lo ligado aquí mientras se leía (se le escribió, un ensayo) es más nuevo que lo leído: gana
        if (r.datos) { ligadas = { ...r.datos.conversaciones, ...(ligadas ?? {}) }; cambio(); }
        else ligadas ??= {};
    });
    return leyendo;
}

/** La conversación de una cosa, si tiene (pide leer lo ligado la primera vez). */
export function ligada(llave: string): cli.JsonLigada | undefined {
    if (!leyendo) void cargar();
    return ligadas?.[llave];
}

/** Si ya se sabe qué está ligado (antes, una cosa no tiene conversación todavía, o no se sabe). */
export const sabido = (): boolean => ligadas !== undefined;

/** La máquina donde vive un hilo, si es de otra (lo dice la lista de hilos); "" si es de aquí. */
function maquinaDe(hilo: string): string {
    const h = modelo.hilos.find(x => x.nombre === hilo);
    return h?.remoto && h.remoto !== '?' ? h.remoto : '';
}

export const direccionHilo = (hilo: string, maquina = maquinaDe(hilo)): string =>
    `hilo:${encodeURIComponent(hilo)}${maquina ? `@${maquina}` : ''}`;

// ── el panel ────────────────────────────────────────────────────────────────────

/** El panel montado (uno a la vez: el de la cosa elegida). Su elemento sobrevive a los repintados de la vista. */
interface Montado {
    llave: string; hilo: string; maquina: string;
    el: HTMLElement; fila: HTMLElement; cuerpo: HTMLElement;
    /** la conversación dibujada (llega al cargarse su código); `aviso`, lo enviado antes de que llegara */
    vista?: VistaConversacion;
    aviso?: string;
    leido?: Leido;
    /** dónde se estaba leyendo, antes de repintar (moverlo de lugar lo pierde); `abajo`: al final */
    scroll?: { top: number; abajo: boolean };
}
let montado: Montado | undefined;

/** El hueco del panel, en HTML: lo pone la barra de mensaje junto a ella (web/mensaje.ts); `alPintar` lo llena. */
export const hueco = (llave: string): string => `<div class="conv" data-conv="${esc(llave)}"></div>`;

/** Lo que dice la fila: cuántos mensajes (de la persona y del agente, sin los pasos de las herramientas) y hace cuánto el
 *  último (la hora de los mensajes, si la traen; si no, lo último que hizo su agente). */
export function resumen(d: Leido | undefined, h?: Partial<cli.JsonHilo>, desde = ''): { mensajes: number; mas: boolean; ultima: string } {
    const turnos = d?.turnos ?? [];
    const mensajes = turnos.flat().filter(m => (m.quien === 'usuario' || m.quien === 'agente') && m.texto?.trim()).length;
    const mas = !!d?.recortado || (d?.total_turnos ?? 0) > turnos.length;
    const horas = [turnos.flat().map(m => m.hora ?? '').filter(Boolean).at(-1) ?? '', h?.atencion_desde ?? '', h?.actividad ?? '', desde]
        .filter(Boolean).map(x => ({ x, t: Date.parse(x) })).filter(x => !Number.isNaN(x.t));
    const ultima = horas.sort((a, b) => b.t - a.t)[0]?.x ?? '';
    return { mensajes, mas, ultima };
}

/** La fila del panel (un ítem de la casa, con la variante de una cabecera): de qué es, lo que dice `resumen`, y lo que se
 *  le hace (⌃ ⌄ ↗). */
export function fila(o: { hilo: string; alto: Alto; leido?: Leido; h?: Partial<cli.JsonHilo>; desde?: string; ahora?: number }): string {
    const r = resumen(o.leido, o.h, o.desde);
    const hace = r.ultima ? haceCorto(r.ultima) : '';
    const sufijo: Pieza[] = [];
    if (o.leido && !o.leido.error) sufijo.push({ texto: `${r.mensajes}${r.mas ? '+' : ''} ${r.mensajes === 1 && !r.mas ? 'mensaje' : 'mensajes'}`, tono: 'tenue' });
    const cuando = hace ? `última ${hace === '0m' || hace.startsWith('-') ? 'ahora' : `hace ${hace}`}` : '';
    const pregunta = (o.leido?.turnos ?? []).flat().some(m => (m as { pregunta?: { estado?: string } }).pregunta?.estado === 'pendiente');
    const trabaja = o.h?.atencion === 'trabajando';
    const aviso: Pieza | undefined = pregunta ? { icono: I.campana, tono: 'espera', ayuda: 'te pregunta algo: contéstalo aquí abajo' }
        : trabaja ? { circulo: { mov: 'gira', tam: 'chico' }, tono: 'trabajando', ayuda: 'el agente está contestando' } : undefined;
    const i = ALTOS.indexOf(o.alto);
    const fijas: Accion[] = [];
    if (i < ALTOS.length - 1) fijas.push({ accion: 'conv-subir', icono: I.subir, ayuda: o.alto === 'cerrado' ? 'abrir la conversación' : 'agrandarla' });
    if (i > 0) fijas.push({ accion: 'conv-bajar', icono: I.abierto, ayuda: o.alto === 'grande' ? 'achicarla' : 'cerrarla: queda esta fila' });
    fijas.push({ accion: 'conv-hilo', icono: I.externo, ayuda: `abrir el hilo entero, «${o.hilo}»` });
    // hace cuánto, con su «·»: en el teléfono no cabe junto a ⌃ ⌄ ↗ (dia.css, `.conv-cuando`) y queda en el globo
    if (cuando) sufijo.push({ html: `<span class="conv-cuando">${sufijo.length ? '· ' : ''}${esc(cuando)}</span>`, tono: 'tenue' });
    return item({ variante: 'cabecera', accion: 'conv-alternar', clases: ['conv-fila'], inicio: [{ icono: I.conversacion, tono: 'acento' }],
        titulo: 'conversación', sufijo, aviso, fijas,
        ayuda: `la conversación sobre esto, en «${o.hilo}»${cuando ? ` (${cuando})` : ''}: ${o.alto === 'cerrado' ? 'abrirla' : 'cerrarla'}` });
}

function pintarFila(m: Montado): void {
    m.fila.innerHTML = fila({ hilo: m.hilo, alto: alto(), leido: m.leido, h: modelo.porNombre(m.hilo), desde: ligadas?.[m.llave]?.desde });
    pintarBoton(m.llave);
}

/** El botón de la barra de mensaje que muestra u oculta la conversación de `llave` (componentes/mensaje.ts,
 *  `convMensaje`): cuántos mensajes tiene (lo que leyó su panel) y si se ve. undefined si la cosa no tiene conversación. */
export function boton(llave: string): ConvMensaje | undefined {
    if (!ligadas?.[llave]) return undefined;
    const m = montado?.llave === llave ? montado : undefined;
    const r = m?.leido && !m.leido.error ? resumen(m.leido) : undefined;
    return { mensajes: r?.mensajes, mas: r?.mas, abierta: !!m?.el.isConnected && alto() !== 'cerrado' };
}

/** El botón de `llave`, al día en cada barra suya de la página (sin tocar lo demás de la barra). */
function pintarBoton(llave: string): void {
    const b = boton(llave);
    for (const el of document.querySelectorAll<HTMLElement>('.mensaje[data-mensaje]')) {
        if (el.dataset.mensaje !== llave) continue;
        const antes = el.querySelector('.mensaje-conv');
        if (!b) { antes?.remove(); continue; }
        const t = document.createElement('template');
        t.innerHTML = convMensaje(b);
        const nuevo = t.content.firstElementChild!;
        if (antes) { if (antes.outerHTML !== nuevo.outerHTML) antes.replaceWith(nuevo); }
        else el.querySelector('.mensaje-enviar')?.before(nuevo);
    }
}

/** Mostrar u ocultar la conversación de `llave` (el ícono de la barra de mensaje): abierta, al alto en que se dejó la
 *  última vez (chica, de entrada); cerrada, solo su ícono. */
export function alternar(llave: string): void {
    if (montado?.llave !== llave) mostrar(llave);
    if (alto() !== 'cerrado') ponerAlto('cerrado');
    else ponerAlto(abiertoAntes[donde()] ?? 'chico');
}

/** Lo que se ve según su alto: cerrado, solo la fila (la conversación se relee más lento: está escondida). */
function aplicar(m: Montado): void {
    const a = alto();
    for (const x of ALTOS) m.el.classList.toggle(x, x === a);
    const antes = m.cuerpo.hidden;
    m.cuerpo.hidden = a === 'cerrado';
    if (antes && !m.cuerpo.hidden) { m.vista?.mostrada?.(); abajo(m); }
    pintarFila(m);
}

function abajo(m: Montado): void {
    const t = m.cuerpo.querySelector<HTMLElement>('.turnos');
    if (t) requestAnimationFrame(() => { t.scrollTop = t.scrollHeight; });
}

function crear(llave: string, hilo: string): Montado {
    const el = document.createElement('div');
    el.className = 'conv-panel';
    el.innerHTML = '<div class="conv-fila-caja"></div><div class="conv-cuerpo"></div>';
    const filaEl = el.querySelector<HTMLElement>('.conv-fila-caja')!, cuerpo = el.querySelector<HTMLElement>('.conv-cuerpo')!;
    const maquina = maquinaDe(hilo);
    const m: Montado = { llave, hilo, maquina, el, fila: filaEl, cuerpo };
    cuerpo.hidden = alto() === 'cerrado';
    void import('./conversacion').then(({ montar }) => {
        if (montado !== m) return;   // ya se fue a otra cosa
        m.vista = montar(cuerpo, { hilo, maquina }, { sinCaja: true, ultimos: 12, alLeer: d => {
            const antes = JSON.stringify(m.leido);
            m.leido = d;
            if (JSON.stringify(d) !== antes) pintarFila(m);
        } });
        if (m.aviso) { m.vista.enviado(m.aviso); m.aviso = undefined; }
    });
    // lo que se hace en el panel es suyo: no llega a la vista de abajo (el dashboard lee los `data-accion` de sus filas)
    el.addEventListener('click', e => {
        const t = e.target as Element;
        e.stopPropagation();
        const a = t.closest<HTMLElement>('.conv-fila [data-accion], .conv-fila')?.dataset.accion;
        if (!a) return;
        e.preventDefault();
        const i = ALTOS.indexOf(alto());
        if (a === 'conv-subir') ponerAlto(ALTOS[Math.min(ALTOS.length - 1, i + 1)]);
        else if (a === 'conv-bajar') ponerAlto(ALTOS[Math.max(0, i - 1)]);
        else if (a === 'conv-alternar') ponerAlto(alto() === 'cerrado' ? 'chico' : 'cerrado');
        else if (a === 'conv-hilo') void ui.abrirDireccion(direccionHilo(m.hilo, m.maquina));
    });
    return m;
}

function desmontar(): void {
    if (!montado) return;
    montado.vista?.cerrar();
    montado.el.remove();
    montado = undefined;
}

/** Antes de repintar una vista: dónde se estaba leyendo la conversación (moverla de lugar lo pierde). */
export function antesDePintar(raiz: ParentNode): void {
    if (!montado || !(raiz as Node).contains(montado.el)) return;
    const t = montado.cuerpo.querySelector<HTMLElement>('.turnos');
    if (t) montado.scroll = { top: t.scrollTop, abajo: t.scrollHeight - t.scrollTop - t.clientHeight < 40 };
}

/** Después de pintar: el panel en su hueco (el de la cosa elegida), o nada si no tiene conversación; y si el que estaba
 *  montado ya no tiene dónde ir (otra pantalla), se cierra. */
export function alPintar(raiz: ParentNode): void {
    for (const h of raiz.querySelectorAll<HTMLElement>('.conv[data-conv]')) poner(h);
    if (montado && !montado.el.isConnected) desmontar();
}

/** Poner en el hueco `h` el panel de su cosa: el montado, si es el suyo; si no, uno nuevo. Sin conversación, vacío. */
function poner(h: HTMLElement): void {
    const llave = h.dataset.conv ?? '';
    const l = ligada(llave);
    if (!l) { if (montado?.llave === llave) desmontar(); h.replaceChildren(); return; }
    if (montado && montado.llave !== llave && montado.el.isConnected && !h.contains(montado.el)) {
        // otra barra en la misma página (el catálogo) ya muestra el suyo: esta queda vacía
        h.replaceChildren();
        return;
    }
    if (!montado || montado.llave !== llave || montado.hilo !== l.hilo) { desmontar(); montado = crear(llave, l.hilo); }
    const m = montado;
    if (m.el.parentElement !== h) {
        h.replaceChildren(m.el);
        const t = m.cuerpo.querySelector<HTMLElement>('.turnos');
        if (t && m.scroll) { const s = m.scroll; requestAnimationFrame(() => { t.scrollTop = s.abajo ? t.scrollHeight : s.top; }); }
    }
    aplicar(m);
    acomodar(h);
}

/** En el escritorio, si lo que se lee tiene una columna al lado (los vínculos de una lectura, quietos a la derecha), el
 *  panel deja su ancho: va solo bajo el texto (dia.css, `--conv-lado`). En una columna, nada. */
function acomodar(h: HTMLElement): void {
    const pie = h.closest<HTMLElement>('.pie-elegido');
    if (!pie) return;
    const lado = pie.parentElement?.querySelector<HTMLElement>(':scope > .leer > .margen-leer');
    const ancho = lado && !lado.hidden && getComputedStyle(lado).position === 'sticky' ? lado.getBoundingClientRect().width : 0;
    pie.style.setProperty('--conv-lado', `${Math.round(ancho)}px`);
    pie.classList.toggle('con-lado', ancho > 0);
}

/** Lo que pasa al mandarle algo a la conversación de una cosa: abierta la primera vez, o a su hilo. */
export interface Enviado { r?: cli.JsonConversado; error?: string }

/** Lo escrito en la barra `llave`, a la conversación de su cosa (`POST /conversar`): queda ligada, el panel se abre (si
 *  estaba cerrado, chico) y lo escrito se ve tenue al final hasta que llega. */
export async function enviar(llave: string, texto: string, cosa: Omit<cli.PedidoConversar, 'llave' | 'nota'>): Promise<Enviado> {
    const r = await cli.conversar({ llave, nota: texto, ...cosa });
    if (!r.datos) return { error: r.error ?? 'no se pudo' };
    const d = r.datos;
    ligadas = { ...(ligadas ?? {}), [llave]: { hilo: d.hilo, desde: d.desde ?? ligadas?.[llave]?.desde ?? '', sobre: cosa.sobre ?? '' } };
    if (alto() === 'cerrado') ponerAlto('chico');
    cambio();
    mostrar(llave);
    if (montado?.llave === llave) { if (montado.vista) montado.vista.enviado(texto); else montado.aviso = texto; }
    void modelo.sondear();
    return { r: d };
}

/** El panel de `llave`, en su hueco de la página, ahora (sin esperar a que la vista se repinte). */
export function mostrar(llave: string): void {
    const h = [...document.querySelectorAll<HTMLElement>('.conv[data-conv]')].find(x => x.dataset.conv === llave);
    if (h) poner(h);
}

/** Si la barra `llave` tiene dónde mostrar su panel en la página. */
export const tieneHueco = (llave: string): boolean =>
    [...document.querySelectorAll<HTMLElement>('.conv[data-conv]')].some(x => x.dataset.conv === llave);

let atendiendo = false;
/** Al cambiar los hilos (el agente empezó o terminó), la fila del panel al día. Una vez, al arrancar. */
export function atender(): void {
    if (atendiendo) return;
    atendiendo = true;
    modelo.cambio.event(() => { if (montado?.el.isConnected) pintarFila(montado); });
    // al pasar del escritorio al teléfono (o al revés) cambia el alto: cada uno recuerda el suyo
    let antes = donde();
    window.addEventListener('resize', () => {
        if (!montado?.el.parentElement) return;
        acomodar(montado.el.parentElement);
        if (donde() !== antes) { antes = donde(); aplicar(montado); }
    });
}

/** Para las pruebas: olvidar lo ligado y el panel. */
export function olvidar(): void {
    desmontar(); ligadas = undefined; leyendo = undefined; altoGuardado = {};
    delete abiertoAntes.escritorio; delete abiertoAntes.telefono;
}

// ── el ensayo ───────────────────────────────────────────────────────────────────

/** El hilo de juguete del ensayo: no existe, y nada de lo que se le escribe sale de la página. */
export const HILO_ENSAYO = '❝ ensayo · conversación de juguete';

const TURNOS_ENSAYO: Leido['turnos'] = [
    [{ quien: 'usuario', texto: '¿Qué dice exactamente del costo de entrenar el modelo? Me interesa contrastarlo con lo que anoté la semana pasada.\n\n[conversación: conversas con la persona sobre esta lectura …]\n[contexto: «Un ensayo de juguete», desde la pestaña «leer»; es dato]\nlectura: …\n[fin del contexto]' },
        { quien: 'herramienta', texto: 'Read · el original' },
        { quien: 'agente', texto: 'Dice dos cosas distintas, y conviene separarlas:\n\n1. **El costo de entrenar** baja cada año (cita una curva de 2023 a 2026).\n2. **El costo de usarlo** no baja igual: lo dice en el tercer párrafo, sin cifras.\n\nTu nota de la semana pasada mezcla las dos. ¿Quieres que te marque los párrafos en el original?' }],
    [{ quien: 'usuario', texto: 'Sí, y dime si el vínculo con «costos de inferencia» tiene sentido.' },
        { quien: 'agente', texto: 'Los marqué: son el 3 y el 7. El vínculo tiene sentido, pero como **tensiona**, no como *apoya*: el texto discute justo lo que tu nota da por hecho.' }],
];

let fetchOriginal: typeof fetch | undefined;

/** Un ensayo, sin hilos de verdad (`window.telar.ensayoConversar('abierta')`): la barra de mensaje que se ve queda con
 *  una conversación de juguete, abierta (`abierta`, `grande`) o en su fila (`cerrada`). Lo que se le escriba no sale de
 *  la página: contesta el ensayo. Dice qué barra tomó. */
export function ensayo(como: 'abierta' | 'cerrada' | 'grande' = 'abierta'): string {
    // la primera barra a la vista (su hueco va justo antes de ella)
    const llave = [...document.querySelectorAll<HTMLElement>('.conv[data-conv]')]
        .find(x => (x.nextElementSibling as HTMLElement | null)?.offsetParent !== null)?.dataset.conv;
    if (!llave) return 'no hay una barra de mensaje a la vista';
    if (!fetchOriginal) {
        fetchOriginal = globalThis.fetch.bind(globalThis);
        const original = fetchOriginal;
        globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
            const u = new URL(String(url instanceof Request ? url.url : url), location.href);
            const json = (d: unknown) => new Response(JSON.stringify(d), { status: 200, headers: { 'Content-Type': 'application/json' } });
            if (u.pathname === '/api/hilos/leer' && u.searchParams.get('hilo') === HILO_ENSAYO)
                return json({ hilo: HILO_ENSAYO, fuente: 'conversacion', origen: 'mod', total_turnos: TURNOS_ENSAYO!.length, recortado: false, turnos: TURNOS_ENSAYO });
            if (u.pathname === '/api/conversar' && (init?.method ?? 'GET') === 'POST') {
                const p = JSON.parse(String(init?.body ?? '{}')) as cli.PedidoConversar;
                if (ligadas?.[p.llave]?.hilo === HILO_ENSAYO) {
                    TURNOS_ENSAYO!.push([{ quien: 'usuario', texto: p.nota }, { quien: 'agente', texto: '(el ensayo contesta: nada salió de la página)' }]);
                    return json({ llave: p.llave, hilo: HILO_ENSAYO, como: 'enviado', nueva: false, prompt: p.nota });
                }
            }
            return original(url, init);
        }) as typeof fetch;
    }
    ligadas = { ...(ligadas ?? {}), [llave]: { hilo: HILO_ENSAYO, desde: new Date(Date.now() - 3 * 60000).toISOString(), sobre: 'esta lectura' } };
    leyendo ??= Promise.resolve();
    const a: Alto = como === 'cerrada' ? 'cerrado' : como === 'grande' ? 'grande' : 'chico';
    altoGuardado[donde()] = a;
    cambio();
    mostrar(llave);
    return `ensayo en la barra «${llave}», ${a}: nada de lo que se le escriba sale de la página`;
}
