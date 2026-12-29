// La barra de mensaje en el catálogo (/componentes#mensaje): en cada estado y tema, la lista para elegir a quién, y de
// qué habla en cada pantalla (es una sola para toda la página: web/barra-unica.ts). Con datos de mentira: enviar y elegir dicen qué harían, nada
// sale.

import { esc } from '../estilo';
import { C, I } from '../web/iconos';
import { barraMensaje, type DestinoMensaje, type PropsMensaje } from './mensaje';
import { sobreMensaje } from './mensaje-sobre';
import { paleta } from './ventana';
import type { Item, Tono } from './item';

/** una muestra del catálogo, con el tema y la densidad de su columna (catalogo.ts, `celda`) */
type Celda<C> = (c: C, html: string, clase?: string) => string;

const FARO: DestinoMensaje = { valor: '', nombre: 'Faro', icono: I.lleno, color: C.ir, detalle: 'su hilo: se le escribe' };
const AGENTE: DestinoMensaje = { valor: 'Archivista', nombre: 'Archivista', icono: I.agente, color: C.agente, detalle: 'agente: se le encarga' };
const NUEVO: DestinoMensaje = { valor: '+nuevo', nombre: 'hilo nuevo', icono: I.nuevo, color: C.hecho, detalle: 'uno nuevo para esto, en casa' };
const base = (p: Partial<PropsMensaje> = {}): PropsMensaje => ({ llave: 'tarea:T84', destino: FARO,
    sobre: sobreMensaje({ direccion: 'tarea:T84', titulo: 'T84 · Pedir dos muestras al proveedor' }), placeholder: 'escríbele a Faro · ⏎ envía, ⇧⏎ línea nueva', ...p });

/** Las escenas de «estados»: [nombre, nota, html]. */
export function escenas(): [string, string, string][] {
    return [
        ['su hilo, de fábrica', 'el de la tarea (el de su proyecto, que dice telar): un hilo, en azul, con el ícono que le pone ⌘K',
            barraMensaje(base())],
        ['sobre la pantalla', 'sin nada elegido, la pestaña con sus filtros, por su dirección; va al destino general',
            barraMensaje(base({ llave: 'pantalla:tareas', destino: AGENTE, sobre: sobreMensaje({ direccion: 'pestana:tareas?área=Norte', titulo: 'tareas · área Norte' }), placeholder: 'escríbele a Archivista · ⏎ envía, ⇧⏎ línea nueva' }))],
        ['sobre un proyecto', 'el proyecto elegido: su dirección es su carpeta',
            barraMensaje(base({ llave: 'proyecto:proyectos/informe', sobre: sobreMensaje({ direccion: 'proyecto:proyectos/informe', titulo: 'Informe trimestral' }) }))],
        ['sobre lo marcado', 'en el visor, con texto marcado: las líneas del archivo; lo marcado va entero con lo escrito',
            barraMensaje(base({ llave: 'archivo:docs/plan.md', sobre: sobreMensaje({ direccion: 'archivo:docs/plan.md#L12-L18', titulo: 'plan.md: «las tres etapas»' }) }))],
        ['sin contexto', 'quitado con la ✕: va solo lo escrito; un clic en «+ tarea:T84» lo vuelve a poner',
            barraMensaje(base({ destino: AGENTE, sobre: sobreMensaje({ direccion: 'tarea:T84', quitado: true }), placeholder: 'escríbele a Archivista · ⏎ envía, ⇧⏎ línea nueva' }))],
        ['buscando su hilo', 'mientras telar dice cuál es: «su hilo», tenue; enviar espera a que llegue',
            barraMensaje(base({ destino: { valor: '', nombre: 'su hilo', icono: I.lleno, color: C.ir, detalle: 'buscando cuál…' }, buscando: true,
                placeholder: 'escríbele a su hilo · ⏎ envía, ⇧⏎ línea nueva' }))],
        ['con algo escrito', 'enviar, en el acento (⏎ lo hace); lo escrito queda como borrador de la tarea, el mismo de la ventana de la instrucción',
            barraMensaje(base({ texto: 'revisa si el proveedor ya contestó y deja el resumen en su ficha' }))],
        ['a un agente', 'sin hilo propio, la tarea va al agente de los pendientes: se le encarga (en violeta, como en ⌘K)',
            barraMensaje(base({ destino: AGENTE, placeholder: 'escríbele a Archivista · ⏎ envía, ⇧⏎ línea nueva' }))],
        ['a un hilo nuevo', 'uno nuevo para la tarea, en la carpeta de su proyecto (en verde, el de crear)',
            barraMensaje(base({ destino: NUEVO, placeholder: 'escríbele a un hilo nuevo · ⏎ envía, ⇧⏎ línea nueva' }))],
        ['enviando', 'lo escrito sale del campo al tiro; arriba, a quién va, con el círculo que gira',
            barraMensaje(base({ dijo: { estado: 'enviando', destino: 'Faro', texto: '' } }))],
        ['enviado', 'a quién llegó (su nombre abre su hilo) y cómo, lo que dice telar',
            barraMensaje(base({ dijo: { estado: 'llego', destino: 'Faro', direccion: 'hilo:Faro@servidor', texto: 'en servidor · por el bus' } }))],
        ['no se envió', 'por qué, en el de peligro; lo escrito vuelve al campo',
            barraMensaje(base({ texto: 'revisa si el proveedor ya contestó', dijo: { estado: 'error', destino: 'Faro', texto: 'telar no contesta' } }))],
        ['sin destino (la de un lienzo)', 'el lienzo de un módulo ya sabe adónde manda lo escrito (un chat): solo el campo y enviar, `C.mensaje` (lienzo/componentes.ts)',
            barraMensaje({ llave: 'chat', placeholder: 'escribir…' })],
        ['varias líneas', '⇧⏎ es una línea nueva: el campo crece hasta ocho y después corre por dentro; el destino y enviar, al pie',
            barraMensaje(base({ texto: 'tres cosas:\n1. revisa si contestó\n2. si no, un borrador para insistir\n3. dime qué falta' }))],
    ];
}

