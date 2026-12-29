// «tareas › esperando»: lo que otros le deben a la persona, agrupado por persona. Una subpestaña de «tareas», junto a
// foco y lista (pantalla.ts, SUBPESTANAS), con las pestañas de siempre en su barra.
//
//   tareas                                         pendientes · esperando          ↻
//   buscar ___________                                                              ← la barra del buscador
//   ▽ esperan 4  delegadas 42  vencidas 9                                           ← los filtros
//   🔥 código  tarea                          tipo  unidad  responsable  …  vence    hace   ☆   ← las columnas de «tareas», y «hace»
//   ▾ ANA PÉREZ  2                                                                  ← una sección por persona
//     ● ⏲ T379  esperar los accesos de TI     …     Molino  espera a Ana    20-oct   6sem   ☆ ⏲ ✓ ⋯
//               ↳ llegaron los repositorios; faltan las credenciales · 2sem           ← lo último que pasó
//     ◐ 👤 T512  armar el temario              …     Faro    Ana             2-dic    4sem   ☆ ⏲ ✓ ⋯
//   ▾ LEO  1
//
// Es la tabla de «tareas» (tabla-tareas.ts), con sus celdas que se cambian donde se ven (campos-tareas.ts) y la columna de hace
// cuánto la tiene otro. Un clic en una columna ordena por ella, adentro de cada persona. Si por lo que se cambia deja de tenerla
// otro (pasó a la persona), sale de aquí, y la línea del pie ofrece deshacerlo.
//
// De dónde sale: de las tareas, y de nada más (no hay una segunda base de compromisos). Entran dos clases:
// · **esperan**: en estado de espera (`todo espera`), agrupadas por a quién esperan (`espera`); el reloj en el color de
//   cuidado. Si además tienen dueño, el título lo dice («· la hace Leo»).
// · **delegadas**: activas con un dueño que no es la persona (`dueño`), agrupadas por su dueño; la persona, en la tinta
//   de lo que es de otro. Son lo que la persona le pidió a otro: también es lo que le deben, pero no está detenido.
// Lo que no dice dueño, o está a nombre de la persona, no entra: nadie se lo debe.
//
// La antigüedad es desde cuándo la tiene otro (`desde`: la línea de la historia que la puso a esperar o le dio dueño; sin
// ninguna, su creación). Lo último que pasó es la última línea de su historia que no edita campos sueltos (`ultimo`):
// las dos las pone el proveedor del tipo `tarea` (telar.proveedores.tareas, `de_otro`). Sin ellas (un telar de antes),
// la fila dice solo el plazo.
//
// Las personas van de la que debe hace más a la más reciente; dentro de cada una, las que esperan primero y, en cada
// clase, de la más vieja a la más nueva. Un nombre de pila suelto («Ana») se junta con el nombre entero que empieza así
// («Ana Pérez») si hay uno solo. Un clic en el nombre abre la ficha de la tarea (⎋ vuelve aquí). El buscador y los filtros
// esconden filas sin repintar; cada persona se pliega y se recuerda (componentes/seccion.ts, Plegado), y buscando o filtrando se
// abren las que tienen algo que calza: ninguna falta sin que se vea por qué.

import type { JsonProyecto } from '../../cli';
import { barraBuscar } from '../../componentes/buscador';
import { contarFiltro, filtros, marcarFiltros } from '../../componentes/filtros';
import { item, type Pieza } from '../../componentes/item';
import { Plegado, cabecera, separador } from '../../componentes/seccion';
import { tabla as marcoTabla } from '../../componentes/tabla';
import { esc, limpiarMd, normalizar } from '../../estilo';
import * as campos from '../../web/campos';
import { I } from '../../web/iconos';
import { enNavegador } from '../../web/memoria';
import * as proyectosLista from '../../web/proyectos-lista';
import { CamposDeTareas, usarCampos } from './campos-tareas';
import { esMiNombre, fueraDe, leidoProveedores, todasDe, type Pendiente } from './dia';
import { edad } from './espera';
import { datosFila, piezasTarea } from './fila-tarea';
import { alCambiar as alCambiarPendiente } from './optimista';
import { compararPor, marcarColumna } from './orden-columnas';
import type { Accion, Pantalla, Tablero } from './pantalla';
import * as tabla from './tabla-tareas';
import { rolesLeidos } from './tareas';
import { nombreCorto } from './unidad';

