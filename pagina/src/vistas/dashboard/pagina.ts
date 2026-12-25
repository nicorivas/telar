// Una página de bloques —la que trae una sección o una app (`telar vista`), o la ficha de una tarea
// (`cli.tarea`)— en HTML: texto, ítems, lienzos y marcos. La dibujan las pantallas que la muestran; los lienzos
// guardan su memoria por aquí.

import * as cli from '../../cli';
import * as ui from '../../web/ui';
import { disco } from '../../disco';
import { esc, llaveAlAzar } from '../../estilo';

/** El markdown que cabe en una página de sección: párrafos, **negrita**, `código` y listas
 *  con «- ». Nada más: la página la escribe un comando ajeno, y lo que no se entiende se
 *  muestra como texto, nunca como HTML. */
export function mdSimple(texto: string): string {
    const linea = (t: string) => esc(t)
        .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
        .replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s.,;:)!?]|$)/g, '$1<i>$2</i>')
        .replace(/`([^`]+)`/g, '<code>$1</code>');
    const esItem = (l: string) => /^\s*[-*] /.test(l);
    return texto.trim().split(/\n\s*\n/).map(parrafo => {
        // un párrafo puede abrir con una frase y seguir con una lista: cada tramo es lo suyo
        const salida: string[] = [];
        let texto: string[] = [], items: string[] = [];
        const cerrar = () => {
            if (texto.length) salida.push(`<p>${texto.map(linea).join(' ')}</p>`);
            if (items.length) salida.push('<ul>' + items.map(l => `<li>${linea(l.replace(/^\s*[-*] /, ''))}</li>`).join('') + '</ul>');
            texto = []; items = [];
        };
        for (const l of parrafo.split('\n')) {
            if (esItem(l)) { if (texto.length) cerrar(); items.push(l); }
            else if (items.length && /^\s+\S/.test(l)) items[items.length - 1] += ' ' + l.trim();
            else { if (items.length) cerrar(); texto.push(l); }
        }
        cerrar();
        return salida.join('');
    }).join('');
}

/** Lo que puede un lienzo: sus scripts y estilos en línea, imágenes y letras en línea (`data:`, una letra de íconos);
 *  ni red, ni `<script src>`, ni `eval`. */
const POLITICA_LIENZO = "default-src 'none'; img-src https: data: blob:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'";

/** Los tokens de la página que recibe un lienzo (docs/contratos.md), con el valor del tema y la densidad que se ven: sus
 *  colores, su letra y su aire. Así la página de un módulo se ve como el resto sin copiar la paleta: usa `var(--fg)`. */
const TOKENS_LIENZO = [
    '--fg', '--bg', '--dim', '--azul', '--amarillo', '--verde', '--rojo', '--magenta', '--cian', '--violeta', '--negro',
    '--blanco', '--blanco-claro', '--bg-barra', '--linea', '--sel', '--hover', '--borde', '--texto', '--texto-tenue',
    '--acento', '--titulo', '--exito', '--atencion', '--peligro', '--agente', '--letra', '--tam', '--peso', '--alto',
    '--e-1', '--e-2', '--h-1', '--h-2', '--pantalla-margen', '--pantalla-barra-fondo',
    // la fila de una lista y la barra de una pantalla (componentes/item.ts, pantalla.ts), con la densidad que se ve: una lista
    // de un lienzo tiene el alto de una fila de telar (en el celular, el del dedo)
    '--item-alto', '--item-pad-x', '--item-fondo-hover', '--item-fondo-activa', '--pantalla-vista-si',
    // y el alto de sus barras, y el blanco táctil, para lo que el lienzo dibuja aparte: en el teléfono, toda fila y toda
    // barra mide --tactil (docs/propuestas/movil-barras.md); en el escritorio, lo de siempre
    '--pantalla-barra-alto', '--barra-pad-y', '--tactil', '--barra-tactil-alto',
];

/** Los tokens, como una regla que gana a la que traiga el lienzo (`:root:root` pesa más que su `:root`); con `mas`, también
 *  esos (los que usa la hoja de los componentes). */
function tokensLienzo(mas: readonly string[] = []): string {
    // del cuerpo, no de la raíz: en el teléfono (body.angosto) las medidas son las del dedo (densidades.css); en el
    // escritorio, el cuerpo hereda las de la raíz tal cual
    const cs = getComputedStyle(document.body ?? document.documentElement), raiz = getComputedStyle(document.documentElement);
    const decl = [...new Set([...TOKENS_LIENZO, ...mas])].map(k => [k, cs.getPropertyValue(k).trim() || raiz.getPropertyValue(k).trim()]).filter(([, v]) => v && !/[<>{};]/.test(v))
        .map(([k, v]) => `${k}:${v}`).join(';');
    return `<style>:root:root{${decl}}</style>`;
}

/** Los componentes de la página para un lienzo que los pide (`"componentes": true`: src/lienzo/componentes.ts): su
 *  código, su hoja y los tokens que usa su hoja (los que se le pasan, con el valor del tema que se ve). */
export interface KitLienzo { js: string; css: string; tokens: string[] }

/** Cómo se leen: lo que empaquetó scripts/navegador.mjs, servido con la página. Las pruebas lo cambian. */
export const kitLienzo = {
    async leer(): Promise<KitLienzo | undefined> {
        try {
            const [js, css] = await Promise.all(['js', 'css'].map(async x => {
                const r = await fetch(`/estatico/lienzo-componentes.${x}`);
                if (!r.ok) throw new Error(`lienzo-componentes.${x}: ${r.status}`);
                return await r.text();
            }));
            return armarKit(js, css);
        } catch { return undefined; }
    },
};

/** El juego, listo para ir en línea: sin nada que cierre su `<script>` o su `<style>` antes de tiempo, y con los tokens
 *  que nombra su hoja. */
export function armarKit(js: string, css: string): KitLienzo {
    const tokens = [...new Set([...css.matchAll(/var\((--[a-z0-9-]+)/gi)].map(m => m[1]))];
    return { js: js.replace(/<\/(script)/gi, '<\\/$1'), css: css.replace(/<\/(style)/gi, '<\\/$1'), tokens };
}

/** El alto de un lienzo o un marco: píxeles, o «lleno» (lo que queda del panel, por la clase). */
function estiloAlto(alto: number | 'lleno' | undefined): string {
    return alto === 'lleno' ? '' : ` style="height:${Math.round(alto ?? 240)}px"`;
}

/** Una página servida dentro del panel. Su sandbox le deja su propio origen (necesita sus
 *  cookies y su almacenamiento), pero no alcanzar el panel: es otro origen. */
function htmlMarco(m: cli.JsonMarco): string {
    return `<iframe class="lienzo${m.alto === 'lleno' ? ' lleno' : ''}" src="${esc(m.url)}"`
        + ` sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads"${estiloAlto(m.alto)}></iframe>`;
}

