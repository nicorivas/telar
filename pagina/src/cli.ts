// La frontera con telar. Todo lo que la página sabe del mundo entra por aquí: la API de `telar serve`
// (`/api`, detrás de la llave de la página).
//
// Regla dura: los datos salen de la API y de ningún otro lado. No se lee un archivo de estado, no se
// llama al multiplexor, no se adivina una ruta. Si telar no lo sabe decir, la vista lo dice vacío y
// explica por qué. Así la página no se entera de dónde vive el estado ni de qué multiplexor hay debajo,
// y no se rompe cuando eso cambie.
//
// Las formas del JSON de abajo son las de `docs/contratos.md`; lo que no esté declarado
// ahí se lee como opcional, para que una versión más nueva de telar no tire la vista.

import { esAbsoluta, unir } from './rutas';
import type { Operando } from './componentes/operando';
import type { Trabajo } from './componentes/trabajo';
import type { Hecho, Pendiente } from './web/alcance';
import * as cambiosNumerados from './web/cambios';
import type { DeBandeja } from './vistas/hilos-bandeja';
import type { RepoAlla, RepoPendiente } from './web/mudanza-texto';

/** Lo que devuelve una orden que no tiene JSON propio: si salió bien, y su salida o su error. */
export interface Salida { ok: boolean; codigo: number; out: string; err: string }

/** Una respuesta de la API: los datos, o el motivo por el que no llegaron (y, con el motivo, lo demás que
 *  traiga la respuesta: la salida de lo que falló). */
/** Lo que respondió la API: los datos, o el error (con el código HTTP en `estado`, si llegó a responder). `numeros`: hasta
 *  dónde iba cada colección al leer (web/cambios.ts), en las lecturas que lo dicen. */
/** `sinRespuesta`: telar no respondió (la red, o se pasó de tiempo), que no es lo mismo que responder con un error. */
export interface Respuesta<T> { datos?: T; error?: string; cuerpo?: Record<string, unknown>; estado?: number; numeros?: cambiosNumerados.Numeros; sinRespuesta?: 'tiempo' | 'red' }

/** Por qué no se pudo una lectura que nadie acaba de pedir, para la pantalla que la muestra: lo que dijo telar. Vacío si se
 *  leyó, y si telar no respondió: eso lo dice la franja de avisos, una vez (web/vigia.ts, web/tarda.ts). Lo que responde a
 *  algo que la persona acaba de hacer (guardar, mandar, abrir) usa `error`, que lo dice siempre. */
export const motivo = (r: Respuesta<unknown>, si = 'telar no contestó'): string =>
    r.datos !== undefined || r.sinRespuesta ? '' : r.error ?? si;

/** cada cuánto insiste una lectura que telar no respondió */
export const REINTENTO = 10000;

/** Una lectura que insiste sola: si telar no responde, otra vez a los REINTENTO ms mientras `sigue()` (la pantalla que la
 *  pidió se ve todavía). Así «leyendo…» es cierto aunque no se diga el error. Lo que llega, cada vez, a `recibir`. Espera
 *  solo la primera. */
export async function insistir<T>(leer: () => Promise<Respuesta<T>>, sigue: () => boolean, recibir: (r: Respuesta<T>) => void | Promise<void>): Promise<void> {
    const r = await leer();
    if (r.sinRespuesta) setTimeout(() => { if (sigue()) void insistir(leer, sigue, recibir); }, REINTENTO);
    await recibir(r);
}

type AlLeer = (ruta: string, sinRespuesta?: 'tiempo' | 'red') => void;
const alLeer = new Set<AlLeer>();
/** Saber cómo le fue a cada lectura (GET): su ruta, sin lo de después de «?», y si telar no respondió. Devuelve cómo dejar
 *  de escuchar. */
export function alLeerse(f: AlLeer): () => void { alLeer.add(f); return () => { alLeer.delete(f); }; }

/** Saber qué commits lanzó un pedido que cambió algo (sus marcas, `X-Telar-Commits`): terminan después de la respuesta, y
 *  web/solo-aqui.ts pregunta cómo quedaron. */
let alCommitear: (marcas: string[]) => void = () => {};
export function alCommitearse(f: (marcas: string[]) => void): void { alCommitear = f; }

// ───────────────────────── la API (`telar serve`) ─────────────────────────

/** Un pedido a la API. Una ruta que la API no tiene (un telar más viejo que la página) se dice así, como
 *  un error: no hay otro camino por el que pedirlo. El cuerpo va como JSON; un FormData, como multipart (el
 *  navegador pone el tipo, con su separador). */
async function aServe<T>(metodo: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', ruta: string, timeout: number, cuerpo?: unknown): Promise<Respuesta<T>> {
    if (metodo !== 'GET') cambios++;
    if (metodo !== 'GET' || !esPesada(ruta)) return await pedir<T>(metodo, ruta, timeout, cuerpo);
    // con lugar, sale ahora mismo (sin esperar ni una vuelta): solo espera si ya van PESADAS
    if (pesadasEnCurso < PESADAS) pesadasEnCurso++;
    else await new Promise<void>(resolver => esperanTurno.push(resolver));
    try {
        return await pedir<T>(metodo, ruta, timeout, cuerpo);
    } finally {
        // el lugar pasa al siguiente que espera, o queda libre
        const siguiente = esperanTurno.shift();
        if (siguiente) siguiente();
        else pesadasEnCurso--;
    }
}

// ── lo pesado no tapa lo esencial ──
//
// El navegador abre como mucho seis conexiones a la página (HTTP/1.1), entre todas sus pestañas; los avisos
// (`/eventos`) van por un WebSocket, que no cuenta ahí (web/eventos.ts). Al
// abrirla salían juntos el día, las esperas, los bloques, los proyectos…, que tardan segundos cada uno: la lista de
// hilos y la configuración esperaban en la cola del navegador detrás de ellos, y la barra decía «leyendo los hilos…»
// (26-nov-2026: 2,4 s en la cola para un pedido que el servidor contestaba en 0,4). Lo pesado va de a PESADAS a la vez
// (los demás esperan su turno, en orden): siempre quedan conexiones para lo que la página necesita para dibujarse.

/** cuántos pedidos pesados van a la vez en una pestaña: quedan tres conexiones libres para lo demás */
export const PESADAS = 3;
/** las rutas que tardan (consultan proveedores, otras máquinas o leen el repositorio entero): la ruta sin lo de después
 *  de «?». Lo que se pide con un clic (el detalle de un ítem, la ficha de una tarea) no entra: va al tiro */
const PESADA = /^\/(hoy|proyectos|pendientes|esperas|periodicos|fechas|ventanas|agentes|objetos\/[a-z][\w-]*:|personas|alojamiento|notas|modulos\/catalogo|bloques\/[^/]+|resultados\/[^/]+(\/visto)?|secciones\/[^/]+|apps\/[^/]+|configurar\/[^/]+|equipo\/bandeja)$/;
export const esPesada = (ruta: string): boolean => PESADA.test(ruta.split('?')[0]);
let pesadasEnCurso = 0;
const esperanTurno: (() => void)[] = [];

/** cuántos pedidos que cambian algo salieron desde que cargó la página: lo que se compartía antes ya no sirve */
let cambios = 0;

async function pedir<T>(metodo: string, ruta: string, timeout: number, cuerpo?: unknown): Promise<Respuesta<T>> {
    let r: Response;
    const formulario = cuerpo instanceof FormData;
    try {
        r = await fetch(`/api${ruta}`, {
            method: metodo, cache: 'no-store', signal: AbortSignal.timeout(timeout),
            headers: cuerpo === undefined || formulario ? {} : { 'Content-Type': 'application/json' },
            body: cuerpo === undefined ? undefined : formulario ? cuerpo : JSON.stringify(cuerpo),
        });
    } catch (e) {
        const sinRespuesta = (e as Error).name === 'TimeoutError' ? 'tiempo' : 'red';
        if (metodo === 'GET') for (const f of alLeer) f(ruta.split('?')[0], sinRespuesta);
        return { error: `la API no respondió: ${(e as Error).message}`, sinRespuesta };
    }
    if (metodo === 'GET') for (const f of alLeer) f(ruta.split('?')[0]);
    let json: unknown;
    try { json = await r.json(); } catch { json = undefined; }
    const detalle = (json as { detail?: unknown } | undefined)?.detail;
    // hasta dónde iba cada colección (web/cambios.ts): quien muestra lo leído lo guarda, y lo que la página hizo ya cuenta
    const numeros = cambiosNumerados.deCabecera(r.headers?.get('X-Telar-Cambios'));
    cambiosNumerados.ver(numeros);
    const marcas = r.headers?.get('X-Telar-Commits');
    if (marcas) alCommitear(marcas.split(','));
    if (r.ok && json !== undefined) return { datos: json as T, ...(numeros ? { numeros } : {}) };
    if (r.status === 404 && detalle === 'Not Found') return { error: faltaEnLaApi(`${metodo} ${ruta.split('?')[0]}`) };
    return { error: typeof detalle === 'string' ? detalle : `la API respondió ${r.status}`, estado: r.status,
        ...(json && typeof json === 'object' ? { cuerpo: json as Record<string, unknown> } : {}) };
}

/** Lo que la página pide y la API de este telar no tiene. */
const faltaEnLaApi = (que: string) => `falta en la API: ${que} (¿un telar más viejo que la página?)`;
const deServe = <T>(ruta: string, timeout: number) => aServe<T>('GET', ruta, timeout);

// ───────────────────────── las formas del JSON (docs/contratos.md) ─────────────────────────

export interface JsonPendiente {
    texto: string; hecho: boolean; en_curso: boolean; id: string; origen: string;
    ref?: string; hilo?: string;
}

export interface JsonFicha {
    documento: string; relativo: string; titulo: string; estado: string;
    /** el nombre para mostrar, según la `etiqueta` del perfil; vacío si no hay */
    etiqueta?: string;
    pendientes: JsonPendiente[]; secciones: Record<string, unknown>;
    leida: string | null; nota: string; vacia: boolean;
}

/** La unidad a la que pertenece un hilo (telar.hilo_proyecto): `tipo`, el del perfil («obra», «idea»…); `icono`, el nombre
 *  (web/iconos.ts) del de su tipo en la pantalla de proyectos; `mundo`, el de su carpeta (sin `[mundos]`, no viene). */
export interface JsonProyectoDeHilo { ruta: string; nombre: string; tipo: string; icono: string; mundo?: string }

export interface JsonHilo {
    id: string; nombre: string; vivo: boolean; activo: boolean; archivado: boolean;
    /** su dirección (`hilo:Faro`; `hilo:Faro@telar` si su agente vive en otra máquina) */
    direccion?: string;
    /** si las otras personas del bus lo ven en su directorio (EQUIPO); por defecto, no */
    publico?: boolean;
    /** sus etiquetas («trabajo», «personal»): los modos filtran la lista por ellas (`telar hilo etiquetas`) */
    etiquetas?: string[];
    /** el hilo del que cuelga (`telar hilo padre`, o el que lo abrió, salvo que se haya soltado); "" si de ninguno */
    padre?: string;
    /** el agente residente del que es (su carpeta) y su ícono; "" si no es de ninguno */
    agente?: string; icono?: string;
    /** quién lo abrió, si no fue la persona: el hilo (o el periódico) que lo abrió, y su agente y su ícono si era de uno */
    abierto_por?: { por: string; agente?: string; icono?: string; cuando?: string } | null;
    vinculado: boolean; ruta: string; relativa: string; arquetipo: string;
    /** su carpeta para mostrarla (telar `ruta_legible`): la relativa a la raíz, la raíz o la ruta con «~»; nunca «.» ni
     *  «..»; "" si no se sabe (un telar de antes no la manda) */
    lugar?: string;
    prioridad: number | null; atencion: string; visto: string | null; tiempo: number;
    /** desde cuándo está en ese semáforo: lo último que hizo su agente */
    atencion_desde?: string | null;
    /** la última vez que se le pidió algo a su agente (un prompt, un encargo): su «última modificación» */
    actividad?: string | null;
    /** terminó y la persona no lo ha mirado desde entonces: te espera, como «espera» */
    sin_ver?: boolean;
    /** dónde va en la bandeja de la barra y por qué (telar.bandeja), con sus `decisiones` si espera por una; un telar de
     *  antes no lo manda, o lo manda sin `decisiones` */
    bandeja?: DeBandeja | null;
    sesiones: string[]; ficha?: JsonFicha | null;
    /** dónde vive su agente: "" aquí, el nombre de un [remotos], o "?" si es remoto sin saber adónde */
    remoto?: string;
    /** uno archivado aquí que el bus dice de otra máquina (su conversación vive allá): cuál. Retomarlo va allá, o con
     *  ella apagada se sigue aquí desde la copia de aquí (telar.seguir); "" si es de aquí */
    dueno?: string;
    /** su rama propia, si es un hijo que trabaja en su worktree (`telar hilo hijo --rama`): la fusiona su padre */
    rama?: { rama: string; base: string; ruta: string } | null;
    /** si puede ser el hilo de la unidad de su carpeta (telar.hilo_unidad): no un hijo, ni uno con rama, efímero o de un agente */
    de_unidad?: boolean;
    /** si espera a la persona, qué pide y de qué clase (`permiso`, `pregunta`, `confiar`: detenido en la pregunta de
     *  Claude Code de confiar en una carpeta, antes de arrancar), si se sabe; null si no */
    espera?: { clase: string; pide: string } | null;
    /** si duerme (telar.dormir): su agente se cerró por estar quieto y su ventana espera; abrirlo no lo despierta. `desde`,
     *  hora local ISO («" "» si duerme en otra máquina y no se sabe); `porque`, lo que dice su ventana («llevaba 30 min sin
     *  actividad», «lo pidieron»; "" o sin venir si no se sabe); `cede`, la máquina adonde se está yendo (telar.mudanza: no
     *  despierta aquí). null si no duerme */
    dormido?: { desde: string; conversacion: string; porque?: string; cede?: string } | null;
    /** la ventana de aquí de uno de otra máquina (`remoto`) que está fuera de línea (telar.alcance): `false`, y su atención
     *  y si duerme son de antes de que se fuera; sin eso, no viene */
    alcanzable?: boolean;
    /** desde cuándo está fuera de línea su máquina (ISO), con `alcanzable: false` */
    fuera_de_linea_desde?: string;
    /** cuántas notas tiene a la vista y cuántas de un hilo o un agente no vio la persona (telar.notas_hilo,
     *  web/notas-hilo.ts): la pestaña y la fila lo dicen */
    notas?: number;
    notas_nuevas?: number;
    /** lo mismo que `notas`, con su nombre de antes (un telar más viejo dice solo esto) */
    borradores?: number;
    /** la parte de la vida a la que pertenece (`[mundos]`): por sus etiquetas, su carpeta, su agente o su padre; "" sin
     *  clasificar. Sin `[mundos]` no viene */
    mundo?: string;
    /** de qué unidad es: la de su carpeta o la del hilo del que cuelga; null si de ninguna. Un telar de antes no lo manda */
    proyecto?: JsonProyectoDeHilo | null;
    /** si no es de ninguna y debería (no uno de un agente, ni efímero mientras corre, ni archivado): va en «sin proyecto» */
    sin_proyecto?: boolean;
    /** la unidad que telar propone para él cuando duda, y por qué; null o sin venir si ninguna */
    propuesta?: { unidad: string; motivo: string } | null;
    /** si telar está operando su terminal por su cuenta (telar.rotacion: un /relevo, una rotación de residente): qué, en qué
     *  paso y desde cuándo (componentes/operando.ts); null si no. Mientras, su barra lo dice en vez de sus botones */
    operando?: Operando | null;
}

export interface JsonHilos {
    sesion: string; viva: boolean; raiz: string; multiplexor: string;
    /** tmux está y no se lo ve (telar.mux.base.Ciego): por qué; "" si se lo ve */
    ciego?: string;
    aviso: string; orden: string; hilos: JsonHilo[];
    /** los pids de las terminales que muestran la sesión (vacío si no se sabe) */
    clientes?: number[];
    /** tarea → el hilo que la tiene en sus manos y en qué va (telar.trabajos); un telar de antes no lo manda */
    trabajos?: Record<string, Trabajo>;
}

export interface JsonAccion {
    nombre: string; descripcion: string; tecla: string; donde: string; confirmar: boolean;
}

export interface JsonFichaOrden {
    hilo: JsonHilo; seguro: boolean; acciones: JsonAccion[]; perfil: string;
}

/** Lo que la persona respondió a una invitación del calendario; vacío si no aplica (un evento propio, uno que organiza
 *  ella) o si el calendario no dice quién es ella. */
export type RespuestaInvitacion = '' | 'aceptada' | 'rechazada' | 'tentativa' | 'sin_responder';

/** `por`: «sesión en 3 días»; `fecha`, su id en `telar fechas`; `dia` y `titulo`, los del evento. */
export interface JsonSube { por: string; fecha: string; dia: string; titulo: string }

/** Una fila de `telar hoy` (y de `pendientesRepo`): una tarea que es una casilla de un documento, o lo que
 *  aportó un proveedor, ya enrutado al hilo donde se trabaja. `ref` es con lo que se agarra
 *  (`faro:2`, o la referencia estable del proveedor). */
export interface JsonFila {
    texto: string; hecho: boolean; en_curso: boolean; id: string; origen: string;
    ref: string; hilo: string; ruta: string; proveedor: string;
    /** su dirección (`tarea:T84`; una casilla, `tarea:c-1a2b3c`), si la tiene: la de su entidad (`telar objeto`) */
    direccion?: string;
    cuando: string | null; url: string;
    /** lo último que dejó un agente que la trabajó solo: «preparado 2026-09-25» */
    avance?: string;
    /** de una tarea de la persona, por qué no la hace un agente: la categoría y su detalle («pago · la patente») */
    impedimento?: string;
    /** la decisión que espera (`pregunta:…`); vacío si ninguna */
    decision?: string;
    /** su proveedor da ficha (`tarea`, abajo): un clic la abre en vez de ir al hilo */
    ficha?: boolean;
    /** de una que vive en la carpeta de lo suyo, cuál: de ahí salen su unidad y su mundo, y cambiarlos es mudarla (`mover`) */
    carpeta?: string;
    /** los ids que tuvo antes de mudarse, si se mudó: por ellos se la sigue nombrando */
    antes?: string[];
    /** su mundo de `[mundos]` (el que dice la tarea, el de su proyecto o el de la carpeta de su documento); "" sin
     *  clasificar; sin `[mundos]`, no viene o viene "". Las listas filtran por él, y con un mundo puesto, la página muestra lo suyo y lo sin clasificar (web/mundo.ts) */
    mundo?: string;
    /** si es de la persona de esta máquina («mías»): tiene un impedimento que le toca, o espera una decisión suya
     *  (telar.mias). Una casilla no lo trae: no lo es */
    mia?: boolean;
    /** el día (AAAA-MM-DD) desde el que pide atención, si lo dice (el `desde` de la tarea): hasta entonces va en `proximas` */
    aparece?: string;
    /** está en «algún día» */
    algun_dia?: boolean;
    /** de una próxima, si será de la persona el día que aparezca: hasta ese día no lo es (`mia`) */
    sera_mia?: boolean;
    /** se cerró por deducción y nadie lo ha confirmado: cómo quedó, su línea de cierre y qué día. Va en `cierres`, hecha */
    cierre?: { como: string; razon: string; fecha: string };
    /** quién puede moverla hoy, si se sabe: «agente», «persona» (la de aquí u otra: `mia`), «tercero» o «nadie» */
    quien_la_tiene?: string;
    /** de qué nace, si no es de lo de siempre: «cadencia», del ritmo de su proyecto (`clase` es la del ítem) */
    clase_tarea?: string;
    /** por qué su `prioridad` subió sola (telar.se_acerca), si subió: el evento del que cuelga se acerca. Su archivo dice P2 */
    sube?: JsonSube;
    /** los ids de las fechas que prepara (telar.cobertura): los que nombra una de cadencia */
    prepara?: string[];
    /** quién la hace; vacío, no lo dice. En una casilla de un documento: lo que dice su línea o, si no
     *  dice, el `responsable:` de su documento (`dueno_de`) */
    dueno?: string;
    /** de dónde salió `dueno`. En una casilla de un documento: «linea», «documento» (lo heredó del `responsable:` de su
     *  documento) o «». En una tarea que no lo dice, «unidad»: es el responsable de su unidad. El heredado se ve tenue */
    dueno_de?: string;
    /** de una tarea de una unidad con un responsable que heredan las suyas (telar.herencia): quién es, si el dueño de la tarea es
     *  otro (`difiere`) y si ese responsable tiene un conflicto sin resolver con su otra fuente */
    unidad?: JsonDeSuUnidad;
    /** de una casilla de un documento, por qué no cumple el formato («no dice de quién es», «copia la tarea T620»); «» si
     *  lo cumple. Un telar de antes no lo manda (dia.ts, `fueraDe`) */
    fuera_de_formato?: string;
    /** cuánto toma: «rapida» (media hora o menos) o «larga» (horas o días); vacío sin decir */
    tamano?: string;
    /** el color de la palabra de `avance` (verde, rojo…) */
    color?: string;
    /** si su proveedor tiene pestaña propia (un feed): no es un pendiente, va a esa pestaña */
    pestana?: string;
    /** un evento: cuándo termina, dónde, y si es de día completo */
    fin?: string; lugar?: string; todo_el_dia?: boolean; asistentes?: string[];
    /** un evento: lo que la persona respondió a la invitación */
    respuesta?: RespuestaInvitacion;
    /** «evento» o «tarea», si la trajo un proveedor */
    clase?: string;
    /** el proveedor la destaca (la más alta prioridad, o con estrella); hoy ninguna vista la lee */
    destacada?: boolean;
    /** la persona la marcó con estrella */
    estrella?: boolean;
    /** su prioridad, de 0 (P0, la más alta) a 3; null si el proveedor no la dice */
    prioridad?: number | null;
    /** las etiquetas de la tarea; «equipo» es la que la comparte con el equipo (`telar equipo`) */
    etiquetas?: string[];
    /** de un proveedor: la carpeta que la tarea dice que es su proyecto, haya o no hilo ahí */
    proyecto?: string;
    /** de un proveedor: quién la dejó («ana», «correo»…); en una pestaña de lectura, lo de la persona va primero */
    de?: string;
    /** de un proveedor: de cuándo es (AAAA-MM-DD); en una pestaña de lectura, lo más nuevo arriba */
    fecha?: string;
    /** a quién espera (sin la @), si está esperando a alguien: «tareas › esperando» la agrupa por esa persona */
    espera?: string;
    /** desde cuándo la tiene otro (AAAA-MM-DD[ HH:MM]): cuando se puso a esperar o le dieron dueño; solo en esas */
    desde?: string;
    /** lo último que le pasó, de su historia (sin las ediciones de campos sueltos); solo en las que tiene otro */
    ultimo?: { fecha: string; tipo: string; texto: string };
}

