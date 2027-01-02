---
title: 'El protocolo MCP: cómo los fallos de autenticación rompen la seguridad de los agentes de IA'
description: La seguridad opcional equivale a no tener seguridad
date: 2026-05-06
lang: es
translationKey: the-mcp-protocol
tags:
  - sistemas
  - ingeniería
  - ciberseguridad
  - ia
  - mcp
sources:
  - title: Introducing the Model Context Protocol
    url: https://www.anthropic.com/news/model-context-protocol
    publisher: Anthropic
  - title: Anthropic Releases Model Context Protocol for Connecting AI Systems to Data
    url: https://www.infoq.com/news/2024/12/anthropic-model-context-protocol/
    publisher: InfoQ
  - title: A Practical Guide for Secure MCP Server Development
    url: https://genai.owasp.org/resource/a-practical-guide-for-secure-mcp-server-development/
    publisher: OWASP GenAI Security Project
  - title: MCP Security Cheat Sheet
    url: https://cheatsheetseries.owasp.org/cheatsheets/MCP_Security_Cheat_Sheet.html
    publisher: OWASP Cheat Sheet Series
  - title: MCP Security Risks and Mitigations
    url: https://socprime.com/blog/mcp-security-risks-and-mitigations/
    publisher: SOC Prime
is-preview: false
---
![Ilustración oficial del anuncio del Model Context Protocol por Anthropic](/uploads/the-mcp-protocol/hero.png)

