// Los módulos, en una página: arriba los disponibles que no tienes, abajo los instalados. Cada uno es una fila; un clic en
// ella abre lo demás. Instalados: su sí o no (encendido), y adentro lo que aporta, dónde está su carpeta, de dónde vino (su
// repositorio y versión, el catálogo, o «a mano»/«enlazado») y lo que pide; actualizarlo o quitarlo, en su ⋯. Disponibles: lo que hay en los catálogos (el oficial, el del equipo, otros), para buscar e instalar.
// Desde aquí se instala solo lo de un catálogo revisado o del equipo; uno sin revisar, desde la terminal. Un módulo
// con pantalla de configuración (`[configurar]`) la abre aquí mismo, con «‹ módulos» de vuelta (`modulos:<nombre>`).

import * as cli from '../../../cli';
import { barraBuscar } from '../../../componentes/buscador';
import { item, type Accion, type Pieza } from '../../../componentes/item';
import { secciones } from '../../../componentes/seccion';
import * as senales from '../../../componentes/senales';
import { siNo } from '../../../componentes/si-no';
import { esc } from '../../../estilo';
import * as ui from '../../../web/ui';
import type { MensajeDia } from '../vista';
import { grupo } from './grupos';
import { falla, LEYENDO, nota, type FabricaSeccion } from './seccion';
import { C, I } from '../../../web/iconos';

const CONFIANZA: Record<string, [string, string]> = {
    oficial: ['revisado', 'del catálogo de telar: lo revisó quien mantiene telar'],
    equipo: ['del equipo', 'del catálogo de tu equipo (.telar/catalogo.toml de su repositorio)'],
    'sin revisar': ['sin revisar', 'de un catálogo sin revisar o suelto: se instala desde la terminal, viendo lo que corre'],
};

