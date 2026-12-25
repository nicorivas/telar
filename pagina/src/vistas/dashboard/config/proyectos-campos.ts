// Los campos que declara cada repositorio, carpeta por carpeta (⚙ proyectos › campos; `GET /campos`, telar.perfil_campos). De
// ellos salen las columnas, los filtros, por qué se agrupa y lo que se cambia donde se ve.
//
// Una sección por repositorio y, en ella, una fila por carpeta que su perfil reconoce, con su ruta: se encuentra «las charlas»
// sin saber cómo se llama su arquetipo. Abierta, sus campos; su «+» declara uno nuevo (los de siempre, estado y plazo, en un
// clic). Un campo abierto se cambia ahí mismo: su nombre, si es obligatorio, dónde vive y, en una lista, sus valores, uno por
// fila. Se abre uno a la vez.
//
// Cada cambio toca solo las líneas de ese campo en el `.telar/perfil.yaml` de su repositorio, con la versión que se leyó, y lo
// que se dice después (`aviso`, del servidor) nombra el repositorio en que quedó y si sube. Lo que no se ofrece aquí (el
// mínimo de un número, una orden al cambiarlo) se escribe en el archivo: el botón de la cabecera lo abre.
//
// Los valores de una lista pueden salir de un YAML del repositorio (`fuente`, telar.vocabularios): el campo abierto dice de
// cuál, un clic lo abre, y cambiarlos cambia ese archivo y no el perfil. También los de las `areas`, que por lo demás no se
// cambian aquí. Uno que el archivo declara `fijo` lleva el candado: se ordena, pero no se quita ni se renombra. Si ese archivo
// no se lee, lo dice la fila del campo.

import * as cli from '../../../cli';
import { nuevo } from '../../../componentes/acciones';
import { barraBuscar } from '../../../componentes/buscador';
import { item, type Accion, type Pieza } from '../../../componentes/item';
import { Plegado, seccion, secciones } from '../../../componentes/seccion';
import { CLASES_ESTADO, type ClaseEstado, ESTADO_INICIATIVA, enLinea, estadoIniciativa } from '../../../componentes/senales';
import { siNo } from '../../../componentes/si-no';
import { esc, normalizar } from '../../../estilo';
import { C, I } from '../../../web/iconos';
import * as listas from '../../../web/listas';
import { enNavegador } from '../../../web/memoria';
import * as ui from '../../../web/ui';
import { claseDe } from '../iniciativas';
import type { MensajeDia } from '../vista';
import { camposDeConfig, type CampoConfig, type CamposConfig } from './campos-config';
import type { FabricaParte } from './proyectos';
import { LEYENDO, falla } from './seccion';

type Repo = cli.JsonCamposDeRepo;
type Carpeta = cli.JsonCarpetaCampos;
type Campo = cli.JsonCampoDeclarado;
type Valor = NonNullable<Campo['valores']>[number];
type Tipo = Campo['tipo'];

/** Cada tipo de campo: su ícono, cómo se dice y, al declarar uno, qué es. */
const TIPOS: Record<Tipo, { icono: string; texto: string; ayuda: string }> = {
    lista: { icono: I.lista, texto: 'lista', ayuda: 'se elige entre los valores que digas' },
    persona: { icono: I.persona, texto: 'persona', ayuda: 'quién: se ofrecen las que telar conoce' },
    fecha: { icono: I.fecha, texto: 'fecha', ayuda: 'un día' },
    texto: { icono: I.editar, texto: 'texto', ayuda: 'se escribe' },
    numero: { icono: I.tamano, texto: 'número', ayuda: 'una cantidad' },
    referencia: { icono: I.enlace, texto: 'otra unidad', ayuda: 'apunta a un programa' },
};

/** Los dos que telar entiende más allá de mostrarlos: mandan sobre lo que diga la otra fuente (docs/perfil.md, «El estado
 *  propio»). Cómo se declaran de fábrica. */
export const ESTADO: cli.Declaracion = { tipo: 'lista', valores: ['por partir', 'en curso', 'en pausa', 'terminado', 'descartado'], vacio: 'sin estado', desde: 'estado_desde' };
export const PLAZO: cli.Declaracion = { tipo: 'fecha', vacio: 'sin plazo', desde: 'plazo_desde' };

/** Qué quiere decir cada clase de estado, en el menú de un valor. */
const CLASES: Record<ClaseEstado, string> = { idea: 'una idea', preparacion: 'en preparación', curso: 'en curso', pausa: 'en pausa', terminada: 'terminado', descartada: 'descartado' };

