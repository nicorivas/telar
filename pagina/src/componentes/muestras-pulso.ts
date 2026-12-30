// Pasadas de pulso de mentira (componentes/pulso.ts), con fecha de hoy: para el ensayo en la página (`window.telar
// .ensayoPulso()`) y la prueba (pruebas/pulso.mjs). Una de recién, con cambios de los dos mundos (trabajo y personal), cada
// uno con su causa, una fuente que falló (sin clasificar), lo que te espera y vencidas sin propuesta (que no se muestran), y
// su resumen neutro y el de cada mundo; una en seco de antes, de trabajo y sin `resumenes` (como las de antes: su resumen
// se ve solo donde no hay nada de otro mundo); una que no cambió nada; y la de anoche, personal. Cada cosa con el mundo que
// resolvió telar, y cada pasada con dónde tiene algo sin ver. Y los días de las anteriores (`diaDeMuestra`): hoy, con la de
// recién sin ver y las demás vistas; ayer, con la de anoche (que es de ayer: su id) vista.

import type { JsonDelDia, JsonPasada, JsonSinVer } from '../cli';
import { hoyLocal } from './pulso';

/** Las cuatro pasadas sin ver, la más nueva primero, como las da `GET /resultados/pulso/visto`. */
export function pasadasDeMuestra(ahora = Date.now()): JsonSinVer & { pasadas: JsonPasada[]; total: number } {
    const hoy = hoyLocal(ahora);
    const d = new Date(`${hoy}T12:00:00`);
    d.setDate(d.getDate() - 1);
    const ayer = hoyLocal(d.getTime());
    const pasadas: JsonPasada[] = [
        {
            id: `${hoy}T15:00`, termino: `${hoy}T15:09`, modo: 'dia',
            resumen: '1 nueva, 2 avanzadas, 1 cerrada, 1 borrador. WhatsApp no respondió.',
            resumenes: {
                trabajo: 'Llegó la confirmación de Arcilla para el jueves y una pregunta de Molino; dejé un borrador a Inés.',
                personal: 'Llegó la cotización del riego.',
            },
            fuentes: [
                { fuente: 'correo-trabajo', llegaron: 6, archivados: 4, error: '', mundo: 'trabajo' },
                { fuente: 'correo-personal', llegaron: 3, archivados: 2, error: '', mundo: 'personal' },
                { fuente: 'whatsapp', llegaron: 0, archivados: 0, error: 'la sesión de WhatsApp Web se cerró', mundo: '' },
                { fuente: 'minutas', llegaron: 1, archivados: 0, error: '', nota: 'la del comité, encargada a Secretaría', mundo: 'trabajo' },
            ],
            tareas: {
                nuevas: [{ id: 'tarea:T580', linea: 'Arcilla: retrospectiva el jueves a las 11:00 con Carla', mundo: 'trabajo',
                    por: 'correo de Carla Rojas', fuente: 'correo-trabajo', enlace: 'https://mail.google.com/mail/u/0/#inbox/r-580' }],
                avanzadas: [
                    { id: 'tarea:T540', linea: 'Molino: Carla pregunta si se conecta o comparte el Doc', mundo: 'trabajo',
                        por: 'minuta del 17-nov', fuente: 'minutas', enlace: 'archivo:trabajo/minutas/2026-11-17.md' },
                    { id: 'tarea:T588', linea: 'El jardín: llegó la cotización del riego', mundo: 'personal',
                        por: 'correo del vivero', fuente: 'correo-personal' },
                ],
                cerradas: [{ id: 'tarea:T512', como: 'hecha', linea: 'el correo a Tomás salió a las 14:40', mundo: 'trabajo',
                    por: 'respuesta de Ana', fuente: 'persona' }],
            },
            te_esperan: [
                { id: 'tarea:T540', pide: 'decidir', linea: 'Molino: ¿te conectas o compartes el Doc?', peso: 3, vence: hoy, mundo: 'trabajo' },
                { id: 'tarea:T591', pide: 'decidir', linea: 'El auto: ¿lo llevas al taller el sábado?', peso: 1, vence: '', mundo: 'personal' },
            ],
            borradores: [{ para: 'Inés Soto', asunto: 'Informe: revisión de literatura', enlace: '', tarea: 'tarea:T470', mundo: 'trabajo',
                por: 'correo de Inés', fuente: 'correo-trabajo' }],
            vencidas_sin_propuesta: ['tarea:T405', 'tarea:T566'],
            mundos_vencidas: { 'tarea:T405': 'trabajo', 'tarea:T566': 'personal' },
            mundos: ['trabajo', 'personal', ''], mundos_cambios: ['trabajo', 'personal'], sin_ver_en: ['trabajo', 'personal'],
        },
        {
            id: `${hoy}T14:00`, termino: `${hoy}T14:25`, modo: 'dia', seco: true,
            resumen: 'Seco: habría creado 2 tareas y anotado 1; nada escrito fuera de este registro.',
            fuentes: [
                { fuente: 'correo-trabajo', llegaron: 5, archivados: 0, error: '', mundo: 'trabajo' },
                { fuente: 'whatsapp', llegaron: 9, archivados: 2, error: '', mundo: '' },
            ],
            tareas: {
                nuevas: [
                    { id: '', linea: 'Nevada: contestarle a Dani cómo va la renovación', mundo: 'trabajo', por: 'WhatsApp de Dani', fuente: 'whatsapp' },
                    { id: 'HABRIA tarea nueva', linea: 'Arcilla: la información del estudio a Reyes', mundo: 'trabajo', por: 'correo de Reyes', fuente: 'correo-trabajo' },
                ],
                avanzadas: [{ id: 'tarea:T577', linea: 'Grupo Norte: la propuesta, hoy a fin de día', mundo: 'trabajo', por: 'correo de Beto Soto', fuente: 'correo-trabajo' }],
                cerradas: [],
            },
            te_esperan: [{ id: 'tarea:T387', pide: 'aprobar', linea: 'Lumbre: el deck de los tres planes', peso: 3, vence: ayer, mundo: 'trabajo' }],
            borradores: [],
            mundos: ['trabajo', ''], mundos_cambios: ['trabajo'], sin_ver_en: ['trabajo'],
        },
        {
            id: `${hoy}T13:00`, termino: `${hoy}T13:04`, modo: 'dia',
            resumen: 'Nada nuevo.',
            fuentes: [
                { fuente: 'correo-trabajo', llegaron: 2, archivados: 2, error: '', mundo: 'trabajo' },
                { fuente: 'whatsapp', llegaron: 4, archivados: 0, error: '', mundo: '' },
            ],
            tareas: { nuevas: [], avanzadas: [], cerradas: [] }, borradores: [],
            mundos: ['trabajo', ''], mundos_cambios: [], sin_ver_en: [''],
        },
        {
            id: `${ayer}T23:30`, termino: `${hoy}T00:12`, modo: 'noche',
            resumen: '1 nueva.',
            resumenes: { personal: 'Lo que te dictaste: dos encargos, ya en sus tareas.' },
            fuentes: [{ fuente: 'whatsapp', llegaron: 2, archivados: 0, error: '', mundo: 'personal' }],
            tareas: { nuevas: [{ id: 'tarea:T579', linea: 'Llamar al gasfíter y fijar la visita', mundo: 'personal', por: 'lo que te dictaste', fuente: 'dictado' }], avanzadas: [], cerradas: [] },
            borradores: [],
            mundos: ['personal'], mundos_cambios: ['personal'], sin_ver_en: ['personal'],
        },
    ];
    return {
        ok: true, clave: 'pulso', nombre: 'pulso', esquema: 'pulso', visto: { id: `${ayer}T22:00`, dia: ayer }, vistos: {},
        total: pasadas.length, con_cambios: 3, por_mundo: { trabajo: 2, personal: 2 }, pasadas,
    };
}

