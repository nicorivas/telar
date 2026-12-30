// Los avisos que vienen de un archivo (`[avisos.<clave>]`, telar.avisos): un programa (un agente, un chequeo que corre
// solo) deja en un JSON cómo está algo, y mientras diga `aviso` o `mal` (y sea de la última hora) la franja de avisos
// (web/avisos.ts) dice su línea, en el color de cuidado (aviso) o de problema (mal), con cuánto hace que se midió. En
// la lista, sus datos: cuántas sugerencias trae su informe (o el informe) y la máquina, si es otra. Un clic en la fila del
// informe lo abre en el visor de documentos, en la máquina donde vive. Lo que dice `ok`, lo viejo o lo que no está, nada: se va
// solo.
//
// Abrir el informe, o su ✓ en la lista, lo da por visto (POST /avisos/visto, en la máquina donde vive el archivo: vale
// igual en el laptop y en el teléfono) y deja de salir mientras sea el mismo: telar dice de cada uno si está `visto`, y
// vuelve a salir con un problema nuevo, si empeora o si pasó por ok.
//
// `avisosDeArchivos` arma los avisos sin DOM ni red (lo prueba `npm run prueba:avisos`); `vigilar` los lee (GET /avisos)
// al cargar y cada minuto, si la página se ve.

import * as cli from '../cli';
import * as avisos from './avisos';
import { C, I } from './iconos';
import * as ui from './ui';

/** Lo que dice el globo del ✓. */
export const AYUDA_VISTO = 'dar por visto: no vuelve a salir hasta que aparezca un problema nuevo, empeore o vuelva después de estar bien';

/** El ✓ de un aviso, sin lo que hace: al último del pie, en el verde de lo hecho. */
export const VISTO = { id: 'visto', texto: 'visto', icono: I.hecha, color: C.hecho, cierra: true, ayuda: AYUDA_VISTO } as const;

/** Las filas de un aviso de archivo: sus sugerencias (o su informe), que un clic abre, y la máquina si es otra. */
export function datosDe(a: Pick<cli.JsonAvisoArchivo, 'clave' | 'maquina' | 'informe' | 'sugerencias'>): avisos.DatoAviso[] {
    const cuantas = a.sugerencias ? `${a.sugerencias} ${a.sugerencias === 1 ? 'sugerencia' : 'sugerencias'}` : '';
    return [
        ...(a.informe ? [{ icono: cuantas ? I.chispa : I.documento, texto: cuantas || 'informe', ir: true, ayuda: `abrir el informe de «${a.clave}» (lo da por visto)` }]
            : cuantas ? [{ icono: I.chispa, texto: cuantas }] : []),
        ...(a.maquina ? [{ icono: I.remoto, texto: a.maquina, tono: 'remoto' as const, ayuda: `lo midió ${a.maquina}` }] : []),
    ];
}

/** La clave del aviso en la franja: la de su fuente; la de uno de telar mismo que viene de otra máquina (`propio`: el de
 *  tmux de cada una), con su máquina, porque la misma fuente puede estar en varias a la vez. */
export function claveDe(a: cli.JsonAvisoArchivo): string {
    return `archivo:${a.clave}${a.propio && a.maquina ? `@${a.maquina}` : ''}`;
}

/** Los avisos de la franja, uno por fuente que hay que decir y que no está vista. `abrir` recibe la ruta del informe (con
 *  «máquina:» delante si vive en otra); `marcar`, el aviso como vino, para darlo por visto (abrir el informe también
 *  lo marca). */
export function avisosDeArchivos(lista: readonly cli.JsonAvisoArchivo[], abrir: (ruta: string) => void,
                                 marcar: (a: cli.JsonAvisoArchivo) => void = () => {}): avisos.Aviso[] {
    return lista.filter(a => (a.nivel === 'aviso' || a.nivel === 'mal') && a.linea && !a.visto).map(a => {
        const desde = Date.parse(a.fecha);
        const informe = a.informe ? (a.maquina ? `${a.maquina}:${a.informe}` : a.informe) : '';
        return {
            clave: claveDe(a), nivel: a.nivel === 'mal' ? 'problema' as const : 'falla' as const, icono: I.campana,
            conConexion: true, cuando: 'hace' as const, desde: Number.isNaN(desde) ? undefined : desde,
            texto: a.linea,
            datos: datosDe(a), ayuda: Number.isNaN(desde) ? a.clave : `${a.clave}, medido a las ${avisos.hora(desde)}`,
            ir: informe ? { texto: 'el informe', hacer: () => { abrir(informe); marcar(a); } } : undefined,
            acciones: [{ ...VISTO, hacer: () => marcar(a) }],
        };
    });
}

/** Leerlos ahora y cada minuto, mientras la página se vea (deuda: los escriben programas de afuera, que no los numeran). Lo que deja de venir se va (`archivo:`), y lo visto también.
 *  Sin respuesta de telar, lo que se sabía sigue (lo dice el aviso de la conexión). */
export function vigilar(): void {
    const leer = async () => {
        const r = await cli.avisosDeArchivos();
        if (!r.datos) return;
        avisos.soloEstos('archivo:', avisosDeArchivos(r.datos.avisos ?? [], ruta => void ui.abrirArchivo(ruta), marcar));
    };
    // se va al tiro; si telar no lo pudo guardar, se dice y vuelve con la lectura siguiente
    const marcar = async (a: cli.JsonAvisoArchivo) => {
        avisos.quitar(claveDe(a));
        const r = await cli.avisoVisto(a.clave, a.nivel, a.problemas, a.propio ? a.maquina : '');
        if (!r.datos?.ok) ui.estado(`no quedó visto: ${r.datos?.error ?? r.error ?? 'telar no contestó'}`);
        void leer();
    };
    void leer();
    setInterval(() => { if (!document.hidden) void leer(); }, 60 * 1000);
}
