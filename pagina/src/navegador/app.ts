// La página de telar: a la izquierda la barra de hilos (vistas/hilos.ts); a la derecha, una vista a la vez: el
// dashboard (vistas/dashboard/panel.ts, que pinta en vistas/dashboard/vista.ts) o un hilo (web/vistas-hilo.ts), su carpeta o
// «compartir». Todo en este documento, sin marcos:
//
//   - la API, por `fetch` a `/api` (cli.ts; la misma de `telar serve`, detrás de la llave de esta página);
//   - los avisos, campos y menús que piden el dashboard y la barra (web/ui.ts) los pone esta página, encima de
//     todo (web/interfaz.ts).
//
// Se empaqueta con esbuild (scripts/navegador.mjs) en src/telar/web/app.js, que sirve `telar serve --web`; los
// estilos van aparte, en src/telar/web/marco.css.

import * as cli from '../cli';
import { modelo } from '../modelo';
import { esc } from '../estilo';
import { C, I } from '../web/iconos';
import * as glifos from '../web/glifos';
import { BarraHilos, type Guardado } from '../vistas/hilos';
import { crearOrdenes } from '../web/ordenes';
import { Dashboard } from '../vistas/dashboard/panel';
import * as visor from '../web/carpeta';
import type { Vuelta } from '../web/carpeta';
import * as capturas from '../web/capturas';
import { montar as montarCompartir } from '../web/compartir';
import { montar as montarObjeto, partir as partirDireccion } from '../web/objeto';
import * as ui from '../web/ui';
import * as version from '../web/version';
import * as jornadaCab from '../web/jornada';
import * as recarga from '../web/recarga';
import * as hojaLado from '../web/lado';
import * as respuestas from '../web/respuestas';
import * as notasHilo from '../web/notas-hilo';
import * as anchos from '../web/anchos';
import * as modos from '../web/modos';
import * as buscador from '../web/buscador';
import * as buscadores from '../web/buscadores';
import * as siNos from '../web/si-no';
import * as mensajes from '../web/mensaje';
import * as conversar from '../web/conversar';
import * as interlocutor from '../web/interlocutor';
import * as deInicio from '../web/partida';
import { LADOS, Pasos, type Lado } from '../web/pasos';
import * as alCargar from '../web/al-cargar';
import * as barraUnica from '../web/barra-unica';
import { escribir as escribirDireccion } from '../componentes/direccion';
import { conTeclas } from '../web/mensaje-campo';
import * as camposTarjeta from '../web/tarjeta-campo';
import { guardar as guardarLocal, leer as leerLocal } from '../web/guardado';
import * as pestanasWeb from '../web/pestanas';
import * as atajosPestanas from '../web/atajos-pestanas';
import * as buscadorHilos from '../web/buscador-hilos';
import * as hallados from '../web/hallados';
import { type Vista, vista, VISTAS } from '../web/vistas-hilo';
import { barra as barraPantalla, fueraDeLaBarra } from '../componentes/pantalla';
import { barraDeHilo, esOperando, type Operando } from '../componentes/operando';
import { semillaDe } from '../componentes/estado-terminal';
import { animarTodas } from '../web/animaciones';
import { conQuitar, modoPuesto, mundoBoton } from '../componentes/modos-mundos';
import * as mundo from '../web/mundo';
import * as mundosVentana from '../web/mundos-ventana';
import * as mirados from '../web/mundo-mirado';
import * as mirado from '../componentes/mundo-mirado';
import * as modosVentana from '../web/modos-ventana';
import * as franja from '../web/franja';
import * as pulso from '../web/pulso';
import * as vigia from '../web/vigia';
import * as avisosArchivos from '../web/avisos-archivos';
import * as cambios from '../web/cambios';
import * as eventos from '../web/eventos';
import * as proyectosLista from '../web/proyectos-lista';
import * as camposSubidas from '../web/campos-subidas';
import * as reposAlDia from '../web/repos-al-dia';
import * as soloAqui from '../web/solo-aqui';
import * as dormidos from '../web/dormidos';
import { Vigia as VigiaVentanas, montarSilencio } from '../web/ventanas';
import { dondeVive, partirVista, Seguidor } from '../web/donde-vive';
import * as globo from '../web/globo';
import * as juntar from '../web/juntar';
import { propia } from '../web/teclado';


// el globo de la casa: lo que dice cada cosa (su `title`) al pasar el mouse, al instante y en toda la página
globo.montar();
// en el teléfono, la barra de la pantalla en la banda y lo que no cabe a un «⋯» (web/juntar.ts)
juntar.montar();

// ── la bandeja del equipo: la del servidor que sirve la página («aqui») o la de la máquina que diga /config ──

void cli.config().then(r => {
    if (r.datos?.equipo) { modelo.equipoRemoto = r.datos.equipo.trim(); void modelo.leerEquipo(); }
});

// ── a la izquierda la barra (vistas/hilos.ts); a la derecha, una vista a la vez: el dashboard o un hilo ──

const marcos = () => document.getElementById('vistas')!;
let actual = 'dashboard';
/** el último hilo que se miró en el mundo puesto: poner foco desde el dashboard vuelve a él */
let ultimoHilo = '';

// lo que se mira en cada mundo (componentes/mundo-mirado.ts, web/mundo-mirado.ts; abajo, «lo que se mira en cada mundo»)
/** el mundo de lo que se mira, en el que se anota ("" ambos): undefined hasta que se saben los mundos */
let mundoMirado: string | undefined;
/** mientras la página pasa a lo que se miraba en el mundo nuevo: lo que muestra no es un gesto de la persona */
let entrando = false;
/** el cambio por horario que espera a que la persona deje de escribir, y si con él se saltó la vista del modo */
let esperando: ReturnType<typeof setInterval> | undefined;
let modoSaltado = false;
/** en el teléfono, lo de un mundo se pone detrás de los mundos o de la lista: el dashboard, al volver al detalle, en
 *  esta pestaña ("" la vista del modo) */
let pestanaAlVolver: string | undefined;

/** Lo que se ve a la derecha: el dashboard, una vista de un hilo, su carpeta o «compartir», cada una dibujada en un
 *  elemento de la página con su clave en `data-p`. */
const vistas = () => ([...marcos().children] as HTMLElement[]).filter(x => x.dataset.p);

/** Las vistas de un hilo dibujadas en la página (la lectura, la conversación), por su clave: se les avisa al
 *  volver a verse. */
const montadas = new Map<string, Vista>();

/** Una vista: un elemento que su módulo llena (vistas/dashboard/vista.ts, web/carpeta.ts, web/compartir.ts, las vistas
 *  de un hilo). */
function nuevaVista(clave: string): HTMLElement {
    const s = document.createElement('section');
    s.dataset.p = clave;
    marcos().appendChild(s);
    return s;
}

/** Lo que la barra recuerda (el orden de cada grupo): en este navegador. */
const guardado: Guardado = {
    get: <T>(clave: string) => {
        try { return JSON.parse(localStorage.getItem(`telar.barra.${clave}`) ?? 'null') ?? undefined as T | undefined; } catch { return undefined; }
    },
    update: async (clave, valor) => { try { localStorage.setItem(`telar.barra.${clave}`, JSON.stringify(valor)); } catch { /* sin almacén */ } },
};

/** Cómo se ve un hilo: una de sus vistas (web/vistas-hilo.ts): la terminal, la lectura, la conversación. En
 *  pantalla ancha empieza en la terminal; en angosta, en la conversación; la barra de arriba del hilo (y ⌥T,
 *  ⌥L, ⌥C) cambian. */
const modo: Record<string, string> = {};
const angosto = () => document.body.classList.contains('angosto');
/** En el teléfono se ve una cosa a la vez (web/pasos.ts): los mundos, la lista de hilos o el detalle. Es una clase de la página. */
const lado = (): Lado => LADOS.find(l => document.body.classList.contains(`en-${l}`)) ?? 'lista';
const ponerLado = (cual: Lado) => { for (const l of LADOS) document.body.classList.toggle(`en-${l}`, l === cual); };
const enMundos = () => angosto() && lado() === 'mundos';
/** Lo que la persona tiene delante: con los mundos a la vista, ningún hilo (el de antes sigue puesto, pero no se ve). */
const seMira = () => (enMundos() ? '' : actual);
const esHilo = (que: string) => !(que === 'dashboard' || que === 'compartir' || que.startsWith('doc:') || que.startsWith('arch:') || que.startsWith('obj:'));
/** Un archivo (`arch:<ruta>`) o la carpeta de un hilo y su documento (`doc:<hilo>`): no es una vista sino el visor, una
 *  ventana encima de lo que se mira (web/carpeta.ts). */
const esVisor = (que: string) => que.startsWith('doc:') || que.startsWith('arch:');
function forma(que: string): string {
    if (!esHilo(que)) return '';
    // uno archivado o cerrado no tiene terminal: se ve su conversación, con «retomar» (web/conversacion.ts)
    if (!que.startsWith('rem:') && modelo.hilos.some(h => h.nombre === que && (!h.vivo || h.archivado))) return 'conv';
    // y uno archivado en otra máquina (de su foto): allá tampoco tiene terminal
    if (que.startsWith('rem:') && barra.archivadoAlla(que.slice(4))) return 'conv';
    return modo[que] ?? (angosto() ? 'conv' : 'term');
}
/** las terminales que se miraron hace poco: cada una es una vista de tmux abierta, y se cierran las viejas */
const TOPE = 8;
const usadas: string[] = [];
/** Cierra la terminal de un hilo que ya no la tiene (archivado, cerrado). */
function soltar(hilo: string): void {
    // el foco (⌥⇧F) ya no vuelve a uno que no está
    if (ultimoHilo === hilo) ultimoHilo = '';
    const llave = `term:${hilo}`;
    if (!montadas.has(llave)) return;
    cerrarVista(llave);
    const j = usadas.indexOf(llave);
    if (j >= 0) usadas.splice(j, 1);
}
/** Cierra una vista de un hilo (su conexión, sus lecturas) y la saca de la página. */
function cerrarVista(llave: string): void {
    montadas.get(llave)?.cerrar();
    montadas.delete(llave);
    vistas().find(x => x.dataset.p === llave)?.remove();
}

/** De dónde se vino a la vista de un objeto: lo que se veía antes (un hilo, en la vista que tenía; el dashboard), adonde
 *  vuelve su «‹ …». Pasar de un objeto a otro no la cambia. */
let origen = '';
const esDocumento = (que: string) => que.startsWith('obj:');

/** La vuelta de la vista de un objeto: «‹ Telar · conversación», «‹ dashboard». */
const vuelta = (): Vuelta | null => vueltaA(origen);
function vueltaA(o: string): Vuelta | null {
    if (!o || esDocumento(o)) return null;
    const como = forma(o), nombre = o.startsWith('rem:') ? o.slice(4) : o;
    return { nombre: como ? `${nombre} · ${vista(como)?.nombre ?? como}` : nombre, ir: () => mostrar(o) };
}

/** La ruta de un id de dirección, que lleva escapados los espacios y lo demás que cortaría la dirección; si no lo está, tal cual. */
const sinEscapar = (id: string): string => { try { return decodeURIComponent(id); } catch { return id; } };

/** Una dirección (`tipo:id[@máquina]`) en la vista de siempre de su objeto: una tarea con su archivo, en su ficha (con «‹»
 *  de vuelta a lo que se veía); un archivo o un proyecto, en el visor (el proyecto, su carpeta); una pestaña del dashboard
 *  (`pestana:<nombre>`), el dashboard en ella; un hilo de la lista (en esa máquina, si la dice), el hilo, como un clic
 *  en la barra. Si no es de esas, o es un hilo que la lista no tiene,
 *  false: la vista del objeto (web/objeto.ts), que dice si existe y deja escribirle. */
