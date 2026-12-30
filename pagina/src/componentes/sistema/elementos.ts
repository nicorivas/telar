// Los elementos: lo más chico que tiene función.

import type { Ficha, Nivel } from './tipos';

export const NIVEL: Nivel = {
    clave: 'elementos', nombre: 'elementos', que: 'lo más chico que tiene función',
    abre: [
        'Un elemento hace una cosa. El círculo dice, la acción hace, el campo recibe. Si para explicarlo hacen falta dos verbos, '
            + 'son dos elementos.',
        'No se parte. Media tecla no aprieta nada. Y no sabe dónde está: el mismo botón sirve en una ventana y en una fila.',
    ],
    de: 'De fundamentos, y alguna vez de otro elemento más simple: la señal es un círculo con su sentido puesto.',
    puede: ['Cambiar de estado: quieto, con el mouse encima, con el foco, apagado.', 'Vivir en cualquier parte de la página.'],
    no: ['Saber de tareas, de hilos ni de proyectos.', 'Traer título, cuenta ni marco.'],
};

export const FICHAS: Ficha[] = [
    {
        clave: 'circulo', nombre: 'círculo', nivel: 'elementos', que: 'dice cómo está algo',
        abre: 'El círculo dice cómo está una cosa. Un aro es lo que falta, un círculo lleno es lo que hay, y entre los dos caben tres cuartos. Es lo '
            + 'único curvo de la página, y por eso el ojo lo encuentra sin buscarlo.',
        reglas: ['Tres tamaños y ninguno más: punto, chico y grande. Para decir más se compone, no se agranda.',
            'Se mueve de tres maneras, según cómo termina lo que pasa: se vacía lo que se va, se llena lo que llega, gira lo que va en camino.'],
        hecho: ['redondo', 'color', 'movimiento'], archivos: ['src/componentes/circulo.ts', 'media/css/circulo.css'],
    },
    {
        clave: 'senal', nombre: 'señal', nivel: 'elementos', que: 'un círculo con su sentido puesto: te espera, terminó, vive en otra máquina',
        abre: 'La señal es un círculo que ya sabe qué dice. Trabajando es siempre el mismo círculo lleno, en un hilo y en una tarea. Lo que te '
            + 'espera tiene cuatro figuras, por lo que te toca hacer: contestar, decidir, leer o mandar. Quien construye una vista no dibuja círculos: pide señales.',
        reglas: ['Toda señal sale de `senales.ts`. Un círculo suelto, armado a mano en una vista, es un error.',
            'Donde no hay nada que decir, la ranura queda vacía. No se pone un punto por llenar.',
            'La prioridad se dice siempre, salvo en un hijo: lleva la de su padre.'],
        hecho: ['circulo', 'forma'], archivos: ['src/componentes/senales.ts'],
    },
    {
        clave: 'accion', nombre: 'acción', nivel: 'elementos', que: 'un ícono que se aprieta',
        abre: 'La acción es un ícono que hace algo al apretarlo. Ocupa una celda cuadrada y se aprieta entera. Cuando el ícono no alcanza, lleva la '
            + 'palabra en su lugar. Lo que hace lo dice también el globo, con el verbo adelante.',
        reglas: ['Su tinta es la de lo que hace. Lo que destruye va en la del peligro y pide confirmar.',
            'Se aparta de lo que tiene al lado con una línea corta, no con un marco.',
            'El ⋯ va siempre al último. En el teléfono es lo único que queda.',
            'Hoy son dos funciones iguales, `accion()` del ítem y `accionDePantalla()`. Tienen que ser una.'],
        hecho: ['icono', 'recto', 'color', 'medida'], archivos: [],
    },
    {
        clave: 'nuevo', nombre: 'nuevo (+)', nivel: 'elementos', que: 'la acción de crear, siempre en el mismo lugar',
        abre: 'Crear es un signo: +. No lleva la palabra «nuevo», porque el signo ya lo dice. Va al final de la cabecera de lo que crece, en el borde '
            + 'derecho. La mano lo aprende una vez.',
        reglas: ['Es la última acción de su cabecera, en la misma columna en todas.', 'Qué crea lo dice su globo: «hilo nuevo».'],
        hecho: ['accion', 'icono'], archivos: ['src/componentes/acciones.ts'],
    },
    {
        clave: 'tecla', nombre: 'tecla', nivel: 'elementos', que: 'la tecla que hace lo mismo, dibujada',
        abre: 'La tecla se dibuja como lo que es: un cuadrado con un símbolo y el canto abajo. Todas miden lo mismo, con una letra, un signo o '
            + 'un número. Va junto a lo que hace, para que se aprenda mirando.',
        reglas: ['Una combinación son varias teclas seguidas. Nunca una caja ancha.',
            'Cabe en una línea y su marco no ocupa lugar. La fila mide lo mismo con ella o sin ella.',
            'Junto a un ícono, la separa un cuarto del hueco estándar (`--hueco-cuarto`).',
            'Con el mouse encima toma el color de lo que hace. No cambia de tamaño.',
            'La del pie de una ventana va sin cuadrado: es parte del botón.'],
        hecho: ['recto', 'color', 'letra', 'medida'], archivos: ['src/componentes/tecla.ts', 'media/css/tecla.css'],
    },
    {
        clave: 'botones', nombre: 'botón', nivel: 'elementos', que: 'la tecla y la palabra, al pie de lo que contesta',
        abre: 'El botón es una tecla con su palabra. Va al pie, después de lo que hay que leer, y ocupa su celda entera. Primero lo que hace; al final, '
            + 'cancelar. Enseña su tecla para que la próxima vez no haga falta el mouse.',
        reglas: ['⏎ hace el botón que tiene el foco, y solo ese.',
            'Lo que destruye va en la tinta del peligro, se hace con ⌘⌫ y nunca con ⏎. El foco parte en cancelar.',
            'El foco y el mouse no se ven iguales: el foco toma el color del botón, el mouse un gris.',
            'Entre el contenido y el pie queda una línea vacía.',
            'Mientras se hace, se apaga, y un círculo gira en el lugar de la tecla.'],
        hecho: ['letra', 'color', 'recto', 'icono'], archivos: ['src/componentes/boton.ts', 'src/web/botonera.ts', 'media/css/boton.css'],
    },
    {
        clave: 'campo', nombre: 'campo', nivel: 'elementos', que: 'una línea donde se escribe',
        abre: 'El campo es una línea. Abajo, porque sobre ella se escribe. No lleva caja: la caja encierra lo que se abre aparte, y un campo no se '
            + 'abre, está. Cuando recibe varias líneas, crece hacia abajo y la línea baja con él. Así se ve hasta dónde se puede escribir.',
        reglas: ['Con el foco, la línea toma el acento. Nada más cambia, salvo en la barra de mensaje.',
            'En la barra de mensaje, el campo va en su lugar: el suelo de la página, con el lápiz delante. Así se encuentra sin leer.',
            'Con el foco, ese lugar toma el acento en el lápiz y en la línea, y su suelo, un matiz.',
            'La línea a la izquierda no es un campo: es lo que cuelga de otra cosa, como el porqué de una relación.',
            'Todavía hay campos con caja y cada hoja dibuja el suyo. Falta el componente único; dónde está cada uno, en «dónde está».'],
        hecho: ['recto', 'letra', 'color'], archivos: [],
    },
    {
        clave: 'direccion', nombre: 'dirección', nivel: 'elementos', que: 'cómo se nombra una cosa de telar donde se ve',
        abre: 'Cada cosa de telar tiene una dirección: tarea:T18, proyecto:informe, hilo:Faro. Es la misma que escribe un agente y la que abre '
            + '«telar objeto». Donde se muestra, va entera, con el ícono de su clase delante y en su propio suelo, para que se reconozca aparte de '
            + 'lo que la rodea. Cómo se llama la cosa va en el globo, no en la línea.',
        reglas: ['Se ve la dirección, no el nombre: tarea:T84 y no «Pedir dos muestras». Así se lee igual que como la recibe el agente.',
            'El ícono es el de su clase, el mismo de su pestaña: ✓ una tarea, la carpeta un proyecto. Uno que no se conoce lleva el de una dirección.',
            'El tipo y el ícono, tenues; el id, en el texto. Si no cabe, se corta el id con «…» y la dirección entera queda en el globo.',
            'Lo que no tiene cosa propia sigue el mismo esquema: una pestaña con sus filtros (pestana:tareas?área=Norte), unas líneas '
                + '(archivo:docs/plan.md#L12-L18), una reunión (reunion:Comité).',
            'Se distingue por su suelo, no por su tamaño: la misma letra y el mismo alto que el texto de al lado.'],
        hecho: ['icono', 'color', 'letra', 'recto'], archivos: ['src/componentes/direccion.ts', 'media/css/direccion.css'],
    },
    {
        clave: 'si-no', nombre: 'sí o no', nivel: 'elementos', que: 'una marca con dos estados',
        abre: 'Dos estados piden dos marcas: ✓ o un punto. La marca va delante del nombre, y el nombre no cambia. Quien lee «corre solo» ve si corre o '
            + 'no corre, sin palancas ni colores.',
        reglas: ['Un clic, ⏎ o espacio lo cambian.', 'Es para dos estados. Con más, se elige una entre pocas.'],
        hecho: ['icono', 'color', 'letra'], archivos: ['src/componentes/si-no.ts', 'src/web/si-no.ts', 'media/css/si-no.css'],
    },
    {
        clave: 'elegir-una', nombre: 'elegir una', nivel: 'elementos', que: 'pocas opciones a la vista, y una puesta',
        abre: 'Cuando las opciones son pocas, se ven todas. Cada una lleva su círculo: el señalado es la que rige, el aro es una que se puede poner. '
            + 'Un clic en otra la pone. No hay menú que abrir ni palabra que recordar.',
        reglas: ['Son de dos a cinco, y siempre hay una puesta. Más, o donde no caben, van en un campo de lista.',
            'Si cada opción necesita explicarse, va en su fila, con el mismo círculo en la ranura.',
            'El elegido lo dice el círculo. No lo dicen un ícono, un color solo ni una raya al lado.'],
        hecho: ['circulo', 'color', 'letra'], archivos: ['src/componentes/elegir-una.ts', 'media/css/elegir-una.css'],
    },
];
