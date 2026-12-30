"""Nada escribe sin numerar (telar.cambios): cada módulo de telar que escribe un archivo dice aquí si lo numera o por qué
no. Uno nuevo que escriba y no esté en la tabla hace fallar la prueba: hay que decidirlo, no olvidarlo.

Se mira el código, no lo que corre: qué módulos llaman a algo que escribe (`os.replace`, `write_text`, `open(…, "w")`,
`unlink`…), y que los que dicen numerar llamen a `cambios.anotar…`, o les pasen `anota` a los puntos comunes
(`Carpeta`, `compartido`, `vinetas.escribir`), que no saben de configuración."""

from __future__ import annotations

import ast
import unittest
from pathlib import Path

import comun  # noqa: F401 - aísla la prueba

RAIZ = Path(__file__).resolve().parent.parent / "src" / "telar"

#: los que numeran lo que escriben, y en qué colección
NUMERAN = {
    "agentes.py": "agentes", "alcance.py": "espejos", "avisos.py": "avisos", "campos.py": "proyectos, ideas y campos",
    "casilla.py": "mensajes", "concesiones.py": "concesiones", "despues.py": "esperas", "encargo.py": "encargos",
    "espejo.py": "espejos", "estado.py": "hilos", "mudanza.py": "mudanzas", "notas.py": "notas", "pasadas.py": "resultados",
    "periodicos.py": "periodicos", "repos_al_dia.py": "repos", "reuniones.py": "reuniones", "rotacion.py": "hilos",
    "servicios/archivos.py": "archivos", "servicios/ventanas.py": "ventanas", "servicios/comentarios.py": "comentarios",
    "servicios/fechas.py": "fechas", "servicios/modulos.py": "el plural del objeto del módulo",
    "tareas_de_carpeta.py": "tareas", "casilla_a_archivo.py": "tareas",
    "servicios/proyectos.py": "proyectos", "servicios/tareas.py": "tareas", "servicios/tipos.py": "tareas",
    "mundos.py": "tareas (migrar_tareas, una vez por todas; lo demás que escribe es la configuración)",
    "decisiones/acciones.py": "preguntas", "productos.py": "ideas", "rutinas.py": "rutinas", "ordenes/cambio.py": "la que se le diga", "ordenes/pendiente.py": "tareas",
}

_CONFIG = "la configuración de la persona: la página la relee al cambiarla, y otra pestaña al recargar"
_LLAMA = "lo numera quien lo llama"
_PROPIO = "un archivo de trabajo de telar, que ninguna vista muestra"
_INSTALA = "instalar o actualizar telar: corre una orden, y la página se recarga"

#: los que escriben y no numeran, con su porqué
NO_NUMERAN = {
    "actualizar.py": _INSTALA, "instalacion.py": _INSTALA, "servicios/llevar.py": _PROPIO, "agente/skill.py": _INSTALA,
    "agente/claude_code.py": _INSTALA, "ordenes/instalar.py": _INSTALA, "ordenes/init.py": _INSTALA, "modulos.py": _INSTALA,
    "ordenes/modulos_publicar.py": _INSTALA, "ordenes/persona.py": _INSTALA, "alojamiento.py": _INSTALA, "unirse.py": _INSTALA,
    "ordenes/tmux.py": _INSTALA, "socket_propio.py": _INSTALA, "cuentas.py": _INSTALA, "catalogo.py": _PROPIO,
    "config.py": _CONFIG, "glifos.py": _CONFIG, "modos.py": _CONFIG, "mundos_raiz.py": _CONFIG, "columnas_raiz.py": _CONFIG,
    "listas.py": _CONFIG,
    "temas.py": _CONFIG, "vistas_migrar.py": _CONFIG, "servicios/config.py": _CONFIG, "servidores.py": _CONFIG,
    "decisiones/archivo.py": _LLAMA + " (decisiones/acciones.py)",
    "decisiones/criterios.py": "el documento de criterios, que se lee al empezar cada sesión de un agente",
    "comentarios.py": _LLAMA + " (servicios/comentarios.py)", "fechas.py": _LLAMA + " (servicios/fechas.py)",
    "vinetas.py": _LLAMA + " (`anota`)", "tipos/carpeta.py": _LLAMA + " (`anota`)",
    "iniciativas.py": _LLAMA + " (servicios/proyectos.py)",
    "copias.py": _PROPIO + " (la copia de la conversación de un hilo archivado)",
    "cadenas.py": _PROPIO, "cambios.py": "es el registro", "ceguera.py": _PROPIO, "deseado.py": _PROPIO, "despliegue.py": _PROPIO,
    "encargos.py": _PROPIO, "entrega.py": "pedazos de un archivo que llega; al terminar lo abre la persona",
    "entre_personas.py": "el directorio de otras personas, que se lee al pedirlo", "equipo.py": "la página del equipo, aparte",
    "git.py": _PROPIO, "historia.py": "la respuesta a un permiso, que la lee el mod del agente y borra",
    "ordenes/doctor.py": "comprueba que se puede escribir", "ordenes/hilo.py": _PROPIO, "ordenes/mensaje.py": _PROPIO,
    "ordenes/puerta.py": _PROPIO, "ordenes/serve.py": _PROPIO, "ordenes/nodo.py": _PROPIO,
    "proveedores/calendario.py": "la copia de un calendario de afuera", "ramas.py": "git, de otro repositorio",
    "replica.py": "la conversación de un hilo, que la escribe su agente",
    "respuestas.py": "los comentarios a una respuesta: los ve la pestaña donde se escriben",
    "servicios/capturas.py": "unas capturas no cambian después de hechas, y se abren por su dirección: ninguna vista abierta las lista",
    "seguir.py": "el informe de lo cedido, que sale por los avisos de archivo",
    "ordenes/agente.py": _PROPIO,
    "barrido.py": "qué tareas tomó cada tanda: cada revisión la numera la tarea que cambia (servicios/tipos.py)",
    "fusion_indice.py": "el driver de git: escribe el archivo de trabajo que git le da al fusionar, y lo que queda lo dice el commit",
    "fusion_tarea.py": "el otro driver de git: lo mismo, en tres archivos temporales y por telar.fusion_indice",
}

