// Los conjuntos: lo que sostiene componentes y les da lugar.

import type { Ficha, Nivel } from './tipos';

export const NIVEL: Nivel = {
    clave: 'conjuntos', nombre: 'conjuntos', que: 'lo que sostiene componentes y les da lugar',
    abre: [
        'Un conjunto da lugar. No dice nada propio: ordena lo que otros dicen. La sección junta filas, la barra junta secciones, la '
            + 'pantalla pone una barra arriba y deja libre lo demás.',
        'La hoja y la ventana se parecen y no son lo mismo. La hoja acompaña: va al lado y no tapa lo que se mira. La ventana '
            + 'interrumpe: se pone encima, pide algo y se va cuando se contesta.',
    ],
    de: 'De componentes, de algún elemento suelto y, a veces, de otro conjunto: la barra de hilos se hace de secciones.',
    puede: ['Plegarse, abrirse y cerrarse.', 'Decidir qué cede primero cuando falta ancho.'],
    no: ['Tener margen propio. El aire va dentro de cada fila, y las líneas llegan a los bordes.',
        'Llevar un marco dentro de otro. Lo que va en una ventana no trae el suyo.'],
};

export const FICHAS: Ficha[] = [
    {
        clave: 'seccion', nombre: 'sección de lista', nivel: 'conjuntos', que: 'un grupo de filas, con su cabecera y sus herramientas',
        abre: 'La sección es un grupo de filas con nombre. La cabecera dice qué grupo es y cuántas hay; un clic en ella lo pliega. Debajo van las '
            + 'herramientas, si el grupo es largo, y después las filas. Una línea arriba la separa de la anterior.',
        reglas: ['Plegada, la cabecera es lo único que queda. Se recuerda como la dejó la persona.',
            'Sin filas, una fila lo dice. Un lugar vacío sin explicación parece un error.',
            'Un submenú es una sección dentro de otra: su cabecera es una fila más, y sus filas siguen en la misma grilla.',
            'Un submenú no tiene herramientas propias: buscar y ordenar en la sección valen también para él.',
            'Hay un solo nivel de submenús.'],
        hecho: ['item', 'buscador', 'orden', 'nuevo', 'accion'], archivos: ['src/componentes/seccion.ts', 'media/css/seccion.css'],
    },
    {
        clave: 'tabla', nombre: 'tabla', nivel: 'conjuntos', que: 'una lista con columnas, que corre de lado si no caben',
        abre: 'La tabla sostiene una lista con columnas en el ancho que haya. Cada columna guarda el suyo. Si no caben todas, la tabla corre de lado: '
            + 'quedan fijos el nombre de la fila, a la izquierda, y los nombres de las columnas, arriba. Así siempre se sabe qué celda es.',
        reglas: ['Abrir algo al lado no cambia qué columnas se ven ni cuánto miden.',
            'Lo fijo nunca se lleva todo el ancho: siempre queda dónde correr.',
            'La cabecera de una sección no corre.',
            'Un repintado la deja donde estaba.',
            'En un teléfono angosto una lista de ítems no corre: van el nombre y lo principal, y lo demás en el detalle.'],
        hecho: ['encabezado', 'seccion', 'item'], archivos: ['src/componentes/tabla.ts', 'src/web/tabla.ts', 'media/css/tabla.css'],
    },
    {
        clave: 'avisos', nombre: 'franja de avisos', nivel: 'conjuntos', que: 'cómo está el sistema, en una fila',
        abre: 'La franja dice cómo está el sistema, no el trabajo. Es una fila arriba de los hilos. Cuando todo anda bien dice a qué hora se miró, y nada más. '
            + 'Cuando algo falla dice lo más grave, en su color, y cuántos avisos más hay.',
        reglas: ['Lo que espera a la persona no va aquí: tiene su lugar en táctica.',
            'Un clic abre la lista: cada aviso con sus datos en filas y sus botones al pie. Sin prosa: lo que se explica va en el globo.',
            'Sin conexión, calla todo lo que necesita conexión.',
            'Donde no hay barra a la vista, queda un punto en el botón que la abre.'],
        hecho: ['circulo', 'senal', 'accion', 'icono', 'item', 'botones'],
        archivos: ['src/componentes/franja.ts', 'src/web/franja.ts', 'src/web/avisos.ts', 'media/css/franja.css'],
    },
    {
        clave: 'pulso', nombre: 'lo hecho', nivel: 'conjuntos', que: 'lo que los agentes hicieron solos y no has visto',
        abre: 'Los agentes trabajan sin que nadie los mire. Lo hecho dice qué hicieron. Es una línea bajo la franja con lo que hay que decidir, cuántas '
            + 'cosas más y de quiénes, y una ventana que se lee por su forma: decidir, tareas, hecho y fuentes. '
            + 'Otra vista con pasadas tiene su propia línea; la de un ciclo nocturno dice lo que falló y lo que hay que corregir.',
        reglas: ['Visto, queda tenue. No desaparece.', 'Solo sube lo que vale la pena saber: lo demás queda en la historia de cada objeto.',
            'La pasada que no cambió nada ocupa una línea.',
            'No lleva prosa. Una decisión se muestra como está ahora, y un clic la contesta.',
            'Lo que esperaba de antes no se repite aquí: está en táctica.'],
        hecho: ['ventana', 'icono', 'botones', 'item', 'direccion'],
        deudas: [{ de: 'tactica', por: 'la línea de una decisión (`filaDecision`) vive en el archivo de la vista; es de la decisión' },
            { de: 'decisiones', por: 'la línea de una ya cerrada (`filaCerrada`) vive en el archivo de la pestaña; es de la decisión' }],
        archivos: ['src/componentes/pulso.ts', 'src/web/pulso.ts', 'media/css/pulso.css'],
    },
    {
        clave: 'cabecera', nombre: 'cabecera de la página', nivel: 'conjuntos', que: 'dónde estás, cuánto te queda y las puertas',
        abre: 'La cabecera contesta tres cosas en una fila. A la izquierda, dónde estás, escrito como una dirección. Al centro, cuánto falta para la '
            + 'próxima reunión. A la derecha, las puertas a lo demás. Está siempre, y nunca cambia de lugar.',
        reglas: ['Cuando falta ancho cede primero el día, después la versión y al final se corta el nombre de la pantalla.',
            'La máquina y las puertas no ceden.'],
        hecho: ['jornada', 'accion', 'icono', 'letra'], archivos: ['src/componentes/cabecera.ts', 'media/css/marco.css'],
    },
    {
        clave: 'barra', nombre: 'barra de hilos', nivel: 'conjuntos', que: 'la columna de la izquierda: todo lo que está abierto',
        abre: 'La barra es la columna de la izquierda. Lleva todo lo que está abierto, en secciones, una bajo otra, y no se va al cambiar de vista. Es el '
            + 'plano de la casa: se mira para saber adónde ir.',
        reglas: ['Todas sus filas son ítems, en una sola grilla: la prioridad, el estado, la máquina y el nombre.',
            'Un hijo va bajo su padre, corrido.', 'El archivo es un submenú de los hilos, porque un hilo archivado sigue siendo un hilo.',
            'En el teléfono ocupa la pantalla entera y es la primera vista.'],
        hecho: ['seccion', 'avisos', 'pulso', 'item', 'senal', 'prioridad', 'nuevo'],
        archivos: ['src/vistas/hilos.ts', 'src/vistas/hilos-familia.ts', 'src/vistas/hilos-vecino.ts', 'media/css/hilos.css'],
    },
    {
        clave: 'pantalla', nombre: 'pantalla', nivel: 'conjuntos', que: 'la columna de la derecha: una barra arriba y lo demás libre',
        abre: 'La pantalla llena la columna de la derecha. Arriba lleva una barra y debajo el cuerpo. La barra dice el nombre, cómo se puede mirar y qué se '
            + 'puede hacer. El cuerpo es de quien lo ocupa. Un hilo y una lista de tareas son la misma pantalla con otro cuerpo.',
        reglas: ['El nombre, las vistas y las acciones van en la barra y en ningún otro lugar.',
            'La barra no resume. Lo que la persona tiene que ver va en el cuerpo.',
            'El cuerpo no tiene margen. Sus líneas tocan la columna de al lado.',
            'Mientras telar opera una terminal por su cuenta, la barra dice solo eso.',
            'Con varias clases de cosas, la barra suma dos filas: las pestañas y, debajo, las vistas a la izquierda y las acciones a la derecha.'],
        hecho: ['accion', 'icono', 'letra', 'movimiento', 'pestanas'],
        archivos: ['src/componentes/pantalla.ts', 'src/componentes/operando.ts', 'media/css/pantalla.css'],
    },
    {
        clave: 'pie', nombre: 'el pie de lo elegido', nivel: 'conjuntos', que: 'al pie de la pantalla: qué se le hace a lo elegido',
        abre: 'Se elige arriba y se actúa abajo. El pie lleva las acciones de lo elegido, en el mismo lugar en toda '
            + 'vista que tenga algo elegido. Sin nada elegido, no hay pie. Debajo está siempre la barra de mensaje de la página, que habla de lo elegido.',
        reglas: ['Primero las acciones, después la barra de mensaje. Cada fila con su línea arriba, de borde a borde.',
            'La conversación sobre lo elegido, si la hay, se abre encima de la barra.'],
        hecho: ['casillas', 'mensaje', 'botones'], archivos: ['src/vistas/dashboard/pie-elegido.ts'],
    },
    {
        clave: 'ventana', nombre: 'ventana', nivel: 'conjuntos', que: 'lo que se abre encima, pide algo y se cierra',
        abre: 'La ventana interrumpe, y por eso pide permiso para existir. Se abre encima de todo, pide una cosa y se cierra. Es lo único de la página que '
            + 'lleva marco: el marco dice «esto está aparte». Lo que no interrumpe no es una ventana.',
        reglas: ['De arriba abajo: cabecera, campo, cuerpo y pie. Cada parte va solo si hace falta.',
            'Tres lugares: al centro, lo que pide contestar; arriba, la lista de comandos; junto al clic, el menú.',
            '⎋ y un clic afuera la cierran sin hacer nada.',
            'De ella cuelga solo la que tiene un cuerpo propio. Confirmar, elegir, ⌘K y el menú ⋯ son la ventana misma, con otras palabras.'],
        hecho: ['botones', 'buscador', 'item'],
        archivos: ['src/componentes/ventana.ts', 'src/web/ventana.ts', 'src/web/interfaz.ts', 'media/css/ventana.css'],
    },
    {
        clave: 'contestar', nombre: 'contestar', nivel: 'conjuntos', padre: 'ventana', que: 'la ventana donde se responde lo que te espera',
        abre: 'Una decisión se lee de arriba abajo: qué se decide, las opciones y, al final, lo que no es elegir. Tres secciones, una línea entre ellas. '
            + 'A la derecha, la tarea, para recordar de qué se trata; en el teléfono es una línea que se despliega. Un clic elige y otro responde, porque entre los dos cabe cambiar de idea.',
        reglas: ['Es la misma para todo lo que espera: una tarea, una decisión, un hilo.',
            'No explica: un ícono y dos palabras, y la frase entera en su globo. Lo que pesa para decidir se lee sin pasar el mouse.',
            'Siempre hay otra salida: escribir otra cosa (eso la elige, y elegir una opción no borra lo escrito) o conversarlo, al pie.',
            'Lo que se entrega (un correo, un texto corto) se corrige ahí mismo, entre lo que se decide y las opciones: lo que se ve es lo que se aprueba.',
            'Lo que no se deshace se pregunta de nuevo antes de mandarlo; si la pregunta cambió mientras la mirabas, lo dice y no manda nada.'],
        hecho: ['ventana', 'pantalla', 'circulo', 'botones', 'accion', 'campo', 'senal', 'si-no', 'item'],
        archivos: ['src/componentes/contestar.ts', 'src/componentes/entregable.ts', 'src/componentes/ficha-contestar.ts', 'src/componentes/en-linea.ts', 'media/css/contestar.css'],
        deudas: [{ de: 'tactica', por: 'lee qué vía y qué peso tiene una espera de `urgencia.ts`, que es de la vista' },
            { de: 'tarea', por: 'sus íconos de una tarea salen de `barra-tarea.ts`, que es de la vista' }],
    },
    {
        clave: 'vincular', nombre: 'vincular', nivel: 'conjuntos', padre: 'ventana', que: 'la ventana donde se ata una lectura a una nota',
        abre: 'Un vínculo es una frase: esta lectura amplía aquella nota, porque tal cosa. La ventana es esa frase, y cada parte se elige o se escribe en su '
            + 'lugar. Debajo va la nota, para que se vea a qué se está atando.',
        reglas: ['Sin porqué no hay vínculo.', 'El vínculo hecho se lee con la misma frase con que se armó.'],
        hecho: ['ventana', 'campo-editable', 'botones', 'circulo', 'item'],
        archivos: ['src/componentes/vincular.ts', 'media/css/vincular.css'],
    },
    {
        clave: 'mundos', nombre: 'ventana de mundos', nivel: 'conjuntos', padre: 'ventana', que: 'elegir en qué parte de la vida se está',
        abre: 'Cambiar de mundo es cambiar de lugar. Por eso cada mundo se muestra como un lugar, con su dibujo, su color y su horario. Se elige con su '
            + 'número. El de ahora está encendido y los demás esperan.',
        reglas: ['Lo elegido a mano dura hasta el próximo cambio del horario, y la ventana lo dice.', 'Volver al horario está al pie.'],
        hecho: ['ventana', 'eleccion', 'modo-mundo', 'circulo', 'botones'],
        archivos: ['src/componentes/mundos-ventana.ts', 'src/web/mundos-ventana.ts', 'src/componentes/partida.ts', 'src/web/partida.ts', 'src/componentes/arte.ts', 'src/componentes/arte', 'media/css/mundos.css'],
    },
    {
        clave: 'modos-ventana', nombre: 'ventana de modos', nivel: 'conjuntos', padre: 'ventana', que: 'elegir la actitud con que se mira',
        abre: 'Cada modo dice qué se verá y qué no. La ventana los pone uno bajo otro, con su ícono y su número, para que se elija sabiendo. Es hermana de la de '
            + 'mundos y se maneja con las mismas teclas.',
        hecho: ['ventana', 'eleccion', 'modo-mundo', 'circulo', 'botones'],
        archivos: ['src/componentes/modos-ventana.ts', 'src/web/modos-ventana.ts'],
    },
    {
        clave: 'ventana-modulo', nombre: 'ventana de un módulo', nivel: 'conjuntos', padre: 'ventana', que: 'lo que llegó de afuera y se contesta ahí mismo',
        abre: 'Algunas cosas llegan de afuera y no esperan. La ventana muestra lo nuevo con un poco de lo anterior, deja responder y deja aplazar. Cerrarla es '
            + 'aplazar, nunca dar por leído.',
        reglas: ['Sale sola, y por eso no toma el teclado de quien está escribiendo.', 'Cada plazo tiene su número.',
            'Lo que muestra lo escribió otra persona: va tal cual, como texto.'],
        hecho: ['ventana', 'decision', 'botones', 'campo', 'icono'],
        archivos: ['src/componentes/ventana-modulo.ts', 'src/web/ventanas.ts', 'media/css/ventanas.css'],
    },
    {
        clave: 'hoja', nombre: 'hoja', nivel: 'conjuntos', que: 'lo que acompaña, al lado de lo que se mira',
        abre: 'La hoja acompaña. Va a la derecha de un hilo o de un documento, cuenta algo sobre él y no lo tapa. Trae varias y se ve una, con sus pestañas '
            + 'arriba. Se pliega, y entonces queda una franja que dice si hay algo nuevo.',
        reglas: ['No pide nada. Lo que pide contestar va en una ventana.',
            'En un hilo son cinco: la ficha del agente, las notas, los comentarios, los códigos y el contexto.',
            'En el teléfono no cabe al lado, y no está. Las notas se abren en una ventana.'],
        hecho: ['pestanas', 'item', 'tarjeta', 'buscador', 'botones', 'pantalla'],
        archivos: ['src/web/lado.ts', 'src/web/notas-hilo.ts', 'src/web/codigos.ts'],
    },
    {
        clave: 'contexto', nombre: 'hoja «contexto»', nivel: 'conjuntos', padre: 'hoja', que: 'lo que carga la conversación de un agente',
        abre: 'Un agente lleva un peso, y conviene saber de qué está hecho. La hoja lo muestra como un total y sus partes: lo que traía, lo que leyó, lo que se '
            + 'repite y lo conversado. Un clic abre una parte y dice qué archivos son.',
        hecho: ['partes', 'item', 'pestanas', 'hoja'], archivos: ['src/web/carga.ts'],
    },
    {
        clave: 'comentarios-respuestas', nombre: 'hoja «comentarios»', nivel: 'conjuntos', padre: 'hoja', que: 'lo que le comentaste a un agente, y si ya le llegó',
        abre: 'Un comentario sobre una respuesta no sale solo. Espera al próximo mensaje de la persona y va con él. La hoja dice cuáles esperan y cuáles '
            + 'llegaron. Nada se manda a escondidas.',
        hecho: ['hoja', 'campo', 'accion', 'botones'], archivos: ['src/web/respuestas.ts'],
    },
    {
        clave: 'dormido', nombre: 'estado sin contenido', nivel: 'conjuntos', que: 'lo que va donde no hay terminal ni documento que mostrar',
        abre: 'A veces no hay qué mostrar: el agente duerme, la máquina no contesta, el archivo no está. El lugar no se deja en blanco. De fondo, un dibujo '
            + 'quieto o lento; encima, una ventana con lo que pasó, por qué y qué se puede hacer.',
        reglas: ['Primero lo que pasa, después el porqué, al pie lo que se hace. ⏎ hace lo primero.',
            'Cada caso se distingue por su ícono y su tinta, nunca por tamaño.',
            'Una terminal que falta no grita: el borde es el de siempre y el ícono lleva la tinta de la alerta, tenue.',
            'El nombre se corta si no cabe. El motivo, nunca.'],
        hecho: ['ventana', 'movimiento', 'circulo', 'senal', 'item', 'botones'],
        archivos: ['src/componentes/estado-terminal.ts', 'src/componentes/dormido.ts', 'src/componentes/estado-documento.ts',
            'src/web/dormido.ts', 'src/web/terminal-falla.ts', 'media/css/estado-terminal.css', 'media/css/dormido.css'],
    },
];
