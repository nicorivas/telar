// Contestar una espera (de Táctica: una tarjeta, las de una tarea, todas) en su ventana (componentes/contestar.ts dibuja; aquí se abre, se elige y se manda).
// Una sola ventana para todas las clases, sobre `abrirVentana` (web/ventana.ts), y un solo verbo para contestar: `contestar`
// (POST /objetos/<dirección>/contestar, `cli.contestar`; docs/contratos.md, «telar contestar»). Cada clase dice qué manda:
//
// - el `avance` de una tarea: lo escrito o la opción elegida (`texto`) o, si propone cerrarla, `cerrar`; sobre la versión
//   que se leyó. «Ahora no» (de aprobar) no contesta: la deja para después con la versión que se leyó (POST
//   /esperas/despues, `ahoraNo`);
// - la pregunta en vivo de un hilo: una respuesta por pregunta (`respuestas`), que le llega a su diálogo;
// - una decisión (`decide`), con lo que la persona dice de cómo se la plantearon si lo dice (`Hacer.feedback`), y toda decisión en la forma común (`comun`: lo que un módulo pidió hacer por su
//   página, la ventana de un módulo que pide decidir): una de sus opciones (`opcion`) o lo escrito, sobre su versión.
//
// Una decisión también se puede retirar sin elegir nada («ya no aplica», «la resolví en la conversación»): en la ventana, o
// desde su línea (`yaNoAplica`). Es la acción `retirar` de su dirección, no una respuesta: `Hacer.retirar`.
//
// De una tarea, la barra del encabezado (componentes/contestar.ts, `barraHtml`) corre las acciones de su ficha como en la
// vista tareas (vistas/dashboard/tareas.ts, `correrAccion`: la fecha con elegirFecha, la prioridad, quién la hace…), sin
// cerrar la ventana: después se relee la tarea, y la ficha, la barra y la versión sobre la que se contesta quedan las de
// ahora. Mover la fecha no contesta la propuesta (sigue ahí para responderla); esperar a alguien, hecha o descartar sí
// (el modelo la borra): entonces la ventana se cierra con lo hecho.
//
// Resuelta una decisión (contestada o retirada), se abre la siguiente de las que esperan (`recorrer`, con la cola que da quien la
// abre: vistas/dashboard/tactica.ts), hasta que no quede ninguna o se cierre una sin resolver; «siguiente» pasa sin contestar.
//
// Si lo que se contesta cambió mientras se miraba (409), la ventana relee la espera y lo dice, con lo nuevo a la vista; si
// ya no espera (la contestaron en otro lado, la retiraron), lo dice y no deja mandar. Lo escrito (en «Otra cosa…», en el motivo
// para no elegir, en cómo se la plantearon) se guarda mientras viva la pestaña (web/guardado.ts): cerrar la ventana sin mandar,
// o pasar a la siguiente, no lo pierde.
//
// Lo que se entrega de una decisión (componentes/entregable.ts: el borrador de un correo, un texto corto) se trae al abrirla y se
// corrige ahí mismo. Guardarlo no contesta; contestar con algo corregido lo guarda primero, y manda la versión de lo que se
// tenía a la vista (`vistos`): eso es lo aprobado. Si cambió por otro lado, no se pisa: se relee y se elige con cuál seguir. Lo
// corregido sin guardar también se guarda mientras viva la pestaña, y con algo así pendiente un clic desde afuera abre la ventana.
//
// Lo que hace cada botón llega en `Hacer`: el de verdad es `HACER`; el catálogo (/componentes) y el ensayo (`window.telar
// .ensayoContestar`) le pasan uno de mentira, que no toca nada.

import * as cli from '../cli';
import * as proyectosLista from './proyectos-lista';
import {
    AHORA_NO, FEEDBACK, MARCAS_AGENTE, aQuien, comoCierre, contestable, deUnClic, eleccion, enDos, estadoInicial, hayFeedback, hayQueMandar, lineasAgente, listo, motivoRetiro, propsContestar, retira, RETIRO, firme,
    unClic, ventanaContestar, type Confirmacion, type Contestable, type EnCola, type EstadoContestar, type ParaElAgente,
} from '../componentes/contestar';
import { hito } from '../componentes/ficha-contestar';
import { cabeAbierto, choca, corregidos, entregasDe, pieDeEntrega, sinGuardar, vistos, type Entrega } from '../componentes/entregable';
import { cuandoVuelve } from '../vistas/dashboard/espera';
import { detallesDeMuestra, entregablesDeMuestra, fichaDeMuestra } from '../componentes/muestras-contestar';
import { guardar, leer } from './guardado';
import { abrirVentana } from './ventana';
import { enterEnvia } from './mensaje-campo';

/** Lo que resulta de mandar: hecho (con lo que se dice), o no (y por qué; `cambio`: cambió desde que se leyó). */
export type Resultado = { ok: true; dice: string } | { ok: false; error: string; cambio?: boolean };

/** Lo que hacen los botones de la ventana. */
export interface Hacer {
    /** mandar lo elegido */
    contestar(e: cli.JsonEspera, c: Contestable, s: EstadoContestar): Promise<Resultado>;
    /** la espera otra vez, como está ahora: null si ya no espera, undefined si no se pudo leer */
    releer(e: cli.JsonEspera): Promise<cli.JsonEspera | null | undefined>;
    /** lo que no viene en la espera y hace recordar (la tarea entera, su proyecto, las otras del proyecto): campos para
     *  sumar a los de la espera. Lo que llega antes (la tarea) lo puede ir dando `parcial`, y lo último, al terminar */
    completar?(e: cli.JsonEspera, parcial?: (mas: Record<string, unknown>) => void): Promise<Record<string, unknown> | undefined>;
    /** seguir el proyecto que se muestra (el nombre y el estado del de la tarea), con la ventana abierta; devuelve cómo dejar
     *  de seguirlo */
    seguirProyectos?(u: proyectosLista.Uso): () => void;
    /** «conversarlo»: la instrucción con la espera como contexto */
    conversar(e: cli.JsonEspera, c: Contestable): void;
    /** «ir al hilo», «abrirla» */
    ir(direccion: string): void;
    /** ofrece «para el agente» (la nota para la tarea y cómo trabajar esto) */
    paraElAgente?: boolean;
    /** dejarle al agente sus líneas en la tarea (una [respuesta] cada una) y, con «hazte cargo ya», avisarle; `hecho` dice
     *  lo que ya salió en un intento anterior (no se repite) y se va llenando */
    alAgente?(e: cli.JsonEspera, c: Contestable, lineas: string[], hecho: { lineas: number; mensaje: boolean }): Promise<Resultado>;
    /** decirle a quien planteó una decisión cómo la planteó (componentes/contestar.ts, FEEDBACK): no la contesta */
    feedback?(e: cli.JsonEspera, que: string, texto: string): Promise<Resultado>;
    /** lo que se entrega de uno de sus materiales, para verlo y corregirlo (`cambio`: ya no está como la decisión dice) */
    entregable?(e: cli.JsonEspera, material: string): Promise<{ ok: true; datos: cli.JsonEntregable } | { ok: false; error: string; cambio?: boolean }>;
    /** guardar lo corregido, sobre la versión que se leyó: no la contesta */
    editar?(e: cli.JsonEspera, material: string, campos: Record<string, string>, version: string): Promise<{ ok: true; datos: cli.JsonEditado } | { ok: false; error: string; cambio?: boolean }>;
    /** retirarla sin elegir nada, con el motivo de la persona */
    retirar?(e: cli.JsonEspera, motivo: string): Promise<Resultado>;
    /** por qué se retira, preguntado (desde la línea de una decisión): undefined si se cancela */
    motivo?(titulo: string): Promise<string | undefined>;
    /** a quién se le pide su entrada en el registro, y cuándo conviene (`[decisiones] registrar`); sin nadie, undefined */
    registrar?(): Promise<{ a: string; ayuda: string } | undefined>;
    /** el agente que escribe los avances (el de `[agentes] sin_proyecto`), para cuando no se sabe quién la propuso */
    agenteGeneral?(): Promise<string>;
    /** correr la acción `k` de la ficha de la tarea (la de su barra): undefined si se canceló */
    accionTarea?(e: cli.JsonEspera, k: number): Promise<Resultado | undefined>;
    /** de un clic, antes de lo que no se hace sin mirar (enviar lo que dejó hecho, una opción que no se deshace): ¿sí? Con el foco en «cancelar». Sin esto, no se pregunta */
    confirmar?(c: Confirmacion): Promise<boolean>;
}

/** El agente que escribe los avances, de la configuración (una vez por página). */
let general: Promise<string> | undefined;
const agenteGeneral = (): Promise<string> => (general ??= cli.config()
    .then(r => r.datos?.agente_general?.nombre || r.datos?.agente_general?.clave || '').catch(() => ''));

/** La respuesta a la pregunta en vivo, una por pregunta: la elegida, las elegidas con coma, o lo escrito (como
 *  web/pregunta.ts: con varias, lo escrito va al final). */
export function respuestasEnVivo(e: cli.JsonEspera, c: Contestable, s: EstadoContestar): Record<string, string> {
    const preguntas = (e.campos?.preguntas ?? []) as { pregunta: string }[];
    const elegido = eleccion(c, s);
    return Object.fromEntries(preguntas.map((q, i) => [q.pregunta, [...elegido[i].opciones, ...(elegido[i].texto ? [elegido[i].texto] : [])].join(', ')]));
}

const sinTildes = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** A quién va «conversarlo» de una pregunta: el que preguntó (`agente:almacen`, `hilo:Faro`), con el nombre con que
 *  lo lista la instrucción (un agente se lista por su nombre, «Almacén»; su carpeta va en minúsculas y sin tildes). */
