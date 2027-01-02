---
title: El equipo de Deno se marcha a Cloudflare
description: >-
  El equipo de desarrollo de Deno abandona el proyecto para trabajar en
  Cloudflare, por qué me parece preocupante y la tendencia general en el
  software libre moderno
date: 2026-10-19
lang: es
translationKey: deno-team-leaving-for-cloudflare
tags:
  - deno
  - javascript
  - typescript
  - cloudflare
  - web
  - código-abierto
sources:
  - title: Deno is joining Cloudflare
    url: https://deno.com/blog/cloudflare
    publisher: Deno Blog
  - title: Deno joins Cloudflare
    url: https://blog.cloudflare.com/deno-joins-cloudflare/
    publisher: Cloudflare Blog
  - title: Publicación de Deno en X (@deno_land)
    url: https://x.com/deno_land/status/2108543358197207048
    publisher: X
  - title: Publicación de Ryan Dahl (@rough__sea) en X
    url: https://x.com/rough__sea/status/2108556208340898246
    publisher: X
  - title: Deno is joining Cloudflare
    url: https://simonwillison.net/2026/Oct/9/deno-is-joining-cloudflare/
    publisher: Simon Willison
  - title: Deno Joins Cloudflare (vídeo sobre celld y Workers)
    url: https://youtu.be/5WyoCv68Sok
    publisher: ThePrimeagen
is-preview: false
---
![Ilustración oficial de Cloudflare para el anuncio de la llegada de Deno a Cloudflare](/uploads/deno-team-leaving-for-cloudflare/_image.webp)

