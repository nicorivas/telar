// Que toda tarea que tiene un agente la revise su agente cada día: el cuerpo de «tareas › barrido» (vistas/dashboard/barrido.ts).
// Lo que cuenta como revisada, el orden y los turnos los dice telar (`GET /barrido`, telar.barrido); aquí se cuentan las del mundo
// puesto y se dibujan.
//
//     ◕ Norte  88 de 117 · 40 avanzaron · 41 sin nada que hacer · 7 con una decisión         faltan 29 · 2 turnos más, 18:10
//     ◔ Sur    12 de 41 · …                                                                  faltan 29 · sin turnos hoy
//   buscar ___________
//   ▾ SIN REVISAR HOY  58
//     ● Juntar los comprobantes · Norte                                                      pregunta algo   nunca
//     ◐ Escribir el índice del manual · Sur                                                                  hace 2d
//          nada hoy · falta la lista de plantas · vuelve el 2027-01-04
//   ▸ REVISADAS HOY  100
//
// Arriba, un agente por fila: su círculo se llena con lo revisado, y un clic deja abajo solo las suyas. Abajo, las que faltan, desde
// la que hace más que no se revisa, con su última revisión; un clic en una abre su ficha.

import type { JsonBarrido, JsonBarridoDueno, JsonBarridoTarea } from '../cli';
import { normalizar } from '../estilo';
import { I } from '../web/iconos';
import { barraBuscar } from './buscador';
import { item, type Pieza } from './item';
import { seccion } from './seccion';
import { prioridad, urgente } from './senales';

const DESENLACE = { avanzo: 'avanzó', nada: 'nada hoy', decision: 'planteó una decisión' } as const;
const SIN_DUENO = 'sin decir cuál agente';

/** Un día sin hora es su medianoche de aquí, no la de Londres. */
const instante = (x: string): number => Date.parse(x.length === 10 ? `${x}T00:00` : x);
/** Cuánto hace de su última revisión, corto: «nunca», «hace 3h», «hace 2d». */
export function hace(cuando: string | undefined, ahora: string): string {
    if (!cuando) return 'nunca';
    const min = Math.max(0, Math.round((instante(ahora) - instante(cuando)) / 60000));
    if (min < 60) return min < 2 ? 'recién' : `hace ${min} min`;
    return min < 24 * 60 ? `hace ${Math.floor(min / 60)}h` : `hace ${Math.floor(min / 1440)}d`;
}

/** Las que se ven (las del mundo puesto), con las cuentas de cada agente hechas de nuevo sobre ellas; el que no tiene ninguna no va. */
export function delMundo(d: JsonBarrido, seVe: (m: string | undefined) => boolean): JsonBarrido {
    const tareas = d.tareas.filter(t => seVe(t.mundo));
    const duenos = d.duenos.map((x): JsonBarridoDueno => {
        const suyas = tareas.filter(t => t.dueno === x.dueno), hechas = suyas.filter(t => t.revisada_hoy), faltan = suyas.filter(t => !t.revisada_hoy);
        const con = (que: string) => hechas.filter(t => t.revision?.desenlace === que).length;
        return { ...x, tareas: suyas.length, revisadas: hechas.length, faltan: faltan.length, avanzaron: con('avanzo'), nada: con('nada'), decisiones: con('decision'),
            preguntan: faltan.filter(t => t.pregunta).length, en_curso: faltan.filter(t => t.en_curso).length };
    });
    return { ...d, tareas, duenos: duenos.filter(x => x.tareas) };
}

/** Los turnos que le quedan hoy a un agente, y a qué hora es el próximo. */
function turnos(x: JsonBarridoDueno, hoy: string): string {
    const { periodico, quedan, proximo } = x.turnos;
    if (!periodico) return 'sin periódico';
    const hora = proximo.startsWith(hoy) ? proximo.slice(11, 16) : '';
    return quedan ? `${quedan} ${quedan === 1 ? 'turno' : 'turnos'} más${hora ? `, ${hora}` : ''}` : 'sin más turnos hoy';
}

/** Un agente: cuántas de las suyas se revisaron hoy y en qué terminaron, cuántas faltan y con cuántos turnos. */
export function filaDueno(x: JsonBarridoDueno, hoy: string, elegido = false): string {
    const nombre = x.dueno || SIN_DUENO, van = x.tareas ? x.revisadas / x.tareas : 0;
    const partes = [[x.avanzaron, x.avanzaron === 1 ? 'avanzó' : 'avanzaron'], [x.nada, 'sin nada que hacer'], [x.decisiones, 'con una decisión'], [x.en_curso, 'en curso'],
        [x.preguntan, x.preguntan === 1 ? 'pregunta algo en una nota' : 'preguntan algo en una nota']] as const;
    const debajo = partes.filter(([n]) => n).map(([n, que]) => `${n} ${que}`).join(' · ');
    // faltan y ya no hay con qué: ningún turno, ni una tanda andando
    const corto = x.faltan > 0 && !x.turnos.quedan && !x.en_curso;
    const meta: Pieza = { texto: `${x.faltan ? `faltan ${x.faltan}` : 'todas'} · ${turnos(x, hoy)}`, ...corto ? { tono: 'atencion' as const } : {},
        ayuda: x.turnos.falla || (x.turnos.periodico ? `sus turnos los da el periódico ${x.turnos.periodico}` : 'ningún periódico manda «/barrido» con su nombre: telar barrido --help') };
    return item({
        clases: ['barrido-dueno'], accion: 'barrido-dueno', id: x.dueno, datos: { valor: x.dueno }, activa: elegido,
        ayuda: `${nombre}: ${x.revisadas} de ${x.tareas} revisadas hoy\nclic: ${elegido ? 'ver las de todos' : 'ver solo las suyas'}`,
        inicio: [{ circulo: { lleno: van }, tono: x.faltan ? 'agente' : 'exito', ayuda: `${x.revisadas} de ${x.tareas} revisadas hoy` }],
        titulo: nombre, sufijo: [{ texto: `${x.revisadas} de ${x.tareas}`, tono: 'tenue' }], ...debajo ? { debajo: { texto: debajo, ayuda: debajo } } : {}, meta,
    });
}

