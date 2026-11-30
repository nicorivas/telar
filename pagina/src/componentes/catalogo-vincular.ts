// Vincular una lectura a una nota en el catálogo (/componentes#vincular): las dos variantes de la ventana, lado a lado y
// en sus estados, la frase de un vínculo hecho en la sección «vínculos» de la ficha, y por qué quedó la frase. Con datos
// de mentira: vincular y elegir dicen qué harían, nada sale.

import type * as cli from '../cli';
import { esc } from '../estilo';
import { listaTarjetas, tarjeta } from './tarjeta';
import { circulo } from './circulo';
import { frase, ventanaVincular, type EstadoVincular, type NotaDestino, type VarianteVincular } from './vincular';

/** una muestra del catálogo, con el tema y la densidad de su columna (catalogo.ts, `celda`) */
type Celda<C> = (c: C, html: string, clase?: string) => string;

export const TIPOS: cli.JsonTipoArista[] = [
    { tipo: 'confirma', grupo: 'interpretación', que: 'le da la razón con otra evidencia', color: 'verde' },
    { tipo: 'tensiona', grupo: 'interpretación', que: 'la discute o la pone en duda', color: 'rojo' },
    { tipo: 'complementa', grupo: 'interpretación', que: 'agrega lo que le falta', color: 'cian' },
    { tipo: 'aplica', grupo: 'uso', que: 'la usa en un caso', color: 'amarillo' },
];

const NOTA: NotaDestino = {
    ruta: 'notas/obra/eslabones.md', titulo: 'El eslabón más lento manda',
    comienzo: '<p>Acelerar una parte de un proceso no acelera el proceso: el ritmo lo pone la parte que no cambió. En los equipos, '
        + 'casi siempre es la reunión donde se decide. Esta nota junta los casos en que se vio y lo que se hizo con ellos.</p>'
        + '<p>Primero, el de los entregables que salían diez veces más rápido y esperaban igual la reunión del jueves.</p>',
    conexiones: 12,
};
const ANCLA = 'el crecimiento lo frenan las tareas que siguen en manos de personas';
const PORQUE = 'los casos del modelo son la versión con cifras de lo que la nota discute';

/** Las escenas: [nombre, nota, estado]. */
function escenas(variante: VarianteVincular): [string, string, EstadoVincular][] {
    const base: EstadoVincular = { variante, nota: NOTA, tipo: '', porque: '', tipos: TIPOS };
    return [
        ['recién elegida la nota', 'del buscador de «vincular»: la nota puesta, y lo primero que falta, la relación, en el acento',
            base],
        ['una propuesta', 'la ficha propone el tipo y el porqué (para corregirlos) y la frase del texto en que se apoya',
            { ...base, tipo: 'complementa', porque: PORQUE, ancla: ANCLA }],
        ['sin el porqué', 'la relación elegida; el foco pasa al porqué. «vincular», apagado, dice lo que falta',
            { ...base, tipo: 'tensiona' }],
        ['ya vinculada', 'se abre desde su frase en «vínculos»: guardar el cambio, o quitar el vínculo (⌘⌫)',
            { ...base, tipo: 'complementa', porque: PORQUE, vinculada: true }],
        ['mandando', 'el botón gira y los demás esperan; ⎋ no la cierra mientras',
            { ...base, tipo: 'complementa', porque: PORQUE, enCurso: 'vincular' }],
        ['no se pudo', 'lo que dijo telar, sobre el pie; lo escrito sigue ahí',
            { ...base, tipo: 'complementa', porque: PORQUE, falla: 'la nota no está en el grafo de esta máquina' }],
        ['sin nota', 'abierta sin nota (no pasa desde la ficha: el buscador va primero), por si se cambia la nota y se cancela',
            { ...base, nota: undefined, tipo: 'aplica' }],
        ['leyendo la nota', 'la nota todavía no llega: su título y su ruta ya están',
            { ...base, nota: { ruta: NOTA.ruta, titulo: NOTA.titulo }, tipo: 'complementa' }],
    ];
}

