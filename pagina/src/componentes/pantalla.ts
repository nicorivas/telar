// La pantalla: lo que llena la columna de la derecha, sea un hilo o una app del dashboard (ahora, tareas, proyectos, la
// pestaña de un módulo). Tiene siempre dos partes, una encima de la otra:
//
//   ┌ barra ────────────────────────────────────────────────────────────────────────────┐
//   │ ‹ NOMBRE                                        [vistas: ◎ ≡]  [acciones: ↻ ⚙ ⧉]   │
//   ├ cuerpo ───────────────────────────────────────────────────────────────────────────┤
//   │ lo de la app, pegado a los bordes: sus líneas llegan a la línea de la columna     │
//   └───────────────────────────────────────────────────────────────────────────────────┘
//
// · la barra: una fila, con el fondo de barra de borde a borde y una línea abajo. A la izquierda, solo el título: «‹»
//   si se vino de otra pantalla (la ficha de una tarea vuelve a su lista) y el nombre de la app en su color, con su
//   ícono si lo tiene (en un hilo no va: lo dice la cabecera de la página). A la derecha, los botones: sus vistas, las
//   formas de mirar lo mismo (foco y lista, el día y la semana, la terminal y la lectura), la que se ve en violeta, y
//   sus acciones; cada uno un ícono en su celda cuadrada. Una palabra va solo donde un ícono no alcanza (la carpeta de
//   un hilo, que es una ruta).
//   Nada más: ni una cuenta, ni la fecha, ni «leyendo…», ni un estado. La barra no los acepta (no hay dónde ponerlos:
//   `Barra` no tiene resumen). Lo que la persona necesita va en la pantalla misma (una línea en la lista, su pie) o,
//   si es para quien lo busque, en el globo del título (`ayuda`) o en el de un botón (el ↻ dice cuándo se leyó). La
//   prueba de la página (prueba:pantalla) revisa que no lleve otro texto; en la página, `window.telar.revisarBarra()`.
//   Una excepción, con nombre: **en curso** (`enCurso`). Mientras telar opera la terminal de un hilo por su cuenta (un
//   /relevo: componentes/operando.ts), la barra lleva solo eso: a la izquierda lo que está haciendo, en palabras, y en
//   lo que queda, una animación que dice que sigue (traspaso). Ni el título ni los botones: no se cambia de vista ni se
//   abre nada mientras dura. Al terminar, vuelve a ser la de siempre.
//
//   ┌ barra, en curso ──────────────────────────────────────────────────────────────────┐
//   │ relevo: esperando que termine el turno   ───────━━━━━━━───────────────────━━━━━─── │
//   └───────────────────────────────────────────────────────────────────────────────────┘
// · debajo de la barra, dos filas más, solo donde la pantalla muestra varias clases de cosas (proyectos: un tipo por
//   pestaña). Primero las pestañas (componentes/pestanas.ts), una por clase; después la fila de lo que se ve de la
//   abierta (`fila`): sus vistas a la izquierda, que se eligen y la puesta va en violeta, y sus acciones a la derecha, que
//   abren un menú. La barra se queda con el título y ↻. Sin pestañas ni fila, la barra es la de siempre, una sola fila.
//
//   ┌ barra ────────────────────────────────────────────────────────────────────────────┐
//   │ PROYECTOS                                                                       ↻ │
//   ├ pestañas ─────────────────────────────────────────────────────────────────────────┤
//   │ [▦ encargos] [◇ ventas] [⌂ mejoras]                                               │
//   ├ fila ─────────────────────────────────────────────────────────────────────────────┤
//   │ ≡ ↔ gantt                                                             ⑂ ▥ ⏷      │
//   └───────────────────────────────────────────────────────────────────────────────────┘
// · el cuerpo: sin margen propio. Lo que trae va de borde a borde: un separador, la cabecera de una tabla o la línea
//   de una sección tocan la línea de la columna de la izquierda. El aire está dentro de cada fila (--pantalla-margen),
//   no alrededor.
//
// Da HTML, como el resto de la página: un clic en una vista o una acción lleva `data-accion` y `data-valor`, que
// atiende quien pone la barra (el dashboard, dashboard/vista.ts; un hilo, navegador/app.ts). Cómo se ve:
// media/css/pantalla.css, sobre los tokens --pantalla-… (tokens.css). El catálogo (/componentes) la muestra.

import { esc } from '../estilo';
import { pestanas as filaPestanas, type PropsPestanas } from './pestanas';

/** Una vista de la pantalla: otra forma de mirar lo mismo. El ícono va solo; el nombre es su ayuda (y su texto si no
 *  tiene ícono: la pestaña de un módulo que no declara uno). */
