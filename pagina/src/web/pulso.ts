// «Lo hecho» en la página: debajo de la franja de avisos (web/franja.ts), cuántas cosas hicieron los agentes que la persona
// no ha visto, y un clic abre la ventana con todas (componentes/pulso.ts dibuja). Al cerrarla, quedan vistas hasta la última
// que mostró: lo lleva telar en la máquina donde vive el registro (POST /resultados/<clave>/visto), así que vale igual en el
// laptop y en el teléfono. Una que llegó mientras se miraba no queda vista: sigue en la línea.
//
// «Deshazlo» le manda la instrucción al hilo o al agente que lo hizo (POST /resultados/<clave>/deshacer), y en la ventana
// queda dicho qué pasó: pedido, o que ese hilo ya no existe. El feedback («debiste preguntarme») va por
// POST /resultados/<clave>/feedback, y en la ventana queda dicho si se anotó; sin `feedback` en lo leído, sus botones no salen.
//
// Un clic en una decisión que planteó una pasada la abre en «Contestar», encima, con la cola de Decidir (la da el dashboard:
// vistas/dashboard/tactica.ts, `contestarla`): resuelta una, se abre la siguiente. Al cerrarla se vuelve a leer cómo quedó y se
// dibuja en su lugar. Una que ya no espera se abre donde vive.
//
// Lee la configuración una vez: cada vista con `pasadas = "pulso"` o `"ciclo"` tiene su línea, una bajo otra en el orden de la
// configuración, y su ventana; lo sin ver y lo visto van cada uno por su lado. La primera de pulso es «lo hecho»; las demás se
// llaman como su `nombre`. Sin ninguna, no pide nada y no hay línea. La de un ciclo sin nada del mundo puesto no se nombra.
// Relee lo sin ver cuando llega una pasada (el número de «resultados», web/cambios.ts) y al volver a la página. Si no se pudo leer, lo dice
// la franja (`fuente:pulso`; las demás, `fuente:<clave>`) y la línea queda como estaba.
//
// Lo de un mundo solo se ve con ese mundo puesto (web/mundo.ts, `filtrando`): la línea y la ventana muestran lo de ese mundo
// y lo sin clasificar (componentes/pulso.ts, `delMundo`), y se vuelven a dibujar al cambiar de mundo, sin leer de nuevo.
// Cerrar la ventana marca visto con el mundo que tenía al abrirse: lo de ese mundo y lo sin clasificar; lo de otro mundo
// de esas pasadas sigue sin ver hasta mirarlo con él. Con ambos, todo.
//
// Con todo visto, la línea queda tenue con la hora de lo último y un clic abre las anteriores (también «lo hecho: anteriores» en
// ⌘K): las de un día, vistas o no, leídas donde viven (GET /resultados/<clave>/pasadas), con ‹ › (o ← →) y un selector
// para otro día. Abrirla no marca nada ni deja de marcar. Y al cerrar la de las sin ver, un aviso dice «N cosas vistas»
// y ofrece «volver a abrir» por unos segundos: la misma ventana, con lo mismo que mostró (ya quedaron vistas).
//
// Lo que hace cada cosa llega en `Hacer`: el de verdad es `HACER` (la API); la prueba (pruebas/pulso.mjs) le pasa uno con un
// fetch de mentira, y el ensayo (`window.telar.ensayoPulso()`), uno que no toca nada.

import * as cli from '../cli';
import { acciones, claveDe, contar, conVisto, cosaDe, cosas, delDia, delMundo, diceElCiclo, hastaDe, hayCambios, hoyLocal, linea, lineaVista, orden, porDecidir, ventanaAnteriores, ventanaPulso, type Contestado, type Dicho, type Linea } from '../componentes/pulso';
import { cicloDeMuestra, diaDeMuestra, porPartesDeMuestra } from '../componentes/muestras-pulso';
import { esc } from '../estilo';
import * as avisos from './avisos';
import * as cambios from './cambios';
import type { Numeros } from './cambios';
import { I } from './iconos';
import * as mundos from './mundo';

/** Lo que la línea y la ventana le piden al mundo. */
export interface Hacer {
    leer(clave: string): Promise<cli.Respuesta<cli.JsonSinVer>>;
    /** las pasadas de un día (vacío: el último), vistas o no */
    dia(clave: string, dia: string): Promise<cli.Respuesta<cli.JsonDelDia>>;
    /** marcar vistas hasta `id` con `mundo` puesto ("" ambos) */
    marcar(clave: string, id: string, mundo: string): Promise<cli.Respuesta<cli.JsonVisto>>;
    /** pedirle a quien hizo una cosa (`cosa`, su lugar en la pasada `id`) que la deshaga */
    deshacer(clave: string, id: string, cosa: string): Promise<cli.Respuesta<cli.JsonPedido>>;
    /** lo que la persona dice de una cosa: un juicio o sus palabras */
    feedback(clave: string, id: string, cosa: string, juicio: string, texto: string): Promise<cli.Respuesta<cli.JsonFeedback>>;
    /** preguntarle con sus palabras; undefined, se arrepintió */
    escribir?(titulo: string): Promise<string | undefined>;
    /** abrir una decisión en «Contestar», con la cola de las que esperan, y esperar a que se cierre (lo pone `montar`): false si
     *  ya no espera. `salir` cierra primero la ventana de lo hecho y hace lo suyo después (ir a su tarea, conversarla) */
    contestar?(direccion: string, salir: (despues: () => void) => void): Promise<boolean>;
    /** abrir «tareas › barrido», de la cobertura de una pasada (lo pone `montar`) */
    barrido?(): void;
    /** abrir una dirección (`tarea:T580`) o una web */
    ir(direccion: string): void;
    web(url: string): void;
    /** decir algo al pasar (un toast) */
    decir(texto: string): void;
    /** decir algo al pasar con un botón que lo deshace por unos segundos («volver a abrir») */
    ofrecer?(texto: string, boton: string, hacer: () => void): void;
    /** el mundo que filtra ahora ("" ambos, o el modo todo); sin esto, ambos */
    mundo?(): string;
    /** la tinta de cada mundo, para su nombre */
    colores?(): Record<string, string>;
}

