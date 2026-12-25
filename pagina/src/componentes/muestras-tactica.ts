// Los días de mentira de Táctica, para el catálogo (/componentes#tactica) y el ensayo en la página
// (`window.telar.ensayoTactica()`): un día como lo da `telar hoy` (la agenda y las tareas), su plan, lo que espera como
// lo da `telar esperas` y los proyectos como los da `telar proyectos` (para nombrar las cuentas), armados por la vista de
// verdad (vistas/dashboard/tactica.ts: la urgencia, las cuentas, lo que cabe). Inventados: la librería de barrio de las
// muestras de «Contestar» (sus hilos, su boletín, su vitrina), con sus cuentas (la feria, el colegio que compra el plan
// lector, la distribuidora), y el día de la jornada de muestra (componentes/muestras.ts). Nada de aquí es de nadie.
//
// Lo que espera viene de dos partes: las decisiones de telar (`decide`, con su tarea y su contexto), y las propuestas de
// antes en una tarea, que se siguen leyendo, con lo que declaraban los agentes (`SENALES`: la vía, el peso, quién espera, la
// fecha dura, las opciones, lo que dejó hecho; urgencia.ts, CAMPOS) o sin nada declarado (el estado «hoy»).

import type * as cli from '../cli';
import { DIA_EJEMPLO } from './muestras';
import type { Disposicion, Tactica } from './tactica';
import { CAMPOS, type Senales, declarado, deEspera, delPlan, ordenar, porque } from '../vistas/dashboard/urgencia';
import { DECISIONES } from './muestras-decision';
import { type DatosTactica, type EstadoTarjetas, type PestanaDeTactica, type ProyectoDeCuenta, armar } from '../vistas/dashboard/tactica';
import { type Dia, pendientes } from '../vistas/dashboard/dia';
import type { ContextoAhora } from '../vistas/dashboard/contexto-ahora';
import type { Plan } from '../vistas/dashboard/plan';

