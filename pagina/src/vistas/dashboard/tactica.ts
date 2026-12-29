// «táctica»: la vista de partida del orden por modos (docs/propuestas/orden-por-modos.md, paso 3), con los datos de
// verdad. Es una pestaña del dashboard, primera en DASHBOARD. Reemplazó a «te esperan» y a «ahora» (el paso 2, 3-dic-2026):
// lo que espera a la persona se ve y se contesta aquí, y lo del bloque en curso se despliega en Ahora; a foco, todavía no.
// Se dibuja con el componente (componentes/tactica.ts), en la disposición que eligió la persona el 17-nov: Ahora arriba y
// Decidir y Hacer lado a lado.
//
//   Ahora   el bloque en curso, de la agenda cruzada con el plan (eventos.ts): una reunión con su ficha, un bloque del
//           plan con su paso, o lo libre hasta lo próximo y lo que cabe en ello. Un clic en su cabecera o en su ficha la
//           despliega (`detalleAhora`, y lo que se lee en contexto-ahora.ts): lo que tenía la pestaña «ahora», del bloque
//           en curso o, en lo libre, del que viene. Se recuerda en el navegador (DESPLEGADA)
//   Decidir lo que espera a la persona (`telar esperas`) y es elegir: las tres primeras, una línea cada una, en el orden de
//           las decisiones (urgencia.ts, `compararDecision`: la fecha dura, el peso, la antigüedad); todas, en su pestaña
//           (decisiones.ts), que lee y contesta por aquí. Un clic abre «Contestar» (web/contestar.ts); «ya no aplica» la
//           retira. Arriba, los hilos detenidos en su turno, en su tarjeta. Al final, lo que
//           contestó y espera al agente (`telar esperas`, `contestadas`: sale de la historia de cada tarea, así que
//           sobrevive a recargar), con la próxima pasada del agente («pulso», PASADA, de `telar periodicos`) y
//           «revisar ya», que se la encarga ahora (web/contestar.ts, `alAgenteDe`, como «hazte cargo ya»)
//   Hacer   las tareas que son suyas por un impedimento (`impedimento` de la tarea), con él a la vista, y lo que un agente
//           le dejó preparado (de antes); después, la próxima reunión si hay algo que preparar, el próximo bloque
//           estratégico del plan, y las tareas propias que vencen hoy (o vencieron hace 30 días o menos) o que el plan pone
//           hoy, en el orden de la urgencia; cada una con su tamaño
//   el pie  las demás pestañas de fuentes (los bloques, los feeds) y cuántas tareas quedan, que llevan a lo suyo
//
// Lo que espera se lee también sin que Táctica se vea (`vigilar`, cada minuto y medio): una cadena de mensajes cortada la dice la
// franja de avisos (web/detenidos.ts), y lo que no se pudo leer, también; Todo cuenta lo que espera en el mundo puesto.
//
// Arriba de las funciones puras (lo que se prueba en npm run prueba:componentes, «táctica en la página»); abajo,
// PantallaTactica, el estado y las acciones.

import * as cli from '../../cli';
import { esc, limpiarMd } from '../../estilo';
import * as ui from '../../web/ui';
import * as mundo from '../../web/mundo';
import * as modos from '../../web/modos';
import * as campo from '../../web/tarjeta-campo';
import { I } from '../../web/iconos';
import { abarca, tramosDe } from '../../web/jornada';
import type { Accion as AccionDeFila, Pieza } from '../../componentes/item';
import { CAMPO, accionConversar, filasDecision, quienPregunta, type AccionesDecision } from '../../componentes/decision';
import { AHORA_NO, MARCAS_AGENTE, comoCierre, contestable, haceCuanto, parrafos, retirable, type Contestable } from '../../componentes/contestar';
import { diaCorto, fichaHtml } from '../../componentes/ficha-contestar';
import type { FilaTarjeta } from '../../componentes/tarjeta';
import type { DeUnClic, Hacer, Inicial } from '../../web/contestar';
import * as avisos from '../../web/avisos';
import { fotos } from '../../web/dormidos';
import * as proyectosLista from '../../web/proyectos-lista';
import { seguirEsperas } from '../../web/esperas-cambios';
import { modelo } from '../../modelo';
import { avisosCortadas } from '../../web/detenidos';
import { type Ahora, type Clic, type Contestada, type Decision, type DetalleAhora, type Envio, type ParaDespues, type Pasada, type Quehacer, type Resto, type Tactica, DECIDIR, TOPE_PENDIENTES_AHORA, barraTactica, dicePeso, minutos, porDecidir, queCabe, tactica } from '../../componentes/tactica';
import { URGENTE, type Dia, type Pendiente, deAlgunDia, delOtroMundo, diceResto, esMia, esUrgenteMia, filasDe as filasDelDia, todasDe } from './dia';
import { PALABRA, corto, cuandoVuelve, diasA, edad, hastaManana } from './espera';
import { type EventoCal, eventosDelDia } from './eventos';
import { claseDe, queEs } from './clases';
import { alCambiarCopia, avisoCopiaVieja } from './copia-vieja';
import type { ContextoAhora } from './contexto-ahora';
import { piezasTarea, valorDe } from './fila-tarea';
import type { Plan } from './plan';
import { type Declarado, type Forma, MESES, comparar, cuando as cuandoDia, declaradoDe, deEspera, dePendiente, delPlan, duraDe, formaDe, nivel, ordenar, ordenarDecisiones, pesoDe, porque, viaDe, type Senales } from './urgencia';
import type { Accion, Pantalla, Tablero } from './pantalla';
import { sinCasa, unidadDe } from './unidad';

// ───────────────────────── lo que espera ─────────────────────────

/** Un proyecto como lo da `telar proyectos`: lo que hace falta para saber de qué cuenta es. */
export interface ProyectoDeCuenta { ruta: string; nombre: string; cliente?: string; interno?: boolean }

/** La ruta del proyecto de una espera: su enlace `proyecto:`; si no, el proyecto que contiene un archivo que toca (el
 *  más hondo: una pregunta que vive en la carpeta de un proyecto); si no, el de una tarea que toca (`tareas`: la
 *  dirección de cada tarea del día y su proyecto). Vacío si no tiene. */
export function proyectoDe(e: cli.JsonEspera, proyectos: readonly ProyectoDeCuenta[] = [], tareas: ReadonlyMap<string, string> = new Map()): string {
    const directo = e.enlaces.find(x => x.startsWith('proyecto:'));
    if (directo) return directo.slice('proyecto:'.length).replace(/@[\w-]+$/, '');
    const rutas = e.enlaces.filter(x => x.startsWith('archivo:')).map(x => x.slice('archivo:'.length));
    const dentro = proyectos.filter(p => rutas.some(r => r.startsWith(`${p.ruta}/`))).sort((a, b) => b.ruta.length - a.ruta.length)[0];
    if (dentro) return dentro.ruta;
    return e.enlaces.map(x => tareas.get(x.replace(/@[\w-]+$/, '')) ?? '').find(Boolean) ?? '';
}

/** La cuenta de un proyecto: su cliente, si lo tiene y no es la casa misma (los proyectos de un mismo cliente van
 *  juntos); si no, el proyecto, por su nombre sin el cliente de la casa delante (una iniciativa, un proyecto interno: su
 *  nombre). Una carpeta dentro de una unidad es de esa unidad (la más honda); una que no es de ninguna, el final de su
 *  ruta. Sin proyecto, sin cuenta (clave vacía). */
export function cuentaDe(ruta: string, proyectos: readonly ProyectoDeCuenta[] = []): { clave: string; nombre: string } {
    if (!ruta) return { clave: '', nombre: '' };
    const dentro = proyectos.find(x => x.ruta === ruta) ? ruta : unidadDe(ruta, proyectos.map(x => x.ruta));
    const p = dentro ? proyectos.find(x => x.ruta === dentro) : undefined;
    if (p?.cliente && !p.interno) return { clave: `cliente:${p.cliente.toLowerCase()}`, nombre: p.cliente };
    return { clave: p?.ruta ?? ruta, nombre: (p && sinCasa(p)) || ruta.split('/').filter(Boolean).pop() || ruta };
}

