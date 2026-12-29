// La fila de una tarea, la misma en todas las listas que muestran tareas: la pestaña «tareas», las de un correo, el
// detalle de un proyecto, táctica y la pestaña de un proveedor. Es un ítem (componentes/item.ts), como un hilo en la
// barra, y dice lo suyo con las mismas piezas (componentes/senales.ts, componentes/gramatica.ts):
//
//   ┌ inicio ──────────────────────────────┬ texto ─────────────────────────────┬ fin ──────────────────────┐
//   │ prioridad · estado · código · proyecto│ [lo que dejó] [→ otra persona] texto│ [estrella] fecha [│ … ⋯] │
//   └───────────────────────────────────────┴────────────────────────────────────┴───────────────────────────┘
//
// · la prioridad, un círculo chico (la urgente, lleno en rojo); el estado, uno grande: si un hilo la tiene en sus
//   manos, el de ese hilo (componentes/trabajo.ts), y debajo del texto lo dice con su nombre («en curso en Faro», «terminó:
//   revisa · Faro»); un clic en cualquiera de los dos lo abre. Si no, te espera (un agente dejó algo para decidir), un aro.
//   Sin estado, la ranura vacía.
// · el código y el proyecto, en ranuras de texto (alinean como columnas); el proyecto, un clic lo abre en proyectos.
// · el texto en una línea, cortado con «…» (entero al pasar el mouse); antes, la palabra de lo que dejó el agente
//   («pregunta», «preparado») y el responsable si no es la persona.
// · al final, la estrella (un aro con un punto: señalada) y la fecha, en rojo si venció; al pasar el mouse, lo de
//   todos los días (la estrella, otra fecha, compartir, la instrucción, hecha) y el ⋯ con todo lo demás.
//
// Las piezas (piezasTarea) son las mismas en la tabla de «tareas» (tabla-tareas.ts);
// también sus datos para la vista (datosFila: el filtro, el orden, la búsqueda).
//
// Un clic en la fila abre su ficha (o la lleva a su hilo, si no tiene); ⌘-clic, a su hilo. Las acciones las atiende
// PantallaTareas (tareas.ts); los filtros y el orden de «tareas», vista.ts, con los `data-*` que lleva la fila.

import { item, type Accion, type Pieza, type Tono } from '../../componentes/item';
import * as S from '../../componentes/senales';
import { haceTrabajo, piezaTrabajo, senalTrabajo } from '../../componentes/trabajo';
import { esc, limpiarMd, normalizar } from '../../estilo';
import { modelo } from '../../modelo';
import { I } from '../../web/iconos';
import { diaCorto } from '../../web/dias';
import { type Pendiente, delaPersona, deSuUnidad, esMia, esMiNombre, esUrgenteMia, fueraDe, grupoDe, respDe } from './dia';
import { diasA } from './espera';
import { type DeProyecto, productosEnFila } from './filtros-tarea';

/** El proyecto de una tarea, para su columna: su nombre entero (el globo), el corto (la columna) y su ruta. */
export interface ProyectoDeFila { nombre: string; corto: string; ruta: string }

export interface OpcionesFila {
    /** la columna del proyecto: `undefined`, la lista no la lleva (la de un proyecto); `null`, no tiene */
    proyecto?: ProyectoDeFila | null;
    /** espera una decisión (lo que dejó un agente, con ficha) */
    rev?: boolean;
    /** el color de la palabra de lo que dejó (las pestañas de un proveedor traen el suyo) */
    color?: string;
    /** un ítem de la pestaña de un proveedor (un feed): se lee en su ficha y nada más; sin código ni acciones */
    lectura?: boolean;
    /** en un feed: la lista dice prioridad o quién dejó algo (`de`), y cada fila lleva sus dos ranuras: la prioridad (el
     *  círculo de siempre, en su color) y «tuya» (lo que se mandó la persona, el ícono de persona en el acento) */
    marcas?: boolean;
}

