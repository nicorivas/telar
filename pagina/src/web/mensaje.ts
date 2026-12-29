// Lo que hace la barra de mensaje (componentes/mensaje.ts) en cualquier lugar de la página: escribirle a un hilo o a un
// agente sobre la cosa que se mira, sin abrir una ventana. Por dentro es la instrucción de siempre (web/instruccion.ts,
// docs/propuestas/instruccion.md): adónde iría «su hilo» lo dice telar (`POST /actuar/adonde`) y lo escrito sale por
// `POST /actuar` con el contexto de la cosa (su dirección, o la fila que la pantalla ya tiene) o un
// contexto libre. La diferencia es la forma: una fila, sin skill ni «dejarla escrita»; lo escrito llega tal cual (un
// «/tarea revisa…» empieza con la skill, como la escribiría la ventana).
//
// Cómo se usa: la vista pone `barra({ direccion, fila, sobre: 'T84' })` donde quiere la fila (su HTML), y nada más: el
// estado de cada barra (el destino elegido, lo último que pasó) vive aquí por su llave (la dirección de la cosa), y lo
// escrito y no mandado, en el borrador de esa cosa, el mismo de la ventana de la instrucción (abrirla trae lo que se
// escribió aquí, y al revés). Repintar la vista no pierde nada: la barra sale igual, con lo escrito; el foco y el cursor
// los devuelve `alPintar` (el dashboard lo llama al pintar).
//
// · el destino de fábrica: el de la instrucción. Con una cosa, «su hilo» (el de su proyecto, que dice telar); si no tiene,
//   el de `[instruccion] destino` y si no, el primer agente. Sin cosa (un contexto libre), `[instruccion] destino` o uno
//   nuevo. La vista puede pedir otro (`a`).
// · elegir otro: un clic en el destino abre la lista junto a él (ui.menu: un filtro y filas `item()`): su hilo, uno nuevo
//   y, como en ⌘K y en su orden (web/buscador-hilos.ts), los hilos y después los agentes, con sus íconos. Solo los del
//   mundo puesto: ni hilos ni agentes de otro mundo.
// · las teclas: ⏎ envía, ⇧⏎ es una línea nueva (la regla de una caja en una fila, como la de la terminal y la de la
//   conversación; ⌘⏎ también envía), ⎋ suelta el campo. Solo mientras se escribe en ella: no toma el foco sola, ni al
//   pintarse ni al llegar su hilo, así que no le quita teclas a la terminal ni a otra caja; y las letras escritas en ella
//   no llegan a los atajos del dashboard.
// · después de enviar: arriba del campo, a quién fue (su nombre abre su hilo) y cómo le llegó; si falló, por qué, y lo
//   escrito vuelve al campo.
// · un destino propio de la vista (`propio`): lo escrito no va a un hilo sino a lo que la vista diga (en una lectura, un
//   comentario en su ficha: vistas/dashboard/leer.ts). Va primero en la lista, y con `a: PROPIO` es el de entrada; los
//   demás (un hilo nuevo, otro hilo, un agente) siguen ahí, con lo que la vista ponga de contexto.
// · «conversar» (`CONVERSAR`), en toda barra de una cosa: preguntar o comentar con un agente sobre ella y ver lo que
//   contesta ahí mismo, en un panel sobre la barra (web/conversar.ts). La primera vez abre un hilo con su contexto, que
//   queda ligado a la cosa; después, la barra le escribe a ese hilo. Cuando la cosa ya tiene conversación, es el destino
//   de entrada (su panel está justo encima). La barra deja el hueco del panel justo antes de ella. En el teléfono, la
//   conversación es una hoja sobre lo que se lee, cerrada de entrada: la abre y la cierra el ícono de la barra, entre el
//   campo y enviar, con cuántos mensajes tiene (`conversar.boton`, `alternar`).

import * as cli from '../cli';
import { modelo } from '../modelo';
import { barraMensaje, dijoMensaje, type DestinoMensaje, type DijoMensaje } from '../componentes/mensaje';
import { sobreMensaje, type SobreMensaje } from '../componentes/mensaje-sobre';
import { leer as leerEscrito, guardar as guardarEscrito } from './guardado';
import { agentesNombrados, hilosNombrados, porPeso } from './buscador-hilos';
import * as conversar from './conversar';
import { conTeclas, crecer, tactil, tecla } from './mensaje-campo';
import { C, I } from './iconos';
import * as ui from './ui';

/** El valor de «un hilo nuevo» (el mismo de la ventana de la instrucción: un hilo no se puede llamar así). */
export const NUEVO = '+nuevo';
/** El valor del destino propio de la vista (`propio`): tampoco es el nombre de un hilo. */
export const PROPIO = '+propio';
/** El valor de «conversar sobre esto» (web/conversar.ts): tampoco es el nombre de un hilo. */
export const CONVERSAR = '+conversar';

/** Un destino que no es un hilo: lo atiende la vista (`enviar`). */
export interface Propio {
    /** cómo se ve en la barra y en la lista («comentario»), su ícono, su tinta y lo que es, en el globo */
    nombre: string; icono: string; color: string; detalle: string;
    /** lo que dice el campo vacío */
    placeholder: string;
    /** lo que hace con lo escrito: undefined si quedó (o qué decir: `dicho`), o por qué no (y lo escrito vuelve al campo) */
    enviar: (texto: string) => Promise<string | undefined | { dicho: string }>;
    /** lo que dice la barra cuando quedó («guardado en la ficha»), si `enviar` no dice otra cosa */
    dicho?: string;
}

