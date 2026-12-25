// La decisión en el catálogo (/componentes#decision): el componente (componentes/decision.ts) con una decisión de cada
// fuente (componentes/muestras-decision.ts), en cada tema; y dónde se usa. Un clic contesta de mentira por el camino de la
// página (web/contestar.ts, `hacerDeEnsayo`): pregunta lo que pregunta, abre «Contestar» si hace falta y dice qué haría.
// Nada sale.

import { esc } from '../estilo';
import * as campoTarjeta from '../web/tarjeta-campo';
import { contestable } from './contestar';
import { ACCIONES_DECISION, decision, queda } from './decision';
import { AHORA_DECISION, DECISIONES, NOTAS_DECISION } from './muestras-decision';

/** una muestra del catálogo, con el tema y la densidad de su columna (catalogo.ts, `celda`) */
type Celda<C> = (c: C, html: string, clase?: string) => string;

const opciones = { ahora: AHORA_DECISION, acciones: ACCIONES_DECISION, escrito: (d: string) => campoTarjeta.escrito(d) };

export function seccionEstados<C>(columnas: C[], celda: Celda<C>, titulos: string, grilla: string): string {
    const h = ['<section>',
        '<p class="dim">Con las acciones de fábrica, de mentira: un clic dice qué haría. El contrato, «telar esperas --json», en <code>docs/contratos.md</code>.</p>'
        + '',
        `<div class="cat-grilla" style="${grilla}">${titulos}`];
    for (const [clave, e] of Object.entries(DECISIONES)) {
        const [nombre, nota] = NOTAS_DECISION[clave] ?? [clave, ''];
        h.push(`<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`);
        for (const c of columnas) h.push(celda(c, decision(e, opciones)));
    }
    h.push('</div></section>');
    return h.join('');
}

/** Cuánto le queda, de su `vence`, contra el momento de las muestras. */
export function seccionQueda(): string {
    const casos: [string, string][] = [
        ['2026-11-25', 'una fecha lejos: los días'], ['2026-12-20', 'más de dos semanas: las semanas'], ['2026-11-18', 'mañana'],
        ['2026-11-17', 'hoy (una fecha: hasta el fin del día)'], ['2026-11-17T18:00:00', 'hoy, con su hora'],
        ['2026-11-17T12:10:00', 'menos de una hora: los minutos, en el de peligro'], ['2026-11-15', 'ya venció'], ['', 'sin vence: nada'],
    ];
    const filas = casos.map(([v, nota]) => {
        const p = queda(v, AHORA_DECISION);
        return `<tr><td><code>${esc(v || '—')}</code></td><td>${p ? esc(p.texto ?? '') : '<span class="dim">(nada)</span>'}</td>`
            + `<td class="dim">${esc(p?.tono ?? '')}</td><td class="dim">${esc(nota)}</td></tr>`;
    }).join('');
    return '<section><p class="dim">Lo que dice <code>queda</code> (<code>componentes/decision.ts</code>) del <code>vence</code> de una decisión, '
        + 'a las 11:45 del 17-nov. Una fecha sin hora vale hasta el fin de ese día.</p>'
        + `<table class="cat-tabla"><tr><th>vence</th><th>dice</th><th>tono</th><th></th></tr>${filas}</table></section>`;
}

export function seccionDonde(): string {
    return '<section><p class="dim"><b>Dónde está.</b> Hoy, en <b>Táctica</b>: cada hilo detenido en su turno es una de estas '
        + '(<code>componentes/tactica.ts</code>, <code>tarjetaDecision</code>, sobre <code>tarjetaDeDecision</code>), con las acciones de '
        + 'Táctica (<code>tactica-…</code>); lo demás por decidir va en una línea y se contesta en «Contestar». Cada vista decide dónde muestra las suyas (<code>docs/propuestas/primitivas-revision.md</code>, '
        + 'decisión 2): la de una tarea en su ficha, la de un proyecto en el proyecto. Ponerla en otra vista es <code>decision(espera, '
        + '{ acciones })</code> con las acciones que esa vista atiende; <code>sobre</code> dice de qué objeto es, para que su vista la '
        + 'encuentre.</p></section>';
}

/** Un clic en una decisión de muestra: contesta de mentira por el camino de la página, o dice qué haría. true si era suyo. */
export function atender(t: HTMLElement, avisar: (texto: string) => void): boolean {
    const el = t.closest<HTMLElement>('[data-accion^="decision-"]');
    if (!el?.closest('.muestra')) return false;
    const accion = el.dataset.accion ?? '', valor = el.dataset.valor ?? el.dataset.id ?? '';
    const [dir, opcion] = valor.startsWith('[') ? JSON.parse(valor) as string[] : [valor, ''];
    const e = Object.values(DECISIONES).find(x => x.direccion === dir);
    if (accion === 'decision-ver') { avisar(`abriría ${valor} donde vive`); return true; }
    if (!e) { avisar(`haría «${accion}» con ${valor}`); return true; }
    void import('../web/contestar').then(async m => {
        const hacer = m.hacerDeEnsayo({ decir: avisar, pausa: .3 });
        let r: { ok: boolean; dice?: string; error?: string } | undefined;
        if (accion === 'decision-conversar') { hacer.conversar(e, contestable(e, AHORA_DECISION)); return; }
        if (accion === 'decision-responder') r = await m.contestarDeUnClic(e, opcion, hacer, AHORA_DECISION);
        else if (accion === 'decision-escrito') {
            const texto = campoTarjeta.escrito(dir)?.trim();
            if (!texto) { avisar('escribe la respuesta en su campo (⏎ la manda)'); return; }
            r = await m.contestarConTexto(e, texto, hacer, AHORA_DECISION);
        } else {
            const inicial = accion === 'decision-opcion' ? { opcion } : accion === 'decision-otra' ? { otra: true, texto: campoTarjeta.escrito(dir) } : {};
            const dice = await m.abrirContestar(e, hacer, AHORA_DECISION, inicial);
            if (dice) avisar(dice);
            return;
        }
        if (r) avisar(r.ok ? r.dice ?? '' : r.error ?? '');
    });
    return true;
}
