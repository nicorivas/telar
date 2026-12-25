# Principios

Este documento dice qué cree telar y por qué. Es el manifiesto de una manera de trabajar en que una persona dirige a
varios agentes que trabajan a la vez. Cada principio lleva el mecanismo con que telar lo cumple, porque un principio
sin mecanismo es una intención. Cómo está hecho telar está en [arquitectura.md](arquitectura.md); cómo se dibuja, en
la [gramática visual](../pagina/src/componentes/gramatica.ts).

Es un documento vivo. Cambia cuando una decisión lo contradice o lo amplía, en el mismo cambio que la toma. Lo que se
resuelve de «Lo que todavía no cumple» y de «Preguntas abiertas» se borra en el commit que lo resuelve.

## Una manera de trabajar

Abro la página en la mañana. Un agente terminó de noche una rama y dejó escrito qué hizo. Otro preparó las respuestas
a unos correos y espera que las apruebe. Un tercero tiene una pregunta. En cada hilo algo avanzó sin mí. Lo único que
no avanzó es lo que tengo que pensar yo.

Hasta hace poco, el cuello de botella del trabajo intelectual estaba en hacer: escribir el informe, el programa, la
carta. Con agentes, hacer se multiplica. Una persona puede tener diez trabajos en marcha, cada uno con un agente que no
se cansa. Lo que no se multiplica es la persona.

Herbert Simon lo vio en 1971, mucho antes de los agentes. Las personas atienden una sola cosa por vez, escribió, y esa
es otra manera de decir que la atención es escasa. La información consume la atención de quien la recibe, así que la
abundancia de información produce pobreza de atención. Cada agente es una fuente más de esa abundancia. Produce
propuestas, preguntas y trabajo terminado que alguien tiene que mirar. Diez agentes producen diez veces eso. La persona
sigue siendo una.

Una herramienta para dirigir agentes puede servir para hacer más cosas o para hacer las correctas: las que llevan a
cumplir un propósito. telar está hecho para lo segundo. Producir efectos cuesta casi nada. Producir los que sirven
exige saber para qué, y criterio, que se ejerce con atención.

telar empezó en junio de 2026 como un programa llamado flow, con una sola promesa: que un reinicio del computador no
hiciera perder el flow a quien trabajaba con varias terminales abiertas. Lo valioso, ya entonces, era que cada pestaña
fuera una conversación con un agente. Los seis principios de abajo extienden esa promesa a una persona con muchos
agentes.

## 1. El foco

**La atención de la persona es lo escaso. telar existe para cuidarla.**

Creo que en esta era el valor lo agrega el trabajo profundo: las horas de concentración en que una persona entiende un
problema, decide qué vale la pena y escribe lo que solo ella puede escribir. Cal Newport lo llama *deep work*. Sostiene
que esa capacidad se vuelve más rara justo cuando se vuelve más valiosa. Los agentes empujan en la misma dirección. Lo
que se puede hacer sin concentrarse, un agente lo hace cada vez mejor. A la persona le queda lo que pide
concentración.

Mihaly Csikszentmihalyi estudió la experiencia óptima, que llamó flow: una concentración tan completa que la persona se
olvida de sí misma y del reloj. Aparece cuando la tarea tiene metas claras, da retroalimentación inmediata y deja
concentrarse. Una conversación con un agente sobre un problema trae las dos primeras de fábrica. El encargo dice qué es
«listo»; el agente contesta en segundos. La tercera es la que falla cuando hay diez agentes. Cada uno que termina,
pregunta o se cae tira de la atención hacia otro lado. telar se ocupa de esa tercera condición.

En el código de telar, `atencion` es lo que un agente dice de sí mismo: `trabajando`, `espera`, `termino`. Cada uno de
esos estados es un pedido sobre la atención de la persona, y telar hace que el pedido espere a que ella mire. Simone
Weil describió la atención como un pensamiento suspendido, disponible, a la espera de su objeto. Esa disponibilidad la
pone la persona. telar se limita a quitarle lo que interrumpe.