export interface VistaDePantalla {
    accion: string;
    valor?: string;
    icono?: string;
    nombre: string;
    /** la que se ve */
    si?: boolean;
    /** lo que dice el globo, además del nombre (su atajo, qué muestra) */
    ayuda?: string;
}

/** Una acción de la barra: un ícono en su celda cuadrada, con su
 *  ayuda. `texto`, solo cuando un ícono no alcanza: va como botón de palabra, aparte. */
export interface AccionDePantalla {
    accion: string;
    valor?: string;
    icono?: string;
    texto?: string;
    ayuda: string;
    /** su color, por lo que hace (web/iconos.ts, C): ir azul, cambiar amarillo, agente violeta, hecho verde… */
    tono?: string;
    /** encendida (un filtro puesto) */
    si?: boolean;
    /** clases de más, para quien la acomoda (web/juntar.ts: `solo-angosto`, que va solo en el teléfono; `primero`, lo
     *  último que se va al «⋯»; `familia`, la primera de una familia de íconos, que en el teléfono se aparta de la de
     *  antes media celda en vez de un cuarto: pantalla.css) */
    clase?: string;
}

export interface Barra {
    /** «‹»: volver a de donde se vino (la ficha de una tarea, a su lista), antes del nombre */
    volver?: AccionDePantalla;
    /** el nombre de la app; en un hilo, nada */
    nombre?: string;
    /** su ícono (web/iconos.ts), antes del nombre */
    icono?: string;
    /** su tinta (`amarillo`, `cian`): la del nombre; sin ella, la de los títulos */
    color?: string;
    /** el globo del título: lo que la pantalla resume, para quien lo busque («31 servicios · 3 ideas», la ruta de un
     *  archivo). Nunca a la vista: la barra lleva solo el título y los botones */
    ayuda?: string;
    /** el nombre tal cual se escribe (el de un archivo), tenue y sin las letras de una cabecera */
    literal?: boolean;
    vistas?: VistaDePantalla[];
    acciones?: AccionDePantalla[];
    /** las pestañas, debajo de la barra: una por clase de cosa que muestra la pantalla (los tipos de proyectos) */
    pestanas?: PropsPestanas;
    /** la fila de lo que se ve, debajo de las pestañas: las vistas a la izquierda y las acciones a la derecha. Con ella, la
     *  barra lleva solo el título y lo que esté en `vistas` y `acciones` (↻) */
    fila?: { vistas?: VistaDePantalla[]; acciones?: AccionDePantalla[] };
    /** telar opera esto por su cuenta (componentes/operando.ts, `enCursoDe`): la barra lleva solo su texto, a la
     *  izquierda, y su animación (el HTML de un `data-animacion` en fila, que anima quien la pone); lo demás no va */
    enCurso?: { texto: string; ayuda?: string; animacion?: string };
}

const atributo = (nombre: string, valor: string | undefined): string =>
    valor === undefined || valor === '' ? '' : ` ${nombre}="${esc(valor)}"`;

/** Un botón de la barra (una vista o una acción): el ícono en su celda cuadrada, o la palabra. `dato`: con qué atributo
 *  lo atiende quien lo pone (`data-accion`, el dashboard; `data-contestar`, la ventana de Contestar). */
function boton(clase: string, accion: string, valor: string | undefined, ayuda: string, dentro: string, extra: string[], dato = 'accion'): string {
    const clases = ['pantalla-boton', clase, ...extra].filter(Boolean).join(' ');
    return `<a class="${clases}" data-${dato}="${esc(accion)}"${atributo('data-valor', valor)}${atributo('title', ayuda)}>${dentro}</a>`;
}

export function vistaDePantalla(v: VistaDePantalla): string {
    const ayuda = v.ayuda ? `${v.nombre}: ${v.ayuda}` : v.nombre;
    const dentro = v.icono ? `<span class="i">${v.icono}</span>` : esc(v.nombre);
    return boton('pantalla-vista', v.accion, v.valor, ayuda, dentro, [v.icono ? 'cuadrada' : 'palabra', v.si ? 'si' : '']);
}

export function accionDePantalla(a: AccionDePantalla, dato = 'accion'): string {
    // la palabra en su span (.txt): una vista angosta puede esconderla y dejar el ícono (la carpeta de un hilo, en el celular)
    const dentro = (a.icono ? `<span class="i">${a.icono}</span>` : '') + (a.texto ? `<span class="txt">${a.icono ? ' ' : ''}${esc(a.texto)}</span>` : '');
    const forma = a.texto ? 'palabra' : 'cuadrada';
    return boton('pantalla-accion', a.accion, a.valor, a.ayuda, dentro, [forma, a.tono ? `tono-${a.tono}` : '', a.si ? 'si' : '', a.clase ?? ''], dato);
}

/** La barra de una pantalla, en HTML: a la izquierda el título, a la derecha los botones. Lee solo lo que `Barra`
 *  declara: lo que traiga además (un `resumen` de antes, pasado sin tipo) no se dibuja. */
