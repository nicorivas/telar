// Las capturas que un agente le muestra a la persona (`capturas:<id>`, `telar mostrar`): su título y, una debajo de la otra (o
// lado a lado, si caben), cada imagen con su número y su pie arriba, para saber qué se mira antes de verla. Un clic abre una a
// toda la pantalla (web/imagen-grande.ts), y desde ahí se pasa a las demás. La abren `?abrir=capturas:<id>` (la dirección que
// escribe `telar mostrar`), un enlace a su dirección en cualquier parte de la página y ⌘K (`fuente`). Las da `GET
// /api/objetos/capturas:<id>`, que las trae de otra máquina si aquí no están; cada imagen, `/api/capturas/<id>/<n>`. Estilos:
// media/css/capturas.css (con @scope, en `.v-capturas`).

import * as cli from '../cli';
import { esc, recuadro, volver } from '../estilo';
import type { Fuente } from './buscador';
import type { Vuelta } from './carpeta';
import { I } from './iconos';
import { abrirImagen, type ImagenGrande } from './imagen-grande';
import * as ui from './ui';
import { teclaParaLaVista } from './vistas-hilo';

interface Captura { n: number; pie?: string; nombre?: string; ancho?: number; alto?: number; url: string }

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const dia = (d: Date): string => `${d.getDate()}-${MESES[d.getMonth()]}`;
const dos = (n: number): string => String(n).padStart(2, '0');

const lasDe = (o: cli.JsonObjeto): Captura[] => (Array.isArray(o.campos?.imagenes) ? o.campos.imagenes as Captura[] : []);
/** Qué se ve en una: su pie o, sin él, el nombre de su archivo. */
const dice = (c: Captura): string => c.pie || c.nombre || `la ${c.n}`;
const grandes = (o: cli.JsonObjeto): ImagenGrande[] => lasDe(o).map(c => ({ src: `/api${c.url}`, pie: dice(c), ancho: c.ancho, alto: c.alto }));

/** «7 capturas · 28-dic 09:12 · de Faro · se borran el 27-ene». */
export function linea(o: cli.JsonObjeto): string {
    const c = o.campos ?? {}, n = lasDe(o).length, hizo = new Date(String(c.cuando ?? ''));
    const partes = [`${n} captura${n === 1 ? '' : 's'}`];
    if (!Number.isNaN(hizo.getTime())) {
        partes.push(`${dia(hizo)} ${dos(hizo.getHours())}:${dos(hizo.getMinutes())}`);
        const dias = Number(c.dias ?? 0);
        const borra = new Date(hizo.getTime() + dias * 86400000);
        if (dias) partes.push(`se borran el ${dia(borra)}`);
    }
    const hilo = c.hilo ? `<a data-direccion="${esc(o.enlaces?.find(e => e.startsWith('hilo:')) ?? '')}" title="abrir el hilo">${esc(String(c.hilo))}</a>` : '';
    return [esc(partes[0]), ...hilo ? [`de ${hilo}`] : [], ...partes.slice(1).map(esc)].join(' · ');
}

export function html(o: cli.JsonObjeto, vuelta?: Vuelta | null): string {
    const una = (c: Captura, i: number) => {
        // con sus medidas, la página le guarda el lugar antes de que llegue, y nada salta
        const medidas = c.ancho && c.alto ? ` width="${c.ancho}" height="${c.alto}"` : '';
        const lugar = c.ancho && c.alto ? ` style="--ancho: ${Number(c.ancho)}; --alto: ${Number(c.alto)}"` : '';
        return `<figure${lugar}><figcaption><span class="cual">${c.n}</span> <span${c.pie ? '' : ' class="sin-pie"'}>${esc(dice(c))}</span></figcaption>`
            + `<button type="button" class="captura" data-i="${i}" title="verla grande"><img src="${esc(`/api${c.url}`)}" alt="${esc(dice(c))}"${medidas} loading="lazy"></button></figure>`;
    };
    return (vuelta ? volver('volver-capturas', vuelta.nombre, '', `volver a ${vuelta.nombre} (⎋)`) : '')
        + recuadro(`<h1>${esc(o.titulo)}</h1><div class="donde">${linea(o)}</div><div class="capturas">${lasDe(o).map(una).join('')}</div>`);
}

