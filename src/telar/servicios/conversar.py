"""Conversar sobre lo que se mira en la página: una lectura, una tarea, un proyecto (docs/contratos.md, «POST /conversar»).

La barra de mensaje del pie de lo elegido tiene un destino «conversar»: preguntar, comentar o pensar con un agente sobre lo
que se está leyendo, y ver lo que contesta ahí mismo, en un panel sobre la barra (pagina/src/web/conversar.ts).

- **La primera vez** se abre un hilo nuevo, propio de esa conversación, con el agente de siempre (`[agente]`), en la
  carpeta donde vive la cosa: la de su proyecto (lo que diría `actuar.adonde`: una tarea, un proyecto) o la raíz (una
  lectura, lo que no tiene carpeta). Arranca con lo escrito, un encuadre (`ENCUADRE`: conversas sobre esto; no cambies
  nada salvo que te lo pidan) y el contexto de la cosa: el de su entidad (`actuar.contexto_de`) y el libre que mande la
  página (el de una lectura: el título, el original, de dónde viene, el resumen, los vínculos y los comentarios). Se
  llama «❝ <título>» (`PREFIJO`), sin foco: la persona sigue en la página.
- **Ese hilo queda ligado a la cosa**, en el estado de telar (`conversaciones.json`, `Estado.conversaciones`), por la
  llave con que la página nombra la barra de la cosa (`leer:<proveedor>:<id>`, `tarea:T84`, `proyecto:<ruta>`). No
  toca la ficha ni la tarea: es un dato derivado de esta máquina, como los vínculos de los hilos. Renombrar el hilo lo
  sigue; si el hilo ya no existe, la próxima vez se abre otro y se liga ese.
- **Las siguientes veces**, lo escrito va a ese mismo hilo, sin repetir el contexto, por el camino de la instrucción
  (`actuar.actuar` con `a`): vivo, se le escribe; cerrado o archivado, se retoma con su conversación; en otra máquina,
  por el bus.

No es «su hilo»: conversar no le escribe al hilo donde se trabaja la cosa ni lo despierta, ni ensucia su conversación
con preguntas de lectura; y tampoco se vincula a la carpeta del proyecto, para no pasar a ser su hilo.

    conversar(ctx, "leer:lecturas:abc", "¿qué dice de X?", contexto={…}, nombre="El título", sobre="esta lectura")
    conversar(ctx, "tarea:T84", "¿por qué está trabada?", direccion="tarea:T84", sobre="T84")
    ligadas(ctx)                         → {llave: {hilo, desde, sobre}}
    soltar(ctx, "leer:lecturas:abc")     → la próxima abre otra

Lo usan `GET`, `POST` y `DELETE /conversar` (la página).
"""

from __future__ import annotations

from pathlib import Path

from pydantic import BaseModel, Field

from telar.servicios import ErrorDeServicio
from telar.servicios import actuar as mod_actuar

#: cómo empieza el nombre de un hilo de conversación: se distingue en la barra de hilos de los de trabajo
PREFIJO = "❝ "
#: lo más largo que va el nombre (el título, cortado)
LARGO_NOMBRE = 48

#: lo que va en el primer mensaje después de lo escrito: qué es este hilo y qué se espera de él, entre corchetes como el
#: contexto (la conversación de la página lo pliega, web/conversacion.ts). `{sobre}`: de qué se habla («esta lectura»,
#: «T84»). Lo escrito va primero: es lo que la persona ve como su mensaje
ENCUADRE = ("[conversación: conversas con la persona sobre {sobre}, que tiene abierto en la página de telar; lo de arriba "
            "es lo primero que te dice. Lo que pregunte, comente o quiera pensar de lo que está mirando: contesta "
            "conversando, al grano. Su contexto va abajo; ábrelo cuando haga falta (el original, sus enlaces, `telar "
            "objeto` de su dirección). No cambies nada (archivos, la ficha, el grafo, tareas) salvo que te lo pida. Lo que "
            "te escriba después en este hilo sigue esta conversación.]")


def primer_mensaje(nota: str, sobre: str, objeto: dict | None, libre: mod_actuar.ContextoLibre | None,
                   cuando=None) -> str:
    """Lo escrito, tal cual y con sus líneas; debajo, el encuadre, el contexto de la entidad (una línea) y el libre (con
    sus líneas, entre sus marcas)."""
    partes = [nota.strip(), "", ENCUADRE.format(sobre=sobre)]
    if objeto is not None and (c := mod_actuar.contexto_de(objeto)):
        partes.append(c)
    if libre is not None:
        partes.append(mod_actuar.bloque_libre(libre, cuando))
    return "\n".join(partes)


class Conversado(BaseModel):
    llave: str
    #: el hilo de la conversación (el nombre con que se abre en la página)
    hilo: str
    #: dónde vive, si es de otra máquina (le llegó por el bus)
    maquina: str = ""
    #: «abierto» (un hilo nuevo que arrancó con lo escrito), o lo que dice la instrucción: «enviado», «retomado» (estaba
    #: cerrado o archivado), «por el bus»
    como: str
    #: se abrió una conversación nueva (la primera vez, o su hilo ya no estaba)
    nueva: bool = False
    prompt: str = ""
    #: desde cuándo está ligada (ISO, hora local)
    desde: str = ""
    #: lo que no salió del todo aunque se mandó
    aviso: str = ""


class Ligadas(BaseModel):
    """`{conversaciones: {llave: {hilo, desde, sobre}}}`: las cosas que tienen una conversación, y en qué hilo."""

    conversaciones: dict[str, dict] = Field(default_factory=dict)


class Soltada(BaseModel):
    llave: str
    #: si tenía una (la próxima abre otra)
    soltada: bool