/** Pedir que se deshaga una cosa. Lo que haya que decir queda en `dichos`, y la ventana lo muestra en vez del botón. */
export async function pedirDeshacer(h: Hacer, clave: string, id: string, cosa: string, dichos: Map<string, Dicho>): Promise<void> {
    const r = await h.deshacer(clave, id, cosa);
    const d = r.datos, k = claveDe(id, cosa);
    const queda = (deshacer: Contestado) => { dichos.set(k, { ...dichos.get(k), deshacer }); };
    // 404 y 409: no hay a quién pedírselo, y ya dice cómo se deshace; insistir no cambia nada
    if (!d) { queda({ texto: r.error || 'telar no contestó: no quedó pedido', falla: true, reintentar: r.estado !== 404 && r.estado !== 409 }); return; }
    const quien = (d.quien || d.para || '').replace(/^\w+:/, '');
    if (d.estado === 'retenido') { queda({ texto: `no se lo entregué a ${quien}: ${d.motivo || 'quedó retenido'}`, falla: true }); return; }
    const espera = d.en_cola ? ` · ${d.en_cola}: le llega cuando vuelva` : d.sin_despertar ? ' · no está abierto: le llega cuando lo retomes' : '';
    queda({ texto: `pedido a ${quien}${espera}` });
}

/** Lo que la persona dice de una cosa. Con sus palabras (`juicio` vacío), se le pregunta antes. Los criterios son lo que
 *  leen los agentes: si no quedó ahí (la raíz no declara el documento), se dice, aunque haya quedado en otra parte. */
export async function decirDe(h: Hacer, clave: string, id: string, cosa: string, juicio: string, dichos: Map<string, Dicho>): Promise<void> {
    const texto = juicio ? '' : (await h.escribir?.('qué le dices'))?.trim() ?? '';
    if (!juicio && !texto) return;
    const r = await h.feedback(clave, id, cosa, juicio, texto);
    const d = r.datos, k = claveDe(id, cosa);
    const queda = (feedback: Contestado) => { dichos.set(k, { ...dichos.get(k), feedback }); };
    if (!d) queda({ texto: r.error || 'telar no contestó: no quedó anotado', falla: true, reintentar: true });
    else if (d.criterios) queda({ texto: d.nota ? `anotado en los criterios · ${d.nota}` : 'anotado' });
    else {
        const donde = [d.historia ? 'en la historia de la tarea' : '', d.aviso ? 'en un aviso a quien lo hizo' : ''].filter(Boolean).join(' y ');
        queda({ texto: `no se anotó en los criterios${donde ? `, solo ${donde}` : ''}${d.nota ? ` · ${d.nota}` : ''}`, falla: true });
    }
}

/** Releer los días con decisiones que esperaban (con la cola se pudo contestar más de una), y dejar cada una como está ahora
 *  en las pasadas que se muestran: son los mismos objetos que guarda la línea, así que ella también queda al día. Si no se pudo
 *  leer, quedan como estaban. */
export async function releerDecisiones(h: Hacer, clave: string, pasadas: readonly cli.JsonPasada[]): Promise<void> {
    const dias = [...new Set(pasadas.filter(porDecidir).map(p => p.id.slice(0, 10)))];
    const rs = await Promise.all(dias.map(x => h.dia(clave, x)));
    const ahora = new Map(rs.flatMap(r => r.datos?.pasadas ?? []).flatMap(x => x.decisiones ?? []).map(d => [d.id, d]));
    for (const d of pasadas.flatMap(x => x.decisiones ?? [])) {
        const n = ahora.get(d.id);
        if (!n || n === d) continue;
        delete d.cierre;
        Object.assign(d, n);
    }
}