const tonoAvance: Record<string, Tono> = { preparado: 'exito', cerrar: 'acento', pregunta: 'atencion', choca: 'peligro' };
export const NOMBRE_PRI = ['urgente', 'alta', 'media', 'baja'];

/** La fecha de una tarea, como la meta de su fila: lo vencido en rojo, hoy y mañana en el color de cuidado. */
export function fecha(dias: number | null): Pieza | undefined {
    if (dias === null) return undefined;
    if (dias < 0) return { texto: `${dias}d`, tono: 'peligro', ayuda: `venció hace ${-dias} día${dias === -1 ? '' : 's'}` };
    if (dias === 0) return { texto: 'hoy', tono: 'atencion', ayuda: 'vence hoy' };
    if (dias === 1) return { texto: 'mañana', tono: 'atencion', ayuda: 'vence mañana' };
    return { texto: `${dias}d`, ayuda: `vence en ${dias} días` };
}

/** AAAA-MM-DD de un día, en la hora de aquí. */
export const iso = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Las fechas de siempre para mover una tarea, contadas desde `ahora`: hoy, mañana, pasado mañana, el próximo lunes (el
 *  de la semana que viene, si hoy es lunes), en una semana y fin de mes. Las ofrecen elegirFecha (tareas.ts) y «tareas». Al
 *  mediodía, para que un cambio de hora no las corra de día. */
export function fechasDeSiempre(ahora = Date.now()) {
    const hoy = new Date(ahora); hoy.setHours(12, 0, 0, 0);
    const en = (n: number) => { const d = new Date(hoy); d.setDate(d.getDate() + n); return d; };
    return {
        hoy, manana: en(1), pasado: en(2), lunes: en(((8 - hoy.getDay()) % 7) || 7), semana: en(7),
        finDeMes: new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0, 12),
    };
}

/** Lo que lleva cada acción de la fila de una tarea (`data-valor`): [proveedor, id, ref], en JSON. */
export const valorDe = (p: Pendiente): string => JSON.stringify([p.fila.proveedor, p.fila.id || p.ref, p.ref]);

/** Posponer una tarea, al pasar el mouse: no se muestra hasta otro día, y cuándo vence no cambia (tareas.ts, `posponer`, con su
 *  `valor`). El mismo en las listas de tareas y en las filas de Táctica (que lo atiende como `tactica-posponer`: relee también
 *  lo que espera, y en un ensayo no toca nada). */
export function accionPosponer(valor: string, accion = 'posponer'): Accion {
    return { accion, icono: I.aplazar, datos: { valor }, ayuda: 'posponerla: que no se muestre hasta otro día' };
}

/** De qué nace, si es de cadencia: su ícono, en la tinta de los datos (no es un estado ni una urgencia); `palabra`, también su
 *  nombre. */
function chipClase(clase: string | undefined, palabra: boolean): Pieza | undefined {
    return clase ? { ...(clase === 'cadencia' ? { icono: I.cadencia } : {}), ...(palabra || clase !== 'cadencia' ? { texto: ` ${clase}` } : {}), tono: 'tenue',
        ayuda: `${clase}: nace del ritmo de su proyecto (preparar una sesión, un hito), no de algo que pasó` } : undefined;
}

/** Las dos ranuras de un ítem de un feed (`marcas`): su prioridad, en el círculo y el color de la de una tarea (sin
 *  prioridad, la ranura vacía), y si lo dejó la persona misma, el ícono de persona en el acento. Las mismas en la ficha
 *  de lectura (leer.ts). */
export function marcasLectura(f: { prioridad?: number | null; de?: string }): [Pieza | null, Pieza | null] {
    const n = typeof f.prioridad === 'number' ? f.prioridad : null;
    return [
        n === null ? null : prioridadTarea(n),
        delaPersona(f.de) ? { icono: I.persona, tono: 'acento', ayuda: 'tuya: te la mandaste tú' } : null,
    ];
}

