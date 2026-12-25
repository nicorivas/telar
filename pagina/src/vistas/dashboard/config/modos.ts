// Los modos de la página (web/modos.ts, telar.modos): cuál está puesto, lo que dice cada uno, y cambiarlo. Un ajuste se
// cambia donde se ve, a mano en el modo puesto (vale hasta cambiar de modo); guardar, en su cabecera, lo deja escrito en
// la configuración (`[modos.<n>]`). El «+» de los modos guarda lo que se ve ahora con otro nombre.
//
// Qué agentes residentes se ven en cada modo es aparte: una grilla con un agente por fila y un modo por columna, todos
// a la vez, donde un clic prende o apaga uno y lo guarda al tiro en ese modo (`agentes`, web/modos-agentes.ts), sin
// pasar por los cambios a mano. En el teléfono no cabe: se elige el modo arriba y se ven sus agentes, uno por fila.
// Con `[mundos]`, la grilla cruza los dos ejes: junto a cada agente, la raya del color de su mundo (⚙ mundos dice por
// qué), y arriba se elige un mundo (de entrada, el puesto): lo que ese mundo deja afuera se apaga, salvo en un modo
// todo, donde el mundo no esconde nada. Así se lee «en este modo y este mundo se ven estos».
//
// Qué pestañas de DASHBOARD ve cada modo, también aparte (`filas`, web/modos-pestanas.ts): una fila por modo y, debajo, cada
// pestaña con su sí o no, y «todas» al final, como los modos de un mundo en ⚙ mundos. Un clic la prende o la apaga y lo
// guarda al tiro en ese modo; si es el puesto, la barra cambia sin recargar. La fila dice de dónde salen
// (de fábrica, de su base o propias del modo) y, si son propias, tiene con qué volver a las otras. ⚙ pestañas manda sobre ellas: el orden de
// un modo con todas, y las que no se ven en ningún modo.

import * as cli from '../../../cli';
import { nuevo as botonNuevo } from '../../../componentes/acciones';
import type { Editable } from '../../../componentes/campo-editable';
import { marcaUna } from '../../../componentes/elegir-una';
import { item, type Accion } from '../../../componentes/item';
import { pestanas } from '../../../componentes/pestanas';
import { secciones } from '../../../componentes/seccion';
import { marcaSiNo, siNo } from '../../../componentes/si-no';
import * as temas from '../../../componentes/temas';
import { esc } from '../../../estilo';
import { modelo } from '../../../modelo';
import { C, I } from '../../../web/iconos';
import * as modos from '../../../web/modos';
import * as agentesModo from '../../../web/modos-agentes';
import * as filasModo from '../../../web/modos-pestanas';
import * as mundo from '../../../web/mundo';
import * as ma from '../../../web/mundos-agentes';
import * as ui from '../../../web/ui';
import type { MensajeDia } from '../vista';
import { camposDeConfig, type CampoConfig } from './campos-config';
import { grupo, subgrupo, varias } from './grupos';
import { AMBOS, rayaMundo, selectorMundos } from './mundos';
import { decirPestanas, pestanasEnOrden } from './pestanas';
import { LEYENDO, nota, type Contexto, type FabricaSeccion } from './seccion';

const mostrarValor = (clave: string, v: string): string => clave === 'tema' ? temas.nombre(v) : v.replace(/^si$/, 'sí');

/** Una línea que resume un modo: lo que más cambia de cómo se ve. */
const resumen = (m: modos.Modo): string => {
    const v = m.valores;
    return [`barra ${v.barra}`, `cabecera ${v.cabecera}`, `terminal ${v.columnas === 0 ? 'todo el ancho' : `${v.columnas} col`} ${v.posicion}`,
        `fondo ${v.fondo}`, `avisos ${v.avisos}`, ...(v.etiquetas ? [`hilos de ${String(v.etiquetas).split(',').join(', ')}`] : []),
        ...(v.glifos === 'si' ? [`glifos${v.iconos === 'glifos' ? ' en la barra' : ''}${v.campo ? `, campo ${v.campo}` : ''}`] : [])]
        .filter(x => !x.includes('undefined')).join(' · ');
};

