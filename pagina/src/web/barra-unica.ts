// La barra de mensaje de la página: una sola, siempre abajo (#pie, src/telar/web/indice.html). Desde cualquier pantalla se le
// escribe a un hilo o a un agente, y lo escrito va con lo que está abierto al enviar. La barra es la de siempre
// (web/mensaje.ts: a quién va, el campo, enviar, la conversación sobre la cosa); lo de aquí es su lugar y de dónde sale de qué
// se habla.
//
// El contrato: quien muestra algo dice qué tiene abierto cuando se le pregunta (`Abierto`), y avisa que cambió (`alDia`), sin
// datos. La barra pregunta y se pone al día; no guarda copia de lo de nadie. Quién contesta: lo que está encima (`encima`: el
// visor de un documento) o, sin nada encima, la página (`montar`: navegador/app.ts, que le pregunta al hilo que se ve o a la
// pantalla del dashboard: vistas/dashboard/pantalla.ts, `Pantalla.abierto`).
//
// Lo que se ve: la dirección de lo abierto, «✓ tarea:T84 ✕» (componentes/direccion.ts), la misma que recibe el agente y abre
// `telar objeto`; cómo se llama, en el globo. Sin nada elegido, la de la pantalla con sus filtros («pestana:tareas?área=Norte»);
// en el visor, la del archivo, o la de sus líneas si hay algo marcado («archivo:docs/plan.md#L12-L18»). La ✕ escribe sin
// contexto (va al destino general, `[instruccion] destino`), y «+ tarea:T84» lo vuelve a poner; dura hasta que se abra otra
// cosa. En un hilo no hay contexto que mostrar: el hilo es el destino (salvo que se elija
// otro). En la terminal de un hilo no hay barra: ahí se le escribe a él.
//
// Lo escrito es uno solo: abrir otra cosa con algo a medio escribir no lo borra, y cambia a la vista de qué es y a quién va.
// La barra nunca toma el foco sola: se va a ella con un clic o con ⌥H, y ⎋ lo devuelve adonde estaba.

import * as mensajes from './mensaje';

/** Lo que algo de la página dice que tiene abierto: de qué se habla, para la barra. */
export interface Abierto extends mensajes.ContextoMensaje {
    /** de qué es: la dirección de la cosa, `pantalla:<clave>` o `hilo:<nombre>` */
    llave: string;
    /** su dirección, la que se ve en la barra y abre `telar objeto`: «tarea:T84», «pestana:tareas?área=Norte»; "" si no hay de
     *  qué hablar (la lista de hilos, en el teléfono) */
    sobre: string;
    /** cómo se llama, en el globo: «T84 · Cerrar el acuerdo», «tareas · área Norte» */
    titulo?: string;
    /** una cosa elegida; la pantalla misma, sin nada elegido; o el hilo que se mira, que es el destino y no el contexto */
    clase: 'cosa' | 'pantalla' | 'hilo';
}
export type Fuente = () => Abierto | undefined;

/** El borrador de la barra (web/mensaje.ts): uno, sea lo que sea que esté abierto. */
const BORRADOR = 'barra';

let pie: HTMLElement | undefined;
let casa: HTMLElement | undefined;
let pagina: Fuente = () => undefined;
const capas: { lugar: HTMLElement; fuente: Fuente }[] = [];
/** de qué se quitó el contexto con la ✕: vale mientras siga abierto */
let sin = '';
/** adónde vuelve el foco con ⎋ */
let antes: HTMLElement | undefined;

/** Lo que está abierto ahora: lo de más encima. */
export const abierto = (): Abierto | undefined => (capas.at(-1)?.fuente ?? pagina)();

/** Lo que va a la barra: lo abierto, con su ficha; con el contexto quitado, la ficha para volver a ponerlo y nada de lo suyo
 *  (en un hilo, el destino sigue siendo él). La llave es la misma: a quién se eligió y lo que pasó con lo último siguen. */
