// «tareas»: la lista entera de lo pendiente, de borde a borde. Es la vista que abre la pestaña, en su orden «revisión»;
// juntó (14-dic-2026) las dos que había: «foco», que mostraba de a cinco tarjetas (dos en concentración) y dejaba el
// resto «esperando su turno», y «lista», la tabla con sus filtros que abría en «esta semana». De foco quedan el orden, la
// fila que se lee entera, la elegida con sus acciones abajo y la barra de mensaje; de la lista, el buscador, los filtros
// con su cuenta y el menú de orden. De arriba abajo, en la altura de la pantalla:
//
//   ┌ el buscador, con el menú de orden a la derecha (buscador.ts, orden.ts) ─┬ el detalle de la elegida ┐
//   │ los filtros: qué mirar · mundo · área · estado · responsable… (filtros.ts)│ (lado-tarea.ts): quieto, │
//   │ las tareas, una fila cada una (corren) (tarjeta.ts)                     │ con su propio scroll     │
//   ├ las acciones de la elegida ──────────────────────── (pie-elegido.ts: componentes/casillas.ts) ────┤
//   ├ la barra de mensaje: escribirle a su hilo, a otro o a un agente ───────── (web/mensaje.ts) ───────┤
//   └───────────────────────────────────────────────────────────────────────────────────────────────────┘
//
// **Todas las pendientes**, sin tope: las de la persona y las demás («→ Leo», en su lugar por importancia), las tareas
// con ficha y las casillas de los documentos. La pestaña de un proveedor (un feed) no: va en la suya. **Abre con el
// responsable en «mías»** (14-dic-2026): desde el 24-dic-2026, solo lo que espera a la persona, porque algo le impide hacerlo
// a un agente o porque la decisión es suya (telar.mias). Lo demás (de agentes, de terceros, del equipo, sin dueño, y las
// casillas) queda a un clic, en «las demás», con su cuenta; si no hay ninguna mía, la lista vacía lo dice y las muestra
// (dia.ts, `vaciaDeMias`). Lo elegido se recuerda (vista.ts: `tdv` pasó a «mías» lo guardado sin responsable), y
// las cuentas («todas», el buscador) son las del responsable puesto.
//
// **Abre en la revisión** (24-dic-2026; vista.ts, `seccionRevision`), un orden más, en secciones. Arriba, abiertas: «me
// esperan» (las de la persona, con lo que se lo impide a un agente o «espera tu decisión») y «cierres por confirmar» (las que
// se cerraron por deducción; el día las trae aparte, dia.ts, `cierres`). Debajo, plegadas y por proyecto, las vencidas y las
// que no dicen quién las hace; al final, los huecos. Lo demás no sale, salvo que se busque. Rigen el mundo, el área y el estado
// del proyecto, que dicen de qué parte del trabajo se mira, y no los otros filtros. La lista entera, que abría la pestaña, es
// el orden «importancia», a un clic, y se recuerda cuál se eligió.
//
// **El orden por importancia** (`ordenDeFabrica`) es el de foco: las vencidas (la más vencida primero), las de hoy, y después
// la urgencia de siempre (dia.ts, `pendientes`: lo que dejó un agente para decidir arriba; la prioridad manda y la fecha
// desempata). La deuda (vencida hace más de 30 días) no va con las vencidas: va donde la pone la urgencia. Los otros
// órdenes (la fecha, la prioridad, la estrella, el proyecto, el responsable, el código, el texto) siguen en su menú, y los
// aplica la vista (vista.ts, `aplicarTareas`), sin repintar, con los `data-*` de cada fila (fila-tarea.ts, `datosFila`).
//
// **Por proyecto, en secciones** (24-dic-2026; vista.ts, `SECCIONES`): una por proyecto, con cuántas tiene y cuántas
// vencidas, que un clic pliega; adentro, el orden de fábrica; las sin proyecto, al final. El ◎ de su cabecera deja abierta
// solo esa, y otro clic las abre todas. Se recuerda en el navegador (componentes/seccion.ts, `Plegado`). Buscando se abren
// las que tienen algo que calza y, al borrar, vuelven a como estaban. La elegida nunca queda adentro de una plegada: pasa a
// la primera que se ve más abajo o, si no hay, a la última de más arriba; con una sola abierta, a la primera de ella.
//
// **El área y el estado de su proyecto** (24-dic-2026; filtros-tarea.ts), dos filtros de varias: dentro de uno rige cualquiera
// de las elegidas, y se cruzan con los demás. Rigen en todos los órdenes, también en la revisión, y sobre los huecos. Una tarea
// sin proyecto está en «sin área» y en «sin proyecto».
//
// **Cada fila se lee entera** (una tarjeta: componentes/tarjeta.ts): sus círculos (la prioridad, el estado), el título
// completo en hasta dos líneas y, debajo, tenue, su código, su proyecto (o su mundo), su tamaño y su fecha. Sin columnas
// de ancho fijo: nada de huecos entre el código y el texto.
//
// **La elegida** (un clic, o ↑ ↓; de entrada la primera que se ve) tiene abajo sus acciones, las que le corresponden:
// ver su ficha (⏎), hecha, posponerla con los plazos de siempre, cuándo vence con hoy si venció, rápida o larga, la instrucción
// con «trabajarla» y, si es larga, «bloquear tiempo» y «sacar el primer paso», asignarla, unirla y descartarla. También se
// puede arrastrar la fila a una acción. Al actuar, la fila se va (hecha, descartada, unida) o se actualiza en su lugar
// (cuándo vence, el tamaño, el responsable; pospuesta pasa a las próximas), y queda elegida la siguiente. Debajo, la barra de mensaje: lo que se escribe le
// llega a su hilo con la tarea como contexto.
//
// **Su detalle, a la derecha** (24-dic-2026; lado-tarea.ts): los campos de su archivo, su cuerpo, su historia y sus
// acciones, sin salir de la lista. Sigue a la elegida; se cierra con ✕ o ⎋ (y se recuerda), y un clic en una fila lo abre
// de nuevo. En una columna (el teléfono), un clic lo muestra solo, con «‹» para volver.
//
// **Con el teclado** (14-dic-2026), sobre la elegida y sin un campo con el foco: ↑ ↓ eligen, ⏎ la abre, **h** la marca
// hecha, **p** la pospone (elige desde qué día se muestra) y **a** la asigna (la lista de responsables de su
// proveedor: se escribe para filtrar y ⏎ elige). En la que espera una decisión, **d** la responde; en un cierre por confirmar,
// h lo confirma (y p y a no van). Las letras se eligieron mirando las del dashboard: r, o y c valen en
// todas sus pantallas (panel.ts, `teclasGlobales`); las de [atajos] no tienen letra. Cada tecla se ve junto a su ícono en
// las acciones de la elegida y en el globo del buscador.
//
// **Al instante** (optimista.ts): hecha, descartada, la fecha, el responsable y el tamaño cambian la fila (o la sacan) en
// el acto, y el pedido a telar sale por detrás, en una cola por tarea; si falla, la fila vuelve y un aviso dice qué no
// se hizo. La siguiente queda elegida al tiro: se encadena sin esperar a nadie. El ✓ y el ícono de posponer del hover de
// cada fila (los atiende tareas.ts en todas las listas) pasan por aquí mientras esta se ve (`enLaLista`).
//
// **Hecha es una fiesta** (web/fiesta.ts): un cierre que suena (web/sonido.ts, se calla en ⚙ sonido) y, sobre la fila que
// se va, la animación `fiesta`: la fila se recoge, un tajo de luz la cruza y golpea, saltan chispas que caen sobre las
// vecinas y la fila se cierra hacia arriba. Corre sobre una copia inerte (y sus chispas, en una capa encima), así que no
// frena la siguiente ni le quita el teclado; marcar otra apura la que se está cerrando.
//
// **Las próximas** (24-dic-2026): una tarea puede decir desde qué día se muestra (`desde`), y hasta entonces no está en la
// lista ni en sus cuentas. No se esconde callada: el interruptor «próximas», con su cuenta, las suma al final, cada una con su
// día, y la lista vacía dice si hay. Posponer es eso: antes corría cuándo vence, y el plazo de verdad se perdía. Si se pospone
// más allá de cuándo vence, se pregunta qué pasa con el plazo (tareas.ts, `elegirPosponer`).
//
// **De qué nacen** (24-dic-2026): las de cadencia (preparar una sesión, un hito) llevan su ícono y su palabra entre los datos,
// tenues, y se separan con el filtro «clase». No es urgencia: eso lo siguen diciendo la prioridad y la fecha.
//
// Gestión y concentración, que eran las pestañas de foco, son el filtro «tamaño»: rápida (lo que se despacha entre otras
// cosas), larga (lo que pide un bloque propio) y sin tamaño. «esta semana», el filtro con que abría la lista, se fue: con
// el orden de foco, lo de esta semana ya va arriba. La lista abre en «todas».

