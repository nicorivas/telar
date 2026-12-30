// El dashboard: el día entero en el área central de la página (por dentro, `telar hoy`).
//
// Este archivo es el núcleo: monta la vista (vista.ts), lee la configuración y el día, lleva las pestañas, las
// teclas y los atajos de [atajos] (con un clic, nunca con una tecla), y le pasa cada acción de la página a la pantalla que la tiene. Cada pantalla
// vive en su archivo de esta carpeta, con su estado, su HTML y sus acciones; lo que el núcleo les da está en
// pantalla.ts (el Tablero). La configuración (⚙) vive en config/.
//
// Tres cosas y en este orden, el mismo de `telar hoy` en la terminal: lo que ya tiene hora,
// quién te espera, y lo que está por hacer. Nada más. Lo que saldría de un proveedor que no
// está declarado no aparece porque no existe, y eso se dice en vez de dejar un hueco.

import * as entidades from '../../web/entidades';
import * as ui from '../../web/ui';
import * as cli from '../../cli';
import { hace } from '../../estilo';
import { modelo } from '../../modelo';
import * as rutas from '../../rutas';
import { Dia, conLoSalido, dia, diaGuardado, filasDe, olvidarDia, seccion, soloDelMundo, yo } from './dia';
import { conLoPendiente, olvidarConfirmado } from './optimista';
import type { Numeros } from '../../web/cambios';
import { PantallaCalendario } from './plan';
import { PantallaProyectos } from './proyectos';
import { PantallaListaTareas } from './lista-tareas';
import { Configuracion } from './config/configuracion';
import { type Accion, BARRA_DE, type EnBarra, ICONO_VISTA, type NombrePantalla, type Pantalla, type Tablero, abrirEnlace, PESTANA_DE_SECCION, SECCION_DE_PANTALLA, SUBPESTANAS } from './pantalla';
import { type AccionDePantalla, barra as barraPantalla, type VistaDePantalla } from '../../componentes/pantalla';
import { I } from '../../web/iconos';
import { type MensajeDia, montarDia, type VistaDia, type Visto } from './vista';
import { PantallaEquipo } from './equipo';
import { PantallaAgentes } from './agentes';
import { Paginas } from './pagina';
import { atender as atenderLocal, nombreDeDestino, type Elegido, type PedidoDeLienzo } from './pedidos-locales';
import { PantallaTareas } from './tareas';
import { PantallaBloques } from './bloques';
import type { Abierto } from '../../web/barra-unica';
import { dePestana } from '../../componentes/direccion';
import { PantallaSecciones } from './secciones';
import { PantallaEsperando } from './esperando';
import { PantallaRutinas } from './rutinas';
import { PantallaBarrido } from './barrido';
import { TareasSueltas } from './tareas-sueltas';
import { PantallaDecisiones } from './decisiones';
import { PantallaTactica } from './tactica';
import type { Decision } from '../../componentes/tactica';
import { PantallaTodo } from './todo';
import { delModo, ordenarPestanas, sinRepetir } from './orden-pestanas';
import * as modos from '../../web/modos';
import { atajosDe } from '../../web/atajos-pestanas';
import * as mundo from '../../web/mundo';

/** La pestaña que se fue el 3-dic-2026: lo suyo se despliega en Ahora de táctica. */
const RETIRADA_AHORA = 'ahora';

/** Lo que va con un mensaje sobre la pantalla misma: cuál es, qué la filtra y qué muestra (las primeras filas), y cómo leer el
 *  resto. Es lo que la persona ve al escribir «¿qué está atrasado aquí?». */
function contextoDePantalla(nombre: string, v?: Visto): cli.ContextoLibre {
    const filas = v?.filas ?? [];
    return { titulo: nombre, origen: 'la página de telar', texto: [
        `la persona mira la pantalla «${nombre}»`,
        ...v?.filtros.length ? [`filtrada por: ${v.filtros.join(', ')}`] : [],
        ...v?.buscado ? [`buscando: ${v.buscado}`] : [],
        ...filas.length ? [`muestra ${v!.total} fila${v!.total === 1 ? '' : 's'}${v!.total > filas.length ? `, y estas son las primeras ${filas.length}` : ''}:`,
            ...filas.map(f => `- ${f}`)] : [],
        ...nombre === 'tareas' ? ['todas, con sus datos: `telar objeto tarea: --json`; una: `telar objeto <dirección>`'] : [],
    ].join('\n') };
}