/** Lo que es de una página: la línea y lo que sabe de lo que falta ver. Sin DOM: lo prueba Node. */
export class Pulso {
    datos?: cli.JsonSinVer;
    error = '';
    /** el error es que telar no respondió: lo dice su propio aviso (web/vigia.ts), no el del pulso */
    sinRespuesta = false;
    /** con la ventana abierta, lo que se relee no cambia lo que se muestra (ni lo que se marcará visto) */
    abierta = false;
    /** el mundo con que se abrió la ventana: al cerrarla, se marca con ese aunque el mundo haya cambiado mientras */
    private mundoAbierto?: string;
    /** lo que mostró la ventana que se acaba de cerrar y quedó visto: para volver a abrirla */
    recien?: Omit<Linea, 'hoy'> & { visto?: { id?: string } };
    /** lo que se contestó a los botones de cada cosa, mientras viva la página */
    readonly dichos = new Map<string, Dicho>();

    /** `titulo`, cómo se llama lo que muestra (de fábrica, «lo hecho»); `ciclo`, si es el reporte de un ciclo */
    constructor(readonly hacer: Hacer, readonly clave: string, readonly nombre = clave, readonly titulo?: string, readonly ciclo = false) {}

    /** El mundo que filtra: el de la ventana abierta, o el de ahora. */
    get mundo(): string { return this.mundoAbierto ?? this.hacer.mundo?.() ?? ''; }

    /** Lo que se ve con el mundo de ahora: las pasadas, cuántas son y hasta cuál vio. */
    vista(mundo = this.mundo) { return delMundo(this.datos, mundo); }

    /** hasta qué número de los resultados sabe (web/cambios.ts); undefined: todavía no leyó */
    numeros?: Numeros;

    /** Releer lo sin ver. Devuelve si cambió lo que se muestra. */
    async leer(): Promise<boolean> {
        const r = await this.hacer.leer(this.clave);
        if (!r.datos?.ok) {
            this.error = r.datos?.error || r.error || 'no se pudo leer';
            this.sinRespuesta = !!r.sinRespuesta;
            return false;
        }
        this.error = ''; this.sinRespuesta = false;
        this.numeros = r.numeros ?? {};
        if (this.abierta) return false;
        const huella = (d?: cli.JsonSinVer) => JSON.stringify([d?.pasadas?.map(p => [p.id, p.sin_ver_en, p.decisiones?.map(x => x.espera)]) ?? [], d?.total ?? 0, d?.por_mundo ?? {}]);
        const antes = huella(this.datos);
        this.datos = r.datos;
        return huella(r.datos) !== antes;
    }

    /** La línea: con algo que cambió sin ver con el mundo puesto, la de siempre; con todo visto, tenue con la última; sin
     *  ninguna, ''. */
    linea(hoy = hoyLocal()): string {
        const v = this.vista();
        if (!this.conCambios) return lineaVista({ ultima: this.ultima, hoy, mundo: this.mundo, titulo: this.titulo, ciclo: this.ciclo });
        return linea({ ...v, nombre: this.nombre, titulo: this.titulo, ciclo: this.ciclo, hoy, mundo: this.mundo, colores: this.hacer.colores?.() });
    }

    /** Lo último que hay con el mundo puesto: lo que dice telar (en un ciclo) o, si no lo dice, lo último sin ver que llegó y,
     *  si no hay, hasta donde vio. */
    get ultima(): string {
        if (this.datos?.ultimas) return this.datos.ultimas[this.mundo] ?? '';
        const v = this.vista();
        const sinVer = v.pasadas[0];
        return sinVer && orden(sinVer) > hastaDe(v.visto) ? sinVer.id : v.visto?.id ?? '';
    }

    /** La última que llegó de las que se muestran (con cambios o sin ellos): hasta esa quedan vistas al cerrar. */
    get masNueva(): string { return this.vista().pasadas[0]?.id ?? ''; }

    /** Si hay algo que cambió sin ver, con el mundo puesto: solo entonces hay línea y se abre la ventana. */
    get conCambios(): boolean { return this.vista().pasadas.some(hayCambios); }

    /** Abrir la ventana: desde aquí, lo que se relee no cambia lo que se muestra, y el mundo queda el de ahora. */
    abrir(): void {
        this.abierta = true;
        this.mundoAbierto = this.hacer.mundo?.() ?? '';
    }

    ventana(hoy = hoyLocal()) {
        const v = this.vista();
        return ventanaPulso({ ...v, nombre: this.nombre, titulo: this.titulo, ciclo: this.ciclo, hoy, mundo: this.mundo, colores: this.hacer.colores?.(), feedback: this.datos?.feedback, dichos: this.dichos });
    }