export function quienPregunto(de: string, agentes: string[]): string {
    const [tipo, ...resto] = de.split(':');
    const id = resto.join(':').trim();
    if (!id) return '';
    if (tipo === 'agente') return agentes.find(n => sinTildes(n) === sinTildes(id)) ?? id;
    return tipo === 'hilo' ? id : '';
}

/** El número de una tarea por su dirección: `tarea:T129@servidor` → `T129`. */
const numeroDe = (direccion: string): string => direccion.replace(/^tarea:/, '').replace(/@[\w-]+$/, '');

const de = (r: cli.Respuesta<unknown>, hecho: string): Resultado =>
    r.datos !== undefined ? { ok: true, dice: hecho } : { ok: false, error: r.error ?? 'no se pudo', cambio: r.estado === 409 };

/** Lo de verdad: las acciones de telar, por la API. Contestar es un solo verbo para toda decisión (`cli.contestar`,
 *  `POST /objetos/<dirección>/contestar`): cada clase dice solo qué se manda. */
export const HACER: Hacer = {
    async contestar(e, c, s) {
        const [b] = eleccion(c, s);
        const version = String(e.campos?.version ?? '');
        if (c.clase === 'tarea') {
            // «ahora no»: no se contesta; sale de Táctica hasta mañana (o hasta que cambie)
            if (b.opciones[0] === AHORA_NO) return await ahoraNo(e);
            if (b.opciones[0] === 'cerrar') {
                const r = await cli.contestar(e.direccion, { opcion: 'cerrar', version });
                // cerrada, sale de lo pendiente en todas las vistas (la lista de tareas, Hacer) sin esperar la relectura
                if (r.datos !== undefined) (await import('../vistas/dashboard/dia')).salio(String(e.campos?.proveedor || 'tareas'), numeroDe(e.direccion));
                return de(r, 'cerrada');
            }
            // una opción (de decidir, su texto; de aprobar, enviar) o lo escrito, tal cual (de aprobar, lo que considerar)
            const texto = b.opciones[0] ?? b.texto;
            return de(await cli.contestar(e.direccion, { texto, version }), 'respondida');
        }
        if (c.clase === 'decide' || c.clase === 'comun') {
            const vio = vistos(s.entregas);
            const registrar = { ...s.registrar?.si ? { registrar: true } : {}, ...Object.keys(vio).length ? { vistos: vio } : {} };
            const r = await cli.contestar(e.direccion, b.opciones[0] ? { opcion: b.opciones[0], version, ...registrar } : { texto: b.texto, version, ...registrar });
            return de(r, r.datos?.dice || 'contestada: le llega a quien preguntó');
        }
        if (c.clase === 'en-vivo') {
            // la de otra máquina, por su dirección con la máquina (allá se le entrega a su diálogo)
            const dir = e.maquina && !e.direccion.includes('@') ? `${e.direccion}@${e.maquina}` : e.direccion;
            const r = await cli.contestar(dir, { respuestas: respuestasEnVivo(e, c, s), pregunta: String(e.campos?.pregunta ?? '') });
            if (!r.datos) return { ok: false, error: r.error ?? 'no se envió', cambio: r.estado === 409 };
            const hecho = r.datos.resultado as { por?: string; tomada?: boolean };
            if (hecho.por === 'terminal') return { ok: true, dice: 'ya la habían contestado en la terminal' };
            if (!hecho.tomada) return { ok: false, error: 'quedó en camino: el agente todavía no la toma (si sigue abierta, vuelve a responder)' };
            return { ok: true, dice: 'respondida: el agente sigue' };
        }
        return { ok: false, error: 'esto no se contesta desde aquí' };
    },
    async releer(e) {
        const r = await cli.esperas([e.tipo]);
        if (!r.datos) return undefined;
        return r.datos.esperas.find(x => x.direccion === e.direccion) ?? null;
    },
    async completar(e, parcial) {
        // de una decisión, la tarea que detiene: su ficha, aparte (`tarea_entera`: `tarea` es lo justo que vino con ella)
        const suya = e.clase === 'decide' ? (e.campos?.tarea as { direccion?: string } | undefined)?.direccion : undefined;
        if (suya) return await leerTarea(suya, parcial);
        if (e.tipo !== 'tarea') return undefined;
        // la tarea entera primero (el contexto, la historia, sus conexiones) y, a la par, su ficha del proveedor (las
        // acciones de la barra); después su proyecto y las otras del proyecto
        const id = numeroDe(e.direccion);
        const deFicha = fichaDelProveedor(id);
        const r = await cli.tareaEntera(id);
        if (!r.datos) return { tarea_falla: r.error ?? 'no contestó' };
        const t = r.datos;
        const tarea = { tarea: t, ...(t.version ? { version: e.campos?.version ?? t.version } : {}) };
        const ruta = t.proyecto || (e.enlaces.find(x => x.startsWith('proyecto:')) ?? '').slice('proyecto:'.length).replace(/@[\w-]+$/, '');
        if (!ruta) return { ...tarea, ...await deFicha };
        parcial?.(tarea);
        const [p, otras, ficha] = await Promise.all([proyectosLista.unidad(ruta), cli.tareasDeProyecto(ruta), deFicha]);
        return { ...tarea, ...ficha, ...(p ? { proyecto_ficha: p } : {}), ...(otras.datos ? { otras: otras.datos.tareas } : {}) };
    },
    seguirProyectos: proyectosLista.usar,
    conversar(e, c) {
        void (async () => {
            const [m, { modelo }] = await Promise.all([import('./instruccion'), import('../modelo')]);
            // la de un agente va de entrada al que preguntó (su `de`): por su nombre en la lista de a quién
            const agentes = modelo.secciones.filter(x => x.grupo === 'agentes').map(x => x.nombre);
            const a = c.clase === 'decide' ? quienPregunto(String(e.campos?.de ?? ''), agentes) : '';
            await m.abrir({ direccion: e.direccion, titulo: c.titulo, ...(a ? { a } : {}) });
        })();
    },
    ir(direccion) { void import('./ui').then(ui => ui.abrirDireccion(direccion)); },
    paraElAgente: true,
    async alAgente(e, c, lineas, hecho) {
        return await alAgenteDe(e.direccion, lineas, hecho, c.agente?.a);
    },
    async feedback(e, que, texto) {
        const r = await cli.accionObjeto(e.direccion, 'feedback', { que, texto });
        const nota = (r.datos?.resultado as { nota?: string } | undefined)?.nota;
        return de(r, `anotado cómo te la planteó${nota ? ` (${nota})` : ''}`);
    },
    async entregable(e, material) {
        const r = await cli.entregable(e.direccion, material);
        return Array.isArray(r.datos?.campos) ? { ok: true, datos: r.datos } : { ok: false, error: r.error ?? 'no contestó', cambio: r.estado === 404 || r.estado === 409 };
    },
    async editar(e, material, campos, version) {
        const r = await cli.editarMaterial(e.direccion, String(e.campos?.version ?? ''), material, campos, version);
        return r.datos ? { ok: true, datos: r.datos } : { ok: false, error: r.error ?? 'no se guardó', cambio: r.estado === 409 };
    },
    async retirar(e, motivo) {
        const r = await cli.accionObjeto(e.direccion, 'retirar', { motivo }, String(e.campos?.version ?? ''));
        return de(r, `retirada (${motivo}): se le avisa a quien la planteó`);
    },
    motivo: preguntarMotivo,
    async registrar() {
        const r = (await cli.config()).datos?.registrar;
        return r?.a ? { a: r.a, ayuda: r.ayuda ?? '' } : undefined;
    },
    agenteGeneral,
    async accionTarea(e, k) {
        // como en la ficha de la vista tareas: con su selector, lo que pide y su confirmación, sobre la versión de su ficha
        const ficha = e.campos?.ficha_tarea as cli.JsonPagina | undefined;
        const a = ficha?.acciones?.[k];
        if (!ficha || !a) return { ok: false, error: 'todavía no llegan las acciones de la tarea' };
        const { correrAccion } = await import('../vistas/dashboard/tareas');
        const hecho = await correrAccion(numeroDe(e.direccion), String(e.campos?.proveedor || 'tareas'), ficha, k);
        if (!hecho) return undefined;
        const nombre = a.nombre.replace(/^[★☆◉○✓]\s*/, '').replace(/…$/, '');
        return de(hecho.r, `${nombre}${hecho.texto ? `: ${hecho.texto}` : ''}`);
    },
    async confirmar(p) {
        const ui = await import('./ui');
        // lo que no se hace sin mirar (enviar lo que dejó hecho un agente, una opción que corre algo, desde
        // su tarjeta en Táctica): el foco en «cancelar» y la acción con ⌘⏎
        const hace = p.boton;
        return (await ui.aviso(p.pregunta, hace, { foco: 'cancelar', detalle: p.detalle })) === hace;
    },
};

/** Por qué se retira una decisión, en la lista de siempre: los dos motivos de RETIRO, u otro, escrito. */
async function preguntarMotivo(titulo: string): Promise<string | undefined> {
    const ui = await import('./ui');
    const QUE: Record<string, string> = { conversada: 'ya se lo contestaste a su agente en el hilo', 'no-aplica': 'cambió lo que la hacía falta', otro: 'lo escribes' };
    const o = await ui.elegir(RETIRO.map(x => ({ label: x.nombre, description: QUE[x.que], que: x.que })), { titulo: `retirar sin elegir: ${titulo}` });
    if (!o) return undefined;
    const x = RETIRO.find(y => y.que === o.que)!;
    if (!x.placeholder) return x.nombre;
    return (await ui.campo({ titulo: 'por qué ya no te espera', ayuda: titulo, placeholder: x.placeholder, validar: v => (v.trim() ? undefined : 'falta el motivo') }))?.trim();
}