/** La lista de a quién, como la abre un clic en el destino (ui.menu, junto a él): su hilo, uno nuevo, los hilos y los
 *  agentes del mundo puesto, en el orden y con los íconos de ⌘K. */
export function lista(): string {
    const fila = (titulo: string, icono: string, tono: Tono, detalle: string): Item => ({ titulo, inicio: [{ icono, tono }], sufijo: [{ texto: detalle }] });
    const sep = (titulo: string): Item => ({ titulo, variante: 'cabecera' });
    return paleta({ lugar: 'junto', titulo: 'a quién', placeholder: 'acciones', sel: 0, filas: [
        fila('su hilo · Faro', I.lleno, 'acento', 'su hilo: se le escribe'),
        fila('hilo nuevo', I.nuevo, 'exito', 'uno nuevo para esto, en casa'),
        sep('hilos'),
        fila('Plan de ventas', I.lleno, 'acento', 'trabajo/ventas'),
        fila('Informe mensual', I.vacio, 'acento', 'trabajo/informes · sin ventana'),
        fila('Pruebas', I.lleno, 'acento', 'en servidor'),
        sep('agentes'),
        fila('Archivista', I.agente, 'agente', 'agente: se le encarga'),
        fila('Cartero', I.agente, 'agente', 'agente: se le encarga'),
    ] });
}

/** De qué habla la barra en cada lugar: lo que está abierto, y a quién va de entrada. */
export const DONDE: { lugar: string; archivo: string; que: string }[] = [
    { lugar: 'una tarea elegida a mano, o su ficha', archivo: 'vistas/dashboard/lista-tareas.ts', que: 'la tarea (`tarea:T84`); a su hilo' },
    { lugar: 'un proyecto elegido', archivo: 'vistas/dashboard/proyectos.ts', que: 'el proyecto (`proyecto:<ruta>`); a su hilo' },
    { lugar: 'una lectura', archivo: 'vistas/dashboard/leer.ts', que: 'la lectura (su dirección, o `leer:<proveedor>:<id>`); de entrada, un comentario en su ficha, o su conversación si ya tiene' },
    { lugar: 'una reunión del calendario', archivo: 'vistas/dashboard/plan.ts', que: 'la reunión (`reunion:<título>`, otro día con `#AAAA-MM-DD`), con lo que se sabe de ella; al destino general' },
    { lugar: 'la pestaña de un módulo', archivo: 'vistas/dashboard/bloques.ts', que: 'lo que su lienzo diga que está elegido (`window.lienzo.pedir("elegido")`), por su dirección' },
    { lugar: 'cualquier pantalla, sin nada elegido', archivo: 'vistas/dashboard/panel.ts', que: 'la pantalla con sus filtros (`pestana:tareas?área=Norte&buscar=…`) y las filas que se ven; a `[instruccion] destino`' },
    { lugar: 'la conversación o la lectura de un hilo', archivo: 'navegador/app.ts', que: 'nada: se le escribe a ese hilo. En su terminal no hay barra' },
    { lugar: 'el visor de un documento', archivo: 'web/carpeta.ts', que: 'el archivo (`archivo:<ruta>`) o sus líneas marcadas (`#L12-L18`), y lo marcado; a su hilo, si tiene, o a `[instruccion] destino`' },
];