/** El responsable de la unidad de una tarea; `arquetipo`, qué es la unidad en su perfil («negocio»). */
export interface JsonDeSuUnidad { arquetipo: string; responsable: string; difiere: boolean; conflicto: boolean }

/** Lo que dejó una skill un día (`telar vista <clave> [día]`), leído de la máquina donde vive. */
export interface JsonResultado {
    ok: boolean; error?: string; aviso?: string; desde?: string;
    clave: string; nombre: string; dia: string; dias: string[];
    formato: 'json' | 'md' | ''; contenido: unknown;
    /** el nombre del archivo que se leyó (`estrategia-2026-11-16.md`), si había */
    archivo?: string;
    /** si la máquina donde vive atiende comentarios sobre un día (`[vistas.<clave>] comentar`) */
    comentable?: boolean;
}
export async function resultado(clave: string, dia = ''): Promise<Respuesta<JsonResultado>> {
    return await deServe<JsonResultado>(`/resultados/${encodeURIComponent(clave)}${dia ? `?dia=${encodeURIComponent(dia)}` : ''}`, 30000);
}

/** Una pasada de un resultado que se llena varias veces al día (`pasadas = "pulso"`, telar.pasadas: docs/contratos.md).
 *  Lo que no nombra el esquema viene igual (`[k: string]: unknown`). Cada cosa trae su `mundo`, el que resolvió telar
 *  (el de su tarea, si tiene dirección; si no, el que dijo el agente; "" sin clasificar). Lo que cambió (las tareas y los
 *  borradores) trae su causa (`JsonCausa`); lo que te espera y las vencidas sin propuesta vienen y no se muestran.
 *  Una con `modo` «suelto» es algo que un agente anotó aparte (`telar hecho`): solo `quien` y sus `hechos`. */
export interface JsonPasada {
    /** la hora local en que empezó, «2026-11-18T13:00»: única en el día, y su día (la suelta, la hora en que llegó) */
    id: string; termino?: string; modo?: 'dia' | 'noche' | 'suelto' | string; pedida?: boolean; seco?: boolean;
    /** quién lo hizo: `hilo:Faro`, `agente:<clave>`, `periodico:<nombre>` o `persona`; una pasada entera puede no decirlo */
    quien?: string;
    /** por dónde va en el registro: cuándo llegó, o su id si no se sabe. «Visto hasta esa» es por esto */
    llego?: string;
    /** lo hecho que no es una tarea ni un borrador */
    hechos?: JsonHecho[];
    /** las decisiones que planteó mientras corría, cada una como está ahora */
    decisiones?: JsonDecisionPasada[];
    /** el barrido de tareas vencidas, en números: cuántas revisó, cuántas cerró (van en `tareas.cerradas`) y cuántas siguen vivas */
    barrido?: { revisadas: number; cerradas: number; vivas: number };
    /** cuántas de sus tareas llevaba revisadas cada agente el día `hoy`, cuando llegó la pasada: la pone telar, contada como `telar
     *  barrido`. Las de antes no la traen; `fallas`, lo que no se pudo leer al contarlas */
    cobertura?: { hoy: string; duenos: { dueno: string; revisadas: number; tareas: number }[]; fallas?: string[] };
    /** la prosa de antes: solo se muestra en la que no trae `decisiones`, `hechos` ni `barrido`. Con `resumenes`, neutro
     *  (las cuentas); sin él, puede nombrar lo de cualquier mundo */
    resumen?: string;
    /** el resumen de cada mundo: se muestran los de los mundos que se ven */
    resumenes?: Record<string, string>;
    /** `error`, por qué falló (sin él, o vacío, no falló); `nota`, lo que se dice de ella sin que haya fallado */
    fuentes?: { fuente: string; llegaron: number; archivados: number; error?: string; nota?: string; mundo?: string }[];
    tareas?: { nuevas?: JsonTareaPasada[]; avanzadas?: JsonTareaPasada[]; cerradas?: JsonTareaPasada[] };
    te_esperan?: { id: string; pide: string; linea: string; peso: number; vence: string; mundo?: string }[];
    /** su `enlace` es el del borrador; el de su causa no va */
    borradores?: ({ para: string; asunto: string; enlace: string; tarea: string } & Omit<JsonCambioPasada, 'enlace'>)[];
    /** las tareas vencidas que nadie ha propuesto cerrar ni mover, por su dirección (`tarea:T405`): pulso solo las nombra */
    vencidas_sin_propuesta?: string[];
    /** el mundo de cada vencida sin propuesta, por su tarea */
    mundos_vencidas?: Record<string, string>;
    /** «ciclo» en la de un ciclo (`pasadas = "ciclo"`): una fuente que falló cuenta como novedad */
    esquema?: string;
    /** lo que revisó la validación de las tareas en un ciclo (`telar tareas validar --json`) */
    validacion_tareas?: { hallazgos?: JsonHallazgo[]; casillas?: JsonCasillaSuelta[] };
    /** los mundos de sus cosas ("" lo sin clasificar; [""] si no trae ninguna) */
    mundos?: string[];
    /** los de lo que cambió (decisiones, tareas, borradores y hechos); [] si no cambió nada */
    mundos_cambios?: string[];
    /** los mundos en que tiene algo sin ver ("" lo sin clasificar): con un mundo puesto se ve si trae de ese o "" */
    sin_ver_en?: string[];
    [k: string]: unknown;
}
/** Lo que le falta a una tarea: su archivo (o el README, si el que está mal es su índice), su id (vacío si el archivo no se
 *  llama como una tarea), qué comprobación y qué, en una frase. */
export interface JsonHallazgo { archivo: string; id: string; comprobacion: number; motivo: string; mundo?: string }
/** Una casilla abierta que no enlaza a una tarea: la carpeta, el documento, su línea (desde 1) y lo que dice. */
export interface JsonCasillaSuelta { carpeta: string; archivo: string; linea: number; texto: string; mundo?: string }
/** Una decisión que planteó una pasada, leída de su archivo al mostrarla (telar.pasadas_decisiones). `espera`: todavía se
 *  puede contestar; si no, `cierre` dice cómo terminó. La que telar no encuentra trae solo su `id`. */
export interface JsonDecisionPasada {
    /** su dirección (`pregunta:<repo>/<id>`) */
    id: string; titulo?: string; motivos?: { id: string; texto: string }[];
    tarea?: string; tarea_titulo?: string; de?: string; vence?: string; espera?: boolean;
    /** `alta`, `media` o `baja`: con la que se planteó */
    urgencia?: string;
    cierre?: Pick<JsonCerrada, 'como' | 'por' | 'de_ella' | 'cuando' | 'dicho'>;
    mundo?: string;
}
/** Lo que causó un cambio: `por` («correo de Beto Soto», «minuta del 17-nov»), la clave de su `fuente` (su ícono) y
 *  su `enlace` (una dirección o una web). Una pasada de antes de la causa no lo trae. */
export interface JsonCausa { por?: string; fuente?: string; enlace?: string }
/** Lo que lleva un cambio, además de su causa: cómo se deshace, si se puede, y su lugar en la pasada (`hechos[0]`,
 *  `tareas.nuevas[2]`), con el que se pide que se deshaga. */
export interface JsonCambioPasada extends JsonCausa { deshacer?: string; cosa?: string; mundo?: string }
/** Algo hecho: sobre qué (una dirección) y qué, en una línea. */
export interface JsonHecho extends JsonCambioPasada { id: string; linea: string }
/** Una tarea en una pasada: su dirección (o lo que el agente puso, si todavía no existe), su línea, su causa y, si se cerró,
 *  cómo. */
export interface JsonTareaPasada extends JsonCambioPasada { id: string; linea: string; como?: string }
/** Hasta cuál vio: su id, su día, cuándo se marcó y por dónde va esa en el registro (`llego`). */
export interface JsonMarcaVisto { id?: string; dia?: string; cuando?: string; hasta?: string }
/** Las pasadas con algo sin ver en algún mundo, la más nueva primero (hasta 40; `total`, cuántas son; `con_cambios`, cuántas
 *  cambiaron algo; `por_mundo`, cuántas con cambios se ven con cada mundo puesto), y hasta cuál vio con ambos (`visto`) y
 *  con cada mundo (`vistos`). */
export interface JsonSinVer {
    ok: boolean; error?: string; desde?: string; clave?: string; nombre?: string; esquema?: string;
    visto?: JsonMarcaVisto; vistos?: Record<string, JsonMarcaVisto>; total?: number; con_cambios?: number; por_mundo?: Record<string, number>;
    pasadas?: JsonPasada[];
    /** en un ciclo, la última pasada que se ve con cada mundo ("" con ambos), vista o no: sin una, no se nombra */
    ultimas?: Record<string, string>;
    /** si ya hay dónde guardar lo que la persona dice de lo hecho: sin eso, sus botones no salen */
    feedback?: boolean;
}
export interface JsonVisto {
    ok: boolean; error?: string; visto?: JsonMarcaVisto; vistos?: Record<string, JsonMarcaVisto>; movio?: boolean; mundo?: string;
}
/** Las pasadas sin ver de un resultado, leídas donde viven (`telar vista <clave> --sin-ver`). */
export async function pasadasSinVer(clave: string): Promise<Respuesta<JsonSinVer>> {
    return await deServe<JsonSinVer>(`/resultados/${encodeURIComponent(clave)}/visto`, 20000);
}
/** Las pasadas de un día (AAAA-MM-DD), vistas o no, la más nueva primero, cada una como en `JsonSinVer` (`sin_ver_en`
 *  vacío: ya vista en todos sus mundos); `dias`, los que hay, el más nuevo primero. */
export interface JsonDelDia {
    ok: boolean; error?: string; desde?: string; clave?: string; nombre?: string; esquema?: string;
    dia?: string; dias?: string[]; visto?: JsonMarcaVisto; vistos?: Record<string, JsonMarcaVisto>;
    pasadas?: JsonPasada[]; feedback?: boolean;
}
/** Las pasadas de un día (vacío: el último que hay), donde viven: para volver a ver las que ya se vieron. No marca nada. */
export async function pasadasDelDia(clave: string, dia = ''): Promise<Respuesta<JsonDelDia>> {
    return await deServe<JsonDelDia>(`/resultados/${encodeURIComponent(clave)}/pasadas${dia ? `?dia=${encodeURIComponent(dia)}` : ''}`, 20000);
}
/** Marcarlas vistas hasta `id` (vacío: hasta la más nueva), donde viven (`telar vista <clave> --visto`): con `mundo`,
 *  lo de ese mundo y lo sin clasificar; sin él (ambos), todo. */
export async function marcarVisto(clave: string, id: string, mundo = ''): Promise<Respuesta<JsonVisto>> {
    return await aServe<JsonVisto>('POST', `/resultados/${encodeURIComponent(clave)}/visto`, 20000, mundo ? { id, mundo } : { id });
}

/** Pedirle a quien hizo algo que lo deshaga: un mensaje de la persona a su hilo o su agente. `cosa`, su lugar en la pasada
 *  `id`. `sin_despertar` y `en_cola`, si no lo va a leer ahora. */
export interface JsonPedido { quien?: string; para?: string; id?: string; estado?: string; motivo?: string; sin_despertar?: string; en_cola?: string }
export async function deshacerHecho(clave: string, id: string, cosa: string): Promise<Respuesta<JsonPedido>> {
    return await aServe<JsonPedido>('POST', `/resultados/${encodeURIComponent(clave)}/deshacer`, 60000, { id, cosa });
}
/** Dónde quedó lo que dijo: la dirección del documento de criterios (vacío: no quedó), si quedó en la historia de la tarea y
 *  si le llegó el aviso a quien lo hizo; `nota`, lo que no se pudo. */
export interface JsonFeedback { feedback?: string; criterios?: string; historia?: boolean; aviso?: boolean; nota?: string }
/** Lo que la persona dice de algo hecho: un juicio (`debiste-preguntar`, `no-hacia-falta`), con sus palabras, o los dos. */
export async function feedbackHecho(clave: string, id: string, cosa: string, juicio: string, texto = ''): Promise<Respuesta<JsonFeedback>> {
    return await aServe<JsonFeedback>('POST', `/resultados/${encodeURIComponent(clave)}/feedback`, 20000, { id, cosa, juicio, texto });
}

/** Un mensaje que escribe la persona desde otra parte (el panel) a un hilo de cualquier máquina, por
 *  el bus: le llega como suyo (`telar mensaje <hilo> - --tipo persona`). */
export const escribirComoPersona = async (hilo: string, texto: string, de: string) => {
    const r = await aServe<{ ok?: boolean; id?: string; error?: string }>('POST', '/mensajes', 30000, { para: hilo, texto, tipo: 'persona', de });
    return r.error ? { error: r.error } : { ok: true, id: r.datos?.id };
};

/** Las fotos de los hilos de otras máquinas que llegaron aquí (`telar espejo ver`), con lo que espera en cola para cada
 *  una y lo que se hizo de esa cola (telar.alcance). `al_dia`: el nodo de aquí está al día con el bus, así que una foto
 *  vieja quiere decir que su máquina se fue. */
export interface JsonEspejo { nombre: string; en_linea: boolean; edad: number | null; error?: string; hilos: { nombre: string; atencion?: string; vivo?: boolean; relativa?: string; prioridad?: number | null; resumen?: string; remoto?: string; mundo?: string }[];
    /** sus archivados, con lo poco que viaja de cada uno (un telar de antes no los manda) */
    archivados?: { nombre: string; relativa?: string; etiquetas?: string[]; padre?: string; agente?: string; prioridad?: number | null;
        visto?: string; actividad?: string; mundo?: string }[];
    cola?: Pendiente[]; hechos?: Hecho[] }
export const espejos = async () => await deServe<{ espejos: JsonEspejo[]; al_dia?: boolean }>('/espejos', 15000);

/** Una nota sobre un evento del día (`telar evento`). */
export interface JsonNota { de: string; texto: string; creado: string }
export interface JsonNotas {
    ok: boolean; error?: string; aviso?: string; dia: string;
    eventos: Record<string, { titulo: string; inicio: string; notas: JsonNota[] }>;
}
export const notasEventos = async (dia = '') => await deServe<JsonNotas>(`/notas${dia ? `?dia=${encodeURIComponent(dia)}` : ''}`, 30000);
/** `de`: quién la escribe, la persona de esta máquina (`yo.persona` del dashboard). */
export const notaEvento = async (evento: string, texto: string, titulo: string, inicio: string, dia = '', de = '') =>
    await aServe<{ ok: boolean; error?: string }>('POST', '/notas', 30000, { evento, texto, de, titulo, inicio, dia });

/** El día. La agenda es `null` cuando no se consultó a nadie (`--local`) o cuando no hay
 *  ningún proveedor declarado: son dos silencios distintos, y los dos se dicen. */
export interface JsonHoy {
    ahora: string; dia: string; fecha: string; semana: number; local: boolean;
    agenda: JsonFila[] | null;
    atencion: JsonHilo[];
    pendientes: JsonFila[];
    /** las que todavía no toca mostrar (`aparece`); un telar de antes no las manda */
    proximas?: JsonFila[];
    /** las que están en «algún día»: las listas las cuentan al pie */
    algun_dia?: JsonFila[];
    /** las que se cerraron por deducción y nadie ha confirmado (`cierre`); un telar de antes no las manda */
    cierres?: JsonFila[];
    tiempo: { total: number; hilos: Record<string, number> };
    proveedores: { declarados: string[]; fallas: string[] };
}

/** Un proyecto del que podría ser una reunión, con por qué (`POST /reunion` con `preguntar`). */
export interface JsonCandidato { ruta: string; nombre: string; puntaje: number; motivos: string[] }

export interface JsonReunion {
    hilo: string; proyecto: string; mensaje: string; hecho: string;
    candidatos?: JsonCandidato[]; gestion?: string; destino?: string; recordado?: boolean;
}
/** Preparar o hacer la minuta de una reunión (telar.servicios.reuniones). Con `preguntar`, si no se sabe de qué
 *  proyecto es, no hace nada y devuelve los candidatos (`hecho: "preguntar"`); `proyecto` es la elección. */
export const reunion = (titulo: string, hora: string, enlace = '', evento = '',
    opciones: { asistentes?: string[]; proyecto?: string; preguntar?: boolean; donde?: boolean } = {}) =>
    aServe<JsonReunion>('POST', '/reunion', 60000, { titulo, hora, enlace, evento, asistentes: opciones.asistentes ?? [],
        proyecto: opciones.proyecto ?? '', preguntar: !!opciones.preguntar, donde: !!opciones.donde });

/** Dónde quedó un archivo arrastrado a un hilo: su ruta en la máquina del hilo ('' es la de aquí). */
export interface JsonEntrada { ruta: string; maquina: string; bytes: number }
/** Un archivo arrastrado a un hilo, en la carpeta de entrada de su máquina (servicios/archivos.py, `POST
 *  /archivos/entrada`): uno de esta máquina nombrado por su ruta (se copia por ssh a la del hilo), o uno que se
 *  sube entero. Con tiempo: puede ser grande y la red, lenta. */
export const entradaPorRuta = (hilo: string, maquina: string, ruta: string) =>
    aServe<JsonEntrada>('POST', '/archivos/entrada', 10 * 60 * 1000, { hilo, maquina, ruta });
export function entradaSubida(hilo: string, maquina: string, archivo: File): Promise<Respuesta<JsonEntrada>> {
    const f = new FormData();
    f.append('hilo', hilo); f.append('maquina', maquina); f.append('archivo', archivo, archivo.name);
    return aServe<JsonEntrada>('POST', '/archivos/entrada', 10 * 60 * 1000, f);
}

/** Una unidad del perfil, tenga hilo o no (`telar proyectos --json`). */
export interface JsonProyecto {
    ruta: string; nombre: string; arquetipo: string; modificado: string | null;
    /** su hilo (telar.hilo_unidad): el abierto o, si no hay, el último usado con conversación, que se retoma; "" si no tiene */
    hilo: string; vivo: boolean;
    /** la máquina donde vive ese hilo, si es otra; "" si es de aquí */
    hilo_en?: string;
    /** si ese hilo duerme, o si está archivado: lo pone la página, de los hilos que sigue (hilo-unidad.ts) */
    hilo_dormido?: boolean; hilo_archivado?: boolean;
    /** a qué ruta se vincula su hilo, si no es la suya: el archivo de una idea */
    vinculo?: string;
    /** la clave de su tipo en la pantalla de proyectos, con tipos declarados ("" si no se lista); sin ellos, no viene */
    lista?: string;
    /** la del tipo de su carpeta, si ella dice otro en su documento */
    lista_carpeta?: string;
    /** su mundo de `[mundos]`, por su carpeta; "" sin clasificar; sin `[mundos]`, no viene */
    mundo?: string;
    /** el cliente, si el nombre lo lleva adelante («Cliente · título»); "" si no */
    cliente?: string;
    /** sin cliente, o con uno que es la casa misma (`internos` del perfil): se muestra el nombre, no el cliente */
    interno?: boolean;
    /** su estado, corto; y entero: el propio, si su documento lo dice (`estado_propio`), y si no el de su tabla de
     *  campos (el Estado, o la Etapa) */
    estado?: string; estado_completo?: string;
    /** el estado que la persona escribió en su documento (telar.estado_propio), que manda; null o sin venir si no hay */
    estado_propio?: JsonEstadoPropio | null;
    /** lo que dice su fuente sin el estado propio: viene en toda unidad cuyo arquetipo lo declara */
    estado_fuente?: JsonEstadoFuente;
    /** el plazo que la persona escribió en su documento (telar.estado_propio): su fin, desde cuándo, si calza con el de su
     *  fuente, quién es ella y qué fin dice («23-nov»); null o sin venir si no hay */
    plazo_propio?: JsonPlazoPropio | null;
    /** el plazo como lo da su fuente, sin el propio (null si no le da uno): viene en toda unidad cuyo arquetipo tiene plazo
     *  propio */
    plazo_fuente?: JsonPlazo | null;
    /** si no puede tener tareas en su carpeta, por qué: ahí no se muda ninguna. Sin venir, puede (o ningún repositorio las declara) */
    sin_tareas?: string;
    /** el área que declara su frontmatter («area: Taller»); "" si no la tiene */
    area?: string;
    /** los campos sueltos de su frontmatter, como texto (`{frontmatter:<clave>}`): con qué se agrupan y se describen las
     *  iniciativas (`agrupar_iniciativas` del modo) */
    frontmatter?: Record<string, string>;
    /** su plazo (`telar fechas`, clase plazo): de cuándo a cuándo, en qué etapa va y lo que no cuadra; null si no tiene */
    plazo?: JsonPlazo | null;
    /** lo que dicen las filas de las tablas de su documento que leen las columnas de los negocios (la de campos y la que
     *  deja su CRM: monto, etapa, probabilidad, dueño…), por su nombre sin tildes ni mayúsculas («estado en el crm»); sin
     *  venir si no tiene ninguna */
    filas?: Record<string, string>;
    /** lo que viene (de `telar fechas`, lo primero desde hoy que no está hecho ni cancelado): su próxima reunión (un día de
     *  su cronograma) y su próxima clase (una sesión de un calendario de cursos); sin venir si no tiene nada */
    proximos?: { reunion?: JsonProximo; clase?: JsonProximo };
    /** lo que pasó y nadie cerró (telar.sin_cerrar), lo más reciente primero; sin venir si no hay */
    sin_cerrar?: JsonSinCerrar[];
    /** los hitos de los próximos 14 días (telar.cobertura), en orden; sin venir si no hay */
    vienen?: JsonViene[];
    /** si es la ficha de un producto (de un arquetipo que `.telar/productos.yaml` declara), su tipo de producto, como lo
     *  llama esa declaración («servicios»); sin venir si no lo es */
    producto?: string;
    /** su dirección de objeto (`proyecto:<ruta>`) */
    direccion?: string;
    /** si su arquetipo tiene campos que se cambian (telar.campos): la versión de su documento, lo que dice cada campo y
     *  el porqué de los que no se cambian en ella */
    version?: string; valores?: Record<string, string>; bloqueados?: Record<string, string>;
    /** de cada campo en capas (telar.capas): de dónde sale lo que dice en `valores`, y su conflicto */
    capas?: Record<string, JsonCapas>;
}

/** Algo que viene en una unidad: su día (AAAA-MM-DD), su hora («10:30» o ""), su título y quién (el relator de una
 *  clase). */
export interface JsonProximo { inicio: string; hora: string; titulo: string; responsable: string }

/** Una fecha que pasó sin un hecho que la cierre: sus días, qué es («sesion»), dónde se cierra (`archivo:línea`, o el
 *  identificador de su fuente) y su enlace afuera, si tiene. */
export interface JsonSinCerrar { inicio: string; fin: string; titulo: string; clase: string; fuente: string; enlace: string }
/** Un hito, una sesión, una entrega o un evento que viene: su `id` en `telar fechas`, y la dirección de la tarea que lo prepara
 *  (`tarea`; "" si ninguna de las que ve esa máquina). */
