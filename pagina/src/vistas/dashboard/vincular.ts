// La ventana de vincular una lectura a una nota, en la página (componentes/vincular.ts da su HTML): la abre la ficha de
// una lectura (leer.ts) con la relación que se vincula —una que propone la ficha, una que nombra el texto o una nota del
// grafo que se buscó—, y la deja como estaba o vinculada. Cada parte de la frase es un campo: «esta lectura» abre el
// vocabulario de tipos junto a él (ui.menu), «a la nota» el buscador de notas (el mismo del botón «vincular»), «porque» se
// escribe ahí mismo y ⏎ vincula. Lo escrito queda en la relación (sobrevive a recargar la página: relaciones.anotar).
// «vincular» manda en el momento y, si telar dice que no, la ventana sigue abierta con el porqué; ya vinculada, «guardar el
// cambio» la reemplaza y «quitar el vínculo» la saca. En el teléfono, la pantalla entera.

import type * as cli from '../../cli';
import { propsVincular, type EstadoVincular, type NotaDestino } from '../../componentes/vincular';
import { ventana } from '../../componentes/ventana';
import * as ui from '../../web/ui';
import { abrirVentana } from '../../web/ventana';
import * as relaciones from './relaciones';

export interface PedidoVincular {
    /** la relación que se vincula: su tipo y su porqué se escriben en ella */
    rel: relaciones.Relacion;
    tipos: cli.JsonTipoArista[];
    /** lo que se sabe de la nota de una relación (su título, su comienzo, sus conexiones), cuando llega */
    nota: (r: relaciones.Relacion) => Promise<NotaDestino | undefined>;
    /** elegir otra nota con el buscador: su relación (una de la ficha, o una nueva del grafo), o undefined */
    otraNota: () => Promise<relaciones.Relacion | undefined>;
    /** lo escrito cambió: que quede */
    anotar: () => void;
    /** mandarlo: undefined si quedó, o por qué no */
    vincular: (r: relaciones.Relacion) => Promise<string | undefined>;
    quitar: (r: relaciones.Relacion) => Promise<string | undefined>;
}