import * as cli from '../../cli';
import { barraBuscar } from '../../componentes/buscador';
import { type Casilla, type Rapida } from '../../componentes/casillas';
import { circulo } from '../../componentes/circulo';
import { filtros, type GrupoFiltro, type OpcionFiltro } from '../../componentes/filtros';
import type { Pieza } from '../../componentes/item';
import { orden, type OpcionOrden } from '../../componentes/orden';
import { tarjeta } from '../../componentes/tarjeta';
import { esc, limpiarMd } from '../../estilo';
import { modelo } from '../../modelo';
import { C, I } from '../../web/iconos';
import { barra as barraMensaje } from '../../web/mensaje';
import * as ui from '../../web/ui';
import { crearTarea } from '../../web/tarea-nueva';
import * as mundo from '../../web/mundo';
import * as proyectosLista from '../../web/proyectos-lista';
import { DEUDA_DIAS, type Dia, cierres, esDeuda, esMiNombre, grupoClases, grupoDuenos, grupoMundos, grupoProximas, leidoProveedores, pendientes, proximas, salio, todasDe, yo, type Pendiente } from './dia';
import { datosFila, fechasDeSiempre, iso, piezasTarea, valorDe } from './fila-tarea';
import { type DeProyecto, SIN_PROYECTO, campoArea, deProyecto, gruposDeProyecto } from './filtros-tarea';
import { LadoTarea } from './lado-tarea';
import { type Accion, type EnBarra, type Pantalla, type Tablero } from './pantalla';
import { pieElegido } from './pie-elegido';
import { encolar, enLaLista, alCambiar as alCambiarPendiente, usar as usarPendiente, type Cambio, type Pedido } from './optimista';
import { type Pospuesta, dicePospuesta, elegirDueno, elegirFecha, elegirPosponer, fechaQueQueda, hacerPorRol, hacerPosponer, llevarTarea, opcionesDueno, precargarDuenos } from './tareas';
import { apurar, celebrar, reponer, type Fantasma } from '../../web/fiesta';
import { type Cobertura, coberturas, esHueco, plantillas } from './cobertura';
import { nombreCorto, sinCasa } from './unidad';

/** El orden de fábrica de la lista: las vencidas (la más vencida primero), las de hoy, y después la urgencia de siempre
 *  (`pendientes` ya viene en ella). La deuda, donde la pone la urgencia. No cambia la lista que recibe. */
export function ordenDeFabrica(lista: readonly Pendiente[]): Pendiente[] {
    const peso = (p: Pendiente) => (esDeuda(p.dias) ? 2 : p.dias !== null && p.dias < 0 ? 0 : p.dias === 0 ? 1 : 2);
    return [...lista].sort((a, b) => peso(a) - peso(b) || (peso(a) < 2 ? (a.dias ?? 0) - (b.dias ?? 0) : 0) || a.urgencia - b.urgencia);
}

/** Las acciones de la elegida (componentes/casillas.ts): un ícono en el color de lo que hace (web/iconos.ts, C), su nombre
 *  en el globo. Van en grupos, siempre en el mismo orden (la mano aprende dónde está cada una): ver · hecha · la fecha y el
 *  tamaño · pasarla · el primer paso y unirla · descartar. Las de cada tarea, en `gruposDe`. */
const VER: Casilla = { valor: 'ver', nombre: 'ver el detalle', icono: I.documento, color: C.ir, tecla: '⏎',
    ayuda: 'su ficha entera: el contexto, la historia y todas sus acciones («‹ tareas» vuelve aquí)' };
const HECHA: Casilla = { valor: 'hecha', nombre: 'hecha', icono: I.hecha, color: C.hecho, tecla: 'h', ayuda: 'ya está: se marca hecha' };
const ASIGNAR: Casilla = { valor: 'asignar', nombre: 'de otra persona', icono: I.persona, color: C.cambiar, tecla: 'a',
    ayuda: 'asignarla: la lista de responsables (se escribe para filtrar); queda en la lista, con su nombre' };

/** Las teclas de la elegida: cada una, la acción de su casilla. No chocan con las del dashboard (r, o, c: panel.ts,
 *  `teclasGlobales`), y valen solo sin un campo con el foco (vista.ts, `tecla`). */
export const TECLAS: Readonly<Record<string, string>> = { h: 'hecha', p: 'posponer', a: 'asignar', d: 'responder' };
/** Lo que se dice si la elegida no tiene esa acción (una casilla de un documento no se asigna ni se pospone). */
const NO_TIENE: Record<string, string> = { hecha: 'se marca hecha en su pestaña', posponer: 'no se pospone desde aquí',
    asignar: 'no tiene responsable que cambiar desde aquí', responder: 'no espera una decisión tuya' };
const RESPONDER: Casilla = { valor: 'responder', nombre: 'responder', icono: I.escribir, color: C.ir, tecla: 'd', ayuda: 'contestar la decisión que espera' };
/** Las de un cierre inferido (se cerró por deducción): que es cierto, o que no. */
const CONFIRMAR: Casilla = { valor: 'confirmar', nombre: 'confirmar el cierre', icono: I.hecha, color: C.hecho, tecla: 'h', ayuda: 'es así: queda cerrada, y revisada con la fecha de hoy' };
const REABRIR: Casilla = { valor: 'reabrir', nombre: 'reabrirla', icono: I.retomar, color: C.cambiar, ayuda: 'no era así: vuelve a estar pendiente' };
const PASO: Casilla = { valor: 'paso', nombre: 'sacar el primer paso', icono: I.nuevo, color: C.hecho,
    ayuda: 'una tarea rápida que la empieza, para hoy; esta espera su bloque' };
const UNIR: Casilla = { valor: 'unir', nombre: 'es la misma que…', icono: I.unir, color: C.otro,
    ayuda: 'otra tarea dice lo mismo: esta se le une (su texto pasa a esa) y se descarta' };
