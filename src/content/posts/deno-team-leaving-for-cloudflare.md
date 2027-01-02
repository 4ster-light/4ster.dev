---
title: Deno's team leaving for Cloudflare
description: >-
  Deno's development team is abandoning the project to work at Cloudfare, why I
  find this concerning and the general trend in modern Open Source
date: 2026-10-19
lang: en
translationKey: deno-team-leaving-for-cloudflare
tags:
  - deno
  - javascript
  - typescript
  - cloudflare
  - web
  - open-source
sources:
  - title: Deno is joining Cloudflare
    url: https://deno.com/blog/cloudflare
    publisher: Deno Blog
  - title: Deno joins Cloudflare
    url: https://blog.cloudflare.com/deno-joins-cloudflare/
    publisher: Cloudflare Blog
  - title: Deno announcement post on X (@deno_land)
    url: https://x.com/deno_land/status/2108543358197207048
    publisher: X
  - title: Ryan Dahl (@rough__sea) on Deno joining Cloudflare
    url: https://x.com/rough__sea/status/2108556208340898246
    publisher: X
  - title: Deno is joining Cloudflare
    url: https://simonwillison.net/2026/Oct/9/deno-is-joining-cloudflare/
    publisher: Simon Willison
  - title: Deno Joins Cloudflare (on celld and Workers)
    url: https://youtu.be/5WyoCv68Sok
    publisher: ThePrimeagen
is-preview: false
---
![Cloudflare's "Deno joins Cloudflare" announcement illustration](/uploads/deno-team-leaving-for-cloudflare/_image.webp)

*Illustration from [Cloudflare's announcement](https://blog.cloudflare.com/deno-joins-cloudflare/) of Deno joining Cloudflare*

On October 9th 2026 we got hit with the following announcement:

- On Deno's blog: [https://deno.com/blog/cloudflare](https://deno.com/blog/cloudflare) [1](#source-1)
- On Cloudflare's blog: [https://blog.cloudflare.com/deno-joins-cloudflare/](https://blog.cloudflare.com/deno-joins-cloudflare/) [2](#source-2)

First thing I would like to get out of the way is that I am perfectly aware that few people were as emotionally invested in Deno as a project as I was, mainly because **Deno 1** never really took off and that diminished the general public's exposure to how great **Deno 2** was (notice the past tense). Fine, it doesn't matter that it never reached widespread adoption, many do agree it was great quality software and a good direction for the JS/TS ecosystem.

## The Announcement

In Deno's own blog post [1](#source-1), which is a rather short 2min read time statement, we can find the following quote:

> Joining also means choosing where to focus our effort. We’ve decided to put our future development work into this shared platform rather than continuing to develop a separate runtime and hosting service. We know this is a consequential change for people who have built on Deno.

Everyone is entitled to their own opinion regarding software ecosystems and plurality, this entire post is subjective from my part, but that precise quote is the part I find most concerning for a number of reasons.

> We are excited to announce that Deno is joining Cloudflare!
>
> — [Deno (@deno_land), October 9, 2026](https://x.com/deno_land/status/2108543358197207048) [3](#source-3)

## The pattern

Zoom out and this stops being about Deno. In December 2025 Bun went to Anthropic, and whatever you think of either one of them (I have been vocal of my dislike for most decisions of both in fact), at least they publicly committed to continuing Bun's development as an open source runtime. In January 2026 the Astro team joined Cloudflare. In June 2026 it was VoidZero (Vite, Vitest, Rolldown, Oxc) also joining Cloudflare. And now Deno. The number of independently run, independently governed pieces of the mainstream JavaScript stack is shrinking in real time, and each of those pieces is now one blog post away from a roadmap change nobody voted on.

Deno was the one runtime out there that existed precisely because its author had a list of regrets about the incumbent and decided to do something about it (even if you could argue the Node compatibility rampage of the late Deno defeated its original purpose, which is a different debate entirely). Node's creator looked at his own creation, said "I regret a few things", and built the correction. And now the correction is gone, absorbed into the platform company whose programming model its own team had, two months earlier, lovingly cloned. [Simon Willison](https://simonwillison.net/2026/Oct/9/deno-is-joining-cloudflare/) [5](#source-5) put the practical takeaway better than I can:

> This reduces the number of independently operated major JS runtimes by one.

## The irony

Here's the part that genuinely stings. Deno won the argument and lost the company. Node has spent the last couple of years slowly becoming Deno: type stripping for TypeScript, built-in SQLite, a permission model, batteries included. The ideas were so obviously right that the ecosystem absorbed them with a shrug. The apology worked so well that Node ate it.

And the ideas *will* survive. The permissions system, which happens to be [Willison's favorite feature too](https://simonwillison.net/2026/Oct/9/deno-is-joining-cloudflare/) [5](#source-5), and mine, easily the most underrated security idea server-side JS ever produced, will live on somewhere, probably in whatever `celld` and `workerd` merge into. TypeScript-first development with zero config is now table stakes. Nobody is losing those things.

But "the ideas survive" is cold comfort to those of us who liked the *thing*. We don't run ideas in production. We don't update the ideas every six weeks and read the changelogs of ideas with our morning coffee. **I liked Deno the way you like a car, not the way you like a physics equation about cars.**

## The One sentence

> We know this is a consequential change for people who have built on Deno.

I believe them. Genuinely. The thing they're building next might be excellent, and `celld`'s existence suggests they understand portability in a way most platform companies don't.

But.

None of that changes what happened to the people who took the bet. Deno raised **$26 million**, had Sequoia behind it, had Ryan Dahl behind it [4](#source-4), and still couldn't make it work as a standalone thing. That's the real lesson hiding under the euphemisms, and it's the one I'd underline for anyone building on venture-funded open source: the roadmap you bet on is a runway, not a promise. When the runway ends, your "consequential change" is a sentence between a quote about focus and a contact email.

## Farewell

I'm aware of how emotional all of this reads, hell, some parts read to me as if they were written by an overly dramatic LLM from a year ago. Sadly, I hadn't become experienced or skilled enough to be a contributor on any meaningful sense before the sunset of the project, but I do like to think I did some service to its community. It's a runtime, not a friend. In ten years the JS landscape will be fine, possibly better, and this post may well look overwrought. Maybe plurality was always a luxury the ecosystem couldn't afford, maybe consolidation was the price of the ideas surviving at all.

Still. **Deno 2** *was great.* ***Past tense, as I said.***

So long, Deno. Thanks for all the flags.

---

**Small note:** Go watch [*ThePrimeagen's* video on the topic](https://youtu.be/5WyoCv68Sok) [6](#source-6), it sheds some light over the technical aspects of `celld` and why it is great for the community, which is something I didn't want to focus on here, I am in fact a user of Cloudflare Workers (specially now that Deno Deploy is gone), Deno sunsetting being bad news and Cloudflare Workers being good technology are two statements that can coexist, and even if I dislike the company on a personal basis I am happy when anyone improves software in general.
