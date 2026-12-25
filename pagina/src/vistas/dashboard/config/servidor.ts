// El servidor que aloja a otras personas (telar.alojamiento): cada alojado con sus topes de memoria y CPU y la
// versión de su telar («actualizar» le instala la del servidor), y los topes con que nacen los nuevos. Cada tope se cambia
// donde se ve (los de un alojado se aplican ya, sin cortar nada suyo).
// Solo para quien administra el bus: a los demás la API les dice que no y la sección se esconde. Aprobar, rechazar
// y quitar lugares sigue en «máquinas»; en la terminal, `telar servidor …`.

import * as cli from '../../../cli';
import { item, type Pieza } from '../../../componentes/item';
import { secciones } from '../../../componentes/seccion';
import * as senales from '../../../componentes/senales';
import { fechaCorta } from '../../../estilo';
import { modelo } from '../../../modelo';
import * as ui from '../../../web/ui';
import { camposDeConfig, type CampoConfig } from './campos-config';
import { grupo } from './grupos';
import { falla, LEYENDO, nota, type FabricaSeccion } from './seccion';
import { I } from '../../../web/iconos';

const ESTADO: Record<string, string> = {
    pendiente: 'pide un lugar', preparando: 'preparándose', activo: 'activo', 'falló': 'falló', rechazado: 'rechazado', quitado: 'quitado',
};