export class Paginas {
    /** la página y la memoria de cada lienzo, por ruta (ver `precargar`) */
    private readonly lienzos = new Map<string, string>();
    /** las memorias de los lienzos pintados: una llave al azar por lienzo → el archivo que declaró
     *  su página. El lienzo solo escribe ese archivo, y lo nombra con la llave, nunca con una ruta. */
    private readonly memorias = new Map<string, string>();
    /** de dónde es cada lienzo pintado («bloque:gantt», «app:x»), por su llave: lo que pide lo pide en nombre de eso */
    private readonly origenes = new Map<string, string>();
    /** el ítem en que se pidió abrir un lienzo (el chat de una ventana de foco: `darItem`), por su origen, y hasta cuándo
     *  vale: el lienzo que se pinte antes lo recibe en `window.lienzo.item` */
    private readonly items = new Map<string, { item: string; hasta: number }>();
    /** los lienzos que se abrieron con el atajo de su pestaña (⌥W) y todavía no se pintan, por su origen, y hasta cuándo
     *  vale: el que se pinte antes lo sabe por `window.lienzo.atajo` (`esperarAtajo`) */
    private readonly atajos = new Map<string, number>();
    /** los componentes para los lienzos que los piden: se leen la primera vez que uno los pide, y quedan */
    private kit?: Promise<KitLienzo | undefined>;
    private kitLeido?: KitLienzo;