/** En qué terminó su última revisión, en una línea; '' si nunca. */
export function ultima(t: JsonBarridoTarea): string {
    const r = t.revision;
    return !r ? '' : [DESENLACE[r.desenlace] ?? r.desenlace, r.texto, r.vuelve && `vuelve el ${r.vuelve}`].filter(Boolean).join(' · ');
}

/** Una tarea: su prioridad, de quién es, en qué terminó su última revisión y hace cuánto. */
export function filaTarea(t: JsonBarridoTarea, d: JsonBarrido): string {
    const dice = ultima(t), vencida = !!t.vence && t.vence < d.hoy;
    return item({
        clases: ['barrido-tarea'], accion: 'barrido-abrir', id: t.direccion, datos: { valor: t.direccion },
        ayuda: `${t.titulo}\n${t.id} · ${t.dueno || SIN_DUENO}${dice ? `\n${dice}` : ''}\nclic: abrir su ficha`,
        inicio: [t.prioridad === 0 ? urgente('urgente') : prioridad(t.prioridad, false, `prioridad ${t.prioridad}`)],
        titulo: t.titulo, sufijo: [{ texto: `· ${t.dueno || SIN_DUENO}`, tono: 'tenue' }], ...dice ? { debajo: { texto: dice, ayuda: dice } } : {},
        aviso: [
            ...t.en_curso && !t.revisada_hoy ? [{ texto: 'en curso', tono: 'trabajando' as const, ayuda: 'la tomó una tanda que está andando' }] : [],
            ...t.pregunta ? [{ texto: 'pregunta algo', tono: 'atencion' as const, ayuda: `su última nota pregunta algo, y va primero en la próxima tanda: ${t.pregunta}` }] : [],
            ...vencida ? [{ texto: 'vencida', tono: 'peligro' as const, ayuda: `vencía el ${t.vence}` }] : [],
        ],
        meta: { texto: hace(t.revision?.cuando, d.ahora), ...t.revision ? {} : { tono: 'atencion' as const }, ayuda: t.revision ? `revisada el ${t.revision.cuando}` : 'nunca revisada' },
    });
}

export interface Vista {
    q?: string;
    /** solo las de ese agente; undefined, las de todos */
    dueno?: string;
    abierta?: (clave: string, porDefecto: boolean) => boolean;
}

const calza = (t: JsonBarridoTarea, q: string): boolean => {
    const b = normalizar([t.id, t.titulo, t.dueno, ultima(t)].join(' '));
    return normalizar(q).split(/\s+/).filter(Boolean).every(p => b.includes(p));
};

/** Las secciones, con lo que calza: lo que cambia al buscar, elegir un agente o plegar. */
export function lista(d: JsonBarrido, v: Vista = {}): string {
    if (!d.tareas.length) return '<div class="vacio">ninguna tarea abierta la tiene un agente</div>';
    const visibles = d.tareas.filter(t => (v.dueno === undefined || t.dueno === v.dueno) && calza(t, v.q ?? ''));
    if (!visibles.length) return '<div class="vacio">nada calza</div>';
    const grupo = (clave: string, titulo: string, ayuda: string, suyas: JsonBarridoTarea[], abierta: boolean) => (!suyas.length ? ''
        : `<div class="grupo-barrido" data-grupo="${clave}">` + seccion({ clave, titulo, cuenta: suyas.length, ayuda,
            abierta: !!v.q?.trim() || (v.abierta?.(clave, abierta) ?? abierta), filas: () => suyas.map(t => filaTarea(t, d)).join('') }) + '</div>');
    const faltan = visibles.filter(t => !t.revisada_hoy);
    return (faltan.length ? '' : '<div class="vacio">hoy están todas revisadas</div>')
        + grupo('faltan', 'sin revisar hoy', 'las que su agente no ha revisado hoy, desde la que hace más', faltan, true)
        + grupo('hoy', 'revisadas hoy', 'las que hoy tienen un desenlace', visibles.filter(t => t.revisada_hoy).reverse(), false);
}

export const duenos = (d: JsonBarrido, v: Vista = {}): string => d.duenos.map(x => filaDueno(x, d.hoy, v.dueno === x.dueno)).join('');

/** El cuerpo de la vista: lo que no se pudo leer, los agentes, el buscador y las tareas. */
export function cuerpo(d: JsonBarrido, v: Vista = {}): string {
    return '<div id="barrido" class="lista-tareas lista-barrido a-sangre">'
        + d.fallas.map(f => item({ apagada: true, inicio: [{ icono: I.alerta, tono: 'atencion' }], titulo: f, ayuda: f })).join('')
        + `<div id="barrido-duenos">${duenos(d, v)}</div>`
        + barraBuscar({ id: 'buscar-barrido', claseBarra: 'herram', placeholder: 'tareas de agentes', ayuda: 'buscar en el nombre, el agente y su última revisión · ⎋ borra' })
        + `<div id="barrido-lista">${lista(d, v)}</div></div>`;
}

/** Lo que dice el globo del título. */
export function resumen(d: JsonBarrido): string {
    const hechas = d.tareas.filter(t => t.revisada_hoy).length;
    return `${hechas} de ${d.tareas.length} tareas de agentes revisadas hoy`;
}
