// La lámina de una fuente: la lista a la izquierda y lo que se lee a la derecha.

import { enPlano, plano, type Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'bloques.ts, leer.ts', piezas: ['plano-caja'], apiladas: true, ancho: '78ch', escala: 1.1,
    dibujo: () => plano('"barra barra barra" "buscar texto vinculos" "lista texto vinculos" "lista nacio vinculos" "pie pie pie"', [
        { clave: 'barra', dice: 'lecturas' },
        { clave: 'buscar', dice: 'buscar' },
        { clave: 'lista', dice: 'lo que llegó', filas: 7 },
        { clave: 'texto', dice: 'lo que se lee', filas: 6 },
        { clave: 'vinculos', dice: 'vínculos', filas: 4 },
        { clave: 'nacio', dice: 'lo que nació de ella', filas: 1 },
        { clave: 'pie', dice: 'relevante · vincular · guardar · un comentario' },
    ], '4fr 5fr 3fr'),
    secciones: [
        {
            clave: 'arriba', selector: enPlano('barra'), nombre: 'arriba', pregunta: '¿qué llegó?',
            intencion: 'De dónde viene, y cómo pasar a la siguiente.',
            partes: [
                { selector: enPlano('barra'), en: .94, nombre: 'la barra', prop: 'pantalla', intencion: 'en el teléfono también lleva volver y lo que se le hace' },
            ],
        },
        {
            clave: 'medio', selector: ['buscar', 'lista', 'texto', 'vinculos', 'nacio'].map(enPlano).join(', '), todas: true, nombre: 'al medio', pregunta: '¿cuál abro, y qué dice?',
            intencion: 'La lista sigue a la vista mientras se lee; en el teléfono, una u otra. Una lectura se dibuja para leerla con calma; un correo, para despacharlo.',
            partes: [
                { selector: enPlano('buscar'), en: .8, nombre: 'el buscador', prop: 'buscador', intencion: 'dentro de esta fuente' },
                { selector: enPlano('lista'), en: .55, nombre: 'lo que llegó', prop: 'tarjeta, item', intencion: 'lo más importante primero; lo ya leído, tenue' },
                { selector: enPlano('texto'), en: .85, nombre: 'el texto', prop: 'leer.ts', intencion: 'el título, de dónde viene y por qué está aquí; después, por partes' },
                { selector: enPlano('nacio'), en: .55, nombre: 'lo que nació', prop: 'fila-tarea', intencion: 'las tareas que salieron de un correo, al pie de él' },
                { selector: enPlano('vinculos'), en: .35, nombre: 'sus vínculos', prop: 'relaciones.ts', intencion: 'con qué notas se relaciona; un clic arma otro' },
            ],
        },
        {
            clave: 'abajo', selector: enPlano('pie'), nombre: 'abajo', pregunta: '¿qué hago con ella?',
            intencion: 'Lo que se decide de una lectura, siempre en el mismo lugar.',
            partes: [
                { selector: enPlano('pie'), en: .12, nombre: 'el pie', prop: 'pie-elegido.ts', intencion: 'si sirve, con qué se une, si se guarda; debajo, el comentario' },
            ],
        },
    ],
};