export interface JsonViene { id: string; inicio: string; hora: string; titulo: string; clase: string; fuente: string; enlace: string; tarea: string }

/** El estado propio de una unidad: lo escrito (`valor`, `nombre`), su clase (preparacion, curso, pausa, terminada…),
 *  desde cuándo y por qué; si calza con lo que dice su fuente, quién es (`fuente`: «el PMO») y qué dice. */
export interface JsonEstadoPropio {
    valor: string; nombre: string; clase: string; desde: string; por: string;
    calza: boolean; fuente: string; dice: string;
}

/** El plazo propio de una unidad: su fin (AAAA-MM-DD), desde cuándo, si calza con el de su fuente, quién es y qué fin
 *  dice ella. */
export interface JsonPlazoPropio { fin: string; desde: string; calza: boolean; fuente: string; dice: string }

/** Lo que dice la fuente de una unidad, sin su estado propio: quién es («el PMO»), la fila Estado de su documento
 *  (corta y entera), su clase (la de su plazo, o la de esa fila), qué dice en palabras y su aviso, aunque un estado
 *  propio cerrado lo calle. */
export interface JsonEstadoFuente {
    quien: string; estado: string; completo: string; clase: string; dice: string; aviso: string;
}

/** El plazo de una unidad: el de su fuente de fechas (un gestor de proyectos, su cronograma). */
export interface JsonPlazo {
    inicio: string; fin: string;
    /** pendiente (por partir), en-curso, hecho o cancelado */
    estado: string;
    /** la etapa en palabras («desarrollo»); "" si su fuente no la dice */
    etapa?: string;
    /** cuánto avanzó, de 0 a 1; null si su fuente no lo sabe */
    avance?: number | null;
    /** lo que no cuadra («venció el 22-oct»); "" si nada */
    aviso?: string;
    /** lo que avisaba su fuente, si lo propio lo cambió (telar.estado_propio); y su fin, si hay un plazo propio, que es
     *  entonces `plazo_propio` */
    aviso_fuente?: string; fin_fuente?: string; plazo_propio?: string;
    fuente?: string; enlace?: string;
}

/** El vocabulario de estados de las iniciativas (`[iniciativas]` de la configuración). */
export interface JsonVocabulario {
    estados?: string[]; sinonimos?: Record<string, string>; clases?: Record<string, string>;
    /** lo que dice `estado_fuente` en una ficha → cómo se muestra («sheet» → «Sheet») */
    fuentes?: Record<string, string>;
}

/** Las unidades, y `areas`: el orden en que se muestran las áreas (`areas` del perfil); `fallas`, las fuentes de
 *  fechas que no contestaron al buscar los plazos; `iniciativas`, el vocabulario de sus estados. */
export type JsonProyectos = { raiz: string; proyectos: JsonProyecto[]; areas?: string[]; fallas?: string[]; iniciativas?: JsonVocabulario;
    /** los tipos de la pantalla, en el orden de sus pestañas (⚙ proyectos, telar.listas); vacío, los dice el modo (web/listas.ts) */
    listas?: JsonLista[];
    /** los campos que se cambian en las unidades de cada arquetipo (telar.campos): arquetipo → {campo: su declaración} */
    campos?: Record<string, Record<string, JsonEditable>>;
    /** los programas (telar.programas): juntan proyectos y no son uno, así que no van en `proyectos` */
    programas?: JsonPrograma[] };
/** Un tipo de la pantalla de proyectos: su clave (la que escribe una unidad que es la excepción), su nombre, su ícono y cómo
 *  se muestra. */
export interface JsonLista { clave: string; nombre: string; icono: string; forma: 'proyectos' | 'negocios' | 'iniciativas' | 'productos' }
/** Un repositorio de un producto (telar.repositorios): su nombre, su carpeta en la raíz si está aquí (`montado`), su página
 *  (`remoto`, ya como URL) y por dónde se abre. */
export interface JsonRepositorio { nombre: string; ruta: string; montado: boolean; remoto: string; abre: '' | 'carpeta' | 'remoto' }
/** Una unidad que usa un producto: lo nombra en el campo `campo` de su ficha; `tareas`, las abiertas de su carpeta (sin
 *  venir si no se pudieron contar). */
export interface JsonUsaProducto { ruta: string; direccion: string; nombre: string; campo: string; tareas?: number }
/** Una idea del backlog de un producto (`telar productos --json`). */
export interface JsonIdeaProducto { id: string; direccion: string; producto: string; titulo: string; estado: string; campos: Record<string, string>;
    /** su archivo, relativo a la raíz */
    archivo?: string;
    /** la versión de su archivo (para cambiar sus campos), su texto y la última línea de su historia; un telar de antes no los da */
    version?: string; cuerpo?: string; ultima?: string;
    /** su hilo, vinculado a su archivo, como el de un proyecto; un telar de antes no lo da */
    hilo?: string; vivo?: boolean; hilo_en?: string;
    tareas: { id: string; titulo: string; estado: string; direccion: string }[] }
/** Un producto: su ficha (una unidad, `proyecto:<ruta>`), su tipo, lo que muestra su declaración (`campos`), sus ideas, sus
 *  repositorios y lo que lo usa, por arquetipo. */
export interface JsonProducto { ruta: string; direccion: string; repo: string; arquetipo: string; tipo: string; titulo: string;
    campos: Record<string, string>; ideas: JsonIdeaProducto[]; repositorios: JsonRepositorio[]; apuntan: Record<string, JsonUsaProducto[]> }
/** Los productos y sus declaraciones (`GET /productos`): de cada una, los estados de sus ideas en su orden. */
export interface JsonProductos { declaraciones: { repo: string; arquetipo: string; nombre: string; campos: Record<string, string>;
    /** `editables`: los campos que se cambian en sus ideas (telar.campos), sin valores; un telar de antes no los da */
    ideas: { estados: string[]; backlog: string[]; tablero: string[]; editables?: Record<string, JsonEditable> } }[]; productos: JsonProducto[]; fallas: string[] }
/** Lo que se vende (`telar productos --json`): para las columnas y el detalle de la lista de productos. */
export const productos = (): Promise<Respuesta<JsonProductos>> => deServe<JsonProductos>('/productos', 30000);
/** Un periodo de una rutina (el lunes 28, la semana 53, diciembre): cuándo toca, hasta cuándo está a tiempo y cómo quedó. */
export interface JsonPeriodo { clave: string; nombre: string; toca: string; vence: string;
    estado: 'hecha' | 'saltada' | 'pausada' | 'falta' | 'pendiente' | 'futura'; hecha: string; ver: string; razon: string }
export type EstadoRutina = 'atrasada' | 'hoy' | 'semana' | 'mes' | 'trimestre' | 'aldia' | 'pausada' | 'porempezar' | 'sinprueba' | 'sincomprobar';
/** Lo que se repite, y si se hizo (telar.rutinas): lo escrito en su archivo y lo que telar calcula con su prueba. */
export interface JsonRutina { direccion: string; repo: string; slug: string; nombre: string; version: string; archivo: string; cuerpo: string;
    cada: string; cada_texto: string; quien: { tipo: 'yo' | 'persona' | 'agente'; nombre: string };
    prepara: { tipo: string; nombre: string } | null; prueba: string; prueba_texto: string; mundo: string; desde: string;
    estado: EstadoRutina; /** por qué no se comprueba */ por_que: string; atrasada_tuya: boolean; marcable: boolean;
    /** el periodo que se pide, o el próximo */ edicion: JsonPeriodo | null;
    /** la última prueba: de un día, o de `dia` a `hasta` (una semana, un mes); `ver`, la dirección donde está */
    ultima: { dia: string; hasta: string; nombre: string; ver: string } | null;
    atrasos: JsonPeriodo[]; saltada: JsonPeriodo | null; pausada: { desde: string; razon: string } | null;
    /** la tarea abierta de la edición en curso */ tarea: { id: string; titulo: string; estado: string; dueno: string; direccion: string } | null;
    periodos: JsonPeriodo[] }
/** `GET /rutinas`; `atrasadas` cuenta solo las de la persona. */
export interface JsonRutinas { hoy: string; rutinas: JsonRutina[]; atrasadas: number; cuentas: Record<string, Partial<Record<EstadoRutina, number>>>;
    declaraciones: { repo: string; carpeta: string }[]; fallas: string[] }
/** Las rutinas de todos los repositorios (`telar rutinas --json`), con los números con que se leyeron. */
export const rutinas = (): Promise<Respuesta<JsonRutinas>> => deServe<JsonRutinas>('/rutinas', 45000);
/** Una tarea del barrido (telar.barrido): de quién es y en qué terminó su última revisión. `por`, por qué va antes en una tanda. */
export interface JsonBarridoTarea { direccion: string; id: string; titulo: string; dueno: string; estado: string; prioridad: number; vence: string; desde: string;
    creada: string; mundo: string; revisada_hoy: boolean; en_curso: boolean; /** la pregunta de su última nota, si hace una */ pregunta: string;
    por: '' | 'pregunta' | 'urgente' | 'vencida';
    revision: { cuando: string; desenlace: 'avanzo' | 'nada' | 'decision'; texto: string; vuelve: string; decision: string } | null }
/** Un agente: cuántas de sus tareas se revisaron hoy y en qué terminaron, y los turnos que le quedan. */
export interface JsonBarridoDueno { dueno: string; tareas: number; revisadas: number; faltan: number; avanzaron: number; nada: number; decisiones: number;
    preguntan: number; en_curso: number; turnos: { periodico: string; quedan: number; proximo: string; falla: string } }
/** `GET /barrido`; `tareas`, desde la que hace más que no se revisa. */
export interface JsonBarrido { hoy: string; ahora: string; duenos: JsonBarridoDueno[]; tareas: JsonBarridoTarea[]; fallas: string[] }
/** Las tareas de los agentes y su revisión de cada día (`telar barrido --json`), con los números con que se leyeron. */
export const barrido = (): Promise<Respuesta<JsonBarrido>> => deServe<JsonBarrido>('/barrido', 45000);
/** Un programa: su ruta, su dirección, lo que escribe un proyecto que es suyo (`clave`, el nombre de su carpeta) y su nombre. */
export interface JsonPrograma { ruta: string; direccion: string; clave: string; nombre: string; arquetipo: string }
export async function proyectos(): Promise<Respuesta<JsonProyectos>> {
    const r = await deServe<JsonProyectos>('/proyectos', 30000);
    if (r.datos) recordar('proyectos', r.datos);
    return r;
}
/** Solo esas unidades (`proyecto:<ruta>`), como van en la lista entera: la que no viene ya no está. */
export const proyectosSolo = async (direcciones: string[]): Promise<Respuesta<JsonProyectos>> =>
    await deServe<JsonProyectos>(`/proyectos?${new URLSearchParams(direcciones.map(d => ['solo', d]))}`, 30000);
/** Los proyectos que se leyeron antes de recargar esta pestaña (`recordar`), para mostrarlos mientras se leen de nuevo. */
export const proyectosRecordados = (): JsonProyectos | undefined => recordado<JsonProyectos>('proyectos')?.valor;


/** Las casillas de los documentos de todas las unidades, tengan hilo o no (`telar objeto tarea: --lugar casilla`, sin las
 *  que tienen su archivo: rápido), como filas del día. */
export async function pendientesRepo(): Promise<Respuesta<{ pendientes: JsonFila[] }>> {
    const r = await deServe<{ objetos: JsonObjeto[] }>('/objetos/tarea:?lugar=casilla', 30000);
    return r.datos ? { ...r, datos: { pendientes: (r.datos.objetos ?? []).map(filaDeCasilla) } } : { ...r, datos: undefined };
}

/** La fila de una casilla, de su objeto. `direccion`, solo si tiene id: la de su lugar vale para el minuto siguiente. */
export function filaDeCasilla(o: JsonObjeto): JsonFila {
    const c = o.campos ?? {};
    const dice = (k: string) => String(c[k] ?? '');
    const hilo = o.enlaces?.find(x => x.startsWith('hilo:'))?.slice('hilo:'.length) ?? '';
    return {
        texto: o.titulo, hecho: o.estado === 'hecha', en_curso: !!c.en_curso, id: '', origen: dice('documento'), ref: dice('ref'),
        hilo: decodeURIComponent(hilo), ruta: dice('proyecto'), proveedor: '', direccion: c.por_lugar ? '' : o.direccion,
        cuando: c.vence ? `${dice('vence')}T00:00` : null, url: '', dueno: dice('dueno'), dueno_de: dice('dueno_de'),
        fuera_de_formato: dice('fuera_de_formato'), ...(c.mundo === undefined ? {} : { mundo: dice('mundo') }),
    };
}

/** Si una dirección es la de una casilla de un documento, y no la de una tarea con su archivo: `tarea:c-1a2b3c`, la de su
 *  lugar (`tarea:faro:2`) o una de antes (`pendiente:…`). Como `telar.direcciones.es_casilla`. */
export const esCasilla = (direccion: string): boolean => /^(pendiente:|tarea:(c-[0-9a-f]{6}(@|$)|[^@]*:))/.test(direccion);

/** La dirección de una tarea por su id o su `ref`, escapada como la escribe telar (telar.direcciones.direccion_de). */
const direccionTarea = (id: string): string => `tarea:${encodeURIComponent(id).replace(/%3A/gi, ':').replace(/%2F/gi, '/')}`;

/** `telar mensaje proyecto:…`: ir al hilo de esa unidad (`hecho`: «ya estaba»), retomarlo con su conversación («retomado»; en
 *  `maquina`, si vive en otra) o abrirle uno con el agente cargándola («abierto»). */
export const abrirProyecto = async (ruta: string) =>
    await aServe<{ hilo: string; ruta: string; mensaje: string; hecho: string; maquina?: string }>('POST', '/proyectos/abrir', 75000, { ruta });

/** De dónde sale la agenda, según `telar config --json`. La dirección iCal viene tapada. */
export interface JsonCalendario {
    tipo: string; fuente: string; publica: boolean;
    gws: boolean; gws_cuenta: string; gws_conectado: boolean;
}

/** Lo que el dashboard muestra de `[agente]`. */
export interface JsonAgenteConfig {
    nombre: string; carpeta: string; reunion: string; reunion_por_defecto: string;
    proyecto: string; proyecto_por_defecto: string;
}

/** Un atajo del dashboard que abre un hilo con el agente haciendo algo (`[atajos.m]`). `tecla` es su clave: ya no se aprieta. */
export interface JsonAtajo { tecla: string; nombre: string; mensaje: string; descripcion: string; en?: string }

/** Una sección del día que llena un comando (`[vistas.<clave>]`). */
/** `en`: "" es una pestaña propia del dashboard; «plan», arriba del plan. `tecla`: se acepta y no se usa. */
/** `en`: arriba de otra pestaña («plan»); `dentro`: una subpestaña de una de las fijas («proyectos») */
/** `atajo`: el de teclado que abre su pestaña («⌥W»: web/atajos-pestanas.ts), solo si vale; "" ninguno. */
export interface JsonBloque { clave: string; nombre: string; color: string; tecla?: string; dentro?: string; atajo?: string }

/** `telar vista <clave> --item <id>`: el detalle de un ítem (el cuerpo de un correo), al abrirlo. */
export async function bloqueItem(clave: string, id: string): Promise<Respuesta<{ texto: string }>> {
    return await deServe<{ texto: string }>(`/bloques/${encodeURIComponent(clave)}/items/${encodeURIComponent(id)}`, 70000);
}

/** `window.lienzo.pedir`: lo que la página de un módulo pide que telar haga por ella (telar.servicios.lienzos). Sin la
 *  concesión, un error con `cuerpo.permiso` (qué preguntarle a la persona). */
export async function lienzoPedir(origen: string, orden: string, datos: unknown): Promise<Respuesta<{ orden: string; datos: unknown }>> {
    return await aServe<{ orden: string; datos: unknown }>('POST', '/lienzo/pedir', 60000, { origen, orden, datos });
}

// ── las ventanas que piden los módulos (`[ventanas]`, telar.servicios.ventanas; web/ventanas.ts las abre) ──

/** Una consulta del módulo que pidió la ventana: lo que corre un botón. */
export interface JsonLlamada { verbo: string; params: Record<string, unknown> }
/** Una línea de una ventana: quién, cuándo y qué (un mensaje), con su marca («nota de voz 0:42») y si es nueva o mía. */
export interface JsonLineaVentana { de: string; ts: string; texto: string; marca: string; nueva: boolean; mia: boolean }
/** Un botón: corre una consulta (`verbo`), abre una dirección (`abrir`, con su `item`) o la instrucción con el contexto que
 *  da una consulta (`instruccion`); `despues`, lo que corre si salió. En el pie (con su tecla) o en la cabecera. Con
 *  `icono` (un nombre de web/iconos.ts), se ve el ícono y `texto` pasa a su nombre (title, aria-label); `corto`, lo poco
 *  que va a su lado. */
export interface JsonAccionVentana extends Partial<JsonLlamada> {
    texto: string; tecla: string; en: 'pie' | 'cabecera'; despues: JsonLlamada | null;
    icono?: string; corto?: string;
    abrir?: string; item?: string; instruccion?: JsonLlamada;
}
/** Lo que alguien dejó para responder y espera que la persona lo apruebe (el borrador de un agente): quién lo pidió, el
 *  texto (editable), por qué, a qué hora sale si se aprueba ahora («» ya), y las consultas de aprobarlo y descartarlo. */
export interface JsonBorradorVentana {
    id: string; de: string; texto: string; motivo: string; sale: string; editable: boolean;
    aprobar: (JsonLlamada & { campo: string; despues: JsonLlamada | null }) | null;
    descartar: JsonLlamada | null;
}
export interface JsonVentana {
    modulo: string; id: string; version: string; mundo: string; titulo: string; ayuda: string; icono: string; desde: string;
    /** cuántos nuevos (puede ser más que las líneas `nueva`): junto al título, con el punto de no leídos; 0, no se dice */
    nuevos?: number;
    lineas: JsonLineaVentana[];
    borradores?: JsonBorradorVentana[];
    responder: (JsonLlamada & { campo: string; placeholder: string; largo: number; despues: JsonLlamada | null }) | null;
    acciones: JsonAccionVentana[];
    /** el botón que hace ⎋ (o un clic fuera); null: ninguno, ⎋ solo la cierra */
    escape: number | null;
    /** lo que pide decidir, en la forma común (docs/modulos.md, «Sus ventanas»): también espera en la bandeja, como
     *  `ventana:<módulo>/<id>`, y se contesta con `contestar` (aquí o allá) */
    decision?: JsonDecisionVentana | null;
}
/** Lo que una ventana pide decidir: la pregunta, sus opciones (cada una corre lo suyo en el módulo), la recomendada, si se
 *  contesta también con texto (`libre`), lo que destraba y hasta cuándo sirve. */
export interface JsonDecisionVentana {
    pregunta: string; opciones: { id: string; texto: string; nota: string }[]; recomendada: string;
    destraba: string; vence: string; sobre: string; libre: { campo: string } | null;
}
export interface JsonSilencio { a_mano: boolean; desde: string }
export interface JsonVentanas {
    ventanas: JsonVentana[]; cuantas: number; fallas: { modulo: string; error: string }[]; silencio: JsonSilencio;
    /** los módulos que piden ventanas (sin ninguno, la banda no muestra el silencio) */
    modulos?: string[];
}

/** Las ventanas que esperan con el mundo puesto ("" ambos); `soloCuantas`, cuántas sin su contenido (en silencio). */
export async function ventanas(mundo: string, soloCuantas = false): Promise<Respuesta<JsonVentanas>> {
    return await deServe<JsonVentanas>(`/ventanas?mundo=${encodeURIComponent(mundo)}${soloCuantas ? '&solo_cuantas=true' : ''}`, 30000);
}

/** Lo que corre un botón de una ventana (una consulta del módulo que la pidió). */
export async function accionDeVentana(modulo: string, verbo: string, params: Record<string, unknown>): Promise<Respuesta<Record<string, unknown>>> {
    return await aServe<Record<string, unknown>>('POST', '/ventanas/accion', 60000, { modulo, verbo, params });
}

/** «No molestar» en esta máquina. */
export async function silenciar(si: boolean): Promise<Respuesta<JsonSilencio>> {
    return await aServe<JsonSilencio>('POST', '/ventanas/silencio', 15000, { si });
}

/** Anotar lo que la persona decidió sobre lo que pide un módulo (telar.concesiones). */
export async function conceder(modulo: string, orden: string, decision: 'concedido' | 'negado' | 'olvidar'): Promise<Respuesta<unknown>> {
    return await aServe<unknown>('POST', '/permisos', 15000, { modulo, orden, decision });
}

/** `telar vista <clave>`: la página que imprime su comando. */
/** La pantalla de configuración de un módulo (`[configurar]`): una página, casi siempre un lienzo. */
export async function configurarModulo(nombre: string): Promise<Respuesta<JsonPagina>> {
    return await deServe<JsonPagina>(`/configurar/${encodeURIComponent(nombre)}`, 90000);
}

export async function bloque(clave: string): Promise<Respuesta<JsonPagina>> {
    return await deServe<JsonPagina>(`/bloques/${encodeURIComponent(clave)}`, 90000);
}

