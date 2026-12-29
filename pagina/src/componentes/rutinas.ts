// Lo que se repite, y si se hizo: el cuerpo de «tareas › rutinas» (vistas/dashboard/rutinas.ts), y las mismas filas con datos de
// juguete en el catálogo (catalogo-rutinas.ts). Solo dibuja lo que dice telar (`GET /rutinas`, telar.rutinas): la cuenta es de
// allá, aquí no se calcula ningún estado.
//
//   buscar ___________
//   ▽ tuyas 12  de otros 2  de agentes 3
//   ▾ ATRASADAS  3
//     ● 👤 Registro de horas · cada viernes                      T84   -7d · hace 3sem
//          falta el viernes 13 y el viernes 20 · prueba: …
//   ▾ TOCA HOY  3 · ▾ ESTA SEMANA  2 · ▾ ESTE MES  1 · ▸ AL DÍA  7 · ▾ SIN PRUEBA DEFINIDA  3
//
// Una sección por estado, y solo las que tienen algo. Al día, en pausa y las que no empiezan van plegadas, con su cuenta: buscando
// o filtrando se abren las que tienen algo que calza. En cada fila: el estado en su círculo, quién la hace, el nombre y cada
// cuánto; a la derecha, la tarea abierta de su edición, para cuándo es y cuándo se hizo. Debajo, lo que hay que saber de ella (qué
// periodos faltan, por qué se saltó o se pausó, por qué no se comprueba) y su prueba. Una saltada no se ve como una hecha: lo dice.

import type { EstadoRutina, JsonRutina, JsonRutinas } from '../cli';
import { normalizar } from '../estilo';
import { I } from '../web/iconos';
import { barraBuscar } from './buscador';
import { filtros } from './filtros';
import { item, pieza, type Pieza } from './item';
import { seccion } from './seccion';

export type Quien = JsonRutina['quien']['tipo'];
export interface Grupo { clave: EstadoRutina; nombre: string; ayuda: string; abierta: boolean }
export const GRUPOS: Grupo[] = [
    { clave: 'atrasada', nombre: 'atrasadas', ayuda: 'terminó su plazo y no hay prueba de que se hizo', abierta: true },
    { clave: 'hoy', nombre: 'toca hoy', ayuda: 'toca hoy y todavía no está su prueba', abierta: true },
    { clave: 'semana', nombre: 'esta semana', ayuda: 'toca antes del domingo, o durante esta semana', abierta: true },
    { clave: 'mes', nombre: 'este mes', ayuda: 'una vez al mes: está a tiempo hasta que termine', abierta: true },
    { clave: 'trimestre', nombre: 'este trimestre', ayuda: 'una vez al trimestre: está a tiempo hasta que termine', abierta: true },
    { clave: 'aldia', nombre: 'al día', ayuda: 'está su prueba, o se saltó con su razón', abierta: false },
    { clave: 'sinprueba', nombre: 'sin prueba definida', ayuda: 'no dice con qué se sabe que se hizo: se marca a mano, y no se cuenta como atrasada', abierta: true },
    { clave: 'sincomprobar', nombre: 'su prueba no se comprueba', ayuda: 'telar no puede mirar su prueba: no se sabe si se hizo, y no se cuenta como atrasada', abierta: true },
    { clave: 'pausada', nombre: 'en pausa', ayuda: 'no se piden hasta que se reanuden', abierta: false },
    { clave: 'porempezar', nombre: 'todavía no empiezan', ayuda: 'empiezan más adelante (`desde`)', abierta: false },
];
const QUIENES: { clave: Quien; nombre: string; ayuda: string }[] = [
    { clave: 'yo', nombre: 'tuyas', ayuda: 'tuyas: las haces tú' },
    { clave: 'persona', nombre: 'de otros', ayuda: 'de otros: las hace otra persona; su atraso no se cuenta como tuyo' },
    { clave: 'agente', nombre: 'de agentes', ayuda: 'de agentes: las hace un agente' },
];