const par = (...x: (string | number)[]): Record<string, string> => ({ valor: JSON.stringify(x) });
const nombreDe = (c: Campo): string => c.nombre || c.clave;
const cuantas = (n: number): string => (n === 1 ? '1 unidad' : `${n || 'sin'} unidades`);
// la ruta de una carpeta sin los comodines con que termina: «taller/charlas»
export const rutaCorta = (ruta: string): string => ruta.replace(/(\/?\*+)+\/?$/, '') || ruta;

/** La clave de un campo, de su nombre: «próximo paso» → `proximo_paso`. */
export const claveDe = (nombre: string): string => normalizar(nombre).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

/** Los valores escritos con comas, sin vacíos ni repetidos. */
export const valoresDe = (texto: string): string[] =>
    texto.split(',').map(v => v.trim()).filter((v, i, todos) => v && todos.findIndex(x => normalizar(x) === normalizar(v)) === i);

/** Un valor como se escribe en el perfil: solo su texto, si no dice más. */
const escrito = (v: cli.JsonValorCampo): unknown => (v.nombre || v.clase ? { valor: v.valor, ...v.nombre ? { nombre: v.nombre } : {}, ...v.clase ? { clase: v.clase } : {} } : v.valor);

/** Entre qué se elige, en una línea. */
const entre = (c: Campo): string => (c.valores?.length ? c.valores.map(v => v.nombre || v.valor).join(', ') + (c.abierta ? ', u otro' : '') : c.abierta ? 'los que ya se usan, o uno nuevo' : '');

/** La señal de un valor: en un estado, la de lo que quiere decir; en lo demás, un punto. */
const senalDe = (c: Campo, v: cli.JsonValorCampo): Pieza =>
    c.clave === 'estado' ? estadoIniciativa((v.clase as ClaseEstado | undefined) ?? claseDe(v.valor)) : { circulo: { tam: 'punto' }, tono: 'tenue' };

/** Por qué un valor no se quita ni se renombra aquí; '' si se puede. */
const fijoDe = (c: Campo, v: Valor): string => !v.fijo ? '' : `fijo en ${c.fuente?.de ?? 'su archivo'}${v.fijo === true ? '' : `: ${v.fijo}`}\nno se quita ni se renombra aquí`;

/** Si un campo se abre: se cambia su declaración, o al menos sus valores, que salen de un archivo. */
const seAbre = (c: Campo): boolean => !c.fijo || !!c.fuente?.se_cambia;

/** De dónde salen los valores de un campo, si salen de un archivo: la primera fila de los suyos; un clic lo abre. */
const filaFuente = (f: cli.JsonFuente): string => item({ hondo: 2, titulo: `de ${f.de}`, inicio: [f.error ? { icono: I.alerta, tono: 'peligro' } : { icono: I.documento, tono: 'tenue' }],
    sufijo: [f.error ? { texto: `sin valores: ${f.error}`, tono: 'peligro' } : { texto: `su lista «${f.lista}»${f.excepto?.length ? `, sin ${f.excepto.join(', ')}` : ''}: cambiarlos cambia ese archivo`, tono: 'tenue' }],
    accion: 'campos-abrir', datos: { valor: f.archivo }, ayuda: `${f.archivo}\n${f.error || `su lista «${f.lista}»`}\nclic: abrirlo` });

/** Lo que busca el filtro en una carpeta: por dónde está, qué es, en qué tipo va y qué campos tiene. */
const seBusca = (c: Carpeta, tipo: string): string => normalizar([c.ruta, c.arquetipo, c.descripcion, tipo, ...c.campos.map(nombreDe)].join(' '));