def ligadas(ctx) -> Ligadas:
    from telar import estado as mod_estado

    return Ligadas(conversaciones=mod_estado.abrir(ctx.config).conversaciones())


def soltar(ctx, llave: str) -> Soltada:
    from telar import estado as mod_estado

    llave = llave.strip()
    if not llave:
        raise ErrorDeServicio("¿de qué cosa? la llave de su barra (leer:…, tarea:T84)", 422)
    return Soltada(llave=llave, soltada=mod_estado.abrir(ctx.config).soltar_conversacion(llave))


def conversar(ctx, llave: str, nota: str, *, direccion: str = "", fila: dict | None = None,
              contexto: mod_actuar.ContextoLibre | dict | None = None, nombre: str = "", sobre: str = "") -> Conversado:
    """Lo escrito, a la conversación de la cosa `llave`: a su hilo si ya tiene uno, o a uno nuevo que queda ligado a ella
    (ver arriba). `direccion`, `fila` y `contexto`: la cosa, como en la instrucción (solo van la primera vez). `nombre`:
    cómo se llama la cosa (el título del hilo nuevo). `sobre`: cómo se la nombra en el encuadre («esta lectura»)."""
    from telar import estado as mod_estado

    llave = llave.strip()
    if not llave:
        raise ErrorDeServicio("¿sobre qué? la llave de su barra (leer:…, tarea:T84)", 422)
    if not nota.strip():
        raise ErrorDeServicio("¿qué le dices? (nota)", 422)
    est = mod_estado.abrir(ctx.config)
    ligada = est.conversaciones().get(llave)
    if ligada:
        try:
            hecho = mod_actuar.actuar(ctx, "", a=ligada["hilo"], nota=nota)
        except ErrorDeServicio as e:
            if e.codigo != 404:
                raise
            # su hilo ya no está en ninguna parte (se olvidó): se abre otro, abajo
        else:
            return Conversado(llave=llave, hilo=hecho.destino or ligada["hilo"], maquina=hecho.maquina, como=hecho.como,
                              prompt=hecho.prompt, desde=ligada.get("desde", ""), aviso=hecho.aviso)
    libre = mod_actuar.libre_de(contexto)
    objeto = mod_actuar._objeto(ctx, direccion, fila) if direccion or fila else None
    if objeto is None and libre is None:
        raise ErrorDeServicio("¿sobre qué? la dirección de la cosa (direccion, fila) o su contexto", 422)
    titulo = " ".join((nombre or (objeto or {}).get("titulo") or (libre.titulo if libre else "") or llave).split())
    sobre = " ".join(sobre.split()) or (f"«{titulo}»" if titulo else "esto")
    texto = primer_mensaje(nota, sobre, objeto, libre)
    carpeta = _carpeta(ctx, direccion, fila) if objeto is not None else ""
    hilo = _abrir(ctx, titulo, texto, carpeta)
    valor = est.ligar_conversacion(llave, hilo, sobre=sobre)
    return Conversado(llave=llave, hilo=hilo, como="abierto", nueva=True, prompt=texto, desde=valor["desde"])


def _carpeta(ctx, direccion: str, fila: dict | None) -> str:
    """Dónde vive la cosa (relativa a la raíz): la carpeta donde trabajaría su hilo (`actuar.adonde`); "" si no tiene
    (la raíz)."""
    try:
        return mod_actuar.adonde(ctx, direccion, fila=fila).carpeta.strip("/")
    except ErrorDeServicio:
        return ""


def _libre(tel, base: str) -> str:
    """Un nombre que no usa ningún hilo (ni vivo, ni cerrado, ni archivado): `base`, o numerado."""
    nombre, n = base, 1
    while tel.por_nombre(nombre) is not None:
        n += 1
        nombre = f"{base} {n}"
    return nombre


def _abrir(ctx, titulo: str, texto: str, carpeta: str) -> str:
    """Un hilo nuevo «❝ <título>» con el agente en `carpeta` (relativa a la raíz; "" la raíz) y `texto` como primer
    mensaje, sin quitarle el foco a nadie. Devuelve su nombre."""
    from telar.agente import ErrorDeAgente, lanzar
    from telar.mux import ErrorDeMux
    from telar.ordenes import _comun

    if not ctx.config.agente.nombre:
        raise ErrorDeServicio("conversar pide un agente que abrir: [agente] nombre = \"claude-code\"", 409)
    tel = _comun.tejer(ctx, con_ficha=False)
    if tel.mux is None or not tel.viva:
        raise ErrorDeServicio(tel.aviso or "la sesión no está viva: primero telar tejer", 409)
    corto = titulo[: LARGO_NOMBRE - len(PREFIJO)].rstrip()
    nombre = _libre(tel, f"{PREFIJO}{corto or 'conversación'}")
    raiz = Path(ctx.config.raiz)
    donde = raiz / carpeta if carpeta and ".." not in carpeta.split("/") else None
    try:
        from telar import agente as mod_agente

        palabras, sid = mod_agente.obtener(ctx.config.agente.nombre, ctx.config).nuevo_con_id(texto)
        lanz = lanzar.Lanzamiento(comando=lanzar.envolver(palabras, nombre),
                                  carpeta=lanzar.carpeta(ctx.config, donde if donde is not None and donde.is_dir() else None),
                                  nueva=sid)
        tel.mux.crear_tab(nombre, ruta=lanz.carpeta, comando=lanz.comando, foco=False)
        lanzar.anotar(ctx.config, nombre, lanz, tel.mux)
    except (ErrorDeMux, ErrorDeAgente) as e:
        raise ErrorDeServicio(f"no pude abrir «{nombre}»: {e}", 502) from e
    return nombre