/** Una pestaña de proveedor (un feed): su tecla y cómo se ve su ficha (`vista`: «lectura», o vacío, la de una tarea). */
export interface JsonPestana { nombre: string; tecla: string; vista?: string; atajo?: string }
/** La configuración resuelta (`/config`). */
export type JsonConfig = {
    calendario: JsonCalendario; agente: JsonAgenteConfig; hilos: { directorios: string[]; tope: number };
    atajos?: JsonAtajo[]; secciones?: JsonSeccion[]; apps?: JsonApp[];
    /** lo que dejan las skills por día; `pasadas`, el esquema si cada día es una lista de pasadas (la línea del pulso) */
    resultados?: { clave: string; nombre: string; en: string; pasadas: string }[];
    /** las pestañas del dashboard: su orden y las que no se muestran (`[dashboard]`) */
    dashboard?: { orden: string[]; ocultas: string[] };
    /** las columnas elegidas de cada lista del dashboard (`[dashboard.columnas]`: `proyectos`, `proyectos_tabla`); la
     *  que no viene, la de fábrica */
    columnas?: Record<string, string[]>;
    /** por qué campo se agrupa cada una de esas listas (`[dashboard.agrupar]`: `campo:<clave>`, `mundo` o `nada`) */
    agrupar?: Record<string, string>;
    /** los filtros de la barra de cada una (`[dashboard.filtros]`); la que no viene, los que parten la lista */
    filtros?: Record<string, string[]>;
    /** los módulos instalados (`[modulos]`) y lo que aporta cada uno */
    modulos?: { nombre: string; carpeta: string; descripcion: string; aporta: string[]; configurar?: boolean;
        /** sus tipos de objeto que también se buscan en ⌘K (`[objetos.<tipo>] buscador`) */
        buscables?: { tipo: string; plural: string }[] }[]; remotos?: JsonRemoto[];
    /** el bus de esta persona: url, persona y máquina; vacío sin bus */
    bus?: { url?: string; persona?: string; maquina?: string }; bloques?: JsonBloque[];
    pestanas?: JsonPestana[];
    /** el agente que recibe lo que no tiene proyecto (`[agentes] sin_proyecto`); vacío si no hay */
    agente_general?: { clave?: string; nombre?: string };
    /** a quién se le pide la entrada de una decisión en el registro (`[decisiones] registrar`) y cuándo conviene; {} sin él */
    registrar?: { a?: string; ayuda?: string };
    /** quién es la persona de esta máquina, y cómo más la nombran */
    persona?: string; persona_nombres?: string[];
    /** la carpeta del estado de telar en esta máquina */
    estado?: string;
    /** dónde vive la bandeja del equipo, vista desde aquí: «aqui», otra máquina, o vacío */
    equipo?: string;
    /** la instrucción: a quién va de entrada lo que manda una pestaña (`[instruccion] destino`, y `a`, el nombre que lo
     *  elige en la ventana) y `procesar`, la línea que le llega con un contexto libre y nada pedido */
    instruccion?: { destino?: string; a?: string; procesar?: string };
    /** las partes de la vida (`[mundos]`), en su orden: su color ya resuelto, su horario (los días de 0, domingo, a 6;
     *  los minutos del día) y su tema (""; el del modo); `mundos_fuera`, el que rige fuera de todo horario ("" ambos) */
    mundos?: JsonMundo[]; mundos_fuera?: string;
    /** los colores propios de cada tema en esta máquina (`[temas.<tema>]`): tema → {tinta: #rrggbb}; solo los que cambian
     *  algo (un telar de antes no lo manda) */
    temas?: Record<string, Record<string, string>>;
};
export interface JsonMundo {
    nombre: string; areas: string[]; rutas: string[]; etiquetas: string[]; color: string;
    horario: { texto: string; dias: number[]; desde: number; hasta: number }[];
    /** los colores de la página mientras rige (componentes/temas.ts); "" o sin él (un telar de antes), los del modo */
    tema?: string;
    /** los modos que tiene, en su orden (el primero es al que entra la página); vacío o sin él, todos */
    modos?: string[];
    /** el dibujo animado de su tarjeta en la ventana de mundos (componentes/arte.ts); "" o sin él, el que le toca */
    arte?: string;
    /** la carpeta del agente residente con que se habla en él (telar.mundos.interlocutor); "" o sin él, ninguno */
    interlocutor?: string;
}
/** La configuración resuelta. Al cargar, la pedían a la vez la barra, el dashboard, el mundo, la terminal… (seis
 *  `/config` en el primer segundo): quien la pide mientras otra va se suma a esa, con su propia copia. Una que salió
 *  antes de un cambio (un POST, un PATCH…) no se comparte: puede traer lo de antes. */
let configEnCurso: { promesa: Promise<string>; cambios: number } | undefined;
export async function config(): Promise<Respuesta<JsonConfig>> {
    if (!configEnCurso || configEnCurso.cambios !== cambios) {
        const esta = { cambios, promesa: deServe<JsonConfig>('/config', 20000).then(r => JSON.stringify(r)) };
        configEnCurso = esta;
        void esta.promesa.finally(() => { if (configEnCurso === esta) configEnCurso = undefined; });
    }
    return JSON.parse(await configEnCurso.promesa) as Respuesta<JsonConfig>;
}

// ── lo último que se leyó, para la página que recarga ──
//
// Cada despliegue reinicia el servicio y la página recarga (web/recarga.ts): perdía todo lo que sabía y quedaba en
// blanco («leyendo los hilos…», «sin resultados») hasta que contestaba de nuevo, que bajo carga eran decenas de segundos.
// Lo último que se leyó de lo que se ve al abrirla (los hilos, el día, los proyectos) queda en el almacén de la pestaña
// (sessionStorage: sobrevive a la recarga, no a cerrarla), y al cargar se muestra eso mientras se pide de nuevo.

const RECORDADO = 'telar.recordado.';

/** Guardar lo leído de `clave` para la próxima carga de esta pestaña. Sin almacén, o lleno, nada. */
export function recordar(clave: string, valor: unknown): void {
    try { sessionStorage.setItem(RECORDADO + clave, JSON.stringify({ en: Date.now(), valor })); } catch { /* sin almacén */ }
}

/** Lo último que se leyó de `clave` en esta pestaña antes de recargarla (y cuándo), si lo hay. */
export function recordado<T>(clave: string): { en: number; valor: T } | undefined {
    try {
        const texto = sessionStorage.getItem(RECORDADO + clave);
        return texto ? JSON.parse(texto) as { en: number; valor: T } : undefined;
    } catch { return undefined; }
}

/** `telar mensaje <agente> "…" --modo encargo`: pedirle algo a un agente residente, viva donde viva. */
export const encargar = async (agente: string, texto: string) =>
    await aServe<{ hilo?: string; estado?: string; id?: string }>('POST', '/encargos', 30000, { agente, texto });

/** Un grupo propio en la lista de hilos (`[vistas.x]`). `hilos`: nombres exactos, o
 *  prefijos si terminan en `*`. `home`: si declara una página. */
/** `grupo: 'agentes'` es un agente residente: va bajo la cabecera «Agentes», con su home armado por telar. */
export interface JsonSeccion {
    clave: string; nombre: string; hilos: string[]; home: boolean; grupo?: string;
    /** la de un agente: siempre, a-pedido o no (con siempre y a-pedido, lo que le llega por el bus lo abre si está
     *  cerrado y lo despierta si duerme). Un telar de antes no la manda */
    presencia?: 'siempre' | 'a-pedido' | 'no';
    /** la de un agente, con `[mundos]`: su mundo (el de su agente.toml, la etiqueta de su hilo o su carpeta; "" sin
     *  clasificar). Sin `[mundos]`, o un telar de antes, no viene */
    mundo?: string;
    /** la de un agente, con `[mundos]`: qué pasa con él con otro mundo puesto (su agente.toml; sin él, esconder) */
    fuera_de_su_mundo?: FueraDeSuMundo;
    /** la de un agente que vive en otra máquina y cuya carpeta todavía no está en esta (una raíz atrasada): esa máquina,
     *  que lo trae en su foto. Sin casa aquí (`home` false); su hilo se abre allá */
    maquina?: string;
    /** la de un agente que esta máquina acaba de pedirle crear a `maquina` (donde viven los agentes), antes de que
     *  llegue la foto de allá: se abre allá como cualquiera; su carpeta llega a esta al sincronizar */
    recien?: boolean;
    /** la de un agente con su carpeta solo aquí, que vive en otra máquina (`vive_en`) cuya foto no lo trae: qué pasa y
     *  qué hacer, en una línea llana. Abrirlo y encargarle algo no pueden funcionar (van allá); eliminarlo, sí */
    solo_aqui?: string;
    vive_en?: string;
}

export function enSeccion(s: JsonSeccion, hilo: string): boolean {
    return s.hilos.some(p => p.endsWith('*') ? hilo.startsWith(p.slice(0, -1)) : hilo === p);
}

/** Lo que se abre en el panel y no es un hilo (`[vistas.x]`): su página la da `telar vista <clave>`.
 *  `url`, si la app es una página servida: el panel la deja entrar en su CSP. */
export interface JsonApp { clave: string; nombre: string; descripcion?: string; fuente: 'pagina' | 'archivo' | 'url'; url?: string }

/** La página de una sección, tal como la devuelve su comando `home` (docs/contratos.md). */
export interface JsonPaginaItem {
    titulo: string; fecha?: string; texto?: string; conversacion?: string; hilo?: string;
    /** un glifo corto antes del título (● sin procesar, ✓ hecho); `destacado` lo resalta */
    marca?: string; destacado?: boolean;
    /** con `mensaje`, un clic abre un hilo nuevo con el agente y ese primer prompt; `nombre` es el del hilo */
    mensaje?: string; nombre?: string;
    /** un clic lo abre: una URL en el navegador, una ruta en el editor */
    enlace?: string;
    /** las tareas que nacieron de este ítem (un correo): un clic en el ítem las muestra, y cada una abre su ficha */
    tareas?: { proveedor: string; id: string; estado?: string }[];
    /** los ítems con el mismo `grupo` (los correos de una conversación) van anidados bajo el más reciente */
    grupo?: string;
    /** más texto para el buscador del bloque, que no se muestra (las direcciones y los nombres de un correo) */
    busca?: string;
    /** su id en el bloque: con él, el dashboard pide su detalle (el cuerpo de un correo) al abrirlo */
    id?: string;
    /** con `enlace`: un texto que identifica una pestaña ya abierta del navegador (su título o su
     *  dirección lo contiene, p. ej. la cuenta de Gmail). Lo usaba la extensión de VS Code, en macOS; una
     *  página no puede mover otra pestaña, así que el enlace se abre en una nueva */
    reusar?: string;
}
/** Un botón de una página (la ficha de una tarea): lo corre `accionTarea`, por su número. */
export interface JsonAccionPagina {
    nombre: string; tipo?: 'comando' | 'hilo' | 'abrir'; comando?: string[]; enlace?: string;
    /** pide un texto antes de correr (reemplaza `{texto}`); `confirmar` pregunta primero */
    pide?: string; principal?: boolean; confirmar?: boolean;
    /** con `confirmar`: la pregunta trae un campo que se puede dejar vacío, y esto dice para qué (la razón al cerrar una
     *  tarea); lo escrito va en `{texto}`, como lo de `pide` */
    opcional?: string;
    /** qué es, para quien la corre sin abrir la ficha: `hecha` es el ✓ de la lista de tareas, `fecha`
     *  cambia la fecha, `dueno` quién la hace */
    rol?: string;
    /** con `rol: dueno`, las personas para elegir */
    opciones?: string[];
    /** con `rol: mundo`, el de ahora (el subtítulo de la ficha no lo dice) */
    valor?: string;
    /** después del comando, un hilo nuevo con el agente y este mensaje (`nombre_hilo`); con `al_hilo`,
     *  el mensaje va al hilo donde se trabaja la tarea (el de su proyecto, o el del agente de lo sin proyecto) */
    mensaje?: string; nombre_hilo?: string; al_hilo?: boolean;
    /** solo su ícono (un nombre de web/iconos.ts), en la barra de la ficha, con `ayuda` al pasar el mouse */
    icono?: string; solo_icono?: boolean; ayuda?: string;
    /** con `{conexiones}` en su comando: además de las que propone la ficha, cualquier documento del repositorio (una
     *  nota del grafo que se buscó para vincular) */
    cualquier_nota?: boolean;
}
export interface JsonPagina {
    titulo: string; subtitulo?: string;
    /** la de la entidad que muestra (la ficha de una tarea del tipo: `tarea:T84`) */
    direccion?: string;
    /** la de un bloque: algo nuevo que pide mirarlo («3 chats sin leer»), un punto en su fila del dashboard; "" o sin
     *  el campo, nada. Con el campo (aunque vacío), el bloque se relee solo cada tanto para tenerlo al día */
    aviso?: string;
    /** la versión de lo que muestra (la ficha de una tarea del tipo): se devuelve con una acción, y si la
     *  tarea cambió desde entonces, la acción no se hace */
    version?: string;
    bloques: { titulo?: string; texto?: string; items?: JsonPaginaItem[]; lienzo?: JsonLienzo; marco?: JsonMarco;
               destacado?: boolean; color?: string }[];
    acciones?: JsonAccionPagina[];
    /** la ficha de una lectura (una pestaña con `vista = "lectura"`, vistas/dashboard/leer.ts): sus temas (con `nota`, la
     *  ruta de la nota de ese tema, que se abre al lado), de dónde viene, su fecha y lo que ya se respondió */
    temas?: (string | { nombre: string; nota?: string })[];
    fuente?: string; fecha?: string; estado?: string;
    /** las relaciones que la lectura propone para el grafo (`elegida`: null sin decidir) y el vocabulario de sus tipos */
    conexiones?: { nota: string; titulo?: string; tipo: string; porque?: string; ancla?: string; elegida?: boolean | null }[];
    tipos?: JsonTipoArista[];
    /** desde cuándo se está volviendo a procesar ("" si no): la ficha se relee sola hasta que termina */
    procesando?: string;
    /** lo que la persona respondió a una lectura, cada acto por su lado: si le fue relevante (null: no lo dijo), sus
     *  comentarios con su fecha y si pidió guardarla (`hecha`: ya está en la biblioteca) */
    relevante?: { valor: 'si' | 'no'; fecha: string } | null;
    comentarios?: { fecha: string; texto: string }[];
    guardada?: { fecha: string; hecha?: boolean } | null;
    /** el original de una lectura: en markdown para leerlo y comentarlo en el visor (`ruta`, en `maquina` si es de
     *  otra), en la web (`url`), cuándo se bajó, cuántos hilos de comentarios tiene, o por qué no se pudo (`falla`) */
    original?: { ruta?: string; maquina?: string; url?: string; falla?: string; fecha?: string; comentarios?: number } | null;
}

/** Un tipo de arista del grafo: qué es (`que`), en qué se distingue del más cercano, su grupo y su color. */
export interface JsonTipoArista { tipo: string; que?: string; distingue?: string; grupo?: string; color?: string }

/** Una página HTML local que la sección muestra en un iframe: animaciones, dibujos. */
export interface JsonLienzo { archivo: string; alto?: number | 'lleno'; params?: Record<string, string | number>; memoria?: string;
    /** recibir los componentes de la página (`window.lienzo.componentes`: src/lienzo/componentes.ts) */
    componentes?: boolean }
/** Una página servida (http o https) en un iframe del panel: lo que muestra una app con `url`. */
export interface JsonMarco { url: string; alto?: number | 'lleno' }

export const seccion = async (clave: string) => await deServe<JsonPagina>(`/secciones/${encodeURIComponent(clave)}`, 40000);
export const app = async (clave: string) => await deServe<JsonPagina>(`/apps/${encodeURIComponent(clave)}`, 40000);
/** Guardar el orden de las pestañas del dashboard: «ahora,revisar,-plan» (con «-», oculta). */
export const configPestanas = async (valor: string) =>
    await aServe<{ dashboard: { orden: string[]; ocultas: string[] } }>('PUT', '/config/pestanas', 20000, { valor });
/** Guardar las columnas de una lista del dashboard (`proyectos`, `proyectos_tabla`), en su orden; null, las de fábrica. */
export const configColumnas = async (lista: string, columnas: string[] | null) =>
    await aServe<{ columnas: Record<string, string[]> }>('PUT', '/config/columnas', 20000, { lista, columnas });
/** Guardar por qué campo se agrupa una de esas listas (`campo:<clave>`, `mundo` o `nada`); null, como siempre. */
export const configAgrupar = async (lista: string, por: string | null) =>
    await aServe<{ agrupar: Record<string, string> }>('PUT', '/config/agrupar', 20000, { lista, por });
/** Guardar los filtros de la barra de una de esas listas (`campo:<clave>`, `mundo`, `cerrados`…), en su orden; null, los de siempre. */
export const configFiltros = async (lista: string, filtros: string[] | null) =>
    await aServe<{ filtros: Record<string, string[]> }>('PUT', '/config/filtros', 20000, { lista, filtros });
/** La ficha de una tarea, la que arma su proveedor (`telar objeto tarea:<id> ficha`). */
export async function tarea(id: string, proveedor: string): Promise<Respuesta<JsonPagina>> {
    return await deServe<JsonPagina>(`/objetos/${enRuta(direccionTarea(id))}/ficha?proveedor=${encodeURIComponent(proveedor)}`, 40000);
}
/** Lo que devuelve una acción de la ficha. */
export interface JsonAccionHecha { tipo: string; hecho: string; enlace?: string; salida?: string; hilo?: string }
/** Correr una acción de la ficha (`accion`, su número, o `rol`): es la acción `ficha` de la tarea. */
async function enLaFicha(id: string, params: Record<string, unknown>, version = ''): Promise<Respuesta<JsonAccionHecha>> {
    const r = await aServe<{ resultado: JsonAccionHecha }>('POST', `/objetos/${enRuta(direccionTarea(id))}/acciones/ficha`, 40000,
        { params, ...(version ? { version } : {}) });
    return { ...r, datos: r.datos?.resultado };
}
/** Correr la acción de una tarea por su `rol` (hecha…): un solo viaje, sin leer la ficha antes. */
export async function accionPorRol(id: string, proveedor: string, rol: string, texto = ''): Promise<Respuesta<JsonAccionHecha>> {
    return await enLaFicha(id, { proveedor, rol, ...(texto ? { texto } : {}) });
}
/** Correr la acción `n` de la ficha de una tarea; `version`, la de la ficha que se miraba (si cambió, no se hace). Una
 *  que lleva su mensaje a un hilo (`al_hilo`) va al de la tarea; a otro, por la instrucción (web/instruccion.ts). */
export async function accionTarea(id: string, proveedor: string, n: number, texto = '', version = '', conexiones?: string): Promise<Respuesta<JsonAccionHecha>> {
    return await enLaFicha(id, { proveedor, accion: n, texto, ...(conexiones !== undefined ? { conexiones: JSON.parse(conexiones) as unknown } : {}) }, version);
}

/** Una línea de la historia de una tarea (`telar objeto tarea:<id> --json`): cuándo, de qué clase (creada, nota, avance,
 *  respuesta, mover, edita…) y lo que dice. */
export interface JsonCambio { fecha: string; hora?: string; tipo: string; texto: string }

/** Una tarea entera (telar.tipos.tarea), de su objeto (`tareaDe`): el contexto, la historia, de dónde salió y
 *  dónde se trabaja, con qué se conecta y su proyecto. Lo que falta, no viene o viene vacío. */
export interface JsonTarea {
    id: string; titulo: string; estado: string; direccion?: string; version?: string;
    prioridad?: number; vence?: string; tamano?: string; dueno?: string; espera?: string; avance?: string;
    proyecto?: string; mundo?: string; etiquetas?: string[]; origen?: string; trabajo?: string; creada?: string;
    /** de qué se trata y en qué va: un párrafo, o vacío */
    contexto?: string;
    /** «- `bloquea` [T276](T276.md) · por qué», tal cual en su archivo */
    conexiones?: string[];
    historia?: JsonCambio[];
}

/** Una tarea entera por su número (sin `tarea:` ni `@máquina`), aquí o en la máquina que las escribe. */
export async function tareaEntera(id: string): Promise<Respuesta<JsonTarea>> {
    const r = await objeto(direccionTarea(id));
    return { ...r, datos: r.datos && tareaDe(r.datos) };
}
/** La tarea que muestra un objeto: sus campos, con su id, su título, su estado y su versión. */
export const tareaDe = (o: JsonObjeto): JsonTarea =>
    ({ ...o.campos, id: o.id, titulo: o.titulo, estado: o.estado ?? '', direccion: o.direccion, version: o.version });

/** Las tareas abiertas de un proyecto (su ruta) que tienen su archivo, sin su contexto ni su historia. */
export async function tareasDeProyecto(ruta: string): Promise<Respuesta<{ tareas: JsonTarea[]; fallas?: string[] }>> {
    const r = await deServe<{ objetos: JsonObjeto[]; fallas?: string[] }>(`/objetos/tarea:?lugar=archivo&proyecto=${encodeURIComponent(ruta)}`, 30000);
    return { ...r, datos: r.datos && { tareas: r.datos.objetos.map(tareaDe), fallas: r.datos.fallas } };
}

/** Un objeto de telar por su dirección (`tipo:id[@máquina]`, GET /objetos/<dirección>): lo que muestra la vista
 *  de un objeto (web/objeto.ts). */
export interface JsonObjeto {
    direccion: string; tipo: string; id: string; titulo: string; estado?: string; resumen?: string;
    campos?: Record<string, unknown>; enlaces?: string[];
    acciones?: { nombre: string; descripcion?: string; params?: Record<string, string>;
        /** los valores de un parámetro para elegir en vez de escribir (los productos, los estados) */
        opciones?: Record<string, { valor: string; nombre: string }[]> }[];
    version?: string; maquina?: string;
    /** lo que este no tiene y otros de su tipo sí, y por qué: `{historia: 'sin historia: es una casilla'}` */
    sin?: Record<string, string>;
    /** los campos que se cambian donde se ven (telar.campos) */
    editables?: Record<string, JsonEditable>;
}

/** Una dirección en la ruta de la API: con sus `:`, `/` y `@` a la vista, lo demás escapado. */
const enRuta = (direccion: string) => encodeURIComponent(direccion).replace(/%3A/gi, ':').replace(/%2F/gi, '/').replace(/%40/g, '@');

/** Algo que espera una decisión de la persona (`telar esperas --json`, docs/contratos.md): un permiso o una pregunta de
 *  un hilo, una decisión, el `avance` de una tarea, lo que declare un módulo. */
export interface JsonEspera {
    direccion: string; tipo: string;
    /** `permiso`, `pregunta`, `decide`, `avance:<marca>` o la de un módulo */
    clase: string;
    /** fecha y hora (`2026-11-17T09:30:00`) o solo la fecha; vacío si no se sabe */
    desde: string;
    titulo: string; resumen: string;
    /** dónde se ve o se contesta: el primero es el principal (su hilo, su proyecto) */
    enlaces: string[];
    maquina?: string;
    campos?: Record<string, unknown>;
    /** su mundo de `[mundos]`; "" sin clasificar; sin `[mundos]`, no viene */
    mundo?: string;
    /** el agente residente del que es (el de su hilo, el que pregunta, el de la carpeta de su proyecto si declara su
     *  mundo); "" o sin él, de ninguno. */
    agente?: string;
    /** hasta cuándo la persona la dejó para después («ahora no»: `paraDespues`), en la versión que trae; "" o sin él, no */
    despues?: string;
    // ── la forma común de una decisión (docs/contratos.md, «telar esperas --json»): opcional, porque lo que se recordó
    //    de antes de que existiera no la trae ──
    /** sus opciones cerradas, en su orden: lo que se manda es su `id` (`contestar`) */
    opciones?: JsonOpcion[];
    /** la que recomienda quien pregunta (el `id` de una de `opciones`); "" si ninguna */
    recomendada?: string;
    /** si se contesta también con texto propio */
    libre?: boolean;
    /** qué sigue cuando se contesta, en una frase */
    destraba?: string;
    /** hasta cuándo sirve contestar: una fecha o fecha y hora; "" si no vence */
    vence?: string;
    /** de qué trata: la dirección del objeto que se decide (una tarea, un proyecto, un hilo), para que su vista la encuentre */
    sobre?: string;
    /** false: no se contesta fuera de su lugar (el permiso del motor, en su terminal) */
    contestable?: boolean;
    /** qué le pide a la persona: `decidir` (elegir) o `hacer` (algo que solo ella puede); sin él (un telar de antes), se
     *  deduce de su forma (vistas/dashboard/urgencia.ts, `viaDe`) */
    via?: string;
}
/** Una opción de una decisión: lo que se manda (`id`), cómo se llama, lo que hará elegirla (la acción que corre) y, de una
 *  decisión del núcleo, qué cambia con ella y si no se deshace. */