/** Abre la ventana y espera: 'vincular' o 'quitar' si se hizo, undefined si se cerró sin hacer nada. */
export function abrirVincular(p: PedidoVincular): Promise<'vincular' | 'quitar' | undefined> {
    let rel = p.rel;
    let nota: NotaDestino | undefined = { ruta: rel.nota || rel.ruta, titulo: rel.titulo };
    let enCurso: EstadoVincular['enCurso'];
    let falla = '';
    const estado = (): EstadoVincular => ({ nota, tipo: rel.tipo, porque: rel.porque, tipos: p.tipos, ancla: rel.nombrada ? '' : rel.ancla,
        vinculada: rel.entra && relaciones.completa(rel), enCurso, falla });
    return abrirVentana<'vincular' | 'quitar'>(propsVincular(estado()), {
        clase: 'vincular-dialogo',
        // de entrada, lo primero que falta: la relación, o el porqué
        foco: rel.tipo ? '[data-vinc-porque]' : '.vinc-campo-tipo',
        puedeCerrar: () => !enCurso,
        montar: (d, cerrar) => {
            /** la ventana de nuevo, con lo de ahora; el porqué sigue con el foco y el cursor donde estaba */
            const pintar = () => {
                const v = d.querySelector('.ventana');
                if (!v) return;
                const t = d.querySelector<HTMLTextAreaElement>('[data-vinc-porque]');
                const foco = t && document.activeElement === t ? { a: t.selectionStart, b: t.selectionEnd } : undefined;
                const enfocado = (document.activeElement as HTMLElement | null)?.closest?.('[data-campo]')?.getAttribute('data-campo');
                v.outerHTML = ventana(propsVincular(estado()));
                const t2 = d.querySelector<HTMLTextAreaElement>('[data-vinc-porque]');
                if (foco && t2) { t2.focus({ preventScroll: true }); t2.setSelectionRange(foco.a, foco.b); }
                else if (enfocado) d.querySelector<HTMLElement>(`.campo[data-campo="${enfocado}"]`)?.focus({ preventScroll: true });
            };
            /** lo que se sabe de la nota, cuando llega (si sigue siendo la misma) */
            const conocer = () => {
                const r = rel;
                void p.nota(r).then(n => { if (n && r === rel) { nota = n; pintar(); } });
            };
            conocer();
            /** el pie y lo que falta, al escribir el porqué (sin dibujar el campo de nuevo) */
            const alDia = () => {
                const pie = d.querySelector('.ventana-pie');
                const nuevo = document.createElement('template');
                nuevo.innerHTML = ventana(propsVincular(estado()));
                const otro = nuevo.content.querySelector('.ventana-pie');
                if (pie && otro) pie.replaceWith(otro);
                d.querySelector('.vinc-falla')?.remove();
            };
            const mandar = async (que: 'vincular' | 'quitar') => {
                if (enCurso || (que === 'vincular' && !relaciones.completa(rel))) return;
                enCurso = que;
                falla = '';
                p.anotar();
                pintar();
                const error = await (que === 'vincular' ? p.vincular(rel) : p.quitar(rel));
                enCurso = undefined;
                if (error) { falla = error; pintar(); return; }
                cerrar(que);
            };
            const elegirTipo = async (junto: Element) => {
                const ops = relaciones.opcionesTipos(p.tipos);
                if (!ops.length) { void ui.aviso('telar: la ficha no trae el vocabulario de tipos'); return; }
                const elegido = await ui.menu(ops, junto, `cómo se relaciona esta lectura con «${nota?.titulo || rel.titulo}»`,
                    { placeholder: 'el tipo de relación: lo que es cada uno, y en qué se distingue' });
                if (!elegido?.tipo) return;
                rel.tipo = elegido.tipo;
                p.anotar();
                pintar();
                // lo que sigue: el porqué
                if (!rel.porque.trim()) d.querySelector<HTMLTextAreaElement>('[data-vinc-porque]')?.focus();
            };
            const elegirNota = async () => {
                const otra = await p.otraNota();
                if (!otra || otra === rel) return;
                // lo escrito pasa a la nota nueva, si ella no trae lo suyo
                otra.tipo ||= rel.tipo;
                otra.porque ||= rel.porque;
                rel = otra;
                nota = { ruta: rel.nota || rel.ruta, titulo: rel.titulo };
                p.anotar();
                pintar();
                conocer();
            };
            const editar = (campo: Element) => {
                const que = campo.getAttribute('data-campo');
                if (que === 'tipo') void elegirTipo(campo);
                else if (que === 'nota') void elegirNota();
            };
            // antes que abrirVentana, que cierra la ventana con la acción de cualquier [data-accion]
            d.addEventListener('click', e => {
                const t = e.target as HTMLElement;
                const b = t.closest<HTMLElement>('button[data-accion]');
                if (b && (b.dataset.accion === 'vincular' || b.dataset.accion === 'quitar')) {
                    e.preventDefault();
                    void mandar(b.dataset.accion);
                    return;
                }
                const campo = t.closest<HTMLElement>('.campo[data-accion="campo-editar"]');
                if (campo) { e.preventDefault(); editar(campo); return; }
                const abrir = t.closest<HTMLElement>('[data-vinc-abrir]');
                if (abrir) { e.preventDefault(); void ui.abrirArchivo(abrir.dataset.vincAbrir ?? ''); }
            }, true);
            d.addEventListener('keydown', e => {
                const t = e.target as HTMLElement;
                if (e.isComposing) return;
                // ⏎ o espacio en un campo: su editor
                if ((e.key === 'Enter' || e.key === ' ') && t.matches?.('.campo[data-accion="campo-editar"]')) {
                    e.preventDefault(); e.stopPropagation(); editar(t); return;
                }
                // ⏎ en el porqué no parte la línea: vincula, si se puede
                if (e.key === 'Enter' && t.matches?.('[data-vinc-porque]')) {
                    e.preventDefault(); e.stopPropagation();
                    void mandar('vincular');
                }
            }, true);
            d.addEventListener('input', e => {
                const t = e.target as HTMLTextAreaElement;
                if (!t.matches?.('[data-vinc-porque]')) return;
                rel.porque = t.value.replace(/\s*\n\s*/g, ' ');
                p.anotar();
                alDia();
            });
        },
    });
}
