// El modo lectura de un hilo: la respuesta del agente, para leerla con calma (letra con serifa, el markdown
// bien dibujado, un ancho de lectura: la prosa, media/css/prosa.css, la misma del visor de documentos en modo lectura).
// Una de las vistas de un hilo (web/vistas-hilo.ts): se dibuja en un elemento de la página; sus estilos, en
// media/css/lectura.css (con @scope, en `.v-lectura`).
//
// Lee la conversación de `/api/hilos/leer` (la misma de la vista conversación) y la dibuja con el renderizador
// de su fuente: cada asistente entrega su conversación a su manera, y cada forma tiene el suyo
// (RENDERIZADORES). Hoy: «conversacion» (turnos con lo que dijo cada uno, como la de Claude Code) y «panel»
// (solo el texto de su pantalla). Un asistente nuevo es un renderizador más.
//
// ← → recorren las respuestas; mientras se mira la última, lo que el agente va escribiendo aparece solo. ⎋ vuelve
// a la terminal.
//
// La respuesta se comenta como un .md en el visor (web/comentarios.ts, con el origen de web/respuestas.ts): se selecciona
// un tramo, «comentar» junto a la selección o la tecla c, y la caja aparece en la hoja «comentarios» de la barra del hilo
// (#lado); ⌘⏎ lo guarda y le llega al agente con el próximo mensaje de la persona. En el texto, lo comentado lleva su fondo
// tenue y su número. Para eso la respuesta se dibuja con web/fuente.ts (el markdown con las líneas de su fuente, que es
// donde se ancla lo seleccionado): su texto es el de sus mensajes finales unidos por una línea en blanco, el mismo contra
// el que ancla telar.respuestas, entera (se pide con `enteras`: sin el corte de cada mensaje, para comentarla hasta el
// final). ⎋ cierra primero lo abierto en la barra. Arriba, lo que preguntó la persona; un aviso del arnés que entró como
// mensaje suyo (`arnes`: el fin de una tarea de fondo) no se muestra.
import MarkdownIt from 'markdown-it';

import * as fuente from './fuente';
import { abreAlEscribir } from './dormidos';
import { canal } from './escribirle';
import { modelo } from '../modelo';
import { I } from './iconos';
import * as respuestas from './respuestas';
import { atenderClics, enlazar } from './rutas-agente';
import { type Vista, maquinaDeLectura, teclaParaLaVista } from './vistas-hilo';

interface Mensaje { quien: string; id?: string; texto?: string; arnes?: boolean; pregunta?: { estado?: string } }
interface Lectura { fuente?: string; conversacion?: string; turnos?: Mensaje[][]; texto?: string; total_turnos?: number; recortado?: boolean; error?: string }

/** Una respuesta que se comenta: su id (el de su primer mensaje final) y su texto (la fuente de lo dibujado). */
interface Comentable { id: string; texto: string }

/** Cómo se dibuja la conversación de una fuente: cuántas respuestas hay, el HTML de la `i`-ésima y, si se comenta, cuál
 *  es y su texto. */
interface Renderizador {
    cuantas(d: Lectura): number;
    dibujar(d: Lectura, i: number): string;
    comentable?(d: Lectura, i: number): Comentable | null;
    /** el índice de la respuesta de ese id; -1 si no está */
    indiceDe?(d: Lectura, id: string): number;
}

const md = new MarkdownIt({ html: false, linkify: true, typographer: true, breaks: true });
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Los turnos que traen una respuesta del agente (los de solo herramientas no se leen). */
const conRespuesta = (d: Lectura) => (d.turnos ?? []).filter(t => t.some(m => m.quien === 'agente' && m.texto));

const { finales, textoDeFinales: textoDe } = respuestas;

