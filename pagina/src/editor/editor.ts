// El editor de texto del visor de documentos (web/editar.ts): CodeMirror 6, con el markdown resaltado, en su propio archivo
// (src/telar/web/editor.js), que la página baja solo la primera vez que alguien edita: app.js no carga con él. Se deja en
// `window.telarEditor`; lo usa web/editar.ts (`cargarEditor`).
//
// Se ve como telar: los colores son los tokens del tema (var(--texto), var(--superficie), var(--titulo)…), así que sigue
// al tema y al modo claro u oscuro sin saber cuál es; la letra es la de la página (la hereda); sin esquinas redondeadas,
// sin números de línea. El markdown se resalta como lo dibuja el visor: los títulos en la tinta de los títulos, el código
// en la del código, las marcas (#, *, `) tenues.
//
// Las teclas son suyas: mientras tiene el foco, ninguna sigue a la página (`data-teclas-propias`, web/teclado.ts, para
// los atajos que se oyen antes que nadie; y una vez atendidas aquí, no suben). ⌘S guarda y ⎋ sale: los atiende quien lo
// abrió.

import { EditorState } from '@codemirror/state';
import { EditorView, drawSelection, highlightActiveLine, keymap } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { HighlightStyle, Language, defineLanguageFacet, syntaxHighlighting } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import { GFM, parser, type MarkdownConfig } from '@lezer/markdown';

export interface OpcionesEditor {
    texto: string;
    /** ⌘S (⌃S fuera de un Mac) */
    guardar: () => void;
    /** ⎋ */
    salir: () => void;
    /** cada cambio del texto */
    cambio: () => void;
    /** un fragmento, en su lugar del documento (web/fragmento.ts): del alto de lo escrito, sin aire de más */
    chico?: boolean;
    /** una sola línea (una celda): ⏎ guarda, y un salto pegado entra como un espacio */
    linea?: boolean;
    /** cómo se llama, para un lector de pantalla */
    etiqueta?: string;
}

export interface Editor {
    /** el texto de ahora, con los fines de línea del archivo */
    texto(): string;
    enfocar(): void;
    destruir(): void;
    /** el elemento del editor (para medirlo, en las pruebas) */
    readonly dom: HTMLElement;
}

// el frontmatter (--- arriba de todo, YAML; +++, TOML), tenue como un dato: sin esto, sus dos últimas líneas antes del --- de
// cierre serían un título (Setext)
const frontmatter: MarkdownConfig = {
    defineNodes: [{ name: 'Frontmatter', block: true, style: t.meta }],
    parseBlock: [{
        name: 'Frontmatter', before: 'HorizontalRule',
        parse(cx, line) {
            const marca = line.text.trim();
            if (cx.lineStart !== 0 || (marca !== '---' && marca !== '+++')) return false;
            while (cx.nextLine()) {
                if (line.text.trim() === marca) {
                    const fin = cx.lineStart + line.text.length;
                    cx.nextLine();
                    cx.addElement(cx.elt('Frontmatter', 0, fin));
                    return true;
                }
            }
            cx.addElement(cx.elt('Frontmatter', 0, cx.prevLineEnd()));
            return true;
        },
    }],
};

// el markdown, con lo de GitHub (tablas, tachado, listas de tareas): el analizador de @lezer/markdown sin @codemirror/lang-markdown,
// que trae el HTML, el CSS y el JavaScript para lo que va embebido y pesaría cuatro veces esto
const markdown = new Language(defineLanguageFacet(), parser.configure([GFM, frontmatter]), [], 'markdown');

const resaltado = HighlightStyle.define([
    { tag: t.heading, color: 'var(--titulo)', fontWeight: 'bold' },
    { tag: t.strong, fontWeight: 'bold' },
    { tag: t.emphasis, fontStyle: 'italic' },
    { tag: t.strikethrough, textDecoration: 'line-through' },
    { tag: [t.link, t.url], color: 'var(--acento)' },
    { tag: t.monospace, color: 'var(--cian)' },
    { tag: t.quote, color: 'var(--texto-tenue)' },
    { tag: [t.processingInstruction, t.contentSeparator, t.comment, t.meta], color: 'var(--texto-tenue)' },
]);

const aspecto = EditorView.theme({
    '&': { height: '100%', color: 'var(--texto)', backgroundColor: 'var(--superficie)', fontSize: 'inherit' },
    '&.cm-focused': { outline: 'none' },
    '.cm-scroller': { fontFamily: 'inherit', lineHeight: 'var(--alto)', overflow: 'auto' },
    '.cm-content': { padding: 'var(--e-2) 0 var(--e-3)', caretColor: 'var(--cursor, var(--texto))' },
    '.cm-line': { padding: '0 var(--pantalla-margen, 2ch)' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--cursor, var(--texto))', borderLeftWidth: '2px' },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection':
        { backgroundColor: 'var(--seleccion)', borderRadius: '0' },
    '.cm-activeLine': { backgroundColor: 'var(--hover)' },
});

const aspectoChico = EditorView.theme({
    '&': { height: 'auto' },
    '.cm-scroller': { maxHeight: '60vh' },
    '.cm-content': { padding: 'var(--e-1) 0' },
    '.cm-line': { padding: '0 var(--h-1)' },
});

export function crear(lugar: HTMLElement, o: OpcionesEditor): Editor {
    const teclas = keymap.of([
        { key: 'Mod-s', preventDefault: true, run: () => { o.guardar(); return true; } },
        ...(o.linea ? [{ key: 'Enter', run: () => { o.guardar(); return true; } }] : []),
        { key: 'Escape', run: () => { o.salir(); return true; } },
        ...historyKeymap,
        ...defaultKeymap,
    ]);
    const crlf = /\r\n/.test(o.texto);
    const state = EditorState.create({
        doc: o.texto,
        extensions: [
            // un archivo con \r\n se guarda con \r\n: no se le cambian todas las líneas por editar una
            ...(crlf ? [EditorState.lineSeparator.of('\r\n')] : []),
            teclas, history(), drawSelection(), EditorView.lineWrapping, markdown, syntaxHighlighting(resaltado),
            // en capas: lo del chico gana
            ...(o.chico ? [aspectoChico] : [highlightActiveLine()]), aspecto,
            ...(o.linea ? [EditorState.transactionFilter.of(tr => (tr.newDoc.lines < 2 ? tr
                : { changes: { from: 0, to: tr.startState.doc.length, insert: tr.newDoc.toString().replace(/\s*\n\s*/g, ' ') },
                    selection: { anchor: Math.min(tr.newSelection.main.head, tr.newDoc.toString().replace(/\s*\n\s*/g, ' ').length) } }))] : []),
            EditorView.contentAttributes.of({ spellcheck: 'true', autocorrect: 'off', autocapitalize: 'sentences', 'aria-label': o.etiqueta ?? 'el texto del archivo' }),
            EditorView.updateListener.of(u => { if (u.docChanged) o.cambio(); }),
        ],
    });
    const view = new EditorView({ state, parent: lugar });
    view.dom.setAttribute('data-teclas-propias', '');
    // lo que el editor atendió (o dejó pasar) no sigue a la página: sus letras no son atajos, y ⎋ no cierra la ventana
    view.dom.addEventListener('keydown', e => e.stopPropagation());
    return {
        texto: () => view.state.sliceDoc(),
        enfocar: () => view.focus(),
        destruir: () => view.destroy(),
        dom: view.dom,
    };
}

declare global {
    interface Window { telarEditor?: { crear: typeof crear } }
}
window.telarEditor = { crear };
