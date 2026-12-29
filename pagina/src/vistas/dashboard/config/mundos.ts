// Los mundos de la página (`[mundos]`, web/mundo.ts, telar.mundos): las partes de la vida que se miran por separado,
// con la misma forma que ⚙ modos. Arriba, los declarados y ambos: cuál está puesto y hasta cuándo, ponerlo a mano,
// borrarlo (en su ⋯); y el «+», uno nuevo, vacío. Debajo, de qué mundo es cada agente residente, en una grilla de solo lectura (un
// agente por fila, un mundo por columna, y por qué: la ruta que calza con su carpeta o la etiqueta de su hilo). Al final,
// lo que dice cada uno (color, tema, arte, etiquetas, rutas y, mientras queden, las áreas de antes): un clic cambia uno y lo escribe al tiro en la
// raíz, para todas las máquinas, solo esa línea (`PATCH /mundos/<n>`, telar.mundos_raiz); lo que solo vale en esta, lo dice.
//
// Bajo los mundos, las carpetas de la raíz: de cuál es cada una, y cambiarla con un clic (mundos-carpetas.ts).
//
// El horario tiene su parte, debajo de los mundos (componentes/horario-editor.ts): la vista previa de la semana (un
// renglón por día, cada mundo en su color, los choques y los huecos), cuál rige fuera de todo horario y, por cada mundo,
// el editor de sus tramos (los días, un clic cada uno; desde y hasta, de a 15 minutos). Lo editado es un borrador: la
// vista previa lo muestra al tiro, y «guardar» lo escribe en la raíz (`<raiz>/.telar/mundos.toml`, para todas las máquinas:
// telar.mundos_raiz) si se puede; uno que se pisa con otro mundo no se guarda, y lo dice el pie (y, si igual llega, el
// servidor, 422). Al guardar, la banda cambia al tiro si cambia el mundo que rige. Lo que ya es de otro mundo no se
// escribe: la ventana lo dice antes de mandarlo, y si igual llega, lo dice el servidor. El tema se elige ahí mismo, de una
// fila con cada tema pintado con sus propios colores (`selectorTemas`): la página lo lleva mientras ese mundo rige. El
// arte (el dibujo de su tarjeta en la ventana de mundos, ⌘M), igual, de una fila con cada uno (`selectorArtes`). Los
// modos también, de una fila con cada modo (`selectorModos`): un clic agrega o quita uno; el primero es al que entra la
// página, y un mundo tiene al menos uno (todos, sin la línea). Bajo sus modos, solo para mirar, las pestañas de DASHBOARD
// que quedan en ese mundo: la unión de las de sus modos (⚙ modos › pestañas), sin las que oculta ⚙ pestañas.
//
// En el teléfono la grilla no cabe: se elige el mundo arriba y debajo van sus agentes, uno por fila (como ⚙ modos).
// `selectorMundos` y `rayaMundo` los usa también la grilla de ⚙ modos, para el cruce con los mundos.

import * as cli from '../../../cli';
import { nuevo as botonNuevo } from '../../../componentes/acciones';
import { arte, arteDeMundo, artes, alRegistrar } from '../../../componentes/arte';
import { circulo } from '../../../componentes/circulo';
import { elegirUna, marcaUna } from '../../../componentes/elegir-una';
import * as hs from '../../../componentes/horario-editor';
import { item } from '../../../componentes/item';
import { decirMundo, decirTramo, tintaMundo, type TramoHorario } from '../../../componentes/modos-mundos';
import { pestanas } from '../../../componentes/pestanas';
import { secciones } from '../../../componentes/seccion';
import { marcaSiNo } from '../../../componentes/si-no';
import * as temas from '../../../componentes/temas';
import { TINTAS } from '../../../componentes/temas';
import { esc } from '../../../estilo';
import { C, I } from '../../../web/iconos';
import * as modosPagina from '../../../web/modos';
import * as filasModo from '../../../web/modos-pestanas';
import * as mundo from '../../../web/mundo';
import * as ma from '../../../web/mundos-agentes';
import { leerArtes } from '../../../web/mundos-ventana';
import * as ui from '../../../web/ui';
import type { MensajeDia } from '../vista';
import { camposDeConfig, type CampoConfig } from './campos-config';
import { abrirGrupo, grupo, subgrupo, varias } from './grupos';
import { pestanasEnOrden } from './pestanas';
import { htmlCarpetas } from './mundos-carpetas';
import { falla, LEYENDO, nota, type FabricaSeccion } from './seccion';

/** La marca de un mundo: una raya corta de su color, en su celda; sin mundo (sin clasificar, ambos), la celda vacía. */
export function rayaMundo(clave: string): string {
    const m = mundo.declarados().find(x => x.clave === clave);
    return `<span class="mu-ranura">${m ? `<span class="mundo-raya"${tintaMundo(m)}></span>` : ''}</span>`;
}

/** «ambos» como pestaña: la pestaña lleva su `valor` en `data-valor`, y un valor vacío no se escribe; quien atiende lo vuelve ''. */
export const AMBOS = '*';

/** Los mundos para elegir uno sobre una grilla (y ambos, salvo que `conAmbos` diga que no), como pestañas: la abierta, en su color; los demás, tenues, cada
 *  uno con su raya en el lugar del ícono. */
export function selectorMundos(elegido: string, accion: string, ayuda: string, conAmbos = true): string {
    const lista = mundo.declarados().map(m => ({ valor: m.clave, nombre: m.nombre, ayuda, color: m.color,
        icono: `<span class="mundo-raya"></span>` }));
    return pestanas({ pestanas: [...lista, ...conAmbos ? [{ valor: AMBOS, nombre: 'ambos', ayuda }] : []], activa: elegido === '' ? AMBOS : elegido,
        accion, nombre: 'mundo', clases: ['mu-elegir'] });
}