function abrirDireccion(direccion: string): boolean {
    const { tipo, id, maquina } = partirDireccion(direccion);
    const alla = maquina && maquina !== modelo.aqui ? maquina : '';
    if (tipo === 'interlocutor') { const falta = abrirInterlocutor(id); if (falta) void ui.aviso(`telar: ${falta}`); return true; }
    if (!id) return false;
    // la que es una casilla de un documento no tiene ficha: la vista del objeto, con lo que se le puede hacer
    if (cli.esCasilla(direccion)) return false;
    if (tipo === 'tarea') { void hoy.abrirTarea(JSON.stringify(['tareas', id, id]), vueltaA(actual) ?? undefined); return true; }
    // una pestaña del dashboard (`pestana:calendario`, o la de un módulo por su nombre): el dashboard, en ella
    // (lo que va después del «?» son los filtros que se veían, `pestana:tareas?área=Norte`: componentes/direccion.ts; se abre la pestaña)
    if (tipo === 'pestana') { mostrar('dashboard'); void hoy.irAPestanaNombrada(id.split('?')[0]); return true; }
    // (unas líneas de un archivo, `archivo:docs/plan.md#L12-L18`: el archivo)
    if (tipo === 'archivo' || tipo === 'proyecto') { mostrar(`arch:${alla ? `${alla}:` : ''}${sinEscapar(id.replace(/#L\d+(-L\d+)?$/, ''))}`); return true; }
    if (tipo === 'hilo') {
        const de = (x: { remoto?: string }) => (x.remoto && x.remoto !== '?' ? x.remoto : modelo.aqui);
        const h = modelo.hilos.find(x => x.nombre === id && (!alla || de(x) === alla));
        if (h) { void ui.orden(h.vivo && !h.archivado ? 'telar.ir' : 'telar.retomar', { hilo: id }); return true; }
    }
    return false;
}

const susAgentes = () => modelo.secciones.filter(s => s.grupo === 'agentes');
/** Abre el agente con que se habla en ese mundo (sin decirlo, en el puesto: web/interlocutor.ts). Devuelve "" o, si no hay,
 *  qué falta. */
function abrirInterlocutor(pedido = ''): string {
    const q = interlocutor.elegir(mundo.declarados(), susAgentes(), { pedido, puesto: mundo.puesto().mundo, rige: mundo.delHorario() });
    if (typeof q === 'string') return q;
    mostrar(interlocutor.queMostrar(q, modelo.hilos, barra.otras));
    return '';
}

/** A la derecha: «dashboard» («config»: el dashboard en su configuración, el ⚙ de la cabecera), un hilo de aquí (su terminal o su conversación), «rem:<máquina>:<hilo>» (uno de
 *  otra máquina: su terminal reenviada, o su conversación por el bus), «doc:<hilo>» (su carpeta y su documento), «arch:<ruta>» (un
 *  archivo), «obj:<dirección>» (un objeto: `abrirDireccion`, o su vista) o «compartir» (lo
 *  que el teléfono le compartió a la app: la página se abrió en /compartir). */
function mostrar(que: string): void {
    if (!que) return;
    // un archivo, en el visor: encima de lo que se mira, que no cambia (ni el foco, al cerrarlo)
    if (esVisor(que)) {
        if (que.startsWith('arch:')) visor.abrir('', que.slice(5), ui.markdown);
        else visor.abrir(que.slice(4), '', ui.markdown);
        return;
    }
    // ir a otra parte cierra el visor, si estaba abierto (sin devolverle el foco a lo de antes: lo pone lo que se abre); la
    // dirección de un archivo o un proyecto no, que se abre en él
    if (!(que.startsWith('obj:') && ['archivo', 'proyecto'].includes(partirDireccion(que.slice(4)).tipo))) visor.cerrar(false);
    // el ⚙ de la cabecera: la configuración, en el dashboard
    if (que === 'config') { void hoy.irAPestana('config'); return; }
    if (que.startsWith('obj:') && abrirDireccion(que.slice(4))) return;
    // mientras el cambio por horario espera, la persona fue a otra parte: eso es lo que mira en el mundo nuevo
    if (esperando && !entrando) { soltarEspera(); mundoMirado = mundo.puesto().mundo; }
    if (esDocumento(que) && !esDocumento(actual)) origen = actual;
    actual = que;
    if (que !== 'dashboard' && que !== 'compartir' && !esDocumento(que)) ultimoHilo = que;
    const pestanaPendiente = que === 'dashboard' ? pestanaAlVolver : undefined;
    pestanaAlVolver = undefined;
    ponerApps();
    let f: HTMLElement | undefined;
    if (que === 'dashboard') {
        if (!hoy.panel) hoy.abrir();
        f = vistas().find(x => x.dataset.p === 'dashboard');
    } else {
        const como = forma(que), llave = como ? `${como}:${que}` : que;
        f = vistas().find(x => x.dataset.p === llave);
        if (esDocumento(que) || que === 'compartir') {
            f ??= nuevaVista(llave);
            if (que === 'compartir') montarCompartir(f, location.search);
            else if (partirDireccion(que.slice(4)).tipo === 'capturas') void capturas.montar(f, que.slice(4), vuelta());
            else void montarObjeto(f, que.slice(4), ui.markdown, vuelta());
        } else if (!f) {
            const remoto = que.startsWith('rem:') ? que.slice(4) : '';
            const i = remoto.indexOf(':');
            const hilo = remoto ? remoto.slice(i + 1) : que, maquina = remoto ? remoto.slice(0, i) : '';
            f = nuevaVista(llave);
            montadas.set(llave, (vista(como) ?? VISTAS[0]).montar(f, { hilo, maquina }, () => cambiarVista('term')));
        }
        if (como === 'term') {
            const j = usadas.indexOf(llave);
            if (j >= 0) usadas.splice(j, 1);
            usadas.push(llave);
            while (usadas.length > TOPE) cerrarVista(usadas.shift()!);
        }
    }
    for (const x of vistas()) x.hidden = x !== f;
    pintarAcciones(que);
    // a la derecha, la ficha del agente, si lo que se ve es el hilo de uno (web/lado.ts)
    void hojaLado.mostrar(que, !!forma(que));
    // ya a la vista: la terminal toma el teclado, la lectura y la conversación se releen
    if (f && forma(que)) montadas.get(f.dataset.p ?? '')?.mostrada?.();
    // lo que se ve, como se nombra un hilo: «hilo» si es de esta máquina, «máquina:hilo» si es de otra (como
    // `scp máquina:ruta`; con la persona sería «ana@laptop:Faro»)
    const remoto = que.startsWith('rem:') ? que.slice(4) : '';
    const nombre = remoto ? remoto : que.startsWith('obj:') ? que.slice(4) : que;
    decirDonde();
    document.title = que === 'dashboard' ? 'telar' : `${nombre} · telar`;
    ponerLado('detalle');
    // la barra marca lo que se ve
    barra.dashboardActivo = que === 'dashboard';
    barra.mostrado = que === 'dashboard' ? '' : que;
    barra.refrescar(true);
    // lo que se mira no se duerme (web/dormidos.ts). Mostrar uno dormido no lo despierta: se ve su modal (web/dormido.ts)
    mirador.decir(seMira(), document.hidden);
    ubicarCampo();
    barraUnica.alDia();
    // lo que no se veía no se releía: si quedó atrás, ahora
    cambios.revisarTodas();
    // lo que se mira, anotado en su mundo: siempre al día, no solo al salir
    anotarMirado();
    // el dashboard que un mundo dejó detrás de la lista (en el teléfono): en su pestaña
    if (pestanaPendiente !== undefined) irAlDashboard(pestanaPendiente);
}

/** Dónde se está, a la izquierda de la cabecera (indice.html, componentes/cabecera.ts): la máquina que se mira y la
 *  pantalla. En el dashboard, el nombre de lo que se ve (la pestaña, «configuración», la sección o la app); un hilo de
 *  aquí, su nombre; uno de otra máquina, su nombre y esa máquina; una dirección, tal cual; un documento, su hilo. */
function decirDonde(): void {
    const que = actual;
    const remoto = que.startsWith('rem:') ? que.slice(4) : '';
    const i = remoto.indexOf(':');
    const maquina = remoto ? remoto.slice(0, i) : '';
    const pantalla = que === 'dashboard' ? hoy.nombreVisto() : remoto ? remoto.slice(i + 1)
        : que.startsWith('obj:') || que.startsWith('doc:') ? que.slice(4) : que;
    window.telar?.donde?.({ pantalla, maquina, otraMaquina: !!maquina && maquina !== modelo.aqui });
}

/** El campo de glifos (web/glifos), en la pantalla que se ve si su modo se lo pone: la pestaña del dashboard, o la
 *  conversación o la lectura de un hilo (la terminal tiene su propio fondo, ⚙ terminal). */
function ubicarCampo(): void {
    const como = forma(actual);
    const pantalla = actual === 'dashboard' ? hoy.pestanaActiva() : como === 'conv' ? 'conversacion' : como === 'lectura' ? 'lectura' : '';
    const f = vistas().find(x => !x.hidden);
    glifos.ubicar(pantalla, f, marcos());
}

// ── arrancar ──────────────────────────────────────────────────────────────────

const hoy = new Dashboard();
hoy.donde = () => nuevaVista('dashboard');
hoy.mostrarme = () => mostrar('dashboard');
const barra = new BarraHilos();
/** lo que esta página le dice a telar que muestra (web/dormidos.ts) */
const mirador = new dormidos.Mirador((pagina, hilo, maquina) => cli.mirando(pagina, hilo, maquina));
setInterval(() => mirador.decir(seMira(), document.hidden), dormidos.CADA);
document.addEventListener('visibilitychange', () => mirador.decir(seMira(), document.hidden, true));
barra.estado = guardado;
barra.dashboardActivo = true;
barra.mostrado = '';
ui.usarNavegacion({ mostrar, ordenes: crearOrdenes({ hoy, barra, mostrar, soltar, releerOtras: () => otras() }) });
barra.conversando = conversar.abierto;
conversar.alAbrir(() => barra.refrescar());
barra.montar(document.getElementById('barra')!);
// arriba de la barra, la franja de avisos: el estado del sistema y de los hilos (web/franja.ts; lo que mira, web/vigia.ts)
franja.montar(document.getElementById('barra')!);
// debajo, la última pasada de pulso que no has visto, si hay un pulso declarado (web/pulso.ts)
void pulso.montar(document.getElementById('barra')!, (direccion, salir) => hoy.contestar(direccion, salir),
    () => { mostrar('dashboard'); void hoy.irAPestana('barrido'); });
vigia.vigilar();
// y lo que dicen los archivos de aviso declarados (`[avisos]`), en la misma franja (web/avisos-archivos.ts)
avisosArchivos.vigilar();
// y lo que no subió de un campo cambiado desde la página (telar.campos), en la misma franja (web/campos-subidas.ts)
camposSubidas.vigilar();
// lo que se acaba de hacer en la página y no subió, abajo a la derecha, donde se confirman las acciones (web/solo-aqui.ts)
soloAqui.vigilar();
// y los repositorios que van atrás de los suyos de arriba o tienen commits sin subir, con «traer» (web/repos-al-dia.ts)
reposAlDia.vigilar({ sincronizar: tecla => hoy.lanzarAtajo(tecla), traido: () => hoy.traidoDeArriba(), ocupada: recarga.ocupada });
hoy.alCambiarFoco = () => {
    const app = hoy.appActual;
    if (barra.appActiva === app) return;
    barra.appActiva = app;
    barra.refrescar(true);
};
// las pestañas del dashboard son un grupo de la barra: sus filas, sus cuentas y la que se ve, al día con cada pintada
barra.pestanasDashboard = () => hoy.pestanas();
// (también la app: al salir de ella a una pestaña, su fila dejaba de ser la que se ve y seguía marcada)
// los atajos de teclado de las pestañas (`atajo = "⌥W"`, web/atajos-pestanas.ts): desde cualquier lugar, aunque el
// dashboard no se haya abierto todavía; se leen al arrancar y con cada pintada (la configuración pudo cambiar)
atajosPestanas.montar(pestana => { mostrar('dashboard'); void hoy.irAPestanaNombrada(pestana, true, '', true, true); });
void cli.config().then(r => atajosPestanas.poner(r.datos));
hoy.alPintar = () => { const cfg = hoy.config(); if (cfg) atajosPestanas.poner(cfg); barra.pestanaActiva = hoy.pestanaActiva(); barra.appActiva = hoy.appActual; barra.refrescar(); ponerApps(); pintarModos(); if (actual === 'dashboard') { ubicarCampo(); decirDonde(); if (pestanaAlVolver === undefined) anotarMirado(); } };
// cambiar de modo puede prender, apagar o mover el campo
modos.alCambiar(() => ubicarCampo());
modelo.cambio.event(() => barra.refrescar());