const DESCARTAR: Casilla = { valor: 'descartar', nombre: 'descartar', icono: I.descartar, color: C.quitar, ayuda: 'no se va a hacer: sale de la lista' };
const RAPIDA: Rapida = { valor: 'rapida', texto: 'rápida', nombre: 'es rápida', ayuda: 'media hora o menos: se despacha entre otras cosas' };
const LARGA: Rapida = { valor: 'larga', texto: 'larga', nombre: 'es larga', ayuda: 'horas o días: necesita un bloque propio' };
/** trabajarla: «trabajar en un hilo», lo mismo que en su ficha: a su hilo (el de su proyecto; sin proyecto, el agente
 *  que las toma), con «Veamos T84» escrito sin mandar, y se va a él: ahí sigue la persona */
const TRABAJAR: Rapida = { valor: 'trabajar', texto: 'trabajarla', nombre: 'trabajar en un hilo',
    ayuda: 'a su hilo, con «Veamos …» escrito: te lleva a él para trabajarla ahí (lo mismo que «trabajar en un hilo» en su ficha)' };
/** bloquear tiempo: una instrucción hecha (`POST /actuar`, a su hilo, con /tarea y este pedido), de un clic */
const BLOQUEAR: Rapida = { valor: 'bloque', texto: 'bloquear tiempo', nombre: 'bloquear tiempo',
    ayuda: 'una instrucción hecha, a su hilo: /tarea con «busca un hueco de 2 a 3 horas en mi calendario y crea el bloque»' };
const PIDE_BLOQUE = 'bloquear tiempo: busca en mi calendario un hueco de 2 a 3 horas en los próximos días hábiles para trabajarla, '
    + 'y crea el bloque solo en mi calendario, sin invitar a nadie. Dime cuándo quedó.';

/** Cómo se dice cada tamaño en la fila. */
const TAMANO: Record<string, [string, string]> = {
    rapida: ['rápida', 'rápida: media hora o menos'],
    larga: ['larga', 'larga: horas o días, con un bloque propio'],
};

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

/** Los aplazamientos a un clic, junto a «posponer»: un día (contado desde `cuando` si es futuro; si no, desde hoy), el
 *  viernes de esta semana (el de la próxima si ya es viernes o fin de semana) y el lunes de la próxima.
 *  [para qué, lo que se ve, AAAA-MM-DD] */
function aplazamientos(cuando: string): [string, string, string][] {
    const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
    const fecha = cuando ? new Date(`${cuando.slice(0, 10)}T00:00:00`) : null;
    const base = fecha && fecha > hoy ? fecha : hoy;
    const unDia = new Date(base); unDia.setDate(unDia.getDate() + 1);
    const viernes = new Date(hoy); viernes.setDate(hoy.getDate() + ((5 - hoy.getDay() + 7) % 7 || 7));
    const lunes = new Date(hoy); lunes.setDate(hoy.getDate() + ((8 - hoy.getDay()) % 7 || 7));
    const corto = (d: Date) => `${DIAS[d.getDay()]} ${d.getDate()}`;
    return [['un día más', `+1 · ${corto(unDia)}`, iso(unDia)], ['el viernes', corto(viernes), iso(viernes)],
        ['el lunes', corto(lunes), iso(lunes)]];
}

const hoyISO = () => iso(new Date());

/** Lo que dice cada acción que espera a telar mientras va (las demás no esperan: optimista.ts). */
const HACIENDO: Record<string, string> = { unir: 'uniéndola…', paso: 'creando el primer paso…' };

/** Las acciones que cambian la fila al instante, sin esperar a telar (optimista.ts). */
const AL_INSTANTE = (casilla: string): boolean =>
    ['hecha', 'confirmar', 'reabrir', 'descartar', 'hoy', 'fecha', 'posponer', 'asignar', 'rapida', 'larga'].includes(casilla) || casilla.startsWith('aplazar:');

export class PantallaListaTareas implements Pantalla {
    readonly pantallas = ['revisar'] as const;
    /** se repinta con cada lectura del día (cada minuto, y cuando avisan que algo cambió): una tarea que cerró otro (un
     *  agente, la persona en otra pestaña) sale sola */
    readonly conReloj = ['revisar'] as const;
    /** las que se unieron a otra en esta pasada: no vuelven aunque el día no se haya releído (hecha, descartada, la fecha,
     *  el responsable y el tamaño, en optimista.ts) */
    private readonly hechas = new Set<string>();
    /** las filas que se fueron hechas y todavía hacen su fiesta (web/fiesta.ts): vuelven a su lugar al repintar */
    private fantasmas: Fantasma[] = [];
    /** la elegida (su valor, [proveedor, id, ref]); '' si ninguna todavía: la primera */
    private elegida = '';
    /** la elegida no la eligió nadie todavía: es la primera de lo leído (`pintar`) */
    private supuesta = false;
    /** lo que se está haciendo con la elegida (una acción va a telar, quizás por el bus): mientras, las acciones no se
     *  aprietan dos veces ni se aprieta otra encima */
    private haciendo = '';
    /** el detalle de la elegida, a la derecha */
    private readonly lado: LadoTarea;
    /** lo que la lista pone en su barra: cuántas (en el globo del título) y cuándo se leyeron (en el de ↻) */
    private barra: EnBarra = {};

    readonly acciones: Record<string, Accion> = {
        'revisar': () => this.abrir(),
        // «foco» se juntó con la lista (14-dic-2026): su dirección (un atajo, un enlace viejo) lleva aquí y lo dice
        'foco': () => { ui.estado('telar: «foco» y «lista» son ahora una sola lista, «tareas», ordenada por importancia', 6000); return this.abrir(); },
        'tareas-elegir': v => this.elegir(v),
        'tareas-soltar': v => {
            // arrastrada: «<casilla>|<fila>»; con un clic, la casilla y la elegida
            const [casilla, fila] = (v ?? '').split('|');
            const cual = fila || this.elegida;
            if (!casilla || !cual) { ui.estado('elige una tarea, o arrástrala a una acción', 3000); return; }
            if (this.haciendo) return;
            return this.decidir(casilla, cual);
        },
    };

    constructor(private readonly t: Tablero) {
        this.lado = new LadoTarea(t, { elegida: () => this.laElegida(), elegir: v => this.elegir(v),
            cerrar: async (casilla, v, razon) => { if (!this.haciendo) await this.decidir(casilla, v, razon); } });
        Object.assign(this.acciones, this.lado.acciones);
        // lo que se hizo al instante: cuando la tanda se calma, el día se relee con la red; si algo falló, la fila vuelve
        // (se repinta) y se dice qué no se hizo
        usarPendiente({ releer: () => { void this.t.actualizar(); }, avisar: x => { void ui.falla(x); } });
        alCambiarPendiente(() => this.pintar());
        // el proyecto de cada fila: si cambió (la lista común de la página), se ve
        proyectosLista.usar({ seVe: () => this.t.pantalla === 'revisar' && !!this.t.panel?.visible, alCambiar: n => { if (n.rutas.size) this.pintar(); } });
        // el ✓ y el ícono de posponer de una fila, con la lista a la vista: al instante, como h y p
        enLaLista.hacer = (casilla, valor) => {
            const d = this.t.pantalla === 'revisar' && !this.haciendo ? this.t.dia() : undefined;
            return d && this.todas(d).some(x => valorDe(x) === valor) ? this.decidir(casilla, valor) : undefined;
        };
    }