const vueltas = new WeakMap<HTMLElement, Vuelta | null>();
const mostradas = new WeakMap<HTMLElement, cli.JsonObjeto>();

/** Lee las de `direccion` y las dibuja en `el`. `vuelta`: adónde lleva «‹ …» (y ⎋); null, a ninguna parte. */
export async function montar(el: HTMLElement, direccion: string, vuelta: Vuelta | null): Promise<void> {
    el.classList.add('v-capturas');
    vueltas.set(el, vuelta);
    if (!el.dataset.atendido) { el.dataset.atendido = '1'; atender(el); }
    // las mismas de antes (se volvió a ellas): no cambian, y se queda donde se estaba leyendo
    if (el.dataset.direccion === direccion && mostradas.has(el)) return;
    el.dataset.direccion = direccion;
    mostradas.delete(el);
    el.innerHTML = '<div class="nada">trayendo las capturas…</div>';
    // (si aquí no están, telar las trae enteras de otra máquina antes de contestar)
    const r = await cli.objeto(direccion, 120000);
    if (el.dataset.direccion !== direccion) return;
    if (r.datos) {
        mostradas.set(el, r.datos);
        el.innerHTML = html(r.datos, vueltas.get(el));
        el.scrollTop = 0;
        return;
    }
    const v = vueltas.get(el);
    el.innerHTML = (v ? volver('volver-capturas', v.nombre, '', `volver a ${v.nombre} (⎋)`) : '')
        + recuadro(`<h1>no están esas capturas</h1><p class="nada">${esc(r.error ?? 'no se pudieron leer')}</p>`);
}

function atender(el: HTMLElement): void {
    window.addEventListener('keydown', e => {
        if (e.key !== 'Escape' || !teclaParaLaVista(e, el)) return;
        const v = vueltas.get(el);
        if (v) { e.preventDefault(); v.ir(); }
    });
    el.addEventListener('click', e => {
        const x = (e.target as HTMLElement).closest<HTMLElement>('a, .captura');
        const o = mostradas.get(el);
        if (!x) return;
        e.preventDefault();
        if (x.dataset.accion === 'volver-capturas') vueltas.get(el)?.ir();
        else if (x.dataset.direccion) void ui.abrirDireccion(x.dataset.direccion);
        else if (o && x.dataset.i) {
            // al cerrarla, la que se veía queda a la vista: se sigue leyendo desde ahí
            void abrirImagen(grandes(o), Number(x.dataset.i)).then(i => {
                const f = el.querySelector<HTMLElement>(`.captura[data-i="${i}"]`);
                f?.focus({ preventScroll: true });
                f?.scrollIntoView({ block: 'nearest' });
            });
        }
    });
    // la imagen que no llega lo dice en su lugar (`error` no sube: se escucha al bajar)
    el.addEventListener('error', e => {
        const img = e.target as HTMLElement;
        if (img.matches?.('.captura img')) img.closest('.captura')!.outerHTML = '<p class="nada">no llegó la imagen</p>';
    }, true);
}

/** Las últimas en ⌘K: por su título, o por su dirección. */
export const fuente: Fuente = {
    clave: 'capturas', nombre: 'capturas', orden: 9, color: 'magenta',
    resultados: async () => ((await cli.objetosDe('capturas')).datos?.objetos ?? []).slice(0, 30).map((o, i) => {
        const hizo = new Date(String(o.campos?.cuando ?? ''));
        return { titulo: o.titulo, icono: I.imagen, claves: `capturas ${o.direccion}`, peso: -i,
            detalle: [o.campos?.hilo, Number.isNaN(hizo.getTime()) ? '' : dia(hizo)].filter(Boolean).join(' · '),
            abrir: () => ui.abrirDireccion(o.direccion) };
    }),
};