/** Lo que pone la vista: de qué se habla y lo que viene pedido. */
export interface ContextoMensaje {
    /** la cosa de la que se habla (`tarea:T84`): su contexto va con lo escrito */
    direccion?: string;
    /** la fila de un pendiente que la pantalla ya tiene: ahorra buscarla, y nombra uno sin dirección */
    fila?: cli.FilaConocida;
    /** un texto del que se habla que no es una cosa (un chat, la pantalla que se mira): va entero debajo de lo escrito.
     *  Una función se llama al enviar: el contexto es el de ese momento (los filtros, las filas a la vista) */
    contexto?: cli.ContextoLibre | (() => cli.ContextoLibre | Promise<cli.ContextoLibre>);
    /** cómo se nombra la cosa en el campo vacío («T84»); sin esto, su dirección */
    sobre?: string;
    /** el destino de entrada: '' su hilo, `NUEVO`, o el nombre de un hilo o un agente (lo elegido a mano gana) */
    a?: string;
    /** sin cosa, con un hilo nuevo: cómo se llama */
    nombre?: string;
    /** de qué es la barra, si no es la dirección de la cosa (ni su ref) */
    llave?: string;
    /** al llegar, con lo que se escribió: lo que la vista quiera hacer (foco olvida la ficha guardada: su historia cambió) */
    alEnviar?: (r: cli.JsonActuado, texto: string) => void;
    /** el contexto a la vista en la barra, con su ✕ (web/barra-unica.ts): el campo vacío ya no lo repite. `esDestino`: lo que se
     *  mira es un hilo, que es a quién se le escribe (`propio`, o «su hilo» si está cerrado): solo se ve, y solo va, si se elige a
     *  otro; y lo elegido para lo escrito en otra parte no manda ahí */
    ficha?: SobreMensaje;
    esDestino?: boolean;
    /** la llave de su borrador, si no es la de la cosa: la barra de la página tiene uno solo, y lo escrito sigue en ella
     *  aunque cambie de qué se habla (`pasar`) */
    borrador?: string;
    /** un destino que no es un hilo, que atiende la vista (un comentario): `a: PROPIO` lo pone de entrada */
    propio?: Propio;
    /** «conversar» (web/conversar.ts): `false`, sin él; `sobre`, cómo se nombra la cosa en el encuadre del agente («la
     *  lectura «…»»; si no, `sobre` de arriba); `primero: false`, no es el de entrada aunque la cosa ya tenga conversación */
    conversar?: false | { sobre?: string; primero?: boolean };
}

/** Lo que se sabe de una barra, por su llave. */
export interface Estado {
    c: ContextoMensaje;
    llave: string;
    /** adónde iría «su hilo» (telar); `leyendo` mientras se pregunta */
    adonde?: cli.JsonAdonde;
    leyendo?: Promise<void>;
    /** lo que pasó con lo último que se mandó */
    dijo?: DijoMensaje;
    enviando?: boolean;
}

/** Lo escrito y no mandado de una cosa, con a quién: el borrador de la ventana de la instrucción (la skill es suya; aquí
 *  se deja como estaba). */
interface Borrador { texto: string; a: string; skill: string }
const llaveBorrador = (e: Estado): string => `instruccion:${e.c.borrador ?? e.llave}`;
const borrador = (e: Estado) => leerEscrito<Borrador>(llaveBorrador(e));
function guardarBorrador(e: Estado, cambios: Partial<Borrador>): void {
    const antes = borrador(e) ?? { texto: '', a: '', skill: '' };
    const b = { ...antes, ...cambios };
    // sin nada escrito no hay borrador: lo elegido vive igual en el estado de la barra mientras dure la página
    guardarEscrito(llaveBorrador(e), b.texto.trim() ? b : undefined);
}

const barras = new Map<string, Estado>();
/** lo elegido a mano en cada barra (sobrevive a que se escriba y se borre todo) */
const elegidos = new Map<string, string>();
/** Adónde iría «su hilo» de cada cosa, por unos minutos (como la ventana de la instrucción). */
const adondes = new Map<string, { hora: number; r: cli.JsonAdonde }>();

/** El contexto libre que ya está escrito (el que se arma al enviar no se sabe todavía). */
const contextoDe = (c: ContextoMensaje): cli.ContextoLibre | undefined => (typeof c.contexto === 'function' ? undefined : c.contexto);

const llaveDe = (c: ContextoMensaje): string =>
    c.llave || c.direccion || c.fila?.direccion || c.fila?.ref || (c.contexto ? `contexto:${contextoDe(c)?.origen ?? ''}|${contextoDe(c)?.titulo ?? ''}` : 'mensaje');
const conCosa = (c: ContextoMensaje): boolean => !!(c.direccion || c.fila);
/** Si la barra puede conversar: una cosa (o un contexto libre) de la que se habla, y la vista no lo apagó. */
const conversa = (c: ContextoMensaje): boolean => c.conversar !== false && (conCosa(c) || !!c.contexto);

/** La dirección de un hilo para abrirlo (con su máquina, si es de otra). */
const direccionHilo = (nombre: string, maquina = '') => `hilo:${encodeURIComponent(nombre)}${maquina ? `@${maquina}` : ''}`;

/** Lo que se le puede elegir, en el mundo puesto (web/buscador-hilos.ts): los hilos y los agentes. Uno de otra
 *  máquina, solo con bus (le llega por él). */
export function elegibles(): { hilos: ReturnType<typeof hilosNombrados>; agentes: ReturnType<typeof agentesNombrados> } {
    return {
        hilos: porPeso(hilosNombrados().filter(h => !h.hilo.remoto || modelo.hayBus)),
        agentes: porPeso(agentesNombrados()),
    };
}

