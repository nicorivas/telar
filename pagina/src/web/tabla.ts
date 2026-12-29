// Lo que hace en la página una tabla que corre de lado (componentes/tabla.ts): se acuerda de dónde quedó cada una, para
// que un repintado no la devuelva al principio; marca la que está corrida (`corrida`: la línea a la derecha del nombre); y
// trae a la vista una celda que quedó tapada por el nombre fijo o fuera del borde. El tablero de proyectos
// (tablero-campo.ts), que también corre de lado, vuelve igual a donde estaba.

export interface Tablas {
    /** después de repintar (o de volver a mostrarlas): cada una donde estaba */
    restaurar(): void;
    /** corre su tabla lo justo para que esta celda se vea entera (elegida con el teclado) */
    aLaVista(celda: HTMLElement): void;
}

export function montar(raiz: HTMLElement): Tablas {
    const lugares = new Map<string, { x: number; y: number }>();
    const marcar = (t: HTMLElement) => t.classList.toggle('corrida', t.scrollLeft > 0);
    raiz.addEventListener('scroll', ev => {
        const t = ev.target;
        // una escondida (en una columna, mientras se ve el detalle) no dice dónde estaba
        if (!(t instanceof HTMLElement) || !t.dataset.tabla || !t.clientWidth) return;
        lugares.set(t.dataset.tabla, { x: t.scrollLeft, y: t.scrollTop });
        marcar(t);
    }, { capture: true, passive: true });
    return {
        restaurar() {
            for (const t of raiz.querySelectorAll<HTMLElement>('.tabla[data-tabla], .tablero-marco[data-tabla]')) {
                const l = lugares.get(t.dataset.tabla ?? '');
                if (!l || !t.clientWidth) continue;
                t.scrollLeft = l.x; t.scrollTop = l.y;
                marcar(t);
            }
        },
        aLaVista(celda) {
            const t = celda.closest<HTMLElement>('.tabla');
            const nombre = celda.closest('.item, .proy')?.querySelector(':scope > :is(.item-texto, .tabla-nombre)');
            if (!t || !nombre || nombre.contains(celda)) return;
            const c = celda.getBoundingClientRect(), desde = nombre.getBoundingClientRect().right;
            const hasta = t.getBoundingClientRect().left + t.clientWidth;
            if (c.left < desde) t.scrollLeft -= desde - c.left;
            else if (c.right > hasta) t.scrollLeft += Math.min(c.right - hasta, c.left - desde);
        },
    };
}