// un archivo soltado donde nadie lo recibe (lo recibe la terminal de un hilo: web/terminal.ts) no hace nada: de
// fábrica, el navegador navega al archivo y la página se pierde
window.addEventListener('dragover', e => {
    if (e.defaultPrevented || !e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'none';
});
window.addEventListener('drop', e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });

// los hilos de otras máquinas (sus fotos): en HILOS, cada uno con su máquina; y el nombre de esta, para la
// columna ancha
// una versión nueva de telar, arriba (web/version.ts): un clic la instala; si no se puede desde aquí, ⚙ versión
hojaLado.montar();
// sus decisiones, de la bandeja de cada hilo (la lista de aquí y la foto de cada máquina)
hojaLado.usarBandeja(que => barra.bandejaDeClave(que));
// y las líneas de la pestaña «decisiones» del dashboard, filtradas a las del hilo: las mismas, con la misma ventana al apretarlas
hojaLado.usarDecisiones({ decisiones: () => hoy.decisionesAbiertas(), leer: () => hoy.leerEsperas(),
    accion: (a, v) => hoy.accionDecision(a, v), alCambiar: f => { hoy.alCambiarEsperas(f); } });
// la hoja «comentarios» pide otra vista del hilo: la conversación, donde se comenta, o la lectura, que va a una respuesta
// más vieja (web/respuestas.ts)
respuestas.alAbrirVista(v => cambiarVista(v));
// el ancho de la barra y de la ficha, arrastrando su línea (web/anchos.ts)
anchos.montarEnPagina();
version.vigilar(() => { mostrar('dashboard'); void hoy.irAPestana('config', 'version'); });
// el día en una línea, en la cabecera (web/jornada.ts): un clic lleva al calendario del dashboard. Una pestaña sola
// (instalada como su app) no tiene cabecera
const lugarJornada = document.getElementById('jornada');
if (lugarJornada && !document.body.classList.contains('solo')) jornadaCab.montar(lugarJornada, () => { mostrar('dashboard'); void hoy.irAPestanaNombrada('calendario'); });
// el buscador (⌘K): sus fuentes. Cada una da lo suyo y cómo abrirlo; el buscador solo filtra y muestra
// (web/buscador.ts). Abrir algo estando en foco lo abre ahí mismo, sin barra ni cabecera
// los hilos y los agentes, de lo que la página ya tiene (web/buscador-hilos.ts)
for (const f of buscadorHilos.fuentes({ otras: () => barra.otras, mostrar, orden: (o, arg) => ui.orden(o, arg) })) buscador.registrar(f);
buscador.registrar({
    clave: 'dashboard', nombre: 'dashboard', orden: 3, color: 'cian',
    resultados: () => [
        ...hoy.pestanas().map((p, i) => ({
            titulo: p.nombre, icono: I.ventana, detalle: p.atajo ? `pestaña · ${p.atajo}` : 'pestaña', claves: p.clave, peso: 40 - i,
            abrir: () => { mostrar('dashboard'); return hoy.irAPestana(p.accion, p.valor); },
        })),
        ...hoy.seccionesConfig().map(c => ({
            titulo: `configuración · ${c.nombre}`, icono: I.config, detalle: c.ayuda, claves: `configuracion ${c.clave}`, peso: 5,
            abrir: () => { mostrar('dashboard'); return hoy.irAPestana('config', c.clave); },
        })),
    ],
});
// las notas del hilo que se ve (web/notas-hilo.ts): ir a su caja, como ⌥B
buscador.registrar({
    clave: 'notas-hilo', nombre: 'este hilo', orden: 2, color: 'violeta',
    resultados: () => notasHilo.deHilo() ? [{ titulo: `notas de «${notasHilo.deHilo()}»`, icono: I.borrador,
        detalle: `${notasHilo.cuantos() || 'ninguna'}${notasHilo.nuevas() ? `, ${notasHilo.nuevas()} nueva${notasHilo.nuevas() === 1 ? '' : 's'}` : ''} · ⌥B`,
        claves: 'notas nota anotar recordar memoria borrador borradores prompt guardar scratch siguiente', peso: 30, abrir: () => notasHilo.enfocar() }] : [],
});
buscador.registrar({
    clave: 'modos', nombre: 'modos', orden: 4, color: 'amarillo',
    resultados: () => modos.permitidos().map(m => ({
        titulo: `modo ${m.nombre}`, icono: I.modo, detalle: m.clave === modos.puesto().clave ? 'puesto' : '', claves: m.clave,
        peso: m.clave === modos.puesto().clave ? 0 : 10, abrir: () => modos.cambiar(m.clave),
    })),
});
buscador.registrar({
    clave: 'ordenes', nombre: 'órdenes', orden: 5, color: 'verde',
    resultados: () => [
        { titulo: 'hilo nuevo', icono: I.nuevo, detalle: 'un tab con su agente', claves: 'nuevo crear abrir', abrir: () => ui.orden('telar.nuevo') },
        { titulo: 'agente nuevo', icono: I.nuevo, detalle: 'un agente residente: su carpeta', claves: 'nuevo crear', abrir: () => ui.orden('telar.agenteNuevo') },
        { titulo: 'máquinas', icono: I.maquinas, detalle: 'tus máquinas y los servidores', claves: 'servidores maquinas', abrir: () => { location.href = '/maquinas'; } },
        // claro u oscuro, como el botón de la cabecera (sin tecla suelta: en el dashboard las letras son atajos)
        ((claro: boolean) => ({ titulo: claro ? 'tema oscuro' : 'tema claro', icono: claro ? I.luna : I.sol,
            detalle: `la pareja ${claro ? 'oscura' : 'clara'} del tema que rige · en este navegador`,
            claves: `tema luz colores ${claro ? 'oscuro noche dark' : 'claro dia light'}`,
            abrir: () => { modos.alternarLuz(); pintarLuz(); } }))(modos.luzVista() === 'claro'),
        { titulo: 'actualizar la lista', icono: I.releer, detalle: 'volver a leer los hilos', claves: 'refrescar', abrir: () => ui.orden('telar.actualizar') },
        // los atajos de [atajos]: ninguno tiene tecla (una letra suelta no encarga trabajo), y los de «hoy», ni botón
        ...hoy.atajosDeclarados().map(a => ({ titulo: a.nombre, icono: I.agente, detalle: a.descripcion || a.mensaje,
            claves: `atajo encargar ${a.mensaje}`, abrir: () => hoy.lanzarAtajo(a.tecla) })),
        // con módulos que piden ventanas (un chat de foco): no molestar, en esta máquina (también el ícono de la banda)
        ...ventanas.hay ? [{ titulo: ventanas.silencio.a_mano ? 'que vuelvan a salir las ventanas' : 'no molestar', icono: I.silencio,
            detalle: ventanas.silencio.a_mano ? 'ahora en silencio: las de los módulos esperan' : 'que no salga ninguna ventana de un módulo',
            claves: 'silencio no molestar ventanas foco', abrir: () => ventanas.silenciar() }] : [],
        // lo hecho que ya se vio, por día (también un clic en su línea con todo visto: web/pulso.ts)
        ...pulso.cuales().map(p => ({ titulo: `${p.titulo}: anteriores`, icono: p.ciclo ? I.luna : I.pulso,
            detalle: p.ciclo ? 'lo que encontró cada vez, visto o no · verlas no marca nada' : 'lo que hicieron los agentes cada día, visto o no · verlas no marca nada',
            claves: p.ciclo ? 'ciclo nocturno pasadas validación tareas anteriores vistas historial ayer' : 'pulso pasadas agentes hicieron deshacer anteriores vistas historial ayer', abrir: p.anteriores })),
        // la ventana de modos (también ⌥M y un clic en el modo de la banda)
        { titulo: 'cambiar de modo', icono: I.modo, detalle: `ahora ${modos.puesto().nombre} · ⌥M`,
            claves: `modo modos ${modos.permitidos().map(m => m.nombre).join(' ')}`, abrir: () => modosVentana.abrir(opcionesModos) },
        // con mundos declarados: la ventana de mundos (también ⌘M y un clic en el mundo de la banda)
        ...mundo.declarados().length ? [{ titulo: 'cambiar de mundo', icono: I.planeta, detalle: `ahora ${mundo.mundo()?.nombre ?? 'ambos'} · ⌘M`,
            claves: `mundo mundos ${mundo.declarados().map(m => m.nombre).join(' ')} ambos`, abrir: () => mundosVentana.abrir(opcionesMundos) }] : [],
    ],
});
// los proyectos, las tareas y los documentos del grafo: los pide a telar mientras se escribe, en un solo pedido (la misma
// búsqueda de Todo, con el mundo puesto primero), y abrirlos es lo mismo que en Todo (web/hallados.ts)
for (const f of hallados.fuentesDeTelar()) buscador.registrar(f);
buscador.registrar(capturas.fuente);
// los tipos de objeto de los módulos que piden salir en ⌘K (`[objetos.<tipo>] buscador`: los chats de whatsapp, con sus
// acciones, como marcar uno de foco), cuando llega la configuración
let buscablesPuestos = '';
modelo.cambio.event(() => {
    const firma = JSON.stringify(modelo.buscables);
    if (firma === buscablesPuestos) return;
    buscablesPuestos = firma;
    modelo.buscables.forEach((b, i) => buscador.registrar(hallados.fuenteDeObjetos(b.tipo, b.plural, 9 + i)));
});
// la última fila, con lo escrito: buscarlo en todo junto (el modo todo, vistas/dashboard/todo.ts), más allá de lo que
// está a mano aquí
buscador.alFinal('en todo', 'cian', q => ({ titulo: `buscar «${q}» en todo`, icono: I.lista,
    detalle: 'lo que espera, tareas, casillas, hilos, proyectos, correo…', abrir: () => hoy.buscarEnTodo(q) }));
buscador.montar();
// el ✕ de cualquier buscador de la página (componentes/buscador.ts): lo borra y avisa a su vista
buscadores.atender();
siNos.atender();
// las pestañas (componentes/pestanas.ts: ← → y cuando no caben) y la barra de mensaje (componentes/mensaje.ts: escribir,
// elegir a quién, enviar), dondequiera que estén
pestanasWeb.atender();
mensajes.atender();
// el campo de otra respuesta de una tarjeta de Táctica (web/tarjeta-campo.ts): lo escrito de verdad, donde lo retoma
// «Contestar» (web/contestar.ts guarda ahí lo escrito en su campo de otra respuesta: un bloque, el primero)
camposTarjeta.atender(document, {
    guardar: (llave, texto) => guardarLocal(`contestar:${llave}`, texto.trim() ? [texto] : undefined),
    leer: llave => leerLocal<string[]>(`contestar:${llave}`)?.[0] || undefined,
});

// la barra de mensaje de la página, una sola y siempre abajo (web/barra-unica.ts): de qué se habla lo dice lo que se ve
/** El hilo que se mira: en su conversación y en su lectura se le escribe a él; en su terminal no hay barra. Uno cerrado se
 *  retoma con lo que se le escriba. A otro destino, va contando qué hilo se miraba. */