    private async abrir(): Promise<void> {
        this.t.montar();
        this.t.ir('revisar');
        if (this.t.dia()) this.pintar();
        await this.t.diaLeido();
        this.pintar();
        // los nombres de los proyectos (para su dato): si no estaban o quedaron atrás, se piden, y al llegar se repinta
        await this.t.proyectos.asegurar();
    }

    private idDe(p: Pendiente): string { return p.fila.id || p.ref; }
    private tamanoDe(p: Pendiente): string { return p.fila.tamano ?? ''; }

    /** Todas las pendientes, en el orden de fábrica, y al final las próximas (que se ven solo con su interruptor: vista.ts),
     *  sin las que salieron en esta pasada. */
    private lista(d: Dia): Pendiente[] {
        const decididas = this.t.tareas.decididas;
        return [...ordenDeFabrica(pendientes(d)), ...proximas(d)].filter(p => !decididas.has(this.idDe(p)) && !this.hechas.has(this.idDe(p)));
    }

    /** Las de la lista y, al final, los cierres por confirmar (que se ven solo en la revisión: vista.ts). */
    private conCierres(d: Dia): Pendiente[] { return [...this.lista(d), ...cierres(d)]; }
    /** Cualquiera de las que se muestran, para encontrar una. */
    private todas(d: Dia): Pendiente[] { return [...todasDe(d), ...cierres(d)]; }

    pintar(): void {
        if (this.t.pantalla !== 'revisar') return;
        const d = this.t.dia();
        if (!d) { this.t.pintar(['<div class="vacio">leyendo…</div>']); return; }
        this.t.teclas.clear();
        for (const [tecla, casilla] of Object.entries(TECLAS)) this.t.teclas.set(tecla, () => this.porTecla(casilla));
        const lista = this.conCierres(d);
        // siempre hay una elegida, si hay alguna: la que se eligió o, si ya no está, la primera, supuesta: la vista, que sabe el
        // orden y qué se ve, la cambia por la primera de ellas (vista.ts, `aplicarTareas`)
        if (!lista.some(p => valorDe(p) === this.elegida)) { this.elegida = lista[0] ? valorDe(lista[0]) : ''; this.supuesta = true; }
        this.t.pintar(this.html(lista), this.barra);
        // las personas de cada proveedor, leídas por detrás: «a» abre la lista sin esperar (tareas.ts, `opcionesDueno`)
        const deProveedor = new Map<string, string>();
        for (const p of lista) if (p.fila.ficha && p.fila.proveedor && !deProveedor.has(p.fila.proveedor)) deProveedor.set(p.fila.proveedor, this.idDe(p));
        for (const [proveedor, id] of deProveedor) precargarDuenos(id, proveedor);
        // las que hacen su fiesta, en su lugar (la lista se repintó entera)
        if (this.fantasmas.length) this.fantasmas = reponer(typeof document === 'undefined' ? null : document.getElementById('tareas-t'), this.fantasmas);
    }

    /** Una tecla de la elegida (h, p, a): la acción de su casilla, si la tiene. */
    private porTecla(casilla: string): Promise<void> | void {
        if (this.haciendo || this.t.pantalla !== 'revisar') return;
        const p = this.laElegida();
        // la que no se ve (todas las secciones plegadas, una búsqueda sin resultados) no es la elegida de nadie
        if (!p || this.filaDom(this.elegida)?.hidden) { ui.estado('elige una tarea (↑ ↓)', 3000); return; }
        if (p.fila.cierre && casilla === 'hecha') casilla = 'confirmar';
        if (!this.gruposDe(p).flat().some(c => c.valor === casilla)) { ui.estado(`${this.idDe(p)}: ${NO_TIENE[casilla] ?? 'no se puede desde aquí'}`, 4000); return; }
        return this.decidir(casilla, this.elegida);
    }