export interface JsonOpcion { id: string; texto: string; nota?: string; cambia?: string; irreversible?: boolean }
/** Lo que quedó al contestar una decisión (`POST /objetos/<dirección>/contestar`): lo que pasó en una línea, a quién le
 *  llega y lo que dio su fuente. */
export interface JsonContestado { direccion: string; opcion: string; texto: string; dice: string; a: string; resultado: Record<string, unknown> }
/** Lo que se manda al contestar: una opción (su id), texto propio, o las dos; la versión que se leyó; de una pregunta en
 *  vivo con varias, una respuesta por pregunta (y el id de esa pregunta); y si se pide su entrada en el registro. */
export interface Contestacion { opcion?: string; texto?: string; version?: string; respuestas?: Record<string, string>; pregunta?: string;
    /** pedir además que se cree su entrada en el registro, a quien diga `[decisiones] registrar` (solo una `pregunta:`) */
    registrar?: boolean;
    /** de una decisión: la versión de cada entregable de su material que la persona tenía a la vista; 409 si alguno cambió */
    vistos?: Record<string, string> }
/** Lo que se entrega de un material (telar.decisiones.entregable): sus campos y su versión; sin `campos`, solo se abre. */
export interface JsonEntregable {
    direccion: string; titulo: string; campos: { clave: string; nombre: string; valor: string; largo: boolean }[]; version: string;
    /** por qué no se edita aquí; "" si se edita */
    solo_lectura: string; url: string; nota: string;
}
/** Lo que se ve y se corrige de un material de una decisión (`GET /decisiones/material`): puede venir de otra máquina, o de afuera. */
export async function entregable(decision: string, material: string): Promise<Respuesta<JsonEntregable>> {
    return await deServe<JsonEntregable>(`/decisiones/material?${new URLSearchParams({ decision, material })}`, 40000);
}
/** Lo que quedó al corregirlo: el material con su dirección y su versión de ahora, y la versión de la decisión. */
export interface JsonEditado { material: { direccion: string; version: string }; version: string; dice: string; nota?: string }
/** Guardar lo corregido de un material (la acción `editar` de su decisión), sobre la versión que se abrió: 409 si cambió. */
export async function editarMaterial(decision: string, version: string, material: string, campos: Record<string, string>, versionMaterial: string): Promise<Respuesta<JsonEditado>> {
    const r = await aServe<{ resultado?: JsonEditado }>('POST', `/objetos/${enRuta(decision)}/acciones/editar`, 60000,
        { params: { material, campos, version_material: versionMaterial }, version });
    return { ...r, datos: r.datos?.resultado };
}
/** Contestar una decisión, venga de donde venga (`telar contestar`): el único verbo. 409 si ya no espera o cambió. */
export async function contestar(direccion: string, c: Contestacion): Promise<Respuesta<JsonContestado>> {
    return await aServe<JsonContestado>('POST', `/objetos/${enRuta(direccion)}/contestar`, 40000, c);
}
/** Una tarea que la persona contestó y que espera al agente (`telar esperas --json`, `contestadas`): su última
 *  `[respuesta]` vino después de la última marca del agente, y no tiene un `avance` pendiente. */
export interface JsonContestada {
    direccion: string; titulo: string;
    /** cuándo contestó (la última `[respuesta]`), como `desde` */
    cuando: string;
    /** lo que contestó, en una línea (sin los avisos de «revisar ya») */
    respuesta: string;
    /** cuándo se le avisó al agente que la atendiera ya (un «prompt: …»: «hazte cargo ya», «revisar ya»); "" si no */
    encargada?: string;
    enlaces: string[];
    mundo?: string;
}
export interface JsonEsperas {
    esperas: JsonEspera[]; fallas?: Record<string, string>; mundos?: string[];
    /** las tareas contestadas que esperan al agente (no esperan a la persona: no son esperas) */
    contestadas?: JsonContestada[];
}

/** Lo que espera a la persona, de lo más viejo a lo más nuevo (`GET /esperas`); con `tipos`, solo los de esos tipos. */
/** Un aviso que viene de un archivo (`[avisos.<clave>]`, telar.avisos), de los que hay que decir: `aviso` o `mal`, de
 *  la última hora. `maquina`, "" si el archivo vive aquí; `informe`, un `.md` para abrir en el visor ("" si no hay);
 *  `problemas`, los ids de lo que está mal (null si el archivo no los trae); `visto`, si la persona ya lo dio por visto
 *  y sigue siendo el mismo. */
export interface JsonAvisoArchivo {
    clave: string; maquina: string; nivel: 'aviso' | 'mal'; linea: string; fecha: string; informe: string;
    sugerencias: number | null; problemas?: string[] | null; visto?: boolean;
    /** uno de telar mismo que se ve en todas las máquinas (`tmux`, telar.ceguera): la misma clave puede venir de
     *  varias, y se distingue (y se da por visto) con su `maquina` */
    propio?: boolean;
}
/** `GET /avisos`: los avisos de los archivos declarados, de esta máquina y de las otras. */
export const avisosDeArchivos = async () =>
    await deServe<{ avisos: JsonAvisoArchivo[]; fallas: Record<string, string> }>('/avisos', 30000);
/** `POST /avisos/visto`: dar por visto el aviso de una fuente, como se vio (su nivel y sus problemas), en la máquina
 *  donde vive su archivo. Uno de telar mismo (`propio`) va con su `maquina`. */
export const avisoVisto = async (clave: string, nivel: string, problemas: string[] | null | undefined, maquina = '') =>
    await aServe<{ ok: boolean; error?: string }>('POST', '/avisos/visto', 20000,
        { clave, nivel, problemas: problemas ?? null, ...(maquina ? { maquina } : {}) });

// ── los campos editables (telar.campos, docs/propuestas/campos-editables.md) ──

/** Un valor de una lista, o una persona que se ofrece. */
export interface JsonValorCampo { valor: string; nombre?: string; clase?: string }
/** Una capa de un campo, y lo de un campo en capas en un objeto (telar.capas): lo dicho a mano, quién rige y su conflicto. */
export interface JsonCapa { campo: string; nombre: string; valor: string }
export interface JsonCapas { mano: string; de: string; origen: string; pila: JsonCapa[]; conflicto?: JsonCapa & { actualiza: string; a_proposito: boolean } }
/** Un campo que se cambia donde se ve (`editables` de un objeto): su tipo, lo de su tipo, su valor de ahora y, si no se
 *  cambia aquí, por qué. */
export interface JsonEditable {
    /** `referencia`: otra unidad del perfil (un programa); sus `valores` son las unidades a que apunta, ya resueltas */
    tipo: 'lista' | 'persona' | 'fecha' | 'texto' | 'numero' | 'referencia';
    nombre: string;
    valor?: string;
    /** dónde vive (`{frontmatter:dueno}`, `{campo:Estado}`) */
    en?: string;
    plural?: string;
    vacio?: string;
    valores?: JsonValorCampo[];
    sinonimos?: Record<string, string>;
    /** de una persona: cuál de los valores es quien mira («tú») */
    yo?: string;
    min?: number; max?: number; entero?: boolean; unidad?: string; largo?: number;
    /** de una lista: sus valores son los que ya se usan, y se puede escribir uno nuevo (el área) */
    abierta?: boolean;
    /** de una referencia: los arquetipos a que apunta (sin esto, los programas) */
    a?: string[];
    /** su columna se ve de fábrica: antes del nombre (un código, en la lista y la tabla de proyectos) o después de él (en
     *  toda vista que la tenga) */
    columna?: 'antes' | 'despues';
    solo_lectura?: string;
    /** de uno en capas: `valor` es el que rige, y lo que se cambia es `capas.mano` */
    capas?: JsonCapas;
    /** de qué campo es una capa: no se cambia por su cuenta */
    capa_de?: string;
    /** la orden que corre antes de escribirlo, que lo lleva a otra fuente (`al_cambiar`: un CRM), en palabras */
    al_cambiar?: string[];
}
/** Lo que quedó al cambiar un campo (`POST /objetos/<dirección>/campos/<campo>`). */
export interface JsonCambiado {
    direccion: string; campo: string; valor: string; antes: string; version: string;
    cambio: boolean;
    /** volvió a como estaba dentro de la ventana de deshacer: sin commit */
    deshecho: boolean;
    /** si telar sube el commit solo; si no, queda commiteado y sube con la próxima sincronización */
    subir: boolean;
    /** en cuántos segundos va el commit */
    espera: number;
    archivo: string;
    /** lo último que dijo la orden que corre al cambiarlo (`al_cambiar`), si la tiene (null si no la tiene) */
    orden?: string | null;
    /** de uno en capas: cómo quedó (`valor` y `antes` son lo escrito a mano) */
    capas?: JsonCapas | null;
}
/** Cambiar un campo de un objeto con la versión que se leyó. Un 409 trae en `cuerpo` lo que dice ahora (`valor`), la
 *  `version` y `quien`; un 422 de una lista, sus `valores`. */
export const cambiarCampo = async (direccion: string, campo: string, valor: string, version: string) =>
    await aServe<JsonCambiado>('POST', `/objetos/${enRuta(direccion)}/campos/${encodeURIComponent(campo)}`, 20000, { valor, version });
/** Resolver el conflicto de un campo en capas, con los dos valores que se vieron: `actualizar` lleva lo dicho a mano a la otra
 *  fuente, `a_proposito` lo deja así y `avisar` vuelve a avisar. Un 409 trae en `cuerpo` las `capas` de ahora y la `version`. */
export const resolverConflicto = async (direccion: string, campo: string, x: { hacer: 'actualizar' | 'a_proposito' | 'avisar'; mano: string; capa: string; version: string }) =>
    await aServe<JsonCambiado>('POST', `/objetos/${enRuta(direccion)}/campos/${encodeURIComponent(campo)}/conflicto`, 60000, x);
/** Cómo quedó un commit que lanzó un pedido de la página: `solo_aqui`, si las otras máquinas no lo van a ver; `que`, lo que se
 *  hizo («T84 completar»), y `motivo`, por qué no subió, en una frase. */
export interface JsonCommit { estado: string; subido: boolean; solo_aqui: boolean; que: string; motivo: string;
    /** la carpeta del repositorio, y si ahí telar no sube al tiro (uno de equipo): se dice una vez por visita */
    repo?: string; una_vez?: boolean }
/** `GET /commits`: los que ya terminaron, por su marca. */
export const commits = async (marcas: string[]) =>
    await deServe<{ commits: Record<string, JsonCommit> }>(`/commits?marcas=${marcas.join(',')}`, 20000);
/** Un commit de campos que no subió (chocó con lo de arriba, falló o apartó lo ajeno). */
export interface JsonSubidaCampo { archivo: string; relativa: string; estado: string; detalle: string; cuando: string }
/** `GET /campos/subidas`: los commits de campos que no subieron. */
export const subidasDeCampos = async () => await deServe<{ subidas: JsonSubidaCampo[] }>('/campos/subidas', 20000);
/** `POST /campos/subidas/visto`: darlo por visto (deja de salir en la franja). */
export const subidaVista = async (archivo: string) =>
    await aServe<{ subidas: JsonSubidaCampo[] }>('POST', '/campos/subidas/visto', 20000, { archivo });

/** Un commit en la lista de un repositorio que no está al día: su hash corto, cuándo (ISO), quién y su título. */
export interface JsonCommitRepo { commit: string; cuando: string; autor: string; titulo: string }
/** Un repositorio con su rama de arriba (telar.repos_al_dia): cuántos atrás y cuántos sin subir, los títulos de unos
 *  cuantos, de cuándo es lo último de arriba y cómo le fue al último fetch. `maquina` "" es esta. De uno que se trae
 *  solo (`[al_dia] traer`): lo último que trajo, y por qué no pudo, mientras siga así (sin ellos, un telar de antes). */
export interface JsonRepoAlDia {
    nombre: string; ruta: string; maquina: string; rama: string; arriba: string;
    estado: 'al-dia' | 'atras' | 'sin-subir' | 'divergido' | 'sin-arriba';
    atras: number; sin_subir: number; faltan: JsonCommitRepo[]; propios: JsonCommitRepo[];
    arriba_cuando: string; arriba_commit: string; revisado: string; intento: string; falla: string;
    /** de aquí salen tareas de las que se ven (los `ambitos` de [tareas]) */
    tareas?: boolean;
    /** `subidos`: además juntó los commits automáticos de aquí con los de arriba, y los subió */
    traido_solo?: { cuando: string; llegaron: number; desde: string; hasta: string; subidos?: number } | null;
    intento_solo?: { cuando: string; estado: string; detalle: string; arriba: string } | null;
}
export interface JsonReposAlDia { repos: JsonRepoAlDia[]; sincronizar: { tecla: string; nombre: string } | null; fallas: Record<string, string>; cada: number }
/** `GET /repos/al-dia`: cómo está cada repositorio con el de arriba. `revisar`: además, que traiga lo de arriba de los
 *  que hace rato no (no se espera: cuando llega, el aviso «repos» de `/eventos`). */
export const reposAlDia = async (revisar = false) =>
    await deServe<JsonReposAlDia>(`/repos/al-dia${revisar ? '?revisar=true' : ''}`, 20000);
/** Lo que pasó al traer: `estado` traido, al-dia, divergido, pisaria (con `archivos`), ocupado, sin-arriba o fallo. */
export interface JsonTraido { ok: boolean; estado: string; detalle: string; llegaron?: number; archivos?: string[]; sincronizar?: { tecla: string; nombre: string } | null }
/** `POST /repos/traer`: traer lo de arriba a un repositorio que va solo atrás (`git merge --ff-only`). */
export const reposTraer = async (repo: string, maquina = '') =>
    await aServe<JsonTraido>('POST', '/repos/traer', 90000, { repo, maquina });

export async function esperas(tipos: string[] = []): Promise<Respuesta<JsonEsperas>> {
    return await deServe<JsonEsperas>(`/esperas${tipos.length ? `?${tipos.map(t => `tipo=${encodeURIComponent(t)}`).join('&')}` : ''}`, 30000);
}

/** Una decisión de la persona que ya no espera (`GET /decisiones/cerradas`): cómo terminó, quién la cerró («hilo:Faro») y
 *  si fue ella, y lo que se eligió o por qué se retiró. */
export interface JsonCerrada {
    direccion: string; titulo: string; tarea: string; de: string; como: 'contestada' | 'anotada' | 'retirada' | 'vencida'; por: string; de_ella: boolean; cuando: string; dicho: string;
}
export interface JsonCerradas { cerradas: JsonCerrada[]; dias: number; fallas: string[] }
/** Las que se cerraron en los últimos `dias` (siete), la más reciente primero. */
export const decisionesCerradas = async (dias?: number) => await deServe<JsonCerradas>(`/decisiones/cerradas${dias === undefined ? '' : `?dias=${dias}`}`, 30000);
/** Lo que un módulo tiene para mirar y no es una decisión (`GET /decisiones/franjas`): cuántas, qué son y la pestaña que
 *  abre (`bloque:<clave>` o la clave de una de fábrica; "" ninguna). */
export interface JsonFranja { clave: string; nombre: string; modulo: string; cuantas: number; texto: string; pestana: string }
export interface JsonFranjas { franjas: JsonFranja[]; fallas: Record<string, string> }
export const decisionesFranjas = async () => await deServe<JsonFranjas>('/decisiones/franjas', 40000);

/** Una cosa que calza en una búsqueda sobre todo junto (`telar buscar`): su dirección (o lo que la agarra), su título,
 *  dónde vive, cuándo, su estado, si ya pasó y su mundo. */
export interface JsonHallado {
    fuente: string; direccion: string; id: string; titulo: string; donde: string; cuando: string; estado: string;
    pasada: boolean; mundo: string;
    /** el agente residente del que es (un hilo suyo, lo que espera de él, lo de su carpeta si declara su mundo); "" o sin
     *  él, de ninguno. */
    agente?: string;
    /** de una tarea pospuesta, desde qué día se muestra (`desde`); de la fila de un bloque: su `bloque`, y su `mensaje` y su `nombre` si los trae; de un objeto de un módulo que es
     *  un documento (`campos.ruta_abs`), su `ruta_abs`: se abre en el visor */
    datos?: Record<string, string>;
}
export interface JsonBusqueda {
    q: string; mundos: string[];
    /** el mundo cuyo contenido va primero en cada fuente, antes del tope ('' ninguno) */
    primero?: string;
    fuentes: {
        clave: string; nombre: string; total: number; hallados: JsonHallado[]; falla: string;
        /** no terminó de leerse a tiempo: trae lo de antes (`leida`) o nada, y sigue leyéndose en telar */
        tarde?: boolean;
        /** cuándo se leyó lo que trae (ISO, hora local); '' si nunca */
        leida?: string;
    }[];
}
/** Buscar sobre todo junto (`GET /buscar`): lo que espera, las tareas, las casillas, los hilos, los proyectos, los
 *  objetos de los tipos de un módulo que los lista (`objeto:<tipo>`) y los bloques. Con `puesto` (el mundo puesto), solo lo
 *  suyo y lo sin clasificar; '' (ambos), todo. La respuesta dice con cuál se pidió (`primero`). Contesta en lo que
 *  dura su tope (segundo y medio): la fuente lenta viene `tarde`, y la búsqueda siguiente la trae. `releer`: todas de
 *  nuevo, aunque lo guardado valga. `fuentes`: solo esas (⌘K pide los proyectos, las tareas y los documentos,
 *  `objeto:doc`); sin ninguna, todas. `siHay`: una de `fuentes` que esa máquina no tiene se deja fuera, en vez de ser un
 *  error que tumba a las demás. */
export async function buscar(q: string, limite = 30, releer = false, puesto = '', fuentes: readonly string[] = [],
    siHay = false): Promise<Respuesta<JsonBusqueda>> {
    return await deServe<JsonBusqueda>(`/buscar?q=${encodeURIComponent(q)}&limite=${limite}${releer ? '&releer=true' : ''}`
        + (puesto ? `&primero=${encodeURIComponent(puesto)}&mundo=${encodeURIComponent(puesto)}&mundo=sin-clasificar` : '')
        + fuentes.map(f => `&fuente=${encodeURIComponent(f)}`).join('') + (siHay ? '&si_hay=true' : ''), 30000);
}

/** Que telar empiece a leer lo que busca (`POST /buscar/preparar`), sin esperar: mientras se escribe, se lee. */
export async function prepararBusqueda(): Promise<Respuesta<{ leyendo: string[] }>> {
    return await aServe<{ leyendo: string[] }>('POST', '/buscar/preparar', 5000);
}


export async function objeto(direccion: string, tope = 20000): Promise<Respuesta<JsonObjeto>> {
    return await deServe<JsonObjeto>(`/objetos/${enRuta(direccion)}`, tope);
}

/** Los de un tipo que sabe listarlos (`telar objeto <tipo>:`). */
export async function objetosDe(tipo: string): Promise<Respuesta<{ objetos: JsonObjeto[]; fallas?: string[] }>> {
    return await deServe(`/objetos/${enRuta(`${tipo}:`)}`, 20000);
}

/** Una tarea nueva, con su archivo (`telar objeto tarea: crear`): `titulo` y lo que acepta su `nueva` (vence, proyecto,
 *  tamano…). Desde una pantalla, `crearTarea` de web/tarea-nueva.ts, que pregunta lo que el repositorio exija. */
export async function crearTarea(params: Record<string, string>): Promise<Respuesta<{ id: string; titulo: string }>> {
    const r = await accionObjeto('tarea:', 'crear', params);
    return { ...r, datos: r.datos?.objeto ?? undefined };
}

/** Una idea nueva en el backlog de un producto (`telar objeto idea: crear`): `producto` (su ruta), `titulo`, y su `texto` y sus
 *  campos si van. */
export async function crearIdea(params: Record<string, string>): Promise<Respuesta<JsonObjeto>> {
    const r = await accionObjeto('idea:', 'crear', params);
    return { ...r, datos: r.datos?.objeto ?? undefined };
}

/** Correr una acción de un objeto con sus parámetros, sobre la versión que se está mirando (si cambió, 409). */
export async function accionObjeto(direccion: string, accion: string, params: Record<string, string>, version = ''): Promise<Respuesta<{ objeto?: JsonObjeto | null; resultado?: unknown }>> {
    return await aServe<{ objeto?: JsonObjeto | null; resultado?: unknown }>('POST', `/objetos/${enRuta(direccion)}/acciones/${encodeURIComponent(accion)}`,
        40000, { params, ...(version ? { version } : {}) });
}

/** Los procesos periódicos (`telar periodicos`), de esta máquina o de `[periodicos] en`. */
export interface JsonPeriodico {
    nombre: string; cuando: string; tipo: 'comando' | 'mensaje'; comando: string; mensaje: string; hilo: string;
    max_abiertos: number; argumentos: string[]; carpeta: string; descripcion: string; activo: boolean;
    proxima: string;
    /** corre al cambiar algo («cambio:tareas»), con su horario o sin él (`cuando` vacío); cuáles de esos cambios, y su freno:
     *  segundos entre dos corridas y cuántas en una hora. Un telar de antes no los da. */
    al?: string; que?: string[]; direccion?: string[]; quien?: string[]; pausa?: number; por_hora?: number;
    ultima: { inicio?: string; fin?: string; codigo?: number; resultado?: string; corriendo?: boolean; hilo?: string; por?: string };
    /** el módulo que lo trae, o si lo declara un `[disparadores.x]`: no se cambia desde aquí, sino allá */
    modulo?: string; disparador?: boolean;
    /** el agente residente al que se le encarga (con `mensaje`); vacío, un hilo nuevo cada vez */
    agente?: string;
    /** con un hilo nuevo cada vez: el agente residente del que es cada uno (sin colgar de él). Un telar de antes no lo da */
    de?: string;
    /** con un hilo nuevo cada vez: el hilo del que cuelga cada uno (el de un proyecto) */
    padre?: string;
    /** los procesos cuyo resultado usa (declarado), y los que nombra pero no existen */
    despues?: string[]; despues_falta?: string[];
    /** a quién le llega: un agente (deducido de un comando que encarga, si `inferido`), un hilo nuevo o nadie */
    destino?: { tipo: 'agente' | 'hilo' | 'comando'; agente: string; inferido: boolean };
    /** con `calendario`: sus corridas en los días pedidos */
    corridas?: JsonCorrida[];
}
/** Una corrida de un proceso, en la zona de los periódicos: su día y su minuto (así la página no cuenta zonas). */
export interface JsonCorrida {
    dia: string; min: number; en: string;
    estado: 'bien' | 'corrio' | 'fallo' | 'saltado' | 'corriendo' | 'falto' | 'sin-registro' | 'proxima' | 'pausado';
    resultado?: string; hilo?: string;
    /** fuera de su horario: alguien lo corrió a mano */
    manual?: boolean;
    /** fuera de su horario: corrió por este cambio («tarea:T84 completar, persona») */
    por?: string;
}
/** Un agente residente de la máquina de los periódicos: a quién se le puede encargar uno. */
export interface JsonAgentePer { clave: string; nombre: string; carpeta: string; icono: string }
export interface JsonPeriodicos { maquina: string; archivo: string; zona: string; procesos: JsonPeriodico[]; agentes?: JsonAgentePer[] }
/** `telar periodicos calendario`: lo mismo, con las corridas de `dias` días desde `desde`, y la hora de allá. */
export interface JsonCalendarioPer extends JsonPeriodicos { desde: string; dias: number; ahora: string }