export class Dashboard implements Tablero {
    /** el dashboard en la página, ya montado (vista.ts); hasta abrirlo, nada */
    panel?: VistaDia;
    /** dónde se dibuja (un elemento de la página) y cómo se lo trae al frente: los da la página (src/navegador) */
    donde?: () => HTMLElement;
    mostrarme?: () => void;
    private datos?: Dia;
    private actual: NombrePantalla = 'tactica';
    /** recién abierto, sin que se haya pedido ninguna pestaña: al estar listo va a la del modo */
    private deEntrada = true;
    /** la pantalla que se ve, y cambiarla (Tablero) */
    get pantalla(): NombrePantalla { return this.actual; }
    ir(p: NombrePantalla): void { this.actual = p; }
    /** las pestañas: en qué orden van y cuáles no se muestran (`[dashboard]`, se cambia en ⚙) */
    private dashOrden: string[] = [];
    private dashOcultas: string[] = [];
    /** el agente que recibe lo que no tiene proyecto: a quién le escribe el calendario */
    private agenteGeneral?: { clave: string; nombre: string };
    /** la configuración resuelta, leída al abrir (`/config`) */
    private cfg?: cli.JsonConfig;
    /** cuándo se lanzó cada atajo, para no encargar lo mismo dos veces sin querer */
    private atajosLanzados = new Map<string, number>();
    /** la primera lectura de la configuración (`leerAtajos`, al montar): las pestañas de los módulos salen de ahí */
    private configLeida: Promise<void> = Promise.resolve();
    /** los atajos que declara `[atajos]`; se leen al montar el dashboard (`leerAtajos`) */
    private atajos: cli.JsonAtajo[] = [];
    readonly teclas = new Map<string, () => Promise<unknown> | unknown>();
    /** las pantallas que viven en su archivo, con sus acciones (pantalla.ts) */
    private readonly equipo = new PantallaEquipo(this);
    readonly agentesVista = new PantallaAgentes(this);
    readonly planes: PantallaCalendario = new PantallaCalendario(this);
    readonly proyectos: PantallaProyectos = new PantallaProyectos(this);
    /** cómo se dibuja una página de bloques (una sección, una app, la ficha de una tarea), con sus lienzos */
    readonly paginas = new Paginas();
    readonly tareas: PantallaTareas = new PantallaTareas(this);
    readonly sueltas: TareasSueltas = new TareasSueltas(this);
    /** los bloques del día (`[vistas.x]`): su pestaña, y los que van arriba de otra */
    readonly bloques: PantallaBloques = new PantallaBloques(this);
    /** la página de una sección, un agente o una app, y la conversación que se lee desde ella */
    private readonly secciones = new PantallaSecciones(this);
    /** «tareas»: la lista entera de las pendientes, por importancia, con la elegida y sus acciones (lista-tareas.ts) */
    private readonly lista = new PantallaListaTareas(this);
    /** «tareas › esperando»: lo que otros le deben a la persona, por persona (esperando.ts) */
    private readonly esperando = new PantallaEsperando(this);
    /** «tareas › rutinas»: lo que se repite, y si se hizo (rutinas.ts) */
    private readonly rutinas = new PantallaRutinas(this);
    /** «tareas › barrido»: si cada agente revisó hoy todas las suyas (barrido.ts) */
    private readonly barrido = new PantallaBarrido(this);
    /** «táctica»: la vista de partida del orden por modos (tactica.ts), con lo que espera a la persona y lo del bloque en
     *  curso (Ahora, que se despliega); el pie nombra las pestañas de las fuentes */
    private readonly tactica = new PantallaTactica(this, () => this.pestanas());
    /** «decisiones»: todas las que esperan a la persona, y cómo terminaron las últimas (decisiones.ts) */
    private readonly decisiones = new PantallaDecisiones(this, this.tactica);
    /** «todo»: ver y buscar todo, la vista del modo todo (todo.ts): cada pestaña entera, y el buscador sobre todo junto */
    private readonly todoVista = new PantallaTodo(this, () => this.pestanas(), () => this.tactica.todas());
    private get modulos(): Pantalla[] { return [this.lista, this.tareas, this.bloques, this.proyectos, this.planes, this.secciones, this.equipo, this.agentesVista, this.esperando, this.rutinas, this.barrido, this.tactica, this.decisiones, this.todoVista]; }
    private tablaAcciones?: Record<string, Accion>;
    /** las acciones de todas, por nombre: cada nombre es de una sola (si dos lo reclaman, falla al tiro) */
    private acciones(): Record<string, Accion> {
        if (this.tablaAcciones) return this.tablaAcciones;
        const tabla: Record<string, Accion> = {};
        for (const p of this.modulos) {
            for (const [nombre, f] of Object.entries(p.acciones)) {
                if (nombre in tabla) throw new Error(`telar: la acción «${nombre}» es de dos pantallas del dashboard`);
                tabla[nombre] = f;
            }
        }
        this.tablaAcciones = tabla;
        return tabla;
    }

    /** ⚙: el menú de la configuración y sus secciones (config/) */
    private readonly configuracion = new Configuracion({
        pintar: (h, b) => this.pintar(h, b),
        parcial: (id, html) => this.parcial(id, html),
        teclas: this.teclas,
        paginas: this.paginas,
        dashboard: {
            dia: () => this.datos,
            actualizar: conRed => this.actualizar(conRed),
            pestanas: () => this.todasLasPestanas().map(([clave]) => ({ clave, nombre: this.nombrePestana(clave) })),
            orden: () => ({ orden: this.dashOrden, ocultas: this.dashOcultas }),
            usarOrden: d => { this.dashOrden = d.orden; this.dashOcultas = d.ocultas; this.alPintar?.(); },
        },
    });

    /** Se le avisa cuando el dashboard gana o pierde el foco (la lista de hilos marca su fila). */
    alCambiarFoco?: (activo: boolean) => void;
    /** Se le avisa cada vez que pinta: la barra pone al día sus pestañas (sus cuentas, la que se ve). */
    alPintar?: () => void;
    /** Se le avisa cuando cambia (o puede haber cambiado) lo que tiene abierto: la barra de mensaje vuelve a preguntar. */
    alCambiarAbierto?: () => void;
    cambioAbierto(): void { this.alCambiarAbierto?.(); }

    /** De qué se habla aquí (web/barra-unica.ts): lo que la pantalla tiene elegido o, si no hay nada, la pantalla misma, por su
     *  dirección con sus filtros («pestana:tareas?área=Norte&buscar=libros»: componentes/direccion.ts, `dePestana`), y las
     *  filas que muestra al enviar. */
    abierto(): Abierto {
        const cosa = this.duena()?.abierto?.();
        if (cosa) return cosa;
        const nombre = this.nombreVisto(), v = this.panel?.loVisto();
        const filtros = [...v?.filtros ?? [], ...v?.buscado ? [`«${v.buscado}»`] : []];
        return { llave: `pantalla:${this.pestanaActiva()}`, sobre: dePestana(nombre, v?.pares, v?.buscado), titulo: [nombre, ...filtros].join(' · '),
            clase: 'pantalla', conversar: false, contexto: () => contextoDePantalla(nombre, this.panel?.loVisto(true)) };
    }

    /** Si el dashboard ya está al frente, devuelve el teclado al terminal. */
    alternar(): void {
        if (this.panel?.visible) { void ui.mostrarTerminal(); return; }
        this.abrir();
    }