export function seccionDonde(): string {
    return '<section><p class="dim">La página tiene una sola barra, siempre abajo (<code>web/barra-unica.ts</code>): cada pantalla dice qué tiene abierto '
        + '(<code>abierto()</code>) y avisa cuando cambia; ninguna pone una propia. ⌥H va a ella y ⎋ devuelve el foco. '
        + 'Las rutas, relativas a <code>pagina/src</code>.</p>'
        + '<table class="gr-tabla cat-tabla"><tr><th>dónde</th><th>archivo</th><th>de qué se habla</th></tr>'
        + DONDE.map(d => `<tr><td>${esc(d.lugar)}</td><td><code>${esc(d.archivo)}</code></td><td>${esc(d.que).replace(/`([^`]+)`/g, '<code>$1</code>')}</td></tr>`).join('')
        + '</table></section>';
}

/** «estados»: cada escena, en cada columna. */
export function seccionEstados<C>(columnas: C[], celda: Celda<C>, titulos: string, grilla: string): string {
    const h = ['<section>',
        '<p class="dim">Por dentro es la instrucción de siempre, <code>POST /actuar</code>: la cosa que se mira, como contexto, y lo escrito. Aquí, enviar y elegir dicen qué harían.</p>',
        `<div class="cat-grilla" style="${grilla}">${titulos}`];
    for (const [nombre, nota, html] of escenas()) {
        h.push(`<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`);
        for (const c of columnas) h.push(celda(c, `<div class="cat-mensaje">${html}</div>`));
    }
    h.push('</div></section>');
    return h.join('');
}

/** «la lista»: la de a quién, en cada columna. */
export function seccionLista<C>(columnas: C[], celda: Celda<C>, titulos: string, grilla: string): string {
    const h = ['<section>',
        '<p class="dim">Un clic en el destino abre esta lista junto a él (<code>ui.menu</code>: el filtro y filas <code>item()</code>; si no cabe abajo, '
        + 'encima). Primero <b>su hilo</b> y <b>uno nuevo</b> para la cosa (si telar dice que se le puede abrir); después, como en ⌘K y en su orden '
        + '(<code>web/buscador-hilos.ts</code>), los <b>hilos</b> (los abiertos y lo más reciente primero, en azul) y los <b>agentes</b> (en violeta). '
        + '<b>Solo los del mundo puesto</b>, en todos los modos: ni hilos ni agentes de otro mundo.</p>',
        `<div class="cat-grilla" style="${grilla}">${titulos}`];
    h.push('<div class="cat-nombre">la lista<span class="dim"> · su hilo, uno nuevo, los hilos, los agentes</span></div>');
    for (const c of columnas) h.push(celda(c, lista()));
    h.push('</div></section>');
    return h.join('');
}

/** Lo que haría un clic en una barra del catálogo; undefined si no es suyo. */
export function dice(t: Element): string | undefined {
    const m = t.closest<HTMLElement>('.muestra .mensaje');
    if (!m) return undefined;
    const destino = m.querySelector('.mensaje-destino-nombre')?.textContent ?? '';
    if (t.closest('[data-mensaje-destino]')) return `abriría la lista de a quién (ahora: ${destino})`;
    if (t.closest('[data-mensaje-enviar]')) {
        const texto = m.querySelector<HTMLTextAreaElement>('.mensaje-campo')?.value.trim() ?? '';
        return texto ? `enviaría a ${destino}: «${texto.slice(0, 60)}»` : 'sin nada escrito: el foco al campo';
    }
    const a = t.closest<HTMLElement>('[data-mensaje-abrir]');
    if (a) return `abriría ${a.dataset.mensajeAbrir}`;
    return undefined;
}