/** La prioridad de una tarea en su círculo chico (la urgente, P0, lleno en rojo), con su globo: «P1 · alta» y, si se
 *  puede cambiar desde su ⋯ (`cambiar`: tiene ficha), cómo. La que subió sola dice por qué (`sube`). */
export function prioridadTarea(n: number | null, cambiar = false, sube?: Pendiente['fila']['sube']): Pieza {
    const como = `${sube ? `\n${porQueSube(sube)}` : ''}${cambiar ? '\ncambiarla: ⋯' : ''}`;
    return n === 0 ? S.urgente(`P0 · urgente${como}`)
        : S.prioridad(n, false, n === null ? 'sin prioridad' : `P${n} · ${NOMBRE_PRI[n] ?? ''}${como}`);
}

/** Por qué subió sola la prioridad de una tarea, para su globo; elegirle una, también P2, la deja fija. */
const porQueSube = (s: NonNullable<Pendiente['fila']['sube']>): string =>
    `subió sola: ${s.por}${s.titulo ? ` (${s.titulo}, ${diaCorto(s.dia)})` : ''}\nen su archivo es P2; la que elijas manda`;

/** Lo que dice una tarea, en piezas, lo mismo en una fila y en una tarjeta («tareas»): su prioridad y su estado (círculos),
 *  lo que va antes del título (lo que dejó un agente, el responsable si no es la persona), lo de todos los días al pasar
 *  el mouse y el ⋯, la estrella y la fecha. */
