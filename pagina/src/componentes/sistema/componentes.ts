// Los componentes: elementos juntos que dicen una sola cosa.

import type { Ficha, Nivel } from './tipos';

export const NIVEL: Nivel = {
    clave: 'componentes', nombre: 'componentes', que: 'elementos que juntos dicen una sola cosa',
    abre: [
        'Un componente dice una cosa completa. Una señal dice «te espera»; un ítem dice «este hilo te espera desde hace una hora». '
            + 'Quien lo lee no necesita mirar al lado para entenderlo.',
        'Tiene partes y las partes tienen lugar. Lo que va a la izquierda va siempre a la izquierda. La repetición no cansa: es lo que '
            + 'deja leer veinte filas de un vistazo.',
    ],
    de: 'De elementos. Uno puede hacerse de otro componente más simple: la tarjeta es un ítem que no se corta.',
    puede: ['Recibir lo que dice, como texto y señales.', 'Dejar vacía una parte, y guardarle el lugar.'],
    no: ['Leer datos ni guardarlos. Lo que muestra se lo dan.', 'Saber en qué vista está.', 'Llevar marco. El marco es de la ventana.'],
};

export const FICHAS: Ficha[] = [
    {
        clave: 'item', nombre: 'ítem', nivel: 'componentes', que: 'una fila: cómo está, qué es y qué se le hace',
        abre: 'El ítem es una fila. Tiene tres partes y ninguna sobra. A la izquierda, lo que se ve sin leer; al centro, el nombre; a la derecha, lo '
            + 'que se le hace. Si una fila necesita una cuarta parte, no es un ítem.',
        reglas: ['Una ranura sin nada que decir ocupa su lugar igual. Por eso todos los nombres empiezan en la misma columna.',
            'Lo único que se estira es el nombre, y lo único que se corta también.',
            'Las acciones aparecen al pasar el mouse y no ocupan lugar mientras tanto.',
            'La fila donde estás lleva el fondo de la selección. Ninguna otra lleva fondo.',
            'Un clic en la fila la abre. Si tiene celdas que se cambian, la abre solo su nombre, un enlace; en el teléfono, todo lo que no es una celda.'],
        hecho: ['circulo', 'senal', 'accion'], archivos: ['src/componentes/item.ts', 'media/css/item.css'],
    },
    {
        clave: 'fila-tarea', nombre: 'fila de una tarea', nivel: 'componentes', padre: 'item', que: 'un ítem que ya sabe decir una tarea',
        abre: 'Una tarea se ve igual en todas partes: las mismas piezas en el mismo orden, cuánto importa, cómo está, cuál es y qué hay que hacer. '
            + 'En la lista, en un proyecto, en «esperando» y en un correo va en tabla, y cada celda se cambia donde se ve. En lo demás es una sola línea, y al final, para cuándo.',
        reglas: ['En tabla, cada lugar dice qué columnas no lleva: en un proyecto sobran el tipo y la unidad; en un correo, el encabezado. Lo demás es igual, también deshacer.',
            'El código y el proyecto van en ranuras de texto, y por eso hacen columnas.',
            'La fecha vencida va en rojo; la de hoy y la de mañana, en la tinta de la atención.',
            'El responsable se dice solo si es otra persona.'],
        hecho: ['item', 'senal', 'encabezado', 'campo-editable'], archivos: ['src/vistas/dashboard/fila-tarea.ts', 'src/componentes/trabajo.ts',
            'src/vistas/dashboard/tabla-tareas.ts'],
    },
    {
        clave: 'tarjeta', nombre: 'tarjeta', nivel: 'componentes', que: 'un ítem que no se corta, para decidir de a uno',
        abre: 'La tarjeta es un ítem que no se corta. El nombre se lee entero, y debajo va lo que hace falta para decidir. No es una caja. Es una '
            + 'fila más alta, y la separa de la siguiente el aire.',
        reglas: ['Tres partes: la cabecera dice qué es y qué se le hace; el cuerpo, si lo hay, qué más dice; el pie, de dónde es y qué tiene.',
            'Su estado lo dicen los círculos. Nunca una raya de color ni un borde.',
            'Lo que no cuadra lleva el color de su alerta: una fecha vencida, en rojo.',
            'La elegida lleva el fondo de la selección, como el ítem.'],
        hecho: ['item', 'circulo', 'accion', 'senal', 'campo'],
        archivos: ['src/componentes/tarjeta.ts', 'src/web/tarjeta-campo.ts', 'media/css/tarjeta.css'],
    },
    {
        clave: 'decision', nombre: 'decisión', nivel: 'componentes', padre: 'tarjeta', que: 'una pregunta con sus opciones, que se contesta de un clic',
        abre: 'Una decisión es una pregunta, su porqué y sus opciones. Las opciones van abajo, una por fila, y un clic contesta. La recomendada lo '
            + 'dice. Es siempre la misma tarjeta, pregunte quien pregunte: una tarea, un módulo o un hilo.',
        reglas: ['La pregunta va entera. Es lo que hay que decidir, no el título de la tarea.',
            'Si también se contesta con palabras, la última fila es un campo.',
            'Lo que no se contesta aquí dice dónde se contesta, y lleva.',
            'Es la única tarjeta partida en filas. Es la excepción y tiene nombre.'],
        hecho: ['tarjeta', 'botones', 'circulo', 'campo'], archivos: ['src/componentes/decision.ts'],
        deudas: [{ de: 'contestar', por: 'la cuenta de qué se puede contestar (`contestable`) vive en el archivo de la ventana; es de la decisión' }],
    },
    {
        clave: 'partes', nombre: 'partes', nivel: 'componentes', que: 'un total partido en lo que lo forma',
        abre: 'Un total es un rectángulo. Sus partes lo dividen, cada una con el ancho de lo que pesa. No hace falta un eje ni una leyenda al lado: '
            + 'la vista compara anchos mejor que números.',
        reglas: ['Van en el orden en que se nombran abajo.', 'Lo que pesa casi nada se ve igual, como una raya. Está, aunque no se mida.',
            'La que está abierta lleva una raya debajo.'],
        hecho: ['color', 'recto', 'medida'], archivos: ['src/componentes/partes.ts', 'media/css/partes.css'],
    },
    {
        clave: 'jornada', nombre: 'el día en una línea', nivel: 'componentes', que: 'cuánto falta para la próxima reunión',
        abre: 'El día que queda es una línea. Empieza ahora y termina con la jornada. Las reuniones la ocupan; lo demás es tiempo. Al lado, una sola '
            + 'frase dice cuánto falta para la próxima. El pasado no se dibuja, porque ya no se puede usar.',
        reglas: ['Cuenta como reunión lo que es con otras personas. Lo propio se dibuja tenue y no se nombra.',
            'Una invitación sin responder va solo con su borde, y el texto lo dice.',
            'Sin reuniones por delante, no dice nada.',
            'Con menos ancho se acorta la barra, después se va el nombre, después la barra. Cuánto falta no se suelta.'],
        hecho: ['color', 'recto', 'letra'], archivos: ['src/componentes/jornada.ts', 'src/web/jornada.ts', 'media/css/jornada.css'],
        deudas: [{ de: 'calendario', por: 'qué es una cita y cuándo termina la jornada se calcula en los archivos de la vista' }],
    },
    {
        clave: 'buscador', nombre: 'buscador', nivel: 'componentes', que: 'un campo que filtra lo que tiene debajo',
        abre: 'El buscador es un campo con una lupa adelante. La lupa dice «aquí se busca», y entonces no hace falta escribirlo adentro. Va sobre la '
            + 'lista que filtra, en una barra de borde a borde, y la línea de esa barra es la suya.',
        reglas: ['Hay uno solo en toda la página. Quien necesite buscar usa este.',
            'En qué se busca lo dice el globo, sin el verbo: «hilos», «tareas».',
            'Con algo escrito, la lupa toma el acento, aparece la cuenta de lo que quedó y un ✕ lo borra.',
            'Lo que acompaña a la búsqueda, como el orden, va a su derecha en la misma barra.'],
        hecho: ['campo', 'icono', 'accion'], archivos: ['src/componentes/buscador.ts', 'src/web/buscadores.ts', 'media/css/buscador.css'],
    },
    {
        clave: 'orden', nombre: 'orden', nivel: 'componentes', que: 'el grupo que ordena una lista',
        abre: 'Ordenar es una sola función con varias maneras. Un ícono abre el grupo y dice «lo que sigue ordena». Las maneras vienen después, cada '
            + 'una en su celda. Dos líneas cortas, en su púrpura, apartan el grupo de lo que tiene al lado.',
        reglas: ['La que rige se marca con un solo color.', 'Otro clic en ella vuelve al orden de siempre.',
            'Los encabezados de una tabla se rigen igual.'],
        hecho: ['icono', 'accion', 'recto', 'color'], archivos: ['src/componentes/orden.ts', 'media/css/orden.css'],
    },
    {
        clave: 'filtros', nombre: 'filtros', nivel: 'componentes', que: 'las opciones que eligen qué filas se ven',
        abre: 'Un filtro es una palabra con su cuenta. La palabra dice qué se verá; la cuenta, cuánto. Se sabe el resultado antes de apretar. Las '
            + 'opciones de un mismo asunto van juntas, y el aire las separa de las otras.',
        reglas: ['La cuenta es la que quedaría con lo demás que ya está filtrado.',
            'Otro clic en la que rige la suelta.',
            'Lo que se cambia seguido queda a la vista. Lo que se elige una vez se pliega en un menú, y dice lo que rige.',
            'Si no caben, baja el grupo entero.',
            'Si lo elegido deja de existir, se suelta solo: una lista no queda filtrada sin decir por qué.'],
        hecho: ['icono', 'letra', 'color'], archivos: ['src/componentes/filtros.ts', 'media/css/filtros.css'],
    },
    {
        clave: 'pestanas', nombre: 'pestañas', nivel: 'componentes', que: 'una entre pocas cosas hermanas',
        abre: 'Las pestañas son hermanas: están todas a la vista y se abre una. La abierta lleva el fondo de la selección, porque es donde estás. Van en '
            + 'una fila del alto de las barras y ocupan su celda entera, de arriba abajo.',
        reglas: ['Son para pocas. Muchas son una lista.',
            '← y → pasan a la de al lado y la abren, solo con el foco en una.',
            'Las que no caben van al ⋯, después de la última que se ve. La abierta se ve siempre. La fila nunca corre de lado.',
            'Las vistas de una pantalla no son pestañas: van como íconos en su barra.'],
        hecho: ['circulo', 'icono', 'recto'], archivos: ['src/componentes/pestanas.ts', 'src/web/pestanas.ts', 'media/css/pestanas.css'],
    },
    {
        clave: 'encabezado', nombre: 'encabezado de tabla', nivel: 'componentes', que: 'los nombres de las columnas, sobre sus celdas',
        abre: 'El encabezado nombra las columnas y se ajusta a ellas. Nunca al revés: un nombre largo no ensancha una columna angosta. Si no cabe, se '
            + 'corta, o un ícono lo reemplaza.',
        reglas: ['El nombre entero y lo que dice la columna van en el globo.', 'Donde la columna ordena, un clic en su nombre ordena por ella.'],
        hecho: ['item', 'icono'], archivos: ['src/componentes/encabezado.ts', 'media/css/encabezado.css'],
    },
    {
        clave: 'casillas', nombre: 'casillas', nivel: 'componentes', que: 'lo que se le hace a la tarjeta elegida',
        abre: 'Las casillas son las acciones de la tarjeta elegida, en una banda. Se aprietan, y también reciben: una tarjeta arrastrada hasta una casilla '
            + 'recibe esa acción. El orden es siempre el mismo, y la mano lo aprende.',
        reglas: ['Cada una es un ícono en la tinta de lo que hace. Su nombre va en el globo.',
            'Se agrupan por lo que hacen, y una línea corta aparta un grupo de otro.',
            'Lo que se elige casi siempre va en palabras junto a la suya: «hoy», «el viernes».',
            'Mientras se arrastra, cada una dice su nombre, porque entonces no hay globo.',
            'Mientras se hace algo, no se aprietan, y un círculo gira al final.'],
        hecho: ['accion', 'icono', 'tecla', 'circulo', 'recto'], archivos: ['src/componentes/casillas.ts', 'media/css/casillas.css'],
    },
    {
        clave: 'mensaje', nombre: 'barra de mensaje', nivel: 'componentes', que: 'escribirle a un hilo sobre lo que se mira',
        abre: 'Se escribe donde se mira. La página tiene una sola, siempre abajo, y ya sabe de qué se habla: de lo que está abierto. A la izquierda, a quién y '
            + 'sobre qué; al centro, lo que se dice; a la derecha, enviar. No abre ventana ni hace perder el lugar.',
        reglas: ['Tres partes que se ven sin leer: a quién, en su tinta; sobre qué, en el suelo de la dirección; dónde se escribe, en el suelo de la página.',
            'El destino lleva la tinta de lo que es: un hilo, uno nuevo, un agente. Un clic lo cambia.',
            'Dice de qué habla por su dirección, la misma que recibe el agente. La ✕ la quita. Lo escrito sigue al abrir otra cosa.',
            '⏎ envía y ⇧⏎ abre otra línea. En el teléfono, ⏎ abre otra línea y se envía con el ícono. Si falló, lo escrito vuelve.',
            'Ninguna pantalla pone otra. No toma el foco sola: ⌥H va a ella.'],
        hecho: ['campo', 'circulo', 'accion', 'direccion'],
        archivos: ['src/componentes/mensaje.ts', 'src/componentes/mensaje-sobre.ts', 'src/web/barra-unica.ts', 'src/web/mensaje.ts', 'src/web/mensaje-campo.ts', 'media/css/mensaje.css'],
    },
    {
        clave: 'prioridad', nombre: 'prioridad', nivel: 'componentes', que: 'cuánto importa una cosa, y el clic que lo cambia',
        abre: 'La prioridad se ve en la primera ranura de la fila: llena si es alta, a medias si es media, un aro si es baja y un punto si no '
            + 'tiene. Es la misma en un hilo, un proyecto o una iniciativa. Un clic en ella abre las cuatro, y elegir una basta.',
        reglas: ['Se cambia donde se ve. El ⋯ también la ofrece, con las mismas cuatro.',
            '«Ninguna» es una de las cuatro, no un valor que se quita.',
            'El menú va sin buscador, porque cuatro se leen de una vez.',
            'Donde no se cambia aquí, la señal se ve igual y el globo dice por qué.',
            'Las tareas usan otra, de P0 a P3, que llega a urgente. No se mezclan.'],
        hecho: ['senal'], archivos: ['src/componentes/prioridad.ts'],
    },
    {
        clave: 'ir-hilo', nombre: 'el hilo de una cosa', nivel: 'componentes', que: 'cómo está el hilo de una cosa, y el clic que va a él',
        abre: 'Cada proyecto, negocio, iniciativa, producto o idea tiene un hilo. Su fila lo dice con un ícono junto al nombre: abierto, dormido, '
            + 'cerrado, archivado, en otra máquina o ninguno. Un clic va a él, lo retoma o le abre uno, sin elegir la fila.',
        reglas: ['El estado va en el ícono y en su color. El tamaño es siempre el mismo.',
            'Va en la última ranura del inicio. La primera es de la prioridad.',
            'El globo dice a qué hilo va y qué va a pasar.',
            'En el teléfono su ranura es más ancha, para que el dedo no elija la fila.'],
        hecho: ['item', 'icono'], archivos: ['src/componentes/ir-hilo.ts'],
    },
    {
        clave: 'campo-editable', nombre: 'campo editable', nivel: 'componentes', que: 'un valor que se cambia donde se ve',
        abre: 'Un valor se cambia donde se lee. Nadie va a un formulario a cambiar una fecha que tiene delante. Un clic abre el editor que le corresponde '
            + 'a su tipo; al elegir queda guardado, y por unos segundos se puede deshacer.',
        reglas: ['Hay un solo editor por tipo: una lista, una persona y una fecha abren el menú; un texto y un número se escriben ahí mismo.',
            'Lo que se puede cambiar lo declara el objeto, no la pantalla.',
            'Una lista puede ser abierta: ofrece lo que ya se usa, y lo que se escribe y no está va al final, dicho como nuevo.',
            'Lo que no se cambia aquí dice por qué, o de dónde sale. En una tabla, su clic es el de la fila: la abre.',
            'El campo dice cómo va: guardando, guardado, no se guardó.'],
        hecho: ['campo', 'circulo', 'senal', 'prioridad', 'item', 'buscador', 'icono'],
        archivos: ['src/componentes/campo-editable.ts', 'src/web/campos.ts', 'src/web/campos-menu.ts', 'media/css/campo.css'],
    },
    {
        clave: 'modo-mundo', nombre: 'modo y mundo', nivel: 'componentes', que: 'qué rige la página: la actitud y la parte de la vida',
        abre: 'Dos cosas rigen la página entera. El modo es la actitud: decidir, mirar con calma, no ver nada más que la terminal. El mundo es la parte de '
            + 'la vida: el trabajo, la casa. Se dicen arriba, en dos palabras, y un clic las cambia.',
        reglas: ['El modo se distingue por su ícono; el mundo, por su color.',
            'El mundo cambia solo con su horario. Puesto a mano, dura hasta el próximo cambio.',
            'Cada mundo recuerda lo que se miraba en él: al volver, la página pasa a eso.',
            'No hay otro lugar donde se digan.'],
        hecho: ['icono', 'color', 'medida', 'accion'],
        archivos: ['src/componentes/modos-mundos.ts', 'src/componentes/mundo-mirado.ts', 'src/web/modos.ts', 'src/web/mundo.ts',
            'src/web/mundo-mirado.ts', 'media/css/modos.css'],
    },
    {
        clave: 'eleccion', nombre: 'elección', nivel: 'componentes', que: 'una grilla de opciones numeradas para elegir una',
        abre: 'Cuando se elige entre pocas cosas que conviene ver, van todas a la vista, en una grilla. Cada una lleva su número y el número la elige. Las '
            + 'líneas van de borde a borde: es un plano partido, no un conjunto de cajas.',
        reglas: ['Hasta cuatro, en una fila. Más, de a tres.', 'La de ahora está marcada.',
            'La última de una fila corta se estira, para no dejar un hueco.'],
        hecho: ['recto', 'botones'], archivos: ['src/componentes/eleccion.ts', 'src/web/eleccion.ts'],
    },
    {
        clave: 'elegir-icono', nombre: 'elegir un ícono', nivel: 'componentes', que: 'una grilla de íconos que se buscan por lo que dicen',
        abre: 'Un ícono se elige viéndolo. Van todos los que sirven para nombrar algo, cada uno con su nombre en palabras, y un buscador los filtra por lo '
            + 'que dicen: «venta» encuentra la etiqueta. Nadie tiene que saber cómo se llama en el código.',
        reglas: ['El de ahora está marcado.', 'Un clic elige y cierra. ⏎ en el buscador elige el primero.',
            'No ofrece los que dicen una acción o un estado de la página: ahí una forma ya tiene su significado.'],
        hecho: ['icono', 'buscador', 'botones', 'letra', 'color'],
        archivos: ['src/componentes/iconos-grilla.ts', 'src/web/elegir-icono.ts', 'media/css/iconos-grilla.css'],
    },
    {
        clave: 'horario', nombre: 'horario', nivel: 'componentes', que: 'la semana partida entre los mundos',
        abre: 'Una semana son siete franjas de veinticuatro horas. Cada mundo ocupa las suyas, en su color. Donde dos se pisan se ve el choque, y donde no '
            + 'hay ninguno se ve el hueco. Se corrige mirando.',
        reglas: ['Lo que se ve es el borrador: cómo quedaría si se guarda.', 'La hora de ahora es una línea en el día de hoy.',
            'La cuenta de los choques es la misma que hace el servidor.'],
        hecho: ['modo-mundo', 'botones', 'color', 'recto'], archivos: ['src/componentes/horario-editor.ts'],
    },
];