/** La tarea que detiene una decisión, entera, y después su proyecto y las otras del proyecto: lo de la ficha de al lado. */
async function leerTarea(direccion: string, parcial?: (mas: Record<string, unknown>) => void): Promise<Record<string, unknown>> {
    const r = await cli.tareaEntera(numeroDe(direccion));
    if (!r.datos) return { tarea_falla: r.error ?? 'no contestó' };
    const tarea = { tarea_entera: r.datos };
    const ruta = r.datos.proyecto;
    if (!ruta) return tarea;
    parcial?.(tarea);
    const [p, otras] = await Promise.all([proyectosLista.unidad(ruta), cli.tareasDeProyecto(ruta)]);
    return { ...tarea, ...p ? { proyecto_ficha: p } : {}, ...otras.datos ? { otras: otras.datos.tareas } : {} };
}

/** «Ahora no»: dejar la espera para después, como se leyó (su versión), donde vive (POST /esperas/despues). No toca la
 *  tarea ni le llega nada al agente. */
export async function ahoraNo(e: cli.JsonEspera): Promise<Resultado> {
    const r = await cli.paraDespues(e.direccion, String(e.campos?.version ?? ''), e.maquina ?? '');
    if (!r.datos?.ok) return { ok: false, error: r.error ?? 'no se pudo' };
    return { ok: true, dice: `para después: vuelve a táctica ${cuandoVuelve(r.datos.hasta ?? '')}, o antes si el agente deja otra cosa` };
}

/** Dejarle al agente sus líneas en la tarea (una [respuesta] cada una, sin versión: la respuesta de recién ya la cambió)
 *  y, si una es un prompt («hazte cargo ya»; «revisar ya» en Táctica), avisarle con un mensaje como de la persona, con la
 *  dirección de la tarea. Le llega al agente `a` (el que la propuso) o, sin él, al que escribe los avances. `hecho` dice lo
 *  que ya salió en un intento anterior (no se repite) y se va llenando. */
export async function alAgenteDe(direccion: string, lineas: string[], hecho: { lineas: number; mensaje: boolean }, a0 = ''): Promise<Resultado> {
    const a = a0 || await agenteGeneral();
    const prompt = lineas.find(l => l.startsWith(`${MARCAS_AGENTE.ya}:`));
    // sin a quién avisarle, ni siquiera se escribe: la tarea diría que se le avisó
    if (prompt && !hecho.mensaje && !a) return { ok: false, error: 'no sé a qué agente avisarle: la configuración no dice quién escribe los avances ([agentes] sin_proyecto)' };
    for (; hecho.lineas < lineas.length; hecho.lineas++) {
        const r = await cli.accionObjeto(direccion, 'responder', { texto: lineas[hecho.lineas] });
        if (r.datos === undefined) return { ok: false, error: r.error ?? 'no quedó en la tarea' };
    }
    if (prompt && !hecho.mensaje) {
        const r = await cli.escribirComoPersona(a, `${direccion} · ${prompt}`, '');
        if (r.error) return { ok: false, error: `quedó en la tarea, pero el aviso a ${a} no salió: ${r.error}` };
        hecho.mensaje = true;
    }
    return { ok: true, dice: `${lineas.length === 1 ? 'la nota quedó' : 'las notas quedaron'} en la tarea${a ? ` para ${a}` : ''}${prompt ? ', con un aviso para que lo atienda ya' : ''}` };
}

/** La ficha de una tarea como la da su proveedor (`cli.tarea`): sus acciones, para la barra. El proveedor, el de
 *  su fila en el día (vistas/dashboard/dia.ts, `proveedorDe`). Si no se pudo leer, sin barra. */
async function fichaDelProveedor(id: string): Promise<{ ficha_tarea?: cli.JsonPagina; proveedor?: string }> {
    const { proveedorDe } = await import('../vistas/dashboard/dia');
    const proveedor = proveedorDe(`tarea:${id}`);
    const r = await cli.tarea(id, proveedor);
    return r.datos ? { ficha_tarea: r.datos, proveedor } : {};
}

/** Lo que dice una línea `edita` de la historia («prioridad, tamano»), con cómo quedó cada campo en la tarea. */
function editado(campos: string, t: cli.JsonTarea): string {
    const valor: Record<string, () => string> = {
        prioridad: () => `prioridad P${t.prioridad ?? '?'}`, tamano: () => `tamaño ${t.tamano || 'sin decir'}`, mundo: () => `mundo ${t.mundo || 'sin decir'}`,
        etiquetas: () => `etiquetas: ${t.etiquetas?.join(', ') || 'ninguna'}`,
    };
    return campos.split(/,\s*/).map(c => valor[c]?.() ?? c).join(', ');
}

/** Con qué abre (desde una tarjeta de Táctica): una opción elegida, «Otra cosa…» con el foco (y `texto` escrito en él: lo que
 *  se escribió en la tarjeta), y un aviso, si viene de algo que no salió (cambió mientras se miraba). */
export interface Inicial { opcion?: string; otra?: boolean; texto?: string; aviso?: string; /** retirarla con este motivo, elegido */ motivo?: string }

/** Cómo volver a encontrar un botón de la ventana después de repintarla: por lo que hace. */
function selectorDe(b: HTMLElement): string {
    const x = Object.entries(b.dataset).map(([k, v]) => `[data-${k.replace(/[A-Z]/g, m => `-${m.toLowerCase()}`)}="${CSS.escape(v ?? '')}"]`).join('');
    return x && `button${x}`;
}

/** Cómo se cerró la ventana: lo que se dijo al hacerlo, si dejó de esperar (contestada, retirada; decir solo cómo la
 *  plantearon no la resuelve), y si se pidió pasar a la siguiente. */
interface Cierre { dice: string; resuelta: boolean; siguiente?: boolean }

/** Abre la ventana de una espera. Termina con lo que se dijo al hacerlo, o undefined si se cerró sin hacer nada. */
export const abrirContestar = async (e: cli.JsonEspera, hacer: Hacer = HACER, ahora = Date.now(), inicial: Inicial = {}): Promise<string | undefined> =>
    (await abrirUna(e, hacer, ahora, inicial))?.dice || undefined;

/** Las que se recorren: las que esperan ahora, en su orden (se pregunta cada vez: mientras una está abierta pueden llegar o
 *  irse otras), y qué se hace con cada una al resolverla (`dice` va vacío si ya la habían contestado en otro lado) o al decir
 *  algo de ella sin resolverla. */
export interface Cola {
    esperan(): readonly cli.JsonEspera[];
    resuelta(e: cli.JsonEspera, dice: string): void;
    dicho?(dice: string): void;
}

/** La que sigue a `e`: la próxima en el orden en que estaban (`antes`) que todavía espera, dando la vuelta; si no queda
 *  ninguna de esas, una que haya llegado después. */
function siguienteDe(e: cli.JsonEspera, antes: readonly cli.JsonEspera[], esperan: readonly cli.JsonEspera[]): cli.JsonEspera | undefined {
    const i = antes.findIndex(x => x.direccion === e.direccion);
    const otras = esperan.filter(x => x.direccion !== e.direccion);
    for (const x of [...antes.slice(i + 1), ...antes.slice(0, Math.max(i, 0))]) {
        const y = otras.find(o => o.direccion === x.direccion);
        if (y) return y;
    }
    return otras[0];
}

/** Contestar una y seguir con las demás de la cola: resuelta una, se abre la siguiente; se termina cuando no queda ninguna o
 *  se cierra una sin resolverla. La cabecera de una decisión dice cuál es de cuántas; la de una tarea, no. */
export async function recorrer(primera: cli.JsonEspera, cola: Cola, hacer: Hacer = HACER, inicial: Inicial = {}): Promise<void> {
    // las resueltas aquí no vuelven, aunque una lectura que venía en camino las traiga todavía
    const resueltas = new Set<string>();
    const esperan = () => cola.esperan().filter(x => !resueltas.has(x.direccion));
    const deTarea = (x: cli.JsonEspera) => x.tipo === 'tarea';
    for (let e: cli.JsonEspera | undefined = primera, con = inicial; e; con = {}) {
        const antes = esperan(), una: cli.JsonEspera = e;
        const suyas = antes.filter(x => !deTarea(x)), i = deTarea(una) ? -1 : suyas.findIndex(x => x.direccion === una.direccion);
        const r = await abrirUna(una, hacer, Date.now(), con, i < 0 ? undefined : { puesto: i + 1, total: suyas.length });
        if (!r) return;
        // de una tarea, lo que se le deja al agente también es una respuesta
        if (r.resuelta || (deTarea(una) && r.dice)) { resueltas.add(una.direccion); cola.resuelta(una, r.dice); }
        else {
            if (r.dice) cola.dicho?.(r.dice);
            if (!r.siguiente) return;
        }
        e = siguienteDe(una, antes, esperan());
    }
}

/** Lo que se escribió de una decisión aparte de la respuesta: el motivo para no elegir y cómo la plantearon. */
type Resto = Pick<EstadoContestar, 'retiro' | 'feedback'>;

/** Lo corregido sin guardar de una decisión, por material: lo escrito y la versión sobre la que se escribió. */
type Corregido = Record<string, Pick<Entrega, 'escrito' | 'base'>>;
const llaveEntregas = (direccion: string): string => `contestar:${direccion}:entregas`;