    /** Montarlo si todavía no está, sin traerlo al frente ni releer (Tablero). */
    montar(): void { if (!this.panel) this.abrir(); }

    /** Traerlo al frente si otra pestaña lo tapa, en su columna y sin releer (abrir() lo movería a la activa y
     *  pediría el día de nuevo). */
    alFrente(): void { if (!this.panel) this.abrir(); else if (!this.panel.visible) this.mostrarme?.(); }

    /** La pantalla que dibuja lo que se ve, si vive en su archivo. */
    private duena(): Pantalla | undefined { return this.modulos.find(p => p.pantallas.includes(this.actual)); }

    abrir(): void {
        if (this.panel) { this.mostrarme?.(); void this.actualizar(); return; }
        if (!this.donde) throw new Error('telar: el dashboard no sabe dónde dibujarse (donde)');
        this.panel = montarDia(this.donde(), m => void this.mensaje(m), () => this.cambioAbierto());
        this.configLeida = this.leerAtajos();
        // los bloques con aviso (un punto en su fila: chats sin leer) se releen de fondo, se vea o no el dashboard.
        // Deuda: lo que cuentan lo escriben sus módulos por fuera de telar, que no lo numeran (web/cambios.ts)
        setInterval(() => {
            if (!document.hidden) void this.bloques.leerAvisos().then(cambio => { if (cambio) this.alPintar?.(); });
        }, 60 * 1000);
        // lo que te espera, para la franja (una cadena cortada, una fuente que no se leyó) y Todo: se lee ya y cada tanto,
        // se vea o no Táctica
        this.tactica.vigilar();
        this.alCambiarFoco?.(true);
        void this.mensaje({ tipo: 'listo' });
    }

    /** La app que el panel muestra ahora, o "": la lista de la izquierda marca su fila. */
    get appActual(): string { return this.secciones.app; }

    /** Una app (`[vistas.x]`): su página, en el panel. */
    async abrirApp(clave: string): Promise<void> {
        await this.secciones.abrir(`app:${clave}`);
        this.alCambiarFoco?.(true);
    }

    /** Releer el día y redibujar. No se salta aunque ya vaya otra: la que se pide después de marcar una tarea hecha se
     *  perdía tras una que iba desde antes y la traía abierta, y quedaba así hasta recargar. Las lecturas las junta
     *  dia.ts, que entrega a todos la misma con lo último. Después de hacerle algo a una tarea va sin red: pide solo lo
     *  que cambió (los números, web/cambios.ts). `conRed` (↻, otro calendario) olvida lo leído y pregunta todo de nuevo. */
    async actualizar(conRed = false): Promise<void> {
        if (!this.panel) return;
        if (conRed) olvidarDia();
        // al abrir (o al recargar con un despliegue), lo que ya se sabe del día mientras llega la lectura
        if (!this.datos && (this.datos = diaGuardado())) this.render();
        this.datos = await dia(conRed ? 0 : 45000, conRed);
        // lo que se hizo desde aquí y este día ya trae, deja de ponerse encima (optimista.ts)
        if (this.datos.numeros !== undefined) olvidarConfirmado(this.datos.numeros);
        this.render();
        this.proyectos.alCambiarDia();
        void this.bloques.leer(conRed);
    }

    /** Hasta qué número de las tareas sabe el día que se tiene (web/cambios.ts); undefined si todavía no hay. */
    get numeros(): Numeros | undefined { return this.datos?.numeros; }

    /** Redibuja la pantalla que se ve, sea o no de las que cambian con el reloj: cambió el mundo puesto (web/mundo.ts), y
     *  con él lo que se ve en todas. */
    repintar(): void {
        const duena = this.duena();
        if (!this.panel) return;
        if (duena) duena.pintar();
        else this.render();
        this.alPintar?.();
    }

    /** Redibuja con lo que hay: la marca «ahora» y los «hace» se mueven solos cada minuto. */
    render(): void {
        const duena = this.duena();
        if (duena) { if (this.panel && duena.conReloj.includes(this.actual)) duena.pintar(); return; }
        if (this.panel && this.pantalla === 'config') { this.configuracion.pintar(); return; }
    }

    /** Cambió la lista de hilos: si cambió qué hilo tiene alguna tarea, o en qué va, las filas a la vista lo dicen. */
    alCambiarHilos(): void {
        const firma = JSON.stringify(Object.keys(modelo.trabajos).map(k => [k, modelo.trabajoDe(k)]));
        if (firma === this.firmaTrabajos) return;
        this.firmaTrabajos = firma;
        if (!this.panel) return;
        this.render();
        this.proyectos.alCambiarTrabajos();
    }
    private firmaTrabajos = '[]';

    /** Todas las pestañas que puede haber (sin ⚙), en su orden de siempre: las fijas, las de los
     *  bloques y las de los proveedores. Cada una: [clave, acción, valor, nombre]. */
    private todasLasPestanas(): Pestana[] {
        const d = this.datos;
        // las pestañas de los proveedores que las declaran (un feed), sin cuenta, como «tareas»: cuántos ítems tiene un
        // feed no es algo que haya que hacer
        const deProveedores = [...new Set((d?.pendientes ?? []).map(f => f.pestana ?? '').filter(Boolean))]
            .map(n => [`pestana:${n}`, 'pestana', n, n] as Pestana);
        const todas: Pestana[] = [  // clave, acción, valor, nombre
            // ver y buscar todo (todo.ts): la vista del modo todo, primera en él; los demás modos no la nombran en sus
            // `filas`, y se llega por su modo (la cabecera, ⌥⇧4) o por «ver todo»
            ['todo', 'todo', '', 'todo'],
            // la vista de partida del orden por modos (tactica.ts): primera. Reemplazó a «te esperan» y a «ahora» (el paso 2,
            // 3-dic-2026: lo de «ahora» se despliega en su Ahora); foco, no: se juntó con la lista de tareas (14-dic-2026). `[dashboard] orden` la mueve y ⚙
            // pestañas la oculta
            ['tactica', 'tactica', '', 'táctica'],
            // todas las decisiones que esperan a la persona (Táctica muestra las tres primeras)
            ['decisiones', 'decisiones', '', 'decisiones'],
            // sin cuenta: con los filtros de la pestaña (por revisar, vencidas…), un número solo confunde. Abre en la lista
            // entera, por importancia (lista-tareas.ts), su primera subpestaña
            ['revisar', 'revisar', '', 'tareas'],
            // cada bloque sin `dentro` es su propia pestaña (el correo de hoy)
            ...this.bloques.declarados.filter(b => !b.dentro).map(b =>
                [`bloque:${b.clave}`, 'bloque', b.clave, b.nombre] as Pestana),
            ...deProveedores,
            ['proyectos', 'proyectos', '', 'proyectos'],
            ['calendario', 'calendario', '', 'calendario'],
            // las secciones (los agentes, babel) no: a su página se llega desde su fila en la lista de la izquierda. Los
            // periódicos y los mensajes entre agentes están en ⚙ (config/)
        ];
        return sinRepetir(todas);
    }