export const servidor: FabricaSeccion = ctx => {
    let datos: cli.JsonAlojamiento | undefined;
    let error = '';
    /** false si la API dijo que esta persona no administra el servidor (o no hay uno): la sección no va en el menú */
    let administra: boolean | undefined;
    /** al que se le está pidiendo la versión nueva */
    let pidiendo = '';

    const recibir = (r: cli.Respuesta<cli.JsonAlojamiento>, dice: string) => {
        if (r.datos) { datos = r.datos; administra = r.datos.administra; if (r.datos.alojamientos.some(a => a.actualizando)) vigilar(); }
        else if (/no administra|no hay bus|nadie atiende|no es el servidor/.test(r.error ?? '')) administra = false;
        error = dice;
        if (ctx.seVe('servidor')) seccion.pintar();
    };

    /** Los dos topes de alguien ('' son los nuevos). Van juntos en la orden: al cambiar uno, el otro va como está. */
    const topesDe = (persona: string) => {
        const t = persona ? datos?.alojamientos.find(a => a.persona === persona) : datos?.topes;
        return { memoria: t?.memoria ?? '2500M', cpu: t?.cpu ?? '100%' };
    };
    const tope = (persona: string, cual: 'memoria' | 'cpu'): CampoConfig => ({
        editable: cual === 'memoria'
            ? { tipo: 'texto', nombre: 'memoria', ayuda: 'en M o G, entre 256M y 64G (2500M, 4G); la del servidor se reparte entre todos' }
            : { tipo: 'texto', nombre: 'CPU', ayuda: 'en % de un núcleo: 100% es uno entero, 200% dos (entre 10% y 800%)' },
        valor: () => topesDe(persona)[cual],
        guardar: async texto => {
            const v = texto.trim();
            if (!(cual === 'memoria' ? /^[1-9][0-9]*[KMGkmg]$/ : /^[1-9][0-9]*%?$/).test(v)) return cual === 'memoria' ? 'como 2500M o 4G' : 'como 100% o 50%';
            const t = { ...topesDe(persona), [cual]: v };
            const r = await cli.alojamientoTopes(persona, t.memoria, t.cpu);
            if (!r.datos) return r.error ?? 'sin respuesta';
            datos = r.datos;
            return '';
        },
    });
    const activos = () => datos?.alojamientos.filter(a => a.estado === 'activo') ?? [];
    const campos = camposDeConfig({ direccion: 'config:servidor', titulo: 'los topes del servidor', seVe: () => ctx.seVe('servidor'), pintar: () => seccion.pintar(),
        declarados: () => Object.fromEntries(['', ...activos().map(a => a.persona)].flatMap(p => [[`${p || '*'} memoria`, tope(p, 'memoria')], [`${p || '*'} cpu`, tope(p, 'cpu')]])) });

    const actualizar = async (persona: string) => {
        pidiendo = persona;
        seccion.pintar();
        const r = await cli.alojamientoActualizar(persona);
        pidiendo = '';
        if (!r.datos) void ui.falla(`telar: no se pudo: ${r.error ?? 'sin respuesta'}`);
        else { datos = r.datos; void ui.estado(`telar: ${r.datos.hecho ?? 'actualizando'}`, 6000); vigilar(); }
        if (ctx.seVe('servidor')) seccion.pintar();
    };

    // mientras alguno se actualiza, se relee cada 5 s para ver cuándo termina
    let reloj: number | undefined;
    const vigilar = () => {
        if (reloj !== undefined) return;
        reloj = window.setInterval(async () => {
            if (!ctx.seVe('servidor') || !datos?.alojamientos.some(a => a.actualizando)) {
                window.clearInterval(reloj); reloj = undefined; return;
            }
            const r = await cli.alojamiento();
            recibir(r, cli.motivo(r, 'no pude leer el servidor'));
        }, 5000);
    };

    const atras = (a: cli.JsonAlojado) => !!datos?.telar && a.version !== datos.telar;

    const senal = (a: cli.JsonAlojado): Pieza | null => a.actualizando || a.estado === 'preparando' ? senales.viaja(a.actualizando ? 'actualizándose' : ESTADO[a.estado])
        : a.estado === 'activo' ? senales.presente(true, 'activo') : a.estado === 'pendiente' ? senales.atencion('espera', false, ESTADO[a.estado])
        : senales.urgente(ESTADO[a.estado] ?? a.estado);

    /** Una persona alojada: cómo está, la versión de su telar y, si está activa, sus dos topes. */
    const alojado = (a: cli.JsonAlojado) => {
        const activo = a.estado === 'activo';
        const dice = [ESTADO[a.estado] ?? a.estado, activo ? a.actualizando ? `telar ${a.version ?? '?'}, pasando a la ${a.actualizando}` : `telar ${a.version ?? '?'}` : '',
            a.maquina ? `pidió desde ${a.maquina}` : ''].filter(Boolean).join(' · ');
        return item({ titulo: a.persona, inicio: [pidiendo === a.persona ? senales.viaja('pidiéndolo') : senal(a)], sufijo: [{ texto: dice, tono: 'tenue' }], ayuda: dice,
            ...a.listo ? { meta: { texto: fechaCorta(new Date(a.listo * 1000).toISOString()), ayuda: 'desde cuándo' } } : {},
            fijas: activo && atras(a) && !a.actualizando && pidiendo !== a.persona ? [{ accion: 'servidor-actualizar', icono: I.actualizar, tono: 'atencion', datos: { valor: a.persona },
                ayuda: `actualizar a ${datos?.telar ?? ''}: instalársela y reiniciar su servicio (sus hilos siguen)` }] : [] })
            + falla(a.error ?? '').join('') + (activo ? campos.filas([`${a.persona} memoria`, `${a.persona} cpu`]) : '');
    };

    const seccion = {
        clave: 'servidor',
        nombre: 'servidor',
        ayuda: 'las personas alojadas en este servidor y sus topes de memoria y CPU',
        visible: () => modelo.hayBus && administra !== false,
        abrir: async () => {
            seccion.pintar();
            await cli.insistir(() => cli.alojamiento(), () => ctx.seVe('servidor'), r => recibir(r, cli.motivo(r, 'no pude leer el servidor')));
        },
        pintar(): void {
            if (!datos) { ctx.pintar([...falla(error), ...error ? [] : [LEYENDO]]); return; }
            campos.usar();
            const lista = datos.alojamientos.filter(a => a.estado !== 'quitado' && a.estado !== 'rechazado');
            ctx.pintar([...falla(error), secciones([
                grupo({ clave: 'servidor:nuevos', titulo: 'para los nuevos', ayuda: 'los topes con que nace cada lugar que apruebes desde ahora', filas: () => campos.filas(['* memoria', '* cpu']) }),
                grupo({ clave: 'servidor:alojados', titulo: 'alojados', cuenta: lista.length, ayuda: `quiénes tienen un lugar en ${datos.servidor || 'el servidor'}, de ${datos.dueno}; un tope que cambias se aplica ya`,
                    acciones: [{ accion: 'servidor-leer', icono: I.releer, ayuda: 'volver a leer' }],
                    filas: () => (lista.map(alojado).join('') || nota('Nadie todavía.')) + nota('Aprobar, rechazar y quitar lugares: en <a href="/maquinas">máquinas</a>.') }),
            ])]);
            campos.enfocar();
        },
        async accion(accion: string, valor: string): Promise<boolean> {
            switch (accion) {
                case 'servidor-leer': { const r = await cli.alojamiento(); recibir(r, r.datos ? '' : r.error ?? 'no pude leer el servidor'); return true; }
                case 'servidor-actualizar': if (valor) await actualizar(valor); return true;
            }
            return false;
        },
    };
    return seccion;
};