const RENDERIZADORES: Record<string, Renderizador> = {
    // turnos: lo que preguntó la persona, y la respuesta final del agente: lo que escribió después de su último
    // llamado a una herramienta. El proceso de antes (lo que fue diciendo entre herramientas, los diffs, los
    // llamados) no se lee aquí: para eso está la terminal
    conversacion: {
        cuantas: d => conRespuesta(d).length,
        dibujar(d, i) {
            const turno = conRespuesta(d)[i];
            const pregunta = turno.filter(m => m.quien === 'usuario' && !m.arnes).map(m => m.texto ?? '').join('\n\n').trim();
            const final = finales(turno);
            // con sus ids (lo que se comenta), con las líneas de su fuente (web/fuente.ts); sin ids (un telar de antes), como siempre
            const respuesta = final[0]?.id ? fuente.dibujar(textoDe(final), { saltos: true })
                : final.map(m => md.render(m.texto ?? '')).join('\n');
            return (pregunta ? `<div class="pregunta">${esc(pregunta)}</div>` : '') + `<div class="respuesta prosa-md">${respuesta}</div>`;
        },
        comentable(d, i) {
            const final = finales(conRespuesta(d)[i] ?? []);
            return final[0]?.id && d.conversacion ? { id: final[0].id, texto: textoDe(final) } : null;
        },
        indiceDe: (d, id) => conRespuesta(d).findIndex(t => finales(t)[0]?.id === id),
    },
    // solo la pantalla del agente (uno que no deja su conversación): el texto tal cual, en una sola «respuesta»
    panel: {
        cuantas: d => (d.texto ? 1 : 0),
        dibujar: d => `<div class="respuesta prosa-md"><pre class="panel">${esc(d.texto ?? '')}</pre></div>`,
    },
};