    /** La ventana se cerró: vistas hasta la más nueva que mostró, con el mundo que tenía (lo de ese mundo y lo sin
     *  clasificar; con ambos, todo). Si sale, la línea se va (hasta que llegue otra); lo de otro mundo queda para cuando se
     *  mire con él. Si no sale, se dice y queda. */
    async cerrada(): Promise<boolean> {
        const mundo = this.mundo;
        const id = this.masNueva;
        const v = this.vista();
        const mostrado = { ...v, nombre: this.nombre, titulo: this.titulo, ciclo: this.ciclo, mundo, colores: this.hacer.colores?.(), feedback: this.datos?.feedback, dichos: this.dichos };
        this.abierta = false;
        this.mundoAbierto = undefined;
        if (!id) return true;
        const r = await this.hacer.marcar(this.clave, id, mundo);
        if (!r.datos?.ok) {
            this.hacer.decir(`no quedaron vistas: ${r.datos?.error || r.error || 'no respondió'}`);
            return false;
        }
        // lo que llegó después de la más nueva que se mostró sigue sin ver: se sabrá al releer
        this.datos = conVisto(this.datos ?? { ok: true }, id, mundo, r.datos);
        // por si se cerró por error: lo que mostró, para volver a abrirla
        this.recien = mostrado;
        const c = contar(mostrado);
        if (this.ciclo) this.hacer.ofrecer?.(`${this.titulo ?? this.nombre}: ${diceElCiclo(mostrado.pasadas)} · visto`, 'volver a abrir', () => void reabrir(this));
        else this.hacer.ofrecer?.(`${cosas(c) || 'nada nuevo'} · ${c.hechas === 1 && !c.secas ? 'vista' : 'vistas'}`, 'volver a abrir', () => void reabrir(this));
        return true;
    }

    /** La ventana que se acaba de cerrar, con lo mismo que mostró: ya quedó vista, y cerrarla otra vez no marca nada. */
    ventanaRecien(hoy = hoyLocal()) {
        if (!this.recien) return undefined;
        const v = ventanaPulso({ ...this.recien, hoy });
        return { ...v, ayuda: 'ya quedaron vistas · cerrarla no cambia nada' };
    }
}

/** Las anteriores de un pulso: las pasadas de un día, vistas o no, con el mundo con que se abrió. Sin DOM. Leerlas no marca
 *  nada. */
export class Anteriores {
    datos?: cli.JsonDelDia;
    dia = '';
    error = '';
    leyendo = false;
    readonly mundo: string;

    constructor(readonly hacer: Hacer, readonly clave: string, readonly nombre = clave, readonly dichos: Map<string, Dicho> = new Map(), readonly titulo?: string) {
        this.mundo = hacer.mundo?.() ?? '';
    }

    /** Leer otro día (vacío: el último que hay). Si no se pudo, se dice en la ventana y los días quedan. */
    async ir(dia = ''): Promise<boolean> {
        this.leyendo = true;
        const r = await this.hacer.dia(this.clave, dia);
        this.leyendo = false;
        if (!r.datos?.ok) {
            this.error = `no se pudo leer ${dia || 'el último día'}: ${r.datos?.error || r.error || 'no respondió'}`;
            if (dia) this.dia = dia;
            return false;
        }
        this.error = '';
        this.datos = r.datos;
        this.dia = r.datos.dia || dia;
        return true;
    }

    /** El día de antes (`-1`) o el de después (`1`) del que se muestra; '' si no hay. */
    junto(paso: -1 | 1): string {
        const dias = this.datos?.dias ?? [];
        const i = dias.indexOf(this.dia);
        return (i < 0 ? (paso < 0 ? dias[0] : '') : dias[i - paso]) ?? '';
    }

    ventana(hoy = hoyLocal()) {
        return ventanaAnteriores({ dia: this.dia, dias: this.datos?.dias ?? [], pasadas: this.error ? [] : delDia(this.datos, this.mundo),
            nombre: this.nombre, titulo: this.titulo, hoy, mundo: this.mundo, colores: this.hacer.colores?.(), leyendo: this.leyendo, error: this.error,
            feedback: this.datos?.feedback, dichos: this.dichos });
    }
}

export const HACER: Hacer = {
    leer: clave => cli.pasadasSinVer(clave),
    dia: (clave, dia) => cli.pasadasDelDia(clave, dia),
    marcar: (clave, id, mundo) => cli.marcarVisto(clave, id, mundo),
    deshacer: (clave, id, cosa) => cli.deshacerHecho(clave, id, cosa),
    feedback: (clave, id, cosa, juicio, texto) => cli.feedbackHecho(clave, id, cosa, juicio, texto),
    escribir: async titulo => (await (await import('./interfaz')).escribir({ titulo, ayuda: 'queda en los criterios que leen los agentes', placeholder: 'esto lo quería decidir yo, porque…' }))?.texto,
    ir: direccion => { void import('./ui').then(ui => ui.abrirDireccion(direccion)); },
    web: url => { void import('./ui').then(ui => ui.abrirExterno(url)); },
    decir: texto => { void import('./ui').then(ui => ui.estado(texto)); },
    ofrecer: (texto, boton, hacer) => { void import('./interfaz').then(i => i.avisar(texto, 'info', OFRECER, { texto: boton, hacer })); },
    mundo: () => mundos.filtrando(),
    colores: () => Object.fromEntries(mundos.declarados().map(m => [m.clave, m.color])),
};

// ── en la página ────────────────────────────────────────────────────────────

/** cada vista con pasadas, en el orden de la configuración */
let pulsos: Pulso[] = [];
let lugar: HTMLElement | undefined;
/** lo que escriben las pasadas, en la máquina que sea: su colección en los cambios numerados (web/cambios.ts) */
const COLECCION = 'resultados';
/** si no se pudo leer, cuándo se intenta de nuevo: nada va a avisar que ahora sí se puede */
const REINTENTO = 2 * 60 * 1000;
const reintentos = new Map<Pulso, ReturnType<typeof setTimeout>>();
/** cuánto se ofrece «volver a abrir» tras cerrar la ventana de las sin ver */
const OFRECER = 8000;

