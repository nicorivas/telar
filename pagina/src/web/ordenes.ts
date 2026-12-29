// Las órdenes `telar.*` de la página (el menú de un hilo, ir a uno, retomarlo, abrir uno nuevo, abrir una
// sección…): las piden la barra y el dashboard (`ui.orden`), y las cumple esta página, con su interfaz
// (web/ui.ts) y lo que muestra a la derecha (src/navegador/app.ts).

import { opcionesEditor } from '../componentes/campo-editable';
import { PRIORIDAD, nivelDe } from '../componentes/prioridad';
import { C, I } from './iconos';
import * as entidades from './entidades';
import * as ui from './ui';
import type { Opcion } from './ui';
import * as cli from '../cli';
import { modelo } from '../modelo';
import * as listas from './listas';
import * as modos from './modos';
import * as mundo from './mundo';
import * as proyectosLista from './proyectos-lista';
import { avisar } from './interfaz';
import { elegirEntrada } from '../vistas/dashboard/equipo';
import { fueraDe, fueraDeLinea } from './alcance';
import { filasLlevar, type FilaLlevar } from './llevar-destinos';
import { partirVista } from './donde-vive';
import { delMundoPrimero } from '../vistas/hilos-familia';
import { trasSacar } from '../vistas/hilos-vecino';
import type { BarraHilos } from '../vistas/hilos';
import type { Dashboard } from '../vistas/dashboard/panel';

export interface Casa {
    hoy: Dashboard;
    barra: BarraHilos;
    /** a la derecha: «dashboard», un hilo, «doc:<hilo>» o «rem:<máquina>:<hilo>» */
    mostrar(que: string): void;
    /** cierra la terminal de un hilo que ya no tiene (lo archivaron o lo cerraron): no queda reconectando escondida */
    soltar(hilo: string): void;
    /** releer ya las fotos de las otras máquinas (lo que cambió allá llega en segundos) */
    releerOtras(): Promise<void>;
}

