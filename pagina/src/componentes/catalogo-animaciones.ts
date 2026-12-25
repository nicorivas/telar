// Las animaciones en el catálogo (/componentes#movimiento): cada una de la colección en una fila (dentro de una fila de
// lista, como se vería junto a un hilo) y en un panel (que se agranda arrastrando su esquina), con los controles de sus
// parámetros para iterar a mano y el código de esos parámetros para copiarlo. Además: cómo se verían en la barra de hilos,
// cada una en cada tema, y el motor (la API y lo que gasta). Lo vivo es web/animaciones.ts, el mismo de la página.
// Nada de esto está todavía en las vistas de verdad.

import { esc } from '../estilo';
import { animacion as deClave, animaciones, codigoHtml, codigoJs, distintos, valores, type Animacion, type Parametro } from './animacion';
import './animaciones/index';
import { ASPECTOS, QUE_ASPECTO, type Aspecto } from './campo';
import { item, type Pieza } from './item';
import * as S from './senales';
import { animarTodas } from '../web/animaciones';
import { ensayar } from '../web/fiesta';
import { listaTarjetas, tarjeta } from './tarjeta';
import type { Vivo } from '../web/vivo';

/** una muestra del catálogo, con el tema y la densidad de su columna (catalogo.ts, `celda`) */
type Celda<C> = (c: C, html: string, clase?: string) => string;

// ── lo que la persona movió: los parámetros de cada una, guardados en este navegador ──

const CLAVE = 'telar.catalogo.animaciones';
const elegidos: Record<string, Record<string, unknown>> = (() => {
    try { return JSON.parse(localStorage.getItem(CLAVE) ?? '{}') as Record<string, Record<string, unknown>>; } catch { return {}; }
})();
const guardar = () => { try { localStorage.setItem(CLAVE, JSON.stringify(elegidos)); } catch { /* sin almacén */ } };
const de = (a: Animacion) => (elegidos[a.clave] ??= {});

/** Los `data-*` de una animación con lo elegido (solo lo que no es de fábrica). */
function datos(a: Animacion, extra: Record<string, string> = {}): string {
    const d = { ...distintos(a, de(a)), ...extra };
    return ` data-animacion="${a.clave}"${Object.entries(d).map(([k, x]) => ` data-${k}="${esc(String(x))}"`).join('')}`;
}

// ── las filas de muestra: junto a qué iría cada una ──

interface Muestra { inicio: Pieza | null; titulo: string; meta?: string; ayuda: string }
const MUESTRAS: Record<string, Muestra> = {
    dormido: { inicio: S.dormido(), titulo: 'Faro', meta: '2h', ayuda: 'un hilo dormido: su agente se cerró por estar quieto' },
    tejiendo: { inicio: S.atencion('trabajando'), titulo: 'Telar', meta: '4m', ayuda: 'su agente trabaja' },
    esperando: { inicio: S.atencion('espera'), titulo: 'Correo', meta: '12m', ayuda: 'te espera' },
    cargando: { inicio: null, titulo: 'hilos', ayuda: 'lo que llega, mientras llega' },
    vacio: { inicio: null, titulo: 'archivo', ayuda: 'una sección sin nada' },
    cortado: { inicio: S.inalcanzable(), titulo: 'servidor', meta: '3m', ayuda: 'una máquina fuera de línea' },
    hecho: { inicio: S.atencion('termino'), titulo: 'Vivero', meta: 'ahora', ayuda: 'terminó' },
    fiesta: { inicio: S.atencion('termino'), titulo: 'T42 · mandar el resumen', meta: 'hoy', ayuda: 'una tarea marcada hecha (con su sonido)' },
    seda: { inicio: null, titulo: 'trabajo', ayuda: 'una cinta de tela: la cabecera de un mundo' },
    trama: { inicio: null, titulo: 'trabajo', ayuda: 'una cinta: la cabecera de un mundo' },
    bordado: { inicio: S.atencion('trabajando'), titulo: 'Despliegue', meta: '40m', ayuda: 'un trabajo largo que avanza' },
    constelacion: { inicio: S.dormido(), titulo: 'Noche', meta: '8h', ayuda: 'lo que espera sin apuro' },
};