function hiloAbierto(como: string): barraUnica.Abierto | undefined {
    if (como === 'term') return undefined;
    const { hilo, maquina } = dormidos.hiloDe(actual), escribir = montadas.get(`${como}:${actual}`)?.escribir;
    const base = { llave: `hilo:${actual}`, sobre: escribirDireccion('hilo', hilo, maquina), titulo: `el hilo «${hilo}»`, clase: 'hilo' as const, conversar: false as const };
    if (!escribir) return { ...base, direccion: `hilo:${hilo}` };
    return { ...base, a: mensajes.PROPIO, propio: { nombre: hilo, icono: I.lleno, color: C.ir,
        detalle: maquina ? `este hilo, en ${maquina}: le llega por el bus` : 'este hilo: se le escribe tal cual, como en su terminal',
        placeholder: angosto() ? `escríbele a ${hilo}` : conTeclas(`escríbele a ${hilo}`, '⏎ envía, ⇧⏎ línea nueva'), enviar: escribir },
        contexto: { titulo: hilo, origen: 'la página de telar',
            texto: `la persona mira el hilo «${hilo}»${maquina ? `, en ${maquina}` : ''} (hilo:${hilo}${maquina ? `@${maquina}` : ''}); lo último que se dijo en él: \`telar hilo leer "${hilo}"\`` } };
}
function loAbierto(): barraUnica.Abierto | undefined {
    // en el teléfono, con los mundos o la lista de los hilos a la vista, no hay nada de qué hablar: lo escrito va solo
    if (soloArchivo) { const el = document.querySelector<HTMLElement>('.v-documento'); return el ? visor.loAbierto(el) : undefined; }
    if (actual === 'compartir' || angosto() && lado() !== 'detalle') return { llave: 'pagina', sobre: '', clase: 'pantalla', conversar: false };
    const como = forma(actual);
    if (como) return hiloAbierto(como);
    if (esDocumento(actual)) { const d = actual.slice(4); return { llave: d, direccion: d, sobre: d, clase: 'cosa' }; }
    return hoy.abierto();
}
hoy.alCambiarAbierto = barraUnica.alDia;
modelo.cambio.event(barraUnica.alDia);
// la lista y el detalle, en el teléfono: una clase de la página (indice.html la cambia también)
new MutationObserver(barraUnica.alDia).observe(document.body, { attributes: true, attributeFilter: ['class'] });

// los íconos de la cabecera (la página es estática: la letra de íconos se recorta con lo que nombra web/iconos.ts)
for (const [id, icono] of [['ir-maquinas', I.maquinas], ['ir-config', I.config]]) {
    const a = document.getElementById(id);
    if (a) a.textContent = icono;
}
// claro u oscuro (web/modos.ts, `alternarLuz`): el sol con el tema oscuro (pasa a claro), la luna con el claro. Cambia los
// colores sin tocar la configuración: la pareja de la otra luz del tema que rige, recordada en este navegador
const botonLuz = document.getElementById('ir-luz');
function pintarLuz(): void {
    if (!botonLuz) return;
    const claro = modos.luzVista() === 'claro';
    const icono = claro ? I.luna : I.sol, titulo = claro ? 'oscuro' : 'claro';
    if (botonLuz.textContent !== icono) botonLuz.textContent = icono;
    if (botonLuz.title !== titulo) { botonLuz.title = titulo; botonLuz.setAttribute('aria-label', titulo); }
}
botonLuz?.addEventListener('click', e => { e.preventDefault(); modos.alternarLuz(); pintarLuz(); });

// los modos y el mundo (docs/propuestas/orden-por-modos.md, paso 2), a la vista en la banda, el segundo nivel de la
// cabecera (indice.html, modos.css): a la izquierda el modo puesto (desde el 3-dic-2026, solo él, como el mundo: su ícono,
// el de su ajuste `icono`, y su nombre, en violeta) y, si no es todo, su ✕, que vuelve a todo al tiro; a la derecha el
// mundo, su nombre en su color (la línea de abajo de la cabecera, que es la de la banda, es la de siempre). Un clic en el
// modo abre la ventana de modos (web/modos-ventana.ts), con los que tiene el mundo puesto (`[mundos.<n>] modos`; sin
// decirlo, todos); en el mundo, la de mundos. Clic derecho en el modo: los otros en un menú, y editarlos. Teclas: ⌥M la
// ventana de modos, ⌥⇧1–9 (el lugar de cada uno en la lista), ⌥⇧F foco y vuelta, ⌥⇧M el siguiente, ⌥⇧0 el mundo
// (web/modos.ts); ⌘M, la ventana de mundos
mundo.montar();
modos.montar();
const filaModos = document.getElementById('modos-fila');
const lugarMundo = document.getElementById('mundo-sel');
/** los modos que tenía el mundo la última vez que se pintó la banda, en este navegador: hasta que lleguen los mundos */
let modosDeAntes: string[] | null = (() => {
    try { const v = JSON.parse(localStorage.getItem('telar.modos.banda') ?? 'null') as unknown; return Array.isArray(v) ? v.map(String) : null; } catch { return null; }
})();
/** (busca su lugar cada vez: lo llama también el dashboard al pintarse, que puede ser antes de llegar aquí) */
function pintarModos(): void {
    const fila = document.getElementById('modos-fila');
    if (!fila) return;
    // los modos que tiene el mundo puesto (sin `modos` en el mundo, todos): ahí se mira si tiene todo, adonde vuelve el ✕.
    // Mientras no llegan los mundos, los de la última vez (`modosDeAntes`)
    const delMundo = mundo.conocidos() ? modos.delMundo() : modosDeAntes;
    if (mundo.conocidos() && JSON.stringify(delMundo) !== JSON.stringify(modosDeAntes)) {
        modosDeAntes = delMundo;
        try { localStorage.setItem('telar.modos.banda', JSON.stringify(delMundo)); } catch { /* sin almacén */ }
    }
    // el puesto, solo, con su ✕ si no es todo y el mundo tiene todo (si no, el ✕ no tendría adónde volver)
    const puesto = modosVentana.deLaLista().find(x => x.clave === modos.puesto().clave)
        ?? { clave: modos.puesto().clave, nombre: modos.puesto().nombre, icono: modos.iconoDe(modos.puesto()), que: modos.queEs(modos.puesto()) };
    const html = modoPuesto(puesto, { quitar: conQuitar(puesto.clave, modos.lista().map(m => m.clave), delMundo) });
    if (fila.innerHTML !== html) fila.innerHTML = html;
}
function pintarMundo(): void {
    if (!lugarMundo) return;
    lugarMundo.hidden = !mundo.declarados().length;
    lugarMundo.innerHTML = lugarMundo.hidden ? '' : mundoBoton(mundo.puesto(), mundo.declarados(), new Date(), 'banda-mundo-boton');
}
// ── en el teléfono, se parte eligiendo el mundo (web/partida.ts), y de ahí a su interlocutor ──

const pideMundos = (new URLSearchParams(location.search).get('abrir') ?? '').trim() === deInicio.DIRECCION;
const mundosDeAntes = deInicio.recordados();
const mundosDeInicio = () => (mundo.conocidos() ? mundo.declarados() : mundosDeAntes);
/** Si se parte ahí: hay entre quiénes elegir, o lo pide la dirección (que, sin saber todavía si hay mundos, espera). */
const parteEnMundos = () => !document.body.classList.contains('solo')
    && (deInicio.hay(mundosDeInicio()) || pideMundos && (!mundo.conocidos() || mundo.declarados().length > 0));
/** al cargar, hasta que lleguen los mundos por primera vez o se toque algo: si resulta que se parte en ellos, se va para allá */
let alSaberMundos = false;
const pasos = new Pasos({ historia: history, lado, poner: l => (l === 'detalle' ? mostrar(actual) : ponerLado(l)),
    raiz: () => (parteEnMundos() ? 'mundos' : 'lista') });

/** las decisiones que esperan a la persona, de todos los mundos; undefined mientras no se han leído */
let decisiones: cli.JsonEspera[] | undefined;
let decisionesLeidas: cli.Respuesta<unknown>['numeros'];
async function leerDecisiones(): Promise<void> {
    const r = await cli.esperas(['pregunta']);
    if (!r.datos) return;
    decisionesLeidas = r.numeros ?? {};
    decisiones = r.datos.esperas.filter(e => !e.despues);
    pantallaMundos.pintar();
}
for (const coleccion of ['preguntas', 'esperas']) cambios.seguir({ coleccion, soloAqui: true, leido: () => (enMundos() ? decisionesLeidas : undefined), leer: leerDecisiones });

/** Lo que hay que saber para abrir a un interlocutor (los mundos, los hilos de aquí y los de las otras máquinas), con un tope. */
let hilosLeidos = () => {};
const primerosHilos = new Promise<void>(listo => { hilosLeidos = listo; });
const conTope = (p: Promise<unknown>) => Promise.race([p, new Promise(r => setTimeout(r, 5000))]);
let todoSabido: Promise<unknown> | undefined;
const sabido = () => conTope(todoSabido ??= Promise.all([mundosSabidos(), primerosHilos, otras()]));

const pantallaMundos = new deInicio.Partida(document.getElementById('partida')!, {
    mundos: mundosDeInicio,
    nombre: clave => susAgentes().find(a => a.clave === `agente:${clave}`)?.nombre ?? '',
    espera: clave => (decisiones && modelo.numeros ? deInicio.esperan(clave, barra.bandejas(), decisiones) : undefined),
    entrar: async clave => {
        await sabido();
        if (!enMundos()) return;
        mundo.poner(clave);
        const con = mundo.declarados().find(m => m.clave === clave)?.interlocutor;
        const falta = con ? abrirInterlocutor(clave) : !mundo.conocidos() ? 'todavía no se pudo leer los mundos' : '';
        if (falta) void ui.aviso(`telar: ${falta}`);
        if (falta || !con) ponerLado('lista');
    },
    aLista: () => ponerLado('lista'),
    puesto: () => mundo.mundo()?.nombre ?? '',
    alPintar: franja.pintar,
});

/** «‹», arriba a la izquierda, dice adónde vuelve. */
const VUELVE: Record<Lado, string> = { mundos: 'mundos', lista: 'hilos', detalle: '' };
function pintarVolver(): void {
    const el = document.getElementById('volver'), a = pasos.atras();
    if (!el) return;
    el.classList.toggle('hay', !!a);
    el.classList.toggle('a-mundos', a === 'mundos');
    el.title = a === 'mundos' ? 'volver a elegir el mundo' : 'volver a la lista de hilos';
    const txt = el.querySelector('.txt'), dice = ` ${VUELVE[a ?? 'lista']}`;
    if (txt && txt.textContent !== dice) txt.textContent = dice;
}
document.getElementById('volver')?.addEventListener('click', e => { e.preventDefault(); pasos.volver(); });
if (!document.body.classList.contains('solo')) {
    window.addEventListener('popstate', () => { if (angosto()) pasos.movido(); });
    let antes: Lado | '' = '';
    const alCambiarLado = () => {
        if (!angosto()) return;
        pasos.cambio();
        pintarVolver();
        const ahora = lado();
        if (ahora === antes) return;
        antes = ahora;
        if (ahora !== 'mundos') return;
        // el hilo de antes ya no se mira: una respuesta que llegue ahora no está vista
        barra.mostrado = '';
        mirador.decir('', document.hidden);
        pantallaMundos.pintar();
        void leerDecisiones();
    };
    new MutationObserver(alCambiarLado).observe(document.body, { attributes: true, attributeFilter: ['class'] });
}
modelo.cambio.event(() => { if (enMundos()) pantallaMundos.pintar(); });
mundo.alCambiar(() => {
    if (!mundo.conocidos()) return;
    deInicio.recordar(mundo.declarados());
    // ya no hay entre quiénes elegir (o la primera vez que se sabe que sí, si todavía no se toca nada): donde corresponda
    if (enMundos() && !parteEnMundos()) ponerLado('lista');
    else if (angosto() && lado() === 'lista' && alSaberMundos) ponerLado(parteEnMundos() ? 'mundos' : 'lista');
    alSaberMundos = false;
    if (enMundos()) pantallaMundos.pintar();
    pintarVolver();
});
pintarModos();
pintarMundo();
modos.alCambiar(pintarModos);
pintarLuz();
modos.alCambiar(pintarLuz);
mundo.alCambiar(() => { pintarMundo(); pintarModos(); barra.refrescar(true); hoy.repintar(); ventanas.alCambiarMundo(); });
// las ventanas que piden los módulos (web/ventanas.ts, `[ventanas]`): un mensaje a un chat de foco abre la suya en cualquier
// pantalla, para responder o aplazar. Con el mundo puesto (lo de otro no llega), en silencio a mano (el ícono de la banda)
// o durante una reunión del calendario (web/jornada.ts), y sin quitarle el teclado a quien escribe
let enReunion = false;
const mirarReunion = () => { void jornadaCab.hayReunion().then(si => { if (si !== enReunion) { enReunion = si; void ventanas.revisar(); } }); };
const lugarSilencio = document.getElementById('no-molestar');
let pintarSilencio = () => {};
const ventanas = new VigiaVentanas({
    pedir: (m, solo) => cli.ventanas(m, solo),
    accion: (modulo, verbo, params) => cli.accionDeVentana(modulo, verbo, params),
    contestar: (direccion, c) => cli.contestar(direccion, c),
    silenciar: si => cli.silenciar(si),
    mundo: () => (mundo.declarados().length ? mundo.puesto().mundo : ''),
    reunion: () => (enReunion ? 'en reunión' : ''),
    abrir: (direccion, item) => {
        if (direccion.startsWith('pestana:') && item) { mostrar('dashboard'); void hoy.irAPestanaNombrada(direccion.slice(8), false, item); }
        else void ui.abrirDireccion(direccion);
    },
    instruccion: async (contexto, desde) => {
        const { abrir } = await import('../web/instruccion');
        const a = modelo.instruccionA;
        const r = await abrir({ contexto: { ...contexto, origen: desde }, titulo: contexto.titulo, nombre: contexto.titulo, ...(a ? { a } : {}) });
        return !!r;
    },
    ahora: () => Date.now(),
    visible: () => !document.hidden,
    alCambiar: () => pintarSilencio(),
});
if (lugarSilencio) pintarSilencio = montarSilencio(lugarSilencio, ventanas);
ventanas.montar();
mirarReunion();
setInterval(mirarReunion, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) mirarReunion(); });

