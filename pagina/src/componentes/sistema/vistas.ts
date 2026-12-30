// Las vistas: lo que la persona abre. Es el inventario de las que la página tiene: una por cada pantalla del dashboard, más el
// hilo, el documento y el objeto.

import type { Ficha, Nivel } from './tipos';

export const NIVEL: Nivel = {
    clave: 'vistas', nombre: 'vistas', que: 'lo que la persona abre, cada una para contestar una pregunta',
    abre: [
        'Una vista contesta una pregunta. Qué hago ahora, en qué estamos, qué me deben. La pregunta es de la persona y es lo único que '
            + 'justifica la vista. Si dos contestan la misma, sobra una.',
        'Se hace de conjuntos, y casi no dibuja nada suyo. Quien conoce una conoce todas: la barra está arriba, las filas debajo y lo elegido '
            + 'al lado o al pie.',
    ],
    de: 'De conjuntos, y de componentes puestos directamente en el cuerpo de su pantalla.',
    puede: ['Leer datos. Es el único nivel que lo hace.', 'Ordenar lo que muestra por lo que importa.', 'Encargar, abrir y guardar.'],
    no: ['Inventar una pieza. Si la necesita, la pieza se hace en su nivel y tiene su página.', 'Repetir lo que otra vista ya dice.'],
};

