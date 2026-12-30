// El mundo puesto: la parte de la vida que se mira (`[mundos]`: trabajo, personal…) o ambos. Es el segundo eje de la
// página, aparte del modo (docs/propuestas/orden-por-modos.md, paso 2): filtra la página entera (la barra, el número,
// las listas, el día) y se ve en la banda de la cabecera, su nombre en su color. Si declara un tema, la página lo lleva
// mientras rige (lo pone web/modos.ts, que escucha `alCambiar`).
//
// Cambia solo con el horario de cada mundo (lo declara la configuración; `telar config` lo entrega leído) y a mano. Lo
// elegido a mano dura hasta el próximo cambio del horario y después vuelve solo: así no se queda puesto sin querer. Lo
// que se eligió a mano es de este navegador, como el modo. El cálculo es puro (componentes/modos-mundos.ts,
// `mundoAhora`, con su prueba); aquí, el estado, el reloj y los oyentes.
//
// Lo sin clasificar (una cosa cuyo `mundo` es "") se ve en todos los mundos: esconderlo sería perder lo que espera sin
// que se note. Sin `[mundos]`, nada se filtra y la cabecera no muestra nada.
//
// Cada mundo recuerda además lo que se miraba en él (el hilo y su vista, o el dashboard y su pestaña), en este navegador:
// al volver a un mundo, la página pasa a eso, y no se queda en lo del otro (componentes/mundo-mirado.ts, y quien lo
// aplica, navegador/app.ts). Lo que cambia por horario no le quita la pantalla a quien escribe: espera a que quede quieta.
// `porLaPersona` dice si el cambio que se avisa lo hizo la persona aquí (entonces, al tiro).

import * as cli from '../cli';
import { modelo } from '../modelo';
import { modosDelMundo, mundoAhora, segunHorario, type Mundo, type MundoPuesto } from '../componentes/modos-mundos';

const CLAVE = 'telar.mundo.a-mano';
const leerLocal = (): { mundo: string; desde: number } | null => {
    try {
        const v = JSON.parse(localStorage.getItem(CLAVE) ?? 'null') as { mundo?: unknown; desde?: unknown } | null;
        return v && typeof v.mundo === 'string' && typeof v.desde === 'number' ? { mundo: v.mundo, desde: v.desde } : null;
    } catch { return null; }
};
const guardarLocal = (v: { mundo: string; desde: number } | null) => {
    try { if (v) localStorage.setItem(CLAVE, JSON.stringify(v)); else localStorage.removeItem(CLAVE); } catch { /* sin almacén */ }
};

let mundos: Mundo[] = [];
/** si ya llegaron de la API (antes, no se sabe cuál rige: el tema espera) */
let recibidos = false;
/** cuándo llegaron, y qué decían: una configuración pedida antes de eso no los pisa, y una que dice lo mismo no repinta */
let recibidoA = 0;
let dicen = '';
let fuera = '';
let aMano = leerLocal();
let actual: MundoPuesto = { mundo: '', por: 'sin-horario' };
const oyentes = new Set<() => void>();

/** Si ya se sabe qué mundos hay (llegaron de la API, aunque sean ninguno). */
export const conocidos = (): boolean => recibidos;
/** Los mundos declarados, en su orden (vacío sin `[mundos]`). */
export const declarados = (): readonly Mundo[] => mundos;
/** El mundo que rige fuera de todo horario ("" ambos). */
export const deFuera = (): string => fuera;
/** Los modos que tiene el mundo puesto (con ambos, los de todos juntos); null: todos, o los mundos no se saben todavía. */
export const modos = (): string[] | null => (recibidos ? modosDelMundo(mundos, actual.mundo) : null);
/** El puesto ahora, y por qué (`mundo` vacío: ambos). */
export const puesto = (): MundoPuesto => actual;
/** El mundo puesto como objeto, o undefined con ambos. */
export const mundo = (): Mundo | undefined => mundos.find(m => m.clave === actual.mundo);

/** El mundo que rige por horario ahora, aunque se haya puesto otro a mano ("" ambos). */
export const delHorario = (): string => segunHorario(mundos, new Date(), fuera).mundo;
/** Las carpetas de los agentes con que se habla en el mundo puesto; con ambos, el de cada mundo. */
export const interlocutores = (): string[] => mundos.filter(m => !actual.mundo || m.clave === actual.mundo)
    .flatMap(m => (m.interlocutor ? [m.interlocutor] : []));