    /** Que el lienzo de ese origen («bloque:whatsapp») se abra en un ítem suyo: el que ya está pintado lo recibe al tiro
     *  (el evento `lienzo-item` en su `window`), y el que se pinte en los próximos segundos, en `window.lienzo.item`. */
    darItem(origen: string, item: string, doc: Document = document): void {
        this.items.set(origen, { item, hasta: Date.now() + 15000 });
        for (const f of doc.querySelectorAll<HTMLIFrameElement>('iframe.lienzo[data-origen]')) {
            if (f.dataset.origen === origen) f.contentWindow?.postMessage({ lienzo: 'item', item }, '*');
        }
    }

    /** La página y la memoria de los lienzos de una página, leídas del disco (o de la API, en el navegador)
     *  antes de dibujarla: el HTML se arma sin esperar. */
    async precargar(bloques: cli.JsonPagina['bloques'] | undefined): Promise<void> {
        // la memoria puede no estar todavía (el lienzo no ha guardado nada): se pregunta si hay, sin que falte sea un error
        const rutas = (bloques ?? []).flatMap(b => b.lienzo ? [[b.lienzo.archivo, false], ...(b.lienzo.memoria ? [[b.lienzo.memoria, true]] : [])] as [string, boolean][] : []);
        // los componentes, si un lienzo los pide: una vez (si no se pudieron leer, se vuelve a probar con la próxima página)
        const conKit = (bloques ?? []).some(b => b.lienzo?.componentes === true) && !this.kitLeido;
        if (conKit) this.kit ??= kitLienzo.leer();
        await Promise.all([...rutas.map(async ([r, siHay]) => {
            const t = await (siHay ? disco().leerSiHay(r) : disco().leer(r));
            if (t !== undefined) this.lienzos.set(r, t); else this.lienzos.delete(r);
        }), conKit ? this.kit!.then(k => { this.kitLeido = k; if (!k) this.kit = undefined; }) : undefined]);
    }

    /** Los bloques de una página, en HTML. */
    html(bloques: cli.JsonPagina['bloques'], origen = ''): string[] {
        const h: string[] = [];
        this.memorias.clear();   // los iframes de antes se reemplazan: sus llaves ya no valen
        bloques.forEach((b, i) => {
            if (b.lienzo) h.push(this.lienzo(b.lienzo, origen));
            if (b.marco) h.push(htmlMarco(b.marco));
            if (b.destacado) h.push(`<div class="prop" style="--c: var(--${esc(b.color ?? 'azul')})">`);
            if (b.titulo) h.push(`<h2>${esc(b.titulo)}</h2>`);
            else if (i > 0 && !b.destacado) h.push('<div class="sep-pag"></div>');
            if (b.texto) h.push(`<div class="md-pag">${mdSimple(b.texto)}</div>`);
            for (const x of b.items ?? []) {
                const clic = x.conversacion ? ` data-accion="conversacion" data-valor="${esc(x.conversacion)}"`
                    : x.hilo ? ` data-accion="ir" data-valor="${esc(x.hilo)}"`
                    : x.enlace ? ` data-accion="abrir-enlace" data-valor="${esc(x.enlace)}"` : '';
                const fecha = x.fecha ? x.fecha.slice(0, 16).replace('T', ' ').replace(' 00:00', '') : '';
                h.push(`<div class="item-pag${clic ? ' clic' : ''}"${clic}`
                    + ` title="${esc(x.conversacion ? 'clic: leer la conversación entera' : x.hilo ? `clic: ir a «${x.hilo}»` : x.enlace ? `clic: abrir ${x.enlace}` : '')}">`
                    + `<div class="fila"><b>${esc(x.titulo)}</b><span class="der dim">${esc(fecha)}</span></div>`
                    + (x.texto ? `<div class="texto-pag">${mdSimple(x.texto)}</div>` : '') + '</div>');
            }
            if (b.destacado) h.push('</div>');
        });
        return h;
    }