export const FICHAS: Ficha[] = [
    {
        clave: 'tactica', nombre: 'táctica', nivel: 'vistas', que: 'la vista de partida: lo que hay que decidir y lo que hay que hacer',
        pregunta: '¿Qué hago ahora?',
        abre: 'Táctica es donde se entra. Arriba, lo que está pasando: la reunión, el bloque, el rato libre. Debajo, a un lado lo que hay que decidir y al '
            + 'otro lo que hay que hacer. Lo demás existe, y el pie dice cuánto es y dónde está.',
        reglas: ['Cada cosa dice por qué está donde está: «espera el colegio», «vence el viernes».',
            'El rojo es de una fecha dura y de una persona que espera hoy. De nadie más.',
            'De lo que hay que decidir se ven las tres primeras, una línea cada una. Decidir pide abrirla: desde la línea no se contesta.',
            'Lo contestado que el agente aún no aplica queda a la vista, con la hora de su próxima pasada.'],
        hecho: ['pantalla', 'contestar', 'decision', 'tarjeta', 'item', 'fila-tarea', 'senal', 'calendario'],
        archivos: ['src/vistas/dashboard/tactica.ts', 'src/vistas/dashboard/urgencia.ts', 'src/componentes/tactica.ts', 'media/css/tactica.css'],
    },
    {
        clave: 'decisiones', nombre: 'decisiones', nivel: 'vistas', que: 'todo lo que espera a la persona y es elegir',
        pregunta: '¿Qué tengo que decidir, y qué pasó con lo que decidí?',
        abre: 'Una decisión detiene un trabajo hasta que se contesta. Aquí están todas, una línea cada una, y al abrir una está lo que hace falta para '
            + 'elegir. Debajo, cómo terminaron las de la última semana.',
        reglas: ['Primero la fecha dura, después el peso y después la que espera hace más.',
            'La línea dice por qué es de ella y qué tarea detiene. Una de antes, sin tarea o sin contexto, también está, y lo dice.',
            'La que ya se resolvió conversando se retira de un clic, con su motivo. Eso no es contestarla.',
            'Lo que un módulo quiere que se mire va arriba, en una línea: no es una decisión.'],
        hecho: ['pantalla', 'contestar', 'item', 'circulo', 'tactica'],
        archivos: ['src/vistas/dashboard/decisiones.ts', 'src/componentes/decisiones.ts'],
    },
    {
        clave: 'tareas', nombre: 'tareas', nivel: 'vistas', que: 'todas las de la persona en una tabla, de la más importante a la menos',
        pregunta: '¿Qué tengo pendiente, y qué va primero?',
        abre: 'Es una tabla: una fila por tarea y una columna por dato, sin tope. Un clic en el nombre de una columna ordena por ella, y un clic en una celda cambia ese dato. '
            + 'Un clic en el nombre abre la tarea al lado. Se elige una, y al pie aparece lo que se le puede hacer y a quién escribirle.',
        reglas: ['Agrupar no es ordenar: parte la tabla en secciones que se pliegan (unidad, responsable, clase o revisión), y adentro de cada una rige la columna.',
            'La que no está a la vista se cuenta, y se dice por qué.',
            'Con la tarea abierta al lado, las columnas miden lo mismo y la tabla corre de lado: quedan fijos el nombre y los íconos de la fila.',
            'Un proyecto activo sin un paso con fecha es un «hueco», y un hito cercano dice quién lo prepara o «sin preparar».',
            'En el teléfono, el nombre arriba y los datos debajo, sin columnas.'],
        hecho: ['pantalla', 'buscador', 'orden', 'filtros', 'tabla', 'seccion', 'tarjeta', 'item', 'fila-tarea', 'pie', 'casillas', 'tarea', 'circulo', 'encabezado', 'senal'],
        archivos: ['src/vistas/dashboard/lista-tareas.ts', 'src/vistas/dashboard/campos-tareas.ts', 'src/vistas/dashboard/celdas-tarea.ts',
            'src/vistas/dashboard/tareas-sueltas.ts'],
    },
    {
        clave: 'tarea', nombre: 'la ficha de una tarea', nivel: 'vistas', padre: 'tareas', que: 'una tarea entera, con su historia',
        pregunta: '¿De qué se trata esta tarea y cómo llegó hasta aquí?',
        abre: 'La ficha es la tarea entera. Su título, sus datos, que se cambian donde se ven, lo que se sabe de ella y lo que le ha pasado. Se llega desde '
            + 'cualquier lista y se vuelve a esa misma lista.',
        hecho: ['tecla', 'pantalla', 'campo-editable', 'fila-tarea', 'botones', 'fuente'],
        archivos: ['src/vistas/dashboard/tareas.ts', 'src/vistas/dashboard/barra-tarea.ts'],
    },
    {
        clave: 'esperando', nombre: 'esperando', nivel: 'vistas', padre: 'tareas', que: 'lo que otros deben, por persona',
        pregunta: '¿Qué me deben, y quién?',
        abre: 'Lo que se espera de otros se ordena por persona, porque se cobra por persona. Es la tabla de tareas, con una sección por '
            + 'persona; suma hace cuánto la tiene otro y, bajo el nombre, lo último que pasó.',
        reglas: ['Sale de las tareas. No hay otra lista de compromisos.', 'Buscando o filtrando se abren las personas con algo que calza, aunque estén plegadas.'],
        hecho: ['pantalla', 'seccion', 'buscador', 'filtros', 'tabla', 'item', 'fila-tarea', 'campo-editable', 'tareas', 'tarea'], archivos: ['src/vistas/dashboard/esperando.ts'],
    },
    {
        clave: 'rutinas', nombre: 'rutinas', nivel: 'vistas', padre: 'tareas', que: 'lo que se repite, y si se hizo',
        pregunta: '¿Qué se me está quedando de lo que se repite?',
        abre: 'Una rutina se cumple o no se cumple, y la prueba está en otra parte: un archivo, una línea, una tarea cerrada. La vista busca esa prueba en vez de '
            + 'preguntarle a la persona, y pone cada una en la sección de su estado.',
        reglas: ['El estado se calcula al leerla. No se guarda.', 'Lo que otro no hizo se ve, y no se cuenta como atraso propio.',
            'Una que se saltó, con su razón, no se ve como una hecha.', 'Si su prueba no se puede mirar, lo dice. No la da por atrasada.'],
        hecho: ['pantalla', 'seccion', 'buscador', 'filtros', 'item', 'senal', 'circulo'], archivos: ['src/vistas/dashboard/rutinas.ts', 'src/componentes/rutinas.ts'],
    },
    {
        clave: 'barrido', nombre: 'barrido', nivel: 'vistas', padre: 'tareas', que: 'si los agentes revisaron hoy todas sus tareas',
        pregunta: '¿Hay algo que ningún agente está mirando?',
        abre: 'Cada agente revisa todas sus tareas al menos una vez al día, y cada revisión termina en algo: avanzó, hoy no hay nada que hacer, o le planteó una '
            + 'decisión a la persona. La vista cuenta cuántas lleva cada uno y muestra primero la que hace más que nadie revisa.',
        reglas: ['Una revisión sin desenlace no cuenta.', 'Lo que falta se lee junto a los turnos que quedan hoy.', 'Aquí no se revisa nada. Se mira, y un clic abre la ficha.'],
        hecho: ['pantalla', 'seccion', 'buscador', 'item', 'senal', 'circulo'], archivos: ['src/vistas/dashboard/barrido.ts', 'src/componentes/barrido.ts'],
    },
    {
        clave: 'proyectos', nombre: 'proyectos', nivel: 'vistas', que: 'los proyectos por cómo van, y el elegido al lado',
        pregunta: '¿En qué estamos?',
        abre: 'A la izquierda, los proyectos, en secciones según cómo van. A la derecha, el elegido: primero cómo va y después lo demás. Un círculo en cada '
            + 'fila dice cuánto avanzó, y un color dice que algo no cuadra.',
        reglas: ['El estado lo dice su documento o su plazo. La vista no lo inventa.',
            'Donde dos fuentes se contradicen, la fila lo marca.',
            'Los negocios y las iniciativas usan la misma lista, con sus propias secciones.'],
        hecho: ['pantalla', 'seccion', 'tabla', 'buscador', 'filtros', 'orden', 'item', 'encabezado', 'pestanas', 'campo-editable', 'prioridad', 'ir-hilo', 'fila-tarea', 'pie', 'senal', 'circulo', 'tareas', 'tarea', 'tactica', 'modo-mundo'],
        archivos: ['src/vistas/dashboard/proyectos.ts', 'src/vistas/dashboard/iniciativas.ts', 'src/vistas/dashboard/negocios.ts',
            'src/vistas/dashboard/columnas-proyecto.ts', 'src/vistas/dashboard/campos-grupo.ts', 'src/vistas/dashboard/filtros-proyecto.ts',
            'src/vistas/dashboard/elegir-lista.ts', 'src/vistas/dashboard/plazo-proyecto.ts', 'src/vistas/dashboard/prioridad-unidad.ts', 'src/vistas/dashboard/hilo-unidad.ts', 'media/css/proyectos.css'],
    },
    {
        clave: 'calendario', nombre: 'calendario', nivel: 'vistas', que: 'el día y la semana, con el plan encima',
        pregunta: '¿En qué se va mi tiempo?',
        abre: 'El calendario separa lo que no se mueve de lo que uno se reservó. Una cita con otros va llena; un bloque propio, rayado; la rutina, apenas una '
            + 'línea. La semana suma arriba cuánto se va en cada cosa y cuánto queda libre.',
        reglas: ['El día y la semana son dos vistas de lo mismo, en la barra.', 'Una cita sin aceptar va solo con su borde.'],
        hecho: ['tecla', 'pantalla', 'color', 'recto', 'direccion'],
        archivos: ['src/vistas/dashboard/plan.ts', 'src/vistas/dashboard/semana.ts', 'src/vistas/dashboard/clases.ts', 'media/css/plan.css'],
    },
    {
        clave: 'todo', nombre: 'todo', nivel: 'vistas', que: 'cada fuente entera, y un buscador sobre todas',
        pregunta: '¿Dónde está lo que busco?',
        abre: 'Todo es la vista sin filtros ni topes. Nunca es la de partida y siempre está a un paso. Sin buscar, muestra cada fuente con su cuenta; '
            + 'buscando, lo hallado en cada una. Con un mundo puesto, solo lo suyo.',
        reglas: ['Lo de otro mundo no se ve ni se cuenta: para verlo, ambos.', 'Lo que no se pudo clasificar se ve siempre, con su marca.'],
        hecho: ['pantalla', 'buscador', 'filtros', 'item', 'senal', 'modo-mundo', 'tactica'],
        archivos: ['src/vistas/dashboard/todo.ts', 'src/componentes/todo.ts'],
    },
    {
        clave: 'agentes', nombre: 'agentes', nivel: 'vistas', que: 'cada agente residente: qué hace, cuánto carga y qué tiene encargado',
        pregunta: '¿Qué están haciendo mis agentes?',
        abre: 'Cada agente residente es un bloque: si está, qué hace, cuánto pesa su conversación y qué tiene encargado. Desde aquí se le encarga algo, se le '
            + 'cancela o se va a su hilo.',
        reglas: ['Todavía dibuja a mano la cabecera y el bloque de cada agente. Le falta la tarjeta.'],
        hecho: ['pantalla', 'senal', 'botones'], archivos: ['src/vistas/dashboard/agentes.ts'],
    },
    {
        clave: 'bandeja', nombre: 'la bandeja del equipo', nivel: 'vistas', que: 'lo que otras personas piden, por aceptar',
        pregunta: '¿Qué me pide el equipo?',
        abre: 'Lo que pide otra persona no entra solo a las tareas. Llega a la bandeja, con quién lo pide y por qué, y ahí se acepta, se rechaza o se dice que ya '
            + 'existía. Quien lo pidió ve la respuesta.',
        reglas: ['Todavía dibuja a mano sus filas, y lleva «volver» en palabras. Le faltan el ítem y el «volver» de la barra.'],
        hecho: ['pantalla', 'accion'], archivos: ['src/vistas/dashboard/equipo.ts'],
    },
    {
        clave: 'fuente', nombre: 'una fuente', nivel: 'vistas', que: 'lo que trae una fuente: el correo, las lecturas',
        pregunta: '¿Qué llegó?',
        abre: 'Una fuente trae cosas de afuera. A la izquierda va la lista y a la derecha lo que se lee, de modo que pasar a la siguiente no hace perder el lugar. '
            + 'Una lectura se dibuja para leerla con calma; un correo, para despacharlo.',
        reglas: ['La lista sigue a la vista mientras se lee. En el teléfono, una u otra.',
            'Lo que nació de una cosa, como una tarea, va al pie de ella.'],
        hecho: ['pantalla', 'seccion', 'buscador', 'tarjeta', 'item', 'senal', 'vincular', 'ventana', 'fila-tarea', 'pie', 'circulo', 'app'],
        archivos: ['src/vistas/dashboard/bloques.ts', 'src/vistas/dashboard/leer.ts', 'src/vistas/dashboard/relaciones.ts',
            'src/vistas/dashboard/vincular.ts', 'media/css/leer.css'],
    },
    {
        clave: 'app', nombre: 'una app', nivel: 'vistas', que: 'la página de una sección o de un módulo',
        pregunta: '¿Qué dice este módulo?',
        abre: 'Un módulo trae su propia página y telar le presta la casa: la barra, los colores del tema y las medidas. El cuerpo es suyo, de borde a borde. Su '
            + 'nombre no lo escribe él, porque ya está en la barra.',
        reglas: ['Si necesita pestañas, buscador, filtros u orden, pide los de la página.'],
        hecho: ['pantalla'], archivos: ['src/vistas/dashboard/secciones.ts', 'src/vistas/dashboard/pagina.ts', 'media/css/lienzo.css'],
    },
    {
        clave: 'hilo', nombre: 'un hilo', nivel: 'vistas', que: 'una conversación con un agente, mirada de tres maneras',
        pregunta: '¿En qué va este trabajo?',
        abre: 'Un hilo es un trabajo con un agente, y se mira de tres maneras. La terminal, para trabajar en él. La lectura, para leer su respuesta con calma. La '
            + 'conversación, para contestarle desde el teléfono. Es el mismo hilo: cambia la mirada.',
        reglas: ['Las tres van como íconos en la barra.', 'A la derecha, la hoja dice quién es el agente y qué carga.',
            'Si no hay terminal que mostrar, va un estado sin contenido.'],
        hecho: ['pantalla', 'hoja', 'dormido', 'botones', 'circulo', 'campo', 'color'],
        archivos: ['src/web/vistas-hilo.ts', 'src/web/terminal.ts', 'src/web/lectura.ts', 'src/web/conversacion.ts', 'src/web/pregunta.ts',
            'media/css/terminal.css', 'media/css/lectura.css', 'media/css/conversacion.css'],
    },
    {
        clave: 'documento', nombre: 'un documento', nivel: 'vistas', que: 'un archivo, para leerlo, comentarlo y editarlo',
        pregunta: '¿Qué dice este archivo?',
        abre: 'Un documento se abre encima de lo que se miraba, porque se lee y se vuelve. Es una ventana del alto de la pantalla, con su barra. Al lado van los '
            + 'comentarios y con qué se relaciona. Se corrige ahí mismo.',
        reglas: ['En su propia pestaña es la misma vista, a todo el ancho.', 'Seleccionar un tramo ofrece comentarlo.',
            'Mientras se edita, ningún atajo de la página corre.'],
        hecho: ['ventana', 'pantalla', 'pestanas', 'hoja', 'dormido', 'botones', 'campo', 'direccion'],
        archivos: ['src/web/carpeta.ts', 'src/web/documento-lado.ts', 'src/web/comentarios.ts', 'src/web/editar.ts',
            'media/css/documento.css', 'media/css/comentarios.css'],
    },
    {
        clave: 'objeto', nombre: 'un objeto', nivel: 'vistas', que: 'cualquier cosa con dirección que no tiene vista propia',
        pregunta: '¿Qué es esto y qué puedo hacerle?',
        abre: 'Toda cosa de telar tiene dirección, y toda dirección se puede abrir. La que no tiene vista propia se abre en esta: su título, sus campos, sus enlaces '
            + 'y sus acciones. Es sobria porque sirve para cualquiera.',
        reglas: ['Todavía va en un recuadro y con «volver» en palabras. Le falta la barra de la pantalla.'],
        hecho: ['botones', 'accion'], archivos: ['src/web/objeto.ts', 'media/css/objeto.css'],
    },
    {
        clave: 'configuracion', nombre: 'configuración', nivel: 'vistas', que: 'lo que la persona decide sobre su telar',
        pregunta: '¿Cómo quiero que se comporte?',
        abre: 'La configuración se escribe en un archivo, y esta vista lo escribe. A la izquierda van los asuntos; a la derecha, el elegido. Casi todo se '
            + 'escribe al tocarlo. Lo que se arma de a poco, como un horario o un tema, se ve como quedará antes de guardarlo.',
        reglas: ['Los asuntos son una lista, no pestañas: son más de diez. En el teléfono la lista va sola, y al entrar a uno «‹» vuelve.',
            'Un sí o no se marca, una entre pocas se señala, un valor se cambia donde se ve. Una ventana solo pide el nombre de lo que nace.'],
        hecho: ['pantalla', 'proyectos', 'buscador', 'pestanas', 'seccion', 'si-no', 'elegir-una', 'horario', 'modo-mundo', 'mundos', 'senal', 'circulo', 'botones', 'item', 'color', 'accion', 'nuevo', 'campo', 'elegir-icono'],
        archivos: ['src/vistas/dashboard/config', 'media/css/configuracion.css', 'media/css/periodicos.css'],
    },
];
