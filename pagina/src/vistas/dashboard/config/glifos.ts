// Los glifos de risografía (web/glifos), todo lo que se puede cambiar, en dos partes:
//
//   - lo del modo puesto: si hay glifos, qué estilo usa, si la barra lleva glifos y dónde va el campo en cada pantalla,
//     con su intensidad. Son ajustes del modo (web/modos.ts): un cambio vale hasta cambiar de modo, y «guardar en este
//     modo» lo escribe en `[modos.<n>]`.
//   - el estilo: las tintas, la forma y el movimiento del campo, su vida, el gesto de cada pieza, el glifo de cada hilo
//     y sus estados (`[glifos.<estilo>]`, telar.glifos). Se afina con los controles y se ve al tiro, en la vista previa
//     y en la página; «guardar el estilo» lo escribe.

import { nuevo as botonNuevo } from '../../../componentes/acciones';
import { pieBotones } from '../../../componentes/boton';
import { elegirUna } from '../../../componentes/elegir-una';
import { item } from '../../../componentes/item';
import { secciones } from '../../../componentes/seccion';
import { siNo } from '../../../componentes/si-no';
import { esc } from '../../../estilo';
import * as glifos from '../../../web/glifos';
import * as modos from '../../../web/modos';
import * as ui from '../../../web/ui';
import type { MensajeDia } from '../vista';
import { camposDeConfig } from './campos-config';
import { grupo, subgrupo } from './grupos';
import { nota, type FabricaSeccion } from './seccion';
import { C, I } from '../../../web/iconos';

const { estilo } = glifos;

/** Las claves de los ajustes del modo que son de los glifos. */
const DEL_MODO = ['glifos', 'estilo', 'iconos', 'campo'];
const ESTADOS: [glifos.Estado, string, string][] = [['trabajando', 'trabajando', 'azul'], ['espera', 'te pide algo', 'amarillo'],
    ['decision', 'una decisión', 'amarillo'], ['escrito', 'escrito sin mandar', 'amarillo'],
    ['termino', 'terminó', 'verde'], ['visto', 'ya visto', 'dim'], ['ninguna', 'sin atención', 'dim']];
const LUGARES: glifos.Lugar[] = ['nada', 'banda', 'fondo'];

/** `campo` partido por pantalla: «ahora=banda, *=fondo 0.15» → {ahora: {banda, 1}, '*': {fondo, .15}}. */
function partir(texto: string): Map<string, glifos.Ubicacion> {
    const m = new Map<string, glifos.Ubicacion>();
    for (const parte of texto.split(',')) {
        const x = /^\s*([^=\s]+)\s*=\s*(banda|fondo|nada)(?:\s+([\d.]+))?\s*$/.exec(parte);
        if (x) m.set(x[1], { lugar: x[2] as glifos.Lugar, intensidad: Number(x[3] ?? (x[2] === 'fondo' ? .15 : 1)) });
    }
    return m;
}
function juntar(m: Map<string, glifos.Ubicacion>): string {
    const conComodin = m.has('*') && m.get('*')!.lugar !== 'nada';
    return [...m].filter(([k, u]) => u.lugar !== 'nada' || (k !== '*' && conComodin))
        .map(([k, u]) => `${k}=${u.lugar}${u.lugar !== 'nada' && u.intensidad !== (u.lugar === 'fondo' ? .15 : 1) ? ` ${u.intensidad}` : ''}`).join(', ');
}

/** Cuántos decimales muestra un rango con ese paso. */
const decimales = (paso: number) => (paso >= 1 ? 0 : paso >= .1 ? 1 : 2);

