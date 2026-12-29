// Una imagen a toda la pantalla, sola o entre varias: la abren las capturas (web/capturas.ts) y el visor de archivos
// (web/carpeta.ts). Se abre entera; un toque la lleva a su tamaño real donde se tocó, y otro la devuelve. Pellizcar (o ⌃ y la
// rueda, que es lo que manda el pellizco de un trackpad) la acerca; acercada, un dedo, el puntero o la rueda la corren. Se pasa a
// la siguiente con ← →, con los botones o deslizando; se cierra con ⎋, con la ✕, con el «atrás» del teléfono o deslizando hacia
// abajo. Es una ventana (web/ventana.ts); las cuentas de dónde queda, en web/encuadre.ts; cómo se ve, en media/css/capturas.css.

import { esc } from '../estilo';
import * as cuentas from './encuadre';
import { I } from './iconos';
import { abrirVentana } from './ventana';

export interface ImagenGrande {
    src: string;
    /** qué se ve en ella; sin pie, su nombre */
    pie: string;
    /** en píxeles, si se saben (si no, cuando llega) */
    ancho?: number;
    alto?: number;
}

/** Lo que va adentro de la ventana: la imagen en su caja, y abajo cuál es, su pie y los botones. */
export function interior(cuantas: number): string {
    const boton = (accion: string, icono: string, dice: string) =>
        `<button type="button" class="ig-boton i" data-ig="${accion}" title="${esc(dice)}" aria-label="${esc(dice)}">${icono}</button>`;
    return '<div class="ig-caja"><img class="ig-imagen" alt="" draggable="false"><p class="ig-dice" hidden></p></div>'
        + '<div class="ig-barra"><span class="ig-pie"></span>'
        + (cuantas > 1 ? `<span class="ig-cual"></span>${boton('antes', I.atras, 'la anterior (←)')}${boton('despues', I.siguiente, 'la siguiente (→)')}` : '')
        + `${boton('cerrar', I.cerrar, 'cerrar (⎋)')}</div>`;
}