    /** Que el lienzo de ese origen sepa que lo abrió el atajo de su pestaña (⌥W), para dejar el foco donde se sigue (el
     *  campo de escribir del chat). Dos pasos, porque la pestaña puede no estar pintada: `esperarAtajo` antes de mostrarla
     *  (el que se pinte en los próximos segundos lo recibe en `window.lienzo.atajo`), y `darAtajo` ya a la vista: el
     *  iframe toma el foco de la página (si no, el lienzo no puede darle el foco a un campo suyo) y el lienzo recibe el
     *  evento `lienzo-atajo` en su `window`. Le puede llegar dos veces (al pintarse y como evento): lo que haga, que dé
     *  lo mismo. */
    esperarAtajo(origen: string): void { this.atajos.set(origen, Date.now() + 15000); }
    darAtajo(origen: string, doc: Document = document): void {
        for (const f of doc.querySelectorAll<HTMLIFrameElement>('iframe.lienzo[data-origen]')) {
            if (f.dataset.origen !== origen) continue;
            f.focus();
            f.contentWindow?.postMessage({ lienzo: 'atajo' }, '*');
        }
    }

    /** Un lienzo va como `srcdoc`: su página la lee la API (es un archivo del repositorio), no se sirve. Como
     *  srcdoc no tiene query string, un script previo deja los params en la URL (`about:srcdoc?…`) y en
     *  `window.lienzo`. El sandbox sin allow-same-origin deja correr sus scripts sin alcanzar la página, y su
     *  política de contenido (POLITICA_LIENZO), sin red: lo que promete docs/contratos.md. Con `componentes`, además, los
     *  de la página (KitLienzo), en línea. */
    lienzo(l: cli.JsonLienzo, origen = ''): string {
        // lo que necesita (su página y su memoria) se leyó antes, al llegar la página (precargar)
        let doc = this.lienzos.get(l.archivo);
        if (doc === undefined) return `<div class="fila falla">no pude leer ${esc(l.archivo)}</div>`;
        const params: Record<string, string> = {};
        for (const [k, v] of Object.entries(l.params ?? {})) params[k] = String(v);
        const pedido = origen ? this.items.get(origen) : undefined;
        if (pedido) { this.items.delete(origen); if (pedido.hasta > Date.now()) params.item = pedido.item; }
        const atajo = origen ? this.atajos.get(origen) : undefined;
        if (atajo !== undefined) { this.atajos.delete(origen); if (atajo > Date.now()) params.atajo = '1'; }
        const datos = JSON.stringify(params).replace(/</g, '\\u003c');
        // con `memoria`, el lienzo recibe lo que guardó la vez anterior y una función para guardar:
        // el iframe no tiene almacenamiento propio (sandbox sin allow-same-origin)
        let memoria = '';
        // la llave nombra a este lienzo en lo que manda: su memoria, y lo que pide (`pedir`)
        const llave = llaveAlAzar();
        if (origen) this.origenes.set(llave, origen);
        // `pedir(orden, datos)`: que telar haga algo por él (cambiar una fecha). Devuelve una promesa con lo que quedó, o
        // falla con el porqué; la página pregunta a la persona la primera vez (telar.servicios.lienzos)
        const pedir = !origen ? '' : `var n=0,esperan={};window.addEventListener('message',function(e){var d=e.data;`
            + `if(!d||d.lienzo!=='respuesta'||!esperan[d.id])return;var p=esperan[d.id];delete esperan[d.id];`
            // un error trae, si telar lo dijo, su código y lo que acompaña (un 409: lo que dice ahora y la versión)
            + `if(d.ok)p[0](d.datos);else{var x=new Error(d.error||'no se pudo');if(d.codigo)x.codigo=d.codigo;if(d.cuerpo)x.cuerpo=d.cuerpo;p[1](x)}});`
            + `window.lienzo.pedir=function(orden,datos){return new Promise(function(si,no){var id=String(++n);esperan[id]=[si,no];`
            + `parent.postMessage({lienzo:'pedir',llave:${JSON.stringify(llave)},id:id,orden:orden,datos:datos},'*')})};`
            // `aviso(texto)`: lo nuevo que muestra («3 chats sin leer»), al día mientras se ve: el punto de su fila
            + `window.lienzo.aviso=function(t){parent.postMessage({lienzo:'aviso',llave:${JSON.stringify(llave)},datos:String(t||'')},'*')};`
            // `item`: en qué abrirse (un chat), si lo pidió la página (la ventana de un módulo: «abrir el chat»); el que llega
            // con el lienzo ya pintado, como el evento `lienzo-item`
            + `window.lienzo.item=p.item||'';window.addEventListener('message',function(e){var d=e.data;`
            + `if(e.source!==parent||!d||d.lienzo!=='item')return;window.lienzo.item=String(d.item||'');`
            + `window.dispatchEvent(new CustomEvent('lienzo-item',{detail:window.lienzo.item}))});`
            // `atajo`: si lo abrió el atajo de su pestaña (⌥W); con el lienzo ya pintado, el evento `lienzo-atajo`
            + `window.lienzo.atajo=!!p.atajo;window.addEventListener('message',function(e){var d=e.data;`
            + `if(e.source!==parent||!d||d.lienzo!=='atajo')return;window.lienzo.atajo=true;`
            + `window.dispatchEvent(new CustomEvent('lienzo-atajo'))});`;
        if (l.memoria) {
            this.memorias.set(llave, l.memoria);
            let leida = 'null';
            try { const t = this.lienzos.get(l.memoria); if (t !== undefined) { JSON.parse(t); leida = t; } } catch { /* todavía no guardó nada */ }
            memoria = `window.lienzo.memoria=${leida.replace(/</g, '\\u003c')};window.lienzo.guardar=function(d){`
                + `parent.postMessage({lienzo:'guardar',llave:${JSON.stringify(llave)},datos:JSON.stringify(d)},'*')};`;
        }
        // con `componentes`, los de la página (src/lienzo/componentes.ts): su hoja antes que la del lienzo, los tokens que usa,
        // y su código después de `window.lienzo`, que lo deja en `window.lienzo.componentes`. Si no se pudieron leer, el
        // lienzo no los recibe y dibuja lo suyo, como en un telar sin esto
        const kit = l.componentes === true ? this.kitLeido : undefined;
        const previo = `<meta http-equiv="Content-Security-Policy" content="${POLITICA_LIENZO}">${tokensLienzo(kit?.tokens)}`
            + (kit ? `<style>${kit.css}</style>` : '')
            // en el teléfono, el lienzo también es angosto: las reglas `.angosto` de los componentes (el buscador con su lupa,
            // los filtros en una fila) valen adentro
            + `<script>(function(){var p=${datos};window.lienzo={params:p};${memoria}${pedir}`
            + (document.body?.classList.contains('angosto') ? `document.documentElement.classList.add('angosto');` : '')
            + `var q=new URLSearchParams(p).toString();`
            + `if(q){try{history.replaceState(null,'','about:srcdoc?'+q)}catch(e){}}})()</script>`
            + (kit ? `<script>${kit.js}</script>` : '');
        doc = previo + doc;
        return `<iframe class="lienzo${l.alto === 'lleno' ? ' lleno' : ''}" sandbox="allow-scripts"${origen ? ` data-origen="${esc(origen)}"` : ''} srcdoc="${esc(doc)}"${estiloAlto(l.alto)}></iframe>`;
    }