    /** La lista entera: arriba el buscador (con el orden) y los filtros; las filas; y abajo, en filas propias, el pie de la
     *  elegida. */
    private html(filas: Pendiente[]): string[] {
        const lista = filas.filter(p => !p.fila.cierre);
        const esRev = (p: Pendiente) => !!p.avance && !!p.fila.ficha;
        // las cuentas son de lo que toca hoy; las próximas dicen la suya en su interruptor
        const deHoy = lista.filter(p => !p.aparece);
        const cuenta = (f: (p: Pendiente) => boolean) => deHoy.filter(f).length;
        // el proyecto de cada una, y lo que se filtra de él: su área y su estado (filtros-tarea.ts), una vez por proyecto
        const proys = new Map(filas.map(p => [p, this.t.proyectos.deFila(p.fila)]));
        const { area, deRuta, de } = this.deSusProyectos();
        const cobertura = this.cobertura();
        // qué mirar, cada opción con su cuenta: lo que decide qué mirar es cuánto hay
        const modos: OpcionFiltro[] = [
            { clave: 'todas', nombre: 'todas', cuenta: deHoy.length, ayuda: 'todas las pendientes, por importancia' },
            { clave: 'revisar', nombre: 'por revisar', cuenta: cuenta(esRev), ayuda: 'por revisar: un agente las dejó listas para decidir' },
            { clave: 'vencidas', nombre: 'vencidas', cuenta: cuenta(p => p.dias !== null && p.dias < 0) },
            { clave: 'deuda', nombre: 'deuda', cuenta: cuenta(p => esDeuda(p.dias)),
                ayuda: `deuda: lo vencido hace más de ${DEUDA_DIAS} días, tareas y casillas. No va arriba con las vencidas: va donde la pone su urgencia` },
            { clave: 'estrella', nombre: 'con estrella', icono: I.estrella, cuenta: cuenta(p => !!p.fila.estrella) },
            { clave: 'encurso', nombre: 'en curso', cuenta: cuenta(p => p.enCurso), ayuda: 'en curso: un hilo la está trabajando' },
            { clave: 'sinfecha', nombre: 'sin fecha', cuenta: cuenta(p => p.dias === null) },
        ];
        // el tamaño: lo que eran las pestañas de foco (gestión y concentración)
        const tamano: GrupoFiltro = { clave: 'tamano', nombre: 'tamaño', activa: '', plegado: true, opciones: [
            { clave: 'rapida', nombre: 'rápida', cuenta: cuenta(p => this.tamanoDe(p) === 'rapida'),
                ayuda: 'rápidas: media hora o menos, para despachar varias en una sesión' },
            { clave: 'larga', nombre: 'larga', cuenta: cuenta(p => this.tamanoDe(p) === 'larga'),
                ayuda: 'largas: horas o días, cada una con su bloque' },
            { clave: 'sin', nombre: 'sin tamaño', cuenta: cuenta(p => !this.tamanoDe(p)), ayuda: 'sin tamaño: dile si es rápida o larga' },
        ] };
        // los filtros (componentes/filtros.ts): qué mirar a la vista, porque se cambia seguido (en el teléfono no cabe, y va
        // plegado también); los demás plegados (lo que rige y un ⌄, el resto en un menú), porque se eligen una vez y se dejan:
        // primero de qué parte del trabajo (el mundo, el área y el estado del proyecto) y después cuáles de ellas.
        // Lo que rige lo pone la vista con lo recordado (vista.ts, `aplicarTareas`)
        const hay = (g: GrupoFiltro | null): GrupoFiltro[] => g ? [g] : [];
        const plegar = (g: GrupoFiltro | null): GrupoFiltro[] => hay(g).map(x => ({ ...x, plegado: true }));
        const grupos: GrupoFiltro[] = [{ clave: 'modo', nombre: 'qué mirar', opciones: modos, activa: 'todas', siempre: 'todas',
            plegado: typeof document !== 'undefined' && document.body.classList.contains('angosto') },
            ...plegar(grupoMundos(lista.map(p => p.fila.mundo ?? ''))),
            ...gruposDeProyecto(deHoy.map(p => de(proys.get(p))), cobertura.filter(esHueco).map(c => deRuta(c.ruta)), proyectosLista.lista() ?? [], area),
            ...plegar(grupoDuenos(lista.map(p => p.fila))),
            tamano, ...plegar(grupoClases(lista.map(p => p.fila.clase_tarea ?? ''))),
            ...hay(grupoProximas(lista.length - deHoy.length))];
        // cuándo se leyeron: el proveedor se consulta solo cada 5 minutos, y ↻ lo fuerza ya
        const leido = leidoProveedores();
        const hace = leido ? Math.round((Date.now() - leido) / 60000) : -1;
        // en la barra, nada de eso a la vista: cuántas, en el globo del título (el buscador las cuenta); cuándo, en el de ↻
        this.barra = { ayuda: `${deHoy.length} tareas`, leido: hace < 0 ? 'sin leer' : hace === 0 ? 'leídas recién' : `leídas hace ${hace} min` };
        const ordenes: OpcionOrden[] = [
            { clave: 'revision', icono: I.consolidar, ayuda: 'revisión, en secciones: las que te esperan, los cierres por confirmar y, por proyecto, lo vencido, sin dueño o sin próxima acción. Aquí rigen el mundo, el área y el estado del proyecto; los demás filtros (responsable, tamaño, clase…) vuelven con otro orden' },
            { clave: 'importancia', icono: I.lista, ayuda: 'importancia: todas en una lista, las vencidas y las de hoy arriba' },
            { clave: 'dias', icono: I.fecha, ayuda: 'fecha límite: lo más vencido arriba, lo sin fecha al final' },
            { clave: 'pri', icono: I.urgencia, ayuda: 'prioridad, la más alta arriba' },
            { clave: 'est', icono: I.estrella, ayuda: 'estrella: las señaladas arriba' },
            { clave: 'proy', icono: I.carpeta, ayuda: 'proyecto, en secciones que se pliegan' },
            { clave: 'cla', icono: I.cadencia, ayuda: 'por clase, en secciones que se pliegan: las mías, las de un agente, las de cadencia, las de otros y los huecos' },
            { clave: 'resp', icono: I.persona, ayuda: 'responsable' },
            { clave: 'ref', icono: I.etiqueta, ayuda: 'código, lo más nuevo arriba' },
            { clave: 'alfa', icono: I.alfabetico, ayuda: 'el texto, alfabético' },
        ];
        const elegida = filas.find(p => valorDe(p) === this.elegida);
        // la lista entera de borde a borde de la pantalla (dia.css, .a-sangre): cada fila trae su aire adentro
        // en dos columnas: la lista con lo suyo y, a la derecha, el detalle de la elegida
        const h = ['<div id="revisar" class="lista-tareas a-sangre"><div class="tareas-dos"><div class="tareas-lista">',
            barraBuscar({ id: 'buscar-t', placeholder: 'tareas', atajo: '/', cuenta: { id: 'tareas-t-cuenta' }, claseBarra: 'herram',
                ayuda: 'buscar en el código, el texto, el proyecto y el responsable · ↑ ↓ eligen · ⏎ abre la elegida · '
                    + 'h hecha · p posponer · a asignar · d responder (sin escribir en un campo) · ⎋ borra; en la lista, cierra el detalle',
                herramientas: orden({ grupo: 'tareas', opciones: ordenes, activa: 'revision' }) }),
            filtros({ grupos })];
        h.push('<div id="tareas-t">');
        if (!filas.length) h.push(`<div class="vacio"><span class="i">${I.hecha}</span> nada pendiente. Respira.</div>`);
        filas.forEach((p, i) => h.push(this.fila(p, i, proys.get(p), de(proys.get(p)))));
        h.push(plantillas(cobertura, deRuta));
        h.push('<div id="tareas-t-vacio" class="vacio" hidden></div></div></div>',
            `<div class="lado-divisor"></div><div id="tarea-lado">${this.lado.html(elegida)}</div></div>`);
        // abajo, en filas propias: las acciones de la elegida y la barra de mensaje, con ella como contexto. Se pegan al pie
        // de la pantalla mientras la lista corre (dia.css)
        h.push(`<div id="tareas-pie">${this.pie(elegida)}</div>`, '</div>');
        return h;
    }

    /** Lo que cada proyecto dice en su sección además de sus tareas (cobertura.ts): su próxima acción, sus hitos, y si es un hueco.
     *  De todas las tareas del día, estén o no a la vista: un filtro no hace un hueco. */
    private cobertura(): Cobertura[] {
        const d = this.t.dia(), proyectos = proyectosLista.lista()?.filter(p => mundo.seVe(p.mundo));
        if (!d || !proyectos?.length) return [];
        return coberturas(proyectos, this.lista(d), d.fecha || hoyISO(), p => this.t.proyectos.deFila(p.fila)?.ruta);
    }

    /** Lo que se filtra de cada proyecto (filtros-tarea.ts), leído una vez: el campo del área, y su área y su estado. */
    private deSusProyectos(): { area: ReturnType<typeof campoArea>; de: (p: cli.JsonProyecto | undefined) => DeProyecto; deRuta: (ruta: string) => DeProyecto } {
        const todo = proyectosLista.datos(), hoy = this.t.dia()?.fecha || hoyISO();
        const area = campoArea(todo?.proyectos ?? [], todo?.campos);
        const por = new Map<string, DeProyecto>();
        const de = (p: cli.JsonProyecto | undefined): DeProyecto => {
            if (!p) return SIN_PROYECTO;
            const x = por.get(p.ruta) ?? deProyecto(p, area, todo?.iniciativas, hoy);
            por.set(p.ruta, x);
            return x;
        };
        const porRuta = new Map((todo?.proyectos ?? []).map(p => [p.ruta, p]));
        return { area, de, deRuta: ruta => de(porRuta.get(ruta)) };
    }

