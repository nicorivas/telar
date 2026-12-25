// Lo que la lista de proyectos lee de la tabla de campos de un documento, aparte de sus columnas: cuando se cambia desde
// la página un campo que vive en una de esas filas (`en: "{campo:Estado}"`), lo mismo que hará telar al leerla
// (telar.ordenes.proyectos, `listar`), para que se vea al tiro y sin releer:
// · la fila Estado (o, sin ella, la Etapa): `estado` y `estado_completo`, de donde salen su sección, su círculo, sus
//   filtros y el detalle;
// · la fila Cliente, si su etiqueta la lleva adelante: `cliente` y `nombre`;
// · las que leen las columnas de los negocios (monto, etapa, dueño…: negocios.ts, `FILAS`): `filas`.
// Puro: no lee la página. Su prueba, `npm run prueba:proyectos`.
import type * as cli from '../../cli';
import { normalizar } from '../../estilo';
import { claseDe } from './iniciativas';
import { FILAS } from './negocios';
import { conEstadoPropio } from './plazo-proyecto';

type Declarados = Record<string, cli.JsonEditable> | undefined;

/** La fila de la tabla de campos donde vive un campo, sin tildes ni mayúsculas («estado»); "" si vive en otra parte. */
export const filaDe = (en: string | undefined): string => normalizar(/^\{campo:(.+)\}$/.exec(en ?? '')?.[1] ?? '').trim();

/** Un estado sin lo tachado (telar.ordenes.proyectos, `vigente`). */
const vigente = (x: string): string => x.replace(/~~.*?~~/g, '').replace(/\s+/g, ' ').trim();

/** «En pausa por el cliente desde el 9-sep» → «En pausa por el cliente…» (telar.ordenes.proyectos, `corto`). */
export function corto(estado: string, largo = 24): string {
    const t = vigente(estado).replaceAll('**', '').replace(/^\d{1,2}-[a-zé]{3,4}\.?(-\d{2,4})?\s*:\s*/i, '').split(/[.,;:(·]|\s[—–-]\s/)[0].trim();
    const letras = [...t.charAt(0).toUpperCase() + t.slice(1)];
    return letras.length <= largo ? letras.join('') : `${letras.slice(0, largo - 1).join('').trimEnd()}…`;
}

/** Lo que dice ahora una fila: el valor del campo que vive en ella, o la que leen los negocios; undefined si no se sabe. */
function diceFila(p: cli.JsonProyecto, decl: Declarados, fila: string): string | undefined {
    const k = Object.keys(decl ?? {}).find(c => filaDe(decl![c].en) === fila);
    return k !== undefined ? p.valores?.[k] ?? '' : p.filas?.[fila];
}

/** El estado que dice su documento, puesto en la unidad. En una con estado propio (que manda) cambia lo de su fuente. */
function conEstado(p: cli.JsonProyecto, dicho: string, decl: Declarados): void {
    const estado = corto(dicho), completo = vigente(dicho);
    const f = p.estado_fuente;
    if (!f) { p.estado = estado; p.estado_completo = completo; return; }
    f.estado = estado; f.completo = completo;
    if (!(p.plazo_fuente !== undefined ? p.plazo_fuente : p.plazo)) {
        f.clase = claseDe(estado) ?? ''; f.dice = completo;
    }
    conEstadoPropio(p, p.estado_propio?.valor ?? '', decl?.estado);
}

/** Con qué va el cliente adelante del nombre en una unidad («Vivero · Riego» → « · »); undefined si no lo lleva. */
const separador = (p: cli.JsonProyecto): string | undefined =>
    (p.cliente && !p.interno && p.nombre.startsWith(p.cliente) ? /^\s*[·—–-]\s*/.exec(p.nombre.slice(p.cliente.length))?.[0] : undefined);

/** El cliente, adelante del nombre. Solo donde la etiqueta lo lleva: lo dice ella misma, u otra de su arquetipo. */
function conCliente(p: cli.JsonProyecto, valor: string, lista: readonly cli.JsonProyecto[]): void {
    const suyo = separador(p);
    const sep = suyo ?? lista.filter(x => x.arquetipo === p.arquetipo).map(separador).find(Boolean);
    if (!sep) return;
    const cliente = valor.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\([^)]*\)?/g, '').split(/\s+[—–]\s+|;|,/)[0].replace(/\s+/g, ' ').trim();
    const resto = suyo ? p.nombre.slice(p.cliente!.length + suyo.length) : p.nombre;
    // si es la casa misma (`internos` del perfil), lo dicen las demás unidades que lo tienen
    const casa = !cliente || lista.some(x => x !== p && x.interno && x.cliente?.toLowerCase() === cliente.toLowerCase());
    p.cliente = cliente; p.interno = casa;
    p.nombre = casa ? resto : `${cliente}${sep}${resto}`;
}

const DE_NEGOCIOS = new Set(Object.values(FILAS).flat());

/** Lo que se acaba de escribir en un campo que vive en la fila `fila` (`filaDe`), puesto en lo demás que la lista lee de
 *  ella. `antes`, lo que decía el campo; `p.valores` ya trae lo nuevo. */
export function conFila(p: cli.JsonProyecto, fila: string, valor: string, antes: string, decl: Declarados, lista: readonly cli.JsonProyecto[]): void {
    const sabida = diceFila(p, decl, 'estado');
    if (DE_NEGOCIOS.has(fila)) {
        const { [fila]: _, ...demas } = p.filas ?? {};
        p.filas = valor && valor !== '—' && valor !== '-' ? { ...demas, [fila]: valor } : demas;
    }
    if (fila === 'estado') conEstado(p, valor || (diceFila(p, decl, 'etapa') ?? ''), decl);
    if (fila === 'etapa') {
        // la Etapa es su estado solo si no hay Estado: sin ese campo declarado, lo dice que hasta ahora fueran lo mismo
        const ahora = (p.estado_fuente?.completo ?? p.estado_completo ?? '').replaceAll('**', '');
        if (sabida !== undefined ? !sabida : ahora === vigente(antes)) conEstado(p, valor, decl);
    }
    if (fila === 'cliente') conCliente(p, valor, lista);
}