/** Las vistas con pasadas que hay para ver sus anteriores (para ⌘K). Un ciclo sin nada del mundo puesto no se nombra. */
export const cuales = (): { titulo: string; ciclo: boolean; anteriores(): Promise<void> }[] => pulsos.filter(p => !p.ciclo || p.linea())
    .map(p => ({ titulo: p.titulo ?? 'lo hecho', ciclo: p.ciclo, anteriores: () => anteriores('', p) }));

/** Las líneas, una por vista: cada una dice de cuál es (`data-pulso`). La que no tiene qué decir no está. */
export const lineas = (ps: readonly Pulso[]): string => ps.map(p => [p.clave, p.linea()]).filter(([, l]) => l)
    .map(([clave, l]) => `<div data-pulso="${esc(clave)}">${l}</div>`).join('');

/** Las que se muestran, de los resultados de la configuración: las de pulso y las de ciclo. La primera de pulso es el registro de
 *  lo hecho, y no lleva su nombre. */
export function deConfig(resultados: readonly { clave: string; nombre: string; pasadas: string }[], hacer: Hacer): Pulso[] {
    const registro = resultados.find(r => r.pasadas === 'pulso');
    return resultados.filter(r => r.pasadas === 'pulso' || r.pasadas === 'ciclo')
        .map(r => new Pulso(hacer, r.clave, r.nombre || r.clave, r === registro ? undefined : r.nombre || r.clave, r.pasadas === 'ciclo'));
}

function pintar(): void {
    if (!lugar) return;
    const html = lineas(pulsos);
    if (lugar.innerHTML !== html) lugar.innerHTML = html;
}

/** Lo que no se pudo leer, en la franja (sin conexión, lo dice el aviso de la conexión). */
function avisar(p: Pulso): void {
    const clave = p.titulo ? `fuente:${p.clave}` : 'fuente:pulso';
    if (!p.error) { avisos.quitar(clave); return; }
    if (p.sinRespuesta) return;
    avisos.poner({ clave, nivel: 'falla', icono: I.alerta, conConexion: true, texto: `no se pudo leer ${p.titulo ? `«${p.titulo}»` : 'lo hecho'}`,
        datos: avisos.datoError(p.error, 'la línea es la de la última vez'),
        acciones: [{ id: 'releer', texto: 'leerlo de nuevo', icono: I.releer, hacer: () => void releer(p),
            ayuda: `ahora (sola, cada dos minutos); en un terminal: telar vista ${p.clave} --sin-ver` }] });
}

async function releer(p: Pulso): Promise<void> {
    if (!pulsos.includes(p) || document.hidden) return;
    await p.leer();
    // el ensayo pudo empezar mientras se leía
    if (!pulsos.includes(p)) return;
    if (p.hacer === HACER) avisar(p);
    clearTimeout(reintentos.get(p));
    if (p.error) reintentos.set(p, setTimeout(() => void releer(p), REINTENTO)); else reintentos.delete(p);
    pintar();
}

type Ir = { direccion?: string; web?: string; despues?: () => void };

/** Lo que hace falta para lo que se aprieta adentro: el resultado, lo ya contestado, las pasadas que muestra la ventana y la
 *  ventana otra vez, con lo de ahora. */
interface Botones { clave: string; dichos: Map<string, Dicho>; pasadas(): readonly cli.JsonPasada[]; feedback(): boolean | undefined;
    ventana(): import('../componentes/ventana').PropsVentana | undefined }

/** Los botones de una cosa («deshazlo», el feedback): hace lo suyo y redibuja solo su fila, sin cerrar la ventana. */
async function atender(h: Hacer, b: Botones, d: HTMLDialogElement, boton: HTMLElement): Promise<void> {
    const { pulsoId: id = '', pulsoCosa: cosa = '' } = boton.dataset;
    const suyos = () => [...d.querySelectorAll<HTMLButtonElement>('button[data-pulso-cosa]')].filter(x => x.dataset.pulsoId === id && x.dataset.pulsoCosa === cosa);
    // mientras se manda, apagados: un doble clic no lo pide dos veces
    for (const x of suyos()) x.disabled = true;
    if (boton.dataset.pulsoDeshacer !== undefined) await pedirDeshacer(h, b.clave, id, cosa, b.dichos);
    else await decirDe(h, b.clave, id, cosa, boton.dataset.pulsoFeedback ?? '', b.dichos);
    const p = b.pasadas().find(x => x.id === id), x = p && cosaDe(p, cosa);
    const fila = suyos()[0]?.closest('.pulso-acciones');
    if (p && x && fila) fila.outerHTML = acciones(p, x, { feedback: b.feedback(), dichos: b.dichos });
    // el botón apretado ya no está: el foco, en la ventana, para que ⎋ siga cerrándola
    if (!d.contains(document.activeElement)) enfocarla(d);
}