*Ilustración del [anuncio de Cloudflare](https://blog.cloudflare.com/deno-joins-cloudflare/) sobre la incorporación de Deno*

El 9 de octubre de 2026 nos cayó encima el siguiente anuncio:

- En el blog de Deno: [https://deno.com/blog/cloudflare](https://deno.com/blog/cloudflare) [1](#source-1)
- En el blog de Cloudflare: [https://blog.cloudflare.com/deno-joins-cloudflare/](https://blog.cloudflare.com/deno-joins-cloudflare/) [2](#source-2)

Lo primero que me gustaría dejar claro es que soy perfectamente consciente de que poca gente estaba tan implicada emocionalmente con Deno como proyecto como yo, principalmente porque **Deno 1** nunca llegó a despegar de verdad y eso redujo la exposición del público general a lo bueno que era **Deno 2** (nótese el tiempo pasado). Vale, no importa que no alcanzara una adopción masiva: mucha gente coincide en que era software de gran calidad y una buena dirección para el ecosistema de JS/TS.

## El anuncio

En la propia entrada del blog de Deno [1](#source-1), un comunicado bastante escueto de apenas 2 minutos de lectura, encontramos la siguiente cita:

> Unirnos también implica elegir dónde centrar nuestro esfuerzo. Hemos decidido volcar nuestro desarrollo futuro en esta plataforma compartida en lugar de seguir desarrollando un runtime y un servicio de alojamiento separados. Sabemos que es un cambio importante para quienes han construido sobre Deno.

Todo el mundo tiene derecho a su propia opinión sobre los ecosistemas de software y la pluralidad —toda esta entrada es completamente subjetiva por mi parte—, pero esa cita en concreto es la que me resulta más preocupante por varios motivos.

> ¡Nos emociona anunciar que Deno se une a Cloudflare!
>
> — [Deno (@deno_land), 9 de octubre de 2026](https://x.com/deno_land/status/2108543358197207048) [3](#source-3)

## El patrón

Aléjate un poco y esto deja de ir solo sobre Deno. En diciembre de 2025 Bun se fue a Anthropic y, pienses lo que pienses de cualquiera de los dos (de hecho, he sido bastante crítico con la mayoría de las decisiones de ambos), al menos se comprometieron públicamente a continuar el desarrollo de Bun como runtime open source. En enero de 2026 el equipo de Astro se unió a Cloudflare. En junio de 2026 fue VoidZero (Vite, Vitest, Rolldown, Oxc) quien también se unió a Cloudflare. Y ahora Deno. El número de piezas del stack principal de JavaScript gestionadas y gobernadas de forma independiente está menguando en tiempo real, y cada una de esas piezas está ahora a una entrada de blog de un cambio de hoja de ruta que nadie votó.

Deno era el único runtime que existía precisamente porque su autor tenía una lista de arrepentimientos sobre el dominante y decidió hacer algo al respecto (aunque se podría discutir si la fiebre por la compatibilidad con Node en los últimos tiempos de Deno desvirtuó su propósito original, pero ese es otro debate distinto). El creador de Node miró su propia creación, dijo «me arrepiento de unas cuantas cosas» y construyó la corrección. Y ahora la corrección ha desaparecido, absorbida por la plataforma cuyo modelo de programación su propio equipo había clonado con mimo dos meses antes. [Simon Willison](https://simonwillison.net/2026/Oct/9/deno-is-joining-cloudflare/) [5](#source-5) resumió la conclusión práctica mejor de lo que yo podría hacerlo:

> Esto reduce en uno el número de grandes runtimes de JS operados de forma independiente.

## La ironía

Aquí viene la parte que de verdad escuece. Deno ganó el debate y perdió la empresa. Node se ha pasado los últimos años convirtiéndose poco a poco en Deno: eliminación de tipos para TypeScript, SQLite integrado, un modelo de permisos, baterías incluidas. Las ideas eran tan evidentemente acertadas que el ecosistema las absorbió encogiéndose de hombros. La disculpa funcionó tan bien que Node se la comió entera.

Y las ideas *sobrevivirán*. El sistema de permisos —que resulta ser también [la función favorita de Willison](https://simonwillison.net/2026/Oct/9/deno-is-joining-cloudflare/) [5](#source-5), y la mía, fácilmente la idea de seguridad más infravalorada que haya dado nunca el JavaScript del lado del servidor— seguirá viviendo en alguna parte, probablemente en aquello en lo que se fusionen `celld` y `workerd`. El desarrollo pensado para TypeScript sin configuración ya es el mínimo exigible. Nadie pierde esas cosas.

Pero «las ideas sobreviven» es un consuelo pobre para quienes apreciábamos *la herramienta*. No desplegamos ideas en producción. No actualizamos ideas cada seis semanas ni leemos changelogs de ideas con el café de la mañana. **Me gustaba Deno como te gusta un coche, no como te gusta una ecuación de física sobre coches.**

## Esa única frase

> Sabemos que es un cambio importante para quienes han construido sobre Deno.

Les creo. De verdad. Lo que construyan a continuación puede que sea excelente, y la propia existencia de `celld` sugiere que entienden la portabilidad de una manera que la mayoría de las plataformas no entienden.

Pero.

Nada de eso cambia lo que les ha ocurrido a quienes apostaron por él. Deno levantó **26 millones de dólares**, tenía a Sequoia detrás, tenía a Ryan Dahl detrás [4](#source-4) y aun así no logró sostenerse como proyecto independiente. Esa es la lección real escondida bajo los eufemismos, y es la que subrayaría para cualquiera que construya sobre software libre financiado por capital riesgo: la hoja de ruta por la que apuestas es una pista de despegue con fecha de caducidad, no una promesa. Cuando se acaba la pista, tu «cambio importante» se reduce a una frase entre una cita sobre priorizar el enfoque y un correo de contacto.

## Despedida

Soy consciente de lo emocional que suena todo esto; demonios, algunas partes me suenan casi como si las hubiera escrito un LLM excesivamente dramático de hace un año. Por desgracia, no llegué a tener suficiente experiencia ni nivel como para contribuir de forma significativa antes del ocaso del proyecto, aunque me gusta pensar que aporté mi granito de arena a su comunidad. Es un runtime, no un amigo. Dentro de diez años el panorama de JS estará bien, quizá mejor, y puede que esta entrada parezca exagerada. Quizá la pluralidad siempre fue un lujo que el ecosistema no podía permitirse; quizá la consolidación era el precio a pagar para que sobrevivieran las ideas.

Aun así. **Deno 2** *fue genial.* ***En pasado, como dije.***

Hasta siempre, Deno. Gracias por todos los flags.

---

**Pequeña nota:** Ved [el vídeo de *ThePrimeagen* sobre el tema](https://youtu.be/5WyoCv68Sok) [6](#source-6): arroja bastante luz sobre los aspectos técnicos de `celld` y por qué es tan bueno para la comunidad, algo en lo que no quería centrarme aquí. De hecho, soy usuario de Cloudflare Workers (especialmente ahora que Deno Deploy desaparece); que el ocaso de Deno sea una mala noticia y que Cloudflare Workers sea buena tecnología son dos afirmaciones que pueden coexistir, y aunque a nivel personal la empresa no me entusiasme, me alegro siempre que alguien mejora el software en general.
