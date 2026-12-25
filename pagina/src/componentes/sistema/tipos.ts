// El sistema de diseño, como datos: sus niveles y la ficha de cada página. Lo dibuja el catálogo (catalogo.ts) y lo
// revisa pruebas/sistema.mjs. Cómo se escribe una ficha (la voz, el largo, qué lleva): docs/diseno.md.

export type ClaveNivel = 'fundamentos' | 'elementos' | 'componentes' | 'conjuntos' | 'vistas' | 'taller';

/** Un nivel: su página propia. */
export interface Nivel {
    clave: ClaveNivel;
    nombre: string;
    /** qué es, en una línea (la lista y el índice) */
    que: string;
    /** el texto con que abre su página, por párrafos */
    abre: string[];
    /** de qué se hace */
    de: string;
    puede: string[];
    no: string[];
}

/** Una regla rota que se conoce: una página que usa algo de más arriba. La prueba falla si ya no es cierta. */
export interface Deuda { de: string; por: string }

/** La ficha de una página: lo que se dice de ella, sin dibujarla. En los textos, `código`, **negrita** y
 *  [enlaces](#clave). */
export interface Ficha {
    /** la dirección: /componentes#<clave> */
    clave: string;
    nombre: string;
    nivel: ClaveNivel;
    /** la página de la que cuelga, en la lista */
    padre?: string;
    /** por qué está aquí, en una línea (el índice) */
    que: string;
    /** solo una vista: lo que la persona pregunta y ella contesta */
    pregunta?: string;
    /** el párrafo con que abre, en la voz de docs/diseno.md */
    abre: string;
    /** lo que hay que cumplir al usarla, una oración o dos cada una */
    reglas?: string[];
    /** de qué está hecha: las claves de lo que usa sin nada de por medio */
    hecho: string[];
    /** los archivos que la hacen, desde pagina/. Uno de src/ es de una sola página */
    archivos: string[];
    deudas?: Deuda[];
    /** solo en el taller: lo que se probó y no quedó */
    descarte?: { por: string; quedo: string };
}