function contexto(a: Abierto): mensajes.ContextoMensaje {
    const esDestino = a.clase === 'hilo', base = { ...a, borrador: BORRADOR, esDestino };
    if (!a.sobre) return base;
    const ficha = { direccion: a.sobre, ...(a.titulo ? { titulo: a.titulo } : {}) };
    if (sin !== a.llave) return { ...base, ficha };
    return { llave: a.llave, borrador: BORRADOR, esDestino, conversar: false, ficha: { ...ficha, quitado: true },
        ...(esDestino && a.propio ? { propio: a.propio, a: a.a } : {}) };
}

/** Ponerse al día con lo que está abierto. */
export function ponerAlDia(): void {
    if (!pie) return;
    const a = abierto();
    if (sin && a?.llave !== sin) sin = '';
    pie.hidden = !a;
    if (a) mensajes.pasar(pie, contexto(a));
}

let pedido = false;
/** Cambió lo que está abierto (o puede haber cambiado): la barra vuelve a preguntar, una vez aunque avisen varios. */
export function alDia(): void {
    if (pedido || !pie) return;
    pedido = true;
    queueMicrotask(() => { pedido = false; ponerAlDia(); });
}

/** Algo se abre encima de la página y la deja quieta (una ventana modal): la barra se muda a `lugar`, y habla de lo suyo
 *  hasta que se llame a lo que devuelve, que la vuelve a poner donde estaba. */
export function encima(lugar: HTMLElement, fuente: Fuente): () => void {
    const capa = { lugar, fuente };
    capas.push(capa);
    mudar();
    return () => {
        const i = capas.indexOf(capa);
        if (i < 0) return;
        capas.splice(i, 1);
        mudar();
    };
}
function mudar(): void {
    if (!pie || !casa) return;
    const donde = capas.at(-1)?.lugar ?? casa;
    if (pie.parentElement !== donde) donde.append(pie);
    ponerAlDia();
}

const campo = (): HTMLTextAreaElement | null => (pie && !pie.hidden ? pie.querySelector<HTMLTextAreaElement>('.mensaje-campo') : null);

/** Ir a la barra (⌥H). false si no hay (la terminal de un hilo). */
export function ir(): boolean {
    const c = campo();
    if (!c) return false;
    c.focus();
    return true;
}

/** Dejar algo escrito al principio (la skill elegida, «/nombre »: cambia la que hubiera), con el cursor detrás. */
export function anteponer(texto: string): void {
    const c = campo();
    if (!c) return;
    c.value = texto + c.value.replace(/^\/\S*\s*/, '');
    c.dispatchEvent(new Event('input', { bubbles: true }));
    c.focus();
    c.setSelectionRange(texto.length, texto.length);
}

/** Poner la barra en su lugar (una vez, al arrancar). */
export function montar(el: HTMLElement, fuente: Fuente): void {
    pie = el;
    casa = el.parentElement ?? document.body;
    pagina = fuente;
    el.addEventListener('focusin', e => {
        const de = e.relatedTarget;
        if (de instanceof HTMLElement && !el.contains(de)) antes = de;
    });
    el.addEventListener('keydown', e => {
        const enCampo = (e.target as Element).classList.contains('mensaje-campo');
        mensajes.teclas(e);
        if (enCampo && e.key === 'Escape' && antes?.isConnected) antes.focus({ preventScroll: true });
    });
    el.addEventListener('click', e => {
        const x = (e.target as Element).closest<HTMLElement>('[data-mensaje-sobre]');
        if (!x) return;
        e.preventDefault(); e.stopPropagation();
        sin = x.dataset.mensajeSobre === 'quitar' ? abierto()?.llave ?? '' : '';
        ponerAlDia();
        campo()?.focus();
    });
    ponerAlDia();
}

/** Para las pruebas: como recién cargada la página. */
export function olvidar(): void { pie = casa = antes = undefined; pagina = () => undefined; capas.length = 0; sin = ''; }