**El mecanismo.**

- Lo que un agente pide queda como un estado en la barra de hilos, un círculo que espera. No suena, no salta y no
  llega al teléfono: los avisos al celular se descartaron, por ahora, en octubre de 2026. Un hilo que terminó y nadie
  vio sigue diciendo «te espera» hasta que alguien lo mira. Visto, su lugar queda vacío, porque ya no tiene nada que
  decir. El de una tarea de una vez, si se lo declara efímero, ni eso: cuando terminó y no le queda nada pendiente se
  cierra solo y pasa al archivo, sin avisar a nadie.
- La mayor parte de lo que decide un agente no vale la atención de la persona, ni para enterarse. Queda en la historia
  de lo que tocó, por si alguien va a mirar. A «lo hecho», una línea bajo los avisos, sube solo lo que cambia algo que ella
  usa o lo que tiene peso aunque se deshaga, venga del agente que venga, con quién lo hizo, por qué y cómo se deshace. Lo
  elige el agente con ese criterio. Un registro que lo dijera todo sería otra bandeja que revisar.
- El modo foco (⌥⇧F) deja solo la terminal, al centro, sin barra ni cabecera. De los avisos deja pasar los urgentes.
  Los mundos separan el trabajo de lo personal, cada uno con su horario, y la página muestra lo del mundo que rige.
- La lista de tareas ordenada por proyecto va en secciones que se pliegan, y un clic deja abierto un solo proyecto. Los
  demás quedan en su nombre y su cuenta: se sabe que están, sin leerlos. Ahí mismo se ve lo que falta y nadie escribió: un
  proyecto activo sin ningún paso con fecha es un «hueco», y un hito cercano sin tarea que lo prepare lo dice. No es otra lista
  ni un aviso, y no se cuenta entre lo vencido: se ve cuando se mira por proyecto o por clase.
- Lo que nace del ritmo de un proyecto no compite con lo que pide la mano. La lista ordenada por clase los separa: las mías, las
  de un agente, las de cadencia, las de otros y los huecos. Es un orden que se elige.
- La pestaña de tareas abre en lo que pide el criterio de la persona: lo que solo ella puede mover y los cierres que alguien
  dedujo y nadie comprobó. Lo que está mal en cada proyecto (vencido, sin dueño, sin próxima acción) queda debajo, plegado, con
  su cuenta. Lo que va en orden no sale: está en la lista entera, a un clic. Ahí rigen los filtros que dicen de qué parte del
  trabajo se mira (el mundo, el área y el estado del proyecto) y no los que eligen entre las tareas: enfocarse en un área no es
  dejar de ver lo que está mal en ella.
- Los agentes reciben la misma protección. Un mensaje para un agente que trabaja espera a que termine su turno. Uno en
  modo `aviso` ni siquiera lo despierta. Lo que no necesita a nadie puede esperar a la noche: la librería de
  componentes de la página se trabajó así, de madrugada y en su rama, sin preguntar nada y dejando escrito lo hecho
  para revisarlo de día.

## 2. Quién decide

**Los agentes preparan y recuerdan. La persona decide y conversa.**

Un modelo maneja representaciones: redacta, compara, propone. Lo que no lleva es un fin. Para qué es el trabajo, qué
está en juego y a quién le pasa algo si sale mal lo lleva la persona. Por eso decide ella. Decidir pide más que
apretar «aprobar». Steven Shaw y Gideon Nave midieron lo que llaman rendición cognitiva: la gente adopta lo que propone
una IA casi sin revisarlo. Su confianza sube incluso cuando la IA se equivoca. Decidir bien pide atención.

Conversar es la otra mitad. Humberto Maturana y Francisco Varela escribieron que todo hacer es conocer y todo conocer
es hacer. Una persona que solo aprueba deja de hacer. Con el tiempo deja de saber qué aprueba. Conversar con un agente
sobre un problema la mantiene dentro del material, y ahí ocurre el trabajo profundo del primer principio.