    /** Las que se ven, en el orden elegido en ⚙ (`[dashboard] orden`), y de ellas, las del modo puesto (su ajuste
     *  `filas`, en su orden; `*` todas). Lo que no nombra el orden (orden-pestanas.ts): una de fábrica, tras la que la
     *  precede en el orden de siempre; la de un módulo o un proveedor, al final. */
    private pestanasVisibles(todas = this.todasLasPestanas()): Pestana[] {
        const visibles = ordenarPestanas(todas, x => x[0], this.dashOrden).filter(x => !this.dashOcultas.includes(x[0]));
        return delModo(visibles, x => x[0], modos.filas());
    }

    /** Buscar en todo (⌘K, su última fila): el modo todo, con eso escrito en su buscador. */
    buscarEnTodo(q: string): void {
        this.todoVista.preparar(q);
        if (!modos.cambiar('todo')) void ui.estado('telar: este mundo no tiene el modo todo (⚙ mundos › modos)', 4000);
    }

    /** La vista del modo puesto: la pestaña de su primera fila en DASHBOARD (la primera de las que nombra; en todo, la
     *  primera de ⚙ pestañas). Si
     *  el modo no tiene ninguna que se vea, la de siempre. */
    async irAModo(): Promise<void> {
        const [primera] = this.pestanasVisibles();
        if (primera) await this.irAPestana(primera[1], primera[2]);
        else this.alFrente();
    }

    /** El nombre de lo que se ve, el de su barra (la pestaña, «configuración», la sección o la app): la pantalla de la
     *  cabecera de la página (componentes/cabecera.ts). Antes de la primera pintada, el de la pestaña. */
    nombreVisto(): string { return this.visto || BARRA_DE[this.actual]?.[0] || this.actual; }
    private visto = '';

    /** La pestaña que se ve (su clave): la ficha de una tarea es de la pestaña de donde se abrió, una conversación
     *  de su sección. La barra marca su fila. */
    pestanaActiva(): string {
        const marcada = this.duena()?.pestanaMarcada?.();
        if (marcada) return marcada;
        return this.pantalla;
    }

    /** Las pestañas del dashboard, en el orden y sin las ocultas de `[dashboard]`: las filas del grupo DASHBOARD de
     *  la barra: su nombre y si hay algo nuevo en ella. */
    pestanas(): { clave: string; accion: string; valor: string; nombre: string; aviso: string; atajo?: string }[] {
        const atajos = atajosDe(this.cfg);
        return this.pestanasVisibles().map(([clave, accion, valor, nombre]) =>
            ({ clave, accion, valor, nombre, aviso: accion === 'bloque' ? this.bloques.aviso(valor) : '',
                ...(atajos.has(clave) ? { atajo: atajos.get(clave) } : {}) }));
    }

    /** Las secciones de ⚙ que se ven (para el buscador). */
    seccionesConfig(): { clave: string; nombre: string; ayuda: string }[] { return this.configuracion.lista(); }

    /** ⚙: la configuración, en la sección `clave` (o en la última que se miró). */
    private async abrirConfig(clave = ''): Promise<void> {
        this.montar();
        this.ir('config');
        await this.configuracion.abrir(clave);
    }

    /** Las decisiones abiertas, las mismas líneas de la pestaña «decisiones» (decisiones.ts: lo de Decidir); undefined hasta
     *  leer lo que espera. Para mostrarlas en otra parte (la hoja «decisiones» de la barra de la derecha, web/lado.ts). */
    decisionesAbiertas(): readonly Decision[] | undefined { return this.tactica.lasDecisiones()?.reparto.decidir; }
    /** Leer lo que espera, si nadie lo ha leído (una lectura a la vez: tactica.ts, `leer`). */
    leerEsperas(): Promise<void> { return this.tactica.leer(); }
    /** Un clic en una de esas líneas, desde fuera: lo mismo que en la pestaña (abre la misma ventana de «Contestar»). */
    accionDecision(accion: string, valor: string): void { this.tactica.accionDeLinea(accion, valor); }
    /** Avisar cuando lo que espera cambia; con qué dejar de escuchar. */
    alCambiarEsperas(f: () => void): () => void { return this.tactica.escuchar(f); }

    /** Contestar una decisión desde fuera del dashboard, con la cola de Decidir (tactica.ts, `contestarla`). */
    contestar(direccion: string, salir: (despues: () => void) => void): Promise<boolean> { return this.tactica.contestarla(direccion, salir); }

    /** «táctica» con un día de mentira (componentes/muestras-tactica.ts), sin leer nada ni contestar nada: el ensayo de
     *  `window.telar.ensayoTactica` (navegador/app.ts). ↻ o su pestaña vuelven a lo de verdad. */
    async ensayoTactica(datos: Parameters<PantallaTactica['ensayo']>[0]): Promise<void> {
        await this.irAPestana('tactica');
        this.tactica.ensayo(datos);
    }

