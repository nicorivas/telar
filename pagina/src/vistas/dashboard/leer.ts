// La ficha de un ítem de una pestaña de lectura: un proveedor con `pestana` y `vista = "lectura"` (un feed de cosas
// para leer). Es la misma ficha que la de una tarea (`telar tarea`, el contrato de una página: título, subtítulo,
// bloques y acciones, y los campos que solo usa esta vista: `temas`, `fuente`, `fecha`, `estado`, `relevante`,
// `comentarios`, `guardada` y `original`), dibujada para leerla con calma y no para despacharla. De arriba abajo, en
// el orden en que se lee (docs/contratos.md, «La ficha de una lectura»):
//
//   título                                        (con serifa: es lo primero)
//   de dónde viene                                (la fuente, una línea, tenue)
//   ● núcleo · alta · tuya                        (por qué está aquí: el carril y su prioridad, en una línea)
//   leer el original · en la web                  (el original en markdown, en el visor, donde se comenta)
//   ─ RESUMEN ─────────────────────────────────   una sección por bloque de texto, cada una con su cabecera de la casa
//   ─ RELEVANCIA · NÚCLEO ─────────────────────   (componentes/seccion.ts) y su línea de borde a borde; la del curador
//   ─ VÍNCULOS ───────────────────────────────    (el bloque `destacado`), con la raya de su color y solo su primer
//   ─ COMENTARIOS ─────────────────────────────   párrafo a la vista. Los vínculos, al lado en el escritorio (relaciones.ts)
//   ─ › MÁS ──────────────────────────────────    plegada: los temas, la fuente entera, las fechas y los enlaces
//   sigue: el título del próximo
//   ┌ ✓ relevante │ ✗ no relevante │ vincular │ guardar ┐   el pie de lo elegido (pie-elegido.ts): los actos
//   └ [comentario ▾] escribe un comentario…   ➤ ┘         y, debajo, la barra de mensaje, que deja un comentario
//
// En el teléfono, una sola fila arriba y una abajo (web/juntar.ts, el enfoque): los actos van en íconos en la barra de la
// pantalla, junto a «‹» y ← → (`actosEnBarra`), y el pie queda en la barra de mensaje.
//
// **Tres actos independientes**, cada uno por su lado (desde el 28-nov-2026), por el `rol` de su acción en la ficha:
// - relevante o no (`relevante`, `no-relevante`): un clic, sin pedir porqué; el elegido queda marcado;
// - comentar (`comentar`): la barra de mensaje del pie, con «comentario» de destino (web/mensaje.ts, `propio`): ⏎ lo
//   guarda en la ficha, con su fecha, cuantas veces se quiera; la misma barra puede mandarlo a un hilo o a un agente;
// - vincular (`vincular`, `desvincular`): al tiro y sin guardar, en la ventana de vincular (vincular.ts, y su HTML en
//   componentes/vincular.ts), que es la frase del vínculo: «esta lectura → tipo → nota, porque …», con la nota destino
//   rotulada debajo. El botón del pie elige la nota (las propuestas, las que nombra el texto u otra del grafo) y la abre;
//   un clic en una tarjeta de «vínculos» también. «vínculos» lista lo vinculado con esa misma frase.
// «Guardar en la biblioteca» (`guardar`) sigue aparte. Una ficha que no trae esos roles (un proveedor de antes) pone
// sus acciones tal cual en el pie, y lo que eligió en «vínculos» viaja con la que lleva `{conexiones}`.
//
// Sus estilos, en media/css/leer.css; el pie, en dia.css.

import * as cli from '../../cli';
import type { Boton } from '../../componentes/boton';
import type { AccionDePantalla } from '../../componentes/pantalla';
import { circulo } from '../../componentes/circulo';
import { pieza } from '../../componentes/item';
import { cabecera, Plegado, type Memoria } from '../../componentes/seccion';
import { esc } from '../../estilo';
import { C, I } from '../../web/iconos';
import * as guardado from '../../web/guardado';
import * as ui from '../../web/ui';
import { mdSimple } from './pagina';
import { NOMBRE_PRI, marcasLectura } from './fila-tarea';
import { deLaNota } from './nota';
import { pieConBotones } from './pie-elegido';
import * as relaciones from './relaciones';
import { abrirVincular } from './vincular';

/** Lo que la ficha necesita además de la página: la fila del ítem en la lista (su color, sus etiquetas, su avance), el
 *  ítem que sigue y el anterior en la pestaña, y lo que se respondió aquí si la ficha todavía no lo dice. */
export interface Contexto {
    pagina: cli.JsonPagina;
    fila?: cli.JsonFila & { etiquetas?: string[] };
    siguiente?: { titulo: string };
    anterior?: { titulo: string };
    /** lo anotado en esta pasada («✓ me interesa: porque…»), si la ficha releída no trae su `estado` */
    anotado?: string;
    /** la clave de la ficha (`leer:<proveedor>:<id>`): sus borradores (web/guardado.ts) y lo que se recuerda de ella */
    clave: string;
    /** el acto que se está haciendo (su rol): su botón gira y los demás esperan */
    ocupado?: string;
}

/** Los actos de una lectura, por el `rol` de su acción (docs/contratos.md). */
export const ROL = { si: 'relevante', no: 'no-relevante', comentar: 'comentar', vincular: 'vincular', desvincular: 'desvincular',
    guardar: 'guardar' } as const;

/** El número de la acción de ese rol en la ficha; -1 si no la trae. */
export const indiceRol = (p: cli.JsonPagina | undefined, rol: string): number => (p?.acciones ?? []).findIndex(a => a.rol === rol);

/** Si la ficha trae sus actos por rol (la de ahora): si no, sus acciones van tal cual en el pie. */
export const conActos = (p: cli.JsonPagina | undefined): boolean =>
    [ROL.si, ROL.comentar, ROL.vincular].some(r => indiceRol(p, r) >= 0);

/** Si los vínculos se hacen al tiro (la ficha trae `vincular`), o viajan con la acción que guarda (la de antes). */
const alTiro = (p: cli.JsonPagina | undefined): boolean => indiceRol(p, ROL.vincular) >= 0;

const llano = (t: string) => t.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '');

/** «escribirle a Claude» del proveedor es la instrucción (el ícono de la barra), no una respuesta. */
const esEscribir = (a: cli.JsonAccionPagina) => !!(a.al_hilo && a.mensaje && a.pide);

// ── lo que se recuerda ───────────────────────────────────────────────────────────

/** Cómo dejó la persona cada sección (plegada o abierta): en el navegador, para todas las fichas. */
const memoria: Memoria = {
    get<T>(clave: string): T | undefined { try { return JSON.parse(localStorage.getItem(clave) ?? 'null') ?? undefined; } catch { return undefined; } },
    update(clave: string, valor: unknown) { try { localStorage.setItem(clave, JSON.stringify(valor)); } catch { /* sin almacén: dura lo que la página */ } return Promise.resolve(); },
};
const plegado = new Plegado(() => memoria, 'telar.leer.plegado');

/** De cada ficha, mientras dure la página: la tarjeta de vínculo abierta (por su ruta: la ficha se repinta después de
 *  cada acto), si el texto del curador se ve entero, y las notas del grafo que se buscaron para vincular y todavía no. */
interface DeLaFicha { abierta?: string; entera?: boolean; buscadas: { ruta: string; titulo: string }[] }
const recordado = new Map<string, DeLaFicha>();
const deFicha = (clave: string): DeLaFicha => {
    let r = recordado.get(clave);
    if (!r) { r = { buscadas: [] }; recordado.set(clave, r); }
    return r;
};