/** El foco, en la ventana: para que ⎋ siga cerrándola. */
function enfocarla(d: HTMLElement): void {
    const v = d.querySelector<HTMLElement>('.ventana');
    if (v) { v.tabIndex = -1; v.focus({ preventScroll: true }); }
}

/** Contestar una decisión desde la ventana y, al volver, dibujarla como quedó. */
async function contestarla(h: Hacer, b: Botones, d: HTMLDialogElement, direccion: string, salir: (despues: () => void) => void, enlazar: (el: HTMLElement) => void): Promise<void> {
    if (await h.contestar?.(direccion, salir) === false) h.decir('no está entre las que te esperan: la contestaron en otro lado, o no se pudo leer');
    if (!d.isConnected) return;
    await releerDecisiones(h, b.clave, b.pasadas());
    const props = b.ventana(), vieja = d.querySelector('.ventana');
    if (!props || !vieja || !d.isConnected) return;
    const arriba = d.querySelector('.ventana-cuerpo')?.scrollTop ?? 0;
    const { ventana } = await import('../componentes/ventana');
    vieja.outerHTML = ventana({ ...props, lugar: 'centrada' });
    enlazar(d);
    const cuerpo = d.querySelector('.ventana-cuerpo');
    if (cuerpo) cuerpo.scrollTop = arriba;
    enfocarla(d);
}

/** Una ventana de lo hecho (lo sin ver, lo recién visto o las anteriores): las direcciones y las webs de adentro, como
 *  enlaces; un clic en una cierra la ventana y la abre después (`hacer.ir` o `hacer.web`). `botones`, para los de cada cosa.
 *  `mas`, lo demás que se cablea. */
async function ventanaDePasadas(h: Hacer, props: import('../componentes/ventana').PropsVentana, botones: Botones,
    mas?: (d: HTMLDialogElement, cerrar: (v?: string) => void, enlazar: (el: HTMLElement) => void) => void, foco?: string): Promise<void> {
    const { abrirVentana } = await import('./ventana');
    const { enlazar } = await import('./rutas-agente');
    let ir: Ir = {};
    // las direcciones que van dentro de una línea («ver tarea:T470»), como enlaces, igual que en la terminal
    const enlazarCuerpo = (d: HTMLElement) => { const c = d.querySelector<HTMLElement>('.ventana-cuerpo'); if (c) enlazar(c, false); };
    await abrirVentana<string>(props, {
        clase: 'pulso-dialogo', foco,
        montar: (d, cerrar) => {
            enlazarCuerpo(d);
            // las líneas de una decisión (componentes/tactica.ts): antes que el cierre de la ventana, que se queda con
            // cualquier `data-accion`
            let contestando = false;
            d.addEventListener('click', e => {
                const a = (e.target as HTMLElement).closest<HTMLElement>('[data-accion^="tactica-"]');
                if (!a || !d.contains(a)) return;
                e.preventDefault();
                e.stopPropagation();
                const direccion = a.dataset.valor ?? '';
                if (a.dataset.accion !== 'tactica-contestar') { ir = { direccion }; cerrar('ir'); return; }
                if (contestando) return;
                contestando = true;
                void contestarla(h, botones, d, direccion, despues => { ir = { despues }; cerrar('ir'); }, enlazarCuerpo).finally(() => { contestando = false; });
            }, true);
            d.addEventListener('click', e => {
                const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-pulso-cosa]');
                if (b && d.contains(b)) { e.preventDefault(); void atender(h, botones, d, b); return; }
                const a = (e.target as HTMLElement).closest<HTMLElement>('[data-direccion], [data-web], [data-pulso-barrido]');
                if (!a || !d.contains(a)) return;
                e.preventDefault();
                ir = a.dataset.pulsoBarrido !== undefined ? { despues: () => h.barrido?.() } : a.dataset.direccion ? { direccion: a.dataset.direccion } : { web: a.dataset.web };
                cerrar('ir');
            });
            mas?.(d, cerrar, enlazarCuerpo);
        },
    });
    // lo elegido adentro se abre después: quien la abrió ya hizo lo suyo al cerrarse (marcar vistas)
    if (ir.despues) ir.despues();
    else if (ir.direccion) h.ir(ir.direccion);
    else if (ir.web) h.web(ir.web);
}

/** Abrir la ventana con las sin ver (releídas antes, si se puede). Al cerrarla, quedan vistas y se ofrece volver a
 *  abrirla. Con todo visto, las anteriores. */
export async function abrir(p: Pulso | undefined = pulsos[0]): Promise<void> {
    if (!p || p.abierta) return;
    await p.leer();
    pintar();
    if (!p.conCambios) { await anteriores('', p); return; }
    p.abrir();
    await ventanaDePasadas(p.hacer, p.ventana(), botonesDe(p, p.vista().pasadas, () => p.ventana()));
    await p.cerrada();
    pintar();
    // y lo que haya llegado mientras
    void releer(p);
}

const botonesDe = (p: Pulso, pasadas: readonly cli.JsonPasada[], ventana: Botones['ventana']): Botones =>
    ({ clave: p.clave, dichos: p.dichos, pasadas: () => pasadas, feedback: () => p.datos?.feedback, ventana });

