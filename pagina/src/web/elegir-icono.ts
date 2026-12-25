// Elegir un ícono en una ventana (componentes/iconos-grilla.ts): se escribe y la grilla se filtra, un clic elige, ⏎ en el
// buscador elige el primero, y las flechas se mueven entre las celdas (la misma cuenta que las demás ventanas de elegir:
// web/eleccion.ts, `vecina`).

import { grillaIconos, propsVentanaIconos } from '../componentes/iconos-grilla';
import { vecina } from './eleccion';
import { abrirVentana } from './ventana';

/** Abre la ventana y devuelve la clave del elegido (web/iconos.ts), o undefined si se cerró sin elegir. `elegido`, el de
 *  ahora. */
export function elegirIcono(o: { titulo: string; elegido?: string }): Promise<string | undefined> {
    return abrirVentana<string>(propsVentanaIconos(o), {
        foco: '.iconos-buscar',
        montar: (d, cerrar) => {
            const campo = d.querySelector<HTMLInputElement>('.iconos-buscar');
            const cuerpo = d.querySelector<HTMLElement>('.ventana-cuerpo');
            const celdas = () => [...d.querySelectorAll<HTMLElement>('.iconos-celda')];
            if (!campo || !cuerpo) return;
            campo.addEventListener('input', () => { cuerpo.innerHTML = grillaIconos({ ...o, texto: campo.value }); cuerpo.scrollTop = 0; });
            d.addEventListener('click', e => {
                const c = (e.target as HTMLElement).closest<HTMLElement>('[data-icono]');
                if (c) { e.preventDefault(); cerrar(c.dataset.icono); }
            });
            d.addEventListener('keydown', e => {
                const cs = celdas();
                if (!cs.length || e.isComposing) return;
                const i = cs.indexOf(document.activeElement as HTMLElement);
                if (i < 0) {
                    if (document.activeElement !== campo) return;
                    if (e.key === 'Enter' && !e.repeat) { e.preventDefault(); cerrar(cs[0].dataset.icono); }
                    if (e.key === 'ArrowDown') { e.preventDefault(); cs[0].focus(); }
                    return;
                }
                if (!/^Arrow(Left|Right|Up|Down)$/.test(e.key)) return;
                e.preventDefault();
                const cols = Math.max(1, cs.filter(c => c.offsetTop === cs[0].offsetTop).length);
                // arriba de la primera fila está el buscador
                if (e.key === 'ArrowUp' && i < cols) campo.focus(); else cs[vecina(i, e.key, cs.length, cols)].focus();
            });
        },
    });
}