/** El nombre de un tema, como se muestra (ámbar, con su tilde; uno propio, su clave). */
const nombreTema = (clave: string): string => temas.nombre(clave);

/** Los temas para elegir el de un mundo, cada uno con sus propios colores (su fondo, su texto y sus tintas, en una fila de
 *  cuadros): los de fábrica y los propios (⚙ temas), el elegido con su círculo señalado, y al final «el del modo», que es no tener uno.
 *  Cada uno es un clic. */
export function selectorTemas(nombre: string, elegido: string): string {
    const opcion = (clave: string, texto: string, ayuda: string, muestra: string) =>
        `<a class="mu-tema${clave === elegido ? ' si' : ''}" data-accion="mundo-tema" data-valor="${esc(`${nombre} ${clave}`)}"`
        + `${clave ? ` data-tema="${esc(clave)}"` : ''} title="${esc(ayuda)}">${circulo(marcaUna(clave === elegido).circulo)}`
        + `${esc(texto)}${muestra}</a>`;
    const tintas = `<span class="mu-tintas">${TINTAS.map(t => `<span style="color: var(--${t})">■</span>`).join('')}</span>`;
    return `<div class="mu-temas">${temas.todos().map(t => opcion(t.clave, t.nombre, t.descripcion, tintas)).join('')}`
        + `${opcion('', 'el del modo', 'sin tema propio: los colores del modo puesto (⚙ modos › tema)', '')}</div>`;
}

/** Los modos que puede tener un mundo: los que manda `GET /mundos` o, de un telar de antes, los que conoce la página. */
const modosQueHay = (d: cli.JsonMundos): { clave: string; nombre: string }[] =>
    d.modos ?? modosPagina.lista().map(m => ({ clave: m.clave, nombre: m.nombre }));

/** Los modos que tiene un mundo, dichos: «todos», o sus nombres en su orden y al que entra la página. */
export function decirModos(elegidos: readonly string[], hay: readonly { clave: string; nombre: string }[]): string {
    if (!elegidos.length) return 'todos';
    const nombre = (k: string) => hay.find(x => x.clave === k)?.nombre ?? k;
    return `${elegidos.map(nombre).join(', ')}${elegidos.length > 1 ? ` · entra en ${nombre(elegidos[0])}` : ''}`;
}

/** Los modos que quedan después de un clic en uno: si los tenía, sin él (si era el último, no: «» y el porqué); si no, al
 *  final de la lista. Sin la línea son todos: quitar uno deja los demás, y tenerlos todos de nuevo es no declararlos
 *  (null). */
export function alternarModo(elegidos: readonly string[], hay: readonly string[], clave: string): { modos: string[] | null; error: string } {
    const antes = elegidos.length ? [...elegidos] : [...hay];
    const despues = antes.includes(clave) ? antes.filter(k => k !== clave) : [...antes, clave];
    if (!despues.length) return { modos: [...antes], error: 'un mundo tiene al menos un modo' };
    return { modos: hay.every(k => despues.includes(k)) ? null : despues, error: '' };
}

/** Los modos para elegir los de un mundo: cada uno con su sí o no (sin la línea, todos), y al final «todos», que es no
 *  declararlos. Cada uno es un clic. */
export function selectorModos(nombre: string, elegidos: readonly string[], hay: readonly { clave: string; nombre: string }[]): string {
    return varias(`los modos de ${nombre}`, 'mundo-modo', [...hay.map(m => {
        const si = !elegidos.length || elegidos.includes(m.clave);
        return { valor: `${nombre} ${m.clave}`, texto: m.nombre, si, ayuda: !elegidos.length ? `${nombre} tiene todos: un clic lo quita`
            : si ? `${m.clave === elegidos[0] ? 'al que entra la página · ' : ''}un clic lo quita` : 'un clic lo agrega, al final' };
    }), { valor: `${nombre} `, texto: 'todos', si: !elegidos.length, ayuda: 'sin la línea: todos los modos, también los propios que vengan' }]);
}

/** Los artes para elegir el de un mundo (componentes/arte.ts): los de fábrica y los de la raíz (`<raiz>/.telar/arte/`), y al
 *  final «el que le toca» (sin `arte`: el que se llama como el mundo o lo sugiere, o la órbita). `toca`: el que lleva ahora. */
export const selectorArtes = (nombre: string, elegido: string, toca: string): string =>
    elegirUna({ nombre: `el arte de ${nombre}`, elegida: `${nombre} ${elegido}`, accion: 'mundo-arte', opciones: [
        ...artes().map(a => ({ valor: `${nombre} ${a.clave}`, texto: a.nombre, ayuda: `${a.que || a.clave}${a.origen === 'archivo' ? ' (de la raíz)' : ''}` })),
        { valor: `${nombre} `, texto: 'el que le toca', ayuda: `sin arte propio: ahora, ${arte(toca)?.nombre ?? toca}` }] });

/** Lo que dice un mundo, en una línea: su horario, sus etiquetas, su tema y cuánto suyo hay. */
function resumen(m: cli.JsonMundos['mundos'][number], fuera: string): string {
    const n = (k: number, una: string, varias: string) => (k ? `${k} ${k === 1 ? una : varias}` : '');
    return [
        m.horario.length ? m.horario.map(decirTramo).join(', ') : m.nombre === fuera ? '' : 'sin horario: solo a mano',
        m.nombre === fuera ? 'fuera de todo horario' : '',
        m.tema ? `tema ${nombreTema(m.tema)}` : '',
        m.modos?.length ? `modos ${m.modos.join(', ')}` : '',
        m.etiquetas.length ? `etiquetas ${m.etiquetas.join(', ')}` : '',
        [n(m.rutas.length, 'ruta', 'rutas'), n(m.areas.length, 'área', 'áreas')].filter(Boolean).join(', '),
    ].filter(Boolean).join(' · ') || 'todavía nada suyo: lo de abajo';
}