/** Una fila de lista con la animación entre el título y el final (como iría junto a un hilo). */
function fila(a: Animacion, o: { bucle?: boolean; sin?: boolean; extra?: Record<string, string>; fijos?: string[] } = {}): string {
    const m = MUESTRAS[a.clave] ?? { inicio: null, titulo: a.nombre, ayuda: '' };
    const html = item({ inicio: [m.inicio], titulo: m.titulo, meta: m.meta ? { texto: m.meta } : undefined, ayuda: m.ayuda, clases: ['an-item'] });
    if (o.sin) return html;
    const viva = `<span class="an-en-fila" data-escala="fila"${fijos(o.fijos)}${datos(a, { ...(o.bucle && a.dura ? { bucle: '' } : {}), ...o.extra })}></span>`;
    return html.replace('</span><span class="item-fin">', `</span>${viva}<span class="item-fin">`).replace(/<\/span><\/div>$/, m.meta ? '</span></div>' : `</span>${viva}</div>`);
}

/** Las de un campo responden al puntero en el catálogo (en un panel: en una fila de la barra distraería). */
const puntero = (a: Animacion) => (a.campo ? ' data-puntero' : '');

/** Una figura en tres dimensiones se gira arrastrándola (mueve sus parámetros `giro` e `inclinacion`). */
const gira = (a: Animacion) => 'giro' in a.parametros && 'inclinacion' in a.parametros;

/** Un panel con la animación, que se agranda arrastrando su esquina. */
const panel = (a: Animacion, alto = 14, extra: Record<string, string> = {}, fijas?: string[]) =>
    `<div class="an-panel${gira(a) ? ' an-gira' : ''}" style="height: ${alto}lh"><div class="an-lienzo" data-escala="panel"${puntero(a)}${fijos(fijas)}${datos(a, { ...(a.dura ? { bucle: '' } : {}), ...extra })}></div></div>`;

/** Los parámetros que una muestra deja fijos (los controles no los cambian: es la muestra de «dos capas», de «íconos»). */
const fijos = (ks?: string[]) => (ks?.length ? ` data-an-fijos="${ks.join(' ')}"` : '');

/** Si una animación tiene con qué comparar: sus letras (las de la caja contra los íconos) o su capa de atrás. */
const comparable = (a: Animacion) => a.parametros.letras?.tipo === 'opcion' || !!a.fondo;

/** «una capa» junto a «dos capas», y «letras» junto a «íconos»: cada combinación en una fila y en un panel chico, con
 *  los mismos controles (salvo lo que la muestra deja fijo). */
function comparar(a: Animacion): string {
    // un campo: el mismo, con cada uno de sus aspectos
    if (a.campo) {
        const suyos = a.parametros.letras?.tipo === 'opcion' ? a.parametros.letras.opciones as readonly Aspecto[] : [];
        return '<div class="an-comparar an-aspectos">' + suyos.map(l => '<div class="an-comparar-celda">'
            + `<div class="an-rotulo dim">${l === a.parametros.letras.de ? '<b>de fábrica</b> · ' : ''}<b>${l}</b> <span>· ${esc(QUE_ASPECTO[l])}</span></div>`
            + panel(a, 14, { letras: l }, ['letras']) + '</div>').join('') + '</div>';
    }
    const letras = a.parametros.letras?.tipo === 'opcion' ? [['bloques', 'letras'], ['iconos', 'íconos']] : [[undefined, '']];
    const capas = a.fondo ? [['una', 'una capa'], ['dos', 'dos capas']] : [[undefined, '']];
    const celdas: string[] = [];
    for (const [l, nl] of letras) for (const [c, nc] of capas) {
        const extra: Record<string, string> = { ...(l ? { letras: l } : {}), ...(c ? { capas: c } : {}) };
        const ks = Object.keys(extra);
        celdas.push(`<div class="an-comparar-celda"><div class="an-rotulo dim">${[nl, nc].filter(Boolean).join(' · ')}</div>`
            + (a.escalas.includes('fila') ? `<div class="an-muestra-fila">${fila(a, { bucle: true, extra, fijos: ks })}</div>` : '')
            + (a.escalas.includes('panel') ? panel(a, 9, extra, ks) : '') + '</div>');
    }
    return `<div class="an-comparar" style="grid-template-columns: repeat(${capas.length}, minmax(0, 1fr))">${celdas.join('')}</div>`;
}

