// «tareas»: la lista entera de lo pendiente, de borde a borde: **una tabla** (tabla-tareas.ts), una fila por tarea y una columna por
// cada cosa que se sabe de ella (28-dic-2026; reemplaza a la fila de tarjeta y a los íconos de orden). De arriba abajo, en la altura
// de la pantalla:
//
//   ┌ el buscador, con el menú de agrupar a la derecha (buscador.ts, orden.ts) ┬ el detalle de la elegida ┐
//   │ los filtros: qué mirar, el responsable y «filtrar» (filtros.ts)          │ (lado-tarea.ts), si se   │
//   │ la tabla: el encabezado, que ordena, y las filas (corren)                │ abrió: con su scroll     │
//   ├ las acciones de la elegida ──────────────────────── (pie-elegido.ts: componentes/casillas.ts) ────┤
//   ╞ la barra de mensaje de la página, que habla de la elegida ─────────── (web/barra-unica.ts) ───────╡
//   └───────────────────────────────────────────────────────────────────────────────────────────────────┘
//
// **Todas las pendientes**, sin tope: las de la persona y las demás, las tareas con ficha y las casillas de los documentos. La
// pestaña de un proveedor (un feed) no: va en la suya. **Abre en «lo mío»** (27-dic-2026): lo que espera a la persona, porque algo le
// impide hacerlo a un agente o porque la decisión es suya (telar.mias), en una sola lista por importancia. Lo demás (de agentes, de
// terceros, del equipo, sin dueño, y las casillas) queda a un clic, en «todas», con su cuenta; si no hay ninguna mía, la lista vacía
// lo dice y las muestra (dia.ts, `vaciaDeMias`). Lo elegido se recuerda.
//
// **Ordenar y agrupar son dos cosas.** Un clic en el nombre de una columna ordena por ella, y otro vuelve a la importancia; el menú
// de la barra dice en qué secciones se parte: por unidad, responsable, clase o revisión. Adentro de cada una rige la columna.
//
// **Cambiar una celda** (celdas-tarea.ts; web/campos.ts, el mecanismo de las tablas de proyectos): el nombre, la prioridad, la
// unidad, el responsable, el tamaño, cuándo vence y desde cuándo se hace. La fila cambia al tiro y el pie ofrece deshacer. Si a la regla
// le falta un dato, lo pide; si no se puede, dice por qué.
//
// **La revisión** (24-dic-2026; vista.ts, `seccionRevision`) es un agrupamiento. Arriba, abiertas: «me esperan» (las de la persona,
// con lo que se lo impide a un agente o «espera tu decisión») y «cierres por confirmar» (las que se cerraron por deducción; el día
// las trae aparte, dia.ts, `cierres`). Debajo, plegadas y por proyecto, las vencidas y las que no dicen quién las hace; al final, los
// huecos. Lo demás no sale, salvo que se busque. Rigen el mundo, el tipo, el área y el estado de la unidad, que dicen de qué parte del
// trabajo se mira, y no los otros filtros. Una vencida a la que se le corre el plazo sigue en su sección, y lo dice (`movidas`).
//
// **Primero, las urgentes de la persona** (27-dic-2026; dia.ts, `esUrgenteMia`): las suyas de prioridad 0 o 1 y las que esperan una
// decisión suya, venzan cuando venzan. En la revisión encabezan «me esperan»; en importancia, la lista. «mis urgentes» es además un
// filtro, en todos los órdenes, que rige solo: ni la fecha ni los otros filtros guardados esconden una.
//
// **El orden por importancia** (`ordenDeFabrica`) sigue con el de foco: las vencidas (la más vencida primero), las de hoy, y después
// la urgencia de siempre (dia.ts, `pendientes`: lo que dejó un agente para decidir arriba; la prioridad manda y la fecha
// desempata). La deuda (vencida hace más de 30 días) no va con las vencidas: va donde la pone la urgencia. El de una
// columna lo aplica la vista (vista.ts, `aplicarTareas`), sin repintar, con los `data-*` de cada fila (fila-tarea.ts, `datosFila`).
//
// **Por proyecto, en secciones** (24-dic-2026; vista.ts, `SECCIONES`): una por proyecto, con cuántas tiene y cuántas
// vencidas, que un clic pliega; adentro, el orden de fábrica; las sin proyecto, al final. El ◎ de su cabecera deja abierta
// solo esa, y otro clic las abre todas. Se recuerda en el navegador (componentes/seccion.ts, `Plegado`). Buscando se abren
// las que tienen algo que calza y, al borrar, vuelven a como estaban. La elegida nunca queda adentro de una plegada: pasa a
// la primera que se ve más abajo o, si no hay, a la última de más arriba; con una sola abierta, a la primera de ella.
//
// **El área y el estado de su proyecto** (24-dic-2026; filtros-tarea.ts), dos filtros de varias: dentro de uno rige cualquiera
// de las elegidas, y se cruzan con los demás. Rigen en todos los órdenes, también en la revisión, y sobre los huecos. Una tarea
// sin proyecto está en «sin área» y en «sin proyecto». Si hay productos, un tercero: **el producto** que su proyecto es o usa
// (web/productos-datos.ts), que rige igual; se lee aparte, y el grupo sale cuando llega.
//
//
// **Los filtros que rigen se dicen** (27-dic-2026; componentes/filtros.ts, `filtrosPuestos`): bajo la fila de los filtros, cada uno en una
// pastilla con su ✕, cuántas tuyas esconden y «quitar filtros». Los que quedaron de otra visita lo dicen al abrir, hasta que se toque uno.
//
// **Cada fila** (tabla-tareas.ts) lleva a la izquierda sus círculos (la prioridad, que se cambia con un clic, y el estado), su código y
// su nombre en hasta dos líneas; después, sus columnas; y fijos a la derecha la estrella, posponer, hecha y el ⋯ con lo demás. En el
// teléfono, lo mismo en dos renglones.
//
// **La elegida** (un clic, o ↑ ↓; de entrada la primera que se ve) tiene abajo sus acciones, las que le corresponden:
// ver su ficha (⏎), hecha, posponerla con los plazos de siempre, cuándo vence con hoy si venció, rápida o larga, la instrucción
// con «trabajarla» y, si es larga, «bloquear tiempo» y «sacar el primer paso», asignarla, unirla y descartarla. También se
// puede arrastrar la fila a una acción. Al actuar, la fila se va (hecha, descartada, unida) o se actualiza en su lugar
// (cuándo vence, el tamaño, el responsable; pospuesta sigue en su lugar, con su día), y queda elegida la siguiente. La barra de mensaje
// de la página habla de la elegida, si la eligió la persona (`abierto`): lo que se escribe le llega a su hilo con la tarea como contexto.
//
// **Su detalle, a la derecha** (24-dic-2026; lado-tarea.ts): los campos de su archivo, su cuerpo, su historia y sus
// acciones, sin salir de la lista. Parte cerrado, para que la tabla use todo el ancho: lo abre
// el nombre de una fila (un clic en lo vacío solo la elige), sigue a la elegida y se cierra con ✕ o ⎋. Abierto, la tabla no se angosta:
// conserva el ancho de sus columnas y corre de lado (tabla-tareas.css). En el teléfono, un toque en la fila lo muestra solo, con «‹»
// para volver.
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
// **Las pospuestas** (24-dic-2026): una tarea puede decir desde qué día toca (`desde`). Sigue en la lista, en su lugar y en sus cuentas,
// y su columna «desde» dice el día (ordenar por ella las junta). **Reemplaza al interruptor «próximas»** (27-dic-2026),
// que las sacaba hasta entonces: una tarea abierta no desaparece de la lista por una razón que no se vea en su fila
// (docs/principios.md). Posponer es eso: antes corría cuándo vence, y el plazo de verdad se perdía. Si se pospone
// más allá de cuándo vence, se pregunta qué pasa con el plazo (tareas.ts, `elegirPosponer`).
//
// **Si esta copia miente** (27-dic-2026; copia-vieja.ts): la lista es lo que dicen los archivos de esta máquina. Si un repositorio
// con tareas quedó muy atrás del suyo de arriba, lo dice sobre las filas, con el botón que lo trae.
//
// **De qué nacen** (24-dic-2026): las de cadencia (preparar una sesión, un hito) llevan su ícono y su palabra entre los datos,
// tenues, y se separan con el filtro «clase». No es urgencia: eso lo siguen diciendo la prioridad y la fecha.
//
// Gestión y concentración, que eran las pestañas de foco, son el filtro «tamaño»: rápida (lo que se despacha entre otras
// cosas), larga (lo que pide un bloque propio) y sin tamaño. «esta semana», el filtro con que abría la lista, se fue: con
// el orden de foco, lo de esta semana ya va arriba.