/** `raiz`: el elemento de la vista (el que se desplaza). `volver`: ⎋, a la terminal. */
export function montar(raiz: HTMLElement, rutas: { hilo: string; maquina?: string }, volver: () => void): Vista {
    raiz.classList.add('v-lectura');
    raiz.innerHTML = '<main class="lectura prosa"><p class="nada">leyendo…</p></main>';
    const caja = raiz.querySelector<HTMLElement>('.lectura')!;
    let datos: Lectura = {};
    let indice = -1;          // la respuesta que se mira; -1: la última
    let firma = '';
    // con la máquina, en cuanto se sabe (de uno de allá montado antes de llegar la lista: al llegar, `alCambiar`)
    let leidaDe = '';
    const url = () => { const m = leidaDe = maquinaDeLectura(rutas); return `/api/hilos/leer?hilo=${encodeURIComponent(rutas.hilo)}&ultimos=20&enteras=true${m ? `&maquina=${encodeURIComponent(m)}` : ''}`; };
    // la supo tarde (llegó la lista de hilos): se relee al tiro, de la buena
    const alCambiar = modelo.cambio.event(() => { if (maquinaDeLectura(rutas) !== leidaDe) void leer(); });

    const tePregunta = () => !!(datos.turnos ?? []).at(-1)?.some(m => m.pregunta?.estado === 'pendiente');
    function pintar(): void {
        if (datos.error) { caja.innerHTML = `<p class="nada">${esc(datos.error)}</p>`; return; }
        const r = RENDERIZADORES[datos.fuente ?? 'conversacion'] ?? RENDERIZADORES.conversacion;
        const n = r.cuantas(datos);
        if (!n) { caja.innerHTML = '<p class="nada">todavía no hay una respuesta que leer</p>'; return; }
        const i = indice < 0 || indice >= n ? n - 1 : indice;
        const antes = datos.recortado || (datos.total_turnos ?? 0) > (datos.turnos ?? []).length ? 'hay respuestas anteriores que no se leen aquí · ' : '';
        // lo que el agente pregunta con opciones y espera respuesta: aquí no se contesta, solo se dice (con el ícono de
        // la vista conversación, donde sí)
        const pregunta = tePregunta() && i === n - 1
            ? `<p class="te-pregunta"><span class="i">${I.conversacion}</span> te pregunta algo: contéstalo en la conversación (⌥C)</p>` : '';
        comentable = r.comentable?.(datos, i) ?? null;
        const comentar = comentable && !document.body.classList.contains('angosto') ? ' · selecciona y c: comentar' : '';
        caja.innerHTML = `<div class="pie-lectura"><span>${esc(rutas.hilo)} · respuesta ${i + 1} de ${n}${indice < 0 ? ' (la última)' : ''}</span>`
            + `<span>${antes}← → recorrer${comentar} · ⎋ terminal</span></div>` + r.dibujar(datos, i) + pregunta;
        // las rutas que escribió el agente, como enlaces al visor
        enlazar(caja, true, rutas.hilo);
        respuestas.avisar(rutas.hilo, maquina);
    }
    atenderClics(caja, { hilo: rutas.hilo, maquina: rutas.maquina ?? '' });

    // la capa de los comentarios (web/respuestas.ts) toma de aquí lo que se comenta: el texto que se ve, cuál es, si se ve
    let comentable: Comentable | null = null;
    const maquina = rutas.maquina ?? '';
    const renderizador = () => RENDERIZADORES[datos.fuente ?? 'conversacion'] ?? RENDERIZADORES.conversacion;
    // en el teléfono no se comenta (no está la barra): se ven las marcas, sin selección ni caja
    const visible = () => !raiz.hidden && raiz.isConnected && !document.body.classList.contains('angosto');
    raiz.tabIndex = -1;
    respuestas.registrar(rutas.hilo, maquina, {
        vista: 'lectura',
        texto: () => {
            const cont = caja.querySelector<HTMLElement>('.respuesta');
            return comentable && cont ? { visor: raiz, cuerpo: raiz, contenido: cont, fuente: comentable.texto, md: true,
                trozos: [{ clave: comentable.id, contenido: cont, fuente: comentable.texto }] } : null;
        },
        conversacion: () => datos.conversacion ?? '',
        visible: () => !raiz.hidden && raiz.isConnected,
        comenta: () => visible() && !!comentable && !!datos.conversacion,
        ir: id => {
            const j = renderizador().indiceDe?.(datos, id) ?? -1;
            if (j < 0) return false;
            const n = renderizador().cuantas(datos);
            indice = j === n - 1 ? -1 : j;
            pintar();
            raiz.scrollTop = 0;
            return true;
        },
    });

    async function leer(): Promise<void> {
        try {
            const r = await fetch(url(), { cache: 'no-store' });
            const d = await r.json() as Lectura & { detail?: string };
            const nuevo: Lectura = r.ok ? d : { error: typeof d.detail === 'string' ? d.detail : `la API respondió ${r.status}` };
            const f = JSON.stringify(nuevo);
            if (f === firma) return;
            firma = f; datos = nuevo;
            // solo se redibuja si se mira la última (lo que va escribiendo el agente); si no, se lee tranquilo
            if (indice < 0 || !caja.dataset.leida) {
                const alFinal = raiz.scrollHeight - raiz.scrollTop - raiz.clientHeight < 40;
                pintar();
                if (alFinal && indice < 0 && caja.dataset.leida) raiz.scrollTop = raiz.scrollHeight;
                caja.dataset.leida = '1';
            }
        } catch { /* sin conexión: se reintenta en la vuelta */ }
    }

    const tecla = (e: KeyboardEvent) => {
        if (!teclaParaLaVista(e, raiz)) return;
        if (e.key === 'Escape') { e.preventDefault(); if (!respuestas.cerrarTarjeta()) volver(); return; }
        if (e.key === 'c' && !e.shiftKey && respuestas.comentarSeleccion()) { e.preventDefault(); e.stopPropagation(); return; }
        const r = RENDERIZADORES[datos.fuente ?? 'conversacion'] ?? RENDERIZADORES.conversacion;
        const n = r.cuantas(datos);
        if (!n) return;
        const actual = indice < 0 ? n - 1 : indice;
        if (e.key === 'ArrowLeft' && actual > 0) { indice = actual - 1; pintar(); raiz.scrollTop = 0; }
        else if (e.key === 'ArrowRight' && actual < n - 1) { indice = actual + 1 === n - 1 ? -1 : actual + 1; pintar(); raiz.scrollTop = 0; }
    };
    window.addEventListener('keydown', tecla);

    // se relee cada 3 s mientras se mira; escondida (otra vista, otra pestaña), cada 20
    let espera = 0;
    const vuelta = () => { void leer(); espera = window.setTimeout(vuelta, document.hidden || raiz.hidden ? 20000 : 3000); };
    vuelta();
    // cerrado o archivado (salvo el de un agente residente, que se abre al escribirle), no hay a quién escribirle: se retoma
    const h = maquina ? undefined : modelo.porNombre(rutas.hilo);
    const suCanal = h && (!h.vivo || h.archivado) && !abreAlEscribir(h, modelo.secciones, modelo.hayBus) ? undefined : canal({ hilo: rutas.hilo, maquina });
    return {
        ...suCanal ? { escribir: async (texto: string) => {
            // con el diálogo de una pregunta abierto, lo que se teclee en su terminal iría a él, no al agente
            await leer();
            if (tePregunta() && !suCanal.porMensaje) return 'te está preguntando algo: contéstalo en la conversación (⌥C)';
            const x = await suCanal.enviar(texto);
            if ('error' in x) return x.error;
            setTimeout(() => void leer(), 3000);
            return { dicho: x.dicho || 'escrito en su terminal' };
        } } : {},
        mostrada: () => { respuestas.avisar(rutas.hilo, maquina); void leer(); },
        cerrar: () => {
            clearTimeout(espera); alCambiar.dispose(); suCanal?.cerrar(); window.removeEventListener('keydown', tecla);
            respuestas.registrar(rutas.hilo, maquina, null, 'lectura');
        },
    };
}
