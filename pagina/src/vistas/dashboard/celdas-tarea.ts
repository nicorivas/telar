// Lo que hace cambiar una celda de la tabla de «tareas» (tabla-tareas.ts): de cada campo, qué le cambia a la fila al tiro
// (optimista.ts) y qué acción de telar lo guarda. Si a la regla le falta un dato, lo pide antes: por qué la tiene que hacer la
// persona (`pasar`), si de alguien de afuera se espera algo (`esperar`), qué pasa con el plazo al posponer después de él. Y
// si no se puede, dice por qué: nunca falla callada.
//
// La unidad de una que vive en la carpeta de lo suyo (`carpeta`) sale de ahí: cambiarla es mudarla (`mover`), y con la carpeta
// cambia su id. La fila la sigue con el nuevo (`Va.tras`), y deshacer la devuelve a su carpeta, donde recupera el que tenía.
//
// Deshacer (web/campos.ts) vuelve a guardar el valor de antes. Eso no basta donde un cambio se lleva otro dato (asignarla a otro
// borra el impedimento; posponerla puede mover el plazo): `volverA` parte de la fila como era.

import * as cli from '../../cli';
import { limpiarMd, normalizar } from '../../estilo';
import { IMPEDIMENTOS } from '../../web/accion-objeto';
import { type Exige, pedirFila } from '../../web/tarea-nueva';
import * as ui from '../../web/ui';
import { conDueno, esMia, esMiNombre, type Pendiente } from './dia';
import type { Cambio } from './optimista';
import { yo } from './tabla-tareas';
import { type Pospuesta, elegirPosponer, opcionesDueno, pedirPosponer, porRol as pedirPorRol } from './tareas';

/** Por qué no se hizo, y con qué código lo dijo telar (sin él, no contestó). */
export interface Falla { error: string; estado?: number }
/** Lo que se va a hacer: el cambio de la fila, y el pedido (undefined si se hizo). `tras`: lo que se supo al hacerlo (el id nuevo). */
export interface Va { cambio: Cambio; hacer: Paso; pospuesta?: Pospuesta; tras?: () => Cambio | undefined }

type Paso = () => Promise<Falla | undefined>;
const laFalla = (r: cli.Respuesta<unknown>, si = 'telar no contestó'): Falla | undefined =>
    (r.datos ? undefined : { error: r.error ?? si, ...(r.estado ? { estado: r.estado } : {}) });
/** Uno tras otro, hasta el primero que falla. */
const seguidos = (...pasos: Paso[]): Paso => async () => {
    for (const p of pasos) { const falla = await p(); if (falla !== undefined) return falla; }
    return undefined;
};
const accion = (p: Pendiente, que: string, params: Record<string, string>): Paso => async () =>
    laFalla(await cli.accionObjeto(p.fila.direccion ?? '', que, params));
const porRol = (p: Pendiente, rol: string, valor: string): Paso => async () =>
    laFalla(await pedirPorRol(p.fila.id || p.ref, p.fila.proveedor ?? '', rol, valor));
const posponer = (p: Pendiente, x: Pospuesta): Paso => async () => laFalla(await pedirPosponer(p.fila.direccion ?? '', x));
const nombre = (p: Pendiente): string => `${p.fila.ficha ? `${p.fila.id || p.ref} · ` : ''}${limpiarMd(p.texto).slice(0, 80)}`;