    /** Una fila (componentes/tarjeta.ts), con las piezas de una tarea (fila-tarea.ts, `piezasTarea`): en la cabecera su
     *  prioridad y su estado, el título entero y lo de todos los días con el ⋯; debajo su código, su proyecto (o su
     *  mundo), su tamaño, la estrella y la fecha. Lleva los `data-*` con que la vista la filtra y la ordena (`datosFila`;
     *  `orden`, su lugar en el de fábrica). Un clic la elige; se arrastra a una acción. */
    private fila(p: Pendiente, orden: number, proy: cli.JsonProyecto | undefined, de: DeProyecto): string {
        const valor = valorDe(p);
        const id = this.idDe(p);
        const ficha = !!p.fila.ficha;
        const x = piezasTarea(p);
        const tamano = this.tamanoDe(p);
        // su sección, por proyecto (vista.ts, `SECCIONES`): el de la casa o, si no está entre ellos, la carpeta que dice
        const carpeta = p.fila.proyecto?.replace(/\/+$/, '') ?? '';
        const seccion = proy ? { secproy: proy.ruta, secproynombre: sinCasa(proy) }
            : { secproy: carpeta, secproynombre: carpeta.split('/').pop() ?? '' };
        const datos: Pieza[] = [];
        if (ficha || p.fila.proveedor) datos.push({ texto: p.ref });
        // el proyecto en pocas letras (su cliente, o su nombre; entero en el globo), y un clic lo abre en proyectos. Si su
        // proyecto no está entre los de la casa, el último tramo de su carpeta; sin proyecto, su mundo. En secciones por
        // proyecto no se ve (`de-seccion`, dia.css): lo dice la cabecera
        if (proy) {
            datos.push({ html: `<span class="de-seccion" data-accion="proy-ir" data-valor="${esc(proy.ruta)}">${esc(nombreCorto(proy))}</span>`, tono: 'acento',
                ayuda: `${proy.nombre}\nclic: verlo en proyectos` });
        } else if (p.fila.proyecto) datos.push({ html: `<span class="de-seccion">${esc(seccion.secproynombre)}</span>`, ayuda: p.fila.proyecto });
        else if (p.fila.mundo) datos.push({ texto: p.fila.mundo, ayuda: `mundo: ${p.fila.mundo}` });
        // por qué está en la revisión: se ve solo en ella (`de-revision`, dia.css). La razón de un cierre inferido, siempre
        if (x.porque) datos.push({ html: `<span class="de-revision">${esc(x.porque.texto ?? '')}</span>`, tono: x.porque.tono, ayuda: x.porque.ayuda });
        if (p.fila.cierre) { /* ya no importa cuánto toma */ } else if (tamano) datos.push({ texto: TAMANO[tamano]?.[0] ?? tamano, ayuda: TAMANO[tamano]?.[1] ?? tamano });
        // sin tamaño, una tarea con ficha lo dice (sus acciones traen «es rápida» y «es larga»); una casilla no tiene
        else if (ficha) datos.push({ texto: 'sin tamaño', tono: 'atencion', ayuda: 'sin tamaño: dile si es rápida o larga' });
        const clase = x.clase(true);
        if (clase) datos.push(clase);  // de cadencia: su ícono y su palabra
        if (x.sube) datos.push(x.sube);  // por qué subió sola: «sesión en 3 días»
        if (x.aparece) datos.push(x.aparece);  // una próxima: desde qué día
        if (x.fuera) datos.push(x.fuera);  // fuera de formato: por qué, tenue (fila-tarea.ts)
        return tarjeta({
            inicio: [x.prioridad, x.estado], prefijo: x.prefijo, titulo: x.texto, acciones: x.acciones, menu: x.menu,
            datos, aviso: x.aviso, meta: x.meta,
            activa: this.elegida === valor, arrastrable: true, accion: 'tareas-elegir',
            clases: ['tarea', ...(p.enCurso ? ['encurso'] : [])],
            datosHtml: { ...datosFila(p, { proyecto: proy ? { nombre: proy.nombre, corto: nombreCorto(proy), ruta: proy.ruta } : null, rev: x.rev, orden, tamano, de }),
                ...seccion, arrastra: valor, ...this.supuesta && this.elegida === valor ? { supuesta: '1' } : {} },
            ayuda: `${id} · ${x.texto}\nclic: su detalle, a la derecha, y abajo sus acciones · ⏎: ${ficha ? 'su ficha' : 'a su hilo'}`,
        });
    }

    /** El pie de la elegida (pie-elegido.ts): sus acciones (mientras una va a telar, lo dice) y la barra de mensaje, con
     *  ella como contexto. Sin elegida, nada. */
    private pie(p: Pendiente | undefined): string {
        if (!p) return '';
        const id = this.idDe(p);
        return pieElegido({ grupos: this.gruposDe(p), accion: 'tareas-soltar', ocupadas: !!this.haciendo,
            haciendo: this.haciendo ? `${circulo({ mov: 'gira' })} ${esc(this.haciendo)}` : '' },
        barraMensaje({ direccion: p.fila.direccion ?? '', fila: p.fila, sobre: id,
            alEnviar: () => this.t.tareas.olvidarFicha(p.fila.proveedor ?? '', id) }));
    }

    private laElegida(): Pendiente | undefined {
        const d = this.t.dia();
        return d ? this.conCierres(d).find(x => valorDe(x) === this.elegida) : undefined;
    }

    /** Solo el pie (al elegir otra): la lista no se repinta, corre y puede ser larga. */
    private pintarPie(): void { this.t.parcial('tareas-pie', this.pie(this.laElegida())); }

    /** Elegir una fila: la marca y su pie, sin repintar la lista. */
    private elegir(v: string | undefined): void {
        if (!v || this.haciendo || this.t.pantalla !== 'revisar') return;
        this.supuesta = false;
        if (v === this.elegida) return;
        this.elegida = v;
        const filas = typeof document === 'undefined' ? null : document.getElementById('tareas-t');
        if (!filas) { this.pintar(); return; }
        for (const f of filas.querySelectorAll<HTMLElement>('.tarea')) f.classList.toggle('activa', f.dataset.valor === v);
        this.pintarPie();
        this.lado.mostrar(this.laElegida());
    }

    /** La que sigue a `valor` en lo que se ve (el orden y los filtros los pone la vista): la de abajo, o si era la última,
     *  la de arriba. '' si no se sabe: entonces, la primera. */
    private siguiente(valor: string): string {
        if (typeof document === 'undefined') return '';
        const filas = [...document.querySelectorAll<HTMLElement>('#tareas-t .tarea')].filter(f => !f.hidden);
        const i = filas.findIndex(f => f.dataset.valor === valor);
        return i < 0 ? '' : (filas[i + 1] ?? filas[i - 1])?.dataset.valor ?? '';
    }

