// La lámina del horario (componentes/horario-editor.ts): la semana entera y, al lado, el editor de un mundo.

import { htmlEditor, htmlSemana, type MundoDibujo } from '../horario-editor';
import type { Lamina } from './comun';

const MUNDOS: MundoDibujo[] = [{ clave: 'taller', nombre: 'taller', color: 'cian' }, { clave: 'estudio', nombre: 'estudio', color: 'amarillo' }, { clave: 'casa', nombre: 'casa', color: 'magenta' }];
const TALLER = [{ dias: [1, 2, 3, 4, 5], desde: 9 * 60, hasta: 18 * 60 }];
const ESTUDIO = [{ dias: [2, 4], desde: 17 * 60, hasta: 21 * 60 }, { dias: [6], desde: 9 * 60, hasta: 13 * 60 }];

export const LAMINA: Lamina = {
    funcion: 'htmlSemana(), htmlEditor()', piezas: ['hs-'], ajenas: ['hs-pedazo', 'hs-muestra', 'hs-tramo', 'hs-dias', 'hs-se-pisan'], ancho: '104ch', escala: 1,
    dibujo: () => '<div class="v-dia lm-par"><div>'
        + htmlSemana([{ clave: 'taller', tramos: TALLER }, { clave: 'estudio', tramos: ESTUDIO }], MUNDOS, 'casa', new Date(2026, 5, 3, 11, 30)) + '</div><div>'
        + htmlEditor(MUNDOS[0], TALLER, { cambiado: true, textos: ['lun-vie 9:00-18:00'], error: '' }) + '</div></div>',
    secciones: [
        {
            clave: 'semana', selector: '.hs-semana, .hs-leyenda', todas: true, nombre: 'la semana', pregunta: '¿cómo quedaría?',
            intencion: 'El borrador, dibujado. Un renglón por día y en cada uno las veinticuatro horas. Lo que no calza se ve antes de guardarlo.',
            partes: [
                { selector: '.hs-leyenda', en: .03, nombre: 'la leyenda', prop: 'mundos', intencion: 'qué es cada color, con los que hay' },
                { selector: '.hs-dia:nth-child(7) .hs-nombre', en: .3, nombre: 'el día', prop: 'hs-dia', intencion: 'de lunes a domingo; el de hoy, en la tinta del texto (`hoy`)' },
                { selector: '.hs-dia:nth-child(5) .hs-mundo', en: .7, nombre: 'un tramo', prop: 'tramos', token: '--mundo-c', intencion: 'las horas de un mundo, en su color' },
                { selector: '.hs-ahora', nombre: 'ahora', prop: 'ahora', intencion: 'la hora de este momento, solo en el día de hoy' },
                { selector: '.hs-dia:nth-child(4) .hs-choque', nombre: 'un choque', prop: 'choques()', intencion: 'dos mundos a la misma hora: ahí no rige ninguno, y así no se guarda' },
                { selector: '.hs-dia:nth-child(7) .hs-hueco', en: .94, nombre: 'un hueco', prop: 'fuera', intencion: 'sin mundo propio: rige el de fuera, en su color apagado' },
                { selector: '.hs-escala .hs-franja .hs-hora', n: 1, nombre: 'la escala', prop: '(siempre)', intencion: 'las horas, cada seis' },
            ],
        },
        {
            clave: 'editor', selector: '.hs-editor', nombre: 'el editor', pregunta: '¿cuándo rige este mundo?',
            intencion: 'Uno por mundo. Cada cambio se ve al tiro en la semana, y nada se escribe hasta guardar.',
            partes: [
                { selector: '.hs-dia-op.si', n: 1, nombre: 'los días', prop: 'horario-dia', intencion: 'un clic prende o apaga uno' },
                { selector: '.hs-horas', en: .2, nombre: 'las horas', prop: 'desde, hasta', intencion: 'de a quince minutos; si termina antes de empezar, pasa la medianoche' },
                { selector: '.hs-quitar', nombre: 'quitar', prop: 'horario-quitar', intencion: 'el tramo entero' },
                { selector: '.hs-pie', en: .04, nombre: 'el pie', prop: 'EstadoEditor', intencion: 'lo que se va a escribir, o por qué no se puede; guardar y deshacer' },
            ],
        },
    ],
};