La meta es que la persona no tenga que hacer: que piense y decida. De esto salen tres disciplinas.

- **El agente no pregunta lo que puede decidir.** Si es de su oficio y se puede deshacer, lo hace y lo anota. Una decisión
  es de la persona solo por uno de estos motivos: sale a otras personas, es irreversible, compromete dinero o su palabra,
  afecta algo de otra persona, o requiere su criterio (un propósito, una prioridad, una preferencia).
- **Lo que le llega está listo para decidirse.** Trae qué pasa, por qué es suyo, qué cambia con cada opción, cuál
  recomienda el agente y por qué, y qué mirar. Una pregunta sin contexto le devuelve a la persona el trabajo de juntarlo,
  que es lo que el agente sabe hacer.
- **Lo que no se le puede quitar se nombra.** Una tarea queda en manos de la persona solo si algo impide que la haga un
  agente: un acceso, una presencia, una firma, un pago, alguien que solo la acepta a ella, una herramienta que falta. Ese
  impedimento queda escrito, porque es la lista de lo que falta automatizar. En un repositorio de equipo, el
  repositorio declara a quiénes se aplica (`solo_con_impedimento`); los demás pueden tener trabajo propio sin decir por qué
  no lo hace un agente.

**El mecanismo.**

- telar escribe y la persona envía. `telar mensaje tarea:T84 --escribir` deja la frase en la entrada del agente sin mandarla:
  apretar Enter es de ella. Un agente no le escribe a otra persona ni abre un hilo sin que la suya lo apruebe: la orden
  lleva entonces una bandera aparte, que su motor le muestra a ella (`telar --otra-persona mensaje …`). Lo que sale a otras personas, como un WhatsApp, queda como borrador que ella aprueba en la página.
  Al agente se le dice que nunca lo apruebe él, y telar no le cree si dice que es ella: quién contesta (`por`) lo fija
  telar, de su entorno, nunca lo que diga el agente; un módulo puede negarle lo que solo la persona aprueba. Lo que ella
  comenta de las respuestas de un agente (en la conversación, ⌥C, o la lectura, ⌥L) tampoco sale solo: le llega con el
  próximo mensaje que ella escribe, nunca con lo que teclea telar.
- Un clic de la persona ya es su decisión. El visor abre el archivo que ella pide, también fuera de la raíz, sin
  pedirle que apruebe otra vez: la página ya le da una terminal, y un permiso que no protege nada solo gasta
  atención. Se niega lo que ningún clic debe destapar en una pantalla, las llaves, y escribir sigue siendo solo bajo
  la raíz, salvo el texto que una decisión le trae para corregir, si está en un repositorio suyo.
- El contexto que telar le da a cada agente trae la regla entera: lo que pide otro hilo, si es de su oficio y se puede
  deshacer, se hace sin consultar; lo que sale al mundo, lo irreversible y lo de otra persona se consulta. Lo que sí
  necesita a la persona es una decisión.
- Una tarea es un trabajo con un resultado; una decisión es una elección que detiene un trabajo. Por eso toda decisión
  cuelga de una tarea (`telar decisiones nueva … --sobre tarea:T84`), y la tarea la espera. telar no acepta una decisión sin
  tarea ni sin su contexto entero: dice qué falta y con qué orden se agrega. Si la persona está conversando con el agente, él
  se la dice además en su respuesta, con su dirección. La respuesta de ella queda en la historia de la tarea y despierta a
  quien la trabaja. Si nadie contesta a tiempo, no se elige nada: vuelve al agente que preguntó. Si la tarea se cierra, sus
  decisiones se retiran.
- `telar esperas` junta todo lo que espera a la persona, y todo se contesta con un solo verbo. Sus decisiones están en la
  pestaña «decisiones», una línea cada una: qué se elige, por qué es suya, qué tarea detiene. Desde la línea no se contesta.
  Un botón al lado del título invita a apretar sin leer, y decidir bien pide abrirla y ver el contexto.