/** La fiesta en una lista de juguete, como en «tareas»: «hecha» (abajo) la hace sobre una de las filas (que vuelve después). */
function ensayoFiesta(): string {
    const filas = [['T41', 'revisar el borrador del informe', 'hoy'], ['T42', 'mandar el resumen de la semana', 'hoy'],
        ['T43', 'ordenar las notas de la reunión', 'mañana'], ['T44', 'responder la consulta pendiente', 'viernes'],
        ['T45', 'llamar para confirmar la visita', 'lunes']];
    return listaTarjetas(filas.map(([id, titulo, cuando]) => tarjeta({
        inicio: [S.atencion('ninguna')], titulo: `${id} · ${titulo}`, datos: [{ texto: id }], meta: { texto: cuando }, clases: ['an-fiesta-fila'],
    })));
}
/** Sus botones, fuera de la muestra (un clic dentro de una muestra lo atiende el catálogo: diría qué haría). */
const botonesFiesta = '<div class="an-botones"><a class="an-boton" data-an-accion="ensayar" data-an="fiesta" title="la fiesta sobre una de estas filas, con su sonido">hecha</a>'
    + '<a class="an-boton" data-an-accion="ensayar-cinco" data-an="fiesta" title="cinco seguidas, como con h">cinco seguidas</a></div>';

// ── los controles ──