const alMediodia = (iso: string): number => Date.parse(`${iso}T12:00:00Z`);
/** Los días de `a` a `b` (negativo si `b` es antes). */
export const entre = (a: string, b: string): number => Math.round((alMediodia(b) - alMediodia(a)) / 86400000);
/** Cuánto hace, corto: «hoy», «ayer», «5d», «3sem», «2m». */
export function hace(dias: number): string {
    if (dias <= 0) return 'hoy';
    if (dias === 1) return 'ayer';
    if (dias < 14) return `${dias}d`;
    return dias < 60 ? `${Math.floor(dias / 7)}sem` : `${Math.floor(dias / 30)}m`;
}

/** El estado en su círculo (componentes/senales.ts, la gramática): atrasada, el chico lleno de alerta; toca hoy, el aro de lo
 *  que falta, en el de cuidado; lo que está a tiempo, el mismo aro, tenue; lo que no se sabe, el aro chico tenue; en pausa, su
 *  ícono; al día y por empezar, nada: no hay nada que decir. */
export function piezaEstado(e: EstadoRutina, ayuda: string): Pieza | null {
    if (e === 'atrasada') return { circulo: { tam: 'chico' }, tono: 'peligro', ayuda };
    if (e === 'hoy') return { circulo: { lleno: 0 }, tono: 'atencion', ayuda };
    if (e === 'semana' || e === 'mes' || e === 'trimestre') return { circulo: { lleno: 0 }, tono: 'tenue', ayuda };
    if (e === 'sinprueba' || e === 'sincomprobar') return { circulo: { tam: 'chico', lleno: 0 }, tono: 'tenue', ayuda };
    return e === 'pausada' ? { icono: I.pausa, tono: 'tenue', ayuda } : null;
}

/** Quién la hace: la persona (en el acento), otra (en la tinta de lo ajeno) o un agente. */
function piezaQuien(q: JsonRutina['quien']): Pieza {
    if (q.tipo === 'agente') return { icono: I.agente, tono: 'agente', ayuda: `la hace el agente ${q.nombre}` };
    return { icono: I.persona, tono: q.tipo === 'yo' ? 'acento' : 'remoto', ayuda: q.tipo === 'yo' ? 'la haces tú' : `la hace ${q.nombre}` };
}

/** Cuándo se hizo, corto. Si su prueba no se puede mirar no se sabe, y no se dice «nunca». La de una semana o un mes que sigue corriendo no dice cuánto hace: no se sabe el día. */
function hizo(r: JsonRutina, hoy: string): string {
    const u = r.ultima;
    if (!u) return r.estado === 'sincomprobar' ? 'no se sabe' : 'nunca';
    if (u.dia !== u.hasta && u.hasta >= hoy) return entre(u.dia, u.hasta) > 6 ? 'este mes' : 'esta semana';
    const h = hace(entre(u.hasta, hoy));
    return h === 'hoy' || h === 'ayer' ? h : `hace ${h}`;
}

/** Para cuándo es (lo atrasado en rojo, hoy en el de cuidado; lo que no se pide, sin color) y cuándo se hizo. */
export function meta(r: JsonRutina, hoy: string): Pieza {
    const falta = r.atrasos[0], e = falta ?? r.edicion, sinColor = r.estado === 'sinprueba' || r.estado === 'sincomprobar';
    const dias = e ? entre(hoy, e.estado === 'futura' ? e.toca : e.vence) : 0;
    const cuando: Pieza | undefined = !e || r.estado === 'pausada' ? undefined
        : { texto: dias === 0 ? 'hoy' : `${dias}d`, ...sinColor || dias > 0 ? {} : { tono: dias < 0 ? 'peligro' as const : 'atencion' as const } };
    const dice = !e ? '' : falta ? `vencía el ${e.vence}` : e.estado === 'futura' ? `vuelve a tocar el ${e.toca} (${e.nombre})` : `${e.nombre}: hasta el ${e.vence}`;
    const ultima = r.ultima ? `la última, ${r.ultima.nombre}` : r.estado === 'sincomprobar' ? 'no se sabe si se hizo' : 'nunca hecha';
    return { html: (cuando ? `${pieza(cuando, 'item-vence')} · ` : '') + pieza({ texto: hizo(r, hoy) }, 'rutina-hizo'), ayuda: [dice, ultima].filter(Boolean).join(' · ') };
}