// ── lo de arriba ────────────────────────────────────────────────────────────────

/** Los temas, la fuente y la fecha los dice la ficha; si no los trae, se adivinan: los temas son las etiquetas de su
 *  fila que no son el carril, y lo que queda del subtítulo sin el carril ni los temas es de dónde viene. */
function encabezado(c: Contexto): { carril: string; color: string; temas: { nombre: string; nota: string }[]; procedencia: string } {
    const p = c.pagina;
    const carril = (c.fila?.avance ?? '').split(' ')[0].split(':')[0];
    const temas = p.temas
        ? p.temas.map(t => (typeof t === 'string' ? { nombre: t, nota: '' } : { nombre: t.nombre, nota: t.nota ?? '' }))
        : (c.fila?.etiquetas ?? []).filter(e => llano(e) !== llano(carril) && e !== 'equipo' && e !== 'sin-tema').map(nombre => ({ nombre, nota: '' }));
    let procedencia = [p.fuente, p.fecha].filter(Boolean).join(' · ');
    if (!procedencia) {
        const fuera = new Set([llano(carril), llano(temas.map(t => t.nombre).join(', ')), ...temas.map(t => llano(t.nombre))]);
        procedencia = (p.subtitulo ?? '').split(' · ').filter(s => !fuera.has(llano(s))).join(' · ');
    }
    return { carril, color: c.fila?.color || 'verde', temas, procedencia };
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** «2026-11-28 10:14» → «28 nov · 10:14» (con el año si no es este). Lo que no se entiende, tal cual. */
export function cuando(f: string, hoy = new Date()): string {
    const m = /^(\d{4})-(\d\d)-(\d\d)(?:[ T](\d\d:\d\d))?/.exec(f);
    if (!m) return f;
    const dia = `${Number(m[3])} ${MESES[Number(m[2]) - 1]}${Number(m[1]) !== hoy.getFullYear() ? ` ${m[1]}` : ''}`;
    return m[4] ? `${dia} · ${m[4]}` : dia;
}

/** El original de la ficha: el que se lee en el visor (markdown, en su máquina), en la web, o por qué no se bajó. Sin el
 *  campo (un proveedor de antes), la primera acción de `tipo: abrir`. */
export function originalDe(p: cli.JsonPagina): { visor: string; web: string; falla: string; fecha: string; comentarios: number; k: number } {
    const k = (p.acciones ?? []).findIndex(a => a.tipo === 'abrir' && a.enlace);
    const o = p.original;
    const visor = o?.ruta ? (o.maquina ? `${o.maquina}:${o.ruta}` : o.ruta) : '';
    return { visor, web: o?.url || (k >= 0 ? p.acciones![k].enlace ?? '' : ''), falla: o?.falla ?? '', fecha: o?.fecha ?? '',
        comentarios: visor ? o?.comentarios ?? 0 : 0, k };
}

/** Abrir el original en el visor (donde se comenta seleccionando). Devuelve si había uno. */
export function abrirOriginal(p: cli.JsonPagina | undefined): boolean {
    const o = p ? originalDe(p) : undefined;
    if (!o?.visor) return false;
    void ui.abrirArchivo(o.visor);
    return true;
}

/** Lo que necesita la ventana de la instrucción (web/instruccion.ts) o la barra de mensaje para abrir un hilo con esta
 *  lectura: un hilo nuevo, que se llama como ella, con lo que la ficha ya tiene como contexto libre (va entero, debajo de
 *  lo pedido). Una lectura no es una entidad con hilo propio (no hay «su hilo»): por eso no va como fila ni con
 *  dirección, que la llevaría al agente de los pendientes; si la ficha trae su dirección, va escrita en el texto, para
 *  que el hilo la nombre. Lo que va: el título, el enlace al original (y dónde está en markdown), de dónde viene y su
 *  fecha, los temas, cada bloque (el resumen, el porqué, de dónde salió, con sus enlaces), sus vínculos (los hechos y los
 *  propuestos, con su tipo y su porqué), lo respondido (`estado`, o lo anotado en esta pasada), los comentarios con su
 *  fecha, y lo escrito sin mandar (`escrito`). `pestana`: el nombre de
 *  la pestaña, para decir de dónde vino. */
export function paraUnHilo(c: Contexto, escrito = '', pestana = 'leer'): { titulo: string; nombre: string; contexto: cli.ContextoLibre } {
    const p = c.pagina;
    const e = encabezado(c);
    const o = originalDe(p);
    const enlace = o.web || c.fila?.url || '';
    const una = (t: string) => t.replace(/\s+/g, ' ').trim();
    const lineas: string[] = [`lectura: ${una(p.titulo)}`];
    const direccion = c.fila?.direccion || p.direccion || '';
    if (direccion) lineas.push(`dirección: ${direccion}`);
    if (enlace) lineas.push(`original: ${enlace}`);
    if (o.visor) lineas.push(`el original en markdown: ${o.visor}`);
    if (e.procedencia) lineas.push(`de dónde viene: ${una(e.procedencia)}`);
    if (e.temas.length) lineas.push(`temas: ${e.temas.map(t => (t.nota ? `${t.nombre} (${t.nota})` : t.nombre)).join(', ')}`);
    if (c.fila?.id) lineas.push(`id en el feed: ${c.fila.id}`);
    for (const b of p.bloques) {
        const items = (b.items ?? []).map(x => `- ${una(x.titulo)}${x.enlace && !x.titulo.includes(x.enlace) ? ` (${x.enlace})` : ''}`);
        if (!b.texto?.trim() && !items.length) continue;
        lineas.push('', `${b.titulo ? una(b.titulo) : 'nota'}:`);
        if (b.texto?.trim()) lineas.push(b.texto.trim());
        lineas.push(...items);
    }
    // los vínculos con las notas de la persona: los que hizo y los que propone la ficha, con su tipo y su porqué
    const vinculos = (p.conexiones ?? []).map(k => `- ${k.elegida ? 'vinculada' : 'propuesta'}: ${k.tipo ? `${k.tipo} ` : ''}`
        + `${una(k.titulo || k.nota)} (${k.nota})${k.porque?.trim() ? `: ${una(k.porque)}` : ''}`);
    if (vinculos.length) lineas.push('', 'vínculos con mis notas:', ...vinculos);
    const estado = (p.estado || c.anotado || '').trim();
    if (estado) lineas.push('', `lo que respondí: ${estado}`);
    if (p.comentarios?.length) lineas.push('', 'mis comentarios:', ...p.comentarios.map(k => `- ${k.fecha}: ${k.texto.trim()}`));
    if (escrito.trim()) lineas.push('', 'lo que escribí y no mandé:', escrito.trim());
    const titulo = una(p.titulo);
    return { titulo, nombre: titulo, contexto: { titulo, texto: lineas.join('\n'), origen: `la pestaña «${pestana}»` } };
}

// ── el HTML ─────────────────────────────────────────────────────────────────────

/** Una sección de la ficha: su cabecera de la casa (la flecha de plegar, el título, la cuenta y sus acciones) y su cuerpo,
 *  plegado si la persona la dejó así. */
function seccion(clave: string, titulo: string, cuerpo: string, o: { ayuda: string; cuenta?: number; abierta?: boolean;
    clase?: string; estilo?: string; acciones?: Parameters<typeof cabecera>[0]['acciones'] }): string {
    const abierta = plegado.abierta(clave, o.abierta ?? true);
    return `<section class="sec-leer${o.clase ? ` ${o.clase}` : ''}${abierta ? '' : ' plegada'}" data-sec="${esc(clave)}"${o.estilo ? ` style="${o.estilo}"` : ''}>`
        + cabecera({ clave, titulo, cuenta: o.cuenta, ayuda: o.ayuda, abierta, accion: 'leer-seccion', acciones: o.acciones })
        + `<div class="sec-cuerpo">${cuerpo}</div></section>`;
}

/** El texto de un bloque. El del curador (`destacado`), solo su primer párrafo, salvo que se pida entero: lo demás,
 *  a un clic. */
function textoDe(b: cli.JsonPagina['bloques'][number], entera: boolean): string {
    const texto = (b.texto ?? '').trim();
    if (!b.destacado || entera) return `<div class="prosa">${mdSimple(texto)}</div>`;
    const parrafos = texto.split(/\n\s*\n/);
    if (parrafos.length < 2) return `<div class="prosa">${mdSimple(texto)}</div>`;
    const resto = parrafos.length - 1;
    return `<div class="prosa">${mdSimple(parrafos[0])}</div>`
        + `<a class="el-resto" data-leer-entera title="verlo entero aquí">el resto <span class="tenue">· ${resto} ${resto === 1 ? 'párrafo' : 'párrafos'} más</span></a>`;
}

/** El HTML de la ficha (sin el pie: `pie`). */
export function html(c: Contexto): string {
    const p = c.pagina;
    const e = encabezado(c);
    const r = deFicha(c.clave);
    const o = originalDe(p);
    // arriba: el título, de dónde viene, por qué está aquí (el carril, su prioridad y «tuya» si la dejó la persona), y el
    // original
    const [pri, suya] = marcasLectura(c.fila ?? {});
    const n = typeof c.fila?.prioridad === 'number' ? c.fila.prioridad : null;
    const porque = [
        e.carril ? `<span class="carril" style="color: var(--${esc(e.color)})" title="el carril: por qué entró al feed">${circulo({ lleno: 1, tam: 'chico' })} ${esc(e.carril)}</span>` : '',
        pri && n !== null ? `<span class="marca tono-${pri.tono}" title="${esc(pri.ayuda ?? '')}">${pieza(pri, 'marca-i')} ${esc(NOMBRE_PRI[n] ?? '')}</span>` : '',
        suya ? `<span class="marca tono-acento" title="${esc(suya.ayuda ?? '')}"><span class="i">${I.persona}</span> tuya</span>` : '',
    ].filter(Boolean).join('<span class="punto"> · </span>');
    const fuente = p.fuente || e.procedencia;
    const original = o.visor
        ? `<a class="original" data-leer-original title="abrirlo en el visor: se lee entero y se comenta seleccionando (la tecla c)${o.fecha ? `. Bajado el ${esc(cuando(o.fecha))}` : ''} (⏎)">`
            + `<span class="i">${I.documento}</span> leer el original</a>`
            + (o.comentarios ? `<span class="com-original" title="lo que comentaste en el original: se ve en el visor">${o.comentarios} ${o.comentarios === 1 ? 'comentario' : 'comentarios'}</span>` : '')
            + (o.web ? `<a class="web" data-leer-enlace="${esc(o.web)}" title="${esc(o.web)}">en la web <span class="i">${I.externo}</span></a>` : '')
        : o.web
            ? `<a class="original" data-leer-enlace="${esc(o.web)}" title="${esc(o.web)}">leer el original <span class="i">${I.externo}</span></a>`
                + (o.falla ? `<span class="sin-copia" title="por qué no hay copia para comentar">sin copia: ${esc(o.falla)}</span>` : '')
            : o.falla ? `<span class="sin-copia">sin original: ${esc(o.falla)}</span>` : '';
    // volviendo a procesar: un agente rehace la ficha; esta se relee sola hasta que termina (tareas.ts)
    const procesando = p.procesando ? `<div class="procesando"><span class="tono-trabajando">${circulo({ mov: 'gira' })}</span>`
        + ` volviendo a procesar desde las ${esc(p.procesando)}: la ficha se pone al día sola</div>` : '';
    const cab = `<header class="cab-leer">${procesando}<h1>${esc(p.titulo)}</h1>`
        + (fuente ? `<div class="fuente-leer" title="${esc(e.procedencia || fuente)}">${esc(fuente)}</div>` : '')
        + (porque ? `<div class="porque-aqui">${porque}</div>` : '')
        + (original ? `<div class="original-leer">${original}</div>` : '')
        + '</header>';
    // el texto: una sección por bloque con texto, con su título de cabecera; los que son solo enlaces van a «más»
    const conTexto = p.bloques.filter(b => b.texto?.trim());
    const deTexto = conTexto.map((b, i) => {
        const clave = `bloque:${llano(b.titulo ?? '') || i}`;
        const titulo = b.titulo || (i === 0 ? 'resumen' : 'nota');
        return seccion(clave, titulo, textoDe(b, !!r.entera), {
            ayuda: b.destacado ? 'lo que anota quien la eligió: por qué te la trajo' : titulo,
            clase: b.destacado ? 'anotacion' : '', estilo: b.destacado ? `--c: var(--${esc(b.color ?? e.color)})` : '',
        });
    }).join('');
    // los vínculos: al lado en el escritorio, entre el texto y los comentarios en el teléfono. Las tarjetas las pone
    // relaciones.ts al montar; el «+» busca otra nota
    const vinculos = seccion('vinculos', 'vínculos', '<div class="relaciones-leer"></div>', {
        ayuda: 'las conexiones de esta lectura con tus notas: cada una entra al grafo con su tipo y su porqué',
        acciones: alTiro(p) ? [{ accion: 'leer-vincular', icono: I.nuevo, ayuda: 'vincular otra nota: las que propone, las que nombra el texto u otra del grafo' }] : [],
    });
    const aside = `<aside class="margen-leer">${vinculos}</aside>`;
    // los comentarios, con su fecha: los deja la barra de abajo
    const comentarios = p.comentarios ?? [];
    const estado = p.estado || c.anotado || '';
    const conBarra = indiceRol(p, ROL.comentar) >= 0;
    const listaCom = comentarios.length
        ? `<ol class="comentarios-leer">${comentarios.map(k => `<li><div class="cuando-com">${esc(cuando(k.fecha))}</div>`
            + `<div class="texto-com">${mdSimple(k.texto)}</div></li>`).join('')}</ol>`
        : '';
    const vacio = conBarra ? '<div class="ayuda">ninguno todavía: escríbelo en la barra de abajo; ⏎ lo guarda con su fecha</div>' : '';
    const secCom = conBarra || comentarios.length || estado
        ? seccion('comentarios', 'comentarios', (listaCom || vacio)
            + (!p.comentarios && estado ? `<div class="anotado"><span class="i">${I.hecha}</span> ${esc(estado)}</div>` : ''), {
            cuenta: comentarios.length, ayuda: 'lo que comentaste de esta lectura, con su fecha: queda en la ficha' })
        : '';
    // más: los temas, la fuente entera, las fechas y los enlaces (los bloques que son solo enlaces)
    const tema = (t: { nombre: string; nota: string }) => (t.nota
        ? `<a class="tema" data-nota="${esc(t.nota)}" title="${esc(t.nota)}: abrirla al lado">${esc(t.nombre)}</a>`
        : `<span class="tema">${esc(t.nombre)}</span>`);
    const fila = (rotulo: string, valor: string) => (valor ? `<div class="fila-mas"><span class="rotulo-mas">${rotulo}</span><span class="valor-mas">${valor}</span></div>` : '');
    const enlaces = p.bloques.filter(b => !b.texto?.trim() && b.items?.length).map(b => fila(esc(b.titulo || 'enlaces'),
        `<ul class="fuentes">${(b.items ?? []).map(x => `<li>${x.enlace ? `<a data-leer-enlace="${esc(x.enlace)}" title="${esc(x.enlace)}">${esc(x.titulo)}</a>` : esc(x.titulo)}</li>`).join('')}</ul>`)).join('');
    const mas = fila('temas', e.temas.map(tema).join('<span class="punto">, </span>'))
        + fila('de dónde', esc(e.procedencia))
        + (o.fecha ? fila('el original', `bajado el ${esc(cuando(o.fecha))}`) : '')
        + (p.relevante ? fila('relevante', `${p.relevante.valor === 'si' ? 'sí' : 'no'}, el ${esc(cuando(p.relevante.fecha))}`) : '')
        + (p.guardada ? fila('biblioteca', `${p.guardada.hecha ? 'guardada' : 'pedida'}${p.guardada.fecha ? `, el ${esc(cuando(p.guardada.fecha))}` : ''}`) : '')
        + enlaces;
    const secMas = mas ? seccion('mas', 'más', `<div class="mas-leer">${mas}</div>`, { abierta: false, ayuda: 'los temas, de dónde viene, las fechas y los enlaces' }) : '';
    // lo que sigue: el título del próximo, para pasar cuando se quiera
    const listo = !!(p.relevante || p.guardada || estado);
    const seguir = c.siguiente || c.anterior ? `<nav class="seguir${listo ? ' listo' : ''}">`
        + (c.siguiente ? `<a data-accion="tarea-siguiente" title="el siguiente (→)"><span class="rotulo">sigue</span> <span class="que">${esc(c.siguiente.titulo)}</span> <span class="i">${I.adelante}</span></a>` : '')
        + (c.anterior ? `<a class="antes" data-accion="tarea-anterior" title="el anterior (←)"><span class="i">${I.anterior}</span> el anterior</a>` : '')
        + '</nav>'
        : listo ? '<nav class="seguir listo"><span class="rotulo">no queda nada más para leer</span></nav>' : '';
    // en la grilla (ancho): todo en la columna del texto, y los vínculos al lado, quietos. Angosto, una columna en el
    // orden del HTML: arriba, el texto, los vínculos, los comentarios, más y lo que sigue
    return `<div id="leer" class="leer">${cab}${deTexto}${aside}${secCom}${secMas}${seguir}</div>`;
}

/** El pie: los actos de la lectura (o, en una ficha sin roles, sus acciones tal cual) y, debajo, la barra de mensaje ya
 *  armada (`mensaje`: la de los comentarios). */
export function pie(c: Contexto, mensaje: string): string {
    const p = c.pagina;
    const gira = circulo({ mov: 'gira', tam: 'chico' });
    const ocupado = (rol: string) => (c.ocupado === rol ? { enCurso: gira } : c.ocupado ? { estado: 'deshabilitado' as const } : {});
    if (!conActos(p)) {
        // una ficha de antes: sus acciones (sin la del original, que va arriba, ni las de solo ícono, que van en la barra)
        const o = originalDe(p);
        const botones: Boton[] = (p.acciones ?? []).map((a, k) => ({ a, k }))
            .filter(({ a, k }) => k !== o.k && !a.solo_icono && !esEscribir(a))
            .map(({ a, k }) => ({ texto: a.nombre.replace(/^[✓✗]\s*/, ''), datos: { 'leer-accion': String(k) },
                icono: /^✓/.test(a.nombre) ? I.hecha : /^✗/.test(a.nombre) ? I.cerrar : undefined,
                color: /^✓/.test(a.nombre) ? C.hecho : /^✗/.test(a.nombre) ? C.quitar : undefined, ayuda: a.pide ? `${a.nombre}: pide ${a.pide}` : a.nombre }));
        return pieConBotones(botones, mensaje);
    }
    const botones: Boton[] = actos(c).map(a => ({ texto: a.texto, icono: a.icono, color: a.color, datos: { 'leer-rol': a.rol }, marcado: a.marcado,
        ayuda: a.ayuda, ...ocupado(a.rol) }));
    // en el teléfono, los actos van arriba, en íconos en la barra de la pantalla (`actosEnBarra`): el pie queda en la
    // barra de mensaje (dia.css, `.con-actos`)
    return pieConBotones(botones, mensaje, 'con-actos');
}

/** Un acto de la lectura, como se ve: en el pie, con su palabra; en la barra del teléfono, su ícono con la palabra en el
 *  globo. */
interface Acto { rol: string; texto: string; icono: string; color: string; marcado: boolean; ayuda: string }

/** Los actos que trae la ficha (relevante, no relevante, vincular, guardar), en ese orden. */
function actos(c: Contexto): Acto[] {
    const p = c.pagina;
    const rel = p.relevante?.valor ?? '';
    const desde = p.relevante?.fecha ? ` desde el ${cuando(p.relevante.fecha)}` : '';
    const r: Acto[] = [];
    if (indiceRol(p, ROL.si) >= 0) r.push({ rol: ROL.si, texto: 'relevante', icono: I.hecha, color: C.hecho, marcado: rel === 'si',
        ayuda: rel === 'si' ? `te fue relevante${desde}` : 'te fue relevante: sin porqué (si quieres decirlo, escríbelo abajo: queda como comentario)' });
    if (indiceRol(p, ROL.no) >= 0) r.push({ rol: ROL.no, texto: 'no relevante', icono: I.cerrar, color: C.quitar, marcado: rel === 'no',
        ayuda: rel === 'no' ? `no te fue relevante${desde}` : 'no te fue relevante: sin porqué (si quieres decirlo, escríbelo abajo)' });
    if (alTiro(p)) r.push({ rol: ROL.vincular, texto: 'vincular', icono: I.vincular, color: C.agente, marcado: false,
        ayuda: 'vincularla a una nota tuya: una que propone, una que nombra el texto u otra del grafo, con el tipo y su porqué' });
    if (indiceRol(p, ROL.guardar) >= 0) r.push({ rol: ROL.guardar, texto: p.guardada ? 'en la biblioteca' : 'guardar', icono: I.libro, color: C.ir,
        marcado: !!p.guardada, ayuda: p.guardada ? `${p.guardada.hecha ? 'ya está en la biblioteca' : 'pediste guardarla: pasa a la biblioteca en la próxima pasada'}`
            : 'guardarla en la biblioteca: el original y una nota, con los vínculos que hiciste' });
    return r;
}

/** Los actos en la barra de la pantalla, para el teléfono: un ícono cada uno, en su tinta, con su palabra y lo que hace en
 *  el globo; el puesto (relevante o no, en la biblioteca), encendido, con la marca de la casa. Se ven solo en el teléfono
 *  (`solo-angosto`, pantalla.css), donde el pie los esconde; son los últimos en irse al «⋯» (`primero`, web/juntar.ts). Un
 *  clic aprieta el del pie (tareas.ts, `leer-rol`): lo mismo, con lo que ya está marcado y lo que está en curso. Una
 *  ficha sin roles no los trae: sus acciones siguen en el pie. */
export function actosEnBarra(c: Contexto): AccionDePantalla[] {
    if (!conActos(c.pagina)) return [];
    // los actos son una familia: el primero la empieza (pantalla.css, `familia`: en el teléfono, media celda de las flechas)
    return actos(c).map((a, i) => ({ accion: 'leer-rol', valor: a.rol, icono: a.icono, tono: a.color, si: a.marcado,
        ayuda: `${a.texto}: ${a.ayuda}${c.ocupado === a.rol ? ' · va…' : ''}`,
        clase: `solo-angosto primero leer-acto${i === 0 ? ' familia' : ''}${c.ocupado && c.ocupado !== a.rol ? ' espera' : ''}${c.ocupado === a.rol ? ' en-curso' : ''}` }));
}

/** Lo que dice el campo de comentario: después de marcar la relevancia sin decir por qué, la invitación a decirlo. */
export function placeholderComentario(p: cli.JsonPagina): string {
    const ultimo = p.comentarios?.at(-1)?.fecha ?? '';
    if (p.relevante && p.relevante.fecha > ultimo) return `¿por qué ${p.relevante.valor === 'si' ? 'sí' : 'no'}? si quieres · ⏎ lo guarda como comentario`;
    return 'escribe un comentario · ⏎ lo guarda, ⇧⏎ línea nueva';
}

// ── las notas que nombra el texto ────────────────────────────────────────────────

/** Una ruta escrita como código (`docs/x.md`, `obra/ia-empleo/`): con al menos una barra y sin espacios. */
const ES_RUTA = /^~?\/?(?:[\p{L}\p{N}_.@+-]+\/)+(?:[\p{L}\p{N}_.@+-]+)?$/u;

interface Arista {
    origen: string; tipo: string; destino: string; titulo_destino?: string; titulo_origen?: string; porque?: string;
    estado?: string;
}
/** Lo que el grafo sabe de una nota (`/api/modulos/grafo/vecinos`): su nodo y sus aristas. */
interface Vecinos { nodo?: { titulo?: string }; salientes?: Arista[]; entrantes?: Arista[] }
interface Conexion { ruta: string; titulo: string; tipo: string; sale: boolean; porque: string }

/** Lo que se sabe de una nota: su documento, y lo que dice (de él, no del grafo: el resumen del grafo a veces es su
 *  línea de metadatos) y sus conexiones (del grafo). */
interface Nota {
    /** su documento: el de una carpeta, por la regla de nota.ts (`documentoDeCarpeta`) */
    doc: string;
    /** por qué no se puede leer: no está, o es una carpeta sin documento */
    ilegible?: string;
    titulo: string;
    /** lo que dice, en markdown: su resumen (para la tarjeta plegada) y su comienzo (para leerla expandida) */
    resumen: string; comienzo: string;
    /** si el documento sigue después del comienzo */
    sigue: boolean;
    /** sus conexiones en el grafo; undefined sin el grafo, o si no las pudo leer */
    conexiones?: Conexion[];
}

/** Lo que se sabe de cada nota, pedido una vez por página. */
const sabidas = new Map<string, Promise<Nota>>();
/** la máquina no tiene el módulo «grafo»: no se le vuelve a preguntar */
let sinGrafo = false;

const NO_ESTA = 'no está en el repositorio';

const { nombreDe } = relaciones;

type Doc = { markdown?: string; texto?: string; archivo?: string; archivos?: { nombre: string }[]; error?: string };

/** Un archivo o una carpeta de la raíz, como lo da `/api/hilos/documento`; undefined si no respondió. */
async function documento(archivo: string): Promise<Doc | undefined> {
    try {
        const r = await fetch(`/api/hilos/documento?hilo=&archivo=${encodeURIComponent(archivo)}`, { cache: 'no-store' });
        return r.ok ? await r.json() as Doc : undefined;
    } catch { return undefined; }
}

/** Lo que el grafo sabe de un documento; undefined sin el módulo, o si no pudo. */
async function vecinosDe(doc: string): Promise<Vecinos | undefined> {
    if (sinGrafo) return undefined;
    try {
        const r = await fetch(`/api/modulos/grafo/vecinos?ruta=${encodeURIComponent(doc)}`, { cache: 'no-store' });
        if (r.status === 404) sinGrafo = true;
        return r.ok ? await r.json() as Vecinos : undefined;
    } catch { return undefined; }
}

/** Una nota del grafo: su ruta desde la raíz (su id de objeto `doc`), su repositorio y lo que se muestra de ella. */
interface NodoGrafo { ruta: string; repo: string; titulo: string; conexiones: number }

/** Las notas del grafo (`/api/modulos/grafo/nodos`, de todos los repositorios), para vincular una que la ficha no
 *  propone; [] sin el módulo. Una vez por página. */
let nodos: Promise<NodoGrafo[]> | undefined;
function notasDelGrafo(): Promise<NodoGrafo[]> {
    nodos ??= (async () => {
        if (sinGrafo) return [];
        try {
            const r = await fetch('/api/modulos/grafo/nodos', { cache: 'no-store' });
            if (r.status === 404) sinGrafo = true;
            if (!r.ok) return [];
            const d = await r.json() as { objetos?: { id: string; titulo?: string; campos?: { repo?: string; conexiones?: number } }[] };
            return (d.objetos ?? []).map(o => ({ ruta: o.id, repo: o.campos?.repo ?? '', titulo: o.titulo ?? '', conexiones: o.campos?.conexiones ?? 0 }))
                .filter(o => o.ruta && !/^[~/]/.test(o.ruta) && /\.md$/i.test(o.ruta));
        } catch { return []; }
    })();
    return nodos;
}

/** Las del mismo repositorio que las notas de la ficha (una arista no sale de su repositorio): el de las que propone o
 *  nombra, si alguna está en el grafo; si ninguna, todas. */
export function delMismoRepo(todas: NodoGrafo[], suyas: string[]): NodoGrafo[] {
    const repos = new Set(todas.filter(o => suyas.includes(o.ruta)).map(o => o.repo));
    return repos.size ? todas.filter(o => repos.has(o.repo)) : todas;
}

/** Lo que se sabe de una nota, por su ruta (como la escribe el texto): de una carpeta, primero cuál es su documento. Lo
 *  que dice, del documento; con qué conecta, del grafo. «no existe» es lo que dice la API de un archivo que no está; de
 *  una carpeta que está, en cambio, da lo que tiene y ningún archivo. */
async function leerNota(ruta: string): Promise<Nota> {
    const vacia: Nota = { doc: '', titulo: '', resumen: '', comienzo: '', sigue: false };
    let doc = ruta;
    if (relaciones.esCarpeta(ruta)) {
        const d = await documento(ruta);
        if (!d) return vacia;
        if (d.error || d.archivo) return { ...vacia, ilegible: NO_ESTA };
        const elegido = relaciones.documentoDeCarpeta((d.archivos ?? []).map(a => a.nombre));
        if (!elegido) return { ...vacia, ilegible: 'una carpeta sin README.md ni un solo .md' };
        doc = ruta + elegido;
    }
    const [d, v] = await Promise.all([documento(doc), vecinosDe(doc)]);
    if (d && (d.error || d.texto === 'no existe')) return { ...vacia, doc, ilegible: NO_ESTA };
    const dice = deLaNota(d?.markdown ?? d?.texto ?? '');
    return { doc, ...dice, titulo: dice.titulo || v?.nodo?.titulo || '', conexiones: v ? conexiones(v) : undefined };
}

function saber(ruta: string): Promise<Nota> {
    let p = sabidas.get(ruta);
    if (!p) { p = leerNota(ruta); sabidas.set(ruta, p); }
    return p;
}

/** Las conexiones de una nota, una por documento (el otro), con su tipo y su porqué; las que salen primero. */
function conexiones(v: Vecinos): Conexion[] {
    const vistos = new Set<string>();
    const todas = [
        ...(v.salientes ?? []).filter(a => a.estado !== 'roto')
            .map(a => ({ ruta: a.destino, titulo: a.titulo_destino || nombreDe(a.destino), tipo: a.tipo, sale: true, porque: a.porque ?? '' })),
        ...(v.entrantes ?? []).map(a => ({ ruta: a.origen, titulo: a.titulo_origen || nombreDe(a.origen), tipo: a.tipo, sale: false, porque: a.porque ?? '' })),
    ];
    return todas.filter(x => !/^https?:/.test(x.ruta) && !vistos.has(x.ruta) && (vistos.add(x.ruta), true));
}

/** Lo de una nota en su tarjeta expandida (relaciones.ts), para leerla: dónde está (un clic la abre entera en el
 *  visor), su comienzo en la letra de la lectura y «seguir leyendo»; después, con qué conecta en el grafo (las primeras
 *  `cuantas`; las demás, a un clic), cada una también al visor, una línea por conexión con su porqué al pasar el mouse. */
function htmlNota(n: Nota, cuantas = 5): string {
    const cs = n.conexiones ?? [];
    const lista = cs.slice(0, cuantas).map(x => `<li title="${esc(x.porque.replace(/`/g, ''))}"><span class="tipo">${x.sale ? '→' : '←'} ${esc(x.tipo)}</span> `
        + `<a data-abrir-nota="${esc(x.ruta)}" title="${esc(x.ruta)}: abrirla en el visor">${esc(x.titulo)}</a></li>`).join('');
    const grafo = n.conexiones === undefined
        ? (sinGrafo ? '<div class="ayuda">sin el grafo de conocimiento no se ven sus conexiones</div>' : '')
        : cs.length ? `<div class="rotulo">conecta con ${cs.length}</div><ul class="conexiones-leer">${lista}</ul>`
            + (cs.length > cuantas ? `<a class="mas-conexiones" data-mas="${esc(n.doc)}">las otras ${cs.length - cuantas}</a>` : '')
        : '<div class="rotulo">todavía sin conexiones en el grafo</div>';
    return '<div class="nota-leer">'
        + `<div class="ruta-nota"><a data-abrir-nota="${esc(n.doc)}" title="abrirla entera en el visor">${esc(n.doc)} <span class="i">${I.externo}</span></a></div>`
        + (n.comienzo ? `<div class="comienzo-nota">${mdSimple(n.comienzo)}</div>` : '<div class="ayuda">la nota no tiene texto todavía</div>')
        + (n.sigue ? `<a class="seguir-leyendo" data-abrir-nota="${esc(n.doc)}" title="abrirla entera en el visor">seguir leyendo <span class="i">${I.externo}</span></a>` : '')
        + (grafo ? `<div class="grafo-nota">${grafo}</div>` : '')
        + '</div>';
}

