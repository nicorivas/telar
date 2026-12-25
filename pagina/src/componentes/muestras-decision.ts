// Decisiones de mentira, una de cada fuente, en la forma común (docs/contratos.md, «telar esperas --json»): las dibuja la
// página «decisión» del catálogo (/componentes#decision) con su componente (componentes/decision.ts) y las prueba
// `npm run prueba:decision`. Inventadas: una librería de barrio, sus hilos, su boletín y sus módulos. Nada de aquí es de
// nadie.

import type { JsonEspera } from '../cli';

/** El momento de las muestras: lo que les queda se mide contra él. */
export const AHORA_DECISION = Date.parse('2026-11-17T11:45:00');

const hace = (min: number): string => {
    const d = new Date(AHORA_DECISION - min * 60000), n = (x: number) => String(x).padStart(2, '0');
    return `${d.getFullYear()}-${n(d.getMonth() + 1)}-${n(d.getDate())}T${n(d.getHours())}:${n(d.getMinutes())}:00`;
};

/** Una de cada fuente, por su nombre corto: la propuesta de una tarea, una decisión, una
 *  concesión, la ventana de un módulo, la pregunta en vivo de un hilo y un permiso del motor (que no se contesta aquí). */
export const DECISIONES: Record<string, JsonEspera> = {
    tarea: {
        direccion: 'tarea:T70', tipo: 'tarea', clase: 'avance:pregunta', desde: hace(60 * 19),
        titulo: 'Colegio del Valle: el pedido del plan lector 2027',
        resumen: 'opciones=aceptar el 12% | contraofertar un 8%* · destraba=la cotización sale hoy · vence=2026-11-17 · El colegio pide 300 '
            + 'ejemplares y un 12% de descuento; con el 12% el margen queda en 9% · falta: ¿aceptamos el 12% o contraofertamos un 8%?',
        enlaces: ['proyecto:casa/colegio'], sobre: 'tarea:T70',
        opciones: [{ id: '1', texto: 'aceptar el 12%' }, { id: '2', texto: 'contraofertar un 8%' }], recomendada: '2', libre: true,
        destraba: 'la cotización sale hoy, firmada', vence: '2026-11-17',
        campos: { avance: 'pregunta', version: 'v3', de: 'agente:ventas',
            texto: 'opciones=aceptar el 12% | contraofertar un 8%* · destraba=la cotización sale hoy · El colegio pide 300 ejemplares y un 12% de '
                + 'descuento; con el 12% el margen queda en 9% · falta: ¿aceptamos el 12% o contraofertamos un 8%?' },
    },
    pregunta: {
        direccion: 'pregunta:casa/2026-11-14-donde-sale-la-resena', tipo: 'pregunta', clase: 'decide', desde: hace(60 * 50),
        titulo: '¿Dónde sale la reseña de «El libro de la feria»?',
        resumen: 'La reseña está lista. Puede salir en el boletín del viernes, o esperar a la página de reseñas.',
        enlaces: ['agente:boletin'], sobre: 'proyecto:casa/boletin',
        opciones: [{ id: 'boletin', texto: 'En el boletín del viernes' }, { id: 'pagina', texto: 'En la página de reseñas' }],
        recomendada: 'boletin', libre: true, destraba: 'el boletín del viernes se cierra con o sin ella', vence: '2026-11-20',
        campos: { urgencia: 'alta', de: 'agente:boletin', repo: 'casa', version: 'a1b2c3', recomendada: 'boletin',
            opciones: [{ id: 'boletin', texto: 'En el boletín del viernes', accion: '', recomendada: true, marcada: false },
                { id: 'pagina', texto: 'En la página de reseñas', accion: '', recomendada: false, marcada: false }] },
    },
    concesion: {
        direccion: 'concesion:boletin/enviar', tipo: 'concesion', clase: 'concesion', desde: hace(30),
        titulo: '«boletin» pide mandar un mensaje a un hilo', resumen: 'el módulo «boletin» quiere correr «enviar» desde su página',
        enlaces: ['modulo:boletin'], sobre: 'modulo:boletin',
        opciones: [{ id: 'concedido', texto: 'dejarlo', nota: 'lo hace ahora y las próximas veces, sin preguntar' },
            { id: 'negado', texto: 'no dejarlo', nota: 'no lo hace; no se vuelve a preguntar' }],
        recomendada: '', libre: false, destraba: 'la página de «boletin» hace lo que pidió (o deja de pedirlo)',
        campos: { modulo: 'boletin', orden: 'enviar', origen: 'pagina' },
    },
    ventana: {
        direccion: 'ventana:caja/cierre-noviembre', tipo: 'ventana', clase: 'ventana', desde: hace(60 * 3),
        titulo: '¿Cierro la caja de noviembre con la diferencia de $4.200?',
        resumen: 'El arqueo da $4.200 menos que el sistema; es una boleta anulada a mano el día 9.',
        enlaces: ['modulo:caja'], sobre: 'proyecto:casa/caja',
        opciones: [{ id: 'cerrar', texto: 'cerrarla con la diferencia anotada', nota: 'corre caja cerrar' },
            { id: 'esperar', texto: 'esperar a revisar la boleta', nota: 'corre caja posponer' }],
        recomendada: 'cerrar', libre: true, destraba: 'el informe de noviembre sale mañana', vence: '2026-11-18T18:00:00',
        campos: { modulo: 'caja', id: 'cierre-noviembre', version: 'c4' },
    },
    'en-vivo': {
        direccion: 'permiso:Vitrina', tipo: 'permiso', clase: 'pregunta', desde: hace(4),
        titulo: '¿Qué foto va en la vitrina de diciembre?', resumen: 'La del árbol de libros · La de la feria · Ninguna: un dibujo',
        enlaces: ['hilo:Vitrina', 'proyecto:casa/vitrina'], sobre: 'hilo:Vitrina',
        opciones: [{ id: 'La del árbol de libros', texto: 'La del árbol de libros' }, { id: 'La de la feria', texto: 'La de la feria' },
            { id: 'Ninguna: un dibujo', texto: 'Ninguna: un dibujo' }],
        recomendada: '', libre: true, destraba: 'el agente de «Vitrina» sigue con su turno',
        campos: { hilo: 'Vitrina', pregunta: 'p-1', preguntas: [{ pregunta: '¿Qué foto va en la vitrina de diciembre?', encabezado: 'Foto', varias: false,
            opciones: [{ etiqueta: 'La del árbol de libros' }, { etiqueta: 'La de la feria' }, { etiqueta: 'Ninguna: un dibujo' }] }] },
    },
    permiso: {
        direccion: 'permiso:Inventario', tipo: 'permiso', clase: 'permiso', desde: hace(2),
        titulo: 'Permiso para correr el conteo del inventario', resumen: '',
        enlaces: ['hilo:Inventario'], sobre: 'hilo:Inventario',
        opciones: [], recomendada: '', libre: false, destraba: 'el agente de «Inventario» sigue con su turno', contestable: false,
        campos: { hilo: 'Inventario', pide: 'Claude needs your permission to use Bash' },
    },
};

/** Qué muestra cada una en la página del catálogo: su nombre y lo que enseña. */
export const NOTAS_DECISION: Record<string, [string, string]> = {
    tarea: ['la propuesta de una tarea', 'lo que declaró el agente (opciones, la recomendada con *, destraba, vence) y otra respuesta'],
    pregunta: ['una decisión', 'sus opciones con la recomendada; de qué trata es otro objeto (el proyecto): ↗ lo abre'],
    concesion: ['una concesión', 'lo que un módulo pidió hacer desde su página: dejarlo o no'],
    ventana: ['la ventana de un módulo', 'lo que su ventana pide decidir: cada opción corre lo suyo; vence con hora'],
    'en-vivo': ['la pregunta en vivo', 'la del diálogo de un hilo: le llega a su terminal; no se conversa aparte'],
    permiso: ['un permiso del motor', 'se contesta en su terminal: la tarjeta lleva ahí'],
};