export type Clase = 'espera' | 'delegada';

/** Lo que alguien le debe a la persona: una tarea, de quién es y desde cuándo. */
export interface Compromiso {
    p: Pendiente;
    clase: Clase;
    /** a quién espera, o quién la hace (como está escrito) */
    persona: string;
    /** quién la hace, si espera a otro y además tiene dueño (no la persona) */
    dueno: string;
    /** desde cuándo la tiene otro, en ISO («2026-10-15T16:59»); '' si no se sabe */
    desde: string;
}

/** Una persona y lo que debe, en su orden. */
export interface Deudor { clave: string; nombre: string; compromisos: Compromiso[] }

/** «2026-10-15 16:59» como ISO de este reloj (Safari no lee la fecha con espacio). */
const iso = (t: string | undefined): string => (t ?? '').trim().replace(' ', 'T');

/** Las tareas que tiene otro: las que esperan a alguien y las delegadas (con dueño que no es la persona). */
export function compromisos(lista: Pendiente[]): Compromiso[] {
    const salida: Compromiso[] = [];
    for (const p of lista) {
        const f = p.fila;
        // lo fuera de formato (una casilla que solo copia una tarea, o no dice de quién es) se ve solo con su filtro, en
        // «tareas»: aquí estaría dos veces, o sin persona
        if (fueraDe(f)) continue;
        const espera = (f.espera ?? '').replace(/^@/, '').trim();
        const dueno = (f.dueno ?? '').trim();
        const ajeno = !!dueno && !esMiNombre(dueno);
        if (espera) salida.push({ p, clase: 'espera', persona: espera, dueno: ajeno && normalizar(dueno) !== normalizar(espera) ? dueno : '', desde: iso(f.desde) });
        else if (ajeno) salida.push({ p, clase: 'delegada', persona: dueno, dueno: '', desde: iso(f.desde) });
    }
    return salida;
}

const primera = (n: string): string => normalizar(n).split(/\s+/)[0] ?? '';

/** La persona de cada compromiso, junta: la clave normalizada; un nombre de pila suelto va con el nombre entero que
 *  empieza así, si hay uno solo (con dos «Raúl …», queda aparte). */
export function claves(nombres: string[]): Map<string, { clave: string; nombre: string }> {
    const enteros = [...new Set(nombres.map(n => n.trim()).filter(n => /\s/.test(n)))];
    const salida = new Map<string, { clave: string; nombre: string }>();
    for (const n of nombres) {
        const limpio = n.trim();
        let nombre = limpio;
        if (!/\s/.test(limpio)) {
            const suyos = enteros.filter(e => primera(e) === normalizar(limpio));
            if (suyos.length === 1) nombre = suyos[0];
        }
        salida.set(n, { clave: normalizar(nombre), nombre });
    }
    return salida;
}

/** Lo más viejo primero; lo que no sabe desde cuándo, al final. */
const porDesde = (a: Compromiso, b: Compromiso): number => (a.desde || '9') < (b.desde || '9') ? -1 : (a.desde || '9') > (b.desde || '9') ? 1 : a.p.ref.localeCompare(b.p.ref);

/** Las personas con lo que deben: de la que debe hace más a la más reciente; en cada una, las que esperan primero. */
export function deudores(cs: Compromiso[]): Deudor[] {
    const nombres = claves(cs.map(c => c.persona));
    const grupos = new Map<string, Deudor>();
    for (const c of cs) {
        const { clave, nombre } = nombres.get(c.persona)!;
        const g = grupos.get(clave) ?? { clave, nombre, compromisos: [] };
        g.compromisos.push(c);
        grupos.set(clave, g);
    }
    const lista = [...grupos.values()];
    for (const g of lista) g.compromisos.sort((a, b) => (a.clase === b.clase ? 0 : a.clase === 'espera' ? -1 : 1) || porDesde(a, b));
    const masVieja = (g: Deudor) => g.compromisos.map(c => c.desde || '9').sort()[0];
    return lista.sort((a, b) => masVieja(a) < masVieja(b) ? -1 : masVieja(a) > masVieja(b) ? 1 : a.nombre.localeCompare(b.nombre));
}