/** Volver a abrir la ventana que se acaba de cerrar, con lo mismo que mostró (ya quedó vista: no marca nada). */
async function reabrir(p: Pulso): Promise<void> {
    const props = p.ventanaRecien();
    if (props) await ventanaDePasadas(p.hacer, props, botonesDe(p, p.recien?.pasadas ?? [], () => p.ventanaRecien()));
}

/** La ventana de las anteriores: las pasadas de `dia` (vacío: el último que hay), vistas o no, con ‹ ›, ← → y un selector
 *  para otro día. No marca nada. */
export async function anteriores(dia = '', p: Pulso | undefined = pulsos[0]): Promise<void> {
    if (!p) return;
    const a = new Anteriores(p.hacer, p.clave, p.nombre, p.dichos, p.titulo);
    await a.ir(dia);
    const { ventana } = await import('../componentes/ventana');
    const botones: Botones = { clave: p.clave, dichos: p.dichos, pasadas: () => a.datos?.pasadas ?? [], feedback: () => a.datos?.feedback, ventana: () => a.ventana() };
    await ventanaDePasadas(p.hacer, a.ventana(), botones, (d, _cerrar, enlazar) => {
        // la ventana misma recibe el foco (no el selector): ← → pasan de día, ⎋ la cierra
        const enfocable = () => { const v = d.querySelector<HTMLElement>('.ventana'); if (v) v.tabIndex = -1; return v; };
        const pintarla = () => {
            const v = d.querySelector('.ventana');
            if (v) v.outerHTML = ventana(a.ventana());
            enlazar(d);
            enfocable();
        };
        const otro = async (dia: string | undefined) => {
            if (!dia || dia === a.dia || a.leyendo) return;
            const select = document.activeElement?.classList.contains('pulso-dia');
            a.leyendo = true;
            pintarla();
            await a.ir(dia);
            pintarla();
            // el foco, donde estaba (en el selector, si se eligió ahí), o en la ventana: ⎋ y ← → siguen
            (select ? d.querySelector<HTMLElement>('select.pulso-dia') : enfocable())?.focus();
        };
        d.addEventListener('click', e => {
            const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-pulso-dia]');
            if (!b || !d.contains(b)) return;
            e.preventDefault();
            void otro(b.dataset.pulsoDia);
        });
        d.addEventListener('change', e => {
            const s = (e.target as HTMLElement).closest<HTMLSelectElement>('select.pulso-dia');
            if (s) void otro(s.value);
        });
        d.addEventListener('keydown', e => {
            if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.metaKey || e.altKey || e.ctrlKey) return;
            if ((e.target as HTMLElement).closest('select, input, textarea')) return;
            e.preventDefault();
            void otro(a.junto(e.key === 'ArrowLeft' ? -1 : 1));
        });
        enfocable();
    }, '.ventana');
}

/** Ponerlas debajo de la franja (`barra`: #barra, con la franja ya montada) y empezar a leer, si hay vistas con pasadas. */
export async function montar(barra: HTMLElement, contestar?: Hacer['contestar'], barrido?: Hacer['barrido']): Promise<void> {
    HACER.contestar = contestar;
    HACER.barrido = barrido;
    lugar = document.createElement('div');
    lugar.id = 'pulso';
    lugar.className = 'pulso-lugar';
    const franja = barra.querySelector('#franja');
    if (franja) franja.after(lugar); else barra.prepend(lugar);
    lugar.addEventListener('click', e => {
        const t = e.target as HTMLElement;
        const p = pulsos.find(x => x.clave === t.closest<HTMLElement>('[data-pulso]')?.dataset.pulso);
        if (!p) return;
        if (t.closest('[data-accion="pulso-abrir"]')) { e.preventDefault(); void abrir(p); }
        else if (t.closest('[data-accion="pulso-anteriores"]')) { e.preventDefault(); void anteriores('', p); }
    });
    // otro mundo: lo mismo leído, mirado con él
    mundos.alCambiar(pintar);
    const c = await cli.config();
    const suyas = deConfig(c.datos?.resultados ?? [], HACER);
    if (!suyas.length) return;
    pulsos = suyas;
    const estan = (p: Pulso) => pulsos.includes(p);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) for (const p of suyas) void releer(p); });
    for (const p of suyas) {
        cambios.seguir({ coleccion: COLECCION, leido: () => (estan(p) ? p.numeros : undefined), leer: () => releer(p) });
        // contestar una decisión (en táctica, en otra máquina) queda en la historia de su tarea: con alguna por decidir en la
        // línea, un cambio en las tareas la relee
        cambios.seguir({ coleccion: 'tareas', leido: () => (estan(p) && p.datos?.pasadas?.some(porDecidir) ? p.numeros : undefined), leer: () => releer(p) });
    }
    // «13:00» pasa a ser «ayer 13:00» a la medianoche
    setInterval(pintar, 60 * 1000);
    await Promise.all(suyas.map(releer));
}

// ── el ensayo: pasadas de mentira en la página de verdad ──

