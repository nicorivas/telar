// La lámina de contestar: una decisión, con sus secciones en el lugar en que van (qué se decide, lo que se entrega si lo hay, las
// opciones y lo que no es elegir) y, a la derecha, la tarea que detiene.

import { enPlano, plano, type Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'ventanaContestar()', piezas: ['plano-caja'], apiladas: true, ancho: '74ch', escala: 1.15,
    dibujo: () => plano('"titulo titulo titulo" "datos datos tarea" "trata trata tarea" "suya mira tarea" "entrega entrega tarea" "opciones opciones tarea" "otra otra tarea" "retiro retiro tarea" "feedback feedback tarea" "conversar conversar hacer"', [
        { clave: 'titulo', dice: 'lo que se pregunta' },
        { clave: 'datos', dice: 'quién · dónde · desde cuándo · hasta cuándo · urgencia' },
        { clave: 'trata', dice: 'qué pasa', filas: 2 },
        { clave: 'suya', dice: 'por qué es tuya' }, { clave: 'mira', dice: 'qué mirar' },
        { clave: 'tarea', dice: 'la tarea que espera', filas: 6 },
        { clave: 'entrega', dice: 'lo que se entrega: para · asunto · cuerpo', filas: 2 },
        { clave: 'opciones', dice: '○ las opciones', filas: 3 },
        { clave: 'otra', dice: '○ otra cosa…' },
        { clave: 'retiro', dice: 'sin elegir  ○ ○ ○' }, { clave: 'feedback', dice: 'cómo te la planteó  ○ ○ ○' },
        { clave: 'conversar', dice: 'conversarlo' }, { clave: 'hacer', dice: '⏎ contestar' }], '1fr 1fr 1.1fr'),
    secciones: [
        {
            clave: 'que', selector: ['titulo', 'datos', 'trata', 'suya', 'mira'].map(enPlano).join(', '), todas: true, nombre: 'qué se decide', pregunta: '¿qué me preguntan?',
            intencion: 'La pregunta, sus datos y lo que hay que saber.',
            partes: [
                { selector: enPlano('titulo'), en: .97, nombre: 'la pregunta', prop: 'titulo', intencion: 'se entiende sola, y sigue a la vista al bajar' },
                { selector: enPlano('datos'), en: .93, nombre: 'los datos', prop: 'datos', intencion: 'cada uno con su ícono; lo que vence hoy, en amarillo' },
                { selector: enPlano('trata'), en: .89, nombre: 'qué pasa', prop: 'resumen', intencion: 'el contexto, en lo que tarda una lectura' },
                { selector: enPlano('suya'), en: .8, nombre: 'por qué es tuya', prop: 'suya', intencion: 'un ícono y dos palabras; la frase, en su globo' },
                { selector: enPlano('mira'), en: .7, nombre: 'qué mirar', prop: 'material', intencion: 'el material, a un clic' },
                { selector: enPlano('tarea'), en: .5, nombre: 'la tarea que espera', prop: 'ficha', intencion: 'al lado, para recordar: de qué se trata, cómo se llegó aquí, qué está en juego; en el teléfono, una línea que se despliega' },
            ],
        },
        {
            clave: 'entrega', selector: enPlano('entrega'), nombre: 'lo que se entrega', pregunta: '¿qué va a salir, exactamente?',
            intencion: 'El correo o el texto mismo, para corregirlo ahí: lo que se ve es lo que se aprueba. Solo si el material trae algo así.',
            partes: [
                { selector: enPlano('entrega'), en: .5, nombre: 'cada entregable', prop: 'entregas', intencion: 'sus campos siempre abiertos; lo corregido se guarda con un botón, o con lo que se elija' },
            ],
        },
        {
            clave: 'opciones', selector: ['opciones', 'otra'].map(enPlano).join(', '), todas: true, nombre: 'las opciones', pregunta: '¿qué puedo decir?',
            intencion: 'Sobre el fondo de una lista: aquí se elige. Un clic elige y otro contesta.',
            partes: [
                { selector: enPlano('opciones'), en: .77, nombre: 'cada opción', prop: 'bloques', intencion: 'su nombre y qué cambia; la recomendada, con su porqué; lo que no se deshace, marcado' },
                { selector: enPlano('otra'), en: .73, nombre: 'otra cosa', prop: 'otra', intencion: 'un campo siempre abierto: escribir en él lo elige' },
            ],
        },
        {
            clave: 'resto', selector: ['retiro', 'feedback'].map(enPlano).join(', '), todas: true, nombre: 'lo que no es elegir', pregunta: '¿y si no había que preguntarme?',
            intencion: 'Bajo y tenue: está a mano y no compite con las opciones.',
            partes: [
                { selector: enPlano('retiro'), en: .69, nombre: 'sin elegir', prop: 'retiro', intencion: 'la retira, con su motivo' },
                { selector: enPlano('feedback'), en: .45, nombre: 'cómo te la planteó', prop: 'feedback', intencion: 'sale con la respuesta, o solo; no la contesta' },
            ],
        },
        {
            clave: 'pie', selector: `${enPlano('conversar')}, ${enPlano('hacer')}`, todas: true, nombre: 'el pie', pregunta: '¿y si no estoy seguro?',
            intencion: 'A la izquierda, la salida que no contesta. A la derecha, lo elegido, con su verbo.',
            partes: [
                { selector: enPlano('conversar'), en: .6, nombre: 'conversarlo', prop: 'conversar', intencion: 'abre la instrucción con todo esto de contexto' },
                { selector: enPlano('hacer'), en: .32, nombre: 'contestar', prop: 'verbo()', intencion: 'dice lo que va a hacer; apagado hasta que haya algo elegido' },
            ],
        },
    ],
};
