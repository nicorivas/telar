// Una dirección (`tipo:id[@máquina]`, docs/contratos.md, «telar objeto»): cómo se nombra una cosa de telar donde se ve. El
// ícono de su clase, el tipo tenue y el id en la tinta del texto, en su propio suelo: una pieza que se reconoce de un vistazo,
// y que se lee igual que como la escribe un agente y la abre `telar objeto`.
//
//   ✓ tarea:T18      ▭ pestana:tareas?área=Norte      ▤ archivo:docs/plan.md#L12-L18
//
// · el ícono dice qué clase de cosa es (`ICONO_TIPO`): una tarea, un proyecto, una pestaña, un archivo… Uno que no conoce
//   lleva el de una dirección cualquiera.
// · lo que se ve es la dirección, entera; cómo se llama la cosa va en el globo (`titulo`).
// · las piezas de una dirección que no tienen cosa propia en telar siguen el mismo esquema: una pestaña con sus filtros
//   (`pestana:<nombre>?<filtro>=<valor>&buscar=<texto>`) y unas líneas de un archivo (`archivo:<ruta>#L12-L18`). `escribir`,
//   `dePestana` y `deLineas` las arman, con lo que el id no puede llevar tal cual escapado como en una URL (lo mismo que
//   telar.direcciones).
//
// Da HTML. Cómo se ve: media/css/direccion.css, sobre los tokens --direccion-… (tokens.css). Su página en /componentes,
// «dirección». La usa la barra de mensaje para decir de qué se habla (componentes/mensaje-sobre.ts).

import { esc } from '../estilo';
import { I } from '../web/iconos';

/** El ícono de cada clase de cosa: el de su pestaña o el de lo que es (una tarea, ✓; un proyecto, su carpeta). */
export const ICONO_TIPO: Readonly<Record<string, string>> = {
    tarea: I.hecha, proyecto: I.carpeta, idea: I.chispa, hilo: I.terminal, agente: I.agente, interlocutor: I.agente, archivo: I.archivo,
    pestana: I.ventana, reunion: I.fecha, comentario: I.conversacion, pregunta: I.pedido, mensaje: I.correo,
    encargo: I.instruccion, permiso: I.alerta, leer: I.lectura, capturas: I.imagen,
};

/** Una dirección partida: su tipo, su id (escapado, como se escribe) y su máquina ('' si no la dice). */
export function partir(direccion: string): { tipo: string; id: string; maquina: string } {
    const i = direccion.indexOf(':');
    if (i <= 0) return { tipo: '', id: direccion, maquina: '' };
    let id = direccion.slice(i + 1), maquina = '';
    const m = /@([A-Za-z0-9][\w-]*)$/.exec(id);
    if (m) { maquina = m[1]; id = id.slice(0, m.index); }
    return { tipo: direccion.slice(0, i), id, maquina };
}

/** Lo que un id no puede llevar tal cual (telar.direcciones, `_ESCAPAR`): `@`, `%`, los espacios y lo que corta una
 *  dirección en un texto. `y` suma lo que además no puede llevar una parte (un filtro de una pestaña: `?`, `&`, `=`, `#`). */
const escapar = (s: string, y = ''): string =>
    [...s].map(c => (/[%@\s`'"<>()[\]{},;]/.test(c) || y.includes(c) ? [...new TextEncoder().encode(c)].map(b => `%${b.toString(16).toUpperCase().padStart(2, '0')}`).join('') : c)).join('');

/** La dirección de una cosa: `tarea:T84`, `hilo:Faro%40casa`. */
export const escribir = (tipo: string, id: string, maquina = ''): string => `${tipo}:${escapar(id)}${maquina ? `@${maquina}` : ''}`;

/** La de una pestaña de la página con lo que se ve en ella: `pestana:tareas?área=Norte&estado=activa&buscar=libros`. Un
 *  filtro con varios valores se repite (`estado=activa&estado=esperando`). La pestaña, por el nombre con que se abre
 *  (`pestana:<nombre>`, docs/modulos.md): la página la abre sin mirar lo que va después del «?». */
export function dePestana(nombre: string, filtros: [string, string][] = [], buscar = ''): string {
    const parte = (s: string) => escapar(s.trim(), '?&=#+');
    const pares = [...filtros.map(([k, v]) => `${parte(k)}=${parte(v)}`), ...buscar.trim() ? [`buscar=${parte(buscar)}`] : []];
    return `pestana:${parte(nombre)}${pares.length ? `?${pares.join('&')}` : ''}`;
}

/** La de unas líneas de un archivo, desde 1: `archivo:docs/plan.md#L12-L18` (una sola, `#L12`). Sin líneas, el archivo. */
export function deLineas(archivo: string, desde?: number, hasta?: number): string {
    if (!desde) return archivo;
    const { tipo, id, maquina } = partir(archivo);
    const l = hasta && hasta > desde ? `#L${desde}-L${hasta}` : `#L${desde}`;
    return `${tipo}:${id.replace(/#L\d+(-L\d+)?$/, '')}${l}${maquina ? `@${maquina}` : ''}`;
}

export interface PropsDireccion {
    /** la dirección, tal cual (`tarea:T18`) */
    direccion: string;
    /** cómo se llama la cosa, para el globo («T18 · Cerrar el acuerdo de precios») */
    titulo?: string;
    /** más clases, de quien la usa */
    clases?: string[];
}

/** La dirección en HTML: el ícono de su clase, el tipo y el id. */
export function direccion(p: PropsDireccion): string {
    const { tipo, id, maquina } = partir(p.direccion);
    const globo = p.titulo ? `${p.titulo} (${p.direccion})` : p.direccion;
    return `<span class="${['direccion', ...(p.clases ?? [])].join(' ')}" data-tipo="${esc(tipo)}" title="${esc(globo)}">`
        + `<span class="i direccion-icono">${ICONO_TIPO[tipo] ?? I.direccion}</span>`
        + (tipo ? `<span class="direccion-tipo">${esc(tipo)}:</span>` : '')
        + `<span class="direccion-id">${esc(id)}${maquina ? `<span class="direccion-maquina">@${esc(maquina)}</span>` : ''}</span></span>`;
}