export function piezasTarea(p: Pendiente, o: { rev?: boolean; color?: string } = {}) {
    const f = p.fila;
    const ficha = !!f.ficha;
    const valor = valorDe(p);
    const dueno = f.dueno ?? '';
    const [palabra] = (f.avance ?? '').split(' ');
    const rev = o.rev ?? (!!p.avance && ficha);

    const n = f.prioridad ?? null;
    const prioridad = prioridadTarea(n, ficha, f.sube);
    const estado = p.trabajo ? { ...senalTrabajo(p.trabajo), hace: haceTrabajo(p.trabajo) }
        : rev ? S.atencion('espera', false, `te espera: ${palabra || 'un agente dejó algo'} para decidir`) : null;

    const prefijo: Pieza[] = [];
    if (rev && palabra) {
        prefijo.push(o.color ? { html: `<span style="color: var(--${esc(o.color)})">${esc(palabra)}</span>` }
            : { texto: palabra.replace(':', ' '), tono: tonoAvance[palabra.replace(/:.*/, '')] ?? 'tenue' });
    }
    // el heredado (el `responsable:` del documento de una casilla, el de la unidad de una tarea), tenue: no lo escribió nadie en ella
    const heredado = f.dueno_de === 'documento' ? ', el de su documento (la casilla no lo dice)'
        : f.dueno_de === 'unidad' ? `, el de su ${f.unidad?.arquetipo ?? 'proyecto'} (la tarea no lo dice)` : '';
    const suUnidad = deSuUnidad(f);
    if (dueno && !esMiNombre(dueno)) prefijo.push({ texto: `→ ${dueno}`, tono: heredado ? 'tenue' : 'remoto',
        ayuda: `responsable: ${dueno}${heredado}${suUnidad ? `\n${suUnidad}` : ''}${ficha ? '\ncambiarlo: ⋯' : ''}` });

    // lo de todos los días, al pasar el mouse; lo demás (prioridad, responsable, acciones del proveedor), en el ⋯
    const v = { valor };
    const acciones: Accion[] = [];
    if (f.cierre) {
        acciones.push({ accion: 'tareas-soltar', icono: I.retomar, datos: { valor: `reabrir|${valor}` }, ayuda: 'reabrirla: no era así, vuelve a estar pendiente' });
        acciones.push({ accion: 'tareas-soltar', icono: I.hecha, datos: { valor: `confirmar|${valor}` }, ayuda: 'confirmar el cierre: es así' });
    } else if (ficha) {
        acciones.push({ accion: 'estrella-tarea', icono: f.estrella ? I.estrella : I.sinEstrella, datos: v,
            ayuda: f.estrella ? 'quitarle la estrella' : 'ponerle estrella: señalarla entre las demás' });
        acciones.push(accionPosponer(valor));
        // asignarla está en el ⋯; aquí, solo si su unidad la lleva otro, y lo dice
        if (suUnidad) acciones.push({ accion: 'asignar-fila', icono: I.persona, tono: f.unidad?.conflicto ? 'atencion' : undefined, datos: v,
            ayuda: `${suUnidad}\nclic: cambiar quién la hace` });
        if (modelo.equipoRemoto) {
            const compartida = !!f.etiquetas?.includes('equipo');
            acciones.push({ accion: 'equipo-tarea', icono: I.compartir, tono: compartida ? 'acento' : undefined, datos: v,
                ayuda: compartida ? 'compartida con el equipo: dejar de compartirla' : 'compartirla con el equipo (verán título, estado y prioridad)' });
        }
    }
    if (!f.cierre) acciones.push({ accion: 'instruccion-fila', icono: I.instruccion, tono: 'agente', datos: v,
        ayuda: 'instrucción: mandársela a su hilo, a uno nuevo, a otro o a un agente' });
    if (f.cierre) { /* las suyas, arriba */ } else if (ficha) acciones.push({ accion: 'hecha-fila', icono: I.hecha, datos: v, ayuda: 'marcarla hecha' });
    else if (!f.proveedor) acciones.push({ accion: 'hecha-vineta', icono: I.hecha, datos: { valor: JSON.stringify([p.ref, p.texto]) }, ayuda: 'marcarla hecha: [ ] → [x] en su documento' });
    const menu: Accion = ficha ? { accion: 'menu-tarea', icono: I.menu, datos: v, ayuda: 'más: prioridad, responsable, lo que trae su proveedor' }
        : { accion: 'menu-vineta', icono: I.menu, datos: { valor: JSON.stringify([p.ref, p.texto, p.hilo, dueno]) }, ayuda: 'más' };

    return {
        valor, rev, texto: limpiarMd(p.texto), prioridad, estado,
        // qué hilo la tiene, en palabras; abre el hilo
        trabajo: p.trabajo ? piezaTrabajo(p.trabajo) : undefined,
        prefijo, acciones, menu,
        aviso: f.estrella ? S.estrella('con estrella: la señalaste entre las demás') : undefined,
        meta: f.cierre ? { texto: diaCorto(f.cierre.fecha), tono: 'tenue' as const, ayuda: `se cerró el ${f.cierre.fecha}` } : fecha(p.dias),
        // por qué está en la revisión (lista-tareas.ts): qué se lo impide a un agente, la decisión, sin dueño, o cómo se cerró
        porque: porQueSeRevisa(f),
        // de qué nace, y desde cuándo se muestra si todavía no toca: en una tarjeta, entre sus datos; en una fila, junto al título
        clase: (palabra: boolean) => chipClase(f.clase_tarea, palabra),
        // la que se cerró por deducción sigue en lo mío hasta que alguien lo confirme
        secerro: f.cierre ? { texto: '¿se cerró?', tono: 'atencion' as const, ayuda: 'se cerró por deducción, sin una fuente directa: confírmalo (h) o reábrela' } : undefined,
        algunDia: f.algun_dia ? { texto: 'algún día', tono: 'tenue' as const, ayuda: 'en «algún día»: sin fecha, y nadie la tiene' } : undefined,
        aparece: p.aparece ? { icono: I.aplazar, texto: `desde el ${diaCorto(p.aparece)}`, tono: 'acento' as const, ayuda: `pospuesta: toca desde el ${p.aparece}` } : undefined,
        // por qué subió sola su prioridad: «sesión en 3 días» (telar.se_acerca)
        sube: f.sube ? { texto: f.sube.por, tono: 'tenue' as const, ayuda: porQueSube(f.sube) } : undefined,
        // por qué está fuera de formato (dia.ts, `fueraDe`), para decirlo debajo, tenue; undefined si lo cumple
        fuera: motivoFuera(f),
    };
}