/** Si una cosa de ese mundo se ve con el puesto: lo suyo y lo sin clasificar (undefined o ""); con ambos, todo. Rige en
 *  toda la página y en todos los modos: lo de otro mundo no se ve, no se cuenta y no se nombra, tampoco buscándolo. Para
 *  verlo se cambia el mundo, o se pone ambos. (Lo que la persona abrió, el hilo que mira, no se esconde: vistas/hilos.ts;
 *  al cambiar de mundo, la página pasa a lo que se miraba en el nuevo y deja lo de otro: navegador/app.ts) */
export function seVe(de: string | undefined): boolean {
    return !mundos.length || !actual.mundo || !de || de === actual.mundo;
}

/** Lo mismo, por su nombre de siempre (la barra de hilos, la pantalla de proyectos). */
export const enElPuesto = seVe;

/** Qué pasa con un agente residente con otro mundo puesto (`fuera_de_su_mundo` en su agente.toml, cli.FueraDeSuMundo):
 *  lo que trae `GET /mundos` (lo último escrito desde ⚙ mundos) y, si no, su sección de `telar config`. Lo que no sea
 *  «ver» es esconder, el de fábrica (también el «al-final» de antes). `clave`: la de su carpeta, con o sin `agente:`. */
export function fueraDe(clave: string | undefined): cli.FueraDeSuMundo {
    if (!clave) return 'esconder';
    const suya = clave.startsWith('agente:') ? clave : `agente:${clave}`;
    const dice = delAgente(suya)?.fuera_de_su_mundo ?? modelo.secciones.find(s => s.clave === suya)?.fuera_de_su_mundo;
    return dice === 'ver' ? 'ver' : 'esconder';
}

/** Si un hilo se nombra con el mundo puesto: por su mundo; y el de siempre de un agente que se ve en todos (`ver`),
 *  siempre, como su agente. */
export const seVeHilo = (h: { nombre: string; mundo?: string; agente?: string }): boolean => seVe(h.mundo)
    || modelo.secciones.some(s => s.grupo === 'agentes' && s.nombre === h.nombre && fueraDe(s.clave) === 'ver');

/** Si se puede nombrar a quien solo se conoce por su nombre (el de un mensaje, el de un aviso): el hilo de aquí o de
 *  `otras` (los de las fotos de las otras máquinas) o, sin hilo, el agente. Uno que no se conoce, sí: es sin clasificar. */
export function seVeNombre(nombre: string, otras: readonly { nombre: string; mundo?: string; agente?: string }[] = []): boolean {
    const h = modelo.hilos.find(x => x.nombre === nombre) ?? otras.find(x => x.nombre === nombre);
    if (h) return seVeHilo(h);
    const a = modelo.secciones.find(s => s.grupo === 'agentes' && s.nombre === nombre);
    return !a || seVeAgente(a);
}

/** El mundo que filtra ahora: el puesto, en todos los modos; con ambos o sin mundos, ninguno (""). */
export const filtrando = (): string => (!mundos.length ? '' : actual.mundo);

export function alCambiar(f: () => void): () => void {
    oyentes.add(f);
    return () => oyentes.delete(f);
}

/** Vuelve a calcular el puesto (con la hora de ahora) y avisa si cambió; con `siempre`, avisa igual. Lo de a mano que
 *  ya venció se olvida. */
function aplicar(siempre = false): void {
    const antes = JSON.stringify(actual);
    actual = mundos.length
        ? mundoAhora(mundos, new Date(), { fuera, aMano: aMano ? { mundo: aMano.mundo, desde: new Date(aMano.desde) } : undefined })
        : { mundo: '', por: 'sin-horario' };
    if (aMano && actual.por !== 'a-mano') { aMano = null; guardarLocal(null); }
    if (!siempre && JSON.stringify(actual) === antes) return;
    for (const f of oyentes) f();
}

/** mientras se avisa un cambio que hizo la persona en esta página (poner, volver al horario) */
let porGesto = false;
/** Si el cambio que se está avisando lo hizo la persona aquí (la banda, ⌥⇧0, la ventana o la pantalla de mundos, un modo
 *  que pone su mundo), y no el horario, otra pestaña u otra máquina: lo que se mira cambia al tiro, sin esperar a que
 *  nadie escriba (navegador/app.ts). */
export const porLaPersona = (): boolean => porGesto;
function aplicarPorGesto(): void {
    porGesto = true;
    try { aplicar(true); } finally { porGesto = false; }
}

/** Elegir uno a mano (`""`: ambos): dura hasta el próximo cambio del horario. */
export function poner(clave: string): void {
    if (clave && !mundos.some(m => m.clave === clave)) return;
    aMano = { mundo: clave, desde: Date.now() };
    guardarLocal(aMano);
    aplicarPorGesto();
}