import * as cli from '../../cli';
import { barraBuscar } from '../../componentes/buscador';
import { type Casilla, type Rapida } from '../../componentes/casillas';
import { circulo } from '../../componentes/circulo';
import { filtros, type GrupoFiltro, type OpcionFiltro } from '../../componentes/filtros';
import { orden, type OpcionOrden } from '../../componentes/orden';
import { tabla as marcoTabla } from '../../componentes/tabla';
import { esc, limpiarMd } from '../../estilo';
import { modelo } from '../../modelo';
import { C, I } from '../../web/iconos';
import type { Abierto } from '../../web/barra-unica';
import * as campos from '../../web/campos';
import * as ui from '../../web/ui';
import { crearTarea } from '../../web/tarea-nueva';
import * as mundo from '../../web/mundo';
import * as reposAlDia from '../../web/repos-al-dia';
import * as proyectosLista from '../../web/proyectos-lista';
import { type Dia, cierres, conDueno, deAlgunDia, deSuUnidad, delOtroMundo, esMia, esMiNombre, grupoClases, grupoMundos, grupoResponsables, grupoVer, leidoProveedores, ordenDeFabrica, salio, todasDe, yo, type Pendiente } from './dia';
import { datosFila, fechasDeSiempre, iso, piezasTarea, valorDe } from './fila-tarea';
import { type DeProyecto, SIN_PROYECTO, campoArea, deProyecto, gruposDeProyecto } from './filtros-tarea';
import * as productosDatos from '../../web/productos-datos';
import { CamposDeTareas, editarFila, usarCampos } from './campos-tareas';
import { LadoTarea } from './lado-tarea';
import { type Accion, type EnBarra, type Pantalla, type Tablero, abrirEnlace } from './pantalla';
import { pieElegido } from './pie-elegido';
import { encolar, enLaLista, alCambiar as alCambiarPendiente, usar as usarPendiente, type Cambio, type DeMas, type Pedido } from './optimista';
import { type Pospuesta, deshacerPosponer, dicePospuesta, elegirDueno, elegirFecha, elegirPosponer, fechaQueQueda, hacerPorRol, hacerPosponer, llevarTarea, opcionesDueno, rolesLeidos } from './tareas';
import { apurar, celebrar, reponer, type Fantasma } from '../../web/fiesta';
import { alCambiarCopia, avisoCopiaVieja } from './copia-vieja';
import { type Cobertura, coberturas, esHueco, plantillas } from './cobertura';
import * as tabla from './tabla-tareas';
import { usar as usarContenido } from './por-partes';
import { nombreCorto, sinCasa } from './unidad';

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
    ['hecha', 'confirmar', 'reabrir', 'descartar', 'estrella', 'hoy', 'fecha', 'posponer', 'asignar', 'rapida', 'larga'].includes(casilla) || casilla.startsWith('aplazar:');