/** Un verbo de `telar periodicos`, por la API (que lo pide a la máquina donde viven, por el bus). */
async function periodicosPor<T>(argv: string[], timeout: number): Promise<Respuesta<T>> {
    return await aServe<T>('POST', '/periodicos', timeout, { argv });
}
export const periodicos = async () => await deServe<JsonPeriodicos>('/periodicos', 30000);
export const periodicosCalendario = (desde: string, dias: number) =>
    periodicosPor<JsonCalendarioPer>(['calendario', ...(desde ? ['--desde', desde] : []), '--dias', String(dias)], 30000);
export const periodicosLog = (nombre: string) => periodicosPor<{ nombre: string; log: string }>(['log', nombre, '--lineas', '200'], 30000);
export const periodicosHorario = (cuando: string) =>
    periodicosPor<{ valido: boolean; cuando: string; proximas: string[]; error: string }>(['horario', cuando, '--n', '3'], 30000);
export interface JsonSkill { nombre: string; descripcion: string; origen: string }
export const periodicosSkills = (carpeta: string) =>
    periodicosPor<{ carpeta: string; skills: JsonSkill[] }>(['skills', ...(carpeta ? ['--carpeta', carpeta] : [])], 30000);
/** Cambiar uno: `nuevo`, `editar`, `pausar`, `activar`, `borrar`, `ahora`, con sus banderas. */
export const periodicosOrden = (args: string[]) => periodicosPor<{ ok: boolean; hecho: string }>(args, 60000);

/** Una conversación del agente, entera, para leerla. */
export interface JsonConversacion {
    conversacion: string; archivo: string; hilo: string;
    mensajes: { quien: 'usuario' | 'agente' | 'herramienta'; hora: string; texto: string }[];
}

export const conversacion = async (id: string) => await deServe<JsonConversacion>(`/conversaciones/${encodeURIComponent(id)}`, 20000);

/** `telar mensaje --guardado <clave>`: un hilo nuevo con el agente y el mensaje de ese atajo. */
export const atajo = async (tecla: string) =>
    await aServe<{ hilo: string; mensaje: string }>('POST', `/atajos/${encodeURIComponent(tecla)}`, 30000);


/** `telar config --directorios a,b`: de qué carpetas salen los hilos. Vacío: las del perfil. */
export const directoriosHilos = (carpetas: string) => ajusteConfig('directorios', carpetas);

/** `telar config --reunion`: qué decirle al agente al preparar una reunión. Vacío: el de fábrica. */
export const plantillaReunion = (texto: string) => ajusteConfig('reunion', texto);

/** `telar config --proyecto`: qué decirle al agente al abrir un proyecto. Vacío: el de fábrica. */
export const plantillaProyecto = (texto: string) => ajusteConfig('proyecto', texto);

/** `telar config --calendario gws|ninguno|<dirección>`: elegir de dónde sale la agenda. */
export const elegirCalendario = (valor: string) => ajusteConfig('calendario', valor);

/** Un ajuste de la configuración (`PUT /config/<ajuste>`). */
async function ajusteConfig(ajuste: string, valor: string): Promise<Salida> {
    const r = await aServe<{ archivo: string }>('PUT', `/config/${ajuste}`, 20000, { valor });
    return r.error ? { ok: false, codigo: 1, out: '', err: r.error } : { ok: true, codigo: 0, out: r.datos?.archivo ?? '', err: '' };
}

/** Las rutas absolutas, que es lo único que sirve para abrir un archivo desde aquí.
 *
 *  telar devuelve `ruta` y `documento` tal como los tenga, y si la raíz que le dieron era
 *  relativa, lo son. El par `relativa`/`relativo` sí es siempre relativo a la raíz: con una
 *  raíz absoluta, pegarlos da la ruta buena. Con una raíz relativa no se toca nada, porque
 *  adivinar el directorio de trabajo de otro proceso es peor que no abrir el archivo. */
export function conRutasAbsolutas(h: JsonHilo, raiz: string): JsonHilo {
    if (!raiz || !esAbsoluta(raiz)) return h;
    const ruta = h.ruta && !esAbsoluta(h.ruta) && h.relativa ? unir(raiz, h.relativa) : h.ruta;
    const f = h.ficha;
    const ficha = f && f.documento && !esAbsoluta(f.documento) && f.relativo
        ? { ...f, documento: unir(raiz, f.relativo) }
        : f;
    return ruta === h.ruta && ficha === f ? h : { ...h, ruta, ficha };
}

// ───────────────────────── las órdenes que usa la vista ─────────────────────────

export async function hilos(conFicha: boolean, orden: string): Promise<Respuesta<JsonHilos>> {
    const q = new URLSearchParams({ orden, ...(conFicha ? {} : { ficha: 'false' }) }).toString();
    return await deServe<JsonHilos>(`/hilos?${q}`, conFicha ? 30000 : 8000);
}

export const ficha = async (hilo: string) => await deServe<JsonFichaOrden>(`/ficha?hilo=${encodeURIComponent(hilo)}`, 30000);

/** Sin `local`, se consulta a los proveedores declarados y puede tardar lo que tarden. */
/** Lo que cambió en una colección después de un número (`GET /cambios`, docs/contratos.md «Los cambios»). */
export interface JsonCambios {
    coleccion: string; maquina?: string; serie: string; desde: number; hasta: number;
    /** no se puede decir qué falta (`motivo`): releer la colección entera, una vez */
    todo: boolean; motivo?: string;
    cambios: { n: number; direccion?: string; que?: string; quien?: string; cuando?: string }[];
    /** cómo quedaron las filas del día de lo que cambió: la que cambió y no está, ya no es del día */
    filas?: JsonFila[] | null;
    /** todas las casillas de documentos del día, si cambió alguna; si no, null */
    casillas?: JsonFila[] | null;
}
/** Lo que cambió desde `leido`. `clave`: `tareas`, o `tareas@puerto` lo que numeró otra máquina. */
async function cambiadas(clave: string, leido: cambiosNumerados.Numero | undefined, mas: Record<string, string> = {}): Promise<Respuesta<JsonCambios>> {
    const [coleccion, maquina] = clave.split('@');
    const q = new URLSearchParams({ coleccion, desde: String(leido?.n ?? 0), ...(leido ? { serie: leido.serie } : {}),
        ...(maquina ? { maquina } : {}), ...mas });
    return await deServe<JsonCambios>(`/cambios?${q.toString()}`, 60000);
}
cambiosNumerados.preguntarCon(async (clave, leido) => (await cambiadas(clave, leido)).datos);
/** Lo mismo, con las filas del día de las tareas que cambiaron. */
export const tareasCambiadas = (clave: string, leido: cambiosNumerados.Numero | undefined, dia: string): Promise<Respuesta<JsonCambios>> =>
    cambiadas(clave, leido, { con: 'filas', ...(dia ? { dia } : {}) });
/** Hasta dónde va cada colección ahora, por si un aviso se perdió (la página estuvo oculta, o el laptop durmió). */
export async function numerosDeAhora(): Promise<void> {
    const r = await deServe<{ numeros: cambiosNumerados.Numeros }>('/cambios', 15000);
    cambiosNumerados.ver(r.datos?.numeros);
}

export async function hoy(local: boolean, dia = ''): Promise<Respuesta<JsonHoy>> {
    const q = new URLSearchParams({ ...(local ? { local: 'true' } : {}), ...(dia ? { dia } : {}) }).toString();
    return await deServe<JsonHoy>(`/hoy${q ? `?${q}` : ''}`, local ? 20000 : 60000);
}

/** Despertar un hilo (`POST /despertar`, telar.dormir, telar.alcance): el de aquí en su ventana; el de otra máquina
 *  (`maquina`), pidiéndoselo a ella. `hecho` vacío si no dormía. Con `cola` (un botón), como esté (uno cerrado se retoma)
 *  y, si su máquina está fuera de línea, en cola hasta que vuelva (`en_cola`); `texto`, su primer mensaje. */
export async function despertar(hilo: string, maquina = '', o: { cola?: boolean; texto?: string } = {}):
    Promise<Respuesta<{ hecho: string; en_cola?: boolean; aviso?: string }>> {
    return await aServe<{ hecho: string; en_cola?: boolean; aviso?: string }>('POST', '/despertar', 60000,
        { hilo, maquina, ...(o.cola ? { cola: true } : {}), ...(o.texto ? { texto: o.texto } : {}) });
}

/** Lo que muestra esta página (`POST /mirando`): lo que se mira no se duerme (telar.dormir). */
export async function mirando(pagina: string, hilo: string, maquina = ''): Promise<Respuesta<{ ok: boolean }>> {
    return await aServe<{ ok: boolean }>('POST', '/mirando', 10000, { pagina, hilo, maquina });
}

export async function ir(hilo: string, crear = false, remoto = ''): Promise<Salida> {
    const r = await aServe<{ hilo: string; hecho: string }>('POST', '/ir', remoto ? 60000 : 20000, { hilo, crear, remoto });
    return r.error ? { ok: false, codigo: 1, out: '', err: r.error } : { ok: true, codigo: 0, out: `→ «${r.datos?.hilo ?? hilo}»`, err: '' };
}

/** Una skill que el agente de un hilo tiene a mano (`telar agente skills`). */
export interface JsonSkill {
    nombre: string; descripcion: string; origen: string; alcance: string; ruta: string;
    /** cuántas veces se usó en la conversación del hilo */
    usada: number;
}
type JsonSkills = { hilo: string; conversacion: string; remoto: boolean; skills: JsonSkill[] };
export const skills = async (hilo: string, carpeta = '') => await deServe<JsonSkills>(
    `/skills?hilo=${encodeURIComponent(hilo)}${carpeta ? `&carpeta=${encodeURIComponent(carpeta)}` : ''}`, 30000);

/** Una instrucción (`POST /actuar`, docs/propuestas/instruccion.md): lo que se le pide a un hilo o a un agente, con el
 *  contexto de una entidad. `a` vacío es su hilo; `nuevo`, uno nuevo para ella; sin `direccion` ni `fila`, solo lo
 *  pedido, a quien diga `a`. `fila`: la de un pendiente que la pantalla ya tiene (ahorra buscarlo). */
export interface PedidoInstruccion {
    direccion?: string; a?: string; nuevo?: boolean; skill?: string; nota?: string; escribir?: boolean; fila?: FilaConocida;
    /** sin entidad y con `nuevo`: cómo se llama el hilo nuevo */
    nombre?: string;
    /** un texto que va entero, con sus líneas, debajo de lo pedido (lo que mostraba la pestaña de un módulo) */
    contexto?: ContextoLibre;
}
/** Lo que acompaña a lo escrito sin ser una cosa (un chat, la pantalla que se mira): su texto, cómo se llama, de dónde viene
 *  y, si tiene, su dirección (`pestana:tareas?área=Norte`, `archivo:docs/plan.md#L12-L18`), que el agente abre con `telar objeto`. */
export interface ContextoLibre { texto: string; titulo?: string; origen?: string; direccion?: string }
/** La fila de un pendiente, entera o lo que se sepa de ella (su ref, al menos). */
export type FilaConocida = Partial<JsonFila> & { ref: string };
/** `como`: encargado, enviado, escrito (sin mandar), abierto (un hilo nuevo que arrancó con ella) o «por el bus»;
 *  `aviso`, lo que no salió aunque se mandó (no quedó en la historia de la tarea) */
export interface JsonActuado { destino: string; como: string; prompt: string; maquina?: string; aviso?: string }
export async function actuar(p: PedidoInstruccion): Promise<Respuesta<JsonActuado>> {
    return await aServe<JsonActuado>('POST', '/actuar', 90000, p);
}
/** Adónde iría una instrucción sobre una entidad sin elegir a quién (su hilo), y su contexto (`telar mensaje … --donde`).
 *  `como`: hilo, dormido (se retoma), abrir (no tiene: se le abre uno), agente (se le encarga) o bus (en otra máquina);
 *  vacío, con `falta`, si no tiene hilo propio. */
export interface JsonAdonde {
    destino: string; como: string; maquina: string; carpeta: string; nuevo: boolean; contexto: string; falta: string; titulo: string;
    /** la entidad es un hilo o un agente: a sí mismo no se le manda su contexto */
    propio: boolean;
}
export const adonde = async (direccion: string, fila?: FilaConocida) =>
    await aServe<JsonAdonde>('POST', '/actuar/adonde', 60000, { direccion, ...(fila ? { fila } : {}) });

/** La conversación sobre una cosa de la página (telar.servicios.conversar): el hilo donde se conversa, desde cuándo y cómo
 *  se la nombró. */
export interface JsonLigada { hilo: string; desde?: string; sobre?: string }
/** Lo escrito, a la conversación de una cosa (`POST /conversar`): `llave`, la de su barra; la cosa (`direccion`, `fila`,
 *  `contexto`) solo cuenta la primera vez, cuando se abre su hilo. */
export interface PedidoConversar {
    llave: string; nota: string; direccion?: string; fila?: FilaConocida; contexto?: ContextoLibre;
    /** cómo se llama la cosa (el título del hilo nuevo) y cómo se la nombra en el encuadre («esta lectura») */
    nombre?: string; sobre?: string;
}
/** `como`: abierto (un hilo nuevo, `nueva`), o lo de la instrucción (enviado, retomado, por el bus) */
export interface JsonConversado { llave: string; hilo: string; maquina?: string; como: string; nueva?: boolean; prompt?: string; desde?: string; aviso?: string }
/** Las cosas que tienen una conversación, por la llave de su barra (`GET /conversar`). */
export const conversaciones = async () => await aServe<{ conversaciones: Record<string, JsonLigada> }>('GET', '/conversar', 20000);
export const conversar = async (p: PedidoConversar) => await aServe<JsonConversado>('POST', '/conversar', 90000, p);
/** La cosa queda sin conversación: la próxima vez se abre otra. */
export const soltarConversacion = async (llave: string) =>
    await aServe<{ llave: string; soltada: boolean }>('DELETE', `/conversar?llave=${encodeURIComponent(llave)}`, 20000);

/** Lo último de un hilo (`telar hilo leer`), de esta máquina o de otra por el bus: el JSON tal cual. */
export async function leerHilo(hilo: string, ultimos: string, maquina = ''): Promise<Salida> {
    const q = new URLSearchParams({ hilo, ultimos, ...(maquina ? { maquina } : {}) }).toString();
    const r = await deServe<unknown>(`/hilos/leer?${q}`, 35000);
    return r.error ? { ok: false, codigo: 1, out: '', err: r.error } : { ok: true, codigo: 0, out: JSON.stringify(r.datos), err: '' };
}

/** `telar compartir`: a dónde se puede llevar algo compartido, y llevarlo. El JSON tal cual. */
export async function compartirDestinos(): Promise<Salida> {
    const r = await deServe<unknown>('/compartir/destinos', 15000);
    return r.error ? { ok: false, codigo: 1, out: '', err: r.error } : { ok: true, codigo: 0, out: JSON.stringify(r.datos), err: '' };
}
export async function compartir(a: string, url: string, texto: string, titulo: string): Promise<Salida> {
    const r = await aServe<unknown>('POST', '/compartir', 40000, { a, url, texto, titulo });
    return r.error ? { ok: false, codigo: 1, out: JSON.stringify({ ok: false, error: r.error }), err: r.error } : { ok: true, codigo: 0, out: JSON.stringify(r.datos), err: '' };
}

/** Un mensaje entre hilos por el bus, como lo guarda su registro (`telar mensaje --registro`). */
export interface JsonMensajeBus {
    id: string; de: string; para: string; tipo: string; texto: string; creado: string;
    persona?: string; saltos?: number; estado?: 'enviado' | 'retenido' | 'descartado'; motivo?: string;
    /** su cadena (telar.cadenas): cuál es, quién la empezó y cuántos mensajes lleva; un telar de antes no la dice */
    cadena?: { id: string; empezo: string; n: number };
    /** si se retuvo: qué freno la cortó, y si la conversación siguió después (solo al pedir los retenidos) */
    corte?: 'bucle' | 'presupuesto' | 'hora'; retomada?: boolean;
    /** si se descartó: cuándo y quién */
    descartado?: string; descartado_por?: string;
}
/** Los últimos mensajes entre hilos, de todas las máquinas. Sin bus, error (y la pestaña no los muestra). */
export const mensajesBus = async (n = 60) => await deServe<{ mensajes: JsonMensajeBus[] }>(`/mensajes?n=${n}`, 30000);
/** Los que un freno retuvo y nadie soltó ni descartó. */
export const mensajesRetenidos = async () => await deServe<{ mensajes: JsonMensajeBus[] }>('/mensajes?retenidos=true', 30000);
/** «ahora no» (`POST /esperas/despues`): sacar una espera de Táctica hasta mañana a primera hora, o hasta que cambie (otra
 *  versión), sin contestar nada; con `quitar`, que vuelva ya («volver a táctica»). Se guarda donde vive la espera. */
export const paraDespues = async (direccion: string, version: string, maquina = '', quitar = false) =>
    await aServe<{ ok: boolean; hasta?: string; quitadas?: number; desde?: string }>('POST', '/esperas/despues', 20000,
        { direccion, version, maquina, quitar });


/** Un módulo instalado (`GET /modulos`): activo o apagado, su carpeta y de dónde vino. */
export interface JsonModuloInstalado {
    nombre: string; activo: boolean; carpeta: string; descripcion: string; aporta: string[];
    fuente: string; version: string; ref: string; catalogo: string; enlazado: boolean; instalado: string;
    a_mano: boolean; pide: string[]; confianza: string; nueva: string;
    /** si trae pantalla de configuración (`[configurar]`): `configurarModulo` la pide */
    configurar?: boolean;
}
/** Uno de un catálogo (`GET /modulos/catalogo`): `confianza` es oficial, equipo o sin revisar. */
export interface JsonModuloDisponible {
    nombre: string; descripcion: string; fuente: string; version: string; autor: string; etiquetas: string[];
    telar: string; permisos: Record<string, unknown> | null; catalogo: string; confianza: string;
    instalado: boolean; le_sirve: boolean;
}
export const modulosInstalados = async () => await deServe<{ modulos: JsonModuloInstalado[] }>('/modulos', 30000);
export const modulosCatalogo = async (forzar = false) =>
    await deServe<{ disponibles: JsonModuloDisponible[]; problemas: string[] }>(`/modulos/catalogo${forzar ? '?forzar=true' : ''}`, 30000);
/** Una consulta a un módulo (`GET /modulos/<módulo>/<verbo>`: una orden suya con `consulta = true`), con el JSON que da.
 *  Sin el módulo aquí, `estado` 404. */
export const consultaModulo = async <T>(modulo: string, verbo: string) =>
    await deServe<T>(`/modulos/${encodeURIComponent(modulo)}/${encodeURIComponent(verbo)}`, 60000);
export const modulosAccion = async (accion: string, nombre: string) =>
    await aServe<{ salida: string }>('POST', `/modulos/${encodeURIComponent(accion)}`, 600000, { nombre });

/** Un agente residente, como lo da `telar agentes --json` (docs/contratos.md). */
export interface JsonAgente {
    clave: string; nombre: string; direccion: string; carpeta: string; definicion: string; para: string; modelo: string;
    residente: boolean; hilos: string[]; en: string; problemas: string[];
    /** siempre (lo mantiene abierto el nodo), a-pedido (se abre cuando le llega algo) o no */
    presencia?: 'siempre' | 'a-pedido' | 'no';
    publico?: boolean;
    /** uno o dos caracteres que la lista pone junto a cada hilo suyo */
    icono?: string;
    /** el mundo de `[mundos]` que declara su agente.toml ("" o sin él: va por su carpeta) */
    mundo?: string;
    politica?: { permite?: string[]; pregunta?: string[]; niega?: string[] };
}
/** Un encargo, en corto (telar.encargo): su estado va pedido → corriendo → hecho | falló | cancelado. */
export interface JsonEncargoCorto { id: string; estado: string; texto: string; de?: string; creado?: string; actualizado?: string; resultado?: string }
/** Un agente en la vista de agentes (`GET /agentes`): su definición y su estado donde vive. */
export interface JsonEstadoAgente {
    agente: JsonAgente; maquina: string; aqui: boolean; vivo: boolean; atencion: string;
    conversacion: { id: string; peso: number; tope: number } | null;
    /** si está rotando su conversación: lo mismo que el `operando` de su hilo (componentes/operando.ts); `rotacion`, la
     *  fase de adentro, con su nombre de antes (un telar viejo dice solo eso) */
    operando?: Operando | null; rotacion: string;
    relevo: { cuando: string } | null; encargos: JsonEncargoCorto[]; sin_noticias?: boolean;
    /** su máquina respondió sin él: su carpeta está solo en esta. El texto dice dónde debería vivir y qué hacer */
    solo_aqui?: string;
    /** los hilos que abrió (no los suyos): para verlos, o archivarlos de una vez */
    abrio?: { hilo: string; vivo: boolean; archivado: boolean; cuando: string }[];
    /** su mundo de `[mundos]`, por su carpeta; "" sin clasificar; sin `[mundos]`, no viene */
    mundo?: string;
}
export const agentes = async () => await deServe<{ agentes: JsonEstadoAgente[]; problemas: string[] }>('/agentes', 40000);
/** Rotar ya la conversación de un agente, con relevo (`POST /agentes/rotar`). */
export const rotarAgente = async (hilo: string, maquina = '') =>
    await aServe<{ hecho?: string }>('POST', '/agentes/rotar', 30000, { hilo, maquina });
/** Eliminar a un agente (`POST /agentes/eliminar`), en la máquina donde vive: sus hilos al archivo, su carpeta a
 *  `_eliminados`. Nada se borra: `restaurarAgente` lo trae de vuelta. */
export const eliminarAgente = async (agente: string, maquina = '') =>
    await aServe<{ ok: boolean; clave: string; nombre: string; carpeta: string; archivados: string[]; sin_archivar: string[] }>(
        'POST', '/agentes/eliminar', 120000, { agente, maquina });
