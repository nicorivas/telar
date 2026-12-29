"""El adaptador de Claude Code: sus ganchos, sus conversaciones, su instalador.

Claude Code avisa lo que le pasa por *hooks*: programas que corre en momentos fijos y
a los que les manda un JSON por la entrada estándar. Este módulo traduce esos momentos
a los seis eventos de `telar.agente.base` y sabe escribir los ganchos en la
configuración del usuario.

    momento de Claude Code   evento de telar   qué queda
    ──────────────────────────────────────────────────────────────────────────────
    SessionStart             abre              este hilo tiene esta conversación
    UserPromptSubmit         empieza           atención: trabajando
    Notification             espera            atención: espera, si pide algo (permission_prompt,
                                               elicitation_dialog); idle_prompt —ocioso en el
                                               prompt, un minuto después de terminar— es termina,
                                               y auth_success no dice nada (ver NOTIFICACIONES)
    PostToolUse              sigue             desmiente un «espera» anterior
    SubagentStop             sigue             lo mismo: sigue vivo
    Stop                     termina           atención: terminó
    StopFailure              termina           lo mismo: el turno acabó por un error de la API, y
                                               Claude Code no dispara Stop (sin esto, «trabajando»
                                               para siempre)
    SessionEnd               cierra            atención: ninguna

Los seis se enganchan al **mismo** comando —`telar agente evento claude-code`— y cuál
fue viene en el JSON (`hook_event_name`). Una sola línea que mantener, y un solo lugar
donde equivocarse.

Dos detalles de Claude Code que se pagan si no se saben:

  * la carpeta de configuración es `~/.claude`, salvo que `$CLAUDE_CONFIG_DIR` diga
    otra; ahí están `settings.json` y las conversaciones;
  * las conversaciones se guardan en `projects/<carpeta con la ruta aplanada>/<id>.jsonl`.
    Cómo se aplana la ruta es cosa de Claude Code y cambia sin avisar, así que aquí
    **no se reconstruye**: se busca el archivo por su nombre, que es el id.
"""

from __future__ import annotations

import json
import re
import os
import shlex
from collections.abc import Mapping, Sequence
from copy import deepcopy
from datetime import datetime
from pathlib import Path

from telar.agente import Conversacion, ErrorDeAgente, registrar
from telar.agente.base import MARCAS_EVENTO, AgenteBase, Aviso, Evento, Gancho, Instalacion, comando_evento

__all__ = [
    "ClaudeCode",
    "NOMBRE",
    "EVENTOS",
    "GANCHOS",
    "MARCA",
    "MARCA_VIEJA",
    "construir",
    "carpeta_config",
    "ruta_ajustes",
]

#: Cómo se nombra este agente en la configuración y en `telar agente`.
NOMBRE = "claude-code"

#: El ejecutable; `TELAR_CLAUDE` lo pisa, para una máquina donde se llame de otra forma.
VARIABLE_BINARIO = "TELAR_CLAUDE"

#: Lo que delata a Claude Code en el proceso de un panel.
COMANDOS = ("claude", "claude-code")

#: Momento de Claude Code → evento de telar.
EVENTOS: dict[str, Evento] = {
    "SessionStart": Evento.ABRE,
    "UserPromptSubmit": Evento.EMPIEZA,
    "Notification": Evento.ESPERA,
    "PostToolUse": Evento.SIGUE,
    "SubagentStop": Evento.SIGUE,
    "Stop": Evento.TERMINA,
    "StopFailure": Evento.TERMINA,
    "SessionEnd": Evento.CIERRA,
}

#: `Notification` dice varias cosas distintas, en `notification_type`. Solo pedir algo es «te
#: espera»: el aviso de ocioso llega un minuto después de cada turno, y tomarlo como espera dejaba
#: todo hilo terminado en «espera» (y escondía el «terminó» sin ver). Lo que no está aquí, espera.
NOTIFICACIONES: dict[str, Evento] = {
    "permission_prompt": Evento.ESPERA,
    "elicitation_dialog": Evento.ESPERA,
    "idle_prompt": Evento.TERMINA,
    "auth_success": Evento.SIGUE,
}

#: Qué clase de espera es cada `notification_type` que espera (lo dice `permiso:<hilo>`).
CLASES_DE_ESPERA: dict[str, str] = {
    "permission_prompt": "permiso",
    "elicitation_dialog": "pregunta",
}

#: Los ganchos que instala telar. `PostToolUse` se dispara a cada rato: tope corto.
GANCHOS: tuple[Gancho, ...] = (
    Gancho(Evento.ABRE, "SessionStart"),
    Gancho(Evento.EMPIEZA, "UserPromptSubmit"),
    Gancho(Evento.ESPERA, "Notification"),
    Gancho(Evento.SIGUE, "PostToolUse", filtro="*", espera=3),
    Gancho(Evento.TERMINA, "Stop"),
    Gancho(Evento.TERMINA, "StopFailure"),
    Gancho(Evento.CIERRA, "SessionEnd"),
)

#: Con esto se reconocen los ganchos de telar dentro de un `settings.json` ajeno.
MARCA = f"agente evento {NOMBRE}"

#: Los que se escribieron cuando la orden se llamaba `agente aviso`: también son de telar, para que
#: `instalar` los reemplace (y no queden dos por evento) y `desinstalar` los saque.
MARCA_VIEJA = f"agente aviso {NOMBRE}"

#: El gancho que le da al agente, al empezar, unas líneas sobre su hilo y los otros.
MARCA_CONTEXTO = f"agente contexto {NOMBRE}"