/** Cómo le llega a un hilo de la lista, en pocas palabras (como la ventana de la instrucción). */
function comoLlega(h: cli.JsonHilo): string {
    if (h.vivo) return h.remoto ? `en ${h.remoto}: por el bus` : 'abierto: se le escribe';
    return `${h.archivado ? 'archivado' : 'cerrado'}: se retoma${h.remoto ? ` en ${h.remoto}` : ''}`;
}

/** Un hilo como destino: su nombre, el ícono que le pone ⌘K y su azul. */
function deHilo(h: cli.JsonHilo, valor = h.nombre, detalle = comoLlega(h)): DestinoMensaje {
    return { valor, nombre: cli.nombreVisible(h), icono: h.archivado ? I.archivar : h.vivo ? I.lleno : I.vacio, color: C.ir, detalle };
}

/** «su hilo», cuando telar dijo cuál: un hilo, uno que se le abre, o un agente que se lo encarga. */
function suHilo(a: cli.JsonAdonde): DestinoMensaje {
    const detalle = ({ hilo: 'su hilo: se le escribe', dormido: 'su hilo: se retoma con su conversación', abrir: `su hilo: se le abre uno en ${a.carpeta || 'la raíz'}`,
        agente: 'agente: se le encarga, en un hilo suyo', bus: `su hilo, en ${a.maquina}: le llega por el bus` } as Record<string, string>)[a.como] ?? 'su hilo';
    if (a.como === 'agente') return { valor: '', nombre: a.destino, icono: I.agente, color: C.agente, detalle };
    if (a.como === 'abrir' && !a.propio) return { valor: '', nombre: a.destino || 'hilo nuevo', icono: I.nuevo, color: C.hecho, detalle };
    const h = modelo.hilos.find(x => x.nombre === a.destino);
    return h ? deHilo(h, '', detalle) : { valor: '', nombre: a.destino, icono: I.lleno, color: C.ir, detalle };
}

/** Un nombre (de un hilo o de un agente) como destino; undefined si no se le puede mandar desde aquí (otro mundo). */
function porNombre(nombre: string): DestinoMensaje | undefined {
    const { hilos, agentes } = elegibles();
    const ag = agentes.find(x => x.nombre === nombre);
    if (ag) return { valor: nombre, nombre, icono: I.agente, color: C.agente, detalle: 'agente: se le encarga' };
    const h = hilos.find(x => x.nombre === nombre)?.hilo;
    return h ? deHilo(h) : undefined;
}

const NUEVO_DESTINO = (e: Estado): DestinoMensaje => ({ valor: NUEVO, nombre: 'hilo nuevo', icono: I.nuevo, color: C.hecho,
    detalle: conCosa(e.c) ? `uno nuevo para esto, en ${e.adonde?.carpeta || 'la raíz'}` : e.c.nombre ? `«${e.c.nombre}», en la raíz` : 'en la raíz' });

const PROPIO_DESTINO = (p: Propio): DestinoMensaje => ({ valor: PROPIO, nombre: p.nombre, icono: p.icono, color: p.color, detalle: p.detalle });

/** «conversar»: la conversación de la cosa, si ya tiene (un hilo, en azul), o una nueva (en verde, como un hilo nuevo). */
function CONVERSAR_DESTINO(e: Estado): DestinoMensaje {
    const l = conversar.ligada(e.llave);
    return l ? { valor: CONVERSAR, nombre: 'conversación', icono: I.conversacion, color: C.ir, detalle: `la conversación sobre esto, en «${l.hilo}»: lo que conteste se ve aquí arriba` }
        : { valor: CONVERSAR, nombre: 'conversar', icono: I.conversacion, color: C.hecho,
            detalle: 'una conversación nueva con un agente sobre esto: lo que conteste se ve aquí arriba, y la próxima vez sigue la misma' };
}

/** Lo elegido a mano: en esta barra, o con lo escrito (su borrador). Con el borrador de la página, primero lo de lo escrito,
 *  que se eligió para este texto; pero «comentario» o «conversar» no, si la cosa de ahora no los tiene. */
function queridoDe(e: Estado): string | undefined {
    const deLoEscrito = borrador(e)?.a || undefined, deLaBarra = elegidos.get(e.llave);
    const sirve = (v: string | undefined) => (v === PROPIO && !e.c.propio || v === CONVERSAR && !conversa(e.c) ? undefined : v);
    if (e.c.esDestino) return sirve(deLaBarra);
    return e.c.borrador ? sirve(deLoEscrito) ?? sirve(deLaBarra) : deLaBarra ?? deLoEscrito;
}