/** «las dos»: la frase y el formulario, en las mismas escenas, una al lado de la otra (en la primera columna de temas). */
export function seccionDos<C>(columna: C, celda: Celda<C>): string {
    const h = ['<section class="cat-vincular">',
        '<p class="dim">La ventana de vincular (<code>componentes/vincular.ts</code>, <code>media/css/vincular.css</code>; en la página, '
        + '<code>vistas/dashboard/vincular.ts</code>). A la izquierda <b>la frase</b>, la elegida: cada parte del vínculo es un campo de la casa '
        + '(<a href="#campo-editable">campo editable</a>) y sus etiquetas se leen como la frase, «esta lectura · complementa · a la nota · El eslabón… · '
        + 'porque · …». A la derecha <b>el formulario</b>: lo mismo de antes ordenado y con títulos, la frase en vivo arriba, la nota y después el vínculo. '
        + 'Aquí, vincular y elegir dicen qué harían.</p>',
        '<div class="cat-grilla" style="grid-template-columns: minmax(18ch, 24ch) repeat(2, 520px)">',
        '<div></div><div class="cat-tema">la frase (elegida)</div><div class="cat-tema">el formulario</div>'];
    const frases = escenas('frase'), forms = escenas('formulario');
    frases.forEach(([nombre, nota, e], i) => {
        h.push(`<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`);
        h.push(celda(columna, ventanaVincular(e)), celda(columna, ventanaVincular(forms[i][2])));
    });
    h.push('</div></section>');
    return h.join('');
}

/** «estados»: la frase, en cada escena y cada tema. */
export function seccionEstados<C>(columnas: C[], celda: Celda<C>, titulos: string, grilla: string): string {
    const h = ['<section class="cat-vincular">', '<p class="dim">La variante elegida, la frase, en cada estado y con cada tema.</p>',
        `<div class="cat-grilla" style="${grilla}">${titulos}`];
    for (const [nombre, nota, e] of escenas('frase')) {
        h.push(`<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`);
        for (const c of columnas) h.push(celda(c, ventanaVincular(e)));
    }
    h.push('</div></section>');
    return h.join('');
}

/** «en la ficha»: la sección «vínculos» de una lectura, con la frase de cada vínculo hecho arriba y lo que se puede
 *  vincular abajo (el HTML de vistas/dashboard/relaciones.ts, `htmlAlTiro`, dibujado aquí con las mismas piezas). */
export function seccionFicha<C>(columnas: C[], celda: Celda<C>, titulos: string, grilla: string): string {
    const marca = (color: string, lleno: number) => `<span class="marca-rel" style="color: var(--${color})">${circulo({ lleno })}</span>`;
    const hecha = tarjeta({ inicio: [{ html: marca('cian', 1) }], tituloHtml: frase({ nota: NOTA, tipo: 'complementa', porque: PORQUE, tipos: TIPOS }),
        clases: ['rel', 'entra'] });
    const propuesta = tarjeta({ inicio: [{ html: marca('dim', 0) }], titulo: 'Cuánto se automatiza cada año',
        cuerpoHtml: '<div class="resumen-rel">Una cuenta de las tareas que pasan de personas a máquinas, por sector.</div>'
            + `<div class="linea-rel"><span class="rotulo-propone">propone</span> ${frase({ tipo: 'confirma', porque: 'la misma cifra, con otra fuente', tipos: TIPOS,
                nota: { ruta: 'notas/automatizacion.md', titulo: 'Cuánto se automatiza cada año' } }, { sujeto: false, nota: false })}</div>`,
        datos: [{ texto: '•••••' }], clases: ['rel'] });
    const nombrada = tarjeta({ inicio: [{ html: marca('dim', 0) }], titulo: 'empleo', cuerpoHtml: '<div class="resumen-rel">Lo que se sabe del empleo y la IA.</div>',
        datos: [{ texto: '••' }], clases: ['rel', 'nombrada'] });
    // en la letra de telar, como el margen de la ficha (leer.css es de `.leer`, que de fábrica es una grilla con serifa)
    const seccionHtml = '<div class="leer" style="display: block; font-family: var(--letra), iconos, monospace"><section class="relaciones al-tiro">'
        + `<div class="rotulo rotulo-grupo-rel">vinculada a <span class="cuenta-rel">1</span></div>${listaTarjetas([hecha], 'lista-rel vinculadas')}`
        + `<div class="rotulo rotulo-grupo-rel">para vincular <span class="cuenta-rel">2</span></div>${listaTarjetas([propuesta, nombrada], 'lista-rel por-vincular')}`
        + '</section></div>';
    return ['<section>',
        '<p class="dim">Un vínculo hecho se lee con <b>la misma frase</b> de la ventana, en la sección «vínculos» de la ficha: el círculo lleno en el '
        + 'color de su tipo, «esta lectura», el tipo, la nota y su porqué. Debajo, <b>para vincular</b>: lo que propone la ficha (con lo que propone) '
        + 'y lo que nombra el texto. Un clic en cualquiera abre la ventana.</p>',
        `<div class="cat-grilla" style="${grilla}">${titulos}`,
        '<div class="cat-nombre">vínculos<span class="dim"> · uno hecho, una propuesta y una nombrada</span></div>',
        ...columnas.map(c => celda(c, seccionHtml, 'cat-vinculos')),
        '</div></section>'].join('');
}

