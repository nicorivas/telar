// La lámina de la pantalla (componentes/pantalla.ts): su barra, sus dos filas de debajo (las pestañas y la fila de lo que
// se ve), el cuerpo y la barra mientras telar opera.

import { I } from '../../web/iconos';
import { enCursoDe } from '../operando';
import { barra } from '../pantalla';
import { enPlano, plano, type Lamina } from './comun';

const BARRA = '.pantalla-barra:not(.en-curso)';

export const LAMINA: Lamina = {
    funcion: 'barra()', piezas: ['pantalla-'], ajenas: ['pantalla-boton', 'pestana'], apiladas: true, ancho: '62ch', escala: 1.3,
    dibujo: () => '<div class="lamina-entero">' + barra({ volver: { accion: 'x', icono: I.atras, ayuda: 'volver a la lista' }, nombre: 'proyectos', icono: I.carpeta, color: 'cian',
        vistas: [{ accion: 'x', icono: I.lista, nombre: 'lista', si: true }, { accion: 'x', icono: I.fecha, nombre: 'en el tiempo' }],
        acciones: [{ accion: 'x', icono: I.releer, ayuda: 'leer de nuevo' }, { accion: 'x', icono: I.config, ayuda: 'configurar' }] })
        + barra({ nombre: 'proyectos', color: 'verde', acciones: [{ accion: 'x', icono: I.releer, ayuda: 'leer de nuevo' }],
            pestanas: { nombre: 'tipos', accion: 'x', activa: 'obras', pestanas: [{ valor: 'obras', nombre: 'obras', icono: I.tabla }, { valor: 'ventas', nombre: 'ventas', icono: I.etiqueta }] },
            fila: { vistas: [{ accion: 'x', icono: I.lista, nombre: 'lista', si: true }, { accion: 'x', icono: I.ancho, nombre: 'tabla' }],
                acciones: [{ accion: 'x', icono: I.agrupar, ayuda: 'agrupar' }, { accion: 'x', icono: I.filtro, ayuda: 'filtros' }] } })
        + plano('"cuerpo"', [{ clave: 'cuerpo', dice: 'lo de quien la ocupa', filas: 3 }])
        + barra({ enCurso: enCursoDe({ operacion: 'relevo', paso: 'limpiar' }, { t: 1.2 }) }) + '</div>',
    secciones: [
        {
            clave: 'barra', selector: BARRA, nombre: 'la barra', pregunta: '¿dónde estoy, y qué puedo hacer?',
            intencion: 'Una fila con su línea abajo. El título y los botones, y nada más: no cuenta, no resume, no dice la hora.',
            partes: [
                { selector: `${BARRA} > .pantalla-accion`, nombre: 'volver', prop: 'volver', intencion: 'solo si se vino de otra pantalla' },
                { selector: '.pantalla-nombre', en: .6, nombre: 'el nombre', prop: 'nombre, icono, color', token: '--pantalla-c', intencion: 'en su tinta; en un hilo no va, lo dice la cabecera' },
                { selector: '.pantalla-lleno', en: .5, nombre: 'el aire', prop: '(siempre)', intencion: 'lo que sobra, entre el título y los botones' },
                { selector: '.pantalla-vistas > .pantalla-vista', n: 0, nombre: 'las vistas', prop: 'vistas', intencion: 'otras formas de mirar lo mismo; la puesta, en violeta' },
                { selector: '.pantalla-acciones > .pantalla-accion', n: 0, nombre: 'las acciones', prop: 'acciones', intencion: 'un ícono cada una, en su celda cuadrada' },
            ],
        },
        {
            clave: 'filas', selector: '.pantalla-fila', nombre: 'las filas de debajo', pregunta: '¿qué clase de cosa miro, y cómo?',
            intencion: 'Solo donde la pantalla muestra varias clases de cosas. La barra se queda con el título y ↻.',
            partes: [
                { selector: '.pantalla-pestanas', en: .5, nombre: 'las pestañas', prop: 'pestanas', intencion: 'una por clase; con una sola, no van' },
                { selector: '.pantalla-fila > .pantalla-vistas', en: .5, nombre: 'las vistas', prop: 'fila.vistas', intencion: 'a la izquierda: se elige una, y la puesta va en violeta' },
                { selector: '.pantalla-fila > .pantalla-acciones', en: .5, nombre: 'las acciones', prop: 'fila.acciones', intencion: 'a la derecha, lejos de las vistas: cada una abre un menú' },
            ],
        },
        {
            clave: 'cuerpo', selector: enPlano('cuerpo'), nombre: 'el cuerpo', pregunta: '¿y lo demás?',
            intencion: 'De quien la ocupa: una lista, un documento, una terminal.',
            partes: [{ selector: enPlano('cuerpo'), en: 0, nombre: 'sin margen', prop: '--pantalla-margen', intencion: 'sus líneas tocan la columna de al lado; el aire va dentro de cada fila' }],
        },
        {
            clave: 'curso', selector: '.pantalla-barra.en-curso', nombre: 'en curso', pregunta: '¿quién está escribiendo?',
            intencion: 'Mientras telar opera la terminal, la barra dice solo eso. Al terminar vuelve la de siempre.',
            partes: [
                { selector: '.pantalla-curso', en: .3, nombre: 'lo que hace', prop: 'enCurso.texto', intencion: 'la operación y el paso, en palabras' },
                { selector: '.pantalla-curso-animacion', en: .3, nombre: 'que sigue', prop: 'enCurso.animacion', intencion: 'un movimiento de lado a lado: no se ha detenido' },
            ],
        },
    ],
};