/** Una fila por campo. `abierto`: se está cambiando, debajo. */
export function filaCampo(r: Repo, a: Carpeta, c: Campo, abierto = false): string {
    const t = TIPOS[c.tipo] ?? TIPOS.texto, valores = entre(c);
    const datos = par(r.repo, a.arquetipo, c.clave), seQuita = c.de === 'campos';
    return item({ titulo: nombreDe(c), hondo: 1, inicio: [{ icono: t.icono, tono: 'tenue', ayuda: t.texto }],
        sufijo: [{ texto: [t.texto, valores].filter(Boolean).join(': '), tono: 'tenue' }],
        ...c.fuente?.error ? { meta: { icono: I.alerta, tono: 'peligro', ayuda: `sin valores: ${c.fuente.error}` } }
            : c.fijo ? { meta: { icono: I.privado, ayuda: c.fijo } } : c.vacio ? {} : { meta: { texto: 'obligatorio' } },
        ayuda: [`${nombreDe(c)}: ${t.texto}${valores ? ` (${valores})` : ''}`, ...c.fuente ? [`sus valores salen de ${c.fuente.de}, su lista «${c.fuente.lista}»`] : [],
            ...c.fijo ? [`${c.fijo}: no se cambia aquí`] : [], ...seAbre(c) ? [`clic: ${abierto ? 'cerrar' : c.fijo ? 'cambiar sus valores' : 'cambiarlo'}`] : []].join('\n'),
        ...!seAbre(c) ? {} : { accion: 'campos-ver', datos },
        ...seQuita ? { menu: { accion: 'campos-menu', icono: I.menu, ayuda: `lo que se puede hacer con «${nombreDe(c)}»`, datos } } : {} });
}