- Lo que se entrega se corrige donde se decide. Si la decisión es enviar un correo o un texto, ahí mismo está, para leerlo y
  cambiarlo. Pedirle a un agente que mueva una coma cuesta otra vuelta y otra decisión, y lo que ella escribe con su mano no
  hay que adivinarlo. Aprueba lo que tiene a la vista: si después cambia, no sale.
- «Decisión» nombra una sola cosa: lo que espera a la persona. Lo que un módulo guarda de las ya tomadas son «decisiones del
  registro», y una contestada solo entra ahí si ella lo pide.
- La persona contesta donde le acomoda, y muchas veces es conversando. Si eligió una opción, el agente la anota con sus
  palabras (`telar decisiones anotar`), a nombre de él: eso registra y cierra, y nunca vale como que ella aprobó un envío. Si
  no es claro cuál eligió, le pregunta. Si se resolvió de otra forma, la retira. Ella también puede retirarla, con «ya no
  aplica». Eso no es decir que no debieron preguntarle: son dos lecciones distintas y no se mezclan.
- La persona corrige qué le preguntan. Cada decisión recibe además lo que ella piensa de cómo se la plantearon: que no
  debieron preguntarle, que faltó contexto. Queda en la decisión y en un documento de criterios que lee cada agente desde su
  próxima sesión. Así la misma corrección no se hace dos veces.
- Un freno no es una decisión. Lo que un agente puede hacer no depende de cuántos mensajes lleva una conversación, así que
  la autoridad no lleva tope. El costo y los bucles sí: los mensajes entre hilos se cortan cuando dan vueltas sin avance
  (`telar.cadenas`). Lo cortado vuelve al hilo que lo empezó, que tiene el contexto, y a la persona le aparece como aviso.

## 3. El lugar

**Cada trabajo tiene un lugar que lo recuerda.**

Varios agentes en paralelo funcionan si cada trabajo se puede separar de los demás: un hilo, una carpeta, un dueño.
Pasar de un trabajo a otro cuesta. Sophie Leroy lo llamó residuo de atención: parte de la mente se queda en la tarea
anterior, sobre todo si quedó sin terminar. Con Theresa Glomb encontró después que anotar dónde quedó uno y cómo sigue
reduce ese residuo.

Francisco Varela miró el mismo cambio desde el otro lado. Para él, cada situación trae su disposición a actuar, una
microidentidad con su micromundo, y los quiebres entre un micromundo y otro son la fuente de lo creativo de la
cognición. Las dos cosas pueden ser ciertas. Un cambio que la persona elige puede abrir algo nuevo. Uno que le impone
un aviso deja residuo.

Los agentes olvidan por otra razón. Cada conversación tiene un tope. Un agente que empieza de nuevo sabe solo lo que
está escrito. El mismo acto sirve a los dos: escribir dónde quedó un trabajo le despeja la cabeza a la persona y le
permite al agente seguir mañana. La memoria del trabajo vive en sus archivos. La cabeza de la persona y la conversación
del agente son lugares de paso.

**El mecanismo.**

- Un hilo es una terminal, una carpeta y lo que esa carpeta dice de sí misma. Qué es un proyecto lo declara el
  repositorio, en `.telar/perfil.yaml`; telar lo lee y no lo decide. Lo que telar deriva (`~/.local/state/telar`) se
  puede borrar sin perder nada. Lo que escribe la persona y no está en otro archivo no es derivado: un comentario
  sobre una respuesta del agente que todavía no le llega vive en `~/.local/share/telar/respuestas`, no en el estado.
- `/relevo` deja escrito en qué iba un hilo, en el `HANDOFF.md` de su carpeta. La conversación nueva lo lee sola. Un
  hilo quieto se duerme: su agente se cierra, su ventana queda en la lista y despertarlo retoma la conversación. Cada
  hilo tiene un solo dueño, la máquina donde corre. Un hijo que programa trabaja en su propia rama y su propia carpeta.