/** Un compromiso como fila de la tabla: de qué clase es (el reloj de la que espera, la persona de la delegada), hace cuánto la tiene
 *  otro, quién la hace si se espera a alguien más, y lo último que pasó. */
export function filaDe(c: Compromiso, proy?: JsonProyecto, ahora = Date.now()): tabla.FilaTabla {
    const u = c.p.fila.ultimo, desde = c.desde ? ` desde ${c.desde.replace('T', ' ').slice(0, 16)}` : '';
    const clase: Pieza = c.clase === 'espera'
        ? { icono: I.reloj, tono: 'atencion', ayuda: `espera a ${c.persona}${desde}` }
        : { icono: I.persona, tono: 'remoto', ayuda: `delegada: la hace ${c.persona}${desde}` };
    const cuando = edad(iso(u?.fecha), ahora);
    return {
        p: c.p, x: piezasTarea(c.p), dir: tabla.dirDe(c.p), proy, roles: rolesLeidos(c.p.fila.proveedor ?? ''),
        deOtro: { clase, hace: edad(c.desde, ahora), desde: clase.ayuda ?? '', ...c.dueno ? { nota: { texto: `la hace ${c.dueno}`, tono: 'tenue' as const } } : {},
            ...u?.texto ? { ultimo: { texto: limpiarMd(u.texto) + (cuando ? ` · ${cuando}` : ''), ayuda: `lo último que pasó (${u.fecha}${u.tipo ? `, ${u.tipo}` : ''}):\n${u.texto}` } } : {} },
    };
}

/** Sus `data-*`: los de siempre (con que se ordena), de quién y de qué clase es, y lo que se busca, también en lo último que pasó. */
function datosDe(c: Compromiso, persona: string, orden: number, proy?: JsonProyecto): Record<string, string> {
    const d = datosFila(c.p, { orden, proyecto: proy ? { nombre: proy.nombre, corto: nombreCorto(proy), ruta: proy.ruta } : null });
    return { ...d, tipo: proy?.arquetipo ?? '', hace: c.desde, persona, cual: c.clase, texto: `${d.texto} ${normalizar([c.persona, c.dueno, c.p.fila.ultimo?.texto ?? ''].join(' '))}` };
}

/** Los filtros: qué clase (las que esperan, las delegadas) y lo vencido; cada uno con su cuenta. */
function grupoFiltro(cs: Compromiso[], activa: string) {
    const n = (f: (c: Compromiso) => boolean) => cs.filter(f).length;
    return { clave: 'cuales', nombre: 'cuáles', activa, opciones: [
        { clave: 'espera', nombre: 'esperan', cuenta: n(c => c.clase === 'espera'), ayuda: 'esperan: detenidas hasta que otro responda (estado de espera)' },
        { clave: 'delegada', nombre: 'delegadas', cuenta: n(c => c.clase === 'delegada'), ayuda: 'delegadas: las hace otro (tienen dueño); no están detenidas' },
        { clave: 'vencida', nombre: 'vencidas', cuenta: n(c => c.p.dias !== null && c.p.dias < 0), ayuda: 'vencidas: su plazo ya pasó' },
    ] };
}

/** La cabecera de una persona, con cuántas se ven. */
const cabeceraDe = (clave: string, nombre: string, cuenta: number, abierta: boolean): string =>
    cabecera({ clave, titulo: nombre, cuenta, abierta, ayuda: `lo que ${nombre} te debe`, datos: { persona: clave, nombre } });

export interface DelCuerpo {
    filtro?: string;
    ahora?: number;
    leyendo?: boolean;
    /** la columna que ordena adentro de cada persona ('': las que esperan primero, de la más vieja a la más nueva) */
    orden?: string;
    /** de qué unidad es una */
    unidad?: (p: Pendiente) => JsonProyecto | undefined;
    /** quién dibuja sus celdas; sin él, solo se ven */
    celdas?: CamposDeTareas;
}