/** Un renglón de las que la lista no muestra, con cuántas son y el clic que las trae (vista.ts, `aplicarTareas`, pone la cuenta). */
const aparte = (id: string, antes: string, que: string, ayuda: string): string =>
    `<button type="button" id="${id}" class="tareas-aparte" title="${esc(ayuda)}" hidden>${antes ? `<span>${esc(antes)}</span> · ` : ''}`
    + `<span class="tareas-aparte-n"></span> ${esc(que)} <span class="tareas-aparte-hacer">verlas</span></button>`;

export class PantallaListaTareas implements Pantalla, campos.Superficie {
    readonly pantallas = ['revisar'] as const;
    /** se repinta con cada lectura del día (cada minuto, y cuando avisan que algo cambió): una tarea que cerró otro (un
     *  agente, la persona en otra pestaña) sale sola */
    readonly conReloj = ['revisar'] as const;
    /** las filas que se fueron hechas y todavía hacen su fiesta (web/fiesta.ts): vuelven a su lugar al repintar */
    private fantasmas: Fantasma[] = [];
    /** la elegida (su valor, [proveedor, id, ref]); '' si ninguna todavía: la primera */
    private elegida = '';
    /** la elegida no la eligió nadie todavía: es la primera de lo leído (`pintar`) */
    private supuesta = false;
    /** la eligió la persona (un clic, una flecha) y no la vista: de ella habla la barra de mensaje (`abierto`) */
    private aMano = false;
    /** lo que se está haciendo con la elegida (una acción va a telar, quizás por el bus): mientras, las acciones no se
     *  aprietan dos veces ni se aprieta otra encima */
    private haciendo = '';
    /** sus filas y lo que hace cambiar una celda (campos-tareas.ts) */
    private readonly celdas = new CamposDeTareas({ usar: () => this.usarCampos(), repintar: () => this.pintar(), alCambiar: (p, c) => this.anotarMovida(p, c),
        olvidar: p => { this.lado.olvidar(p); this.t.tareas.olvidarFicha(p.fila.proveedor ?? '', this.idDe(p)); },
        alMudar: (era, es) => { if (this.movidas.delete(era)) this.movidas.add(es); } });
    /** las vencidas a las que se les corrió el plazo en esta visita (`anotarMovida`) */
    private readonly movidas = new Set<string>();
    /** el detalle de la elegida, a la derecha */
    private readonly lado: LadoTarea;
    /** lo que la lista pone en su barra: cuántas (en el globo del título) y cuándo se leyeron (en el de ↻) */
    private barra: EnBarra = {};