/** Los ajustes del grupo «proyectos»: la forma de antes de decir qué es cada tipo y por qué se agrupa. Se leen igual, pero no se
 *  eligen aquí: si un modo los dice, se ven en ⚙ proyectos › tipos, donde se quitan. */
const deProyectos = (a: { grupo: string }): boolean => a.grupo === 'proyectos';

/** Los agentes residentes, en el orden de la barra (sus secciones del grupo «agentes»). */
const residentes = () => modelo.secciones.filter(s => s.grupo === 'agentes');

/** El ícono de un modo: el suyo (uno propio sin decirlo, el de su base), como en la banda. */
const iconoDe = modos.iconoDe;

/** Qué agentes se ven en cada modo. En un computador, la grilla (un agente por fila, un modo por columna, el puesto en
 *  violeta); en el teléfono, que no cabe, los modos arriba para elegir uno y sus agentes debajo. Cada marca es un clic.
 *  Con mundos, cada agente lleva la raya de su mundo y se elige uno arriba (`verMundo`, "" ambos): lo que deja afuera,
 *  apagado (lo sin clasificar se ve en todos; en un modo todo, el mundo no esconde nada). */
function grillaAgentes(verModo: string, verMundo: string): string[] {
    const agentes = residentes();
    const lista = modos.lista();
    const puesto = modos.puesto();
    const h: string[] = [];
    if (!agentes.length) return h;
    const conMundos = mundo.declarados().length > 0;
    const suMundo = (a: { clave: string }) => mundo.delAgente(a.clave)?.mundo ?? '';
    /** si el mundo elegido lo deja afuera en ese modo (sin modo: en alguno que no es todo) */
    const afuera = (a: { clave: string }, m?: modos.Modo) => conMundos && !ma.seVeEn(suMundo(a), verMundo, !!m && modos.actitud(m) === 'todo');
    const deSu = (m: modos.Modo, a: { clave: string; nombre: string }) => {
        const si = modos.seVeAgente(a.clave, m), fuera = afuera(a, m);
        return { si, fuera, valor: `${m.clave} ${a.clave}`, ayuda: `${a.nombre} ${si ? 'sale' : 'no sale'} en «${m.nombre}»`
            + `${fuera ? ` · ${mundo.declarados().find(x => x.clave === verMundo)?.nombre ?? ''} lo deja afuera` : ''}: un clic lo ${si ? 'esconde' : 'muestra'}` };
    };
    const celda = (m: modos.Modo, a: { clave: string; nombre: string }) => {
        const d = deSu(m, a);
        return `<a class="ma-celda${d.si ? '' : ' no'}${d.fuera ? ' fuera' : ''}" data-accion="modo-agente" data-valor="${esc(d.valor)}" title="${esc(d.ayuda)}">${marcaSiNo(d.si)}</a>`;
    };
    /** el agente: la raya de su mundo (por qué, al pasar el mouse) y su nombre, apagado si el mundo elegido lo deja afuera */
    const nombre = (a: { clave: string; nombre: string }) => (conMundos
        ? `<span class="ma-agente${afuera(a) ? ' fuera' : ''}" title="${esc(`${a.nombre}: ${ma.porQue(mundo.delAgente(a.clave))}`)}">${rayaMundo(suMundo(a))}${esc(a.nombre)}</span>`
        : `<span class="ma-agente">${esc(a.nombre)}</span>`);
    // arriba, el mundo con que se lee
    if (conMundos) h.push(selectorMundos(verMundo, 'modo-agentes-mundo', 'leer la grilla con este mundo: lo que deja afuera, apagado'));
    // la grilla
    h.push(`<div class="ma-grilla" style="--fijas: ${lista.length - 1}"><div class="ma-fila ma-cab"><span></span>`);
    for (const m of lista) {
        h.push(`<span class="ma-modo${m.clave === puesto.clave ? ' si' : ''}" title="${esc(`«${m.nombre}»${m.clave === puesto.clave ? ', el puesto' : ''}`)}">`
            + `<span class="i">${iconoDe(m)}</span>${esc(m.nombre)}</span>`);
    }
    h.push('</div>');
    for (const a of agentes) {
        h.push(`<div class="ma-fila">${nombre(a)}${lista.map(m => celda(m, a)).join('')}</div>`);
    }
    h.push('</div>');
    // en el teléfono: el modo arriba, sus agentes debajo
    const visto = lista.find(m => m.clave === verModo) ?? puesto;
    h.push('<div class="ma-telefono">' + pestanas({ nombre: 'modo', accion: 'modo-agentes-ver', activa: visto.clave, clases: ['ma-modos'],
        pestanas: lista.map(m => ({ valor: m.clave, nombre: m.nombre, icono: iconoDe(m),
            ayuda: m.clave === puesto.clave ? 'sus agentes (el puesto)' : 'sus agentes' })) }));
    for (const a of agentes) {
        const d = deSu(visto, a);
        h.push(item({ tituloHtml: siNo({ si: d.si, texto: a.nombre, accion: 'modo-agente', valor: d.valor }), accion: 'modo-agente', datos: { valor: d.valor }, ayuda: d.ayuda,
            apagada: d.fuera, ...conMundos ? { meta: { html: rayaMundo(suMundo(a)), ayuda: ma.porQue(mundo.delAgente(a.clave)) } } : {} }));
    }
    h.push('</div>');
    h.push(nota('Un modo con todos marcados muestra también los agentes que vengan; en los otros, uno nuevo sale cuando se marca.'));
    return h;
}