#: El gancho que entrega la casilla del hilo (telar.casilla): en Stop y en UserPromptSubmit.
MARCA_CASILLA = f"agente casilla {NOMBRE}"

#: Lo que un agente puede correr sin pedir permiso para hablar con otros hilos y leerlos, y contarle a la persona lo que
#: hizo. Solo comunicarse y mirar: nada que cierre, borre, mueva o abra hilos. `instalar` los agrega a
#: `permissions.allow` y `desinstalar` los quita (solo estos, exactos). `telar mensaje` también le escribe a otra persona y
#: abre hilos: desde un agente, telar lo niega sin una bandera antes de la orden (`telar --otra-persona mensaje`, `telar
#: --abrir mensaje`), que no calza con ninguno de estos, y así el motor pregunta (telar.servicios.mandar). Y
#: suelta lo retenido (`--soltar`): eso se le niega siempre a un agente (telar.servicios.mensajes). Un permiso nuevo
#: aquí no puede dejar pasar esas formas (pruebas/test_un_mensaje.py).
PERMISOS = (
    "Bash(telar mensaje:*)",
    "Bash(telar hilos:*)",
    "Bash(telar ficha:*)",
    "Bash(telar hilo leer:*)",
    "Bash(telar nodo estado:*)",
    # leer lo propio que no llegó entero (solo la línea del aviso): telar.casilla.leer
    "Bash(telar agente casilla --leer:*)",
    # anotar en lo hecho, para que la persona lo vea: solo escribe en ese registro, y con quién lo firma telar (telar.hecho)
    "Bash(telar hecho:*)",
    # mostrarle imágenes: copia las que se nombran a la carpeta de telar, en las máquinas de la persona (telar.servicios.capturas)
    "Bash(telar mostrar:*)",
    # leer entero lo que explica un módulo del que solo le llegó una línea al arrancar
    "Bash(telar modulos contexto:*)",
)

#: Los que se instalaron alguna vez y ya no: `instalar` no los pone (ni saca los que estén: un agente que todavía usa el
#: alias se quedaría esperando un permiso) y `desinstalar` los quita igual. `telar encargar` es un alias de `telar mensaje
#: … --modo encargo`.
PERMISOS_DE_ANTES = ("Bash(telar encargar:*)",)

#: El nombre del primer respaldo que se deja antes de tocar la configuración del usuario.
SUFIJO_RESPALDO = ".telar.bak"

#: Si ese nombre ya está ocupado, el respaldo lleva fecha y el anterior queda intacto.
FORMATO_RESPALDO = ".telar.{marca}.bak"

#: Cuántos respaldos del mismo segundo se toleran antes de darse por vencido.
TOPE_RESPALDOS = 100


def carpeta_config() -> Path:
    """Dónde guarda Claude Code lo suyo en esta máquina (telar.rutas.claude)."""
    from telar import rutas

    return rutas.claude()


def ruta_ajustes() -> Path:
    """El `settings.json` del usuario, que es donde viven los ganchos."""
    return carpeta_config() / "settings.json"