/** Una tarea abierta que no dice quién la hace, y no es de la persona. */
export const sinDueno = (f: Pendiente['fila']): boolean => !!f.ficha && !f.cierre && !f.dueno?.trim() && !esMia(f);

/** Por qué está una tarea en la revisión, en una palabra o dos; undefined si no lo está, o si lo dice su fecha (vencida). */
function porQueSeRevisa(f: Pendiente['fila']): Pieza | undefined {
    // la sección ya dice que se dedujo: aquí, de qué
    if (f.cierre) return { texto: f.cierre.razon.replace(/^(?:hecha: *)?inferida: */i, ''), ayuda: `se cerró por deducción, sin una fuente directa: ${f.cierre.razon}` };
    if (esMia(f) && f.decision) return { texto: 'espera tu decisión', tono: 'atencion', ayuda: f.decision };
    if (esMia(f) && f.impedimento) {
        const cual = f.impedimento.split('·')[0].trim();
        return { texto: cual === 'solo-ella' ? 'solo tú' : cual, tono: 'atencion', ayuda: `por qué no la hace un agente: ${f.impedimento}` };
    }
    return sinDueno(f) ? { texto: 'sin dueño', tono: 'atencion', ayuda: 'no dice quién la hace: asignarla (a)' } : undefined;
}

/** El motivo de una fila fuera de formato, como un dato de su pie (tenue), con su globo; undefined si cumple el formato. */
function motivoFuera(f: Pendiente['fila']): Pieza | undefined {
    const motivo = fueraDe(f);
    return motivo ? { texto: motivo, tono: 'tenue', ayuda: `fuera de formato: ${motivo}\nuna casilla dice de quién es `
        + '(«- [ ] @Nombre Apellido: qué hacer», o el `responsable:` de su documento) y no copia una tarea' } : undefined;
}

/** Lo que lleva cada fila de tarea en sus `data-*` para que la lista la filtre, la busque y la ordene (vista.ts,
 *  `aplicarTareas`): el mundo, el área y el estado de su proyecto (`de`, si la lista filtra por ellos), el responsable, si espera una decisión, los días, si está en curso, el texto buscable, la
 *  prioridad, la estrella, el tamaño, la clase, si está pospuesta y en cuántos días le toca (`desde`), su lugar en el orden de fábrica (`orden`: la urgencia, o el que se le dé) y lo que
 *  ordena cada opción del menú de orden. El `valor` es [proveedor, id, ref]. La misma en la fila y en la tarjeta. */