function abrirUna(e0: cli.JsonEspera, hacer: Hacer, ahora: number, inicial: Inicial, cola?: EnCola): Promise<Cierre | undefined> {
    let e = e0;
    let c = contestable(e, ahora);
    const llave = `contestar:${e.direccion}`;
    // lo que se le deja al agente, con lo que quedó escrito si se cerró (o falló) antes
    const agenteGuardado = leer<ParaElAgente>(`${llave}:agente`);
    let s: EstadoContestar = { ...estadoInicial(c), otras: c.bloques.map((_, i) => leer<string[]>(llave)?.[i] ?? ''),
        ...hacer.paraElAgente && c.agente ? { agente: { cuando: 'revision', nota: '', meta: '', abierto: false, ...agenteGuardado,
            ...agenteGuardado && (agenteGuardado.nota || agenteGuardado.meta) ? { abierto: true } : {} } as ParaElAgente } : {} };
    if (cola) s = { ...s, cola };
    const resto = leer<Resto>(`${llave}:resto`);
    if (resto?.feedback && s.feedback) s = { ...s, feedback: resto.feedback };
    if (resto?.retiro && s.retiro) s = { ...s, retiro: inicial.opcion || inicial.otra ? { ...resto.retiro, que: '' } : resto.retiro };
    // lo elegido desde la fila: una opción que esté, o «Otra cosa…» con el foco
    if (inicial.opcion && c.bloques[0]?.opciones.some(o => o.id === inicial.opcion)) s = { ...s, elegidas: s.elegidas.map((x, i) => (i === 0 ? [inicial.opcion!] : x)) };
    if (inicial.otra && c.bloques[0]?.otra) s = { ...s, abierta: 0, ...inicial.texto ? { otras: s.otras.map((x, i) => (i === 0 ? inicial.texto! : x)) } : {} };
    if (inicial.motivo && s.retiro) s = { ...s, retiro: { que: RETIRO.find(x => x.nombre === inicial.motivo)?.que ?? 'otro', texto: inicial.motivo } };
    // lo que se entrega de su material: se trae al abrir, con lo que quedó corregido sin guardar
    const entregas = c.clase === 'decide' && c.bloques.length && hacer.entregable ? entregasDe(c.material) : [];
    if (entregas.length) {
        const corregido = leer<Corregido>(llaveEntregas(e.direccion));
        s = { ...s, entregas: entregas.map(x => ({ ...x, ...corregido?.[x.direccion] })) };
    }
    if (inicial.aviso) s = { ...s, aviso: { tono: 'falla', texto: inicial.aviso } };
    const recordarAgente = () => guardar(`${llave}:agente`, s.agente && (s.agente.nota.trim() || s.agente.meta.trim())
        ? { cuando: s.agente.cuando, nota: s.agente.nota, meta: s.agente.meta } : undefined);
    /** lo que ya salió en un intento anterior: no se repite al volver a mandar */
    const hecho = { respuesta: false, feedback: false, lineas: 0, mensaje: false };
    let dialogo: HTMLDialogElement | undefined;
    let cerrar: (v?: Cierre) => void = () => { /* lo pone abrirVentana */ };
    /** dejar de seguir su proyecto, al cerrarla */
    let soltar: (() => void) | undefined;
    /** lo que se desplaza: la ficha y lo que se pide, cada una; en una columna, el cuerpo */
    const SE_DESPLAZA = ['.ventana-cuerpo', '.contestar-dos > .contestar-ficha', '.contestar-dos > .contestar-pedido'];
    /** los campos largos de lo que se entrega, que corren por dentro */
    const LARGOS = 'textarea.contestar-entrega-campo';

    /** Repintar lo de adentro con el estado; el campo que tenía el foco lo vuelve a tener, con el cursor donde estaba, y lo
     *  que se iba leyendo queda donde estaba. Lo apretado con el teclado también recupera el foco; con el mouse va a la
     *  ventana: si se perdiera, ⏎ no llegaría a ella. */
    const pintar = () => {
        if (!dialogo) return;
        const activo = document.activeElement as HTMLTextAreaElement | null;
        const adentro = !!activo && dialogo.contains(activo);
        const boton = adentro && activo.matches('button:focus-visible') ? selectorDe(activo) : '';
        const enCampo: { sel: string; pos: number; fin?: number } | null = activo?.classList.contains('contestar-campo') ? { sel: `.contestar-campo[data-bloque="${activo.dataset.bloque}"]`, pos: activo.selectionStart }
            : activo?.classList.contains('contestar-feedback-campo') ? { sel: '.contestar-feedback-campo', pos: activo.selectionStart }
            : activo?.classList.contains('contestar-retiro-campo') ? { sel: '.contestar-retiro-campo', pos: activo.selectionStart }
            : activo?.classList.contains('contestar-entrega-campo') ? { sel: `.contestar-entrega-campo[data-material="${activo.dataset.material}"][data-clave="${CSS.escape(activo.dataset.clave ?? '')}"]`, pos: activo.selectionStart, fin: activo.selectionEnd }
            : activo?.classList.contains('contestar-agente-campo') ? { sel: `.contestar-agente-campo[data-agente="${activo.dataset.agente}"]`, pos: activo.selectionStart } : null;
        const arriba = SE_DESPLAZA.map(x => dialogo!.querySelector(x)?.scrollTop ?? 0);
        const largos = [...dialogo.querySelectorAll<HTMLElement>(LARGOS)].map(x => x.scrollTop);
        dialogo.innerHTML = ventanaContestar(c, s);
        SE_DESPLAZA.forEach((x, i) => { const el = dialogo!.querySelector(x); if (el && arriba[i]) el.scrollTop = arriba[i]; });
        const campo = enCampo ? dialogo.querySelector<HTMLTextAreaElement>(enCampo.sel) : null;
        if (campo) { campo.focus({ preventScroll: true }); campo.setSelectionRange(enCampo!.pos, enCampo!.fin ?? enCampo!.pos); }
        else if (adentro) {
            const v = (boton ? dialogo.querySelector<HTMLElement>(boton) : null) ?? dialogo.querySelector<HTMLElement>('.ventana');
            if (v?.classList.contains('ventana')) v.tabIndex = -1;
            v?.focus({ preventScroll: true });
        }
        crecer();
        dialogo.querySelectorAll<HTMLElement>(LARGOS).forEach((x, i) => { if (largos[i]) x.scrollTop = largos[i]; });
    };
    const crecer = () => {
        // medir un campo lo encoge un instante: lo que se desplaza queda donde estaba
        const antes = SE_DESPLAZA.map(x => dialogo?.querySelector(x)?.scrollTop ?? 0);
        dialogo?.querySelectorAll<HTMLTextAreaElement>(`.contestar-campo, .contestar-agente-campo, ${LARGOS}`).forEach(t => {
            const suyo = t.scrollTop;
            t.style.height = 'auto'; t.style.height = `${t.scrollHeight}px`;
            if (suyo) t.scrollTop = suyo;
        });
        SE_DESPLAZA.forEach((x, i) => { const el = dialogo?.querySelector(x); if (el && antes[i] && el.scrollTop !== antes[i]) el.scrollTop = antes[i]; });
    };
    const recordar = () => guardar(llave, s.otras);
    /** el motivo y el feedback, solo si se escribió en ellos (lo ya mandado, no) */
    const recordarResto = () => {
        const x: Resto = { ...s.retiro?.texto.trim() && !hecho.respuesta ? { retiro: s.retiro } : {}, ...s.feedback?.texto.trim() && !hecho.feedback ? { feedback: s.feedback } : {} };
        guardar(`${llave}:resto`, Object.keys(x).length ? x : undefined);
    };

    // ── lo que se entrega: traerlo, corregirlo, guardarlo ──
    const recordarEntregas = () => {
        const x: Corregido = Object.fromEntries(sinGuardar(s.entregas).map(y => [y.direccion, { escrito: y.escrito, base: y.base }]));
        guardar(llaveEntregas(e.direccion), Object.keys(x).length ? x : undefined);
    };
    const ponerEntrega = (direccion: string, mas: (x: Entrega) => Partial<Entrega>) => {
        s = { ...s, entregas: s.entregas?.map(x => (x.direccion === direccion ? { ...x, ...mas(x) } : x)) };
    };
    /** Ya no espera: se dice, y no queda nada que mandar. */
    const yaNoEspera = () => {
        fuera = true;
        c = { ...c, bloques: [], nota: 'Ya no te espera: la contestaron en otro lado, o la retiraron. No se mandó nada.' };
        s = { ...s, enviando: false, aviso: undefined, registrar: undefined };
    };
    /** La decisión como está ahora, con lo que ya se sabía de su tarea y lo que se iba corrigiendo: un material que cambió de
     *  dirección (lo editaron en otro lado) se reconoce por su lugar. */
    const tomar = (nueva: cli.JsonEspera) => {
        e = { ...nueva, campos: { ...e.campos ?? {}, ...nueva.campos ?? {} } };
        c = contestable(e, ahora);
        const antes = s.entregas;
        if (!antes) return;
        s = { ...s, entregas: entregasDe(c.material).map((n, i, todas) => {
            const x = antes.find(y => y.direccion === n.direccion) ?? (antes[i] && !todas.some(y => y.direccion === antes[i].direccion) ? antes[i] : undefined);
            return x ? { ...x, direccion: n.direccion, nombre: n.nombre } : n;
        }) };
    };
    /** Leer uno (o volver a leerlo). Si la decisión ya apunta a otra cosa, se relee ella una vez. */
    const traer = async (direccion: string, otraVez = false): Promise<void> => {
        const r = await hacer.entregable!(e, direccion);
        if (!dialogo?.isConnected || fuera) return;
        if (!r.ok && r.cambio && !otraVez) {
            const i = s.entregas?.findIndex(x => x.direccion === direccion) ?? -1;
            const nueva = await hacer.releer(e);
            if (!dialogo?.isConnected || fuera) return;
            if (nueva === null) { yaNoEspera(); pintar(); return; }
            if (nueva) tomar(nueva);
            const ahi = s.entregas?.[i]?.direccion;
            if (ahi) { await traer(ahi, true); return; }
        }
        if (!r.ok) ponerEntrega(direccion, () => ({ falla: r.error }));
        else {
            ponerEntrega(direccion, x => {
                const y = { ...x, datos: r.datos, falla: undefined };
                // sin nada corregido, se escribe sobre lo de ahora
                return corregidos(y).length ? y : { ...y, escrito: {}, base: r.datos.version };
            });
            // la primera vez, se abre solo el primero que cabe; con algo a medio corregir, también
            const x = s.entregas?.find(y => y.direccion === direccion);
            if (x && !leidas.has(direccion)) {
                const otro = s.entregas!.some(y => y !== x && y.abierto);
                ponerEntrega(direccion, () => ({ abierto: x.abierto || corregidos(x).length > 0 || (!otro && cabeAbierto(r.datos)) }));
            }
            leidas.add(direccion);
        }
        pintar();
    };
    /** los que ya se leyeron una vez: plegarlos o abrirlos es de la persona */
    const leidas = new Set<string>();
    const traerTodas = () => { for (const x of s.entregas ?? []) void traer(x.direccion); };
    /** Guardar lo corregido de uno, sobre la versión que se leyó. Si cambió, se relee todo y se dice; lo escrito queda. */
    const guardarEntrega = async (direccion: string): Promise<boolean> => {
        const x = s.entregas?.find(y => y.direccion === direccion);
        const claves = x ? corregidos(x) : [];
        if (!x || !claves.length || !hacer.editar || x.guardando || choca(x)) return !!x && !choca(x) && !x.guardando;
        ponerEntrega(direccion, () => ({ guardando: true, aviso: undefined }));
        pintar();
        const r = await hacer.editar(e, direccion, Object.fromEntries(claves.map(k => [k, x.escrito[k]])), x.datos!.version);
        if (r.ok) {
            const { material, version, nota } = r.datos;
            leidas.add(material.direccion);
            e = { ...e, campos: { ...e.campos ?? {}, version, material: ((e.campos?.material ?? []) as { direccion: string }[]).map(m => (m.direccion === direccion ? { ...m, direccion: material.direccion } : m)) } };
            c = { ...c, material: contestable(e, ahora).material };
            ponerEntrega(direccion, y => ({ direccion: material.direccion, guardando: false, escrito: {}, base: material.version, aviso: { tono: 'info', texto: `guardado: es lo que se entrega${nota ? ` (${nota})` : ''}` },
                datos: { ...y.datos!, direccion: material.direccion, version: material.version, campos: y.datos!.campos.map(k => ({ ...k, valor: y.escrito[k.clave] ?? k.valor })) } }));
            recordarEntregas();
            return true;
        }
        ponerEntrega(direccion, () => ({ guardando: false, aviso: { tono: 'falla', texto: `no se guardó: ${r.error}` } }));
        if (r.cambio) {
            const nueva = await hacer.releer(e);
            if (nueva === null) { yaNoEspera(); return false; }
            const i = s.entregas!.findIndex(y => y.direccion === direccion);
            if (nueva) tomar(nueva);
            const ahi = s.entregas?.[i]?.direccion;
            if (ahi) await traer(ahi);
        }
        return false;
    };
    /** Los botones bajo uno: guardar, dejar lo escrito (y ver lo de ahora), o guardarlo encima de lo que cambió. */
    const conEntrega = async (que: string, i: number) => {
        const x = s.entregas?.[i];
        if (!x || s.enviando || x.guardando) return;
        if (que === 'traer') { ponerEntrega(x.direccion, y => ({ escrito: {}, base: y.datos?.version ?? '', aviso: undefined })); recordarEntregas(); pintar(); return; }
        if (que === 'encima') ponerEntrega(x.direccion, y => ({ base: y.datos?.version ?? '' }));
        const bien = await guardarEntrega(x.direccion);
        if (!dialogo?.isConnected) return;
        pintar();
        // como quedó de verdad donde vive
        if (bien) void traer(s.entregas![i].direccion);
    };

    /** Lo que dijo lo ya hecho, para el final. */
    const dicho: string[] = [];

    /** Una acción de la barra de la tarea, sin cerrar la ventana: se corre, se relee la tarea (la ficha, su historia y la
     *  barra como quedaron; la versión de ahora, para lo que se conteste después) y se dice lo que quedó en su historia.
     *  Si con eso la propuesta dejó de esperar (esperar a alguien, hecha, descartar), está contestada: se cierra. */
    let haciendo = false;
    const deLaBarra = async (k: number) => {
        if (!hacer.accionTarea || s.enviando || haciendo) return;
        haciendo = true;
        try {
            const r = await hacer.accionTarea(e, k);
            if (!r || !dialogo?.isConnected) return;
            if (!r.ok) {
                s = { ...s, aviso: { tono: 'falla', texto: `No se hizo: ${r.error}${r.cambio ? ' (la tarea cambió mientras la mirabas: ciérrala y vuelve a abrirla)' : ''}` } };
                pintar();
                return;
            }
            s = { ...s, haciendo: true, aviso: undefined };
            pintar();
            const mas = await hacer.completar?.(e).catch(() => undefined);
            const t = mas?.tarea as cli.JsonTarea | undefined;
            if (mas && !mas.tarea_falla) {
                // lo de la tarea que la espera también trae (su línea de arriba), como quedó
                e = { ...e, campos: { ...e.campos ?? {}, ...mas, ...t?.version ? { version: t.version } : {},
                    ...t ? { vence: t.vence ?? '', prioridad: t.prioridad ?? e.campos?.prioridad, dueno: t.dueno ?? '' } : {} } };
                const otro = contestable(e, ahora);
                c = { ...c, ayuda: otro.ayuda, detalle: otro.detalle, ficha: otro.ficha, barra: otro.barra };
            }
            const ultima = t?.historia?.at(-1);
            const quedo = !ultima ? r.dice : ultima.tipo === 'edita' && t ? editado(ultima.texto, t) : hito(ultima).texto;
            if (t && (!t.avance || ['hecha', 'caduca', 'descartada'].includes(t.estado))) {
                dicho.push(quedo);
                cerrar({ dice: dicho.join('; '), resuelta: true });
                return;
            }
            s = { ...s, haciendo: false, aviso: { tono: 'info', texto: `Quedó en su historia: ${quedo}. La propuesta sigue esperando tu respuesta.` } };
            pintar();
        } finally {
            haciendo = false;
            if (s.haciendo && dialogo?.isConnected) { s = { ...s, haciendo: false }; pintar(); }
        }
    };
    /** Lo que se le deja al agente: después de la respuesta (si la hay). Si falla, la ventana sigue abierta, con lo
     *  escrito, y volver a mandar hace solo lo que falta. */
    const alAgente = async (): Promise<void> => {
        // cómo plantearon una decisión: después de la respuesta (si la hay), o solo
        if (hayFeedback(s) && !hecho.feedback && hacer.feedback) {
            const r = await hacer.feedback(e, s.feedback!.que, s.feedback!.texto.trim());
            if (!r.ok) {
                s = { ...s, enviando: false, aviso: { tono: 'falla', texto: `${dicho.length ? `${dicho.join('; ')}. ` : ''}Lo que decías de cómo te la planteó no quedó: ${r.error}. Sigue escrito: vuelve a mandarlo.` } };
                pintar();
                return;
            }
            hecho.feedback = true;
            dicho.push(hecho.respuesta ? r.dice : `${r.dice}; la decisión sigue esperándote`);
        }
        const lineas = lineasAgente(s.agente);
        if (lineas.length && hacer.alAgente) {
            const r = await hacer.alAgente(e, c, lineas, hecho);
            if (!r.ok) {
                s = { ...s, enviando: false, aviso: { tono: 'falla', texto: `${dicho.length ? `${dicho.join('; ')}. ` : ''}Lo que le dejabas al agente no salió: ${r.error}. Queda escrito: vuelve a mandarlo.` } };
                pintar();
                return;
            }
            dicho.push(r.dice);
        }
        guardar(`${llave}:agente`, undefined);
        recordarResto();
        cerrar({ dice: dicho.join('; '), resuelta: hecho.respuesta });
    };

    /** ya no espera: la contestaron en otro lado, o la retiraron */
    let fuera = false;
    let preguntando = false;
    const mandar = async () => {
        // sin bloques ya no espera (o no se contesta aquí): nada que mandar
        if (!c.bloques.length || !(hecho.respuesta ? lineasAgente(s.agente).length || hayFeedback(s) : hayQueMandar(c, s)) || s.enviando || preguntando) return;
        // lo que no se deshace se pregunta de nuevo, con el foco en «cancelar»
        if (!hecho.respuesta && firme(c, s) && hacer.confirmar) {
            preguntando = true;
            try { for (const p of deUnClic(c, s)) if (!(await hacer.confirmar(sinGuardar(s.entregas).length ? { ...p, detalle: `Antes se guarda lo que corregiste. ${p.detalle}` } : p))) return; } finally { preguntando = false; }
            if (!dialogo?.isConnected) return;
        }
        s = { ...s, enviando: true, aviso: undefined };
        pintar();
        // retirarla en vez de contestar, con su motivo; sin nada elegido (o ya contestada), solo lo del agente
        const motivo = hacer.retirar && motivoRetiro(s);
        if (hecho.respuesta || (!motivo && !listo(c, s))) { await alAgente(); return; }
        // lo corregido se guarda antes de contestar: lo que se aprueba es lo que está a la vista
        if (!motivo) {
            for (const x of sinGuardar(s.entregas)) {
                if (await guardarEntrega(x.direccion)) continue;
                if (!dialogo?.isConnected) return;
                s = { ...s, enviando: false, ...fuera ? {} : { aviso: { tono: 'falla', texto: `No se contestó: lo que corregiste de «${x.nombre}» no se guardó. Míralo ahí mismo.` } } };
                pintar();
                return;
            }
        }
        const r = motivo ? await hacer.retirar!(e, motivo) : await hacer.contestar(e, c, s);
        if (r.ok) { guardar(llave, undefined); guardar(llaveEntregas(e.direccion), undefined); hecho.respuesta = true; dicho.push(r.dice); await alAgente(); return; }
        if (r.cambio) {
            // cambió desde que se leyó: se relee, y lo de ahora queda a la vista; lo elegido, si sigue estando
            const nueva = await hacer.releer(e);
            if (nueva === null) {
                yaNoEspera();
            } else {
                if (nueva) tomar(nueva);
                s = { ...s, enviando: false, elegidas: c.bloques.map((b, i) => (s.elegidas[i] ?? []).filter(id => b.opciones.some(o => o.id === id))),
                    aviso: { tono: 'falla', texto: nueva ? 'Cambió mientras la mirabas: esto es lo de ahora. No se mandó nada; míralo y vuelve a responder.'
                        : `Cambió mientras la mirabas, y no pude releerla (${r.error}). No se mandó nada.` } };
            }
        } else {
            s = { ...s, enviando: false, aviso: { tono: 'falla', texto: `No se hizo: ${r.error}` } };
        }
        pintar();
        // lo que cambió puede ser lo que se entrega
        if (r.cambio && !fuera) traerTodas();
    };

    const elegir = (b: number, id: string) => {
        const bloque = c.bloques[b];
        if (!bloque || s.enviando) return;
        const antes = s.elegidas[b] ?? [];
        const elegidas = bloque.varias ? (antes.includes(id) ? antes.filter(x => x !== id) : [...antes, id]) : antes.includes(id) && bloque.opciones.length > 1 ? [] : [id];
        // en una de una sola, lo escrito en «Otra cosa…» pierde la marca, no el texto: sigue en su campo
        s = { ...s, elegidas: s.elegidas.map((x, i) => (i === b ? elegidas : x)), aviso: undefined, ...sinRetiro() };
        pintar();
    };
    /** volver a «Otra cosa…»: lo que ya está escrito ahí es otra vez la respuesta. Sin nada escrito no cambia lo elegido */
    const elegirEscrita = (b: number) => {
        if (s.enviando || !s.otras[b]?.trim() || c.bloques[b]?.varias || (!s.elegidas[b]?.length && !retira(s))) return;
        s = { ...s, elegidas: s.elegidas.map((x, i) => (i === b ? [] : x)), aviso: undefined, ...sinRetiro() };
        pintar();
        // apretado en su círculo, el campo de antes ya no está: el foco, al de ahora
        const campo = dialogo?.querySelector<HTMLTextAreaElement>(`.contestar-campo[data-bloque="${b}"]`);
        if (campo && document.activeElement !== campo) campo.focus({ preventScroll: true });
    };
    /** elegir una opción o escribir una respuesta suelta el motivo para no elegir (lo escrito en él sigue) */
    const sinRetiro = (): Partial<EstadoContestar> => (s.retiro?.que ? { retiro: { ...s.retiro, que: '' } } : {});

    const montar = (d: HTMLDialogElement, cerrarla: (v?: Cierre) => void) => {
        dialogo = d;
        cerrar = cerrarla;
        crecer();
        d.addEventListener('click', ev => {
            const t = ev.target as HTMLElement;
            const op = t.closest<HTMLElement>('.contestar-op');
            if (op) {
                elegir(Number(op.dataset.bloque ?? 0), op.dataset.op ?? '');
                return;
            }
            // «Otra cosa…»: la fila entera lleva a su campo (es su <label>)
            const libre = t.closest<HTMLElement>('.contestar-otra');
            if (libre) { elegirEscrita(Number(libre.dataset.bloque ?? 0)); return; }
            const cuando = t.closest<HTMLElement>('[data-agente-cuando]');
            if (cuando && s.agente) { s = { ...s, agente: { ...s.agente, cuando: cuando.dataset.agenteCuando === 'ya' ? 'ya' : 'revision' } }; recordarAgente(); pintar(); return; }
            const re = t.closest<HTMLElement>('[data-retiro]');
            if (re && s.retiro && !s.enviando) {
                // retirarla suelta lo elegido (lo escrito en «Otra cosa…» sigue en su campo); elegido otra vez, se suelta
                const que = s.retiro.que === re.dataset.retiro ? '' : re.dataset.retiro ?? '';
                s = { ...s, retiro: { ...s.retiro, que }, aviso: undefined, ...que ? { elegidas: s.elegidas.map(() => []) } : {} };
                recordarResto();
                pintar();
                d.querySelector<HTMLTextAreaElement>('.contestar-retiro-campo')?.focus();
                return;
            }
            if (t.closest('[data-registrar]')) {
                if (s.registrar && !s.enviando) { s = { ...s, registrar: { ...s.registrar, si: !s.registrar.si } }; pintar(); }
                return;
            }
            const fb = t.closest<HTMLElement>('[data-feedback]');
            if (fb && s.feedback) {
                // elegida otra vez, se suelta; lo escrito sigue si se cambia de una a otra
                const que = s.feedback.que === fb.dataset.feedback ? '' : fb.dataset.feedback ?? '';
                s = { ...s, feedback: { ...s.feedback, que }, aviso: undefined };
                recordarResto();
                pintar();
                if (FEEDBACK.some(x => x.que === que)) d.querySelector<HTMLTextAreaElement>('.contestar-feedback-campo')?.focus();
                return;
            }
            const a = t.closest<HTMLElement>('[data-contestar]');
            if (!a) return;
            ev.preventDefault();
            switch (a.dataset.contestar) {
                case 'hacer': void mandar(); break;
                case 'tarea': void deLaBarra(Number(a.dataset.valor)); break;
                case 'siguiente': if (!s.enviando) cerrar({ dice: dicho.join('; '), resuelta: hecho.respuesta || fuera, siguiente: true }); break;
                case 'guardar': case 'traer': case 'encima': void conEntrega(a.dataset.contestar, Number(a.dataset.material)); break;
                case 'cancelar': if (!s.enviando) cerrar(); break;
                case 'conversar': cerrar(); hacer.conversar(e, c); break;
                case 'ir': cerrar(); hacer.ir(a.dataset.valor ?? ''); break;
            }
        });
        d.addEventListener('toggle', ev => {
            const det = ev.target as HTMLDetailsElement;
            if (det.classList?.contains('contestar-detalle')) s = { ...s, detalle: det.open };
            if (det.classList?.contains('contestar-tarea-linea')) s = { ...s, tarea: det.open };
            if (det.classList?.contains('contestar-entrega')) s = { ...s, entregas: s.entregas?.map((x, i) => (i === Number(det.dataset.material) ? { ...x, abierto: det.open } : x)) };
            if (det.classList?.contains('contestar-entrega') && det.open) crecer();
            if (det.classList?.contains('ficha-mas')) s = { ...s, historia: det.open };
            if (det.classList?.contains('contestar-agente') && s.agente) s = { ...s, agente: { ...s.agente, abierto: det.open } };
        }, true);
        // lo escrito: sin repintar (el foco y el cursor son del campo); solo lo que depende de que haya texto
        d.addEventListener('input', ev => {
            const t = ev.target as HTMLTextAreaElement;
            // lo que se corrige: nunca se repinta el campo (el cursor, un acento a medio escribir), solo lo de abajo
            if (t.classList.contains('contestar-entrega-campo')) {
                const i = Number(t.dataset.material), x = s.entregas?.[i];
                if (!x) return;
                ponerEntrega(x.direccion, y => ({ escrito: { ...y.escrito, [t.dataset.clave ?? '']: t.value }, aviso: undefined }));
                s = { ...s, aviso: undefined };
                recordarEntregas();
                crecer();
                const pie = d.querySelector(`.contestar-entrega-pie[data-material="${i}"]`);
                if (pie) pie.outerHTML = pieDeEntrega(s.entregas![i], i);
                pintarPie();
                return;
            }
            if (t.classList.contains('contestar-feedback-campo') && s.feedback) {
                s = { ...s, feedback: { ...s.feedback, texto: t.value } };
                recordarResto();
                crecer();
                pintarPie();
                return;
            }
            if (t.classList.contains('contestar-retiro-campo') && s.retiro) {
                s = { ...s, retiro: { ...s.retiro, texto: t.value } };
                recordarResto();
                crecer();
                pintarPie();
                return;
            }
            // lo que se le deja al agente: se guarda sin repintar
            if (t.classList.contains('contestar-agente-campo') && s.agente) {
                s = { ...s, agente: { ...s.agente, [t.dataset.agente === 'meta' ? 'meta' : 'nota']: t.value } };
                recordarAgente();
                crecer();
                pintarPie();
                return;
            }
            if (!t.classList.contains('contestar-campo')) return;
            const b = Number(t.dataset.bloque ?? 0);
            const otras = s.otras.map((x, i) => (i === b ? t.value : x));
            const elegidas = t.value.trim() && !c.bloques[b]?.varias ? s.elegidas.map((x, i) => (i === b ? [] : x)) : s.elegidas;
            const cambiaMarca = !!t.value.trim() !== !!s.otras[b]?.trim() || !!s.elegidas[b]?.length || retira(s);
            s = { ...s, otras, elegidas, aviso: undefined, ...sinRetiro() };
            recordar();
            if (cambiaMarca) pintar(); else { crecer(); pintarPie(); }
        });
        // ⏎ manda (si está todo); ⇧⏎ es una línea más en lo escrito (la tecla de cada botón, y ⏎ en el que tiene
        // el foco, los atiende web/botonera.ts, antes que esto)
        d.addEventListener('keydown', ev => {
            if (ev.key !== 'Enter' || ev.shiftKey || ev.isComposing || ev.altKey || ev.defaultPrevented) return;
            const t = ev.target as HTMLElement;
            // en lo que se entrega, ⏎ es del texto (en una línea, nada): se manda con ⌘⏎ o con el botón
            if (t.classList.contains('contestar-entrega-campo') && !ev.metaKey && !ev.ctrlKey) { if (t instanceof HTMLInputElement) ev.preventDefault(); return; }
            // en un campo, con el teclado de la pantalla: ⏎ es una línea nueva y se manda con el botón (web/mensaje-campo.ts)
            if (t instanceof HTMLTextAreaElement && !enterEnvia(ev)) return;
            // en algo que se aprieta, ⏎ lo aprieta; en la opción ya elegida, la manda (⌘⏎ manda desde cualquier parte)
            const aprieta = t.closest<HTMLElement>('summary, .contestar-op, .contestar-cuando, .si-no');
            const elegida = !!aprieta?.matches('.contestar-op[aria-pressed="true"]') && !c.bloques[Number(aprieta.dataset.bloque ?? 0)]?.varias;
            if (aprieta && !elegida && !ev.metaKey && !ev.ctrlKey) return;
            ev.preventDefault();
            // uno sostenido (el que la eligió, apretado todavía) no manda
            if (ev.repeat) return;
            void mandar();
        });
        if (s.entregas) traerTodas();
        // a quién le llega lo del agente, si no se sabe quién la propuso: el que escribe los avances (la configuración)
        if (c.agente && !c.agente.a && hacer.agenteGeneral) {
            void hacer.agenteGeneral().then(a => {
                if (!a || !dialogo?.isConnected || !c.agente || c.agente.a) return;
                c = { ...c, agente: { a, propuso: false, general: true } };
                pintar();
            });
        }
        // «registrar», si la configuración dice a quién se le pide
        if (c.retirable && hacer.registrar) {
            void hacer.registrar().then(x => {
                if (!x || !dialogo?.isConnected) return;
                s = { ...s, registrar: { ...x, si: false } };
                pintar();
            }).catch(() => { /* sin la configuración, sin la casilla */ });
        }
        // lo que hace recordar y no vino en la espera (la tarea entera, su proyecto): llega después, y se suma a la ficha
        if (hacer.completar) {
            const sumar = (mas: Record<string, unknown> | undefined) => {
                if (!mas || !dialogo?.isConnected) return;
                e = { ...e, campos: { ...(e.campos ?? {}), ...mas } };
                const otro = contestable(e, ahora);
                if (JSON.stringify([otro.detalle, otro.ficha, otro.barra]) === JSON.stringify([c.detalle, c.ficha, c.barra])) return;
                c = { ...c, detalle: otro.detalle, ficha: otro.ficha, barra: otro.barra };
                pintar();
            };
            void hacer.completar(e, sumar).then(sumar, (err: unknown) => sumar({ tarea_falla: String(err) }));
            const suyo = () => (e.campos?.proyecto_ficha as cli.JsonProyecto | undefined)?.ruta;
            soltar = hacer.seguirProyectos?.({ seVe: () => !!dialogo?.isConnected && !!suyo() && !document.hidden, alCambiar: n => {
                const ruta = suyo(), p = ruta && n.rutas.has(ruta) ? proyectosLista.lista()?.find(x => x.ruta === ruta) : undefined;
                if (p) sumar({ proyecto_ficha: p });
            } });
        }
    };
    /** Solo lo de abajo (el aviso, y el botón con su verbo, si se puede): mientras se escribe, sin repintar el campo. */
    const pintarPie = () => {
        if (!dialogo) return;
        const tmp = document.createElement('div');
        tmp.innerHTML = ventanaContestar(c, s);
        for (const x of ['.contestar-aviso[role="status"]', '.contestar-pie']) {
            const nuevo = tmp.querySelector(x), viejo = dialogo.querySelector(x);
            if (nuevo && viejo) viejo.replaceWith(nuevo);
        }
    };

    // el foco: en el campo, si la respuesta es escrita; si no, en la ventana (Tab va a las opciones, ⏎ manda lo elegido)
    const primero = s.abierta >= 0 ? '.contestar-campo' : '.ventana';
    return abrirVentana<Cierre>(propsContestar(c, s), { clase: `contestar-dialogo${c.clase === 'decide' ? ' de-decision' : ''}${enDos(c) ? ' con-ficha' : ''}`, foco: primero,
        puedeCerrar: () => !s.enviando && !s.haciendo, montar }).finally(() => soltar?.());
}