/** Abrir el hilo de un agente, retomando su conversación (`POST /agentes/abrir`), donde viva. Si quedó con una shell
 *  (se abrió antes de elegir el motor), la reemplaza. 409 si falta el motor. */
export const abrirAgente = async (agente: string, maquina = '') =>
    await aServe<{ ok: boolean; hilo: string; hecho: string }>('POST', '/agentes/abrir', 60000, { agente, maquina });
/** `telar config`, `[agente] nombre`: con qué se abren los hilos y los agentes (claude-code o ninguno). */
export const motorAgentes = (valor: string) => ajusteConfig('motor', valor);
/** Los agentes eliminados que se pueden traer de vuelta: los de esta máquina (su `carpeta`) y los que se eliminaron en
 *  otra cuyo movimiento todavía no llega a esta (`maquina`, sin carpeta). */
export const agentesEliminados = async () =>
    await deServe<{ eliminados: { clave: string; nombre: string; carpeta: string; maquina?: string; mundo?: string }[] }>('/agentes/eliminados', 15000);
/** Traer de vuelta a un eliminado (`POST /agentes/restaurar`): aquí, o en `maquina` (la que lo eliminó). */
export const restaurarAgente = async (agente: string, maquina = '') =>
    await aServe<{ ok: boolean; clave: string; nombre: string; carpeta: string }>('POST', '/agentes/restaurar', 120000, { agente, maquina });
/** Un agente residente nuevo (`POST /agentes/nuevo`) donde viven los agentes: aquí, o en la máquina de `[agentes] en`
 *  (`maquina`, por el bus; si no responde, no se crea nada). Su carpeta queda commiteada y subida. */
export const nuevoAgente = async (nombre: string, para = '') =>
    await aServe<{ clave: string; nombre: string; carpeta: string; configurado: boolean; maquina?: string }>(
        'POST', '/agentes/nuevo', 120000, { nombre, para });
/** La ficha de un agente para la barra de la derecha (`GET /agentes/del-hilo`): su definición, su CLAUDE.md, su
 *  último relevo y el peso de su conversación (`aqui`: si vive en esta máquina; si no, esas dos no se saben). */
export interface JsonFichaAgente {
    agente: JsonAgente; claude_md: string; definicion_texto: string; aqui: boolean;
    encargos?: JsonEncargoCorto[];
    relevo: { texto: string; ruta: string; cuando: string } | null;
    conversacion: { id: string; peso: number; tope: number } | null;
    /** si está rotando su conversación (componentes/operando.ts); `rotacion`, la fase con su nombre de antes */
    operando?: Operando | null;
    rotacion: string;
}
export const fichaAgente = async (hilo: string, maquina = '') =>
    await deServe<JsonFichaAgente>(`/agentes/del-hilo?hilo=${encodeURIComponent(hilo)}${maquina ? `&maquina=${encodeURIComponent(maquina)}` : ''}`, 15000);

/** Una nota del hilo (`GET /hilos/notas`, docs/contratos.md «telar notas»): algo que conviene recordar de su conversación.
 *  `autor`: `persona`, `hilo:<nombre>` o `agente:<clave>`; `nueva`: la dejó un hilo o un agente y la persona no la ha visto;
 *  `al_terminar`: «escribir» o «enviar» si sale como prompt cuando su agente termine el turno; `mandada`: cuándo se mandó
 *  como prompt la última vez ("" si nunca), y `como`. */
export interface JsonNotaHilo {
    id: string; texto: string; autor?: string; creado?: string; editado?: string; nueva?: boolean; al_terminar?: string;
    mandada?: string; como?: string;
}
/** Las de un hilo, en el orden en que se crearon (las mandadas también), y si su agente está en lo suyo ahora
 *  («trabajando», «espera» o ""). */
export interface JsonNotasHilo { hilo: string; maquina?: string; notas: JsonNotaHilo[]; ocupado?: string }
/** Lo que pasó al mandarla: «escrito», «enviado» o «en espera». */
export interface JsonMandado { hilo: string; id: string; como: string; al_terminar?: string; maquina?: string }

const conMaquina = (maquina: string) => maquina ? `&maquina=${encodeURIComponent(maquina)}` : '';
export const notasHilo = (hilo: string, maquina = '') =>
    deServe<JsonNotasHilo>(`/hilos/notas?hilo=${encodeURIComponent(hilo)}${conMaquina(maquina)}`, 30000);
export const crearNotaHilo = (hilo: string, maquina: string, texto: string) =>
    aServe<JsonNotaHilo>('POST', '/hilos/notas', 30000, { hilo, maquina, texto });
export const editarNotaHilo = (hilo: string, maquina: string, id: string, texto: string) =>
    aServe<JsonNotaHilo>('PATCH', '/hilos/notas', 30000, { hilo, maquina, id, texto });
export const borrarNotaHilo = (hilo: string, maquina: string, id: string) =>
    aServe<JsonNotaHilo>('DELETE', `/hilos/notas?hilo=${encodeURIComponent(hilo)}&id=${encodeURIComponent(id)}${conMaquina(maquina)}`, 30000);
export const mandarNotaHilo = (hilo: string, maquina: string, id: string, o: { enviar?: boolean; esperar?: boolean; no_esperar?: boolean }) =>
    aServe<JsonMandado & JsonNotaHilo>('POST', '/hilos/notas/mandar', 60000, { hilo, maquina, id, ...o });
/** La persona las vio: las de un hilo o un agente dejan de ser nuevas. */
export const verNotasHilo = (hilo: string, maquina = '') =>
    aServe<{ hilo: string; vistas: number }>('POST', '/hilos/notas/vistas', 30000, { hilo, maquina });

/** Los códigos que nombra un hilo (`GET /codigos`, docs/contratos.md «telar codigos»): los que define su carpeta y
 *  salen de su archivo (`codigos`, por clase), y los que nombra su conversación (`conversacion`, el último primero). */
export interface JsonCodigo {
    codigo: string; clase: string; titulo: string; archivo: string; linea: number; forma: string;
    definiciones: number; nombrado_en: number; resumen?: string; en_conversacion?: number;
}
export interface JsonCodigoNombrado {
    codigo: string; tipo: 'codigo' | 'tarea'; veces: number; ultimo: number; extracto: string;
    titulo?: string; estado?: string; direccion?: string; archivo?: string; linea?: number;
}
export interface JsonClaseCodigos { prefijo: string; nombre: string; archivo: string; cuantos: number }
export interface JsonDefinicion {
    codigo: string; archivo: string; linea: number; forma: string; titulo: string; seccion: string;
    texto?: string; campos?: Record<string, string>;
}
export interface JsonDetalleCodigo {
    codigo: string; tipo: 'codigo' | 'tarea'; definiciones?: JsonDefinicion[];
    nombrado_en?: { archivo: string; lineas: number[] }[];
    conversacion?: { veces: number; ultimo: number; extracto: string };
    direccion?: string; titulo?: string; estado?: string;
}
export interface JsonCodigos {
    hilo: string; maquina: string; carpeta: string; archivos: number; truncado: boolean;
    clases: JsonClaseCodigos[]; codigos: JsonCodigo[]; conversacion: JsonCodigoNombrado[];
    tareas_en: string; aviso: string; detalle?: JsonDetalleCodigo;
    /** las ramas que suman a la carpeta, y los documentos que vienen de una: su clave (`README.md@rama` si la carpeta
     *  también lo tiene) → su ruta, su rama y su archivo */
    ramas?: string[]; de_rama?: Record<string, { ruta: string; rama: string; archivo: string }>;
}
export const codigos = async (hilo: string, maquina = '', codigo = '') =>
    await deServe<JsonCodigos>(`/codigos?hilo=${encodeURIComponent(hilo)}${maquina ? `&maquina=${encodeURIComponent(maquina)}` : ''}`
        + (codigo ? `&codigo=${encodeURIComponent(codigo)}` : ''), 30000);

/** Lo que carga el contexto de un hilo (`GET /contexto`, docs/contratos.md «telar hilo contexto»): cuánto pesa ahora y
 *  desde cuándo, una cuenta por grupo (lo de Claude Code, lo que carga al empezar, al entrar a carpetas, lo que leyó,
 *  lo que se repite, lo de otros hilos y la conversación) y cada cosa con su ruta y su tamaño, en tokens. */
export interface JsonItemCarga {
    grupo: string; clase: string; nombre: string; ruta?: string; veces: number; tokens: number; caracteres?: number;
    primera?: string; ultima?: string;
    /** lo que una compactación ya resumió */
    antes?: { veces: number; tokens: number };
    /** por dónde llegó: Read, Bash, al compactar, cambió afuera */
    vias?: string[];
    /** no está en la conversación como texto: se dedujo de lo medido */
    deducido?: boolean;
    /** dónde está su texto en la conversación, las últimas veces que entró: se pide con `cargaPieza` */
    piezas?: string[];
}
export interface JsonGrupoCarga { clave: string; nombre: string; para: string; cuantos: number; tokens: number }
export interface JsonCarga {
    hilo: string; maquina: string; agente: string; conversacion: string; carpeta: string; casa: string;
    desde: { que: string; hora: string; como?: string; antes?: number; despues?: number };
    compactaciones: number; total: number; medido: boolean; hora: string; modelo: string; al_empezar: number | null;
    caracteres_por_token: number; grupos: JsonGrupoCarga[]; items: JsonItemCarga[]; truncado: boolean;
}
export const carga = async (hilo: string, maquina = '') =>
    await deServe<JsonCarga>(`/contexto?hilo=${encodeURIComponent(hilo)}${maquina ? `&maquina=${encodeURIComponent(maquina)}` : ''}`, 30000);

/** El texto de una cosa del contexto (`GET /contexto/pieza`): lo que el modelo vio, de a trozos con tope; `falta`, lo
 *  que queda después de este trozo (se pide con `desde`). */
export interface JsonPiezaCarga {
    hilo: string; maquina: string; conversacion: string; texto: string; caracteres: number; desde: number; falta: number; partes: number;
}
export const cargaPieza = async (hilo: string, maquina: string, conversacion: string, piezas: string[], desde = 0) =>
    await deServe<JsonPiezaCarga>(`/contexto/pieza?hilo=${encodeURIComponent(hilo)}&conversacion=${encodeURIComponent(conversacion)}`
        + `&pieza=${encodeURIComponent(piezas.join(','))}${desde ? `&desde=${desde}` : ''}${maquina ? `&maquina=${encodeURIComponent(maquina)}` : ''}`, 30000);

/** La versión de telar (`GET /version`): la que corre, la última en PyPI y si un clic la instala (`puede`: solo
 *  una instalación de `uv tool`); `a_mano`, qué hacer si no; `progreso`, la actualización en curso o la última. */
export interface JsonVersion {
    corre: string; ultima: string; hay_nueva: boolean; como: 'uv' | 'repo' | 'otro'; puede: boolean;
    consultado?: number | null; notas?: string; error?: string; a_mano?: string; progreso?: JsonProgreso;
    /** en un servidor con puerta, a quien la administra: su versión, si va atrás de telar y la orden para ponerla al día */
    puerta?: { version: string; atras: boolean; telar: string; url: string; actualizar?: string };
}
export interface JsonProgreso { version?: string; estado?: 'corriendo' | 'listo' | 'fallo'; desde?: number; hasta?: number; error?: string; log?: string }
export const version = async (forzar = false) => await deServe<JsonVersion>(`/version${forzar ? '?forzar=true' : ''}`, 20000);
export const actualizar = async (v: string) => await aServe<JsonProgreso>('POST', '/actualizar', 30000, { version: v });
export const progresoActualizar = async () => await deServe<JsonProgreso>('/actualizar', 10000);
/** La versión que contesta el servicio ahora (`/salud`): cambia cuando la actualización lo reinició. */
export const versionCorriendo = async () => (await deServe<{ version?: string }>('/salud', 5000)).datos?.version ?? '';

/** Un hilo de otra persona, como lo publica su nodo (telar.entre_personas): nunca su conversación. */
export interface JsonHiloColega { nombre: string; ext: string; vivo: boolean; carpeta: string; resumen: string }
/** Los hilos de las otras personas del bus (`GET /directorio`), por persona y máquina; `al_dia`: si su nodo
 *  publicó hace poco (si no, la lista puede estar vieja). */
export interface JsonDirectorio {
    yo: string;
    personas: { persona: string; maquinas: { maquina: string; publicado: string; visto: string; al_dia: boolean; hilos: JsonHiloColega[] }[] }[];
}
export const directorio = async () => await deServe<JsonDirectorio>('/directorio', 20000);
/** Un mensaje a la casilla de un hilo de otra persona (`telar mensaje persona+hilo@… -s "asunto"`). */
export const escribirColega = async (persona: string, hilo: string, texto: string) =>
    await aServe<{ id: string; persona: string; hilo: string }>('POST', '/directorio/escribir', 40000, { persona, hilo, texto });

/** Una cuenta del bus y su rol (`telar bus personas`, telar.personas). */
export interface JsonCuenta { nombre: string; rol: 'dueño' | 'admin' | 'miembro' }
/** Un pedido de entrada al bus (`telar instalar --unirse`): pendiente, o decidido hace poco (`por`, quién). */
export interface JsonPedidoEntrada {
    id: string; persona: string; estado: 'pendiente' | 'aprobado' | 'rechazado'; cuando: number;
    decidido?: number | null; por?: string; tailscale: string; desde: string; maquina?: string; equipo?: string;
}
/** La gestión de personas del bus (`GET /personas`): quién la pide (`quien`, `rol`), las cuentas y los pedidos;
 *  después de una acción, `hecho` y `falta` (si el bus no se pudo recargar). */
export interface JsonPersonas {
    dueno: string; quien: string; rol: string; personas: JsonCuenta[]; pedidos: JsonPedidoEntrada[];
    hecho?: string; falta?: string;
}
export const personas = async () => await deServe<JsonPersonas>('/personas', 40000);
/** Aprobar o rechazar un pedido (`pedido`, y el `rol` con que entra), quitar una cuenta o cambiarle el rol (`nombre`, `rol`). */
export const personasAccion = async (accion: 'aprobar' | 'rechazar' | 'quitar' | 'rol', datos: { pedido?: string; nombre?: string; rol?: string }) =>
    await aServe<JsonPersonas>('POST', `/personas/${accion}`, 40000, datos);

/** Un lugar en el servidor (telar.alojamiento), como lo ve quien lo administra. */
export interface JsonAlojado {
    persona: string; estado: string; maquina?: string; cuando?: number; listo?: number; error?: string | null;
    memoria?: string; cpu?: string;
    /** la versión de su telar (la que dijo el ayudante al crearlo o actualizarlo); `actualizando`, a cuál va */
    version?: string | null; actualizando?: string | null;
}
export interface JsonAlojamiento {
    dueno: string; quien: string; administra: boolean; servidor: string; alojamientos: JsonAlojado[];
    /** la versión del telar del servidor: a la que se actualiza un alojado */
    telar?: string;
    topes?: { memoria: string; cpu: string }; hecho?: string;
}
/** Los alojados del servidor y los topes de los nuevos (`GET /alojamiento`): solo para quien lo administra. */
export const alojamiento = async () => await deServe<JsonAlojamiento>('/alojamiento', 40000);
/** Cambiar los topes de un alojado (se aplican ya) o, con `persona` vacía, los de los nuevos. */
export const alojamientoTopes = async (persona: string, memoria: string, cpu: string) =>
    await aServe<JsonAlojamiento>('POST', '/alojamiento/topes', 60000, { persona, memoria, cpu });

/** Actualizar el telar de un alojado a la versión del servidor (corre aparte; `alojamiento()` dice cuándo terminó). */
export const alojamientoActualizar = async (persona: string) =>
    await aServe<JsonAlojamiento>('POST', '/alojamiento/actualizar', 60000, { persona });

/** Los fondos que se pueden elegir para la terminal, y cómo se ve ahora (`GET /terminal/fondos`). */
export interface JsonFondos {
    fondos: { valor: string; nombre: string; descripcion: string; tipo: 'propio' | 'modulo' }[];
    actual: { columnas: number; posicion: 'izquierda' | 'centro' | 'derecha'; fondo: string };
}
export const fondosTerminal = async () => await deServe<JsonFondos>('/terminal/fondos', 15000);
/** Cambiar un ajuste de `[terminal]`: columnas (0: todo), posicion o fondo. */
export const ajusteTerminal = async (clave: 'columnas' | 'posicion' | 'fondo', valor: string | number) =>
    await aServe<{ ok: boolean; clave: string; valor: string | number }>('PUT', `/config/terminal/${clave}`, 15000, { valor });

/** Los modos de la página y el catálogo de ajustes (`GET /modos`, telar.modos). */
export interface JsonModos {
    catalogo: { clave: string; grupo: string; nombre: string; opciones: string[]; ayuda: string }[];
    modos: { clave: string; nombre: string; valores: Record<string, string | number>; de_fabrica: boolean; cambiado: boolean;
        /** sobre qué otro modo se arma ("" sobre la base); lo que dice su tabla, a qué vuelve cada uno sin ella y de qué modo
         *  sale cada ajuste */
        base?: string; propios?: string[]; heredados?: Record<string, string | number>; origenes?: Record<string, string> }[];
}
export const modos = async () => await deServe<JsonModos>('/modos', 15000);
/** Crear o cambiar un modo: `[modos.<clave>]` con esos valores (la tabla entera, en su lugar del archivo). De uno propio,
 *  `base`: sobre qué otro modo se arma (sin ella, sobre la base de todos). */
export const guardarModo = async (clave: string, valores: Record<string, string | number>, nombre = '', base = '') =>
    await aServe<{ ok: boolean; modos: JsonModos['modos'] }>('PUT', `/modos/${encodeURIComponent(clave)}`, 15000, { valores, nombre, base });
/** Cambiar solo algunos ajustes de un modo (qué agentes y qué pestañas se ven): esas líneas de `[modos.<clave>]`, lo demás
 *  lo sigue heredando; null quita la línea. */
export const ajustarModo = async (clave: string, valores: Record<string, string | number | null>) =>
    await aServe<{ ok: boolean; modos: JsonModos['modos'] }>('PATCH', `/modos/${encodeURIComponent(clave)}`, 15000, { valores });
/** Un parámetro de los glifos (`GET /glifos`, telar.glifos): un rango (mínimo, máximo, paso) u opciones. */
export interface ParamGlifo { clave: string; grupo: string; nombre: string; base: string | number; ayuda: string;
    opciones?: string[]; minimo?: number; maximo?: number; paso?: number }
/** Los estilos de los glifos, cada uno con todos sus valores, y el catálogo de parámetros. */
export interface JsonGlifos { catalogo: ParamGlifo[]; estilos: Record<string, Record<string, string | number>> }
export const glifos = async () => await deServe<JsonGlifos>('/glifos', 15000);
/** Crear o cambiar un estilo: `[glifos.<estilo>]` con lo que difiere de fábrica. */
export const guardarEstilo = async (estilo: string, valores: Record<string, string | number>) =>
    await aServe<{ ok: boolean; estilos: JsonGlifos['estilos'] }>('PUT', `/glifos/${encodeURIComponent(estilo)}`, 15000, { valores });
/** Quitar `[glifos.<estilo>]`: uno propio desaparece; «base» vuelve a ser el de fábrica. */
export const borrarEstilo = async (estilo: string) =>
    await aServe<{ ok: boolean; estilos: JsonGlifos['estilos'] }>('DELETE', `/glifos/${encodeURIComponent(estilo)}`, 15000, {});
/** Quitar `[modos.<clave>]`: uno propio desaparece; uno de fábrica vuelve a ser el de fábrica. */
export const borrarModo = async (clave: string) =>
    await aServe<{ ok: boolean; modos: JsonModos['modos'] }>('DELETE', `/modos/${encodeURIComponent(clave)}`, 15000, {});

/** De qué mundo es un agente residente y qué lo pone ahí (telar.mundos.por_que_agente): una etiqueta de su hilo que
 *  un mundo declara (`por` «etiqueta») o la ruta declarada que calza con su carpeta (`por` «ruta», `valor` como se
 *  declaró); sin nada, `mundo` vacío: sin clasificar. */
export interface JsonAgenteMundo { clave: string; nombre: string; carpeta: string; mundo: string; por: '' | 'ruta' | 'etiqueta' | 'agente.toml'; valor: string;
    /** qué pasa con él con otro mundo puesto (su agente.toml); sin él, esconder */
    fuera_de_su_mundo?: FueraDeSuMundo }
/** Qué pasa con un agente residente con otro mundo puesto (`fuera_de_su_mundo` en su agente.toml, web/mundo.ts):
 *  esconder (el de fábrica: como lo demás de otro mundo, en ninguna parte; solo ⚙ lo nombra) o ver (en todos los mundos,
 *  como uno sin clasificar). */
export type FueraDeSuMundo = 'esconder' | 'ver';
export const FUERAS: readonly FueraDeSuMundo[] = ['esconder', 'ver'];
/** Lo que muestra ⚙ mundos (`GET /mundos`): cada mundo con lo suyo y el color que declara (`color_propio`, "" si toma
 *  uno por orden), `fuera`, las tintas que puede llevar uno y de qué mundo es cada agente. */
/** Cómo decir la raíz en palabras: el nombre de su carpeta, sacado de uno de sus archivos (`<raiz>/.telar/temas.toml` → el
 *  nombre de `<raiz>`), para que cada persona vea la suya; «la raíz» sin archivo. Lo mismo que telar.temas.nombre_raiz. */
export function nombreRaiz(archivo: string | undefined): string {
    const partes = (archivo ?? '').split(/[\\/]+/).filter(Boolean);
    partes.pop();
    if (partes[partes.length - 1] === '.telar') partes.pop();
    return partes.pop() || 'la raíz';
}

/** Dónde vive algo de un mundo: en la raíz (`<raiz>/.telar/mundos.toml`, todas las máquinas), solo en esta máquina, o en ninguna. */
export type ViveMundo = 'raiz' | 'maquina' | '';
/** Dónde se pisan dos horarios (telar.horario.choques): los mundos, el día (0 domingo) y los minutos. */
export interface JsonChoque { mundos: string[]; dia: number; desde: number; hasta: number }
export interface JsonMundos {
    /** `vive`, dónde existe; `pisa`, los campos que esta máquina dice distintos de la raíz; `solo_aqui`, lo que esta agrega */
    mundos: (JsonMundo & { color_propio: string; vive?: ViveMundo; pisa?: CampoMundo[]; solo_aqui?: { rutas?: string[]; etiquetas?: string[] } })[]; fuera: string; tintas: string[]; agentes: JsonAgenteMundo[];
    /** de dónde sale `fuera`; el archivo de la raíz ("" sin raíz), por qué no se lee y lo que no calza con esta máquina (un
     *  telar de antes no los manda) */
    fuera_vive?: ViveMundo;
    raiz?: string;
    error_raiz?: string;
    sobran_raiz?: string[];
    /** dónde se pisan los horarios, como están escritos */
    choques?: JsonChoque[];
    /** los temas que puede llevar uno (un telar de antes no los manda) */
    temas?: string[];
    /** los modos que puede tener uno: los de fábrica y los propios (un telar de antes no los manda) */
    modos?: { clave: string; nombre: string }[];
}
/** Lo que dice un mundo y se cambia desde ⚙ mundos: vacío (o null) quita la línea. */
export type CampoMundo = 'horario' | 'color' | 'tema' | 'arte' | 'interlocutor' | 'modos' | 'etiquetas' | 'areas' | 'rutas';
export const mundos = async () => await deServe<JsonMundos>('/mundos', 15000);
/** Los artes de la raíz (`GET /arte`): cada `<raiz>/.telar/arte/<nombre>.txt`, con su texto tal cual (lo lee
 *  componentes/arte.ts, `leerArteTexto`); `carpeta`, dónde se buscan ("" sin raíz); `errores`, los que no se leyeron. */