export function crearOrdenes(c: Casa): Record<string, (...args: any[]) => unknown> {
    const hiloDe = (a: unknown): string => typeof a === 'string' ? a : (a as { hilo?: string } | undefined)?.hilo ?? '';

    /** Por qué un nombre no sirve para un hilo nuevo, o undefined: `telar ir --crear` con el nombre de uno que
     *  ya existe va a ese (o lo retoma), no abre otro. */
    function yaEsta(nombre: string): string | undefined {
        const igual = nombre ? modelo.hilos.find(h => h.nombre === nombre) : undefined;
        if (!igual) return undefined;
        return igual.archivado || !igual.vivo ? `ya hay un hilo «${nombre}», cerrado: retómalo desde la lista, o elige otro nombre`
            : `ya hay un hilo «${nombre}»: elige otro nombre`;
    }

    /** `telar hilo <verbo>` sobre un hilo, y la lista al día. */
    async function sobreHilo(a: unknown, verbo: string, extra: string[] = [], valor?: string): Promise<boolean> {
        const hilo = hiloDe(a);
        if (!hilo) return false;
        const r = await cli.hilo(verbo, hilo, valor, extra);
        if (!r.ok) { avisar(`telar: ${r.err.trim().split('\n').pop() || `«telar hilo ${verbo}» falló`}`, 'falla'); return false; }
        modelo.invalidar();
        await modelo.sondear();
        return true;
    }

    /** Archivar o descartar un hilo desde su fila: la fila lo dice mientras va (en otra máquina va por el bus y tarda), y
     *  si es el que se estaba mirando, al terminar se muestra lo que queda: archivado, su conversación; descartado, el
     *  dashboard (su terminal ya no existe). Descartar es `telar hilo cerrar`: lo termina y sale de la lista (la
     *  conversación queda en disco, sin botón para volver a ella). */
    async function sacar(a: unknown, verbo: 'archivar' | 'cerrar' | 'olvidar', haciendo: string): Promise<void> {
        const hilo = hiloDe(a);
        if (!hilo || modelo.ocupados.has(hilo)) return;
        // con hijos vivos: ¿ellos también? (archivar el proyecto suele ser cerrar sus frentes)
        let conHijos = false;
        if (verbo === 'archivar') {
            const hijos = modelo.hilos.filter(x => x.padre === hilo && x.vivo && !x.archivado);
            if (hijos.length) {
                const r = await ui.aviso(`«${hilo}» tiene ${hijos.length === 1 ? 'un hilo hijo abierto' : `${hijos.length} hilos hijos abiertos`}: `
                    + `${hijos.map(x => `«${x.nombre}»`).join(', ')}. ¿Los archivo también?`, 'Con sus hijos', 'Solo él');
                if (r === undefined) return;
                conHijos = r === 'Con sus hijos';
            }
        }
        // lo que se mira, si es este (aquí, o por la clave de otra máquina: una ventana que lo mira allá, «rem:servidor:X»)
        const mirando = c.barra.mostrado ?? '';
        const loMira = !!mirando && partirVista(mirando).hilo === hilo;
        modelo.ocupados.set(hilo, `${haciendo}…`);
        modelo.cambio.fire();
        // desde ya y hasta que deje de verse: «cerrando…», con el nombre apagado (allá tarda unos segundos)
        modelo.saliendo.set(hilo, { texto: verbo === 'archivar' ? 'archivando' : 'cerrando', hasta: Date.now() + 90_000 });
        try {
            const ok = await sobreHilo(a, verbo, verbo === 'archivar' ? ['--cerrar', ...(conHijos ? ['--con-hijos'] : [])] : []);
            if (!ok) modelo.saliendo.delete(hilo);
            // lo de la otra máquina (su foto) se relee seguido hasta que el hilo ya no aparece, a lo más un minuto
            else void (async () => {
                for (let i = 0; i < 30 && modelo.saliendo.has(hilo); i++) {
                    await c.releerOtras();
                    await modelo.sondear().catch(() => undefined);
                    await new Promise(r => setTimeout(r, 2000));
                }
            })();
            // su terminal se cierra (no queda reconectando escondida, ni diciendo que no existe), también la que lo miraba en
            // otra máquina; si se lo miraba, la página pasa a su conversación (archivado) o al que sigue en la lista
            // (descartado; sin otro, al dashboard, en la pestaña que tenía): src/vistas/hilos-vecino.ts, `trasSacar`
            if (ok) { c.soltar(hilo); if (loMira && mirando !== hilo) c.soltar(mirando); }
            const ir = ok ? trasSacar(hilo, verbo, mirando, c.barra.mostrado ?? '', c.barra.vecino(mirando)) : undefined;
            if (ir) c.mostrar(ir);
            if (ok) ui.estado(`«${hilo}» ${verbo === 'archivar' ? 'archivado' : 'descartado'}`, 4000);
        } finally {
            modelo.ocupados.delete(hilo);
            modelo.cambio.fire();
        }
    }

    /** Descartar un hilo, siempre después de preguntar, con el foco en «cancelar»: no hay cómo volver a él desde la
     *  lista. Vivo, se termina y sale de la lista (la pregunta dice que está vivo y qué se pierde); archivado o dormido,
     *  sale del archivo. Por aquí pasan la ✕ de su fila, la del ⋯ y las órdenes `telar.cerrar` y `telar.descartar`. */
    async function descartar(hilo: string): Promise<void> {
        const h = modelo.porNombre(hilo);
        if (!h) return;
        const vivo = h.vivo && !h.archivado;
        const olvida = 'telar olvida su carpeta, su prioridad y su atención';
        const trabajando = h.atencion === 'trabajando';
        const si = vivo
            ? await ui.aviso(`¿Descartar «${hilo}»? Está vivo${h.remoto && h.remoto !== '?' ? ` en ${h.remoto}` : ''}`
                + `${trabajando ? ' y trabajando' : ''}.`, 'Descartar', {
                detalle: `Se termina ahora${trabajando ? ' (lo que está haciendo queda a medias)' : ''} y sale de la lista sin `
                    + `pasar por ARCHIVO: ya no se retoma con un clic y ${olvida}. Su conversación queda en disco. Para `
                    + 'guardarlo, archívalo.',
                destruye: true })
            : await ui.aviso(`¿Descartar «${hilo}»? Sale del archivo y ${olvida} (su conversación queda en disco).`, 'Descartar',
                { destruye: true });
        if (si === 'Descartar') await sacar(hilo, vivo ? 'cerrar' : 'olvidar', 'descartándolo');
    }

    /** La prioridad de un hilo, como la lee el menú (componentes/prioridad.ts). */
    const prioridadDe = (hilo: string): string => String(modelo.hilos.find(x => x.nombre === hilo)?.prioridad || '');

    /** Cambiarla: se ve al tiro (modelo: lo local); si la orden falla, vuelve lo que había. `valor`, la palabra de su nivel
     *  («» la quita). */
    async function priorizar(hilo: string, valor: string): Promise<void> {
        const n = nivelDe(valor);
        modelo.cambiarLocal(hilo, { prioridad: n || null });
        if (!await sobreHilo(hilo, 'prioridad', [], n ? String(n) : 'ninguna')) modelo.olvidarLocal(hilo);
    }

    /** El menú de un hilo (el ⋯ de su fila): lo que se puede hacer con él, según esté
     *  vivo, archivado o vinculado. Cada acción es una orden `telar hilo …`. */
    async function menuHilo(a: unknown): Promise<void> {
        await entidades.menuDe(`hilo:${hiloDe(a)}`, (a as { donde?: { x: number; y: number } } | undefined)?.donde);
    }

    /** Si es el hilo de siempre de un agente residente. */
    const esAgente = (nombre: string) => modelo.secciones.some(s => s.grupo === 'agentes' && s.nombre === nombre);

    /** En el menú del hilo de un agente, lo del agente, bajo su separador: su casa (en la barra es una acción de su
     *  fila al pasar el mouse), abrirlo si quedó en una shell y eliminarlo. */
    function agenteDelHilo(h: cli.JsonHilo): entidades.AccionEntidad[] {
        const nombre = h.nombre.split(' › ')[0];
        const maquina = h.remoto && h.remoto !== '?' ? h.remoto : '';
        return [
            { label: 'su agente', separador: true },
            ...(modelo.secciones.some(x => x.clave === `agente:${h.agente}`) ? [{ label: 'su casa', icono: I.casa, color: C.ir,
                description: 'bitácora, memoria, archivos', hacer: () => ui.orden('telar.seccion', `agente:${h.agente}`) }] : []),
            { label: 'abrir el agente', icono: I.correr, color: C.agente,
                description: 'si quedó en una shell (se abrió antes de elegir el motor), lo abre ahí con su conversación',
                hacer: () => ui.orden('telar.agenteAbrir', { clave: h.agente ?? '', nombre, maquina }) },
            { label: 'eliminar el agente', icono: I.descartar, color: C.quitar,
                description: 'sus hilos al archivo y su carpeta aparte; no se borra nada',
                hacer: () => ui.orden('telar.agenteEliminar', { clave: h.agente ?? '', nombre, maquina }) },
        ];
    }

    // lo que se puede hacer con un hilo, para su menú (web/entidades.ts): según esté vivo, archivado o vinculado
    entidades.registrar('hilo', async hilo => {
        const h = modelo.porNombre(hilo);
        if (!hilo || !h) return undefined;
        type Fila = entidades.AccionEntidad;
        // las mismas del menú de su señal (`telar.prioridad`), con la ✓ de la de ahora
        const prioridades: Fila[] = opcionesEditor(PRIORIDAD, prioridadDe(hilo)).map(({ valor, label, ...o }) => ({ ...o, label: `prioridad ${label}`,
            hacer: () => priorizar(hilo, valor) }));
        // uno archivado aquí que es de otra máquina (su conversación vive allá): retomarlo va allá; con ella apagada, se
        // pregunta si se puede seguir aquí desde la copia de aquí (telar.seguir), y eso se ofrece en su lugar
        const deOtra = h.dueno || '';
        const deOtraFuera = deOtra ? fueraDe(deOtra, c.barra.otras) : undefined;
        const seguir = deOtraFuera ? (await cli.seguirRevisar(hilo)).datos : undefined;
        const filas: Fila[] = [
            ...(deOtra ? [{ label: `retomar en ${deOtra}`, icono: I.retomar, color: C.ir, apagada: !!deOtraFuera,
                description: deOtraFuera ? `${fueraDeLinea(deOtraFuera)}: su conversación vive allá` : `su conversación vive en ${deOtra}: se abre allá`,
                hacer: async () => { if (await sobreHilo(hilo, 'retomar')) c.mostrar(`rem:${deOtra}:${hilo}`); } }]
                : [{ label: h.archivado || !h.vivo ? 'retomar' : 'ver', icono: h.archivado || !h.vivo ? I.retomar : I.ver, color: C.ir, description: h.archivado || !h.vivo ? 'reabre su tab con su conversación' : '',
                    hacer: async () => { if (h.archivado || !h.vivo) { if (await sobreHilo(hilo, 'retomar')) c.mostrar(hilo); } else c.mostrar(hilo); } }]),
            // llevarlo a otra máquina: arriba, una fila por máquina con su nombre (la que no contesta, apagada y con su
            // porqué). Al final del menú, como «llevar a otra máquina», quedaba bajo el pliegue y no se veía
            ...filasLlevarHilo(hilo, deOtra || h.remoto || '', seguir),
            { label: 'renombrar', icono: I.renombrar, color: C.cambiar, description: 'se mueve con él lo que telar sabía', hacer: async () => {
                const nombre = await ui.campo({ titulo: `Nombre nuevo para «${hilo}»`, valor: hilo });
                if (nombre && nombre !== hilo) await sobreHilo(hilo, 'renombrar', [], nombre);
            } },
            ...(h.vinculado ? [{ label: 'ver su carpeta y documento', icono: I.carpeta, color: C.ir, description: h.relativa || h.ruta, hacer: async () => c.mostrar(`doc:${hilo}`) }] : []),
            { label: 'vincular a un proyecto', icono: I.vincular, color: C.cambiar, description: h.relativa ? `hoy: ${h.relativa}` : 'sin carpeta', hacer: () => vincularWeb(hilo) },
            ...(h.vinculado ? [{ label: 'desvincular', icono: I.desvincular, color: C.cambiar, description: 'soltar su carpeta', hacer: () => sobreHilo(hilo, 'desvincular') }] : []),
            // (un agente residente no tiene subhilos: telar.jerarquia)
            ...(esAgente(hilo) ? [] : [{ label: 'hilo hijo nuevo…', icono: I.nuevo, color: C.agente, description: 'un frente de trabajo de este: cuelga de él y le avisa al terminar',
                hacer: () => ui.orden('telar.hijoNuevo', hilo) }]),
            ...(h.padre ? [{ label: mundo.seVeNombre(h.padre, c.barra.otras.flatMap(m => m.hilos)) ? `soltar de «${h.padre}»` : 'soltar de su padre', icono: I.desvincular, color: C.cambiar, description: 'que deje de colgar de él',
                hacer: () => ui.orden('telar.colgar', hilo, '') }] : []),
            { label: 'colgar de…', icono: I.vincular, color: C.cambiar, description: 'el hilo del proyecto, o el que lo encarga (también: arrastrarlo sobre él)',
                hacer: async () => {
                    const otros = modelo.hilos.filter(x => x.nombre !== hilo && !esAgente(x.nombre) && !x.archivado && mundo.seVeHilo(x)).map(x => ({ label: cli.nombreVisible(x), description: x.relativa || '', nombre: x.nombre }));
                    const e = await ui.elegir(otros, { titulo: `¿De cuál cuelga «${hilo}»?`, placeholder: 'hilos' });
                    if (e) await ui.orden('telar.colgar', hilo, e.nombre);
                } },
            { label: 'etiquetas…', icono: I.etiqueta, color: C.cambiar,
                description: h.etiquetas?.length ? `hoy: ${h.etiquetas.join(', ')}` : 'trabajo, personal…: los modos filtran la lista por ellas',
                hacer: () => etiquetarWeb(hilo, h.etiquetas ?? []) },
            ...(modelo.hayBus ? [h.publico
                ? { label: 'hacer privado', icono: I.privado, color: C.cambiar, description: 'hoy es público: las otras personas lo ven en EQUIPO; deja de salir', hacer: () => sobreHilo(hilo, 'privar') }
                : { label: 'hacer público', icono: I.publico, color: C.cambiar, description: 'que las otras personas del bus lo vean en EQUIPO y le escriban (su nombre y carpeta; nunca la conversación)',
                    hacer: () => sobreHilo(hilo, 'publicar') }] : []),
            { label: 'prioridad', separador: true },
            ...prioridades,
            { label: 'archivar o descartar', separador: true },
            ...(h.archivado ? [{ label: 'desarchivar', icono: I.desarchivar, color: C.ir, description: 'volver a la lista sin abrirlo', hacer: () => sobreHilo(hilo, 'desarchivar') }]
                : [{ label: 'archivar', icono: I.archivar, color: C.cambiar, description: 'lo guarda en ARCHIVO con su conversación, para retomarlo', hacer: () => sacar(hilo, 'archivar', 'archivándolo') }]),
            // descartar: vivo, se termina y sale de la lista; dormido o archivado, telar lo olvida (carpeta, prioridad)
            h.vivo && !h.archivado
                ? { label: 'descartar', icono: I.descartar, color: C.quitar, description: 'lo termina y lo saca de la lista, sin guardarlo', hacer: () => descartar(hilo) }
                : { label: 'descartar', icono: I.descartar, color: C.quitar, description: 'sale del archivo: telar olvida su carpeta, su prioridad y su atención', hacer: () => descartar(hilo) },
            // lo de su agente, aparte de lo del hilo: su casa, abrirlo y, al final, eliminarlo
            ...(h.agente ? agenteDelHilo(h) : []),
        ];
        return { titulo: hilo, acciones: filas };
    });

    // lo que se puede hacer con un agente residente, para su menú: el ⋯ de su fila en AGENTES cuando no tiene hilo abierto
    // (con hilo, su ⋯ es el del hilo), o el que pide un lienzo. Su casa, y abrir su hilo o retomar el que telar recuerda;
    // después, lo que da el servidor (encargar), y al final eliminarlo, en rojo y con su pregunta
    entidades.registrar('agente', async id => {
        // `id` es la carpeta (`secretaria`), lo que piden las órdenes; la clave de su sección, su dirección (`agente:secretaria`)
        const s = modelo.secciones.find(x => x.grupo === 'agentes' && x.clave === `agente:${id}`);
        if (!s) return undefined;
        const previo = modelo.hilos.find(x => cli.enSeccion(s, x.nombre));
        // dónde vive: la de su hilo, si telar recuerda uno; la de su foto, si su carpeta está solo en otra máquina; si
        // no, la decide el servidor (`[agentes] en`, o donde esté su carpeta)
        const maquina = previo?.remoto && previo.remoto !== '?' ? previo.remoto : s.maquina ?? '';
        // su carpeta está solo aquí y vive en otra máquina, donde no está: abrirlo no puede funcionar (va allá). Se ve,
        // apagado y con el porqué; eliminarlo sí funciona, aquí
        if (s.solo_aqui && !previo) return { titulo: s.nombre, acciones: [
            { label: 'su casa', icono: I.casa, color: C.ir, description: 'bitácora, memoria, archivos', hacer: () => ui.orden('telar.seccion', s.clave) },
            { label: 'abrir su hilo', icono: I.correr, color: C.agente, apagada: true, description: s.solo_aqui },
        ], alFinal: [
            { label: 'eliminar el agente', icono: I.descartar, color: C.quitar, description: 'su carpeta aparte, aquí (no se borra nada)',
                hacer: () => ui.orden('telar.agenteEliminar', { clave: id, nombre: s.nombre, maquina: '' }) },
        ] };
        return { titulo: s.nombre, acciones: [
            { label: 'su casa', icono: I.casa, color: C.ir, description: 'bitácora, memoria, archivos', hacer: () => ui.orden('telar.seccion', s.clave) },
            previo
                ? { label: 'retomar su hilo', icono: I.retomar, color: C.ir, description: 'reabre su hilo con su conversación', hacer: () => ui.orden('telar.retomar', { hilo: previo.nombre }) }
                : { label: 'abrir su hilo', icono: I.correr, color: C.agente, description: 'con su motor', hacer: () => ui.orden('telar.agenteAbrir', { clave: id, nombre: s.nombre, maquina }) },
        ], alFinal: [
            { label: 'eliminar el agente', icono: I.descartar, color: C.quitar, description: 'sus hilos al archivo y su carpeta aparte; no se borra nada',
                hacer: () => ui.orden('telar.agenteEliminar', { clave: id, nombre: s.nombre, maquina }) },
        ] };
    }, { conServidor: true });

    /** Las etiquetas de un hilo: se escriben todas (separadas por coma); vacío las quita. Se sugieren las que ya se
     *  usan y las de los modos. */
    async function etiquetarWeb(hilo: string, actuales: string[]): Promise<void> {
        const usadas = new Set(modelo.hilos.filter(mundo.seVeHilo).flatMap(x => x.etiquetas ?? []));
        for (const m of modos.lista()) for (const e of String(m.valores.etiquetas ?? '').split(',')) if (e) usadas.add(e);
        const texto = await ui.campo({
            titulo: `Etiquetas de «${hilo}»`, valor: actuales.join(', '), placeholder: 'trabajo, personal',
            ayuda: `separadas por coma; vacío las quita${usadas.size ? ` · en uso: ${[...usadas].sort().join(', ')}` : ''}`,
            validar: t => t.split(/[,\s]+/).every(e => !e || /^#?[a-z0-9áéíóúüñ][a-z0-9áéíóúüñ-]{0,23}$/i.test(e)) ? undefined
                : 'minúsculas, números y guiones; hasta 24 letras cada una',
        });
        if (texto === undefined) return;
        await sobreHilo(hilo, 'etiquetas', [], texto.trim() || 'ninguna');
    }

    /** Vincular desde la web: un menú con buscador de las unidades del perfil que el mundo puesto deja ver, las del mundo del
     *  hilo primero, cada una con el ícono de su tipo; o una carpeta escrita. Junto a donde se hizo clic (`donde`) o, sin
     *  eso, en el centro. Al terminar, el aviso trae cómo deshacerlo: vuelve a la carpeta que tenía, o a ninguna. */
    async function vincularWeb(hilo: string, donde?: { x: number; y: number }): Promise<void> {
        const h = modelo.hilos.find(x => x.nombre === hilo);
        if (!hilo || !h) return;
        const r = await proyectosLista.asegurar();
        const unidades = (proyectosLista.lista() ?? []).filter(p => mundo.seVe(p.mundo));
        if (r?.error && !unidades.length) avisar(`telar: no se leyeron los proyectos: ${r.error}`, 'falla');
        // la que telar propone, si propone una, antes que todas y con su porqué
        const propuesta = unidades.find(p => p.ruta === h.propuesta?.unidad);
        const enOrden = delMundoPrimero(unidades, h.mundo).filter(p => p !== propuesta);
        const filas = [...(propuesta ? [propuesta, ...enOrden] : enOrden).map(p => {
            const l = listas.listaDe(p);
            return { label: p.nombre, description: p === propuesta ? `propuesta: ${h.propuesta!.motivo}` : `${p.arquetipo} · ${p.ruta}`, icono: l ? listas.iconoDeLista(l) : listas.iconoDe(''), ruta: String(p.ruta) };
        }), { label: 'otra carpeta…', description: 'escribir su ruta', icono: I.carpeta, ruta: '' }];
        const elegida = await ui.menu(filas, donde, `vincular «${hilo}» a…`, { placeholder: 'proyectos' });
        if (!elegida) return;
        const ruta = elegida.ruta || await ui.campo({ titulo: `La carpeta de «${hilo}»`, ayuda: 'relativa a la raíz del repositorio, o absoluta' });
        if (!ruta) return;
        const antes = h.vinculado ? h.relativa || h.ruta : '';
        // la propuesta se acepta como tal: si la unidad ya tiene su hilo, este queda colgando de él
        const acepta = !!propuesta && elegida.ruta === String(propuesta.ruta);
        if (!await (acepta ? sobreHilo(hilo, 'vincular', ['--propuesto']) : sobreHilo(hilo, 'vincular', [], ruta))) return;
        avisar(`«${hilo}» quedó vinculado a ${elegida.ruta ? elegida.label : ruta}`, 'info', 10000, { texto: 'Deshacer',
            hacer: () => void (antes ? sobreHilo(hilo, 'vincular', [], antes) : sobreHilo(hilo, 'desvincular')) });
    }

    /** Las filas para llevar un hilo a otra máquina (web/llevar-destinos.ts), con lo que hace cada una: una por
     *  máquina, de [remotos] y del bus, la que no contesta apagada con su porqué. `vive`: dónde vive ("" aquí). */
    function filasLlevarHilo(hilo: string, vive: string, seguir?: cli.JsonSeguir): entidades.AccionEntidad[] {
        const filas = filasLlevar({ aqui: modelo.aqui || c.barra.aqui, vive, remotos: modelo.remotos, otras: c.barra.otras, seguir });
        return filas.map(f => ({ label: f.label, description: f.description, apagada: !!f.apagado,
            icono: f.modo === 'traer' || f.modo === 'seguir' ? I.traer : I.llevar, color: C.otro,
            // lo que se escribe para encontrarla: «pasar», «mover», «mudar», «seguir», la máquina
            detail: f.modo === 'seguir' ? `seguir aquí «${hilo}», con ${f.desde} apagada: ${f.description}`
                : `pasar, mover o mudar «${hilo}» a ${f.a}: ${f.apagado || 'su conversación viaja y allá se retoma; los archivos no'}`,
            hacer: () => llevarA(hilo, f, seguir) }));
    }

    /** Hacer lo que dice una fila de llevar: llevarlo de aquí (con su transición), traerlo, o pedirle a su máquina que lo
     *  lleve a otra. */
    async function llevarA(hilo: string, f: FilaLlevar, seguir?: cli.JsonSeguir): Promise<void> {
        if (f.apagado) { avisar(`telar: ${f.apagado}`, 'aviso'); return; }
        if (f.modo === 'llevar') { await llevarWeb(hilo, f.a, f.por); return; }
        if (f.modo === 'seguir') {
            const { seguirAqui } = await import('./mudanza');
            await seguirAqui(hilo, f.desde, modelo.aqui || c.barra.aqui, () => { c.mostrar(hilo); }, seguir);
            void c.releerOtras();
            return;
        }
        await traerWeb(hilo, f.desde, f.modo === 'llevar-desde' ? f.a : '');
    }

    /** Traer a esta máquina un hilo que vive en otra tuya: aquella lo lleva por el bus (telar.mudanza), con la misma
     *  transición que llevar (web/mudanza.ts), leyendo su progreso de allá. Con `a`, que lo lleve a esa otra. Lo que
     *  pide confirmar (trabajo sin subir allá) se pregunta en el panel, como al llevar. */
    async function traerWeb(hilo: string, maquina: string, a = ''): Promise<void> {
        if (!hilo || !maquina) return;
        const { llevar } = await import('./mudanza');
        const adonde = a || modelo.aqui || c.barra.aqui || 'aquí';
        await llevar(hilo, adonde, () => { c.mostrar(a ? `rem:${a}:${hilo}` : hilo); }, { desde: maquina, a });
        void c.releerOtras();
    }

    /** Llevar un hilo de aquí a `maquina` (una de [remotos], por ssh, o del bus), con su transición a la vista
     *  (web/mudanza.ts): letras grandes, barra, pasos; si falla, el panel dice por qué y el hilo sigue aquí. */
    async function llevarWeb(hilo: string, maquina: string, por: 'ssh' | 'bus'): Promise<void> {
        const { llevar } = await import('./mudanza');
        // al llegar: el hilo de una máquina del bus se mira desde aquí (su terminal allá); uno de [remotos] sigue en su tab
        await llevar(hilo, maquina, () => { c.mostrar(por === 'bus' ? `rem:${maquina}:${hilo}` : hilo); });
    }


    return {
        'telar.menuHilo': a => menuHilo(a),
        // un hilo de otra máquina: se lee como conversación y se le escribe por el bus (aquí no hay su terminal)
        // el ⋯ de un hilo de otra máquina (de su foto): verlo, o traerlo a esta
        'telar.menuRemoto': async (id?: string) => {
            const [maq, ...resto] = String(id ?? '').split('|');
            const hilo = resto.join('|');
            if (!maq || !hilo) return;
            // su máquina fuera de línea (telar.alcance): despertarlo queda en cola, y traerlo necesita que esté; si aquí
            // hay una copia de su conversación, se puede seguir aquí desde ella (telar.seguir)
            const fuera = fueraDe(maq, c.barra.otras);
            const seguir = fuera ? (await cli.seguirRevisar(hilo)).datos : undefined;
            // traerlo aquí, o que su máquina lo lleve a otra: una fila por máquina, la que no contesta apagada
            const llevarlo = filasLlevarHilo(hilo, maq, seguir).map(f => ({ ...f, id: 'llevar' }));
            const e = await ui.elegir([
                { label: 'ver', description: 'su conversación, y escribirle por el bus', id: 'ver' },
                fuera ? { label: 'despertar al volver', description: `${fueraDeLinea(fuera)}: queda en cola y se despierta cuando vuelva`, id: 'despertar' }
                    : { label: 'despertar', description: `retomar su agente en ${maq}: el dormido en su ventana, el cerrado con su conversación`, id: 'despertar' },
                ...llevarlo,
            ], { titulo: `${hilo} · en ${maq}` });
            if (e?.id === 'llevar') { await (e as entidades.AccionEntidad).hacer?.(); return; }
            if (e?.id === 'ver') c.mostrar(`rem:${maq}:${hilo}`);
            else if (e?.id === 'despertar') {
                const d = await cli.despertar(hilo, maq, { cola: true });
                if (d.datos) void ui.estado(`telar: ${d.datos.hecho || `«${hilo}» no necesitaba despertar`}${d.datos.aviso ? ` (${d.datos.aviso})` : ''}`, 8000);
                else void ui.falla(`telar: ${d.error ?? 'sin respuesta'}`);
                void c.releerOtras();
            }
        },
        // retomar en su máquina uno archivado allá (ARCHIVO, de su foto): allá se desarchiva y se abre con su conversación;
        // con ella fuera de línea, queda en cola para cuando vuelva
        'telar.retomarRemoto': async (id?: string) => {
            const [maq, ...resto] = String(id ?? '').split('|');
            const hilo = resto.join('|');
            if (!maq || !hilo) return;
            const d = await cli.despertar(hilo, maq, { cola: true });
            if (!d.datos) { void ui.falla(`telar: ${d.error ?? 'sin respuesta'}`); return; }
            void ui.estado(`telar: ${d.datos.hecho || `«${hilo}» retomado en ${maq}`}${d.datos.aviso ? ` (${d.datos.aviso})` : ''}`, 8000);
            await c.releerOtras();
            if (!d.datos.en_cola) c.mostrar(`rem:${maq}:${hilo}`);
        },
        // el hilo que sigue en la barra a `que` (lo que se mira), para la salida del modal de una terminal que no hay
        // (web/terminal-falla.ts)
        'telar.vecino': (que?: string) => c.barra.vecino(que ?? c.barra.mostrado ?? ''),
        // salir de lo que se mira (`que`, una terminal que no hay): al que sigue en la lista, o al dashboard; y cerrarla
        'telar.salir': (que?: string) => {
            const de = que ?? c.barra.mostrado ?? '';
            if (!de) return;
            if (c.barra.mostrado === de) c.mostrar(c.barra.vecino(de) ?? 'dashboard');
            c.soltar(de);
        },
        'telar.irRemoto': (id?: string) => { const [maq, ...resto] = String(id ?? '').split('|'); if (maq && resto.length) c.mostrar(`rem:${maq}:${resto.join('|')}`); },
        // en la web, ir a un hilo es mostrar su terminal a la derecha (no mover la ventana de tmux de nadie)
        'telar.ir': a => c.mostrar(hiloDe(a)),
        // una pestaña del dashboard (el grupo DASHBOARD de la barra, el ⚙ de la cabecera)
        'telar.pestana': (accion: string, valor = '') => c.hoy.irAPestana(accion, valor),
        'telar.retomar': async a => { if (await sobreHilo(a, 'retomar')) c.mostrar(hiloDe(a)); },
        // mostrarlo sin abrir nada: uno archivado o cerrado se ve en su conversación, con «retomar»
        'telar.ver': a => { const h = hiloDe(a); if (h) c.mostrar(h); },
        // vincularlo a una unidad: el botón de uno sin proyecto en la barra, con su menú junto a él
        'telar.vincular': (a: unknown, donde?: { x: number; y: number }) => vincularWeb(hiloDe(a), donde),
        // un clic en la señal de su prioridad (la barra): el mismo menú que el de una unidad en proyectos, junto a ella
        'telar.prioridad': async (a: unknown, donde?: { x: number; y: number }) => {
            const hilo = hiloDe(a);
            if (!modelo.hilos.some(h => h.nombre === hilo)) return;
            const { elegirValor } = await import('./campos-menu');
            const ahora = prioridadDe(hilo);
            const v = await elegirValor(PRIORIDAD, ahora, donde ?? document.body, `prioridad de ${hilo}`, '');
            if (v !== undefined && nivelDe(v) !== nivelDe(ahora)) await priorizar(hilo, v);
        },
        'telar.archivar': a => sacar(a, 'archivar', 'archivándolo'),
        // cerrar es descartar uno vivo: pregunta antes, como descartar
        'telar.cerrar': a => descartar(hiloDe(a)),
        'telar.descartar': a => descartar(hiloDe(a)),
        'telar.archivo': () => c.barra.alternarArchivo(),
        // sin id (el aviso de «2 cosas esperan»), a elegir; con una sola, esa
        'telar.equipoVer': async (id?: string) => { const e = await elegirEntrada(id); if (e) { c.mostrar('dashboard'); await c.hoy.abrirEquipo(e); } },
        // escribirle a un hilo de otra persona (la sección EQUIPO de la barra): a su casilla, por el bus
        'telar.escribirColega': async (id?: string) => {
            const [persona, ext, nombre] = JSON.parse(String(id ?? '[]')) as string[];
            if (!persona || !ext) return;
            const escrito = await ui.escribir({ titulo: `a ${persona} · ${nombre ?? ext}`,
                ayuda: `le llega a la casilla de ese hilo, como un correo tuyo (${persona}+${ext}). ⌘⏎ envía.`,
                placeholder: '¿qué le dices?' });
            if (!escrito?.texto.trim()) return;
            const r = await cli.escribirColega(persona, ext, escrito.texto);
            if (!r.datos) void ui.falla(`telar: no le llegó a ${persona}: ${r.error ?? 'sin respuesta'}`);
            else void ui.estado(`telar: en la casilla de «${nombre ?? ext}», de ${persona}`, 5000);
        },
        'telar.agentesVer': async () => { c.mostrar('dashboard'); await c.hoy.abrirAgentes(); },
        // un agente residente nuevo: su carpeta con CLAUDE.md y agente.toml (lo mismo que `telar agentes nuevo`), donde
        // viven los agentes (aquí, o la máquina de `[agentes] en`, por el bus), commiteada y subida
        'telar.agenteNuevo': async () => {
            const nombre = (await ui.campo({
                titulo: 'Agente nuevo', placeholder: 'Faro',
                ayuda: 'Un agente residente: vive en su carpeta, con su memoria y su bitácora, y le encargas cosas.',
            }))?.trim();
            if (!nombre) return;
            const para = (await ui.campo({
                titulo: `Para qué es «${nombre}»`, placeholder: 'Revisar cómo van los proyectos y avisar lo que se atrasó.',
                ayuda: 'En una o dos frases: cuándo encargarle algo. Se puede dejar vacío y escribirlo después en su agente.toml.',
            }))?.trim() ?? '';
            const r = await cli.nuevoAgente(nombre, para);
            if (!r.datos) { void ui.falla(`telar: no se pudo: ${r.error ?? 'sin respuesta'}`); return; }
            const donde = r.datos.maquina ? `en ${r.datos.maquina}, donde viven los agentes (${r.datos.carpeta})` : `en ${r.datos.carpeta}`;
            avisar(`Agente ${r.datos.nombre} ${donde}. Escribe en su CLAUDE.md qué hace.`, 'info');
            await modelo.sondear(true);
        },
        // colgar un hilo de otro (arrastrándolo en la barra, o desde su menú); padre "" lo suelta
        'telar.colgar': async (hijo?: string, padre?: string) => {
            if (!hijo) return;
            if (await sobreHilo(hijo, 'padre', [], padre || 'ninguno'))
                void ui.estado(padre ? `«${hijo}» cuelga de «${padre}»` : `«${hijo}» suelto`, 3000);
        },
        // un hilo hijo de otro: su nombre, su carpeta (la del padre si no se dice) y su encargo
        'telar.hijoNuevo': async (padre?: string) => {
            if (!padre) return;
            const nombre = (await ui.campo({ titulo: `Hilo hijo de «${padre}»`, placeholder: 'Mobile',
                ayuda: 'un frente de trabajo de este hilo: cuelga de él, hereda sus etiquetas y le avisa al terminar cada turno',
                validar: t => yaEsta(t.trim()) }))?.trim();
            if (!nombre) return;
            const escrito = await ui.escribir({ titulo: `Qué le encargas a «${nombre}»`, placeholder: 'el encargo: qué hacer y cuándo avisar',
                ayuda: 'su primer mensaje (vacío: abre sin encargo) · ⌘⏎ abre' });
            if (escrito === undefined) return;
            const r = await cli.hiloHijo(padre, nombre, escrito.texto.trim());
            if (!r.ok) { avisar(`telar: ${r.err.trim().split('\n').pop() || 'no pude abrirlo'}`, 'falla'); return; }
            modelo.invalidar();
            await modelo.sondear(true);
            c.mostrar(nombre);
        },
        // abrir el hilo de un agente (o volver a abrirlo con su motor, si quedó en una shell). Sin motor elegido, lo
        // dice y ofrece elegir Claude Code, y lo intenta de nuevo
        'telar.agenteAbrir': async (a?: { clave: string; nombre: string; maquina?: string }) => {
            if (!a?.clave) return;
            // el agente es su carpeta (`secretaria`); su dirección (`agente:secretaria`, la clave de su sección) también vale
            const clave = a.clave.replace(/^agente:/, '');
            avisar(`abriendo a ${a.nombre}…`, 'info', 3000);
            let r = await cli.abrirAgente(clave, a.maquina ?? '');
            if (!r.datos && /motor/.test(r.error ?? '')) {
                const si = await ui.aviso(`Para abrir a ${a.nombre} falta elegir con qué se abren los agentes (el motor). `
                    + '¿Uso Claude Code? Queda en la configuración, [agente] nombre; se cambia en ⚙ agente.', 'Usar Claude Code');
                if (si !== 'Usar Claude Code') return;
                const m = await cli.motorAgentes('claude-code');
                if (!m.ok) { void ui.falla(`telar: no pude guardarlo: ${m.err}`); return; }
                r = await cli.abrirAgente(clave, a.maquina ?? '');
            }
            if (!r.datos) { void ui.falla(`telar: ${r.error ?? `no pude abrir a ${a.nombre}`}`); return; }
            await modelo.sondear(true);
            c.mostrar(a.maquina ? `rem:${a.maquina}:${r.datos.hilo}` : r.datos.hilo);
        },
        // eliminar a un agente: sus hilos al archivo (se retoman) y su carpeta aparte (`telar agentes restaurar`)
        'telar.agenteEliminar': async (a?: { clave: string; nombre: string; maquina?: string }) => {
            if (!a?.clave) return;
            const si = await ui.aviso(`¿Eliminar a ${a.nombre}? Sus hilos van al archivo, con su conversación, y su carpeta a `
                + '_eliminados/ (no se borra nada: ⚙ agentes… o «telar agentes restaurar» lo trae de vuelta). Lo que tenga '
                + 'encargado queda sin hacer.', 'Eliminar', { destruye: true });
            if (si !== 'Eliminar') return;
            avisar(`eliminando a ${a.nombre}…`, 'info', 4000);
            const r = await cli.eliminarAgente(a.clave.replace(/^agente:/, ''), a.maquina ?? '');
            if (!r.datos) { void ui.falla(`telar: no se pudo: ${r.error ?? 'sin respuesta'}`); return; }
            avisar(`${a.nombre} eliminado${r.datos.archivados.length ? `; al archivo: ${r.datos.archivados.join(', ')}` : ''}.`
                + (r.datos.sin_archivar.length ? ` No se pudieron archivar: ${r.datos.sin_archivar.join(', ')}.` : ''), 'info', 8000);
            modelo.sacarAgente(r.datos.clave || a.clave);
            modelo.invalidar();
            await modelo.sondear(true);
        },
        'telar.equipo': async () => { const e = await elegirEntrada(); if (e) { c.mostrar('dashboard'); await c.hoy.abrirEquipo(e); } },
        // conectar el calendario: la dirección privada iCal (se escribe sin mostrarla: es secreta)
        'telar.conectarCalendario': async () => {
            const valor = await ui.campo({
                titulo: 'Conectar calendario', password: true,
                ayuda: 'La dirección privada de tu calendario en formato iCal. En Google Calendar: '
                    + 'Configuración › tu calendario › «Dirección secreta en formato iCal».',
                placeholder: 'https://calendar.google.com/calendar/ical/…/basic.ics',
                validar: t => !t.trim() || /^https?:\/\/\S+$/.test(t.trim()) ? undefined : 'tiene que ser una dirección https://…',
            });
            if (!valor?.trim()) return;
            const r = await cli.elegirCalendario(valor.trim());
            if (!r.ok) { avisar(`telar: ${r.err.trim().split('\n').pop() || 'no pude conectar el calendario'}`, 'falla'); return; }
            avisar('Calendario conectado.', 'info');
            await c.hoy.actualizar(true);
        },
        'telar.seccion': (clave?: string) => { if (clave) { c.mostrar('dashboard'); return c.hoy.abrirSeccion(clave); } },
        'telar.app': (clave?: string) => { if (clave) { c.mostrar('dashboard'); return c.hoy.abrirApp(clave); } },
        'telar.tarea': (valor?: string) => valor ? c.hoy.abrirTarea(valor) : undefined,
        'telar.hoy': () => c.mostrar('dashboard'),
        'telar.actualizar': () => modelo.sondear(true),
        'telar.tejer': async () => { await cli.tejer(); await modelo.sondear(); },
        'telar.nuevo': async () => {
            const nombre = (await ui.campo({
                titulo: 'Hilo nuevo', placeholder: 'faro',
                ayuda: `Un tab con su agente. Después se vincula a un proyecto con ${I.menu}.`,
                validar: t => yaEsta(t.trim()),
            }))?.trim();
            if (!nombre) return;
            const remotos = (await cli.config()).datos?.remotos ?? [];
            let remoto = '';
            if (remotos.length) {
                const e = await ui.elegir([{ label: 'Local', description: 'en esta máquina', remoto: '' },
                    ...remotos.map(r => ({ label: `Remoto: ${r.nombre}`, description: r.destino, remoto: r.nombre }))],
                    { placeholder: `¿Dónde vive el agente de «${nombre}»?` });
                if (!e) return;
                remoto = e.remoto;
            }
            await ui.irAHilo(nombre, true, remoto);
        },
    };
}
