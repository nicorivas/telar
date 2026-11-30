// Las piezas de una fila que no caben a lo ancho, a su «⋯» (web/juntar.ts pone el «⋯» y su menú): empezando por la
// última, se esconden (`.fuera`, que su CSS pone en `display: none`) hasta que nada pase del borde de adentro de la fila
// (sin su relleno), y el «⋯» se ve. Un corte que queda al final, sin nada después, también se va. Sin la página: lo
// prueba pruebas/juntar.mjs en un DOM, con las medidas de mentira.

/** Las piezas que no caben, al «⋯»: empezando por la última, hasta que la fila no desborde. */
export function desbordar(fila: HTMLElement, piezas: HTMLElement[], mas: HTMLElement): void {
    for (const p of piezas) p.classList.remove('fuera');
    mas.hidden = true;
    // desborda si algo de la fila pasa de su borde de adentro (sin su relleno): scrollWidth no cuenta el relleno del final
    const cs = getComputedStyle(fila);
    const desborda = (): boolean => {
        const r = fila.getBoundingClientRect();
        const fin = r.right - parseFloat(cs.paddingRight || '0') - parseFloat(cs.borderRightWidth || '0');
        return [...piezas, mas].some(p => !p.hidden && !p.classList.contains('fuera') && p.getBoundingClientRect().right > fin + 0.5);
    };
    if (!piezas.length || !desborda()) return;
    mas.hidden = false;
    for (let i = piezas.length - 1; i >= 0 && desborda(); i--) piezas[i].classList.add('fuera');
    // un corte que quedó al final, sin nada después, sobra
    for (let i = piezas.length - 1; i >= 0; i--) {
        if (piezas[i].classList.contains('fuera')) continue;
        if (!piezas[i].classList.contains('corte')) break;
        piezas[i].classList.add('fuera');
    }
}

