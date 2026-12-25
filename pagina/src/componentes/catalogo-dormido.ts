// Los estados de una terminal en el catálogo (/componentes#dormido): el modal de un hilo dormido y el de una terminal que
// no hay (no existe, no se pudo abrir, su máquina no responde), sobre su animación, en cada caso y tema; y el de un documento
// que el visor no pudo mostrar (no está, es secreto, su máquina no contesta, no se pudo leer). Con datos de mentira: nada
// despierta a nadie ni se lee nada.

import { esc } from '../estilo';
import { ANIMACION_DORMIDO, modalDormido, type PropsDormido } from './dormido';
import { capaFallaDocumento, type PropsFallaDocumento } from './estado-documento';
import { ANIMACION_FALLA, modalFalla, type PropsFalla } from './estado-terminal';

/** una muestra del catálogo, con el tema y la densidad de su columna (catalogo.ts, `celda`) */
type Celda<C> = (c: C, html: string, clase?: string) => string;

/** Un nombre que no cabe, y uno de 80 caracteres sin espacios (para probar que nada se desborda). */
export const LARGO = 'Informe trimestral de la cooperativa: precios, «ventas por el canal digital» y márgenes del segundo semestre';
export const SIN_ESPACIOS = 'revision-del-presupuesto-anual-con-todas-las-areas-y-sus-proyecciones-trimestral';

const BASE: PropsDormido = { hilo: 'Faro', desde: '2026-12-02T10:39:00', porque: 'llevaba 30 min sin actividad' };

/** Las escenas: [nombre, nota, props]. */
export function escenas(): [string, string, PropsDormido][] {
    return [
        ['sin actividad', 'lo de siempre: el nodo lo durmió por estar quieto; el título dice el hilo y desde cuándo, y lo demás, tenue', BASE],
        ['lo pidieron', '`telar hilo dormir`: la persona (o un agente) lo durmió a mano', { ...BASE, hilo: 'Molino', porque: 'lo pidieron' }],
        ['despertando', 'el botón gira: telar retoma su agente en su misma ventana, que espera a que le escriban', { ...BASE, despertando: true }],
        ['no se pudo', 'lo que dijo telar, en el de peligro; el modal se queda y el botón vuelve a intentarlo',
            { ...BASE, error: '«Faro» no tiene ventana viva en esta máquina' }],
        ['se está yendo', 'una mudanza (telar.mudanza): no se despierta aquí mientras viaja, así que no hay botón',
            { hilo: 'Faro', desde: BASE.desde, cede: 'servidor' }],
        ['nombre largo', 'el nombre no cabe: se corta con «…» en una sola línea (entero, en el globo) y «duerme» se ve siempre',
            { ...BASE, hilo: LARGO }],
        ['largo y se va', 'lo mismo en una mudanza: se corta el nombre, no adónde va', { hilo: SIN_ESPACIOS, desde: BASE.desde, cede: 'servidor' }],
        ['de antes', 'un registro de un telar de antes, que no anotaba por qué: solo lo que se sabe', { hilo: 'Viejo', desde: '' }],
    ];
}

/** Las escenas de una falla: [nombre, nota, props]. */
export function escenasFalla(): [string, string, PropsFalla][] {
    return [
        ['no existe', 'se descartó (o se cerró del todo) mientras se miraba, o es un enlace viejo: la salida lleva al que sigue en la lista',
            { caso: 'no-existe', hilo: 'Faro', siguiente: 'Molino' }],
        ['en el archivo', 'no tiene terminal porque está archivado: «retomar» abre su agente con su conversación',
            { caso: 'no-existe', hilo: 'Faro', porque: 'está en el archivo: se cerró guardando su conversación', retomar: true, siguiente: 'Molino' }],
        ['no se pudo abrir', 'una falla que puede ser pasajera: lo que dijo telar, sin el nombre (va arriba), y «reintentar»',
            { caso: 'no-abre', hilo: 'Faro', porque: 'su ventana de tmux no responde', reintentar: true, siguiente: 'Molino' }],
        ['sin otro en la lista', 'no hay a qué hilo pasar: la salida cierra esta vista y vuelve al dashboard',
            { caso: 'no-abre', hilo: 'Faro', porque: 'en servidor: no pude abrir la terminal en servidor: TimeoutError', reintentar: true }],
        ['su máquina no responde', 'fuera de línea (telar.alcance): despertarlo queda en cola, escribirle espera en el bus',
            { caso: 'fuera', hilo: 'Faro', porque: 'servidor fuera de línea desde 14:05', reintentar: true, escribirle: true, siguiente: 'Molino' }],
        ['ya en cola', 'lo mismo, con el despertar ya pedido: el botón, apagado',
            { caso: 'fuera', hilo: 'Faro', porque: 'servidor fuera de línea desde 14:05 · despertarlo, en cola', enCola: true, reintentar: true,
                escribirle: true, siguiente: 'Molino' }],
        ['nombre largo', 'el nombre no cabe: se corta con «…» (entero, en el globo); lo de antes y lo de después se ven siempre',
            { caso: 'no-abre', hilo: LARGO, porque: 'su ventana de tmux no responde', reintentar: true, siguiente: 'Molino' }],
        ['largo y fuera', 'lo mismo con su máquina: en una ventana angosta, lo de antes y lo de después pasan a su línea',
            { caso: 'fuera', hilo: SIN_ESPACIOS, porque: 'servidor fuera de línea desde 14:05', reintentar: true, escribirle: true }],
    ];
}