/** La línea y, con `abrir`, la ventana, con pasadas de mentira (componentes/muestras-pulso.ts; de trabajo, personales y
 *  sin clasificar), vistas con el mundo puesto, sin leer ni marcar nada: cerrarla dice qué haría. Mientras, la línea de
 *  verdad deja de releerse; ↻ (recargar) la vuelve. Con `abrir`: true (o nada), la ventana de las sin ver; false, solo la
 *  línea; «visto», la línea tenue (todo visto); «anteriores», esa y la ventana de las anteriores; «aviso», lo que sale al
 *  cerrar la de las sin ver («N cosas · vistas · volver a abrir»); «feedback», la ventana con los botones de lo que la
 *  persona dice de cada cosa; «ciclo», además la línea de un ciclo nocturno, y su ventana. */
export async function ensayo(abrirla: boolean | 'visto' | 'anteriores' | 'aviso' | 'feedback' | 'ciclo' = true): Promise<string> {
    const muestra = { ...porPartesDeMuestra(), feedback: abrirla === 'feedback' };
    const todoVisto = abrirla === 'visto' || abrirla === 'anteriores';
    const falso: Hacer = {
        leer: async () => ({ datos: todoVisto ? { ...muestra, total: 0, con_cambios: 0, por_mundo: {}, pasadas: [], visto: { id: muestra.pasadas[0].id } } : muestra }),
        dia: async (_c, dia) => {
            const d = diaDeMuestra(dia);
            return { datos: { ...d, pasadas: [...muestra.pasadas.filter(p => p.decisiones && p.id.startsWith(d.dia ?? '')), ...d.pasadas ?? []] } };
        },
        // «Contestar» de mentira, con su cola: no toca nada, y la decisión queda contestada en la muestra
        contestar: async (direccion, salir) => {
            const [{ recorrer, hacerDeEnsayo }, { esperasDeMuestra }] = await Promise.all([import('./contestar'), import('../componentes/muestras-contestar')]);
            let esperan = Object.values(esperasDeMuestra()).filter(x => x.clase === 'decide');
            const e = esperan.find(x => x.direccion === direccion);
            if (!e) return false;
            const h = hacerDeEnsayo();
            await recorrer(e, {
                esperan: () => esperan,
                resuelta: (x, dice) => {
                    falso.decir(dice);
                    esperan = esperan.filter(y => y !== x);
                    const suya = muestra.pasadas.flatMap(p => p.decisiones ?? []).find(d => d.id === x.direccion);
                    if (suya?.espera) { suya.espera = false; suya.cierre = { como: 'contestada', por: 'tú', de_ella: true, cuando: new Date().toLocaleString('sv').replace(' ', 'T').slice(0, 16), dicho: 'lo que elegiste' }; }
                },
            }, { ...h, ir: d => salir(() => h.ir(d)), conversar: (x, y) => salir(() => h.conversar(x, y)) });
            return true;
        },
        marcar: async (_c, id, mundo) => {
            falso.decir(`(ensayo) quedarían vistas hasta ${id}${mundo ? ` en ${mundo}` : ''}`);
            return { datos: { ok: true, visto: mundo ? muestra.visto : { id }, vistos: mundo ? { ...muestra.vistos, [mundo]: { id }, '': { id } } : {} } };
        },
        // el segundo hilo de la muestra ya no existe
        deshacer: async (_c, id, cosa) => {
            const p = muestra.pasadas.find(x => x.id === id);
            return p?.quien === 'hilo:Vigía' ? { estado: 404, error: `el hilo «Vigía» ya no existe: no hay a quién pedírselo. Se deshace así: ${cosaDe(p, cosa)?.deshacer}` }
                : { datos: { quien: p?.quien } };
        },
        feedback: async () => ({ datos: { criterios: 'archivo:criterios.md' } }),
        escribir: HACER.escribir,
        // abrirla no toca nada: la de verdad
        barrido: HACER.barrido,
        ir: d => falso.decir(`(ensayo) abriría ${d}`),
        web: u => falso.decir(`(ensayo) abriría ${u}`),
        decir: t => { void import('./ui').then(ui => ui.estado(t)); },
        ofrecer: HACER.ofrecer,
        mundo: HACER.mundo,
        colores: HACER.colores,
    };
    const pulso = new Pulso(falso, 'pulso', 'pulso');
    pulsos = [pulso];
    await pulso.leer();
    if (abrirla === 'ciclo') {
        const noches = cicloDeMuestra();
        const ciclo = new Pulso({ ...falso, leer: async () => ({ datos: noches }) }, 'ciclo', 'ciclo nocturno', 'ciclo nocturno', true);
        pulsos.push(ciclo);
        await ciclo.leer();
        pintar();
        void abrir(ciclo);
        return `${noches.total} noches de mentira`;
    }
    pintar();
    if (abrirla === 'anteriores') void anteriores('', pulso);
    else if (abrirla === 'aviso') {
        // como si se hubiera abierto y cerrado: queda vista y sale el aviso
        pulso.abrir();
        await pulso.cerrada();
        pintar();
    } else if (abrirla === true || abrirla === 'feedback') void abrir(pulso);
    return `${muestra.total} anotaciones de mentira`;
}