    /** Ir a una pestaña (una fila del grupo DASHBOARD, o el ⚙ de la cabecera): el dashboard a la vista, en ella. */
    async irAPestana(accion: string, valor = ''): Promise<void> {
        if (!this.panel) this.abrir(); else this.mostrarme?.();
        await this.mensaje({ tipo: 'accion', accion, valor });
    }

    /** Ir a una pestaña por su nombre o su clave (`calendario`, `tareas`, la de un módulo: `gantt` o `bloque:gantt`):
     *  la dirección `pestana:<nombre>` (`?abrir=pestana:gantt`, para que un ícono del teléfono abra una pestaña). Las de
     *  los módulos salen de la configuración y las de los proveedores, del día: se espera a leerlos. `callado`: si no
     *  está, nada (retomar la que se miraba al recargar: web/recarga.ts). `aunqueOculta`: la abre aunque el modo puesto no
     *  la muestre (su atajo de teclado la pidió por su nombre: web/atajos-pestanas.ts). `porAtajo`: la abrió su atajo de
     *  teclado; la de un módulo lo sabe (Paginas.darAtajo), para dejar el foco donde se sigue. */
    async irAPestanaNombrada(nombre: string, callado = false, item = '', aunqueOculta = false, porAtajo = false): Promise<void> {
        this.montar();
        // «ahora» se fue (3-dic-2026): su dirección (`pestana:ahora`, una recarga que la miraba) lleva a Táctica, con Ahora
        // desplegada
        if (nombre === RETIRADA_AHORA) { await this.irAPestana('tactica-ahora', 'abrir'); return; }
        // la clave de una pestaña gana: /pestana/decisiones/ es la de fábrica aunque un módulo se llame igual
        const calza = (clave: string, valor: string, deEsta: string) => (this.todasLasPestanas().some(x => x[0] === nombre) ? clave === nombre
            : deEsta === nombre || clave === nombre || (!!valor && valor === nombre));
        const buscar = () => this.pestanas().find(x => calza(x.clave, x.valor, x.nombre));
        await this.configLeida;
        if (!buscar() && !this.datos) await this.actualizar();
        let p: { accion: string; valor: string } | undefined = buscar();
        if (!p && (item || aunqueOculta)) {
            // abrirla en un ítem suyo (el chat de una ventana de foco) vale aunque el modo puesto no la muestre: se pidió esa
            const t = this.todasLasPestanas().find(x => calza(x[0], x[2], x[3]));
            if (t) p = { accion: t[1], valor: t[2] };
        }
        if (!p) { if (!callado) ui.estado(`telar: no hay una pestaña «${nombre}» en el dashboard`, 6000); return; }
        // abrirla en un ítem suyo (el chat de una ventana de foco): su lienzo lo recibe (Paginas.darItem)
        if (item && p.accion === 'bloque') this.paginas.darItem(`bloque:${p.valor}`, item);
        const conAtajo = porAtajo && p.accion === 'bloque';
        if (conAtajo) this.paginas.esperarAtajo(`bloque:${p.valor}`);
        await this.irAPestana(p.accion, p.valor);
        if (conAtajo) this.paginas.darAtajo(`bloque:${p.valor}`);
    }

    /** La configuración resuelta (`telar config`): los atajos, los bloques, las pestañas y su orden, quién es la
     *  persona y el agente general. Se lee al montar el dashboard. */
    private async leerAtajos(): Promise<void> {
        const r = await cli.config();
        this.cfg = r.datos ?? this.cfg;
        this.atajos = r.datos?.atajos ?? [];
        this.bloques.declarados = r.datos?.bloques ?? [];
        this.dashOrden = r.datos?.dashboard?.orden ?? [];
        this.dashOcultas = r.datos?.dashboard?.ocultas ?? [];
        yo.persona = r.datos?.persona ?? '';
        yo.nombres = r.datos?.persona_nombres ?? [];
        this.agenteGeneral = r.datos?.agente_general?.clave ? { clave: r.datos.agente_general.clave, nombre: r.datos.agente_general.nombre ?? r.datos.agente_general.clave } : undefined;
        this.render();
        void this.bloques.leer();
    }

    /** Las teclas de lo que vale en todas (r recarga, o los periódicos, c los mensajes): solo abren o recargan. Ni las
     *  pestañas ni los atajos de [atajos] tienen letra: una tecla suelta saltaba de pantalla o encargaba trabajo sin
     *  querer. Un atajo va con un clic (su botón, ⌘K) o por código (`lanzarAtajo`). */
    private teclasGlobales(): Record<string, () => Promise<unknown>> {
        return {
            r: () => this.actualizar(true), o: () => this.abrirConfig('periodicos'),
            ...(modelo.hayBus ? { c: () => this.abrirConfig('agentes') } : {}),
        };
    }

    /** Lo que llegó de arriba a un repositorio (web/repos-al-dia.ts): el día se relee. Los proyectos que cambiaron los
     *  numera el servicio (telar.vigilancia), y su pantalla los sigue. */
    async traidoDeArriba(): Promise<void> {
        await this.actualizar(true);
    }

    /** Encargar un atajo (`[atajos]`, por su clave): el botón de su pestaña, ⌘K o un aviso que lo ofrece (web/repos-al-dia.ts). */
    async lanzarAtajo(tecla: string): Promise<void> {
        const nombre = this.atajos.find(a => a.tecla === tecla)?.nombre ?? tecla;
        // lanzarlo dos veces seguidas encargaba lo mismo dos veces (y el agente lo hacía dos veces)
        const antes = this.atajosLanzados.get(tecla);
        if (antes && Date.now() - antes < 120000) {
            const si = await ui.aviso(`«${nombre}» ya se encargó hace ${Math.round((Date.now() - antes) / 1000)} s. ¿Otra vez?`, 'Sí');
            if (si !== 'Sí') { await ui.mostrarTerminal(); return; }
        }
        const r = await ui.progreso({ titulo: `telar: ${nombre}…` }, () => cli.atajo(tecla));
        if (!r.datos) {
            void ui.aviso(`telar: ${r.error ?? 'no pude abrir el atajo'}`);
            return;
        }
        this.atajosLanzados.set(tecla, Date.now());
        const estado = (r.datos as { encargo?: string }).encargo;
        void ui.estado(`telar: ${nombre} → ${r.datos.hilo}${estado ? ` (${estado})` : ''}`, 8000);
        await modelo.sondear();
        await ui.mostrarTerminal();
    }