export interface JsonArtes { carpeta: string; artes: { nombre: string; texto: string }[]; errores?: Record<string, string> }
export const artesDeLaRaiz = async () => await deServe<JsonArtes>('/arte', 10000);
/** Cambiar solo esos campos de un mundo, en la raíz (una ruta absoluta, en esta máquina): lo demás queda como estaba. 422 con el porqué si
 *  un área, una ruta o una etiqueta ya es de otro mundo, o si el horario no se entiende o se pisa con el de otro. */
export const ajustarMundo = async (nombre: string, valores: Partial<Record<CampoMundo, string | string[] | null>>) =>
    await aServe<JsonMundos & { ok: boolean }>('PATCH', `/mundos/${encodeURIComponent(nombre)}`, 15000, { valores });
/** `[mundos] fuera`: el que rige fuera de todo horario ("" ambos). */
/** Qué pasa con un agente fuera de su mundo (`PUT /mundos/agentes/<clave>`): lo escribe en su agente.toml y lo sube. */
export const fueraDeSuMundo = async (clave: string, valor: FueraDeSuMundo) =>
    await aServe<JsonMundos & { ok: boolean }>('PUT', `/mundos/agentes/${encodeURIComponent(clave)}`, 15000, { fuera_de_su_mundo: valor });
export const fueraMundos = async (fuera: string) =>
    await aServe<JsonMundos & { ok: boolean }>('PATCH', '/mundos', 15000, { fuera });
/** Un mundo nuevo, vacío, después del último. */
export const crearMundo = async (nombre: string) =>
    await aServe<JsonMundos & { ok: boolean }>('PUT', `/mundos/${encodeURIComponent(nombre)}`, 15000, {});
/** Renombrar un mundo. `pasaron`: los agentes y las tareas de esta máquina que decían el de antes, ya con el nuevo; `en`, la
 *  máquina donde viven las tareas, si no es esta (se leen igual: allá, `telar mundos migrar-tareas`). */
export const renombrarMundo = async (nombre: string, nuevo: string) =>
    await aServe<JsonMundos & { ok: boolean; pasaron?: { agentes: string[]; tareas: number; en: string; fallas: Record<string, string> } }>(
        'POST', `/mundos/${encodeURIComponent(nombre)}/nombre`, 60000, { nombre: nuevo });
/** Una carpeta de la raíz y su mundo (telar.mundos_carpetas). `por`: «suya» la nombra ese mundo, «heredada» la nombra en una de
 *  más arriba (`de`), «agente» lo dice su agente.toml, "" ninguno. `dentro`: las rutas de otro mundo que tiene; `unidades`: cuántas
 *  hay de cada mundo ("" las de ninguno); `tiene`: si hay carpetas adentro. */
export interface JsonCarpetaMundo {
    ruta: string; nombre: string; mundo: string; por: '' | 'suya' | 'heredada' | 'agente'; de: string;
    dentro: { ruta: string; mundo: string }[]; unidades: Record<string, number>; tiene: boolean;
}
/** Las carpetas de cada `en` ("" las de arriba), y las rutas de un mundo que no son una carpeta de la raíz: absolutas (`fuera`), el
 *  comienzo de un nombre (`prefijo`) o que no están en esta máquina (`falta`). */
export interface JsonCarpetasMundo { carpetas: Record<string, JsonCarpetaMundo[]>; sueltas: { ruta: string; mundo: string; que: 'fuera' | 'prefijo' | 'falta' }[] }
export const carpetasMundo = async (en: readonly string[]) =>
    await deServe<JsonCarpetasMundo>(`/mundos/carpetas?${en.map(x => `en=${encodeURIComponent(x)}`).join('&')}`, 15000);
/** Esa carpeta pasa a ser de ese mundo ("": de ninguno propio, queda como la de arriba). */
export const asignarCarpeta = async (ruta: string, mundo: string) =>
    await aServe<JsonMundos & { ok: boolean }>('POST', '/mundos/carpetas', 15000, { ruta, mundo });
/** Quitar un mundo (y `fuera`, si era él): lo suyo queda con el de la carpeta de arriba, o sin mundo. */
export const borrarMundo = async (nombre: string) =>
    await aServe<JsonMundos & { ok: boolean }>('DELETE', `/mundos/${encodeURIComponent(nombre)}`, 15000, {});

/** Una carpeta que puede ir en un tipo: la ruta de su arquetipo, de qué repositorio es ("" el de la raíz), cuántas unidades
 *  tiene, en cuál va ("" en ninguno) y cuántas de ellas dicen otro en su documento. */
export interface JsonCarpetaLista { ruta: string; repo: string; nombre: string; descripcion: string; unidades: number; excepciones: number; lista: string }
/** Lo que muestra ⚙ proyectos (`GET /listas`, telar.listas). `declaradas`: false si son los que dicen los modos (el primer cambio
 *  los escribe). `perdidas`: carpetas que un tipo nombra y ya no declara ningún perfil. `archivo`: dónde se escriben. */
export interface JsonListas {
    listas: (JsonLista & { carpetas: string[]; unidades: number })[]; declaradas: boolean; carpetas: JsonCarpetaLista[];
    perdidas: { ruta: string; lista: string }[]; archivo: string; vive: 'raiz' | 'maquina';
}
export type CambioListas = Promise<Respuesta<JsonListas & { ok: boolean; clave?: string }>>;
export const listas = async () => await deServe<JsonListas>('/listas', 15000);
export const crearLista = (nombre: string): CambioListas => aServe('POST', '/listas', 15000, { nombre });
/** Cambiar algo de un tipo: su nombre, su ícono, su forma, o el lugar de su pestaña (0, la primera). */
export const cambiarLista = (clave: string, que: { nombre?: string; icono?: string; forma?: string; lugar?: number }): CambioListas =>
    aServe('PATCH', `/listas/${encodeURIComponent(clave)}`, 15000, que);
export const borrarLista = (clave: string): CambioListas => aServe('DELETE', `/listas/${encodeURIComponent(clave)}`, 15000, {});
/** Un campo que declara un arquetipo (`GET /campos`, telar.perfil_campos): `de`, de dónde sale; `fijo`, por qué no se cambia
 *  desde aquí (lo manda otra fuente, o no lo dice el perfil). Sin `vacio`, es obligatorio. `fuente`, si sus valores salen de
 *  una lista de un YAML del repositorio (telar.vocabularios): de cuál, su `version` (la que va al cambiarlos), si `se_cambia`
 *  desde aquí, los que este campo deja afuera (`excepto`) y, si no se lee, por qué. Uno de sus `valores`
 *  puede ser `fijo` (por qué, o true): no se quita ni se renombra. */
export interface JsonFuente { de: string; lista: string; excepto?: string[]; archivo: string; version: string; se_cambia: boolean; error?: string }
export interface JsonCampoDeclarado extends Omit<JsonEditable, 'capas'> { clave: string; valores?: (JsonValorCampo & { fijo?: string | true })[]; fuente?: JsonFuente; de: 'campos' | 'local' | 'areas' | 'iniciativas'; fijo?: string; manda?: string; desde?: string }
/** Una carpeta que reconoce un perfil: su arquetipo, su `ruta` desde la raíz, cuántas unidades tiene, en qué tipo de la
 *  pantalla de proyectos va ("" en ninguno) y sus campos. `estado_propio`, `plazo_propio`: si los declara. */
export interface JsonCarpetaCampos {
    arquetipo: string; ruta: string; descripcion: string; unidades: number; lista: string; programa: boolean;
    estado_propio: boolean; plazo_propio: boolean; campos: JsonCampoDeclarado[];
}
/** El perfil de un repositorio: `repo` "" es el de la raíz; `archivo`, su `.telar/perfil.yaml` ("" si no tiene); `version`, la
 *  que va al cambiarlo; `sube`, si un cambio suyo sube solo. */
export interface JsonCamposDeRepo { repo: string; nombre: string; archivo: string; version: string; sube: boolean; carpetas: JsonCarpetaCampos[] }
export const camposDeclarados = async () => await deServe<{ repositorios: JsonCamposDeRepo[] }>('/campos', 15000);
/** Una declaración, con las claves de docs/perfil.md («Los campos que se cambian»); null (o vacía) la quita. */
export type Declaracion = Record<string, unknown>;
interface PedidoDeclarar { repo: string; arquetipo: string; campo: string; version: string }
/** Lo que pasó con un perfil: `aviso` dice en qué repositorio quedó y si sube; `escritas`, al quitar un campo, cuántas unidades
 *  lo dicen en su documento (que no se toca). En seco, sin `repositorios`. */
export interface JsonDeclarado { ok: boolean; cambio: boolean; aviso: string; diff: string; version: string; escritas?: number; repositorios?: JsonCamposDeRepo[] }
/** Declarar un campo nuevo; `como`, el arquetipo del mismo repositorio de donde se copia. 409 si el perfil cambió desde
 *  `version` o ya lo tiene. */
export const declararCampo = async (p: PedidoDeclarar & { declaracion: Declaracion; como?: string }) => await aServe<JsonDeclarado>('POST', '/campos', 20000, p);
/** Cambiar unas claves de su declaración. 403 si lo manda otra fuente. Los `valores` que salen de un archivo van solos, con la
 *  versión de ese archivo; `renombra`, el de antes → el de ahora. */
export const cambiarDeclaracion = async (p: PedidoDeclarar & { declaracion: Declaracion; renombra?: Record<string, string> }) => await aServe<JsonDeclarado>('PATCH', '/campos', 20000, p);
/** Quitarlo del perfil. `seco`: solo decir qué pasaría. */
export const quitarCampo = async (p: PedidoDeclarar & { seco?: boolean }) => await aServe<JsonDeclarado>('POST', '/campos/quitar', 20000, p);
/** Poner una carpeta en un tipo (y sacarla del que la tenía), o en ninguno (""). */
export const ponerCarpeta = (ruta: string, lista: string): CambioListas => aServe('PUT', '/listas/carpetas', 15000, { ruta, lista });

/** Lo que muestra ⚙ temas (`GET /temas`): cada tema que se puede elegir (los de fábrica y los propios), con sus colores
 *  propios (`propios`), de qué tema de fábrica parte uno propio (`base`) y si es de fábrica; y los colores que se pueden
 *  cambiar. */
export interface JsonTemas {
    /** `vive`: «raiz» (en `<raiz>/.telar/temas.toml`, todas las máquinas), «maquina» (solo esta), «mixto», "" (de fábrica);
     *  `en_raiz` y `en_maquina`, qué color está dónde (los de la máquina pisan los de la raíz) */
    temas: { clave: string; propios: Record<string, string>; base?: string; de_fabrica?: boolean;
        vive?: '' | 'raiz' | 'maquina' | 'mixto'; en_raiz?: string[]; en_maquina?: string[] }[];
    tintas: string[]; fondos?: string[];
    /** el archivo de la raíz ("" sin raíz: todo en la máquina), la configuración de la máquina, y por qué ese archivo no se lee */
    raiz?: string; maquina?: string; error_raiz?: string;
}
export const temasPropios = async () => await deServe<JsonTemas>('/temas', 15000);
/** Cambiar solo esos colores de `[temas.<tema>]`; null vuelve al de fábrica. 422 si un color no es `#rrggbb`. */
export const ajustarTema = async (tema: string, valores: Record<string, string | null>) =>
    await aServe<JsonTemas & { ok: boolean }>('PATCH', `/temas/${encodeURIComponent(tema)}`, 15000, { valores });
/** Un tema propio nuevo (`PUT /temas/<nombre>`), que parte de `base`. */
export const crearTema = async (nombre: string, base: string) =>
    await aServe<JsonTemas & { ok: boolean }>('PUT', `/temas/${encodeURIComponent(nombre)}`, 15000, { base });
/** Quitar `[temas.<tema>]`: uno de fábrica vuelve al de fábrica; uno propio se borra. */
export const temaDeFabrica = async (tema: string) =>
    await aServe<JsonTemas & { ok: boolean }>('DELETE', `/temas/${encodeURIComponent(tema)}`, 15000, {});

/** Lo que el equipo deja en tu bandeja (`telar equipo sugerencias --json`): subir una prioridad, o una tarea nueva. */
export interface JsonSugerencia {
    id: string; cuando: string; persona: string; tarea: string; titulo: string; prioridad: number | null;
    motivo: string; estado: string; nota: string;
    /** «prioridad»: sugiere subir una tarea · «tarea»: pide una tarea nueva (aceptarla la agrega) */
    tipo?: 'prioridad' | 'tarea'; vence?: string | null;
    /** si alguien (un agente) la está revisando */
    revisando?: { quien: string; desde: string };
    /** de un pedido: tareas tuyas que parecen lo mismo (solo las ves tú) */
    similares?: { id: string; titulo: string; estado: string; prioridad: number | null; vence: string | null; avance: string | null; compartida: boolean }[];
}
// la API la pide por el bus a la máquina donde vive
export const equipoPendientes = async (remoto: string) =>
    await deServe<{ sugerencias: JsonSugerencia[] }>(`/equipo/bandeja?maquina=${encodeURIComponent(remoto)}`, 30000);
export const equipoRevisando = async (remoto: string, id: string, quien = 'gestion') =>
    await aServe<{ sugerencia: JsonSugerencia }>('POST', `/equipo/${encodeURIComponent(id)}/revisando?quien=${encodeURIComponent(quien)}`, 30000, { maquina: remoto });
export const equipoResolver = async (remoto: string, verbo: 'aceptar' | 'rechazar' | 'existe', id: string, nota = '', tarea = '') =>
    await aServe<{ sugerencia: JsonSugerencia }>('POST', `/equipo/${encodeURIComponent(id)}/${verbo}`, 40000, { nota, tarea, maquina: remoto });

/** Una máquina de `[remotos]` donde pueden vivir hilos. */
export interface JsonRemoto { nombre: string; destino: string; transporte: string; raiz: string }

/** `telar hilo <verbo> [valor] --hilo <hilo>`: vincular, renombrar, prioridad, archivar… */
/** Un hilo hijo de `padre` (`telar hilo hijo`): con su agente, en la carpeta del padre, y el encargo como primer mensaje. */
export async function hiloHijo(padre: string, nombre: string, texto: string, carpeta = ''): Promise<Salida> {
    const r = await aServe<{ codigo: number; salida: string; error: string }>('POST', '/hilo/hijo', 75000,
        { hilo: padre, valor: nombre, texto, carpeta });
    return r.error ? { ok: false, codigo: 1, out: '', err: r.error } : { ok: true, codigo: 0, out: r.datos?.salida ?? '', err: r.datos?.error ?? '' };
}

export async function hilo(verbo: string, hilo: string, valor?: string, extra: string[] = []): Promise<Salida> {
    if (!extra.every(x => x === '--cerrar' || x === '--con-hijos' || x === '--propuesto')) return { ok: false, codigo: 1, out: '', err: faltaEnLaApi(`telar hilo ${verbo} ${extra.join(' ')}`) };
    // un verbo sobre un hilo de otra máquina va a su dueño por el bus, que espera hasta 60 s: aquí, un poco más
    const r = await aServe<{ codigo: number; salida: string; error: string }>('POST', `/hilo/${encodeURIComponent(verbo)}`, 75000,
        { hilo, valor: valor ?? '', cerrar: extra.includes('--cerrar'), con_hijos: extra.includes('--con-hijos'),
            ...(extra.includes('--propuesto') ? { propuesto: true } : {}) });
    return r.error ? { ok: false, codigo: 1, out: '', err: r.error } : { ok: true, codigo: 0, out: r.datos?.salida ?? '', err: r.datos?.error ?? '' };
}

/** Lo que dice `POST /hilo/llevar`: si sigue copiando (`en_curso`), su salida queda en `registro`. */
export interface JsonLlevado { codigo: number; salida: string; error: string; en_curso: boolean; registro: string }
/** Llevar un hilo a otra máquina de `[remotos]` (`telar hilo llevar`). Copia la conversación por ssh y abre el
 *  hilo allá: con una conversación grande tarda minutos, así que la API responde a los 20 s que sigue en curso.
 *  Con trabajo sin subir aquí, falla (409, con la lista en `cuerpo.salida`) hasta que `si`. */
export const llevar = (hilo: string, maquina: string, si = false, subir = false) =>
    aServe<JsonLlevado>('POST', '/hilo/llevar', 60000, { hilo, maquina, si, ...(subir ? { subir } : {}) });
/** En qué va la mudanza de un hilo (telar.mudanza.progreso): {} si no hay ninguna. Al copiar de a pedazos
 *  (telar.replica), `total` (la conversación y su carpeta), `por_mandar` (lo que faltaba allá) y `mandados`. */
export interface JsonMudanza { hilo?: string; paso?: string; maquina?: string; bytes?: number; error?: string;
    avisos?: string[]; aviso?: string; carpeta?: string; hora?: number; total?: number; por_mandar?: number; mandados?: number;
    /** antes de llevarlo (telar.sin_subir): lo que tiene sin subir en sus repositorios, y lo que la otra máquina tiene */
    pendiente?: { repos?: RepoPendiente[] }; destino?: RepoAlla[]; subido?: string }
/** Con `maquina`, la que corre en esa otra (un hilo que se pidió traer de ella), leída por el bus. */
/** El registro de un hilo en el bus (telar.dueno): de qué máquina es, si vive, y el traspaso en curso. {} si no se sabe. */
export interface JsonRegistro { nombre?: string; dueno?: string; maquina?: string; epoca?: number; vivo?: boolean;
    cede?: string; mudanza?: { a?: string; de?: string; paso?: string; hora?: number } }
export const registro = (hilo: string) => deServe<JsonRegistro>(`/hilo/registro?hilo=${encodeURIComponent(hilo)}`, 8000);
/** Si un hilo cuya máquina está apagada se puede seguir aquí, desde la copia de su conversación que quedó aquí
 *  (telar.seguir, `GET /hilo/seguir`): de cuándo es la copia y cuánto pesaba la de allá la última vez que se la vio. */
export interface JsonSeguir { puede: boolean; por_que_no: string; aviso: string; dueno: string; epoca: number; conversacion: string;
    aqui: { bytes: number; fecha: string } | null;
    alla: { visto: string; en_linea: boolean; bytes: number | null; crecio: string; en_la_foto: boolean } | null;
    ok?: boolean; hecho?: string; error?: string }
export const seguirRevisar = (hilo: string) => deServe<JsonSeguir>(`/hilo/seguir?hilo=${encodeURIComponent(hilo)}`, 20000);
/** Seguirlo aquí: lo toma con la época que leyó y lo abre. 409 con el porqué si ya no se puede. */
export const seguir = (hilo: string) => aServe<JsonSeguir>('POST', '/hilo/seguir', 60000, { hilo });
export const mudanza = (hilo: string, maquina = '') =>
    deServe<JsonMudanza>(`/mudanza?hilo=${encodeURIComponent(hilo)}${maquina ? `&maquina=${encodeURIComponent(maquina)}` : ''}`, 10000);
/** Traer a esta máquina un hilo que vive en `maquina` (otra tuya): esa lo lleva aquí por el bus (o a otra, `a`), aparte.
 *  Responde en segundos: `en_curso` si sigue, y su progreso se lee con `mudanza(hilo, maquina)`. */
export const traer = (hilo: string, maquina: string, si = false, a = '', subir = false) =>
    aServe<JsonLlevado>('POST', '/hilo/traer', 120000, { hilo, maquina, si, ...(a ? { a } : {}), ...(subir ? { subir } : {}) });

/** Lleva una tarea al hilo donde se trabaja y se lo deja escrito al agente, sin enviar (`telar mensaje tarea:X
 *  --escribir`): apretar Enter le toca a la persona, y esa decisión no se automatiza desde una barra.
 *  `fila`: la que ya se tiene (foco), entera, y telar no la vuelve a buscar (unos 2 s menos). Sin ella, su `ref` y su
 *  `proveedor`, que evita preguntarles a todos (el calendario se baja entero): de 5 s a menos de 1. */
export const llevarTarea = async (ref: string, nuevo = false, proveedor = '', fila?: JsonFila) =>
    await actuar({ direccion: '', fila: fila ?? { ref, proveedor }, nuevo, escribir: true });

/** Dónde quedó una casilla después de cambiarla: su documento, su línea y lo que se hizo. */
export interface JsonCasilla { ref: string; archivo: string; relativa: string; linea: number; hecho: string }
/** Una acción de una casilla (`completar`, `asignar`) en su documento, por su `ref`. `esperado` es el texto que se vio: si
 *  el documento cambió y ya no dice eso, telar no toca nada. */
async function enLaCasilla(ref: string, accion: string, params: Record<string, string>): Promise<Respuesta<JsonCasilla>> {
    const r = await accionObjeto(direccionTarea(ref), accion, params);
    return { ...r, datos: r.datos?.resultado as JsonCasilla | undefined };
}
/** El documento de una casilla (relativo a la raíz), para abrirlo donde está. */
export async function documentoDeCasilla(ref: string): Promise<Respuesta<string>> {
    const r = await objeto(direccionTarea(ref));
    return { ...r, datos: String(r.datos?.campos?.documento ?? '') || undefined };
}
export const completarCasilla = async (ref: string, esperado: string) => await enLaCasilla(ref, 'completar', { esperado });
export const asignarCasilla = async (ref: string, esperado: string, persona: string) => await enLaCasilla(ref, 'asignar', { esperado, persona });

export async function tejer(sumar = false): Promise<Salida> {
    const r = await aServe<{ codigo: number; salida: string; error: string }>('POST', '/tejer', sumar ? 60000 : 20000, { sumar });
    return r.error ? { ok: false, codigo: 1, out: '', err: r.error } : { ok: true, codigo: 0, out: r.datos?.salida ?? '', err: r.datos?.error ?? '' };
}

/** Cómo se llama un hilo en pantalla: la etiqueta de su ficha, o su nombre. El nombre sigue
 *  siendo la llave (la del multiplexor y la del estado): esto solo cambia lo que se lee. */
export function nombreVisible(h: JsonHilo): string {
    return h.ficha?.etiqueta?.trim() || h.nombre;
}

