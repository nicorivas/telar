// El editor de un campo que se elige en un menú (una lista, una persona o una fecha; web/campos.ts): el menú de la casa
// junto al valor, con su filtro y sus teclas, la de ahora con ✓ y el menú abierto en ella; en una persona, lo escrito
// que no es ninguna se ofrece escrito a mano («otra persona»), y en una lista abierta (el área), como un valor nuevo; en una fecha, lo escrito se lee como fecha.
// La prioridad (componentes/prioridad.ts) va sin filtro: son cuatro. Es también el menú de la de un hilo (web/ordenes.ts). Aparte de
// web/campos.ts para que el lienzo de un módulo no lo cargue: allá se lo pide a la página (`editar`,
// vistas/dashboard/pedidos-locales.ts), que lo abre con esto.

import { barraBuscar } from '../componentes/buscador';
import * as CE from '../componentes/campo-editable';

/** El menú de un editor (lista, persona o fecha): el de la casa (sus clases, su filtro, sus teclas), con lo escrito
 *  leído como fecha en una fecha y como otra persona en una persona. Lo elegido, o undefined. */
export async function elegirValor(c: CE.Campo, valor: string, junto: Element | { x: number; y: number }, titulo: string, yo: string): Promise<string | undefined> {
    const { abrirVentana } = await import('./ventana');
    const fecha = c.tipo === 'fecha', persona = c.tipo === 'persona';
    const ayuda = fecha ? '3 dic, 3/12, vie, +2d, +1s o 2026-12-03 · ⏎ esa · ⎋ cerrar'
        : persona ? 'busca, o escribe otra · ⏎ esa · ⎋ cerrar' : c.abierta ? 'busca, o escribe un valor nuevo · ⏎ ese · ⎋ cerrar' : '↑ ↓ elegir · ⏎ esa · ⎋ cerrar';
    const norm = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const opciones = (q: string): { opciones: CE.OpcionEditor[]; problema?: string } => {
        if (fecha) return CE.opcionesFecha(c, valor, q);
        if (persona) return { opciones: CE.opcionesPersona(c, valor, q, { yo }) };
        if (c.abierta) return CE.opcionesAbierta(c, valor, q);
        const todas = CE.opcionesEditor(c, valor);
        return { opciones: q ? todas.filter(x => !x.separador && norm(`${x.label} ${x.description ?? ''}`).includes(norm(q))) : todas };
    };
    const corta = !!c.sinValor || !!c.corta;
    return abrirVentana<string>({ lugar: 'junto', titulo, clase: 'ventana-menu',
        // una lista corta (la prioridad) va sin filtro: se ven todas, y en el teléfono no sale el teclado; las teclas, en ella
        ...(corta ? {} : { campo: barraBuscar({ placeholder: fecha ? 'para cuándo' : c.plural ?? c.nombre, ayuda }) }),
        cuerpo: '<div class="ventana-lista m-lista"></div>' }, {
        junto, foco: corta ? '.m-lista' : 'input.buscar', clase: `ventana-menu${corta ? ' corta' : ''}`,
        montar: (d, responder) => {
            const filtro = d.querySelector<HTMLInputElement>('input.buscar');
            const lista = d.querySelector<HTMLElement>('.m-lista')!;
            let vis: CE.OpcionEditor[] = [], k = 0;
            const pintar = (inicio = false) => {
                const o = opciones(filtro?.value ?? '');
                vis = o.opciones.filter(x => !x.separador);
                if (inicio) k = Math.max(0, vis.findIndex(x => x.marcada));
                k = Math.min(k, Math.max(0, vis.length - 1));
                lista.innerHTML = CE.filasMenu(o.opciones, k, o.problema);
                lista.querySelector('.activa')?.scrollIntoView({ block: 'nearest' });
            };
            const elegir = (i: number) => { const op = vis[i]; if (op && !op.apagada) responder(op.valor); };
            filtro?.addEventListener('input', () => { k = 0; pintar(); });
            // las teclas no siguen a la página (el dashboard tiene atajos de una letra)
            (filtro ?? lista).addEventListener('keydown', e => {
                if (e.key === 'ArrowDown') { e.preventDefault(); k = Math.min(k + 1, vis.length - 1); pintar(); }
                if (e.key === 'ArrowUp') { e.preventDefault(); k = Math.max(k - 1, 0); pintar(); }
                if (e.key === 'Enter') { e.preventDefault(); elegir(k); }
                if (e.key === 'Escape') { e.preventDefault(); responder(undefined); }
                e.stopPropagation();
            });
            const filaDe = (e: Event) => (e.target as HTMLElement).closest<HTMLElement>('.item[data-k]');
            lista.addEventListener('click', e => { const f = filaDe(e); if (f) elegir(Number(f.dataset.k)); });
            lista.addEventListener('mousemove', e => {
                const f = filaDe(e);
                if (f && Number(f.dataset.k) !== k) { k = Number(f.dataset.k); for (const x of lista.querySelectorAll('.item')) x.classList.toggle('activa', x === f); }
            });
            const alPerderElFoco = () => responder(undefined);
            window.addEventListener('blur', alPerderElFoco);
            pintar(true);
            return () => window.removeEventListener('blur', alPerderElFoco);
        },
    });
}