/** Las escenas de un documento que no se pudo mostrar: [nombre, nota, props]. */
export function escenasDocumento(): [string, string, PropsFallaDocumento][] {
    return [
        ['no está', 'ni en la máquina donde se pidió ni en las otras donde lo buscó: ⏎ abre la carpeta más cercana que sí está',
            { caso: 'no-existe', ruta: 'servidor:~/telar-entrada/informe-v2.html', porque: 'no existe en servidor ni en laptop',
                maquina: 'servidor', carpeta: 'servidor:~/telar-entrada', t: 1.5 }],
        ['es secreto', 'una llave (o lo que `[bus] no_leer` no deja leer a otra máquina): el candado, tenue; solo copiar la ruta',
            { caso: 'secreto', ruta: '~/.ssh/id_ed25519', porque: '~/.ssh guarda llaves y credenciales: no se lee desde la página', t: 1.5 }],
        ['no contesta', 'su máquina no responde: el título dice cuál, la ruta va abajo, y ⏎ lo vuelve a pedir',
            { caso: 'no-contesta', ruta: 'servidor:docs/plan.md', maquina: 'servidor',
                porque: 'servidor fuera de línea desde 14:05: «archivo-leer» tiene que esperar a que vuelva', volver: 'README', t: 1.5 }],
        ['no se pudo leer', 'otra cosa (un permiso): lo que dijo la API, y la carpeta donde está',
            { caso: 'no-se-lee', ruta: '/var/log/sistema.log', porque: 'no tengo permiso para leerlo', carpeta: '/var/log', t: 1.5 }],
        ['un binario', 'está, pero no es texto: ⏎ lo baja entero, y si el navegador lo muestra solo, se abre en una pestaña',
            { caso: 'binario', ruta: 'servidor:~/telar-entrada/plano-planta.pdf', porque: 'es un archivo binario: no se muestra aquí',
                maquina: 'servidor', bajar: true, pestana: true, carpeta: 'servidor:~/telar-entrada', t: 1.5 }],
        ['nombre largo', 'el nombre no cabe: se corta con «…» (entero, en el globo); la ruta, abajo, se parte donde sea',
            { caso: 'no-existe', ruta: `~/telar-entrada/${SIN_ESPACIOS}.md`, porque: 'no existe', carpeta: '~/telar-entrada', t: 1.5 }],
    ];
}

export function seccionEstados<C>(columnas: C[], celda: Celda<C>, titulos: string, grilla: string): string {
    const h = ['<section>',
        '<p class="dim">El hilo duerme. La animación de fondo lleva la semilla de su nombre: cada hilo tiene la suya. Despertar no manda ningún mensaje; el agente espera a que le escriban.</p>',
        `<div class="cat-grilla" style="${grilla}">${titulos}`];
    for (const [nombre, nota, p] of escenas()) {
        h.push(`<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`);
        for (const c of columnas) h.push(celda(c, `<div class="cat-dormido">${modalDormido(p)}</div>`));
    }
    h.push('</div></section>', '<section>',
        '<p class="dim">No hay terminal: el hilo no existe, no se pudo abrir, o su máquina no responde. ⏎ hace lo que suele arreglarlo; ⎋ sale.</p>',
        `<div class="cat-grilla" style="${grilla}">${titulos}`);
    for (const [nombre, nota, p] of escenasFalla()) {
        h.push(`<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`);
        for (const c of columnas) h.push(celda(c, `<div class="cat-dormido">${modalFalla(p)}</div>`));
    }
    h.push('</div></section>', '<section>',
        '<p class="dim">El visor no pudo mostrar un archivo: no está, es secreto, su máquina no contesta, o no se pudo leer. Cada caso, con su ícono y su tinta.</p>',
        `<div class="cat-grilla" style="${grilla}">${titulos}`);
    for (const [nombre, nota, p] of escenasDocumento()) {
        h.push(`<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`);
        for (const c of columnas) h.push(celda(c, `<div class="cat-dormido">${capaFallaDocumento(p)}</div>`));
    }
    h.push('</div></section>');
    return h.join('');
}