export function barra(b: Barra): string {
    if (b.enCurso) {
        const c = b.enCurso;
        return '<nav class="pantalla-barra en-curso" aria-busy="true">'
            + `<span class="pantalla-curso" role="status"${atributo('title', c.ayuda)}>${esc(c.texto)}</span>`
            + (c.animacion ?? '<span class="pantalla-lleno"></span>')
            + '</nav>';
    }
    const vistas = b.vistas?.length ? `<span class="pantalla-vistas">${b.vistas.map(vistaDePantalla).join('')}</span>` : '';
    const acciones = b.acciones?.length ? `<span class="pantalla-acciones">${b.acciones.map(a => accionDePantalla(a)).join('')}</span>` : '';
    const titulo = b.nombre ? `<span class="pantalla-nombre${b.literal ? ' literal' : ''}"${atributo('title', b.ayuda)}>`
        + (b.icono ? `<span class="i">${b.icono}</span> ` : '') + `${esc(b.nombre)}</span>` : '';
    return `<nav class="pantalla-barra"${b.color ? ` style="--pantalla-c: var(--${esc(b.color)})"` : ''}>`
        + (b.volver ? accionDePantalla(b.volver) : '')
        + titulo
        + '<span class="pantalla-lleno"></span>'
        + vistas
        + acciones
        + '</nav>'
        + (b.pestanas ? filaPestanas({ ...b.pestanas, clases: ['pantalla-pestanas', ...b.pestanas.clases ?? []] }) : '')
        + (b.fila ? filaDeVistas(b.fila) : '');
}

/** La fila de lo que se ve, debajo de la barra (y de sus pestañas): las vistas a la izquierda, la puesta en violeta, y las
 *  acciones a la derecha, con el aire entre las dos. Las vistas se eligen; las acciones abren un menú. */
export function filaDeVistas(f: { vistas?: VistaDePantalla[]; acciones?: AccionDePantalla[] }): string {
    return '<nav class="pantalla-fila">'
        + (f.vistas?.length ? `<span class="pantalla-vistas">${f.vistas.map(vistaDePantalla).join('')}</span>` : '')
        + '<span class="pantalla-lleno"></span>'
        + (f.acciones?.length ? `<span class="pantalla-acciones">${f.acciones.map(a => accionDePantalla(a)).join('')}</span>` : '')
        + '</nav>';
}

/** Lo que una barra ya dibujada lleva fuera de su título y sus botones (el texto suelto, o un elemento que no es
 *  ninguno de los dos): lo que la regla de la barra prohíbe. Vacío si está bien. Lo usan la prueba de la página y
 *  medir (`--js`), sobre la barra de cada pantalla. */
export function fueraDeLaBarra(nav: Element): string[] {
    const fuera: string[] = [];
    // en curso, lo suyo y nada más: su texto y su animación (sin título ni botones)
    if (nav.classList.contains('en-curso')) {
        for (const n of nav.childNodes) {
            if (n.nodeType === 3) { if ((n.textContent ?? '').trim()) fuera.push((n.textContent ?? '').trim()); continue; }
            const el = n as Element;
            if (n.nodeType === 1 && !el.classList.contains('pantalla-curso') && !el.classList.contains('pantalla-curso-animacion')
                && !el.classList.contains('pantalla-lleno')) fuera.push(`${el.className || el.tagName.toLowerCase()}: ${(el.textContent ?? '').trim()}`);
        }
        if (nav.querySelectorAll('.pantalla-curso').length !== 1) fuera.push('en curso: un solo texto');
        if (nav.querySelector('.pantalla-boton, .pantalla-nombre')) fuera.push('en curso: sin título ni botones');
        return fuera;
    }
    const permitido = (el: Element): boolean => el.classList.contains('pantalla-nombre') || el.classList.contains('pantalla-lleno')
        || el.classList.contains('pantalla-boton')
        || ((el.classList.contains('pantalla-vistas') || el.classList.contains('pantalla-acciones'))
            && [...el.children].every(h => h.classList.contains('pantalla-boton'))
            && [...el.childNodes].every(n => n.nodeType !== 3 || !(n.textContent ?? '').trim()));
    for (const n of nav.childNodes) {
        if (n.nodeType === 3) { if ((n.textContent ?? '').trim()) fuera.push((n.textContent ?? '').trim()); continue; }
        if (n.nodeType !== 1) continue;
        const el = n as Element;
        if (!permitido(el)) fuera.push(`${el.className || el.tagName.toLowerCase()}: ${(el.textContent ?? '').trim()}`);
    }
    if (nav.querySelectorAll('.pantalla-nombre').length > 1) fuera.push('más de un título');
    return fuera;
}