/** La fila de un modo sobre sus pestañas: de dónde salen (de fábrica, las suyas o las de la base; de otro modo, una de sus
 *  bases; o propias) y, si son propias, con qué volver a las otras. */
function filaDePestanas(m: modos.Modo, hay: readonly { clave: string; nombre: string }[]): string {
    const o = modos.origen(m, 'filas');
    const nombre = (k: string) => modos.lista().find(x => x.clave === k)?.nombre ?? k;
    const de = o === 'fabrica' ? 'de fábrica' : `de ${nombre(o)}`;
    const heredado = m.heredados?.filas;
    const propias = modos.deDonde(m, 'filas') !== 'heredado';
    return item({ titulo: m.nombre, inicio: [{ icono: iconoDe(m), tono: 'tenue' }],
        sufijo: [{ texto: [m.clave === modos.puesto().clave ? 'el puesto' : '', propias ? 'propias del modo' : de].filter(Boolean).join(' · '), tono: 'tenue' }],
        ayuda: propias ? 'las dice este modo' : o === 'fabrica' ? 'las que trae de fábrica' : `las de «${nombre(o)}»: este modo no dice las suyas`,
        fijas: propias ? [{ accion: 'modo-filas-heredar', icono: I.deshacer, datos: { valor: m.clave },
            ayuda: `volver a las ${de}${heredado !== undefined ? ` (${decirPestanas(heredado, hay)})` : ''}` }] : [] });
}

/** Las pestañas de DASHBOARD de cada modo: su fila y, debajo, cada pestaña con su sí o no, y «todas» al final; las que
 *  oculta ⚙ pestañas, apagadas (no se ven en ningún modo). Cada una es un clic. */
function pestanasDeModos(ctx: Contexto): string {
    const hay = pestanasEnOrden(ctx);
    if (!hay.length) return LEYENDO;
    return modos.lista().map(m => {
        const filas = modos.filasDe(m);
        const todas = !filasModo.elegidas(filas);
        const primera = filasModo.elegidas(filas)?.find(k => hay.some(x => x.clave === k && !x.oculta));
        return filaDePestanas(m, hay) + varias(`las pestañas de «${m.nombre}»`, 'modo-fila', [...hay.map(p => {
            const si = filasModo.ve(filas, p.clave);
            return { valor: `${m.clave} ${p.clave}`, texto: p.nombre, si, nula: p.oculta,
                ayuda: p.oculta ? `${p.nombre}: oculta en ⚙ pestañas, no se ve en ningún modo; un clic la ${si ? 'quita de' : 'agrega a'} «${m.nombre}» igual`
                    : todas ? `«${m.nombre}» las ve todas: un clic la quita`
                        : si ? `${p.clave === primera ? 'la primera: a la que lleva poner el modo · ' : ''}un clic la quita`
                            : 'un clic la agrega, tras la que la precede en ⚙ pestañas' };
        }), { valor: `${m.clave} *`, texto: 'todas', si: todas, ayuda: 'todas, también las de los módulos que vengan, en el orden de ⚙ pestañas' }]);
    }).join('')
        + nota('<a data-accion="config" data-valor="pestanas">⚙ pestañas</a> manda sobre esto: lo que oculta ahí no se ve en ningún modo (aquí, apagado), y un modo con '
            + 'todas las ve en su orden. Un modo que nombra las suyas las muestra en el orden en que las nombra: una que se agrega entra tras '
            + 'la que la precede en ⚙ pestañas.');
}