/** Lo mismo, con lo que otros agentes anotaron suelto (`telar hecho`): Faro después de la pasada de las 15:00, Vigía antes
 *  (y llegó antes que ella, que terminó 15:09), y un proceso periódico, al que no se le puede pedir nada. */
export function loHechoDeMuestra(ahora = Date.now()): ReturnType<typeof pasadasDeMuestra> {
    const m = pasadasDeMuestra(ahora);
    const hoy = hoyLocal(ahora);
    const suelta = (hora: string, quien: string, mundo: string, x: { id: string; linea: string; por: string; fuente?: string; enlace?: string; deshacer?: string }): JsonPasada => ({
        id: `${hoy}T${hora}`, modo: 'suelto', quien, llego: `${hoy}T${hora}`, hechos: [{ ...x, mundo, cosa: 'hechos[0]' }],
        mundos: [mundo], mundos_cambios: [mundo], sin_ver_en: [mundo],
    });
    const enteras = m.pasadas.map(p => ({ ...p, llego: p.termino }));
    enteras[0] = { ...enteras[0], quien: 'agente:secretaria', tareas: { ...enteras[0].tareas,
        nuevas: enteras[0].tareas?.nuevas?.map((t, i) => ({ ...t, cosa: `tareas.nuevas[${i}]`, deshacer: 'descartar la tarea T580' })) } };
    const pasadas = [
        suelta('15:12:40.120', 'hilo:Faro', 'trabajo', { id: 'evento:comite-18-nov', linea: 'Pasé el comité del jueves de las 10:00 a las 11:30',
            por: 'correo de Inés', fuente: 'correo-trabajo', deshacer: 'volver el comité a las 10:00 y avisarle a Inés' }),
        enteras[0],
        suelta('14:40:05.870', 'hilo:Vigía', 'personal', { id: 'archivo:laptop:fotos/2019', linea: 'Moví las fotos de 2019 al disco de respaldo (21 GB)',
            por: 'el disco estaba al 95 %', deshacer: 'mover de vuelta respaldo/fotos-2019 a fotos/2019' }),
        ...enteras.slice(1),
    ];
    pasadas.splice(4, 0, suelta('13:20:00.004', 'periodico:respaldo', '', { id: 'archivo:servidor:respaldos', linea: 'Borré los respaldos de más de 90 días (8 GB)',
        por: 'la limpieza del mes', deshacer: 'restaurarlos de la copia mensual' }));
    return { ...m, total: pasadas.length, con_cambios: 6, por_mundo: { trabajo: 3, personal: 3 }, pasadas };
}

