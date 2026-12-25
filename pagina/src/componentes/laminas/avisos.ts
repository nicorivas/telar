// La lámina de la franja de avisos (componentes/franja.ts): tranquila, con algo que falla y con la lista abierta.

import { I } from '../../web/iconos';
import { franja } from '../franja';
import type { Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'franja()', piezas: ['franja-'], ajenas: ['franja-lista'], apiladas: true, ancho: '54ch', escala: 1.3,
    dibujo: () => '<div class="lamina-entero">' + franja({ avisos: [], calma: 'al día · 18:42', plegable: true })
        + franja({ plegable: true, abierta: true, avisos: [
            { clave: 'a', nivel: 'falla', icono: I.alerta, texto: 'no se pudo leer el calendario', cuando: 'hace 3 min', detalle: 'Se muestra lo último que se leyó.',
                hacer: 'volver a entrar a la cuenta', acciones: [{ id: 'r', texto: 'reintentar' }], ir: 'configuración' },
            { clave: 'b', nivel: 'nota', icono: I.remoto, texto: 'la otra máquina está apagada' }] }) + '</div>',
    secciones: [
        {
            clave: 'calma', selector: '.franja.calma', nombre: 'todo bien', pregunta: '¿anda?',
            intencion: 'Una hora, y nada más. Lo que anda no se celebra.',
            partes: [
                { selector: '.calma .franja-texto', en: .9, nombre: 'la hora', prop: 'calma', intencion: 'cuándo se miró por última vez' },
                { selector: '.calma .franja-plegar', nombre: 'plegar', prop: 'plegable', intencion: 'guarda la barra de hilos entera; queda una franja con el ícono' },
            ],
        },
        {
            clave: 'falla', selector: '.franja.abierta', nombre: 'algo falla', pregunta: '¿qué pasa?',
            intencion: 'Lo más grave, en su color. Lo demás espera en la lista.',
            partes: [
                { selector: '.franja.abierta .franja-icono', nombre: 'el ícono', prop: 'icono', token: '--franja-c', intencion: 'de qué se trata: la conexión, una cuenta, una versión; gira si está en curso' },
                { selector: '.franja.abierta .franja-texto', en: .6, nombre: 'lo más grave', prop: 'nivel, texto', intencion: 'rojo sin conexión, la tinta del cuidado si algo falla, el acento si es un aviso' },
                { selector: '.franja-mas', nombre: 'cuántos más', prop: 'avisos', intencion: 'no se nombran; un clic los abre' },
            ],
        },
        {
            clave: 'lista', selector: '.franja-lista', nombre: 'la lista', pregunta: '¿y qué hago?',
            intencion: 'Cada aviso, entero, de lo más grave a lo menos.',
            partes: [
                { selector: '.franja-lista .franja-aviso:last-child .franja-aviso-texto', en: .15, nombre: 'un aviso', prop: 'avisos[]', intencion: 'lo mismo que dice la franja, sin cortar' },
                { selector: '.franja-aviso-tit > .franja-cuando', en: .7, nombre: 'desde cuándo', prop: 'cuando', intencion: 'a la derecha, tenue' },
                { selector: '.franja-aviso-det', en: .46, nombre: 'qué pasó', prop: 'detalle', intencion: 'una frase' },
                { selector: '.franja-aviso-hacer > .franja-que', en: .3, nombre: 'qué hacer', prop: 'hacer', intencion: 'solo si se sabe' },
                { selector: '.franja-aviso-acc > .franja-boton', n: 0, en: .9, nombre: 'un acto', prop: 'acciones', intencion: 'lo que lo arregla, ahí mismo' },
                { selector: '.franja-boton.ir', en: .5, nombre: 'adónde lleva', prop: 'ir', intencion: 'el lugar donde se arregla; también lo abre un clic en el título' },
                { nombre: 'el punto', prop: 'punto()', intencion: 'donde la barra no se ve, uno en el color del aviso, en el botón que la abre' },
            ],
        },
    ],
};