/** El nombre de un mundo, en su color; "" es ambos, en el del texto. */
const nombreEnColor = (clave: string): string => {
    const m = mundo.declarados().find(x => x.clave === clave);
    return m ? `<span class="mundo-nombre"${tintaMundo(m)}>${esc(m.nombre)}</span>` : 'ambos';
};

/** Qué pasa con un agente fuera de su mundo (`fuera_de_su_mundo` en su agente.toml), en palabras: lo que dice cada
 *  opción del selector de la grilla. */
export const FUERA: Record<cli.FueraDeSuMundo, { texto: string; ayuda: (mundo: string) => string }> = {
    esconder: { texto: 'esconder', ayuda: m => `con otro mundo puesto no sale en ninguna parte, como todo lo de otro mundo; solo aquí, para configurarlo (el de fábrica). Lo de ${m}` },
    ver: { texto: 'ver', ayuda: m => `sale en todos los mundos, como uno sin clasificar (lo suyo sigue siendo de ${m})` },
};

/** Qué pasa con un agente fuera de su mundo: se elige una de las dos; un clic escribe su agente.toml. Uno sin mundo sale en
 *  todos: no tiene qué elegir. */
export function selectorFuera(a: cli.JsonAgenteMundo): string {
    if (!a.mundo) return '<span class="dim" title="sin mundo: sale en todos">—</span>';
    const elegido = a.fuera_de_su_mundo === 'ver' ? 'ver' : 'esconder';
    return elegirUna({ nombre: `${a.nombre}, fuera de su mundo`, elegida: `${a.clave} ${elegido}`, accion: 'mundo-agente-fuera',
        opciones: cli.FUERAS.map(f => ({ valor: `${a.clave} ${f}`, texto: FUERA[f].texto,
            ayuda: `${a.nombre}: ${FUERA[f].ayuda(a.mundo)}${f === elegido ? '' : ' · un clic lo escribe en su agente.toml'}` })) });
}

/** De qué mundo es cada agente: en un computador, la grilla (un agente por fila, un mundo por columna, por qué y, al
 *  final, qué pasa con él fuera de su mundo, que se elige ahí); en el teléfono, el mundo arriba y sus agentes debajo.
 *  Su mundo solo se mira: lo dice su carpeta o su hilo. */
function grillaAgentes(d: cli.JsonMundos, verMundo: string): string[] {
    const h: string[] = [];
    if (!d.agentes.length) return h;
    const declarados = mundo.declarados();
    const sale = (a: cli.JsonAgenteMundo, clave: string) =>
        `${a.nombre} ${ma.seVeEn(a.mundo, clave) ? 'sale' : 'no sale'} en ${declarados.find(x => x.clave === clave)?.nombre ?? 'ambos'}: ${ma.porQue(a)}`;
    const celda = (a: cli.JsonAgenteMundo, clave: string) => {
        const si = ma.seVeEn(a.mundo, clave);
        const suyo = !!a.mundo && a.mundo === clave;
        const m = declarados.find(x => x.clave === clave);
        return `<span class="ma-celda${si ? suyo ? ' suyo' : '' : ' no'}"${suyo ? tintaMundo(m) : ''} title="${esc(sale(a, clave))}">${marcaSiNo(si)}</span>`;
    };
    const iconoPor = (a: cli.JsonAgenteMundo) => a.por === 'etiqueta' ? I.etiqueta : a.por === 'ruta' ? I.carpeta : a.por === 'agente.toml' ? I.agente : '';
    const por = (a: cli.JsonAgenteMundo) => `<span class="mu-por" title="${esc(ma.porQue(a))}">`
        + `<span class="i">${iconoPor(a)}</span>${esc(a.valor || 'sin clasificar')}</span>`;
    // la grilla: los mundos fijos y, a lo ancho, por qué
    h.push(`<div class="ma-grilla mu-grilla" style="--fijas: ${declarados.length}"><div class="ma-fila ma-cab"><span></span>`);
    for (const m of declarados) h.push(`<span class="ma-modo mu-mundo"${tintaMundo(m)}>${rayaMundo(m.clave)}${esc(m.nombre)}</span>`);
    h.push('<span></span><span class="ma-modo" title="qué pasa con él con otro mundo puesto: se escribe en su agente.toml">fuera de su mundo</span></div>');
    for (const a of d.agentes) {
        h.push(`<div class="ma-fila"><span class="ma-agente">${esc(a.nombre)}</span>${declarados.map(m => celda(a, m.clave)).join('')}${por(a)}${selectorFuera(a)}</div>`);
    }
    h.push('</div>');
    // en el teléfono: el mundo arriba, sus agentes debajo, cada uno con por qué
    h.push(`<div class="ma-telefono">${selectorMundos(verMundo, 'mundo-agentes-ver', 'sus agentes')}`);
    for (const a of d.agentes) {
        const si = ma.seVeEn(a.mundo, verMundo);
        h.push(item({ titulo: a.nombre, inicio: [{ icono: si ? I.hecha : I.punto, tono: si ? 'acento' : 'tenue' }], apagada: !si, ayuda: sale(a, verMundo),
            meta: { ...iconoPor(a) ? { icono: iconoPor(a) } : {}, texto: ` ${a.valor || 'sin clasificar'}` } }));
        if (a.mundo) h.push(`<div class="mu-fuera"><span class="dim">fuera de ${esc(a.mundo)}</span>${selectorFuera(a)}</div>`);
    }
    h.push('</div>');
    h.push(nota('Uno sin clasificar sale en todos. Para cambiar el de uno: una ruta de su mundo (abajo), o una etiqueta a su hilo (⋯ › etiquetas…).'));
    return h;
}

