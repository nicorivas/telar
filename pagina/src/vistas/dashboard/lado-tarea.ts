// El detalle de la tarea elegida, a la derecha de la lista (lista-tareas.ts, en «tareas»; pedido del 24-dic-2026): lo que
// dice su archivo, sin salir de la tabla. Se recorre con ↑ ↓ y el panel sigue a la elegida.
//
//   ┌ la lista ──────────────┬ ‹ far-3f9a                          ✕ ┐  su barra (componentes/pantalla.ts)
//   │ una fila               │ el título, entero                     │
//   │ ▌la elegida            │ responder · completar · esperar · …   │  sus acciones
//   │ una fila               ├ campos ───────────────────────────────┤  los de su archivo, con el nombre que tienen ahí
//   │ …                      ├ contexto ─────────────────────────────┤  el cuerpo, en markdown
//   │                        ├ historia ─────────────────────────────┤  la línea de tiempo (ficha-contestar.ts)
//   ├ el pie de la elegida ──┴───────────────────────────────────────┤
//
// **De dónde sale**: de las dos lecturas que ya había. `GET /objetos/tarea:…` (telar objeto) trae los campos, el cuerpo, la
// historia y las acciones del tipo; la ficha de su proveedor, las acciones con su selector (a quién espera) y a dónde lleva
// cada enlace. Vale para una T### y para la de un proyecto (`far-3f9a`). Una casilla de un documento y la tarea de otro
// proveedor no tienen archivo: se muestra lo que tienen, y se dice.
//
// **Las acciones son las de siempre**: completar, asignar, la fecha y unir pasan por las de la lista (`tareas-soltar`, al
// instante; completar pregunta antes cómo se sabe, en un campo que se puede dejar vacío, si su ficha lo ofrece); esperar y anotar, por las de la ficha (tareas.ts, `correrAccion`); responder la decisión que espera, por la
// ventana de Contestar; pasar y lo demás del tipo, por `web/accion-objeto.ts`. Aquí no se escribe ningún cierre.
//
// **Al día**: lo leído se guarda con el número de las tareas con que se leyó (web/cambios.ts). Al volver a una, se ve al
// tiro lo guardado y se relee solo si algo cambió; si un agente la anota mientras se mira, se relee sola.
//
// En una columna (media pantalla, el teléfono) es una pantalla propia, como el detalle de un proyecto: el nombre de la fila
// (con el dedo, la fila entera) la abre, «‹» o ⎋ vuelven a la lista (vista.ts, `viendo-detalle`).

import * as cli from '../../cli';
import { boton, type Boton } from '../../componentes/boton';
import * as CE from '../../componentes/campo-editable';
import { soloHistoria } from '../../componentes/ficha-contestar';
import { barra } from '../../componentes/pantalla';
import { esc, limpiarMd } from '../../estilo';
import { modelo } from '../../modelo';
import { correrDeObjeto } from '../../web/accion-objeto';
import { atras, deAhora, seguir, soloDe, type Numeros } from '../../web/cambios';
import { I } from '../../web/iconos';
import * as ui from '../../web/ui';
import type { Pendiente } from './dia';
import { valorDe } from './fila-tarea';
import type { Accion, Tablero } from './pantalla';
import { seccionResumen } from './proyectos';
import { correrAccion } from './tareas';

/** Lo leído de una tarea: su objeto, la ficha de su proveedor, y con qué números. `falla`: por qué no llegó ninguno. */
interface Leida { objeto?: cli.JsonObjeto; pagina?: cli.JsonPagina; falla?: string; leido: Numeros; hora: number }

/** Lo leído hace más de esto se relee aunque nada haya avisado (un proveedor de afuera no numera sus cambios). */
const VENCE = 5 * 60_000;
/** Lo que se espera antes de leer si se viene recorriendo la lista: con ↓ apretada no se pide cada una. */
const RECORRIENDO = 150;
const GUARDADAS = 60;

/** Los campos, en el orden en que se leen: qué la mueve, cuándo, de qué trata, y sus fechas. Los que no están aquí, al final. */
const ORDEN = ['estado', 'quien_la_tiene', 'cierra_cuando', 'dueno', 'hereda', 'espera', 'impedimento', 'avance', 'desde', 'vence', 'clase', 'prioridad', 'tamano', 'sobre',
    'proyecto', 'mundo', 'etiquetas', 'origen', 'trabajo', 'antes', 'creada', 'revisada', 'cerrada'];