/** «por qué»: lo que confundía, y por qué quedó la frase. */
export function seccionPorQue(): string {
    const filas: [string, string][] = [
        ['dos letras y dos tamaños', 'El comienzo de la nota destino iba en la serifa y el tamaño de la lectura, y el resto de la tarjeta en la letra de telar: '
            + 'se leía como más texto de la lectura. Ahora toda la ventana va en la letra de telar, del mismo tamaño, y el comienzo de la nota tenue y cortado.'],
        ['la nota sin rótulo', 'Lo primero de la tarjeta abierta era el texto de otra nota, sin nada que dijera de quién: el título quedaba arriba, fuera de la '
            + 'vista. Ahora es un bloque con su título, «la nota», y va después de la frase: es el contexto del destino, no lo principal.'],
        ['un bloque con tres ideas', 'En la tarjeta convivían leer la nota, sus conexiones en el grafo (con las mismas flechas y tipos del vínculo que se arma) '
            + 'y crear el vínculo. Ahora: la frase arriba, la nota abajo, y de las conexiones de la nota solo cuántas.'],
        ['el vínculo no se leía como vínculo', '«relación complementa / por qué / vincular» no decía quién complementa a quién. Ahora el orden de los campos es '
            + 'la frase: «esta lectura · complementa · a la nota · … · porque …».'],
        ['vincular era un enlace', 'Un texto en negrita al final, sin tecla. Ahora es el botón de la casa en el pie (⏎), apagado mientras falte algo y con lo '
            + 'que falta a su lado; ya vinculada, «guardar el cambio» y «quitar el vínculo» (⌘⌫).'],
        ['la lista y el editor, juntos', 'La sección «vínculos» era a la vez la lista y el lugar de editar (la tarjeta se abría ahí, abajo en el teléfono). '
            + 'Ahora la sección es la lista (lo vinculado con su frase; lo que se puede vincular) y editar es la ventana; en el teléfono, la pantalla entera.'],
    ];
    return '<section><p class="dim">Lo que confundía de la tarjeta de antes, y cómo lo resuelve la frase. El formulario arreglaba las letras y los títulos, '
        + 'pero seguía pidiendo leer «relación», «con la nota» y «por qué» y armar la frase en la cabeza; la frase la da armada, y es la misma con que se lee '
        + 'el vínculo hecho.</p>'
        + '<table class="gr-tabla cat-tabla"><tr><th>lo que confundía</th><th>ahora</th></tr>'
        + filas.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('') + '</table></section>';
}

/** Lo que haría un clic en una ventana de vincular del catálogo; undefined si no es suyo. */
export function dice(t: Element): string | undefined {
    if (!t.closest('.muestra .vincular, .muestra .relaciones')) return undefined;
    const b = t.closest<HTMLElement>('button[data-accion]');
    if (b) return { vincular: b.textContent?.includes('guardar') ? 'reemplazaría el vínculo' : 'vincularía la lectura a la nota', quitar: 'quitaría el vínculo', no: 'cerraría la ventana' }[b.dataset.accion ?? ''] ?? '';
    const campo = t.closest<HTMLElement>('.campo[data-campo]')?.dataset.campo;
    if (campo === 'tipo') return 'abriría el vocabulario de tipos junto al campo (ui.menu)';
    if (campo === 'nota') return 'abriría el buscador de notas (las que propone, las que nombra el texto y las del grafo)';
    if (t.closest('[data-vinc-abrir]')) return 'abriría la nota en el visor';
    if (t.closest('.rel')) return 'abriría la ventana de vincular con esa nota';
    return undefined;
}
