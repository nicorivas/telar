// Quién entra al bus (telar.personas): los pedidos de entrada esperando, con aprobar y rechazar; las cuentas con
// su rol (dueño, admin, miembro), con cambiarlo y quitarla. Solo para el dueño del bus y los admin: a un miembro
// la API le dice que no (403) y la sección se esconde. Lo mismo, en la terminal: `telar bus personas|pedidos|…`.

import * as cli from '../../../cli';
import { pieBotones } from '../../../componentes/boton';
import { item } from '../../../componentes/item';
import { secciones } from '../../../componentes/seccion';
import * as senales from '../../../componentes/senales';
import { esc, fechaCorta } from '../../../estilo';
import { modelo } from '../../../modelo';
import type { MensajeDia } from '../vista';
import * as ui from '../../../web/ui';
import { grupo } from './grupos';
import { falla, LEYENDO, nota, type FabricaSeccion } from './seccion';
import { C, I } from '../../../web/iconos';

const fecha = (s: number) => fechaCorta(new Date(s * 1000).toISOString());

export const personas: FabricaSeccion = ctx => {
    let datos: cli.JsonPersonas | undefined;
    let error = '';
    /** false si la API dijo que esta persona no administra el bus: la sección no va en el menú */
    let administra: boolean | undefined;

    const recibir = (r: cli.Respuesta<cli.JsonPersonas>, dice: string) => {
        if (r.datos) { datos = r.datos; administra = true; }
        else if (/no administras|no administra el bus/.test(r.error ?? '')) administra = false;
        error = dice;
        if (ctx.seVe('personas')) seccion.pintar();
    };

    const hacer = async (accion: 'aprobar' | 'rechazar' | 'quitar' | 'rol', d: { pedido?: string; nombre?: string; rol?: string }) => {
        const r = await cli.personasAccion(accion, d);
        if (!r.datos) { void ui.falla(`telar: no se pudo: ${r.error ?? 'sin respuesta'}`); return; }
        datos = r.datos;
        if (r.datos.falta) void ui.aviso(`telar: ${r.datos.hecho ?? 'hecho'}, pero falta recargar el bus: ${r.datos.falta}`);
        else void ui.estado(`telar: ${r.datos.hecho ?? 'hecho'}`, 5000);
        if (ctx.seVe('personas')) seccion.pintar();
    };

    const aprobar = async (pid: string) => {
        const p = datos?.pedidos.find(x => x.id === pid);
        if (!p) return;
        const e = await ui.elegir([
            { label: `aprobar a ${p.persona} como miembro`, description: 'su cuenta y nada más', id: 'miembro' },
            { label: `aprobar a ${p.persona} como admin`, description: 'aprueba pedidos y maneja cuentas, como tú', id: 'admin' },
        ], { titulo: `${p.persona} pide entrar`, placeholder: 'con qué rol entra' });
        if (e) await hacer('aprobar', { pedido: pid, rol: e.id });
    };

    const quitar = async (nombre: string) => {
        // lo que destruye: el foco parte en «cancelar», y quitarla es ⌘⌫ (un ⏎ distraído no le quita la cuenta a nadie)
        const si = await ui.aviso(`¿Quitarle la cuenta a ${nombre}?`, 'Quitar la cuenta',
            { detalle: 'Su telar deja de conectarse al bus; para volver, pide entrar de nuevo.', destruye: true });
        if (si === 'Quitar la cuenta') await hacer('quitar', { nombre });
    };

    /** Quien pidió entrar, con de dónde lo pidió. El que espera se contesta ahí mismo. */
    const pedido = (p: cli.JsonPedidoEntrada) => {
        const pendiente = p.estado === 'pendiente';
        const de = [p.tailscale, p.desde, p.equipo ? `equipo ${p.equipo}` : ''].filter(Boolean).join(' · ');
        return item({ titulo: p.persona, inicio: [pendiente ? senales.atencion('espera', false, 'espera que le contestes') : null],
            sufijo: [{ texto: pendiente ? 'pide entrar' : [`${p.estado}${p.por ? ` por ${p.por}` : ''}`, de].filter(Boolean).join(' · '), tono: 'tenue' }],
            meta: { texto: fecha(pendiente ? p.cuando : (p.decidido ?? p.cuando)), ayuda: pendiente ? 'cuándo lo pidió' : 'cuándo se decidió' }, ayuda: de })
            + (pendiente ? nota(esc(de)) + pieBotones([
                { texto: 'aprobar', accion: 'personas-aprobar', valor: p.id, icono: I.persona, color: C.hecho, ayuda: 'su cuenta entra al bus y su telar se conecta solo; antes se elige con qué rol' },
                { texto: 'rechazar', accion: 'personas-rechazar', valor: p.id, icono: I.cerrar, tono: 'callado', ayuda: 'no entra; puede pedirlo de nuevo' },
            ]) : '');
    };

    const cuenta = (c: cli.JsonCuenta) => {
        const yo = c.nombre === datos?.quien, dueno = c.rol === 'dueño';
        return item({ titulo: c.nombre, inicio: [null], sufijo: [{ texto: `${yo ? 'tú · ' : ''}${c.rol}${dueno ? ': corre el bus' : ''}`, tono: 'tenue' }],
            ...dueno ? {} : { menu: { accion: 'personas-menu', icono: I.menu, ayuda: `lo que se puede hacer con la cuenta de ${c.nombre}`, datos: { valor: c.nombre } } } });
    };

    /** El ⋯ de una cuenta: cambiarle el rol, o quitarla (la propia, no). */
    const menuDe = async (nombre: string, m?: MensajeDia) => {
        const c = datos?.personas.find(x => x.nombre === nombre);
        if (!c) return;
        const admin = c.rol === 'admin';
        const e = await ui.menu([
            { label: admin ? 'hacer miembro' : 'hacer admin', description: admin ? 'deja de administrar el bus' : 'aprueba pedidos y maneja cuentas, salvo la del dueño',
                icono: I.persona, color: C.cambiar, como: 'rol' },
            ...c.nombre === datos?.quien ? [] : [{ label: 'quitar la cuenta', description: 'su telar deja de conectarse al bus', icono: I.descartar, color: C.quitar, como: 'quitar' }],
        ], m?.donde, nombre);
        if (e?.como === 'rol') await hacer('rol', { nombre, rol: admin ? 'miembro' : 'admin' });
        else if (e?.como === 'quitar') await quitar(nombre);
    };

    const seccion = {
        clave: 'personas',
        get nombre(): string {
            const n = datos?.pedidos.filter(p => p.estado === 'pendiente').length ?? 0;
            return n ? `personas (${n})` : 'personas';
        },
        ayuda: 'quién tiene cuenta en el bus, con qué rol, y quién pidió entrar',
        visible: () => modelo.hayBus && administra !== false,
        abrir: async () => {
            seccion.pintar();
            await cli.insistir(() => cli.personas(), () => ctx.seVe('personas'), r => recibir(r, cli.motivo(r, 'no pude leer las cuentas del bus')));
        },
        pintar(): void {
            if (!datos) { ctx.pintar([...falla(error), ...error ? [] : [LEYENDO]]); return; }
            const d = datos;
            const pendientes = d.pedidos.filter(p => p.estado === 'pendiente'), decididos = d.pedidos.filter(p => p.estado !== 'pendiente');
            ctx.pintar([...falla(error), secciones([
                grupo({ clave: 'personas:pedidos', titulo: 'pedidos de entrada', cuenta: pendientes.length, ayuda: 'quien pidió entrar al bus y espera que le contestes',
                    acciones: [{ accion: 'personas-leer', icono: I.releer, ayuda: 'volver a leer' }],
                    filas: () => pendientes.map(pedido).join('')
                        || nota('Nadie esperando. Quien quiera entrar corre <code>telar instalar --unirse</code> en el repositorio del equipo.') }),
                grupo({ clave: 'personas:cuentas', titulo: 'cuentas', cuenta: d.personas.length, ayuda: `quién tiene cuenta en el bus de ${d.dueno}, y con qué rol`,
                    filas: () => d.personas.map(cuenta).join('') + nota(`El bus es de ${esc(d.dueno)}; tú eres ${esc(d.rol)}.`) }),
                decididos.length ? grupo({ clave: 'personas:decididos', titulo: 'decididos', cuenta: decididos.length, ayuda: 'los pedidos contestados en las últimas dos semanas',
                    filas: () => decididos.map(pedido).join('') }) : '',
            ])]);
        },
        async accion(accion: string, valor: string, m?: MensajeDia): Promise<boolean> {
            switch (accion) {
                case 'personas-leer': { const r = await cli.personas(); recibir(r, r.datos ? '' : r.error ?? 'no pude leer las cuentas del bus'); return true; }
                case 'personas-aprobar': if (valor) await aprobar(valor); return true;
                case 'personas-rechazar': if (valor) await hacer('rechazar', { pedido: valor }); return true;
                case 'personas-menu': if (valor) await menuDe(valor, m); return true;
            }
            return false;
        },
    };
    return seccion;
};