    /** Las acciones de una tarea, en sus grupos: las mismas siempre, más lo que pide su situación. Junto a «posponer», los
     *  aplazamientos (y «ya», si es una próxima); junto a «cuándo vence», «hoy» si venció; junto al tamaño, el que no tiene (los dos, si no tiene ninguno); junto a la
     *  instrucción, trabajarla y, si es larga, bloquear tiempo; y si es larga, sacar el primer paso. Una casilla de un
     *  documento (sin ficha): su ficha es su hilo, y se marca hecha en su documento. */
    private gruposDe(p: Pendiente): Casilla[][] {
        if (p.fila.cierre) return [[VER], [CONFIRMAR], [REABRIR]];
        const instruccion = (larga: boolean): Casilla => ({ valor: 'instruccion', nombre: 'instrucción', icono: I.instruccion, color: C.agente,
            ayuda: 'mandársela a su hilo, a uno nuevo, a otro o a un agente, con una skill o lo que le pidas',
            rapidas: larga ? [TRABAJAR, BLOQUEAR] : [TRABAJAR] });
        if (!p.fila.ficha) {
            const ver: Casilla = { ...VER, nombre: 'llevarla a su hilo', ayuda: 'no tiene ficha: a su hilo, el de su proyecto, para trabajarla ahí' };
            return [[ver], ...(p.fila.proveedor ? [] : [[HECHA]]), [instruccion(false)]];
        }
        const tamano = this.tamanoDe(p);
        const larga = tamano === 'larga';
        // la de un proveedor de afuera no dice desde cuándo se muestra: posponerla es moverle la fecha, y no hay otra
        const deTelar = !!p.fila.direccion;
        const posponer: Casilla = { valor: 'posponer', nombre: 'posponer', icono: I.aplazar, color: C.cambiar, tecla: 'p',
            ayuda: deTelar ? 'que no se muestre hasta otro día (los de siempre, al lado); cuándo vence no cambia' : 'moverle la fecha (las de siempre, al lado)',
            rapidas: [
                ...(p.aparece ? [{ valor: `aplazar:${hoyISO()}`, texto: 'ya', nombre: 'mostrarla ya', ayuda: 'vuelve a la lista hoy' }] : []),
                ...aplazamientos(deTelar ? p.aparece ?? '' : p.cuando).map(([nombre, texto, f]) => ({ valor: `aplazar:${f}`, texto, nombre, ayuda: f })),
            ] };
        const fecha: Casilla = { valor: 'fecha', nombre: 'cuándo vence', icono: I.fecha, color: C.cambiar, ayuda: 'cambiarle el plazo: hoy, mañana, el lunes…',
            rapidas: p.dias !== null && p.dias < 0 ? [{ valor: 'hoy', texto: 'hoy', nombre: 'va hoy', ayuda: 'la haces hoy: su plazo pasa a hoy' }] : [] };
        const tamanos: Casilla = { valor: 'tamano', nombre: 'tamaño', icono: I.tamano, color: C.cambiar, padre: true,
            ayuda: 'cuánto toma: rápida, media hora o menos; larga, horas o días',
            rapidas: !tamano ? [RAPIDA, LARGA] : larga ? [RAPIDA] : [LARGA] };
        return [[VER], ...(p.fila.decision ? [[RESPONDER]] : []), [HECHA], [posponer, fecha, tamanos], [instruccion(larga), ASIGNAR], [...(larga ? [PASO] : []), UNIR], [DESCARTAR]];
    }

    /** Lo que hace cada acción con una tarea. Si se hizo, la fila se va o se actualiza, y queda elegida la siguiente. `razon`: cómo
     *  se sabe que está hecha, si se escribió. */
    private async decidir(casilla: string, valor: string, razon = ''): Promise<void> {
        const [proveedor, id, ref] = JSON.parse(valor) as string[];
        const d = this.t.dia();
        const p = d ? this.todas(d).find(x => valorDe(x) === valor) : undefined;
        const fila = p?.fila;
        // la que queda elegida después: la que sigue en lo que se ve, mirada antes de que esta cambie de lugar o se vaya
        const sig = this.siguiente(valor);
        const seguir = () => { this.elegida = sig; };
        // ver: su ficha, la de «tareas» («‹ tareas» vuelve aquí, con la misma elegida); sin ficha, a su hilo
        if (casilla === 'ver') {
            if (fila && !fila.ficha) { await llevarTarea(ref, false, proveedor); return; }
            await this.t.tareas.abrirTarea(valor);
            return;
        }
        // la decisión que espera, en la ventana de Contestar: la misma de su detalle
        if (casilla === 'responder') {
            if (valor !== this.elegida) this.elegir(valor);
            await this.lado.responder();
            return;
        }
        // instrucción: la ventana para elegir a quién, la skill (de entrada /tarea) y lo que se le pide. Mandada, la
        // tarea sigue en la lista y se elige la siguiente
        if (casilla === 'instruccion') {
            const { abrir } = await import('../../web/instruccion');
            const r = await abrir({ direccion: fila?.direccion ?? '', fila: fila ?? { ref, id, proveedor, texto: id },
                titulo: `${id} · ${fila?.texto ?? ''}`, skill: fila?.ficha ? 'tarea' : undefined });
            if (!r) return;
            // su historia cambió (la instrucción queda en ella): la ficha guardada en «tareas» ya no vale
            this.t.tareas.olvidarFicha(proveedor, id);
            seguir(); this.pintar();
            return;
        }
        // trabajarla: a su hilo, como «trabajar en un hilo» de su ficha, y se va a él. La lista queda como estaba
        if (casilla === 'trabajar') { await llevarTarea(ref, false, proveedor, fila); return; }
        // bloquear tiempo: una instrucción hecha, sin la ventana: a su hilo (`POST /actuar`), con /tarea y lo que se pide
        // escrito aquí. Queda en su historia como cualquier instrucción
        if (casilla === 'bloque') {
            seguir(); this.pintar();
            const r = await ui.progreso({ titulo: `telar: instrucción a su hilo · bloquear tiempo para ${id}…`, discreto: true },
                () => cli.actuar({ direccion: fila?.direccion ?? '', skill: 'tarea', nota: PIDE_BLOQUE, ...(fila ? { fila } : { fila: { ref, id, proveedor } }) }));
            if (!r.datos) { void ui.falla(`telar: ${r.error ?? `no pude mandarle la instrucción a su hilo (${id})`}`); return; }
            ui.estado(`${id} · bloquear tiempo: instrucción a «${r.datos.destino}»${r.datos.maquina ? ` en ${r.datos.maquina}` : ''}: ${r.datos.como}`, 8000);
            this.t.tareas.olvidarFicha(proveedor, id);
            void modelo.sondear();
            return;
        }
        // lo que cambia la fila al instante (hecha, descartar, posponerla, cuándo vence, el responsable, el tamaño): sin esperar a telar
        if (AL_INSTANTE(casilla)) {
            if (p) await this.alInstante(casilla, valor, p, sig, razon);
            return;
        }
        this.haciendo = HACIENDO[casilla] ?? 'un momento…';
        this.pintarPie();
        let hecho = false;
        try {
            hecho = await this.hacer(casilla, valor, p);
        } finally {
            this.haciendo = '';
            if (hecho) seguir();
            this.pintar();
        }
    }