    /** Cambia un pedazo de la página sin repintarla: lo escrito en un formulario no se pierde. */
    parcial(id: string, html: string): void {
        this.panel?.parcial(id, html);
    }

    /** La página de una entrada del equipo (la abre su fila en la barra). */
    abrirEquipo(id: string): Promise<void> { return this.equipo.abrir(id); }

    /** Todos los agentes, con su estado y sus encargos (≡ en AGENTES, en la barra). */
    abrirAgentes(): Promise<void> { return this.agentesVista.abrir(); }

    /** La página de una sección o un agente (la abre su fila en la barra). */
    abrirSeccion(clave: string): Promise<void> { return this.secciones.abrir(clave); }

    /** La ficha de una tarea (la abre una orden de la barra, `telar.tarea`). */
    abrirTarea(valor: string, desde?: { nombre: string; ir: () => void }): Promise<void> { return this.tareas.abrirTarea(valor, desde); }

    /** El día, con lo del mundo puesto (web/mundo.ts): sus pendientes y sus eventos, y lo sin clasificar; con ambos o en
     *  todo, entero. Así lo filtran todas las pantallas que lo leen (tareas, táctica, el calendario). Y con
     *  lo que salió de lo pendiente después de leerlo (dia.ts, `salio`): una tarea marcada hecha no vuelve mientras se relee.
     *  Encima, lo que se le hizo a una tarea y telar todavía no confirma (optimista.ts): la fila cambia al tiro. */
    dia(): Dia | undefined { return this.delMundo(this.datos && conLoPendiente(conLoSalido(this.datos))); }
    async diaLeido(): Promise<Dia> { return this.delMundo(conLoPendiente(conLoSalido(this.datos ??= diaGuardado() ?? await dia())))!; }
    esDeOtroMundo(t: { proveedor: string; id: string }): boolean {
        return !!this.datos && !!mundo.filtrando() && filasDe(this.datos).some(f => !mundo.seVe(f.mundo) && (f.proveedor ?? '') === t.proveedor && (f.id === t.id || f.ref === t.id));
    }
    private filtrado?: { de: Dia; mundo: string; dia: Dia };
    private delMundo(d: Dia | undefined): Dia | undefined {
        if (!d) return d;
        const clave = mundo.filtrando();
        if (!clave) return d;
        if (this.filtrado?.de === d && this.filtrado.mundo === clave) return this.filtrado.dia;
        const dia = soloDelMundo(d, mundo.seVe);
        this.filtrado = { de: d, mundo: clave, dia };
        return dia;
    }
    async accion(accion: string, valor = ''): Promise<void> { await this.mensaje({ tipo: 'accion', accion, valor }); }
    bloqueAbierto(): string { return this.bloques.itemAbierto(); }
    /** El nombre de una pestaña. */
    nombrePestana(clave: string): string { return this.todasLasPestanas().find(x => x[0] === clave)?.[3] ?? clave; }
    /** Los atajos que van en un bloque o una sección (`en = "<clave>"`), como acciones de su barra. */
    atajosEnBarra(en: string): AccionDePantalla[] {
        // el ícono del agente, sin letra: un atajo se lanza con un clic
        return this.atajos.filter(a => a.en === en).map(a =>
            ({ accion: 'atajo', valor: a.tecla, icono: I.agente, tono: 'violeta', ayuda: `${a.nombre}: ${a.descripcion || a.mensaje}` }));
    }
    /** Todos los atajos de `[atajos]`, para ⌘K (navegador/app.ts): los de «hoy» no tienen botón en ninguna pestaña. */
    atajosDeclarados(): readonly cli.JsonAtajo[] { return this.atajos; }
    general(): { clave: string; nombre: string } | undefined { return this.agenteGeneral; }
    config(): cli.JsonConfig | undefined { return this.cfg; }

    /** Dibuja la pantalla que se ve: su barra (componentes/pantalla.ts) y su cuerpo. La barra lleva el nombre y la tinta
     *  de la pestaña (o lo que diga la pantalla: la ficha de una tarea, un bloque), y a la derecha sus vistas (las
     *  subpestañas), sus acciones y ↻. Nada más: lo que la pantalla resume va en el globo del título. */
    pintar(h: string[], b: EnBarra = {}): void {
        this.enBarra = b;
        // un proveedor caído ya no va arriba de cada pantalla: lo dice la franja de avisos (dashboard/dia.ts)
        this.panel?.pintar(h.join('\n'), this.htmlBarra(b));
        this.alPintar?.();
    }
    /** lo que la pantalla que se ve puso en su barra la última vez (`repintarBarra`) */
    private enBarra: EnBarra = {};

    /** La barra de nuevo, sin tocar el cuerpo (Tablero): lo que se ve cambió de pestaña sin cambiar de cuerpo (el gantt,
     *  abierto, en otro tipo de proyectos), y repintarlo rehace su lienzo. */
    repintarBarra(): void { this.panel?.barra(this.htmlBarra(this.enBarra)); }