export const modulos: FabricaSeccion = ctx => {
    let instalados: cli.JsonModuloInstalado[] | undefined;
    let disponibles: cli.JsonModuloDisponible[] | undefined;
    let problemas: string[] = [];
    let buscar = '';
    let error = '';
    let trabajando = '';
    /** los que se ven con su detalle: `<nombre>` de los instalados, `+<nombre>` de los por instalar */
    const abiertos = new Set<string>();
    /** la configuración de un módulo que se ve (su página, con su lienzo), en vez de la lista; la firma de lo pintado:
     *  el refresco de cada minuto no rehace su lienzo */
    let conf: { nombre: string; pagina?: cli.JsonPagina; error?: string; hora?: number } | undefined;
    let confPintada = '';

    const abrirConf = async (nombre: string) => {
        conf = { nombre };
        confPintada = '';
        seccion.pintar();
        const r = await cli.configurarModulo(nombre);
        await ctx.paginas.precargar(r.datos?.bloques);
        if (conf?.nombre !== nombre) return;
        conf = { nombre, pagina: r.datos, error: r.datos ? '' : (r.error ?? 'no contestó'), hora: Date.now() };
        if (ctx.seVe('modulos')) seccion.pintar();
    };

    const pintarConf = (c: NonNullable<typeof conf>) => {
        const firma = `${c.nombre}:${c.hora ?? 0}`;
        if (firma === confPintada && c.pagina) return;
        confPintada = firma;
        const m = instalados?.find(x => x.nombre === c.nombre) ?? ctx.config()?.modulos?.find(x => x.nombre === c.nombre);
        const conPestana = !!m?.aporta.includes('pestaña');
        ctx.pintar([item({ titulo: c.nombre, inicio: [{ icono: I.atras }], accion: 'mod-volver', ayuda: 'volver a los módulos', sufijo: [{ texto: c.pagina?.subtitulo || 'configuración', tono: 'tenue' }],
            fijas: conPestana ? [{ accion: 'bloque', icono: I.abrir, ayuda: 'ir a su pestaña del dashboard', datos: { valor: c.nombre } }] : [] }),
        ...c.pagina || c.error ? falla(c.error ?? '') : [LEYENDO],
        ...c.pagina ? ['<div class="config-pagina">', ...ctx.paginas.html(c.pagina.bloques, `config:${c.nombre}`), '</div>'] : []]);
    };

    /** `aMano`: lo pidió la persona, y lo que no se pudo se dice siempre (si no, que telar no responda lo dice la franja). */
    const leer = async (forzar = false, aMano = forzar) => {
        const [a, b] = await Promise.all([cli.modulosInstalados(), cli.modulosCatalogo(forzar)]);
        instalados = a.datos?.modulos ?? instalados;
        disponibles = b.datos?.disponibles ?? disponibles;
        problemas = b.datos?.problemas ?? [];
        error = a.datos ? '' : aMano ? a.error ?? 'no pude leer los módulos' : cli.motivo(a, 'no pude leer los módulos');
        if (ctx.seVe('modulos') && !conf) seccion.pintar();
        return a;
    };

    const hacer = async (accion: 'instalar' | 'actualizar' | 'activar' | 'desactivar' | 'quitar', nombre: string) => {
        trabajando = nombre;
        seccion.pintar();
        const r = await cli.modulosAccion(accion, nombre);
        trabajando = '';
        if (!r.datos) void ui.falla(`telar: no se pudo: ${r.error ?? 'sin respuesta'}`);
        else void ui.estado(`telar: ${(r.datos.salida || `${accion} ${nombre}`).split('\n')[0]}`, 5000);
        await ctx.releerConfig();
        await leer();
    };

    const instalar = async (x: cli.JsonModuloDisponible) => {
        const pide = x.permisos ? Object.entries(x.permisos).filter(([k, v]) => k !== 'otros' && v && (!Array.isArray(v) || v.length))
            .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`).join(' · ') : 'no dice';
        const si = await ui.aviso(`¿Instalar ${x.nombre} ${x.version} (${CONFIANZA[x.confianza]?.[0] ?? x.confianza})? `
            + `Lo que pide: ${pide || 'nada fuera de su carpeta'}. telar todavía no lo hace cumplir: corre con tus permisos.`, 'Instalar');
        if (si === 'Instalar') await hacer('instalar', x.nombre);
    };

    const quitar = async (nombre: string) => {
        const si = await ui.aviso(`¿Quitar ${nombre}? Se desanota y se borra la carpeta que bajó telar. Para dejarlo instalado sin usarlo, apágalo.`, 'Quitar', { destruye: true });
        if (si === 'Quitar') await hacer('quitar', nombre);
    };

    const origen = (m: cli.JsonModuloInstalado) => {
        if (m.a_mano) return 'a mano en la configuración';
        const de = m.catalogo ? `del catálogo ${m.catalogo}` : m.enlazado ? 'enlazado (una carpeta en desarrollo)' : 'suelto';
        const repo = m.fuente ? enlace(m.fuente) : '';
        return `${esc(de)}${repo ? ` · ${repo}` : ''}${m.ref || m.version ? ` @ ${esc(m.ref || m.version)}` : ''}${m.instalado ? ` · desde ${esc(m.instalado)}` : ''}`;
    };

    /** Lo que se sabe de un módulo y no cabe en su fila: una línea por cosa, las que tiene. */
    const detalle = (lineas: [string, string][]) => nota(lineas.filter(([, v]) => v).map(([k, v]) => `${k ? `${esc(k)}: ` : ''}${v}`).join('<br>'));
    const enlace = (url: string) => (/^https?:\/\//.test(url) ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a>` : esc(url));
    const marcaDe = (confianza: string | undefined) => (confianza ? CONFIANZA[confianza] ?? [confianza, ''] : undefined);

    const filaInstalado = (m: cli.JsonModuloInstalado) => {
        const abierto = abiertos.has(m.nombre), ocupado = trabajando === m.nombre;
        const marca = marcaDe(m.confianza);
        const fijas: Accion[] = ocupado ? [] : [
            ...m.nueva && m.activo && !m.a_mano ? [{ accion: 'mod-actualizar', icono: I.actualizar, tono: 'atencion' as const, ayuda: `actualizar a la ${m.nueva} del catálogo`, datos: { valor: m.nombre } }] : [],
            ...m.configurar && m.activo ? [{ accion: 'mod-configurar', icono: I.config, ayuda: 'su pantalla de configuración', datos: { valor: m.nombre } }] : [],
        ];
        // encendido o apagado, con su sí o no; el que se anotó a mano en la configuración se quita ahí: sin marca
        return item({ ...ocupado ? { titulo: m.nombre, inicio: [senales.viaja('trabajando')] }
            : m.a_mano ? { titulo: m.nombre, inicio: [null] }
            : { tituloHtml: siNo({ si: m.activo, texto: m.nombre, accion: m.activo ? 'mod-desactivar' : 'mod-activar', valor: m.nombre,
                ayuda: m.activo ? 'encendido · un clic lo apaga sin desinstalarlo' : 'apagado: no aporta nada · un clic lo enciende' }) },
        sufijo: [{ texto: m.descripcion, tono: 'tenue' }], apagada: !m.activo, accion: 'mod-ver', datos: { valor: m.nombre }, ayuda: `${m.descripcion || m.nombre} · clic: ${abierto ? 'cerrar' : 'de dónde vino y qué aporta'}`,
        ...marca && m.confianza === 'sin revisar' ? { aviso: { texto: marca[0], ayuda: marca[1], tono: 'atencion' as const } } : {},
        meta: { texto: m.version }, fijas,
        ...m.a_mano || ocupado ? {} : { menu: { accion: 'mod-menu', icono: I.menu, ayuda: `lo que se puede hacer con ${m.nombre}`, datos: { valor: m.nombre } } } })
            + (abierto ? detalle([['', esc(m.descripcion)], ['aporta', esc(m.aporta.join(', '))], ['carpeta', esc(m.carpeta)],
                ['origen', origen(m) + (marca && !m.a_mano ? ` · ${esc(marca[0])}` : '')], ['pide', esc(m.pide.join('; '))]]) : '');
    };

    const filaDisponible = (x: cli.JsonModuloDisponible) => {
        const abierto = abiertos.has(`+${x.nombre}`);
        const marca = marcaDe(x.confianza) ?? ['', ''];
        const sinRevisar = x.confianza === 'sin revisar';
        // uno sin revisar se instala desde la terminal, viendo lo que corre: su detalle dice la orden
        const aviso: Pieza | undefined = !x.le_sirve ? { texto: `pide telar ${x.telar}`, tono: 'tenue', ayuda: 'con el telar de esta máquina no anda' }
            : sinRevisar ? { texto: marca[0], tono: 'atencion', ayuda: marca[1] } : undefined;
        return item({ titulo: x.nombre, inicio: [trabajando === x.nombre ? senales.viaja('instalándolo') : null], sufijo: [{ texto: x.descripcion, tono: 'tenue' }],
            accion: 'mod-ver', datos: { valor: `+${x.nombre}` }, ayuda: `${x.descripcion} · clic: ${abierto ? 'cerrar' : 'de quién es y dónde está'}`,
            ...aviso ? { aviso } : {}, meta: { texto: x.version },
            fijas: x.le_sirve && !sinRevisar && trabajando !== x.nombre ? [{ accion: 'mod-instalar', icono: I.traer, ayuda: `instalar ${x.nombre}: antes se dice qué pide`, datos: { valor: x.nombre } }] : [] })
            + (abierto ? detalle([['', esc(x.descripcion)], ['de', esc([x.autor, marca[0], `catálogo ${x.catalogo}`].filter(Boolean).join(' · '))], ['etiquetas', esc(x.etiquetas.join(', '))],
                ['está en', enlace(x.fuente)], ['se instala con', sinRevisar && x.le_sirve ? `<code>telar modulos instalar ${esc(x.nombre)}</code>` : '']]) : '');
    };

    /** El ⋯ de uno instalado. */
    const menuDe = async (nombre: string, msg?: MensajeDia) => {
        const m = instalados?.find(x => x.nombre === nombre);
        if (!m) return;
        const e = await ui.menu([
            ...m.activo ? [{ label: m.nueva ? `actualizar a la ${m.nueva}` : 'actualizar', description: m.nueva ? 'la del catálogo' : 'traer lo último y correr su [instalar]', icono: I.actualizar, color: C.cambiar, como: 'actualizar' }] : [],
            { label: 'quitarlo…', description: 'se desanota y se borra la carpeta que bajó telar', icono: I.descartar, color: C.quitar, como: 'quitar' },
        ], msg?.donde, nombre);
        if (e?.como === 'actualizar') await hacer('actualizar', nombre);
        else if (e?.como === 'quitar') await quitar(nombre);
    };

    const seccion = {
        clave: 'modulos',
        nombre: 'módulos',
        ayuda: 'los instalados (encender, apagar, de dónde vienen) y los disponibles en los catálogos',
        abrir: (sub?: string) => {
            if (sub) { void leer(); return abrirConf(sub); }
            conf = undefined;
            seccion.pintar();
            return cli.insistir(() => leer(), () => ctx.seVe('modulos') && !conf, () => undefined);
        },
        pintar(): void {
            if (conf) { pintarConf(conf); return; }
            // una sola página, sin pestañas: primero lo que se puede instalar (es lo que no se ve si no se busca),
            // después lo instalado. Con pestañas, quien abría ⚙ módulos veía sus instalados y no sabía que había más
            const t = buscar.trim().toLowerCase();
            const porInstalar = (disponibles ?? []).filter(x => !x.instalado);
            const lista = porInstalar.filter(x => !t || [x.nombre, x.descripcion, x.autor, ...x.etiquetas].join(' ').toLowerCase().includes(t));
            const buscador = porInstalar.length > 4 || buscar ? barraBuscar({ id: 'buscar-mod', valor: buscar, placeholder: 'módulos para instalar',
                ayuda: 'buscar por nombre, descripción o etiqueta' }) : '';
            const vacio = () => nota(!disponibles ? 'leyendo los catálogos…' : t ? 'Nada calza.' : porInstalar.length < disponibles.length ? 'Ya tienes todo lo de los catálogos.' : 'Los catálogos están vacíos.');
            ctx.pintar([...falla(error), secciones([
                grupo({ clave: 'modulos:instalar', titulo: 'para instalar', cuenta: porInstalar.length, ayuda: 'los de los catálogos que no tienes',
                    acciones: [{ accion: 'mod-leer', icono: I.releer, ayuda: 'volver a leer, y bajar los catálogos ahora' }],
                    filas: () => buscador + (lista.map(filaDisponible).join('') || vacio()) + problemas.map(p => falla(p).join('')).join('')
                        + nota('Para escribir y publicar uno: <code>telar modulos nuevo</code>, y la skill /modulos.') }),
                grupo({ clave: 'modulos:instalados', titulo: 'instalados', cuenta: instalados?.length, ayuda: 'los que tienes, encendidos o apagados',
                    filas: () => (!instalados ? LEYENDO : instalados.map(filaInstalado).join('') || nota('Ninguno todavía.')) }),
            ])]);
            const campo = document.getElementById('buscar-mod') as HTMLInputElement | null;
            campo?.addEventListener('input', () => {
                buscar = campo.value;
                const pos = campo.selectionStart;
                seccion.pintar();
                const nuevo = document.getElementById('buscar-mod') as HTMLInputElement | null;
                nuevo?.focus();
                if (nuevo && pos !== null) nuevo.setSelectionRange(pos, pos);
            });
        },
        async accion(accion: string, valor: string, m?: MensajeDia): Promise<boolean> {
            switch (accion) {
                case 'mod-leer': await leer(true); return true;
                case 'mod-configurar': await abrirConf(valor); return true;
                case 'mod-volver': conf = undefined; confPintada = ''; seccion.pintar(); return true;
                case 'mod-activar': await hacer('activar', valor); return true;
                case 'mod-desactivar': await hacer('desactivar', valor); return true;
                case 'mod-actualizar': await hacer('actualizar', valor); return true;
                case 'mod-menu': await menuDe(valor, m); return true;
                case 'mod-ver': if (!abiertos.delete(valor)) abiertos.add(valor); seccion.pintar(); return true;
                case 'mod-instalar': {
                    const x = disponibles?.find(y => y.nombre === valor);
                    if (x) await instalar(x);
                    return true;
                }
            }
            return false;
        },
    };
    return seccion;
};
