// Un ensayo de la conversación de un hilo (⌥C, web/conversacion.ts), sin hilos de verdad:
// `window.telar.ensayoConversacion()` en la consola. Cubre la página con la vista de un hilo de juguete, con sus turnos
// (una respuesta como las que escribe un agente para la terminal: un párrafo, un título en negrita con su texto en la
// línea siguiente, una lista numerada de líneas largas, una tabla, una de viñetas; lo que dijo entre herramientas, sus
// pasos, un aviso del arnés y el paso en que va), para mirar y fotografiar cómo se lee (scripts/medir.py, con `--js`).
// Lo que se le escriba no sale de la página: la caja manda por la terminal del hilo, y el hilo no existe. `quitar` lo
// deshace.

import type { Leido } from './conversacion';
import type { Vista } from './vistas-hilo';

/** El hilo de juguete: no existe. */
export const HILO_ENSAYO = '❝ ensayo · conversación';
const CONV = 'cccccccc-1111-2222-3333-444444444444';

const RESPUESTA = [
    'Revisé las dos vistas con la misma respuesta. La diferencia no está en la letra sino en el aire: la terminal deja una '
        + 'línea en blanco entre cada bloque y respeta cada salto, y la conversación los junta.',
    '',
    '**Ver lo construido: sí, se puede**',
    'En «Artifacts» quedan las páginas publicadas, con su enlace. Se abren solas en el navegador y se comentan ahí mismo, '
        + 'sin pasar por la terminal.',
    '',
    '**Lo que falta**',
    '1. Que un salto de línea simple se respete: el agente escribe el título en una línea y el texto en la siguiente, y '
        + 'hoy quedan pegados en un solo párrafo.',
    '2. Un ritmo vertical parejo: el espacio de una línea entre bloques, y un título más cerca de lo que sigue que de lo '
        + 'que viene antes.',
    '3. Que las listas empiecen en la columna del texto y que su segunda línea cuelgue bajo la primera palabra, como en '
        + 'la terminal.',
    '',
    '| Vista | Saltos | Espacio entre bloques | Listas |',
    '|---|---|---|---|',
    '| terminal | se respetan | una línea | en la columna del texto |',
    '| conversación | se juntan | chico y desparejo | fuera del borde |',
    '',
    'Para mañana:',
    '- mirar las capturas en el teléfono, que es donde más se lee esta vista;',
    '- revisar que los comentarios sigan cayendo donde se seleccionó, también sobre un título que ahora va en su línea;',
    '- dejar `docs/arquitectura.md` al día.',
].join('\n');

const TURNOS: Leido['turnos'] = [
    [
        { quien: 'usuario', texto: '¿Por qué cuesta más leer la conversación que la terminal? Compáralas con la misma respuesta.' },
        { quien: 'agente', id: 'e-1', texto: 'Voy a abrir las dos vistas y comparar la misma respuesta.' },
        { quien: 'herramienta', texto: 'Read · web/conversacion.ts' },
        { quien: 'herramienta', texto: 'Bash · npm run -s tipos' },
        { quien: 'usuario', arnes: true, texto: '<task-notification> la tarea de fondo terminó (exit 0)' },
        { quien: 'agente', id: 'e-2', texto: RESPUESTA },
    ],
    [
        { quien: 'usuario', texto: 'Bien. Arréglalo y muéstrame las capturas de antes y después.' },
        { quien: 'agente', id: 'e-3', texto: 'Parto por los saltos de línea, que es lo que más pesa.' },
        { quien: 'herramienta', texto: 'Edit · web/fuente.ts' },
    ],
];

let fetchOriginal: typeof fetch | undefined;
let raiz: HTMLElement | undefined;
let vista: Vista | undefined;

/** Cubre la página con la conversación de juguete (o, con `quitar`, la saca). Dice qué hizo. */
export async function ensayo(como: 'ver' | 'quitar' = 'ver'): Promise<string> {
    vista?.cerrar();
    raiz?.remove();
    raiz = vista = undefined;
    if (como === 'quitar') return 'ensayo quitado';
    if (!fetchOriginal) {
        fetchOriginal = globalThis.fetch.bind(globalThis);
        const original = fetchOriginal;
        globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
            const u = new URL(String(url instanceof Request ? url.url : url), location.href);
            if (u.pathname === '/api/hilos/leer' && u.searchParams.get('hilo') === HILO_ENSAYO)
                return new Response(JSON.stringify({ hilo: HILO_ENSAYO, fuente: 'conversacion', conversacion: CONV, origen: 'mod',
                    total_turnos: TURNOS!.length, recortado: false, turnos: TURNOS }), { status: 200, headers: { 'Content-Type': 'application/json' } });
            return original(url, init);
        }) as typeof fetch;
    }
    const { montar } = await import('./conversacion');
    raiz = document.createElement('div');
    raiz.className = 'ensayo-conversacion';
    raiz.style.cssText = 'position:fixed;inset:0;z-index:900;display:flex;flex-direction:column;background:var(--bg)';
    document.body.appendChild(raiz);
    vista = montar(raiz, { hilo: HILO_ENSAYO, maquina: '' });
    return `ensayo: la conversación de «${HILO_ENSAYO}» cubre la página; lo que se le escriba no sale`;
}