    private htmlBarra(b: EnBarra): string {
        // la pestaña de un módulo dentro de una fija («gantt» en proyectos) es una vista de esa: la barra es la de ella
        const dentro = this.actual === 'bloque' ? this.bloques.dentroDelAbierto() : '';
        const deFija = dentro ? BARRA_DE[PESTANA_DE_SECCION[dentro] as NombrePantalla] ?? [dentro, ''] : undefined;
        const [nombre, color] = deFija ?? [b.nombre ?? BARRA_DE[this.actual]?.[0] ?? '', b.color ?? BARRA_DE[this.actual]?.[1] ?? ''];
        this.visto = nombre;
        // la configuración no se relee: lo que se ve es lo que se escribe
        const releer = b.sinReleer || this.actual === 'config' ? []
            // ↻ es su propia familia: en el teléfono, a media celda de las acciones (pantalla.css)
            : [{ accion: 'refrescar', icono: I.releer, ayuda: `volver a leer lo que se ve (r)${b.leido ? `\n${b.leido}` : ''}`, clase: 'familia' }];
        // en proyectos (la pantalla o un módulo que va dentro, el gantt), dos filas debajo del título: los tipos en pestañas
        // y la fila de las vistas y las acciones del abierto (proyectos.ts, `cabecera`); en el título queda solo ↻
        const seccion = this.actual === 'bloque' ? dentro : SECCION_DE_PANTALLA[this.actual] ?? '';
        const cab = seccion === 'proyectos' && !b.vistas && !b.volver ? this.proyectos.cabecera() : undefined;
        return barraPantalla(cab ? { nombre, color, ayuda: b.ayuda, acciones: releer, pestanas: cab.pestanas, fila: { vistas: cab.vistas, acciones: b.acciones } } : {
            volver: b.volver,
            nombre,
            color,
            vistas: b.vistas ?? this.vistasDeBarra(),
            ayuda: b.ayuda,
            acciones: [...(b.acciones ?? []), ...releer],
        });
    }

    /** Las vistas de la pestaña fija que se ve, en su barra: las de fábrica (tareas: pendientes, esperando, rutinas y barrido) o la fija misma, y
     *  cada bloque que dice `dentro` de ella («proyectos · gantt»), marcada la que se ve. Solo en la pantalla de la
     *  pestaña o de uno de sus bloques: la ficha de una tarea abierta desde ahí no las lleva. */
    private vistasDeBarra(): VistaDePantalla[] {
        const seccion = this.actual === 'bloque' ? this.bloques.dentroDelAbierto() : SECCION_DE_PANTALLA[this.actual] ?? '';
        const suyos = seccion ? this.bloques.declarados.filter(b => b.dentro === seccion) : [];
        const propias = SUBPESTANAS[seccion] ?? [];
        if (!suyos.length && !propias.length) return [];
        const fija = PESTANA_DE_SECCION[seccion];
        const abierto = this.actual === 'bloque' ? this.bloques.itemAbierto().split(':')[0] : '';
        const vista = (accion: string, valor: string, nombre: string, si: boolean): VistaDePantalla =>
            ({ accion, valor, nombre, si, icono: ICONO_VISTA[nombre]?.[0], ayuda: ICONO_VISTA[nombre]?.[1] });
        // las de fábrica de la sección (tareas: pendientes, esperando, rutinas y barrido), o la fija con el nombre de la sección. Las de proyectos
        // van en su fila, debajo de sus pestañas (`pintar`, proyectos.ts: `cabecera`)
        const primeras = propias.length ? propias.map(([accion, nombre, p]) => vista(accion, '', nombre, !abierto && this.actual === p))
            : [vista(fija, '', seccion, !abierto)];
        return [...primeras, ...suyos.map(b => vista('bloque', b.clave, b.nombre, b.clave === abierto))];
    }

    /** La ventana de la instrucción que pide el lienzo de un módulo (`window.lienzo.pedir("instruccion")`), con su
     *  contexto, que va entero, y de dónde viene (la pestaña o la app, que pone la página: el lienzo no lo elige). A
     *  quién: el que pidió el lienzo, o el de la configuración (`[instruccion] destino`); sin ninguno, como abre sin
     *  entidad. Lo que recibe el lienzo: a quién llegó y cómo, o null si se canceló. */
    private async instruccionDeLienzo(p: PedidoDeLienzo, llave: string): Promise<unknown> {
        const [tipo, ...resto] = this.paginas.origenDe(llave).split(':');
        const clave = resto.join(':');
        const nombre = tipo === 'bloque' ? this.bloques.declarados.find(b => b.clave === clave)?.nombre ?? clave
            : tipo === 'app' ? modelo.apps.find(a => a.clave === clave)?.nombre ?? clave : clave;
        const desde = !nombre ? '' : tipo === 'bloque' ? `la pestaña «${nombre}»` : tipo === 'app' ? `la app «${nombre}»` : `«${nombre}»`;
        const agentes = modelo.secciones.filter(x => x.grupo === 'agentes');
        let a = p.destino ? nombreDeDestino(p.destino, agentes) : modelo.instruccionA;
        if (a && !agentes.some(x => x.nombre === a) && !modelo.hilos.some(h => h.nombre === a)) {
            ui.estado(`no encuentro a «${a}» (${p.destino ? 'lo pidió la pestaña' : '[instruccion] destino'}): elige a quién`, 6000);
            a = '';
        }
        const { texto, titulo, direccion } = p.contexto;
        const { abrir } = await import('../../web/instruccion');
        const r = await abrir({
            ...(texto.trim() ? { contexto: { texto, titulo, origen: desde } } : {}),
            ...(direccion ? { direccion } : {}), ...(titulo ? { titulo, nombre: titulo } : {}),
            ...(a ? { a } : {}), ...(p.texto ? { texto: p.texto } : {}),
        });
        return r ? { destino: r.destino, como: r.como, maquina: r.maquina ?? '' } : null;
    }

    /** Lo que el lienzo de la pestaña de un módulo dice que tiene elegido (`elegido`): el pie de su pestaña. Solo la
     *  pestaña de un módulo lo tiene: una app o una configuración, no. Por qué no se pudo, o undefined. */
    private elegidoDeLienzo(llave: string, e: Elegido | null): string | undefined {
        const origen = this.paginas.origenDe(llave);
        if (!origen.startsWith('bloque:')) return 'solo la pestaña de un módulo tiene el pie de lo elegido';
        return this.bloques.ponerElegido(origen.slice('bloque:'.length), e);
    }

