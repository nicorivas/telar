// El script que `/api/archivos/ver` le inyecta a un .html dibujado (src/telar/web/comentar-html.js, empaquetado por
// scripts/navegador.mjs): lo que hace falta para comentarlo desde la página, sin sacarlo de su iframe aislado. Habla con la
// página solo por `postMessage` (web/html-protocolo.ts):
//
// · avisa lo que la persona selecciona: la cita y su vecindario en el texto dibujado, y dónde se ve;
// · dibuja los tramos comentados que le manda la página, con la Custom Highlight API (`CSS.highlights`): no toca el DOM
//   del .html, así sus scripts (una gantt, un gráfico) siguen como estaban. Encima, una capa propia con el número de cada
//   uno, que se acomoda al desplazar y al cambiar de tamaño;
// · un clic en un tramo (o en su número) le pide a la página abrir su hilo; pasar el mouse, encenderlo;
// · la tecla c, con algo seleccionado, es comentar (como en un .md); ⎋ es de la página.
//
// El texto dibujado es el de los nodos de texto del documento, en orden y pegados, sin lo que no se dibuja (`script`,
// `style`, `template`, `noscript`, `iframe`, `title`, `desc`): el mismo recorrido que telar.dibujado en el backend.
// Todo vive en un cierre: no deja nada global, y si el navegador no tiene algo (la Highlight API), lo que falta no se
// dibuja y lo demás sigue.

import { MARCA, type SinMarca, type AlHtml, type ColoresHtml, type DelHtml, type MarcaHtml, type SeleccionHtml } from '../web/html-protocolo';

