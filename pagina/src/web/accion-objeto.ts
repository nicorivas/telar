// Correr una acción de un objeto (`telar objeto <dirección> <acción>`) desde la página: pedir cada parámetro que lleva, uno
// por ventana (de una lista si se sabe qué valores acepta; si no, escrito), y mandarla sobre la versión que se está mirando.
// La usan el menú de una entidad (web/entidades.ts) y el detalle de la tarea elegida (vistas/dashboard/lado-tarea.ts).

import * as cli from '../cli';
import * as ui from './ui';

export type AccionDeObjeto = NonNullable<cli.JsonObjeto['acciones']>[number];
type OpcionesDe = { valor: string; nombre: string; ayuda?: string }[];

/** Por qué una tarea la tiene que hacer la persona (telar.tipos.tarea, IMPEDIMENTOS): cada categoría, y cómo se dice. */
export const IMPEDIMENTOS: OpcionesDe = [
    { valor: 'acceso', nombre: 'acceso', ayuda: 'un acceso con login' },
    { valor: 'presencia', nombre: 'presencia', ayuda: 'una presencia física' },
    { valor: 'firma', nombre: 'firma', ayuda: 'una firma o una identidad' },
    { valor: 'pago', nombre: 'pago', ayuda: 'un pago' },
    { valor: 'solo-ella', nombre: 'solo tú', ayuda: 'alguien que solo te acepta a ti' },
    { valor: 'herramienta', nombre: 'herramienta', ayuda: 'una herramienta que falta' },
];

/** Lo que acepta un parámetro cuando telar no lo dice con la acción: «<tipo>.<acción>.<parámetro>». */
const OPCIONES: Record<string, OpcionesDe> = {
    'tarea.pasar.impedimento': IMPEDIMENTOS,
    'tarea.cerrar.como': [{ valor: 'hecha', nombre: 'hecha' }, { valor: 'caduca', nombre: 'caducó' }, { valor: 'descartada', nombre: 'descartada' }],
};
/** Lo que se pregunta por un parámetro, en palabras; sin esto, su nombre. */
const PIDE: Record<string, string> = {
    'tarea.pasar.impedimento': 'qué impide que la haga un agente',
    'tarea.pasar.detalle': 'cuál, exactamente: la cuenta, el papel, el monto…',
    'tarea.pasar.preparado': 'lo que queda listo para hacerla (va a su contexto; puede ir vacío)',
    'tarea.anotar.texto': 'la nota: queda en su historia',
    'tarea.responder.texto': 'tu respuesta: queda en su historia',
    'tarea.esperar.quien': 'a quién espera (vacío: vuelve a ser tuya)',
    'rutina.marcar.dia': 'qué día se hizo, AAAA-MM-DD (vacío: hoy)',
    'rutina.saltar.periodo': 'qué periodo no se hace',
    'rutina.saltar.razon': 'por qué no se hace: queda en su historia, y no cuenta como atraso',
    'rutina.pausar.razon': 'por qué se pausa (puede ir vacío)',
    'rutina.reanudar.nota': 'algo que anotar en su historia (puede ir vacío)',
    'rutina.preparar.dueno': 'quién hace la tarea (vacío: tú)',
    'rutina.editar.cada': 'cada cuánto: día hábil, lunes, 14 días, semana, mes, trimestre (rige desde hoy)',
    'rutina.editar.quien': 'quién la hace: yo, un nombre, agente:<nombre>',
    'rutina.editar.prueba': 'con qué se sabe que se hizo: archivo planes/{fecha}*.md, linea bitacora.md, resultado <vista>, tarea #etiqueta',
    'tarea.esperar.nota': 'qué se espera (puede ir vacío)',
};

/** Los parámetros de una acción, preguntados uno a uno; undefined si se canceló alguno. */
export async function pedirParametros(o: Pick<cli.JsonObjeto, 'tipo' | 'titulo' | 'direccion'>, a: AccionDeObjeto): Promise<Record<string, string> | undefined> {
    const params: Record<string, string> = {};
    const titulo = `${o.titulo || o.direccion} · ${a.nombre}`;
    for (const [nombre, defecto] of Object.entries(a.params ?? {})) {
        const clave = `${o.tipo}.${a.nombre}.${nombre}`;
        const opciones: OpcionesDe | undefined = a.opciones?.[nombre]?.length ? a.opciones[nombre] : OPCIONES[clave];
        if (opciones) {
            const elegida = await ui.elegir(opciones.map(x => ({ label: x.nombre, description: x.ayuda ?? (x.valor === x.nombre ? '' : x.valor), valor: x.valor })),
                { titulo: `${titulo}: ${PIDE[clave] ?? nombre}` });
            if (!elegida) return undefined;
            params[nombre] = elegida.valor;
            continue;
        }
        const v = await ui.campo({ titulo, ayuda: PIDE[clave] ?? (defecto ? `${nombre}: ${defecto}` : nombre), valor: defecto });
        if (v === undefined) return undefined;
        params[nombre] = v;
    }
    return params;
}

/** Pedir lo que lleva la acción y correrla: true si se hizo, false si telar dijo que no (y se avisó por qué), undefined si
 *  se canceló. */
export async function correrDeObjeto(o: cli.JsonObjeto, a: AccionDeObjeto): Promise<boolean | undefined> {
    const params = await pedirParametros(o, a);
    if (!params) return undefined;
    const r = await cli.accionObjeto(o.direccion, a.nombre, params, o.version ?? '');
    if (!r.datos) { void ui.falla(`telar: ${r.error ?? `no pude: ${a.nombre}`}`); return false; }
    ui.estado(String((r.datos as { resultado?: { texto?: string } }).resultado?.texto ?? `${o.titulo}: ${a.nombre}`), 6000);
    return true;
}