export const glifosSeccion: FabricaSeccion = ctx => {
    const pintarSiSeVe = () => { if (ctx.seVe('glifos')) seccion.pintar(); };
    modos.alCambiar(pintarSiSeVe);
    /** el nombre de muestra de la vista previa: el de un hilo cualquiera da su glifo */
    let muestra = 'telar';
    /** el estilo que se afina: el del modo puesto, salvo que se elija otro */
    let afinando = '';
    const cual = () => (afinando && estilo.lista().includes(afinando) ? afinando : estilo.puesto());

    /** Lo que se elige de una lista (la paleta, el gesto de una pieza): un campo, que la abre. Se prueba, como los rangos. */
    const campos = camposDeConfig({
        get direccion() { return `config:glifos/${cual()}`; }, titulo: 'el estilo de los glifos', seVe: () => ctx.seVe('glifos'), pintar: () => seccion.pintar(),
        declarados: () => Object.fromEntries(estilo.parametros().filter(p => p.opciones).map(p => [p.clave, {
            editable: { tipo: 'lista' as const, nombre: p.nombre, ayuda: p.ayuda, valores: (p.opciones ?? []).map(o => ({ valor: o, nombre: o })) },
            valor: () => String(estilo.valores(cual())[p.clave] ?? p.base),
            guardar: async v => { estilo.probar(cual(), p.clave, v); return ''; } }])),
    });

    /** Lo de los glifos que se cambió a mano en el modo puesto (el resto de sus cambios, ⚙ modos). */
    const cambiados = () => Object.keys(modos.cambiosAMano()).filter(k => DEL_MODO.includes(k));

    /** Una cosa por fila: su nombre, sus opciones y, si se ajusta, su rango con lo que vale. */
    const fila = (nombre: string, opciones: string, rango = '', clase = '') => `<span class="${clase}">${esc(nombre)}</span>${opciones}${rango || '<span></span><span></span>'}`;

    const delModo = (): string => {
        const m = modos.puesto();
        const prendidos = glifos.prendidos();
        const n = cambiados().length;
        const filas = () => {
            const h = [item({ tituloHtml: siNo({ si: prendidos, texto: 'glifos', accion: 'gl-modo', valor: `glifos=${prendidos ? 'no' : 'si'}`,
                ayuda: prendidos ? 'un clic los apaga: la página como siempre' : 'un clic los prende' }) })];
            if (n) h.push(nota(`<span class="tono-atencion">${n === 1 ? 'Un cambio' : `${n} cambios`} en «${esc(m.nombre)}», hasta cambiar de modo.</span>`));
            if (!prendidos) {
                h.push(nota('Apagados: ni campo ni glifos en la barra. El estilo, abajo, se puede afinar igual, y se ve en la vista previa.'));
                return h.join('');
            }
            h.push('<div class="gl-pantallas">', fila('íconos de los hilos', elegirUna({ nombre: 'íconos de los hilos', accion: 'gl-modo',
                elegida: `iconos=${modos.valor('iconos') === 'glifos' ? 'glifos' : 'simbolos'}`, opciones: [{ valor: 'iconos=simbolos', texto: 'símbolos', ayuda: 'los de siempre' },
                    { valor: 'iconos=glifos', texto: 'glifos', ayuda: 'el glifo de cada hilo, con su estado; y su sello en la ficha' }] })),
            fila('estilo', elegirUna({ nombre: 'estilo', accion: 'gl-modo', elegida: `estilo=${estilo.puesto()}`, opciones: estilo.lista().map(e => ({ valor: `estilo=${e}`, texto: e })) })), '</div>');
            // el campo, pantalla por pantalla: dónde va y con qué intensidad
            const puestas = partir(String(modos.valor('campo') ?? ''));
            const comodin = puestas.get('*');
            const pantallas: [string, string][] = [...ctx.dashboard.pestanas().map(p => [p.clave, p.nombre] as [string, string]),
                ['config', 'configuración'], ['conversacion', 'conversación de un hilo'], ['lectura', 'lectura de un hilo'], ['*', 'las demás']];
            h.push(subgrupo({ clave: 'glifos:pantallas', titulo: 'el campo, por pantalla', ayuda: 'una banda arriba, detrás de todo, o nada; y su intensidad', filas: () => '<div class="gl-pantallas">'
                + pantallas.map(([clave, nombre]) => {
                    const propio = puestas.get(clave);
                    const u = propio ?? (clave === '*' ? undefined : comodin) ?? { lugar: 'nada' as glifos.Lugar, intensidad: 1 };
                    const heredado = !propio && clave !== '*' && !!comodin;
                    return fila(`${nombre}${heredado ? ' · como las demás' : ''}`,
                        elegirUna({ nombre: `el campo en ${nombre}`, accion: 'gl-campo', elegida: `${clave}=${u.lugar}`, opciones: LUGARES.map(l => ({ valor: `${clave}=${l}`, texto: l })) }),
                        u.lugar === 'nada' ? '' : `<input type="range" min="0.05" max="1" step="0.01" value="${u.intensidad}" data-pantalla="${esc(clave)}" title="intensidad">`
                            + `<output>${u.intensidad.toFixed(2)}</output>`, heredado ? 'dim' : '');
                }).join('') + '</div>' }));
            return h.join('');
        };
        return grupo({ clave: 'glifos:modo', titulo: `en el modo «${m.nombre}»`, ayuda: 'cada modo dice lo suyo; el modo se elige con su ícono, arriba', filas,
            acciones: n ? [{ accion: 'gl-modo-descartar', icono: I.deshacer, ayuda: 'descartar: volver a lo que dice el modo' },
                { accion: 'gl-modo-guardar', icono: I.guardar, tono: 'atencion', ayuda: 'guardar en este modo: dejarlos escritos' }] : [] });
    };

    const delEstilo = (): string => {
        const e = cual();
        const vs = estilo.valores(e);
        const ps = estilo.parametros();
        const rango = (p: ReturnType<typeof estilo.parametros>[number]) => {
            const v = vs[p.clave] ?? p.base;
            return `<label for="gl-${p.clave}" class="${v !== p.base ? 'cambiado' : ''}" title="${esc(p.ayuda)}">${esc(p.nombre)}</label>`
                + `<input id="gl-${p.clave}" type="range" min="${p.minimo}" max="${p.maximo}" step="${p.paso}" value="${v}" data-param="${p.clave}">`
                + `<output>${Number(v).toFixed(decimales(p.paso ?? .01))}</output>`;
        };
        const deGrupo = (g: string) => {
            const suyos = ps.filter(p => p.grupo === g), listas = suyos.filter(p => p.opciones).map(p => p.clave), rangos = suyos.filter(p => !p.opciones);
            return subgrupo({ clave: `glifos:${g}`, titulo: g, ayuda: `${g}, en el estilo «${e}»`,
                filas: () => (listas.length ? campos.filas(listas) : '') + (rangos.length ? `<div class="gl-params">${rangos.map(rango).join('')}</div>` : '') });
        };
        return grupo({ clave: 'glifos:estilo', titulo: `estilo «${e}»`, ayuda: `${e === estilo.puesto() ? 'el del modo puesto' : 'no es el del modo puesto'}; lo que mueves se ve al tiro`,
            acciones: [{ accion: 'gl-menu', icono: I.menu, ayuda: 'lo que se puede hacer con este estilo' }],
            nuevo: botonNuevo({ accion: 'gl-nuevo' }, 'otro estilo, con estos valores'),
            filas: () => (estilo.lista().length > 1 ? elegirUna({ nombre: 'el estilo que se afina', accion: 'gl-afinar', elegida: e, opciones: estilo.lista().map(x => ({ valor: x, texto: x })) }) : '')
                // la vista previa: un trozo del campo y el glifo de un nombre en cada estado
                + '<div class="gl-previa"><canvas id="gl-campo" aria-hidden="true"></canvas><div class="gl-estados">'
                + ESTADOS.map(([est, nombre, color]) => `<div>${glifos.htmlHilo(muestra, est, 38, e)}<span class="${color}">${esc(nombre)}</span></div>`).join('')
                + `</div><div class="fila dim">el glifo de <input id="gl-muestra" type="text" value="${esc(muestra)}" spellcheck="false" autocomplete="off" title="el nombre de un hilo: su glifo">`
                + `</div></div><div id="gl-estado">${estadoDelEstilo(estilo.enBorrador() === e)}</div>`
                + ([...new Set(ps.map(p => p.grupo))].map(deGrupo).join('') || nota('leyendo los parámetros…')) });
    };

    /** Si el estilo está afinado sin guardar, se dice, con qué hacer: nada, si está como está escrito. */
    const estadoDelEstilo = (borrador: boolean) => !borrador ? '' : pieBotones([
        { texto: 'guardar el estilo', accion: 'gl-guardar', icono: I.guardar, ayuda: 'escribirlo en la configuración' },
        { texto: 'descartar', accion: 'gl-descartar', icono: I.deshacer, tono: 'callado', ayuda: 'volver a como está escrito' }],
    { izq: '<span class="gl-afinado">afinado, sin guardar</span>' });

    /** Lo que no son clics: los rangos y el nombre de muestra. */
    const atar = () => {
        const raiz = document.querySelector<HTMLElement>('.v-dia .config-lista');
        if (!raiz) return;
        const cv = raiz.querySelector<HTMLCanvasElement>('#gl-campo');
        if (cv) glifos.muestra(cv, cual());
        glifos.pintarEn(raiz);
        for (const inp of raiz.querySelectorAll<HTMLInputElement>('input[data-param]')) {
            const p = estilo.parametros().find(x => x.clave === inp.dataset.param);
            if (!p) continue;
            const salida = inp.nextElementSibling;
            inp.addEventListener('input', () => {
                const v = Number(inp.value);
                if (salida?.tagName === 'OUTPUT') salida.textContent = v.toFixed(decimales(p.paso ?? .01));
                estilo.probar(cual(), p.clave, v);
                // sin repintar la sección (se perdería el control que se arrastra): solo lo que dice su estado y la marca
                const fila = raiz.querySelector('#gl-estado');
                if (fila && !fila.firstChild) fila.innerHTML = estadoDelEstilo(true);
                inp.previousElementSibling?.classList.toggle('cambiado', v !== p.base);
            });
        }
        // la intensidad del campo de una pantalla: se cambia al soltar (repinta la sección)
        for (const inp of raiz.querySelectorAll<HTMLInputElement>('input[data-pantalla]')) {
            inp.addEventListener('input', () => { const o = inp.nextElementSibling; if (o) o.textContent = Number(inp.value).toFixed(2); });
            inp.addEventListener('change', () => {
                const m = partir(String(modos.valor('campo') ?? ''));
                const clave = inp.dataset.pantalla ?? '';
                const u = m.get(clave) ?? m.get('*');
                if (!u) return;
                m.set(clave, { lugar: u.lugar, intensidad: Number(inp.value) });
                modos.poner('campo', juntar(m));
            });
        }
        const nombre = raiz.querySelector<HTMLInputElement>('#gl-muestra');
        nombre?.addEventListener('change', () => {
            muestra = nombre.value.trim() || 'telar';
            for (const c of raiz.querySelectorAll<HTMLCanvasElement>('.gl-estados canvas')) c.dataset.nombre = muestra;
            glifos.pintarEn(raiz);
        });
    };

    const borrar = async (e: string) => {
        if (await ui.aviso(`¿Borrar el estilo «${e}»? Los modos que lo usen vuelven a «base».`, 'Borrar', { destruye: true }) !== 'Borrar') return;
        const error = await estilo.borrar(e);
        if (error) void ui.falla(`telar: no se pudo: ${error}`);
        afinando = '';
        pintarSiSeVe();
    };

    const seccion = {
        clave: 'glifos',
        nombre: 'glifos',
        ayuda: 'los glifos de risografía: si hay, dónde va el campo, y su estilo (tintas, vida, gestos, el glifo de cada hilo)',
        abrir: async () => { seccion.pintar(); await estilo.leer(true); pintarSiSeVe(); },
        pintar(): void {
            campos.usar();
            ctx.pintar([secciones([delModo(), delEstilo()])]);
            campos.enfocar();
            atar();
        },
        async accion(accion: string, valor: string, msg?: MensajeDia): Promise<boolean> {
            switch (accion) {
                case 'gl-modo': {
                    const [k, v] = valor.split('=');
                    if (k && v !== undefined) modos.poner(k, v);
                    return true;
                }
                case 'gl-campo': {
                    const [clave, lugar] = valor.split('=');
                    const m = partir(String(modos.valor('campo') ?? ''));
                    const antes = m.get(clave);
                    m.set(clave, { lugar: lugar as glifos.Lugar, intensidad: antes && antes.lugar === lugar ? antes.intensidad : lugar === 'fondo' ? .15 : 1 });
                    modos.poner('campo', juntar(m));
                    return true;
                }
                case 'gl-modo-guardar': {
                    const error = await modos.guardarCambios();
                    if (error) void ui.falla(`telar: no se pudo: ${error}`);
                    else void ui.estado(`telar: guardado en «${modos.puesto().nombre}»`, 4000);
                    return true;
                }
                case 'gl-modo-descartar': modos.cambiar(modos.puesto().clave); return true;
                case 'gl-afinar': afinando = valor; pintarSiSeVe(); return true;
                case 'gl-guardar': {
                    const error = await estilo.guardar(cual());
                    if (error) void ui.falla(`telar: no se pudo: ${error}`);
                    else void ui.estado(`telar: estilo «${cual()}» guardado`, 4000);
                    pintarSiSeVe();
                    return true;
                }
                case 'gl-descartar': estilo.descartar(); pintarSiSeVe(); return true;
                case 'gl-menu': {
                    const e = await ui.menu([
                        { label: 'los valores de fábrica', description: 'se ve al tiro; guardar lo deja', icono: I.deshacer, color: C.cambiar, como: 'fabrica' },
                        ...cual() !== 'base' ? [{ label: 'borrarlo…', description: `quitar [glifos.${cual()}]`, icono: I.descartar, color: C.quitar, como: 'borrar' }] : [],
                    ], msg?.donde, `estilo «${cual()}»`);
                    if (e?.como === 'fabrica') { estilo.probarTodos(cual(), Object.fromEntries(estilo.parametros().map(p => [p.clave, p.base]))); pintarSiSeVe(); }
                    if (e?.como === 'borrar') await borrar(cual());
                    return true;
                }
                case 'gl-nuevo': {
                    const nombre = (await ui.campo({
                        titulo: 'Estilo nuevo', placeholder: 'tenue',
                        ayuda: `con los valores de «${cual()}». En minúsculas: letras, números y guiones. Un modo lo usa con «estilo».`,
                        validar: t => /^[a-z][a-z0-9-]{0,23}$/.test(t.trim()) ? undefined : 'en minúsculas: letras, números y guiones',
                    }))?.trim();
                    if (!nombre) return true;
                    const error = await estilo.guardar(cual(), nombre);
                    if (error) void ui.falla(`telar: no se pudo: ${error}`);
                    else { afinando = nombre; void ui.estado(`telar: estilo «${nombre}» guardado`, 4000); }
                    pintarSiSeVe();
                    return true;
                }
            }
            return false;
        },
    };
    return seccion;
};