/** Quién la hace. */
async function dueno(p: Pendiente, quien: string): Promise<Va | string | undefined> {
    const f = p.fila;
    if (!f.ficha) {
        // una casilla: quién la hace se escribe en su línea
        return { cambio: { dueno: quien, dueno_de: quien ? 'linea' : '' }, hacer: async () => {
            return laFalla(await cli.asignarCasilla(f.ref, p.texto, quien || 'none'), 'no pude cambiarla en su documento');
        } };
    }
    // la que espera una decisión la sigue esperando, la haga quien la haga
    const espera = f.decision ? '' : f.espera, sinEspera: Cambio = f.decision ? {} : { espera: '' };
    const nadieMas: Paso[] = espera ? [accion(p, 'esperar', { quien: '' })] : [];
    if (!quien) {
        // sin dueño y con un impedimento sigue siendo de la persona: quitarlo no cambia nada, y se dice
        if (!f.dueno?.trim() || f.dueno_de === 'unidad') return espera && f.direccion ? { cambio: { espera: '' }, hacer: seguidos(...nadieMas) }
            : esMia(f) && f.impedimento ? `es tuya por lo que le impide hacerla a un agente (${f.impedimento.split('·')[0].trim()}): asígnasela a alguien`
                : 'no tiene a nadie propio: ya está sin asignar';
        return { cambio: { ...conDueno(f, ''), ...sinEspera }, hacer: seguidos(...f.direccion ? nadieMas : [], porRol(p, 'dueno', 'none')) };
    }
    if (!f.direccion) return { cambio: conDueno(f, quien), hacer: porRol(p, 'dueno', quien) };
    if (esMiNombre(quien) || quien === yo()) {
        // pasársela a la persona pide por qué no la hace un agente (telar.tipos.tarea, `pasar`)
        const cual = await ui.elegir(IMPEDIMENTOS.map(x => ({ label: x.nombre, description: x.ayuda ?? '', valor: x.valor })),
            { titulo: `${nombre(p)} · pasártela`, placeholder: 'qué impide que la haga un agente' });
        if (!cual) return undefined;
        const detalle = await ui.campo({ titulo: `${nombre(p)} · ${cual.label}`, ayuda: 'cuál, exactamente: la cuenta, el papel, el monto…',
            validar: t => (t.trim() ? undefined : 'falta decir cuál') });
        if (detalle === undefined) return undefined;
        return { cambio: { dueno: '', dueno_de: '', mia: true, espera: '', impedimento: [cual.valor, detalle.trim()].filter(Boolean).join(' · ') },
            hacer: accion(p, 'pasar', { impedimento: cual.valor, detalle: detalle.trim() }) };
    }
    // uno que telar no conoce es de afuera: a menudo no la hace, se espera algo de él
    const { opciones = [] } = await opcionesDueno(f.id || p.ref, f.proveedor ?? '');
    const conocido = opciones.find(o => normalizar(o) === normalizar(quien));
    const asignada = (a: string): Va => ({ cambio: { ...conDueno(f, a), ...sinEspera, impedimento: '', mia: !!f.decision && esMia(f) },
        hacer: seguidos(...nadieMas, accion(p, 'asignar', { persona: a })) });
    if (conocido) return asignada(conocido);
    const como = await ui.elegir([
        { label: `se espera algo de ${quien}`, description: 'le toca a esa persona: la tarea queda esperándola', valor: 'espera' },
        { label: `la hace ${quien}`, description: 'queda a su nombre', valor: 'hace' },
    ], { titulo: `${nombre(p)} · ${quien} no es del equipo`, placeholder: 'qué le toca' });
    if (!como) return undefined;
    if (como.valor === 'hace') return asignada(quien);
    const nota = await ui.campo({ titulo: `${nombre(p)} · espera a ${quien}`, ayuda: 'qué se espera (puede ir vacío)' });
    return nota === undefined ? undefined : { cambio: { espera: quien, mia: false }, hacer: accion(p, 'esperar', { quien, nota: nota.trim() }) };
}

/** Desde qué día se hace; vacío, desde ya. Después de cuándo vence, se pregunta qué pasa con el plazo. */
async function desde(p: Pendiente, dia: string): Promise<Va | undefined> {
    const x = dia ? await elegirPosponer(nombre(p), p.cuando ?? '', { fecha: dia }) : { fecha: 'none' };
    if (!x) return undefined;
    return { cambio: { aparece: dia ? x.fecha : '', ...x.vence ? { cuando: x.vence } : {} }, hacer: posponer(p, x), pospuesta: x };
}

/** Mudar una tarea que vive en la carpeta de lo suyo a la carpeta `a`. Si el repositorio adonde entra exige decir quién la tiene y qué
 *  la cierra, y ella no lo dice, se pregunta (web/tarea-nueva.ts). `cambio`: cómo se ve allá. */
function mudar(p: Pendiente, a: string, cambio: Cambio, motivo: string): Va {
    const f = p.fila;
    let quedo: { id: string; direccion: string; aviso?: string } | undefined;
    return { cambio, hacer: async () => {
        let campos: Record<string, string> = {}, r = await cli.accionObjeto(f.direccion ?? '', 'mover', { a, motivo });
        while (r.cuerpo?.exige) {
            const mas = await pedirFila(nombre(p), r.cuerpo.exige as Exige, campos);
            if (!mas) return { error: `sigue en su carpeta: para entrar a ${(r.cuerpo.exige as Exige).repo} falta decir quién la tiene y qué la cierra`, estado: 422 };
            // algún día y a la espera de otra salen de quién la tiene: `mover` no lleva estado
            const { estado: _, ...dichos } = campos = mas;
            r = await cli.accionObjeto(f.direccion ?? '', 'mover', { a, motivo, ...dichos });
        }
        quedo = r.datos?.resultado as typeof quedo;
        if (quedo?.aviso) ui.estado(`telar: ${quedo.aviso}`, 8000);
        return laFalla(r);
    }, tras: () => quedo && { id: quedo.id, ref: quedo.id, direccion: quedo.direccion, carpeta: a, antes: [...f.antes ?? [], f.id].filter(x => x !== quedo!.id) } };
}