/** Con mayúscula al principio (después de «¿» o «¡» si los trae). */
const conMayuscula = (t: string): string => t.replace(/^([¿¡«"]*)(\p{Ll})/u, (_, a: string, b: string) => a + b.toUpperCase());

/** El texto de un agente sin la fecha del principio («16-nov 11:00: …»). */
const sinFecha = (t: string): string => t.replace(/^\d{1,2}-[a-zé]{3,5}\.?(?: \d{1,2}:\d{2})?:\s*/i, '');

/** Lo que la persona tiene que decidir, en una línea: lo que el agente dice que falta («· falta: ¿la mandas hoy?»), o
 *  todo su texto sin la fecha del principio; de una decisión, su asunto; de un cierre propuesto, la tarea (cómo
 *  y su prueba van aparte); de lo demás (un hilo, un módulo), su título. Sin nada, el título. */
export function pedido(e: cli.JsonEspera, d: Declarado = declaradoDe(e), via: Forma | null = formaDe(e, d)): string {
    const titulo = e.titulo || e.direccion;
    if (e.clase === 'avance:cerrar' || via === 'cerrar' || !e.clase.startsWith('avance:')) return titulo;
    const t = d.resto.replace(/\s+/g, ' ').trim();
    const i = t.toLowerCase().lastIndexOf('falta:');
    const dice = (i >= 0 ? t.slice(i + 'falta:'.length) : sinFecha(t)).trim().replace(/[.;]+$/, '');
    return dice ? conMayuscula(dice) : titulo;
}

type Material = NonNullable<Decision['material']>[number];

/** Lo que el agente dejó hecho, si su texto lo nombra: el primer enlace (https://…) o la primera ruta de un archivo
 *  (`carpeta/nombre.md`). Lo demás (un borrador en el correo, un id) no se adivina. */
export function artefactoDe(texto: string): Material | undefined {
    const url = /https?:\/\/[^\s)»"]+/.exec(texto)?.[0];
    if (url) return { nombre: url.replace(/^https?:\/\//, '').replace(/[/?#].*$/, ''), direccion: url.replace(/[.,;]+$/, '') };
    const ruta = /(?:[\w.@-]+\/)+[\w.@-]+\.(?:md|pdf|pptx?|docx?|xlsx?|csv|html|png|jpe?g)\b/i.exec(texto)?.[0];
    return ruta ? { nombre: ruta.split('/').pop()!, direccion: `archivo:${ruta}` } : undefined;
}

/** Lo que declara el agente como hecho, si no tiene la forma de un archivo conocido: una ruta tal cual. */
const enlaceDe = (x: string): Material => ({ nombre: x.split('/').filter(Boolean).pop() ?? x, direccion: /^[a-z]+:/.test(x) ? x : `archivo:${x}` });

/** La prueba de un cierre propuesto: lo que dice el agente, sin la fecha y sin lo que pide («falta: confirmar el cierre»). */
export function pruebaDe(texto: string): string {
    const t = texto.replace(/\s+/g, ' ').trim();
    const i = t.toLowerCase().lastIndexOf('falta:');
    // sin «cerrar como hecha:» delante: cómo se cierra ya va en la fila
    return sinFecha(i > 0 ? t.slice(0, i).replace(/[\s·]+$/, '') : t).replace(/^cerrar(?:la)? como (?:hecha|caduca|descartada)\s*:\s*/i, '')
        .replace(/[.;]+$/, '');
}


/** Lo que dice el agente además de lo que pide: lo de antes de «falta:», sin la fecha del principio ni lo declarado; sin
 *  «falta:», nada (lo que pide ya es todo su texto). */
export function contextoDe(texto: string): string {
    const t = texto.replace(/\s+/g, ' ').trim();
    const i = t.toLowerCase().lastIndexOf('falta:');
    return i > 0 ? conMayuscula(sinFecha(t.slice(0, i).replace(/[\s·]+$/, '')).replace(/[.;]+$/, '')) : '';
}

/** La fila de otra respuesta (su campo): así la marca el envío mientras se manda lo escrito (componentes/decision.ts). */
export { CAMPO };

/** Lo que corre un clic en cada parte de una tarjeta de Táctica (componentes/decision.ts). */
export const ACCIONES_TACTICA: AccionesDecision = {
    responder: 'tactica-responder', opcion: 'tactica-opcion', otra: 'tactica-otra', escrito: 'tactica-escrito',
    contestar: 'tactica-contestar', ver: 'tactica-ver', conversar: 'tactica-conversar',
};

/** Las filas de la tarjeta de una espera: las de toda decisión (componentes/decision.ts, `filasDecision`), con las
 *  acciones de Táctica. */
export function filasDe(c: Contestable, direccion: string, tarjetas: Pick<EstadoTarjetas, 'escrito' | 'guardar'> = {}): FilaTarjeta[] {
    return filasDecision(c, direccion, ACCIONES_TACTICA, tarjetas);
}

/** «leer más» de una tarjeta: lo que muestra «Contestar» a la izquierda y arriba, sin abrirla. La propuesta entera (con la
 *  palabra de su clase), la ficha (de qué se trata, cómo llegamos aquí, qué está en juego, qué hay relacionado: de una
 *  tarea, cuando llega la tarea entera) y la línea de dónde es. Sus enlaces abren donde viven (`tactica-ver`). */
export function leerMas(c: Contestable): string {
    const propuesta = c.marca || c.resumen ? `<div class="contestar-resumen clase-${esc(c.clase)}">`
        + `${c.marca ? `<span class="contestar-marca-clase">${esc(c.marca)}</span>` : ''}${c.resumen ? parrafos(c.resumen) : ''}</div>` : '';
    const ficha = c.ficha ? fichaHtml(c.ficha, {}, 'data-accion="tactica-ver"') : '';
    const porque = c.bloques[0]?.opciones.find(o => o.porque);
    const rec = porque ? `<p><span class="tac-parte-dim">recomienda «${esc(porque.texto)}» porque</span> ${esc(porque.porque!)}</p>` : '';
    return `${propuesta}${rec}${ficha}${c.ayuda ? `<p class="tac-leer-donde">${esc(c.ayuda)}</p>` : ''}`;
}

/** Lo que va cambiando en las tarjetas mientras dura la página: los «leer más» abiertos, lo que se le sumó a cada espera
 *  al abrirlo (la tarea entera, su proyecto, las otras del proyecto: web/contestar.ts, `completar`; vacío, pedido), y la
 *  que se está contestando o no salió. Cada uno, por la dirección de su espera. */
export interface EstadoTarjetas {
    leer?: ReadonlySet<string>;
    completas?: ReadonlyMap<string, Record<string, unknown>>;
    envios?: ReadonlyMap<string, Envio>;
    /** lo escrito y no mandado en el campo de otra respuesta (web/tarjeta-campo.ts), y si se guarda además (lo de verdad) */
    escrito?: (direccion: string) => string | undefined;
    guardar?: boolean;
}

/** Posponer desde una fila de tarea, en Táctica: lo de la lista de tareas (fila-tarea.ts, `accionPosponer`), atendido como
 *  `tactica-posponer`, que después relee también lo que espera y en un ensayo no toca nada. */
const deTactica = (a: AccionDeFila): AccionDeFila => (a.accion === 'posponer' ? { ...a, accion: 'tactica-posponer' } : a);
/** Cambiar cuándo vence la tarea de una tarjeta que espera respuesta: posponerla no sirve ahí, la decisión se seguiría viendo. */
const accionPlazo = (valor: string, sinFecha: boolean): AccionDeFila => ({ accion: 'tactica-fecha', icono: I.fecha, datos: { valor }, ayuda: sinFecha ? 'ponerle fecha' : 'otra fecha' });

/** Lo que espera, como lo muestra Táctica: lo que hay que decidir (no el título: ese va en el globo y en «leer más»), su
 *  peso si lo declaró, por qué está donde está, por qué es suya, el material para mirar (de una propuesta de antes, lo que
 *  dejó hecho) y, de un cierre propuesto, cómo y su prueba. Un hilo detenido dice su clase (permiso,
 *  pregunta). De una tarea, además, otra fecha al pasar el mouse, la de su fila en la lista de tareas (`valores`: lo que
 *  lleva la de cada tarea del día; si no está en el día, la del proveedor de siempre, como abre su dirección la página).
 *  Y lo de su tarjeta: el contexto, de dónde viene y desde cuándo, una fecha dura que el porqué no dice, una fila por cada
 *  respuesta (las de «Contestar»), y «leer más» (`tarjetas`: si está abierto, con lo que se le sumó) y su envío. */
export function decision(e: cli.JsonEspera, plan: ReadonlySet<string>, ahora = Date.now(),
    valores: ReadonlyMap<string, string> = new Map(), tarjetas: EstadoTarjetas = {}): Decision {
    const d = declaradoDe(e);
    const via = formaDe(e, d);
    const vivo = e.clase === 'permiso' || e.clase === 'pregunta';
    const s = deEspera(e, plan, ahora);
    const p = porque(s, ahora);
    const pesa = pesoDe(e, d);
    const peso = pesa ? dicePeso(pesa) : '';
    const dura = duraDe(e, d);
    const tarea = tareaDe(e);
    const texto = (d.resto || e.resumen).replace(/\s+/g, ' ').trim();
    const antes = typeof e.campos?.aplique === 'string' && e.campos.aplique ? `con tu respuesta anterior, apliqué: ${e.campos.aplique}` : '';
    const dir = e.direccion.replace(/@[\w-]+$/, '');
    const id = dir.replace(/^tarea:/, '');
    const valor = e.tipo === 'tarea' ? valores.get(dir) ?? JSON.stringify(['tareas', id, id]) : '';
    // lo que dejó hecho: lo que declara (una ruta o un enlace), o lo primero que su texto nombra
    const hecho = via !== 'aprobar' ? undefined : d.artefacto ? artefactoDe(d.artefacto) ?? enlaceDe(d.artefacto) : artefactoDe(texto);
    const titulo = pedido(e, d, via);
    const prueba = via === 'cerrar' ? pruebaDe(texto) : '';
    // lo de su tarjeta: lo que ofrece «Contestar», con lo que se le sumó al abrir «leer más» (la tarea entera)
    const completa = tarjetas.completas?.get(e.direccion);
    const c = contestable(completa ? { ...e, campos: { ...e.campos ?? {}, ...completa } } : e, ahora);
    const abierto = !!tarjetas.leer?.has(e.direccion);
    const envio = tarjetas.envios?.get(e.direccion);
    return {
        id: e.direccion, titulo, maquina: e.maquina,
        ...vivo ? { palabra: PALABRA[e.clase][0], tono: PALABRA[e.clase][1] } : {},
        porque: plazoDe(e, p, ahora), edad: s.espera ? edad(e.desde, ahora) : '',
        ...pesa ? { peso: pesa } : {},
        ayuda: [e.titulo, peso, texto, antes, e.direccion].filter(Boolean).join('\n\n'),
        ...hecho || c.material?.length ? { material: [...hecho ? [hecho] : [], ...c.material ?? []] } : {},
        ...c.motivos?.length ? { motivos: c.motivos, cortos: ((e.campos?.motivos ?? []) as { id: string }[]).map(m => m.id) } : {},
        // la propuesta de una tarea detiene a esa misma tarea
        ...tarea ? { tarea: { titulo: tarea.titulo, direccion: tarea.direccion } } : e.tipo === 'tarea' ? { tarea: { titulo: e.titulo, direccion: e.direccion } } : e.clase === 'decide' ? { sinTarea: true } : {},
        ...e.campos?.de ? { de: String(e.campos.de).replace(/^(agente|hilo):/, '') } : {},
        ...e.campos?.escribiste ? { escribiste: haceCuanto(String(e.campos.escribiste), ahora) } : {},
        ...retirable(e) ? { retirable: true } : {},
        ...c.sinContexto ? { sinContexto: true } : {},
        ...via === 'cerrar' ? { como: comoCierre(e), prueba } : {},
        ...valor ? { acciones: [accionPlazo(valor, !e.campos?.vence)] } : {},
        contexto: contextoTarjeta(e, c, titulo, prueba, d),
        fuente: fuenteDe(e),
        // desde cuándo, si su porqué no lo dice ya («hace 3d»)
        ...!s.espera && e.desde && !p?.texto.startsWith('hace ') ? { desde: haceCuanto(e.desde, ahora) } : {},
        // la fecha dura, si el porqué dice otra cosa (una persona que espera va antes)
        ...dura && d.persona ? { dura: `fecha dura: ${diaCorto(dura)}` } : {},
        filas: filasDe(c, e.direccion, tarjetas),
        ...e.destraba ? { destraba: e.destraba } : {},
        // cuánto le queda, si su porqué no lo dice ya («vence el 24-nov»)
        ...e.vence && !/\bvence\b/.test(p?.texto ?? '') ? { vence: e.vence, ahora } : {},
        ...c.conversar ? { conversar: accionConversar(c, e.direccion, quienPregunta(e), ACCIONES_TACTICA) } : {},
        leer: { abierto, ...abierto ? { html: leerMas(c) } : {} },
        ...envio ? { envio } : {},
    };
}

/** Lo que va al final de su línea: por qué está donde está y, si eso solo dice hace cuánto espera, cuándo vence. */
function plazoDe(e: cli.JsonEspera, p: ReturnType<typeof porque>, ahora: number): Decision['porque'] {
    const vence = p && p.nivel !== 'resto' ? null : diasA(e.vence || e.campos?.vence, ahora);
    if (vence !== null) return { texto: `${vence < 0 ? 'venció' : 'vence'} ${cuandoDia(vence, ahora)}` };
    return p ? { texto: p.texto, tono: p.tono } : { texto: haceCuanto(e.desde, ahora) };
}

/** El contexto de una tarjeta, en unas líneas: de un cierre, su prueba; de una decisión, su resumen; de una
 *  tarea, lo que dijo el agente antes de lo que pide; de un hilo detenido, lo que pide (si no es lo mismo que la pregunta)
 *  o por qué no se contesta aquí; de lo demás, su resumen. Lo que ya dice el título, no. */
function contextoTarjeta(e: cli.JsonEspera, c: Contestable, titulo: string, prueba: string, d: Declarado): string {
    const t = prueba ? conMayuscula(prueba)
        : e.clase === 'decide' ? d.resto.replace(/\s+/g, ' ').trim()
            : e.clase.startsWith('avance:') ? contextoDe(d.resto)
                : e.clase === 'permiso' || e.clase === 'pregunta' ? (c.titulo !== titulo ? c.titulo : c.resumen)
                    : e.resumen;
    return t && t !== titulo ? t : '';
}

/** De dónde viene una espera, para abrirla donde vive: su tarea (por su código), la pregunta (de quién) o el hilo. */
function fuenteDe(e: cli.JsonEspera): Decision['fuente'] {
    const dir = e.direccion.replace(/@[\w-]+$/, '');
    if (e.tipo === 'tarea') return { texto: dir.replace(/^tarea:/, ''), direccion: e.direccion };
    if (e.clase === 'decide') {
        const de = String(e.campos?.de ?? '').replace(/^(agente|hilo):/, '');
        return { texto: de ? `la plantea ${de}` : 'la decisión', direccion: e.direccion };
    }
    const hilo = e.enlaces.find(x => x.startsWith('hilo:'));
    return hilo ? { texto: `hilo ${hilo.slice('hilo:'.length).replace(/@[\w-]+$/, '')}`, direccion: hilo } : { texto: corto(e.direccion) || e.direccion, direccion: e.direccion };
}

/** Lo que espera, repartido: lo que hay que decidir (`decidir`), lo que se le dejó para hacer (`pedidas`: lo «preparado»
 *  de antes; va primero en Hacer), y lo que no va en ellos: los hilos detenidos (`vivo`: arriba). */
export interface Reparto {
    decidir: Decision[];
    pedidas: { q: Quehacer; s: Senales }[];
    vivo: Decision[];
    /** lo que la persona dejó para después («ahora no»): no va en Decidir hasta que vuelve */
    despues: ParaDespues[];
    /** lo que contesta un clic: cada espera por su dirección, y todas las de decidir por `via:decidir`, en su orden */
    grupos: Map<string, cli.JsonEspera[]>;
}

/** La tarea que detiene una espera: la suya (`campos.tarea`, que telar pone en una decisión) o, si lo que espera es una
 *  propuesta en una tarea, esa misma. Sin tarea, nada. */
export function tareaDe(e: cli.JsonEspera): { direccion: string; titulo: string; proyecto: string } | undefined {
    if (e.tipo === 'tarea') return { direccion: e.direccion, titulo: limpiarMd(e.titulo) || e.direccion, proyecto: '' };
    const t = e.campos?.tarea as { direccion?: string; titulo?: string; proyecto?: string } | undefined;
    return t?.direccion ? { direccion: t.direccion, titulo: limpiarMd(t.titulo ?? '') || t.direccion, proyecto: t.proyecto ?? '' } : undefined;
}

const VIVO: readonly string[] = ['permiso', 'pregunta'];
/** Si una espera va en Decidir y en la pestaña «decisiones»: es elegir, y no es un hilo detenido en su turno (esos van arriba). */
export const esDecision = (e: cli.JsonEspera): boolean => !VIVO.includes(e.clase) && viaDe(e) === 'decidir';

/** Lo que espera, repartido y en su orden: lo que hay que decidir, entero y en el de las decisiones (`ordenarDecisiones`);
 *  lo que pide hacer y los hilos detenidos, en el de la urgencia, sin la deuda. Cada decisión dice su tarea; la que no
 *  cuelga de una, su cuenta. */
export function decisiones(esperas: readonly cli.JsonEspera[], plan: ReadonlySet<string>, ahora = Date.now(),
    proyectos: readonly ProyectoDeCuenta[] = [], tareas: ReadonlyMap<string, string> = new Map(), tamanos: ReadonlyMap<string, string> = new Map(),
    valores: ReadonlyMap<string, string> = new Map(), tarjetas: EstadoTarjetas = {}): Reparto {
    const r: Reparto = { decidir: [], pedidas: [], vivo: [], despues: [], grupos: new Map() };
    const senales = (e: cli.JsonEspera) => deEspera(e, plan, ahora);
    const enOrden = [...ordenar(esperas.filter(e => !esDecision(e)), senales), ...ordenarDecisiones(esperas.filter(esDecision), senales)];
    const porDecidir: cli.JsonEspera[] = [];
    for (const e of enOrden) {
        r.grupos.set(e.direccion, [e]);
        if (e.despues) {
            r.despues.push({ id: e.direccion, titulo: decision(e, plan, ahora).titulo, vuelve: cuandoVuelve(e.despues, ahora), maquina: e.maquina, ayuda: e.titulo });
            continue;
        }
        if (VIVO.includes(e.clase)) { r.vivo.push(decision(e, plan, ahora, new Map(), tarjetas)); continue; }
        const donde = cuentaDe(tareaDe(e)?.proyecto || proyectoDe(e, proyectos, tareas), proyectos).nombre;
        if (!esDecision(e)) { r.pedidas.push({ q: pedida(e, donde, plan, ahora, tamanos, valores), s: senales(e) }); continue; }
        r.decidir.push({ ...decision(e, plan, ahora, valores, tarjetas), ...donde ? { donde } : {} });
        porDecidir.push(e);
    }
    if (porDecidir.length) r.grupos.set(`via:${DECIDIR.clave}`, porDecidir);
    return r;
}

/** Lo que un agente le dejó para hacer en una propuesta de antes, como una tarea de Hacer: lo que falta, su cuenta y por
 *  qué está ahí; un clic la contesta («Hecho», u otra cosa). */
function pedida(e: cli.JsonEspera, donde: string, plan: ReadonlySet<string>, ahora: number, tamanos: ReadonlyMap<string, string>, valores: ReadonlyMap<string, string>): Quehacer {
    const d = decision(e, plan, ahora, valores);
    const imp = impedimentoDe(String(e.campos?.impedimento ?? ''));
    return { tipo: 'tarea', id: d.id, titulo: d.titulo, donde, tamano: tamanoDe(tamanos.get(d.id.replace(/@[\w-]+$/, ''))),
        ...imp ? { impedimento: imp } : {}, porque: d.porque, ayuda: `${d.ayuda ?? d.titulo}\n\nclic: contestarla`,
        clic: { accion: 'tactica-contestar', valor: d.id },
        acciones: [...d.acciones ?? [], { accion: 'tactica-ver', datos: { valor: d.id }, icono: I.ver, ayuda: 'abrirla donde vive' }] };
}

/** Cómo se dice cada impedimento en una fila (telar.tipos.tarea, IMPEDIMENTOS): una palabra. */
const IMPEDIMENTO: Record<string, string> = { acceso: 'acceso', presencia: 'presencia', firma: 'firma', pago: 'pago', 'solo-ella': 'solo tú', herramienta: 'falta herramienta' };

/** El impedimento de una tarea, como lo escribe telar («pago · la patente»): su categoría en una palabra y su detalle. */
export function impedimentoDe(texto: string | undefined): Quehacer['impedimento'] {
    const [que, ...detalle] = (texto ?? '').split(' · ');
    if (!que.trim()) return undefined;
    return { que: IMPEDIMENTO[que.trim()] ?? que.trim(), ...detalle.length ? { detalle: detalle.join(' · ').trim() } : {} };
}

// ───────────────────────── lo contestado: espera al agente ─────────────────────────

const hm = (ms: number): string => new Date(ms).toTimeString().slice(0, 5);

/** Cuántos días de esta máquina hay entre dos instantes (de medianoche a medianoche): 0 el mismo día. */
const diasEntre = (desde: number, hasta: number): number =>
    Math.round((new Date(hasta).setHours(0, 0, 0, 0) - new Date(desde).setHours(0, 0, 0, 0)) / 86400000);

/** El periódico que pasa por las tareas y retoma lo contestado primero (`telar periodicos`): «pulso», que desde el 18-nov
 *  reemplaza a /avanzar. Cuentan el que se llama así y los que piden la skill (`mensaje = "/pulso …"`, como «pulso-noche»).
 *  Si no hay ninguno, el de antes: RESPALDO. */
export const PASADA = 'pulso';
export const RESPALDO = 'avanzar';

/** Lo que deja «revisar ya» en la tarea (una [respuesta] más, como «hazte cargo ya»: un prompt) y lo que le llega al agente,
 *  con la dirección de la tarea delante. telar.objetos la reconoce (`_REVISAR_YA`): no es algo que se contestó, solo dice
 *  cuándo se le encargó. */
export const REVISAR_YA = `${MARCAS_AGENTE.ya}: revisar ya: te contesté; atiéndela ahora, sin esperar la próxima pasada`;

/** Una hora de esta máquina (`2026-11-18T18:27:00`, o solo la fecha) dicha desde hoy: «18:27», «ayer 18:27», «14-nov». */
export function horaDesde(iso: string, ahora = Date.now()): string {
    const solo = iso.length === 10;
    const t = iso ? Date.parse(solo ? `${iso}T00:00:00` : iso) : NaN;
    if (Number.isNaN(t)) return '';
    const dias = diasEntre(t, ahora);
    if (dias === 0) return solo ? 'hoy' : hm(t);
    if (dias === 1) return solo ? 'ayer' : `ayer ${hm(t)}`;
    const d = new Date(t);
    return `${d.getDate()}-${MESES[d.getMonth()]}`;
}

/** Lo que pasa con un «revisar ya» mientras dura la página (lo que la tarea todavía no dice): en camino, hecho a tal hora,
 *  o que no salió (y por qué). `para`: el `cuando` de la contestada que se encargó (si se contesta de nuevo, ya no vale);
 *  `hecho`: lo que ya salió, para que un reintento no lo repita (web/contestar.ts, `alAgenteDe`). */
export interface Encargo { estado: 'enviando' | 'hecho' | 'fallo'; para: string; hora?: string; error?: string; hecho: { lineas: number; mensaje: boolean } }

/** Las contestadas como las muestra Táctica, lo más reciente primero: la tarea, lo que contestó y cuándo, y si se la
 *  encargó (lo dice la tarea: su último «prompt: …»; o, recién, `encargos`). Un «revisar ya» que no salió se puede
 *  volver a apretar aunque la línea haya quedado en la tarea. */
export function contestadasDe(cs: readonly cli.JsonContestada[], ahora = Date.now(), encargos: ReadonlyMap<string, Encargo> = new Map()): Contestada[] {
    return [...cs].sort((a, b) => (b.cuando || '').localeCompare(a.cuando || '') || a.direccion.localeCompare(b.direccion)).map(c => {
        const e = encargos.get(c.direccion);
        const local = e?.para === c.cuando ? e : undefined;
        const cuando = horaDesde(c.cuando, ahora);
        const encargada = (c.encargada ? horaDesde(c.encargada, ahora) : '') || (local?.estado === 'hecho' ? local.hora ?? '' : '');
        const titulo = limpiarMd(c.titulo) || c.direccion;
        return {
            id: c.direccion, titulo, respuesta: c.respuesta, cuando,
            ...local?.estado === 'enviando' ? { encargando: true } : local?.estado === 'fallo' ? { fallo: local.error || 'no se sabe por qué' }
                : encargada ? { encargada } : {},
            ayuda: [titulo, `contestaste${cuando ? ` (${cuando})` : ''}: ${c.respuesta || '—'}`,
                encargada ? `se la encargaste al agente: ${encargada}` : '', c.direccion].filter(Boolean).join('\n\n'),
        };
    });
}

/** Si un periódico es de la pasada `skill`: se llama así o la pide (`/pulso`, `/pulso noche --seco`). */
const esDe = (p: cli.JsonPeriodico, skill: string): boolean => p.nombre === skill || new RegExp(`^/${skill}(\\s|$)`).test(p.mensaje ?? '');

/** El periódico de la pasada entre los de `telar periodicos`: de los de PASADA (o, sin ninguno, de RESPALDO), el que está
 *  corriendo; si no, el activo que corre antes (así «pulso-noche» cuenta solo cuando es la próxima: de noche, después del
 *  último de «pulso»); si ninguno está activo, el que se llama como la skill (o el primero), que dirá «pausada». */
export function procesoDePasada(ps: readonly cli.JsonPeriodico[]): cli.JsonPeriodico | undefined {
    for (const skill of [PASADA, RESPALDO]) {
        const de = ps.filter(p => esDe(p, skill));
        if (!de.length) continue;
        const cuando = (p: cli.JsonPeriodico) => Date.parse(p.proxima ?? '');
        return de.find(p => p.ultima?.corriendo)
            ?? de.filter(p => p.activo && !Number.isNaN(cuando(p))).sort((a, b) => cuando(a) - cuando(b))[0]
            ?? de.find(p => p.activo) ?? de.find(p => p.nombre === skill) ?? de[0];
    }
    return undefined;
}

/** Cuándo pasa el agente por lo contestado: la próxima corrida del periódico de la pasada, como la calcula `telar
 *  periodicos` donde viven (en la hora de esta máquina): «próxima pasada 15:00», «… mañana 07:00», «… el lun 07:00».
 *  Corriendo, «pasando ahora»; pausado o sin ese periódico, lo dice como un cuidado (nadie va a pasar); si no se pudo leer
 *  desde aquí, que no se sabe y por qué. Sin leer todavía, nada. */
export function pasadaDe(p: cli.JsonPeriodicos | { error: string } | undefined, ahora = Date.now()): Pasada | undefined {
    if (!p) return undefined;
    if ('error' in p) return { texto: 'próxima pasada: no se sabe', ayuda: `no pude leer los periódicos desde aquí, así que no sé cuándo pasa el agente: ${p.error}` };
    const proc = procesoDePasada(p.procesos ?? []);
    const donde = p.maquina ? ` (en ${p.maquina})` : '';
    if (!proc) return { texto: 'sin pasada', tono: 'atencion', ayuda: `ningún periódico${donde} pasa por las tareas: falta «${PASADA}» (o «${RESPALDO}») en telar periodicos. Solo «revisar ya» se las lleva al agente` };
    if (proc.ultima?.corriendo) {
        const desde = Date.parse(proc.ultima.inicio ?? '');
        return { texto: 'pasando ahora', tono: 'agente', ayuda: `«${proc.nombre}»${donde} está corriendo${Number.isNaN(desde) ? '' : ` desde las ${hm(desde)}`}: puede que ya vaya por ellas` };
    }
    if (!proc.activo) return { texto: 'pasada pausada', tono: 'atencion', ayuda: `«${proc.nombre}»${donde} está pausado: nadie pasa por ellas hasta que se active (telar periodicos). «revisar ya» sí se las lleva al agente` };
    const t = Date.parse(proc.proxima ?? '');
    if (Number.isNaN(t)) return { texto: 'próxima pasada: no se sabe', ayuda: `«${proc.nombre}»${donde} no dice cuándo corre de nuevo (${proc.cuando})` };
    const dias = diasEntre(ahora, t);
    const cuando = dias <= 0 ? hm(t) : `${cuandoDia(dias, ahora)} ${hm(t)}`;
    return { texto: `próxima pasada ${cuando}`, ayuda: `la próxima vez que corre «${proc.nombre}»${donde}, con el horario ${proc.cuando}: ${cuando}. `
        + 'Retoma lo contestado primero; «revisar ya» no la espera' };
}

/** Cuándo vuelve a corresponder leer la pasada: ya pasó la que se sabía, o lo leído tiene un rato (un periódico se cambia
 *  poco). Sin nada leído, sí. */
export function pasadaVieja(p: cli.JsonPeriodicos | { error: string } | undefined, leida: number, ahora = Date.now()): boolean {
    if (!p || !leida) return true;
    if (ahora - leida < RELEER_PASADA_MIN) return false;
    if (ahora - leida > RELEER_PASADA) return true;
    const proc = 'error' in p ? undefined : procesoDePasada(p.procesos ?? []);
    const t = Date.parse(proc?.proxima ?? '');
    return !!proc?.ultima?.corriendo || (!Number.isNaN(t) && ahora >= t);
}
/** Lo leído de los periódicos se relee pasado esto, o al pasar la hora que se sabía (pero no antes de un minuto). */
const RELEER_PASADA = 15 * 60 * 1000;
const RELEER_PASADA_MIN = 60 * 1000;

// ───────────────────────── Hacer: lo de hoy ─────────────────────────

/** Lo que pide una reunión antes, según el plan y la invitación, en pocas letras (va al final de su fila, que es
 *  angosta): responderla si no se ha respondido, lo que hay que llevar, o prepararla si en ella se decide algo. Vacío si
 *  nada: entonces no ocupa un lugar en Hacer. El detalle, en `queSePrepara`. */
export function porPreparar(e: EventoCal): string {
    if (e.respuesta === 'sin_responder') return 'responderla';
    const f = (e.plan?.ficha ?? {}) as Plan;
    if (Array.isArray(f.llevar) && f.llevar.length) return f.llevar.length === 1 ? 'llevar 1 cosa' : `llevar ${f.llevar.length} cosas`;
    if (f.decision) return 'prepararla';
    return '';
}

/** Lo que dice el plan de una reunión, entero (el globo de su fila): lo que se decide y lo que hay que llevar. */
function queSePrepara(e: EventoCal): string {
    const f = (e.plan?.ficha ?? {}) as Plan;
    return [f.decision ? `se decide: ${String(f.decision)}` : '', Array.isArray(f.llevar) && f.llevar.length ? `llevar: ${f.llevar.map(String).join(', ')}` : '',
        e.respuesta === 'sin_responder' ? 'la invitación está sin responder' : ''].filter(Boolean).join('\n');
}

/** Lo que va arriba de un evento en Hacer, y lo que hace un clic en él: prepararla (`reunion`, como Ahora). */
const valorReunion = (e: EventoCal): string => JSON.stringify([e.titulo, hm(e.inicio), e.url, e.id, e.asistentes]);

/** Hacer: la próxima reunión (solo si hay algo que preparar), el próximo bloque estratégico del plan, y las tareas
 *  propias que vencen hoy o que el plan pone hoy, en el orden de la urgencia. Aparte (`pedidas`), las urgentes suyas (dia.ts,
 *  `esUrgenteMia`) y las que lo son por un impedimento, venzan cuando venzan: alguien no pudo seguir sin ella. Fuera: lo que espera a la persona (`enEsperas`), la
 *  que espera una decisión (la detiene ella, no hay nada que hacer todavía) y lo que no es suyo (dia.ts, `esMia`): lo de un
 *  agente, un tercero o el equipo, y lo que no dice de quién es, aunque el plan lo ponga hoy. Para el pie: `resto`, las suyas
 *  que no se ven aquí (las pospuestas también, aunque sean urgentes); `demas`, las que no son suyas. */
export function quehaceres(d: Dia, evs: readonly EventoCal[], plan: Plan | undefined, refs: ReadonlySet<string>, ahora = Date.now(),
    enEsperas: ReadonlySet<string> = new Set()): { lista: Quehacer[]; pedidas: { q: Quehacer; s: Senales }[]; resto: Pendiente[]; demas: number } {
    const vale = evs.filter(e => !queEs(e).rechazada);
    const lista: Quehacer[] = [];
    const reunion = vale.find(e => e.inicio > ahora && queEs(e).tipo === 'cita');
    const pide = reunion ? porPreparar(reunion) : '';
    if (reunion && pide) lista.push({ tipo: 'reunion', id: reunion.id, titulo: reunion.titulo, hora: hm(reunion.inicio), nota: pide,
        ayuda: `${reunion.titulo}\n${queSePrepara(reunion)}\n\nclic: prepararla con el agente de su proyecto`, clic: { accion: 'reunion', valor: valorReunion(reunion) } });
    const bloque = vale.find(e => e.inicio > ahora && claseDe(e) === 'estrategico');
    const paso = String((plan?.foco as Plan | undefined)?.paso ?? '');
    if (bloque) lista.push({ tipo: 'bloque', id: bloque.id, titulo: bloque.titulo, hora: hm(bloque.inicio), nota: 'el foco del día',
        ayuda: `${bloque.titulo}${paso ? `\nel paso: ${paso}` : ''}\n\nclic: lo demás del bloque, en Ahora`, clic: { accion: 'tactica-ahora', valor: 'abrir' } });
    const todas = todasDe(d).filter(p => !enEsperas.has(p.fila.direccion ?? `tarea:${p.ref}`));
    const suyas = todas.filter(p => esMia(p.fila)), propias = suyas.filter(p => !p.avance && !p.fila.decision && !p.aparece);
    // las urgentes, con impedimento o sin él y venzan cuando venzan: van arriba con lo que la espera, y el tope no las corta
    const conImpedimento = propias.filter(p => p.fila.impedimento || esUrgenteMia(p.fila));
    const pedidas = conImpedimento.map(p => ({ q: quehacerDe(p, refs, ahora), s: { ...dePendiente(p, refs), estrella: true } }));
    const deHoy = ordenar(propias.filter(p => !conImpedimento.includes(p)).filter(p => { const n = nivel(dePendiente(p, refs)); return n === 'hoy' || n === 'plan'; }), p => dePendiente(p, refs));
    for (const p of deHoy) lista.push(quehacerDe(p, refs, ahora));
    // la que espera una decisión que está en Decidir se ve ahí
    const aqui = new Set([...conImpedimento, ...deHoy]);
    return { lista, pedidas, resto: suyas.filter(p => !aqui.has(p) && !enEsperas.has(p.fila.decision ?? '')), demas: todas.length - suyas.length };
}

const tamanoDe = (t: string | undefined): Quehacer['tamano'] => (t === 'rapida' || t === 'larga' ? t : '');

/** Una tarea en Hacer: lo de su fila de siempre (fila-tarea.ts: abrir su ficha o llevarla a su hilo, otra fecha, la
 *  instrucción, hecha y su ⋯), su proyecto, su tamaño y por qué está ahí. */
function quehacerDe(p: Pendiente, refs: ReadonlySet<string>, ahora: number): Quehacer {
    const f = p.fila;
    const { valor, acciones, menu } = piezasTarea(p);
    const pq = porque(dePendiente(p, refs), ahora);
    return {
        tipo: 'tarea', id: f.direccion ?? `tarea:${p.ref}`, titulo: limpiarMd(p.texto),
        donde: (f.proyecto ?? '').split('/').filter(Boolean).pop() || p.hilo,
        tamano: tamanoDe(f.tamano), ...esUrgenteMia(f) ? { urgente: true } : {},
        ...f.impedimento ? { impedimento: impedimentoDe(f.impedimento) } : {}, ...p.trabajo ? { trabajo: p.trabajo } : {},
        porque: pq ? { texto: pq.texto, tono: pq.tono } : undefined,
        clic: f.ficha ? { accion: 'tarea', valor } : { accion: 'pendiente', valor: p.ref },
        acciones: acciones.filter(a => a.accion === 'posponer' || a.accion === 'instruccion-fila' || a.accion.startsWith('hecha')).map(deTactica), menu,
    };
}

// ───────────────────────── Ahora: el bloque en curso ─────────────────────────

/** Ahora: la reunión en curso (con lo que dice el plan de ella), el bloque del plan en curso, o lo libre hasta lo
 *  próximo (una reserva es tiempo libre) y lo que cabe en ello (`decidir`: cuántas decisiones esperan); sin nada más en
 *  el día, libre hasta el fin de la jornada (`hasta`, en ms). */
export function ahoraDe(evs: readonly EventoCal[], ahora: number, hasta: number, plan: Plan | undefined, decidir: number, hacer: Quehacer[]): Ahora {
    const vale = evs.filter(e => !queEs(e).rechazada);
    const en = vale.filter(e => e.inicio <= ahora && ahora < e.fin);
    const min = (ms: number) => Math.max(0, Math.round(ms / 60000));
    const reunion = en.find(e => queEs(e).tipo === 'cita');
    if (reunion) {
        const p = (reunion.plan ?? {}) as Plan, f = (p.ficha ?? {}) as Plan;
        const datos: Pieza[] = [];
        if (Array.isArray(f.llevar) && f.llevar.length) datos.push({ texto: `llevar: ${f.llevar.map(String).join(', ')}`, tono: 'atencion' });
        if (reunion.asistentes.length) datos.push({ texto: `${reunion.asistentes.length} ${reunion.asistentes.length === 1 ? 'persona' : 'personas'}` });
        if (reunion.respuesta === 'tentativa' || reunion.respuesta === 'sin_responder') datos.push({ texto: reunion.respuesta.replace('_', ' '), tono: 'atencion' });
        const acciones: AccionDeFila[] = [];
        if (reunion.url) acciones.push({ accion: 'tactica-entrar', datos: { url: reunion.url }, icono: I.externo, tono: 'acento', ayuda: 'entrar a la llamada' });
        acciones.push({ accion: 'reunion', datos: { valor: valorReunion(reunion) }, icono: I.ficha, ayuda: 'prepararla o procesar la minuta (con el agente de su proyecto)' });
        return { tipo: 'reunion', titulo: reunion.titulo, cuando: `${hm(reunion.inicio)}–${hm(reunion.fin)}`, queda: min(reunion.fin - ahora),
            que: f.decision ? `se decide: ${String(f.decision)}` : String(p.nota ?? f.nota ?? ''), datos, acciones };
    }
    const bloque = en.find(e => claseDe(e) !== 'reserva');
    if (bloque) {
        const p = (bloque.plan ?? {}) as Plan, foco = (plan?.foco ?? {}) as Plan;
        const estrategico = claseDe(bloque) === 'estrategico';
        const que = estrategico && foco.paso ? `el paso: ${String(foco.paso)}` : String(p.nota ?? p.accion ?? '');
        const datos: Pieza[] = [];
        if (estrategico && foco.terminado) datos.push({ texto: `terminado si: ${String(foco.terminado)}` });
        if (Array.isArray(p.tareas) && p.tareas.length) datos.push({ texto: `${p.tareas.length} ${p.tareas.length === 1 ? 'tarea' : 'tareas'} del bloque`, tono: 'acento' });
        return { tipo: 'bloque', titulo: bloque.titulo, cuando: `${hm(bloque.inicio)}–${hm(bloque.fin)}`, queda: min(bloque.fin - ahora), que, datos };
    }
    const sig = vale.find(e => e.inicio > ahora && claseDe(e) !== 'reserva');
    const libre = sig ? min(sig.inicio - ahora) : min(hasta - ahora);
    return { tipo: sig ? 'libre' : 'fin', queda: libre, luego: sig ? `${hm(sig.inicio)} ${sig.titulo}` : undefined, caben: queCabe(libre, decidir, hacer) };
}

/** El bloque del que es lo que Ahora despliega: el que muestra su ficha (la reunión o el bloque en curso) o, en lo libre,
 *  el que viene. En lo libre del resto del día, ninguno. Con la misma regla que `ahoraDe`. */
export function referenciaAhora(evs: readonly EventoCal[], ahora: number): EventoCal | undefined {
    const vale = evs.filter(e => !queEs(e).rechazada);
    const en = vale.filter(e => e.inicio <= ahora && ahora < e.fin);
    return en.find(e => queEs(e).tipo === 'cita') ?? en.find(e => claseDe(e) !== 'reserva')
        ?? vale.find(e => e.inicio > ahora && claseDe(e) !== 'reserva');
}

const texto = (x: unknown): string | undefined => (x === undefined || x === null || x === '' ? undefined : String(x));
const textos = (x: unknown): string[] | undefined => (Array.isArray(x) && x.length ? x.map(String) : undefined);

/** Ahora desplegada (componentes/tactica.ts, `DetalleAhora`): lo que la pestaña «ahora» mostraba del bloque de referencia
 *  (`referenciaAhora`) y la ficha no dice, con lo que da el plan (su ficha, el foco, las tareas que pone en el bloque, los
 *  resultados) y lo leído (`ctx`: el proyecto, la preparación, la minuta anterior; sin él, «leyendo»). Sin bloque, en el
 *  resto del día, solo los resultados y el foco, si los hay. */
export function detalleAhora(e: EventoCal | undefined, o: { plan?: Plan; ctx?: ContextoAhora; dia: Dia; refs: ReadonlySet<string>; ahora: number }): DetalleAhora | undefined {
    const plan = (o.plan ?? {}) as Plan, foco = (plan.foco ?? {}) as Plan;
    const focoCorto = foco.paso || foco.prioridad ? { paso: texto(foco.paso), prioridad: texto(foco.prioridad), corto: true } : undefined;
    const resultados = Array.isArray(plan.resultados) && plan.resultados.length ? (plan.resultados as Plan[]).map((x, k) => ({
        texto: String(x.texto ?? ''), como: texto(((plan.retrospectiva ?? {}) as Plan).resultados?.[k]) })) : undefined;
    if (!e) return resultados || focoCorto ? { resultados, foco: focoCorto } : undefined;
    const clase = claseDe(e);
    const p = (e.plan ?? {}) as Plan, f = (p.ficha ?? {}) as Plan;
    const viene = e.inicio > o.ahora;
    const d: DetalleAhora = {};
    if (viene) d.viene = `${hm(e.inicio)} ${e.titulo} · empieza en ${minutos((e.inicio - o.ahora) / 60000)}`;
    // las tareas que el plan pone en el bloque, como las de Hacer
    const ids = new Set(((p.tareas ?? []) as unknown[]).map(String));
    if (ids.size) {
        const tareas = todasDe(o.dia).filter(x => ids.has(x.fila.id) || ids.has(x.ref)).map(x => quehacerDe(x, o.refs, o.ahora));
        if (tareas.length) d.tareas = tareas;
    }
    if (o.ctx?.preparacion) d.preparacion = { html: o.ctx.preparacion.html, abrir: { accion: 'abrir-ruta', valor: o.ctx.preparacion.ruta } };
    if (o.ctx?.minuta) d.minuta = { html: o.ctx.minuta.html, abrir: { accion: 'abrir-ruta', valor: o.ctx.minuta.ruta } };
    const pr = o.ctx?.proyecto;
    if (pr) {
        const ps = o.ctx!.pendientes;
        d.proyecto = { nombre: pr.nombre, abrir: { accion: 'proy-ir', valor: pr.ruta }, estado: o.ctx!.estado || undefined,
            pendientes: ps.slice(0, TOPE_PENDIENTES_AHORA).map(x => ({ ...quehacerDe(x, o.refs, o.ahora), donde: undefined })), total: ps.length };
    } else if (o.ctx?.sinProyecto) d.sinProyecto = o.ctx.sinProyecto;
    else if (!o.ctx) d.cargando = true;
    if (queEs(e).tipo === 'cita' || clase === 'reunion') {
        // la ficha del plan: lo que se decide va en la ficha de Ahora, salvo en la que viene (la ficha es de lo libre)
        const ficha = { decidir: viene ? texto(f.decision) : undefined, resultado: texto(f.resultado), llevar: textos(f.llevar), pedir: textos(f.pedir),
            riesgo: texto(f.riesgo), nota: texto(f.nota) };
        if (Object.values(ficha).some(Boolean)) d.ficha = ficha;
        if (e.asistentes.length) d.personas = e.asistentes.map(a => a.replace(/\s*<.*>/, '').trim()).filter(Boolean);
        if (e.lugar) d.lugar = e.lugar;
        // en la que viene, lo que en la que está va en la ficha: entrar y prepararla
        if (viene) {
            d.acciones = [
                ...!e.soloPlan ? [{ texto: 'preparar o minuta', clic: { accion: 'reunion', valor: valorReunion(e) }, ayuda: 'prepararla con el agente de su proyecto' }] : [],
                ...e.url ? [{ texto: 'entrar', url: e.url, ayuda: 'entrar a la llamada' }] : [],
            ];
            if (!d.acciones.length) delete d.acciones;
        }
        d.foco = focoCorto;
    } else if (clase === 'estrategico') {
        // lo estratégico: del foco, lo que la ficha no dice (ella ya lleva el paso y cuándo está terminado)
        if (foco.prioridad || foco.pregunta) d.foco = { prioridad: texto(foco.prioridad), bloque: texto(foco.bloque), pregunta: texto(foco.pregunta) };
    } else if (clase === 'cierre') {
        d.resultados = resultados;
    } else {
        if (e.lugar) d.lugar = e.lugar;
        d.foco = focoCorto;
    }
    return d;
}

// ───────────────────────── todo lo demás ─────────────────────────

/** Una pestaña del dashboard, como la da el núcleo (`Dashboard.pestanas`). */
export interface PestanaDeTactica { clave: string; accion: string; valor: string; nombre: string; aviso: string }

/** El pie: cuántas tareas quedan fuera y de qué son (llevan a la lista), las que van aparte (las suyas de otro mundo, las de «algún
 *  día») y cada fuente (un bloque, un feed) con lo que dice de sí. */
export function resto(quedan: readonly Pendiente[], pestanas: readonly PestanaDeTactica[], demas = 0, aparte: { otroMundo?: number; algunDia?: number } = {}): Resto[] {
    const tareas = quedan.length;
    const fuentes = pestanas.filter(p => /^(bloque|pestana):/.test(p.clave)).map(p => ({
        clave: p.clave, nombre: p.nombre, texto: p.aviso ? `${p.nombre}: ${p.aviso}` : p.nombre, clic: { accion: p.accion, valor: p.valor } }));
    return [
        { clave: 'tareas', nombre: `${tareas === 1 ? 'tarea más' : 'tareas más'} (${diceResto(quedan)})`, cuenta: tareas, clic: { accion: 'revisar', valor: 'mias' } },
        { clave: 'otro-mundo', nombre: mundo.declarados().length > 2 ? 'tuyas en otros mundos' : 'tuyas en el otro mundo', cuenta: aparte.otroMundo ?? 0, clic: { accion: 'revisar', valor: 'otro-mundo' } },
        { clave: 'algun-dia', nombre: 'para algún día', cuenta: aparte.algunDia ?? 0, clic: { accion: 'revisar', valor: 'algun-dia' } },
        // las que no son suyas: sin ellas, un Hacer vacío se leería como que no hay nada andando
        ...demas ? [{ clave: 'demas', nombre: `${demas === 1 ? 'tarea' : 'tareas'} de agentes, terceros o el equipo, o sin dueño`, cuenta: demas,
            clic: { accion: 'revisar', valor: 'otros' } }] : [],
        ...fuentes];
}

// ───────────────────────── todo junto ─────────────────────────

/** Lo que hace falta para armar Táctica: el día (`telar hoy`), el plan de hoy, lo que espera, la hora, las pestañas
 *  del dashboard (para el pie), los proyectos (para nombrar las cuentas: `telar proyectos`), lo que se
 *  desplegó y lo contestado. Lo da la pantalla con lo de verdad, y el catálogo y el ensayo con lo de mentira. */
export interface DatosTactica {
    dia: Dia;
    plan?: Plan;
    esperas: readonly cli.JsonEspera[];
    ahora: number;
    pestanas: readonly PestanaDeTactica[];
    proyectos?: readonly ProyectoDeCuenta[];
    abiertas?: readonly string[];
    /** lo que contestó y espera al agente (`telar esperas`, `contestadas`), lo de cada «revisar ya» de aquí, los
     *  periódicos (para la próxima pasada; o por qué no se pudieron leer) y el agente que escribe los avances */
    contestadas?: readonly cli.JsonContestada[];
    encargos?: ReadonlyMap<string, Encargo>;
    periodicos?: cli.JsonPeriodicos | { error: string };
    agente?: string;
    /** lo de las tarjetas: los «leer más» abiertos y lo que se les sumó, y lo que se está contestando */
    tarjetas?: EstadoTarjetas;
    /** Ahora desplegada, y lo leído de cada bloque (por el id de su evento: contexto-ahora.ts); sin lo del bloque de
     *  referencia, desplegada dice que lo está leyendo */
    desplegada?: boolean;
    contextos?: ReadonlyMap<string, ContextoAhora>;
    /** de la pestaña «decisiones» en un ensayo: las cerradas y las franjas de los módulos (de verdad, las lee ella) */
    cerradas?: cli.JsonCerradas;
    franjas?: cli.JsonFranjas;
}

/** Lo que espera, repartido, con lo que da el día (`decisiones`): lo que comparten Táctica y la pestaña «decisiones». */
export function repartir(o: Pick<DatosTactica, 'dia' | 'plan' | 'esperas' | 'ahora' | 'proyectos' | 'tarjetas'>): Reparto {
    // de cada tarea del día: su proyecto (el de una pregunta que la toca), su tamaño (el de hacer tú) y lo que lleva la
    // fecha de su fila, para las que esperan
    const tareas = new Map(filasDelDia(o.dia).filter(f => f.proyecto && f.direccion).map(f => [f.direccion!, f.proyecto!]));
    const tamanos = new Map(filasDelDia(o.dia).filter(f => f.tamano && f.direccion).map(f => [f.direccion!, f.tamano!]));
    const valores = new Map(todasDe(o.dia).filter(p => p.fila.ficha && p.fila.direccion).map(p => [p.fila.direccion!, valorDe(p)]));
    const r = decisiones(o.esperas, delPlan(o.plan), o.ahora, o.proyectos, tareas, tamanos, valores, o.tarjetas);
    // las que detienen una tarea urgente: en su orden de siempre, pero el tope de Decidir no las corta
    const urgentes = new Set(todasDe(o.dia).filter(p => p.fila.direccion && (p.fila.prioridad ?? URGENTE + 1) <= URGENTE).map(p => p.fila.direccion!));
    const urge = (dir = '') => urgentes.has(dir.replace(/@[\w-]+$/, ''));
    return { ...r, decidir: r.decidir.map(x => (urge(x.tarea?.direccion ?? x.id) ? { ...x, urgente: true } : x)),
        pedidas: r.pedidas.map(x => (urge(x.q.id) ? { ...x, q: { ...x.q, urgente: true } } : x)) };
}

/** Táctica armada (lo que dibuja componentes/tactica.ts), lo que contesta un clic (cada espera por su dirección, y todas
 *  las de Decidir por `via:decidir`) y el bloque del que es lo que Ahora despliega
 *  (`referencia`: lo que hay que leer, si no está en `contextos`). */
export function armar(o: DatosTactica): { tactica: Tactica; grupos: Map<string, cli.JsonEspera[]>; referencia?: EventoCal } {
    const refs = delPlan(o.plan);
    const r = repartir(o);
    const evs = eventosDelDia(o.dia, o.plan);
    const { lista: hacer, pedidas, resto: quedan, demas } = quehaceres(o.dia, evs, o.plan, refs, o.ahora, new Set(o.esperas.map(e => e.direccion)));
    // las urgentes primero; después, lo que tiene un impedimento y lo que se le dejó preparado (de antes), en un solo orden
    const suyas = [...r.pedidas, ...pedidas].sort((a, b) => Number(!!b.q.urgente) - Number(!!a.q.urgente) || comparar(a.s, b.s)).map(x => x.q);
    const medianoche = new Date(o.ahora).setHours(0, 0, 0, 0);
    const fin = medianoche + abarca(tramosDe(o.dia, medianoche)).hasta * 60000;
    const ahora = ahoraDe(evs, o.ahora, fin, o.plan, porDecidir(r.decidir, r.vivo), hacer);
    const referencia = referenciaAhora(evs, o.ahora);
    const detalle = detalleAhora(referencia, { plan: o.plan, ctx: referencia && o.contextos?.get(referencia.id), dia: o.dia, refs, ahora: o.ahora });
    return {
        tactica: { ahora: detalle ? { ...ahora, detalle } : ahora, decidir: r.decidir, pedidas: suyas, vivo: r.vivo, hacer,
            sinPlan: !o.plan, resto: resto(quedan, o.pestanas, demas, { otroMundo: delOtroMundo(o.dia).length, algunDia: deAlgunDia(o.dia).filter(p => esMia(p.fila)).length }), disposicion: 'lado', abiertas: o.abiertas, despues: r.despues,
            contestadas: contestadasDe(o.contestadas ?? [], o.ahora, o.encargos), pasada: pasadaDe(o.periodicos, o.ahora), agente: o.agente,
            abierta: !!o.desplegada },
        grupos: r.grupos, referencia,
    };
}

// ───────────────────────── el ensayo ─────────────────────────

/** Lo que una fila de Táctica puede llevar en un ensayo (`window.telar.ensayoTactica`): lo que la pantalla atiende sin tocar
 *  la API que escribe. Contestar, de mentira (web/contestar.ts, `hacerDeEnsayo`: Decidir entero, una tarjeta, una de sus filas, de
 *  un clic o en la ventana); su «leer más» (la tarea de mentira); desplegar un bloque; retirarla («ya no aplica»); la fecha (la lista de siempre, y dice
 *  qué haría); decir qué haría (`tactica-ensayo`, `tactica-ver`);
 *  salir a lo de verdad (Todo); y las de fábrica que la página no atiende (las del catálogo). Las tareas de un
 *  ensayo son de mentira y sus números pueden ser los de tareas de verdad: lo demás que lleva una fila va, en un ensayo,
 *  como `tactica-ensayo` (`deEnsayo`). La prueba (npm run prueba:componentes) falla si una acción de un ensayo no está aquí. */
export const DE_ENSAYO: ReadonlySet<string> = new Set([
    'tactica-contestar', 'tactica-via', 'tactica-responder', 'tactica-opcion', 'tactica-otra', 'tactica-escrito', 'tactica-leer', 'tactica-cuenta', 'tactica-fecha', 'tactica-posponer',
    'tactica-ver', 'tactica-conversar', 'tactica-no-aplica', 'tactica-ensayo', 'tactica-todo', 'tactica-volver',
    'tactica-tarea', 'tactica-hecha', 'tactica-evento', 'tactica-ahora', 'tactica-franja', 'tactica-revisar',
]);

/** Táctica para un ensayo: cada acción de una fila que no es de Táctica (marcar hecha, la instrucción, el ⋯, abrir su ficha,
 *  llevarla a su hilo, preparar la reunión, entrar a la llamada) pasa a `tactica-ensayo`, con lo que habría hecho en su
 *  valor: un clic dice «ensayo: no se hizo nada». */
const accionDeEnsayo = (a: AccionDeFila): AccionDeFila => (DE_ENSAYO.has(a.accion) ? a
    : { ...a, accion: 'tactica-ensayo', datos: { valor: JSON.stringify([a.accion, a.datos?.valor ?? a.datos?.url ?? '']) } });
const accionesDeEnsayo = (d: Decision): Decision => (d.acciones ? { ...d, acciones: d.acciones.map(accionDeEnsayo) } : d);
export function deEnsayo(t: Tactica): Tactica {
    const accion = accionDeEnsayo, decision = accionesDeEnsayo;
    const clic = (c: Clic | undefined): Clic | undefined => (!c || DE_ENSAYO.has(c.accion) ? c
        : { accion: 'tactica-ensayo', valor: JSON.stringify([c.accion, c.valor ?? '']) });
    const quehacer = (q: Quehacer): Quehacer => ({ ...q, trabajo: undefined, clic: clic(q.clic), ...q.acciones ? { acciones: q.acciones.map(accion) } : {}, ...q.menu ? { menu: accion(q.menu) } : {} });
    // Ahora desplegada: abrir la preparación o el proyecto, prepararla, entrar, y lo de sus filas, solo dicen qué harían
    const detalleDeEnsayo = (d: DetalleAhora): DetalleAhora => ({
        ...d,
        ...d.acciones ? { acciones: d.acciones.map(a => ({ ...a, url: undefined, clic: clic(a.clic ?? { accion: 'tactica-entrar', valor: a.url ?? '' }) })) } : {},
        ...d.preparacion ? { preparacion: { ...d.preparacion, abrir: clic(d.preparacion.abrir)! } } : {},
        ...d.minuta ? { minuta: { ...d.minuta, abrir: clic(d.minuta.abrir)! } } : {},
        ...d.tareas ? { tareas: d.tareas.map(quehacer) } : {},
        ...d.proyecto ? { proyecto: { ...d.proyecto, abrir: clic(d.proyecto.abrir)!, pendientes: d.proyecto.pendientes.map(quehacer) } } : {},
    });
    return {
        ...t,
        ahora: { ...t.ahora, ...t.ahora.acciones ? { acciones: t.ahora.acciones.map(accion) } : {}, ...t.ahora.detalle ? { detalle: detalleDeEnsayo(t.ahora.detalle) } : {} },
        decidir: t.decidir.map(decision),
        ...t.pedidas ? { pedidas: t.pedidas.map(quehacer) } : {},
        ...t.vivo ? { vivo: t.vivo.map(decision) } : {},
        hacer: t.hacer.map(quehacer),
        resto: t.resto.map(r => ({ ...r, clic: clic(r.clic) })),
    };
}

/** Lo que habría hecho una acción en un ensayo, en palabras. */
const HARIA: Record<string, string> = {
    'hecha-fila': 'marcarla hecha', 'hecha-vineta': 'marcarla hecha en su documento', 'instruccion-fila': 'la instrucción',
    'menu-tarea': 'sus acciones (el ⋯)', 'menu-vineta': 'sus acciones (el ⋯)', tarea: 'abrir su ficha', pendiente: 'llevarla a su hilo',
    reunion: 'prepararla con el agente de su proyecto', 'tactica-entrar': 'entrar a la llamada',
    'abrir-ruta': 'abrir el documento', 'proy-ir': 'abrir el proyecto en proyectos',
    revisar: 'ir a la lista de tareas', bloque: 'ir a esa pestaña', pestana: 'ir a esa pestaña',
};

// ───────────────────────── la pantalla ─────────────────────────

/** Lo que lleva el valor de `reunion` (`valorReunion`: `[título, hora, enlace, id, asistentes]`, sin enlace ni id, null). */
export function reunionDe(v: string): { titulo: string; hora: string; enlace: string; evento: string; asistentes: string[] } | undefined {
    let x: unknown;
    try { x = JSON.parse(v || '[]'); } catch { return undefined; }
    if (!Array.isArray(x) || !x[0] || !x[1]) return undefined;
    const t = (y: unknown) => (typeof y === 'string' ? y : '');
    return { titulo: t(x[0]), hora: t(x[1]), enlace: t(x[2]), evento: t(x[3]), asistentes: Array.isArray(x[4]) ? x[4].map(String) : [] };
}

/** Un valor que es una lista en JSON (`["tarea:T1","enviar"]`): la dirección de lo que se contesta y qué. */
const lista = (v: string): string[] => {
    try { const x: unknown = JSON.parse(v); return Array.isArray(x) ? x.map(String) : []; } catch { return []; }
};

/** Cada cuánto se releen las esperas: mientras se ve, con el reloj; si no, `vigilar`. Las decisiones se releen además
 *  apenas cambian, aquí o traídas de otra máquina (web/esperas-cambios.ts). Deuda: juntan varias fuentes, y las de los
 *  módulos (un borrador, una pregunta) no siempre se numeran (web/cambios.ts). */
const RELEER_ESPERAS = 90 * 1000;

/** Donde se recuerda si Ahora quedó desplegada (el localStorage del navegador: es de esta pantalla, no de la cuenta). */
export const DESPLEGADA = 'telar.tactica.ahora';
const leerDesplegada = (): boolean => { try { return localStorage.getItem(DESPLEGADA) === '1'; } catch { return false; } };

export class PantallaTactica implements Pantalla {
    readonly pantallas = ['tactica'] as const;
    /** con el reloj: lo de ahora y lo libre cambian solos */
    readonly conReloj = ['tactica'] as const;
    private lista?: cli.JsonEspera[];
    private leida = 0;
    /** los números de los cambios con que se leyó lo que espera (web/cambios.ts) */
    private numeros?: cli.Respuesta<cli.JsonEsperas>['numeros'];
    private leyendo?: Promise<void>;
    /** lo que contesta un clic: cada espera por su dirección, y todas las de Decidir (`via:decidir`) una tras otra */
    private grupos = new Map<string, cli.JsonEspera[]>();
    /** un ensayo (`window.telar.ensayoTactica`): un día de mentira en vez del de verdad, y «Contestar» sin contestar nada */
    private muestra?: DatosTactica;
    /** lo que se desplegó (mientras dura la página), aquí y en la pestaña «decisiones» */
    private abiertas = new Set<string>();
    /** a quién se le avisa cuando cambia lo que espera y no se ve Táctica: la pestaña «decisiones» (decisiones.ts) */
    alCambiar?: () => void;
    /** lo contestado que espera al agente, como llegó con lo que espera */
    private contestadas: cli.JsonContestada[] = [];
    /** los mensajes retenidos de la última lectura (`leerCortadas`) */
    private retenidos: cli.JsonMensajeBus[] = [];
    /** cada «revisar ya» de aquí, por tarea (en un ensayo, aparte: sus números pueden ser los de tareas de verdad) */
    private encargos = new Map<string, Encargo>();
    private encargosEnsayo = new Map<string, Encargo>();
    /** los periódicos, para la próxima pasada (o por qué no se pudieron leer), y cuándo se leyeron */
    private periodicos?: cli.JsonPeriodicos | { error: string };
    private pasadaLeida = 0;
    private leyendoPasada?: Promise<void>;
    /** el agente que escribe los avances (a quién le llega «revisar ya»), de la configuración */
    private agente = '';
    /** lo de las tarjetas (por la dirección de su espera, mientras dura la página; un ensayo, aparte): los «leer más»
     *  abiertos, lo que se les sumó (la tarea entera), y la que se está contestando o no salió */
    private lecturas = new Set<string>();
    private completas = new Map<string, Record<string, unknown>>();
    private envios = new Map<string, Envio>();
    /** en un ensayo, lo dejado para después (o vuelto: "") desde sus tarjetas: la dirección y hasta cuándo */
    private despuesEnsayo = new Map<string, string>();
    /** Ahora desplegada (se recuerda: DESPLEGADA), y lo leído de cada bloque para ella (contexto-ahora.ts), por el id de
     *  su evento; el que se está leyendo */
    private desplegada = leerDesplegada();
    private contextos = new Map<string, ContextoAhora>();
    /** los leídos cuyo proyecto cambió después: se ven mientras se leen de nuevo */
    private contextosViejos = new Set<string>();
    private leyendoContexto = '';

    readonly acciones: Record<string, Accion> = {
        tactica: () => this.abrir(),
        // «← volver al dashboard» (equipo), ⎋ en el buscador de proyectos, ⎋ en una sección sin página: a Táctica (era
        // «ahora», que se fue el 3-dic-2026)
        dia: () => this.abrir(),
        // Ahora: desplegarla o plegarla (su cabecera, su ficha; «abrir» o «cerrar», y sin valor, al revés), y se recuerda.
        // Desde otra pantalla (la fila del bloque en Hacer, `pestana:ahora`), abre Táctica con ella desplegada
        'tactica-ahora': v => this.desplegar(v === 'abrir' ? true : v === 'cerrar' ? false : !this.desplegada),
        // preparar una reunión o procesar su minuta: desde Ahora, Hacer y el calendario (reuniones.ts)
        reunion: v => {
            const r = reunionDe(v);
            if (r) return import('./reuniones').then(m => m.prepararReunion(r.titulo, r.hora, r.enlace, r.evento, r.asistentes));
        },
        'tactica-contestar': v => v && this.contestar(v),
        // recorrer Decidir en «Contestar» (su cabecera, o su tecla)
        'tactica-via': v => v && this.contestar(`via:${v}`),
        // una fila de una tarjeta: la contesta con esa opción, de un clic (web/contestar.ts, `contestarDeUnClic`: lo que
        // destruye o sale al mundo pregunta antes)
        'tactica-responder': v => { const [id, opcion] = lista(v); return this.responder(id, opcion); },
        // la que no se contesta de un clic (una de varias): «Contestar» con ella elegida; y la de otra respuesta, con su campo
        'tactica-opcion': v => { const [id, opcion] = lista(v); return this.contestar(id, { opcion }); },
        'tactica-otra': v => v && this.contestar(v, { otra: true, texto: campo.escrito(v, !this.muestra) }),
        // lo escrito en el campo de una tarjeta: por el camino del texto libre de «Contestar»
        'tactica-escrito': v => v && this.mandarEscrito(v),
        // «leer más» de una tarjeta: se abre (y de una tarea, se lee entera) o se pliega
        'tactica-leer': v => v && this.alternarLeer(v),
        // conversarla con quien preguntó: la instrucción, con la decisión como contexto (en un ensayo, lo dice)
        'tactica-conversar': v => v && this.conversar(v),
        'tactica-ver': v => (this.muestra ? ui.estado(`ensayo: no se hizo nada (abriría ${v} donde vive)`, 6000)
            : v && /^https?:\/\//.test(v) ? ui.abrirExterno(v) : v && ui.abrirDireccion(v)),
        // lo que en un ensayo no se hace (deEnsayo): solo se dice
        'tactica-ensayo': v => {
            const [que, valor] = lista(v);
            const id = /"([A-Za-z]+\d+)"/.exec(valor)?.[1] ?? (valor.length < 60 ? valor : '');
            ui.estado(`ensayo: no se hizo nada (${HARIA[que] ?? que}${id ? ` · ${id}` : ''})`, 6000);
        },
        // decir que una ya no aplica (o que se resolvió conversando): se retira sin elegir nada
        'tactica-no-aplica': v => v && this.noAplica(v),
        // «ver todo», al modo todo (todo.ts); «+N más» de Hacer, la lista de tareas; el de Decidir, su pestaña
        'tactica-todo': v => (v === DECIDIR.clave ? this.t.accion('decisiones', this.muestra ? 'ensayo' : '') : v ? this.t.accion('revisar') : modos.cambiar('todo')),
        // desplegar o plegar un bloque
        'tactica-cuenta': v => { if (this.abiertas.has(v)) this.abiertas.delete(v); else this.abiertas.add(v); this.repintar(); },
        'tactica-releer': () => this.releer(),
        // la fecha de una fila de tarea (en Decidir y en Hacer): la de la lista de tareas (tareas.ts), y después se relee
        // también lo que espera. En un ensayo, las tareas son de mentira: se elige la fecha y se dice qué haría
        'tactica-fecha': v => this.otraFecha(v), 'tactica-posponer': v => this.otraFecha(v, true),
        // encargarle ya al agente una contestada, sin esperar la pasada (en un ensayo, dice qué haría)
        'tactica-revisar': v => this.revisar(v),
        // lo que se dejó para después («ahora no»): que vuelva ya
        'tactica-volver': v => this.volver(v),
    };

    constructor(private readonly t: Tablero, private readonly pestanas: () => PestanaDeTactica[]) {
        alCambiarCopia(() => { if (this.t.pantalla === 'tactica') this.pintar(); });
        proyectosLista.usar({ seVe: () => this.t.pantalla === 'tactica' && !this.muestra && !!this.t.panel?.visible, alCambiar: n => this.cambiaronProyectos(n) });
        mundo.alCambiar(() => this.avisarCortadas());
    }

    /** Cambió la lista común de proyectos: el nombre de las cuentas, el proyecto en lo abierto con «leer más», y lo de Ahora
     *  (su Estado sale del documento del proyecto). */
    private cambiaronProyectos(n: proyectosLista.Novedad): void {
        if (this.muestra) return;
        const de = new Map((proyectosLista.lista() ?? []).map(p => [p.ruta, p]));
        for (const [dir, c] of this.completas) {
            const p = de.get((c.proyecto_ficha as cli.JsonProyecto | undefined)?.ruta ?? '');
            if (p && n.rutas.has(p.ruta)) this.completas.set(dir, { ...c, proyecto_ficha: p });
        }
        for (const [id, c] of this.contextos) if (c.proyecto && n.rutas.has(c.proyecto.ruta)) this.contextosViejos.add(id);
        if (n.rutas.size) this.repintar();
    }

    async abrir(): Promise<void> {
        this.deVerdad();
        this.t.montar();
        this.t.ir('tactica');
        this.recordado();
        this.pintar();
        const d = await this.t.diaLeido();
        // el plan de hoy, lo que espera y los proyectos, que nombran las cuentas (si ya hay, no se esperan: al llegar se repinta)
        const proyectos = proyectosLista.asegurar();
        const [plan] = await Promise.all([
            this.t.planes.plan?.dia === d.fecha ? Promise.resolve(undefined) : cli.resultado('plan', ''),
            proyectosLista.lista() ? undefined : proyectos,
            this.leer(),
            this.agente ? Promise.resolve() : import('../../web/contestar').then(m => m.HACER.agenteGeneral?.()).then(a => { this.agente = a ?? ''; }, () => undefined),
        ]);
        if (plan?.datos?.ok) this.t.planes.plan = plan.datos;
        if (this.t.pantalla === 'tactica') this.pintar();
    }

    /** Dejar el ensayo, si lo había: lo de verdad. */
    deVerdad(): void {
        if (this.muestra) this.olvidarTarjetas();
        this.muestra = undefined;
    }

    /** Recargada (un despliegue): los proyectos y lo que espera de antes, mientras llega lo de ahora (y se pide igual). */
    recordado(): void {
        proyectosLista.recordar();
        if (this.lista) return;
        const esperas = cli.recordado<cli.JsonEsperas>('esperas')?.valor;
        if (esperas) { this.lista = esperas.esperas; this.contestadas = esperas.contestadas ?? []; }
    }

    /** El ensayo en curso, si lo hay (la pestaña «decisiones» lo muestra igual). */
    get ensayando(): DatosTactica | undefined { return this.muestra; }

    /** Un ensayo: Táctica con un día de mentira (componentes/muestras-tactica.ts), sin leer nada; ↻ o la pestaña vuelven
     *  a lo de verdad. */
    ensayo(m: DatosTactica): void {
        this.t.montar();
        this.t.ir('tactica');
        this.muestra = m;
        this.encargosEnsayo = new Map();
        this.olvidarTarjetas();
        this.pintar();
    }

    /** Lo de las tarjetas, de cero: al pasar de lo de verdad a un ensayo y de vuelta (las direcciones pueden ser las mismas). */
    private olvidarTarjetas(): void { this.lecturas.clear(); this.completas.clear(); this.envios.clear(); this.despuesEnsayo.clear(); campo.olvidar(); }

    private repintar(): void { if (this.t.pantalla === 'tactica') this.pintar(); else this.alCambiar?.(); for (const f of this.oyentes) f(); }
    /** quienes más muestran lo que espera fuera de Táctica (la hoja «decisiones» de la barra de la derecha, web/lado.ts) */
    private readonly oyentes = new Set<() => void>();
    /** Avisar cada vez que lo que espera cambia (se releyó, se contestó una): con qué dejar de escuchar. */
    escuchar(f: () => void): () => void { this.oyentes.add(f); return () => { this.oyentes.delete(f); }; }
    /** Correr una acción de una línea de decisión (`tactica-contestar`, `tactica-no-aplica`, `tactica-ver`…) desde otra parte
     *  de la página que dibuja las mismas líneas: lo mismo que un clic en ellas aquí. */
    accionDeLinea(accion: string, valor: string): void { void this.acciones[accion]?.(valor, { tipo: 'accion', accion, valor }); }

    /** Lo que espera del mundo puesto (en un ensayo, lo de mentira, con lo que se dejó para después o volvió desde aquí);
     *  nada hasta leerlo. */
    private lasQueEsperan(): cli.JsonEspera[] | undefined {
        if (this.muestra) return this.muestra.esperas.map(e => (this.despuesEnsayo.has(e.direccion) ? { ...e, despues: this.despuesEnsayo.get(e.direccion) } : e));
        return this.lista ? this.visibles() : undefined;
    }

    /** Lo de sus filas y tarjetas mientras dura la página. */
    private tarjetas(): EstadoTarjetas {
        const deVerdad = !this.muestra;
        return { leer: this.lecturas, completas: this.completas, envios: this.envios, escrito: dir => campo.escrito(dir, deVerdad), guardar: deVerdad };
    }

    /** Releer lo que espera si ya tiene un rato (con el reloj se repinta cada minuto: de paso). */
    private releerSiViejo(): void {
        if (!this.muestra && !this.leyendo && this.leida && Date.now() - this.leida > RELEER_ESPERAS) void this.leer().then(() => this.repintar());
    }

    /** Las decisiones para su pestaña (decisiones.ts): las mismas de Decidir, con lo dejado para después y lo que está
     *  desplegado. No espera al día: sin él, sin otra fecha en la fila de una tarea. Undefined hasta leer lo que espera. */
    lasDecisiones(): { reparto: Reparto; abiertas: readonly string[]; ahora: number } | undefined {
        this.releerSiViejo();
        const m = this.muestra, d = m?.dia ?? this.t.dia(), esperas = this.lasQueEsperan();
        if (!esperas) return undefined;
        const ahora = m?.ahora ?? Date.now();
        const vacio = { pendientes: [] as Dia['pendientes'] } as Dia;
        const reparto = repartir({ dia: d ?? vacio, plan: m ? m.plan : d && this.t.planes.planDe(d.fecha), esperas, ahora,
            proyectos: m ? m.proyectos : proyectosLista.lista(), tarjetas: this.tarjetas() });
        this.grupos = reparto.grupos;
        return { reparto: m ? { ...reparto, decidir: reparto.decidir.map(accionesDeEnsayo) } : reparto, abiertas: [...this.abiertas], ahora };
    }

    /** ↻: el día (lo local) y lo que espera. */
    private async releer(): Promise<void> {
        if (this.muestra) { void this.abrir(); return; }
        // lo de Ahora desplegada también: la preparación o la minuta pueden ser nuevas
        this.contextos.clear();
        await Promise.all([this.t.actualizar(), this.leer()]);
        if (this.t.pantalla === 'tactica') this.pintar();
    }

    /** Todo lo que espera en el mundo puesto (lo que cuenta Todo); nada hasta leerlo. */
    todas(): cli.JsonEspera[] | undefined { return this.lista && this.visibles(); }

    /** Leer lo que espera ahora y cada minuto y medio mientras la página se vea, se vea o no Táctica: lo que dice la
     *  franja (una cadena cortada, una fuente que no se leyó) no espera a que se abra. */
    vigilar(): void {
        void this.leer();
        seguirEsperas(() => this.numeros, () => this.leer().then(() => this.repintar()));
        setInterval(() => { if (!document.hidden && Date.now() - this.leida >= RELEER_ESPERAS - 1000) void this.leer().then(() => this.repintar()); }, RELEER_ESPERAS);
    }

    /** Lo que espera (una lectura a la vez), y lo que la franja dice de ello. */
    leer(): Promise<void> {
        this.leyendo ??= (async () => {
            const r = await cli.esperas();
            if (r.datos) {
                cli.recordar('esperas', r.datos);
                this.lista = r.datos.esperas;
                this.contestadas = r.datos.contestadas ?? [];
                this.numeros = r.numeros ?? {};
            }
            this.avisar(r);
            await this.leerCortadas();
            this.leida = Date.now();
        })().finally(() => { this.leyendo = undefined; });
        return this.leyendo;
    }

    /** Las cadenas entre hilos que un freno cortó, a la franja (web/detenidos.ts), con «reanudarla». No esperan a la
     *  persona, así que no vienen con lo que espera. Las de un hilo de otro mundo que el puesto no se nombran. */
    private async leerCortadas(): Promise<void> {
        if (!modelo.hayBus) return;
        const r = await cli.mensajesRetenidos();
        if (!r.datos) return;   // no se pudo leer: lo que se sabía sigue
        this.retenidos = r.datos.mensajes ?? [];
        this.avisarCortadas();
    }

    /** Lo último leído de ellas, con el mundo puesto (al cambiarlo, sin volver a leer). */
    private avisarCortadas(): void {
        const otras = fotos.hilos();
        const ve = (nombre?: string) => !nombre || mundo.seVeNombre(nombre, otras);
        avisos.soloEstos('cadena:', avisosCortadas(this.retenidos.filter(m => ve(m.de) && ve(m.para) && ve(m.cadena?.empezo)),
            ids => void this.reanudar(ids)));
    }

    /** Reanudar una cadena cortada: soltar lo que quedó retenido, en su orden. Si uno no sale, se dice y no se sigue. */
    private async reanudar(ids: string[]): Promise<void> {
        let falla = '';
        for (const id of ids) {
            const r = await cli.contestar(`mensaje:${id}`, { opcion: 'soltar' });
            if (!r.datos) { falla = r.error ?? 'sin respuesta'; break; }
        }
        if (falla) void ui.falla(`telar: no se reanudó: ${falla}`); else ui.estado('reanudada: salió lo que estaba retenido', 6000);
        await this.leerCortadas();
    }

    /** Lo del mundo puesto (y lo sin clasificar): web/mundo.ts. */
    private visibles(): cli.JsonEspera[] { return (this.lista ?? []).filter(e => mundo.seVe(e.mundo)); }

    /** Lo que la franja de avisos (web/avisos.ts) dice de lo que espera: lo que no se pudo leer (toda la bandeja, si telar
     *  contestó con un error; sin respuesta, lo dice el aviso de la conexión; o una de sus fuentes). Lo que vuelve a
     *  leerse, se va. */
    private avisar(r: cli.Respuesta<cli.JsonEsperas>): void {
        if (!r.datos && !r.estado) return;   // sin conexión: lo que se sabía sigue
        const ir = { texto: 'táctica', hacer: () => void this.t.accion('tactica') };
        const hacer = 'Se vuelve a leer sola cada minuto y medio; ↻ en Táctica, ahora.';
        const fallas: avisos.Aviso[] = r.datos
            ? Object.entries(r.datos.fallas ?? {}).map(([tipo, motivo]) => ({ clave: `fuente:esperas:${tipo}`, nivel: 'falla', icono: I.alerta,
                conConexion: true, texto: `lo que te espera, sin ${tipo}`, detalle: `No se pudo leer lo que espera de ${tipo}: ${motivo}. Lo demás sí.`, hacer, ir }))
            : [{ clave: 'fuente:esperas', nivel: 'falla', icono: I.alerta, conConexion: true, texto: 'no se pudo leer lo que te espera',
                detalle: `${(r.error ?? '').replace(/[.]?$/, '.')}${this.lista ? ' Táctica muestra lo de la última vez.' : ''}`, hacer, ir }];
        avisos.soloEstos('fuente:esperas', fallas);
    }

    pintar(): void {
        if (!this.t.panel) return;
        this.t.teclas.clear();
        const m = this.muestra;
        const d = m?.dia ?? this.t.dia();
        this.releerSiViejo();
        // la próxima pasada, si hay contestadas que la esperan y lo sabido ya pasó o tiene un rato
        if (!m && this.contestadas.length && !this.leyendoPasada && pasadaVieja(this.periodicos, this.pasadaLeida)) void this.leerPasada();
        const esperas = this.lasQueEsperan();
        if (!d || !esperas) {
            this.t.pintar(['<div class="vacio">leyendo lo de hoy y lo que te espera…</div>'],
                { nombre: 'táctica', color: 'amarillo', sinReleer: true });
            return;
        }
        const { tactica: t, grupos, referencia } = armar({ dia: d, plan: m ? m.plan : this.t.planes.planDe(d.fecha), esperas, ahora: m?.ahora ?? Date.now(),
            pestanas: m?.pestanas ?? this.pestanas(), proyectos: m ? m.proyectos : proyectosLista.lista(), abiertas: [...this.abiertas],
            contestadas: m ? m.contestadas : this.contestadas.filter(c => mundo.seVe(c.mundo)), encargos: m ? this.encargosEnsayo : this.encargos,
            periodicos: m ? m.periodicos : this.periodicos, agente: m ? m.agente : this.agente,
            tarjetas: this.tarjetas(),
            desplegada: this.desplegada, contextos: m ? m.contextos : this.contextos });
        this.grupos = grupos;
        // desplegada, lo del bloque se lee la primera vez que se lo mira (en un ensayo, viene con él)
        if (!m && this.desplegada && referencia && (!this.contextos.has(referencia.id) || this.contextosViejos.has(referencia.id)) && this.leyendoContexto !== referencia.id) void this.leerContexto(referencia);
        // la tecla de Decidir las recorre en «Contestar»
        this.t.teclas.set(DECIDIR.tecla, () => this.contestar(`via:${DECIDIR.clave}`));
        // lo que no se pudo leer (lo que espera entero, o una de sus fuentes) lo dice la franja de avisos, arriba de la barra
        // (`avisar`)
        const h: string[] = [];
        // en un ensayo, lo que no atiende Táctica (hecha, la instrucción, el ⋯…) no sale a la API: solo se dice
        // en un ensayo, lo dice la primera línea de la pantalla (y ↻ vuelve a lo de verdad): la barra no lleva estados
        if (m) h.push('<div class="fila atencion tac-ensayo">ensayo: un día de mentira, nada se contesta · ↻ vuelve a lo de verdad</div>');
        // si las tareas que se ven son de una copia vieja, arriba de todo (copia-vieja.ts); en un ensayo, no
        const copias = m ? '' : avisoCopiaVieja();
        if (copias) h.push(`<div class="tac-copias">${copias}</div>`);
        h.push(tactica(m ? deEnsayo(t) : t));
        const b = barraTactica(t);
        this.t.pintar(h, { nombre: b.nombre, color: b.color, ayuda: b.ayuda, acciones: b.acciones, sinReleer: true });
    }

    /** Desplegar o plegar Ahora, y recordarlo. Desde otra pantalla, abre Táctica así. El foco vuelve a la cabecera si
     *  estaba en ella o en la ficha (se desplegó con ⏎). */
    private async desplegar(si: boolean): Promise<void> {
        this.desplegada = si;
        try { localStorage.setItem(DESPLEGADA, si ? '1' : '0'); } catch { /* sin almacén: dura lo que la página */ }
        if (this.t.pantalla !== 'tactica') { await this.abrir(); return; }
        const activo = typeof document === 'undefined' ? null : document.activeElement;
        const conFoco = !!activo?.closest?.('.tac-ahora-cab, .tac-ficha');
        this.pintar();
        if (conFoco) document.querySelector<HTMLElement>('.tac-ahora-cab')?.focus();
    }

    /** Leer lo de un bloque para Ahora desplegada (contexto-ahora.ts), una vez por bloque. */
    private async leerContexto(e: EventoCal): Promise<void> {
        this.leyendoContexto = e.id;
        this.contextosViejos.delete(e.id);
        const { cargarContexto } = await import('./contexto-ahora');
        const ctx = await cargarContexto(e, this.t);
        this.contextos.set(e.id, ctx);
        if (this.leyendoContexto === e.id) this.leyendoContexto = '';
        this.repintar();
    }

    /** Otra fecha para una tarea (tareas.ts): cuándo vence, desde la tarjeta que espera respuesta (`reagendar`), o desde qué día se
     *  muestra, desde su fila (`posponer`). Se relee lo de hoy y lo que espera (su fecha, y por qué está donde está). No contesta
     *  lo que espera: sigue en Decidir. */
    private async otraFecha(valor: string, despues = false): Promise<void> {
        if (!valor) return;
        // tareas.ts cuando se usa: trae lo de la página (el guardado, la lista), que las pruebas en Node no tienen
        const { elegirFecha, posponer, reagendar } = await import('./tareas');
        if (this.muestra) {
            const [, id] = lista(valor);
            const f = await elegirFecha(id, despues ? { que: 'Posponer', para: 'desde qué día se muestra' } : {});
            if (f) ui.estado(`(ensayo) ${despues ? 'pospondría' : 'movería'} ${id} al ${f}: no se hizo nada`, 6000);
            return;
        }
        if (await (despues ? posponer : reagendar)(valor)) await this.releer();
    }

    /** Los periódicos, para la próxima pasada (una lectura a la vez): de esta máquina o de donde viven, por el bus. Si no
     *  se pueden leer, queda el porqué (la cabecera lo dice). */
    private leerPasada(): Promise<void> {
        this.leyendoPasada ??= (async () => {
            const r = await cli.periodicos();
            this.periodicos = r.datos ?? { error: r.error ?? 'no contestó' };
            this.pasadaLeida = Date.now();
        })().finally(() => { this.leyendoPasada = undefined; this.repintar(); });
        return this.leyendoPasada;
    }

    /** «revisar ya»: encargarle una contestada al agente que escribe los avances, ahora, por el camino de «hazte cargo ya»
     *  (web/contestar.ts, `alAgenteDe`: queda en la tarea como un prompt, REVISAR_YA, y le llega un aviso con su
     *  dirección). Encargada (lo dice la tarea, o recién), no se encarga de nuevo; si no salió, lo dice y se puede volver
     *  a apretar (sin repetir lo que ya salió). En un ensayo, no manda nada: dice qué haría. */
    private async revisar(direccion: string): Promise<void> {
        const m = this.muestra;
        const encargos = m ? this.encargosEnsayo : this.encargos;
        const c = (m ? m.contestadas ?? [] : this.contestadas).find(x => x.direccion === direccion);
        const [vista] = contestadasDe(c ? [c] : [], Date.now(), encargos);
        if (!c || !vista || vista.encargando) return;
        const quien = (m ? m.agente : this.agente) || 'el agente que escribe los avances';
        if (vista.encargada) { ui.estado(`ya se la encargaste a ${quien} (${vista.encargada}): no se encarga dos veces seguidas`, 6000); return; }
        const antes = encargos.get(direccion);
        const hecho = antes?.para === c.cuando ? antes.hecho : { lineas: 0, mensaje: false };
        encargos.set(direccion, { estado: 'enviando', para: c.cuando, hecho });
        this.repintar();
        if (m) {
            await new Promise(r => setTimeout(r, 700));
            encargos.set(direccion, { estado: 'hecho', para: c.cuando, hora: hm(Date.now()), hecho });
            ui.estado(`(ensayo) dejaría en ${direccion} «${REVISAR_YA}» y le avisaría a ${quien}: no se hizo nada`, 8000);
            this.repintar();
            return;
        }
        const { alAgenteDe } = await import('../../web/contestar');
        const r = await alAgenteDe(direccion, [REVISAR_YA], hecho).catch((e: unknown) => ({ ok: false as const, error: String(e) }));
        if (!r.ok) {
            encargos.set(direccion, { estado: 'fallo', para: c.cuando, error: r.error, hecho });
            ui.estado(`«revisar ya» no salió (${direccion}): ${r.error}`, 10000);
            this.repintar();
            return;
        }
        encargos.set(direccion, { estado: 'hecho', para: c.cuando, hora: hm(Date.now()), hecho });
        ui.estado(`${direccion} encargada: ${r.dice}`, 6000);
        this.repintar();
        // lo que dice la tarea ahora (su prompt): de ahí sale la hora desde aquí en adelante
        await this.leer();
        this.repintar();
    }

    /** La espera de una dirección, de lo que se ve (en un ensayo, la de mentira). */
    /** Conversar una decisión con quien preguntó (web/contestar.ts, `Hacer.conversar`): la instrucción, con ella como
     *  contexto. En un ensayo, dice qué haría. */
    private async conversar(direccion: string): Promise<void> {
        const e = this.esperaDe(direccion);
        if (!e) return;
        const { HACER, hacerDeEnsayo } = await import('../../web/contestar');
        (this.muestra ? hacerDeEnsayo() : HACER).conversar(e, contestable(e));
    }

    private esperaDe(direccion: string): cli.JsonEspera | undefined {
        return this.grupos.get(direccion)?.[0] ?? (this.muestra?.esperas ?? this.lista ?? []).find(e => e.direccion === direccion);
    }

    /** Una fila de una tarjeta: contestarla con esa opción, de un clic, por el camino de «Contestar» (web/contestar.ts,
     *  `contestarDeUnClic`: antes pregunta lo que destruye o sale al mundo; lo que no se contesta de un clic, o lo que cambió
     *  mientras se miraba, abre la ventana). Mientras se manda, su fila gira y las demás esperan; si no sale, la tarjeta lo
     *  dice. Contestada, sale al tiro y se relee (en un ensayo, no se contesta nada: solo lo dice). */
    private async responder(direccion: string, opcion: string): Promise<void> {
        const { contestarDeUnClic } = await import('../../web/contestar');
        await this.mandar(direccion, opcion, (e, hacer, enviando) => contestarDeUnClic(e, opcion, hacer, Date.now(), enviando));
    }

    /** Lo escrito en el campo de una tarjeta (web/tarjeta-campo.ts): por el camino del texto libre de «Contestar»
     *  (web/contestar.ts, `contestarConTexto`), como una fila de un clic: gira mientras va, lo dice si no sale (y lo escrito
     *  queda), y contestada sale al tiro y se olvida lo escrito. Sin nada escrito, el foco al campo. */
    private async mandarEscrito(direccion: string): Promise<void> {
        const texto = campo.escrito(direccion, !this.muestra)?.trim();
        if (!texto) { document.querySelector<HTMLTextAreaElement>(`.tarjeta-campo[data-campo="${CSS.escape(direccion)}"]`)?.focus(); return; }
        const { contestarConTexto } = await import('../../web/contestar');
        const deVerdad = !this.muestra;
        await this.mandar(direccion, CAMPO, (e, hacer, enviando) => contestarConTexto(e, texto, hacer, Date.now(), enviando),
            () => campo.escribir(direccion, undefined, deVerdad));
    }

    /** Contestar desde una fila de una tarjeta (`hacerlo`, con lo que hace: lo de verdad o el ensayo), con su fila
     *  marcada mientras se manda (`fila`). `alSalir`: lo que se olvida si salió (en un ensayo también: dice qué haría). */
    private async mandar(direccion: string, fila: string,
        hacerlo: (e: cli.JsonEspera, hacer: Hacer | undefined, enviando: () => void) => Promise<DeUnClic>, alSalir?: () => void): Promise<void> {
        const e = this.esperaDe(direccion);
        if (!e || this.envios.get(direccion)?.estado === 'enviando') return;
        const { hacerDeEnsayo } = await import('../../web/contestar');
        const ensayo = this.muestra ? hacerDeEnsayo() : undefined;
        this.envios.delete(direccion);
        const r = await hacerlo(e, ensayo, () => { this.envios.set(direccion, { estado: 'enviando', fila }); this.repintar(); })
            .catch((err: unknown) => ({ ok: false as const, error: String(err) }));
        this.envios.delete(direccion);
        if (!r) { this.repintar(); return; }
        if (!r.ok && !('fuera' in r && r.fuera)) {
            this.envios.set(direccion, { estado: 'falla', texto: r.error });
            this.repintar();
            return;
        }
        ui.estado(r.ok ? r.dice : r.error, 6000);
        alSalir?.();
        // «ahora no»: no se contestó; pasa a «para después» al tiro (la relectura trae hasta cuándo, como lo guardó telar)
        const despues = r.ok && fila === AHORA_NO;
        if (ensayo) { if (despues) this.despuesEnsayo.set(direccion, hastaManana()); this.repintar(); return; }
        // sale de Decidir al tiro; si queda esperando al agente, la relectura la trae a las contestadas
        this.lista = despues ? this.lista?.map(x => (x.direccion === direccion ? { ...x, despues: hastaManana() } : x))
            : this.lista?.filter(x => x.direccion !== direccion);
        this.lecturas.delete(direccion);
        this.completas.delete(direccion);
        this.repintar();
        await Promise.all([this.leer(), this.t.actualizar()]);
        this.repintar();
    }

    /** «volver a táctica»: lo que se dejó para después vuelve ya (POST /esperas/despues, quitar), en la máquina
     *  donde vive. En un ensayo, solo aquí. */
    private async volver(direccion: string): Promise<void> {
        if (!direccion) return;
        if (this.muestra) {
            this.despuesEnsayo.set(direccion, '');
            ui.estado(`(ensayo) volvería ${direccion} a táctica: no se hizo nada`, 6000);
            this.repintar();
            return;
        }
        const e = this.lista?.find(x => x.direccion === direccion);
        const r = await cli.paraDespues(direccion, '', e?.maquina ?? '', true);
        if (!r.datos?.ok) { ui.estado(`${direccion} no volvió: ${r.error ?? 'no se pudo'}`, 10000); return; }
        this.lista = this.lista?.map(x => (x.direccion === direccion ? { ...x, despues: '' } : x));
        ui.estado(`${direccion} volvió a táctica`, 5000);
        this.repintar();
        await this.leer();
        this.repintar();
    }

    /** «leer más» de una tarjeta: plegarlo, o abrirlo y, de una tarea, leerla entera (su contexto, su historia, su proyecto:
     *  lo de la ficha de «Contestar», `completar`) una vez; mientras llega, la ficha dice que la está leyendo. */
    private async alternarLeer(direccion: string): Promise<void> {
        if (this.lecturas.delete(direccion)) { this.repintar(); return; }
        this.lecturas.add(direccion);
        this.repintar();
        const e = this.esperaDe(direccion);
        if (!e || e.tipo !== 'tarea' || this.completas.has(direccion)) return;
        const { HACER, hacerDeEnsayo } = await import('../../web/contestar');
        const hacer = this.muestra ? hacerDeEnsayo() : HACER;
        const deAhora = this.muestra;
        this.completas.set(direccion, {});
        const sumar = (mas: Record<string, unknown> | undefined) => {
            if (!mas || this.muestra !== deAhora) return;
            this.completas.set(direccion, { ...this.completas.get(direccion), ...mas });
            this.repintar();
        };
        await hacer.completar?.(e, sumar).then(sumar, (err: unknown) => sumar({ tarea_falla: String(err) }));
    }

    /** Las que hay que decidir ahora, en el orden de Decidir y de la pestaña «decisiones», se vea la pantalla que se vea. */
    private porDecidir(): cli.JsonEspera[] {
        const m = this.muestra, d = m?.dia ?? this.t.dia(), ahora = m?.ahora ?? Date.now();
        const refs = delPlan(m ? m.plan : d && this.t.planes.planDe(d.fecha));
        return ordenarDecisiones((this.lasQueEsperan() ?? []).filter(e => esDecision(e) && !e.despues), e => deEspera(e, refs, ahora));
    }

    /** Contestar en la ventana de «Contestar». Una decisión sigue con la siguiente al resolverla (web/contestar.ts, `recorrer`),
     *  hasta que no quede ninguna o se cierre una sin resolver; la propuesta de una tarea o un hilo detenido, sola; y desde la
     *  cabecera de Decidir (`via:`), todas. Lo contestado sale al tiro, y al final se relee. `hacer`, el de quien la abre desde
     *  otra parte (`contestarla`): sigue al cerrarse la ventana, sin esperar esa relectura. */
    private async contestar(direccion: string, inicial: Inicial = {}, hacer?: Hacer): Promise<void> {
        if (!direccion) return;
        const deVarias = direccion.startsWith('via:');
        const grupo = this.grupos.get(direccion) ?? (deVarias ? [] : this.lista?.filter(e => e.direccion === direccion) ?? []);
        if (!grupo.length) { if (!deVarias) void ui.abrirDireccion(direccion); return; }
        const { recorrer, hacerDeEnsayo } = await import('../../web/contestar');
        const ensayo = this.muestra ? hacerDeEnsayo() : undefined;
        const decision = (e: cli.JsonEspera) => esDecision(e) && e.tipo !== 'tarea';
        const sigue = deVarias ? () => true : decision(grupo[0]) ? decision : () => false;
        await recorrer(grupo[0], {
            esperan: () => this.porDecidir().filter(sigue),
            dicho: dice => ui.estado(dice, 6000),
            resuelta: (e, dice) => {
                if (dice) ui.estado(dice, 6000);
                // lo escrito en su tarjeta ya se mandó: no vuelve al campo
                campo.escribir(e.direccion, undefined);
                if (ensayo) return;
                // sale de Decidir al tiro; si queda esperando al agente, la relectura del final la trae a las contestadas
                this.lista = this.lista?.filter(x => x.direccion !== e.direccion);
                this.repintar();
            },
        }, ensayo ?? hacer, inicial);
        if (ensayo) return;
        // lo que espera, y el día (si en la ventana se movió una fecha, Hacer y las listas la muestran)
        const releido = Promise.all([this.leer(), this.t.actualizar()]).then(() => this.repintar());
        if (!hacer) await releido;
    }

    /** Contestar una decisión desde otra parte de la página (la ventana de «lo hecho», web/pulso.ts), con la misma cola. Termina
     *  al cerrarse la ventana; false si no está entre las que esperan, aun releyéndolas. `salir`: ir a otra parte desde ella (su
     *  tarea, conversarla) cierra primero lo que la abrió. */
    async contestarla(direccion: string, salir: (despues: () => void) => void): Promise<boolean> {
        const esta = () => !!this.lista?.some(e => e.direccion === direccion);
        if (!esta()) await this.leer();
        if (!esta()) return false;
        const { HACER } = await import('../../web/contestar');
        await this.contestar(direccion, {}, { ...HACER, ir: d => salir(() => HACER.ir(d)), conversar: (e, c) => salir(() => HACER.conversar(e, c)) });
        return true;
    }

    /** «Ya no aplica» desde la línea de una decisión: se elige por qué y se retira (web/contestar.ts, `yaNoAplica`). Sale al
     *  tiro, como una contestada. */
    private async noAplica(direccion: string): Promise<void> {
        const { yaNoAplica } = await import('../../web/contestar');
        await this.mandar(direccion, 'no-aplica', (e, hacer, enviando) => yaNoAplica(e, hacer, Date.now(), enviando));
    }
}
