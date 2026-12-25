// Telar operando la terminal de un hilo: lo que dice la página mientras telar teclea en ella por su cuenta, en varios
// pasos (un /relevo de la persona, la rotación de la conversación de un residente). Lo publica telar en el JSON del hilo
// (`operando`, docs/contratos.md: telar.rotacion.operacion). Aquí, solo las palabras: la barra del hilo (componentes/
// pantalla.ts, `enCurso`), su globo y la ficha del agente las toman de este único lugar.
//
//   relevo: escribiendo en qué iba                su agente escribe el HANDOFF (desde que la persona mandó /relevo)
//   relevo: esperando que termine el turno        lo escribió: telar teclea /clear al terminar el turno
//   relevo: abriendo la conversación nueva        se tecleó /clear: falta decirle a la nueva que lo lea
//   relevo: esperando que la caja quede vacía     el paso está listo, y la persona tiene algo escrito en la caja
//
// Una rotación dice lo mismo con «rotación:» delante.

import { esc } from '../estilo';
import type { Barra } from './pantalla';

/** Lo que dice telar de una operación en curso en la terminal de un hilo (`operando` del JSON de hilos). */
export interface Operando {
    /** `relevo` (lo pidió la persona con /relevo) o `rotacion` (la conversación de un residente) */
    operacion: string;
    /** `persona`, `tope` (pasó de `rotar_mb`) o `pagina` («rotar ahora») */
    origen?: string;
    /** `escribiendo`, `limpiar` o `retomar` */
    paso: string;
    /** `caja`: el paso espera que la persona vacíe la caja de escribir; "" si no */
    espera?: string;
    /** cuándo empezó la operación, y este paso (ISO, hora local) */
    desde?: string;
    paso_desde?: string;
}

/** La animación de la barra mientras dura (componentes/animaciones/traspaso.ts) y su tinta. */
export const ANIMACION_OPERANDO = 'traspaso';
export const TINTA_OPERANDO = 'acento';

const NOMBRE: Record<string, string> = { relevo: 'relevo', rotacion: 'rotación' };
const PASO: Record<string, string> = {
    escribiendo: 'escribiendo en qué iba',
    limpiar: 'esperando que termine el turno',
    retomar: 'abriendo la conversación nueva',
};
const QUE_HARA: Record<string, string> = {
    escribiendo: 'su agente escribe en qué iba; después telar teclea /clear y, en la conversación nueva, que lo lea',
    limpiar: 'al terminar el turno, telar teclea /clear y, en la conversación nueva, que lea su relevo',
    retomar: 'telar le teclea a la conversación nueva que lea su relevo',
};
const POR: Record<string, string> = {
    persona: 'lo pediste con /relevo',
    tope: 'su conversación pasó del tope',
    pagina: 'lo pediste desde la página',
};

/** Si lo que llegó es una operación que se sabe decir. */
export const esOperando = (x: unknown): x is Operando =>
    !!x && typeof x === 'object' && typeof (x as Operando).paso === 'string' && typeof (x as Operando).operacion === 'string';

/** El texto corto, a la izquierda de la barra: «relevo: esperando que termine el turno». */
export function textoOperando(op: Operando): string {
    const nombre = NOMBRE[op.operacion] ?? op.operacion;
    const paso = op.espera === 'caja' ? 'esperando que la caja quede vacía' : PASO[op.paso] ?? op.paso;
    return `${nombre}: ${paso}`;
}

const hora = (iso?: string): string => {
    const m = /T(\d\d:\d\d)/.exec(iso ?? '');
    return m ? m[1] : '';
};

/** El globo: qué está haciendo telar, por qué y desde cuándo, y qué pasa si se escribe. */
export function ayudaOperando(op: Operando): string {
    const lineas = [`telar está operando esta terminal: ${QUE_HARA[op.paso] ?? op.paso}`];
    if (op.espera === 'caja') lineas.push('tienes algo escrito en la caja: telar espera a que lo mandes o lo borres, para no mandarlo junto con lo suyo');
    else lineas.push('puedes escribir; si dejas algo en la caja, telar espera a que la vacíes');
    const por = POR[op.origen ?? ''];
    const desde = hora(op.desde);
    if (por || desde) lineas.push([por, desde ? `desde las ${desde}` : ''].filter(Boolean).join(' · '));
    return lineas.join('\n');
}

/** Lo que va en la barra en vez de sus botones (`Barra.enCurso`). `semilla`: la del hilo, para que dos barras a la vez no
 *  vayan al paso. `t`: quieta en ese instante (el catálogo, una captura). */
export function enCursoDe(op: Operando, o: { semilla?: number; t?: number } = {}): { texto: string; ayuda: string; animacion: string } {
    return {
        texto: textoOperando(op),
        // entero también en el globo: en una barra angosta, el texto se corta con «…»
        ayuda: `${textoOperando(op)}\n${ayudaOperando(op)}`,
        animacion: `<span class="pantalla-curso-animacion" aria-hidden="true" data-animacion="${ANIMACION_OPERANDO}" data-escala="fila"`
            + ` data-tinta="${TINTA_OPERANDO}"${o.semilla ? ` data-semilla="${o.semilla}"` : ''}${o.t !== undefined ? ` data-t="${esc(String(o.t))}"` : ''}></span>`,
    };
}

const FASE_DE_ANTES: Record<string, string> = { relevo: 'escribiendo', limpiar: 'limpiar', retomar: 'retomar' };

/** La operación de la ficha de un agente (`operando`), o la de su fase con el nombre de antes (`rotacion`: un telar viejo
 *  dice solo eso, y es siempre una rotación). undefined si no está rotando. */
export function operandoDeFicha(f: { operando?: unknown; rotacion?: string }): Operando | undefined {
    if (esOperando(f.operando)) return f.operando;
    return f.rotacion ? { operacion: 'rotacion', paso: FASE_DE_ANTES[f.rotacion] ?? f.rotacion } : undefined;
}

/** La barra de un hilo: la de siempre (`base`: sus vistas, sus notas, su carpeta) o, mientras telar opera su terminal, la
 *  de en curso, sin nada de la otra. Sin operación, vuelve a ser `base` tal cual. */
export function barraDeHilo(base: Barra, op: Operando | undefined, o: { semilla?: number; t?: number } = {}): Barra {
    return op ? { enCurso: enCursoDe(op, o) } : base;
}