    readonly acciones: Record<string, Accion> = {
        'revisar': () => this.abrir(),
        // «foco» se juntó con la lista (14-dic-2026): su dirección (un atajo, un enlace viejo) lleva aquí y lo dice
        'foco': () => { ui.estado('telar: «foco» y «lista» son ahora una sola lista, «tareas», ordenada por importancia', 6000); return this.abrir(); },
        // el aviso de que un repositorio quedó atrás (copia-vieja.ts), aquí y en Táctica
        'copia-traer': v => reposAlDia.traerClave(v ?? ''),
        'copia-sincronizar': () => reposAlDia.sincronizar(),
        'tareas-elegir': (v, m) => this.elegir(v, m?.datos !== 'sola'),
        // el círculo de la prioridad abre su menú, como en la lista de hilos; el lápiz escribe el nombre en su lugar. En
        // cualquier pantalla con tareas en tabla
        'tareas-prioridad': (v, m) => editarFila(v, 'prioridad', m?.donde),
        'tareas-renombrar': v => editarFila(v, 'titulo'),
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
        alCambiarCopia(() => { if (this.t.pantalla === 'revisar' && this.t.panel?.visible) this.pintar(); });
        // el ✓ y el ícono de posponer de una fila, con la lista a la vista: al instante, como h y p
        enLaLista.hacer = (casilla, valor) => {
            const d = this.t.pantalla === 'revisar' && !this.haciendo ? this.t.dia() : undefined;
            return d && this.todas(d).some(x => valorDe(x) === valor) ? this.decidir(casilla, valor) : undefined;
        };
        enLaLista.mas = valor => (this.t.pantalla === 'revisar' && !this.haciendo ? this.deMas(valor) : []);
    }

    private async abrir(): Promise<void> {
        this.t.montar();
        this.t.ir('revisar');
        const ya = this.t.dia();
        if (ya) this.pintar();
        await this.t.diaLeido();
        // si lo leído era lo mismo que ya se tenía, la lista ya está dibujada
        if (!ya || this.t.dia() !== ya) this.pintar();
        // los nombres de los proyectos (para su dato): si no estaban o quedaron atrás, se piden, y al llegar se repinta
        await this.t.proyectos.asegurar();
    }

    private idDe(p: Pendiente): string { return p.fila.id || p.ref; }
    private tamanoDe(p: Pendiente): string { return p.fila.tamano ?? ''; }

    /** Todas las que la lista tiene, en el orden de fábrica: las abiertas (dia.ts, `todasDe`); los cierres por confirmar (los de la persona se
     *  ven en lo mío; los demás, en la revisión); y las que van aparte, contadas, hasta que se pidan: las suyas de otro mundo y las de
     *  «algún día». Una sale solo cuando se cierra, en telar o al instante (optimista.ts). */
    private todas(d: Dia): Pendiente[] {
        return [...ordenDeFabrica([...todasDe(d), ...delOtroMundo(d)]), ...cierres(d), ...ordenDeFabrica(deAlgunDia(d))];
    }

    pintar(): void {
        if (this.t.pantalla !== 'revisar') return;
        const d = this.t.dia();
        if (!d) { this.t.pintar(['<div class="vacio">leyendo…</div>']); return; }
        this.t.teclas.clear();
        for (const [tecla, casilla] of Object.entries(TECLAS)) this.t.teclas.set(tecla, () => this.porTecla(casilla));
        const lista = this.todas(d);
        // siempre hay una elegida, si hay alguna: la que se eligió o, si ya no está, la primera, supuesta: la vista, que sabe el
        // orden y qué se ve, la cambia por la primera de ellas (vista.ts, `aplicarTareas`)
        this.seguir(lista);
        if (!lista.some(p => valorDe(p) === this.elegida)) { this.elegida = lista[0] ? valorDe(lista[0]) : ''; this.supuesta = true; this.aMano = false; }
        this.usarCampos();
        this.t.pintar(this.html(lista, new Set(d.otroMundo)), this.barra);
        this.celdas.precargar();
        // las que hacen su fiesta, en su lugar (la lista se repintó entera)
        if (this.fantasmas.length) this.fantasmas = reponer(typeof document === 'undefined' ? null : document.getElementById('tareas-t'), this.fantasmas);
    }