*Ilustración del [anuncio del Model Context Protocol de Anthropic](https://www.anthropic.com/news/model-context-protocol)*

El **Model Context Protocol**, o **MCP**, se popularizó por una razón muy sencilla: ofrece una forma estándar de conectar sistemas de IA con herramientas externas, almacenes de datos y entornos de desarrollo en lugar de obligar a cada equipo a construir integraciones a medida desde cero. **Anthropic** presentó MCP como un estándar abierto pensado para sustituir las integraciones punto a punto fragmentadas por un único protocolo, justo el tipo de idea que el ecosistema de agentes necesitaba [1](#source-1).

Esa visión es real. MCP facilita exponer capacidades a través de servidores, conectarlas mediante clientes y mover contexto útil entre sistemas de forma mucho más uniforme que los patrones improvisados que muchos equipos venían usando. Para los desarrolladores, esto puede traducirse en integraciones más rápidas, menos código pegamento duplicado y un camino más limpio para construir flujos con múltiples herramientas o múltiples agentes.

Pero la historia de su seguridad es más compleja de lo que sugería el entusiasmo inicial. MCP no carece «por completo de autenticación» en su forma actual, ya que la especificación vigente de autorización para transportes HTTP exige soporte de OAuth 2.1, PKCE para todos los clientes, HTTPS en los endpoints de autorización y validación de tokens en el servidor. El problema real es que esas protecciones no hacen seguro un despliegue MCP automáticamente, y la especificación sigue dejando demasiado margen para implementaciones inseguras.

## Por qué es fácil subestimar el riesgo

El primer problema es estructural: **la autorización es opcional a nivel de protocolo**. La especificación establece que la autorización es opcional para las implementaciones MCP, y también indica que las implementaciones basadas en *STDIO* no deben usar el flujo de autorización HTTP en absoluto, sino obtener las credenciales directamente del entorno.

![Diagrama de un modelo invocando herramientas en un servidor MCP a través de la ventana de contexto de un cliente MCP](/uploads/the-mcp-protocol/code-execution-with-mcp.png)

*Cómo un modelo, un cliente MCP y un servidor MCP intercambian definiciones y llamadas a herramientas (vía Anthropic)*

Esa flexibilidad resulta práctica, pero también implica que dos despliegues pueden afirmar que «soportan MCP» mientras operan con garantías de seguridad completamente distintas. Dicho de otro modo, la interoperabilidad llega antes que una línea base de seguridad consistente, lo cual supone un compromiso peligroso cuando los equipos empiezan a llevar MCP a entornos empresariales o de alta confianza [2](#source-2).

El segundo problema es el alcance. El documento de autorización se centra en la autorización a nivel de transporte entre clientes y servidores, incluyendo el manejo de tokens, el descubrimiento y los flujos OAuth. Lo que no define como requisito obligatorio es una procedencia criptográfica de extremo a extremo para cada objeto de contexto, cada resultado de herramienta y cada salto de delegación dentro de un flujo encadenado.

Esa distinción importa. En un sistema moderno de agentes, la pregunta difícil no es solo «¿se autenticó este cliente contra este servidor?», sino también «¿quién originó esta instrucción, qué permisos tenía realmente y se alteró algo a lo largo de la cadena antes de ejecutar la acción?». Esa es exactamente la ambigüedad que explotan los atacantes conforme los sistemas se vuelven más autónomos.

## Dónde suelen fallar las implementaciones

Los tokens bearer son un punto débil evidente cuando los equipos bajan la guardia. La especificación de MCP exige cabeceras de autorización en cada petición HTTP y obliga a los servidores a rechazar tokens inválidos o caducados, pero solo indica que los servidores ***deberían*** aplicar caducidad y rotación de tokens, en lugar de convertir esos controles en requisitos universales. En la práctica, esto significa que una mala higiene de tokens, permisos demasiado amplios o decisiones pobres de almacenamiento pueden convertir una implementación válida en una insegura.

El descubrimiento y el registro de clientes añaden otra capa de riesgo operativo. MCP recomienda encarecidamente el descubrimiento de metadatos del servidor de autorización y el registro dinámico de clientes, pero ambos dependen de lo que implemente el servidor; cuando el registro no está soportado, el cliente puede acabar necesitando un ID de cliente fijo en código o una configuración manual por parte del usuario. Cada paso manual en un sistema de autenticación aumenta la probabilidad de errores de configuración, valores por defecto inseguros o credenciales que viven mucho más de lo debido.

Esta es una de las razones por las que **[OWASP](https://genai.owasp.org/resource/a-practical-guide-for-secure-mcp-server-development/)** [3](#source-3) y otros especialistas en seguridad tratan hoy los servidores MCP como una frontera de seguridad seria y no como una simple capa de conveniencia. La guía de OWASP para el desarrollo seguro de servidores MCP pone el foco en autenticación y autorización robustas, validación estricta, aislamiento de sesiones y despliegues endurecidos, una señal clara de que el uso seguro de MCP depende tanto de los controles circundantes como del propio protocolo [4](#source-4).

Las guías recientes de seguridad orientadas a despliegues MCP refuerzan el mismo punto desde otro ángulo. Las medidas prácticas de mitigación giran en torno al principio de mínimo privilegio, manejo seguro de tokens, protección frente al secuestro de sesiones y el reenvío indebido de tokens (*token passthrough*), listas blancas de herramientas, validación de entradas y salidas, aislamiento para servidores locales y registro centralizado que conecte los prompts con las acciones posteriores [5](#source-5). Si el protocolo fuera fácil de desplegar de forma segura por defecto, esa lista sería mucho más corta.

## Una crítica más precisa a MCP

La crítica más defendible hacia MCP no es que sea inútil o intrínsecamente irreparable: ha demostrado repetidamente lo contrario con una adopción masiva. La crítica es que MCP sigue siendo demasiado fácil de desplegar de formas que parecen estandarizadas pero fallan bajo presión real de seguridad. El protocolo da a los equipos una superficie común de integración, pero todavía no garantiza un modelo común de confianza.

Esa brecha cobra mucha más importancia cuando las organizaciones pasan de demos de juguete a sistemas en producción. En cuanto un servidor MCP puede alcanzar archivos internos, sistemas de tickets, código fuente, consolas cloud o aplicaciones de negocio, la capa MCP deja de ser «simple fontanería de integración» y pasa a comportarse como una superficie de identidad, autorización y aplicación de políticas. Llegados a ese punto, los controles de seguridad opcionales dejan de ser una decisión menor de diseño: se convierten en un pasivo [1](#source-1).

Por eso también la expresión «conexión segura» puede llevar a engaño si se toma demasiado al pie de la letra. Anthropic describe MCP como una manera de construir conexiones bidireccionales seguras entre fuentes de datos y herramientas con IA [1](#source-1), pero la propia especificación muestra que la seguridad real sigue dependiendo del transporte elegido, la disciplina en el ciclo de vida de los tokens, el diseño del registro y el endurecimiento del despliegue. Un protocolo seguro sobre el papel no equivale a un sistema de agentes operado de forma segura.

## Cómo sería un camino más seguro

Un despliegue MCP más sólido empieza por hacer que el camino seguro sea el camino por defecto. Para transportes HTTP, eso significa aplicar OAuth 2.1 correctamente, exigir PKCE, usar HTTPS en todas partes, validar tokens de forma rigurosa, limitar su tiempo de vida y rotar credenciales con agresividad. **También significa tratar cada servidor MCP como una pasarela privilegiada y no como un fino envoltorio alrededor de unas herramientas.**

En usos locales y de escritorio, el listón debería estar todavía más alto. Si las credenciales llegan desde el entorno en servidores basados en STDIO, entonces el aislamiento, el sandboxing, el acotamiento de permisos y la auditabilidad se vuelven esenciales, porque el entorno de ejecución anfitrión pasa a formar parte de la frontera de confianza.