    /** Lo que manda la página: teclas, clics (acciones) y lo que guarda un lienzo. Cada acción es de la pantalla
     *  que la declara; aquí quedan las de todas (ir a un hilo, ⚙, un atajo, abrir un enlace). */
    private async mensaje(m: MensajeDia): Promise<void> {
        // ir a una pestaña antes de que el panel esté listo (retomar la que se miraba al recargar) gana sobre la de partida
        if (m.tipo === 'accion') this.deEntrada = false;
        if (m.tipo === 'lienzo-guardar') { this.paginas.guardar(m.valor ?? '', m.datos ?? ''); return; }
        if (m.tipo === 'lienzo-aviso') {
            // el de su pestaña, o el de su configuración (cambiar qué avisa cambia el punto de su pestaña)
            const origen = this.paginas.origenDe(m.valor ?? '');
            const clave = origen.startsWith('bloque:') ? origen.slice(7) : origen.startsWith('config:') ? origen.slice(7) : '';
            if (clave && this.bloques.ponerAviso(clave, m.datos ?? '')) this.alPintar?.();
            return;
        }
        if (m.tipo === 'lienzo-pedir') {
            const { id, datos } = JSON.parse(m.datos ?? '{}') as { id: string; datos: unknown };
            // el menú de una entidad, abrirla y la instrucción no se le piden a telar ni piden permiso: solo muestran;
            // lo que se elige en el menú o se manda en la instrucción, se elige y se manda aquí (pedidos-locales.ts)
            const local = atenderLocal(m.accion ?? '', datos, m.donde,
                { menu: (d, donde) => entidades.menuDe(d, donde), abrir: d => ui.abrirDireccion(d),
                    instruccion: p => this.instruccionDeLienzo(p, m.valor ?? ''),
                    // el menú de la casa con lo que trae el lienzo (sus pestañas que no caben, un filtro plegado): el índice
                    opciones: async (p, donde) => (await ui.menu(p.opciones.map((o, i) => ({ ...o, i })), donde, p.titulo))?.i,
                    // el editor de un campo (web/campos.ts): lo elegido vuelve al lienzo, que lo guarda con `campo`
                    editar: async (p, donde) => {
                        const [{ elegirValor }, CE] = await Promise.all([import('../../web/campos-menu'), import('../../componentes/campo-editable')]);
                        return elegirValor(CE.desdeEditable(p.clave, p.editable), p.valor, donde ?? { x: 40, y: 40 }, p.titulo, p.editable.yo ?? '');
                    },
                    // lo que tiene elegido el lienzo de la pestaña de un módulo: su pie, con la barra de mensaje (bloques.ts)
                    elegido: e => this.elegidoDeLienzo(m.valor ?? '', e),
                    enlace: u => ui.abrirExterno(u) },
                r => this.panel?.responderLienzo(id, r));
            if (local) { await local; return; }
            const respuesta = await this.paginas.pedir(m.valor ?? '', m.accion ?? '', datos);
            this.panel?.responderLienzo(id, respuesta);
            return;
        }
        // un enlace, antes que nada que espere: Safari abre la pestaña solo en el gesto del clic (web/abrir.ts)
        if (m.tipo === 'url' && m.url && /^https:\/\//.test(m.url)) { await ui.abrirExterno(m.url); return; }
        // lo de una sección de ⚙ (sus acciones, sus formularios) lo atiende ella
        if (this.pantalla === 'config' && m.tipo !== 'tecla' && m.tipo !== 'listo' && await this.configuracion.atender(m)) return;
        if (m.tipo === 'listo') {
            // un panel recién abierto para una sección pierde lo que se le mandó antes de estar listo
            if (this.pantalla === 'seccion') this.secciones.pintar();
            // el dashboard abre en la vista del modo puesto (táctica, la de partida: docs/propuestas/orden-por-modos.md),
            // salvo que ya se haya pedido otra; si se queda en táctica, lo suyo (el plan, lo que espera) se pide aquí
            if (this.deEntrada && this.pantalla === 'tactica') { this.deEntrada = false; void this.irAModo(); }
            else if (this.pantalla === 'tactica') void this.tactica.abrir();
            else if (this.pantalla === 'decisiones') void this.decisiones.abrir();
            this.render(); void this.actualizar(); return;
        }
        if (m.tipo === 'tecla' && m.k) {
            // las de la pantalla primero; después las que valen en todas. Los atajos de [atajos] no: una tecla suelta
            // nunca encarga trabajo (la m sin querer procesaba el correo)
            await (this.teclas.get(m.k) ?? this.teclasGlobales()[m.k])?.();
            return;
        }
        if (m.tipo !== 'accion') return;
        const deUna = this.acciones()[m.accion ?? ''];
        if (deUna) { await deUna(m.valor ?? '', m); return; }
        switch (m.accion) {
            case 'ir': if (m.valor) await ui.irAHilo(m.valor); break;
            case 'refrescar': await this.actualizar(true); break;
            case 'volver': void ui.mostrarTerminal(); break;
            case 'config': await this.abrirConfig(m.valor ?? ''); break;
            case 'atajo': if (m.valor) await this.lanzarAtajo(m.valor); break;
            case 'abrir-enlace': if (m.valor) await abrirEnlace(m.valor); break;
            case 'abrir-ruta':
                // una ruta relativa a la raíz de telar (la que traen las notas de un evento)
                if (m.valor && !m.valor.includes('..') && modelo.raiz) await abrirEnlace(rutas.unir(modelo.raiz, m.valor));
                break;
        }
    }
}

/** Una pestaña del dashboard: [clave, acción, valor, nombre]. */
type Pestana = [string, string, string, string];
