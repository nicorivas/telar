# El perfil del repositorio

**telar no sabe qué es un proyecto.** Es a propósito: en un repositorio un proyecto
es una carpeta con README, en otro es un archivo, en otro es una fila de una tabla.
Un programa que lo decida por todos sirve para uno solo.

Lo decide el repositorio de trabajo, en su carpeta `.telar/`: `.telar/perfil.yaml`, en su raíz. El perfil
viaja con el repositorio, se versiona con él, y cualquier telar que lo abra teje lo
mismo. Sin perfil, rige la [convención mínima](#sin-perfil-la-convención-mínima).

Un perfil declara tres cosas:

1. **arquetipos** — qué carpetas o archivos son unidades de trabajo, y qué se lee de
   cada una;
2. **secciones** — qué partes del documento son legibles, y cómo;
3. **acciones** — qué ofrece el repositorio hacer sobre un hilo.

## El archivo entero

```yaml
version: 1              # el esquema; hoy solo existe la 1
nombre: taller          # para decirlo en la interfaz; opcional

arquetipos:

  proyecto:                          # el nombre del arquetipo es la llave
    descripcion: Un encargo con carpeta propia.
    ruta: "proyectos/*/"             # glob relativo a la raíz; la barra final importa
    documento: README.md             # el archivo que se parsea, dentro de la carpeta
    secciones:
      titulo:
        tipo: linea
        encabezado: '^#\s+(.+)$'     # el grupo 1 es el valor
      estado:
        tipo: parrafo
        encabezado: '^##\s+Estado'
        requerida: true
      pendientes:
        tipo: casillas
        encabezado: '^##\s+Pendientes'
        maximo: 6

  nota:
    ruta: "notas/*.md"               # sin barra final: cada coincidencia ES el documento
    documento: "."
    secciones:
      titulo: { tipo: linea, encabezado: '^#\s+(.+)$' }

acciones:
  - nombre: revisar
    descripcion: Repasa el proyecto del hilo.
    comando: ["make", "revisar"]     # lista de palabras, nunca una línea de shell
    tecla: r                         # sugerencia para la interfaz; opcional
    donde: hilo                      # hilo (la carpeta del hilo) | raiz
    confirmar: false                 # si es true, la interfaz pregunta antes

areas: [Norte, Sur, Interno]         # el orden de las áreas (el `area:` del frontmatter) en el dashboard
internos: [Taller, Interno]          # los «clientes» que son la casa misma: en el dashboard va el nombre
montaje: "clones/{nombre}"           # dónde monta este repositorio los clones de otros (abajo, «Productos»)
```

`areas`, `internos` y `montaje` son opcionales. Las `areas` pueden salir de un archivo del repositorio (abajo, «Los valores de un
archivo del repositorio»). Un área que `areas` no nombra va después, por cuántos proyectos tiene. Un
proyecto cuyo cliente (el `{campo:Cliente}` de su etiqueta) está en `internos`, o que no tiene, se muestra por su
nombre sin ese prefijo: «Taller · Plan anual» es «Plan anual», no «Taller». Así lo arma telar mismo (el `nombre`
de `telar proyectos --json`, los hilos, los productos): la casa no va delante, y si el título también la nombra
(«Plan anual — Taller») se le saca, salvo que sea todo el título. Con varios repositorios, se juntan las de todos, las
del repo más profundo primero.

El frontmatter de cada unidad también se lee (`telar proyectos --json` lo trae, en `frontmatter`): un modo agrupa por
uno de sus campos las unidades que llama iniciativas (`agrupar_iniciativas = "{frontmatter:programa}"`,
[configuracion.md](configuracion.md)), con el mismo selector de `productos.yaml`. De una iniciativa se leen también
`estado`, `estado_desde`, `estado_nota` y `estado_fuente` (el vocabulario de `[iniciativas]`, en la configuración);
cambiar su estado desde telar escribe solo las dos primeras.

**Mudar unidades de una carpeta a otra.** Se declara el arquetipo nuevo con su ruta y se mueven las carpetas de a
poco: mientras dura, cada unidad es del arquetipo de la carpeta donde está, y una que esté en las dos (copiada y
todavía sin borrar) es dos unidades, cada una con su dirección y su hilo. Un hilo vinculado a la carpeta vieja sigue
vinculado a ella; la nueva se vincula aparte. Una tarea cuyo `proyecto:` apunta adentro de una unidad es de esa unidad
(la más honda que la contiene); una que apunta a la carpeta vieja ya borrada no es de ninguna: al mudar, se cambia
también el `proyecto:` de sus tareas.

Hay uno completo y comentado en [`ejemplo/.telar/perfil.yaml`](../ejemplo/.telar/perfil.yaml).

## Arquetipos

Un arquetipo es una **forma** de unidad de trabajo. Un repositorio puede tener
varias: proyectos, notas, clientes.

| Clave | Obligatoria | Qué es |
|---|---|---|
| `ruta` | sí | glob relativo a la raíz. **Si termina en `/`**, cada coincidencia es una carpeta y el documento es `documento` adentro. Si no, cada coincidencia es el documento mismo. |
| `documento` | no (`README.md`) | el archivo que se parsea, dentro de la carpeta |
| `descripcion` | no | una línea, para que la interfaz pueda decir qué es esto |
| `etiqueta` | no (el título) | cómo se llama una unidad en pantalla: `{titulo}` y `{campo:Clave}`, una fila de la tabla de campos. Ver abajo. |
| `secciones` | no | qué se lee del documento |
| `campos` | no | lo que se cambia desde telar en una unidad de este tipo: su estado, su responsable, su plazo. Ver abajo. |
| `programa` | no (`false`) | si sus unidades son **programas**: juntan proyectos y no son uno. Ver «Los programas», abajo. |
| `fuera` | no | rutas o globs, relativos a la raíz como `ruta`, de las carpetas (o documentos, si la ruta no termina en `/`) que calzan con la ruta y **no son unidades** de este arquetipo. Ver abajo. |

La ruta tiene que ser relativa y no salir de la raíz: un `..` o un `/` inicial es
un error. telar solo lee dentro del repositorio que lo invitó.

**Dejar afuera lo que calza.** `fuera` nombra las coincidencias de la ruta que no son unidades de ese arquetipo, para
cuando no se puede decir en la carpeta (con `lista: ninguna` en su documento): el `README.md` de un repositorio público,
por ejemplo, que en GitHub se vería cambiado. Lo que queda afuera no es unidad de ese arquetipo en ningún lugar (`telar
proyectos`, la pantalla de proyectos, ⌘K, `telar objeto`, los campos, y las cuentas de unidades de ⚙ proyectos); si otro
arquetipo lo toma, es de ese. Es lo mismo que dice la `fuera` de `.telar/tareas.yaml` («Las tareas de cada proyecto»),
con los mismos globs: `*` y `?` no cruzan un `/`, y `**/` es cualquier camino.

```yaml
proyecto:
  ruta: "proyectos/*/"
  fuera: [proyectos/faro, proyectos/molino]   # sus fichas son experimentos
```

Una `fuera` que no calza con nada de lo que alcanza la ruta no deja afuera a nadie: `telar perfil` lo avisa (también en
`--json`, en `avisos`), como una clave que no conoce, y no es un error. En el perfil de un repositorio de `[repos]`, la
`fuera` se lee desde su carpeta, igual que su `ruta`.

**El orden en que se declaran importa dos veces.** Cuando dos rutas calzan con dos
arquetipos, gana el primero que se declaró —por eso «proyecto cerrado» va antes que
«área de conocimiento» si `conocimiento/proyectos/` calza con los dos—. Y cuando
`telar tejer` tiene que elegir cuáles ocho unidades abre de las que haya, abre las del
primer arquetipo antes que las del segundo. Un repositorio con ciento setenta y nueve
unidades declara así qué es lo que trabaja: el arquetipo de arriba es el que se ve al
entrar.

### El nombre en pantalla

El nombre de un hilo es la llave con que telar lo recuerda —su carpeta, su conversación,
si está archivado— y por eso es el de la carpeta: estable y sin espacios. Lo que se
*lee* en la lista puede ser otra cosa, y lo declara el arquetipo:

```yaml
proyecto:
  ruta: "operacion/proyectos/*/"
  etiqueta: "{campo:Cliente} · {titulo}"    # «Grupo Norte · Adopción IA»
```

De un campo queda solo el nombre: sin lo que va entre paréntesis y cortado en la
primera raya, coma o punto y coma. Si un valor ya está dentro de otro no se repite (con
el título «Molino — Concurso de ideas», el cliente «Molino» sobra), y un marcador
vacío se lleva su separador. Sin `etiqueta`, se muestra el título del documento.

**Un código.** El código de una unidad es un dato suyo, no parte de su nombre: se declara como un campo de texto en la
fila de su tabla, con lo que cuenta como sin código, y su columna va antes del nombre:

```yaml
proyecto:
  campos:
    codigo: { tipo: texto, nombre: código, en: "{campo:Código}", columna: antes, vacios: [Pendiente, Por asignar, Por definir, —] }
```

### Los programas

Un programa es una colección de proyectos (o de iniciativas): tiene su carpeta, su documento y su dirección
(`proyecto:<ruta>`), pero no es un proyecto. Lo declara su arquetipo con `programa: true`: sus unidades no salen en la
lista de proyectos, ni en su tabla, ni en sus cuentas (`telar proyectos` los cuenta aparte, y `--json` los trae en
`programas`), y siguen siendo objetos: `telar objeto`, su ficha y ⌘K los abren como a cualquiera. La página todavía no
tiene una vista de programas; `telar objeto` trae los proyectos de cada uno en `campos.apuntan` (abajo, «La vista
inversa»).

Para que una sola carpeta sea un programa sin moverla de donde está (entre las iniciativas, por ejemplo), un arquetipo
cuya `ruta` es esa carpeta, declarado **antes** del que también la abarca (gana el primero que la reconoce):

```yaml
arquetipos:
  programa:
    descripcion: Un conjunto de iniciativas, no una.
    ruta: "iniciativas/club-lectura/"        # una carpeta, sin comodines
    programa: true
  iniciativa:
    ruta: "iniciativas/*/"                   # también la abarca: va después
    campos:
      programa: { tipo: referencia, vacio: sin programa }
```

### Lo que no es un proyecto: la ficha de un producto

Hay unidades que tienen carpeta, documento y dirección, y a las que otras apuntan, pero que no son trabajo con un plazo:
la ficha de un producto (abajo, «Productos»). El perfil no lo dice: lo dice `.telar/productos.yaml`, que declara qué
arquetipos son productos. En la pantalla de proyectos van en un tipo que se muestra como productos (forma `productos`:
por su tipo de producto, con lo que los usa, sus repositorios y sus ideas). Sin tipos declarados
([configuracion.md](configuracion.md), `[dashboard.listas]`), los que se derivan de los modos suman uno, «productos», con
sus carpetas, y ellas no van en ningún otro; con tipos declarados, mandan sus carpetas, como siempre. Cada unidad que es
la ficha de un producto dice de qué tipo de producto es (`producto` en `telar proyectos`).

Cada proyecto dice a qué programa pertenece con un campo `referencia` (abajo): se ve como la columna «programa» en el
menú de columnas y se cambia en su celda y en su detalle, con el mismo editor. Lo que se escribe en su frontmatter es la
clave del programa, el nombre de su carpeta (`programa: club-lectura`), lo mismo con que un modo agrupa las iniciativas
(`agrupar_iniciativas = "{frontmatter:programa}"`, [configuracion.md](configuracion.md)); si dos programas tienen
carpetas que se llaman igual, su ruta en su repositorio. Lo que se muestra es su nombre (su etiqueta, o su título). Su
ruta escrita en vez de su clave también vale.

### Los campos que se cambian

Lo que la página deja cambiar donde se ve (un dato del detalle de un proyecto, una celda de la tabla) lo declara el
arquetipo, no cada pantalla ([propuestas/campos-editables.md](propuestas/campos-editables.md)):

```yaml
iniciativa:
  ruta: "iniciativas/*/"
  campos:
    responsable: { tipo: persona, vacio: sin responsable, en: "{frontmatter:dueno}" }
    plazo: { tipo: fecha, vacio: sin plazo }
    horas: { tipo: numero, min: 0, max: 400, unidad: h }
    paso: { tipo: texto, nombre: próximo paso, largo: 80, vacio: sin próximo paso }
    etapa: { tipo: lista, valores: [diseño, piloto, operación], en: "{campo:Etapa}" }
    funcion: { tipo: texto, manda: la persona }      # se ve, no se cambia: espera su confirmación
```

| Clave | Qué es |
|---|---|
| `tipo` | `lista`, `persona`, `fecha` (AAAA-MM-DD), `texto`, `numero` o `referencia`. De fábrica, `texto`; `paso: texto` basta. |
| `nombre` | su etiqueta, en minúscula («próximo paso»); sin ella, la clave |
| `valores` | los de una lista, en su orden: textos, o `{valor, nombre, clase}` cuando lo escrito y lo que se lee no son lo mismo; `clase` es la señal (`idea`, `preparacion`, `curso`, `pausa`, `terminada`, `descartada`). En una persona, las que se ofrecen siempre. O `{ de: ruta, lista: clave }`: los de una lista de un YAML del repositorio (abajo, «Los valores de un archivo del repositorio») |
| `abierta` | `true`, en una lista: además de `valores` (que entonces pueden faltar) ofrece los que ya se usan en ese campo, lo más usado primero, en todo arquetipo que lo declara igual, y deja escribir uno nuevo. Escribir uno que ya está con otras mayúsculas o sin tildes pone el que ya está |
| `sinonimos` | lo escrito que vale como uno de los valores (`{ activo: en curso }`): se muestra como el suyo, y elegirlo escribe el suyo |
| `vacio` | cómo se lee sin valor («sin responsable»). Con esto se puede quitar; sin esto, es obligatorio |
| `en` | dónde vive: `{frontmatter:x}`, una línea del frontmatter (de fábrica, la de su nombre), o `{campo:X}`, la celda de al lado de `X` en la tabla de campos del documento: la fila `X` de las tablas que declaran las secciones `tabla` del arquetipo, las mismas de donde `telar proyectos` lee sus campos, y de ninguna otra (abajo, «Qué tabla es»); si esa tabla no tiene la fila `X`, se agrega al escribirlo (abajo). O `{ruta:N}`, la parte N de la carpeta de la unidad, contada desde su repositorio (-1 es la última): abajo, «Un campo que sale de la carpeta». Otra cosa se ve, no se cambia |
| `manda` | otra fuente lo manda («el PMO»): se ve, no se cambia, y su globo dice «lo manda el PMO: se cambia allá» |
| `min`, `max`, `entero`, `unidad` | de un número |
| `largo` | de un texto: cuántas letras, como mucho (de fábrica, 200); de un valor nuevo de una lista `abierta`, 60 |
| `desde` | la clave del frontmatter que anota el día del cambio (`estado_desde`) |
| `a` | de una `referencia`: los arquetipos de las unidades a que apunta (un nombre o una lista). Sin `a`, los programas |
| `vacios` | lo escrito que cuenta como sin valor (`[Pendiente, Por asignar, —]`): se lee como vacío, en todas las vistas |
| `columna` | `antes`: su columna en la lista de proyectos se ve de fábrica, antes del nombre (un código). `despues`: se ve de fábrica después del nombre y de las de siempre, en toda vista que la tenga (la de los negocios, también). Sin esto, no se ve hasta elegirla |
| `al_cambiar` | la orden que se corre al cambiarlo, antes de escribirlo, como una **lista de palabras** (no una línea de shell): si no sale bien, no se escribe. Ver abajo, «Un campo que manda afuera» |
| `capas` | los campos de su arquetipo de los que sale su valor si está vacío, en orden (`[asignado, propietario]`). Ver abajo, «Un campo en capas» |
| `de_sus_tareas` | `true`, en un solo campo `persona`: lo heredan las tareas de la unidad que no dicen de quién son. Ver abajo, «Lo que heredan sus tareas» |

**Las `areas`.** La lista `areas` de un perfil es un campo declarado más, en todos los arquetipos: el de abajo, con sus
valores. Se ofrece, se escribe, se ve en su columna y en el detalle como cualquier otro, sin nada propio:

```yaml
area: { tipo: lista, nombre: área, plural: áreas, abierta: true, vacio: sin área, valores: [Taller, Huerto] }
```

Es abierta porque `areas` dice un orden y no un vocabulario cerrado: se puede escribir una que no está, y la página la
ofrece aparte («valor nuevo: no está en la lista»), para que no nazca por un error de tecleo. Un arquetipo que declara su
`area` (u otro campo en esa línea, `en: "{frontmatter:area}"`) manda: así se cierra (sin `abierta`) o se deja de solo
lectura (`manda`). Un perfil sin `areas` no tiene ese campo. Con varios repositorios, cada unidad tiene las
del suyo: una de un repositorio cuyo perfil no las declara no tiene área ni ofrece las de otro.

#### Un campo que sale de la carpeta

Cuando un dato ya lo dice la carpeta de la unidad (el área de un servicio que vive en `servicios/<área>/<servicio>/`), el
campo lo lee de ahí y nadie lo escribe dos veces: `en: "{ruta:N}"`, la parte N de su carpeta, contada desde el repositorio
del perfil (0 es la primera; -1, la última, el nombre de la carpeta de la unidad; -2, la de arriba).

```yaml
areas: { de: docs/vocabularios.yaml, lista: areas }
arquetipos:
  servicio:
    ruta: "servicios/*/*/"
    campos:
      area: { tipo: lista, nombre: área, valores: { de: docs/vocabularios.yaml, lista: areas }, en: "{ruta:-2}", sinonimos: { datos: Analítica } }
```

`telar proyectos` lo lee con los demás, y una lista lo entrega como el valor que dice: la carpeta `analitica` se lee
«Analítica» (su valor, sin tildes ni mayúsculas), y `datos`, por su sinónimo, también; una carpeta que no dice ninguno va
tal cual. Así se filtra, se agrupa y se ve en su columna como cualquier otro, y en la misma lista convive con el mismo
campo escrito en el frontmatter de otro arquetipo (el `area` de las `areas`, en un producto). Se ve y no se cambia: su
globo dice «sale de su carpeta». Los sinónimos pueden ir en el campo o, si valen para todo el repositorio, en el archivo de
sus valores (abajo).

#### Los valores de un archivo del repositorio

Cuando un repositorio ya tiene sus listas (las áreas, los estados) en un archivo, porque sus scripts las validan sin telar, el
perfil las nombra en vez de repetirlas: dos copias a mano se separan. Vale para los `valores` de un campo y para las `areas`:

```yaml
areas: { de: docs/vocabularios.yaml, lista: areas }
arquetipos:
  charla:
    ruta: "charlas/*/"
    campos:
      estado: { tipo: lista, valores: { de: docs/vocabularios.yaml, lista: estados }, sinonimos: { hecha: dada }, vacio: sin estado }
```

`de` es la ruta del archivo desde el repositorio del perfil, sin salir de él, y `lista`, una clave de su primer nivel. Van las
dos siempre. `excepto`, si va, son los valores de esa lista que ahí no se ofrecen (`{ de: …, lista: estados, excepto: [dada] }`).
Se dice lo que queda afuera y no lo que va, para no repetir la lista: un valor nuevo del archivo se ofrece sin tocar el
perfil. Lo demás del campo (`sinonimos`, `vacio`, `abierta`…) sigue en el perfil. El archivo:

```yaml
areas:
  - valor: Norte
    nombre: Cerros del norte
    descripcion: la ladera, con sombra      # de los scripts del repositorio: telar no la lee ni la toca
estados: [idea, agendada, dada]
turnos:
  - { valor: mañana, sinonimos: [am, temprano] }
  - { valor: tarde, sinonimos: [pm] }
fases:
  - prueba
  - { valor: uso, fijo: lo usan los scripts de índices por su nombre }
```

Cada elemento es un texto, o un mapa con `valor` y, si hace falta, `nombre` y `clase`, que son los de arriba, `sinonimos` y
`fijo`. `sinonimos` es una lista de otras formas de escribirlo. Se suman a los `sinonimos` del perfil; si los dos dicen el
mismo, vale el del perfil.

**Un valor fijo** (`fijo: true`, o el porqué en un texto) es uno que el código del repositorio usa por su nombre: si
cambiara, ese código se detendría. Desde telar no se quita ni se renombra: ⚙ proyectos › campos lo muestra con un candado, y
`telar campos cambiar` y la API se niegan con el porqué. Sí se ordena, y se le cambian el `nombre` con que se lee y la `clase`.
Vale para todos los campos que toman esa lista. En el archivo se edita a mano como siempre, y un `excepto` puede nombrarlo.

- **Si no se lee** (no está el archivo o la lista, está vacía, o un elemento no calza), telar no inventa nada: el campo se ve
  con lo que dice cada documento, no ofrece valores y no se cambia, con el porqué; `telar doctor` lo dice con la ruta. El
  resto del perfil sirve igual. Una ruta que sale del repositorio o una clave de más en la fuente sí es un error del
  perfil.
- **Si cambia**, la página se relee, como cuando cambia el perfil.
- **Un `excepto` que nombra algo que ya no está** en el archivo no deja afuera a nadie: si el valor cambió de nombre, se
  ofrece con el nuevo. `telar doctor` lo dice.
- **Cambiar los valores** desde ⚙ proyectos › campos o con `telar campos cambiar` toca las líneas de esos valores en ese
  archivo, y no el perfil, con un commit de ese solo archivo. Vale para todos los campos que nombran esa lista.
  Los que un campo deja afuera (`excepto`) siguen en el archivo.
- **Renombrar uno** cambia solo el archivo: los documentos que dicen el de antes no cambian, y el aviso dice cuántos son. Para
  que se sigan leyendo, se le agrega un sinónimo, en el perfil o en el archivo. Uno del perfil que apunta a un valor que ya no está en el archivo no vale, y
  `telar doctor` lo nombra.

Solo vale en un perfil, no en `.telar/productos.yaml` ni en el manifiesto de un módulo.

Como todo campo que se elige entre valores (una lista, una persona o una referencia), filtra y agrupa las listas de
proyectos del dashboard ([configuracion.md](configuracion.md), «Filtrar y agrupar por un campo»).

**La prioridad.** Toda unidad de las listas de proyectos (un proyecto, un negocio, una iniciativa, un producto) tiene el
campo `prioridad` sin declararlo: `alta`, `media`, `baja` o ninguna, los niveles de un hilo, en su frontmatter.

```yaml
---
prioridad: alta
---
```

Telar escribe la palabra, que es lo que se entiende al abrir el documento. Al leer vale también el número que usa un hilo:
`1` es alta, `2` media y `3` baja. No es la `prioridad` de una tarea (de P0 a P3, en el archivo de la tarea): esa la dice
su proveedor y llega a urgente. Un perfil puede:

- **declararla a su manera**, con sus valores, su lugar (`en`) o quién la manda; esa rige. Sus valores van del que más
  importa al que menos: la señal del primero es la de alta, la del último la de baja y las de entre medio la de media:

  ```yaml
  campos:
    prioridad: { tipo: lista, valores: [urgente, este mes, puede esperar], vacio: sin prioridad }
  ```
- **apagarla** en un arquetipo, con `prioridad: false` entre sus `campos`: sus unidades no la muestran ni la ofrecen.

Un programa no la tiene: no es una unidad de las listas.

Una **`referencia`** apunta a otra unidad del perfil: sus valores no se declaran, son las unidades de los arquetipos de
`a` (o los programas, sin `a`), cada una con su clave (el nombre de su carpeta, o su ruta en su repositorio si dos se
llaman igual) y su nombre. Se elige como una lista: se ve el nombre y se escribe la clave. Una que ya no existe se ve tal
cual, marcada. Solo vale en los campos de un arquetipo.

**La vista inversa.** Una referencia se escribe en la unidad que apunta, no en la apuntada: así no hay una lista de
lugares que se desactualiza. Telar arma lo de vuelta: para cualquier unidad, las que la nombran en un campo
`referencia`, agrupadas por su arquetipo y con el campo que lo dice (`campos.apuntan` en `telar objeto
proyecto:<ruta> --json`, y `apuntan` de cada producto en `telar productos --json`). Lo escrito se entiende igual que al
cambiar el campo: su clave, su ruta o su nombre; lo que no nombra ninguna unidad no cuenta. Sirve igual para los
proyectos de un programa y para lo que usa un producto: sus servicios, sus negocios, sus proyectos, sus iniciativas.

**El estado propio.** Un `estado` que el arquetipo declara como lista en el frontmatter, sin `manda`, es el estado propio
de cada unidad: el que la persona escribe cuando la otra fuente (un gestor de proyectos) está atrasada. Si el documento
lo dice, manda en todas las vistas (su sección en la lista, su círculo, la tabla, los filtros, el detalle, `telar
objeto`, `telar fechas`): uno terminado o descartado deja de avisar que su plazo venció. Lo de la otra fuente no se
esconde: si no calza (por la `clase` de cada valor), la fila lleva una marca tenue y su globo y el detalle dicen qué
dice ella; el filtro «no calza con …» deja solo esos. Sin él, rige lo de siempre. Es de la carpeta, no de la fuente.
Un `plazo` (una fecha en el frontmatter, sin `manda`) del mismo arquetipo es su **plazo propio**: manda sobre el fin que
trae la otra fuente igual que el estado (la columna, el orden, «venció», `telar fechas`, el detalle), con la misma marca
y el mismo filtro si no calza; si la fuente no le da plazo, va uno «a mano».
El detalle, en [contratos.md](contratos.md), «`telar proyectos --json`».

```yaml
proyecto:
  campos:
    estado: { tipo: lista, nombre: estado a mano, valores: [por partir, en ejecución, pausado, terminado, cerrado],
              vacio: el del gestor, desde: estado_desde }
    plazo: { tipo: fecha, nombre: plazo a mano, vacio: el del gestor, desde: plazo_desde }
    gestor: { tipo: persona, en: "{campo:Gestor}", manda: el gestor }   # «el gestor dice: …»
```

El `estado` de una iniciativa (una unidad que un modo llama así) sale de `[iniciativas]` de la configuración sin
declarar nada: una lista con su vocabulario, sus sinónimos y sus clases, que anota `estado_desde`, y que no se cambia
en una ficha con `estado_fuente:`. Si el arquetipo declara su propio `estado`, vale ese.

**Qué tabla es.** `{campo:X}` se lee con una sola regla, la de la ficha (telar.lectura, `tablas_de_campos`), y con ella
se lee, se escribe y se agrega la fila que falta, y lee la lista de proyectos: así lo que muestra el editor es lo que
lee `telar proyectos`. Si el arquetipo declara secciones `tabla` (`info: {tipo: tabla, encabezado: '^##\s+Info'}`),
`{campo:X}` es la fila `X` de esas tablas, y nada más: la primera tabla bajo el encabezado de cada una (sin
`encabezado`, la primera tabla del documento), en el orden en que las declara. Si el documento no tiene esa tabla bajo
su encabezado, o tiene la fila `X` en otra tabla, el campo queda de solo lectura y su globo dice por qué («su tabla de
campos no está bajo el encabezado de la sección `info` de su arquetipo: se cambia a mano»; «su fila «Estado» está en otra
tabla, no en la de la sección `info` de su arquetipo: se cambia a mano»). telar no crea el encabezado ni mueve la tabla:
eso se arregla a mano en el documento. Un campo que manda otra fuente (`manda`) nunca se escribe, así que se muestra aunque
su fila esté en otra tabla (la que genera esa fuente en una sección que no es `tabla`). Si el arquetipo no declara ninguna sección `tabla`, vale la tabla de campos que
se reconozca, como en «La fila que falta».

**La fila que falta.** Un campo `en: "{campo:X}"` se puede llenar aunque el documento todavía no tenga la fila `X`: se ve
vacío, y al escribirlo telar agrega `| X | valor |` al final de la tabla de campos, con las negritas, el relleno y el
final de línea de las otras filas. Esa tabla es la de la primera sección `tabla` del arquetipo que tenga el documento
(arriba); si el arquetipo no declara ninguna, la de dos columnas del documento (no cuentan las de un bloque de código ni
las de un comentario):

1. que ya tiene la fila de otro campo `{campo:…}` de su arquetipo;
2. si ninguna la tiene, que se titula «Campo» en su primera columna (o «Dato», «Clave», «Atributo», «Propiedad»).

Si dos calzan igual, o no hay ninguna, telar no adivina ni crea la tabla: el campo queda de solo lectura y su globo dice por
qué. También si el documento tiene dos filas `X` (en las tablas de sus secciones, si las declara). Vaciar el campo
después deja la fila con su celda vacía; deshacer dentro de la ventana sí se la lleva, porque deja el archivo como estaba.

Escribir cambia esa línea (o esa celda) y nada más del documento: los comentarios, las comillas y el orden quedan. Un
valor de bloque o una lista no se toca. Las personas que se ofrecen son las que declara el campo, las que ya están en
ese campo en las unidades del mismo arquetipo, las de `personas:` en `.telar/equipo.yaml` del repositorio y las de
`[equipo.personas]` de la configuración; la página ofrece además «otra persona…», escrita a mano. En un repositorio de
equipo, lo que espera la confirmación de alguien no se declara (o se declara con `manda`).

### Declararlos sin abrir el perfil

Los campos de un arquetipo se agregan, se cambian y se quitan también con clics, en **⚙ proyectos › campos**
([configuracion.md](configuracion.md)), o con una orden que, sin `--si`, solo dice qué líneas cambiaría:

```sh
telar campos                                                       # qué declara cada perfil
telar campos agregar charla estado tipo=lista "valores=idea, en curso, dada" "vacio=sin estado"
telar campos agregar charla estado --como proyecto --si            # igual al de otro arquetipo de ese repositorio
telar campos cambiar charla estado "nombre=cómo va" vacio= --si    # una clave vacía se quita
telar campos quitar charla estado --si                             # lo escrito en los documentos queda
telar campos cambiar charla estado "valores={de: docs/vocabularios.yaml, lista: estados}" --si   # los de un archivo
telar campos cambiar charla estado "valores=idea, agendada, contada" --renombrar dada=contada --si
```

La última, si los valores salen de un archivo, lo cambia a él; `--renombrar` dice cuál de los de antes es, para que conserve
lo demás que el archivo dice de él. Los valores van solos: lo demás del campo, que está en el perfil, va en otra orden.

Cambian solo las líneas de ese campo: los comentarios, el orden, las comillas y las anclas del resto quedan como estaban. El
perfil nuevo se lee entero antes de escribirlo, y si no se entiende no se escribe. Si cambió desde que se miró, tampoco. Un
campo que usa un ancla de otro (`campos: *campos`) no se cambia así: cambiaría los dos, y se edita a mano.

**Dónde queda.** telar commitea solo ese archivo. En el repositorio de la raíz (y en uno de `[repos]` con `subir = true`)
lo sube solo, como los campos de una unidad. En los demás queda commiteado en esta máquina y lo sube la próxima
sincronización: cambiar el perfil de un equipo les cambia las columnas a todos, y entre medio se puede mirar o deshacer. Si el
perfil ya tenía cambios sin commitear, se escribe y no se commitea, para no mezclarlos. El aviso dice cuál de los casos fue.

**Lo que se escribe a mano.** `al_cambiar` (es una orden que corre en la máquina de todos), `capas`, lo de `local.yaml`, las `areas` (si
salen de un archivo, sus valores sí se cambian) y `[iniciativas]`. Un campo con `manda` se ve y se puede quitar, pero no se cambia.

### Un campo que manda afuera

Cuando el dato de un campo tiene su verdad en otro sistema (un CRM, una planilla) y ese sistema deja escribirlo, el
campo declara la orden que lo lleva allá, `al_cambiar`. Cambiarlo desde telar es entonces un solo gesto: telar corre la
orden y, solo si sale bien, escribe el documento; la línea del cambio dice entonces la última línea que escribió la
orden («en el CRM (deal 4818)»), para que se vea que llegó allá y no solo aquí. Si la orden falla, no está o no contesta en 15 segundos, el documento
queda como estaba y la página lo dice con lo último que dijo la orden («no se guardó: …»), con «reintentar». Bajar el
dato de allá al documento (que la otra fuente gane si difieren) no es de telar: lo hace el programa que la sincroniza,
y telar lee lo que quedó. Lo que no tiene un lugar allá (una unidad sin llave al otro sistema) lo decide la orden: puede
salir bien sin hacer nada, y el dato vive solo en el documento.

```yaml
deal:
  ruta: "negocios/*/"
  campos:
    propuesta_responsable:
      tipo: persona
      nombre: quién la escribe
      vacio: sin asignar
      columna: despues
      al_cambiar: [python3, scripts/crm.py, ficha, "{documento}", "{campo}", "{valor}"]
```

La orden corre sin shell, en el repositorio del documento (si no está en uno, en su carpeta), con estos marcadores en
cada palabra:

| marcador | qué pone |
|---|---|
| `{valor}` | lo que se va a escribir, ya revisado contra la declaración (`""` si se quita) |
| `{antes}` | lo que decía |
| `{campo}` | la clave del campo |
| `{documento}` | la ruta entera del documento |
| `{carpeta}` | la carpeta del documento |
| `{frontmatter:x}` | lo que dice ahora la clave `x` de su frontmatter (`""` si no la tiene): la llave al otro sistema, por ejemplo |

Sale bien si termina con 0; su última línea va en lo que responde el cambio (`orden`). Si no, lo que dijo al último
(su error, o su salida) es el porqué. Deshacer pasa por la misma orden, con lo de antes: la otra fuente vuelve también.
Un `{otro}` que telar no conoce es un error del perfil, y `al_cambiar` con `manda` también (lo que manda otra fuente no
se cambia aquí). Si la orden sale bien y escribir el documento falla después, la otra fuente ya cambió: lo trae de
vuelta la próxima sincronización.

### Un campo en capas

Un campo que es el espejo de otro sistema no deja decir algo distinto de lo que dice ese sistema: lo suyo y el espejo son el
mismo dato. Con `capas`, son dos. Lo escrito en el campo (**a mano**) manda; si está vacío, vale el primero de sus
`capas` que diga algo.

```yaml
negocio:
  ruta: "negocios/*/"
  campos:
    responsable:
      tipo: persona
      vacio: sin responsable
      capas: [asignado, propietario]
    asignado:
      tipo: persona
      nombre: "CRM: asignado a"          # su nombre dice de dónde sale el valor
      vacio: sin asignar
      al_cambiar: [python3, scripts/crm.py, ficha, "{documento}", "{campo}", "{valor}"]
    propietario:
      tipo: persona
      nombre: "CRM: propietario"
      vacio: sin propietario
      manda: el CRM                      # sin `al_cambiar`: se ve, y nunca se escribe desde aquí
```

Cada capa es un campo común, con su línea en el documento; bajarla del otro sistema es del programa que lo sincroniza. Las
reglas (no cumplir una es un error del perfil):

- el campo con `capas` lleva `vacio` (vaciarlo es volver a lo que dicen ellas), y no lleva `al_cambiar` ni `manda`;
- una capa es del mismo `tipo`, no tiene capas propias y es de un solo campo;
- una capa no se cambia por su cuenta: su `al_cambiar` corre solo al resolver un conflicto con «actualizar».

**Lo que se ve.** El valor que rige y, tenue, de dónde sale («a mano», «CRM: asignado a»), en la ficha y en su columna; todas
las capas, en su globo. Una capa no tiene fila propia en la ficha, y se puede elegir como columna. Filtrar, agrupar y buscar van
por el valor que rige.

**El conflicto.** Lo hay si lo dicho a mano difiere de la capa que regiría sin eso, la primera que dice algo, sin mirar tildes ni
mayúsculas. Las de más abajo no cuentan: que otra persona sea la propietaria no contradice a la asignada. La columna lleva ⚠, y
la ficha lo dice con dos salidas:

- **actualizar** lleva lo dicho a mano a la primera capa con `al_cambiar`, desde arriba hasta la que difiere. Pregunta antes,
  porque sale de telar, y no se deshace desde aquí. Lo dicho a mano se queda: si el otro sistema cambia después, aparece un
  conflicto nuevo, y no un cambio callado. Sin una capa así, no se ofrece. Solo está en la página: la CLI no la tiene;
- **dejar así, a propósito** no avisa más de ese par de valores. Queda en el documento, al lado del campo:
  `responsable_a_proposito: Ana Pérez en vez de Bruno Soto`. Si cualquiera de los dos cambia, la frase ya no calza y el aviso
  vuelve. También `telar objeto proyecto:negocios/faro campo responsable --a-proposito`.

`telar doctor` cuenta los conflictos abiertos de cada campo y nombra los primeros; los dejados a propósito, aparte.

#### Lo que heredan sus tareas

Con `de_sus_tareas: true` en un campo `persona`, con capas o sin ellas, su valor es también de quién son las tareas de la unidad
que no lo dicen. Se calcula al leerlas y no se escribe en ninguna: si cambia el responsable, cambian con él. La página muestra el
heredado tenue, como el de una casilla.

- **Hereda la que no dice `dueno`**, si no la tiene un agente ni un tercero. Vaciar el `dueno` de una que lo repetía basta para
  que siga al de su unidad. En la carpeta única, una con impedimento no hereda: es de la persona de la instalación.
- **La unidad es la más cercana** hacia arriba de lo que trata la tarea. Si esa no tiene un responsable, no se busca más arriba.
- **Cuenta como si lo dijera**: en «mías», en `--dueno` y en lo que está sin dueño.
- **Si el dueño de una tarea es otro**, el ícono de asignarla lo dice («su negocio: Ana Pérez»), y también si ese responsable
  tiene un conflicto abierto. En la de un agente no, porque trabaja por esa persona.

Donde el repositorio exige el `dueno` al crear una tarea, `hereda_dueno: true` lo da por dicho ([las tareas de cada
proyecto](#las-tareas-de-cada-proyecto-telartareasyaml)).

**Para estrenarlos.** Un telar anterior a `capas` y `de_sus_tareas` rechaza el perfil entero que las trae: se declaran cuando todas las máquinas que
leen ese repositorio las entiendan.

El título se lee como se ve, sin las barras con que markdown escapa la puntuación:
`# 01\. Reconocimiento` (la barra evita que el número abra una lista) es «01.
Reconocimiento» en todas las vistas. Dentro de un `código` las barras se quedan.

## Secciones

Una sección dice **dónde** está algo (`encabezado`) y **qué forma** tiene (`tipo`).

| `tipo` | Devuelve |
|---|---|
| `linea` | una línea. Si el `encabezado` tiene un grupo de captura, el valor es ese grupo: así el título sale del propio encabezado. Si no, la primera línea del cuerpo. |
| `parrafo` | el primer párrafo de texto del cuerpo, con los saltos unidos |
| `texto` | el cuerpo entero, tal cual |
| `lista` | las viñetas del cuerpo, en orden |
| `casillas` | las viñetas con casilla: `[ ]` pendiente, `[x]` hecha, `[>]` en curso |
| `tabla` | las filas `\| clave \| valor \|` del cuerpo, como diccionario |

| Clave | Por defecto | Qué es |
|---|---|---|
| `tipo` | `texto` | de la tabla de arriba |
| `encabezado` | — | expresión regular contra la línea del encabezado. **Sin ella la sección no está anclada**: se busca lo primero del documento que calce con el tipo |
| `maximo` | `0` (sin tope) | tope de elementos, para los tipos que devuelven varios |
| `requerida` | `false` | si falta, el documento no cumple lo que su repositorio prometió, y telar lo dice |

### Los tres nombres que telar entiende

El nombre de una sección es libre, pero tres significan algo:

| Nombre | telar lo usa para |
|---|---|
| `titulo` | cómo se llama el hilo cuando no tiene nombre propio |
| `estado` | la línea que se muestra bajo cada hilo |
| `pendientes` | lo que queda por hacer, con su marca de hecho / en curso |

Todo lo demás se lee y se guarda igual, y lo dibuja quien sepa qué significa. Un
`esperando` o un `ficha` valen lo mismo para telar: datos con nombre.

### El formato de una casilla

Una casilla de `pendientes` dice de quién es y qué hay que hacer, y si tiene fecha, cuál:

```markdown
---
responsable: Ana Pérez
---
## Pendientes

- [ ] @Leo Ruiz: revisar el contrato @deadline(2026-12-20)
- [ ] medir el alcance en una noche de niebla
```

- **Quién**: `@Nombre Apellido:` al comienzo (también `@owner(Nombre Apellido)`, en cualquier parte). Una casilla sin
  marca es del `responsable:` del frontmatter de su documento, el de la unidad: la segunda de arriba es de Ana Pérez.
  La marca de la línea manda sobre lo heredado.
- **Cuándo**: `@deadline(AAAA-MM-DD)`, si tiene fecha.
- **Una tarea no se copia como casilla.** Lo que ya es una tarea (`tarea:T84`) se trabaja en su ficha; una casilla que
  empieza con el código de una que existe («T84: …», «T84, T85: …»), o que lleva su id (`<!-- id: T84 -->`), es una
  copia. No se pasa a un archivo: se marca, si la tarea ya se cerró, o se une a ella (`unir`), y lo que decía de más va
  a su historia.

telar no adivina el dueño desde la prosa («Ana: …», «(Leo; …)»). Lo que no cumple el formato (no se sabe de quién es,
o copia una tarea) no se esconde: `telar objeto tarea:` dice por qué (`campos.fuera_de_formato`), la página lo muestra
aparte, en el filtro «fuera de formato», y no lo cuenta como de nadie. Para corregirlo, `telar objeto tarea:
--fuera-de-formato` las lista con su motivo, y `--sin-marca`, las que heredan su responsable, para escribirles la marca
propia ([contratos.md](contratos.md), «Las tareas: dos lugares, un tipo»).

### La regex es contra el encabezado, no contra el cuerpo

`encabezado` calza la **línea del título de la sección**; el cuerpo es lo que va
desde ahí hasta el próximo encabezado del mismo nivel o mayor. Por eso
`'^##\s+Estado'` toma la sección entera y no solo esa línea, y por eso
`'^##\s+Estado(?! anterior)'` sirve para saltarse una sección vecina que empieza
igual.

## Acciones

Lo que el repositorio ofrece hacer sobre un hilo. telar no adivina órdenes: corre
las declaradas, y ninguna otra.

| Clave | Obligatoria | Qué es |
|---|---|---|
| `nombre` | sí | cómo se la llama (`telar accion revisar`) |
| `comando` | sí | **lista de palabras**, no una línea de shell |
| `descripcion` | no | una línea |
| `tecla` | no | una letra, sugerencia para la interfaz |
| `donde` | no (`hilo`) | el `cwd`: `hilo` (la carpeta del hilo) o `raiz` |
| `confirmar` | no (`false`) | si la interfaz pregunta antes de correrla |

El comando es una lista porque así no hay shell en el medio, y sin shell en el
medio no hay una carpeta con comillas en el nombre convertida en dos argumentos, ni
un `;` de alguien convertido en otra orden. Si de verdad hace falta una shell, se
pide explícita: `["sh", "-c", "…"]`, a la vista.

Marcadores que telar reemplaza en cada palabra: `{ruta}` (la carpeta del hilo),
`{hilo}` (su nombre), `{documento}` (el archivo parseado).

## La carpeta `.telar/`

Lo que un repositorio le dice a telar vive en una carpeta, `.telar/`, en su raíz, como `.github/` o `.claude/`:

| archivo | qué es | en git |
| --- | --- | --- |
| `perfil.yaml` | este perfil: lo del equipo, igual para todos | sí |
| `local.yaml` | lo de cada persona, encima del perfil | no: agrégalo a `.gitignore` |
| `fechas.yaml` | los mapas de fechas: cómo se leen los cronogramas que no tienen la forma de por defecto (abajo, «Mapas de fechas») | sí |
| `productos.yaml` | qué unidades son productos (lo que se vende) y cómo son sus ideas: el backlog y el tablero del módulo productos (abajo, «Productos») | sí |
| `tareas.yaml` | en qué carpetas van las tareas de archivo de cada proyecto (abajo, «Las tareas de cada proyecto») | sí |
| `rutinas.yaml` | en qué carpeta está lo que se repite (abajo, «Las rutinas») | sí |
| `compilados.yaml` | cómo se vuelve a generar lo compilado (lo que `.gitattributes` marca con `merge=telar-compilado`) y de qué fuentes sale: `telar hilo fusionar` lo corre cuando la rama de un hijo lo toca o toca sus fuentes, en vez de negarse por un choque en lo que sale de un comando, y `telar desplegar` avisa si no corresponde (abajo, «Lo compilado») | sí |
| `despliegue.yaml` | cómo se despliega en cada máquina donde vive: qué preparar, qué servicios reiniciar, qué hacer después y qué comprobar (`telar desplegar`; abajo, «El despliegue») | sí |
| `changelog.yaml` | que el CHANGELOG va por fragmentos: cada hijo con rama escribe su entrada en un archivo propio y `telar hilo fusionar` la pasa a `[Unreleased]` (abajo, «El CHANGELOG por fragmentos») | sí |
| `equipo.yaml` | el equipo que trabaja en este repositorio: su bus, quién aprueba a las personas nuevas, sus módulos y los programas que hacen falta (`telar instalar --unirse`, docs/arquitectura.md, «Entre máquinas: el bus») | sí |

`local.yaml` tiene la misma forma que el perfil y se lee encima de él: un valor suyo reemplaza al del perfil,
un mapa se mezcla clave por clave (cambiar la `etiqueta` de un arquetipo no borra su `ruta`), y un `null`
quita la clave (`deal: null` esconde ese arquetipo solo para esa persona). Un perfil pedido a mano
(`[repos.<nombre>] perfil`, `[telar] perfil`) se lee solo, sin `local.yaml`.

`telar doctor` avisa si encuentra un `telar-perfil.yaml` suelto en la raíz, que telar ya no lee (el arreglo:
`git mv telar-perfil.yaml .telar/perfil.yaml`), y si `local.yaml` quedó en git.

Un `equipo.yaml`:

```yaml
nombre: faro                      # el equipo (minúsculas)
administra: ana                   # quién aprueba a las personas nuevas: su nombre en el bus
bus: nats://100.64.0.10:4222      # el bus del equipo
puerta: http://100.64.0.10:8780   # opcional: dónde se pide entrar; por defecto, la página de la máquina del bus
modulos:                          # opcional: los que instala quien se une
  grafo: https://github.com/alguien/telar-grafo
requiere: [tmux, claude, tailscale, git]
agente:                           # opcional: el [agente] de quien se une, si no tiene uno
  nombre: claude-code
  carpeta: raiz                   # Claude en la raíz del repositorio: su CLAUDE.md y sus skills
```

Quien se une desde otra máquina suya (su servidor) copia antes su clave (`~/.config/telar/bus.token`): la puerta
dice que ya tiene cuenta, y esa máquina entra con ella sin pedido nuevo. Nada secreto ni personal va ahí: cada persona genera su secreto en su máquina.

## Lo compilado: `.telar/compilados.yaml`

Un archivo que sale de un comando (un paquete de la página, un CSS armado) choca cada vez que dos ramas lo tocan, y no
se resuelve a mano: se toma cualquiera de las dos versiones y se vuelve a generar. Un repositorio lo declara en dos
partes. Qué es compilado, en `.gitattributes` (lo que git ya entiende):

```
src/web/app.js   merge=telar-compilado
```

Y cómo se genera, en `.telar/compilados.yaml`: cada comando, en su carpeta (desde la raíz; sin shell, como en una
terminal), en orden, y de qué sale (`fuentes`: rutas desde la raíz, como `si_cambia` del despliegue: `*` cruza
carpetas y `x/` es todo lo de adentro).

```yaml
comandos:
  - carpeta: web
    comando: npm run compilar
    fuentes: [web/src/, web/package.json]
```

Con eso, `telar hilo fusionar` no se niega por lo compilado: si la rama de un hijo lo toca, o toca sus `fuentes`,
fusiona en un worktree temporal, corre los comandos (con los `node_modules` de la carpeta del padre enlazados) y
commitea la fusión con lo generado (docs/contratos.md, `telar hilo <verbo> --json`). Las fuentes importan: una rama
que cambió el CSS y no lo compilado lo dejaría viejo en la base, y se desplegaría así. Sin `fuentes`, solo cuenta
tocar lo compilado. Como red, `telar desplegar` lo vuelve a generar en un worktree temporal del commit que despliega
(si lo que cambia toca las fuentes o lo compilado) y avisa si lo commiteado no corresponde (`compilados` en su
`--json`); no niega el despliegue. Y `telar hilo hijo --rama` deja definido el driver de git
`telar-compilado` solo para los worktrees del repositorio (en un archivo al lado de su `.git/config`, que este incluye
con `includeIf "gitdir:…/worktrees/"`): ahí un `git merge` de la base se queda con la versión de la rama y no se
detiene. En la carpeta principal no se define, y lo compilado sigue chocando como siempre: un `git pull` no deja un
compilado viejo sin que nadie lo vea.

## El despliegue: `.telar/despliegue.yaml`

`telar desplegar` deja corriendo lo que está en la rama principal en cada máquina donde vive el repositorio (esta y
las de `[remotos]`; docs/desarrollar.md, «Llevarlo a las máquinas»). Lo que es del repositorio lo dice él: qué hay
que hacer con su código en una máquina para que corra. Lo que es de cada máquina (dónde está el repositorio allá, si
usa systemd o launchd) no va aquí: sale de la configuración de quien despliega y de la máquina misma
(docs/configuracion.md, «`telar desplegar`»). Un repositorio sin este archivo no se despliega.

```yaml
rama: main                        # opcional: la que se despliega (main por defecto)

preparar:                         # antes de reiniciar, en la carpeta del repositorio de cada máquina, en orden
  - comando: bin/compilar
    si_cambia: [puente/]          # solo si cambió algo de esto desde lo que corre en esa máquina
    si_corre: mi-puente           # solo donde está instalado ese servicio (uno de los de abajo)

servicios:                        # lo que corre este código: se reinicia donde esté instalado (si no, se salta)
  - systemd: mi-puente            # su unidad de usuario en Linux (systemctl --user)
    launchd: com.ejemplo.puente   # su etiqueta en macOS (launchctl, gui/<uid>)
    si_cambia: [puente/, bin/]
  - systemd: telar-serve          # el de telar, para que vea las consultas nuevas de un módulo
    launchd: com.telar.serve

despues:                          # con el código nuevo ya corriendo
  - comando: telar agente instalar --si
    si_cambia: [agente/]

comprobar:                        # que quedó: en cada máquina, también en las que ya estaban al día
  - pagina: /pagina.json          # GET en la página de telar de esa máquina, con su llave
    igual: firma                  # este campo de su JSON, el mismo en todas las máquinas
    sigue: 15                     # y a 15 s de contestar, que conteste de nuevo (0 por defecto: no se pide otra vez)
  - comando: bin/estado           # o un comando, que salga con 0
    plazo: 10                     # segundos para que conteste (30 por defecto): el servicio puede estar arrancando
```

Un comando corre con bash en la carpeta del repositorio (en otra máquina, con el PATH de una sesión: `bash -lc` por
ssh), y uno que sale con algo distinto de 0 detiene el despliegue. `si_cambia` son rutas desde la raíz del
repositorio, con `*` (que también cruza carpetas) o terminadas en `/` (todo lo de adentro), contra lo que cambió desde
el último despliegue en esa máquina (`refs/telar/desplegado`); sin `si_cambia`, cualquier cambio cuenta. Una máquina
que ya corre el commit no prepara ni reinicia nada, y una en la que nunca se desplegó con `telar desplegar` lo hace
todo. Un servicio se nombra en uno de los dos sistemas o en los dos; `si_corre` lo nombra por cualquiera de sus
nombres.

`pagina` le pide la ruta a la página que sirve el `telar serve` de esa máquina, en su puerto de verdad (lo que dice su
`/salud`, `web`) y con su llave (`~/.config/telar/panel.llave`), que no sale de ella: `/pagina.json` dice qué página
sirve; `/api/…`, la API detrás de la página. Con `sigue`, se pide otra vez a esos segundos de la primera respuesta, y
si ya no contesta, el despliegue falla: un servicio que arranca y se cae a los pocos segundos pasaba la primera. El de
telar mismo está en su `.telar/despliegue.yaml`.
## El CHANGELOG por fragmentos: `.telar/changelog.yaml`

Dos ramas que escriben en el CHANGELOG chocan siempre: las dos agregan arriba, en `[Unreleased]`. Un repositorio que
declara `.telar/changelog.yaml` lo junta por fragmentos: el hijo con rama escribe su entrada en un archivo propio de la
carpeta (`changelog.d/<rama>.md`), y `telar hilo fusionar` la pasa a `[Unreleased]` y borra el archivo, en el mismo
commit de la fusión (docs/contratos.md, `telar hilo <verbo> --json`).

```yaml
archivo: CHANGELOG.md        # el CHANGELOG, desde la raíz
carpeta: changelog.d         # los fragmentos: cada .md de ahí, salvo su README.md
ancho: 120                   # opcional: el largo máximo de una línea del fragmento
negrita: true                # opcional: cada entrada empieza con su primera oración en negrita («- **…**»)
secciones: [Added, Changed, Deprecated, Removed, Fixed, Security]   # opcional: las que valen, en su orden
```

Un fragmento es un pedazo del CHANGELOG con una o más secciones, cada una con sus entradas: cada entrada empieza con
`- ` y sus líneas siguientes van sangradas en dos espacios. Cada sección va arriba de la suya en `[Unreleased]`; la
que falta se crea en el orden de `secciones`, y `[Unreleased]`, arriba de la primera versión, si tampoco está. Un
fragmento mal formado (otra sección, texto antes de la primera, una línea que no es entrada, más ancho que `ancho`)
hace que fusionar se niegue antes de tocar nada. Sin la declaración, fusionar hace lo de siempre.

## Las tareas de cada proyecto: `.telar/tareas.yaml`

Un repositorio que escriben varias personas puede guardar sus tareas en archivos, cada una junto a lo suyo:
`proyectos/faro/tareas/far-3f9a.md`. Lo declara; sin declararlo, un `tareas/` es una carpeta cualquiera.

```yaml
version: 1
carpetas: ["**/tareas"]        # rutas o globs desde la raíz del repositorio; el último tramo, un nombre sin comodín
fuera: [archivo/tareas]        # opcional: las que calzan y no son de tareas
rige: true                     # opcional: una tarea nueva tiene que decir quién la tiene y qué la cierra
solo_con_impedimento: [Ana Pérez]   # opcional: a quiénes una tarea activa solo se les deja con su impedimento
hereda_dueno: true             # opcional: la de una persona puede no decir su dueno, si su proyecto tiene un responsable
```

Y cada carpeta dice con qué empiezan sus ids, en el frontmatter de su `README.md`. Las de adentro lo heredan del más
cercano hacia arriba que lo diga:

```yaml
prefijo_tareas: far            # de 2 a 5 letras minúsculas: sus tareas son far-3f9a, far-02c1…
```

Con las dos cosas, las tareas nuevas que tratan de algo de ahí (`sobre`) nacen ahí. Sin prefijo no se crea ninguna: van a la
carpeta de `[tipos.tarea]`, y telar dice por qué. Las que ya están se leen igual. Vale para la raíz y los `[repos]`. Una
clave que telar no conoce se ignora.

Una tarea es la de siempre (su formato, en `telar.tipos.tarea`), con estos campos más, opcionales mientras el repositorio no
diga `rige: true`:

```
---
titulo: Pintar la torre
estado: activa
quien_la_tiene: agente
cierra_cuando: hay una foto de la torre pintada en la carpeta
dueno: Faro
sobre: proyectos/faro, https://ejemplo.invalid/pintura
creada: 2026-12-01
prioridad: 2
---
La pintura está comprada.

## Las rutinas: `.telar/rutinas.yaml`

Un repositorio dice dónde está lo que se repite, y telar junta lo de todos los que lo dicen (la raíz y los `[repos]`):

```yaml
carpeta: operacion/rutinas     # un <slug>.md por rutina, desde la raíz del repositorio
```

Se ven en «tareas › rutinas» y con `telar rutinas`. Un `README.md` en esa carpeta no es una rutina. Lo de un equipo va en el
repositorio del equipo; lo de una persona, en el suyo. El archivo, las pruebas y la cuenta: docs/contratos.md, «`telar rutinas
--json`».

## Historia
- 2026-12-01 [creada] del acta
```

| campo | qué dice |
| --- | --- |
| `quien_la_tiene` | quién puede moverla hoy: `agente`, `persona` (con su `impedimento`, esperando una decisión suya, o el trabajo propio de una persona del equipo), `tercero` (y a quién espera) o `nadie` (algún día, o espera a otra tarea) |
| `cierra_cuando` | qué hecho la da por terminada |
| `sobre` | de qué trata: rutas del repositorio, URL o identificadores con tipo, con comas (una coma dentro de una URL, `%2C`). La primera ruta es la de la carpeta donde vive |
| `desde` | desde qué día se muestra (AAAA-MM-DD, a más tardar el de `vence`). Antes no sale en las listas ni es de la persona |
| `clase` | `contingencia`, la de siempre, o `cadencia`: nace del ritmo del proyecto, y `sobre` nombra su evento o su hito (`fecha:<id>`), que así se ve preparado |
| `prioridad` | de 0, la más urgente, a 3; al nacer, 2. Si `sobre` nombra una fecha y nadie la cambió, sube sola al acercarse ese día ([contratos.md](contratos.md#la-prioridad-que-sube-sola)) |
| `revisada` | la última vez que alguien comprobó que sigue viva (AAAA-MM-DD). La pone `revisar` ([contratos.md](contratos.md#revisar-una-tarea)), y `confirmar` en un cierre deducido |
| `antes` | los ids que tuvo antes de mudarse, con comas (`T672`): `tarea:T672` la sigue nombrando |

`desde` y `clase` valen también en la carpeta de `[tipos.tarea]`, y ningún repositorio los exige
([contratos](contratos.md#desde-cuándo-se-muestra-y-de-qué-clase-es)). Para lo que se repite, la tarea de cada vez se crea con
anticipación y con su `desde`: está escrita, y no pide atención antes de su día.

Una acción de telar que cambia el estado pone al día `quien_la_tiene`, aunque el archivo no lo traiga. Quién es del
equipo lo dice `personas:` en `.telar/equipo.yaml`, si el repositorio lo tiene; si no, es del equipo quien no es la
persona de la instalación ni un agente.

**A quién no le vale el trabajo propio.** Una persona del equipo tiene en `activa` lo que hace ella, sin impedimento. Para
algunas eso no basta: lo que es suyo sin más no se distingue de lo que nadie miró, y una tarea se les deja con lo que le
impide a un agente hacerla, o esperando una decisión. `solo_con_impedimento` dice quiénes son, con el nombre que llevan en
`dueno` («Ana» también es «Ana Pérez»; «Ana Soto», no), y vale en todas las máquinas. Con la lista vacía (`[]`), el trabajo
propio vale para todas. Sin la clave, es la persona de cada instalación: en un repositorio de equipo conviene decirla, o
nadie que use telar podrá tener trabajo propio en su máquina.

En la máquina de una que sí lo tiene, esas tareas salen en «mías», y un agente se las puede asignar sin impedimento.

Cuando se cierra una tarea, las que la esperaban (`espera: tarea:far-3f9a`) vuelven a estar activas, con una línea en su historia que dice por qué.

**Exigirlos al crear.** Con `rige: true`, telar no crea en ese repositorio una tarea abierta que no diga `cierra_cuando` y una
de estas filas:

| `quien_la_tiene` | qué más lleva |
| --- | --- |
| `agente` | `dueno`: el agente que la hace |
| `persona` | `impedimento` (`<categoría> · <cuál>`) y `dueno`: la persona |
| `persona` | `dueno`: alguien del equipo, si es trabajo propio suyo. No vale para las de `solo_con_impedimento` |
| `persona` | lo de las dos anteriores sin `dueno`, con `hereda_dueno: true` y un responsable en su unidad ([lo que heredan sus tareas](#lo-que-heredan-sus-tareas)): vale como si lo dijera |
| `tercero` | `espera`: a quién de afuera |
| `nadie` | `estado: algun-dia`; o `espera: tarea:<id>`, la que tiene que cerrarse antes |

(La que espera una decisión también la tiene una persona, pero nace a nombre de quien la trabaja: la decisión se plantea
después, sobre ella.) Rige para quien sea, por cualquier camino: `crear`, `a_archivo`, `mover` desde otro repositorio o desde la
carpeta única, la tarea que nace de una idea, y la página, que pregunta lo que falta. El rechazo dice qué falta, qué vale y la
orden entera para repetirla ([contratos](contratos.md#lo-que-un-repositorio-exige-al-crear)). Una casilla que ya estaba hecha
pasa igual: no la tiene nadie. Lo escrito a mano no se puede rechazar: lo dice `telar tareas validar`. Sin `rige`, o con
`rige: false`, nada se rechaza; con otro valor tampoco, y telar lo avisa.

En una carpeta de tareas solo se leen los archivos que se llaman como una: `<prefijo>-<4 cifras hexadecimales>.md`. Un
`T672.md` (los números son de la carpeta de `[tipos.tarea]`) u otro `.md` que no sea el README no se lee, y telar lo
dice (en la lista de tareas y en `telar tareas validar`). Para traer una de la carpeta de `[tipos.tarea]`, se le da un
id del proyecto y el viejo va en `antes`.

La sección `## Pendientes` del `README.md` de la carpeta es su índice: una línea por tarea abierta, `- [Pintar la
torre](tareas/far-3f9a.md) · Faro · vence 2026-12-30`. telar escribe la de la tarea que crea, cambia o cierra, y ninguna
otra. Una nueva entra en la lista ordenada por id: antes de la primera línea con un id mayor, o al final. Los ids son al
azar, así que dos que escriben a la vez casi nunca tocan la misma línea. Si la lista no está ordenada, se inserta igual,
sin reordenar lo que ya está, y nada exige el orden. Un agente la cierra diciendo con qué se sabe que está hecha o por qué no
se hizo ([contratos](contratos.md#quién-cierra)); a la persona no se le exige. Al cerrarse, la tarea sale del índice y su archivo se queda donde
está. Un README sin la sección no lleva índice, y nada se lo exige.

Dos copias que agregan una tarea a la vez escriben la misma zona del README, y git choca. Lo mismo si una anota en una
tarea y la otra la cierra: las dos escriben al final de su archivo. Para que no, el repositorio marca sus README y sus
tareas en `.gitattributes`:

```
README.md             merge=telar-indice
**/tareas/*-????.md   merge=telar-tarea
```

Con eso, lo que telar sube (`telar commit`, `telar repos traer`) fusiona el índice solo: queda lo que agregó cada lado y
sale lo que cerró cualquiera, y lo demás del README choca como siempre. Y fusiona cada tarea por partes: el encabezado
clave por clave, y la historia con las líneas de los dos lados; la misma clave cambiada distinto en los dos choca como
siempre (contratos, `telar tareas indice`). telar define los dos drivers en cada orden que rebasa o junta, sin escribir
en la configuración de nadie; quien no tiene telar fusiona como siempre. Para que también lo haga un `git pull` a mano, se define una vez en esa copia: `git config
merge.telar-indice.driver "telar tareas indice --fusionar %O %A %B %L %P %S %X %Y"` y `git config
merge.telar-tarea.driver "telar tareas fusionar %O %A %B %L %P %S %X %Y"`. `telar doctor` avisa si un repositorio con
tareas no marca sus README o sus tareas. `telar tareas indice [carpeta]` rehace el índice desde los archivos, y
resuelve un choque que quedó dentro de él.

**Una casilla ya no es una tarea.** En estos repositorios, una casilla abierta (`- [ ]`) de un `README.md` o un `HANDOFF.md`
enlaza a su tarea (`- [ ] [Pintar la torre](tareas/far-3f9a.md)`) o sobra. `telar tareas validar` avisa cada una que no
enlaza a una que exista, con su línea y contadas por carpeta, también en las carpetas que todavía no tienen `tareas/`;
`telar doctor` dice cuántas quedan. Es un aviso: no cambia con qué sale la orden. Una lista de casillas que no es de
tareas, como la de verificación de un documento, se deja afuera con una marca en la línea de antes:

```markdown
<!-- no son tareas -->
- [ ] el eje gira
- [ ] el freno agarra
```

La marca vale para la lista que la sigue (entre las dos, solo líneas en blanco) hasta la primera línea sin sangría que no
es una viñeta: un título, un párrafo. Otra lista lleva la suya. Donde un repositorio no declara tareas por carpeta, o en
las carpetas que su declaración no nombra, las casillas siguen siendo pendientes y no se avisa nada.

`telar tareas validar [carpeta]` dice qué le falta a cada una, sin cambiar nada
([contratos](contratos.md#telar-tareas-validar-carpeta---json)). Una casilla se pasa a su archivo con `telar objeto
tarea:<id> a_archivo`. Una tarea se muda a otra carpeta, de este repositorio o de otro, con `telar objeto tarea:<id>
mover --params '{"a": "<carpeta>"}'`: lleva el prefijo de allá, y si su id cambia, el de antes queda en `antes` y la
sigue nombrando. En el origen no queda nada.

## Mapas de fechas: `.telar/fechas.yaml`

`telar fechas` ([contratos](contratos.md#telar-fechas---json)) lee sin que nadie lo diga la tabla `## Cronograma` de
cada unidad, por el nombre de cada columna. Un cronograma con otra forma (otras secciones, otros nombres de
columna, fechas escritas de otra manera, su propio vocabulario de estados, el proyecto nombrado por un código) se lee
con un **mapa**: dice qué secciones son cronogramas y de dónde sale cada campo. Lo que el mapa no dice se busca
por el nombre de la columna, como sin mapa.

```yaml
version: 1
mapas:
  sesiones:
    secciones: '^##\s+(Junio|Julio|Agosto)\s*$'   # una expresión, o una lista; «## Sesiones» vale tal cual
    campos:
      clase: sesion                                  # un valor: igual en todas las filas
      inicio: { columna: Fecha, formato: "EEE d-MMM", año: "frontmatter:actualizado" }
      hora: { columna: Hora, formato: "HH:mm", rango: "–" }
      titulo: "{Cliente} · {Programa}"               # una plantilla sobre las columnas
      responsable: { columna: Relator }
      estado: { columna: Estado, valores: { dictado: hecho, confirmado: pendiente } }
      proyecto: { columna: Proyecto, buscar: codigo } # 70 → la unidad cuyo frontmatter dice «codigo: 70»
documentos:                                          # qué documentos se leen con qué mapa (globs desde aquí)
  - { ruta: equipo/calendario.md, mapa: sesiones }
```

Un documento también puede decir su mapa en su frontmatter, `fechas: sesiones`, que manda sobre `documentos:`
(o el mapa entero ahí mismo, o `{ mapa: sesiones, secciones: "## Otra" }` para cambiarle algo). Los documentos que
nombra `documentos:` se leen además de los de las unidades.

| En un campo | Qué hace |
| --- | --- |
| `columna` | de qué columna sale (por su nombre, sin tildes ni mayúsculas; si no calza entero, por su comienzo) |
| `formato` | el patrón de fecha de Unicode (LDML, el de CLDR e `Intl`): `d-MMM` «17-nov», `EEE d-MMM` «mar 17-nov», `dd/MM/yyyy`, `d 'de' MMMM`, `HH:mm`. Sin él, `AAAA-MM-DD`, `DD-MM-AAAA`, `DD-mes` o un mes entero (`2026-08`) |
| `idioma` | el de los nombres de meses y días (`es` por defecto; `en`; otros con Babel instalado) |
| `rango` | el separador de una celda que trae inicio y fin («10:00–12:00», «3 al 5-jun»: lo que le falta a la primera mitad lo pone la segunda) |
| `año` | el de una fecha que no lo trae: un número, o `frontmatter:<clave>` (el año de esa clave del documento); si no, el año en curso |
| `valores` | lo que dice la celda → lo que significa (`dictado: hecho`), sin tildes ni mayúsculas |
| `buscar` | con `proyecto`: la clave del frontmatter de las unidades que dice ese valor |

Un `patron:` en el mapa lee listas en vez de tablas: cada línea de la sección que calza es una fila, y sus grupos con
nombre son sus columnas (`'^- (?P<inicio>\S+): (?P<titulo>.+)$'`). De qué proyecto es una fila sin `proyecto` en el
mapa: en un documento que no es el de una unidad, la de su enlace (`[Faro](../faro/README.md)`); si no, la que
contiene el documento.

`telar fechas probar <archivo>` dice con qué mapa se lee un documento, qué filas leyó y cuáles saltó y por qué. Un
`fechas.yaml` mal escrito no se lleva a los demás: va a las `fallas` de `telar fechas`. Con `[repos]`, cada repositorio
trae el suyo, con sus rutas relativas a sí mismo.

## Productos: `.telar/productos.yaml`

Qué unidades del perfil son **productos** (lo que el equipo vende: servicios, cursos, productos de software) y cómo
son sus **ideas**: las mejoras y expansiones que todavía no son trabajo comprometido. Lo leen `telar productos` y el
módulo productos (una lista, un backlog y un tablero kanban). La forma corta, de un solo tipo:

```yaml
productos:
  arquetipo: servicio            # las unidades de este arquetipo son productos
  nombre: servicios              # cómo los llama este equipo
  campos:                        # lo que se muestra de cada uno: {titulo}, {campo:X} (su tabla),
    area: "{ruta:-2}"            #   {frontmatter:x} (el de su documento) y {ruta:N} (la parte N de su carpeta,
    vigencia: "{frontmatter:vigencia}"   #   contada desde el repositorio; -1 es la última)
ideas:                           # todo opcional: estos son los valores de fábrica
  carpeta: backlog               # dentro de cada producto
  estados: [idea, evaluando, priorizada, en-curso, lanzada, descartada]
  backlog: [idea, evaluando]     # las sin compromiso
  tablero: [priorizada, en-curso, lanzada]   # las columnas del tablero
  campos: [valor, esfuerzo, origen, responsable]
  opciones: { valor: [alto, medio, bajo], esfuerzo: [alto, medio, bajo] }
  mundo_tareas: ""               # el `mundo` de las tareas que nacen de una idea ("": el de la carpeta de su
                                 #   producto). `area_tareas`, la de antes, se traduce
```

**Varios tipos.** Lo que se vende no son solo servicios: también hay productos de software, que se construyen una vez y
sirven a varios clientes. `productos:` puede ser una lista de tipos, cada uno con su `arquetipo`, su `nombre` y sus
`campos` (un arquetipo, en un solo tipo); las ideas valen igual para todos. `telar productos` dice de qué tipo es cada
uno (`arquetipo` y `tipo`, el `nombre` de su tipo) y la pestaña los separa:

```yaml
productos:
  - arquetipo: servicio
    nombre: servicios
    campos: { area: "{ruta:-2}" }
  - arquetipo: producto          # su ficha no es un proyecto: va en el tipo de los productos
    nombre: productos
    campos: { estado: "{frontmatter:estado}", dueno: "{frontmatter:dueno}" }
```

**La ficha de un producto** es su casa: su carpeta (`negocio/productos/<producto>/README.md`, con su `backlog/` como la
de un servicio) dice qué es, su estado, quién lo lleva y sus repositorios. Lo demás de un producto está repartido: el
servicio que lo vende, los negocios que lo ofrecen, los proyectos que lo implementan, las iniciativas que lo usan. Cada
uno apunta al producto con un campo `referencia` (`producto: {tipo: referencia, a: producto}`, que escribe
`producto: <carpeta>` en su frontmatter) y telar arma la vista inversa (arriba, «La vista inversa»): cada producto trae
`apuntan`, por arquetipo.

**Sus repositorios** son la excepción: los nombra la ficha, en su frontmatter, con la clave `repositorios` (vale en el
documento de cualquier unidad). Una línea separada por comas, o una lista; cada uno es un remoto (`dueño/repo`, de
GitHub, o una URL: `https://…`, `git@…`), una ruta de su repositorio donde se monta un clon aparte (escrita suelta, una
que no tiene la forma `dueño/repo`: `clones/radar/`, `./x/y`), o un mapa con lo que haga falta (`remoto`, `ruta`,
`nombre`):

```yaml
repositorios: "acme/observatorio, acme/radar"            # la forma corta: remotos, separados por comas
repositorios:                                            # o una lista
  - acme/observatorio
  - { remoto: acme/radar, ruta: otros/radar-viejo }      # montado en otra carpeta que la del montaje
  - https://git.example.org/acme/observatorio-api
```

Un clon no está en cada máquina: si está montado se decide en cada una. Dónde se monta un remoto lo dice el `montaje`
del perfil de su repositorio (arriba, «El archivo entero»), un patrón con `{nombre}`, el nombre del repositorio remoto:
con `montaje: "clones/{nombre}"`, `acme/radar` está montado si `clones/radar` existe, no está vacía y su `origin` es
ese remoto (o no tiene); otro repositorio que se llame igual no cuenta. Con una `ruta` declarada, basta que su carpeta
exista y no esté vacía. Telar dice de cada uno por dónde se abre: su carpeta, si está montado; si no, su sitio remoto
(el declarado o, montado, el `origin` de su git). En `telar productos --json` y en `telar objeto`
(`campos.repositorios`): `[{nombre, ruta, montado, remoto, abre}]`, con `abre` `carpeta`, `remoto` o `""`.

`campos` puede ser también un mapa, con la forma de los campos de un arquetipo (arriba, «Los campos que se cambian»):
`responsable: {tipo: persona, vacio: sin responsable}`, `valor: {tipo: lista, valores: [alto, medio, bajo]}`. Entonces
`campos.estado.valores` hace de `estados` y los `valores` de cada lista, de `opciones`. En lista, `opciones` dice cuáles
son listas, `responsable` es una persona y los demás son texto; `origen` lo pone telar y no se cambia. El `titulo` de
una idea se cambia sin declararlo (un texto que no se deja vacío); declararlo en el mapa le cambia la forma.

Cada idea es un archivo en la carpeta de su producto (`<producto>/backlog/I03.md`) con frontmatter de campos sueltos
(`titulo`, `estado`, los de `campos`, `creada`), su texto y su `## Historia`; se puede editar a mano. telar la
escribe con versión (no pisa un cambio ajeno) y cambia solo las líneas de los campos que cambian, más una línea en
su historia. Al crear la primera, deja un `README.md` en la carpeta.

**Ideas y tareas.** Una tarea que en realidad es una idea se lleva al backlog de un producto (en su menú, «al_backlog»,
o `telar productos desde-tarea T84 <producto>`): nace la idea con su título y su texto (`origen: tarea:T84`) y la
tarea queda descartada diciendo adónde fue; si la tarea no se puede cerrar, la idea no queda. Al revés, una idea
abre tareas operativas (`telar productos tarea idea:… "título"`, o en su menú): con `proyecto` en su producto y
`origen` en la idea, que las muestra mientras sigan abiertas y las anota en su historia. Una idea es también un
objeto (`telar objeto idea:<producto>/I03`): moverla, abrir una tarea, anotar. Eso no commitea: lo escrito queda en el árbol de
trabajo del repositorio. Un campo cambiado como campo (`telar objeto idea:… campo estado priorizada`, o desde la
página) sí: ese archivo, al cerrarse la ventana de deshacer, como los de un proyecto. Un `productos.yaml` mal escrito va a las `fallas` de `telar productos`.

## Varios repositorios

Con `[repos]` en la configuración, cada repositorio trae su propio perfil, con rutas relativas a sí mismo, y
telar los junta: los arquetipos de cada uno pasan a ser relativos a la raíz y llevan de qué repo vienen. Si
dos perfiles reconocen la misma carpeta, gana el del repo más profundo. Así un repositorio compartido con un
equipo describe sus carpetas para todos, y el perfil personal de quien lo tiene dentro de su repo de vida no
necesita repetirlas. Las acciones se suman; con el mismo nombre, gana la del repo más profundo.

## Sin perfil: la convención mínima

Un repositorio sin `.telar/perfil.yaml` no queda fuera: rige el **perfil de casa**, que
cubre las tres formas en que la gente guarda su trabajo, sin pedirle que declare nada.

```yaml
arquetipos:
  proyecto:           { ruta: "*/",        documento: README.md }   # carpetas de la raíz
  proyecto anidado:   { ruta: "*/*/",      documento: README.md }   # proyectos/…, projects/…
  repositorio:        { ruta: "README.md" }                         # un repo, un proyecto
```

Los tres leen lo mismo, y sin anclar, porque sin perfil no se sabe cómo titula este
repositorio sus secciones:

```yaml
    secciones:
      titulo:     { tipo: linea, encabezado: '^#\s+(.+)$' }
      estado:     { tipo: parrafo }                # el primer párrafo
      pendientes: { tipo: casillas, maximo: 6 }    # la primera lista de casillas
```

Es el `telar.perfil.PERFIL_MINIMO`. Sirve para el primer día en cualquier carpeta; el
perfil propio se escribe cuando eso ya no alcanza —y `telar init --perfil` lo propone
mirando el repositorio: qué rutas tienen README y con qué encabezados titula sus
secciones.

## Errores

Igual que la configuración: telar prefiere quejarse a adivinar. Un `tipo` desconocido, una regex inválida, un `comando`
que es una cadena en vez de una lista, una `ruta` que se sale de la raíz o un valor que no sirve en una clave que telar
conoce (`programa: "no"`) son `ErrorDePerfil`, con la ruta de la clave en el mensaje (`arquetipos.proyecto.ruta: …`). Un
perfil a medias rompe todos los hilos a la vez, así que no se tolera a medias.

**Una clave que este telar no conoce** en un arquetipo, en una sección o arriba del perfil no es un error: es un aviso, y
el perfil carga igual, sin ella. El perfil de un equipo lo leen telares de varias versiones (cada máquina actualiza cuando
puede), y una clave que llegó en una versión nueva (`montaje`) no puede dejar sin perfil a las que todavía no la
tienen: en esas, el arquetipo se lee entero menos lo que no entienden. `telar doctor` y `telar perfil` (también en
`--json`, `avisos`) dicen cuál es, dónde y de qué repositorio; si no es de un telar más nuevo, está mal escrita. En una
acción, en cambio, una clave de más sigue siendo un error: una acción corre un comando, y un `confirmar` mal escrito no
se deja pasar callado. En un campo, es un aviso y **ese campo no se lee** (no solo la clave, que podía decir que no se
cambia), ni el que lo tiene entre sus `capas`; los demás, sí. Un telar de antes de esta regla rechaza el perfil entero.
Declararla desde ⚙ o con `telar campos` sigue siendo un error.
