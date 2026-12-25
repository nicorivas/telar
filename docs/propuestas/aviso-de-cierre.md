# El aviso de cierre de un encargo

Estado: **propuesta, nada decidido** (2-dic-2026). Nace de una observación sobre la decisión 6 de
[mensajes-con-modos.md](mensajes-con-modos.md) («el resultado vuelve como pedido»).

## Lo que se vio

Un agente le hizo cuatro encargos a otro, en otra máquina (`telar encargar <agente> …`) y en cada uno le llegaron **dos
mensajes casi a la vez, con el mismo texto**:

1. El que el agente encargado mandó con `telar mensaje`, porque el encargo terminaba con «responde con `telar mensaje`
   al hilo que encargó».
2. El aviso automático «`<agente>` terminó `encargo:e-…` (hecho)», que trae el resultado entero.

Los dos entran como `pedido`: el primero por el «↯ mensaje nuevo» y el segundo por el gancho `Stop`, que lo
presenta como «el pedido de un colega» y como *blocking error*. Ninguno pide nada, pero cada uno abre un
turno en el hilo que encargó, que se gasta en decir que no hay nada que hacer. Además, la línea del «↯» llega
cortada a unos cien caracteres, justo antes de lo útil, y obliga a esperar el segundo mensaje para leerlo.

Una parte es de quien encarga: pedir la respuesta por mensaje duplica lo que `telar encargar` ya entrega. Esa
parte se corrige escribiendo mejor el encargo. El resto es del diseño.

## Lo que se propone

1. **Distinguir el cierre de un pedido.** Un encargo cerrado dice qué pasó, no pide nada. Hoy se presenta con
   el mismo marco que un pedido de otro hilo («trátalo como el pedido de un colega»). Debería tener su propio
   texto: un resultado, con su dirección `encargo:e-…`, que no se pide contestar.
2. **No bloquear el cierre del turno por un resultado.** El gancho `Stop` ya deja terminar el turno cuando solo
   hay un aviso (decisión 2 de mensajes-con-modos). Un cierre de encargo informativo podría seguir esa regla
   cuando el hilo no esperaba nada concreto, y bloquear solo si el encargo traía una pregunta o un fallo.
3. **Una sola entrega por encargo.** Si llega un mensaje del mismo agente que nombra un encargo ya cerrado, o
   repite su resultado, se reconoce por la dirección del encargo y se entrega una vez.
4. **Un resumen útil en la línea del «↯».** La primera línea del mensaje debería poder leerse sola: el estado
   y la primera frase del resultado, no los primeros cien caracteres de lo que haya.

## Lo que hay que decidir

- **El cierre, ¿despierta o espera?** La decisión 6 eligió despertar: quien delegó probablemente espera. La
  alternativa, un aviso, no despierta y entra en el próximo turno, lo que deja a un hilo ocioso sin enterarse
  del resultado mientras nadie le escriba. Esta propuesta mantiene el despertar y cambia cómo se presenta y
  si bloquea.
- **¿Qué cuenta como «esperaba algo concreto»?** Un hilo que acaba de encargar y no tiene más trabajo espera;
  uno que sigue trabajando no. Telar sabe cuándo un hilo tiene un Encargo `corriendo` pedido por él.
- **¿Cuánto resultado cabe en la línea?** El resultado entero va en el cuerpo; falta decidir qué extracto
  sirve de resumen y quién lo escribe (quien cierra, con un campo `resumen`, o el sistema, con la primera frase).
