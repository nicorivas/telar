"""Las decisiones: una elección que solo la persona puede hacer, para que un trabajo siga (docs/principios.md, «Quién
decide»). La plantea el agente que trabaja, cuelga siempre de una tarea y trae el contexto entero; la persona la contesta
con `telar contestar`. Un archivo por decisión, en el repositorio: el mismo formato, las mismas carpetas
(`.telar/preguntas.yaml`) y las mismas direcciones (`pregunta:<repo>/<id>`) del módulo de preguntas, que esto absorbió.
Las ya tomadas, si se llevan en un registro, son «decisiones del registro» (`decision:<repo>/D-001`, de un módulo).

- `archivo`: leer y escribir una sin tocar el resto;
- `repos`: qué repositorios hay y dónde tiene cada uno las suyas;
- `vista`: como las ve telar (un objeto, la lista, las que esperan);
- `contexto`: lo que una decisión tiene que traer para plantearse, y el error que dice qué falta;
- `acciones`: plantearla, contestarla, retirarla, replantearla, que venza;
- `criterios`: el documento donde queda lo que la persona dice de cómo le preguntan, que cada agente lee al empezar.
"""

#: el módulo que esto absorbió: el suyo se ignora, y `telar doctor` dice que se puede quitar
MODULO_DE_ANTES = "preguntas"


def es_el_de_antes(modulo) -> bool:
    """Si un módulo instalado es el de preguntas, que telar absorbió: su contexto y su periódico no cuentan (los de telar
    hacen lo mismo), y sus órdenes las contesta `telar preguntas`, un alias de `telar decisiones`."""
    return getattr(modulo, "nombre", "") == MODULO_DE_ANTES and "pregunta" in (getattr(modulo, "objetos", None) or {})