/** El cuerpo de la subpestaña: la barra del buscador, los filtros y la tabla, con una sección por persona. Van todas las filas, también
 *  las de una persona plegada: qué se ve lo dice `aplicar`. */
export function cuerpo(cs: Compromiso[], o: DelCuerpo = {}): string[] {
    const ahora = o.ahora ?? Date.now(), ds = deudores(cs);
    const todas = new Map(cs.map(c => [c, filaDe(c, o.unidad?.(c.p), ahora)]));
    const filas = [...todas.values()], cuales: tabla.Cuales = { conHilo: cs.some(c => c.p.trabajo), deOtro: true };
    o.celdas?.poner(filas);
    const h = ['<div id="esperando" class="lista-tareas lista-esperando a-sangre"><div class="tareas-lista">',
        barraBuscar({ id: 'buscar-esperando', cuenta: { id: 'esperando-cuenta' }, claseBarra: 'herram', placeholder: 'lo que te deben',
            ayuda: 'buscar en el código, el texto, la persona y lo último que pasó · ⎋ borra' }),
        filtros({ accion: 'esperando-filtro', grupos: [grupoFiltro(cs, o.filtro ?? '')] })];
    // sin las tareas de los proveedores todavía, no se sabe: no se dice que nadie debe nada
    if (!ds.length) h.push(item({ apagada: true, inicio: [null, null, null], titulo: o.leyendo ? 'leyendo las tareas…' : 'nadie te debe nada: ninguna tarea espera a otro ni la hace otro' }));
    else {
        const suyas = (g: Deudor) => g.compromisos.map((c, i) => ({ f: todas.get(c)!, dataset: datosDe(c, g.clave, i, todas.get(c)!.proy) })).sort(compararPor(o.orden ?? ''));
        h.push(marcoTabla({ clave: 'esperando', forma: 'grilla', filas: `<div class="tareas-t" style="${tabla.grilla(filas, cuales)}">${tabla.encabezadoTareas(cuales, 'esperando')}`
            + ds.map((g, i) => separador({ persona: g.clave, lugar: String(i) }) + cabeceraDe(g.clave, g.nombre, g.compromisos.length, true)
                + suyas(g).map(({ f, dataset }) => {
                    const con = { ...cuales, abre: tabla.abreTarea(f.p) };
                    return tabla.filaTabla(f, { datos: dataset, contenido: o.celdas ? o.celdas.contenido(f, con) : tabla.contenidoFila(f, { ...con, campo: tabla.celdaQuieta(f) }) });
                }).join('')).join('')
            + '<div id="esperando-vacio" class="vacio" hidden>nada calza</div></div>' }));
    }
    h.push(`<div id="campos-pie">${campos.linea('celda')}</div></div></div>`);
    return h;
}

/** Lo que dice el globo del título: cuántas y de cuántas personas. */
export function resumen(cs: Compromiso[]): string {
    const personas = deudores(cs).length;
    const esperan = cs.filter(c => c.clase === 'espera').length;
    return `${cs.length} que tiene otro (${esperan} esperan, ${cs.length - esperan} delegadas) · ${personas} ${personas === 1 ? 'persona' : 'personas'}`;
}

/** La columna que ordena, recordada en este navegador. */
const ORDEN = 'telar.esperando.orden';

export class PantallaEsperando implements Pantalla, campos.Superficie {
    readonly pantallas = ['esperando'] as const;
    /** se repinta con cada lectura del día: una que cerró otro, o que dejó de esperar, sale sola */
    readonly conReloj = ['esperando'] as const;
    private q = '';
    private filtro = '';
    private readonly plegado = new Plegado(() => enNavegador, 'telar.esperando.plegado');
    /** sus filas y lo que hace cambiar una celda (campos-tareas.ts) */
    private readonly celdas = new CamposDeTareas({ usar: () => usarCampos(this, this.celdas), repintar: () => this.pintar(),
        olvidar: p => this.t.tareas.olvidarFicha(p.fila.proveedor ?? '', p.fila.id || p.ref),
        otra: dir => {
            const d = this.t.dia(), p = d && todasDe(d).find(x => tabla.dirDe(x) === dir);
            return p && { p, x: piezasTarea(p), dir, proy: this.t.proyectos.deFila(p.fila), roles: rolesLeidos(p.fila.proveedor ?? '') };
        } });