// ── montar ──────────────────────────────────────────────────────────────────────

/** Lo que la ficha le pide a quien la pone (tareas.ts): correr la acción `k` del proveedor (una ficha sin roles), o un
 *  acto por su rol, con su texto o su conexión; un acto devuelve por qué no se pudo, o undefined si quedó. */
export interface Hacer {
    correr: (k: number, texto: string, conexiones?: string) => void;
    acto: (rol: string, o?: { texto?: string; conexiones?: string }) => Promise<string | undefined>;
}

/** Después de pintar: las rutas del texto como notas, «vínculos» con lo que puede ir al grafo, las secciones que se
 *  pliegan, y los clics: los de los actos del pie también (`raiz` es la ficha entera, con su pie). */
export function montar(raiz: HTMLElement, c: Contexto, hacer: Hacer): void {
    const leer = raiz.querySelector<HTMLElement>('.leer');
    if (!leer) return;
    const p = c.pagina;
    const r = deFicha(c.clave);
    const inmediato = alTiro(p);
    // las notas que nombra (como el servidor, que revisa con ellas lo que se conecta: telar.servicios.tareas,
    // `notas_nombradas`): las rutas del texto, que pasan a abrirse al lado, y las de los temas. Una absoluta (`~/x`,
    // `/x/y`) se abre, pero no es de ningún grafo
    const nombradas: relaciones.Nombrada[] = [];
    const nombrar = (ruta: string, enTexto: boolean) => {
        if (!/^[~/]/.test(ruta) && !nombradas.some(n => n.ruta === ruta)) nombradas.push({ ruta, enTexto });
    };
    for (const code of leer.querySelectorAll<HTMLElement>('.sec-leer .prosa code')) {
        const t = code.textContent ?? '';
        if (!ES_RUTA.test(t)) continue;
        const a = document.createElement('a');
        a.className = 'nota'; a.dataset.nota = t; a.textContent = t; a.title = `${t}: abrirla al lado, con sus conexiones`;
        code.replaceWith(a);
        nombrar(t, true);
    }
    for (const t of leer.querySelectorAll<HTMLElement>('.mas-leer .tema[data-nota]')) if (t.dataset.nota) nombrar(t.dataset.nota, false);

    // «vínculos» (relaciones.ts): las propuestas y las otras que nombra, cada una con lo que dice su nota (que se va
    // leyendo); con vínculos al tiro, también las notas del grafo que se buscaron para vincular. Las nombradas van solo
    // si hay con qué vincularlas (`vincular`, o una acción con `{conexiones}`); si no, se abren desde el texto
    const contRel = leer.querySelector<HTMLElement>('.relaciones-leer');
    const guarda = inmediato || (p.acciones ?? []).some(a => a.comando?.some(w => w.includes('{conexiones}')));
    const rels = relaciones.leer(p, c.clave, guarda ? nombradas : [], inmediato);
    for (const b of r.buscadas) {
        if (!rels.some(x => x.nota === b.ruta)) rels.push({ nota: b.ruta, ruta: b.ruta, titulo: b.titulo, tipo: '', porque: '', ancla: '', entra: false, nombrada: true, buscada: true });
    }
    relaciones.retomar(rels, c.clave);
    const tipos = p.tipos ?? [];
    /** lo que se sabe de cada nota (por su ruta), cuando llega */
    const sabido = new Map<string, Nota>();
    /** las notas cuyas conexiones se ven todas, no solo las primeras */
    const todas = new Set<string>();
    const fuera = relaciones.fueraDelTexto(leer, rels);
    /** la tarjeta expandida (-1: ninguna); una a la vez, y sigue abierta cuando la ficha se repinta */
    let abierta = rels.findIndex(x => !!r.abierta && (x.ruta === r.abierta || x.nota === r.abierta));
    /** la que se está vinculando o quitando: dice que va */
    let enCurso = '';
    const marcar = (ruta: string) => { for (const x of leer.querySelectorAll<HTMLElement>('a.nota, a.tema')) x.classList.toggle('abierta', !!ruta && x.dataset.nota === ruta); };
    const deSuNota = (x: relaciones.Relacion): relaciones.DeLaNota => {
        const n = sabido.get(x.ruta);
        if (!n) return {};
        return { titulo: n.titulo, resumen: n.resumen ? mdSimple(n.resumen) : '', nota: htmlNota(n, todas.has(n.doc) ? Infinity : 5),
            conexiones: n.conexiones?.length };
    };
    const cuentaVinculos = () => {
        const k = leer.querySelector<HTMLElement>('.sec-leer[data-sec="vinculos"] .item-sufijo');
        const n = relaciones.elegidas(rels).length;
        if (k) k.textContent = inmediato && n ? String(n) : '';
    };
    const pintarRel = () => {
        if (!contRel) return;
        // el campo del porqué que se está escribiendo sigue igual después: con el foco y el cursor donde estaban
        const foco = document.activeElement;
        const campo = foco instanceof HTMLTextAreaElement && foco.dataset.relCampo !== undefined && contRel.contains(foco)
            ? { i: foco.dataset.relCampo, a: foco.selectionStart, b: foco.selectionEnd } : undefined;
        contRel.innerHTML = relaciones.html(rels, tipos, deSuNota, fuera, abierta, { alTiro: inmediato, enCurso });
        if (campo) {
            const otro = contRel.querySelector<HTMLTextAreaElement>(`[data-rel-campo="${campo.i}"]`);
            otro?.focus({ preventScroll: true });
            otro?.setSelectionRange(campo.a, campo.b);
        }
        marcar(rels[abierta]?.ruta ?? '');
        r.abierta = rels[abierta]?.ruta;
        cuentaVinculos();
    };
    /** una carpeta nombrada cuyo documento ya está en otra tarjeta (la propone la ficha, o el texto lo nombra también
     *  por su archivo) sobra: queda la primera */
    const quitarRepetidas = () => {
        const vistas = new Set<string>();
        for (let i = 0; i < rels.length; i++) {
            const nota = rels[i].nota;
            if (!nota || !vistas.has(nota)) { if (nota) vistas.add(nota); continue; }
            rels.splice(i, 1);
            if (abierta === i) abierta = -1; else if (abierta > i) abierta--;
            i--;
        }
    };
    let pendiente = 0;
    const pintarPronto = () => { cancelAnimationFrame(pendiente); pendiente = requestAnimationFrame(() => { if (contRel?.isConnected) pintarRel(); }); };
    pintarRel();
    // cada nota, cuando llega: su documento (el de una carpeta), su título, si se puede leer; la de una ruta que no
    // está se dice también en el texto
    const conocer = (x: relaciones.Relacion) => {
        void saber(x.ruta).then(n => {
            sabido.set(x.ruta, n);
            if (n.doc && x.nombrada) x.nota = n.doc;
            if (n.titulo) x.titulo = n.titulo;
            if (n.ilegible) {
                x.ilegible = n.ilegible;
                for (const a of leer.querySelectorAll<HTMLElement>('a.nota')) {
                    if (a.dataset.nota === x.ruta) { a.classList.add('ilegible'); a.title = `${x.ruta}: ${n.ilegible}`; }
                }
            }
            quitarRepetidas();
            pintarPronto();
        });
    };
    for (const x of [...rels]) conocer(x);
    /** vincularla o quitarla, al tiro: el acto del proveedor con esa sola conexión; mientras, la tarjeta lo dice. Devuelve
     *  por qué no se pudo, o undefined si quedó */
    const vincular = async (x: relaciones.Relacion, si: boolean): Promise<string | undefined> => {
        if (enCurso) return 'ya se está mandando otro';
        enCurso = x.ruta;
        pintarRel();
        const una = JSON.stringify(relaciones.elegidas([{ ...x, entra: true }]));
        const error = await hacer.acto(si ? ROL.vincular : ROL.desvincular, { conexiones: una });
        enCurso = '';
        if (error) { if (contRel?.isConnected) pintarRel(); return error; }
        // quedó: la nota buscada ya es una vinculada de la ficha, que se repinta sola (tareas.ts)
        if (si) r.buscadas = r.buscadas.filter(b => b.ruta !== x.nota);
        return undefined;
    };
    const avisar = (error: string | undefined) => { if (error) void ui.aviso(`telar: ${error}`); };
    const alTiroRel = inmediato ? { vincular: (x: relaciones.Relacion) => void vincular(x, true).then(avisar), quitar: (x: relaciones.Relacion) => void vincular(x, false).then(avisar) } : undefined;
    relaciones.escribir(leer, rels, tipos, c.clave, pintarRel, alTiroRel);
    /** si el comienzo de una tarjeta no se ve, se lleva a la vista: ancho, en el margen (que se mueve solo);
     *  angosto, en la página, bajo su barra */
    const aLaVista = (el: HTMLElement | null | undefined) => {
        const cont = getComputedStyle(leer).display === 'grid' ? leer.querySelector<HTMLElement>('.margen-leer') : leer.closest<HTMLElement>('.v-dia');
        if (!el || !cont) return;
        const a = el.getBoundingClientRect(), b = cont.getBoundingClientRect();
        if (a.top < b.top || a.top > b.bottom - 80) cont.scrollBy({ top: a.top - b.top - 60, behavior: 'smooth' });
    };
    /** expande la tarjeta `i` (otra vez, la pliega; `quedarse`: si ya está expandida, la deja), y la trae a la vista; al
     *  tiro, en vez de expandirla, abre la ventana de vincular. La de una nota que no se puede leer no se expande: solo se
     *  trae a la vista */
    const abrir = (i: number, quedarse = false) => {
        // la sección plegada se abre: lo que se pide ver tiene que verse
        const sec = leer.querySelector<HTMLElement>('.sec-leer[data-sec="vinculos"]');
        if (sec?.classList.contains('plegada')) alternar(sec);
        if (rels[i]?.ilegible) { aLaVista(contRel?.querySelector<HTMLElement>(`.rel[data-rel="${i}"]`)); return; }
        if (inmediato) { if (rels[i]) void ventanaDe(rels[i]); return; }
        abierta = abierta === i && !quedarse ? -1 : i;
        pintarRel();
        if (rels[abierta]) aLaVista(contRel?.querySelector<HTMLElement>(`.rel[data-rel="${abierta}"]`));
    };
    /** la ventana de vincular (vincular.ts) con la relación `x`: su nota, su tipo y su porqué, o quitarla */
    let ventanaAbierta = false;
    const ventanaDe = async (x: relaciones.Relacion) => {
        if (ventanaAbierta) return;
        ventanaAbierta = true;
        try {
            await abrirVincular({
                rel: x, tipos,
                nota: async y => {
                    const n = await saber(y.ruta);
                    if (n.ilegible) return undefined;
                    return { ruta: n.doc || y.nota || y.ruta, titulo: n.titulo || y.titulo, comienzo: n.comienzo ? mdSimple(n.comienzo) : '',
                        conexiones: n.conexiones?.length };
                },
                otraNota: buscarNota,
                anotar: () => relaciones.anotar(rels, c.clave),
                vincular: y => vincular(y, true),
                quitar: y => vincular(y, false),
            });
        } finally { ventanaAbierta = false; }
        if (contRel?.isConnected) pintarRel();
    };
    /** vincular otra: abre la ventana con la nota que se elija */
    const elegirNota = async () => {
        const x = await buscarNota();
        if (x) void ventanaDe(x);
    };
    /** el buscador de notas: las que propone, las que nombra el texto y, del grafo, las demás. La relación de la elegida
     *  (una nota del grafo pasa a ser una relación «buscada» de la ficha), o undefined */
    async function buscarNota(): Promise<relaciones.Relacion | undefined> {
        const otras = delMismoRepo(await notasDelGrafo(), rels.map(x => x.nota || x.ruta));
        type Op = ui.Opcion & { i?: number; ruta?: string; titulo?: string };
        const ops: Op[] = [];
        const libres = rels.map((x, i) => ({ x, i })).filter(({ x }) => !x.entra && !x.ilegible);
        const grupo = (nombre: string, xs: typeof libres) => {
            if (!xs.length) return;
            ops.push({ label: nombre, separador: true });
            for (const { x, i } of xs) ops.push({ label: x.titulo || nombreDe(x.ruta), description: x.nota || x.ruta, i, color: 'violeta' });
        };
        grupo('las que propone', libres.filter(({ x }) => !x.nombrada));
        grupo('las que nombra el texto', libres.filter(({ x }) => x.nombrada && !x.buscada));
        const ya = new Set(rels.map(x => x.nota));
        const delGrafo = otras.filter(o => !ya.has(o.ruta));
        if (delGrafo.length) {
            ops.push({ label: 'otras notas del grafo', separador: true });
            for (const o of delGrafo) ops.push({ label: o.titulo || nombreDe(o.ruta), description: o.ruta, detail: o.conexiones ? `${o.conexiones} conexiones` : '', ruta: o.ruta, titulo: o.titulo });
        }
        if (!ops.length) { void ui.aviso(sinGrafo ? 'telar: no hay notas para vincular (y esta máquina no tiene el grafo de conocimiento)' : 'telar: no hay más notas para vincular'); return undefined; }
        const elegida = await ui.elegir(ops, { titulo: 'vincular esta lectura a una nota', placeholder: 'busca por título o ruta: las que propone, las que nombra el texto u otra del grafo' });
        if (!elegida) return undefined;
        if (elegida.i !== undefined) return rels[elegida.i];
        if (!elegida.ruta) return undefined;
        r.buscadas.push({ ruta: elegida.ruta, titulo: elegida.titulo ?? '' });
        const nueva: relaciones.Relacion = { nota: elegida.ruta, ruta: elegida.ruta, titulo: elegida.titulo || nombreDe(elegida.ruta), tipo: '', porque: '', ancla: '',
            entra: false, nombrada: true, buscada: true };
        rels.push(nueva);
        conocer(nueva);
        pintarRel();
        return nueva;
    }
    // al pasar por una relación, se ilumina en el texto la frase en que se apoya
    leer.addEventListener('mouseover', e => {
        const li = (e.target as Element).closest<HTMLElement | SVGElement>('.relaciones [data-rel]');
        const x = li ? rels[Number(li.dataset.rel)] : undefined;
        relaciones.iluminar(leer, x?.ancla ?? '', x ? relaciones.colorDe(tipos, x.tipo) : undefined);
    });
    // sin nada que llevar al grafo, no hay vínculos: el texto solo, al centro
    const aside = leer.querySelector<HTMLElement>('.margen-leer');
    if (!rels.length && !inmediato && aside) { aside.hidden = true; leer.classList.add('sin-notas'); }

    /** abrir o plegar una sección, y recordarlo */
    function alternar(sec: HTMLElement): void {
        const clave = sec.dataset.sec ?? '';
        plegado.alternar(clave);
        const abiertaAhora = sec.classList.toggle('plegada') === false;
        const flecha = sec.querySelector<HTMLElement>(':scope > .item.cabecera .item-inicio .i');
        if (flecha) flecha.textContent = abiertaAhora ? I.abierto : I.plegado;
    }

    raiz.addEventListener('click', e => {
        const t = e.target as HTMLElement;
        const listo = () => { e.preventDefault(); e.stopPropagation(); };
        // los actos del pie: relevante o no, vincular, guardar
        const rol = t.closest<HTMLElement>('[data-leer-rol]');
        if (rol) {
            listo();
            if ((rol as HTMLButtonElement).disabled) return;
            const que = rol.dataset.leerRol ?? '';
            if (que === ROL.vincular) { void elegirNota(); return; }
            // lo que ya está marcado no se vuelve a decir
            if ((que === ROL.si && p.relevante?.valor === 'si') || (que === ROL.no && p.relevante?.valor === 'no') || (que === ROL.guardar && p.guardada)) {
                ui.estado(que === ROL.guardar ? 'ya la pediste para la biblioteca' : `ya dijiste que ${que === ROL.si ? 'sí' : 'no'}: el otro botón lo cambia`, 3000);
                return;
            }
            void hacer.acto(que, que === ROL.guardar ? { conexiones: JSON.stringify(relaciones.elegidas(rels)) } : {})
                .then(error => { if (error) void ui.aviso(`telar: ${error}`); });
            return;
        }
        if (!leer.contains(t)) {
            // una ficha de antes: sus acciones, tal cual, con lo elegido para el grafo
            const d = t.closest<HTMLElement>('[data-leer-accion]');
            if (!d) return;
            listo();
            const k = Number(d.dataset.leerAccion);
            const lleva = p.acciones?.[k]?.comando?.some(w => w.includes('{conexiones}'));
            hacer.correr(k, '', lleva ? JSON.stringify(relaciones.elegidas(rels)) : undefined);
            return;
        }
        // una sección: su cabecera la abre o la pliega; su «+» (vínculos), vincular otra
        if (t.closest('[data-accion="leer-vincular"]')) { listo(); void elegirNota(); return; }
        const cab = t.closest<HTMLElement>('.item.cabecera[data-accion="leer-seccion"]');
        if (cab) {
            listo();
            const sec = cab.closest<HTMLElement>('.sec-leer');
            if (sec) alternar(sec);
            return;
        }
        if (t.closest('[data-leer-entera]')) { listo(); r.entera = true; for (const b of leer.querySelectorAll<HTMLElement>('.anotacion .sec-cuerpo')) b.innerHTML = textoDe(p.bloques.find(x => x.destacado)!, true); return; }
        if (t.closest('[data-leer-original]')) { listo(); abrirOriginal(p); return; }
        if (relaciones.clic(e, leer, rels, tipos, c.clave, pintarRel, abrir, alTiroRel)) return;
        // una nota en el texto (o un tema): su tarjeta, expandida; si no tiene (una ruta absoluta), al visor
        const n = t.closest<HTMLElement>('[data-nota]');
        if (n) {
            listo();
            const ruta = n.dataset.nota ?? '';
            const i = rels.findIndex(x => x.ruta === ruta || x.nota === ruta);
            // sin tarjeta, al visor: una carpeta, en su documento
            if (i >= 0) abrir(i, true); else void saber(ruta).then(x => ui.abrirArchivo(x.doc || ruta));
            return;
        }
        const mas = t.closest<HTMLElement>('[data-mas]');
        if (mas) { listo(); todas.add(mas.dataset.mas ?? ''); pintarRel(); return; }
        const an = t.closest<HTMLElement>('[data-abrir-nota]');
        if (an) { listo(); void ui.abrirArchivo(an.dataset.abrirNota ?? ''); return; }
        // una tarjeta: un clic la expande; expandida, un clic en su cabecera la pliega (en lo de adentro, se lee)
        const tj = t.closest<HTMLElement>('[data-rel-abrir]');
        if (tj) {
            if (tj.classList.contains('abierta') && !t.closest('.tarjeta-cabecera')) return;
            listo();
            abrir(Number(tj.dataset.relAbrir));
            return;
        }
        const en = t.closest<HTMLElement>('[data-leer-enlace]');
        if (en) {
            listo();
            const x = en.dataset.leerEnlace ?? '';
            if (/^https?:\/\//.test(x)) void ui.abrirExterno(x); else void ui.abrirArchivo(x);
        }
    });
}

/** Lo escrito ya se mandó con una respuesta: el borrador se borra. */
export function olvidarBorrador(clave: string): void { guardado.guardar(clave, ''); guardado.guardar(`${clave}:relaciones`, ''); }