/** El destino de una barra: lo elegido a mano (o lo pedido, o lo del borrador), y si no, el de fábrica. */
export function destinoDe(e: Estado, aMano = queridoDe(e)): { destino: DestinoMensaje; buscando: boolean } {
    // (un borrador sin destino, «», es el de fábrica: no pide nada)
    // la conversación de la cosa, si ya tiene, gana sobre el de entrada de la vista: su panel está justo encima, y lo que
    // se escribe ahí es para ella (salvo `conversar.primero: false`)
    const primero = conversa(e.c) && (e.c.conversar ? e.c.conversar.primero !== false : true) && conversar.ligada(e.llave) ? CONVERSAR : undefined;
    const querido = aMano ?? primero ?? e.c.a;
    if (querido === PROPIO && e.c.propio) return { destino: PROPIO_DESTINO(e.c.propio), buscando: false };
    if (querido === CONVERSAR && conversa(e.c)) return { destino: CONVERSAR_DESTINO(e), buscando: false };
    if (querido === NUEVO) return { destino: NUEVO_DESTINO(e), buscando: false };
    // sin los hilos leídos todavía (la página recién abierta), no se sabe quién se ve: se espera, en vez de caer en otro
    // (un pedido que no se encuentra caería en uno nuevo)
    if (!modelo.leido) return { destino: { valor: querido ?? '', nombre: querido || 'su hilo', icono: I.lleno, color: C.ir, detalle: 'leyendo los hilos…' }, buscando: true };
    if (querido) {
        const d = porNombre(querido);
        if (d) return { destino: d, buscando: false };
        // uno pedido que no está en ninguna parte (todavía: la lista se relee) no cae en otro sin decirlo: se espera, y si no
        // aparece, se pide elegir; uno de otro mundo, sí, al de fábrica (no se le manda nada a lo que no se ve)
        const existe = modelo.hilos.some(h => h.nombre === querido) || modelo.secciones.some(x => x.grupo === 'agentes' && x.nombre === querido);
        if (!existe) return { destino: { valor: querido, nombre: querido, icono: I.vacio, color: C.quitar, detalle: 'no lo encuentro: elige a quién' }, buscando: true };
    }
    if (conCosa(e.c)) {
        if (!e.adonde) return { destino: { valor: '', nombre: 'su hilo', icono: I.lleno, color: C.ir, detalle: 'buscando cuál…' }, buscando: true };
        if (!e.adonde.falta) return { destino: suHilo(e.adonde), buscando: false };
    }
    // sin su hilo: el agente de `[instruccion] destino`, o como la ventana el primero (de los del mundo puesto), y la barra dice por qué
    if (conCosa(e.c)) {
        const pedido = modelo.instruccionA ? agentesNombrados().find(x => x.nombre === modelo.instruccionA) : undefined;
        const primero = pedido ?? agentesNombrados()[0];
        if (primero) return { destino: { valor: primero.nombre, nombre: primero.nombre, icono: I.agente, color: C.agente,
            detalle: `agente: se le encarga (${e.adonde?.falta || 'no tiene hilo propio'})` }, buscando: false };
        return { destino: NUEVO_DESTINO(e), buscando: false };
    }
    // sin cosa (un contexto libre): el de `[instruccion] destino`, o uno nuevo
    const deFabrica = modelo.instruccionA ? porNombre(modelo.instruccionA) : undefined;
    return { destino: deFabrica ?? NUEVO_DESTINO(e), buscando: false };
}

function placeholder(e: Estado, d: DestinoMensaje): string {
    if (d.valor === PROPIO && e.c.propio) return e.c.propio.placeholder;
    const sobre = e.c.ficha ? '' : e.c.sobre || e.c.direccion || e.c.fila?.ref || contextoDe(e.c)?.titulo || '';
    // en el teléfono (angosto) el nombre del destino no se ve, solo su ícono (mensaje.css): lo dice el campo, y corto
    if (e.c.ficha && document.body.classList.contains('angosto') && d.valor !== CONVERSAR) return d.valor === NUEVO ? 'a un hilo nuevo' : d.nombre === 'su hilo' ? 'a su hilo' : `a ${d.nombre}`;
    // con el teclado de la pantalla, sin las teclas: ahí ⏎ es una línea nueva y se envía con el ícono (web/mensaje-campo.ts)
    if (d.valor === CONVERSAR) return conversar.ligada(e.llave)
        ? conTeclas(`sigue la conversación${sobre ? ` sobre ${sobre}` : ''}`, '⏎ envía, ⇧⏎ línea nueva')
        : `pregunta o comenta${sobre ? ` ${sobre}` : ''}: ${tactil() ? 'se abre' : '⏎ abre'} una conversación con un agente`;
    const a = d.valor === NUEVO ? 'a un hilo nuevo' : d.nombre === 'su hilo' ? 'a su hilo' : d.nombre;
    return conTeclas(`escríbele ${d.valor === NUEVO || d.nombre === 'su hilo' ? a : `a ${a}`}${sobre ? ` sobre ${sobre}` : ''}`, '⏎ envía, ⇧⏎ línea nueva');
}

/** Las props de la barra, de su estado. */
function props(e: Estado): Parameters<typeof barraMensaje>[0] {
    const { destino, buscando } = destinoDe(e);
    return { llave: e.llave, destino, buscando, texto: borrador(e)?.texto ?? '', placeholder: placeholder(e, destino), dijo: e.dijo,
        sobre: e.c.ficha && !(e.c.esDestino && (destino.valor === PROPIO || destino.valor === '')) ? sobreMensaje(e.c.ficha) : undefined,
        conv: conversa(e.c) ? conversar.boton(e.llave) : undefined };
}

/** Preguntarle a telar adónde iría «su hilo» (una vez cada unos minutos por cosa); al llegar, la barra lo dice. */
function preguntar(e: Estado): void {
    if (!conCosa(e.c) || e.adonde || e.leyendo) return;
    const llave = e.c.direccion || e.c.fila?.ref || '';
    const g = adondes.get(llave);
    if (g && Date.now() - g.hora < 5 * 60_000) { e.adonde = g.r; return; }
    e.leyendo = cli.adonde(e.c.direccion ?? e.c.fila?.direccion ?? '', e.c.fila).then(r => {
        e.adonde = r.datos ?? { destino: '', como: '', maquina: '', carpeta: '', nuevo: false, contexto: '', titulo: '', propio: false, falta: r.error ?? 'no sé cuál es su hilo' };
        if (r.datos) adondes.set(llave, { hora: Date.now(), r: r.datos });
        e.leyendo = undefined;
        refrescar(e.llave);
    });
}

/** El estado de la barra de una cosa, con lo que dice de ella ahora. */
function estadoDe(c: ContextoMensaje): Estado {
    const llave = llaveDe(c);
    let e = barras.get(llave);
    if (!e) { e = { c, llave }; barras.set(llave, e); } else e.c = c;
    preguntar(e);
    return e;
}