    /** Una acción que cambia la fila en el acto (optimista.ts): lo que haya que elegir se elige primero (la fecha, el
     *  responsable: las ventanas de siempre); después la fila cambia o se va, queda elegida la siguiente y el pedido sale
     *  por detrás, en la cola de la tarea. Si telar dice que no, la fila vuelve y un aviso dice qué no se hizo. Hecha,
     *  además, es una fiesta (web/fiesta.ts). */
    private async alInstante(casilla: string, valor: string, p: Pendiente, sig: string, razon = ''): Promise<void> {
        const [proveedor, id, ref] = JSON.parse(valor) as string[];
        const cual = this.idDe(p);
        const nombre = `${cual} · ${limpiarMd(p.texto)}`;
        let cambio: Cambio;
        let pedido: Pedido;
        let dice: string;
        if (casilla === 'hecha' || casilla === 'descartar') {
            const vineta = !p.fila.ficha && !proveedor;
            cambio = { hecho: true };
            pedido = casilla === 'descartar'
                ? { que: 'descartarla', hacer: () => hacerPorRol(id, proveedor, 'descartar'), alConfirmar: () => salio(proveedor, id) }
                : vineta
                    // una casilla de un documento: [ ] → [x] en su archivo
                    ? { que: 'marcarla hecha', alConfirmar: () => salio('', ref),
                        hacer: async () => { const r = await cli.completarCasilla(ref, p.texto); return r.datos ? undefined : (r.error ?? 'no pude marcarla'); } }
                    : { que: 'marcarla hecha', hacer: () => hacerPorRol(id, proveedor, 'hecha', razon), alConfirmar: () => salio(proveedor, id) };
            dice = casilla === 'descartar' ? `${cual} descartada` : `${I.hecha} ${vineta ? limpiarMd(p.texto).slice(0, 60) : `${cual} hecha`}`;
        } else if (casilla === 'confirmar' || casilla === 'reabrir') {
            const { direccion } = p.fila, si = casilla === 'confirmar';
            cambio = si ? { cierre: undefined, hecho: true } : { cierre: undefined, hecho: false };
            pedido = { que: si ? 'confirmar el cierre' : 'reabrirla',
                hacer: async () => { const r = await cli.accionObjeto(direccion ?? '', casilla, razon ? { nota: razon } : {}); return r.datos ? undefined : (r.error ?? 'no contestó'); } };
            dice = si ? `${cual}: cierre confirmado` : `${cual} reabierta`;
        } else if (casilla === 'rapida' || casilla === 'larga') {
            cambio = { tamano: casilla };
            pedido = { que: `darle tamaño ${TAMANO[casilla][0]}`, hacer: () => hacerPorRol(id, proveedor, 'tamano', casilla) };
            dice = `${cual}: ${TAMANO[casilla][0]}`;
        } else if (casilla === 'asignar') {
            // las personas de su proveedor: guardadas, la lista abre al tiro; la primera vez, se leen de su ficha
            const r = await ui.progreso({ titulo: `telar: quién puede hacer ${cual}…`, discreto: true }, () => opcionesDueno(id, proveedor));
            if (!r.opciones) { void ui.aviso(`telar: ${r.error ?? `no pude leer los responsables de ${cual}`}`); return; }
            const quien = await elegirDueno(nombre, p.fila.dueno ?? '', r.opciones, yo.persona);
            if (!quien) return;
            const a = quien === 'none' ? 'sin asignar' : quien;
            // con ella puede dejar de ser mía, o volver a serlo (telar.mias): de otro no lo es. A mi nombre depende de si en su
            // repositorio tengo trabajo propio, que lo sabe telar: lo dice la relectura
            cambio = { dueno: quien === 'none' ? '' : quien, ...p.fila.decision || esMiNombre(quien) ? {}
                : { mia: quien === 'none' && !!p.fila.impedimento && !p.fila.espera } };
            pedido = { que: `asignarla: ${a}`, hacer: () => hacerPorRol(id, proveedor, 'dueno', quien) };
            dice = `${cual} → ${a}`;
        } else if (p.fila.direccion && (casilla === 'posponer' || casilla.startsWith('aplazar:'))) {
            // posponerla: el día de su rápida (un día más, el viernes, el lunes) o el que se elija. Cuándo vence no se toca,
            // salvo que ese día sea después: entonces se pregunta
            const x: Pospuesta | undefined = await elegirPosponer(nombre, p.cuando, { conHoy: !!p.aparece, ...(casilla === 'posponer' ? {} : { fecha: casilla.slice(8) }) });
            if (!x) return;
            const { direccion } = p.fila;
            cambio = { aparece: x.fecha > hoyISO() ? x.fecha : '', ...(x.vence ? { cuando: x.vence } : {}) };
            pedido = { que: `posponerla al ${x.fecha}`, hacer: () => hacerPosponer(direccion, x) };
            dice = `${cual}: ${dicePospuesta(x)}`;
        } else {
            // cuándo vence: hoy, o la que se elija en la ventana de siempre. Si es antes del día en que iba a mostrarse, se
            // muestra ya (como telar: tipos/tarea.py, `reagendar`)
            const elegida = casilla.startsWith('aplazar:') ? casilla.slice(8) : casilla === 'hoy' ? hoyISO()
                : await elegirFecha(nombre, { conHoy: true });
            if (!elegida) return;
            const fecha = fechaQueQueda(elegida, p.cuando);
            cambio = { cuando: fecha, ...(p.aparece && fecha < p.aparece ? { aparece: '' } : {}) };
            pedido = { que: p.fila.direccion ? `que venza el ${fecha}` : `posponerla al ${fecha}`, hacer: () => hacerPorRol(id, proveedor, 'fecha', elegida) };
            dice = `${cual} vence el ${fecha}`;
        }
        // la fiesta se arma con la fila como se ve ahora, antes de que la lista se repinte sin ella
        if (casilla === 'hecha') {
            const f = this.filaDom(valor);
            // las que todavía se cierran, de una vez: cinco seguidas no amontonan filas que se van
            for (const x of this.fantasmas) apurar(x);
            const fantasma = celebrar(f);
            if (fantasma) this.fantasmas.push(fantasma);
        }
        // la siguiente queda elegida si esta lo era (un ✓ en otra fila no mueve la elegida)
        if (this.elegida === valor) this.elegida = sig;
        void encolar(p.fila.proveedor ?? '', cual, cambio, pedido);
        this.lado.olvidar(p);
        // su ficha guardada ya no vale (cambió su día, su plazo, su responsable, su estado)
        this.t.tareas.olvidarFicha(proveedor, id);
        this.pintar();
        ui.estado(dice, 4000);
    }

    /** La fila de una tarea en la lista que se ve, por su valor. */
    private filaDom(valor: string): HTMLElement | undefined {
        if (typeof document === 'undefined') return undefined;
        return [...document.querySelectorAll<HTMLElement>('#tareas-t .tarea')].find(f => f.dataset.valor === valor);
    }

    /** Lo que espera a telar (unir, el primer paso): true si se hizo (la fila se fue o cambió). */
    private async hacer(casilla: string, valor: string, p: Pendiente | undefined): Promise<boolean> {
        const [proveedor, id] = JSON.parse(valor) as string[];
        if (casilla === 'paso') {
            const paso = await ui.campo({ titulo: `El primer paso · ${id}`, ayuda: 'algo que la empiece y tome media hora o menos («pedir los datos», «escribir el índice»)' });
            if (!paso?.trim()) return false;
            const r = await crearTarea({ titulo: paso.trim(), tamano: 'rapida', vence: hoyISO(), salio_de: `el primer paso de ${id}`,
                ...(p?.fila.proyecto ? { proyecto: p.fila.proyecto } : {}), ...(p?.fila.mundo ? { mundo: p.fila.mundo } : {}) });
            if (!r) return false;  // se canceló al preguntarle lo que exige su repositorio
            if (!r.datos) { void ui.aviso(`telar: ${r.error ?? 'no pude crear el paso'}`); return false; }
            ui.estado(`${r.datos.id}: el primer paso de ${id}, para hoy`, 5000);
            // la larga se queda: esperando su bloque, ya empezada; el paso nuevo llega con la relectura
            void this.t.actualizar().then(() => this.pintar());
            return true;
        }
        if (casilla === 'unir') {
            // con cuál: las demás tareas con ficha
            const d = this.t.dia();
            const otras = d ? todasDe(d).filter(x => x.fila.ficha && this.idDe(x) !== id) : [];
            const con = await ui.elegir(otras.map(x => ({ label: `${this.idDe(x)} ${x.texto}`, valor: this.idDe(x) })),
                { titulo: `${id} es la misma que…`, placeholder: 'la que queda' });
            if (!con) return false;
            const r = await cli.accionObjeto(`tarea:${id}`, 'unir', { con: con.valor });
            if (!r.datos) { void ui.aviso(`telar: ${r.error ?? `no pude unir ${id}`}`); return false; }
            ui.estado(`${id} se unió a ${con.valor}`, 5000);
            salio(proveedor, id);
            this.hechas.add(id);
            void this.t.actualizar().then(() => this.pintar());
            return true;
        }
        return false;
    }
}