    /** De dónde es un lienzo pintado («bloque:gantt»), por su llave; "" si no se sabe. */
    origenDe(llave: string): string { return this.origenes.get(llave) ?? ''; }

    /** Lo que un lienzo pide guardar (`window.lienzo.guardar`), en el archivo que declaró su página: solo el de su
     *  llave, y si es JSON. Se escribe entero (temporal y rename): un corte a medias no deja un JSON roto que el
     *  lienzo no pueda leer. */
    /** Lo que pide un lienzo (`window.lienzo.pedir`), en nombre de su origen: se lo pide a telar y, si telar dice que
     *  falta el permiso, le pregunta a la persona (siempre, esta vez, no) y vuelve a pedir. Devuelve la respuesta para
     *  el lienzo. */
    async pedir(llave: string, orden: string, datos: unknown): Promise<{ ok: boolean; datos?: unknown; error?: string; codigo?: number; cuerpo?: Record<string, unknown> }> {
        const origen = this.origenes.get(llave);
        if (!origen) return { ok: false, error: 'este lienzo no puede pedir órdenes' };
        let r = await cli.lienzoPedir(origen, orden, datos);
        const permiso = r.cuerpo?.permiso as { modulo: string; orden: string; descripcion: string; decision: string; direccion?: string } | undefined;
        if (!r.datos && permiso && permiso.decision !== 'negado') {
            // una decisión, en su forma común (la de `concesion:<módulo>/<orden>` en `telar esperas`): la pregunta, sus
            // opciones (dejarlo, no dejarlo) y lo que destraba; se contesta con el verbo de todas (`contestar`). Si la
            // persona no contesta aquí, queda esperando en Táctica. «Solo esta vez» es dejarlo y olvidarlo después
            const direccion = permiso.direccion || `concesion:${permiso.modulo}/${permiso.orden}`;
            const eleccion = await ui.aviso(`«${permiso.modulo}» pide ${permiso.descripcion}`, 'Dejarlo', 'Solo esta vez', 'No dejarlo',
                // el foco en «cancelar»: la caja sale sola, a veces mientras se escribe, y un ⏎ no concede nada
                { detalle: `Destraba: su página hace lo que pidió. Dejarlo queda anotado; se revoca con: telar modulos permisos ${permiso.modulo} --quitar ${permiso.orden}`, foco: 'cancelar' });
            if (eleccion === 'Dejarlo' || eleccion === 'Solo esta vez') {
                await cli.contestar(direccion, { opcion: 'concedido' });
                r = await cli.lienzoPedir(origen, orden, datos);
                if (eleccion === 'Solo esta vez') void cli.conceder(permiso.modulo, permiso.orden, 'olvidar');
            } else if (eleccion === 'No dejarlo') {
                await cli.contestar(direccion, { opcion: 'negado' });
            }
        }
        return r.datos ? { ok: true, datos: r.datos.datos }
            : { ok: false, error: r.error ?? 'no se pudo', ...(r.estado ? { codigo: r.estado } : {}), ...(r.cuerpo ? { cuerpo: r.cuerpo } : {}) };
    }

    guardar(llave: string, datos: string): void {
        const ruta = this.memorias.get(llave);
        if (!ruta || datos.length > 4_000_000) return;
        try { JSON.parse(datos); } catch { return; }
        // sin permiso o sin disco: el lienzo sigue, sin memoria
        void disco().escribir(ruta, datos).then(ok => { if (ok) this.lienzos.set(ruta, datos); });
    }
}