/** El día de las muestras: un martes. */
export const FECHA = '2026-11-17';
const a = (hhmm: string) => Date.parse(`${FECHA}T${hhmm}:00`);
/** La fecha de `n` días después del de las muestras (negativo: antes), AAAA-MM-DD en la hora de esta máquina. */
const dia = (n: number) => {
    const d = new Date(`${FECHA}T12:00:00`);
    d.setDate(d.getDate() + n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const dosCifras = (n: number) => String(n).padStart(2, '0');
/** Una hora del día (en minutos) como «09:30». */
const hhmm = (m: number) => `${dosCifras(Math.floor(m / 60))}:${dosCifras(m % 60)}`;
/** Una hora del día (en minutos) como un instante del día de las muestras. */
const instante = (m: number) => a(hhmm(m));
const hm = (h: number, m = 0) => h * 60 + m;

/** El plan del día de mentira: pone hoy dos tareas en sus tácticos y una en el bloque estratégico; dice qué se decide en
 *  dos reuniones y qué hay que llevar a una; y el foco del día. */
export const PLAN: Plan = {
    tacticos: { hoy: [{ ref: 'T28', texto: 'el boletín' }, { ref: 'T42', texto: 'la vitrina' }] },
    agenda: [
        { inicio: '09:30', fin: '11:00', titulo: 'Foco: el informe', tipo: 'bloque', clase: 'estrategico', tareas: ['T44'] },
        { inicio: '11:30', fin: '12:30', titulo: 'Revisión de diseño', tipo: 'reunion',
            ficha: { decision: 'si la vitrina de diciembre lleva la foto de la feria o un dibujo' } },
        { inicio: '15:00', fin: '16:00', titulo: 'Comité', tipo: 'reunion',
            ficha: { decision: 'el presupuesto de la feria', llevar: ['los tres escenarios del presupuesto'] } },
    ],
    foco: { prioridad: 'el informe del trimestre', paso: 'el índice del informe y sus tres primeras secciones', terminado: 'el índice está aprobado',
        pregunta: '¿las cifras de la feria entran en este informe o en el de enero?' },
};

/** Los proyectos de la librería, como los da `telar proyectos`: los de un cliente se juntan en su cuenta; los de la casa
 *  (`interno`), cada uno en la suya. */
export const PROYECTOS: ProyectoDeCuenta[] = [
    { ruta: 'casa/feria', nombre: 'Feria del Libro · Stand de diciembre', cliente: 'Feria del Libro' },
    { ruta: 'casa/feria-charlas', nombre: 'Feria del Libro · Ciclo de charlas', cliente: 'Feria del Libro' },
    { ruta: 'casa/colegio', nombre: 'Colegio del Valle · Plan lector 2027', cliente: 'Colegio del Valle' },
    { ruta: 'casa/compras', nombre: 'Distribuidora del Sur · Compras', cliente: 'Distribuidora del Sur' },
    { ruta: 'casa/boletin', nombre: 'Boletín', interno: true },
    { ruta: 'casa/vitrina', nombre: 'Vitrina', interno: true },
    { ruta: 'casa/inventario', nombre: 'Inventario', interno: true },
    { ruta: 'casa/tienda', nombre: 'Tienda', interno: true },
    { ruta: 'casa/caja', nombre: 'Caja', interno: true },
];

/** Un renglón de `telar hoy`: un evento de la agenda o una tarea. */
const fila = (x: Partial<cli.JsonFila> & { texto: string; id: string }): cli.JsonFila => ({
    hecho: false, en_curso: false, origen: 'tareas', ref: x.id, hilo: '', ruta: '', proveedor: '', cuando: null, url: '', ...x,
});
/** La agenda del día de mentira (la de la jornada de muestra): las reuniones con gente y dónde conectarse; el bloque
 *  propio y el almuerzo, sin. */
const AGENDA: cli.JsonFila[] = DIA_EJEMPLO.map((t, i) => fila({
    texto: t.titulo, id: `ev${i}`, clase: 'evento', cuando: `${FECHA}T${hhmm(t.inicio)}:00`, fin: `${FECHA}T${hhmm(t.fin)}:00`,
    ...t.clase === 'reunion' ? { asistentes: ['uno@ejemplo.org', 'dos@ejemplo.org', 'tres@ejemplo.org', 'cuatro@ejemplo.org'],
        url: `https://reunion.ejemplo.org/${i}`, respuesta: 'aceptada' as const } : { asistentes: [] },
}));
/** Las tareas de la persona (y una de otra persona, que no va): las que vencen hoy, las que el plan pone hoy, y otras;
 *  y las que tienen algo de un agente (van a Decidir, o a Hacer si piden hacer: de aquí sale su tamaño). Las que no dicen un
 *  impedimento son suyas porque salen de su lista en otro programa (telar.mias, `de_otra_fuente`). */
const tarea = (id: string, texto: string, mas: Partial<cli.JsonFila> = {}) => fila({ texto, id, ref: id, proveedor: 'tareas', ficha: true,
    direccion: `tarea:${id}`, prioridad: 2, mia: true, ...mas });
const TAREAS: cli.JsonFila[] = [
    tarea('T40', 'Mandar el pedido de diciembre a la distribuidora', { cuando: FECHA, proyecto: 'casa/compras', tamano: 'rapida' }),
    tarea('T42', 'Armar la vitrina con la foto elegida', { proyecto: 'casa/vitrina', tamano: 'larga' }),
    tarea('T44', 'Llamar a la imprenta por el papel', { proyecto: 'casa/compras', tamano: 'rapida' }),
    tarea('T45', 'Pagar la cuenta de la luz', { cuando: dia(2), proyecto: 'casa/caja', tamano: 'rapida' }),
    tarea('T46', 'Ordenar la bodega', { proyecto: 'casa/tienda', tamano: 'larga' }),
    tarea('T47', 'Pedir presupuesto de los estantes', { cuando: dia(9), proyecto: 'casa/tienda' }),
    tarea('T48', 'Revisar el contrato del local', { cuando: dia(-60), proyecto: 'casa/caja' }),
    tarea('T49', 'Cuadrar la caja de noviembre', { dueno: 'Otra persona', mia: false, cuando: FECHA, proyecto: 'casa/caja' }),
    // suyas por un impedimento: lo dice la tarea
    tarea('T82', 'Pagar la patente del local', { cuando: dia(10), proyecto: 'casa/caja', tamano: 'rapida', impedimento: 'pago · con la tarjeta de la librería' }),
    tarea('T83', 'Firmar el contrato con la imprenta', { cuando: dia(1), proyecto: 'casa/compras', impedimento: 'firma · la imprenta pide la de la dueña' }),
    tarea('T84', 'Bajar la cartola de noviembre', { proyecto: 'casa/caja', tamano: 'rapida', impedimento: 'acceso · el banco pide la clave y el teléfono' }),
    // espera una decisión: la trabaja un agente, y no va en Hacer
    tarea('T80', 'El boletín de diciembre', { cuando: FECHA, proyecto: 'casa/boletin', decision: 'pregunta:casa/2026-11-14-donde-sale-la-resena' }),
    tarea('T71', 'Colegio del Valle: firmar la cotización del plan lector', { proyecto: 'casa/colegio', tamano: 'rapida', avance: 'preparado 2026-11-17' }),
    tarea('T74', 'Feria del Libro: pagar la cuota del stand', { proyecto: 'casa/feria', tamano: 'rapida', avance: 'pregunta 2026-11-16' }),
];

/** El día de mentira como lo da `telar hoy`. */
const DIA: Dia = { ahora: `${FECHA}T11:45:00`, fecha: FECHA, nombreDia: 'martes', semana: 47, agenda: AGENDA, pendientes: TAREAS,
    declarados: ['calendario', 'tareas'], fallas: [] };

/** Lo que Ahora desplegada lee de cada bloque (vistas/dashboard/contexto-ahora.ts), por su título: el proyecto con su Estado
 *  y sus pendientes, y de una reunión la última preparación y lo que la minuta anterior dejó para la próxima. El bloque
 *  estratégico no tiene proyecto (lo suyo es el foco y las tareas que el plan le pone); lo demás, sin nada leído. */
const delProyecto = (ruta: string) => pendientes(DIA).filter(x => x.fila.proyecto === ruta);
const CONTEXTOS: Record<string, ContextoAhora> = {
    'Revisión de diseño': {
        proyecto: { nombre: 'Vitrina', ruta: 'casa/vitrina' },
        estado: '<p>La vitrina de diciembre va con el tema de la feria. Hay dos propuestas: la foto del stand del año pasado y un dibujo '
            + 'de la ilustradora del barrio. El montaje es el lunes 30.</p>',
        pendientes: delProyecto('casa/vitrina'),
        preparacion: { ruta: 'casa/vitrina/reuniones/2026-11-17-preparacion-revision.md', html: '<h3>Qué se decide</h3><p>La imagen de la '
            + 'vitrina: la foto o el dibujo. Sin eso no se imprime a tiempo.</p><h3>Qué llevar</h3><ul><li>Las dos pruebas impresas en tamaño real.</li>'
            + '<li>El presupuesto de la imprenta para cada una.</li></ul><h3>Qué te toca</h3><p>Decir cuál prefieres y por qué: la última vez se '
            + 'eligió por votación y nadie quedó conforme.</p>' },
        minuta: { ruta: 'casa/vitrina/reuniones/2026-11-10-minuta-revision.md', html: '<ul><li>Traer las dos pruebas impresas, no en la pantalla.</li>'
            + '<li>Preguntar a la imprenta si el papel mate llega antes del 28.</li></ul>' },
    },
    'Comité': {
        proyecto: { nombre: 'Feria del Libro · Stand de diciembre', ruta: 'casa/feria' },
        estado: '<p>El stand está reservado; falta pagar la cuota y decidir el presupuesto (tres escenarios: mínimo, el de siempre y con charlas).</p>',
        pendientes: delProyecto('casa/feria'),
    },
    'Foco: el informe': { estado: '', pendientes: [] },
};

/** Las pestañas de las fuentes, para el pie: el correo, los mensajes (con su aviso) y las lecturas. */
const PESTANAS: PestanaDeTactica[] = [
    { clave: 'bloque:correo', accion: 'bloque', valor: 'correo', nombre: 'correo', aviso: '' },
    { clave: 'bloque:mensajes', accion: 'bloque', valor: 'mensajes', nombre: 'mensajes', aviso: '3 chats sin leer' },
    { clave: 'pestana:leer', accion: 'pestana', valor: 'leer', nombre: 'leer', aviso: '' },
];

/** Una espera como las de `telar esperas`. */
const espera = (direccion: string, clase: string, desde: string, titulo: string, mas: Partial<cli.JsonEspera> = {}): cli.JsonEspera => ({
    direccion, tipo: direccion.split(':')[0], clase, desde, titulo, resumen: '', enlaces: [], ...mas,
});
/** Lo que un agente dejó en una tarea (`avance:<marca>`): su texto, como la última línea `[avance]`, y su proyecto. */
const avance = (id: string, marca: string, desde: string, titulo: string, texto: string, proyecto = '', campos: Record<string, unknown> = {}): cli.JsonEspera =>
    espera(`tarea:${id}`, `avance:${marca.split(':')[0]}`, desde, titulo, {
        enlaces: proyecto ? [`proyecto:${proyecto}`] : [], resumen: texto,
        campos: { avance: `${marca} ${desde.slice(0, 10)}`, prioridad: 2, version: 'v1', texto, ...campos },
    });

/** La tarea de las tres decisiones del boletín, como la pone telar en cada una. */
const BOLETIN = { direccion: 'tarea:T80', titulo: 'El boletín de diciembre', estado: 'espera', prioridad: 1, vence: FECHA, proyecto: 'casa/boletin', dueno: 'boletin' };
/** Las esperas del día de mentira, de lo que bloquea a lo que no. */
export const ESPERAS: Record<string, cli.JsonEspera> = {
    permiso: espera('permiso:Inventario', 'permiso', `${FECHA}T11:43:00`, 'Permiso para correr el conteo del inventario',
        { enlaces: ['hilo:Inventario', 'proyecto:casa/inventario'], campos: { hilo: 'Inventario', pide: 'Claude needs your permission to use Bash' } }),
    vivo: espera('permiso:Vitrina', 'pregunta', `${FECHA}T11:41:00`, '¿Qué foto va en la vitrina de diciembre?',
        { maquina: 'servidor', enlaces: ['hilo:Vitrina', 'proyecto:casa/vitrina'], resumen: 'La del árbol de libros · La de la feria · Ninguna: un dibujo',
            campos: { hilo: 'Vitrina', pregunta: 'p-1', preguntas: [{ pregunta: '¿Qué foto va en la vitrina de diciembre?', encabezado: 'Foto', varias: false,
                opciones: [{ etiqueta: 'La del árbol de libros' }, { etiqueta: 'La de la feria' }, { etiqueta: 'Ninguna: un dibujo' }] }] } }),
    T70: avance('T70', 'pregunta', `${dia(-1)}T16:40:00`, 'Colegio del Valle: el pedido del plan lector 2027',
        '16-nov 16:40: el colegio pide 300 ejemplares de los ocho títulos del plan lector y un 12% de descuento; con el 12% el margen queda '
        + 'en 9% · falta: ¿aceptamos el 12% ($1,8M en total) o contraofertamos un 8%?', 'casa/colegio', { vence: FECHA }),
    T25: avance('T25', 'preparado', `${dia(-2)}T11:00:00`, 'Feria del Libro: presupuesto del stand',
        '15-nov 11:00: tres escenarios en casa/feria/presupuesto.md; recomiendo el del medio · falta: aprobar el stand doble ($2,4M) antes del Comité',
        'casa/feria', { vence: dia(4) }),
    T31: avance('T31', 'pregunta', `${dia(-1)}T18:20:00`, 'Inventario: partirlo en dos',
        'sigue viva: el conteo de diciembre no cabe en un día · falta: ¿parto el inventario en dos, la bodega y la tienda?', 'casa/inventario', { vence: FECHA }),
    T28: avance('T28', 'preparado', `${FECHA}T08:05:00`, 'Borrador del boletín de diciembre',
        '17-nov 08:00: quedó el borrador en casa/boletin/diciembre.md, con las tres reseñas · falta: el borrador del boletín de diciembre, con las tres reseñas', 'casa/boletin'),
    T19: avance('T19', 'cerrar:caduca', `${dia(-2)}T09:00:00`, 'Renovar el convenio con la distribuidora', 'se renovó solo por un año más',
        'casa/compras', { como: 'caduca', vence: dia(-3) }),
    T12: avance('T12', 'cerrar:hecha', `${dia(-1)}T09:30:00`, 'Pedir las bolsas de papel a la imprenta', 'llegaron ayer: 500 bolsas con el logo nuevo',
        'casa/compras', { como: 'hecha', vence: dia(3), contexto: 'Pedir 500 bolsas a la imprenta del barrio.' }),
    T22: avance('T22', 'cerrar:descartada', `${dia(-6)}T12:00:00`, 'Cotizar estantes nuevos', 'se usan los de la bodega', 'casa/tienda',
        { como: 'descartada', prioridad: 3 }),
    T26: avance('T26', 'pregunta', `${dia(-3)}T10:00:00`, 'Feria del Libro: el ciclo de charlas',
        '14-nov 10:00: la feria ofrece tres horarios para la charla de la librería · falta: ¿quién la da: tú o la encargada de la tienda?', 'casa/feria-charlas'),
    T71: avance('T71', 'preparado', `${FECHA}T09:10:00`, 'Colegio del Valle: firmar la cotización del plan lector',
        '17-nov 09:10: la cotización está en casa/colegio/cotizacion.md con los dos precios; el colegio la pide firmada · falta: firmar la cotización y '
        + 'mandarla escaneada cuando decidas el descuento', 'casa/colegio'),
    T74: avance('T74', 'pregunta', `${dia(-1)}T12:00:00`, 'Feria del Libro: pagar la cuota del stand',
        '16-nov 12:00: el portal de la feria pide tu clave · falta: pagar la cuota del stand ($180 mil) antes del viernes', 'casa/feria',
        { vence: dia(3) }),
    T72: avance('T72', 'pregunta', `${dia(-4)}T15:00:00`, 'Seguro del local: renovarlo',
        '13-nov 15:00: la misma compañía sube la prima un 6% ($38 mil al mes) · falta: ¿renuevo igual o cotizo con otras dos?'),
    T73: avance('T73', 'preparado', `${dia(-2)}T17:00:00`, 'Responder a la vecina por el ruido de la obra',
        '15-nov 17:00: dejé un borrador amable en el correo · falta: la respuesta a la vecina, con el horario de la obra'),
    // dejada para después («ahora no»): no va en Decidir hasta mañana a las seis
    T29: { ...avance('T29', 'preparado', `${dia(-1)}T15:00:00`, 'Vitrina: el cartel de diciembre',
        '16-nov 15:00: el cartel quedó en casa/vitrina/cartel.md · falta: el cartel de la vitrina, con los doce libros', 'casa/vitrina'),
    despues: `${dia(1)}T06:00:00` },
    resena: espera('pregunta:casa/2026-11-14-donde-sale-la-resena', 'decide', `${dia(-3)}T09:30:00`, '¿Dónde sale la reseña de «El libro de la feria»?',
        { enlaces: ['tarea:T80', 'agente:boletin', 'archivo:casa/boletin/preguntas/2026-11-14-donde-sale-la-resena.md'], sobre: 'tarea:T80', via: 'decidir',
            resumen: 'La reseña está lista. Puede salir en el boletín del viernes, o esperar a la página de reseñas.',
            destraba: 'el boletín del viernes se cierra con o sin ella', vence: dia(7),
            campos: { urgencia: 'alta', vence: dia(7), de: 'agente:boletin', repo: 'casa', recomendada: 'boletin', version: 'a1b2c3',
                tarea: BOLETIN, motivos: [{ id: 'terceros', texto: 'sale a otras personas' }], material: [{ direccion: 'archivo:casa/boletin/resena-feria.md', texto: 'la reseña' }], feedback: [],
                opciones: [{ id: 'boletin', texto: 'En el boletín del viernes', accion: '', recomendada: true, marcada: false, cambia: 'le llega a las 340 personas de la lista', irreversible: true },
                    { id: 'pagina', texto: 'En la página de reseñas', accion: '', recomendada: false, marcada: false, cambia: 'espera a diciembre, y queda para siempre' }] } }),
    diaBoletin: espera('pregunta:casa/2026-11-16-que-dia-sale', 'decide', `${dia(-1)}T16:00:00`, '¿Qué día sale el boletín de diciembre?',
        { enlaces: ['tarea:T80', 'agente:boletin', 'archivo:casa/boletin/preguntas/2026-11-16-que-dia-sale.md'], sobre: 'tarea:T80', via: 'decidir',
            // le escribiste al hilo después de que la planteó: lo dice, sin suponer que ya se resolvió
            resumen: 'El primer viernes cae en feriado. El lunes antes deja menos días para armarlo.', campos: { escribiste: `${FECHA}T11:40:00`, tarea: BOLETIN, motivos: [{ id: 'criterio', texto: 'requiere su criterio' }],
            material: [{ direccion: 'archivo:casa/boletin/calendario.md', texto: '' }], feedback: [],  urgencia: 'media', de: 'agente:boletin', repo: 'casa', version: 'b2',
            opciones: [{ id: 'lunes', texto: 'El lunes 1', accion: '', recomendada: true, marcada: false }, { id: 'viernes', texto: 'El viernes 5', accion: '', recomendada: false, marcada: false }] } }),
    // aprobar un borrador es una decisión: sale a otras personas, y su material es el borrador
    carta: espera('pregunta:casa/2026-11-17-carta-socios', 'decide', `${FECHA}T08:30:00`, '¿Sale así la carta a los socios?',
        { enlaces: ['tarea:T80', 'agente:boletin'], sobre: 'tarea:T80', via: 'decidir', resumen: 'La carta que acompaña el boletín quedó escrita: una página, con el horario de las fiestas y la invitación a la feria.',
            campos: { de: 'agente:boletin', repo: 'casa', recomendada: 'enviar', version: 'c3', tarea: BOLETIN, feedback: [],
                motivos: [{ id: 'terceros', texto: 'sale a otras personas' }, { id: 'irreversible', texto: 'es irreversible' }], material: [{ direccion: 'archivo:casa/boletin/carta-socios.md', texto: 'el borrador' }],
                opciones: [{ id: 'enviar', texto: 'Enviarla', accion: '', recomendada: true, marcada: false, cambia: 'sale hoy a los 52 socios', irreversible: true },
                    { id: 'cambiar', texto: 'Cambiarla antes', accion: '', recomendada: false, marcada: false, cambia: 'dime qué, y te la muestro de nuevo' }] } }),
    // una de antes: sin tarea y sin el contexto entero; va igual, con esas marcas
    suelta: espera('pregunta:casa/2026-10-28-cierre-de-enero', 'decide', `2026-10-28T10:00:00`, '¿Cerramos la segunda semana de enero?',
        { enlaces: ['agente:tienda'], via: 'decidir', resumen: 'Es la semana de menos ventas del año.', campos: { urgencia: 'baja', de: 'agente:tienda', repo: 'casa', version: 'd4',
            sin_contexto: true, material: [], feedback: [],
            opciones: [{ id: 'si', texto: 'Cerrar', accion: '', recomendada: false, marcada: false }, { id: 'no', texto: 'Abrir igual', accion: '', recomendada: true, marcada: false }] } }),
    T8: avance('T8', 'pregunta', '2026-10-05T10:00:00', 'Imprenta: seguir con la del barrio',
        '5-oct 10:00: la del barrio subió un 15% · falta: ¿seguimos con ella o cotizamos otra?', 'casa/compras'),
    // vencida hace más de 30 días: es deuda, y no entra
    T3: avance('T3', 'pregunta', '2026-09-20T10:00:00', 'Archivar las facturas de 2024', 'falta: ¿las archivo?', 'casa/caja', { vence: '2026-09-30', prioridad: 1 }),
    // de otras fuentes, en la forma común (componentes/muestras-decision.ts): lo que un módulo pidió hacer por su página y
    // lo que la ventana de un módulo pide decidir
    concesion: { ...DECISIONES.concesion, desde: `${FECHA}T11:15:00` },
    ventana: { ...DECISIONES.ventana, desde: `${FECHA}T08:45:00` },
};

/** Lo que declaran los agentes (urgencia.ts, CAMPOS): va delante del texto de su línea `[avance]`, o en la primera línea
 *  del resumen de una pregunta. */
const c = CAMPOS;
export const SENALES: Record<string, string> = {
    T70: `${c.pide}=decidir · ${c.peso}=alto (el pedido más grande del año) · ${c.persona}=el colegio · ${c.opciones}=aceptar el 12% | contraofertar un 8%* | consultarlo con la contadora`
        + ` · ${c.destraba}=la cotización sale firmada hoy · ${c.vence}=${FECHA}T18:00`,
    T25: `${c.pide}=aprobar · ${c.peso}=alto (compromete $2,4M) · ${c.dura}=${dia(2)} · ${c.artefacto}=casa/feria/presupuesto.md`,
    T26: `${c.pide}=decidir · ${c.peso}=medio (la feria lo pide esta semana) · ${c.opciones}=la doy yo* | la encargada de la tienda`,
    T31: `${c.pide}=decidir · ${c.peso}=medio (cambia cómo se cuenta diciembre) · ${c.opciones}=en dos días* | en uno, cerrando la tienda`
        + ` · ${c.destraba}=se avisa el horario de diciembre`,
    T28: `${c.pide}=aprobar · ${c.peso}=bajo (sale igual el viernes) · ${c.artefacto}=casa/boletin/diciembre.md`,
    T19: `${c.pide}=cerrar · ${c.peso}=bajo`,
    T12: `${c.pide}=cerrar · ${c.peso}=bajo`,
    T22: `${c.pide}=cerrar · ${c.peso}=bajo`,
    T71: `${c.pide}=hacer-tu · ${c.peso}=alto (el colegio la espera firmada) · ${c.persona}=el colegio`,
    T74: `${c.pide}=hacer-tu · ${c.peso}=medio (sin pago no hay stand) · ${c.dura}=${dia(3)}`,
    T72: `${c.pide}=decidir · ${c.peso}=medio ($456 mil al año) · ${c.opciones}=renovar igual | cotizar con otras dos*`,
    T73: `${c.pide}=aprobar · ${c.peso}=bajo`,
    T29: `${c.pide}=aprobar · ${c.peso}=bajo · ${c.artefacto}=casa/vitrina/cartel.md`,
    T8: `${c.pide}=decidir · ${c.peso}=bajo (la próxima compra es en enero)`,
    resena: `${c.peso}: medio (la feria es en dos semanas)`,
};

/** Lo contestado que espera al agente, como lo da `telar esperas` (`contestadas`): dos de la mañana de mentira (a una ya
 *  se la encargaste, con «revisar ya») y una de ayer en la tarde, con una instrucción. */
export const CONTESTADAS: cli.JsonContestada[] = [
    { direccion: 'tarea:T15', titulo: 'Pedido de papel de regalo', cuando: `${FECHA}T11:20:00`, respuesta: 'aprobado: envíalo',
        encargada: `${FECHA}T11:42:00`, enlaces: ['proyecto:casa/tienda'] },
    { direccion: 'tarea:T27', titulo: 'Fecha del boletín de diciembre', cuando: `${FECHA}T10:05:00`, respuesta: 'el lunes 1, como siempre', enlaces: ['proyecto:casa/boletin'] },
    { direccion: 'tarea:T33', titulo: 'Saldos de la editorial', cuando: `${dia(-1)}T18:30:00`,
        respuesta: 'quedémonos con los de poesía · instrucción: pregúntale a la editorial si los reponen en enero', enlaces: ['proyecto:casa/compras'] },
];

/** Las que se cerraron en los últimos días, como las da `GET /decisiones/cerradas`: una de cada manera. */
export const CERRADAS: cli.JsonCerradas = { dias: 7, fallas: [], cerradas: [
    { direccion: 'pregunta:casa/2026-11-16-horario-de-fiestas', titulo: '¿Qué horario en las fiestas?', tarea: 'tarea:T46', de: 'agente:tienda', como: 'contestada', por: 'persona', de_ella: true,
        cuando: `${FECHA}T10:20:00`, dicho: 'El de siempre, y el 24 hasta las 14' },
    { direccion: 'pregunta:casa/2026-11-15-descuento-feria', titulo: '¿Con qué descuento vamos a la feria?', tarea: 'tarea:T25', de: 'hilo:Feria', como: 'anotada', por: 'hilo:Feria', de_ella: false,
        cuando: `${dia(-1)}T17:45:00`, dicho: '10%' },
    { direccion: 'pregunta:casa/2026-11-13-cartel', titulo: '¿Imprimo de nuevo el cartel?', tarea: 'tarea:T29', de: 'hilo:Vitrina', como: 'retirada', por: 'persona', de_ella: true,
        cuando: `${dia(-2)}T09:10:00`, dicho: 'la resolví en la conversación' },
    { direccion: 'pregunta:casa/2026-11-11-bolsas', titulo: '¿Bolsas de papel o de tela?', tarea: 'tarea:T12', de: 'agente:compras', como: 'retirada', por: 'agente:compras', de_ella: false,
        cuando: `${dia(-4)}T12:00:00`, dicho: 'la imprenta ya las mandó' },
    { direccion: 'pregunta:casa/2026-11-09-charla', titulo: '¿Pedimos el segundo horario de la charla?', tarea: 'tarea:T26', de: 'agente:tienda', como: 'vencida', por: '', de_ella: false,
        cuando: `${dia(-5)}T06:00:00`, dicho: '' }] };
/** Lo que un módulo tiene para mirar, como lo da `GET /decisiones/franjas`. */
export const FRANJAS: cli.JsonFranjas = { franjas: [{ clave: 'reglas-decisiones', nombre: 'reglas', modulo: 'reglas', cuantas: 3, texto: 'reglas por revisar', pestana: 'bloque:reglas' }], fallas: {} };

/** Los periódicos como los da `telar periodicos` desde el servidor de mentira: el que pasa por las tareas, cada hora de 7
 *  a 22 (su próxima corrida, la de después de `m`), y otro que no es la pasada. */
export function periodicosA(m: number): cli.JsonPeriodicos {
    const sig = Array.from({ length: 16 }, (_, i) => hm(7 + i)).find(x => x > m);
    const proxima = sig === undefined ? `${dia(1)}T07:00:00` : `${FECHA}T${hhmm(sig)}:00`;
    const proceso = (nombre: string, cuando: string, mensaje: string, prox: string): cli.JsonPeriodico => ({
        nombre, cuando, tipo: 'mensaje', comando: '', mensaje, hilo: '', max_abiertos: 1, argumentos: [], carpeta: '', descripcion: '', activo: true,
        proxima: prox, ultima: {}, agente: 'avances' });
    return { maquina: 'servidor', archivo: '~/.config/telar/periodicos.toml', zona: '', procesos: [
        proceso('correo', '40 8,12,17 * * 1-5', '/correo', `${FECHA}T12:40:00`), proceso('pulso', '0 7-22 * * *', '/pulso', proxima)] };
}

/** Una espera con lo que declara su agente (SENALES): en una tarea, delante de su texto; en una pregunta, en su resumen. */
function conSenales(k: string, e: cli.JsonEspera): cli.JsonEspera {
    const s = SENALES[k];
    if (!s) return e;
    if (e.clase === 'decide') {
        const resumen = `${s}\n${e.resumen}`;
        return { ...e, resumen, campos: { ...e.campos, secciones: { resumen } } };
    }
    const texto = `${s} · ${String(e.campos?.texto ?? '')}`;
    // lo de la forma común, aparte, como lo da telar (objetos.declarado): lo que destraba y hasta cuándo sirve
    const d = declarado(texto);
    return { ...e, resumen: texto, campos: { ...e.campos, texto }, ...d.destraba ? { destraba: d.destraba } : {}, ...d.vence ? { vence: d.vence } : {} };
}

/** Más esperas, para el día en que se juntan demasiadas: lo que dejaron preparado o preguntado otros agentes. */
const MAS_TITULOS = ['Ordenar las fotos de la feria', 'Responder a la editorial por los saldos', 'Lista de libros para el club de lectura',
    'Precio de los marcapáginas', 'Horario de diciembre', 'Carta a los socios', 'Reponer los cuentos infantiles', 'Revisar la caja chica',
    'El cartel de la vitrina de enero', 'Inventario de los usados', 'La encuesta del boletín', 'Ofertas para el día del libro'];
const MAS: cli.JsonEspera[] = MAS_TITULOS.map((titulo, i) => avance(`T${60 + i}`, i % 3 ? 'preparado' : 'pregunta',
    `${dia(-1 - (i % 9))}T${String(9 + (i % 8)).padStart(2, '0')}:15:00`, titulo,
    i % 3 ? `${c.pide}=aprobar · ${c.peso}=${i % 2 ? 'bajo' : 'medio'} · quedó listo · falta: «${titulo.toLowerCase()}»`
        : `${c.pide}=decidir · ${c.peso}=bajo · falta: ¿${titulo.toLowerCase()} esta semana o en enero?`,
    ['casa/tienda', 'casa/feria', 'casa/boletin', 'casa/caja', ''][i % 5], i % 5 === 0 ? { vence: dia(2 + (i % 4)) } : {}));

/** Un estado del día de mentira: lo que tendría que decir, y lo que arma la vista con él. */
export interface EstadoTactica {
    clave: string; nombre: string; nota: string;
    /** lo que recibe la vista: el día, el plan, lo que espera, la hora, las pestañas de las fuentes y los proyectos */
    datos: DatosTactica;
    /** Táctica armada, en una disposición, con esas cuentas desplegadas y lo de sus tarjetas («leer más», un envío) */
    tactica: (d: Disposicion, abiertas?: readonly string[], tarjetas?: EstadoTarjetas) => Tactica;
}

const BASE = ['vivo', 'T70', 'T25', 'T26', 'T31', 'T28', 'T19', 'T12', 'T22', 'T71', 'T74', 'T72', 'T73', 'T29', 'resena', 'diaBoletin', 'carta', 'suelta'];
const de = (claves: string[], mas: cli.JsonEspera[] = [], senales = true) =>
    [...claves.map(k => (senales ? conSenales(k, ESPERAS[k]) : ESPERAS[k])), ...mas];

function estado(clave: string, nombre: string, nota: string, m: number, esperas: cli.JsonEspera[], o: { sinPlan?: boolean; contestadas?: boolean } = {}): EstadoTactica {
    const datos: DatosTactica = { dia: { ...DIA, ahora: `${FECHA}T${hhmm(m)}:00` }, plan: o.sinPlan ? undefined : PLAN, esperas, ahora: instante(m),
        pestanas: PESTANAS, proyectos: PROYECTOS, ...o.contestadas ? { contestadas: CONTESTADAS, periodicos: periodicosA(m), agente: 'Avances', cerradas: CERRADAS, franjas: FRANJAS } : {} };
    // lo leído del bloque de Ahora (sin nada que leer de él, igual leído: desplegada no dice «leyendo»)
    const ref = armar(datos).referencia;
    if (ref) datos.contextos = new Map([[ref.id, CONTEXTOS[ref.titulo] ?? { estado: '', pendientes: [] }]]);
    return { clave, nombre, nota, datos, tactica: (d, abiertas, tarjetas) => ({ ...armar({ ...datos, abiertas, tarjetas }).tactica, disposicion: d }) };
}

export const ESTADOS: EstadoTactica[] = [
    estado('reunion', 'en una reunión', 'a las 11:45, en la Revisión de diseño: su ficha arriba, con lo que se decide. Decidir: las tres '
        + 'primeras, una línea cada una, primero la fecha dura y después el peso (el círculo: alto lleno, medio a medias, bajo un aro), con por qué '
        + 'es tuya en una palabra y la tarea que detiene; las demás, en la pestaña «decisiones». Arriba, la pregunta en vivo de un hilo; '
        + 'al final, lo que dejaste para después («ahora no»); abajo, lo que contestaste y espera al agente, con su '
        + 'próxima pasada y «revisar ya» (a una ya se la encargaste). '
        + 'El color: el colegio espera hoy, y la fecha dura del stand. '
        + 'En Hacer, primero lo que es tuyo por un impedimento (un pago, una firma, un acceso), y después lo de hoy con su tamaño', hm(11, 45), de(BASE), { contestadas: true }),
    estado('hoy', 'sin nada declarado', 'el mismo momento, con propuestas de antes en que ningún agente declaró qué pide: lo preparado va a Hacer y lo demás a '
        + 'Decidir, y se contesta con texto',
        hm(11, 45), de(BASE, [], false)),
    estado('libre', 'tiempo libre', 'a las 14:15, libre 45 minutos hasta el Comité: caben las decisiones (≈2 minutos cada una) y la tarea rápida '
        + 'que el plan pone hoy', hm(14, 15), de(['T31', 'T19', 'T12', 'T28'])),
    estado('bloque', 'en un bloque del plan', 'a las 10:10, en el bloque estratégico «Foco: el informe»: el paso y cuándo está terminado, del foco del '
        + 'plan. La Revisión de diseño de las 11:30 tiene algo que preparar: va en Hacer', hm(10, 10), de(['T31', 'T19', 'T12', 'T22', 'T28'])),
    estado('nada', 'nada por decidir', 'ningún agente espera nada: la barra lo dice sin número, Decidir lo dice en una fila, y en lo libre cabe '
        + 'la tarea rápida', hm(14, 15), []),
    estado('muchas', 'muchas tareas', 'treinta esperas. Se ven tres y «+N más en decisiones» lleva a la pestaña, donde están '
        + 'todas: también la de una tarea vencida hace más de 30 días', hm(11, 45),
        de([...BASE, 'permiso', 'T8', 'T3'], MAS)),
    estado('fuentes', 'de varias fuentes', 'a las 11:45, lo que espera viene de varias partes y se ve igual: la propuesta de una tarea, la '
        + 'decisión de telar, lo que un módulo pidió hacer por su página (una concesión), lo que la ventana de un módulo pide decidir y la '
        + 'pregunta en vivo de un hilo. Cada una, una decisión (componentes/decision.ts): sus opciones con la '
        + 'recomendada, lo que destraba, cuánto le queda y conversarla con quien preguntó', hm(11, 45),
        de(['vivo', 'T70', 'T31', 'resena', 'concesion', 'ventana', 'T12'])),
    estado('sinplan', 'sin plan', 'el día no tiene plan: Hacer es lo que vence hoy (sin la reunión: sin plan no se sabe qué preparar), y lo dice; el '
        + 'borrador del boletín ya no sube por el plan', hm(14, 15), de(['T31', 'T19', 'T12', 'T28']), { sinPlan: true }),
];

/** La espera de una fila: la que abre «Contestar» en el catálogo, como la declara su agente (sin `senales`, como hoy). */
export function esperaDe(direccion: string, senales = true): cli.JsonEspera | undefined {
    const todas = [...Object.entries(ESPERAS).map(([k, e]) => (senales ? conSenales(k, e) : e)), ...MAS];
    return todas.find(e => e.direccion === direccion);
}

/** Lo que muestra la pestaña «la urgencia»: cada espera del día de las muestras con lo que declaran sus agentes, sus
 *  señales y dónde cae. */
export function tablaUrgencia(m = hm(11, 45)): { espera: cli.JsonEspera; senales: Senales; porque: string; nivel: string }[] {
    const ahora = instante(m);
    const plan = delPlan(PLAN);
    const todas = de([...BASE, 'permiso', 'T8', 'T3']);
    const filas = todas.map(e => { const s = deEspera(e, plan, ahora), p = porque(s, ahora); return { espera: e, senales: s, p }; });
    // en su orden; la deuda (sin nivel), al final
    const enOrden = ordenar(filas, f => f.senales);
    return [...enOrden, ...filas.filter(f => !f.p)].map(f => ({ espera: f.espera, senales: f.senales,
        porque: f.p?.texto ?? 'deuda: no entra', nivel: f.p?.nivel ?? '—' }));
}