// poner un modo lleva a su vista: la pestaña de su primera fila en DASHBOARD; uno de actitud foco, al último
// hilo que se miró si se estaba en el dashboard. El que pone un mundo al entrar a él no saca de un hilo. En la pestaña de
// un archivo (/ver) no hay a dónde llevar: el modo que llega al cargar tapaba el archivo con el dashboard
modos.alPoner((_, o) => {
    if (document.body.classList.contains('solo-archivo')) return;
    // el mundo nuevo trae lo que se miraba en él: eso gana a la vista del modo (sin un salto doble); si el horario espera
    // a que la persona deje de escribir, también el salto
    if (o.porMundo) {
        const r = alEntrarAlMundo();
        if (r === 'esperar') modoSaltado = true;
        if (r === 'hecho' || r === 'esperar') return;
    }
    // eligiendo el mundo no se está en ninguna pantalla: el modo que trae su horario no lleva a ninguna
    if (o.porMundo && (enMundos() || alSaberMundos)) return;
    const b = modos.actitud();
    if (o.porMundo && actual !== 'dashboard' && b !== 'foco') return;
    if (b === 'foco') { if (actual === 'dashboard' && ultimoHilo) mostrar(ultimoHilo); return; }
    mostrar('dashboard');
    void hoy.irAModo();
});
// ── lo que se mira en cada mundo ──────────────────────────────────────────────
// Cada mundo recuerda lo último que se miró en él (web/mundo-mirado.ts, anotado cada vez que se muestra algo) y, al volver
// a él, la página pasa a eso: el hilo, en su vista; el dashboard, en su pestaña. Lo que ya no se puede mostrar, o lo de
// otro mundo la primera vez, deja el dashboard en la vista del modo (componentes/mundo-mirado.ts, `alEntrar`). El cambio
// por horario no le quita la pantalla a quien escribe: espera a que quede quieta (web/ventanas.ts, `quieta`). Abrir y
// recargar la página no pasan por aquí: retoman lo suyo (web/recarga.ts, `?abrir=`).

/** Anotar lo que se mira en su mundo (el visor y «compartir» no se anotan: queda lo de antes). */
function anotarMirado(): void {
    if (mundoMirado === undefined || !mundo.declarados().length) return;
    mirados.anotar(mundoMirado, { que: actual, como: forma(actual), pestana: actual === 'dashboard' ? hoy.pestanaActiva() : '', ultimoHilo });
}

/** Si algo se puede mostrar con el mundo puesto: un hilo de aquí abierto (ni cerrado ni archivado), uno de otra máquina
 *  que esa máquina tiene abierto (su foto, o su fila de `[remotos]`), y si se ve en el mundo (`mundo.seVeHilo`). */
function estadoDe(que: string): mirado.Estado {
    if (!mirado.esHilo(que)) return { existe: true, seVe: true };
    const { hilo, maquina } = partirVista(que);
    if (maquina) {
        const h = barra.otras.find(m => m.nombre === maquina)?.hilos.find(x => x.nombre === hilo && x.vivo !== false)
            ?? modelo.hilos.find(x => x.nombre === hilo && x.remoto === maquina && x.vivo && !x.archivado);
        return h ? { existe: true, seVe: mundo.seVeHilo(h) } : { existe: false, seVe: false };
    }
    const h = modelo.hilos.find(x => x.nombre === hilo);
    return h ? { existe: h.vivo && !h.archivado, seVe: mundo.seVeHilo(h) } : { existe: false, seVe: false };
}

/** Lo que pasó al entrar a un mundo: nada (el mismo, o la página recién abierta), se queda lo que se mira, se pasó a lo
 *  suyo, o espera a que la persona deje de escribir. */
type Entrada = 'nada' | 'quedarse' | 'hecho' | 'esperar';

/** Al cambiar el mundo (lo llaman el cambio de modo que trae, `modos.alPoner`, y si el modo no cambia, `mundo.alCambiar`):
 *  pasar a lo que se miraba en el mundo nuevo, una sola vez por cambio. */
function alEntrarAlMundo(): Entrada {
    if (!mundo.conocidos() || !mundo.declarados().length) return 'nada';
    const ahora = mundo.puesto().mundo;
    // la página recién abierta: lo que se mira es de este mundo
    if (mundoMirado === undefined) { mundoMirado = ahora; anotarMirado(); return 'nada'; }
    if (ahora === mundoMirado) { soltarEspera(); return 'nada'; }
    const r = mirado.alEntrar({ guardado: mirados.de(ahora), actual, ultimoHilo, estado: estadoDe });
    // un modo que pone su mundo: lo que se ve lo decide el modo (su vista, modos.alPoner)
    if (modos.poniendoSuMundo()) { soltarEspera(); mundoMirado = ahora; ultimoHilo = r.ultimoHilo; anotarMirado(); return 'nada'; }
    // el horario (u otra pestaña, otra máquina) no le quita la pantalla a quien escribe
    if (!mundo.porLaPersona() && !document.hidden && !ventanas.quieta()) { esperar(); return 'esperar'; }
    soltarEspera();
    mundoMirado = ahora;
    ultimoHilo = r.ultimoHilo;
    if (r.hacer === 'quedarse') { anotarMirado(); return 'quedarse'; }
    entrando = true;
    try { irAlMirado(r); } finally { entrando = false; }
    return 'hecho';
}

/** Pasar a lo de un mundo: el hilo en su vista; el dashboard en su pestaña, si el modo puesto la muestra, o en la vista del
 *  modo. En el teléfono, con los mundos o la lista a la vista, queda detrás (el detalle): no se agrega un paso. */
function irAlMirado(r: mirado.AlEntrar): void {
    const detras = enMundos() || angosto() && lado() !== 'detalle';
    if (r.hacer === 'volver' && r.que !== 'dashboard') {
        if (r.como) modo[r.que] = r.como;
        if (!detras) { mostrar(r.que); return; }
        actual = r.que;
        // en la lista, su fila marcada (con los mundos a la vista, ninguna: no se mira nada)
        if (!enMundos()) { barra.mostrado = r.que; barra.refrescar(true); }
        anotarMirado();
        return;
    }
    const pestana = r.hacer === 'volver' && (r.pestana === 'config' || hoy.pestanas().some(p => p.clave === r.pestana)) ? r.pestana : '';
    if (!detras) { irAlDashboard(pestana); return; }
    actual = 'dashboard';
    pestanaAlVolver = pestana;
    if (!enMundos()) { barra.mostrado = ''; barra.refrescar(true); }
    mirados.anotar(mundoMirado ?? '', { que: 'dashboard', pestana, ultimoHilo });
}

/** El dashboard en una pestaña («config»: la configuración; "" la vista del modo). */
function irAlDashboard(pestana: string): void {
    if (pestana === 'config') void hoy.irAPestana('config');
    else if (pestana) void hoy.irAPestanaNombrada(pestana, true);
    else { mostrar('dashboard'); void hoy.irAModo(); }
}

/** Esperar a que la persona deje de escribir (o a que la página no se mire) para pasar a lo del mundo nuevo. */
function esperar(): void {
    if (esperando) return;
    esperando = setInterval(() => {
        if (!document.hidden && !ventanas.quieta()) return;
        const saltado = modoSaltado;
        // si lo que se mira se queda, el salto a la vista del modo que se saltó al cambiar el mundo, ahora
        if (alEntrarAlMundo() === 'quedarse' && saltado && actual === 'dashboard') void hoy.irAModo();
    }, 500);
}
function soltarEspera(): void {
    if (esperando) clearInterval(esperando);
    esperando = undefined;
    modoSaltado = false;
}
// después de los oyentes de web/modos.ts: si el mundo trae otro modo, ya se pasó (`modos.alPoner`) y esto no hace nada
mundo.alCambiar(() => { alEntrarAlMundo(); });

// la ventana de modos: la abren un clic en el modo de la banda, ⌥M y «cambiar de modo» en ⌘K; «editar» lleva a ⚙ modos
const opcionesModos: modosVentana.OpcionesModos = { editar: () => { mostrar('dashboard'); void hoy.irAPestana('config', 'modos'); } };
filaModos?.addEventListener('click', e => {
    const a = (e.target as HTMLElement).closest<HTMLElement>('[data-accion]');
    if (!a) return;
    e.preventDefault();
    // el ✕: de vuelta a todo, al tiro (lleva a su vista, como ponerlo)
    if (a.dataset.accion === 'modos-todo') modos.cambiar('todo');
    else if (a.dataset.accion === 'modos-ventana') void modosVentana.abrir(opcionesModos);
});
modosVentana.montar(opcionesModos);
filaModos?.addEventListener('contextmenu', async e => {
    e.preventDefault();
    const puesto = modos.puesto().clave;
    const filas = [
        // la celda del ícono en blanco: alinea con «editar los modos…»; el puesto, con la ✓ de la de ahora
        ...modos.permitidos().map(m => ({ label: m.nombre, icono: ' ', ...m.clave === puesto ? { marcada: true } : {}, color: C.ir, id: m.clave,
            description: (m.de_fabrica ? '' : modos.queEs(m))
                + (String(m.valores.etiquetas ?? '') ? ` · hilos de ${String(m.valores.etiquetas).split(',').join(', ')}` : '') })),
        { label: '', separador: true, id: '' },
        { label: 'editar los modos…', icono: I.config, color: C.cambiar, description: 'qué dice cada uno, uno nuevo', id: '__editar' },
    ];
    const elegido = await ui.menu(filas, { x: e.clientX, y: e.clientY + 4 }, 'modo de la página');
    if (!elegido) return;
    if (elegido.id === '__editar') { mostrar('dashboard'); void hoy.irAPestana('config', 'modos'); }
    else modos.cambiar(elegido.id);
});
// cambiar de mundo: la ventana de mundos (web/mundos-ventana.ts), una tarjeta por mundo con su arte. La abren un clic en el
// mundo de la banda, ⌘M y «cambiar de mundo» en ⌘K; «editar» lleva a ⚙ mundos
const opcionesMundos: mundosVentana.OpcionesMundos = { editar: () => { mostrar('dashboard'); void hoy.irAPestana('config', 'mundos'); } };
lugarMundo?.addEventListener('click', e => {
    e.preventDefault();
    // en el teléfono, donde se partió: elegir el mundo es también elegir con quién se habla
    if (angosto() && parteEnMundos()) ponerLado('mundos');
    else void mundosVentana.abrir(opcionesMundos);
});
mundosVentana.montar(opcionesMundos);

