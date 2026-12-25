// Cómo se ve la terminal de cada hilo (`[terminal]`): su ancho en columnas, dónde va (izquierda, centro, derecha) y
// su fondo (nada, que es el del tema, un color, una imagen o un módulo que trae `[fondo]`). Cada cambio se
// escribe en la configuración de esta máquina y se ve al tiro en las terminales abiertas (web/aspecto-terminal.ts).

import * as cli from '../../../cli';
import { elegirUna, marcaUna } from '../../../componentes/elegir-una';
import { item } from '../../../componentes/item';
import { secciones } from '../../../componentes/seccion';
import { I } from '../../../web/iconos';
import * as anchos from '../../../web/anchos';
import * as aspectoTerminal from '../../../web/aspecto-terminal';
import * as modos from '../../../web/modos';
import * as ui from '../../../web/ui';
import { camposDeConfig } from './campos-config';
import { grupo } from './grupos';
import { falla, nota, type FabricaSeccion } from './seccion';

const POSICIONES = ['izquierda', 'centro', 'derecha'] as const;

export const terminal: FabricaSeccion = ctx => {
    let datos: cli.JsonFondos | undefined;
    let error = '';
    /** se está eligiendo un color o una imagen: su campo, a la vista aunque todavía no rija */
    let eligiendo: '' | 'color' | 'imagen' = '';

    const leer = () => cli.insistir(() => cli.fondosTerminal(), () => ctx.seVe('terminal'), r => {
        if (r.datos) { datos = r.datos; error = ''; aspectoTerminal.cambiar({ ...aspectoTerminal.aspecto(), ...r.datos.actual }); }
        else error = cli.motivo(r, 'no pude leer cómo se ve la terminal');
        if (ctx.seVe('terminal')) seccion.pintar();
    });

    /** Guardarlo: '' si quedó, o por qué no. */
    const poner = async (clave: 'columnas' | 'posicion' | 'fondo', valor: string | number): Promise<string> => {
        // el ancho elegido aquí es el de fábrica de la terminal, y arrastrar su borde lo pisa en este navegador (web/anchos.ts):
        // cambiarlo aquí olvida lo arrastrado, para que se vea lo que se acaba de elegir
        if (clave === 'columnas') anchos.olvidarTerminal(anchos.dePagina().almacen);
        // en un modo que dice su terminal (él, su fábrica o una de sus bases: foco, por ejemplo), el modo manda sobre
        // `[terminal]`: el cambio es de ese modo (a mano, hasta cambiar de modo; ⚙ modos lo guarda en él). En los demás,
        // la terminal es la de la base, que es la de `[terminal]`
        if (!modos.terminalDeConfig()) {
            modos.poner(clave, valor);
            void ui.estado(`telar: en «${modos.puesto().nombre}», hasta cambiar de modo (${I.config} modos lo guarda en él)`, 5000);
            return '';
        }
        const r = await cli.ajusteTerminal(clave, valor);
        if (!r.datos) return r.error ?? 'telar no contestó';
        const actual = { ...aspectoTerminal.aspecto(), [clave]: r.datos.valor } as aspectoTerminal.Aspecto;
        aspectoTerminal.cambiar(actual);
        if (datos) datos.actual = actual;
        void modos.leer();   // la base toma la terminal de `[terminal]`
        void ui.estado('telar: listo, ya se ve en las terminales', 3000);
        return '';
    };
    /** Uno que se elige con un clic. */
    const elegir = async (clave: 'posicion' | 'fondo', valor: string): Promise<void> => {
        error = await poner(clave, valor);
        if (ctx.seVe('terminal')) seccion.pintar();
    };

    const campos = camposDeConfig({
        direccion: 'config:terminal', titulo: 'la terminal', seVe: () => ctx.seVe('terminal'), pintar: () => seccion.pintar(),
        declarados: () => {
            const a = aspectoTerminal.aspecto();
            return {
                ancho: { editable: { tipo: 'numero', nombre: 'hasta', vacio: 'todo el ancho', unidad: 'columnas', min: 40, max: 400, entero: true },
                    valor: () => a.columnas ? String(a.columnas) : '', guardar: t => poner('columnas', Number(t || 0)) },
                color: { editable: { tipo: 'texto', nombre: 'color' }, valor: () => a.fondo.startsWith('#') ? a.fondo : '',
                    guardar: async t => /^#([0-9a-f]{3}){1,2}$/i.test(t) ? poner('fondo', t) : `«${t}» no es un color: va como #11111b` },
                imagen: { editable: { tipo: 'texto', nombre: 'imagen' }, valor: () => a.fondo.startsWith('imagen:') ? a.fondo.slice(7) : '',
                    guardar: t => poner('fondo', `imagen:${t}`) },
            };
        },
    });

    const seccion = {
        clave: 'terminal',
        nombre: 'terminal',
        ayuda: 'el ancho de la terminal de los hilos, dónde va y qué hay alrededor',
        abrir: () => { seccion.pintar(); return leer(); },
        pintar(): void {
            const a = aspectoTerminal.aspecto();
            const pagina = anchos.dePagina(), arrastradas = anchos.columnasRecordadas(pagina.almacen, pagina.pantalla());
            /** Un color o una imagen: su fila y, si rige o se está eligiendo, su campo. */
            const propio = (cual: 'color' | 'imagen', titulo: string, que: string, rige: boolean): string => {
                if (rige && eligiendo === cual) eligiendo = '';
                return item({ titulo, inicio: [marcaUna(rige)], sufijo: [{ texto: que, tono: 'tenue' }], accion: `terminal-${cual}`, ayuda: rige ? 'clic: cambiarlo' : 'clic: elegir uno' })
                    + (rige || eligiendo === cual ? campos.filas([cual]) : '');
            };
            campos.usar();
            ctx.pintar([...falla(error), secciones([
                grupo({ clave: 'terminal:ancho', titulo: 'ancho', ayuda: 'cuánto se abre la terminal; la ventana del hilo toma ese tamaño. Con más de 140 columnas se lee peor', filas: () =>
                    campos.filas(['ancho']) + (arrastradas === undefined ? '' : nota(`En esta pantalla rige ${arrastradas ? `${arrastradas} columnas` : 'todo el ancho'}, porque arrastraste su borde. `
                        + 'Un doble clic en el borde vuelve a lo de arriba, y cambiarlo aquí lo olvida.')) }),
                grupo({ clave: 'terminal:posicion', titulo: 'posición', ayuda: 'dónde va, si sobra espacio', filas: () =>
                    elegirUna({ nombre: 'posición de la terminal', elegida: a.posicion, accion: 'terminal-posicion', opciones: POSICIONES.map(p => ({ valor: p, texto: p })) }) }),
                grupo({ clave: 'terminal:fondo', titulo: 'fondo', ayuda: 'lo que se ve alrededor', filas: () =>
                    (datos?.fondos ?? []).map(f => item({ titulo: f.nombre, inicio: [marcaUna(a.fondo === f.valor)], accion: 'terminal-fondo', datos: { valor: f.valor },
                        sufijo: [{ texto: [f.descripcion, f.tipo === 'modulo' ? `del módulo ${f.valor}` : ''].filter(Boolean).join(' · '), tono: 'tenue' }],
                        ayuda: a.fondo === f.valor ? 'el que está puesto' : 'clic: ponerlo' })).join('')
                    + propio('color', 'un color', 'en hexadecimal, como #11111b', a.fondo.startsWith('#'))
                    + propio('imagen', 'una imagen', 'una ruta de esta máquina, o una dirección https://', a.fondo.startsWith('imagen:'))
                    + nota('Un módulo también puede ser un fondo: <code>[fondo] archivo = "fondo.html"</code> en su modulo.toml.') }),
            ])]);
            campos.enfocar();
        },
        async accion(accion: string, valor: string): Promise<boolean> {
            switch (accion) {
                case 'terminal-posicion': if (valor) await elegir('posicion', valor); return true;
                case 'terminal-fondo': eligiendo = ''; if (valor) await elegir('fondo', valor); return true;
                case 'terminal-color': case 'terminal-imagen':
                    eligiendo = accion === 'terminal-color' ? 'color' : 'imagen';
                    seccion.pintar();
                    await campos.editar(eligiendo);
                    return true;
            }
            return false;
        },
    };
    return seccion;
};