/** Lo que resulta de contestar de un clic: hecho (lo que se dijo, en la ventana si se abrió), o no (por qué; `fuera`: ya
 *  no espera). Undefined: se canceló (la pregunta de antes, o la ventana que se abrió). */
export type DeUnClic = { ok: true; dice: string } | { ok: false; error: string; fuera?: boolean } | undefined;

/** Un clic desde afuera, con algo corregido sin guardar: se abre la ventana, para que se vea qué se va a entregar. */
const SIN_GUARDAR = 'No se mandó todavía: corregiste lo que se entrega y no lo guardaste. Se guarda al contestar.';

/** Contestar sin abrir la ventana, desde una fila de la tarjeta de una espera en Táctica (componentes/tactica.ts): la
 *  opción `id` de su primer bloque, por el mismo camino que la ventana (`hacer.contestar`, con ella elegida como si se
 *  hubiera elegido allí), y antes lo que pregunta un clic (`deUnClic`: lo que destruye, lo que sale al mundo). Lo que no se
 *  contesta de un clic (`unClic`: varias preguntas, una de varias) abre la ventana con ella elegida. Si cambió mientras se
 *  miraba (409) se relee: si ya no espera, lo dice (`fuera`); si sigue, abre la ventana con lo de ahora, ella elegida si
 *  sigue estando, y por qué no se mandó. `enviando` se llama cuando de verdad se manda (pasada la pregunta). */
