// La lámina de vincular (componentes/vincular.ts): un vínculo armado, a punto de hacerse.

import { ventanaVincular } from '../vincular';
import type { Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'ventanaVincular()', piezas: ['vinc-'], ajenas: ['vinc-bloque', 'vinc-campos', 'vinc-porque', 'vinc-la-frase', 'vinc-nota'], apiladas: true, ancho: '70ch', escala: 1.2,
    dibujo: () => '<div class="lamina-entero">' + ventanaVincular({ tipo: 'amplía', porque: 'mide lo que la nota supone', ancla: 'el riego corto gasta más',
        tipos: [{ tipo: 'amplía', que: 'agrega lo que le falta', color: 'cian' }],
        nota: { ruta: 'notas/riego.md', titulo: 'Regar menos, más seguido', comienzo: '<p>La tierra guarda el agua unas horas…</p>', conexiones: 4 } }) + '</div>',
    secciones: [
        {
            clave: 'frase', selector: '.vinc-la-frase', nombre: 'la frase', pregunta: '¿qué tiene que ver?',
            intencion: 'Se lee de corrido: esta lectura amplía aquella nota, porque tal cosa. Cada parte es un campo.',
            partes: [
                { selector: '.campo-etiqueta', n: 0, en: .15, nombre: 'las palabras', prop: '(siempre)', intencion: 'los rótulos son la frase: «esta lectura», «a la nota», «porque»' },
                { selector: '.vinc-campo-tipo .vinc-tipo', en: .2, nombre: 'la relación', prop: 'tipo', token: '--c', intencion: 'un círculo y un verbo, en su tinta' },
                { selector: '.vinc-que', en: .9, nombre: 'lo que significa', prop: 'tipos[].que', intencion: 'el verbo, explicado en pocas palabras' },
                { selector: '.vinc-campo-nota .campo-fin', nombre: 'elegir', prop: 'campoFila()', intencion: 'abre la lista: las propuestas, las que nombra el texto y las demás' },
                { selector: '.vinc-campo-porque .vinc-porque-campo', en: .5, nombre: 'el porqué', prop: 'porque', intencion: 'se escribe aquí; sin él no hay vínculo' },
                { selector: '.vinc-ancla', en: .4, nombre: 'en qué se apoya', prop: 'ancla', intencion: 'la frase del texto que lo sugiere, si la propuso un agente' },
            ],
        },
        {
            clave: 'nota', selector: '.vinc-rotulo, .vinc-rotulo + .vinc-bloque', todas: true, nombre: 'la nota', pregunta: '¿a qué la ato?',
            intencion: 'Un vistazo, para no atarla a la nota equivocada.',
            partes: [
                { selector: '.vinc-nota-titulo', en: .28, nombre: 'su nombre', prop: 'nota.titulo', intencion: 'el mismo de la frase' },
                { selector: '.vinc-ruta', en: .6, nombre: 'dónde está', prop: 'nota.ruta', intencion: 'un clic la abre entera' },
                { selector: '.vinc-comienzo', en: .6, nombre: 'cómo empieza', prop: 'nota.comienzo', intencion: 'tenue y cortado' },
                { selector: '.vinc-cuantas', en: .33, nombre: 'cuánto la une', prop: 'nota.conexiones', intencion: 'las que ya tiene' },
            ],
        },
        {
            clave: 'pie', selector: '.botonera', nombre: 'el pie', pregunta: '¿ya está completa?',
            intencion: 'Si falta una parte, dice cuál, a la izquierda.',
            partes: [{ selector: '.botonera > .boton', n: 0, nombre: 'vincular', prop: 'falta()', intencion: 'en la tinta de la relación; apagado mientras falte algo' }],
        },
    ],
};