export const camposDeProyectos: FabricaParte = ctx => {
    let repos: Repo[] | undefined;
    let tipos: cli.JsonListas['listas'] = [];
    let error = '', buscar = '', escribiendo = false;
    /** el campo que se está cambiando, y sus campos editables */
    let abierto: { repo: string; arquetipo: string; campo: string; campos: CamposConfig } | undefined;
    const plegado = new Plegado(() => enNavegador, 'telar.config.campos');

    const ver = () => { if (ctx.seVe('campos')) parte.pintar(); };
    const repoDe = (repo: string) => repos?.find(r => r.repo === repo);
    const carpetaDe = (repo: string, arquetipo: string) => repoDe(repo)?.carpetas.find(a => a.arquetipo === arquetipo);
    const campoDe = (repo: string, arquetipo: string, campo: string) => carpetaDe(repo, arquetipo)?.campos.find(c => c.clave === campo);
    const tipoDe = (a: Carpeta) => tipos.find(t => t.clave === a.lista);
    const claveCarpeta = (repo: string, arquetipo: string) => `carpeta:${repo}:${arquetipo}`;

    const leer = async () => {
        const [r, l] = await Promise.all([cli.camposDeclarados(), cli.listas()]);
        tipos = l.datos?.listas ?? tipos;
        return r;
    };
    const recibir = (r: cli.Respuesta<{ repositorios: Repo[] }>): void => { repos = r.datos?.repositorios ?? repos; error = cli.motivo(r); ver(); };

    /** Un cambio en un perfil, de a uno: '' si quedó (y se dice dónde), o por qué no. Si el perfil cambió por otro lado, se relee. */
    const escribir = async (repo: string, pedido: (version: string) => Promise<cli.Respuesta<cli.JsonDeclarado>>): Promise<string> => {
        if (escribiendo) return 'se está guardando otro cambio';
        escribiendo = true;
        try {
            const r = await pedido(repoDe(repo)?.version ?? '');
            if (!r.datos) {
                if (r.estado === 409) recibir(await leer());
                return r.error ?? 'sin respuesta';
            }
            repos = r.datos.repositorios ?? repos;
            ui.estado(`telar: ${r.datos.aviso}`, 6000);
            return '';
        } finally { escribiendo = false; }
    };
    const decir = (problema: string): void => { if (problema) void ui.falla(`telar: no se pudo: ${problema}`); ver(); };

    const cambiar = (repo: string, arquetipo: string, campo: string, declaracion: cli.Declaracion): Promise<string> =>
        escribir(repo, version => cli.cambiarDeclaracion({ repo, arquetipo, campo, declaracion, version }));

    /** Lo que se escribe o se elige de un campo abierto: su nombre, cómo se lee sin valor y dónde vive. */
    const editables = (repo: string, arquetipo: string, clave: string): Record<string, CampoConfig> => {
        const c = campoDe(repo, arquetipo, clave);
        if (!c) return {};
        const tabla = `{campo:${nombreDe(c).charAt(0).toUpperCase()}${nombreDe(c).slice(1)}}`, frontmatter = `{frontmatter:${clave}}`;
        const lugar = (en: string): string => en.replace(/^\{frontmatter:(.+)\}$/, 'el frontmatter: $1').replace(/^\{campo:(.+)\}$/, 'su tabla de campos: $1');
        const lugares = [...new Set([c.en || frontmatter, frontmatter, tabla])];
        return {
            nombre: { editable: { tipo: 'texto', nombre: 'nombre', vacio: clave, ayuda: `cómo se llama en las columnas y los filtros; sin uno, «${clave}»` },
                valor: () => campoDe(repo, arquetipo, clave)?.nombre ?? '', guardar: nombre => cambiar(repo, arquetipo, clave, { nombre: nombre === clave ? null : nombre }) },
            vacio: { editable: { tipo: 'texto', nombre: 'sin valor', ayuda: 'lo que se lee cuando el documento no lo dice' },
                valor: () => campoDe(repo, arquetipo, clave)?.vacio ?? '', guardar: vacio => cambiar(repo, arquetipo, clave, { vacio }) },
            en: { editable: { tipo: 'lista', nombre: 'vive en', plural: 'lugares', valores: lugares.map(valor => ({ valor, nombre: lugar(valor) })),
                ayuda: 'en qué parte del documento se lee y se escribe; lo escrito en otra parte no se mueve' },
                valor: () => campoDe(repo, arquetipo, clave)?.en || frontmatter, guardar: en => cambiar(repo, arquetipo, clave, { en }) },
        };
    };

    const abrirCampo = (repo: string, arquetipo: string, campo: string): void => {
        abierto = { repo, arquetipo, campo, campos: camposDeConfig({ direccion: `config:campos:${repo}:${arquetipo}:${campo}`, titulo: campo,
            declarados: () => editables(repo, arquetipo, campo), seVe: () => ctx.seVe('campos'), pintar: () => parte.pintar() }) };
    };
    const esElAbierto = (repo: string, arquetipo: string, campo: string): boolean => abierto?.repo === repo && abierto.arquetipo === arquetipo && abierto.campo === campo;

    /** Lo de un campo abierto, bajo su fila: si es obligatorio, lo que se escribe y, en una lista, sus valores. */
    const detalle = (r: Repo, a: Carpeta, c: Campo): string => {
        const suyo = (accion: string, i: number, icono: string, ayuda: string): Accion => ({ accion, icono, ayuda, datos: par(r.repo, a.arquetipo, c.clave, i) });
        const vs = c.valores ?? [], f = c.fuente;
        return (c.fijo ? '' : item({ hondo: 2, accion: 'campos-obligatorio', datos: par(r.repo, a.arquetipo, c.clave),
            tituloHtml: siNo({ si: !c.vacio, texto: 'obligatorio', accion: 'campos-obligatorio', valor: par(r.repo, a.arquetipo, c.clave).valor }),
            sufijo: [{ texto: c.vacio ? 'se puede dejar sin valor' : 'no se puede dejar sin valor', tono: 'tenue' }] })
            + `<div class="config-hondo">${abierto?.campos.filas(['nombre', ...c.vacio ? ['vacio'] : [], 'en']) ?? ''}</div>`)
            + (f ? filaFuente(f) : '')
            + (c.tipo !== 'lista' || (f && !f.se_cambia) ? '' : vs.map((v, i) => { const fijo = fijoDe(c, v), hay = opcionesDe(r, a, c, i).length > 0; return item({ hondo: 2, titulo: v.nombre || v.valor, inicio: [senalDe(c, v)],
                ...hay ? { accion: 'campos-valor', datos: par(r.repo, a.arquetipo, c.clave, i) } : {},
                ...v.nombre ? { sufijo: [{ texto: `se escribe «${v.valor}»`, tono: 'tenue' as const }] } : {}, ...fijo ? { meta: { icono: I.privado, ayuda: fijo } } : {},
                ayuda: [`«${v.valor}»${hay ? ': clic, lo que se puede hacer con él' : ''}`, ...fijo ? [fijo] : []].join('\n'),
                acciones: [...i > 0 ? [suyo('campos-valor-subir', i, I.subir, 'un lugar antes')] : [], ...i < vs.length - 1 ? [suyo('campos-valor-bajar', i, I.bajar, 'un lugar después')] : []],
                ...hay ? { menu: suyo('campos-valor', i, I.menu, fijo ? 'lo que se puede hacer con él' : 'cambiarle el nombre, moverlo, quitarlo') } : {} }); }).join('')
                + item({ hondo: 2, titulo: 'otro valor', apagada: true, inicio: [{ icono: I.nuevo, tono: 'tenue' }], accion: 'campos-valor-nuevo', datos: par(r.repo, a.arquetipo, c.clave),
                    ayuda: 'un valor más para elegir, al final' }));
    };

    /** Una carpeta: su fila y, abierta, sus campos. Con algo buscado, las que calzan van abiertas solo si ya lo estaban. */
    const deCarpeta = (r: Repo, a: Carpeta): string => {
        const clave = claveCarpeta(r.repo, a.arquetipo), si = plegado.abierta(clave, false), t = tipoDe(a);
        return item({ titulo: rutaCorta(a.ruta), inicio: [{ icono: si ? I.abierto : I.plegado }], accion: 'campos-plegar', datos: { valor: clave },
            sufijo: [{ texto: a.campos.map(nombreDe).join(', ') || 'sin campos', tono: 'tenue' }],
            meta: { ...t ? { icono: listas.iconoDeLista(t) } : {}, texto: String(a.unidades || ''), ayuda: [cuantas(a.unidades), t ? `en «${t.nombre}»` : 'no salen en la pantalla de proyectos'].join(', ') },
            ayuda: [a.descripcion, `${a.ruta} · en el perfil, «${a.arquetipo}»`, `${cuantas(a.unidades)}${t ? `, en «${t.nombre}»` : ''}`].filter(Boolean).join('\n'),
            fijas: [{ ...nuevo({ accion: 'campos-nuevo' }, `un campo más en ${rutaCorta(a.ruta)}`), datos: par(r.repo, a.arquetipo) }] })
            + (!si ? '' : a.campos.map(c => { const este = esElAbierto(r.repo, a.arquetipo, c.clave); return filaCampo(r, a, c, este) + (este && seAbre(c) ? detalle(r, a, c) : ''); }).join('')
                || item({ hondo: 1, inicio: [null], apagada: true, titulo: 'sin campos: el «+» de su fila agrega uno' }));
    };

    /** Declarar uno, y dejarlo a la vista: si es de los que se completan (no un atajo), abierto. */
    const declarar = async (repo: string, arquetipo: string, campo: string, declaracion: cli.Declaracion, o: { como?: string; abrir?: boolean } = {}): Promise<void> => {
        const problema = await escribir(repo, version => cli.declararCampo({ repo, arquetipo, campo, declaracion, version, ...o.como ? { como: o.como } : {} }));
        if (!problema) {
            const clave = claveCarpeta(repo, arquetipo);
            if (!plegado.abierta(clave, false)) plegado.alternar(clave);
            if (o.abrir) abrirCampo(repo, arquetipo, campo);
        }
        decir(problema);
    };

    const pedirValores = async (titulo: string): Promise<string[] | undefined> => {
        const t = await ui.campo({ titulo, ayuda: 'entre qué se elige, en su orden, con comas', placeholder: 'idea, en curso, lista', validar: x => valoresDe(x).length ? undefined : 'falta al menos uno' });
        return t === undefined ? undefined : valoresDe(t);
    };

    /** Otro campo, cualquiera: cómo se llama, de qué tipo es y, si es una lista, entre qué se elige. */
    const otroCampo = async (repo: string, a: Carpeta, donde?: MensajeDia['donde']): Promise<void> => {
        const nombre = (await ui.campo({ titulo: `otro campo en ${rutaCorta(a.ruta)}`, placeholder: 'público', ayuda: 'cómo se llama, en minúscula',
            validar: t => !claveDe(t) ? 'falta el nombre' : /^\d/.test(claveDe(t)) ? 'parte con una letra'
                : a.campos.some(c => c.clave === claveDe(t)) ? 'ya tiene un campo que se llama así' : undefined }))?.trim();
        if (!nombre) return;
        const e = await ui.menu([
            ...(Object.keys(TIPOS) as Tipo[]).map(tipo => ({ label: TIPOS[tipo].texto, description: TIPOS[tipo].ayuda, icono: TIPOS[tipo].icono, tipo, abierta: false })),
            { label: 'lista abierta', description: 'se elige entre lo que ya se usa, o se escribe uno nuevo', icono: I.lista, tipo: 'lista' as Tipo, abierta: true },
        ], donde, `de qué tipo es «${nombre}»`);
        if (!e) return;
        const valores = e.tipo === 'lista' && !e.abierta ? await pedirValores(`los valores de «${nombre}»`) : undefined;
        if (e.tipo === 'lista' && !e.abierta && !valores) return;
        const clave = claveDe(nombre);
        await declarar(repo, a.arquetipo, clave, { tipo: e.tipo, ...nombre !== clave ? { nombre } : {}, ...valores ? { valores } : {}, ...e.abierta ? { abierta: true } : {}, vacio: `sin ${nombre}` }, { abrir: true });
    };

    /** El «+» de una carpeta: los de siempre, en un clic; el estado con los valores de otra; o uno cualquiera. */
    const menuNuevo = async (r: Repo, a: Carpeta, donde?: MensajeDia['donde']): Promise<void> => {
        const tiene = (k: string) => a.campos.some(c => c.clave === k);
        const vistos = new Set([JSON.stringify(ESTADO.valores)]);
        const deOtras = tiene('estado') ? [] : r.carpetas.flatMap(x => {
            const c = x === a ? undefined : x.campos.find(y => y.clave === 'estado' && y.tipo === 'lista' && y.de === 'campos' && !y.fijo && y.valores?.length);
            const como = JSON.stringify(c?.valores?.map(v => v.valor));
            if (!c || vistos.has(como)) return [];
            vistos.add(como);
            return [{ label: `estado, como en ${rutaCorta(x.ruta)}`, description: entre(c), icono: I.lista, color: C.cambiar,
                // en el frontmatter, aunque allá viva en otra parte: así es el estado propio
                hacer: () => declarar(r.repo, a.arquetipo, 'estado', { en: null }, { como: x.arquetipo }) }];
        });
        const e = await ui.menu([
            ...tiene('estado') ? [] : [{ label: 'estado', description: (ESTADO.valores as string[]).join(', '), icono: I.lista, color: C.cambiar, hacer: () => declarar(r.repo, a.arquetipo, 'estado', ESTADO) }],
            ...deOtras,
            ...tiene('plazo') ? [] : [{ label: 'plazo', description: 'para cuándo es', icono: I.fecha, color: C.cambiar, hacer: () => declarar(r.repo, a.arquetipo, 'plazo', PLAZO) }],
            { label: 'otro campo…', description: 'con el nombre y el tipo que digas', icono: I.nuevo, color: C.cambiar, hacer: () => otroCampo(r.repo, a, donde) },
        ], donde, `un campo en ${rutaCorta(a.ruta)}`);
        await e?.hacer();
    };

    const quitar = async (r: Repo, a: Carpeta, c: Campo): Promise<void> => {
        const pedido = { repo: r.repo, arquetipo: a.arquetipo, campo: c.clave };
        const seco = await cli.quitarCampo({ ...pedido, version: r.version, seco: true });
        if (!seco.datos) { if (seco.estado === 409) recibir(await leer()); return decir(seco.error ?? 'sin respuesta'); }
        const n = seco.datos.escritas ?? 0;
        const si = await ui.aviso(`¿Quitar el campo «${nombreDe(c)}» de ${rutaCorta(a.ruta)}?`, 'Quitar', { destruye: true,
            detalle: `Su columna, su filtro y su celda se van de la página. ${n ? `Lo que ya ${n === 1 ? 'dice 1 documento' : `dicen ${n} documentos`} no se borra: si vuelves a declararlo, reaparece.` : 'Ningún documento lo dice todavía.'}` });
        if (si !== 'Quitar') return;
        decir(await escribir(r.repo, version => cli.quitarCampo({ ...pedido, version })));
    };

    // ── los valores de una lista ──

    /** `nombre`: el que cambió, de cómo se llamaba a cómo se llama. En el perfil, lo ya escrito vale como el de ahora, y lo que
     *  valía como el de antes, también (sus sinónimos); los de un archivo se cambian solo ahí. */
    const guardarValores = async (r: Repo, a: Carpeta, c: Campo, valores: cli.JsonValorCampo[], nombre?: { antes: string; ahora: string }): Promise<void> => {
        const f = c.fuente, declaracion: cli.Declaracion = { valores: valores.map(escrito) };
        if (f) {
            return decir(await escribir(r.repo, () => cli.cambiarDeclaracion({ repo: r.repo, arquetipo: a.arquetipo, campo: c.clave, declaracion, version: f.version,
                ...nombre ? { renombra: { [nombre.antes]: nombre.ahora } } : {} })));
        }
        if (nombre) {
            const sinonimos = Object.fromEntries(Object.entries(c.sinonimos ?? {}).map(([de, va]) => [de, normalizar(va) === normalizar(nombre.antes) ? nombre.ahora : va]));
            delete sinonimos[nombre.ahora];
            if (normalizar(nombre.ahora) !== normalizar(nombre.antes)) sinonimos[nombre.antes] = nombre.ahora;
            declaracion.sinonimos = sinonimos;
        }
        decir(await cambiar(r.repo, a.arquetipo, c.clave, declaracion));
    };
    const mover = (r: Repo, a: Carpeta, c: Campo, i: number, a_: number): Promise<void> => {
        const vs = [...c.valores ?? []];
        if (!vs[i] || a_ < 0 || a_ >= vs.length) return Promise.resolve();
        vs.splice(a_, 0, ...vs.splice(i, 1));
        return guardarValores(r, a, c, vs);
    };
    const pedirValor = async (c: Campo, titulo: string, ayuda: string, valor = ''): Promise<string | undefined> => (await ui.campo({ titulo, ayuda, valor,
        validar: t => !t.trim() ? 'falta el valor' : c.valores?.some(v => v.valor !== valor && normalizar(v.valor) === normalizar(t.trim())) ? 'ya está' : undefined }))?.trim();

    /** Lo que se puede hacer con un valor; con uno fijo, solo ordenarlo y, en un estado, decir qué quiere decir. */
    const opcionesDe = (r: Repo, a: Carpeta, c: Campo, i: number, donde?: MensajeDia['donde']) => {
        const vs = c.valores ?? [], v = vs[i];
        return !v ? [] : [
            ...v.fijo ? [] : [{ label: 'cambiarle el nombre', description: c.fuente ? `en ${c.fuente.de}; los documentos que dicen el de antes no cambian` : 'los documentos que dicen el de antes se siguen leyendo', icono: I.renombrar, color: C.cambiar, hacer: async () => {
                const n = await pedirValor(c, `«${v.valor}», en ${nombreDe(c)}`, 'lo que se escribe en los documentos desde ahora', v.valor);
                if (!n || n === v.valor) return;
                await guardarValores(r, a, c, vs.map((x, j) => j === i ? { ...x, valor: n } : x), { antes: v.valor, ahora: n });
            } }],
            ...c.clave === 'estado' ? [{ label: 'qué quiere decir…', description: 'su círculo, y si cuenta como terminado', icono: I.etiqueta, color: C.cambiar, hacer: async () => {
                const ahora = v.clase ?? claseDe(v.valor);
                const k = await ui.menu(CLASES_ESTADO.map(clase => ({ label: CLASES[clase], senal: enLinea(ESTADO_INICIATIVA[clase]), clase, ...clase === ahora ? { marcada: true } : {} })), donde, `«${v.valor}» quiere decir`);
                if (k && k.clase !== ahora) await guardarValores(r, a, c, vs.map((x, j) => j === i ? { ...x, clase: k.clase } : x));
            } }] : [],
            ...i > 0 ? [{ label: 'un lugar antes', icono: I.subir, color: C.cambiar, hacer: () => mover(r, a, c, i, i - 1) }] : [],
            ...i < vs.length - 1 ? [{ label: 'un lugar después', icono: I.bajar, color: C.cambiar, hacer: () => mover(r, a, c, i, i + 1) }] : [],
            ...!v.fijo && (vs.length > 1 || (c.abierta && !c.fuente)) ? [{ label: 'quitarlo', description: c.fuente ? `de ${c.fuente.de}, para todo lo que usa esa lista; los documentos no cambian` : 'los documentos que lo dicen no cambian', icono: I.descartar, color: C.quitar, hacer: () => guardarValores(r, a, c, vs.filter((_, j) => j !== i)) }] : [],
        ];
    };
    const menuValor = async (r: Repo, a: Carpeta, c: Campo, i: number, donde?: MensajeDia['donde']): Promise<void> => {
        const v = c.valores?.[i], opciones = opcionesDe(r, a, c, i, donde);
        if (v && opciones.length) await (await ui.menu(opciones, donde, v.nombre || v.valor))?.hacer();
    };

    const parte = {
        clave: 'campos',
        nombre: 'campos',
        icono: I.ficha,
        ayuda: 'los campos de cada carpeta, de los que salen las columnas y los filtros: agregarlos, cambiarlos y quitarlos',
        async abrir(): Promise<void> {
            parte.pintar();
            await cli.insistir(leer, () => ctx.seVe('campos'), recibir);
        },
        pintar(): void {
            const h = error ? falla(`no se pudieron leer: ${error}`) : [];
            if (!repos) { ctx.pintar(error ? h : [LEYENDO]); return; }
            abierto?.campos.usar();
            const t = normalizar(buscar.trim());
            const calzan = (r: Repo) => r.carpetas.filter(a => !t || t.split(/\s+/).every(x => seBusca(a, tipoDe(a)?.nombre ?? '').includes(x)));
            if (buscar || repos.reduce((n, r) => n + r.carpetas.length, 0) > 6) h.push(barraBuscar({ id: 'buscar-campos', valor: buscar, placeholder: 'carpetas', ayuda: 'buscar una carpeta por su ruta, lo que es o sus campos' }));
            const grupos = repos.filter(r => !t || calzan(r).length).map(r => seccion({ clave: `repo:${r.repo}`, titulo: r.nombre, cuenta: calzan(r).length, abierta: !!t || plegado.abierta(`repo:${r.repo}`, true),
                accion: 'campos-plegar', datos: { valor: `repo:${r.repo}` },
                ayuda: r.archivo ? `${r.archivo}\n${r.sube ? 'lo que cambies sube solo' : 'lo que cambies queda commiteado en esta máquina, y lo sube la próxima sincronización'}` : 'no tiene .telar/perfil.yaml',
                acciones: r.archivo ? [{ accion: 'campos-abrir', icono: I.documento, ayuda: 'abrir su perfil.yaml', datos: { valor: r.archivo } }] : [],
                filas: () => calzan(r).map(a => deCarpeta(r, a)).join(''),
                vacia: { inicio: [null], apagada: true, titulo: r.archivo ? 'su perfil no declara carpetas' : 'sin perfil (.telar/perfil.yaml): sus carpetas no son unidades' } }));
            h.push(grupos.length ? secciones(grupos) : '<div class="vacia">nada calza</div>');
            ctx.pintar(h);
            abierto?.campos.enfocar();
            const campo = document.getElementById('buscar-campos') as HTMLInputElement | null;
            campo?.addEventListener('input', () => {
                buscar = campo.value;
                const pos = campo.selectionStart;
                parte.pintar();
                const otro = document.getElementById('buscar-campos') as HTMLInputElement | null;
                otro?.focus();
                if (otro && pos !== null) otro.setSelectionRange(pos, pos);
            });
        },
        async accion(nombre: string, valor: string, m?: MensajeDia): Promise<boolean> {
            if (!nombre.startsWith('campos-')) return false;
            if (nombre === 'campos-plegar') { plegado.alternar(valor); parte.pintar(); return true; }
            if (nombre === 'campos-abrir') { if (valor) await ui.abrirArchivo(valor); return true; }
            const [repo, arquetipo, clave, i] = JSON.parse(valor) as [string, string, string, number];
            const r = repoDe(repo), a = carpetaDe(repo, arquetipo);
            if (!r || !a) return true;
            if (nombre === 'campos-nuevo') { await menuNuevo(r, a, m?.donde); return true; }
            const c = a.campos.find(x => x.clave === clave);
            if (!c) return true;
            switch (nombre) {
                case 'campos-ver':
                    if (esElAbierto(repo, arquetipo, clave)) abierto = undefined; else abrirCampo(repo, arquetipo, clave);
                    parte.pintar();
                    break;
                case 'campos-menu': {
                    const e = await ui.menu([
                        ...c.fijo ? [] : [{ label: esElAbierto(repo, arquetipo, clave) ? 'cerrarlo' : 'cambiarlo', description: 'su nombre, si es obligatorio, dónde vive', icono: I.editar, color: C.cambiar,
                            hacer: () => parte.accion('campos-ver', valor) as Promise<unknown> }],
                        { label: 'quitarlo…', description: 'lo escrito en los documentos no se borra', icono: I.descartar, color: C.quitar, hacer: () => quitar(r, a, c) as Promise<unknown> },
                    ], m?.donde, nombreDe(c));
                    await e?.hacer();
                    break;
                }
                case 'campos-obligatorio': decir(await cambiar(repo, arquetipo, clave, { vacio: c.vacio ? null : `sin ${nombreDe(c)}` })); break;
                case 'campos-valor': await menuValor(r, a, c, i, m?.donde); break;
                case 'campos-valor-subir': await mover(r, a, c, i, i - 1); break;
                case 'campos-valor-bajar': await mover(r, a, c, i, i + 1); break;
                case 'campos-valor-nuevo': {
                    const n = await pedirValor(c, `otro valor de «${nombreDe(c)}»`, 'queda al final');
                    if (n) await guardarValores(r, a, c, [...c.valores ?? [], { valor: n }]);
                    break;
                }
            }
            return true;
        },
    };
    return parte;
};