/** El responsable que heredaba era el de su unidad de antes: el de la nueva lo trae la relectura. */
const enOtraUnidad = (p: Pendiente, proyecto: string): Cambio => ({ proyecto, unidad: undefined, ...p.fila.dueno_de === 'unidad' ? { dueno: '', dueno_de: '' } : {} });

/** Lo que hace poner `valor` en `campo`; una frase si no se puede, undefined si se canceló. */
export async function ponerEn(p: Pendiente, campo: string, valor: string): Promise<Va | string | undefined> {
    const suya = !!p.fila.direccion, x = valor || 'none';
    switch (campo) {
        case 'titulo': return valor ? { cambio: { texto: valor }, hacer: accion(p, 'editar', { titulo: valor }) } : 'una tarea sin nombre no dice qué hay que hacer';
        case 'prioridad': return { cambio: { prioridad: Number(valor.slice(1)), sube: undefined }, hacer: suya ? accion(p, 'editar', { prioridad: valor }) : porRol(p, 'prioridad', valor) };
        case 'unidad':
            if (!p.fila.carpeta) return { cambio: enOtraUnidad(p, valor), hacer: accion(p, 'editar', { proyecto: valor }) };
            return valor ? mudar(p, valor, enOtraUnidad(p, valor), 'unidad cambiada desde la tabla') : 'vive en la carpeta de su unidad: elige a cuál se muda';
        case 'tamano': return { cambio: { tamano: valor }, hacer: suya ? accion(p, 'editar', { tamano: valor }) : porRol(p, 'tamano', x) };
        // vencer antes del día para el que se dejó la muestra ya (telar.tipos.tarea, `reagendar`)
        case 'vence': return { cambio: { cuando: valor || null, ...valor && p.aparece && valor < p.aparece ? { aparece: '' } : {} }, hacer: suya ? accion(p, 'reagendar', { fecha: x }) : porRol(p, 'fecha', x) };
        case 'desde': return desde(p, valor);
        case 'dueno': return dueno(p, valor);
        default: return 'ese campo no se cambia aquí';
    }
}

/** Deshacer un cambio de `campo`: `p`, la tarea de ahora; `antes`, como era, y `x`, lo que se había decidido al posponerla. */
export async function volverA(p: Pendiente, campo: string, valor: string, antes: Pendiente, x?: Pospuesta): Promise<Va | string | undefined> {
    const f = antes.fila;
    if (campo === 'desde' && x) return { cambio: { aparece: antes.aparece ?? '', cuando: f.cuando }, hacer: seguidos(
        // el plazo primero, con la acción que admite uno ya vencido (posponer no deja mostrarla después de él)
        ...x.vence ? [porRol(p, 'fecha', (f.cuando ?? '').slice(0, 10))] : [], ...x.vence && !antes.aparece ? [] : [posponer(p, { fecha: antes.aparece || 'none' })]) };
    if (campo === 'unidad') {
        const eraAsi: Cambio = { proyecto: f.proyecto ?? '', unidad: f.unidad, dueno: f.dueno ?? '', dueno_de: f.dueno_de ?? '' };
        return f.carpeta ? mudar(p, f.carpeta, eraAsi, 'se deshizo la mudanza desde la tabla') : { cambio: eraAsi, hacer: accion(p, 'editar', { proyecto: valor }) };
    }
    if (campo === 'vence' && antes.aparece && p.aparece !== antes.aparece) {
        const va = await ponerEn(p, 'vence', valor) as Va;
        return { cambio: { ...va.cambio, aparece: antes.aparece }, hacer: seguidos(va.hacer, posponer(p, { fecha: antes.aparece })) };
    }
    if (campo === 'prioridad' && f.prioridad === null) return 'antes no tenía prioridad, y telar no la deja sin una';
    if (campo === 'dueno' && f.ficha && f.direccion) {
        const suyo = f.dueno_de === 'unidad' ? '' : f.dueno?.trim() ?? '';
        const espera = (x: cli.JsonFila) => (x.decision ? '' : x.espera ?? '');
        const cambio: Cambio = { dueno: f.dueno ?? '', dueno_de: f.dueno_de ?? '', unidad: f.unidad, mia: f.mia, impedimento: f.impedimento ?? '', espera: f.espera ?? '' };
        const [cat, ...resto] = (f.impedimento ?? '').split(' · ');
        const pasos = f.impedimento ? [accion(p, 'pasar', { impedimento: cat, detalle: resto.join(' · ') })]
            : [...espera(p.fila) ? [accion(p, 'esperar', { quien: '' })] : [], accion(p, 'asignar', { persona: suyo })];
        return { cambio, hacer: seguidos(...pasos, ...espera(f) ? [accion(p, 'esperar', { quien: espera(f) })] : []) };
    }
    return ponerEn(p, campo, valor);
}