/** Abre `imagenes[desde]` a toda la pantalla. Se cumple al cerrarla, con la que se veía. */
export async function abrirImagen(imagenes: readonly ImagenGrande[], desde = 0): Promise<number> {
    let cual = Math.max(0, Math.min(desde, imagenes.length - 1));
    if (!imagenes.length) return cual;
    await abrirVentana({ clase: 'ventana-imagen', cuerpo: interior(imagenes.length) }, {
        clase: 'ventana-imagen', foco: '.ig-caja',
        montar: (d, cerrar) => {
            const caja = d.querySelector<HTMLElement>('.ig-caja')!, img = d.querySelector<HTMLImageElement>('.ig-imagen')!;
            const dice = d.querySelector<HTMLElement>('.ig-dice')!;
            let medida: cuentas.Medida = { ancho: 0, alto: 0 };
            let e: cuentas.Encuadre = { escala: 1, x: 0, y: 0 };
            const lugar = (): cuentas.Medida => ({ ancho: caja.clientWidth, alto: caja.clientHeight });
            const poner = (nuevo: cuentas.Encuadre, corrida: cuentas.Punto = { x: 0, y: 0 }) => {
                e = nuevo;
                img.style.transform = `translate(${e.x + corrida.x}px, ${e.y + corrida.y}px) scale(${e.escala})`;
                caja.classList.toggle('acercada', cuentas.acercada(e, medida, lugar()));
            };
            const medir = (ancho: number, alto: number) => {
                medida = { ancho, alto };
                img.style.width = `${ancho}px`;
                img.style.height = `${alto}px`;
                poner(cuentas.alAbrir(medida, lugar()));
            };
            const decir = (texto: string) => { dice.textContent = texto; dice.hidden = !texto; img.hidden = !!texto; };
            const ver = (i: number) => {
                cual = i;
                const x = imagenes[i];
                decir('');
                // sin medidas todavía, escondida: aparecería un momento a su tamaño real, corrida
                img.classList.toggle('llegando', !x.ancho || !x.alto);
                img.alt = x.pie;
                img.src = x.src;
                medir(x.ancho ?? 0, x.alto ?? 0);
                d.querySelector('.ig-pie')!.textContent = x.pie;
                const c = d.querySelector('.ig-cual');
                if (c) c.textContent = `${i + 1} de ${imagenes.length}`;
                for (const [a, otra] of [['antes', i - 1], ['despues', i + 1]] as const) {
                    const b = d.querySelector<HTMLButtonElement>(`[data-ig="${a}"]`);
                    if (b) b.disabled = !imagenes[otra];
                    // la de al lado, ya en camino
                    if (imagenes[otra]) new Image().src = imagenes[otra].src;
                }
            };
            const hacer = (que: string) => {
                if (que === 'cerrar') cerrar();
                else if (que === 'antes' && cual > 0) ver(cual - 1);
                else if (que === 'despues' && cual < imagenes.length - 1) ver(cual + 1);
                else poner(cuentas.acotar(e, medida, lugar()));   // en la punta: vuelve a su lugar
            };
            img.addEventListener('load', () => {
                img.classList.remove('llegando');
                if (img.naturalWidth && (img.naturalWidth !== medida.ancho || img.naturalHeight !== medida.alto)) medir(img.naturalWidth, img.naturalHeight);
            });
            img.addEventListener('error', () => decir('no llegó la imagen'));

            // ── los dedos y el puntero ──
            const dedos = new Map<number, cuentas.Punto>();
            const enCaja = (x: PointerEvent | WheelEvent): cuentas.Punto => {
                const r = caja.getBoundingClientRect();
                return { x: x.clientX - r.left, y: x.clientY - r.top };
            };
            let inicio = { x: 0, y: 0, cuando: 0 }, movido = false, varios = false;
            caja.addEventListener('pointerdown', x => {
                if (x.button) return;
                caja.setPointerCapture(x.pointerId);
                dedos.set(x.pointerId, enCaja(x));
                if (dedos.size === 1) { inicio = { ...enCaja(x), cuando: x.timeStamp }; movido = varios = false; }
                else varios = true;
            });
            caja.addEventListener('pointermove', x => {
                const antes = dedos.get(x.pointerId), ahora = enCaja(x);
                if (!antes) return;
                if (dedos.size === 2) {
                    const otro = [...dedos].find(([id]) => id !== x.pointerId)![1];
                    const largo = (p: cuentas.Punto) => Math.hypot(p.x - otro.x, p.y - otro.y) || 1;
                    const medio = { x: (ahora.x + otro.x) / 2, y: (ahora.y + otro.y) / 2 };
                    const corrida = { ...e, x: e.x + (ahora.x - antes.x) / 2, y: e.y + (ahora.y - antes.y) / 2 };
                    poner(cuentas.escalar(corrida, e.escala * largo(ahora) / largo(antes), medio, medida, lugar()));
                } else if (dedos.size === 1 && !varios) {
                    const dx = ahora.x - inicio.x, dy = ahora.y - inicio.y;
                    movido ||= Math.hypot(dx, dy) > 8;
                    if (caja.classList.contains('acercada')) poner(cuentas.acotar({ ...e, x: e.x + ahora.x - antes.x, y: e.y + ahora.y - antes.y }, medida, lugar()));
                    else if (movido) poner(e, Math.abs(dx) > Math.abs(dy) ? { x: dx, y: 0 } : { x: 0, y: Math.max(0, dy) });
                }
                dedos.set(x.pointerId, ahora);
            });
            const soltar = (x: PointerEvent, vale: boolean) => {
                if (!dedos.delete(x.pointerId) || dedos.size) return;
                const p = enCaja(x), cerca = caja.classList.contains('acercada');
                if (!vale || varios) { poner(cuentas.acotar(e, medida, lugar())); return; }
                if (!movido) { if (x.timeStamp - inicio.cuando < 500) poner(cuentas.alternar(e, p, medida, lugar())); return; }
                if (!cerca) hacer(cuentas.gesto(p.x - inicio.x, p.y - inicio.y));
            };
            caja.addEventListener('pointerup', x => soltar(x, true));
            caja.addEventListener('pointercancel', x => soltar(x, false));
            caja.addEventListener('wheel', x => {
                x.preventDefault();
                if (x.ctrlKey || x.metaKey) poner(cuentas.escalar(e, e.escala * Math.exp(-x.deltaY / 150), enCaja(x), medida, lugar()));
                else poner(cuentas.acotar({ ...e, x: e.x - x.deltaX, y: e.y - x.deltaY }, medida, lugar()));
            }, { passive: false });

            // ── los botones y las teclas (que no siguen a la página: el dashboard tiene atajos de una letra) ──
            d.addEventListener('click', x => {
                const b = (x.target as HTMLElement).closest<HTMLElement>('[data-ig]');
                if (b) { x.preventDefault(); hacer(b.dataset.ig!); }
            });
            d.addEventListener('keydown', x => {
                if (x.key === 'Escape' || x.metaKey || x.ctrlKey || x.altKey) return;
                x.stopPropagation();
                if (x.key === 'ArrowLeft' || x.key === 'ArrowRight') { x.preventDefault(); hacer(x.key === 'ArrowLeft' ? 'antes' : 'despues'); }
            });
            const alCambiarDeTamano = new ResizeObserver(() => {
                poner(caja.classList.contains('acercada') ? cuentas.acotar(e, medida, lugar()) : cuentas.alAbrir(medida, lugar()));
            });
            alCambiarDeTamano.observe(caja);
            ver(cual);
            return () => alCambiarDeTamano.disconnect();
        },
    });
    return cual;
}