/** Soltar lo de a mano: rige el horario. */
export function volverAlHorario(): void {
    aMano = null;
    guardarLocal(null);
    aplicarPorGesto();
}

/** El siguiente (⌥⇧0): cada mundo, después ambos, y de vuelta al horario. */
export function siguiente(): void {
    if (!mundos.length) return;
    const ciclo = [...mundos.map(m => m.clave), ''];
    if (actual.por === 'a-mano' && actual.mundo === '') { volverAlHorario(); return; }
    poner(ciclo[(ciclo.indexOf(actual.mundo) + 1) % ciclo.length]);
}

const loQueDicen = (cfg: Pick<cli.JsonConfig, 'mundos' | 'mundos_fuera'> | undefined): string => JSON.stringify([cfg?.mundos_fuera ?? '',
    (cfg?.mundos ?? []).map(m => [m.nombre, m.color, m.tema ?? '', (m.horario ?? []).map(t => [t.dias, t.desde, t.hasta]), m.modos ?? [],
        m.arte ?? '', m.interlocutor ?? ''])]);

/** Lo que trae la configuración que la página relee cada minuto (modelo.ts): si un mundo cambió por fuera de ella (a mano, en
 *  otra máquina, en otra pestaña), se aplica sin recargar. No pisa lo que llegó después de pedirla: lo recién escrito aquí. */
export function alDia(datos: Pick<cli.JsonConfig, 'mundos' | 'mundos_fuera'>, pedida: number): void {
    if (pedida <= recibidoA || loQueDicen(datos) === dicen) return;
    recibir(datos);
}

/** Los mundos de la configuración, como los da `telar config` (con su color y su horario ya leídos). */
export function recibir(cfg: Pick<cli.JsonConfig, 'mundos' | 'mundos_fuera'> | undefined): void {
    mundos = (cfg?.mundos ?? []).map(m => ({ clave: m.nombre, nombre: m.nombre, color: m.color, tema: m.tema ?? '',
        horario: (m.horario ?? []).map(t => ({ dias: t.dias, desde: t.desde, hasta: t.hasta })), modos: m.modos ?? [],
        arte: m.arte ?? '', interlocutor: m.interlocutor ?? '' }));
    fuera = cfg?.mundos_fuera ?? '';
    recibidos = true;
    recibidoA = Date.now();
    dicen = loQueDicen(cfg);
    // lo elegido a mano de un mundo que ya no se declara, no vale
    if (aMano?.mundo && !mundos.some(m => m.clave === aMano!.mundo)) { aMano = null; guardarLocal(null); }
    aplicar(true);
}

// ── lo que dice cada mundo, para verlo y cambiarlo (⚙ mundos, y el cruce de la grilla de ⚙ modos) ──

/** lo que dio `GET /mundos` la última vez: cada mundo con lo suyo, `fuera` y de qué mundo es cada agente */
let detalle: cli.JsonMundos | undefined;

/** Lo que dice cada mundo y de qué mundo es cada agente, si ya se leyó (`leerDetalle`). */
export const detalles = (): cli.JsonMundos | undefined => detalle;

/** El mundo de un agente residente (su carpeta o su dirección) y por qué; undefined si no se sabe. */
export const delAgente = (clave: string): cli.JsonAgenteMundo | undefined =>
    detalle?.agentes.find(a => a.clave === clave.replace(/^agente:/, ''));

/** Si un agente residente se ve con el mundo puesto: con hilos suyos abiertos (`deSusHilos`, el mundo de cada uno), si
 *  alguno se ve; sin ninguno, por el suyo (el de su agente.toml, la etiqueta de su hilo o su carpeta: el que trae su
 *  sección de `telar config` y, si no, `GET /mundos`; sin saberlo, se ve). Uno que pide verse (`fueraDe`, «ver») se ve en
 *  todos los mundos. Lo usan la barra, ⌘K, la instrucción y la vista de agentes. */
export function seVeAgente(a: { clave: string; mundo?: string }, deSusHilos: readonly (string | undefined)[] = []): boolean {
    if (fueraDe(a.clave) === 'ver') return true;
    if (deSusHilos.length) return deSusHilos.some(m => seVe(m));
    return seVe(a.mundo ?? delAgente(a.clave)?.mundo);
}

/** Los agentes residentes (sus secciones) que se nombran con el mundo puesto, por `seVeAgente` con sus hilos vivos: ⌘K y
 *  la barra de mensaje (web/buscador-hilos.ts) y los destinos de la instrucción (web/instruccion.ts). */
