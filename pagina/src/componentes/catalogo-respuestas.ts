// La hoja «comentarios» de la barra de un hilo en el catálogo (/componentes#comentarios-respuestas): los comentarios de la
// persona sobre las respuestas de su agente (web/respuestas.ts, con la capa de web/comentarios.ts) en cada estado y tema,
// y la respuesta con sus marcas, como en la lectura. Con una conversación inventada: nada se pide ni se guarda.

import { esc } from '../estilo';
import { muestra, type DatosRespuestas, type HiloRespuesta } from '../web/respuestas';

/** una muestra del catálogo, con el tema y la densidad de su columna (catalogo.ts, `celda`) */
type Celda<C> = (c: C, html: string, clase?: string) => string;

const CONV = 'aaaaaaaa-1111-2222-3333-444444444444';
/** la respuesta 2 de la conversación inventada: una lista de tres caminos */
const LISTA = 'Te propongo tres caminos:\n\n1. Guardarlo en una base.\n2. Un archivo por hilo.\n3. Dejarlo en el navegador.\n\n'
    + 'El segundo es el más simple de mantener; el tercero se pierde si cambias de equipo.';
const tramo = (t: string) => { const i = LISTA.indexOf(t); return { inicio: i, fin: i + t.length, cita: t, antes: LISTA.slice(Math.max(0, i - 48), i), despues: LISTA.slice(i + t.length, i + t.length + 48) }; };

const resp = (numero: number, o: Partial<HiloRespuesta['respuesta']> = {}): HiloRespuesta['respuesta'] => ({
    id: `m-${numero}`, inicio: numero === 2 ? 'Te propongo tres caminos: 1. Guardarlo en una base.…' : 'Listo: quedó el borrador en docs/plan.md…',
    pregunta: numero === 2 ? '¿dónde guardo esto?' : 'arma el borrador', hora: '2026-12-01T10:0' + numero + ':00Z', numero, total: 3, hallada: true, actual: true, ...o });

function hilo(id: string, t: string, cuerpo: string, o: Partial<HiloRespuesta> = {}): HiloRespuesta {
    const x = tramo(t);
    return { id, estado: o.entregado ? 'resuelto' : 'abierto', creado: '2026-12-01T10:05:00Z', anclado: true, metodo: 'exacto', confianza: 1,
        linea: null, linea_fin: null, actual: null, ...x,
        comentarios: [{ id: 'c1', autor: 'tú', cuerpo, fecha: '2026-12-01T10:05:00Z' }],
        conversacion: CONV, respuesta: resp(2), entregado: '', en_camino: false, ...o } as HiloRespuesta;
}

const UNO = hilo(`${CONV}:h1`, 'Un archivo por hilo.', 'esto no, prefiero lo otro');
const ENTREGADO = hilo(`${CONV}:h2`, 'el tercero se pierde si cambias de equipo', '¿y si lo sincronizo?',
    { entregado: '2026-12-01T10:12:00Z' });
const SIN_ANCLA = hilo('bbbbbbbb-1111-2222-3333-444444444444:h1', 'quedó el borrador', 'el borrador va en la carpeta del proyecto, no en docs/',
    { anclado: false, inicio: null, fin: null, metodo: '', confianza: 0, conversacion: 'bbbbbbbb-1111-2222-3333-444444444444',
        respuesta: resp(1, { hallada: false, actual: false, numero: 0, total: 0 }) } as Partial<HiloRespuesta>);
const EN_CAMINO = { ...UNO, en_camino: true };

const datos = (hilos: HiloRespuesta[], gancho = true): DatosRespuestas =>
    ({ hilo: 'Faro', maquina: '', conversacion: CONV, autor: 'tú', gancho, hilos, hecho: '' });

/** Las escenas: [nombre, nota, datos, abierto, con el texto]. */
function escenas(): [string, string, DatosRespuestas, string, boolean][] {
    return [
        ['la hoja', 'uno sin entregar («va con tu próximo mensaje», en la tinta), uno entregado (tenue, con cuándo) y uno sin ancla (de una '
            + 'conversación anterior del hilo: queda su cita); cada uno con su número, de qué respuesta es y la cita',
            datos([UNO, ENTREGADO, SIN_ANCLA]), '', true],
        ['abierto', 'uno sin entregar, abierto: se edita o se borra; no se responde ni se resuelve (el agente contesta en la conversación)',
            datos([UNO, ENTREGADO]), UNO.id, true],
        ['entregado, abierto', 'ya le llegó al agente: solo se borra de la lista', datos([UNO, ENTREGADO]), ENTREGADO.id, true],
        ['en camino', 'salió con un mensaje y la conversación todavía no lo muestra: ya no se edita', datos([EN_CAMINO]), '', false],
        ['sin gancho', 'su agente no tiene el gancho de telar: no le llegan solos, y la hoja dice cómo los lee', datos([UNO], false), '', false],
        ['vacía', 'ninguno todavía: cómo se comenta', datos([]), '', false],
    ];
}

export function seccionEstados<C>(columnas: C[], celda: Celda<C>, titulos: string, grilla: string): string {
    const h = ['<section>',
        '<p class="dim">Arriba la hoja; debajo, la respuesta comentada: lo que espera con su fondo tenue y su número, lo entregado solo con el número. Todo inventado; nada se pide.</p>',
        `<div class="cat-grilla" style="${grilla}">${titulos}`];
    for (const [nombre, nota, d, abierto, conTexto] of escenas()) {
        const m = muestra(d, { abierto, texto: conTexto ? { fuente: LISTA, respuesta: 'm-2' } : undefined });
        const html = `<div class="cat-comentarios"><div class="cat-com-hoja lado-comentarios">${m.hoja}</div>`
            + (conTexto ? `<div class="cat-com-texto v-lectura-muestra prosa">${m.texto}</div>` : '') + '</div>';
        h.push(`<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`);
        for (const c of columnas) h.push(celda(c, html));
    }
    h.push('</div></section>');
    return h.join('');
}
