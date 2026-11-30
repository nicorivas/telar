// El arte vivo: anima los dibujos de letras (componentes/arte.ts) que hay dentro de un elemento, cada uno en su
// `[data-arte]`. Lo usa la ventana de mundos (web/mundos-ventana.ts) y el catálogo (/componentes#mundos).
//
//   const vivo = animar(dialogo);      // al abrir
//   vivo.parar();                      // al cerrar: ni un cuadro más
//
// Es un uso de lo vivo (web/vivo.ts), lo mismo que mueve las animaciones (web/animaciones.ts): el latido de la página (un
// solo requestAnimationFrame para todo, ninguno con la pestaña escondida), solo lo que se ve (IntersectionObserver) y el
// DOM tocado solo cuando cambia el cuadro. Lo propio del arte:
//
// · Cada arte lleva su reloj. Corre al ritmo de siempre y, con el mouse o el foco encima de su caja (`[data-arte-caja]`,
//   o la tarjeta que lo contiene), acelera de a poco hasta su ritmo de hover (y frena igual al salir): sin saltos. Un arte
//   con escena de hover la cambia al entrar.
// · Al entrar el mouse o el foco, su efecto de hover (componentes/arte.ts, `efectoDe`: la ola, si el arte no dice otro)
//   lo cruza una vez, con el reloj de la pared: termina su pasada aunque el mouse salga antes.
// · Con «reducir movimiento» (o `reducido`), el primer cuadro, quieto, sin efecto: ningún requestAnimationFrame.

import { aceleracion, alRegistrar, arte, cuadro, efectoDe, indice, indiceEfecto, type Arte } from '../componentes/arte';
import { pideQuieto, vivo, type Pieza } from './vivo';

export { pideQuieto };

export interface Vivo {
    /** deja de animar y suelta todo lo que escuchaba */
    parar(): void;
    /** si hay un cuadro pedido al navegador ahora (para las pruebas: cerrada la ventana, nunca) */
    corriendo(): boolean;
    /** vuelve a buscar los artes adentro (si se repintó lo de adentro) */
    releer(): void;
    /** cómo va cada uno: su arte, su reloj, su ritmo, si tiene el mouse o el foco encima, si se ve y cuánto lleva su
     *  efecto de hover (-1: ninguno pasando) (para las pruebas) */
    estado(): { arte: string; reloj: number; vel: number; hover: boolean; visible: boolean; efecto: number }[];
}

interface PiezaArte extends Pieza {
    arte: Arte;
    /** los segundos desde que empezó a pasar su efecto de hover, o -1 */
    efecto: number;
    /** lo que tiene escrito (para no tocar el DOM si el cuadro nuevo es igual) */
    dibujado: string;
}

export function animar(raiz: HTMLElement, o: { reducido?: boolean; caja?: string } = {}): Vivo {
    const reducido = o.reducido ?? pideQuieto();
    const pieza = (el: HTMLElement, a: Arte): PiezaArte => {
        const p: PiezaArte = {
            el, arte: a, reloj: 0, vel: 1, hover: false, visible: true, efecto: -1, dibujado: el.textContent ?? '',
            ritmo: () => (p.hover ? aceleracion(p.arte) : 1),
            clave: () => {
                const ef = p.efecto >= 0 ? efectoDe(p.arte) : undefined;
                const paso = ef ? indiceEfecto(ef, p.efecto) : -1;
                return `${p.hover && p.arte.alHover.cuadros ? 'h' : ''}${indice(p.arte, p.reloj, p.hover)}${paso >= 0 ? `~${paso}` : ''}`;
            },
            dibujar: () => {
                const ef = p.efecto >= 0 ? efectoDe(p.arte) : undefined;
                const paso = ef ? indiceEfecto(ef, p.efecto) : -1;
                const texto = cuadro(p.arte, reducido ? 0 : p.reloj, { hover: p.hover && !reducido, efecto: paso >= 0 ? p.efecto : undefined });
                if (texto !== p.dibujado) { p.el.textContent = texto; p.dibujado = texto; }
            },
            paso: dt => {
                if (p.efecto < 0) return;
                p.efecto += dt;
                const ef = efectoDe(p.arte);
                if (!ef || p.efecto >= ef.dura) p.efecto = -1;
            },
            alHover: si => {
                // al entrar, su efecto pasa una vez (desde el principio si estaba pasando)
                if (si && !reducido && efectoDe(p.arte)) p.efecto = 0;
                return !!p.arte.alHover.cuadros || reducido || p.efecto === 0;
            },
        };
        return p;
    };
    return vivo<PiezaArte, ReturnType<Vivo['estado']>[number]>(raiz, {
        reducido,
        caja: o.caja ?? '[data-arte-caja], .mt-tarjeta',
        buscar: () => [...raiz.querySelectorAll<HTMLElement>('[data-arte]')],
        crear: (el, ya) => {
            const a = arte(el.dataset.arte);
            if (!a) return undefined;
            return ya && ya.arte === a ? ya : pieza(el, a);
        },
        describir: p => ({ arte: p.arte.clave, reloj: p.reloj, vel: p.vel, hover: p.hover, visible: p.visible, efecto: p.efecto }),
        // un arte que llega después (los de la raíz, `GET /arte`): se toma al tiro
        alCambiar: alRegistrar,
    });
}
