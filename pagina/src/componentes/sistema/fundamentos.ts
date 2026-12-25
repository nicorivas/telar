// Los fundamentos: la materia de que se hace todo lo demás.

import type { Ficha, Nivel } from './tipos';

export const NIVEL: Nivel = {
    clave: 'fundamentos', nombre: 'fundamentos', que: 'la materia: de qué se hace todo lo demás',
    abre: [
        'Un fundamento no hace nada. Está. La forma, el color, la letra, la medida, el movimiento y el ícono son la materia de '
            + 'la página, como el ladrillo y la luz lo son de una casa.',
        'Se fija una vez y se respeta siempre. Una página que cambia de medida en cada pared no tiene medida. Por eso un '
            + 'fundamento vive en un solo lugar, y todo lo que se construye encima lo lee de ahí.',
    ],
    de: 'De nada. Es el primer nivel.',
    puede: ['Decir qué significa una forma, un color o un movimiento.', 'Cambiar de valor con el tema o con la densidad.'],
    no: ['Nombrar una cosa de la página. Un color no es «el de las tareas»: es el de lo que espera.',
        'Tener dos maneras de decir lo mismo.'],
};

export const FICHAS: Ficha[] = [
    {
        clave: 'forma', nombre: 'forma', nivel: 'fundamentos', que: 'lo recto ordena, lo redondo dice cómo está',
        abre: 'La página se dibuja con dos figuras. El rectángulo ordena: dice dónde va cada cosa. El círculo informa: dice cómo está. '
            + 'Ninguno hace el trabajo del otro. Con dos figuras basta, y una tercera tendría que probar que hace falta.',
        reglas: ['Cuatro clases de signos, cada una con su trabajo: el círculo, el estado; el rectángulo, el lugar; el ícono, la acción; el texto, el nombre.',
            'Cada variable contesta una sola pregunta, y cada valor tiene un solo concepto.',
            'Lo que no cabe en ninguno se agrega a la tabla, `gramatica.ts`, antes de dibujarlo.'],
        hecho: [], archivos: [],
    },
    {
        clave: 'redondo', nombre: 'lo redondo', nivel: 'fundamentos', padre: 'forma', que: 'las seis variables del círculo',
        abre: 'Un círculo habla con seis variables: cuánto está lleno, qué tamaño tiene, con quién se junta, cómo se mueve, de qué color es y '
            + 'cuánta luz lleva. Lo que dice es la suma. No hay otra manera de hacerlo hablar.',
        reglas: ['Un punto no dice cuánto ni lleva figura. Es demasiado chico.',
            'Una figura junta dos círculos, no más. Una serie es otra cosa: varios iguales, en fila.',
            'No se deforma: ni óvalos ni arcos sueltos. Adentro no lleva letras, líneas ni rectángulos.',
            'Sobre la selección se cala: toma el color de la página.'],
        hecho: [], archivos: [],
    },
    {
        clave: 'recto', nombre: 'lo recto', nivel: 'fundamentos', padre: 'forma', que: 'la superficie, la línea y cómo se parte un rectángulo',
        abre: 'Un rectángulo se parte con líneas y con aire. Cada corte se marca con un solo medio. La línea de arriba empieza otra parte, la de '
            + 'abajo espera que se escriba, la de la izquierda cuelga de algo, la de la derecha termina. El fondo es escaso: lo lleva el lugar '
            + 'donde estás y casi nada más.',
        reglas: ['Líneas de un píxel, ángulos rectos, fondos enteros. Ni esquinas redondeadas, ni sombras, ni diagonales, ni degradados.',
            'Lo de la misma clase se separa con lo mínimo: las filas, con su alto; las secciones, con una línea arriba.',
            'Un fondo no va dentro de otro, salvo la selección. Un marco no va dentro de otro, nunca.',
            'Un grupo se ajusta a lo que agrupa, con una línea corta a cada lado, en el color de su tipo.'],
        hecho: [], archivos: [],
    },
    {
        clave: 'color', nombre: 'color', nivel: 'fundamentos', que: 'las tintas por lo que significan, los temas y su contraste',
        abre: 'Una tinta tiene un significado y lleva su nombre: la del acento, la del peligro, la de lo que espera. Quien construye pide el '
            + 'significado y el tema pone el color. Así la página cambia entera de colores y sigue diciendo lo mismo.',
        reglas: ['Tres capas: la tinta del tema, lo que significa, y la de cada pieza. Lo nuevo pide la segunda.',
            'El color acompaña a la forma. En blanco y negro, cada forma tiene que seguir diciendo lo suyo.',
            'El texto normal contrasta 4,5 a 1 o más con su fondo, en todos los temas. Lo mide `npm run prueba:temas`.'],
        hecho: [], archivos: ['src/componentes/temas.ts', 'media/css/tokens.css', 'media/css/temas.css'],
    },
    {
        clave: 'letra', nombre: 'letra', nivel: 'fundamentos', que: 'una sola letra, de ancho fijo',
        abre: 'Hay una sola letra, la de la terminal. Todas miden el mismo ancho, y por eso las columnas se alinean sin dibujar una tabla. La '
            + 'importancia no se grita con tamaño. La dicen la forma, el color y el lugar.',
        reglas: ['La negrita es de las cabeceras y de los nombres que abren una parte. El título de una fila no la lleva.',
            'Se escribe en minúscula. Las mayúsculas de una cabecera las pone el tema, no quien escribe.',
            'Lo que no cabe se corta con «…», y el globo lo dice entero.',
            'La serifa, y un cuerpo mayor, son para leer con calma: una lectura, la respuesta de un hilo, un documento. En ninguna otra parte.'],
        hecho: [], archivos: ['media/css/base.css', 'media/css/prosa.css'],
    },
    {
        clave: 'medida', nombre: 'medida', nivel: 'fundamentos', que: 'la celda, el ritmo y las densidades',
        abre: 'La medida es la celda de la letra. A lo ancho se cuenta en letras; a lo alto, en líneas. Un ícono ocupa un cuadrado del alto de su '
            + 'fila. Lo que se mide así cae en su lugar sin que nadie lo empuje.',
        reglas: ['Tres pasos de aire a lo alto: un cuarto, media y una línea. Dos a lo ancho: una y dos letras.',
            'Entre dos íconos seguidos va siempre el mismo vacío, un cuadrado del alto de la fila.',
            'La densidad cambia el aire y nunca el color. Compacta es la de fábrica; cómoda, para leer una lista larga; amplia, para el dedo.',
            'Una fila que se aprieta con el dedo mide lo que el dedo necesita, en cualquier densidad.'],
        hecho: ['letra'], archivos: ['src/componentes/densidades.ts', 'media/css/densidades.css'],
    },
    {
        clave: 'movimiento', nombre: 'movimiento', nivel: 'fundamentos', que: 'lo que está cambiando, y el sonido de terminar',
        abre: 'Se mueve lo que está cambiando. Lo demás está quieto. Un estado que dura, aunque sea trabajo, no se agita: se ve. El movimiento '
            + 'grande se reserva para los lugares vacíos y para el momento de terminar, que además suena.',
        reglas: ['En una fila se mueve una sola cosa a la vez, en su lugar. Ni el texto ni su color se mueven con ella.',
            'Una animación es un dibujo de letras en la celda de la página, con las tintas del tema.',
            'Quien pide menos movimiento recibe un cuadro quieto, no un hueco.',
            'Suena una sola cosa: cerrar una tarea.'],
        hecho: ['color', 'medida'],
        archivos: ['src/componentes/animacion.ts', 'src/componentes/campo.ts', 'src/componentes/animaciones', 'media/css/animaciones.css', 'media/css/fiesta.css'],
    },
    {
        clave: 'icono', nombre: 'ícono', nivel: 'fundamentos', que: 'una letra de dibujos: lo que se hace y la clase de cosa',
        abre: 'El ícono es una letra más, en una fuente de dibujos. Dice lo que se hace o la clase de cosa que es. Nunca dice cómo está: eso es '
            + 'del círculo. Un dibujo tiene un significado, y el que hoy tiene dos está en la lista de los que hay que separar.',
        reglas: ['Ocupa su celda cuadrada, siempre la misma.',
            'Lleva la tinta de lo que hace: ir, cambiar, quitar, encargar, dar por hecho.',
            'Su nombre va en el globo. Si el ícono no basta para entenderlo, se usa la palabra y no los dos.'],
        hecho: ['medida'], archivos: ['src/web/iconos.ts', 'media/css/iconos.css'],
    },
];