/** Lo que no va entre los campos: tiene su sección (o va al pie, dónde está), o es de telar y no de su archivo. */
const APARTE = new Set(['contexto', 'historia', 'conexiones', 'lugar', 'duplicadas', 'ref', 'por_lugar', 'archivo', 'repo', 'mia']);
/** Cómo se escribe en el archivo la clave que en el modelo va sin su ñ. */
const CLAVE: Record<string, string> = { dueno: 'dueño', tamano: 'tamaño', dueno_de: 'dueño según', hereda: 'dueño, el de su proyecto' };
/** Las que ya hace la lista, al instante: cada acción del tipo, con la suya (`tareas-soltar`). */
const DE_LA_LISTA: Record<string, string> = { completar: 'hecha', asignar: 'asignar', posponer: 'posponer', reagendar: 'fecha', unir: 'unir', reabrir: 'reabrir' };
/** Las que tienen su selector o su campo en la ficha del proveedor: cómo se reconocen ahí. */
const DE_LA_FICHA: Record<string, (a: cli.JsonAccionPagina) => boolean> = {
    // la nota y nada más: «escribirle a…» también anota, pero le manda un mensaje a un hilo
    esperar: a => a.rol === 'espera', anotar: a => a.nombre === 'nota' && !!a.pide && !a.mensaje,
};
/** Las que tienen su botón (o no van: responder sin nada que responder). */
const CON_BOTON = new Set(['completar', 'esperar', 'anotar', 'pasar', 'responder']);
/** Lo que una tarea que vive en la carpeta de lo suyo no escribe: lo dice dónde está. */
const DE_SU_CARPETA = new Set(['proyecto', 'mundo', 'area']);
const SE_ABRE = /^(https?:\/\/|\/|(pregunta|tarea|hilo|agente|proyecto|archivo):\S)/;