export const modosSeccion: FabricaSeccion = ctx => {
    const pintarSiSeVe = () => { if (ctx.seVe('modos')) seccion.pintar(); };
    modos.alCambiar(pintarSiSeVe);
    mundo.alCambiar(pintarSiSeVe);
    /** en el teléfono, el modo cuyos agentes se ven ("": el puesto) */
    let verModo = '';
    /** el mundo con que se lee la grilla de agentes ("" ambos; undefined: el puesto) */
    let verMundo: string | undefined;

    /** Prender o apagar una pestaña en un modo (o «todas», `*`): se ve al tiro y se guarda en él. */
    const alternarFila = async (valor: string) => {
        const i = valor.indexOf(' ');
        const m = modos.lista().find(x => x.clave === valor.slice(0, i));
        const pestana = valor.slice(i + 1);
        if (i <= 0 || !m || !pestana) return;
        const heredado = m.heredados?.filas ?? modos.filasDe(m);
        const r = pestana === '*' ? filasModo.todas(heredado)
            : filasModo.alternar(modos.filasDe(m), pestanasEnOrden(ctx).map(p => p.clave), pestana, heredado);
        if (r.error) { void ui.estado(`telar: ${r.error}`, 4000); return; }
        // ya es eso (todas con todas): nada que escribir
        if (r.filas !== null && r.filas === modos.filasDe(m) && modos.deDonde(m, 'filas') === 'propio') return;
        if (r.filas === null && modos.deDonde(m, 'filas') === 'heredado') return;
        const error = await modos.guardarFilas(m.clave, r.filas);
        if (error) void ui.falla(`telar: no se guardó: ${error}`);
    };

    /** Prender o apagar un agente en un modo: se ve al tiro y se guarda en él. */
    const alternarAgente = async (valor: string) => {
        const [clave, agente] = [valor.slice(0, valor.indexOf(' ')), valor.slice(valor.indexOf(' ') + 1)];
        const m = modos.lista().find(x => x.clave === clave);
        if (!m || !agente) return;
        const nuevo = agentesModo.alternar(modos.agentesDe(m), agente, residentes().map(s => s.clave));
        const error = await modos.guardarAgentes(clave, nuevo);
        if (error) void ui.falla(`telar: no se guardó: ${error}`);
    };

    /** Un ajuste del modo puesto, como campo: cómo se elige o se escribe, y qué de lo escrito vale. */
    const deAjuste = (a: modos.Ajuste): CampoConfig => {
        const base = { nombre: a.nombre, ayuda: a.ayuda || 'para este modo, hasta cambiar de modo' };
        const campo = (editable: Omit<Editable, 'valor'>, leer: (t: string) => modos.Valor | { error: string } = t => t): CampoConfig => ({ editable,
            valor: () => { const v = modos.valor(a.clave); return v === undefined || (a.clave === 'columnas' && v === 0) ? '' : String(v); },
            guardar: async t => {
                const v = leer(t);
                if (typeof v === 'object') return v.error;
                modos.poner(a.clave, v);
                return '';
            } });
        // de un tema, además, cómo es; y los temas son los de la página, con los propios (⚙ temas)
        if (a.opciones.length) {
            return campo({ ...base, tipo: 'lista', valores: (a.clave === 'tema' ? temas.todos().map(t => t.clave) : a.opciones)
                .map(o => ({ valor: o, nombre: mostrarValor(a.clave, o), ...a.clave === 'tema' ? { ayuda: temas.de(o)?.descripcion ?? '' } : {} })) });
        }
        // vacío: el modo no filtra
        if (a.clave === 'etiquetas') {
            return campo({ ...base, tipo: 'texto', vacio: 'todos los hilos', ayuda: `${a.ayuda}. Separadas por coma; a un hilo se le ponen desde su ⋯ › etiquetas…` }, t => {
                const lista = t.toLowerCase().split(/[,\s]+/).map(e => e.replace(/^#/, '')).filter(Boolean);
                return lista.some(e => !/^[a-z0-9áéíóúüñ][a-z0-9áéíóúüñ-]{0,23}$/.test(e)) ? { error: 'minúsculas, números y guiones; hasta 24 letras cada una' }
                    : [...new Set(lista)].join(',');
            });
        }
        // vacío: en ninguna pantalla. Las claves son las de las pestañas (⚙ pestañas) y las vistas de un hilo
        if (a.clave === 'campo') {
            return campo({ ...base, tipo: 'texto', vacio: 'en ninguna pantalla',
                ayuda: `${a.ayuda}. Pantallas: ${ctx.dashboard.pestanas().map(p => p.clave).join(', ')}, conversacion, lectura; * las demás` },
            t => t.split(',').every(x => !x.trim() || /^\s*[^=\s]+\s*=\s*(banda|fondo|nada)(\s+\d*\.?\d+)?\s*$/.test(x))
                ? t.split(',').map(x => x.trim()).filter(Boolean).join(', ') : { error: 'cada una «pantalla=banda|fondo|nada [intensidad]», separadas por coma' });
        }
        if (a.clave === 'columnas') return campo({ ...base, tipo: 'numero', vacio: 'todo el ancho', unidad: 'columnas', min: 40, max: 400, entero: true }, t => Number(t || 0));
        return campo({ ...base, tipo: 'texto' });
    };
    /** Los que se cambian aquí. Qué agentes y qué pestañas se ven no: lo dicen la grilla y las filas de arriba, para todos
     *  los modos; y lo de proyectos, ⚙ proyectos. */
    const ajustes = () => modos.ajustes().filter(x => x.clave !== 'agentes' && x.clave !== 'filas' && !deProyectos(x));
    const campos = camposDeConfig({
        // la del modo puesto: con otro, lo que se estaba diciendo de un cambio ya no va
        get direccion() { return `config:modos/${modos.puesto().clave}`; }, titulo: 'este modo', seVe: () => ctx.seVe('modos'), pintar: () => seccion.pintar(),
        declarados: () => Object.fromEntries(ajustes().map(a => [a.clave, deAjuste(a)])),
    });

    /** Los ajustes del modo puesto, por grupos, y lo que hay que saber de ellos. */
    const filasDeAjustes = (cambios: Record<string, unknown>): string => {
        const todos = ajustes();
        if (!todos.length) return LEYENDO;
        const aMano = todos.filter(a => a.clave in cambios).map(a => a.nombre);
        const tema = modos.tema();
        return (aMano.length ? nota(`A mano, hasta cambiar de modo: ${esc(aMano.join(', '))}.`) : '')
            + [...new Set(todos.map(a => a.grupo))].map(g => subgrupo({ clave: `modos:ajustes:${g}`, titulo: g, ayuda: `los ajustes de ${g}`,
                filas: () => campos.filas(todos.filter(a => a.grupo === g).map(a => a.clave))
                    // el tema del mundo le gana al del modo: se dice cuál se ve y por qué
                    + (todos.some(a => a.grupo === g && a.clave === 'tema') ? nota(`${tema.por === 'mundo' ? `Se ve ${esc(temas.nombre(tema.clave))}, el tema del mundo «${esc(mundo.puesto().mundo)}» `
                        + '(<a data-accion="config" data-valor="mundos">⚙ mundos</a>); elegir otro aquí vale mientras sigas en él. ' : ''}`
                        + 'El color de cada tinta, en <a data-accion="config" data-valor="temas">⚙ temas</a>; los temas y las densidades, uno al lado del otro, en '
                        + '<a href="/componentes" target="_blank">el catálogo</a>.') : '') })).join('');
    };

    const nuevo = async () => {
        const nombre = (await ui.campo({
            titulo: 'Modo nuevo', placeholder: 'lectura',
            ayuda: 'con lo que se ve ahora (el modo puesto y lo cambiado a mano). En minúsculas, letras, números y guiones.',
            validar: t => /^[a-z][a-z0-9-]{0,23}$/.test(t.trim()) ? undefined : 'en minúsculas: letras, números y guiones',
        }))?.trim();
        if (!nombre) return;
        const valores: Record<string, modos.Valor> = {};
        // lo de proyectos va en ⚙ proyectos: un modo nuevo lo lleva solo si el puesto todavía lo dice
        for (const a of modos.ajustes()) { const v = modos.valor(a.clave); if (v !== undefined && !(deProyectos(a) && !v)) valores[a.clave] = v; }
        // armado sobre la misma actitud que el puesto: hecho en foco, sigue siendo de foco
        const r = await cli.guardarModo(nombre, valores, nombre, modos.baseDeNuevo(nombre));
        if (!r.datos) { void ui.falla(`telar: no se pudo: ${r.error ?? 'sin respuesta'}`); return; }
        modos.recibir(r.datos.modos);
        void ui.estado(modos.cambiar(nombre) ? `telar: modo «${nombre}» guardado y puesto`
            : `telar: modo «${nombre}» guardado; este mundo no lo tiene, así que no se puso (⚙ mundos › modos)`, 5000);
    };

    const borrar = async (clave: string) => {
        const m = modos.lista().find(x => x.clave === clave);
        if (!m) return;
        const texto = m.de_fabrica ? `¿Volver «${m.nombre}» a como viene de fábrica?` : `¿Borrar el modo «${m.nombre}»?`;
        const boton = m.de_fabrica ? 'Volver' : 'Borrar';
        if (await ui.aviso(texto, boton, { destruye: true }) !== boton) return;
        const r = await cli.borrarModo(clave);
        if (!r.datos) { void ui.falla(`telar: no se pudo: ${r.error ?? 'sin respuesta'}`); return; }
        modos.recibir(r.datos.modos);
    };

    const seccion = {
        clave: 'modos',
        nombre: 'modos',
        ayuda: 'los modos de la página: qué dice cada uno, cambiarlos, uno nuevo',
        // de qué mundo es cada agente (`GET /mundos`), para el cruce de la grilla: llega aparte y repinta solo
        abrir: () => { seccion.pintar(); void mundo.leerDetalle(); return modos.leer(); },
        pintar(): void {
            const puesto = modos.puesto();
            const cambios = modos.cambiosAMano();
            const n = Object.keys(cambios).length;
            const suyo = mundo.mundo()?.nombre ?? 'ambos';
            campos.usar();
            ctx.pintar([secciones([
                grupo({ clave: 'modos:lista', titulo: 'modos', ayuda: 'uno a la vez; cuál está puesto es de este navegador',
                    nuevo: botonNuevo({ accion: 'modo-nuevo' }, 'un modo nuevo, con lo que se ve ahora'),
                    filas: () => modos.lista().map(m => {
                        const es = m.clave === puesto.clave, puede = !es && modos.permitido(m.clave);
                        return item({ titulo: m.nombre, inicio: [marcaUna(es)], prefijo: [{ icono: iconoDe(m), tono: 'tenue' }], sufijo: [{ texto: resumen(m), tono: 'tenue' }],
                            apagada: !es && !puede, ayuda: `${es ? 'el puesto' : puede ? 'clic: ponerlo' : `${suyo} no lo tiene: ⚙ mundos › modos`} · ${resumen(m)}`,
                            ...es || puede ? m.cambiado && m.de_fabrica ? { meta: { texto: 'cambiado', tono: 'tenue' as const } } : {} : { meta: { texto: `no es de ${suyo}`, tono: 'tenue' as const } },
                            ...puede ? { accion: 'modo-poner', datos: { valor: m.clave } } : {},
                            ...m.cambiado ? { menu: { accion: 'modo-menu', icono: I.menu, ayuda: m.de_fabrica ? 'ponerlo, o volverlo a como viene de fábrica' : 'ponerlo o borrarlo', datos: { valor: m.clave } } } : {} });
                    }).join('') + nota('⌥⇧F foco y vuelta · ⌥⇧M el siguiente · su ícono arriba, para elegir') }),
                grupo({ clave: 'modos:agentes', titulo: 'agentes', ayuda: 'cuáles salen en AGENTES, en cada modo; un clic lo cambia y queda guardado en ese modo',
                    filas: () => grillaAgentes(verModo, verMundo ?? mundo.puesto().mundo).join(''), vacia: { titulo: 'no hay agentes residentes', apagada: true, inicio: [null] } }),
                grupo({ clave: 'modos:pestanas', titulo: 'pestañas', ayuda: 'cuáles de DASHBOARD ve cada modo, en el orden en que las nombra; un clic la cambia y queda guardado en ese modo',
                    filas: () => pestanasDeModos(ctx) }),
                grupo({ clave: 'modos:ajustes', titulo: `«${puesto.nombre}», ahora`, ayuda: 'cada ajuste se cambia en este modo, hasta cambiar de modo',
                    acciones: n ? [{ accion: 'modo-guardar', icono: I.guardar, ayuda: `guardar en este modo ${n === 1 ? 'el cambio' : `los ${n} cambios`} a mano` },
                        { accion: 'modo-descartar', icono: I.deshacer, ayuda: 'descartarlos: volver a lo que dice el modo' }] as Accion[] : [],
                    filas: () => filasDeAjustes(cambios) }),
            ])]);
            campos.enfocar();
        },
        async accion(accion: string, valor: string, msg?: MensajeDia): Promise<boolean> {
            switch (accion) {
                case 'modo-poner':
                    if (valor && !modos.cambiar(valor)) void ui.estado('telar: este mundo no tiene ese modo (⚙ mundos › modos)', 4000);
                    return true;
                case 'modo-menu': {
                    const m = modos.lista().find(x => x.clave === valor);
                    if (!m) return true;
                    const e = await ui.menu([
                        ...valor !== modos.puesto().clave && modos.permitido(valor) ? [{ label: 'ponerlo', icono: I.modo, color: C.cambiar, como: 'poner' }] : [],
                        { label: m.de_fabrica ? 'volver a como viene de fábrica…' : 'borrarlo…', icono: m.de_fabrica ? I.deshacer : I.descartar, color: C.quitar, como: 'borrar' },
                    ], msg?.donde, m.nombre);
                    if (e?.como === 'poner') modos.cambiar(valor);
                    if (e?.como === 'borrar') await borrar(valor);
                    return true;
                }
                case 'modo-nuevo': await nuevo(); return true;
                case 'modo-guardar': {
                    const error = await modos.guardarCambios();
                    if (error) void ui.falla(`telar: no se pudo: ${error}`);
                    else void ui.estado(`telar: guardado en «${modos.puesto().nombre}»`, 4000);
                    return true;
                }
                case 'modo-descartar': modos.cambiar(modos.puesto().clave); return true;
                case 'modo-agente': if (valor) await alternarAgente(valor); return true;
                case 'modo-fila': if (valor) await alternarFila(valor); return true;
                case 'modo-filas-heredar': {
                    const m = modos.lista().find(x => x.clave === valor);
                    if (m && modos.deDonde(m, 'filas') === 'propio') {
                        const error = await modos.guardarFilas(m.clave, null);
                        if (error) void ui.falla(`telar: no se guardó: ${error}`);
                    }
                    return true;
                }
                case 'modo-agentes-ver': verModo = valor; seccion.pintar(); return true;
                case 'modo-agentes-mundo': verMundo = valor === AMBOS ? '' : valor; seccion.pintar(); return true;
            }
            return false;
        },
    };
    return seccion;
};