export function datosFila(p: Pendiente, o: { proyecto?: ProyectoDeFila | null; rev?: boolean; orden?: number; tamano?: string; de?: DeProyecto } = {}): Record<string, string> {
    const f = p.fila;
    const ficha = !!f.ficha;
    const dueno = f.dueno ?? '';
    const rev = o.rev ?? (!!p.avance && ficha);
    const texto = limpiarMd(p.texto);
    const proy = o.proyecto ? o.proyecto.corto : '';
    const buscable = normalizar([p.ref, p.texto, p.hilo, f.ruta ?? '', f.proyecto ?? '', o.proyecto?.nombre ?? '', f.avance ?? '', dueno].join(' '));
    return {
        valor: valorDe(p), mundo: f.mundo ?? '', dueno, mia: esMia(f) ? '1' : '0', fuera: fueraDe(f) ? '1' : '0', ...f.algun_dia ? { algundia: '1' } : {},
        rev: rev ? '1' : '0', dias: p.dias === null ? '' : String(p.dias), encurso: p.enCurso ? '1' : '0', texto: buscable,
        pri: f.prioridad === undefined || f.prioridad === null ? '' : String(f.prioridad),
        estrella: f.estrella ? '1' : '0', est: f.estrella ? 'a' : '', orden: String(o.orden ?? p.urgencia), ref: p.ref,
        alfa: normalizar(texto), proy: normalizar(proy), resp: respDe(f),
        tamano: o.tamano ?? f.tamano ?? '', clase: f.clase_tarea || 'contingencia', grupo: grupoDe(f), proxima: p.aparece ? '1' : '0', ...p.aparece ? { desde: String(diasA(p.aparece) ?? '') } : {},
        // lo que ordena las columnas de la tabla (tabla-tareas.ts): la rápida antes que la larga, y el hilo que la trabaja
        tipo: o.de?.tipo ?? '', ordtam: { rapida: '1', larga: '2' }[o.tamano ?? f.tamano ?? ''] ?? '', hilo: p.trabajo ? normalizar(p.trabajo.hilo) : '',
        ...o.de ? { area: o.de.area, estadoproy: o.de.estado, producto: productosEnFila(o.de) } : {},
        ...f.cierre ? { cierre: '1' } : esUrgenteMia(f) ? { urgente: '1' } : {}, ...sinDueno(f) ? { sindueno: '1' } : {},
    };
}

/** La fila de una tarea, en HTML. */
export function filaTarea(p: Pendiente, o: OpcionesFila = {}): string {
    const f = p.fila;
    const ficha = !!f.ficha;
    const { valor, rev, texto, prioridad, estado, prefijo, acciones, menu, aviso, meta, clase, sube, aparece, algunDia, trabajo } = piezasTarea(p, o);

    // con ficha, el clic la abre; sin ella, la lleva al hilo de su proyecto (o abre uno)
    const accion = ficha || o.lectura ? 'tarea' : 'pendiente';
    const ayudaClic = o.lectura ? 'clic: leerlo' : ficha ? 'clic: leerla y decidir' : p.hilo ? `clic: llevarla a «${p.hilo}»` : 'clic: abrir un hilo donde trabajarla';

    const codigo: Pieza = { texto: ficha || f.proveedor ? p.ref : '', ancho: 5, tono: 'tenue' };
    const inicio: (Pieza | null)[] = [prioridad, estado, codigo];
    if (o.proyecto !== undefined) {
        const pr = o.proyecto;
        inicio.push(pr ? { html: `<span data-accion="proy-ir" data-valor="${esc(pr.ruta)}">${esc(pr.corto)}</span>`, ancho: 14, tono: 'acento',
            ayuda: `${pr.nombre}\nclic: verlo en proyectos` } : { texto: '', ancho: 14 });
    }

    if (o.lectura) {
        return item({ clases: ['tarea'], accion, datos: { valor }, ayuda: `${texto}\n${ayudaClic}`, prefijo, titulo: texto, meta,
            ...(o.marcas ? { inicio: marcasLectura(f) } : {}) });
    }
    return item({
        clases: ['tarea', ...(p.enCurso ? ['encurso'] : [])],
        accion,
        datos: { ...datosFila(p, { proyecto: o.proyecto, rev }), valor: ficha ? valor : p.ref },
        ayuda: `${p.ref} · ${texto}\n${ayudaClic}\n⌘-clic: ${ficha ? 'a su hilo' : 'un hilo nuevo para ella'}`,
        inicio,
        prefijo: [...[clase(false)].filter(x => x !== undefined), ...prefijo],
        titulo: texto,
        debajo: trabajo,
        sufijo: [sube, aparece, algunDia].filter(x => x !== undefined),
        aviso,
        meta,
        acciones,
        menu,
    });
}