const juntar = (xs: string[]): string => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}` : xs[0] ?? '');

/** Lo que hay que saber de una, antes que su prueba: qué falta, por qué no se pide o no se sabe. */
export function porque(r: JsonRutina): string {
    const partes: string[] = [];
    const n = r.atrasos.length;
    if (n) partes.push(`${n === 1 ? 'falta' : 'faltan'} ${n > 3 ? `${n}, desde ${r.atrasos[0].nombre}` : juntar(r.atrasos.map(p => p.nombre))}`);
    if (r.pausada) partes.push(`en pausa desde el ${r.pausada.desde}${r.pausada.razon ? `: ${r.pausada.razon}` : ''}`);
    if (r.saltada) partes.push(`saltada ${r.saltada.nombre}: ${r.saltada.razon}`);
    if (r.estado === 'sincomprobar') partes.push(r.por_que);
    return partes.join(' · ');
}

const prepara = (r: JsonRutina): string => (!r.prepara ? '' : r.prepara.tipo ? `la prepara ${r.prepara.tipo === 'skill' ? 'la skill' : 'el periódico'} ${r.prepara.nombre}` : `la prepara ${r.prepara.nombre}`);

const buscable = (r: JsonRutina): string => normalizar([r.nombre, r.quien.nombre, r.cada_texto, r.prueba_texto, r.prepara?.nombre ?? '', r.repo, r.tarea?.id ?? '', porque(r)].join(' '));

/** Una rutina en su fila. Al pasar el mouse: ver su prueba, crear la tarea de su edición, saltarla y, solo si no dice su prueba,
 *  marcarla hecha. El ⋯ (o el clic derecho) trae todas sus acciones (web/entidades.ts). */
export function fila(r: JsonRutina, hoy: string): string {
    const g = GRUPOS.find(x => x.clave === r.estado) ?? { nombre: r.estado, ayuda: '' }, datos = { valor: r.direccion };
    const sePide = !!r.edicion && !r.pausada && r.edicion.estado !== 'futura';
    const debajo = [porque(r), r.prueba ? `prueba: ${r.prueba_texto}` : 'sin prueba: se marca a mano', prepara(r)].filter(Boolean).join(' · ');
    return item({
        clases: ['rutina'], accion: 'rutina-abrir', id: r.direccion, datos: { ...datos, quien: r.quien.tipo, estado: r.estado },
        ayuda: `${r.nombre} · ${r.cada_texto}\n${g.nombre}: ${g.ayuda}\nclic: abrirla`,
        inicio: [piezaEstado(r.estado, `${g.nombre}: ${g.ayuda}`), piezaQuien(r.quien)],
        titulo: r.nombre, sufijo: [{ texto: `· ${r.cada_texto}`, tono: 'tenue' }], debajo: { texto: debajo, ayuda: debajo },
        aviso: [
            ...r.saltada && r.estado === 'aldia' ? [{ texto: 'saltada', tono: 'atencion' as const, ayuda: `${r.saltada.nombre} no se hizo: ${r.saltada.razon}` }] : [],
            ...r.tarea ? [{ icono: I.hecha, texto: ` ${r.tarea.id}`, ayuda: `la tarea de ${r.edicion?.nombre}: ${r.tarea.titulo}${r.tarea.dueno ? ` (${r.tarea.dueno})` : ''}`,
                hace: { accion: 'rutina-ver', datos: { valor: r.tarea.direccion } } }] : [],
        ],
        meta: meta(r, hoy),
        acciones: [
            ...r.ultima?.ver ? [{ accion: 'rutina-ver', icono: I.ver, ayuda: `ver la última prueba: ${r.ultima.nombre}`, datos: { valor: r.ultima.ver } }] : [],
            ...sePide && !r.tarea ? [{ accion: 'rutina-preparar', icono: I.nuevo, ayuda: `crear la tarea de ${r.edicion!.nombre}`, datos }] : [],
            ...sePide ? [{ accion: 'rutina-saltar', icono: I.ninguno, ayuda: 'saltar un periodo, con su razón: no cuenta como atraso', datos }] : [],
            ...r.marcable ? [{ accion: 'rutina-marcar', icono: I.hecha, ayuda: 'marcarla hecha hoy (no dice con qué se prueba)', datos }] : [],
        ],
        menu: { accion: 'rutina-menu', icono: I.menu, ayuda: 'más: pausarla, cambiar cada cuánto, quién o su prueba', datos },
    });
}

export interface Vista {
    /** el buscador y el filtro de quién que rigen */
    q?: string;
    quien?: Quien | '';
    /** si una sección está abierta (la página lo recuerda); buscando o filtrando se abren todas las que tienen algo */
    abierta?: (clave: string, porDefecto: boolean) => boolean;
}

export const calza = (r: JsonRutina, q: string): boolean => { const b = buscable(r); return normalizar(q).split(/\s+/).filter(Boolean).every(p => b.includes(p)); };

/** Las secciones, con lo que calza: lo único que cambia al buscar, filtrar o plegar. */
export function lista(d: JsonRutinas, v: Vista = {}): string {
    const acota = !!v.quien || !!v.q?.trim();
    const visibles = d.rutinas.filter(r => (!v.quien || r.quien.tipo === v.quien) && calza(r, v.q ?? ''));
    if (!d.rutinas.length) {
        return `<div class="vacio">${d.declaraciones.length ? 'no hay ninguna rutina escrita' : 'ningún repositorio declara sus rutinas (.telar/rutinas.yaml)'}</div>`;
    }
    if (!visibles.length) return '<div class="vacio">nada calza</div>';
    return GRUPOS.map(g => {
        const suyas = visibles.filter(r => r.estado === g.clave);
        return !suyas.length ? '' : `<div class="grupo-rutinas" data-estado="${g.clave}">` + seccion({ clave: g.clave, titulo: g.nombre, cuenta: suyas.length,
            abierta: acota || (v.abierta?.(g.clave, g.abierta) ?? g.abierta), ayuda: g.ayuda, filas: () => suyas.map(r => fila(r, d.hoy)).join('') }) + '</div>';
    }).join('');
}

/** Cuántas quedarían con cada quién, con lo buscado. */
export const cuentas = (d: JsonRutinas, q = ''): Record<Quien, number> => {
    const n = (t: Quien) => d.rutinas.filter(r => r.quien.tipo === t && calza(r, q)).length;
    return { yo: n('yo'), persona: n('persona'), agente: n('agente') };
};

/** El cuerpo de la vista: lo que no se pudo leer, el buscador, el filtro de quién y las secciones. */
export function cuerpo(d: JsonRutinas, v: Vista = {}): string {
    const n = cuentas(d, v.q);
    return '<div id="rutinas" class="lista-tareas lista-rutinas a-sangre">'
        + barraBuscar({ id: 'buscar-rutinas', claseBarra: 'herram', placeholder: 'rutinas', ayuda: 'buscar en el nombre, quién, la prueba y lo que la prepara · ⎋ borra' })
        + filtros({ accion: 'rutinas-filtro', grupos: [{ clave: 'quien', nombre: 'quién', activa: v.quien ?? '', opciones: QUIENES.map(o => ({ ...o, cuenta: n[o.clave] })) }] })
        + d.fallas.map(f => item({ apagada: true, inicio: [{ icono: I.alerta, tono: 'atencion' }], titulo: f, ayuda: f })).join('')
        + `<div id="rutinas-lista">${lista(d, v)}</div></div>`;
}

/** Lo que dice el globo del título. */
export function resumen(d: JsonRutinas): string {
    const n = (e: EstadoRutina) => d.rutinas.filter(r => r.estado === e).length;
    return `${d.rutinas.length} rutinas · tuyas, ${d.atrasadas} ${d.atrasadas === 1 ? 'atrasada' : 'atrasadas'} · ${n('hoy')} tocan hoy · ${n('sinprueba')} sin prueba definida`;
}