const texto = (v: unknown): string => (typeof v === 'string' ? v : v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
const enlace = (a: string, dice: string, ayuda = a): string =>
    `<a data-accion="abrir-enlace" data-valor="${esc(a)}" title="${esc(ayuda)}">${esc(dice)}</a>`;

export class LadoTarea {
    private readonly guardadas = new Map<string, Leida>();
    private readonly leyendo = new Set<string>();
    /** cerrado hasta que se elige una fila: la tabla abre a todo el ancho */
    private cerrado = true;
    private ultima = 0;
    private reloj?: ReturnType<typeof setTimeout>;
    /** lo que se ve: no se repinta igual (movería lo que se está seleccionando) */
    private pintado = '';
    /** una acción que va a telar: mientras, otra no se aprieta encima */
    private haciendo = false;

    /** `elegida`: la de la lista; `elegir`: elegir una fila en ella; `cerrar`: hacerle algo
     *  de la lista que lleva una razón (`hecha`, `confirmar`), con la que se escribió. */
    constructor(private readonly t: Tablero, private readonly lista: { elegida: () => Pendiente | undefined; elegir: (valor: string) => void;
        cerrar: (casilla: string, valor: string, razon: string) => Promise<void> }) {
        seguir({ coleccion: 'tareas', leido: () => { const p = this.seVe(); return p && this.guardadas.get(valorDe(p))?.leido; },
            leer: async () => { const p = this.seVe(); if (p) await this.leer(p); } });
    }

    readonly acciones: Record<string, Accion> = {
        // un clic en una fila: la elige y, si el panel estaba cerrado, lo abre
        'tareas-abrir': v => { if (!v) return; this.abrir(); this.lista.elegir(v); },
        'lado-cerrar': () => { this.poner(true); this.t.parcial('tarea-lado', this.html(this.lista.elegida())); },
        'lado-hacer': v => this.hacer(v),
    };

    private seVe(): Pendiente | undefined {
        return this.cerrado || this.t.pantalla !== 'revisar' || !this.t.panel?.visible ? undefined : this.lista.elegida();
    }
    private poner(cerrado: boolean): void {
        this.cerrado = cerrado;
    }
    private abrir(): void {
        if (!this.cerrado) return;
        this.poner(false);
        this.mostrar(this.lista.elegida());
    }

    /** Otra elegida: el panel pasa a ella. */
    mostrar(p: Pendiente | undefined): void {
        const h = this.html(p, false);
        if (h !== this.pintado) { this.pintado = h; this.t.parcial('tarea-lado', h); }
    }

    /** El panel de `p` con lo que hay; lo que falta se pide, y al llegar se pinta. '' si está cerrado o no hay elegida. */
    html(p: Pendiente | undefined, anotar = true): string {
        clearTimeout(this.reloj);
        let h = '';
        if (p && !this.cerrado) {
            const g = this.guardadas.get(valorDe(p));
            h = panel(p, g);
            if (!g || Date.now() - g.hora > VENCE || atras(g.leido, 'tareas').length) this.pedir(p);
        }
        if (anotar) this.pintado = h;
        return h;
    }

    /** Lo de una tarea ya no vale (se le hizo algo): se relee la próxima vez que se muestre. */
    olvidar(p: Pendiente): void { this.guardadas.delete(valorDe(p)); }

    private pedir(p: Pendiente): void {
        const cada = Date.now() - this.ultima;
        this.ultima = Date.now();
        if (cada > RECORRIENDO) { void this.leer(p); return; }
        this.reloj = setTimeout(() => { void this.leer(p); }, RECORRIENDO);
    }

    private async leer(p: Pendiente): Promise<void> {
        const cual = valorDe(p);
        if (this.leyendo.has(cual)) return;
        this.leyendo.add(cual);
        // los números de antes de pedir: lo que cambie mientras llega se nota
        const antes = deAhora('tareas');
        const { direccion, ficha, proveedor } = p.fila;
        try {
            const [o, f] = await Promise.all([direccion ? cli.objeto(direccion) : undefined,
                ficha && proveedor ? cli.tarea(p.fila.id || p.ref, proveedor) : undefined]);
            const vieja = this.guardadas.get(cual);
            const falla = (direccion || ficha) && !o?.datos && !f?.datos ? (o?.error ?? f?.error ?? 'no contestó') : undefined;
            this.guardadas.delete(cual);
            this.guardadas.set(cual, { objeto: o?.datos ?? (falla ? vieja?.objeto : undefined), pagina: f?.datos ?? (falla ? vieja?.pagina : undefined),
                falla, leido: { ...antes, ...soloDe(o?.numeros ?? {}, 'tareas') }, hora: Date.now() });
            for (const k of this.guardadas.keys()) { if (this.guardadas.size <= GUARDADAS) break; this.guardadas.delete(k); }
        } finally { this.leyendo.delete(cual); }
        // la que llegó, si sigue siendo la elegida: la de una que ya se pasó queda guardada
        const ahora = this.lista.elegida();
        if (this.t.pantalla === 'revisar' && ahora && valorDe(ahora) === cual) {
            const h = this.cerrado ? '' : panel(ahora, this.guardadas.get(cual));
            if (h !== this.pintado) { this.pintado = h; this.t.parcial('tarea-lado', h); }
        }
    }

    /** Contestar la decisión que espera la elegida. */
    responder(): Promise<void> { return this.hacer('responder'); }

    /** Una de sus acciones, por su nombre en el tipo; `mas`, el menú con las que no tienen botón. */
    private async hacer(nombre: string): Promise<void> {
        const p = this.lista.elegida();
        if (!p || this.haciendo) return;
        const g = this.guardadas.get(valorDe(p)) ?? { leido: {}, hora: 0 };
        if (nombre === 'mas') {
            const a = await ui.elegir(lasDemas(g.objeto).map(x => ({ label: x.nombre, description: x.descripcion ?? '', nombre: x.nombre })),
                { titulo: `${nombreDe(p)} · otras acciones` });
            if (a) await this.hacer(a.nombre);
            return;
        }
        if (nombre === 'completar' || (nombre === 'confirmar' && p.fila.cierre)) { await this.completar(p, g); return; }
        if (DE_LA_LISTA[nombre] && p.fila.ficha && (nombre !== 'reabrir' || p.fila.cierre)) { await this.t.accion('tareas-soltar', `${DE_LA_LISTA[nombre]}|${valorDe(p)}`); return; }
        this.haciendo = true;
        try {
            const espera = decisionDe(p, g);
            if (nombre === 'responder' && espera) {
                if (!await this.t.contestar(espera, despues => despues())) await ui.abrirDireccion(espera);
            } else if (!await this.correr(nombre, p, g)) return;
        } finally { this.haciendo = false; }
        // cambió (o cambió mientras se miraba, y por eso no se hizo): su ficha, este panel y la lista, al día
        this.t.tareas.olvidarFicha(p.fila.proveedor ?? '', p.fila.id || p.ref);
        await this.leer(p);
        await this.t.actualizar();
    }

    /** Completarla (o confirmar que se cerró bien), por la lista. El ✓ de una fila cierra sin preguntar; aquí se la está leyendo, y si su ficha
     *  ofrece decir cómo se sabe, el campo está: vacío, se cierra igual. */
    private async completar(p: Pendiente, g: Leida): Promise<void> {
        const [rol, dice] = p.fila.cierre ? ['confirmar', 'confirmar el cierre'] : ['hecha', 'completar'];
        const pide = (g.pagina?.acciones ?? []).find(a => a.rol === rol)?.opcional;
        let razon = '';
        if (pide) {
            const si = await ui.info(`¿${dice}? ${nombreDe(p)} · ${limpiarMd(p.texto)}`, dice, { opcional: { placeholder: pide, escrito: t => { razon = t; } } });
            if (si !== dice) return;
        }
        await this.lista.cerrar(rol, valorDe(p), razon);
    }

    /** true si hay algo que releer: se hizo, o telar dijo que no. false si se canceló. */
    private async correr(nombre: string, p: Pendiente, g: Leida): Promise<boolean> {
        const k = DE_LA_FICHA[nombre] ? (g.pagina?.acciones ?? []).findIndex(DE_LA_FICHA[nombre]) : -1;
        if (g.pagina && k >= 0) {
            const id = p.fila.id || p.ref;
            const h = await correrAccion(id, p.fila.proveedor ?? '', g.pagina, k);
            if (!h) return false;
            if (h.r.datos) ui.estado(h.r.datos.hecho || `${id}: ${nombre}`, 5000);
            else void ui.falla(`telar: ${h.r.error ?? `${id}: no pude ${nombre}`}`);
            return true;
        }
        const a = g.objeto?.acciones?.find(x => x.nombre === nombre);
        return !!a && !!g.objeto && await correrDeObjeto(g.objeto, a) !== undefined;
    }
}

/** Cómo se la nombra: su código; la de un documento no tiene uno que diga algo. */
const nombreDe = (p: Pendiente): string => (p.fila.ficha || p.fila.proveedor ? p.fila.id || p.ref : 'casilla');
/** La decisión que espera, si espera una. */
const decisionDe = (p: Pendiente, g?: Leida): string => {
    const e = texto(g?.objeto?.campos?.espera);
    return e.startsWith('pregunta:') ? e : g?.objeto ? '' : p.fila.decision ?? '';
};
const lasDemas = (o?: cli.JsonObjeto) => (o?.acciones ?? []).filter(a => !CON_BOTON.has(a.nombre));

/** El panel entero, en HTML. Sin `g` (todavía no llega), su cabecera y «leyendo…»: el título ya se sabe por su fila. */
function panel(p: Pendiente, g: Leida | undefined): string {
    const o = g?.objeto;
    const titulo = limpiarMd(o?.titulo || p.texto);
    const cab = barra({ volver: { accion: 'lado-volver', icono: I.atras, ayuda: 'volver a la lista (⎋)' }, nombre: nombreDe(p), literal: true, ayuda: titulo,
        acciones: [{ accion: 'lado-cerrar', icono: I.cerrar, ayuda: 'cerrar el detalle (⎋); un clic en una fila lo abre de nuevo' }] });
    const cuerpo = !g ? '<div class="vacio">leyendo…</div>'
        : (g.falla ? `<div class="vacio falla">no pude leerla: ${esc(g.falla)}</div>` : '')
            + (o ? delObjeto(p, o, g.pagina) : g.pagina ? dePagina(p, g.pagina) : deLaFila(p));
    return `<div class="det-cab" data-mismo="${esc(valorDe(p))}">${cab}</div>`
        + `<div class="lado-titulo">${esc(titulo)}</div>${botones(p, g)}<div class="lado-cuerpo">${cuerpo}</div>`;
}

/** Sus acciones con botón: responder si algo espera respuesta, completar, y las que su tipo ofrece. */
function botones(p: Pendiente, g: Leida | undefined): string {
    const tiene = (n: string) => !!g?.objeto?.acciones?.some(a => a.nombre === n) || (!!DE_LA_FICHA[n] && !!g?.pagina?.acciones?.some(DE_LA_FICHA[n]));
    const hacer = (n: string, icono: string, ayuda: string, mas: Partial<Boton> = {}): Boton => ({ texto: n, accion: 'lado-hacer', valor: n, icono, ayuda, tono: 'callado', ...mas });
    const espera = decisionDe(p, g);
    const b: Boton[] = [];
    if (espera) b.push(hacer('responder', I.escribir, `contestar la decisión que espera: ${espera}`, { tono: 'accion' }));
    else if (texto(g?.objeto?.campos?.avance) && tiene('responder')) b.push(hacer('responder', I.escribir, 'contestar lo que dejó el agente: queda en su historia', { tono: 'accion' }));
    // el cierre de la lista, el mismo de su ✓ (h). La tarea de un proveedor sin ficha se cierra en su pestaña
    if (p.fila.cierre) {
        b.push(hacer('confirmar', I.hecha, 'es así: queda cerrada, y revisada con la fecha de hoy (h, sin preguntar)', { tono: 'accion' }));
        b.push(hacer('reabrir', I.retomar, 'no era así: vuelve a estar pendiente'));
    } else if (p.fila.ficha || !p.fila.proveedor) b.push(hacer('completar', I.hecha, 'ya está: se marca hecha (h, sin preguntar)', { tono: 'accion' }));
    if (!p.fila.cierre && tiene('esperar')) b.push(hacer('esperar', I.reloj, 'le toca a otra persona: a quién espera'));
    if (tiene('anotar')) b.push(hacer('anotar', I.editar, 'una nota en su historia'));
    if (!p.fila.cierre && tiene('pasar')) b.push(hacer('pasar', I.persona, 'dejártela a ti, porque un agente no puede: qué se lo impide, y lo que queda preparado'));
    if (lasDemas(g?.objeto).length) b.push(hacer('mas', I.menu, 'las demás acciones de la tarea', { texto: 'más' }));
    return b.length ? `<div class="lado-acciones">${b.map(boton).join('')}</div>` : '';
}

/** Lo que dice telar de ella: sus campos, su cuerpo, sus conexiones, su historia y su archivo. */
function delObjeto(p: Pendiente, o: cli.JsonObjeto, pagina?: cli.JsonPagina): string {
    const c = o.campos ?? {};
    const casilla = c.lugar === 'casilla';
    // a dónde lleva cada enlace de su archivo, y dónde está él: lo resuelve su proveedor («sobre: docs/x.md»)
    const enlaces = new Map(((pagina?.bloques ?? []).find(b => b.titulo === 'enlaces')?.items ?? []).filter(x => x.enlace).map(x => [x.titulo, x.enlace!]));
    const [suyo, archivo] = [...enlaces].find(([k]) => k.startsWith('la tarea: ')) ?? ['', ''];
    const h = [seccionResumen('campos', campos(o.direccion, { estado: o.estado, ...c }, enlaces, p.fila.sube && { ...p.fila.sube, a: p.fila.prioridad ?? 2 }, !!p.fila.carpeta))];
    // un enlace del cuerpo sale de donde está su archivo
    const raiz = modelo.raiz?.replace(/\/+$/, '');
    const relativo = texto(c.archivo) || (raiz && archivo.startsWith(`${raiz}/`) ? archivo.slice(raiz.length + 1) : '');
    const base = relativo.startsWith('/') ? '' : relativo.split('/').slice(0, -1).join('/');
    const md = (t: string) => `<div class="det-md" data-base="${esc(base)}">${ui.markdown(t)}</div>`;
    const cuerpo = texto(c.contexto).trim();
    if (!casilla) h.push(seccionResumen('contexto', cuerpo ? md(cuerpo) : '<div class="vacio">su archivo no trae más que sus campos</div>'));
    const conexiones = Array.isArray(c.conexiones) ? c.conexiones.map(texto) : [];
    if (conexiones.length) h.push(seccionResumen('conexiones', md(conexiones.join('\n'))));
    const historia = Array.isArray(c.historia) ? c.historia as Parameters<typeof soloHistoria>[0] : [];
    if (!casilla) {
        h.push(seccionResumen('historia', historia.length ? soloHistoria(historia, texto(c.origen), 'data-accion="tactica-ver"')
            : '<div class="vacio">todavía no le pasa nada</div>', historia.length ? String(historia.length) : ''));
    }
    if (casilla) {
        const doc = texto(c.documento);
        h.push(pie(`no tiene archivo: es una casilla de ${doc ? `<a data-accion="abrir-ruta" data-valor="${esc(doc)}">${esc(doc)}</a>` : 'un documento'}`
            + `${c.linea ? `, línea ${esc(texto(c.linea))}` : ''}. No guarda ${esc(Object.keys(o.sin ?? {}).join(', ') || 'contexto ni historia')}`));
    } else if (relativo && !relativo.startsWith('/')) h.push(pie(`su archivo: <a data-accion="abrir-ruta" data-valor="${esc(relativo)}">${esc(relativo)}</a>`));
    else if (archivo) h.push(pie(`su archivo: ${enlace(archivo, suyo.slice('la tarea: '.length))}`));
    else if (!p.fila.ficha) h.push(pie('la leyó telar; su proveedor no da su ficha'));
    return h.join('');
}

/** La de otro proveedor, sin archivo de telar: lo que él muestra de ella (los bloques de su ficha). */
function dePagina(p: Pendiente, pagina: cli.JsonPagina): string {
    const h = (pagina.bloques ?? []).map(b => {
        const items = (b.items ?? []).map(x => `<div class="lado-item">${x.enlace ? enlace(x.enlace, x.titulo) : esc(x.titulo)}${x.texto ? ` <span class="dim">${esc(x.texto)}</span>` : ''}</div>`);
        const cuerpo = (b.texto ? `<div class="det-md">${ui.markdown(b.texto)}</div>` : '') + items.join('');
        return cuerpo ? seccionResumen(b.titulo || 'qué es', cuerpo) : '';
    });
    if (pagina.subtitulo) h.unshift(`<div class="lado-sub">${esc(pagina.subtitulo)}</div>`);
    return h.join('') + pie(`no tiene archivo de telar: la trae el proveedor «${esc(p.fila.proveedor)}», y esto es lo que él muestra`);
}

/** Sin dirección ni ficha: lo que dice su fila. */
function deLaFila(p: Pendiente): string {
    const f = p.fila;
    return seccionResumen('campos', campos('', { desde: f.aparece, vence: p.cuando.slice(0, 10), clase: f.clase_tarea, prioridad: f.prioridad ?? '', dueno: f.dueno, proyecto: f.proyecto, mundo: f.mundo, origen: f.origen,
        fuera_de_formato: f.fuera_de_formato }, new Map()))
        + pie(f.proveedor ? `no tiene archivo de telar: la trae el proveedor «${esc(f.proveedor)}», que no da más de ella` : 'no tiene archivo ni dirección propia: esto es lo que dice su línea');
}

const pie = (html: string): string => `<div class="det-pie">${html}</div>`;

/** Los campos que tiene, uno por fila, con la clave de su archivo: aquí se leen (se cambian con las acciones). */
function campos(de: string, c: Record<string, unknown>, enlaces: ReadonlyMap<string, string>, sube?: cli.JsonSube & { a: number }, enCarpeta = false): string {
    const lugar = (k: string) => { const i = ORDEN.indexOf(k); return i < 0 ? ORDEN.length : i; };
    const hay = Object.entries(c).filter(([k, v]) => !APARTE.has(k) && texto(v) !== '' && v !== false && !(Array.isArray(v) && !v.length));
    const filas = hay.sort(([a], [b]) => lugar(a) - lugar(b)).map(([k, v]) => {
        const nombre = CLAVE[k] ?? k;
        const una = (x: string): string => {
            // la de su archivo y, si subió sola, la de hoy y por qué
            if (k === 'prioridad') return esc(`P${x}`) + (sube && x === '2' ? ` <span class="dim">· hoy P${sube.a}: ${esc(sube.por)}</span>` : '');
            if (x.startsWith('pregunta:')) return `<a data-accion="lado-hacer" data-valor="responder" title="contestarla">${esc(x)}</a>`;
            const a = enlaces.get(`${k}: ${x}`) ?? (k === 'proyecto' ? `proyecto:${x}` : x);
            return SE_ABRE.test(a) ? enlace(a, x) : /^\d{4}-\d{2}-\d{2}$/.test(x) ? esc(CE.fechaCorta(x)) : esc(x);
        };
        // solo su vencimiento dice cuánto falta: las demás fechas ya pasaron, y no son un atraso
        const html = k === 'vence' && /^\d{4}-\d{2}-\d{2}$/.test(texto(v)) ? undefined : (Array.isArray(v) ? v.map(texto) : [texto(v)]).map(una).join('<br>');
        return CE.campoFila({ campo: { clave: k, nombre, tipo: html === undefined ? 'fecha' : 'texto', 
            soloLectura: enCarpeta && DE_SU_CARPETA.has(k) ? 'sale de su carpeta: múdala para cambiarlo (su unidad, en la tabla)' : 'se cambia con sus acciones, o en su ficha (⏎)' },
            valor: texto(v), html, de });
    });
    return filas.length ? `<div class="lado-campos">${CE.campos(filas)}</div>` : '<div class="vacio">no trae ninguno</div>';
}