export function agentesQueSeVen<T extends { clave: string; nombre: string; mundo?: string }>(agentes: readonly T[],
    hilos: readonly { nombre: string; vivo: boolean; archivado: boolean; mundo?: string }[]): T[] {
    return agentes.filter(a => seVeAgente(a, hilos.filter(h => h.nombre === a.nombre && h.vivo && !h.archivado).map(h => h.mundo)));
}

/** Lo que devolvió la API (`GET /mundos`, o una escritura): lo guarda y lo aplica (el color, el horario y `fuera`
 *  cambian el puesto al tiro). */
export function recibirDetalle(d: cli.JsonMundos): void {
    detalle = d;
    recibir({ mundos: d.mundos, mundos_fuera: d.fuera });
}

/** Leer lo que dice cada mundo (`GET /mundos`). Devuelve el error, o "". */
export async function leerDetalle(): Promise<string> {
    const r = await leer();
    return r.datos ? '' : r.error ?? 'no se pudo';
}

/** Lo mismo, con la respuesta entera (cli.insistir, cli.motivo). */
export async function leer(): Promise<cli.Respuesta<cli.JsonMundos>> {
    const r = await cli.mundos();
    if (r.datos) recibirDetalle(r.datos);
    return r;
}

/** Lo que devuelve una escritura: si salió, se toma y ""; si no, el porqué, y se vuelve a leer lo que dice el archivo
 *  (lo que no se escribió pudo chocar con algo cambiado por otro lado). */
async function escrito(p: Promise<cli.Respuesta<cli.JsonMundos>>): Promise<string> {
    const r = await p;
    if (!r.datos) { void leerDetalle(); return r.error ?? 'no se pudo'; }
    recibirDetalle(r.datos);
    return '';
}

/** Cambiar algunos campos de un mundo, en la configuración (solo esas líneas). */
export const ajustar = (nombre: string, valores: Partial<Record<cli.CampoMundo, string | string[] | null>>) =>
    escrito(cli.ajustarMundo(nombre, valores));
/** Qué pasa con un agente fuera de su mundo: lo escribe en su agente.toml (y lo sube); lo que vuelve se aplica al tiro. */
export const ponerFueraDeSuMundo = (clave: string, valor: cli.FueraDeSuMundo) => escrito(cli.fueraDeSuMundo(clave.replace(/^agente:/, ''), valor));
/** `[mundos] fuera`: el que rige fuera de todo horario ("" ambos). */
export const ponerFuera = (valor: string) => escrito(cli.fueraMundos(valor));
/** Un mundo nuevo, vacío. */
export const crear = (nombre: string) => escrito(cli.crearMundo(nombre));
/** Renombrar un mundo: si era el puesto a mano, sigue puesto. Devuelve el error, o lo que pasó al nombre nuevo. */
export async function renombrar(nombre: string, nuevo: string): Promise<{ error: string; pasaron?: { agentes: string[]; tareas: number; en: string; fallas: Record<string, string> } }> {
    const r = await cli.renombrarMundo(nombre, nuevo);
    if (!r.datos) { void leerDetalle(); return { error: r.error ?? 'no se pudo' }; }
    if (aMano?.mundo === nombre) { aMano = { ...aMano, mundo: nuevo }; guardarLocal(aMano); }
    recibirDetalle(r.datos);
    return { error: '', pasaron: r.datos.pasaron };
}
/** Una carpeta de la raíz pasa a ser de ese mundo ("": de ninguno propio). */
export const asignar = (ruta: string, mundo: string) => escrito(cli.asignarCarpeta(ruta, mundo));
/** Quitar un mundo. */
export const borrar = (nombre: string) => escrito(cli.borrarMundo(nombre));

/** Arrancar: leer los mundos y mirar el reloj (cada medio minuto: el horario cambia al minuto). */
export function montar(): void {
    // lo de cada mundo y de qué mundo es cada agente (la barra esconde así a uno sin hilo de otro mundo); un telar más
    // viejo, sin `GET /mundos`, da los mundos en `GET /config`
    void leerDetalle().then(e => { if (e) void cli.config().then(r => { if (r.datos) recibir(r.datos); }); });
    modelo.conConfig.event(() => { if (modelo.config) alDia(modelo.config.datos, modelo.config.pedida); });
    setInterval(() => aplicar(), 30_000);
    // al volver a la pestaña después de un rato (el portátil dormido), al tiro
    document.addEventListener('visibilitychange', () => { if (!document.hidden) aplicar(); });
}
