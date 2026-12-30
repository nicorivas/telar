// La lámina de lo hecho (componentes/pulso.ts): la línea con algo nuevo, la ya vista y la ventana con una cosa suelta y una
// pasada.

import type { JsonPasada } from '../../cli';
import { linea, lineaVista, ventanaPulso } from '../pulso';
import { ventana } from '../ventana';
import type { Lamina } from './comun';

const HOY = '2026-06-03';
const PASADA: JsonPasada = {
    id: `${HOY}T13:00`, termino: `${HOY}T13:12`,
    decisiones: [{ id: 'pregunta:casa/tela', titulo: '¿Con qué tela va?', motivos: [{ id: 'compromiso', texto: 'compromete dinero o su palabra' }],
        tarea: 'tarea:T84', tarea_titulo: 'La cotización', vence: HOY, urgencia: 'media', espera: true }],
    barrido: { revisadas: 6, cerradas: 1, vivas: 5 },
    cobertura: { hoy: HOY, duenos: [{ dueno: 'Norte', revisadas: 12, tareas: 30 }, { dueno: 'Sur', revisadas: 8, tareas: 8 }] },
    fuentes: [{ fuente: 'chat', llegaron: 0, archivados: 0, error: 'no se pudo leer' }],
    tareas: { nuevas: [{ id: 'tarea:T84', linea: 'Contestar la cotización', por: 'correo de Ana', fuente: 'correo' }],
        avanzadas: [{ id: 'tarea:T61', linea: 'La entrega pasa al viernes', por: 'minuta del taller', fuente: 'minutas' }] },
};
const SUELTA: JsonPasada = {
    id: `${HOY}T13:20:05.120`, modo: 'suelto', quien: 'hilo:Faro',
    hechos: [{ id: 'archivo:laptop:fotos', linea: 'Moví las fotos viejas al respaldo', por: 'el disco estaba lleno', deshacer: 'mover de vuelta respaldo/fotos', cosa: 'hechos[0]' }],
};
const DATOS = { pasadas: [SUELTA, PASADA], hoy: HOY };

export const LAMINA: Lamina = {
    funcion: 'linea(), ventanaPulso()', piezas: ['pulso-'], ajenas: ['pulso-texto', 'pulso-cuando', 'pulso-sueltos', 'pulso-grupo-filas', 'pulso-linea', 'pulso-tenue', 'pulso-cambio-texto'],
    apiladas: true, ancho: '66ch', escala: 1.2,
    dibujo: () => '<div class="lamina-entero">' + linea(DATOS) + lineaVista({ ultima: `${HOY}T12:00`, hoy: HOY }) + ventana({ ...ventanaPulso({ ...DATOS, visto: { id: `${HOY}T11:00` } }), pie: '' }) + '</div>',
    secciones: [
        {
            clave: 'linea', selector: '.pulso-linea:not(.visto)', nombre: 'lo nuevo', pregunta: '¿qué se hizo solo?',
            intencion: 'Cuántas cosas hicieron los agentes que no has visto. Lo que no cambió nada no cuenta.',
            partes: [
                { selector: '.pulso-linea .pulso-icono', n: 0, nombre: 'el ícono', prop: '(siempre)', intencion: 'en la tinta de los agentes; tenue si solo se ensayó' },
                { selector: '.pulso-linea .pulso-nombre', n: 0, en: .2, nombre: 'cuántas', prop: 'pasadas', intencion: 'lo que hay que decidir y las otras cosas sin ver, de todos los agentes' },
                { selector: '.pulso-linea .pulso-falla', en: .5, nombre: 'lo que falló', prop: 'fuentes[].error', intencion: 'en la tinta del cuidado' },
                { selector: '.pulso-quienes', en: .7, nombre: 'quiénes', prop: 'pasadas[].quien', intencion: 'de quiénes son, lo último primero' },
            ],
        },
        {
            clave: 'visto', selector: '.pulso-linea.visto', nombre: 'lo visto', pregunta: '¿y si ya lo vi?',
            intencion: 'Queda tenue, con la última hora. No se va.',
            partes: [{ selector: '.pulso-linea.visto .pulso-texto', en: .97, nombre: 'visto', prop: 'lineaVista()', intencion: 'un clic abre las anteriores, por día' }],
        },
        {
            clave: 'ventana', selector: '.ventana', nombre: 'la ventana', pregunta: '¿qué cambió, y por qué?',
            intencion: 'Lo que falta ver, lo último arriba. Al cerrarla queda visto.',
            partes: [
                { selector: '.pulso-pasada > .pulso-cab .pulso-quien', n: 0, en: .5, nombre: 'quién y cuándo', prop: 'pasada()', intencion: 'el hilo, el agente o la pasada; un clic abre el hilo' },
                { selector: '.pulso-acciones .boton', n: 0, en: .6, nombre: 'deshazlo', prop: 'hechos[].deshacer', intencion: 'se lo pide a quien lo hizo; sin cómo deshacerlo, no está' },
                { selector: '.pulso-grupo .tac-decision .item-titulo', en: .5, nombre: 'por decidir', prop: 'decisiones', intencion: 'la línea de siempre de una decisión, como está ahora; un clic la contesta' },
                { selector: '.pulso-grupo > .pulso-grupo-nombre', n: 1, en: .3, nombre: 'el grupo', prop: 'pasada()', intencion: 'decidir, tareas, hecho y fuentes, en ese orden; vacío, no está' },
                { selector: '.pulso-clase', n: 0, nombre: 'qué clase', prop: 'tareas', intencion: 'nueva, avanzada, cerrada o el barrido de vencidas; el nombre, al pasar encima' },
                { selector: '.pulso-cambio .pulso-dir', n: 1, nombre: 'la tarea', prop: 'tareas.nuevas[].id', intencion: 'su dirección; un clic la abre' },
                { selector: '.pulso-cambio .pulso-fila', n: 1, en: .55, nombre: 'un cambio', prop: 'tareas.nuevas[].linea', intencion: 'qué es, en una línea' },
                { selector: '.pulso-causa', n: 1, en: .35, nombre: 'la causa', prop: 'por, fuente', intencion: 'de dónde salió, debajo de lo que causó: el ícono dice la fuente' },
                { selector: '.pulso-cobertura', en: .6, nombre: 'la cobertura', prop: 'cobertura', intencion: 'cuántas de sus tareas llevaba revisadas cada agente; en verde, el que las revisó todas. Un clic abre «barrido»' },
                { selector: '.pulso-fuente', en: .6, nombre: 'las fuentes', prop: 'fuentes', intencion: 'cuánto llegó de cada una; la que falló, en la tinta del cuidado, con por qué al pasar encima' },
            ],
        },
    ],
};