export async function contestarDeUnClic(e: cli.JsonEspera, id: string, hacer: Hacer = HACER, ahora = Date.now(), enviando?: () => void): Promise<DeUnClic> {
    const c = contestable(e, ahora);
    const enVentana = async (x: cli.JsonEspera, inicial: Inicial): Promise<DeUnClic> => {
        const dice = await abrirContestar(x, hacer, ahora, inicial);
        return dice ? { ok: true, dice } : undefined;
    };
    if (!unClic(c) || !c.bloques[0].opciones.some(o => o.id === id)) return enVentana(e, { opcion: id });
    if (leer(llaveEntregas(e.direccion))) return enVentana(e, { opcion: id, aviso: SIN_GUARDAR });
    const s: EstadoContestar = { ...estadoInicial(c), elegidas: c.bloques.map((_, i) => (i === 0 ? [id] : [])) };
    for (const p of deUnClic(c, s)) if (!hacer.confirmar || !(await hacer.confirmar(p))) return undefined;
    enviando?.();
    const r = await hacer.contestar(e, c, s);
    if (r.ok) { guardar(`contestar:${e.direccion}`, undefined); return r; }
    if (!r.cambio) return { ok: false, error: r.error };
    const nueva = await hacer.releer(e);
    if (nueva === null) return { ok: false, error: 'ya no te espera: la contestaron en otro lado, o la retiraron. No se mandó nada', fuera: true };
    return enVentana(nueva ?? e, { opcion: id, aviso: nueva ? 'Cambió mientras la mirabas: esto es lo de ahora. No se mandó nada; míralo y vuelve a responder.'
        : `Cambió mientras la mirabas, y no pude releerla (${r.error}). No se mandó nada.` });
}