/** Los campos de un mundo, en el orden en que se muestran. */
const CAMPOS: { clave: cli.CampoMundo; nombre: string; ayuda: string }[] = [
    { clave: 'horario', nombre: 'horario', ayuda: 'cuándo se pone solo' },
    { clave: 'color', nombre: 'color', ayuda: 'su tinta en la página' },
    { clave: 'tema', nombre: 'tema', ayuda: 'los colores de la página mientras rige: le gana al tema del modo' },
    { clave: 'arte', nombre: 'arte', ayuda: 'el dibujo animado de su tarjeta en la ventana de mundos (⌘M)' },
    { clave: 'interlocutor', nombre: 'interlocutor', ayuda: 'el agente con que hablas en él: el único que la barra muestra siempre, y el que abre «interlocutor:»' },
    { clave: 'modos', nombre: 'modos', ayuda: 'los de la banda de modos que tiene mientras rige; el primero es al que entra la página' },
    { clave: 'etiquetas', nombre: 'etiquetas', ayuda: 'un hilo con una de estas es de este mundo, viva donde viva' },
    { clave: 'areas', nombre: 'áreas', ayuda: 'lo de antes: una tarea que todavía dice una de estas áreas es de este mundo' },
    { clave: 'rutas', nombre: 'rutas', ayuda: 'lo que vive en estas carpetas es de este mundo' },
];