// las apps (`aparece = "apps"`: juegos, visores), en un menú de la cabecera y no en la barra, que es la del trabajo: su ícono, si
// hay alguna, y un clic las lista debajo. La que se mira, marcada (y el ícono, en el acento)
function ponerApps(): void {
    const sel = document.getElementById('apps-sel');
    if (!sel) return;
    sel.textContent = I.apps;
    sel.hidden = !modelo.apps.length;
    sel.classList.toggle('si', actual === 'dashboard' && !!hoy.appActual);
}
ponerApps();
modelo.cambio.event(ponerApps);
document.getElementById('apps-sel')?.addEventListener('click', async e => {
    e.preventDefault();
    const abierta = actual === 'dashboard' ? hoy.appActual : '';
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const elegida = await ui.menu(modelo.apps.map(a => ({ label: a.nombre, id: a.clave, description: a.descripcion ?? '',
        ...a.clave === abierta ? { marcada: true } : {}, color: C.ir })), { x: r.left, y: r.bottom + 4 }, 'apps');
    if (elegida) await ui.orden('telar.app', elegida.id);
});

void fetch('/api/salud', { cache: 'no-store' }).then(r => r.json()).then((s: { maquina?: string }) => {
    barra.aqui = modelo.aqui = s.maquina ?? ''; barra.refrescar(true);
}).catch(() => undefined);
let espejosLeidos: cambios.Numeros | undefined;
const otras = async () => {
    const r = await cli.espejos().catch(() => undefined);
    // sin respuesta (telar se reinicia), las otras máquinas quedan como estaban: no se borran de la barra
    if (!r?.datos) return;
    espejosLeidos = r.numeros ?? {};
    const leido = Date.now();
    // fuera de línea (telar.alcance): su foto envejeció con el nodo de aquí al día; con lo que le espera en cola
    const nuevas = (r?.datos?.espejos ?? []).filter(e => !e.error)
        // la edad de su foto sigue corriendo: se relee cuando cambia algo, no cada tanto
        .map(e => ({ nombre: e.nombre, en_linea: e.en_linea,
            get edad() { return e.edad === null ? null : e.edad + (Date.now() - leido) / 1000; }, fuera: !e.en_linea && !!r.datos?.al_dia,
            cola: e.cola ?? [], hechos: e.hechos ?? [], hilos: e.hilos.filter(h => !h.remoto), archivados: e.archivados ?? [] }));
    vigia.espejos(nuevas);
    // el modal de un hilo que duerme allá sale de su foto (web/dormidos.ts)
    dormidos.fotos.poner(nuevas);
    // la edad cambia en cada lectura: lo que se compara para redibujar es lo demás (fuera o no, y desde cuándo lo dice su
    // ayuda, que se rehace al redibujar por otra cosa)
    const firma = (l: typeof barra.otras) => JSON.stringify(l.map(m => ({ ...m, edad: m.en_linea ? 0 : Math.round((m.edad ?? 0) / 600) })));
    if (firma(nuevas) !== firma(barra.otras)) { barra.otras = nuevas; barra.refrescar(true); }
    else barra.otras = nuevas;
    void seguirLoQueSeMira();
};

// lo que se mira se sigue a donde vive (web/donde-vive.ts): un hilo que se llevó a otra máquina (o volvió) se va a
// mirar allá, en la página de donde salió, en la de la que llegó y en el teléfono, en la vista que se tenía (la
// terminal o la conversación). Solo si se lo vio abierto donde se lo miraba y se fue de ahí: uno archivado que se abrió
// para leerlo no se mueve
const seguidor = new Seguidor();
let siguiendo = false;
async function seguirLoQueSeMira(): Promise<void> {
    const que = actual;
    if (siguiendo || !esHilo(que) || que === 'dashboard' || que === 'compartir' || !modelo.aqui) return;
    const { hilo, maquina } = partirVista(que);
    const donde = (registro?: cli.JsonRegistro) => dondeVive(hilo, { aqui: modelo.aqui, local: modelo.porNombre(hilo),
        otras: barra.otras, registro, mirando: maquina });
    let ir = seguidor.mirar(que, donde());
    // se fue de donde se lo miraba: adónde lo dice su registro en el bus, su dueño (las fotos solas no distinguen otro
    // que se llame igual)
    if (!ir && seguidor.sefue(que)) {
        siguiendo = true;
        try { ir = seguidor.mirar(que, donde((await cli.registro(hilo).catch(() => undefined))?.datos)); } finally { siguiendo = false; }
    }
    if (!ir || actual !== que) return;
    const alla = partirVista(ir).maquina;
    ui.estado(`«${hilo}» ${alla ? `vive en ${alla}` : 'vive aquí'}: lo sigo`, 5000);
    if (modo[que]) modo[ir] = modo[que];
    mostrar(ir);
}
modelo.cambio.event(() => void seguirLoQueSeMira());
void otras();
// lo que se hizo de la cola de una máquina deja de decirse a la media hora: la hora pasa sin que cambie nada
setInterval(() => vigia.espejos(barra.otras as Parameters<typeof vigia.espejos>[0]), 60 * 1000);

// el servidor avisa el número de cada colección que cambia (`/eventos`, web/cambios.ts), y se relee lo que se muestra y
// quedó atrás. Al conectarse van todos: lo que cambió sin conexión (telar se reinició, el laptop durmió) no se pierde, y
// por eso esto no tiene sondeos de respaldo. Los que quedan vigilan lo que nadie numera, y lo dicen donde están
cambios.seguir({ coleccion: 'espejos', leido: () => espejosLeidos, leer: otras });
cambios.seguir({ coleccion: 'hilos', leido: () => modelo.numeros, leer: () => modelo.sondear() });
// y las fotos de las otras máquinas, mientras una tarea esté en manos de un hilo de allá: su estado viene con esta lista
cambios.seguir({ coleccion: 'espejos', leido: () => (Object.values(modelo.trabajos).some(t => t.maquina) ? modelo.numeros : undefined),
    leer: () => modelo.sondear() });
// y las decisiones (plantearlas, contestarlas, «ahora no»): quien planteó una espera a la persona (telar.bandeja)
for (const coleccion of ['preguntas', 'esperas']) cambios.seguir({ coleccion, soloAqui: true, leido: () => modelo.numeros, leer: () => modelo.sondear() });
// las tareas, si se ve el dashboard (al abrirlo se pone al día solo): pide las que cambiaron, no todas (dia.ts)
cambios.seguir({ coleccion: 'tareas', leido: () => (hoy.panel && actual === 'dashboard' ? hoy.numeros : undefined), leer: () => hoy.actualizar() });
// la lista de proyectos, una para toda la página, mientras la muestre una vista que se ve (web/proyectos-lista.ts): los
// documentos de las unidades, los perfiles y los plazos; y las casillas, que son de la pantalla de proyectos
for (const s of [...proyectosLista.seguidas(), ...hoy.proyectos.seguidas()]) cambios.seguir(s);
modelo.cambio.event(() => hoy.proyectos.alCambiarHilos());
modelo.cambio.event(() => hoy.alCambiarHilos());
// la de agentes, si se ve: sus agentes y sus encargos, también los de otra máquina; qué hace cada uno, de los hilos
for (const s of hoy.agentesVista.seguidas(() => !!hoy.panel && actual === 'dashboard')) cambios.seguir(s);
modelo.cambio.event(() => hoy.agentesVista.alCambiarHilos());
dormidos.fotos.alCambiar(() => hoy.agentesVista.alCambiarHilos());
// un botón de una ventana de un módulo, o el silencio, en otra pestaña de esta máquina: que esta se entere ya
cambios.seguir({ coleccion: 'ventanas', leido: () => ventanas.numeros, leer: () => ventanas.revisar() });
eventos.escuchar({
    // al volver la API (telar se reinició), la lista se relee al tiro, sin esperar el sondeo
    // (y si volvió de un despliegue, con otra página: web/recarga.ts)
    alAbrir: () => { if (modelo.error) void modelo.sondear().catch(() => undefined); void recarga.revisar(); },
    alAviso: texto => cambios.ver(cambios.deAviso(texto)),
});
// al volver a la pestaña: lo que cambió mientras no se miraba, y por si los avisos se cortaron sin que se notara
document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    cambios.revisarTodas();
    void cli.numerosDeAhora();
});

/** Lo que telar está operando en la terminal del hilo de `que` (componentes/operando.ts: un /relevo, una rotación): el
 *  `operando` del hilo de aquí, o el de la foto de su máquina si es de otra (en línea); undefined si nada. */
function operandoDe(que: string): Operando | undefined {
    const { hilo, maquina } = dormidos.hiloDe(que);
    if (!hilo) return undefined;
    const x = maquina
        ? dormidos.fotos.otras.find(m => m.nombre === maquina && m.en_linea !== false)?.hilos.find(h => h.nombre === hilo)?.operando
        : modelo.porNombre(hilo)?.operando;
    return esOperando(x) ? x : undefined;
}
// lo que anima la barra mientras telar opera (su `traspaso`), y lo que se pintó: con otro, se repinta
let vivasAcciones: ReturnType<typeof animarTodas> | undefined;
let operandoPintado = '';

/** La barra de acciones de un hilo, arriba: sus vistas (con su atajo) y su carpeta. Solo con un hilo a la vista. */
function pintarAcciones(que: string): void {
    const barraH = document.getElementById('acciones')!;
    const como = forma(que);
    barraH.hidden = !como;
    vivasAcciones?.parar();
    vivasAcciones = undefined;
    const op = como ? operandoDe(que) : undefined;
    operandoPintado = JSON.stringify([que, op ?? null]);
    if (!como) return;
    const local = !que.startsWith('rem:');
    // la barra de una pantalla (componentes/pantalla.ts), la misma de las apps del dashboard: sin nombre (lo dice la
    // cabecera de la página), sus vistas y, a la derecha, su carpeta como ruta (un ícono no alcanza: es una palabra)
    const h = local ? modelo.porNombre(que) : undefined;
    // su carpeta como la dice telar (`lugar`): la relativa a la raíz, la raíz o la ruta con «~», nunca «.» ni «..»; si
    // es larga se corta con «…» (.palabra) y va entera en el globo, con la absoluta si es de aquí
    const ruta = h?.lugar ?? '';
    const globo = [ruta || 'no se sabe dónde', h?.remoto ? `en ${h.remoto}` : h?.ruta && h.ruta !== ruta ? h.ruta : ''].filter(Boolean).join(' · ');
    // mientras telar opera su terminal, la barra dice qué hace y nada más (sin vistas ni acciones) hasta que termine
    barraH.innerHTML = barraPantalla(barraDeHilo({
        vistas: VISTAS.map(v => ({ accion: 'vista', valor: v.clave, icono: v.icono, nombre: `${v.nombre} (${v.atajo})`, ayuda: v.ayuda, si: v.clave === como })),
        // sus notas (web/notas-hilo.ts: en el teléfono, en una ventana; en el laptop, la pestaña «notas» de la barra), en
        // violeta si un hilo o un agente dejó alguna que no has visto, y su carpeta, como ruta (`lugar`); sin saberse, solo
        // el ícono
        acciones: [{ accion: 'notas-hilo', icono: I.borrador, texto: notasHilo.cuantos() ? String(notasHilo.cuantos()) : '',
            tono: notasHilo.nuevas() ? 'violeta' : undefined, si: notasHilo.nuevas() > 0,
            ayuda: `sus notas: lo que conviene recordar de esta conversación${notasHilo.nuevas() ? ` (${notasHilo.nuevas()} nueva${notasHilo.nuevas() === 1 ? '' : 's'})` : ''} (⌥B)` },
            ...local ? [{ accion: 'carpeta', icono: I.carpeta, texto: ruta, tono: 'azul',
                ayuda: `${globo}\nclic: la carpeta del hilo y su documento` }] : []],
    }, op, { semilla: semillaDe(dormidos.hiloDe(que).hilo) }));
    if (op) vivasAcciones = animarTodas(barraH);
}

