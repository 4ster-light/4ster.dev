// Turns `banner.config.json` + a target spec into a self-contained HTML page.
//
// The template itself (template.html / template.css) holds the layout; this
// module only injects text, palette variables and the declarative terminal
// session. Nothing here knows about pixels.

import { readFile } from "node:fs/promises"
import path from "node:path"
import { PROJECT_ROOT } from "./config.mjs"
import { FONTS, fontFaceCss } from "./fonts.mjs"
import { themeTokens } from "./targets.mjs"

const here = path.join(import.meta.dirname, "..")
const root = PROJECT_ROOT

// Shadowed white star (U+2730, ✰), extracted from Noto Sans Symbols 2 so it
// matches the website's ✰λster✰ wordmark without relying on a system fallback
// font (which can render as tofu in headless browsers or standalone SVGs).
const SPARKLE_PATH =
	"M242 720 L124 690 L214 426 L0 284 L262 284 L356 0 L464 32 L548 284 L742 284 L812 304 L606 454 L688 694 L576 690 L426 578 Z M178 634 L366 494 L554 634 L478 420 L652 308 L442 308 L366 56 L288 308 L80 308 L254 420 Z"
const SPARKLE_VIEWBOX = "0 0 812 720"

export const sparkleSvg = () =>
	`<svg class="sparkle" data-svg="path" data-viewbox="${SPARKLE_VIEWBOX}" viewBox="${SPARKLE_VIEWBOX}" aria-hidden="true"><path d="${SPARKLE_PATH}" fill="currentColor" /></svg>`

const escapeHtml = (value) =>
	String(value)
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")

// `[[highlighted]]` segments render in the accent colour.
const segments = (value) =>
	value
		.split(/(\[\[.*?\]\])/g)
		.filter((part) => part.length > 0)
		.map((part) => {
			const highlighted = part.startsWith("[[") && part.endsWith("]]")
			const text = escapeHtml(highlighted ? part.slice(2, -2) : part)
			const className = highlighted ? "hl" : "out"
			return `<span class="${className}" data-svg="text">${text}</span>`
		})
		.join("")

export const styleVars = (config, target) => {
	const theme = themeTokens(config)
	const vars = {
		"--w": `${target.width}px`,
		"--h": `${target.height}px`,
		"--bg": theme.background,
		"--panel": theme.panel,
		"--text": theme.text,
		"--muted": theme.muted,
		"--dim": theme.dim,
		"--faint": theme.faint,
		"--line": "rgba(230, 237, 243, 0.14)",
		"--grid-line": theme.gridLine,
		"--grid-size": `${target.decor.grid}px`,
		"--glow-x": String(target.decor.glow.x),
		"--glow-y": String(target.decor.glow.y),
		"--glow-rx": `${Math.round(target.decor.glow.rx * 100)}%`,
		"--glow-ry": `${Math.round(target.decor.glow.ry * 100)}%`,
		"--top-accent-opacity": target.decor.topAccent ? "0.5" : "0",
		"--accent": theme.accent,
		"--accent-bright": theme.accentBright,
		"--accent-deep": theme.accentDeep,
		"--accent-glow": theme.accentGlow,
		"--accent-line": theme.accentLine,
		"--accent-soft": theme.accentSoft,
		"--electron-red": theme.electronRed,
		"--electron-amber": theme.electronAmber,
		"--electron-green": theme.electronGreen,
		...target.css
	}
	return Object.entries(vars)
		.map(([key, value]) => `${key}: ${value}`)
		.join("; ")
}

const terminalBody = (config) => {
	const rows = config.terminalLines.map((line) => {
		const command = `<div class="tline"><span class="prompt" data-svg="text">$</span><span class="cmd" data-svg="text">${escapeHtml(line.command)}</span></div>`
		const output = line.output
			.map((entry) => `<div class="out">${segments(entry)}</div>`)
			.join("\n")
		return output.length > 0 ? `${command}\n${output}` : command
	})
	rows.push(
		`<div class="tline"><span class="prompt" data-svg="text">$</span><span class="cursor" data-svg="box"></span></div>`
	)
	return rows.join("\n")
}

// The font faces are absolute `file://` URLs so the rendered page works no
// matter where it is written (the build also drops a copy in dist/banners for
// inspection).
const stylesheet = (css) =>
	css.replace("/* {{FONT_FACES}} */", fontFaceCss(FONTS, root))

export const renderDocument = async (config, target) => {
	const [html, css] = await Promise.all([
		readFile(path.join(here, "template.html"), "utf8"),
		readFile(path.join(here, "template.css"), "utf8")
	])

	const stack = config.stack
		.map((entry) => `<li data-svg="text">${escapeHtml(entry)}</li>`)
		.join("\n")
	const fullName = config.fullName
		? `<p class="fullname" data-svg="text">${escapeHtml(config.fullName)}</p>`
		: ""
	const sparkle = config.showSparkles ? sparkleSvg() : ""

	const replacements = {
		TARGET: target.id,
		TITLE: `${config.name} — ${target.label} banner (${target.width}x${target.height})`,
		STYLE_VARS: styleVars(config, target),
		TAGLINE: escapeHtml(config.tagline),
		NAME: escapeHtml(config.name),
		SPARKLE: sparkle,
		FULL_NAME: fullName,
		STACK: stack,
		TERMINAL_TITLE: escapeHtml(config.terminalTitle),
		TERMINAL_USER: escapeHtml(config.terminalUser),
		TERMINAL_BODY: terminalBody(config),
		WEBSITE: config.website ? escapeHtml(config.website) : ""
	}

	// The stylesheet replaces its own marker so it can stay in a comment (which
	// keeps the template parseable on its own) and still be inlined here.
	let output = html.replace(
		"<!-- {{STYLES}} -->",
		`<style>\n${stylesheet(css)}\n\t\t</style>`
	)
	for (const [key, value] of Object.entries(replacements)) {
		output = output.replaceAll(`{{${key}}}`, value)
	}

	const leftovers = output.match(/\{\{[A-Z_]+\}\}/g)
	if (leftovers)
		throw new Error(`Unresolved template placeholders: ${leftovers.join(", ")}`)

	return { html: output, css: stylesheet(css) }
}

export const projectRoot = root