/** La barra de mensaje de una cosa, en HTML (componentes/mensaje.ts), con lo que se sabe de ella. La vista la pone donde
 *  quiere; lo demás lo atiende `atender`. */
export function barra(c: ContextoMensaje): string {
    const e = estadoDe(c), llave = e.llave;
    // el panel de su conversación va justo antes (web/conversar.ts: lo llena al pintar)
    return (conversa(c) ? conversar.hueco(llave) : '') + barraMensaje(props(e));
}

/** Las barras de esa llave en la página (puede haber más de una: el catálogo). */
const enLaPagina = (llave: string, raiz: ParentNode = document): HTMLElement[] =>
    [...raiz.querySelectorAll<HTMLElement>('.mensaje[data-mensaje]')].filter(x => x.dataset.mensaje === llave);

/** La barra que ya está en `raiz` pasa a ser de otra cosa: cambian su contexto, su destino y su conversación, y el campo es
 *  el mismo (lo escrito, el foco y el cursor siguen). Sin barra todavía, la pone. */
export function pasar(raiz: HTMLElement, c: ContextoMensaje): void {
    const el = raiz.querySelector<HTMLElement>(':scope > .mensaje[data-mensaje]');
    if (!el) { raiz.innerHTML = barra(c); alPintar(raiz); return; }
    const e = estadoDe(c);
    el.dataset.mensaje = e.llave;
    const hueco = raiz.querySelector<HTMLElement>(':scope > .conv');
    if (!conversa(c)) hueco?.remove();
    else if (hueco) hueco.dataset.conv = e.llave;
    else el.insertAdjacentHTML('beforebegin', conversar.hueco(e.llave));
    refrescar(e.llave);
    conversar.alPintar(raiz);
}

/** Cambiar `antes` por una copia de `nueva` solo si no son iguales: lo que se repinta igual sigue siendo el mismo elemento. */
function cambiar(antes: Element, nueva: Element): void {
    if (antes.outerHTML !== nueva.outerHTML) antes.replaceWith(nueva.cloneNode(true));
}

/** Poner al día lo que se ve de una barra sin tocar su campo (lo escrito, el foco y el cursor siguen): el destino, lo
 *  último que pasó, enviar y lo que dice el campo vacío. Lo que no cambió no se toca: la barra se pone al día seguido (cada
 *  vez que se releen los hilos, cada vez que algo de la página avisa), y un clic que empieza en un elemento y termina en su
 *  reemplazo no llega a ninguno (el destino no abría su lista). */
export function refrescar(llave: string): void {
    const e = barras.get(llave);
    if (!e) return;
    const t = document.createElement('template');
    t.innerHTML = barraMensaje(props(e));
    const nueva = t.content.firstElementChild as HTMLElement;
    nueva.classList.toggle('ocupada', !!e.enviando);
    for (const el of enLaPagina(llave)) {
        if (el.className !== nueva.className) el.className = nueva.className;
        const destino = el.querySelector('.mensaje-destino');
        if (destino) cambiar(destino, nueva.querySelector('.mensaje-destino')!);
        const ficha = nueva.querySelector('.mensaje-sobre'), fichaAntes = el.querySelector('.mensaje-sobre');
        if (!ficha) fichaAntes?.remove();
        else if (!fichaAntes) el.querySelector('.mensaje-destino')?.after(ficha.cloneNode(true));
        else cambiar(fichaAntes, ficha);
        const campo = el.querySelector<HTMLTextAreaElement>('.mensaje-campo');
        const dice = nueva.querySelector<HTMLTextAreaElement>('.mensaje-campo')!.placeholder;
        if (campo && campo.placeholder !== dice) { campo.placeholder = dice; campo.setAttribute('aria-label', dice); }
        el.querySelector('.mensaje-enviar')?.classList.toggle('listo', !!campo?.value.trim());
        // el botón de la conversación: aparece cuando la cosa tiene una, con lo que diga su panel
        const conv = nueva.querySelector('.mensaje-conv'), convAntes = el.querySelector('.mensaje-conv');
        if (conv) { if (convAntes) cambiar(convAntes, conv); else el.querySelector('.mensaje-enviar')?.before(conv.cloneNode(true)); }
        else convAntes?.remove();
        const dijo = el.querySelector('.mensaje-dijo');
        if (e.dijo) {
            const t2 = document.createElement('template');
            t2.innerHTML = dijoMensaje(e.dijo);
            if (dijo) cambiar(dijo, t2.content.firstElementChild!); else el.prepend(t2.content.firstElementChild!);
        } else dijo?.remove();
    }
}

/** Cómo le llegó, en palabras: lo que dice telar (sin repetir «enviado», que ya dice la línea). */
function comoFue(r: cli.JsonActuado): string {
    return [r.maquina ? `en ${r.maquina}` : '', r.como === 'enviado' ? '' : r.como, r.aviso].filter(Boolean).join(' · ');
}

/** Lo escrito sale del campo y del borrador: va en camino. */
function sacar(e: Estado): void {
    for (const x of enLaPagina(e.llave)) { const c = x.querySelector<HTMLTextAreaElement>('.mensaje-campo'); if (c) { c.value = ''; crecer(c); } }
    guardarBorrador(e, { texto: '' });
    refrescar(e.llave);
}

/** No salió: lo escrito vuelve al campo (si no se escribió otra cosa mientras), con el porqué. Si la barra ya es de otra cosa,
 *  vuelve igual, que es el mismo campo, y el porqué se dice en la página. */
