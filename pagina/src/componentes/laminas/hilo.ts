// La lámina de un hilo: las tres maneras de mirarlo en la barra, el cuerpo y la hoja al lado.

import { enPlano, plano, type Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'VISTAS', piezas: ['plano-caja'], apiladas: true, ancho: '74ch', escala: 1.15,
    dibujo: () => plano('"barra hojas" "cuerpo hoja" "caja hoja"', [
        { clave: 'barra', dice: 'faro · terminal · lectura · conversación' },
        { clave: 'hojas', dice: 'ficha · notas · contexto' },
        { clave: 'cuerpo', dice: 'lo que se mira', filas: 7 },
        { clave: 'hoja', dice: 'la hoja', filas: 6 },
        { clave: 'caja', dice: 'escribirle' },
    ], '5fr 3fr'),
    secciones: [
        {
            clave: 'arriba', selector: ['barra', 'hojas'].map(enPlano).join(', '), todas: true, nombre: 'arriba', pregunta: '¿en qué va este trabajo?',
            intencion: 'El nombre del hilo y sus tres maneras. Cambia la mirada, no el hilo.',
            partes: [
                { selector: enPlano('barra'), en: .92, nombre: 'la barra', prop: 'VISTAS', intencion: 'las tres como íconos; ⌥ y su letra, también desde la terminal' },
                { selector: enPlano('hojas'), en: .55, nombre: 'las pestañas', prop: 'web/lado.ts', intencion: 'de la hoja: quién es, qué conviene recordar, qué carga' },
            ],
        },
        {
            clave: 'medio', selector: ['cuerpo', 'hoja', 'caja'].map(enPlano).join(', '), todas: true, nombre: 'al medio', pregunta: '¿qué dice, y con quién hablo?',
            intencion: 'Una de las tres, entera. Al lado, lo que la acompaña sin taparla.',
            partes: [
                { selector: enPlano('cuerpo'), en: .7, nombre: 'lo que se mira', prop: 'montar()', intencion: 'la terminal, la última respuesta o la conversación; sin nada que mostrar, un estado sin contenido' },
                { selector: enPlano('caja'), en: .45, nombre: 'la caja', prop: 'conversacion.ts', intencion: 'solo en la conversación: escribirle, o contestar lo que pregunta' },
                { selector: enPlano('hoja'), en: .25, nombre: 'la hoja', prop: '#lado', intencion: 'una a la vez; se pliega' },
            ],
        },
    ],
};
