// Los procesos que corren solos (`telar periodicos`), de esta máquina o de la de `[periodicos] en`. Se ven en un
// calendario, de un día o de una semana (config/corridas.ts: qué corrió, cómo salió, qué viene, a quién le llega y de
// qué depende), o en la lista de siempre. Elegir uno muestra debajo lo que es y lo que se le hace; su ficha tiene el log
// (⏎ correrlo ahora, 1 pausarlo, 2 editarlo, 3 borrarlo). El formulario crea o edita uno: una skill y lo que va
// después de ella (uno de los dos, o los dos), a quién se le encarga (un agente residente, o un hilo nuevo cada vez),
// cuándo (a una hora, al cambiar algo, o las dos), y de qué otros usa lo que dejan.

import { nuevo as botonNuevo } from '../../../componentes/acciones';
import { cancelar, pieBotones, type Boton } from '../../../componentes/boton';
import { opcionUna } from '../../../componentes/elegir-una';
import { item, type Accion } from '../../../componentes/item';
import { secciones } from '../../../componentes/seccion';
import { siNo } from '../../../componentes/si-no';
import * as cli from '../../../cli';
import { esc, haceCorto, normalizar } from '../../../estilo';
import * as ui from '../../../web/ui';
import type { EnBarra } from '../pantalla';
import type { MensajeDia } from '../vista';
import { grupo } from './grupos';
import { falla, LEYENDO, nota, type FabricaSeccion } from './seccion';
import { C, I } from '../../../web/iconos';
import { barraBuscar } from '../../../componentes/buscador';
import * as S from '../../../componentes/senales';
import { type Calendario, type Modo, alCambiar, calendario, fechaCorta, horasDe, htmlCalendario, htmlLeyenda, lunesDe, relaciones, sumarDias } from './corridas';

/** La frase del estado de un proceso, para su ficha y su fila. */
function dicePeriodico(p: cli.JsonPeriodico): string {
    if (p.ultima.corriendo) return 'corriendo ahora';
    if (!p.activo) return 'pausado: no corre hasta que lo actives';
    if (p.ultima.codigo !== undefined && p.ultima.codigo !== 0) return `la última vez: ${p.ultima.resultado ?? 'falló'}`;
    if (p.ultima.inicio) return `la última vez: ${p.ultima.resultado ?? 'bien'}`;
    return 'todavía no ha corrido';
}

