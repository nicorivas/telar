// La lámina de la letra: una cabecera y una fila, sobre la cuadrícula de sus celdas.

import type { Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'base.css', piezas: ['lm-'], apiladas: true, ancho: '34ch',
    dibujo: () => '<div class="lamina-entero lm-cuadricula"><div class="lm-cabecera">tareas</div>'
        + '<div class="lm-linea"><span class="lm-letra">R</span><span class="lm-nombre">evisar la propuesta del far</span><span class="lm-corte">…</span> <span class="lm-dato">12m</span></div></div>',
    secciones: [
        {
            clave: 'cabecera', selector: '.lm-cabecera', nombre: 'cabecera', pregunta: '¿qué parte empieza?',
            intencion: 'Lo único en negrita. Es una palabra corta y abre lo que viene debajo.',
            partes: [{ selector: '.lm-cabecera', en: .3, nombre: 'el nombre de una parte', prop: '--item-cabecera-peso, --item-cabecera-letras', intencion: 'se escribe «tareas»; las mayúsculas las pone el tema' }],
        },
        {
            clave: 'linea', selector: '.lm-linea', nombre: 'línea', pregunta: '¿qué dice?',
            intencion: 'Todo lo demás: la misma letra, el mismo tamaño, el mismo peso. Lo que importa más va antes, no más grande.',
            partes: [
                { selector: '.lm-letra', nombre: 'la celda', prop: '1ch × 1lh', intencion: 'el lugar de una letra; todas miden lo mismo, y con ella se mide la página' },
                { selector: '.lm-nombre', nombre: 'el texto', prop: '--letra, --tam, --peso', intencion: 'en minúscula, salvo los nombres propios y la primera de una frase' },
                { selector: '.lm-corte', nombre: 'el corte', prop: 'text-overflow', intencion: 'lo que no cabe; el globo lo dice entero' },
                { selector: '.lm-dato', nombre: 'el dato', prop: '--texto-tenue', intencion: 'acompaña: se aparta con la luz, no con otro cuerpo' },
            ],
        },
    ],
};
