// La lámina de la señal (componentes/senales.ts): las que lleva un hilo, en su ranura; y, al lado, lo que puede decir la del
// estado: trabajando y las cuatro clases de espera.

import { CLASES_ESPERA, enLinea, atencion, espera, prioridad, remoto } from '../senales';
import type { Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'senales.ts', piezas: ['senal', 'lm-'], ancho: '46ch',
    dibujo: () => '<div class="lm-fila">'
        + `<span class="lm-ranura importa">${enLinea(prioridad(1))}</span><span class="lm-ranura esta">${enLinea(atencion('espera'))}</span>`
        + `<span class="lm-ranura vive">${enLinea(remoto())}</span><span class="lm-nombre">faro</span>`
        + `<span class="lm-grupo clases"><span data-v="trabajando">${enLinea(atencion('trabajando'))}</span>`
        + `${CLASES_ESPERA.map(c => `<span data-v="${c}">${enLinea(espera(c))}</span>`).join('')}</span></div>`,
    secciones: [
        {
            clave: 'importa', selector: '.importa', nombre: 'importa', pregunta: '¿cuánto?',
            intencion: 'La prioridad, chica: matiza al estado y no compite con él.',
            partes: [{ selector: '.importa .senal', nombre: 'la prioridad', prop: 'prioridad(1)', intencion: 'lleno es alta, medio es media, un aro es baja, un punto es sin prioridad' }],
        },
        {
            clave: 'esta', selector: '.esta', nombre: 'está', pregunta: '¿cómo?',
            intencion: 'El estado, grande. Es lo primero que se busca en una fila.',
            partes: [
                { selector: '.esta .senal', nombre: 'el estado', prop: 'atencion(\'espera\')', intencion: 'un aro: te espera. Falta lo tuyo' },
                { selector: '.lm-ranura.esta', en: 0, nombre: 'la ranura', prop: 'inicio[]', intencion: 'su lugar; si no hay nada que decir, queda vacía' },
            ],
        },
        {
            clave: 'clases', selector: '.clases', nombre: 'sus figuras', pregunta: '¿me toca algo?',
            intencion: 'La figura dice la clase. El detalle, su globo.',
            partes: [
                { selector: '[data-v="trabajando"]', nombre: 'trabajando', prop: 'atencion(\'trabajando\')', intencion: 'lleno: algo pasa ahora, y no te toca nada' },
                { selector: '[data-v="pide"]', nombre: 'contestar', prop: 'espera(\'pide\')', intencion: 'un aro: su agente está detenido, con una pregunta o un permiso' },
                { selector: '[data-v="decision"]', nombre: 'decidir', prop: 'espera(\'decision\')', intencion: 'un punto al medio: elegir una de varias' },
                { selector: '[data-v="respuesta"]', nombre: 'leer', prop: 'espera(\'respuesta\')', intencion: 'algo lleno adentro: terminó y dejó una respuesta sin ver' },
                { selector: '[data-v="escrito"]', nombre: 'mandar', prop: 'espera(\'escrito\')', intencion: 'a medias: hay algo escrito sin mandar' },
            ],
        },
        {
            clave: 'vive', selector: '.vive', nombre: 'vive', pregunta: '¿dónde?',
            intencion: 'Solo si no es aquí. Lo de esta máquina no lo dice.',
            partes: [
                { selector: '.vive .senal', nombre: 'el lugar', prop: 'remoto()', intencion: 'en otra máquina: un punto tenue, que no pide nada' },
                { selector: '.lm-nombre', en: .12, nombre: 'de quién habla', prop: '(la fila)', intencion: 'una señal va siempre junto a un nombre' },
                { nombre: 'el globo', prop: 'ayuda', intencion: 'la misma señal en palabras, con el detalle: «te espera: ¿De qué color va la puerta?»' },
            ],
        },
    ],
};