(() => {
    if (window.parent === window) return; // abierto solo, fuera de la página: nada que hacer
    const SALTADOS = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'IFRAME', 'TITLE', 'DESC', 'HEAD']);
    const CONTEXTO = 48;
    const decir = (m: SinMarca<DelHtml>) => { try { window.parent.postMessage({ telar: MARCA, ...m }, '*'); } catch { /* sin página */ } };

    // ── el texto dibujado ──
    let capa: HTMLElement | null = null;
    interface Pieza { nodo: Text; desde: number }
    function piezas(): { lista: Pieza[]; texto: string } {
        const lista: Pieza[] = [];
        let texto = '';
        const raiz = document.body ?? document.documentElement;
        const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT, {
            acceptNode: n => {
                for (let e = n.parentElement; e && e !== raiz; e = e.parentElement) {
                    if (SALTADOS.has(e.tagName.toUpperCase()) || e === capa) return NodeFilter.FILTER_REJECT;
                }
                return NodeFilter.FILTER_ACCEPT;
            },
        });
        for (let n = w.nextNode(); n; n = w.nextNode()) {
            const t = n as Text;
            lista.push({ nodo: t, desde: texto.length });
            texto += t.data;
        }
        return { lista, texto };
    }

    /** La posición en el texto dibujado de un punto del DOM. */
    function posicion(lista: Pieza[], nodo: Node, offset: number): number {
        const p = lista.find(x => x.nodo === nodo);
        if (p) return p.desde + offset;
        const punto = document.createRange();
        try { punto.setStart(nodo, offset); } catch { return 0; }
        punto.collapse(true);
        for (const x of lista) if (punto.comparePoint(x.nodo, 0) >= 0) return x.desde;
        const ult = lista.at(-1);
        return ult ? ult.desde + ult.nodo.data.length : 0;
    }

    /** Un tramo [i, f) del texto dibujado, como un Range del DOM. */
    function rango(lista: Pieza[], i: number, f: number): Range | undefined {
        const a = lista.find(x => i >= x.desde && i < x.desde + x.nodo.data.length) ?? lista.find(x => i === x.desde + x.nodo.data.length);
        const b = [...lista].reverse().find(x => f > x.desde && f <= x.desde + x.nodo.data.length);
        if (!a || !b) return undefined;
        const r = document.createRange();
        r.setStart(a.nodo, i - a.desde);
        r.setEnd(b.nodo, f - b.desde);
        return r;
    }

    // ── buscar un tramo por lo que dice ──
    /** El texto con los blancos colapsados (uno por tramo), y de qué posición del original viene cada carácter. */
    function normalizar(s: string): { n: string; mapa: number[] } {
        let n = '';
        const mapa: number[] = [];
        let blanco = false;
        for (let i = 0; i < s.length; i++) {
            const c = s[i];
            if (/\s/.test(c)) { if (blanco) continue; blanco = true; n += ' '; } else { blanco = false; n += c; }
            mapa.push(i);
        }
        return { n, mapa };
    }
    const plano = (s: string) => s.replace(/\s+/g, ' ');
    function comunAlFinal(a: string, b: string): number { let k = 0; while (k < a.length && k < b.length && a[a.length - 1 - k] === b[b.length - 1 - k]) k++; return k; }
    function comunAlPrincipio(a: string, b: string): number { let k = 0; while (k < a.length && k < b.length && a[k] === b[k]) k++; return k; }

    /** Dónde está hoy un tramo marcado, en el texto dibujado: la aparición de lo que dice con más vecindario en común (la
     *  cercanía a donde estaba solo desempata). */
    function hallar(texto: string, norm: { n: string; mapa: number[] }, m: Pick<MarcaHtml, 'texto' | 'antes' | 'despues' | 'inicio'>): [number, number] | undefined {
        const aguja = plano(m.texto).trim();
        if (!aguja) return undefined;
        const antes = plano(m.antes), despues = plano(m.despues);
        let mejor: [number, number] | undefined, puntaje = -Infinity;
        for (let j = norm.n.indexOf(aguja), vueltas = 0; j !== -1 && vueltas < 400; j = norm.n.indexOf(aguja, j + 1), vueltas++) {
            const i = norm.mapa[j], f = norm.mapa[j + aguja.length - 1] + 1;
            const p = comunAlFinal(norm.n.slice(Math.max(0, j - CONTEXTO), j), antes)
                + comunAlPrincipio(norm.n.slice(j + aguja.length, j + aguja.length + CONTEXTO), despues)
                + 1 / (1 + Math.abs(i - m.inicio));
            if (p > puntaje) { puntaje = p; mejor = [i, f]; }
        }
        return mejor && texto.slice(mejor[0], mejor[1]).trim() ? mejor : undefined;
    }

    // ── las marcas ──
    let marcas: MarcaHtml[] = [];
    let colores: ColoresHtml | undefined;
    let activa = '', encendida = '';
    const rangos = new Map<string, Range>();
    const hay = typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight !== 'undefined';

    /** Un color CSS en sus tres canales (lo que entiende un canvas: #hex, rgb(), un nombre); sin canvas, blanco. */
    function canales(css: string): number[] {
        const x = document.createElement('canvas').getContext('2d');
        if (!x) return [255, 255, 255];
        x.fillStyle = '#ffffff';
        x.fillStyle = css;
        const v = String(x.fillStyle);
        if (v.startsWith('#')) return [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16));
        return (/rgba?\(([^)]+)\)/.exec(v)?.[1].split(',').slice(0, 3).map(n => parseFloat(n))) ?? [255, 255, 255];
    }
    const luz = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

    /** El fondo y el texto del .html: el primer fondo que no es transparente, del body hacia arriba (si ninguno, el
     *  blanco del navegador). */
    function papel(): { fondo: string; texto: string } {
        let fondo = 'rgb(255, 255, 255)';
        for (const el of [document.body, document.documentElement]) {
            const f = el ? getComputedStyle(el).backgroundColor : '';
            const a = /rgba?\(([^)]+)\)/.exec(f)?.[1].split(',').map(x => parseFloat(x));
            if (a && a.length >= 3 && (a.length < 4 || a[3] > 0.5)) { fondo = f; break; }
        }
        return { fondo, texto: getComputedStyle(document.body ?? document.documentElement).color || 'rgb(0, 0, 0)' };
    }

    function estilo(): void {
        if (!colores) return;
        let s = document.getElementById('telar-comentar-estilo');
        if (!s) {
            s = document.createElement('style');
            s.id = 'telar-comentar-estilo';
            (document.head ?? document.documentElement).appendChild(s);
        }
        // las tintas de la página son para su fondo, y el .html trae el suyo (casi siempre blanco): una tinta clara de un
        // tema oscuro sobre blanco casi no se ve. Cuánto se carga el resaltado sale de cuánto se separan la tinta y el
        // fondo, y un número que se lee poco toma la tinta oscurecida (o aclarada) hacia el texto del documento
        const { fondo, texto } = papel(), lf = luz(canales(fondo));
        const lejos = (t: string) => Math.max(Math.abs(luz(canales(t)) - lf), 1);
        const carga = (t: string, base: number) => Math.round(Math.min(Math.max(base * 110 / lejos(t), base * 0.8), base * 2.4));
        const tinta = (t: string) => lejos(t) < 90 ? `color-mix(in srgb, ${t} 55%, ${texto})` : t;
        const c = colores, mezcla = (t: string, base: number) => `color-mix(in srgb, ${t} ${carga(t, base)}%, transparent)`;
        s.textContent = `::highlight(telar-abierto){background-color:${mezcla(c.abierto, 18)}}`
            + `::highlight(telar-abierto-fuerte){background-color:${mezcla(c.abierto, 30)}}`
            + `::highlight(telar-resuelto-fuerte){background-color:${mezcla(c.resuelto, 28)}}`
            + `::highlight(telar-nuevo){background-color:${mezcla(c.nuevo, 32)}}`
            + '#telar-comentar-capa{position:absolute;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none}'
            + '#telar-comentar-capa span{position:absolute;pointer-events:auto;cursor:pointer;user-select:none;-webkit-user-select:none;'
            + 'font:10px/1.35 ui-monospace,SFMono-Regular,Menlo,monospace;padding:0 3px;transform:translateY(-55%);'
            + `background:${fondo};color:${tinta(c.abierto)};border:1px solid currentColor}`
            + `#telar-comentar-capa span.resuelto{color:${tinta(c.resuelto)}}`
            + `#telar-comentar-capa span.nuevo{display:none}`
            + `#telar-comentar-capa span.fuerte{background:${tinta(c.abierto)};color:${fondo};border-color:${tinta(c.abierto)}}`
            + `#telar-comentar-capa span.resuelto.fuerte{background:${tinta(c.resuelto)};border-color:${tinta(c.resuelto)}}`;
    }

    /** Vuelve a buscar cada tramo en el texto de ahora (los scripts del .html pudieron cambiarlo) y lo pinta. */
    function pintar(): void {
        rangos.clear();
        const { lista, texto } = piezas();
        const norm = normalizar(texto);
        for (const m of marcas) {
            const t = hallar(texto, norm, m);
            const r = t && rango(lista, t[0], t[1]);
            if (r) rangos.set(m.id, r);
        }
        resaltar();
        numeros();
    }

    function resaltar(): void {
        if (!hay) return;
        const grupos: Record<string, Range[]> = { 'telar-abierto': [], 'telar-abierto-fuerte': [], 'telar-resuelto-fuerte': [], 'telar-nuevo': [] };
        for (const m of marcas) {
            const r = rangos.get(m.id);
            if (!r) continue;
            const fuerte = m.id === activa || m.id === encendida;
            const g = m.estado === 'nuevo' ? 'telar-nuevo' : m.estado === 'resuelto' ? (fuerte ? 'telar-resuelto-fuerte' : '')
                : fuerte ? 'telar-abierto-fuerte' : 'telar-abierto';
            if (g) grupos[g].push(r);
        }
        for (const [nombre, rs] of Object.entries(grupos)) {
            if (!rs.length) { CSS.highlights.delete(nombre); continue; }
            const h = new Highlight(...rs);
            h.priority = nombre === 'telar-nuevo' ? 3 : nombre.endsWith('fuerte') ? 2 : 1;
            CSS.highlights.set(nombre, h);
        }
    }

    /** El número de cada uno, al final de su tramo, en una capa propia encima del documento. */
    function numeros(): void {
        if (!capa || !capa.isConnected) {
            capa = document.createElement('div');
            capa.id = 'telar-comentar-capa';
            capa.setAttribute('aria-hidden', 'true');
            document.documentElement.appendChild(capa);
        }
        capa.replaceChildren();
        for (const m of marcas) {
            const r = rangos.get(m.id);
            if (!r || m.estado === 'nuevo') continue;
            const cajas = r.getClientRects(), c = cajas[cajas.length - 1] ?? r.getBoundingClientRect();
            if (!c || (!c.width && !c.height)) continue;
            const n = document.createElement('span');
            n.className = `${m.estado}${m.id === activa || m.id === encendida ? ' fuerte' : ''}`;
            n.dataset.hilo = m.id;
            n.textContent = String(m.n);
            n.title = m.ayuda;
            n.style.left = `${c.right + window.scrollX + 1}px`;
            n.style.top = `${c.top + window.scrollY}px`;
            capa.appendChild(n);
        }
    }

    let cuadro = 0;
    const reacomodar = () => { if (!cuadro) cuadro = requestAnimationFrame(() => { cuadro = 0; numeros(); }); };
    window.addEventListener('resize', reacomodar);
    document.addEventListener('scroll', reacomodar, true);

    /** El hilo marcado bajo un punto de la pantalla, si hay. */
    function bajo(x: number, y: number): string {
        const d = document as Document & { caretPositionFromPoint?(x: number, y: number): { offsetNode: Node; offset: number } | null };
        let nodo: Node | undefined, off = 0;
        const cp = d.caretPositionFromPoint?.(x, y);
        if (cp) { nodo = cp.offsetNode; off = cp.offset; } else {
            const cr = document.caretRangeFromPoint?.(x, y);
            if (cr) { nodo = cr.startContainer; off = cr.startOffset; }
        }
        if (!nodo) return '';
        // que el punto caiga de verdad sobre el texto (no al lado de una línea corta)
        for (const [id, r] of rangos) {
            if (!r.isPointInRange(nodo, off)) continue;
            for (const c of r.getClientRects()) if (x >= c.left && x <= c.right && y >= c.top && y <= c.bottom) return id;
        }
        return '';
    }

    document.addEventListener('click', e => {
        const n = (e.target as Element | null)?.closest?.('#telar-comentar-capa span') as HTMLElement | null;
        if (n?.dataset.hilo) { e.preventDefault(); e.stopPropagation(); decir({ tipo: 'abrir', hilo: n.dataset.hilo }); return; }
        if (getSelection()?.toString()) return;
        const id = bajo(e.clientX, e.clientY);
        if (id) decir({ tipo: 'abrir', hilo: id });
    }, true);
    let pasando = '';
    document.addEventListener('mousemove', e => {
        const n = (e.target as Element | null)?.closest?.('#telar-comentar-capa span') as HTMLElement | null;
        const id = n?.dataset.hilo ?? (rangos.size ? bajo(e.clientX, e.clientY) : '');
        if (id === pasando) return;
        pasando = id;
        document.documentElement.style.cursor = id ? 'pointer' : '';
        decir({ tipo: 'encender', hilo: id });
    }, { passive: true });

    // ── lo seleccionado ──
    function seleccion(): SeleccionHtml | undefined {
        const sel = getSelection();
        if (!sel || sel.isCollapsed || !sel.rangeCount) return undefined;
        const r = sel.getRangeAt(0);
        const { lista, texto } = piezas();
        let i = posicion(lista, r.startContainer, r.startOffset), f = posicion(lista, r.endContainer, r.endOffset);
        if (f < i) [i, f] = [f, i];
        const cita = texto.slice(i, f);
        if (!cita.trim()) return undefined;
        const cajas = r.getClientRects(), c = cajas[cajas.length - 1] ?? r.getBoundingClientRect();
        return { cita, antes: texto.slice(Math.max(0, i - CONTEXTO), i), despues: texto.slice(f, f + CONTEXTO), inicio: i, fin: f,
            caja: { izquierda: c.left, arriba: c.top, derecha: c.right, abajo: c.bottom } };
    }
    let espera = 0;
    let habia = false;
    document.addEventListener('selectionchange', () => {
        clearTimeout(espera);
        espera = window.setTimeout(() => {
            const s = seleccion();
            if (!s && !habia) return;
            habia = !!s;
            decir({ tipo: 'seleccion', seleccion: s });
        }, 120);
    });
    window.addEventListener('scroll', () => { if (habia) { const s = seleccion(); decir({ tipo: 'seleccion', seleccion: s }); } }, { passive: true });
    document.addEventListener('keydown', e => {
        if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
        const t = e.target as Element | null;
        if (t?.closest?.('input, textarea, select, [contenteditable]')) return;
        if (e.key === 'Escape') { decir({ tipo: 'tecla', tecla: 'Escape' }); return; }
        const s = e.key === 'c' || e.key === 'C' ? seleccion() : undefined;
        if (s) { e.preventDefault(); decir({ tipo: 'comentar', seleccion: s }); }
    }, true);

    // ── lo que pide la página ──
    window.addEventListener('message', e => {
        if (e.source !== window.parent) return;
        const m = e.data as AlHtml | null;
        if (!m || m.telar !== MARCA) return;
        switch (m.tipo) {
            case 'marcas':
                marcas = Array.isArray(m.marcas) ? m.marcas : [];
                activa = m.activa || '';
                colores = m.colores;
                estilo();
                pintar();
                break;
            case 'activa': activa = m.hilo || ''; resaltar(); numeros(); break;
            case 'encender': encendida = m.hilo || ''; resaltar(); numeros(); break;
            case 'ir': {
                const r = rangos.get(m.hilo);
                const el = r && (r.startContainer.nodeType === Node.ELEMENT_NODE ? r.startContainer as Element : r.startContainer.parentElement);
                el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
                break;
            }
            case 'soltar': habia = false; getSelection()?.removeAllRanges(); break;
        }
    });

    // listo: al cargar (y otra vez cuando terminó de cargar todo, que los scripts del .html pudieron dibujar más)
    decir({ tipo: 'listo' });
    if (document.readyState !== 'complete') window.addEventListener('load', () => { if (marcas.length) pintar(); });
    // lo que un script dibuja un poco después (una gantt que espera sus datos): se vuelve a buscar, dos veces
    for (const ms of [600, 2000]) setTimeout(() => { if (marcas.length) pintar(); }, ms);
})();
