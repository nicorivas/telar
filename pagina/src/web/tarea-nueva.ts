// Una tarea nueva desde la página. Un repositorio puede exigir que diga quién la tiene y qué la cierra (`rige: true` en su
// `.telar/tareas.yaml`; docs/perfil.md): telar no la crea, contesta 422 con `exige`, y aquí se pregunta lo que falta y se pide
// otra vez. No se sabe antes de pedirla: quién exige qué depende de la carpeta donde le toca nacer, y eso lo decide telar.
import * as cli from '../cli';
import * as ui from './ui';

/** Lo que telar dice que exige el repositorio donde nace (telar.servicios.exigir). `solo_con_impedimento`: a quiénes no les vale
 *  el trabajo propio. */
export interface Exige { repo: string; dice: string; persona: string; solo_con_impedimento?: string[]; impedimentos: Record<string, string> }

type Fila = 'agente' | 'impedimento' | 'propio' | 'tercero' | 'algun-dia' | 'otra';
/** Cada fila que vale, como se elige. La de una decisión no está: se plantea sobre una tarea que ya existe. */
const FILAS: (ui.Opcion & { fila: Fila })[] = [
    { fila: 'agente', label: 'un agente', description: 'la puede hacer sin ti' },
    { fila: 'impedimento', label: 'una persona: un agente no puede', description: 'un acceso, una firma, un pago…' },
    { fila: 'propio', label: 'alguien del equipo: es su trabajo', description: 'sin impedimento' },
    { fila: 'tercero', label: 'alguien de afuera', description: 'se espera a que haga algo' },
    { fila: 'algun-dia', label: 'nadie por ahora', description: 'para algún día' },
    { fila: 'otra', label: 'nadie, hasta que se cierre otra tarea', description: 'espera a esa' },
];

const falta = (que: string) => (t: string): string | undefined => t.trim() ? undefined : `falta ${que}`;
const pedir = async (titulo: string, ayuda: string, que: string, valor = '', validar = falta(que)): Promise<string | undefined> =>
    (await ui.campo({ titulo, ayuda, valor, validar }))?.trim();

/** Quién la tiene, lo que pide esa fila y qué la cierra: los campos que se agregan, o undefined si se canceló. */
export async function pedirFila(titulo: string, e: Exige, antes: Record<string, string> = {}): Promise<Record<string, string> | undefined> {
    const quien = await ui.elegir(FILAS, { titulo: `${titulo} · ¿quién la tiene?`, placeholder: `${e.repo} pide decir quién puede moverla hoy` });
    if (!quien) return undefined;
    const campos: Record<string, string> = {};
    const poner = (k: string, v: string | undefined): boolean => { if (v !== undefined) campos[k] = v; return v !== undefined; };
    const dueno = (ayuda: string, valor = '') => pedir(`${titulo} · ¿quién la hace?`, ayuda, 'el nombre', antes.dueno ?? valor);
    switch (quien.fila) {
        case 'agente':
            campos.quien_la_tiene = 'agente';
            if (!poner('dueno', await dueno('el nombre del agente que la hace'))) return undefined;
            break;
        case 'impedimento': {
            campos.quien_la_tiene = 'persona';
            const cual = await ui.elegir(Object.entries(e.impedimentos).map(([valor, dice]) => ({ label: valor, description: dice, valor })),
                { titulo: `${titulo} · ¿qué se lo impide a un agente?`, placeholder: 'el impedimento' });
            if (!cual) return undefined;
            const detalle = await pedir(`${titulo} · ${cual.valor}`, 'cuál: qué acceso, qué firma, qué pago', 'cuál');
            if (detalle === undefined) return undefined;
            campos.impedimento = `${cual.valor} · ${detalle}`;
            if (!poner('dueno', await dueno('nombre y apellido de la persona', e.persona))) return undefined;
            break;
        }
        case 'propio': {
            campos.quien_la_tiene = 'persona';
            const no = (e.solo_con_impedimento ?? [e.persona]).filter(Boolean);
            if (!poner('dueno', await dueno(`nombre y apellido de quien la hace${no.length ? `; si es ${no.join(' o ')}, di mejor qué se lo impide a un agente` : ''}`))) return undefined;
            break;
        }
        case 'tercero':
            campos.quien_la_tiene = 'tercero';
            if (!poner('espera', await pedir(`${titulo} · ¿a quién se espera?`, 'la persona o la organización, de afuera del equipo', 'a quién'))) return undefined;
            break;
        case 'algun-dia':
            campos.quien_la_tiene = 'nadie';
            campos.estado = 'algun-dia';
            break;
        case 'otra': {
            campos.quien_la_tiene = 'nadie';
            const id = await pedir(`${titulo} · ¿cuál tiene que cerrarse antes?`, 'su código, como T84 o far-3f9a', 'el código', '',
                t => /^(tarea:)?[A-Za-z]+-?[0-9a-f]+$/.test(t.trim()) ? undefined : 'el código de una tarea, como T84');
            if (id === undefined) return undefined;
            campos.espera = `tarea:${id.replace(/^tarea:/, '')}`;
            break;
        }
    }
    const cierra = await pedir(`${titulo} · ¿qué la cierra?`, 'el hecho que la da por terminada, y que otra persona pueda comprobar',
        'qué la da por terminada', antes.cierra_cuando ?? '');
    return cierra === undefined ? undefined : { ...campos, cierra_cuando: cierra };
}

/** Crear una tarea; si donde nace se exige decir quién la tiene y qué la cierra, se pregunta y se pide otra vez, hasta que
 *  valga. undefined si la persona canceló: no se creó. */
export async function crearTarea(params: Record<string, string>): Promise<cli.Respuesta<{ id: string; titulo: string }> | undefined> {
    let r = await cli.crearTarea(params);
    let campos: Record<string, string> = {};
    for (let vez = 0; r.cuerpo?.exige; vez++) {
        const exige = r.cuerpo.exige as Exige;
        // lo que se contestó y no sirvió, con lo que dice telar; la primera vez no hace falta: lo dice la pregunta
        if (vez) ui.estado(`${exige.repo}: ${exige.dice}`, 8000);
        const mas = await pedirFila(params.titulo, exige, campos);
        if (!mas) return undefined;
        campos = mas;
        r = await cli.crearTarea({ ...params, ...campos });
    }
    return r;
}
