// La lámina de un documento: la ventana alta, con el texto y lo que lo acompaña.

import { enPlano, plano, type Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'carpeta.ts', piezas: ['plano-caja'], apiladas: true, ancho: '74ch', escala: 1.15,
    dibujo: () => plano('"barra barra" "texto hojas" "texto hoja"', [
        { clave: 'barra', dice: '‹ docs/plan.md · leer · editar · abrir afuera · ✕' },
        { clave: 'texto', dice: 'el texto', filas: 9 },
        { clave: 'hojas', dice: 'sus pestañas' },
        { clave: 'hoja', dice: 'los comentarios', filas: 7 },
    ], '5fr 3fr'),
    secciones: [
        {
            clave: 'arriba', selector: enPlano('barra'), nombre: 'arriba', pregunta: '¿qué archivo es?',
            intencion: 'La barra de una pantalla, adentro de una ventana: se abre encima y se cierra.',
            partes: [
                { selector: enPlano('barra'), en: .92, nombre: 'la barra', prop: 'barraPantalla()', intencion: 'la ruta, volver al anterior, leer, editar y cerrar' },
            ],
        },
        {
            clave: 'medio', selector: ['texto', 'hojas', 'hoja'].map(enPlano).join(', '), todas: true, nombre: 'al medio', pregunta: '¿qué dice, y qué se dijo de él?',
            intencion: 'El texto y, al lado, una hoja que lo acompaña. La hoja se abre sola si hay comentarios sin resolver; si no, queda como se dejó.',
            partes: [
                { selector: enPlano('texto'), en: .8, nombre: 'el texto', prop: 'markdown', intencion: 'seleccionar un tramo ofrece comentarlo; lo comentado lleva su número' },
                { nombre: 'editando', prop: 'editar.ts', intencion: 'el mismo lugar, con su texto fuente; salir sin guardar pregunta' },
                { nombre: 'lo que no se pudo', prop: 'estado-documento.ts', intencion: 'en su lugar, qué pasó y qué hacer' },
                { selector: enPlano('hojas'), en: .6, nombre: 'las pestañas', prop: 'documento-lado.ts', intencion: 'comentarios, conexiones y datos, con su cuenta' },
                { selector: enPlano('hoja'), en: .3, nombre: 'la hoja', prop: 'comentarios.ts', intencion: 'en el orden del texto, con el mismo número' },
            ],
        },
    ],
};
