// El taller: lo que se prueba, lo que se descartó y lo que falta. Está fuera de la jerarquía: nada del orden usa algo de aquí.

import type { Ficha, Nivel } from './tipos';

export const NIVEL: Nivel = {
    clave: 'taller', nombre: 'taller', que: 'fuera del orden: lo que se prueba, lo que se descartó y lo que falta',
    abre: [
        'El taller no es parte de la casa. Aquí se prueba, y lo que está aquí no rige. Cuando una prueba se aprueba, sube a su nivel y deja el '
            + 'taller; cuando no, queda con la razón escrita, para no volver a probarla.',
        'Nada del orden puede usar algo del taller.',
    ],
    de: 'De lo que haga falta. Es el único lugar donde las reglas se pueden romper, porque para eso está.',
    puede: ['Mostrar varias maneras de lo mismo.', 'Estar a medias, y decirlo.'],
    no: ['Quedarse para siempre. Un prototipo que nadie elige se retira.', 'Descartar sin decir por qué y qué quedó en su lugar.'],
};

export const FICHAS: Ficha[] = [
    {
        clave: 'por-hacer', nombre: 'lo que falta', nivel: 'taller', que: 'las láminas, los dibujos y las deudas pendientes, sacados de los datos',
        abre: 'Esta lista no se escribe. Sale de las fichas: cada página que no tiene su lámina, cada una que no muestra sus estados y cada regla rota que se '
            + 'conoce. Cuando se arregla, se borra sola.',
        hecho: [], archivos: [],
    },
    {
        clave: 'rutinas', nombre: 'rutinas (prototipo)', nivel: 'taller', que: 'lo que se repite, con la prueba de que se hizo',
        abre: 'Una rutina se cumple o no se cumple, y la prueba está en otra parte: un archivo, un registro, una cita. La vista busca esa prueba en vez de '
            + 'preguntarle a la persona. No está en la página.',
        hecho: ['pantalla', 'seccion', 'filtros', 'item', 'senal', 'circulo'], archivos: [],
    },
    {
        clave: 'equipo', nombre: 'equipo (prototipo)', nivel: 'taller', que: 'las personas del equipo: su 1:1, sus compromisos, su carga',
        abre: 'Una fila por persona y, al abrirla, lo que hay entre ella y quien mira: cuándo fue el último 1:1, qué se deben, cuánto carga. Lo privado va aparte '
            + 'y no se trae hasta pedirlo. No está en la página.',
        hecho: ['pantalla', 'seccion', 'pestanas', 'partes', 'tarjeta', 'item', 'senal', 'circulo', 'botones'],
        archivos: ['src/componentes/equipo.ts', 'media/css/equipo.css'],
    },
    {
        clave: 'modos-mundos', nombre: 'dónde van el modo y el mundo', nivel: 'taller', que: 'tres lugares para los dos controles que rigen la página',
        abre: 'El modo y el mundo rigen la página entera. Se probaron en tres lugares, con la página armada alrededor, para elegir mirando.',
        hecho: ['modo-mundo', 'cabecera', 'barra', 'todo'], archivos: [],
        descarte: { por: 'La cabecera ya tenía demasiado. En la barra de hilos dejan de verse cuando la barra se pliega, y lo que rige todo no puede dejar de verse.',
            quedo: 'Una banda propia bajo la cabecera: [modo y mundo](#modo-mundo).' },
    },
    {
        clave: 'tactica-disposiciones', nombre: 'las disposiciones de táctica', nivel: 'taller', que: 'tres maneras de repartir lo de ahora, lo que se decide y lo que se hace',
        abre: 'Las mismas tres partes, puestas de tres maneras, en un computador y en un teléfono. Lo que cambia es qué se ve sin moverse.',
        hecho: ['tactica'], archivos: [],
        descarte: { por: 'En columna, lo que hay que hacer queda debajo de todo lo que hay que decidir. Con lo de ahora en una línea, su ficha queda a un clic.',
            quedo: 'Lado a lado donde caben, y en columna en el teléfono: [táctica](#tactica).' },
    },
    {
        clave: 'buscador-bordes', nombre: 'los bordes del buscador', nivel: 'taller', que: 'cuatro maneras de dibujar el campo dentro de su barra',
        abre: 'La barra del buscador ya tiene una línea abajo. La pregunta era si el campo necesita otra. Se probó con cuatro respuestas, en la barra de hilos.',
        hecho: ['buscador', 'seccion'], archivos: [],
        descarte: { por: 'Con su propia línea quedaban dos rayas paralelas. Con otro fondo, el campo era una caja. Con solo la lupa casi no se notaba que se escribe.',
            quedo: 'Sin borde, y la línea de la barra toma el acento al escribir: [buscador](#buscador).' },
    },
    {
        clave: 'botones-formas', nombre: 'las formas del botón', nivel: 'taller', que: 'las otras tres formas que tuvo el botón con texto',
        abre: 'Antes de la tecla en el pie hubo nueve formas sueltas en la página, y tres candidatas más a ser la única. Aquí quedan las tres, con su razón.',
        hecho: ['botones'], archivos: [],
        descarte: { por: 'La palabra sola se lee como un enlace. Con borde, pone marcos dentro de un marco. El ícono junto a la palabra dice dos veces lo mismo.',
            quedo: 'La tecla y la palabra, al pie: [botón](#botones).' },
    },
    {
        clave: 'vincular-variantes', nombre: 'las dos ventanas de vincular', nivel: 'taller', que: 'elegir primero la nota, o armar la frase',
        abre: 'Un vínculo tiene tres partes: la lectura, la nota y la razón. Se puede pedir una después de otra o mostrar la frase entera. Se hicieron las dos.',
        hecho: ['vincular'], archivos: [],
        descarte: { por: 'El formulario pide leer sus rótulos y armar la frase en la cabeza. La frase la da armada, y con ella misma se lee después el vínculo.', quedo: 'La frase: [vincular](#vincular).' },
    },
];