function devolver(e: Estado, texto: string, aMano: string | undefined, error: string, destino?: string): void {
    e.enviando = false;
    e.dijo = { estado: 'error', ...(destino ? { destino } : {}), texto: error };
    const suyas = enLaPagina(e.llave);
    const donde = suyas.length || !e.c.borrador ? suyas : [...barras.values()].filter(x => x.c.borrador === e.c.borrador).flatMap(x => enLaPagina(x.llave));
    const campos = [...new Set(donde)].map(x => x.querySelector<HTMLTextAreaElement>('.mensaje-campo')).filter(c => !!c);
    // (sin la barra en la página, en el borrador: vuelve con ella)
    if (campos.every(c => !c.value.trim())) {
        for (const c of campos) { c.value = texto; crecer(c); c.closest('.mensaje')?.querySelector('.mensaje-enviar')?.classList.add('listo'); }
        guardarBorrador(e, { texto, ...(aMano ? { a: aMano } : {}) });
    }
    if (!suyas.length) ui.estado(`no se envió: ${error}`, 6000);
    refrescar(e.llave);
}

/** Mandar lo escrito en la barra `llave`. Devuelve lo que pasó (undefined si no salió). */
export async function enviar(llave: string): Promise<cli.JsonActuado | undefined> {
    const e = barras.get(llave);
    const el = enLaPagina(llave)[0];
    const campo = el?.querySelector<HTMLTextAreaElement>('.mensaje-campo');
    if (!e || !campo || e.enviando) return undefined;
    const texto = campo.value.trim();
    if (!texto) { campo.focus(); return undefined; }
    // de qué se habla y a quién es lo de ahora: lo que se abra mientras esto sale no lo cambia
    const abierto = e.c;
    const armado = Promise.resolve(typeof abierto.contexto === 'function' ? abierto.contexto() : abierto.contexto).then(x => ({ x }), () => undefined);
    const elegido = queridoDe(e);
    e.enviando = true;
    const enCamino = (d: DestinoMensaje): DijoMensaje => ({ estado: 'enviando', texto: '', destino: d.valor === NUEVO ? 'un hilo nuevo' : d.nombre });
    const yaSe = destinoDe(e, elegido);
    e.dijo = yaSe.buscando || yaSe.destino.valor === PROPIO || yaSe.destino.valor === CONVERSAR ? { estado: 'enviando', texto: '' } : enCamino(yaSe.destino);
    // lo escrito sale del campo al tiro (y del borrador); si no llega, vuelve
    sacar(e);
    // mientras se sabe a quién (su hilo, que dice telar; los hilos, recién abierta la página), se espera un poco
    if (e.leyendo) await e.leyendo;
    for (let i = 0; i < 40 && destinoDe(e, elegido).buscando; i++) await new Promise(r => setTimeout(r, 250));
    const { destino, buscando } = destinoDe(e, elegido);
    const fallo = (que: string) => { devolver(e, texto, elegido, que); return undefined; };
    const listo = await armado;
    if (!listo) return fallo('no pude armar el contexto: prueba de nuevo, o quítalo con la ✕');
    // el contexto libre lleva la dirección que se ve en la barra (una pestaña con sus filtros, unas líneas de un archivo): el
    // agente la recibe tal cual y la abre con `telar objeto`
    const dir = abierto.ficha && !abierto.ficha.quitado ? abierto.ficha.direccion : '';
    const c = { ...abierto, contexto: listo.x && dir && !listo.x.direccion ? { ...listo.x, direccion: dir } : listo.x };
    if (buscando) return fallo(modelo.leido && destino.valor ? `no encuentro a «${destino.valor}»: elige a quién` : 'todavía no sé a quién: prueba en un momento');
    if (destino.valor === '' && e.adonde?.falta) return fallo(e.adonde.falta);
    if (destino.valor === PROPIO && c.propio) return enviarPropio(e, c.propio, texto);
    if (destino.valor === CONVERSAR) return enviarConversar(e, c, texto);
    const pedido: cli.PedidoInstruccion = {
        nota: texto,
        ...(c.direccion ? { direccion: c.direccion } : {}), ...(c.fila ? { fila: c.fila } : {}),
        ...(destino.valor === NUEVO ? { nuevo: true } : destino.valor ? { a: destino.valor } : {}),
        ...(destino.valor === NUEVO && !conCosa(c) && c.nombre ? { nombre: c.nombre } : {}),
        ...(c.contexto ? { contexto: c.contexto } : {}),
    };
    e.dijo = enCamino(destino);
    refrescar(llave);
    const r = await cli.actuar(pedido);
    if (!r.datos) { devolver(e, texto, elegido, r.error ?? 'no se pudo', e.dijo.destino); return undefined; }
    e.enviando = false;
    e.dijo = { estado: 'llego', destino: r.datos.destino, direccion: direccionHilo(r.datos.destino, r.datos.maquina), texto: comoFue(r.datos) };
    // su hilo pudo cambiar (se abrió, se retomó): la próxima vez se pregunta de nuevo
    adondes.delete(e.c.direccion || e.c.fila?.ref || '');
    if (destino.valor === '') { e.adonde = undefined; preguntar(e); }
    refrescar(llave);
    c.alEnviar?.(r.datos, texto);
    void modelo.sondear();
    return r.datos;
}

/** Lo escrito (ya fuera del campo), al destino propio de la vista; si no quedó, vuelve con el porqué. Devuelve lo que pasó
 *  como si hubiera llegado a alguien (`como`: el nombre del destino), o undefined. */
async function enviarPropio(e: Estado, p: Propio, texto: string): Promise<cli.JsonActuado | undefined> {
    e.dijo = { estado: 'enviando', texto: p.nombre };
    refrescar(e.llave);
    const r = await p.enviar(texto);
    if (typeof r === 'string') { devolver(e, texto, PROPIO, r); return undefined; }
    e.enviando = false;
    // (con «» no hay nada que decir: lo escrito ya se ve donde quedó)
    const dicho = r?.dicho ?? p.dicho ?? p.nombre;
    e.dijo = dicho ? { estado: 'llego', texto: dicho } : undefined;
    refrescar(e.llave);
    return { destino: '', como: p.nombre, prompt: texto };
}