/** Contestar con lo escrito, sin abrir la ventana: el campo de la última fila de la tarjeta de una espera en Táctica (la de
 *  otra respuesta: «Otra cosa…», «Otra respuesta…»). Va como el texto libre de «Contestar» (su bloque, con «Otra cosa…»
 *  abierto y eso escrito: `hacer.contestar`, con su versión; tal cual, sin prefijo). Lo que no tiene campo
 *  (varias preguntas, o sin otra respuesta) abre la ventana. Si cambió mientras se miraba (409), como de un clic: si ya no
 *  espera, lo dice; si sigue, abre la ventana con lo de ahora y lo escrito en su campo. `enviando`, cuando se manda. Lo
 *  guardado de «Contestar» (lo escrito, que la ventana retoma) se borra al salir bien, solo de verdad (`HACER`): un
 *  ensayo no toca lo de las tareas de verdad, que pueden tener su mismo número. */
export async function contestarConTexto(e: cli.JsonEspera, texto: string, hacer: Hacer = HACER, ahora = Date.now(), enviando?: () => void): Promise<DeUnClic> {
    const c = contestable(e, ahora);
    const enVentana = async (x: cli.JsonEspera, inicial: Inicial): Promise<DeUnClic> => {
        const dice = await abrirContestar(x, hacer, ahora, { otra: true, texto, ...inicial });
        return dice ? { ok: true, dice } : undefined;
    };
    if (c.bloques.length !== 1 || !c.bloques[0].otra || !texto.trim()) return enVentana(e, {});
    if (leer(llaveEntregas(e.direccion))) return enVentana(e, { aviso: SIN_GUARDAR });
    const s: EstadoContestar = { ...estadoInicial(c), abierta: 0, otras: [texto] };
    enviando?.();
    const r = await hacer.contestar(e, c, s);
    if (r.ok) { if (hacer === HACER) guardar(`contestar:${e.direccion}`, undefined); return r; }
    if (!r.cambio) return { ok: false, error: r.error };
    const nueva = await hacer.releer(e);
    if (nueva === null) return { ok: false, error: 'ya no te espera: la contestaron en otro lado, o la retiraron. No se mandó nada', fuera: true };
    return enVentana(nueva ?? e, { aviso: nueva ? 'Cambió mientras la mirabas: esto es lo de ahora. No se mandó nada; míralo y vuelve a mandarlo.'
        : `Cambió mientras la mirabas, y no pude releerla (${r.error}). No se mandó nada.` });
}

