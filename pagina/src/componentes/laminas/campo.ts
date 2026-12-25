// La lámina del campo. Todavía no es un componente: el dibujo es el de catalogo-campo.ts, la forma que rige.

import type { Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'la línea abajo', piezas: ['lm-'], apiladas: true, ancho: '42ch',
    dibujo: () => '<div class="lamina-entero cat-campo cat-campo-abajo foco"><div class="lm-escrito"><span class="lm-texto">revisar antes del viernes</span></div>'
        + '<div class="lm-crece"><span class="lm-sigue">y avisar cómo quedó</span><span class="lm-cursor"></span></div></div>',
    secciones: [
        {
            clave: 'escrito', selector: '.lm-escrito', nombre: 'lo escrito', pregunta: '¿qué dice?',
            intencion: 'La misma letra del resto. Lo que se escribe no es distinto de lo que se lee.',
            partes: [{ selector: '.lm-texto', en: .92, nombre: 'el texto', prop: 'valor', token: '--texto', intencion: 'empieza en el margen de las filas, no adentro de una caja' }],
        },
        {
            clave: 'crece', selector: '.lm-crece', nombre: 'lo que crece', pregunta: '¿hasta dónde puedo escribir?',
            intencion: 'Otra línea cuando hace falta. El campo baja con lo escrito y después corre por dentro.',
            partes: [
                { selector: '.lm-sigue', nombre: 'otra línea', prop: 'varias', intencion: 'se agrega sola, al escribir' },
                { selector: '.lm-cursor', nombre: 'el cursor', prop: '(el foco)', intencion: 'dónde caerá la próxima letra' },
                { selector: '.cat-campo', en: .9, nombre: 'la línea', prop: 'border-bottom', token: '--linea, --acento', intencion: 'aquí se escribe; con el foco, en el acento' },
            ],
        },
    ],
};