/** «2 h 10», «35 min», «3 d»: cuánto falta hasta esa hora. */
function enCuanto(iso: string): string {
    const min = Math.max(0, Math.round((Date.parse(iso) - Date.now()) / 60000));
    if (min < 60) return `${min} min`;
    if (min < 60 * 24) return `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60}` : ''}`;
    return `${Math.round(min / 1440)} d`;
}

/** «vie 2 10:00»: una corrida, corta. */
function diaHora(iso: string): string {
    return `${fechaCorta(iso.slice(0, 10), false)} ${iso.slice(11, 16)}`;
}

/** Por qué cambio corrió la última vez, si fue por uno. */
const dicePor = (p: cli.JsonPeriodico): string => (p.ultima.por ? ` · por ${p.ultima.por}` : '');

/** Cada cuánto corre, como mucho, uno que corre al cambiar. */
const diceFreno = (p: cli.JsonPeriodico): string => `como mucho, cada ${p.pausa ?? 30} s y ${p.por_hora ?? 12} veces en una hora`;

const PRESETS: [string, string][] = [['0 9 * * *', 'todos los días 9:00'], ['0 9 * * 1-5', 'lun–vie 9:00'],
    ['0 8-20/2 * * *', 'cada 2 h, 8–20'], ['0 * * * *', 'cada hora'], ['*/30 * * * *', 'cada 30 min'],
    ['30 18 * * 5', 'viernes 18:30'], ['0 9 1 * *', 'el 1 de cada mes']];

/** Una skill al principio del prompt («/correo personal» → correo, personal). */
const SKILL = /^\/([\w:.-]+)(?:\s+([\s\S]*))?$/;

/** El prompt de un proceso: la skill (si hay) y lo que va después, o solo el texto. */
export const armarPrompt = (skill: string, texto: string): string => {
    const s = skill.trim().replace(/^\//, ''), t = texto.trim();
    return s ? `/${s}${t ? ` ${t}` : ''}` : t;
};

/** Al revés: la skill del principio y lo que sigue; sin skill, todo es texto. */
export const leerPrompt = (mensaje: string): [string, string] => {
    const m = SKILL.exec(mensaje.trim());
    return m ? [m[1], m[2] ?? ''] : ['', mensaje.trim()];
};

/** A quién se le encarga: `agente:<clave>` o `hilo` (uno nuevo cada vez). */
type Destino = string;

interface Formulario {
    original: string; p: cli.JsonPeriodico; skills?: cli.JsonSkill[]; skillsDe?: string;
    destino: Destino; skill: string; texto: string;
}

/** Las vistas, con su ícono: los del calendario (plan.ts), y la lista. */
const MODOS: [Modo | 'lista', string, string][] = [['dia', 'el día', I.dia], ['semana', 'la semana', I.semana], ['lista', 'la lista', I.lista]];

/** El modo que se eligió la última vez (en este navegador). */
const recordado = (): Modo | 'lista' => {
    try { const m = localStorage.getItem('telar.periodicos.modo'); return m === 'semana' || m === 'lista' ? m : 'dia'; } catch { return 'dia'; }
};

export const periodicos: FabricaSeccion = ctx => {
    /** lo leído (con las corridas de la ventana), y por qué no llegó */
    let datos: cli.JsonCalendarioPer | undefined;
    let cal: Calendario | undefined;
    let error = '';
    let cargando = false;
    let modo: Modo | 'lista' = recordado();
    /** el día que se mira (en semana, cualquiera de la semana); vacío hasta la primera lectura: el de allá */
    let fecha = '';
    /** el proceso elegido en el calendario */
    let sel = '';
    /** el abierto (con su log), si hay uno; el formulario de crear o editar, si está abierto */
    let abierto: { nombre: string; log: string } | undefined;
    let form: Formulario | undefined;
    const seVe = () => ctx.seVe('periodicos');

    const ventana = (): [string, number] => (modo === 'semana' ? [fecha ? lunesDe(fecha) : '', 7] : [fecha, 1]);

    /** `pasiva`: nadie acaba de pedirla (entrar a la sección): que telar no responda lo dice la franja, y se insiste. */
    const leer = async (pasiva = false): Promise<void> => {
        if (!datos) ctx.pintar([LEYENDO]);
        cargando = true;
        await cli.insistir(() => cli.periodicosCalendario(...ventana()), () => pasiva && ctx.seVe('periodicos'), async r => {
            cargando = false;
            // en semana sin fecha todavía: la de allá, y otra vez con su lunes
            if (r.datos && modo === 'semana' && !fecha) { fecha = r.datos.ahora.slice(0, 10); await leer(pasiva); return; }
            if (r.datos) {
                datos = r.datos;
                cal = calendario(r.datos);
                if (!fecha) fecha = r.datos.desde;
            }
            error = r.datos ? '' : pasiva ? cli.motivo(r) : r.error ?? 'no contestó';
            if (seVe()) seccion.pintar();
        });
    };

    const mover = async (valor: string) => {
        const hoy = datos?.ahora.slice(0, 10) ?? fecha;
        fecha = valor === 'hoy' ? hoy : sumarDias(fecha || hoy, Number(valor) * (modo === 'semana' ? 7 : 1));
        await leer();
    };

    const cambiarModo = async (m: string) => {
        if (m !== 'dia' && m !== 'semana' && m !== 'lista') return;
        modo = m;
        try { localStorage.setItem('telar.periodicos.modo', m); } catch { /* sin almacenamiento: no se recuerda */ }
        await leer();
    };

    const ver = async (nombre: string) => {
        abierto = { nombre, log: 'leyendo…' };
        seccion.pintar();
        const r = await cli.periodicosLog(nombre);
        if (abierto?.nombre !== nombre) return;
        abierto.log = r.datos ? (r.datos.log || '(todavía no ha corrido)') : (r.error ?? 'no contestó');
        if (seVe()) seccion.pintar();
    };

    /** Corre una orden de `telar periodicos` y relee: la lista cambia (o el log, si se corrió). */
    const orden = async (args: string[]) => {
        if (args[0] === 'borrar') {
            const si = await ui.aviso(`¿Borrar el proceso «${args[1]}»? Deja de correr; el archivo anterior queda en periodicos.toml.anterior.`, 'Borrar', { destruye: true });
            if (si !== 'Borrar') return;
        }
        const r = await cli.periodicosOrden(args);
        if (!r.datos) { void ui.aviso(`telar: ${r.error ?? 'no se pudo'}`); return; }
        ui.estado(`telar: ${r.datos.hecho}`, 5000);
        if (args[0] === 'borrar') { abierto = undefined; sel = ''; }
        await leer();
        // «ahora» corre suelto: lo de recién (el log, la corrida en el calendario) se relee en unos segundos
        if (args[0] === 'ahora') {
            const nombre = args[1];
            setTimeout(() => { void leer().then(() => (abierto?.nombre === nombre ? ver(nombre) : undefined)); }, 4000);
        } else if (abierto) await ver(abierto.nombre);
    };

    const agentes = () => datos?.agentes ?? [];
    const agenteDe = (clave: string) => agentes().find(a => a.clave === clave);
    /** De quién es el hilo nuevo que abre: de un agente, o hijo de otro hilo. */
    const dueno = (p: cli.JsonPeriodico) => p.de ? `, de ${agenteDe(p.de)?.nombre ?? p.de}` : p.padre ? `, hijo de ${p.padre}` : '';
    /** Dónde corre el agente de ese destino: sus skills son las de su carpeta. */
    const carpetaDe = (destino: Destino, carpeta: string) => (destino.startsWith('agente:') ? agenteDe(destino.slice(7))?.carpeta ?? '' : carpeta);

    const abrirForm = async (original: string, p: cli.JsonPeriodico) => {
        const [skill, texto] = leerPrompt(p.mensaje);
        // uno nuevo va al agente que más usan los que ya hay; uno que existe, al suyo
        const veces = new Map<string, number>();
        for (const x of datos?.procesos ?? []) if (x.agente) veces.set(x.agente, (veces.get(x.agente) ?? 0) + 1);
        const usado = [...veces].sort((a, b) => b[1] - a[1]).map(([k]) => k).find(k => agenteDe(k));
        const destino = original ? (p.agente ? `agente:${p.agente}` : 'hilo') : (usado ? `agente:${usado}` : 'hilo');
        form = { original, p, destino, skill, texto };
        seccion.pintar();
        await Promise.all([previaHorario(p.cuando), cargarSkills(carpetaDe(destino, p.carpeta))]);
    };

    /** Uno nuevo: el formulario, con lo que suelen llevar los que ya hay (carpeta, argumentos). */
    const nuevo = () => {
        const parecido = (datos?.procesos ?? []).find(x => x.tipo === 'mensaje' && !x.agente);
        return abrirForm('', {
            nombre: '', cuando: '0 9 * * 1-5', tipo: 'mensaje', comando: '', mensaje: '', hilo: '', max_abiertos: 1,
            argumentos: parecido?.argumentos ?? ['--permission-mode', 'acceptEdits'], carpeta: parecido?.carpeta ?? '',
            descripcion: '', activo: true, proxima: '', ultima: {}, despues: [],
        });
    };

    const editar = async (nombre: string) => {
        const p = datos?.procesos.find(x => x.nombre === nombre);
        if (p) await abrirForm(nombre, { ...p, argumentos: [...p.argumentos] });
    };

    const htmlSkills = () => {
        if (!form?.skills) return '<div class="dim">leyendo las skills de allá…</div>';
        const ninguna = `<a class="skill${form.skill ? '' : ' activa'}" data-skill="" data-texto=""><b>sin skill</b><span class="dim">solo lo que escribas abajo</span></a>`;
        if (!form.skills.length) return `${ninguna}<div class="dim">no hay skills en esa carpeta</div>`;
        return ninguna + form.skills.map(x => `<a class="skill${x.nombre === form?.skill ? ' activa' : ''}" data-skill="${esc(x.nombre)}" data-texto="${esc(normalizar(`${x.nombre} ${x.descripcion}`))}" title="${esc(x.descripcion)}">`
            + `<b>/${esc(x.nombre)}</b><span class="dim">${esc(x.descripcion)}</span></a>`).join('');
    };

    /** Las próximas corridas de lo que se está escribiendo, o por qué no se entiende. */
    const previaHorario = async (cuando: string) => {
        if (!cuando.trim()) { ctx.parcial('per-previa', 'sin horario: corre solo al cambiar lo de abajo'); return; }
        const r = await cli.periodicosHorario(cuando);
        const d = r.datos;
        const html = !d ? `<span class="falla">${esc(r.error ?? 'no contestó')}</span>`
            : !d.valido ? `<span class="falla">${esc(d.error)}</span>`
            : 'las próximas: ' + d.proximas.map(x => `<b>${esc(diaHora(x))}</b>`).join(' · ')
              + (d.proximas[0] ? ` <span class="dim">(en ${esc(enCuanto(d.proximas[0]))})</span>` : '');
        ctx.parcial('per-previa', html);
    };

    const cargarSkills = async (carpeta: string) => {
        const f = form;
        if (!f || (f.skills && f.skillsDe === carpeta)) return;
        f.skills = undefined;
        ctx.parcial('per-skills', htmlSkills());
        const r = await cli.periodicosSkills(carpeta);
        if (form !== f) return;
        f.skills = r.datos?.skills ?? [];
        f.skillsDe = carpeta;
        ctx.parcial('per-skills', r.datos ? htmlSkills() : `<div class="falla">${esc(r.error ?? 'no contestó')}</div>`);
    };

    const guardar = async (valor: string) => {
        const f = form;
        if (!f) return;
        const d = JSON.parse(valor) as { nombre: string; descripcion: string; tipo: string; skill: string; texto: string; destino: string;
            comando: string; hilo: string; padre: string; max: string; args: string; cuando: string; al: string; que: string; direccion: string; quien: string; carpeta: string; activo: boolean; despues: string[] };
        const nombre = f.original || d.nombre.trim();
        const args = d.args.split('\n').map(x => x.trim()).filter(Boolean);
        const mensaje = armarPrompt(d.skill, d.texto);
        if (!nombre) { ctx.parcial('per-error', 'falta el nombre'); return; }
        if (d.tipo === 'mensaje' && !mensaje) { ctx.parcial('per-error', 'elige una skill o escribe qué pedirle (o las dos)'); return; }
        const al = d.al.trim().replace(/^cambio:/, '');
        if (!d.cuando.trim() && !al) { ctx.parcial('per-error', 'falta cuándo corre: un horario, al cambiar algo, o los dos'); return; }
        const lista = [f.original ? 'editar' : 'nuevo', nombre, '--cuando', d.cuando.trim(), '--descripcion', d.descripcion.trim()];
        if (d.tipo === 'mensaje') {
            lista.push('--mensaje', mensaje);
            if (d.destino.startsWith('agente:')) lista.push('--agente', d.destino.slice(7));
            else {
                // de un agente residente, `--de`: es suyo sin colgar de él; de otro hilo, `--padre`. El telar de la máquina donde
                // viven puede ser de antes y no saber de `--de`: solo si lo tiene o lo tenía
                const deAgente = agentes().find(a => a.nombre === d.padre.trim());
                lista.push('--agente', '', '--hilo', d.hilo.trim(), '--padre', deAgente ? '' : d.padre.trim());
                if (deAgente || f.p.de) lista.push('--de', deAgente?.clave ?? '');
                lista.push('--max', d.max.trim() || '1', '--carpeta', d.carpeta.trim());
                if (args.length) lista.push(...args.map(a => `--arg=${a}`));
                else if (f.original) lista.push('--sin-args');
            }
        } else {
            lista.push('--comando', d.comando.trim(), '--carpeta', d.carpeta.trim());
            if (f.original) lista.push('--sin-args');
        }
        // «al cambiar», solo si lo tiene o lo tenía: el telar de la máquina donde viven puede ser de antes
        if (al || f.p.al) lista.push('--al', al ? `cambio:${al}` : '');
        // de cada filtro, lo que se cambió: partir por comas lo que nadie tocó rompería un nombre que lleva una
        if (al) for (const k of ['que', 'direccion', 'quien'] as const) {
            if (d[k].trim() === (f.p[k] ?? []).join(', ')) continue;
            const v = d[k].split(',').map(x => x.trim()).filter(Boolean);
            lista.push(...(v.length ? v : ['']).map(x => `--${k}=${x}`));
        }
        if (d.despues.length) lista.push('--despues', d.despues.join(','));
        else if (f.original) lista.push('--sin-despues');
        if (f.original) lista.push('--activo', d.activo ? 'si' : 'no');
        else if (!d.activo) lista.push('--pausado');
        ctx.parcial('per-error', '<span class="dim">guardando…</span>');
        const r = await cli.periodicosOrden(lista);
        if (!r.datos) { ctx.parcial('per-error', esc(r.error ?? 'no se pudo')); return; }
        ui.estado(`telar: ${r.datos.hecho}`, 5000);
        form = undefined;
        sel = nombre;
        await leer();
    };

    /** Qué día o qué semana se mira. */
    const dondeVa = (): string => {
        const [desde] = ventana();
        return modo === 'semana' && desde ? `${fechaCorta(desde, false)} – ${fechaCorta(sumarDias(desde, 6))}` : fecha ? fechaCorta(fecha) : '';
    };

    /** Lo suyo en la barra de la pantalla: las vistas y, en las que tienen fecha, moverse (como el calendario: plan.ts). */
    const enBarra = (): EnBarra => {
        const hoy = datos?.ahora.slice(0, 10) ?? '';
        const semana = modo === 'semana', que = semana ? 'la semana' : 'el día';
        const esHoy = semana ? lunesDe(hoy) === ventana()[0] : fecha === hoy;
        return { vistas: MODOS.map(([m, nombre, icono]) => ({ accion: 'per-modo', valor: m, icono, nombre, si: m === modo })),
            acciones: modo === 'lista' ? [] : [
                { accion: 'per-mover', valor: '-1', icono: I.atras, ayuda: `${que} anterior ([)`, clase: 'familia' },
                { accion: 'per-mover', valor: '1', icono: I.siguiente, ayuda: `${que} siguiente (])` },
                ...esHoy ? [] : [{ accion: 'per-mover', valor: 'hoy', icono: I.casa, ayuda: semana ? 'esta semana' : 'hoy' }]] };
    };

    const cuantos = () => {
        const lista = datos?.procesos ?? [];
        return `${datos?.maquina ? `${datos.maquina} · ` : ''}${lista.filter(p => p.activo).length} de ${lista.length} activos${datos?.zona ? ` · hora de ${datos.zona}` : ''}`;
    };
    const masNuevo = botonNuevo({ accion: 'per-nuevo' }, 'un proceso nuevo (+): una skill o un prompt para un agente, o un comando');
    const ninguno = (archivo: string) => nota(`Ninguno todavía: el «+» crea uno. Se guardan en ${esc(archivo)}.`);

    /** El de un módulo o de un [disparadores.x] se cambia allá: pausarlo, editarlo o borrarlo aquí era un 409. */
    const deAfueraDe = (p: cli.JsonPeriodico) => (p.disparador ? `[disparadores.${p.nombre}] en la configuración` : p.modulo ? `el modulo.toml de ${p.modulo}` : '');
    /** Lo que se sabe de un proceso: cada cosa con su nombre, en dos columnas. */
    const tabla = (filas: [string, string][]) => `<dl class="per-datos">${filas.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;

    /** El ⋯ del elegido. */
    const menuDe = async (nombre: string, msg?: MensajeDia) => {
        const p = datos?.procesos.find(x => x.nombre === nombre);
        if (!p) return;
        const e = await ui.menu([
            { label: p.activo ? 'pausarlo' : 'activarlo', description: p.activo ? 'no corre hasta que lo actives' : 'vuelve a correr solo', icono: p.activo ? I.pausa : I.correr, color: C.cambiar, como: 'pausa' },
            { label: 'editarlo', icono: I.editar, color: C.cambiar, como: 'editar' },
            { label: 'borrarlo…', description: 'deja de correr', icono: I.descartar, color: C.quitar, como: 'borrar' },
        ], msg?.donde, nombre);
        if (e?.como === 'pausa') await orden([p.activo ? 'pausar' : 'activar', nombre]);
        if (e?.como === 'editar') await editar(nombre);
        if (e?.como === 'borrar') await orden(['borrar', nombre]);
    };

    /** Lo que es el elegido, de qué depende y lo que se le hace, debajo del calendario. */
    const htmlDetalle = (c: Calendario, nombre: string) => {
        const p = c.d.procesos.find(x => x.nombre === nombre);
        if (!p) return nota('Elige un proceso (su nombre o uno de sus círculos) para ver qué es, de qué depende y qué hacerle.');
        const dst = p.destino;
        const ag = dst?.agente ? agenteDe(dst.agente)?.nombre ?? dst.agente : '';
        const [skill, texto] = leerPrompt(p.mensaje);
        const r = relaciones(c, p.nombre);
        const filas: [string, string][] = [
            ['qué', p.tipo === 'mensaje' ? (skill ? `/${skill}${texto ? ` · y después: ${texto}` : ''}` : `prompt: ${texto}`) : `$ ${p.comando}`],
            ['a quién', dst?.tipo === 'agente' ? `${ag}${dst.inferido ? ' (se lo encarga el comando)' : ''}: comparte su casilla con los de su grupo`
                : dst?.tipo === 'hilo' ? `un hilo nuevo, «${p.hilo || p.nombre}»${dueno(p)}, en ${p.carpeta || '~'} · hasta ${p.max_abiertos} abierto(s)` : 'nadie: el comando corre solo'],
            ...(p.cuando ? [['cuándo', `${horasDe(c, p) || '—'} · cron ${p.cuando}`] as [string, string]] : []),
            ...(p.al ? [['al cambiar', `${alCambiar(p)} · ${diceFreno(p)}`] as [string, string]] : []),
            ...(p.proxima ? [['la próxima', `${diaHora(p.proxima)} (en ${enCuanto(p.proxima)})`] as [string, string]] : []),
            ['la última', p.ultima.inicio ? `${diaHora(p.ultima.inicio)} · ${p.ultima.resultado ?? 'corriendo'}${dicePor(p)} · hace ${haceCorto(p.ultima.inicio)}` : 'nunca'],
            ...(r.usa.length ? [['usa lo de', r.usa.join(', ') + (p.despues_falta?.length ? ` (no existe: ${p.despues_falta.join(', ')})` : '')] as [string, string]] : []),
            ...(r.loUsan.length ? [['lo usan', r.loUsan.join(', ')] as [string, string]] : []),
            ...(r.juntas.length ? [['se junta con', r.juntas.slice(0, 6).map(j => `${j.con} (${fechaCorta(j.en.slice(0, 10), false)} ${j.en.slice(11, 16)}, ${Math.abs(j.antes)} min ${j.antes > 0 ? 'antes' : 'después'})`).join(' · ')
                + (r.juntas.length > 6 ? ` y ${r.juntas.length - 6} más` : '')] as [string, string]] : []),
        ];
        const deAfuera = deAfueraDe(p);
        const acciones: Accion[] = [
            { accion: 'per-orden', icono: I.correr, ayuda: 'correrlo ahora', datos: { valor: JSON.stringify(['ahora', p.nombre]) } },
            { accion: 'per-ver', icono: I.ficha, ayuda: 'su ficha y su log', datos: { valor: p.nombre } },
            ...deAfuera ? [] : [{ accion: 'per-menu', icono: I.menu, ayuda: 'pausarlo, editarlo, borrarlo', datos: { valor: p.nombre } }]];
        return grupo({ clave: 'periodicos:elegido', titulo: p.nombre, ayuda: 'el proceso elegido', acciones, filas: () =>
            item({ titulo: dicePeriodico(p), inicio: [S.periodico(p)], ...p.descripcion ? { sufijo: [{ texto: p.descripcion, tono: 'tenue' as const }] } : {}, apagada: !p.activo })
            + tabla([...filas, ...deAfuera ? [['se cambia en', deAfuera] as [string, string]] : []]) });
    };

    const pintarCalendario = (c: Calendario) => {
        const m: Modo = modo === 'semana' ? 'semana' : 'dia';
        ctx.pintar([...falla(error), secciones([
            grupo({ clave: 'periodicos:calendario', titulo: `${dondeVa()}${cargando ? ' …' : ''}`, ayuda: cuantos(), nuevo: masNuevo,
                filas: () => (c.d.procesos.length ? '' : ninguno(c.d.archivo)) + `<div class="per-calendario">${htmlLeyenda()}${htmlCalendario(c, m, sel)}</div>` + nota(esc(cuantos())) }),
            htmlDetalle(c, sel)])], enBarra());
    };

    const pintarLista = () => {
        const lista = datos?.procesos ?? [];
        const fila = (p: cli.JsonPeriodico) => {
            const que = p.tipo === 'mensaje' ? `${p.mensaje}${p.agente ? ` → ${agenteDe(p.agente)?.nombre ?? p.agente}` : ''}` : p.comando;
            const cuando = p.activo ? (p.proxima ? `en ${enCuanto(p.proxima)}` : p.al ? 'al cambiar' : '—') : 'pausado';
            const ultima = p.ultima.inicio ? `hace ${haceCorto(p.ultima.inicio)}` : 'nunca';
            return item({ titulo: p.nombre, inicio: [S.periodico(p, dicePeriodico(p))], sufijo: [{ texto: que, tono: 'tenue' }], apagada: !p.activo,
                meta: { texto: cuando, ayuda: `${p.cuando || (p.al ?? '')} · la última: ${ultima}` }, accion: 'per-ver', datos: { valor: p.nombre },
                ayuda: `${p.descripcion ? p.descripcion + '\n' : ''}${dicePeriodico(p)} · la última: ${ultima}\nclic: su ficha y su log` });
        };
        ctx.pintar([...falla(error), !datos ? LEYENDO : grupo({ clave: 'periodicos:lista', titulo: 'procesos', cuenta: lista.length, ayuda: cuantos(), nuevo: masNuevo,
            filas: () => (lista.map(fila).join('') || ninguno(datos?.archivo ?? '')) + nota(esc([cuantos(), datos?.archivo].filter(Boolean).join(' · '))) })], enBarra());
    };

    const pintarFicha = () => {
        const p = datos?.procesos.find(x => x.nombre === abierto?.nombre);
        if (!abierto || !p) { abierto = undefined; seccion.pintar(); return; }
        const args = (a: string[]) => JSON.stringify(a);
        const deAfuera = deAfueraDe(p);
        const botones: Boton[] = [
            { texto: 'correr ahora', tecla: '⏎', accion: 'per-orden', valor: args(['ahora', p.nombre]) },
            ...deAfuera ? [] : [
                { texto: p.activo ? 'pausar' : 'activar', tecla: '1', accion: 'per-orden', valor: args([p.activo ? 'pausar' : 'activar', p.nombre]), color: C.cambiar },
                { texto: 'editar', tecla: '2', accion: 'per-editar', valor: p.nombre, color: C.cambiar },
                { texto: 'borrar', tecla: '3', accion: 'per-orden', valor: args(['borrar', p.nombre]), tono: 'peligro' as const }],
        ];
        ctx.teclas.set('⏎', () => orden(['ahora', p.nombre]));
        if (!deAfuera) {
            ctx.teclas.set('1', () => orden([p.activo ? 'pausar' : 'activar', p.nombre]));
            ctx.teclas.set('2', () => editar(p.nombre));
            ctx.teclas.set('3', () => orden(['borrar', p.nombre]));
        }
        const ag = p.agente ? agenteDe(p.agente)?.nombre ?? p.agente : '';
        const filas: [string, string][] = [
            ...(deAfuera ? [['se cambia en', deAfuera] as [string, string]] : []),
            ...(p.al ? [['al cambiar', `${alCambiar(p)} · ${diceFreno(p)}`] as [string, string]] : []),
            ['cuándo', `${p.cuando || 'sin horario'}${p.proxima ? ` · la próxima ${diaHora(p.proxima)} (en ${enCuanto(p.proxima)})` : ''}`],
            p.tipo === 'mensaje' ? ['prompt', p.mensaje] : ['comando', p.comando],
            ...(p.tipo === 'mensaje' ? [['a quién', ag ? `${ag}, en su sesión de siempre` : `un hilo nuevo, «${p.hilo || p.nombre}»${dueno(p)} · hasta ${p.max_abiertos} abierto(s)`] as [string, string]] : []),
            ...(p.despues?.length ? [['usa lo de', p.despues.join(', ')] as [string, string]] : []),
            ...(p.argumentos.length && !ag ? [['argumentos', p.argumentos.join(' ')] as [string, string]] : []),
            ...(p.carpeta && !ag ? [['carpeta', p.carpeta] as [string, string]] : []),
            ['última', p.ultima.inicio ? `${diaHora(p.ultima.inicio)} · ${p.ultima.resultado ?? 'corriendo'}${dicePor(p)}${p.ultima.hilo ? ` · «${p.ultima.hilo}»` : ''}` : 'nunca'],
        ];
        const log = abierto.log;
        ctx.pintar([secciones([
            grupo({ clave: 'periodicos:ficha', titulo: p.nombre, ayuda: p.descripcion || 'un proceso periódico', filas: () =>
                item({ titulo: dicePeriodico(p), inicio: [S.periodico(p)], ...p.descripcion ? { sufijo: [{ texto: p.descripcion, tono: 'tenue' as const }] } : {}, apagada: !p.activo }) + tabla(filas) + pieBotones(botones) }),
            grupo({ clave: 'periodicos:log', titulo: 'log', ayuda: 'lo último que escribió', filas: () => `<pre class="per-log">${esc(log)}</pre>` }),
        ])], { volver: { accion: 'periodicos', icono: I.atras, ayuda: 'volver a los periódicos (⎋)' } });
    };

    const pintarForm = (f: Formulario) => {
        const p = f.p;
        const campo = (etiqueta: string, html: string, ayuda = '', clase = '') =>
            `<label class="per-campo${clase ? ` ${clase}` : ''}"><span class="etiqueta">${esc(etiqueta)}</span><span class="control">${html}`
            + `${ayuda ? `<span class="ayuda dim">${esc(ayuda)}</span>` : ''}</span></label>`;
        const opcion = (atr: string, valor: string, rige: boolean, html: string, titulo = '', extra = '') =>
            opcionUna(html, rige, ` ${atr}="${esc(valor)}"${extra}${titulo ? ` title="${esc(titulo)}"` : ''}`);
        const destinos = [...agentes().map(a => opcion('data-per-destino', `agente:${a.clave}`, f.destino === `agente:${a.clave}`,
                `<span class="per-icono">${esc(a.icono || a.nombre.slice(0, 1).toUpperCase())}</span>${esc(a.nombre)}`, `se lo encarga a ${a.nombre}: su sesión de siempre, sus skills y sus permisos`, ` data-carpeta="${esc(a.carpeta)}"`)),
            opcion('data-per-destino', 'hilo', f.destino === 'hilo', `<span class="per-icono i">${I.terminal}</span>hilo nuevo`, 'abre un hilo nuevo cada vez, en la carpeta que digas')];
        const otros = (datos?.procesos ?? []).filter(x => x.nombre !== f.original);
        const tras = otros.map(x => siNo({ si: (p.despues ?? []).includes(x.nombre), texto: x.nombre, ayuda: x.descripcion, datos: { 'per-tras': x.nombre } })).join('');
        const dice = f.skill ? `/${f.skill}${f.texto ? ` ${f.texto}` : ''}` : f.texto;
        // de quién es cada hilo que abre: de nadie, de un agente (sin colgar de él) o hijo del que diga el archivo
        const suyo = p.de ? agenteDe(p.de)?.nombre ?? p.de : p.padre ?? '';
        const candidatos = [...new Set([...agentes().map(a => a.nombre), ...(suyo ? [suyo] : [])])];
        const padres = [opcion('data-per-padre', '', !suyo, 'nadie', 'va suelto en la barra'),
            ...candidatos.map(n => opcion('data-per-padre', n, suyo === n, esc(n),
                agentes().some(a => a.nombre === n) ? `es de ${n}: con su ícono, su mundo y sus etiquetas` : `cuelga de «${n}»`))].join('');
        ctx.pintar([`<div id="form-per" class="${p.al ? 'con-al ' : ''}tipo-${p.tipo} destino-${f.destino === 'hilo' ? 'hilo' : 'agente'}" data-destino="${esc(f.destino)}">`,
            item({ titulo: f.original ? `editar «${f.original}»` : 'un proceso nuevo', ...datos?.maquina ? { sufijo: [{ texto: `en ${datos.maquina}`, tono: 'tenue' }] } : {} }),
            campo('nombre', `<input id="per-nombre" value="${esc(p.nombre)}" placeholder="resumen-diario" spellcheck="false"${f.original ? ' disabled' : ''}>`,
                f.original ? 'el nombre no se cambia' : 'minúsculas, números, - y _ (al elegir una skill, se propone el suyo)'),
            campo('para qué', `<input id="per-desc" value="${esc(p.descripcion)}" placeholder="en una línea, para acordarte">`),
            campo('qué hace', `<span class="elegir-una">${opcion('data-per-tipo', 'mensaje', p.tipo === 'mensaje', 'le pide algo a un agente')}`
                + `${opcion('data-per-tipo', 'comando', p.tipo === 'comando', 'corre un comando de shell')}</span>`),
            `<div class="solo-mensaje">`,
            campo('a quién', `<span class="elegir-una">${destinos.join('')}</span>`,
                'un agente residente (lo hace en su sesión de siempre; los de un mismo agente comparten su casilla) o un hilo nuevo cada vez'),
            campo('skill', `<input type="hidden" id="per-skill" value="${esc(f.skill)}">`
                + barraBuscar({ id: 'per-skill-filtro', placeholder: 'skills', ayuda: 'buscar por el nombre o lo que hace' })
                + `<div id="per-skills" class="skills">${htmlSkills()}</div>`, 'opcional: las de la carpeta de quien lo hace'),
            campo('y después', `<textarea id="per-mensaje" rows="3" placeholder="lo que va después de la skill; sin skill, todo lo que se le pide" spellcheck="false">${esc(f.texto)}</textarea>`
                + `<span class="per-dice">le llega: <code id="per-dice">${esc(dice) || '—'}</code></span>`, 'una skill, un texto, o las dos: al menos una'),
            `<div class="solo-hilo">`,
            campo('hilo', `<input id="per-hilo" value="${esc(p.hilo)}" placeholder="${esc(p.nombre || 'el nombre del proceso')}">`, 'su nombre; se le agrega la fecha y la hora'),
            campo('abiertos', `<input id="per-max" type="number" min="1" value="${p.max_abiertos}">`, 'con tantos sin cerrar, esa vez no abre otro'),
            campo('es de', `<span class="elegir-una">${padres}</span>`,
                'opcional: cada hilo que abre es de ese agente (su ícono, su mundo, sus etiquetas), sin colgar de él en la barra'),
            campo('argumentos', `<textarea id="per-args" rows="3" spellcheck="false">${esc(p.argumentos.join('\n'))}</textarea>`, 'para el agente, uno por línea (permisos, herramientas)'),
            `</div></div><div class="solo-comando">`,
            campo('comando', `<input id="per-comando" value="${esc(p.comando)}" placeholder="~/bin/resumen --corto" spellcheck="false">`, 'una línea de bash; su salida queda en el log'),
            `</div>`,
            campo('carpeta', `<input id="per-carpeta" value="${esc(p.carpeta)}" placeholder="~ (el hogar)" spellcheck="false">`,
                'dónde corre: las skills de la lista son las de ahí', 'solo-carpeta'),
            campo('cuándo', `<input id="per-cuando" value="${esc(p.cuando)}" spellcheck="false">`
                + `<span class="presets">${PRESETS.map(([c, n]) => `<a data-per-horario="${esc(c)}" title="${esc(c)}">${esc(n)}</a>`).join('')}</span>`
                + `<div id="per-previa" class="dim">…</div>`, 'cron: minuto hora día-del-mes mes día-de-la-semana. Vacío, si corre solo al cambiar algo'),
            campo('al cambiar', `<input id="per-al" value="${esc((p.al ?? '').replace(/^cambio:/, ''))}" placeholder="tareas" spellcheck="false">`,
                `opcional: corre cuando algo de eso cambia, en cualquier máquina (tareas, proyectos, notas…); ${diceFreno(p)}`),
            `<div class="solo-al">`,
            campo('qué le pasó', `<input id="per-que" value="${esc((p.que ?? []).join(', '))}" placeholder="completar" spellcheck="false">`, 'solo esos cambios, separados por comas; con ! delante, los que no. Vacío, todos'),
            campo('a qué', `<input id="per-direccion" value="${esc((p.direccion ?? []).join(', '))}" placeholder="tarea:T84, proyecto:*" spellcheck="false">`, 'su dirección; * es cualquier cosa'),
            campo('quién', `<input id="per-quien" value="${esc((p.quien ?? []).join(', '))}" placeholder="persona, !hilo:Faro" spellcheck="false">`, 'lo que hace este mismo proceso no lo hace correr nunca'),
            `</div>`,
            ...(otros.length ? [campo('usa lo de', `<span class="opciones tras">${tras}</span>`,
                'opcional: los procesos cuyo resultado usa este (el plan de la noche, la retro de la tarde). Se dibuja en el calendario; cron no espera a nadie')] : []),
            campo('activo', siNo({ id: 'per-activo', si: p.activo, texto: 'corre solo', ayuda: 'si corre solo: a su hora, o al cambiar algo' })),
            `<div id="per-error" class="falla"></div>`,
            pieBotones([{ texto: f.original ? 'guardar' : 'crear', tecla: '⌘⏎', accion: 'per-guardar' }, cancelar('cancelar', 'per-cancelar')]),
            '</div>'], { volver: { accion: 'per-cancelar', icono: I.atras, ayuda: 'volver sin guardar (⎋)' } });
    };

    const seccion = {
        clave: 'periodicos',
        nombre: 'periódicos',
        ayuda: 'los procesos que corren solos, en un calendario: qué corrió, qué viene, a quién le llega y de qué depende',
        abrir: () => leer(true),
        pintar(): void {
            ctx.teclas.clear();
            if (form) { pintarForm(form); return; }
            if (abierto) { pintarFicha(); return; }
            ctx.teclas.set('+', () => nuevo());
            if (modo !== 'lista') {
                ctx.teclas.set('[', () => mover('-1'));
                ctx.teclas.set(']', () => mover('1'));
            }
            if (modo === 'lista' || !cal) pintarLista();
            else pintarCalendario(cal);
        },
        async accion(accion: string, valor: string, m?: MensajeDia): Promise<boolean> {
            switch (accion) {
                // ⎋ desde la ficha: al calendario (o a la lista)
                case 'periodicos': abierto = undefined; form = undefined; await leer(); return true;
                case 'per-ver': if (valor) await ver(valor); return true;
                case 'per-sel': sel = sel === valor ? '' : valor; seccion.pintar(); return true;
                case 'per-mover': await mover(valor); return true;
                case 'per-modo': await cambiarModo(valor); return true;
                case 'per-ver-dia': if (valor) { fecha = valor; await cambiarModo('dia'); } return true;
                case 'per-menu': if (valor) await menuDe(valor, m); return true;
                case 'per-nuevo': await nuevo(); return true;
                case 'per-editar': if (valor) await editar(valor); return true;
                case 'per-guardar': if (valor) await guardar(valor); return true;
                case 'per-cancelar': form = undefined; seccion.pintar(); return true;
                case 'per-orden': if (valor) await orden(JSON.parse(valor) as string[]); return true;
            }
            return false;
        },
        async mensaje(m: MensajeDia): Promise<boolean> {
            if (m.tipo === 'per-horario') { await previaHorario(m.valor ?? ''); return true; }
            if (m.tipo === 'per-skills') {
                if (form) form.destino = m.accion || form.destino;
                await cargarSkills(m.valor ?? '');
                return true;
            }
            return false;
        },
    };
    return seccion;
};