export const mundosSeccion: FabricaSeccion = ctx => {
    const pintarSiSeVe = () => { if (ctx.seVe('mundos')) seccion.pintar(); };
    mundo.alCambiar(pintarSiSeVe);
    // los artes de la raíz: se leen al montar la sección, y al llegar se repinta su fila
    alRegistrar(pintarSiSeVe);
    void leerArtes();
    // las pestañas de cada mundo salen de las de sus modos: si cambian (⚙ modos), se dice al tiro
    modosPagina.alCambiar(pintarSiSeVe);

    /** Las pestañas que quedan en un mundo, dichas: la unión de las de sus modos, en el orden de ⚙ pestañas. Solo se
     *  miran: se eligen en ⚙ modos. */
    const pestanasDelMundo = (claves: readonly string[]): string => {
        const hay = pestanasEnOrden(ctx).filter(p => !p.oculta);
        const susModos = modosPagina.lista().filter(x => !claves.length || claves.includes(x.clave));
        const union = filasModo.delMundo(susModos.map(modosPagina.filasDe), hay.map(p => p.clave));
        const todas = susModos.find(x => !filasModo.elegidas(modosPagina.filasDe(x)));
        return union === null ? `todas: «${todas?.nombre ?? ''}» las ve todas`
            : union.length ? union.map(k => hay.find(p => p.clave === k)?.nombre ?? k).join(', ') : 'ninguna';
    };
    /** en el teléfono, el mundo cuyos agentes se ven (undefined: el puesto) */
    let verMundo: string | undefined;
    let error = '';
    /** las carpetas de la raíz ya leídas, las que se abrieron, y por qué no se leyeron */
    let carpetas: cli.JsonCarpetasMundo | undefined;
    let errorCarpetas = '';
    const abiertas = new Set<string>();
    const leerCarpetas = () => cli.insistir(() => cli.carpetasMundo(['', ...abiertas]), () => ctx.seVe('mundos'), r => {
        carpetas = r.datos ?? carpetas;
        errorCarpetas = cli.motivo(r);
        pintarSiSeVe();
    });
    /** una escritura que puede cambiar de quién es una carpeta: si salió, se vuelven a leer */
    const conCarpetas = async (e: string): Promise<boolean> => { await leerCarpetas(); return guardo(e); };
    /** el horario que se está editando de cada mundo, sin guardar todavía (lo que no está, es lo guardado) */
    const borradores = new Map<string, TramoHorario[]>();
    /** los mundos cuyo horario se está guardando */
    const guardando = new Set<string>();

    const guardo = (e: string) => { if (e) void ui.falla(`telar: no se guardó: ${e}`); return !e; };

    /** el horario guardado de un mundo, como tramos */
    const guardado = (m: cli.JsonMundos['mundos'][number]): TramoHorario[] =>
        m.horario.map(t => ({ dias: [...t.dias], desde: t.desde, hasta: t.hasta }));
    /** el de cada mundo como se ve en la vista previa: el borrador, si hay; si no, el guardado */
    const delBorrador = (d: cli.JsonMundos) => d.mundos.map(m => ({ clave: m.nombre, tramos: borradores.get(m.nombre) ?? guardado(m) }));
    /** cambiar el borrador de un mundo (si queda igual a lo guardado, deja de ser borrador) y volver a dibujar */
    const cambiarBorrador = (nombre: string, f: (t: TramoHorario[]) => TramoHorario[]) => {
        const m = mundo.detalles()?.mundos.find(x => x.nombre === nombre);
        if (!m || guardando.has(nombre)) return;
        const nuevo = f((borradores.get(nombre) ?? guardado(m)).map(t => ({ ...t, dias: [...t.dias] })));
        if (hs.iguales(nuevo, guardado(m))) borradores.delete(nombre); else borradores.set(nombre, nuevo);
        seccion.pintar();
    };
    /** dónde vive un horario, en palabras: en la raíz (por el nombre de su carpeta) o solo aquí */
    const donde = (vive: string, d: cli.JsonMundos): string =>
        ({ raiz: `en ${cli.nombreRaiz(d.raiz)}: vale en todas las máquinas`, maquina: 'solo en esta máquina' } as Record<string, string>)[vive] ?? '';

    /** Guardar el horario de un mundo: lo revisa (como lo hará el servidor) y lo escribe; la banda lo toma al tiro. */
    const guardarHorario = async (nombre: string) => {
        const d = mundo.detalles();
        const tramos = borradores.get(nombre);
        if (!d || !tramos || guardando.has(nombre)) return;
        const otros = d.mundos.filter(x => x.nombre !== nombre).map(x => ({ clave: x.nombre, tramos: guardado(x) }));
        const r = hs.revisar(nombre, tramos, otros);
        if (r.error) { void ui.falla(`telar: no se guardó: ${r.error}`); return; }
        guardando.add(nombre);
        seccion.pintar();
        const antes = mundo.puesto().mundo;
        const e = await mundo.ajustar(nombre, { horario: r.textos.length ? r.textos : null });
        guardando.delete(nombre);
        if (!e) borradores.delete(nombre);
        if (ctx.seVe('mundos')) seccion.pintar();
        if (!guardo(e)) return;
        const ahora = mundo.puesto();
        const nombreDe = (k: string) => k || 'ambos';
        void ui.estado(`telar: horario de ${nombre} guardado${d.raiz ? ` en ${cli.nombreRaiz(d.raiz)}` : ''}`
            + `${ahora.mundo !== antes ? `: ahora rige ${nombreDe(ahora.mundo)}` : ''}`, 4000);
    };

    const avisa = (texto: string, peligro: boolean) => nota(`<span class="tono-${peligro ? 'peligro' : 'atencion'}"><span class="i">${I.alerta}</span> ${esc(texto)}</span>`);

    /** La parte del horario: la semana (con lo editado), cuál rige fuera de todo horario y el editor de cada mundo. */
    const parteHorario = (d: cli.JsonMundos): string => {
        const h: string[] = [];
        h.push(hs.htmlSemana(delBorrador(d), d.mundos.map(m => ({ clave: m.nombre, nombre: m.nombre, color: m.color })), d.fuera, new Date()));
        for (const c of hs.juntarChoques(hs.choques(delBorrador(d)))) h.push(avisa(`${hs.decirChoques(c)}: a esa hora rige ${d.fuera || 'ambos'} (fuera)`, true));
        h.push(campos.filas(['fuera']));
        for (const m of d.mundos) {
            const tramos = borradores.get(m.nombre) ?? guardado(m);
            const otros = d.mundos.filter(x => x.nombre !== m.nombre).map(x => ({ clave: x.nombre, tramos: guardado(x) }));
            const r = hs.revisar(m.nombre, tramos, otros);
            const vive = !m.horario.length ? 'sin horario' : donde(m.vive === 'maquina' || m.pisa?.includes('horario') ? 'maquina' : 'raiz', d);
            h.push(item({ tituloHtml: nombreEnColor(m.nombre), inicio: [null], sufijo: tramos.length ? [{ texto: tramos.map(t => decirTramo(t)).join(', '), tono: 'tenue' }] : [] }));
            h.push(hs.htmlEditor({ clave: m.nombre, nombre: m.nombre, color: m.color }, tramos,
                { cambiado: borradores.has(m.nombre), textos: r.textos, error: borradores.has(m.nombre) ? r.error : '',
                    guardando: guardando.has(m.nombre), vive }));
        }
        return h.join('');
    };

    /** Las horas de cada tramo son `<select>`: un cambio va al borrador. */
    const atarHoras = () => {
        for (const sel of document.querySelectorAll<HTMLSelectElement>('select[data-horario]')) {
            sel.addEventListener('change', () => {
                const [nombre, i, cual] = (sel.dataset.horario ?? '').split(' ');
                const n = Number(i), valor = Number(sel.value);
                if (!nombre || !Number.isInteger(n) || (cual !== 'desde' && cual !== 'hasta')) return;
                cambiarBorrador(nombre, ts => ts.map((t, k) => (k === n ? { ...t, [cual]: valor } : t)));
            });
        }
    };

    const campoDe = (clave: string) => CAMPOS.find(c => c.clave === clave)!;
    /** Los campos que se cambian donde se ven: el de fuera de todo horario y, de cada mundo, su color, su tema no (se elige
     *  viéndolo), sus etiquetas, sus áreas y sus rutas (`<mundo> <campo>`). Se escriben al tiro. */
    const declarados = (): Record<string, CampoConfig> => {
        const d = mundo.detalles();
        if (!d) return {};
        const vive = d.fuera_vive ? donde(d.fuera_vive, d) : '';
        const todos: Record<string, CampoConfig> = { fuera: {
            editable: { tipo: 'lista', nombre: 'fuera de todo horario', vacio: 'ambos', ayuda: `el que se pone cuando ningún horario rige${vive ? ` · ${vive}` : ''}`,
                valores: mundo.declarados().map(m => ({ valor: m.clave, nombre: m.nombre, tinta: m.color })) },
            valor: () => mundo.deFuera(), guardar: v => mundo.ponerFuera(v) } };
        for (const m of d.mundos) {
            const suyo = () => mundo.detalles()?.mundos.find(x => x.nombre === m.nombre);
            // la de otro mundo se puede elegir, pero se dice: dos del mismo color no se distinguen
            const deOtro = (c: string) => d.mundos.find(x => x.nombre !== m.nombre && x.color === c)?.nombre;
            todos[`${m.nombre} color`] = {
                editable: { tipo: 'lista', nombre: 'color', ayuda: campoDe('color').ayuda, vacio: `por orden: ${m.color}`,
                    valores: d.tintas.map(c => ({ valor: c, tinta: c, ...deOtro(c) ? { ayuda: `la de ${deOtro(c)}` } : {} })) },
                valor: () => suyo()?.color_propio ?? '', guardar: v => mundo.ajustar(m.nombre, { color: v || null }) };
            todos[`${m.nombre} interlocutor`] = {
                editable: { tipo: 'lista', nombre: 'interlocutor', ayuda: campoDe('interlocutor').ayuda, vacio: 'ninguno',
                    valores: d.agentes.map(a => ({ valor: a.clave, nombre: a.nombre })) },
                valor: () => suyo()?.interlocutor ?? '', guardar: v => mundo.ajustar(m.nombre, { interlocutor: v || null }) };
            // las listas, separadas por coma; lo que ya es de otro mundo, se dice antes de mandar
            const listas = {
                etiquetas: 'un hilo con una de estas es de este mundo, viva donde viva: le ganan a su carpeta. Separadas por coma',
                areas: 'lo de antes: las tareas que todavía dicen `area` en vez de su mundo (telar mundos migrar-tareas). Separadas por coma',
                rutas: 'carpetas relativas a la raíz (empresa/) o absolutas (~/worktrees/x-): con la barra final, esa carpeta y lo de '
                    + 'dentro; sin ella, también lo que empieza igual. Si calzan varias, gana la más larga. Separadas por coma',
            };
            for (const [campo, ayuda] of Object.entries(listas) as ['etiquetas' | 'areas' | 'rutas', string][]) {
                todos[`${m.nombre} ${campo}`] = { editable: { tipo: 'texto', nombre: campoDe(campo).nombre, ayuda, vacio: 'ninguna' },
                    valor: () => (suyo()?.[campo] ?? []).join(', '),
                    guardar: async t => {
                        const v = ma.leerLista(t);
                        if (campo === 'rutas') setTimeout(() => void leerCarpetas(), 0);
                        if (campo === 'etiquetas' && v.some(e => !/^[a-z0-9áéíóúüñ][a-z0-9áéíóúüñ-]{0,23}$/.test(e))) return 'minúsculas, números y guiones; hasta 24 letras cada una';
                        return ma.choque(mundo.detalles()?.mundos ?? [], m.nombre, campo, v) || mundo.ajustar(m.nombre, { [campo]: v.length ? v : null });
                    } };
            }
        }
        return todos;
    };
    const campos = camposDeConfig({ direccion: 'config:mundos', titulo: 'los mundos', declarados, seVe: () => ctx.seVe('mundos'), pintar: () => seccion.pintar() });

    /** Lo que dice un mundo, para cambiarlo: los campos, y lo que se elige viéndolo (su tema, su arte, sus modos). */
    const ajustesDe = (m: cli.JsonMundos['mundos'][number], d: cli.JsonMundos): string => {
        const suyo = arteDeMundo({ clave: m.nombre, arte: m.arte });
        /** el nombre de uno que se elige abajo, y lo que hay ahora */
        const fila = (campo: string, hay: string, fijas: { accion: string; icono: string; ayuda: string; datos: Record<string, string> }[] = []) =>
            item({ titulo: campoDe(campo).nombre, inicio: [null], sufijo: [{ texto: hay, tono: 'tenue' }], ayuda: campoDe(campo).ayuda, fijas });
        return campos.filas([`${m.nombre} color`, `${m.nombre} interlocutor`, `${m.nombre} etiquetas`, `${m.nombre} rutas`,
            // las áreas son lo de antes: se ven mientras queden (para quitarlas), y no se ofrecen
            ...m.areas.length ? [`${m.nombre} areas`] : []])
            + fila('tema', m.tema ? nombreTema(m.tema) : 'el del modo', m.tema ? [{ accion: 'config', icono: I.editar, datos: { valor: `temas:${m.tema}` },
                ayuda: `el color de cada tinta de ${nombreTema(m.tema)} (⚙ temas)` }] : [])
            + selectorTemas(m.nombre, m.tema ?? '')
            + fila('arte', `${suyo.nombre}${m.arte ? '' : ' · el que le toca'}`) + selectorArtes(m.nombre, m.arte ?? '', suyo.clave)
            + fila('modos', decirModos(m.modos ?? [], modosQueHay(d))) + selectorModos(m.nombre, m.modos ?? [], modosQueHay(d))
            + item({ titulo: 'pestañas', inicio: [null], sufijo: [{ texto: pestanasDelMundo(m.modos ?? []), tono: 'tenue' }], accion: 'config', datos: { valor: 'modos' },
                ayuda: 'la unión de las de sus modos, sin las que oculta ⚙ pestañas; se eligen en ⚙ modos › pestañas: un clic va allá' });
    };

    const nuevo = async () => {
        const hay = mundo.declarados().map(m => m.clave);
        const nombre = (await ui.campo({
            titulo: 'Mundo nuevo', placeholder: hay.length ? 'estudio' : 'trabajo',
            ayuda: 'su nombre: una palabra, sin espacios ni signos. Después, abajo, sus carpetas.',
            validar: t => ma.nombreNuevo(t.trim(), hay) || undefined,
        }))?.trim();
        if (!nombre) return;
        abrirGrupo('mundos:carpetas');
        if (await conCarpetas(await mundo.crear(nombre))) void ui.estado(`telar: mundo «${nombre}»: elige sus carpetas`, 4000);
    };

    const renombrar = async (nombre: string) => {
        const hay = mundo.declarados().map(m => m.clave);
        const n = (await ui.campo({
            titulo: `Renombrar «${nombre}»`, valor: nombre,
            ayuda: 'Lo suyo queda igual. Las tareas y los agentes que dicen el nombre de antes pasan al nuevo.',
            validar: t => (t.trim() === nombre ? undefined : ma.nombreNuevo(t.trim(), hay) || undefined),
        }))?.trim();
        if (!n || n === nombre) return;
        const r = await mundo.renombrar(nombre, n);
        if (!await conCarpetas(r.error)) return;
        const borrador = borradores.get(nombre);
        if (borrador) { borradores.delete(nombre); borradores.set(n, borrador); }
        const { tareas = 0, agentes = [], en = '', fallas = {} } = r.pasaron ?? {};
        const pasaron = [tareas ? `${tareas} ${tareas === 1 ? 'tarea' : 'tareas'}` : '', agentes.length ? `${agentes.length} ${agentes.length === 1 ? 'agente' : 'agentes'}` : ''].filter(Boolean).join(' y ');
        const mal = Object.entries(fallas).map(([que, por]) => `${que}: ${por}`);
        if (mal.length) void ui.falla(`telar: «${nombre}» ya es «${n}», pero algo quedó con el nombre de antes (se lee igual): ${mal.join('; ')}`);
        else void ui.estado(`telar: «${nombre}» ahora es «${n}»${pasaron ? `; con él, ${pasaron}` : ''}${en ? `. Las tareas viven en ${en}: se leen igual` : ''}`, 6000);
    };

    const borrar = async (nombre: string) => {
        const m = mundo.detalles()?.mundos.find(x => x.nombre === nombre);
        if (!m) return;
        const boton = 'Borrar';
        if (await ui.aviso(`¿Borrar el mundo «${nombre}»?`, boton, { destruye: true,
            detalle: [m.rutas.length ? `${m.rutas.length === 1 ? 'Su carpeta queda' : `Sus ${m.rutas.length} carpetas quedan`} sin mundo, o con el de la que las contiene` : 'No tiene carpetas',
                `; las tareas que lo dicen, con el de la carpeta de su proyecto. Lo que no es de ningún mundo sale en todos. Ningún documento cambia${mundo.detalles()?.raiz ? ', y vale en todas tus máquinas' : ''}.`].join('') }) !== boton) return;
        if (await conCarpetas(await mundo.borrar(nombre))) void ui.estado(`telar: mundo «${nombre}» borrado`, 4000);
    };

    const seccion = {
        clave: 'mundos',
        nombre: 'mundos',
        ayuda: 'las partes de la vida (trabajo, personal…): cuál está puesto, qué es de cada una y su horario; uno nuevo',
        async abrir(): Promise<void> {
            seccion.pintar();
            await Promise.all([leerCarpetas(), cli.insistir(mundo.leer, () => ctx.seVe('mundos'), r => {
                error = cli.motivo(r);
                pintarSiSeVe();
            })]);
        },
        pintar(): void {
            const d = mundo.detalles();
            const p = mundo.puesto();
            if (!d) { ctx.pintar(error ? falla(`no se pudieron leer: ${error}`) : [LEYENDO]); return; }
            const como = decirMundo(p, mundo.declarados(), new Date()).como;
            const fila = (clave: string, linea: string) => {
                const es = p.mundo === clave;
                return item({ tituloHtml: nombreEnColor(clave), inicio: [marcaUna(es)], sufijo: [{ texto: linea, tono: 'tenue' }],
                    ayuda: `${es ? 'el puesto' : 'clic: ponerlo a mano, hasta el próximo cambio del horario'} · ${linea}`,
                    ...es ? como ? { meta: { texto: como, tono: 'tenue' as const } } : {} : { accion: 'mundo-poner', datos: { valor: clave } },
                    fijas: es && p.por === 'a-mano' ? [{ accion: 'mundo-horario', icono: I.reloj, ayuda: 'volver al horario: que lo ponga él' }] : [],
                    ...clave ? { menu: { accion: 'mundo-menu', icono: I.menu, ayuda: 'ponerlo, su nombre, borrarlo', datos: { valor: clave } } } : {} });
            };
            campos.usar();
            const en = cli.nombreRaiz(d.raiz);
            // lo que no vale en todas las máquinas, en palabras: un mundo entero, o un campo que esta dice distinto
            const soloAqui = !d.raiz ? [] : d.mundos.flatMap(m => m.vive === 'maquina' ? [m.nombre] : [
                ...(m.pisa ?? []).map(k => `${campoDe(k).nombre} de ${m.nombre}`),
                // una ruta absoluta es siempre de la máquina: no hay adónde pasarla
                ...m.solo_aqui?.rutas?.some(r => !/^[~/]/.test(r)) ? [`rutas de ${m.nombre}`] : [],
                ...m.solo_aqui?.etiquetas?.length ? [`etiquetas de ${m.nombre}`] : [],
            ]);
            const avisos = [
                d.error_raiz ? avisa(`los mundos de ${en} no se leen, y no se pueden cambiar: ${d.error_raiz}`, true) : '',
                ...(d.sobran_raiz ?? []).map(x => avisa(x, false)),
                soloAqui.length ? nota(`Solo en esta máquina: ${esc(soloAqui.join(', '))}. Pasa a todas con <code>telar mundos migrar</code>, o al cambiarlo aquí.`) : '',
            ].join('');
            const elegido = verMundo ?? p.mundo;
            ctx.pintar([...falla(error ? `no se pudieron leer: ${error}` : ''), secciones([
                grupo({ clave: 'mundos:lista', titulo: 'mundos', ayuda: 'uno a la vez, o ambos; lo pone su horario, y a mano dura hasta el próximo cambio del horario',
                    nuevo: botonNuevo({ accion: 'mundo-nuevo' }, 'mundo nuevo: pide su nombre'),
                    filas: () => avisos + (d.mundos.length ? d.mundos.map(m => fila(m.nombre, resumen(m, d.fuera))).join('')
                        + fila('', `todo junto: la página no filtra${d.fuera ? '' : ' · fuera de todo horario'}`) + nota('⌥⇧0 el siguiente · su nombre arriba a la derecha, para elegir')
                        : nota('Sin mundos: la página no filtra nada. Un mundo dice qué es suyo (sus carpetas, las etiquetas de los hilos) y cuándo rige.')) }),
                ...d.mundos.length ? [
                    grupo({ clave: 'mundos:carpetas', titulo: 'carpetas', ayuda: 'de qué mundo es cada carpeta: un clic la cambia. Lo de adentro es del mismo, salvo lo que se elija aparte',
                        filas: () => carpetas ? falla(errorCarpetas ? `no se pudieron leer: ${errorCarpetas}` : '').join('') + htmlCarpetas({ datos: carpetas, mundos: mundo.declarados(), abiertas,
                            ver: elegido, elegir: selectorMundos(elegido || mundo.declarados()[0].clave, 'mundo-agentes-ver', 'sus carpetas', false) })
                            : errorCarpetas ? falla(`no se pudieron leer: ${errorCarpetas}`).join('') : LEYENDO }),
                    grupo({ clave: 'mundos:horario', titulo: 'horario', ayuda: 'cuándo rige cada uno; lo que editas se ve al tiro en la semana, y se escribe al guardar',
                        filas: () => parteHorario(d) }),
                    grupo({ clave: 'mundos:agentes', titulo: 'agentes', ayuda: 'en qué mundo sale cada uno (lo dice la ruta que calza con su carpeta, o una etiqueta de su hilo) y qué pasa con él fuera de su mundo',
                        filas: () => grillaAgentes(d, elegido).join(''), vacia: { titulo: 'no hay agentes residentes', apagada: true, inicio: [null] } }),
                    grupo({ clave: 'mundos:ajustes', titulo: 'ajustes', ayuda: `cada uno queda escrito al tiro${d.raiz ? `, en ${en}: vale en todas tus máquinas` : ' en la configuración de esta máquina'}`,
                        filas: () => d.mundos.map(m => subgrupo({ clave: `mundos:ajustes:${m.nombre}`, titulo: m.nombre, ayuda: `los ajustes de ${m.nombre}`, filas: () => ajustesDe(m, d) })).join('')
                            + nota('Los temas, lado a lado y con su contraste, en <a href="/componentes#tokens" target="_blank">el catálogo</a>; los artes, animados, <a href="/componentes#mundos/artes" target="_blank">también</a>.') }),
                ] : [],
            ])]);
            campos.enfocar();
            atarHoras();
        },
        async accion(accion: string, valor: string, msg?: MensajeDia): Promise<boolean> {
            switch (accion) {
                case 'horario-dia': {
                    // «<mundo> <tramo> <día>»
                    const [nombre, i, dia] = valor.split(' ');
                    cambiarBorrador(nombre, ts => ts.map((t, k) => (k === Number(i) ? hs.alternarDia(t, Number(dia)) : t)));
                    return true;
                }
                case 'horario-quitar': {
                    const [nombre, i] = valor.split(' ');
                    cambiarBorrador(nombre, ts => ts.filter((_, k) => k !== Number(i)));
                    return true;
                }
                case 'horario-tramo': cambiarBorrador(valor, ts => [...ts, hs.tramoNuevo(ts)]); return true;
                case 'horario-deshacer': borradores.delete(valor); seccion.pintar(); return true;
                case 'horario-guardar': await guardarHorario(valor); return true;
                case 'mundo-poner': mundo.poner(valor); return true;
                case 'mundo-horario': mundo.volverAlHorario(); return true;
                case 'mundo-menu': {
                    const e = await ui.menu([
                        ...valor !== mundo.puesto().mundo ? [{ label: 'ponerlo', icono: I.planeta, color: C.cambiar, como: 'poner' }] : [],
                        { label: 'cambiarle el nombre…', icono: I.renombrar, color: C.cambiar, como: 'renombrar' },
                        { label: 'borrarlo…', icono: I.descartar, color: C.quitar, como: 'borrar' },
                    ], msg?.donde, valor);
                    if (e?.como === 'poner') mundo.poner(valor);
                    if (e?.como === 'renombrar') await renombrar(valor);
                    if (e?.como === 'borrar') await borrar(valor);
                    return true;
                }
                case 'mundo-nuevo': await nuevo(); return true;
                case 'carpeta-abrir':
                    if (abiertas.delete(valor)) seccion.pintar();
                    else { abiertas.add(valor); await leerCarpetas(); }
                    return true;
                case 'carpeta-mundo': {
                    const [ruta, m] = JSON.parse(valor) as [string, string];
                    await conCarpetas(await mundo.asignar(ruta, m));
                    return true;
                }
                case 'carpeta-suelta': {
                    const [ruta, nombre] = JSON.parse(valor) as [string, string];
                    const suyas = mundo.detalles()?.mundos.find(x => x.nombre === nombre)?.rutas.filter(r => r !== ruta);
                    if (suyas) await conCarpetas(await mundo.ajustar(nombre, { rutas: suyas.length ? suyas : null }));
                    return true;
                }
                case 'mundo-agentes-ver': verMundo = valor === AMBOS ? '' : valor; seccion.pintar(); return true;
                case 'mundo-agente-fuera': {
                    // «<agente> <esconder|ver>»: se escribe en su agente.toml y se sube; la página lo aplica al tiro
                    const i = valor.lastIndexOf(' ');
                    const f = valor.slice(i + 1) as cli.FueraDeSuMundo;
                    if (i > 0 && cli.FUERAS.includes(f)) guardo(await mundo.ponerFueraDeSuMundo(valor.slice(0, i), f));
                    return true;
                }
                case 'mundo-tema': {
                    // «<mundo> <tema>»; sin tema, «<mundo> »: el del modo
                    const i = valor.lastIndexOf(' ');
                    if (i > 0) guardo(await mundo.ajustar(valor.slice(0, i), { tema: valor.slice(i + 1) || null }));
                    return true;
                }
                case 'mundo-arte': {
                    // «<mundo> <arte>»; sin arte, «<mundo> »: el que le toca
                    const i = valor.lastIndexOf(' ');
                    if (i > 0) guardo(await mundo.ajustar(valor.slice(0, i), { arte: valor.slice(i + 1) || null }));
                    return true;
                }
                case 'mundo-modo': {
                    // «<mundo> <modo>»; sin modo, «<mundo> »: todos
                    const i = valor.lastIndexOf(' ');
                    const d = mundo.detalles();
                    const m = d?.mundos.find(x => x.nombre === valor.slice(0, i));
                    if (i <= 0 || !d || !m) return true;
                    const clave = valor.slice(i + 1);
                    if (!clave) { if (m.modos?.length) guardo(await mundo.ajustar(m.nombre, { modos: null })); return true; }
                    const r = alternarModo(m.modos ?? [], modosQueHay(d).map(x => x.clave), clave);
                    if (r.error) { void ui.estado(`telar: ${r.error}`, 4000); return true; }
                    guardo(await mundo.ajustar(m.nombre, { modos: r.modos }));
                    return true;
                }
            }
            return false;
        },
    };
    return seccion;
};