/** Lo de arriba y, primero, una pasada que se lee por sus partes, sin prosa: dos decisiones (una ya contestada), tareas de las
 *  tres clases, el barrido, la cobertura de los agentes, algo hecho que se puede deshacer y un borrador. Y una que solo barrió. Las decisiones son de las
 *  de «Contestar» (muestras-contestar.ts). */
export function porPartesDeMuestra(ahora = Date.now()): ReturnType<typeof pasadasDeMuestra> {
    const m = loHechoDeMuestra(ahora);
    const hoy = hoyLocal(ahora);
    const partes: JsonPasada = {
        id: `${hoy}T16:00`, termino: `${hoy}T16:12`, llego: `${hoy}T16:12`, modo: 'dia', quien: 'agente:secretaria',
        decisiones: [
            { id: 'pregunta:casa/2026-11-17-papel', titulo: '¿En qué papel va el catálogo?', motivos: [{ id: 'criterio', texto: 'requiere su criterio (propósito, prioridad o preferencia)' }],
                tarea: 'tarea:T83', tarea_titulo: 'El catálogo de diciembre', de: 'agente:secretaria', vence: '', espera: false, mundo: 'trabajo',
                cierre: { como: 'contestada', por: 'ana', de_ella: true, cuando: `${hoy}T16:20`, dicho: 'El papel de siempre' } },
            { id: 'pregunta:casa/2026-11-14-donde-sale-la-resena', titulo: '¿Dónde sale la reseña de «El libro de la feria»?',
                motivos: [{ id: 'terceros', texto: 'sale a otras personas' }, { id: 'criterio', texto: 'requiere su criterio (propósito, prioridad o preferencia)' }],
                tarea: 'tarea:T80', tarea_titulo: 'El boletín de diciembre', de: 'agente:secretaria', vence: hoy, urgencia: 'alta', espera: true, mundo: 'trabajo' },
        ],
        tareas: {
            nuevas: [{ id: 'tarea:T601', linea: 'Contestar la cotización de las bolsas', mundo: 'trabajo', por: 'correo de Carla Rojas', fuente: 'correo-trabajo',
                enlace: 'https://mail.google.com/mail/u/0/#inbox/r-601', cosa: 'tareas.nuevas[0]' }],
            avanzadas: [{ id: 'tarea:T80', linea: 'El boletín: la reseña quedó revisada y con sus dos fotos', mundo: 'trabajo', por: 'minuta del 17-nov', fuente: 'minutas',
                enlace: 'archivo:trabajo/minutas/2026-11-17.md', cosa: 'tareas.avanzadas[0]' }],
            cerradas: [
                { id: 'tarea:T512', como: 'hecha', linea: 'El correo a Tomás', mundo: 'trabajo', por: 'salió el 16-nov', fuente: 'correo-trabajo', cosa: 'tareas.cerradas[0]' },
                { id: 'tarea:T498', como: 'caduca', linea: 'Inscribirse en la feria', mundo: 'trabajo', por: 'inferida: la inscripción cerró el 10-nov', cosa: 'tareas.cerradas[1]' },
            ],
        },
        barrido: { revisadas: 12, cerradas: 2, vivas: 10 },
        cobertura: { hoy, duenos: [{ dueno: 'Norte', revisadas: 42, tareas: 120 }, { dueno: 'Sur', revisadas: 41, tareas: 41 }] },
        hechos: [{ id: 'evento:taller-20-nov', linea: 'Pasé el taller del jueves a las 11:30', mundo: 'trabajo', por: 'correo de Inés', fuente: 'correo-trabajo',
            deshacer: 'volver el taller a las 10:00', cosa: 'hechos[0]' }],
        borradores: [{ para: 'Inés Soto', asunto: 'El programa del taller', enlace: '', tarea: 'tarea:T601', mundo: 'trabajo', por: 'correo de Inés', fuente: 'correo-trabajo', cosa: 'borradores[0]' }],
        fuentes: [
            { fuente: 'correo-trabajo', llegaron: 12, archivados: 7, mundo: 'trabajo' }, { fuente: 'whatsapp', llegaron: 3, archivados: 0, mundo: '' },
            { fuente: 'minutas', llegaron: 0, archivados: 0, error: 'la carpeta de minutas no contestó', mundo: 'trabajo' },
        ],
        mundos: ['trabajo', ''], mundos_cambios: ['trabajo'], sin_ver_en: ['trabajo'],
    };
    const sinNada: JsonPasada = {
        id: `${hoy}T15:30`, termino: `${hoy}T15:34`, llego: `${hoy}T15:34`, modo: 'dia', quien: 'agente:secretaria', decisiones: [], hechos: [], barrido: { revisadas: 4, cerradas: 0, vivas: 4 },
        cobertura: { hoy, duenos: [{ dueno: 'Norte', revisadas: 29, tareas: 120 }, { dueno: 'Sur', revisadas: 33, tareas: 41 }] },
        fuentes: [{ fuente: 'correo-trabajo', llegaron: 1, archivados: 1, mundo: 'trabajo' }, { fuente: 'whatsapp', llegaron: 0, archivados: 0, mundo: '' }],
        tareas: { nuevas: [], avanzadas: [], cerradas: [] }, borradores: [], mundos: ['trabajo', ''], mundos_cambios: [], sin_ver_en: [''],
    };
    const pasadas = [partes, sinNada, ...m.pasadas];
    return { ...m, total: pasadas.length, con_cambios: 7, por_mundo: { trabajo: 4, personal: 3 }, pasadas };
}