/** Retirar una decisión desde su línea, sin abrir la ventana: pregunta el motivo y la retira, sin elegir nada. Si cambió
 *  mientras se miraba (409), como de un clic: si ya no espera, lo dice; si sigue, abre la ventana con lo de ahora y ese
 *  motivo puesto. `enviando`, cuando se manda. */
export async function yaNoAplica(e: cli.JsonEspera, hacer: Hacer = HACER, ahora = Date.now(), enviando?: () => void): Promise<DeUnClic> {
    const motivo = await hacer.motivo?.(e.titulo || e.direccion);
    if (!motivo || !hacer.retirar) return undefined;
    enviando?.();
    const r = await hacer.retirar(e, motivo);
    if (r.ok) { if (hacer === HACER) guardar(`contestar:${e.direccion}`, undefined); return r; }
    if (!r.cambio) return { ok: false, error: r.error };
    const nueva = await hacer.releer(e);
    if (nueva === null) return { ok: false, error: 'ya no te espera: la contestaron en otro lado, o la retiraron', fuera: true };
    const dice = await abrirContestar(nueva ?? e, hacer, ahora, { motivo, aviso: nueva ? 'Cambió mientras la mirabas: esto es lo de ahora. No se retiró; míralo y vuelve a hacerlo.'
        : `Cambió mientras la mirabas, y no pude releerla (${r.error}). No se retiró.` });
    return dice ? { ok: true, dice } : undefined;
}

/** De mentira: no toca nada, dice qué haría (el catálogo y el ensayo). Con `cambio`, la primera vez que se manda
 *  responde como si hubiera cambiado mientras se miraba (409), y al releer trae la misma con otro resumen. */
export function hacerDeEnsayo(o: { cambio?: boolean; decir?: (texto: string) => void; elegirFecha?: (titulo: string) => Promise<string | undefined>; pausa?: number;
    confirmar?: (c: Confirmacion) => Promise<boolean>; motivo?: Hacer['motivo'] } = {}): Hacer {
    let cambio = !!o.cambio;
    /** las pausas de mentira, para que se vea lo que está en curso; `pausa` las escala (0, ninguna: la prueba no espera) */
    const dormir = (ms: number) => new Promise(r => setTimeout(r, ms * (o.pausa ?? 1)));
    const decir = o.decir ?? ((t: string) => { void import('./ui').then(ui => ui.estado(t, 6000)); });
    /** lo cambiado desde la barra en el ensayo, por tarea: la de mentira lo muestra al releerse (solo la fecha) */
    const cambios = new Map<string, { tarea: Partial<cli.JsonTarea> }>();
    const entregas = new Map<string, cli.JsonEntregable>();
    return {
        async contestar(e, c, s) {
            await dormir(900);
            if (cambio) { cambio = false; return { ok: false, error: 'cambió desde que se leyó', cambio: true }; }
            const [b] = eleccion(c, s);
            if (b.opciones[0] === AHORA_NO) return { ok: true, dice: `(ensayo) la dejaría para después, hasta mañana a primera hora: no se hizo nada` };
            const que = c.clase === 'en-vivo' ? JSON.stringify(respuestasEnVivo(e, c, s)) : b.opciones.length ? b.opciones.join(', ') : `«${b.texto}»`;
            return { ok: true, dice: `(ensayo) contestaría ${e.direccion} con ${que}${s.registrar?.si ? ` y le pediría su entrada a ${s.registrar.a}` : ''}: no se hizo nada` };
        },
        async retirar(e, motivo) {
            await dormir(600);
            if (cambio) { cambio = false; return { ok: false, error: 'cambió desde que se leyó', cambio: true }; }
            return { ok: true, dice: `(ensayo) retiraría ${e.direccion}, sin elegir nada: «${motivo}». No se hizo nada` };
        },
        motivo: o.motivo ?? preguntarMotivo,
        async entregable(e, material) {
            await dormir(500);
            const x = entregas.get(material) ?? entregablesDeMuestra()[material];
            return x ? { ok: true, datos: x } : { ok: true, datos: { direccion: material, titulo: '', campos: [], version: '', solo_lectura: '', url: '', nota: '' } };
        },
        // en el ensayo, lo corregido se ve guardado hasta recargar: no toca nada
        async editar(e, material, campos) {
            await dormir(700);
            if (cambio) { cambio = false; return { ok: false, error: 'cambió desde que se abrió', cambio: true }; }
            const antes = entregas.get(material) ?? entregablesDeMuestra()[material];
            const datos = { ...antes, version: `${antes.version}+`, campos: antes.campos.map(k => ({ ...k, valor: campos[k.clave] ?? k.valor })) };
            entregas.set(material, datos);
            return { ok: true, datos: { material: { direccion: material, version: datos.version }, version: String(e.campos?.version ?? ''), dice: 'guardado', nota: 'ensayo: no se guardó nada' } };
        },
        registrar: async () => ({ a: 'hilo:Registro', ayuda: 'si es una regla que vale para más de un caso' }),
        paraElAgente: true,
        async alAgente(e, c, lineas) {
            await dormir(600);
            const aviso = lineas.some(l => l.startsWith(`${MARCAS_AGENTE.ya}:`)) ? ', con un aviso para que lo atienda ya' : '';
            return { ok: true, dice: `(ensayo) dejaría en ${e.direccion} ${lineas.map(x => `«${x}»`).join(' y ')}, que le llega ${aQuien(c.agente)}${aviso}: no se hizo nada` };
        },
        async releer(e) {
            await dormir(400);
            return { ...e, resumen: `${e.resumen} (cambió: alguien la editó mientras la mirabas)`,
                campos: { ...(e.campos ?? {}), ...(e.campos?.secciones ? { secciones: { ...(e.campos.secciones as object),
                    resumen: `${String((e.campos.secciones as Record<string, string>).resumen ?? '')} **Nuevo:** la feria pidió que salga antes del 1 de diciembre.` } } : {}) } };
        },
        async feedback(e, que, texto) {
            await dormir(400);
            return { ok: true, dice: `(ensayo) anotaría en ${e.direccion} «${FEEDBACK.find(x => x.que === que)?.nombre}${texto ? `: ${texto}` : ''}»: no se hizo nada` };
        },
        async completar(e, parcial) {
            const suya = e.clase === 'decide' ? (e.campos?.tarea as { direccion?: string } | undefined)?.direccion : undefined;
            if (suya) {
                await dormir(300);
                const m = detallesDeMuestra()[suya];
                return m ? { tarea_entera: m.tarea, ...m.proyecto ? { proyecto_ficha: m.proyecto } : {}, ...m.otras ? { otras: m.otras } : {} } : undefined;
            }
            if (e.tipo !== 'tarea') return undefined;
            // la tarea, al rato; su proyecto y las otras del proyecto, un rato después (como de verdad)
            await dormir(300);
            const m = detallesDeMuestra()[e.direccion.replace(/@[\w-]+$/, '')]
                ?? { tarea: { id: numeroDe(e.direccion), titulo: e.titulo, estado: 'activa', historia: [{ fecha: e.desde.slice(0, 10), tipo: 'creada', texto: 'a mano' }] } };
            const { proyecto, otras, ...leida } = m;
            // lo hecho desde la barra en el ensayo: la tarea de mentira lo muestra, con su línea en la historia; y su
            // propuesta, la de la espera (como en el modelo, mover la fecha no la contesta)
            const t = { avance: String(e.campos?.avance ?? ''), ...leida.tarea, ...cambios.get(e.direccion)?.tarea };
            const tarea = { ...leida, tarea: t };
            parcial?.(tarea);
            await dormir(400);
            return { ...tarea, ficha_tarea: fichaDeMuestra(t), proveedor: 'tareas', ...(proyecto ? { proyecto_ficha: proyecto } : {}), ...(otras ? { otras } : {}) };
        },
        async accionTarea(e, k) {
            const a = (e.campos?.ficha_tarea as cli.JsonPagina | undefined)?.acciones?.[k];
            if (!a) return { ok: false, error: 'todavía no llegan las acciones de la tarea' };
            const antes = { ...(e.campos?.tarea as cli.JsonTarea), ...cambios.get(e.direccion)?.tarea };
            const linea = (tipo: string, texto: string): cli.JsonCambio => ({ fecha: new Date().toLocaleDateString('sv'), hora: new Date().toTimeString().slice(0, 5), tipo, texto });
            // la fecha: la lista de siempre, de verdad (no toca nada); lo demás, dice qué haría
            if (a.rol === 'fecha') {
                const f = await (o.elegirFecha ?? (async (titulo: string) => (await import('../vistas/dashboard/tareas')).elegirFecha(titulo)))(e.titulo);
                if (!f) return undefined;
                await dormir(500);
                cambios.set(e.direccion, { tarea: { vence: f, version: `${antes.version ?? 'v'}+`, historia: [...antes.historia ?? [], linea('mover', `${antes.vence ?? ''} → ${f}`.trim())] } });
                decir(`(ensayo) movería ${e.direccion} al ${f}, por la acción de rol «fecha» de su proveedor: no se hizo nada`);
                return { ok: true, dice: `nueva fecha: ${f}` };
            }
            await dormir(400);
            const dice = `(ensayo) correría «${a.nombre}»: no se hizo nada`;
            cambios.set(e.direccion, { tarea: { ...cambios.get(e.direccion)?.tarea, historia: [...antes.historia ?? [], linea('nota', dice)] } });
            decir(`${dice} en ${e.direccion}`);
            return { ok: true, dice: `(ensayo) ${a.nombre}` };
        },
        conversar(e) { decir(`(ensayo) abriría la instrucción con ${e.direccion} como contexto`); },
        ir(direccion) { decir(`(ensayo) iría a ${direccion}`); },
        // la pregunta de lo que destruye, de verdad (no toca nada): así se ve; la prueba pasa la suya
        confirmar: o.confirmar ?? (p => HACER.confirmar!(p)),
    };
}