    readonly acciones: Record<string, Accion> = {
        esperando: () => this.abrir(),
    };

    constructor(private readonly t: Tablero) {
        const seVe = () => this.t.pantalla === 'esperando' && !!this.t.panel?.visible;
        // lo que se cambió en una tarea, al tiro; si no se pudo, su fila vuelve
        alCambiarPendiente(() => { if (seVe()) this.pintar(); });
        // la unidad de cada fila: los nombres de la lista común de la página
        proyectosLista.usar({ seVe, alCambiar: n => { if (n.rutas.size) this.pintar(); } });
    }

    /** Es una subpestaña de «tareas»: la barra marca esa fila. */
    pestanaMarcada(): string { return 'revisar'; }

    private async abrir(): Promise<void> {
        this.t.montar();
        this.t.ir('esperando');
        await this.t.diaLeido();
        this.pintar();
        await this.t.proyectos.asegurar();
    }

    pintar(): void {
        const d = this.t.pantalla === 'esperando' ? this.t.dia() : undefined;
        if (!d) return;
        const activo = document.activeElement as HTMLInputElement | null;
        const cursor = activo?.id === 'buscar-esperando' ? activo.selectionStart ?? 0 : -1;
        const cs = compromisos(todasDe(d));
        const leido = leidoProveedores();
        const hace = leido ? Math.round((Date.now() - leido) / 60000) : -1;
        this.t.teclas.clear();
        usarCampos(this, this.celdas);
        this.t.pintar(cuerpo(cs, { filtro: this.filtro, leyendo: !leido, orden: this.orden(), celdas: this.celdas, unidad: this.unidades() }),
            { ayuda: resumen(cs), leido: hace < 0 ? 'sin leer' : hace === 0 ? 'leídas recién' : `leídas hace ${hace} min` });
        this.celdas.precargar();
        this.montar(cursor);
    }

    /** De qué unidad es cada una, buscada una vez por carpeta. */
    private unidades(): (p: Pendiente) => JsonProyecto | undefined {
        const de = new Map<string, JsonProyecto | undefined>();
        return ({ fila }) => {
            const carpeta = fila.proyecto || fila.ruta;
            if (!de.has(carpeta)) de.set(carpeta, this.t.proyectos.deFila(fila));
            return de.get(carpeta);
        };
    }

    // ── los campos de sus filas (web/campos.ts) ──
    objeto(dir: string): campos.ObjetoCampos | undefined { return this.celdas.objeto(dir); }
    /** Nada que poner aparte: lo que cambia una celda va en el día (optimista.ts), y de ahí se dibuja. */
    poner(): void {}
    repintar(o: { lista: boolean }): void {
        if (this.t.pantalla !== 'esperando') return;
        if (o.lista) this.pintar(); else this.t.parcial('campos-pie', campos.linea('celda'));
    }

    private orden(): string { const k = enNavegador.get<unknown>(ORDEN); return typeof k === 'string' ? k : ''; }

    /** Después de pintar: lo buscado otra vez, el buscador que filtra sin repintar, el filtro, la columna que ordena y el plegado
     *  de cada persona (se atienden aquí, antes que el dashboard: sus `data-accion` son de otras listas). */
    private montar(cursor: number): void {
        const raiz = document.getElementById('esperando');
        const b = document.getElementById('buscar-esperando') as HTMLInputElement | null;
        if (!raiz || !b) return;
        b.value = this.q;
        if (cursor >= 0) { b.focus(); b.setSelectionRange(cursor, cursor); }
        b.addEventListener('input', () => { this.q = b.value; this.aplicar(); });
        b.addEventListener('keydown', e => {
            if (e.key !== 'Escape') return;
            e.preventDefault();
            if (b.value) { b.value = ''; this.q = ''; this.aplicar(); } else b.blur();
        });
        raiz.addEventListener('click', e => {
            const t = e.target as HTMLElement;
            const op = t.closest<HTMLElement>('.filtros-op');
            if (op) {
                e.stopPropagation();
                const k = (op.dataset.id ?? '').replace(/^cuales:/, '');
                this.filtro = this.filtro === k ? '' : k;
                this.aplicar();
                return;
            }
            const col = t.closest<HTMLElement>('[data-orden-esperando]');
            if (col) {
                e.stopPropagation();
                const k = col.dataset.ordenEsperando ?? '';
                void enNavegador.update(ORDEN, this.orden() === k ? '' : k);
                this.aplicar();
                return;
            }
            const cab = t.closest<HTMLElement>('.item.cabecera[data-accion="seccion"]');
            if (cab) {
                e.stopPropagation();
                this.plegado.alternar(cab.dataset.id ?? '');
                this.aplicar();
            }
        });
        this.aplicar();
    }