/** Cambiar la vista del hilo que se ve (la barra de acciones, o ⌥ y su letra desde adentro de una vista). */
function cambiarVista(clave: string): void {
    if (!forma(actual) || !vista(clave) || forma(actual) === clave) return;
    // mientras telar opera la terminal del hilo, la vista queda como está (su barra no ofrece otra)
    if (operandoDe(actual)) return;
    modo[actual] = clave;
    mostrar(actual);
}

// la cuenta de las notas en la barra del hilo, al cambiar
let notasVistas = '';
window.addEventListener('telar:notas-hilo', e => {
    const d = JSON.stringify((e as CustomEvent).detail);
    if (d === notasVistas) return;
    notasVistas = d;
    if (forma(actual)) pintarAcciones(actual);
});
// telar empieza o termina de operar la terminal del hilo que se ve (o cambia de paso): la barra se pone al día sola, al
// tiro (llega con el aviso «hilos» de /eventos; el de otra máquina, con su foto)
const alCambiarOperando = (): void => {
    if (forma(actual) && JSON.stringify([actual, operandoDe(actual) ?? null]) !== operandoPintado) pintarAcciones(actual);
};
modelo.cambio.event(alCambiarOperando);
dormidos.fotos.alCambiar(alCambiarOperando);
document.getElementById('acciones')!.addEventListener('click', e => {
    const a = (e.target as HTMLElement).closest<HTMLElement>('[data-accion]');
    if (!a) return;
    if (a.dataset.accion === 'vista' && a.dataset.valor) cambiarVista(a.dataset.valor);
    else if (a.dataset.accion === 'notas-hilo') notasHilo.enfocar();
    else if (a.dataset.accion === 'carpeta') {
        // en el celular la ruta está escondida: el clic en el ícono la muestra y, con ella a la vista, un clic en ella abre la carpeta
        const celular = document.body.classList.contains('angosto');
        const sobreRuta = !!(e.target as HTMLElement).closest('.txt');
        if (celular && !sobreRuta) a.classList.toggle('abierta');
        else mostrar(`doc:${actual}`);
    }
});
// el atajo (⌥ y la letra), antes que nadie: la terminal se lo comería
window.addEventListener('keydown', e => {
    if (!e.altKey || e.metaKey || e.ctrlKey || propia(e)) return;
    // ⌥H, a la barra de mensaje; en la terminal, que no la tiene, la tecla es de ella
    if (e.code === 'KeyH' && !e.shiftKey) { if (barraUnica.ir()) { e.preventDefault(); e.stopPropagation(); } return; }
    const v = VISTAS.find(x => x.tecla === e.code);
    // mientras telar opera la terminal, el atajo no hace nada (y no le llega a la terminal)
    if (v && forma(actual)) { e.preventDefault(); e.stopPropagation(); cambiarVista(v.clave); }
}, true);

declare global {
    interface Window {
        telar?: {
            mostrar?: (que: string) => void;
            /** poner un mundo a mano ("" ambos; web/mundo.ts), como la ventana de mundos: para recorrer la página en cada uno */
            ponerMundo?: (clave: string) => void;
            /** poner un modo por su clave (web/modos.ts, `cambiar`), como elegirlo en la ventana de modos; false si el mundo
             *  puesto no lo tiene o no existe. Lo usa scripts/medir.py (`modo:<clave>`) */
            ponerModo?: (clave: string) => boolean;
            /** abrir la ventana de modos (o cerrarla, si está abierta), como ⌥M; devuelve lo elegido (web/modos-ventana.ts) */
            modos?: () => Promise<string | undefined>;
            /** las ventanas de los módulos (web/ventanas.ts): preguntar ya, el silencio, y cuál está abierta (para medir) */
            ventanas?: { revisar: () => Promise<void>; silenciar: (si?: boolean) => Promise<void>; abierta: () => string };
            /** abrir la ventana de mundos (o cerrarla, si está abierta), como ⌘M; devuelve lo elegido (web/mundos-ventana.ts) */
            mundos?: () => Promise<string | undefined>;
            /** cambiar la vista del hilo que se ve (`term`, `lectura`, `conv`): lo que hace su barra de arriba */
            vista?: (clave: string) => void;
            /** dónde se está, a la izquierda de la cabecera (indice.html): la pantalla y la máquina que se mira */
            donde?: (lo: { pantalla: string; maquina: string; otraMaquina: boolean }) => void;
            /** la transición de una mudanza, sin mudar nada: para mirarla y afinarla (web/mudanza.ts, `ensayo`) */
            ensayoMudanza?: (maquina?: string, falla?: boolean | 'pregunta' | 'subir') => Promise<void>;
            ensayoSeguir?: (aqui?: string, falla?: boolean) => Promise<void>;
            /** una confirmación de verdad (`ui.aviso` con botones) con textos de muestra: `borrar`, `archivar`, `descartar`,
             *  `traer` (con contenido largo, que se desplaza) y `permiso` (tres botones); dice qué se apretó y no lo hace
             *  (web/ensayo-confirmar.ts) */
            ensayoConfirmar?: (cual?: string) => Promise<string>;
            /** las notas del hilo que se ve con unas de juguete, en memoria (`varias`, `vacia`, `trabajando`), sin pedir ni tocar
             *  las de verdad mientras dure (web/notas-hilo.ts, `ensayo`) */
            ensayoNotas?: (escena?: 'varias' | 'vacia' | 'trabajando') => Promise<string>;
            /** la ventana de contestar con una espera de mentira (`tarea`, `en-vivo`, `decide`, `permiso`, y las
             *  de la ficha: `decision`, `aprobar`, `sin-contexto`), sin contestar nada; con `cambio`, el primer envío
             *  responde que cambió mientras se miraba (web/contestar.ts) */
            ensayoContestar?: (clase?: string, cambio?: boolean) => Promise<string | undefined>;
            /** «táctica» con un día de mentira, en uno de sus estados (`reunion`, `hoy`, `libre`, `bloque`, `nada`,
             *  `muchas`, `sinplan`: componentes/muestras-tactica.ts), sin leer ni contestar nada; la línea del día de la cabecera
             *  dice el de mentira hasta el minuto siguiente */
            ensayoTactica?: (estado?: string) => Promise<void>;
            /** el día en una línea de la cabecera con un momento del día de mentira (componentes/muestras.ts, MOMENTOS: «antes de
             *  una», «en una reunión», «un nombre largo»…), sin leer nada; queda hasta que el de verdad cambie (al recargar, seguro) */
            ensayoJornada?: (momento?: string) => Promise<string>;
            /** la franja de avisos con los de una escena de mentira (`ninguno`, `sin-conexion`, `fuente`, `varios`:
             *  componentes/muestras-avisos.ts), sin que nada falle; con `abrir`, la lista abierta (web/franja.ts) */
            ensayoAvisos?: (escena?: string, abrir?: boolean) => string;
            /** la línea de lo hecho con pasadas y cosas sueltas de mentira (componentes/muestras-pulso.ts) y, con `abrir` (de fábrica), su
             *  ventana, sin leer ni marcar nada (web/pulso.ts); «visto», la línea tenue; «anteriores», la ventana de las
             *  anteriores; «aviso», el que sale al cerrar la de las sin ver; «ciclo», además la línea y la ventana de un ciclo */
            ensayoPulso?: (abrir?: boolean | 'visto' | 'anteriores' | 'aviso' | 'feedback' | 'ciclo') => Promise<string>;
            /** lo próximo que se guarde en un campo editable no va a telar: contesta `bien`, `local`, `falla` o `choque`
             *  (web/campos.ts), y nada se escribe */
            ensayoCampos?: (como?: 'bien' | 'local' | 'falla' | 'choque') => Promise<string>;
            /** la terminal que se ve, con el modal de un hilo dormido de mentira (web/dormido.ts): `sin-actividad`, `pedido`,
             *  `yendose` o `falla`; despertar no llama a telar (espera un segundo y sale bien, o con `falla` no). `quitar` lo
             *  deshace */
            ensayoDormido?: (caso?: string, nombre?: string) => Promise<string>;
            /** la terminal que se ve, con el modal de una terminal que no hay, de mentira (web/terminal-falla.ts):
             *  `no-existe`, `archivado`, `no-abre`, `no-abre-solo`, `fuera` o `fuera-en-cola`, con un nombre inventado (o
             *  `nombre`); sus botones solo lo quitan. `quitar` lo deshace */
            ensayoFalla?: (caso?: string, nombre?: string) => Promise<string>;
            /** la fiesta de una tarea hecha, sin marcar nada (web/ensayo-fiesta.ts): sobre la elegida de «tareas», o sobre una
             *  lista de juguete; con `{ quieta: s }`, detenida en ese instante hasta `'quitar'`; `'sonido'` lo graba y lo mide */
            ensayoFiesta?: (o?: { quieta?: number; reducido?: boolean; semilla?: number } | 'quitar' | 'sonido') => Promise<string>;
            /** la barra de mensaje a la vista con una conversación de juguete (web/conversar.ts): `abierta`, `cerrada` (su
             *  fila) o `grande`; lo que se le escriba no sale de la página */
            ensayoConversar?: (como?: 'abierta' | 'cerrada' | 'grande') => Promise<string>;
            /** la conversación de un hilo de juguete (⌥C, web/ensayo-conversacion.ts), cubriendo la página: para mirar
             *  cómo se lee. `quitar` la saca; lo que se le escriba no sale */
            ensayoConversacion?: (como?: 'ver' | 'quitar') => Promise<string>;
            /** la barra de mensaje de una cosa, en HTML (web/mensaje.ts, `barra`): para ponerla donde sea desde la consola y
             *  probarla de verdad (lo que se envía, sale: a un hilo de juguete) */
            barraMensaje?: (c: mensajes.ContextoMensaje) => string;
            /** la barra de la pantalla que se ve: su título, su globo y lo que lleva fuera del título y los botones (debe
             *  ser nada: componentes/pantalla.ts, `fueraDeLaBarra`). Para medir.py: `--js "window.telar.revisarBarra()"` */
            revisarBarra?: () => { titulo: string; ayuda: string; fuera: string[] } | null;
        };
    }
}
/** La barra de la pantalla que se ve (la primera a la vista): su título, su globo y lo que lleva de más. */
function revisarBarra(): { titulo: string; ayuda: string; fuera: string[] } | null {
    const nav = [...document.querySelectorAll<HTMLElement>('nav.pantalla-barra')].find(e => e.offsetParent !== null);
    if (!nav) return null;
    const t = nav.querySelector<HTMLElement>('.pantalla-nombre');
    return { titulo: t?.textContent ?? '', ayuda: t?.title ?? '', fuera: fueraDeLaBarra(nav) };
}
window.telar = { ...(window.telar ?? {}), mostrar, ponerMundo: mundo.poner, ponerModo: (clave: string) => modos.cambiar(clave),
    modos: () => modosVentana.abrir(opcionesModos), barraMensaje: mensajes.barra, revisarBarra,
    ventanas: { revisar: () => ventanas.revisar(), silenciar: si => ventanas.silenciar(si), abierta: () => ventanas.abierta?.v.titulo ?? '' }, mundos: () => mundosVentana.abrir(opcionesMundos), vista: cambiarVista, ensayoAvisos: franja.ensayo, ensayoPulso: pulso.ensayo,
    ensayoCampos: async como => (await import('../web/campos')).ensayo(como),
    ensayoDormido: async (caso, nombre) => (await import('../web/dormido')).ensayo(caso, nombre),
    ensayoFalla: async (caso, nombre) => (await import('../web/terminal-falla')).ensayo(caso, nombre),
    ensayoFiesta: async o => (await import('../web/ensayo-fiesta')).ensayo(o),
    ensayoConversar: async como => (await import('../web/conversar')).ensayo(como),
    ensayoConversacion: async como => (await import('../web/ensayo-conversacion')).ensayo(como),
    ensayoNotas: escena => notasHilo.ensayo(escena),
    ensayoMudanza: async (maquina, falla) => { const { ensayo } = await import('../web/mudanza'); await ensayo(maquina, falla); },
    ensayoSeguir: async (aqui, falla) => { const { ensayoSeguir } = await import('../web/mudanza'); await ensayoSeguir(aqui, falla); },
    ensayoConfirmar: async cual => { const { ensayo } = await import('../web/ensayo-confirmar'); return ensayo(cual); },
    ensayoContestar: async (clase = 'decide', cambio = false) => {
        const [{ abrirContestar, hacerDeEnsayo }, { esperasDeMuestra }] = await Promise.all([import('../web/contestar'), import('../componentes/muestras-contestar')]);
        const e = esperasDeMuestra()[clase];
        return e ? await abrirContestar(e, hacerDeEnsayo({ cambio })) : undefined;
    },
    ensayoJornada: async (momento = 'antes de una') => {
        const [{ MOMENTOS, DIA_EJEMPLO, JORNADA_EJEMPLO }, { jornada }] = await Promise.all([import('../componentes/muestras'), import('../componentes/jornada')]);
        const m = MOMENTOS.find(x => x.nombre === momento) ?? MOMENTOS[0];
        const lugar = document.getElementById('jornada');
        if (lugar) { lugar.innerHTML = jornada({ ...JORNADA_EJEMPLO, ahora: m.ahora, tramos: m.tramos ?? DIA_EJEMPLO }); lugar.hidden = !lugar.innerHTML; }
        return m.nombre;
    },
    ensayoTactica: async (estado = 'reunion') => {
        const [{ ESTADOS }, { jornada }] = await Promise.all([import('../componentes/muestras-tactica'), import('../componentes/jornada')]);
        const e = ESTADOS.find(x => x.clave === estado) ?? ESTADOS[0];
        mostrar('dashboard');
        await hoy.ensayoTactica(e.datos);
        // la cabecera, con el mismo día: la reescribe sola al cambiar el minuto (web/jornada.ts)
        const lugar = document.getElementById('jornada');
        const medianoche = new Date(e.datos.ahora).setHours(0, 0, 0, 0);
        const tramos = jornadaCab.tramosDe(e.datos.dia, medianoche);
        if (lugar) { lugar.innerHTML = jornada({ ...jornadaCab.abarca(tramos), ahora: Math.round((e.datos.ahora - medianoche) / 60000), tramos }); lugar.hidden = false; }
    } };
