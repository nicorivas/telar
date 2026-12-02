// Los atajos de teclado de las pestañas del dashboard: `atajo = "⌥W"` en la tabla de la pestaña (un bloque, una vista,
// un proveedor, el [modulos.x] de un módulo; docs/configuracion.md, «Atajos de las pestañas»). Abren su pestaña desde
// cualquier lugar de la página: con el foco en la terminal, en un campo de texto o en nada. Van siempre con
// modificador (una tecla sola cambiaba de pantalla sin querer, y las pestañas perdieron su letra por eso), y el núcleo
// solo manda los que valen (telar.atajos_pestana: ni los que el navegador se guarda, como ⌘W, ni los de telar).
//
// Se escucha en la fase de captura, antes que la terminal y los campos, y se come la tecla: en macOS ⌥W escribe «∑», y
// ni la terminal ni el campo deben recibirlo. La letra se mira por `code` (KeyW), que ⌥ no cambia; `key` sí.
import type * as cli from '../cli';

/** La pestaña (su clave en el dashboard: `bloque:whatsapp`, `pestana:leer`) → su atajo, de la configuración. */
export function atajosDe(cfg: cli.JsonConfig | undefined): Map<string, string> {
    const m = new Map<string, string>();
    for (const b of cfg?.bloques ?? []) if (b.atajo && !b.dentro) m.set(`bloque:${b.clave}`, b.atajo);
    for (const p of cfg?.pestanas ?? []) if (p.atajo) m.set(`pestana:${p.nombre}`, p.atajo);
    return m;
}

/** Si la tecla apretada es ese atajo: los mismos modificadores, ni uno más, y la letra o el número por su `code`. */
export function coincide(atajo: string, e: Pick<KeyboardEvent, 'code' | 'altKey' | 'metaKey' | 'ctrlKey' | 'shiftKey'>): boolean {
    const tecla = atajo.replace(/[⌃⌥⇧⌘]/gu, '');
    if (!/^[A-Z0-9]$/.test(tecla)) return false;
    const code = /[0-9]/.test(tecla) ? `Digit${tecla}` : `Key${tecla}`;
    return e.code === code && e.altKey === atajo.includes('⌥') && e.metaKey === atajo.includes('⌘')
        && e.ctrlKey === atajo.includes('⌃') && e.shiftKey === atajo.includes('⇧');
}

let atajos = new Map<string, string>();

/** Los atajos de ahora (se llama con cada lectura de la configuración). */
export function poner(cfg: cli.JsonConfig | undefined): void { atajos = atajosDe(cfg); }

/** Una vez, al arrancar: escuchar los atajos y, con uno, abrir su pestaña (`abrir`, con su clave). */
export function montar(abrir: (pestana: string) => void, donde: Pick<Window, 'addEventListener'> = window): void {
    donde.addEventListener('keydown', (ev: Event) => {
        const e = ev as KeyboardEvent;
        if (e.isComposing || !(e.altKey || e.metaKey || e.ctrlKey)) return;
        for (const [pestana, atajo] of atajos) {
            if (!coincide(atajo, e)) continue;
            e.preventDefault(); e.stopPropagation();
            abrir(pestana);
            return;
        }
    }, true);
}