/** Las pasadas de un día como las da `GET /resultados/pulso/pasadas` (vacío: el último, hoy): hoy, las tres de hoy, la de
 *  recién sin ver y las otras dos ya vistas; ayer, la de anoche, vista. Otro día, ninguna. */
export function diaDeMuestra(dia = '', ahora = Date.now()): JsonDelDia {
    const m = pasadasDeMuestra(ahora);
    const hoy = hoyLocal(ahora);
    const dias = [...new Set(m.pasadas.map(p => p.id.slice(0, 10)))].sort().reverse();
    const de = dia || hoy;
    const pasadas = m.pasadas.filter(p => p.id.startsWith(de))
        .map((p, i) => (de === hoy && i === 0 ? p : { ...p, sin_ver_en: [] }));
    return { ok: true, clave: 'pulso', nombre: 'pulso', esquema: 'pulso', dia: de, dias, visto: m.visto, vistos: {}, pasadas };
}

/** Dos noches de un ciclo sin ver, como las da `GET /resultados/ciclo/visto`: la última es una prueba, con una fuente que falló,
 *  hallazgos en dos carpetas y casillas en tres (una con muchas: plegada), y algo de cada mundo; la de antes, solo hallazgos. */
export function cicloDeMuestra(ahora = Date.now()): JsonSinVer & { pasadas: JsonPasada[]; total: number } {
    const hoy = hoyLocal(ahora);
    const d = new Date(`${hoy}T12:00:00`);
    d.setDate(d.getDate() - 1);
    const ayer = hoyLocal(d.getTime());
    const hallazgo = (carpeta: string, id: string, motivo: string, mundo = 'trabajo', archivo = `tareas/${id}.md`) =>
        ({ archivo: `${carpeta}/${archivo}`, id, comprobacion: 1, motivo, mundo });
    const casilla = (carpeta: string, linea: number, texto: string, mundo = 'trabajo') => ({ carpeta, archivo: `${carpeta}/README.md`, linea, texto, mundo });
    const comun = { modo: 'noche', esquema: 'ciclo', decisiones: [], hechos: [], tareas: { nuevas: [], avanzadas: [], cerradas: [] }, borradores: [] };
    const pasadas: JsonPasada[] = [
        {
            ...comun, id: `${hoy}T03:10`, termino: `${hoy}T03:40`, seco: true,
            fuentes: [
                { fuente: 'tareas', llegaron: 1, archivados: 0, error: '', nota: '18.8s', mundo: 'trabajo' },
                { fuente: 'respaldo', llegaron: 0, archivados: 0, error: 'el disco del respaldo no estaba montado', mundo: 'trabajo' },
                { fuente: 'validacion-tareas', llegaron: 16, archivados: 0, error: '', nota: '4 hallazgos, 12 casillas sin tarea, 84 tareas revisadas', mundo: 'trabajo' },
            ],
            validacion_tareas: {
                hallazgos: [
                    hallazgo('proyectos/faro', 'far-0a35', 'no dice `cierra_cuando`'),
                    hallazgo('proyectos/faro', 'far-02c1', 'línea 9: el índice nombra far-02c1, que ya está cerrada', 'trabajo', 'README.md'),
                    hallazgo('proyectos/molino', 'mol-77aa', 'la tiene una persona, y no dice qué le impide a un agente hacerla (impedimento)'),
                    hallazgo('casa/huerto', 'hue-1b2c', 'no dice `sobre`', 'personal'),
                ],
                casillas: [
                    casilla('casa/vivero', 8, 'Regar los almácigos', 'personal'),
                    casilla('proyectos/faro', 21, 'Cambiar la lámpara'),
                    casilla('proyectos/faro', 22, 'Medir la torre'),
                    ...['Pedir el presupuesto', 'Medir el aspa', 'Engrasar el eje', 'Revisar la tolva', 'Contar los sacos', 'Limpiar el canal',
                        'Pintar la puerta', 'Cambiar la correa', 'Barrer la entrada'].map((t, i) => casilla('proyectos/molino', 12 + i, t)),
                ],
            },
            mundos: ['trabajo', 'personal'], mundos_cambios: ['trabajo', 'personal'], sin_ver_en: ['trabajo', 'personal'],
        },
        {
            ...comun, id: `${ayer}T03:10`, termino: `${ayer}T03:38`,
            fuentes: [{ fuente: 'validacion-tareas', llegaron: 1, archivados: 0, error: '', nota: '1 hallazgo, 84 tareas revisadas', mundo: 'trabajo' }],
            validacion_tareas: { hallazgos: [hallazgo('proyectos/faro', 'far-0a35', 'no dice `cierra_cuando`')], casillas: [] },
            mundos: ['trabajo'], mundos_cambios: ['trabajo'], sin_ver_en: ['trabajo'],
        },
    ];
    return {
        ok: true, clave: 'ciclo', nombre: 'ciclo nocturno', esquema: 'ciclo', visto: {}, vistos: {}, total: 2, con_cambios: 2,
        por_mundo: { trabajo: 2, personal: 1 }, ultimas: { '': `${hoy}T03:10`, trabajo: `${hoy}T03:10`, personal: `${hoy}T03:10` }, pasadas,
    };
}