class ClaudeCode(AgenteBase):
    """Claude Code, visto desde telar."""

    nombre = NOMBRE
    comandos = COMANDOS

    # ── conversaciones ──────────────────────────────────────────────────────────

    def archivo_de(self, conversacion: Conversacion | str) -> Path | None:
        """El `.jsonl` de una conversación, si está en disco.

        Se busca por nombre y no se arma la ruta: la carpeta que Claude Code le da a
        cada proyecto sale de aplanar el `cwd`, y esa receta es suya, no nuestra.
        """
        from telar import rutas

        sid = conversacion if isinstance(conversacion, str) else conversacion.id
        return rutas.conversacion(sid) if sid else None

    def carpeta_conversaciones(self) -> Path | None:
        from telar import rutas

        return rutas.proyectos()

    def archivos_de(self, conversacion: Conversacion | str) -> list[Path]:
        """El `.jsonl` y lo de su carpeta `<id>/` (los resultados que guardó aparte, sus subagentes), sin los enlaces."""
        archivo = self.archivo_de(conversacion)
        if archivo is None:
            return []
        junto = archivo.with_suffix("")
        if junto.is_symlink() or not junto.is_dir():
            return [archivo]
        return [archivo, *sorted(p for p in junto.rglob("*") if p.is_file() and not p.is_symlink())]

    def mensajes(self, conversacion: Conversacion | str) -> list[dict] | None:
        archivo = self.archivo_de(conversacion)
        return self.mensajes_de(archivo) if archivo is not None else None

    def mensajes_de(self, archivo: Path) -> list[dict] | None:
        """Lee el `.jsonl`: lo que escribió la persona, lo que contestó el agente, y una
        línea por herramienta. El razonamiento no se guarda legible y se omite, igual que
        los mensajes que son solo resultados de herramientas."""
        salida: list[dict] = []
        try:
            lineas = archivo.read_text(encoding="utf-8", errors="replace").splitlines()
        except OSError:
            return None
        #: las preguntas del agente (AskUserQuestion) por su id: su resultado llega después, en otro mensaje
        preguntas: dict[str, dict] = {}
        for linea in lineas:
            try:
                d = json.loads(linea)
            except ValueError:
                continue
            if not isinstance(d, dict) or d.get("isMeta"):
                continue
            tipo, m = d.get("type"), d.get("message") or {}
            contenido = m.get("content") if isinstance(m, dict) else None
            hora = d.get("timestamp") or ""
            # el id de su registro: el de una respuesta de la lectura, que comenta la persona (telar.respuestas)
            uid = {"id": str(d["uuid"])} if d.get("uuid") else {}
            if tipo == "user" and isinstance(contenido, str):
                msj = _de_la_persona(contenido)
                if msj:
                    salida.append({"quien": "usuario", "hora": hora, **msj, **uid})
            elif tipo == "user" and isinstance(contenido, list) and preguntas:
                # lo que se respondió: el resultado de la herramienta, con las respuestas en `toolUseResult`
                for x in contenido:
                    p = preguntas.get(x.get("tool_use_id", "")) if isinstance(x, dict) and x.get("type") == "tool_result" else None
                    if p is not None:
                        resultado = d.get("toolUseResult") if isinstance(d.get("toolUseResult"), Mapping) else {}
                        respuestas = resultado.get("answers") if not x.get("is_error") else None
                        p.update(_pregunta(p["id"], [], respuestas, "respondida" if isinstance(respuestas, Mapping)
                                           else "cancelada", preguntas=p["preguntas"]))
            elif tipo == "assistant" and isinstance(contenido, list):
                for x in contenido:
                    if not isinstance(x, dict):
                        continue
                    if x.get("type") == "text" and str(x.get("text", "")).strip():
                        salida.append({"quien": "agente", "hora": hora, "texto": x["text"].strip(), **uid})
                    elif x.get("type") == "tool_use":
                        entrada = x.get("input") or {}
                        msj = {"quien": "herramienta", "hora": hora, "texto": _herramienta(x.get("name", ""), entrada), **uid}
                        if x.get("name") == "AskUserQuestion" and isinstance(entrada, Mapping):
                            msj["pregunta"] = preguntas[str(x.get("id", ""))] = _pregunta(
                                str(x.get("id", "")), entrada.get("questions"), None, "pendiente")
                        salida.append(msj)
        return salida

    def carga(self):
        """Lo que carga el contexto de una conversación: telar.agente.carga_claude."""
        from telar.agente.carga_claude import LectorClaude

        return LectorClaude()

    def skills(self, carpeta: Path | None) -> list[dict]:
        """Las skills que tiene a mano un agente que trabaja en `carpeta`, con su descripción.

        Como las carga Claude Code: las de `.claude/skills/` de la carpeta y de cada una de
        más arriba hasta el directorio personal; las de subcarpetas, que valen al trabajar
        en ellas (`alcance`); las del usuario; y las de los plugins habilitados. Si dos se
        llaman igual, gana la más cercana, como allá.
        """
        casa = Path.home()
        vistas: dict[str, dict] = {}

        def agregar(dir_skills: Path, origen: str, alcance: str = "", prefijo: str = "") -> None:
            try:
                archivos = sorted(dir_skills.glob("*/SKILL.md"))
            except OSError:
                return
            for f in archivos:
                nombre, descripcion = _frontmatter_skill(f)
                nombre = prefijo + (nombre or f.parent.name)
                if nombre not in vistas:
                    vistas[nombre] = {"nombre": nombre, "descripcion": descripcion, "origen": origen,
                                      "alcance": alcance, "ruta": str(f)}

        if carpeta is not None:
            carpeta = Path(carpeta).resolve()
            for d in [carpeta, *carpeta.parents]:
                agregar(d / ".claude" / "skills", "proyecto" if d == carpeta else f"desde {d.name}")
                if d == casa or d == d.parent:
                    break
            # las de subcarpetas: valen al trabajar ahí (tres niveles bastan, y no se entra
            # a dependencias ni a carpetas ocultas)
            for sub in sorted(carpeta.glob("*/.claude/skills")) + sorted(carpeta.glob("*/*/.claude/skills")) \
                    + sorted(carpeta.glob("*/*/*/.claude/skills")):
                rel = sub.parent.parent.relative_to(carpeta)
                if any(p.startswith(".") or p == "node_modules" for p in rel.parts):
                    continue
                agregar(sub, "proyecto", alcance=str(rel))
        agregar(carpeta_config() / "skills", "usuario")
        try:
            instalados = json.loads((carpeta_config() / "plugins" / "installed_plugins.json").read_text())
            habilitados = _leer_ajustes(ruta_ajustes()).get("enabledPlugins") or {}
        except (OSError, ValueError):
            instalados, habilitados = {}, {}
        for clave, versiones in (instalados.get("plugins") or {}).items():
            if not habilitados.get(clave) or not versiones:
                continue
            ruta = Path(versiones[-1].get("installPath", ""))
            agregar(ruta / "skills", "plugin", prefijo=clave.split("@")[0] + ":")
        return sorted(vistas.values(), key=lambda x: (x["alcance"] != "", x["origen"] == "plugin", x["nombre"]))

    def usadas(self, conversacion: Conversacion | str) -> dict[str, int]:
        """Cuántas veces se usó cada skill en una conversación: las que el agente llamó
        (la herramienta `Skill`) y las que la persona escribió como `/comando`."""
        archivo = self.archivo_de(conversacion)
        cuenta: dict[str, int] = {}
        if archivo is None:
            return cuenta
        try:
            lineas = archivo.read_text(encoding="utf-8", errors="replace").splitlines()
        except OSError:
            return cuenta
        for linea in lineas:
            if '"Skill"' not in linea and "<command-name>" not in linea:
                continue
            try:
                d = json.loads(linea)
            except ValueError:
                continue
            m = d.get("message") or {}
            contenido = m.get("content") if isinstance(m, dict) else None
            if isinstance(contenido, list):
                for x in contenido:
                    if isinstance(x, dict) and x.get("type") == "tool_use" and x.get("name") == "Skill":
                        nombre = str((x.get("input") or {}).get("skill", "")).strip().lstrip("/")
                        if nombre:
                            cuenta[nombre] = cuenta.get(nombre, 0) + 1
            elif isinstance(contenido, str):
                for nombre in re.findall(r"<command-name>/?([^<\s]+)</command-name>", contenido):
                    cuenta[nombre] = cuenta.get(nombre, 0) + 1
        return cuenta

    def retomar(self, conversacion: Conversacion) -> list[str]:
        """Volver a esa conversación. No la corre: la devuelve para que decida quien pueda."""
        if not conversacion.id:
            raise ErrorDeAgente("no hay conversación que retomar")
        return [self.binario, "--resume", conversacion.id]

    def nuevo(self, ruta: Path | None = None) -> list[str]:
        """Una conversación nueva. La carpeta la pone el panel donde se abra, no una bandera."""
        return [self.binario]

    def con_politica(self, politica: dict) -> list[str]:
        """La `[politica]` de un agente (permite, pregunta, niega) como permisos de esta sesión: `--settings` con un
        JSON, que Claude Code suma a los de su settings.json sin que telar lo toque."""
        from telar.agentes import POLITICA

        permisos = {POLITICA[k]: list(v) for k, v in politica.items() if k in POLITICA and v}
        return ["--settings", json.dumps({"permissions": permisos}, ensure_ascii=False)] if permisos else []

    def nuevo_con_id(self, mensaje: str = "", id: str = "") -> tuple[list[str], str]:
        """Claude Code acepta `--session-id`: el id lo elige telar, y queda guardado desde ya.

        Con `--resume` Claude conserva ese mismo id, así que archivar y retomar se puede
        repetir sin perder el hilo. Lo único que lo cambia es `/clear` dentro de Claude,
        que abre otra conversación: esa solo la conoce telar si están los ganchos.
        """
        import uuid

        # `id` es para abrir con el id que el hilo ya tenía: una conversación sin mensajes
        # no dejó archivo, y darle otro id le cambiaría la conversación al hilo por nada
        sid = id or str(uuid.uuid4())
        palabras = [self.binario, "--session-id", sid]
        return ([*palabras, mensaje] if mensaje else palabras), sid

    def con_modelo(self, modelo: str) -> list[str]:
        """`--model`, que vale igual al abrir una conversación nueva y al retomarla."""
        return ["--model", modelo] if modelo else []

    def con_esfuerzo(self, esfuerzo: str) -> list[str]:
        """`--effort`, que vale igual al abrir una conversación nueva y al retomarla, y gana sobre `effortLevel` de
        settings.json."""
        return ["--effort", esfuerzo] if esfuerzo else []

    def con_carpetas(self, carpetas) -> list[str]:
        """`--add-dir`, que vale igual al abrir y al retomar. Recibe varias carpetas seguidas: va al final, o se
        comería el prompt."""
        rutas = [str(c) for c in carpetas if c]
        return ["--add-dir", *rutas] if rutas else []

    @property
    def binario(self) -> str:
        return os.environ.get(VARIABLE_BINARIO) or "claude"

    # ── lo que llega por el gancho ──────────────────────────────────────────────

    def leer_aviso(self, crudo: Mapping[str, object], *, evento: Evento | None = None) -> Aviso:
        """El JSON que manda un hook de Claude Code, traducido.

        Lo que no se entiende se dice en voz alta: un gancho que llegue con un momento
        desconocido significa que Claude Code cambió y que hay que mirar esta tabla.
        """
        nativo = str(crudo.get("hook_event_name") or "")
        elegido = evento or EVENTOS.get(nativo)
        if evento is None and nativo == "Notification":
            elegido = NOTIFICACIONES.get(str(crudo.get("notification_type") or ""), Evento.ESPERA)
        if elegido is None:
            conocidos = ", ".join(sorted(EVENTOS))
            raise ErrorDeAgente(
                f"no sé qué hacer con «{nativo or 'un aviso sin hook_event_name'}»;"
                f" los que conozco: {conocidos}"
            )
        cwd = str(crudo.get("cwd") or "")
        datos = {"nativo": nativo, "transcripcion": str(crudo.get("transcript_path") or "")}
        if nativo == "Notification" and elegido is Evento.ESPERA:
            # lo que pide, en sus palabras («Claude needs your permission to use Bash»): telar lo guarda para
            # `permiso:<hilo>` (Estado.anotar_espera); `clase` dice si es un permiso o una pregunta de un MCP
            datos["pide"] = str(crudo.get("message") or "")
            datos["clase"] = CLASES_DE_ESPERA.get(str(crudo.get("notification_type") or ""), "")
        return Aviso(
            evento=elegido,
            agente=self.nombre,
            sesion=str(crudo.get("session_id") or ""),
            ruta=Path(cwd) if cwd else None,
            cuando=datetime.now(),
            datos=datos,
        )

    def comandos_instalados(self) -> tuple[str, ...]:
        datos = _leer_ajustes(self.ruta_ajustes())
        hooks = datos.get("hooks") if isinstance(datos, dict) else None
        if not isinstance(hooks, dict):
            return ()
        vistos: list[str] = []
        for grupos in hooks.values():
            for grupo in grupos if isinstance(grupos, list) else []:
                for gancho in (grupo or {}).get("hooks", []) if isinstance(grupo, dict) else []:
                    comando = gancho.get("command", "") if isinstance(gancho, dict) else ""
                    if any(m in comando for m in MARCAS_EVENTO) and comando not in vistos:
                        vistos.append(comando)
        return tuple(vistos)

    def ganchos(self) -> tuple[Gancho, ...]:
        return GANCHOS

    # ── instalarse ──────────────────────────────────────────────────────────────

    def con_el_mensaje(self) -> bool:
        """Si el gancho de la casilla está puesto en `UserPromptSubmit` (lo pone `telar agente instalar`)."""
        try:
            datos = json.loads(ruta_ajustes().read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return False
        entradas = ((datos.get("hooks") or {}).get("UserPromptSubmit") or []) if isinstance(datos, dict) else []
        return any(isinstance(g, dict) and MARCA_CASILLA in str(g.get("command") or "")
                   for e in entradas if isinstance(e, dict) for g in e.get("hooks") or [])

    def ruta_ajustes(self) -> Path:
        # la función de este módulo, no este método: un método no ve el ámbito de su clase
        return ruta_ajustes()

    def instalar(
        self,
        *,
        ruta: Path | None = None,
        ejecutable: Sequence[str] | None = None,
        seco: bool = False,
    ) -> Instalacion:
        """Escribe los ganchos de telar en el `settings.json` del usuario.

        Respeta lo que ya estaba: se mezcla con los ganchos ajenos y solo se reemplazan
        los de telar, que se reconocen por su comando. Antes de tocar nada deja un
        respaldo al lado —sin pisar el que hubiera de una vez anterior—, y escribe a un
        temporal que después renombra, para que nadie lea el archivo a medio escribir.
        """
        destino = Path(ruta).expanduser() if ruta else self.ruta_ajustes()
        datos = _leer_ajustes(destino)
        palabras = comando_evento(self.nombre, ejecutable=ejecutable)
        nuevos, puestos, reemplazados = _mezclar(datos, self.ganchos(), shlex.join(palabras))
        # la casilla y el contexto no pueden fallar: un gancho que Claude Code mata por pasarse del plazo deja al
        # hilo sin su contexto, o con un mensaje que espera de más. Con la máquina cargada, arrancar Python ya se
        # come segundos: plazo holgado (PLAZO_GANCHO). Los avisos del semáforo siguen cortos: perder uno es menor
        from telar.casilla import PLAZO_GANCHO

        if getattr(getattr(self.config, "agente", None), "contexto", True):
            # un segundo SessionStart: el aviso no puede imprimir nada (su salida le habla al
            # agente), y este existe justamente para eso. También corre tras /clear y al retomar.
            contexto = [*palabras[:-3], "agente", "contexto", self.nombre]
            nuevos["hooks"]["SessionStart"].append(
                {"hooks": [{"type": "command", "command": shlex.join(contexto), "timeout": PLAZO_GANCHO}]})
            puestos.append("SessionStart (contexto)")
        # la casilla: los mensajes de otros hilos entran por aquí, nunca tecleados (telar.casilla).
        # Al terminar un turno (Stop) y al llegar un mensaje (UserPromptSubmit, el «↯»)
        casilla = [*palabras[:-3], "agente", "casilla", self.nombre]
        for nativo in ("Stop", "UserPromptSubmit"):
            nuevos["hooks"].setdefault(nativo, []).append(
                {"hooks": [{"type": "command", "command": shlex.join(casilla), "timeout": PLAZO_GANCHO}]})
            puestos.append(f"{nativo} (casilla)")
        # el mod de telar (telar/mod/): avisa de los mensajes sin teclearlos. Lo carga cada sesión por
        # CLAUDE_CODE_PLUGIN_DIRS; TELAR_EJECUTABLE le dice con qué llamar a telar (una lista JSON)
        sordina = getattr(getattr(self.config, "agente", None), "sordina", True)
        _poner_mod(nuevos, palabras[:-3], sordina=sordina)
        puestos.append("mod de telar (CLAUDE_CODE_PLUGIN_DIRS)" + (" y la sordina" if sordina else ""))
        # hablar con otros hilos y leerlos no pasa por la aprobación de la persona (PERMISOS)
        permisos = nuevos.setdefault("permissions", {})
        if isinstance(permisos, dict):
            permitidos = permisos.setdefault("allow", [])
            if isinstance(permitidos, list):
                faltan = [x for x in PERMISOS if x not in permitidos]
                permitidos.extend(faltan)
                if faltan:
                    puestos.append(f"permisos ({len(faltan)})")
        texto = json.dumps(nuevos, ensure_ascii=False, indent=2) + "\n"
        antes = _texto_actual(destino)
        respaldo = None
        if not seco:
            respaldo = _escribir(destino, texto)
        return Instalacion(
            ruta=destino,
            ganchos=tuple(puestos),
            escrito=not seco,
            respaldo=respaldo,
            texto=texto,
            reemplazados=tuple(reemplazados),
            antes=antes,
            comando=tuple(palabras),
        )

    def desinstalar(self, *, ruta: Path | None = None, seco: bool = False) -> Instalacion:
        """Saca de la configuración los ganchos de telar, y nada más."""
        destino = Path(ruta).expanduser() if ruta else self.ruta_ajustes()
        datos = _leer_ajustes(destino)
        nuevos, sacados = _quitar(datos)
        texto = json.dumps(nuevos, ensure_ascii=False, indent=2) + "\n"
        antes = _texto_actual(destino)
        respaldo = None
        if not seco and sacados:
            respaldo = _escribir(destino, texto)
        return Instalacion(
            ruta=destino,
            ganchos=(),
            escrito=bool(sacados) and not seco,
            respaldo=respaldo,
            texto=texto,
            reemplazados=tuple(sacados),
            antes=antes,
        )


# ── el settings.json, tratado como ajeno ────────────────────────────────────────


def _leer_ajustes(ruta: Path) -> dict:
    """La configuración del agente. Sin archivo, un diccionario vacío.

    Un JSON roto **no** se pisa: es la configuración de otro programa y borrarla por
    no entenderla sería el peor final posible de una orden que se llama «instalar».
    """
    if not ruta.exists():
        return {}
    try:
        crudo = ruta.read_text(encoding="utf-8")
    except OSError as e:
        raise ErrorDeAgente(f"{ruta}: no se pudo leer: {e}") from e
    if not crudo.strip():
        return {}
    try:
        datos = json.loads(crudo)
    except json.JSONDecodeError as e:
        raise ErrorDeAgente(
            f"{ruta}: no es JSON válido ({e}). No lo toco: arréglalo y vuelve a intentar."
        ) from e
    if not isinstance(datos, dict):
        raise ErrorDeAgente(f"{ruta}: se esperaba un objeto JSON, hay {type(datos).__name__}")
    return datos


def _texto_actual(ruta: Path) -> str:
    """El archivo tal como está hoy, para poder mostrar qué cambiaría. Nunca revienta.

    Es para mirar, no para decidir: quien necesite entender el contenido pasa por
    `_leer_ajustes`, que sí se planta ante un JSON que no entiende.
    """
    try:
        return ruta.read_text(encoding="utf-8")
    except OSError:
        return ""


def _respaldar(ruta: Path, modo: int) -> Path:
    """Una copia de `ruta` al lado, que no pisa a ninguna anterior ni afloja sus permisos.

    El primer respaldo se llama `<nombre>.telar.bak`. Si ese nombre ya está ocupado —un
    segundo `instalar`, o el `desinstalar` que viene después—, el nuevo lleva la fecha.
    El retrato del archivo *antes* de telar es justo el que hace falta cuando algo sale
    mal, así que la orden que deshace telar no puede ser la que lo destruye.

    El archivo nace privado y recién después toma los permisos del original: una
    configuración que nadie más podía leer no queda legible ni mientras se copia.
    """
    nombre = ruta.name + SUFIJO_RESPALDO
    marca = datetime.now().strftime("%Y%m%d-%H%M%S")
    for intento in range(TOPE_RESPALDOS + 1):
        destino = ruta.with_name(nombre)
        try:
            fd = os.open(destino, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        except FileExistsError:
            cola = marca if intento == 0 else f"{marca}-{intento + 1}"
            nombre = ruta.name + FORMATO_RESPALDO.format(marca=cola)
            continue
        with os.fdopen(fd, "wb") as fh:
            fh.write(ruta.read_bytes())
        os.chmod(destino, modo)
        return destino
    raise ErrorDeAgente(
        f"{ruta}: ya hay demasiados respaldos al lado; saca los «{SUFIJO_RESPALDO}» viejos"
    )


def _escribir(ruta: Path, texto: str) -> Path | None:
    """Deja el texto en `ruta`, con respaldo al lado y sin estados intermedios."""
    import tempfile

    respaldo: Path | None = None
    try:
        ruta.parent.mkdir(parents=True, exist_ok=True)
        modo = (ruta.stat().st_mode & 0o777) if ruta.exists() else None
        if modo is not None:
            respaldo = _respaldar(ruta, modo)
        fd, tmp = tempfile.mkstemp(dir=str(ruta.parent), prefix=ruta.name, suffix=".tmp")
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(texto)
        if modo is not None:
            # el temporal nace 0600: el archivo del usuario conserva los permisos que tenía
            os.chmod(tmp, modo)
        os.replace(tmp, ruta)
    except OSError as e:
        raise ErrorDeAgente(f"{ruta}: no se pudo escribir: {e}") from e
    return respaldo


def _nuestro(gancho: object) -> bool:
    """¿Este gancho lo puso telar? Se reconoce por el comando, que es nuestro."""
    if not isinstance(gancho, dict):
        return False
    comando = gancho.get("command")
    return isinstance(comando, str) and any(m in comando for m in (MARCA, MARCA_VIEJA, MARCA_CONTEXTO, MARCA_CASILLA))


def _limpiar(entradas: list) -> tuple[list, int]:
    """La lista de un evento sin los ganchos de telar. Devuelve también cuántos salieron."""
    quedan: list = []
    fuera = 0
    for entrada in entradas:
        adentro = entrada.get("hooks") if isinstance(entrada, dict) else None
        if not isinstance(adentro, list) or not adentro:
            quedan.append(entrada)
            continue
        limpios = [g for g in adentro if not _nuestro(g)]
        fuera += len(adentro) - len(limpios)
        if limpios:
            quedan.append({**entrada, "hooks": limpios})
    return quedan, fuera


def _entrada(gancho: Gancho, comando: str) -> dict:
    cuerpo: dict = {"hooks": [{"type": "command", "command": comando, "timeout": gancho.espera}]}
    if gancho.filtro:
        cuerpo = {"matcher": gancho.filtro, **cuerpo}
    return cuerpo


def _mezclar(
    datos: dict, ganchos: Sequence[Gancho], comando: str
) -> tuple[dict, list[str], list[str]]:
    """La configuración con los ganchos de telar puestos. No muta lo que recibe."""
    nuevos = deepcopy(datos)
    hooks = nuevos.setdefault("hooks", {})
    if not isinstance(hooks, dict):
        raise ErrorDeAgente("«hooks» no es un objeto: no voy a reescribir algo que no entiendo")

    puestos: list[str] = []
    reemplazados: list[str] = []
    for gancho in ganchos:
        entradas = hooks.get(gancho.nativo, [])
        if not isinstance(entradas, list):
            raise ErrorDeAgente(
                f"hooks.{gancho.nativo} no es una lista: no voy a reescribir algo que no entiendo"
            )
        limpias, fuera = _limpiar(entradas)
        if fuera:
            reemplazados.append(gancho.nativo)
        hooks[gancho.nativo] = [*limpias, _entrada(gancho, comando)]
        puestos.append(gancho.nativo)
    return nuevos, puestos, reemplazados


def carpeta_mod() -> Path:
    """El mod de telar para Claude Code, que viaja dentro del paquete."""
    return Path(__file__).resolve().parent.parent / "mod"


def carpeta_sordina() -> Path:
    """La sordina (telar/sordina/): baja el volumen de las herramientas en Claude Code."""
    return Path(__file__).resolve().parent.parent / "sordina"


def _es_mod_de_telar(carpeta: str) -> bool:
    """Si es uno de los mods que trae telar (el de telar o la sordina), de esta instalación o de otra."""
    try:
        nombre = json.loads((Path(carpeta) / ".claude-plugin" / "plugin.json").read_text(encoding="utf-8")).get("name")
        return nombre in ("telar", "sordina")
    except (OSError, ValueError, AttributeError):
        return Path(carpeta).parts[-2:] in (("telar", "mod"), ("telar", "sordina"))


def _poner_mod(datos: dict, base: Sequence[str], *, sordina: bool = True) -> None:
    env = datos.setdefault("env", {})
    if not isinstance(env, dict):
        return
    otras = [c for c in str(env.get("CLAUDE_CODE_PLUGIN_DIRS") or "").split(os.pathsep) if c and not _es_mod_de_telar(c)]
    nuestras = [str(carpeta_mod()), *([str(carpeta_sordina())] if sordina else [])]
    env["CLAUDE_CODE_PLUGIN_DIRS"] = os.pathsep.join([*otras, *nuestras])
    env["TELAR_EJECUTABLE"] = json.dumps(list(base))


def _quitar_mod(datos: dict) -> bool:
    env = datos.get("env")
    if not isinstance(env, dict) or ("TELAR_EJECUTABLE" not in env and "CLAUDE_CODE_PLUGIN_DIRS" not in env):
        return False
    antes = dict(env)
    env.pop("TELAR_EJECUTABLE", None)
    otras = [c for c in str(env.get("CLAUDE_CODE_PLUGIN_DIRS") or "").split(os.pathsep) if c and not _es_mod_de_telar(c)]
    if otras:
        env["CLAUDE_CODE_PLUGIN_DIRS"] = os.pathsep.join(otras)
    else:
        env.pop("CLAUDE_CODE_PLUGIN_DIRS", None)
    if not env:
        datos.pop("env")
    return env != antes


def _quitar(datos: dict) -> tuple[dict, list[str]]:
    """La configuración sin los ganchos de telar. Lo que queda vacío se va con ellos."""
    nuevos = deepcopy(datos)
    sacados: list[str] = []
    if _quitar_mod(nuevos):
        sacados.append("mod")
    permisos = nuevos.get("permissions")
    if isinstance(permisos, dict) and isinstance(permisos.get("allow"), list):
        quedan = [x for x in permisos["allow"] if x not in (*PERMISOS, *PERMISOS_DE_ANTES)]
        if len(quedan) != len(permisos["allow"]):
            sacados.append("permisos")
            if quedan:
                permisos["allow"] = quedan
            else:
                permisos.pop("allow")
                if not permisos:
                    nuevos.pop("permissions")
    hooks = nuevos.get("hooks")
    if not isinstance(hooks, dict):
        return nuevos, sacados
    for nativo, entradas in list(hooks.items()):
        if not isinstance(entradas, list):
            continue
        limpias, fuera = _limpiar(entradas)
        if not fuera:
            continue
        sacados.append(nativo)
        if limpias:
            hooks[nativo] = limpias
        else:
            hooks.pop(nativo)
    if not hooks:
        nuevos.pop("hooks", None)
    return nuevos, sacados


def construir(config) -> ClaudeCode:
    """La fábrica que pide el registro de `telar.agente`."""
    return ClaudeCode(config)


registrar(NOMBRE, construir)


def mensajes_del_mod(datos: Mapping) -> list[dict]:
    """La conversación que deja el mod de telar en la casilla del hilo (telar/mod/, `mod/conversacion.json`), en la
    misma forma que `mensajes`: la persona, el agente y una línea por herramienta. El mod no guarda la hora."""
    import re

    salida: list[dict] = []
    for m in datos.get("mensajes") or []:
        if not isinstance(m, dict):
            continue
        texto = str(m.get("text") or "")
        if m.get("role") == "user":
            msj = _de_la_persona(texto)
            if msj:
                salida.append({"quien": "usuario", "hora": "", **msj})
        elif m.get("role") == "assistant":
            if texto.strip():
                salida.append({"quien": "agente", "hora": "", "texto": texto.strip()})
            for u in m.get("tools") or []:
                if isinstance(u, dict):
                    entrada = u.get("input") if isinstance(u.get("input"), Mapping) else {}
                    msj = {"quien": "herramienta", "hora": "", "texto": _herramienta(str(u.get("tool", "")), entrada)}
                    p = u.get("pregunta")
                    if u.get("tool") == "AskUserQuestion" and isinstance(p, Mapping):
                        msj["pregunta"] = _pregunta(str(p.get("id", "")), p.get("questions"), p.get("answers"),
                                                    str(p.get("estado", "")))
                        primera = (msj["pregunta"]["preguntas"] or [{}])[0].get("pregunta", "")
                        if primera:
                            msj["texto"] = _herramienta("AskUserQuestion", {"questions": [{"question": primera}]})
                    salida.append(msj)
    return salida


#: los estados de una pregunta del agente: espera respuesta, se contestó, o se cerró sin respuesta
ESTADOS_PREGUNTA = ("pendiente", "respondida", "cancelada")


def _pregunta(id: str, questions, answers, estado: str, *, preguntas: list[dict] | None = None) -> dict:
    """Una pregunta del agente (AskUserQuestion) como la lee telar: `{id, estado, preguntas: [{pregunta,
    encabezado, varias, opciones: [{etiqueta, descripcion}]}], respuestas: {pregunta: respuesta}}` (docs/contratos.md,
    «telar hilo leer»). Sin las vistas previas, y con topes: lo que se lee no es lo que se ejecuta."""
    if preguntas is None:
        preguntas = []
        for q in (questions if isinstance(questions, list) else [])[:8]:
            if not isinstance(q, Mapping):
                continue
            opciones = [{"etiqueta": str(o.get("label", ""))[:200], "descripcion": str(o.get("description") or "")[:500]}
                        for o in (q.get("options") if isinstance(q.get("options"), list) else [])[:8] if isinstance(o, Mapping)]
            preguntas.append({"pregunta": str(q.get("question", ""))[:1000], "encabezado": str(q.get("header") or "")[:60],
                              "varias": bool(q.get("multiSelect")), "opciones": opciones})
    salida = {"id": id, "estado": estado if estado in ESTADOS_PREGUNTA else "pendiente", "preguntas": preguntas}
    if isinstance(answers, Mapping):
        salida["respuestas"] = {str(k)[:1000]: str(v)[:2000] for k, v in answers.items()}
    return salida


#: los avisos del arnés que Claude Code guarda como si fueran un mensaje de la persona (el fin de una tarea de fondo, sus
#: recordatorios, la salida de una orden local): no los escribió ella
AVISOS = ("task-notification", "system-reminder", "local-command-caveat", "local-command-stdout", "local-command-stderr")
_AVISO = re.compile(r"<(%s)>(.*?)</\1>" % "|".join(AVISOS), re.S)


def _de_la_persona(texto: str) -> dict | None:
    """Un mensaje de la persona como se lee: `{"texto"}` con lo que ella escribió, sin los avisos del arnés de adentro
    (los recordatorios que Claude Code agrega a su mensaje); o, si el mensaje es solo un aviso que trae algo (el fin de
    una tarea de fondo), `{"texto", "arnes": True}` con lo que dice, en una línea: abre su turno (el agente le contesta)
    pero no es de ella, y la lectura no lo muestra como lo que preguntó. None si no queda nada (un recordatorio solo, la
    advertencia de una orden local)."""
    avisos = [(m.group(1), m.group(2)) for m in _AVISO.finditer(texto)]
    limpio = _sin_marcas(_AVISO.sub("", texto))
    if limpio:
        return {"texto": limpio}
    for nombre, dentro in avisos:
        if nombre != "task-notification":
            continue
        resumen = re.search(r"<summary>(.*?)</summary>", dentro, re.S)
        plano = " ".join(re.sub(r"<[^>]+>", " ", resumen.group(1) if resumen else dentro).split())
        return {"texto": f"[aviso: {plano[:300]}]" if plano else "[aviso]", "arnes": True}
    return None


def _sin_marcas(texto: str) -> str:
    """Lo que la persona escribió, sin el envoltorio con que Claude Code guarda una skill."""
    import re

    texto = re.sub(r"<command-message>.*?</command-message>\s*", "", texto, flags=re.S)
    texto = re.sub(r"<command-name>(.*?)</command-name>", r"\1", texto)
    texto = re.sub(r"</?command-args>", "", texto)
    if texto.lstrip().startswith(("<local-command", "<system-reminder", "Caveat:")):
        return ""
    return texto.strip()


def _herramienta(nombre: str, entrada: Mapping[str, object]) -> str:
    """Una herramienta en una línea: cuál, y lo que la distingue de otra llamada igual (de una pregunta, la primera)."""
    preguntas = entrada.get("questions") if isinstance(entrada, Mapping) else None
    if isinstance(preguntas, list) and preguntas and isinstance(preguntas[0], Mapping):
        entrada = {"description": str(preguntas[0].get("question", ""))}
    for clave in ("description", "command", "file_path", "pattern", "url", "query", "prompt"):
        valor = entrada.get(clave) if isinstance(entrada, Mapping) else None
        if isinstance(valor, str) and valor.strip():
            detalle = " ".join(valor.split())
            return f"{nombre} · {detalle[:160]}{'…' if len(detalle) > 160 else ''}"
    return nombre


def _frontmatter_skill(ruta: Path) -> tuple[str, str]:
    """(nombre, descripción) de la cabecera de un SKILL.md. Una descripción puede venir en
    una línea, entre comillas, o en bloque (`>` o `|`) con las líneas siguientes sangradas."""
    try:
        texto = ruta.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return "", ""
    if not texto.startswith("---"):
        return "", ""
    cabeza = texto[3:].split("\n---", 1)[0].splitlines()
    campos: dict[str, str] = {}
    i = 0
    while i < len(cabeza):
        m = re.match(r"^([A-Za-z_-]+):\s*(.*)$", cabeza[i])
        i += 1
        if not m:
            continue
        clave, valor = m.group(1), m.group(2).strip()
        if valor in (">", "|", ">-", "|-"):
            partes = []
            while i < len(cabeza) and (cabeza[i].startswith((" ", "\t")) or not cabeza[i].strip()):
                partes.append(cabeza[i].strip())
                i += 1
            valor = " ".join(p for p in partes if p)
        campos[clave] = valor.strip().strip('"').strip("'")
    return campos.get("name", ""), campos.get("description", "")