/** Lo escrito (ya fuera del campo), a la conversación de la cosa (web/conversar.ts); lo que conteste el agente se ve en el
 *  panel sobre la barra (que se abre), así que la barra no repite «enviado». Si no salió, vuelve con el porqué. */
async function enviarConversar(e: Estado, c: ContextoMensaje & { contexto?: cli.ContextoLibre }, texto: string): Promise<cli.JsonActuado | undefined> {
    const llave = e.llave;
    e.dijo = { estado: 'enviando', texto: conversar.ligada(llave) ? 'a la conversación' : 'abriendo una conversación' };
    refrescar(llave);
    const sobre = (c.conversar && c.conversar.sobre) || c.sobre || '';
    const { r, error } = await conversar.enviar(llave, texto, {
        ...(c.direccion ? { direccion: c.direccion } : {}), ...(c.fila ? { fila: c.fila } : {}),
        ...(c.contexto ? { contexto: c.contexto } : {}), ...(c.nombre ? { nombre: c.nombre } : {}), ...(sobre ? { sobre } : {}),
    });
    if (!r) { devolver(e, texto, CONVERSAR, error ?? 'no se pudo'); return undefined; }
    e.enviando = false;
    // el panel lo muestra; sin panel en la página (una barra suelta), la línea de siempre
    e.dijo = conversar.tieneHueco(llave) ? undefined
        : { estado: 'llego', destino: r.hilo, direccion: conversar.direccionHilo(r.hilo, r.maquina), texto: r.nueva ? 'conversación nueva' : comoFue({ ...r, destino: r.hilo, prompt: '' }) };
    elegidos.set(llave, CONVERSAR);
    refrescar(llave);
    return { destino: r.hilo, como: r.como, prompt: r.prompt ?? texto, ...(r.maquina ? { maquina: r.maquina } : {}) };
}

/** Las opciones de la lista de destinos (ui.menu): el propio de la vista, si tiene; su hilo, uno nuevo, los hilos y los
 *  agentes del mundo puesto, en el orden y con los íconos de ⌘K. Cada una con el valor que se elige. */
export function opciones(e: Estado): (ui.Opcion & { valor: string })[] {
    const r: (ui.Opcion & { valor: string })[] = [];
    if (e.c.propio) {
        const p = e.c.propio;
        r.push({ valor: PROPIO, label: p.nombre, description: p.detalle, icono: p.icono, color: p.color });
    }
    if (conversa(e.c)) {
        const d = CONVERSAR_DESTINO(e);
        r.push({ valor: CONVERSAR, label: conversar.ligada(e.llave) ? 'la conversación sobre esto' : 'conversar sobre esto', description: d.detalle, icono: d.icono, color: d.color });
    }
    if (conCosa(e.c) && e.adonde && !e.adonde.falta) {
        const s = suHilo(e.adonde);
        r.push({ valor: '', label: `su hilo · ${s.nombre}`, description: s.detalle, icono: s.icono, color: s.color });
    }
    // uno nuevo: para la cosa, si telar dice que se le puede abrir uno; sin cosa, siempre (en la raíz)
    if (!conCosa(e.c) || e.adonde?.nuevo) { const n = NUEVO_DESTINO(e); r.push({ valor: NUEVO, label: 'hilo nuevo', description: n.detalle, icono: n.icono, color: n.color }); }
    const { hilos, agentes } = elegibles();
    const suyo = e.adonde && !e.adonde.falta ? e.adonde.destino : e.c.esDestino ? e.c.propio?.nombre ?? '' : '';
    const otros = hilos.filter(h => h.nombre !== suyo);
    if (otros.length) {
        r.push({ valor: '', label: 'hilos', separador: true });
        for (const h of otros) r.push({ valor: h.nombre, label: h.titulo, description: h.detalle || comoLlega(h.hilo), icono: h.icono, color: C.ir });
    }
    const ags = agentes.filter(a => a.nombre !== suyo || e.adonde?.como !== 'agente');
    if (ags.length) {
        r.push({ valor: '', label: 'agentes', separador: true });
        for (const a of ags) r.push({ valor: a.nombre, label: a.titulo, description: 'agente: se le encarga', icono: a.icono, color: C.agente });
    }
    return r;
}

/** Elegir a quién, en la lista junto al destino; lo elegido queda para esa barra (y en su borrador). */
export async function elegirDestino(llave: string, junto?: Element): Promise<string | undefined> {
    const e = barras.get(llave);
    if (!e) return undefined;
    if (e.leyendo) await e.leyendo;
    const ops = opciones(e);
    // junto al destino: debajo, o encima si no cabe (la barra suele ir al pie)
    const elegida = await ui.menu(ops, junto, 'a quién');
    if (!elegida) return undefined;
    elegidos.set(llave, elegida.valor);
    if (borrador(e)) guardarBorrador(e, { a: elegida.valor });
    refrescar(llave);
    return elegida.valor;
}

/** Antes de repintar una vista: si se está escribiendo en una barra suya, cuál y dónde está el cursor. */
export function foco(raiz: ParentNode): { llave: string; desde: number; hasta: number } | undefined {
    // (y dónde se leía la conversación de su panel, que repintar movería: web/conversar.ts)
    conversar.antesDePintar(raiz);
    const a = document.activeElement;
    if (!(a instanceof HTMLTextAreaElement) || !a.classList.contains('mensaje-campo') || !(raiz as Node).contains(a)) return undefined;
    const llave = a.closest<HTMLElement>('.mensaje')?.dataset.mensaje;
    return llave === undefined ? undefined : { llave, desde: a.selectionStart, hasta: a.selectionEnd };
}