## 4. Lo que se ve

**Nada se adivina y nada se esconde.**

Dirigir exige ver. Si la persona no puede ver qué hizo un agente, le quedan dos salidas que cuestan atención: confiar a
ciegas y pagar los errores, o vigilar todo el tiempo. Lo que muestra cómo funciona abre una tercera: revisar de vez en
cuando y confiar con razones. Esa confianza es la que deja a la persona mirar a otro lado. Por eso este principio sirve
al primero.

Vale también para lo que telar sabe. «telar prefiere quejarse a adivinar», dice la documentación del perfil. Un número
adivinado puede mentir. Uno que miente obliga a la persona a comprobarlo, que es trabajo.

**El mecanismo.**

- telar no adivina en qué anda un agente: el agente lo dice, con cuatro palabras (`trabajando`, `espera`, `termino`,
  `ninguna`). Lo que no se puede clasificar se muestra aparte, sin clasificar.
- Tampoco adivina de quién es una casilla de un documento. Lo dice su línea (`@Ana Pérez: …`) o, si no, el
  `responsable:` de su documento ([perfil.md](perfil.md), «El formato de una casilla»); un «Ana: …» en la prosa no
  cuenta. Lo que no cumple el formato queda en «fuera de formato», con su motivo, y no se cuenta como de nadie: lo
  corrige quien escribió la casilla, un agente, no telar. Desde el 14 de diciembre de 2026 reemplaza a «sin
  responsable», que lo sumaba a lo de la persona.
- Tampoco adivina si algo ocurrió. Una sesión que ya pasó y que su cronograma dice «pendiente» se muestra como «pasado
  sin cerrar» ([contratos.md](contratos.md), «Pasado sin cerrar»), hasta que un hecho la cierre donde vive. Antes decía
  «pendiente», igual que lo que está por venir. En la lista de proyectos no prende el ícono de cuidado: donde casi todos
  tienen alguna, lo llevarían casi todos.
- Tampoco adivina qué proyecto está activo. Lo dice su repositorio: su estado propio, el plazo de su gestor o la fila Estado
  de su documento. Uno que no dice nada no es un hueco, aunque nadie lo toque hace meses. Si un hito no tiene quién lo prepare,
  telar dice eso y no que haga falta.
- Lo que se deja para después se dice. Una tarea que todavía no toca (`desde`) no está en la lista: mostrarla antes de su día
  gasta atención en algo que no se puede hacer. La lista dice cuántas son, «12 próximas», y un clic las muestra. Ese día
  aparece sola. Si detiene una decisión, la decisión se ve igual.