function control(a: Animacion, k: string, p: Parametro): string {
    const v = valores(a, de(a))[k];
    const atr = `data-an="${a.clave}" data-param="${k}"`;
    const nombre = `<span class="an-param-nombre" title="${esc(p.que ?? '')}">${esc(k)}</span>`;
    switch (p.tipo) {
        case 'numero': case 'entero': {
            const paso = p.tipo === 'entero' ? 1 : p.paso ?? .1;
            const extra = k === 'semilla' ? `<a class="an-boton" data-an-accion="azar" data-an="${a.clave}" title="otra semilla al azar">otra</a>` : '';
            return `<label class="an-param">${nombre}<input type="range" ${atr} min="${p.min}" max="${p.max}" step="${paso}" value="${v}">`
                + `<output>${esc(String(v))}</output>${extra}</label>`;
        }
        case 'opcion': case 'tinta': {
            const ops = p.tipo === 'tinta' ? ['texto', 'tenue', 'apagado', 'acento', 'titulo', 'exito', 'atencion', 'peligro', 'remoto', 'agente'] : [...p.opciones];
            return `<label class="an-param">${nombre}<select ${atr}>${ops.map(o => `<option${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
        }
        case 'letras': {
            const juegos = Object.entries(p.juegos ?? {});
            const elegido = juegos.find(([, x]) => x === v)?.[0] ?? '';
            return `<label class="an-param">${nombre}<input type="text" ${atr} value="${esc(String(v))}" spellcheck="false">`
                + (juegos.length ? `<select data-an="${a.clave}" data-param="${k}" data-juego>${['', ...juegos.map(([n]) => n)].map(n => `<option value="${esc(n)}"${n === elegido ? ' selected' : ''}>${esc(n || 'propias')}</option>`).join('')}</select>` : '')
                + '</label>';
        }
        case 'si':
            return `<label class="an-param">${nombre}<input type="checkbox" ${atr}${v ? ' checked' : ''}></label>`;
    }
}

const codigo = (a: Animacion) => `${codigoJs(a, de(a))}\n${codigoHtml(a, de(a))}`;

function controles(a: Animacion): string {
    return '<div class="an-controles">'
        + Object.entries(a.parametros).map(([k, p]) => control(a, k, p)).join('')
        + '<div class="an-botones">'
        + (a.dura ? `<a class="an-boton" data-an-accion="otra-vez" data-an="${a.clave}" title="desde el principio">otra vez</a>` : '')
        + `<a class="an-boton" data-an-accion="fabrica" data-an="${a.clave}" title="todos los parámetros como vienen">de fábrica</a>`
        + `<a class="an-boton" data-an-accion="copiar" data-an="${a.clave}" title="copiar el código de abajo">copiar</a></div>`
        + `<pre class="an-codigo" data-an-codigo="${a.clave}">${esc(codigo(a))}</pre>`
        + '</div>';
}

// ── las pestañas ──

const ESCALAS: Record<string, string> = { fila: 'en una fila', panel: 'en un panel' };

/** «la colección»: cada una en una fila y en un panel, con sus controles, con el tema de la primera columna. */
export function seccionColeccion<C>(columna: C, celda: Celda<C>): string {
    const h = ['<section class="cat-animaciones">',
        '<p class="dim">Cada una como iría en una fila y en un panel (arrastra su esquina: se dibuja de nuevo a su tamaño). Los controles la cambian al tiro y abajo queda el código. La misma semilla da el mismo dibujo. Cómo hacer una: <code>docs/animaciones.md</code>.</p>',
        `<nav class="an-indice">${animaciones().map(a => `<a href="#movimiento/coleccion" data-an-ir="${a.clave}">${esc(a.nombre)}</a>`).join('')}</nav>`];
    for (const a of animaciones()) {
        h.push(`<article class="an-ficha" id="an-${a.clave}">`
            + `<h3>${esc(a.nombre)}<span class="dim"> · ${esc(a.que)}</span></h3>`
            + `<p class="an-porque"><span class="dim">para</span> ${esc(a.para)}<br><span class="dim">por qué</span> ${esc(a.porque)}<br>`
            + `<span class="dim">ritmo</span> ${a.fps} cuadros por segundo${a.dura ? ` · una vez, ${a.dura} s` : ''} · ${a.escalas.map(e => ESCALAS[e]).join(' y ')}</p>`
            + '<div class="an-cuerpo"><div class="an-vistas">'
            + (a.escalas.includes('fila') ? `<div class="an-rotulo dim">en una fila</div>${celda(columna, fila(a, { bucle: true }), 'an-muestra-fila')}` : '')
            + (a.escalas.includes('panel') ? `<div class="an-rotulo dim">en un panel <span>· arrastra la esquina${a.campo ? ' · pasa el puntero: lo dobla' : ''}${gira(a) ? ' · arrástrala: gira' : ''}</span></div>${celda(columna, panel(a, a.escalas.includes('fila') ? 14 : 28), 'an-muestra-panel')}` : '')
            + (a.clave === 'fiesta' ? `<div class="an-rotulo dim">en la lista <span>· como en «tareas», con su sonido: no marca nada</span></div>${celda(columna, ensayoFiesta(), 'an-muestra-fiesta')}${botonesFiesta}` : '')
            + (comparable(a) ? `<div class="an-rotulo dim">${a.campo ? 'cada aspecto' : 'comparar'} <span>· con los mismos controles</span></div>${celda(columna, comparar(a), 'an-muestra-comparar')}` : '')
            + `</div>${controles(a)}</div></article>`);
    }
    h.push('</section>');
    return h.join('');
}

/** «en la barra»: una lista de hilos como la de la barra, hoy y con animaciones, en cada tema. */
export function seccionBarra<C>(columnas: C[], celda: Celda<C>, nombreColumna: (c: C) => string): string {
    const lista = (con: boolean) => {
        const a = (k: string) => deClave(k)!;
        const cab = (t: string) => item({ titulo: t, variante: 'cabecera' });
        return `<div class="an-barra">${cab('hilos')}${fila(a('tejiendo'), { sin: !con })}${fila(a('esperando'), { sin: !con })}`
            + `${fila(a('dormido'), { sin: !con })}${fila(a('hecho'), { sin: !con, bucle: true })}${fila(a('cortado'), { sin: !con })}`
            + `${cab('archivo')}${con ? `<div class="an-vacia" data-escala="panel" data-filas="3"${datos(a('vacio'))}></div>` : '<div class="an-vacia-hoy dim">no hay nada archivado</div>'}</div>`;
    };
    const h = ['<section class="cat-animaciones">',
        '<p class="dim">Cómo se verían en la barra de hilos: a la izquierda, la lista de hoy; a la derecha, con la animación de su estado entre el '
        + 'nombre y el final de su fila (y el archivo vacío con «vacío»). Es solo una muestra para decidir: la barra de verdad no cambió.</p>',
        '<div class="an-barras">'];
    for (const c of columnas) {
        h.push(`<div class="an-barra-tema"><div class="cat-tema">${esc(nombreColumna(c))} · hoy</div>${celda(c, lista(false), 'an-muestra-barra')}</div>`);
        h.push(`<div class="an-barra-tema"><div class="cat-tema">${esc(nombreColumna(c))} · con animación</div>${celda(c, lista(true), 'an-muestra-barra')}</div>`);
    }
    h.push('</div></section>');
    return h.join('');
}

/** «en cada tema»: cada una en una fila y en un panel chico, en cada tema elegido. */
export function seccionTemas<C>(columnas: C[], celda: Celda<C>, nombreColumna: (c: C) => string): string {
    const h = ['<section class="cat-animaciones">',
        '<p class="dim">Cada una en cada tema elegido arriba (con los parámetros de «la colección»): las tintas son tokens del tema, así que cambian '
        + 'con él; la luz es la tinta mezclada con transparente, y sirve sobre cualquier fondo.</p>',
        `<div class="an-temas" style="grid-template-columns: 14ch repeat(${columnas.length}, minmax(32ch, 1fr))"><div></div>`
        + columnas.map(c => `<div class="cat-tema">${esc(nombreColumna(c))}</div>`).join('')];
    for (const a of animaciones()) {
        h.push(`<div class="an-temas-nombre">${esc(a.nombre)}</div>`);
        for (const c of columnas) h.push(`<div class="an-temas-celda">${celda(c, `${a.escalas.includes('fila') ? fila(a, { bucle: true }) : ''}${panel(a, 8)}`, 'an-muestra-tema')}</div>`);
    }
    h.push('</div></section>');
    return h.join('');
}

const MEZCLAS_DICHAS: Record<string, string> = {
    encima: 'encima: las dos letras en la misma celda, la de atrás más tenue (dos planos)',
    mascara: 'máscara: la de atrás solo donde la de adelante no tiene nada (una grilla)',
    corrida: 'corrida: la de adelante media celda a la derecha y media fila abajo, entre las de atrás (dos planos)',
};

/** «las capas»: cada una que trae capa de atrás, en sus tres mezclas lado a lado, para elegir mirando. */
export function seccionCapas<C>(columna: C, celda: Celda<C>): string {
    const h = ['<section class="cat-animaciones">',
        '<p class="dim">Las que traen una capa de atrás (un campo tenue y lento) además de la suya (la figura, más brillante y rápida): cada una '
        + 'con las tres formas de juntarlas, con lo elegido en «la colección» salvo la mezcla. La de fábrica de cada una va marcada.</p>'];
    for (const a of animaciones().filter(x => x.fondo)) {
        const de = a.parametros.mezcla?.de;
        h.push(`<article class="an-ficha"><h3>${esc(a.nombre)}<span class="dim"> · atrás, ${esc(a.fondo!.que)}</span></h3>`
            + '<div class="an-comparar" style="grid-template-columns: repeat(3, minmax(0, 1fr))">'
            + ['encima', 'mascara', 'corrida'].map(m => `<div class="an-comparar-celda"><div class="an-rotulo dim">${m === de ? '<b>de fábrica</b> · ' : ''}${esc(MEZCLAS_DICHAS[m])}</div>`
                + celda(columna, (a.escalas.includes('fila') ? `<div class="an-muestra-fila">${fila(a, { bucle: true, extra: { capas: 'dos', mezcla: m }, fijos: ['capas', 'mezcla'] })}</div>` : '')
                    + panel(a, 12, { capas: 'dos', mezcla: m }, ['capas', 'mezcla']), 'an-muestra-comparar') + '</div>').join('')
            + '</div></article>');
    }
    h.push('</section>');
    return h.join('');
}

/** «el motor»: la API, las dos escalas y lo que gasta. */
export function seccionMotor(): string {
    const filas = animaciones().map(a => `<tr><td>${esc(a.nombre)}</td><td>${a.fps}</td><td>${a.dura ? `${a.dura} s, y quieta` : 'siempre'}</td>`
        + `<td>${a.escalas.join(', ')}</td><td>${Object.keys(a.parametros).filter(k => k !== 'semilla' && k !== 'velocidad').map(esc).join(', ')}</td></tr>`).join('');
    return '<section class="cat-animaciones an-motor">'
        + '<p>Una animación es una <b>función pura</b>: del tiempo, del tamaño (columnas × filas, en letras) y de sus parámetros, a una grilla de '
        + 'celdas; cada celda, una letra, una tinta (un token del tema: <code>acento</code>, <code>tenue</code>, <code>exito</code>…) y una luz de cuatro. '
        + 'Así el mismo instante con la misma semilla da siempre el mismo cuadro, «reducir movimiento» muestra uno quieto elegido por bello, y se puede '
        + 'fotografiar en un instante fijo (<code>data-t</code>).</p>'
        + '<pre class="an-codigo">// en el código\nconst a = animacion(el, \'dormido\', { semilla: 7 });\na.poner({ velocidad: 2 });   // sin cortar el movimiento\na.parar();\n\n'
        + '// en el HTML (lo que usarían las vistas)\n&lt;div data-animacion="dormido" data-semilla="7"&gt;&lt;/div&gt;\nconst vivas = animarTodas(contenedor);   // y vivas.releer() al repintar</pre>'
        + '<p><b>Dos escalas.</b> Una fila mide una línea de alto (la de su fila de lista) y el ancho que le quede; un panel, lo que mida su caja, y se '
        + 'vuelve a dibujar cuando la caja cambia. La misma función dibuja las dos (<code>h.escala</code>), o declara solo las que tienen sentido.</p>'
        + '<p><b>Un campo y su aspecto.</b> Una animación puede no dibujar letras: dice cuánta luz hay en cada punto (<code>registrarCampo</code>) y el '
        + `parámetro <code>letras</code> elige con qué se dibuja: ${ASPECTOS.map(l => `<code>${l}</code>`).join(', ')}. Con <code>data-puntero</code>, el puntero la dobla `
        + 'al pasar y al irse vuelve a su forma.</p>'
        + '<p><b>Lo que gasta.</b> Un solo <code>requestAnimationFrame</code> para toda la página (el latido, <code>web/latido.ts</code>, que comparte '
        + 'con el arte de los mundos), solo para lo que se ve (un <code>IntersectionObserver</code>), ninguno con la pestaña escondida, y el DOM se toca '
        + 'solo cuando cambia el cuadro, a los fps de cada una, y solo en las filas que cambiaron. Cuánto, medido: <code>docs/animaciones.md</code>.</p>'
        + `<table class="an-tabla"><tr><th>animación</th><th>fps</th><th>dura</th><th>escalas</th><th>sus parámetros</th></tr>${filas}</table>`
        + '</section>';
}

// ── una sola, a pantalla completa (#animaciones/ver/<clave>): para mirarla de cerca y fotografiarla ──

/** La animación que pide la dirección a pantalla completa, si la pide (o `diez`: diez filas a la vez, para medir lo que
 *  gastan); y lo que se le pide (`tam=`, el tamaño de la letra). */
export function entera(): { a?: Animacion; diez?: boolean; tam?: number; con: Record<string, string> } | undefined {
    const partes = decodeURIComponent(location.hash.slice(1)).split('/');
    if (partes[0] !== 'animaciones' || partes[1] !== 'ver') return undefined;
    const a = deClave(partes[2]);
    if (!a && partes[2] !== 'diez') return undefined;
    const tam = Number(/^tam=(\d+)$/.exec(partes.find(x => x.startsWith('tam=')) ?? '')?.[1]);
    // sus parámetros en la dirección (`capas=dos/letras=iconos`): encima de los elegidos, para fotografiarla así
    const con: Record<string, string> = {};
    for (const x of partes.slice(3)) {
        const m = /^([a-z][a-z0-9]*)=(.+)$/.exec(x);
        if (m && m[1] !== 't' && m[1] !== 'tam') con[m[1]] = m[2];
    }
    return { a, diez: !a, tam: tam > 6 && tam < 60 ? tam : undefined, con };
}

/** De unos parámetros, los que la animación tiene. */
const soloSuyos = (a: Animacion, con: Record<string, string>) => Object.fromEntries(Object.entries(con).filter(([k]) => k in a.parametros));

/** Una a pantalla completa: arriba su nombre y su fila (al ancho de la barra y al de la página), abajo el panel. O diez
 *  filas (una de cada una, y dos más), como serían diez hilos animados a la vez en la barra. */
export function paginaEntera<C>(e: { a?: Animacion; diez?: boolean; tam?: number; con: Record<string, string> }, columna: C, celda: Celda<C>): string {
    const estilo = e.tam ? ` style="font-size: ${e.tam}px"` : '';
    if (!e.a) {
        const todas = animaciones().filter(a => a.escalas.includes('fila'));
        const diez = Array.from({ length: 10 }, (_, i) => todas[i % todas.length]);
        return celda(columna, `<div class="an-entera"${estilo}><div class="an-entera-cab">diez filas animadas a la vez<span class="dim"> · para medir lo que gastan</span></div>`
            + `<div class="an-entera-barra">${diez.map((a, i) => fila(a, { bucle: true, extra: { semilla: String(i + 1), ...soloSuyos(a, e.con) } })).join('')}</div></div>`, 'an-muestra-entera');
    }
    const { a } = e;
    return celda(columna, `<div class="an-entera"${estilo}>`
        + `<div class="an-entera-cab"><a href="#movimiento/coleccion/${a.clave}">‹</a> ${esc(a.nombre)}<span class="dim"> · ${esc(a.que)}</span></div>`
        + (a.escalas.includes('fila') ? `<div class="an-entera-filas"><div class="an-entera-barra">${fila(a, { bucle: true, extra: soloSuyos(a, e.con) })}</div>${fila(a, { bucle: true, extra: soloSuyos(a, e.con) })}</div>` : '')
        + `<div class="an-entera-panel${gira(a) ? ' an-gira' : ''}"><div class="an-lienzo" data-escala="panel"${puntero(a)}${fijos(Object.keys(soloSuyos(a, e.con)))}${datos(a, { ...(a.dura ? { bucle: '' } : {}), ...soloSuyos(a, e.con) })}></div></div></div>`, 'an-muestra-entera');
}

// ── lo vivo ──

let vivas: Vivo<unknown> | undefined;
let avisar: (texto: string) => void = () => undefined;
let montado = false;

/** Después de pintar el catálogo: animar lo que haya (y dejar de animar lo de antes). */
export function despuesDePintar(raiz: HTMLElement, aviso: (texto: string) => void): void {
    avisar = aviso;
    vivas?.parar();
    vivas = undefined;
    // lo que dice la dirección después de la pestaña: `t=1.5` las deja quietas en ese instante (para fotografiarlas) y una
    // clave lleva a esa animación (#movimiento/coleccion/tejiendo/t=0.5)
    const partes = decodeURIComponent(location.hash.slice(1)).split('/');
    let ir: string | undefined;
    if (['movimiento', 'animaciones'].includes(partes[0])) for (const x of partes.slice(2)) {
        const t = /^t=([\d.,]+)$/.exec(x);
        if (t) for (const el of raiz.querySelectorAll<HTMLElement>('[data-animacion]')) el.dataset.t = t[1].replace(',', '.');
        else if (deClave(x)) ir = x;
    }
    if (raiz.querySelector('[data-animacion]')) vivas = animarTodas(raiz);
    // después de que el catálogo vuelva arriba (al cambiar la dirección) y de que el navegador ponga lo que recordaba
    if (ir) setTimeout(() => document.getElementById(`an-${ir}`)?.scrollIntoView({ block: 'start' }), 60);
    if (!montado) {
        montado = true;
        document.addEventListener('input', alCambiar);
        document.addEventListener('change', alCambiar);
        document.addEventListener('click', alClic);
        document.addEventListener('pointerdown', alTomar);
    }
}

/** Poner lo elegido de una animación en sus elementos vivos y en su código. */
function aplicar(a: Animacion): void {
    guardar();
    const v = de(a);
    for (const el of document.querySelectorAll<HTMLElement>(`[data-animacion="${a.clave}"]`)) {
        const fijas = new Set((el.dataset.anFijos ?? '').split(' '));
        for (const k of Object.keys(a.parametros)) {
            if (fijas.has(k)) continue;
            const x = v[k];
            if (x === undefined) delete el.dataset[k]; else el.dataset[k] = String(x);
        }
    }
    vivas?.releer();
    const pre = document.querySelector<HTMLElement>(`[data-an-codigo="${a.clave}"]`);
    if (pre) pre.textContent = codigo(a);
}

function alCambiar(ev: Event): void {
    const t = ev.target as HTMLInputElement | HTMLSelectElement;
    const a = deClave(t.dataset?.an);
    const k = t.dataset?.param;
    if (!a || !k || !t.closest('.an-controles')) return;
    if (t instanceof HTMLSelectElement && t.dataset.juego !== undefined) {
        const p = a.parametros[k];
        if (!t.value || p?.tipo !== 'letras') return;
        de(a)[k] = p.juegos?.[t.value] ?? p.de;
        const texto = t.parentElement?.querySelector<HTMLInputElement>('input[type="text"]');
        if (texto) texto.value = String(de(a)[k]);
    } else if (t instanceof HTMLInputElement && t.type === 'checkbox') de(a)[k] = t.checked;
    else de(a)[k] = t.value;
    const salida = t.parentElement?.querySelector('output');
    if (salida) salida.textContent = String(valores(a, de(a))[k]);
    aplicar(a);
}

/** Cómo queda una figura si se arrastra `dx`, `dy` píxeles: medio grado por píxel; hacia el lado da la vuelta entera
 *  (de -180 a 179) y la inclinación topa arriba y abajo. */
export const girada = (giro: number, inclinacion: number, dx: number, dy: number): { giro: number; inclinacion: number } => ({
    giro: Math.round(((giro + dx * .5 + 180) % 360 + 360) % 360 - 180),
    inclinacion: Math.round(Math.max(-90, Math.min(90, inclinacion - dy * .5))),
});

/** Tomar una figura y girarla: lo que se arrastra se suma a su giro y su inclinación, en todas sus muestras y controles. */
function alTomar(ev: PointerEvent): void {
    const caja = (ev.target as HTMLElement).closest<HTMLElement>('.an-gira');
    const a = deClave(caja?.querySelector<HTMLElement>('[data-animacion]')?.dataset.animacion);
    if (!caja || !a || ev.button) return;
    // la esquina de un panel es para agrandarlo
    const r = caja.getBoundingClientRect();
    if (caja.classList.contains('an-panel') && r.right - ev.clientX < 18 && r.bottom - ev.clientY < 18) return;
    const v = valores(a, de(a)), desde = { x: ev.clientX, y: ev.clientY, giro: Number(v.giro), inclinacion: Number(v.inclinacion) };
    let pedido = 0, ultimo = ev;
    const girar = () => {
        pedido = 0;
        Object.assign(de(a), girada(desde.giro, desde.inclinacion, ultimo.clientX - desde.x, ultimo.clientY - desde.y));
        for (const k of ['giro', 'inclinacion']) {
            const c = document.querySelector<HTMLInputElement>(`.an-controles input[data-an="${a.clave}"][data-param="${k}"]`);
            if (!c) continue;
            c.value = String(de(a)[k]);
            const salida = c.parentElement?.querySelector('output');
            if (salida) salida.textContent = c.value;
        }
        aplicar(a);
    };
    // unas 30 veces por segundo, como el latido: cada una vuelve a dibujar todas sus muestras
    const mover = (e: PointerEvent) => { ultimo = e; if (!pedido) pedido = window.setTimeout(girar, 33); };
    const soltar = () => {
        document.removeEventListener('pointermove', mover);
        document.removeEventListener('pointerup', soltar);
        document.removeEventListener('pointercancel', soltar);
    };
    document.addEventListener('pointermove', mover);
    document.addEventListener('pointerup', soltar);
    document.addEventListener('pointercancel', soltar);
}

function alClic(ev: MouseEvent): void {
    const t = ev.target as HTMLElement;
    const ir = t.closest<HTMLElement>('[data-an-ir]');
    if (ir) {
        ev.preventDefault();
        document.getElementById(`an-${ir.dataset.anIr}`)?.scrollIntoView({ block: 'start' });
        return;
    }
    const b = t.closest<HTMLElement>('[data-an-accion]');
    const a = deClave(b?.dataset.an);
    if (!b || !a) return;
    ev.preventDefault();
    const accion = b.dataset.anAccion;
    if (accion === 'azar') {
        const s = 1 + Math.floor(Math.random() * 9999);
        de(a).semilla = s;
        const r = b.parentElement?.querySelector<HTMLInputElement>('input[type="range"]');
        if (r) { r.value = String(s); r.parentElement!.querySelector('output')!.textContent = String(s); }
        aplicar(a);
    } else if (accion === 'fabrica') {
        for (const k of Object.keys(de(a))) delete de(a)[k];
        aplicar(a);
        const ficha = b.closest('.an-controles');
        if (ficha) ficha.outerHTML = controles(a);
    } else if (accion === 'otra-vez') {
        // una de una vez, desde el principio: sin bucle, una vez, y vuelve al bucle
        for (const el of document.querySelectorAll<HTMLElement>(`[data-animacion="${a.clave}"]`)) delete el.dataset.bucle;
        vivas?.parar();
        vivas = animarTodas(document.getElementById('catalogo') ?? document.body);
    } else if (accion === 'ensayar' || accion === 'ensayar-cinco') {
        // la fiesta de verdad (web/fiesta.ts) sobre una fila de juguete, que vuelve después; cinco, una tras otra
        const filas = [...(b.closest('.an-ficha')?.querySelectorAll<HTMLElement>('.an-fiesta-fila') ?? [])].filter(f => f.style.display !== 'none');
        const n = accion === 'ensayar' ? 1 : Math.min(5, filas.length);
        filas.slice(0, n).forEach((f, i) => setTimeout(() => ensayar(f), i * 220));
    } else if (accion === 'copiar') {
        void navigator.clipboard?.writeText(codigo(a)).then(() => avisar('copiado'), () => avisar('no se pudo copiar: selecciónalo a mano'));
    }
}