// abierta por «compartir» del teléfono (share_target del manifiesto): eso primero, también en el celular
const compartiendo = location.pathname === '/compartir';
// lo que se mira, para retomarlo si la página se recarga (un despliegue, F5: web/recarga.ts): en el celular, también si
// se estaba en la lista
recarga.lugar(() => ({ que: actual, como: forma(actual), pestana: actual === 'dashboard' ? hoy.pestanaActiva() : '',
    lista: angosto() && lado() === 'lista', mundos: enMundos() }));
// recargada: lo que se miraba, como estaba (gana sobre `?abrir=`, que es de cuando se abrió). La pestaña sola no tiene otra cosa
// `/ver?ruta=<ruta>`: un archivo solo, en su propia pestaña del navegador (lo que abre `telar abrir`, api_web): el visor a
// todo el ancho, sin la cabecera ni la lista de hilos, con su barra de comentarios plegable. No se monta el dashboard ni
// se siguen los hilos: es para leer y comentar ese archivo (y los que enlaza)
const soloArchivo = location.pathname === '/ver' ? (new URLSearchParams(location.search).get('ruta') ?? '').trim() : '';
const retomar = /^\/(pestana\/|ver$)/.test(location.pathname) ? undefined : recarga.lugarAlRecargar(pideMundos);
if (!retomar && !document.body.classList.contains('solo')) pasos.empezar();
barraUnica.montar(document.getElementById('pie')!, loAbierto);
// (un archivo solo lee los hilos una vez, por la barra de mensaje: a quién se le puede escribir)
if (soloArchivo) { montarSoloArchivo(soloArchivo); void modelo.sondear(false, true).catch(() => undefined); }
else mostrar((retomar ? retomar.que === 'compartir' : compartiendo) ? 'compartir' : 'dashboard');
// `?abrir=<dirección>` (`hilo:Secretaría`, `tarea:T84`, `pestana:calendario`): la página abre eso al cargar, en vez del dashboard o la lista. Un
// hilo, en el celular, en su conversación (donde la barra de mensaje le escribe), con «◀ hilos» de vuelta a la lista.
// Espera a la primera lectura de los hilos: hasta entonces no se sabe dónde vive
// `/pestana/<nombre>/`: una pestaña sola, instalada como su propia app (api_web; indice.html le saca la cabecera y la
// lista): esa pestaña al cargar
const soloPestana = /^\/pestana\/([^/]+)\/?$/.exec(location.pathname)?.[1];
const abrirAlCargar = compartiendo ? '' : soloPestana ? `pestana:${decodeURIComponent(soloPestana)}`
    : (new URLSearchParams(location.search).get('abrir') ?? '').trim();
// en el celular se empieza eligiendo el mundo o, si no hay entre quiénes, por la lista (o donde se estaba al recargar)
if (angosto() && !soloArchivo && (retomar ? retomar.lista || retomar.mundos : !compartiendo && (!abrirAlCargar || pideMundos))) {
    ponerLado(retomar?.lista ? 'lista' : parteEnMundos() ? 'mundos' : 'lista');
    alSaberMundos = !retomar;
    window.addEventListener('pointerdown', () => { alSaberMundos = false; }, { capture: true, once: true });
}
// el dashboard, en la pestaña que se miraba
if (retomar?.que === 'dashboard' && !retomar.lista && !retomar.mundos && retomar.pestana) {
    void (retomar.pestana === 'config' ? hoy.irAPestana('config') : hoy.irAPestanaNombrada(retomar.pestana, true));
}

/** Cuando ya llegaron los mundos (web/mundo.ts). */
const mundosSabidos = () => new Promise<void>(listo => {
    const ver = () => { if (mundo.conocidos()) listo(); else setTimeout(ver, 50); };
    ver();
});
/** Si el hilo o el agente de `?abrir=` está archivado o ya no existe, qué decir. Lo que no se pudo preguntar no es «no
 *  existe»: se abre igual, y su vista dice la falla. */
async function yaNoEsta(p: { tipo: string; id: string; maquina: string }): Promise<alCargar.Falta | undefined> {
    if (modelo.error || !p.id) return undefined;
    if (p.tipo === 'hilo' && modelo.hilos.some(h => h.nombre === p.id && !h.archivado) && (!p.maquina || p.maquina === modelo.aqui)) return undefined;
    await otras();
    const a = alCargar.archivado(p, modelo.aqui, modelo.hilos, barra.otras);
    if (a) return a;
    const r = await cli.objeto(abrirAlCargar);
    return r.estado === 404 ? alCargar.noExiste(p) : undefined;
}

/** El visor de un archivo como la página entera (`/ver?ruta=…`): en una vista propia, no en una ventana encima de otra
 *  cosa; sin ✕ (no hay a qué volver: se cierra la pestaña), y con «‹» entre los archivos que se abran desde él. */
function montarSoloArchivo(ruta: string): void {
    document.body.classList.add('solo-archivo', 'en-detalle');
    document.body.classList.remove('en-lista');
    const f = nuevaVista('ver');
    f.innerHTML = visor.ESQUELETO;
    for (const x of vistas()) x.hidden = x !== f;
    const el = f.querySelector<HTMLElement>('.v-documento')!;
    void visor.montar(el, '', ruta, ui.markdown);
    const nombre = ruta.slice(ruta.lastIndexOf('/') + 1) || ruta;
    document.title = `${nombre} · telar`;
    el.querySelector<HTMLElement>('.doc-cuerpo')?.focus({ preventScroll: true });
}

// deuda: las casillas de un documento que alguien edita a mano (o que trae un `git pull`) y lo que cambia en un calendario
// o un correo no se numeran; las primeras se releen del disco cada minuto y los otros cada cinco (dia.ts, CADA_RED)
setInterval(() => { if (hoy.panel && !document.hidden && actual === 'dashboard') void hoy.actualizar(); }, 60 * 1000);
// al volver a la pestaña, el dashboard se pone al día (lo que pasó mientras no se miraba)
document.addEventListener('visibilitychange', () => { if (hoy.panel?.visible) void hoy.actualizar(); });
// los hilos se releen cuando su número sube (arriba). Deuda: su ficha sale de un documento que edita cualquiera y de git,
// que nadie numera; se relee cada minuto, mientras la página se mira
const sondear = async () => {
    if (!document.hidden) await modelo.sondear().catch(() => undefined);
    // sin API, cada 2 s: un reinicio de telar dura unos segundos y la lista vuelve apenas contesta
    setTimeout(sondear, modelo.error ? 2000 : 60000);
};
// la pestaña sola no espera a los hilos: se abre ya, sin pasar por la de partida
if (soloPestana) void hoy.irAPestanaNombrada(decodeURIComponent(soloPestana));
// recargada (un despliegue): la lista de antes, mientras llega la de ahora (cli.recordar). Un archivo solo no los usa
if (!soloArchivo) modelo.desdeRecordado();
// primero sin los documentos de cada hilo (la barra al tiro), y enseguida con ellos
if (!soloArchivo) void modelo.sondear(false, true).catch(() => undefined).then(async () => {
    hilosLeidos();
    // recargada viendo un hilo (o un archivo, un objeto): ese, en la vista que tenía
    if (retomar) {
        const q = retomar.que;
        if (retomar.lista || retomar.mundos || q === 'dashboard' || q === 'compartir') return;
        // un hilo de aquí que ya no está (se cerró del todo mientras tanto): el dashboard, como al abrirla
        if (esHilo(q) && !q.startsWith('rem:') && !modelo.error && !modelo.hilos.some(h => h.nombre === q)) return;
        if (retomar.como && esHilo(q)) modo[q] = retomar.como;
        mostrar(q);
        return;
    }
    if (!abrirAlCargar || soloPestana) return;
    // en un laptop, la ventana de mundos; en el teléfono ya se ve
    if (pideMundos) { if (!angosto()) { await conTope(mundosSabidos()); void mundosVentana.abrir(opcionesMundos); } return; }
    const partes = partirDireccion(abrirAlCargar);
    // con quién se habla depende del mundo puesto, y su hilo puede vivir en otra máquina: hasta saber los dos (y con un
    // tope, por si uno no llega), no se decide
    if (partes.tipo === 'interlocutor') await sabido();
    // uno que ya no está: se dice, y queda la vista normal (web/al-cargar.ts)
    const falta = partes.tipo === 'interlocutor' ? abrirInterlocutor(partes.id)
        : ['hilo', 'agente'].includes(partes.tipo) ? await yaNoEsta(partes) : '';
    if (falta) {
        if (angosto()) ponerLado(parteEnMundos() ? 'mundos' : 'lista');
        barraUnica.alDia();
        const { dice, ver } = typeof falta === 'string' ? { dice: falta, ver: '' } : { ver: '', ...falta };
        // una ventana y no un aviso que se va solo: es lo que contesta a lo que se abrió, y el modo puede callar los avisos.
        // (sin esperarla: la página sigue leyendo)
        void ui.aviso(dice, ver ? 'ver su conversación' : 'entendido').then(b => { if (b && ver) mostrar(ver); });
        return;
    }
    if (partes.tipo === 'interlocutor') return;
    // un hilo dormido o archivado se muestra sin retomarlo (su conversación, con «retomar»): cargar la página no
    // levanta su agente
    const { tipo, id, maquina } = partes;
    const dormido = tipo === 'hilo' && modelo.hilos.find(x => x.nombre === id && (!maquina || maquina === modelo.aqui || x.remoto === maquina));
    if (dormido && (!dormido.vivo || dormido.archivado)) { mostrar(id); return; }
    // un hilo que la lista no tiene (o algo que no es de los de siempre): la vista del objeto, que dice si existe
    if (!abrirDireccion(abrirAlCargar)) mostrar(`obj:${abrirAlCargar}`);
}).catch(e => console.error(e)).then(() => modelo.sondear(true).catch(() => undefined)).then(sondear);