    /** Qué se ve y en qué orden: lo que calza con lo buscado y con el filtro, cada persona abierta o plegada (buscando o filtrando, abierta si
     *  tiene algo que calza) y las cuentas. */
    private aplicar(): void {
        const raiz = document.getElementById('esperando');
        if (!raiz) return;
        const partes = normalizar(this.q).split(/\s+/).filter(Boolean), acota = partes.length > 0 || !!this.filtro, k = this.orden();
        const busca = (f: HTMLElement) => partes.every(p => (f.dataset.texto ?? '').includes(p));
        const deja = (f: HTMLElement, filtro = this.filtro) => !filtro || (filtro === 'vencida' ? Number(f.dataset.dias || 0) < 0 : f.dataset.cual === filtro);
        const filas = [...raiz.querySelectorAll<HTMLElement>('.tareas-t > .tarea')].sort(compararPor(k));
        const c = raiz.querySelector<HTMLElement>('.tareas-t');
        let n = 0;
        if (c) {
            const en: HTMLElement[] = [], escondidas: HTMLElement[] = [], de = new Map<string, HTMLElement[]>();
            for (const f of filas) { const clave = f.dataset.persona ?? ''; const g = de.get(clave); if (g) g.push(f); else de.set(clave, [f]); }
            const personas = [...c.querySelectorAll<HTMLElement>(':scope > .sep')].sort((x, y) => Number(x.dataset.lugar) - Number(y.dataset.lugar));
            for (const sep of personas) {
                const clave = sep.dataset.persona ?? '', suyas = de.get(clave) ?? [], calzan = new Set(suyas.filter(f => busca(f) && deja(f)));
                const abierta = acota || this.plegado.abierta(clave, true), cab = c.querySelector<HTMLElement>(`:scope > .item.cabecera[data-persona="${CSS.escape(clave)}"]`)!;
                const t = document.createElement('template');
                t.innerHTML = cabeceraDe(clave, cab.dataset.nombre ?? clave, calzan.size, abierta);
                const nueva = t.content.firstElementChild as HTMLElement;
                cab.replaceWith(nueva);
                n += calzan.size;
                for (const f of suyas) f.hidden = !abierta || !calzan.has(f);
                sep.hidden = nueva.hidden = !calzan.size;
                // las escondidas van al final: así el separador sabe si la persona de arriba está plegada (seccion.css)
                (calzan.size ? en : escondidas).push(sep, nueva);
                for (const f of suyas) (f.hidden ? escondidas : en).push(f);
            }
            const vacio = document.getElementById('esperando-vacio')!;
            vacio.hidden = n > 0;
            const quedan = [...en, vacio, ...escondidas];
            // la que se está escribiendo no se mueve si ya está en su lugar: perdería el foco
            if ([...c.children].slice(-quedan.length).some((x, i) => x !== quedan[i])) c.append(...quedan);
        }
        marcarColumna(raiz, 'esperando', k);
        marcarFiltros(raiz, 'cuales', this.filtro);
        for (const op of raiz.querySelectorAll<HTMLElement>('.filtros-op')) {
            const cual = (op.dataset.id ?? '').replace(/^cuales:/, '');
            contarFiltro(op, filas.filter(f => busca(f) && deja(f, cual)).length);
        }
        const cuenta = document.getElementById('esperando-cuenta');
        if (cuenta) cuenta.textContent = acota ? `${n} de ${filas.length}` : '';
    }
}