    /** La elegida que se mudó de carpeta (aquí, o la mudó otro) tiene otro id: se la sigue por el que tenía. */
    private seguir(lista: Pendiente[]): void {
        if (!this.elegida || lista.some(p => valorDe(p) === this.elegida)) return;
        const [proveedor, id] = JSON.parse(this.elegida) as string[];
        const es = lista.find(p => p.fila.proveedor === proveedor && p.fila.antes?.includes(id));
        if (!es) return;
        this.elegida = valorDe(es);
        if (this.aMano) this.t.cambioAbierto?.();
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

    /** La lista entera: arriba el buscador (con el orden) y los filtros, con las de otro mundo contadas; las filas; las de «algún día»,
     *  contadas; y abajo, en filas propias, el pie de la elegida. `otras`: las filas de otro mundo. */
    private html(filas: Pendiente[], otras: ReadonlySet<cli.JsonFila> = new Set()): string[] {
        const lista = filas.filter(p => !p.fila.cierre && !p.fila.algun_dia && !otras.has(p.fila));
        const cuenta = (f: (p: Pendiente) => boolean) => lista.filter(f).length;
        // el proyecto de cada una, y lo que se filtra de él: su área y su estado (filtros-tarea.ts), una vez por proyecto
        const proys = new Map(filas.map(p => [p, this.t.proyectos.deFila(p.fila)]));
        const { area, deRuta, de } = this.deSusProyectos();
        const cobertura = this.cobertura();
        // el tamaño: lo que eran las pestañas de foco (gestión y concentración)
        const tamano: GrupoFiltro = { clave: 'tamano', nombre: 'tamaño', activa: '', plegado: true, opciones: [
            { clave: 'rapida', nombre: 'rápida', cuenta: cuenta(p => this.tamanoDe(p) === 'rapida'),
                ayuda: 'rápidas: media hora o menos, para despachar varias en una sesión' },
            { clave: 'larga', nombre: 'larga', cuenta: cuenta(p => this.tamanoDe(p) === 'larga'),
                ayuda: 'largas: horas o días, cada una con su bloque' },
            { clave: 'sin', nombre: 'sin tamaño', cuenta: cuenta(p => !this.tamanoDe(p)), ayuda: 'sin tamaño: dile si es rápida o larga' },
        ] };
        // los filtros (componentes/filtros.ts): qué ver, a la vista; el responsable, plegado junto a él; y los demás detrás de «filtrar»,
        // porque se tocan poco: de qué parte del trabajo (el mundo, el área y el estado del proyecto) y cuáles de ellas.
        // Lo que rige lo pone la vista con lo recordado (vista.ts, `aplicarTareas`)
        const hay = (g: GrupoFiltro | null): GrupoFiltro[] => g ? [g] : [];
        const grupos: GrupoFiltro[] = [grupoVer(), { ...grupoResponsables(lista.map(p => p.fila)), plegado: true }];
        const guardados: GrupoFiltro[] = [...hay(grupoMundos(lista.map(p => p.fila.mundo ?? ''))),
            ...gruposDeProyecto(lista.map(p => de(proys.get(p))), cobertura.filter(esHueco).map(c => deRuta(c.ruta)), proyectosLista.lista() ?? [], area,
                productosDatos.lista()),
            tamano, ...hay(grupoClases(lista.map(p => p.fila.clase_tarea ?? '')))];
        // cuándo se leyeron: el proveedor se consulta solo cada 5 minutos, y ↻ lo fuerza ya
        const leido = leidoProveedores();
        const hace = leido ? Math.round((Date.now() - leido) / 60000) : -1;
        // en la barra, nada de eso a la vista: cuántas, en el globo del título (el buscador las cuenta); cuándo, en el de ↻
        this.barra = { ayuda: `${lista.length} tareas, ${lista.filter(p => esMia(p.fila)).length} mías`, leido: hace < 0 ? 'sin leer' : hace === 0 ? 'leídas recién' : `leídas hace ${hace} min` };
        // ordenar es de las columnas (tabla-tareas.ts): aquí, solo en qué secciones se parte la lista
        const agrupar: OpcionOrden[] = [
            { clave: 'proy', icono: I.carpeta, ayuda: 'unidad: el proyecto, el negocio o la iniciativa de cada una' },
            { clave: 'resp', icono: I.persona, ayuda: 'responsable' },
            { clave: 'cla', icono: I.cadencia, ayuda: 'clase: las mías, las de un agente, las de cadencia, las de otros y los huecos' },
            { clave: 'revision', icono: I.consolidar, ayuda: 'lo que hay que revisar: las que te esperan, los cierres por confirmar y, por unidad, lo vencido, sin dueño o sin próxima acción. Aquí rigen el mundo, el tipo, el área y el estado de la unidad; los demás filtros vuelven al soltarla' },
        ];
        const elegida = filas.find(p => valorDe(p) === this.elegida);
        // la lista entera de borde a borde de la pantalla (dia.css, .a-sangre): cada fila trae su aire adentro
        // en dos columnas: la lista con lo suyo y, a la derecha, el detalle de la elegida
        const h = ['<div id="revisar" class="lista-tareas a-sangre"><div class="tareas-dos"><div class="tareas-lista">',
            barraBuscar({ id: 'buscar-t', placeholder: 'tareas', atajo: '/', cuenta: { id: 'tareas-t-cuenta' }, claseBarra: 'herram',
                ayuda: 'buscar en el código, el texto, el proyecto y el responsable · ↑ ↓ eligen · ⏎ abre la elegida · '
                    + 'h hecha · p posponer · a asignar · d responder (sin escribir en un campo) · ⎋ borra; en la lista, cierra el detalle',
                herramientas: orden({ grupo: 'tareas', opciones: agrupar, activa: '', agrupa: true }) }),
            filtros({ grupos, guardados }), '<div id="tareas-puestos" class="filtros-puestos" hidden></div>',
            aparte('tareas-otro-mundo', `mundo: ${mundo.mundo()?.nombre ?? ''}`, mundo.declarados().length > 2 ? 'tuyas en otros' : 'tuyas en el otro', 'las tuyas de otro mundo'), avisoCopiaVieja()];
        const tabuladas = filas.map(p => ({ p, x: piezasTarea(p), dir: tabla.dirDe(p), proy: proys.get(p), deOtroMundo: otras.has(p.fila), roles: rolesLeidos(p.fila.proveedor ?? ''),
            movida: this.movidas.has(valorDe(p)) && !(p.dias !== null && p.dias < 0) }));
        this.celdas.poner(tabuladas);
        const conHilo = filas.some(p => p.trabajo);
        // lo que va en cada fila, cuando le toque (por-partes.ts)
        const porValor = new Map(tabuladas.map(f => [valorDe(f.p), f]));
        usarContenido(valor => {
            const f = porValor.get(valor);
            return f ? this.celdas.contenido(f, { conHilo }) : '';
        });
        const cuerpo = [`<div id="tareas-t" class="tareas-t" style="${tabla.grilla(tabuladas, { conHilo })}">`, tabla.encabezadoTareas({ conHilo }),
            filas.length ? '' : `<div class="vacio"><span class="i">${I.hecha}</span> nada pendiente. Respira.</div>`,
            ...tabuladas.map((f, i) => this.fila(f, i, de(f.proy))), plantillas(cobertura, deRuta), '<div id="tareas-t-vacio" class="vacio" hidden></div></div>'].join('');
        h.push(marcoTabla({ clave: 'tareas', forma: 'grilla', filas: cuerpo }), `<div id="campos-pie">${campos.linea('celda')}</div>`,
            aparte('tareas-algun-dia', '', 'para algún día', 'las que están en «algún día»: abiertas, sin fecha ni nadie que las mueva'), '</div>',
            `<div class="lado-divisor"></div><div id="tarea-lado">${this.lado.html(elegida)}</div></div>`);
        // abajo, en filas propias: las acciones de la elegida. Se pegan al pie
        // de la pantalla mientras la lista corre (dia.css)
        h.push(`<div id="tareas-pie">${this.pie(elegida)}</div>`, '</div>');
        return h;
    }

    /** Lo que cada proyecto dice en su sección además de sus tareas (cobertura.ts): su próxima acción, sus hitos, y si es un hueco.
     *  De todas las tareas del día, estén o no a la vista: un filtro no hace un hueco. */
    private cobertura(): Cobertura[] {
        const d = this.t.dia(), proyectos = proyectosLista.lista()?.filter(p => mundo.seVe(p.mundo));
        if (!d || !proyectos?.length) return [];
        return coberturas(proyectos, ordenDeFabrica(todasDe(d)), d.fecha || hoyISO(), p => this.t.proyectos.deFila(p.fila)?.ruta);
    }

    /** Lo que se filtra de cada proyecto (filtros-tarea.ts), leído una vez: el campo del área, y su área y su estado. */
    private deSusProyectos(): { area: ReturnType<typeof campoArea>; de: (p: cli.JsonProyecto | undefined) => DeProyecto; deRuta: (ruta: string) => DeProyecto } {
        const todo = proyectosLista.datos(), hoy = this.t.dia()?.fecha || hoyISO();
        const area = campoArea(todo?.proyectos ?? [], todo?.campos);
        // los productos: se leen aparte (cinco minutos), y al llegar se repinta, si la lista se ve
        productosDatos.asegurar(() => { if (this.t.pantalla === 'revisar' && this.t.panel?.visible) this.pintar(); });
        const productos = productosDatos.deCadaUnidad();
        const por = new Map<string, DeProyecto>();
        const de = (p: cli.JsonProyecto | undefined): DeProyecto => {
            if (!p) return SIN_PROYECTO;
            const x = por.get(p.ruta) ?? deProyecto(p, area, todo?.iniciativas, hoy, productos);
            por.set(p.ruta, x);
            return x;
        };
        const porRuta = new Map((todo?.proyectos ?? []).map(p => [p.ruta, p]));
        return { area, de, deRuta: ruta => de(porRuta.get(ruta)) };
    }

    /** Una fila de la tabla (tabla-tareas.ts), con los `data-*` con que la vista la filtra, la agrupa y la ordena (`datosFila`; `orden`, su
     *  lugar en el de fábrica). Se arrastra a una acción. */
    private fila(f: tabla.FilaTabla, orden: number, de: DeProyecto): string {
        const { p, proy } = f, valor = valorDe(p);
        // su sección, por proyecto (vista.ts, `SECCIONES`): el de la casa o, si no está entre ellos, la carpeta que dice
        const carpeta = p.fila.proyecto?.replace(/\/+$/, '') ?? '';
        const seccion = proy ? { secproy: proy.ruta, secproynombre: sinCasa(proy) } : { secproy: carpeta, secproynombre: carpeta.split('/').pop() ?? '' };
        const datos = { ...datosFila(p, { proyecto: proy ? { nombre: proy.nombre, corto: nombreCorto(proy), ruta: proy.ruta } : null, rev: f.x.rev, orden, tamano: this.tamanoDe(p), de }),
            ...seccion, ...f.deOtroMundo ? { otromundo: '1' } : {}, ...f.movida ? { movida: '1' } : {}, arrastra: valor, ...this.supuesta && this.elegida === valor ? { supuesta: '1' } : {} };
        return tabla.filaTabla(f, { activa: this.elegida === valor, datos, arrastra: true });
    }

    // ── las celdas que se cambian (web/campos.ts): esta pantalla es su superficie ──

    objeto(dir: string): campos.ObjetoCampos | undefined { return this.celdas.objeto(dir); }
    /** Nada que poner aparte: lo que cambia una celda va en el día (optimista.ts), y de ahí se dibuja. */
    poner(): void {}
    repintar(o: { lista: boolean }): void {
        if (this.t.pantalla !== 'revisar') return;
        if (o.lista) this.pintar(); else this.t.parcial('campos-pie', campos.linea('celda'));
    }
    private usarCampos(): void {
        usarCampos(this, this.celdas);
    }

    /** Una vencida a la que se le corre el plazo sigue en su sección de la revisión mientras la página esté abierta, y lo dice: moverla
     *  no la saca de la vista (docs/principios.md). */
    private anotarMovida(p: Pendiente, c: Cambio): void { if (c.cuando !== undefined && p.dias !== null && p.dias < 0) this.movidas.add(valorDe(p)); }

    /** El pie de la elegida (pie-elegido.ts): sus acciones (mientras una va a telar, lo dice). Sin elegida, nada. */
    private pie(p: Pendiente | undefined): string {
        if (!p) return '';
        return pieElegido({ grupos: this.gruposDe(p), accion: 'tareas-soltar', ocupadas: !!this.haciendo,
            haciendo: this.haciendo ? `${circulo({ mov: 'gira' })} ${esc(this.haciendo)}` : '' });
    }

    /** La tarea que la persona eligió: de ella habla la barra de mensaje. La que está marcada sin que nadie la elija (la
     *  primera, al abrir o al filtrar) no: ahí se habla de la lista, con sus filtros. */
    abierto(): Abierto | undefined {
        const p = this.t.pantalla === 'revisar' && this.aMano ? this.laElegida() : undefined;
        if (!p) return undefined;
        const id = this.idDe(p);
        return { llave: p.fila.direccion || p.ref, direccion: p.fila.direccion ?? '', fila: p.fila, sobre: p.fila.direccion || p.ref,
            titulo: `${id} · ${p.fila.texto ?? ''}`.replace(/ · $/, ''), clase: 'cosa',
            alEnviar: () => this.t.tareas.olvidarFicha(p.fila.proveedor ?? '', id) };
    }

    private laElegida(): Pendiente | undefined {
        const d = this.t.dia();
        return d ? this.todas(d).find(x => valorDe(x) === this.elegida) : undefined;
    }

    /** Solo el pie (al elegir otra): la lista no se repinta, corre y puede ser larga. */
    private pintarPie(): void { this.t.parcial('tareas-pie', this.pie(this.laElegida())); }

    /** Elegir una fila: la marca y su pie, sin repintar la lista. */
    private elegir(v: string | undefined, aMano = true): void {
        if (!v || this.haciendo || this.t.pantalla !== 'revisar') return;
        this.supuesta = false;
        if (this.aMano !== aMano || v !== this.elegida) { this.aMano = aMano; this.t.cambioAbierto?.(); }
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
        const suUnidad = deSuUnidad(p.fila);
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
        return [[VER], ...(p.fila.decision ? [[RESPONDER]] : []), [HECHA], [posponer, fecha, tamanos], [instruccion(larga), suUnidad ? { ...ASIGNAR, dice: suUnidad } : ASIGNAR], [...(larga ? [PASO] : []), UNIR], [DESCARTAR]];
    }

    /** Lo que el ⋯ de una fila suma a las acciones de su proveedor: sacarle el primer paso, unirla y ver su unidad. */
    private deMas(valor: string): DeMas[] {
        const f = this.celdas.deValor(valor);
        if (!f) return [];
        const de = (c: Casilla): DeMas => ({ label: c.nombre, icono: c.icono, color: c.color, description: c.ayuda ?? '', hacer: () => this.decidir(c.valor, valor) });
        const suya = !!f.p.fila.direccion && !f.p.fila.cierre && !!f.p.fila.ficha, { proy } = f;
        return [...suya && this.tamanoDe(f.p) !== 'rapida' ? [de(PASO)] : [], ...suya ? [de(UNIR)] : [],
            ...proy ? [{ label: `ver ${nombreCorto(proy)}`, icono: tabla.tipoDe(proy).icono, color: C.ir, description: `su unidad: ${proy.arquetipo}`, hacer: () => abrirEnlace(`proyecto:${proy.ruta}`) }] : []];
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
        /** cómo volver atrás, si se ofrece en el aviso */
        let vuelta: { cambio: Cambio; pedido: Pedido } | undefined;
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
        } else if (casilla === 'estrella') {
            const con = !p.fila.estrella;
            cambio = { estrella: con };
            pedido = { que: con ? 'ponerle estrella' : 'quitarle la estrella', hacer: () => hacerPorRol(id, proveedor, 'estrella') };
            dice = `${cual}: ${con ? 'con' : 'sin'} estrella`;
        } else if (casilla === 'rapida' || casilla === 'larga') {
            cambio = { tamano: casilla };
            pedido = { que: `darle tamaño ${TAMANO[casilla][0]}`, hacer: () => hacerPorRol(id, proveedor, 'tamano', casilla) };
            dice = `${cual}: ${TAMANO[casilla][0]}`;
        } else if (casilla === 'asignar') {
            // las personas de su proveedor: guardadas, la lista abre al tiro; la primera vez, se leen de su ficha
            const r = await ui.progreso({ titulo: `telar: quién puede hacer ${cual}…`, discreto: true }, () => opcionesDueno(id, proveedor));
            if (!r.opciones) { void ui.aviso(`telar: ${r.error ?? `no pude leer los responsables de ${cual}`}`); return; }
            const quien = await elegirDueno(nombre, p.fila.dueno_de === 'unidad' ? '' : p.fila.dueno ?? '', r.opciones, yo.persona, false, p.fila.unidad);
            if (!quien) return;
            const queda = conDueno(p.fila, quien === 'none' ? '' : quien);
            const a = quien !== 'none' ? quien : queda.dueno ? `${queda.dueno}, de su ${p.fila.unidad?.arquetipo}` : 'sin asignar';
            // con ella puede dejar de ser mía, o volver a serlo (telar.mias): de otro no lo es. A mi nombre depende de si en su
            // repositorio tengo trabajo propio, que lo sabe telar: lo dice la relectura
            cambio = { ...queda, ...p.fila.decision || esMiNombre(queda.dueno) ? {}
                : { mia: !queda.dueno && !!p.fila.impedimento && !p.fila.espera } };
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
            dice = `${cual} ${dicePospuesta(x)}`;
            vuelta = { cambio: { aparece: p.aparece ?? '', ...(x.vence ? { cuando: p.cuando } : {}) },
                pedido: { que: 'deshacer posponerla', hacer: () => deshacerPosponer(p.fila, x, p.aparece ?? '') } };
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
        if (this.elegida === valor && casilla !== 'estrella') this.elegida = sig;
        this.anotarMovida(p, cambio);
        const va = encolar(p.fila.proveedor ?? '', cual, cambio, pedido);
        this.lado.olvidar(p);
        // su ficha guardada ya no vale (cambió su día, su plazo, su responsable, su estado)
        this.t.tareas.olvidarFicha(proveedor, id);
        this.pintar();
        if (!vuelta) { ui.estado(dice, 4000); return; }
        // con deshacer (en la cola de la tarea: después de lo que deshace). Si telar dijo que no, lo dicho no pasó: se quita
        const { cambio: antes, pedido: atras } = vuelta;
        const quitar = ui.estado(dice, 8000, { texto: 'deshacer', hacer: () => {
            void encolar(p.fila.proveedor ?? '', cual, antes, atras);
            this.lado.olvidar(p);
            this.t.tareas.olvidarFicha(proveedor, id);
            this.pintar();
        } });
        void va.then(si => { if (!si) quitar(); });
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
            void this.t.actualizar().then(() => this.pintar());
            return true;
        }
        return false;
    }
}
