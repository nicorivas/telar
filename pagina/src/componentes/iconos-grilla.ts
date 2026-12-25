// Elegir un ícono viéndolo: una grilla con los de la página (web/iconos.ts), cada uno en su celda con su nombre en palabras.
// Va dentro de una ventana con un buscador arriba (`propsVentanaIconos`; lo vivo, web/elegir-icono.ts): quien elige no
// escribe el nombre que tiene el ícono en el código ni lo ve.
//
//   ▦ tabla      ⌂ casa       ◷ historia
//   ⚑ etiqueta   ▤ libro      ☺ persona
//
// No van todos: los que dicen una acción o un estado de la página (cerrar, plegado, ordenar) no sirven para nombrar algo, y
// de los que comparten dibujo va uno. `buscarIconos` busca por el nombre y por las palabras con que alguien lo pediría.
//
// Cómo se ve: media/css/iconos-grilla.css. Su página en /componentes, «elegir un ícono».

import { esc, normalizar } from '../estilo';
import { I } from '../web/iconos';
import { barraBuscar } from './buscador';
import { cancelar, pieBotones } from './boton';
import type { PropsVentana } from './ventana';

/** Los que se pueden elegir: su clave en `I`, su nombre, y otras palabras con que se lo busca. */
export const ELEGIBLES: readonly (readonly [clave: keyof typeof I, nombre: string, palabras?: string])[] = [
    ['tabla', 'tabla', 'proyectos cuadro planilla'], ['etiqueta', 'etiqueta', 'negocio venta precio oferta'],
    ['casa', 'casa', 'hogar interno propio'], ['carpeta', 'carpeta', 'archivo cliente'], ['documento', 'libro', 'lectura curso estudio'],
    ['persona', 'persona', 'gente cliente equipo'], ['fecha', 'calendario', 'fecha día evento'], ['estrella', 'estrella', 'favorito importante'],
    ['foco', 'mira', 'foco objetivo meta'], ['planeta', 'planeta', 'mundo espacio'], ['publico', 'mundo', 'globo público internet web'],
    ['privado', 'candado', 'privado seguro'], ['chispa', 'destello', 'idea nuevo ia magia'], ['herramientas', 'herramientas', 'taller obra arreglo'],
    ['capas', 'capas', 'pila niveles'], ['apps', 'bloques', 'módulos extensiones piezas'], ['pulso', 'pulso', 'salud actividad medicina'],
    ['carga', 'torta', 'gráfico parte análisis'], ['campana', 'campana', 'aviso alerta'], ['correo', 'correo', 'carta sobre mensaje'],
    ['llamada', 'cubo', 'producto paquete entrega pieza'], ['conversacion', 'conversación', 'charla comentarios reunión'], ['bandeja', 'bandeja', 'entrada archivo'],
    ['archivar', 'caja', 'archivo guardado'], ['reloj', 'historia', 'reloj tiempo pasado'], ['tamano', 'reloj de pulsera', 'tiempo hora horas'],
    ['etapa', 'hito', 'etapa señal camino'], ['rama', 'rama', 'git código versión'], ['terminal', 'terminal', 'consola código programa'],
    ['codigos', 'numeral', 'número código cifra'], ['borrador', 'nota', 'apunte escrito'], ['archivo', 'hoja', 'archivo papel documento'],
    ['imagen', 'imagen', 'foto arte diseño'], ['guardar', 'disquete', 'guardar'], ['sol', 'sol', 'día claro verano'], ['luna', 'luna', 'noche oscuro'],
    ['maquinas', 'servidor', 'máquina computador'], ['config', 'engranaje', 'ajustes configuración'], ['lista', 'lista', 'puntos pasos'],
    ['plan', 'cuaderno', 'plan agenda apuntes tareas'], ['columnas', 'columnas', 'tablero paneles'], ['ventana', 'ventana', 'pantalla aplicación'],
    ['claude', 'robot', 'agente ia máquina'], ['enviar', 'avión de papel', 'enviar mandar'], ['memoria', 'biblioteca', 'libros memoria repisa'],
    ['buscar', 'lupa', 'buscar investigación'], ['accion', 'varita', 'acción magia'], ['hecha', 'visto', 'listo hecho terminado'],
    ['lleno', 'círculo', 'punto lleno'], ['vacio', 'aro', 'círculo vacío'],
];

/** Los que calzan con lo escrito (todas sus palabras, en el nombre o en las otras), en su orden; sin nada escrito, todos. */
export function buscarIconos(texto: string): typeof ELEGIBLES {
    const pide = normalizar(texto).split(/\s+/).filter(Boolean);
    return ELEGIBLES.filter(([, nombre, palabras]) => {
        const en = normalizar(`${nombre} ${palabras ?? ''}`);
        return pide.every(p => en.includes(p));
    });
}

/** El nombre en palabras de un ícono: «libro»; "" si no es de los que se eligen. */
export const nombreIcono = (clave: string): string =>
    ELEGIBLES.find(([c]) => c === clave || I[c] === (I as Record<string, string>)[clave])?.[1] ?? '';

/** La grilla: cada ícono en su celda, el de ahora marcado. Con `texto`, solo los que calzan. */
export function grillaIconos(o: { elegido?: string; texto?: string } = {}): string {
    const los = buscarIconos(o.texto ?? '');
    if (!los.length) return '<div class="ventana-vacia">ningún ícono con esas palabras</div>';
    const suyo = (I as Record<string, string>)[o.elegido ?? ''];
    return `<div class="iconos-grilla">${los.map(([clave, nombre]) => {
        const si = I[clave] === suyo;
        return `<button type="button" class="iconos-celda${si ? ' si' : ''}" data-icono="${esc(clave)}" aria-pressed="${si}" title="${esc(nombre)}${si ? ' · el de ahora' : ''}">`
            + `<span class="i">${I[clave]}</span><span class="iconos-nombre">${esc(nombre)}</span></button>`;
    }).join('')}</div>`;
}

/** Lo que lleva la ventana (para `abrirVentana`, web/ventana.ts): para qué es el ícono, el buscador y la grilla. */
export function propsVentanaIconos(o: { titulo: string; elegido?: string; texto?: string }): PropsVentana {
    return {
        titulo: o.titulo, clase: 'ventana-iconos-elegir',
        campo: barraBuscar({ placeholder: 'íconos', clase: 'iconos-buscar', valor: o.texto, ayuda: 'por su nombre o por lo que dice · ⏎ elige el primero · ↓ a la grilla' }),
        cuerpo: grillaIconos(o),
        pie: pieBotones([cancelar('cancelar')]),
    };
}