- Lo que telar calcula dice de dónde sale. Una tarea que cuelga de una sesión sube de prioridad cuando la sesión se acerca, y en
  su fila dice «sesión en 3 días». La curva son tres pasos, escritos en [contratos.md](contratos.md#la-prioridad-que-sube-sola).
  La prioridad que puso alguien manda siempre: telar no le discute a quien la pensó, y no escribe la suya en el archivo.
- Nada se escribe en silencio. `telar agente instalar` muestra la ruta y el diff del archivo de otro programa y espera
  un sí. telar no manda telemetría y corre los comandos como listas de palabras, sin shell. Cada salida en JSON es un
  contrato escrito ([contratos.md](contratos.md)): lo que la página muestra, un script o un agente lo puede pedir igual.
- Nada se teclea a escondidas. Cuando telar opera la terminal de un hilo por su cuenta, en varios pasos (un `/relevo`:
  esperar el fin del turno, `/clear`, el aviso a la conversación nueva), la barra del hilo lo dice desde que la
  persona lo pidió hasta que termina, y deja solo eso: no se cambia de vista a medio camino. Y lo de telar no se mezcla
  con lo de la persona: si ella tiene algo escrito en la caja, telar espera a que la vacíe antes de teclear.
- Lo que el agente recibe sin que se vea en la terminal se ve en la página: los comentarios sobre sus respuestas dicen
  en la hoja «comentarios» del hilo si van con el próximo mensaje o cuándo le llegaron.

## 5. La forma

**Una forma, un significado.**

La persona mira la página entre una cosa y otra: entre dos párrafos, al salir de una reunión. Un vistazo tiene que
bastar para saber qué cambió y qué la espera. Si el mismo rojo dice «venció hace tres meses» y «alguien te espera
hoy», hay que leer. Leer gasta atención. Cuando cada forma dice una sola cosa, el ojo entiende antes de que la persona
piense.

**El mecanismo.** La [gramática visual](../pagina/src/componentes/gramatica.ts) reparte el trabajo entre cuatro clases
de signos: el círculo dice cómo está algo, el rectángulo dónde va, el ícono qué se le hace y el texto cómo se llama.
Cada variable responde una sola pregunta, como las variables visuales de Jacques Bertin. Una prueba revisa que ningún
concepto se repita. En táctica, el rojo quedó para una fecha dura y una persona que espera hoy. Lo que se hace porque toca,
al ritmo de un proyecto, no se confunde con lo que urge: lleva su ícono en la tinta de los datos, sin color, y si vence dice
que vence como cualquiera. Las piezas con que se
arma la página van en cinco niveles, cada uno hecho solo con los de abajo ([diseno.md](diseno.md)); otra prueba lo cuida.

## 6. La resta

**Lo que entra dice qué sale.**

Con agentes, construir cuesta casi nada. Una pestaña nueva, otra clase de aviso o una orden más salen en una tarde. Lo
que no se abarata es lo que cada una le cuesta a la persona: un lugar más donde mirar, una palabra más que aprender. En
noviembre de 2026, una instalación de uso diario tenía unos 520 números pidiendo atención para unas 240 cosas
distintas, en seis pantallas. La página había crecido de a una pestaña por necesidad, sin retirar ninguna.

**El mecanismo.** Cada mecanismo nuevo dice qué reemplaza, o por qué no reemplaza nada. Lo reemplazado se retira con un
alias que avisa ([desarrollar.md](desarrollar.md), «Lo nuevo dice qué reemplaza»). Traducir la forma nueva a la vieja
no es restar mientras la vieja siga. El 3 de diciembre de 2026 salieron
las pestañas «te esperan» y «ahora», porque táctica ya mostraba lo mismo. El 14 de diciembre, «foco» y «lista», dos
maneras de mirar las mismas tareas, quedaron en una sola lista. El 21, táctica dejó de mostrar entera cada decisión, con su
contexto y sus opciones: con catorce era un muro. Muestra las tres primeras, una línea cada una, y las demás están en la
pestaña «decisiones», que sí es un lugar nuevo, porque lo que espera a la persona no tenía uno propio. Ese día salió
también la prosa del informe de cada pasada: el resumen y el de cada mundo contaban lo que ya decían sus partes. Ahora
se muestran las decisiones nuevas, las tareas y lo hecho, y el resumen queda solo en las pasadas viejas, que no traen
más. El 24 de diciembre, posponer una tarea dejó de correr su plazo: ahora dice desde qué día se muestra (`desde`). Antes, la
única manera de sacarla de la vista era mentir sobre cuándo vencía. Ese día la pestaña «tareas» dejó de abrir en la lista por
importancia y abre en la revisión. La lista es ahora un orden más, y no hubo pestaña nueva: la revisión reemplaza a la lista
como vista de fábrica, con sus mismas filas y teclas. Lo que se abre para una vez también se resta solo: un hilo efímero se cierra al terminar, en vez de quedarse en la
barra hasta que alguien lo archive. Una configuración que todavía las nombra se sigue leyendo; `telar doctor` avisa que
sobran.

## Lo que todavía no cumple

telar contradice estos principios en varios lugares. Quedan escritos para que se vean.

- **Cada turno pide atención.** «Terminó» y no lo viste cuenta como «te espera», salvo en un hilo efímero, que se cierra
  solo; los demás, también los de una vez que nadie declaró efímeros, siguen pidiéndola. Un mensaje entre hilos que no
  dice su modo despierta al que lo recibe. El cierre de un encargo llega dos veces y abre un turno en el hilo que
  encargó, que se gasta en decir que no hay nada que hacer ([aviso-de-cierre.md](propuestas/aviso-de-cierre.md)).
- **Foco deja pasar cosas.** Los avisos urgentes y el punto de la franja se ven en foco. Las ventanas de los módulos
  salen esté donde esté la persona: las calla «no molestar» o una reunión del calendario, y el modo foco no las calla.
  Qué es urgente lo declara quien avisa.
- **Los agentes producen más de lo que una persona revisa.** En dos meses, de más de 500 propuestas de agentes, dos se
  contestaron por el camino previsto; el resto se resolvió por otro lado o no se resolvió. Los agentes marcaron
  «arriba de todo» 55 de 87 tareas. La marca dejó de distinguir. La urgencia que calcula telar ordena la fila, que
  sigue igual de larga.
- **Callar tiene un costo.** Un hijo esperó tres horas una pregunta que nadie veía. Proteger la atención y esconder lo
  que tiene detenido a alguien se parecen mucho. Desde entonces, lo detenido sale en la franja de avisos. La línea
  entre proteger y esconder sigue sin trazarse para el resto.
- **Lo que telar teclea de un golpe no mira la caja.** El `/relevo` espera a que la persona vacíe la caja antes de
  teclear, pero el «↯ mensaje nuevo» de la casilla, un encargo o un mensaje de reunión se teclean de una vez: si ella
  está escribiendo en ese momento, lo de telar se manda junto con lo suyo.
- **Una cosa, varias formas.** Mandarle algo a un hilo ya tiene tres formas, de las trece que había: `telar mensaje`, un
  periódico y abrir un hijo. Las demás siguen como alias ([primitivas-revision.md](propuestas/primitivas-revision.md),
  pasos 4 y 6). Una tarea ya es un solo tipo, viva en su archivo o en una casilla, y se lista y se cambia con una orden
  (`telar objeto tarea:`); las cuatro de antes siguen como alias que avisan. Una decisión ya tiene una sola forma y un
  solo verbo (`telar contestar`), salvo el permiso de una herramienta, que se contesta en su terminal. Un módulo todavía
  puede llamar «decisiones» a la pestaña de su registro: `telar doctor` lo avisa y la página la distingue.
- **No todo lo que se escribe por fuera de telar avisa.** Lo que telar escribe va numerado, y la página pide solo lo que
  le falta. El documento de una unidad editado a mano, o traído por git, también, mientras haya una página abierta. Los
  demás documentos, un calendario o un correo no se numeran: eso todavía se relee cada tanto, y entre una lectura y otra
  la copia puede ser vieja sin decirlo.
- **La página sabe qué cambió y no lo muestra.** Desde la última vez que se miró, quién hizo qué está en `GET /cambios`;
  ninguna vista se lo dice a la persona.
- **Muchos hilos fragmentan por sí solos.** Una barra con veinte hilos es una lista de cosas que tiran. telar ordena
  esa fragmentación y la hace legible. Eliminarla no puede.
- **La página abre en «todo».** Sin configuración, el modo de partida es «todo», el que muestra todo sin filtros ni
  topes. [orden-por-modos.md](propuestas/orden-por-modos.md) dice que todo nunca es la vista de partida.
- **La herramienta tienta.** Mejorar telar con agentes es rápido y da gusto. Cada hora que se va en eso sale del
  trabajo que telar debía proteger.

## Preguntas abiertas

- ¿Cómo se traza cada tarea hasta el propósito al que sirve? Entre una y otro hay hipótesis («si hacemos esto, pasa
  aquello»), y un trabajo puede servir a más de un propósito, el de quien lo encarga y el de quien lo hace. telar no
  guarda ningún para qué todavía, y no puede escribirlo un agente: la persona lo descubre, conversando, y se apropia de
  él. Una urgencia sin propósito no ordena nada.
- ¿Cuántos agentes puede dirigir una persona en un día que también tenga trabajo profundo? telar todavía no lo sabe.
- ¿Tope u orden? Un tope de propuestas protege la atención y deja afuera algo que debía llegar. El orden deja llegar
  todo y confía en que lo de arriba sea lo importante. En las tareas ganó el orden (14-dic-2026): foco mostraba cinco y
  dejaba las demás «esperando su turno», y a la persona no le servía ver solo algunas. Hoy la lista las muestra todas,
  con las vencidas y las de hoy arriba.
- ¿Debería foco callarlo todo? Lo urgente que corta el flow una vez puede valer la pena, si quien lo declara urgente
  tiene razón.
- ¿Cómo se sabe si funciona? `telar tiempo` dice cuánto estuvo arriba cada hilo. Falta saber cuánto de ese tiempo fue
  profundo.

## Referencias

- Herbert A. Simon, «Designing Organizations for an Information-Rich World», en Martin Greenberger (ed.),
  *Computers, Communications, and the Public Interest*, The Johns Hopkins Press, 1971, pp. 40-41.
- Cal Newport, *Deep Work: Rules for Focused Success in a Distracted World*, Grand Central, 2016, introducción.
- Mihaly Csikszentmihalyi, *Flow: The Psychology of Optimal Experience*, Harper & Row, 1990, cap. 3, p. 49.
- Simone Weil, «Réflexions sur le bon usage des études scolaires en vue de l'amour de Dieu» (1942), en *Attente de
  Dieu*, 1950.
- Steven D. Shaw y Gideon Nave, «Thinking—Fast, Slow, and Artificial: How AI is Reshaping Human Reasoning and the Rise
  of Cognitive Surrender», Wharton School Research Paper, SSRN 6097646, 2026.
- Humberto Maturana y Francisco Varela, *El árbol del conocimiento*, 1984, cap. 1.
- Sophie Leroy, «Why is it so hard to do my work? The challenge of attention residue when switching between work
  tasks», *Organizational Behavior and Human Decision Processes* 109(2), 2009, pp. 168-181.
- Sophie Leroy y Theresa Glomb, «Tasks Interrupted: How Anticipating Time Pressure on Resumption of an Interrupted Task
  Causes Attention Residue and Low Performance on Interrupting Tasks and How a "Ready-to-Resume" Plan Mitigates the
  Effects», *Organization Science* 29(3), 2018, pp. 380-397.
- Francisco Varela, *Ethical Know-How: Action, Wisdom, and Cognition*, Stanford University Press, 1999, primera
  conferencia.
- Jacques Bertin, *Sémiologie graphique*, 1967.

## Conexiones

- [arquitectura.md](arquitectura.md): cómo está hecho telar. Sus tres reglas son «el lugar» y «lo que se ve», en el
  código.
- [La gramática visual](../pagina/src/componentes/gramatica.ts) y [el sistema de diseño](diseno.md): el principio de la
  forma, entero.
- [desarrollar.md](desarrollar.md): «Lo nuevo dice qué reemplaza», la resta en el trabajo de cada día.
- [orden-por-modos.md](propuestas/orden-por-modos.md) y
  [lo-que-espera-a-la-persona.md](propuestas/lo-que-espera-a-la-persona.md): de donde salen los números del foco y de
  la resta.
- [primitivas-revision.md](propuestas/primitivas-revision.md): las piezas de telar medidas contra estos principios,
  y el orden para fundir lo repetido.
- [propuestas/README.md](propuestas/README.md): lo que falta hacer.