#: donde un índice o una carpeta se abre solo para leer
SOLO_LEEN = {("proveedores/tareas.py", "compartido"), ("servicios/tipos.py", "Carpeta"), ("tipos/indice.py", "Carpeta"),
             ("codigos.py", "Carpeta"), ("sin_cerrar.py", "compartido")}
#: los puntos comunes por donde se escribe, que reciben `anota`
CON_ANOTA = {"Carpeta", "compartido"}


def _nombre(f: ast.expr) -> str:
    return f.attr if isinstance(f, ast.Attribute) else getattr(f, "id", "")


def _modo(x: ast.Call) -> str:
    """El modo de un `open(…)` o `ruta.open(…)`, si se lo dice con un texto."""
    candidatos = [*x.args[:2], *(k.value for k in x.keywords if k.arg == "mode")]
    return next((c.value for c in candidatos if isinstance(c, ast.Constant) and isinstance(c.value, str)
                 and 0 < len(c.value) <= 3 and c.value[0] in "rwax"), "")


def _escribe(x: ast.Call) -> bool:
    nombre, fuente = _nombre(x.func), ast.unparse(x.func)
    if nombre in ("write_text", "write_bytes", "unlink", "rename", "touch", "link"):
        return True
    if nombre == "replace":  # os.replace(a, b) y ruta.replace(b); no texto.replace(a, b) ni dataclasses.replace(x, …)
        return fuente == "os.replace" or (isinstance(x.func, ast.Attribute) and len(x.args) == 1 and not x.keywords)
    return nombre == "open" and _modo(x)[:1] in ("w", "a", "x")


class NadaEscribeSinNumerar(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.llamadas = {f.relative_to(RAIZ).as_posix(): [n for n in ast.walk(ast.parse(f.read_text(encoding="utf-8")))
                                                         if isinstance(n, ast.Call)] for f in sorted(RAIZ.rglob("*.py"))}

    def test_todo_el_que_escribe_esta_en_la_tabla(self):
        faltan = {m: sorted({x.lineno for x in lista if _escribe(x)})[:5] for m, lista in self.llamadas.items()
                  if any(_escribe(x) for x in lista) and m not in NUMERAN and m not in NO_NUMERAN}
        self.assertEqual(faltan, {}, "escriben y nadie dijo si se numera: engánchalos con telar.cambios, o di aquí por qué no")

    def test_la_tabla_no_nombra_lo_que_ya_no_esta(self):
        self.assertEqual({*NUMERAN, *NO_NUMERAN} - set(self.llamadas), set())
        self.assertEqual(set(NUMERAN) & set(NO_NUMERAN), set())

    def test_los_que_numeran_lo_hacen(self):
        sin = []
        for m in NUMERAN:
            numeran = any(_nombre(x.func) in ("anotar", "anotar_varios", "anotador") and
                          (ast.unparse(x.func).startswith("cambios.") or _nombre(x.func) == "anotador") for x in self.llamadas[m])
            if not numeran:
                sin.append(m)
        self.assertEqual(sin, [])

    def test_los_puntos_comunes_reciben_con_que_numerar(self):
        sin = []
        for m, lista in self.llamadas.items():
            for x in lista:
                comun_ = _nombre(x.func) in CON_ANOTA and (m, _nombre(x.func)) not in SOLO_LEEN
                vineta = ast.unparse(x.func) in ("vinetas.escribir", "vinetas.cambiar")
                if (comun_ or vineta) and "anota" not in {k.arg for k in x.keywords}:
                    sin.append(f"{m}:{x.lineno}")
        self.assertEqual(sin, [], "les falta `anota=` (telar.cambios.anotador)")


if __name__ == "__main__":
    unittest.main()