/** Después de pintar: cada campo, de su alto; y el foco y el cursor de vuelta donde estaban (solo si estaban ahí: la barra
 *  nunca toma el foco sola). */
export function alPintar(raiz: ParentNode, antes?: { llave: string; desde: number; hasta: number }): void {
    for (const c of raiz.querySelectorAll<HTMLTextAreaElement>('.mensaje-campo')) if (c.value) crecer(c);
    // el panel de la conversación de la cosa, en su hueco (web/conversar.ts)
    conversar.alPintar(raiz);
    if (!antes) return;
    const c = enLaPagina(antes.llave, raiz)[0]?.querySelector<HTMLTextAreaElement>('.mensaje-campo');
    if (!c) return;
    c.focus();
    c.setSelectionRange(antes.desde, antes.hasta);
}

/** La barra (`.mensaje`) en que está algo de la página. */
const de = (t: EventTarget | null) => (t as Element | null)?.closest?.<HTMLElement>('.mensaje[data-mensaje]');

/** Las teclas de una barra. Las atiende el documento; la de la página, además, su propio lugar (web/barra-unica.ts), para que
 *  lo que se escribe no llegue a las teclas de la ventana en que esté (el visor). */
export function teclas(ev: KeyboardEvent): void {
    const el = de(ev.target);
    if (!el) return;
    const llave = el.dataset.mensaje!;
    const enCampo = (ev.target as Element).classList.contains('mensaje-campo');
    // en el campo (web/mensaje-campo.ts): ⏎ envía (y ⌘⏎; con el teclado de la pantalla, ⏎ es una línea nueva), ⇧⏎ es
    // una línea nueva, ⎋ lo suelta, y lo demás que se escribe es del campo: no llega a los atajos de una letra del
    // dashboard (con ⌘, ⌃ o ⌥, sí)
    const t = enCampo ? tecla(ev) : undefined;
    if (t === 'enviar') { ev.preventDefault(); ev.stopPropagation(); void enviar(llave); return; }
    if (t === 'salir') { ev.preventDefault(); ev.stopPropagation(); (ev.target as HTMLElement).blur(); return; }
    // en el destino o en enviar, con el teclado: ⏎ y espacio los aprietan
    if (!enCampo && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); ev.stopPropagation(); (ev.target as HTMLElement).click(); return; }
    if (t === 'campo') ev.stopPropagation();
}

let atendiendo = false;

/** Atiende las barras de toda la página (una vez, al arrancar): escribir, enviar, elegir a quién y abrir a quién fue. */
export function atender(doc: Document = document): void {
    if (atendiendo) return;
    atendiendo = true;
    // cuando cambian los hilos o los agentes (se abrió uno, se leyeron), el destino de cada barra a la vista, al día
    modelo.cambio.event(() => { for (const llave of barras.keys()) if (enLaPagina(llave).length) refrescar(llave); });
    // lo mismo cuando se sabe qué cosas tienen conversación (al abrir la página, al abrirse una): su destino y su panel
    conversar.alCambiar(() => {
        for (const llave of barras.keys()) if (enLaPagina(llave).length) { refrescar(llave); conversar.mostrar(llave); }
    });
    conversar.atender();
    doc.addEventListener('input', ev => {
        const c = ev.target as HTMLTextAreaElement;
        if (!c.classList?.contains('mensaje-campo')) return;
        const llave = de(c)?.dataset.mensaje;
        if (llave === undefined) return;
        crecer(c);
        // con a quién va (el elegido, o el que se ve): abrir la ventana de la instrucción sobre lo mismo lo trae igual
        const e = barras.get(llave);
        if (!e) return;
        // (el de la página lleva solo el elegido a mano: el de fábrica es el de lo que esté abierto al enviar)
        const a = e.c.borrador ? borrador(e)?.a || elegidos.get(llave) : elegidos.get(llave) ?? (!destinoDe(e).buscando ? destinoDe(e).destino.valor : undefined);
        guardarBorrador(e, { texto: c.value, ...(a !== undefined ? { a } : {}) });
        de(c)?.querySelector('.mensaje-enviar')?.classList.toggle('listo', !!c.value.trim());
    });
    doc.addEventListener('keydown', teclas);
    doc.addEventListener('click', ev => {
        const t = ev.target as Element | null;
        const el = de(t);
        if (!el) return;
        const llave = el.dataset.mensaje!;
        const destino = t?.closest('[data-mensaje-destino]');
        if (destino) {
            ev.preventDefault(); ev.stopPropagation();
            void elegirDestino(llave, destino).then(v => { if (v !== undefined) enLaPagina(llave)[0]?.querySelector<HTMLTextAreaElement>('.mensaje-campo')?.focus(); });
            return;
        }
        if (t?.closest('[data-mensaje-enviar]')) { ev.preventDefault(); ev.stopPropagation(); void enviar(llave); return; }
        if (t?.closest('[data-mensaje-conv]')) { ev.preventDefault(); ev.stopPropagation(); conversar.alternar(llave); return; }
        const abrir = t?.closest<HTMLElement>('[data-mensaje-abrir]');
        if (abrir?.dataset.mensajeAbrir) { ev.preventDefault(); ev.stopPropagation(); void ui.abrirDireccion(abrir.dataset.mensajeAbrir); }
    });
}

/** Lo que se sabe de la barra `llave` (las pruebas, y quien quiera su lista: `opciones(estado(llave))`). */
export const estado = (llave: string): Estado | undefined => barras.get(llave);

/** Para las pruebas: olvidar lo de cada barra. */
export function olvidar(): void { barras.clear(); elegidos.clear(); adondes.clear(); }
