// Serialises the sampled scene (lib/capture.mjs) into a standalone SVG.
//
// The decorative layers (grid, glow, top accent) are drawn here from the same
// numbers the CSS uses, so they cannot drift; everything else comes from the
// DOM sample. Fonts are embedded as base64 data URIs, which keeps the SVG
// self-contained and typographically identical to the PNG.

import { embeddedFontFaceCss } from "./fonts.mjs"

const escapeXml = (value) =>
	String(value)
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")

const num = (value) => {
	const rounded = Math.round(Number(value) * 100) / 100
	return String(Object.is(rounded, -0) ? 0 : rounded)
}

const splitColor = (value) => {
	const input = String(value ?? "").trim()
	if (input === "" || input === "none" || input === "transparent") {
		return { color: "none", opacity: 0 }
	}
	const match = input.match(/^rgba?\(([^)]+)\)$/i)
	if (!match) return { color: input, opacity: 1 }
	const parts = match[1].split(",").map((part) => part.trim())
	const [r, g, b] = parts
	const alpha = parts[3] === undefined ? 1 : Number(parts[3])
	return {
		color: `rgb(${r}, ${g}, ${b})`,
		opacity: Number.isFinite(alpha) ? alpha : 1
	}
}

const splitTopLevel = (input) => {
	const parts = []
	let depth = 0
	let current = ""
	for (const character of input) {
		if (character === "(") depth += 1
		if (character === ")") depth -= 1
		if (character === "," && depth === 0) {
			parts.push(current.trim())
			current = ""
			continue
		}
		current += character
	}
	if (current.trim().length > 0) parts.push(current.trim())
	return parts
}

const shadowSpec = (value) => {
	const outer = splitTopLevel(String(value)).find(
		(part) => !part.includes("inset")
	)
	if (!outer) return null
	const color = outer.match(/rgba?\([^)]*\)/i)?.[0] ?? "rgba(0, 0, 0, 0.45)"
	const lengths =
		outer
			.replace(color, "")
			.match(/-?[\d.]+px/g)
			?.map((length) => Number.parseFloat(length)) ?? []
	const [dx = 0, dy = 0, blur = 0] = lengths
	if (dx === 0 && dy === 0 && blur === 0) return null
	return { dx, dy, blur, color }
}

export const sceneToSvg = ({ scene, target, theme, config, fonts }) => {
	const { width, height } = target
	const unit = height / 100
	const defs = []
	const gradients = new Map()
	const filters = new Map()

	const gradientId = (gradient) => {
		const key = JSON.stringify(gradient)
		const cached = gradients.get(key)
		if (cached) return cached
		const id = `gradient-${gradients.size + 1}`
		gradients.set(key, id)
		const stops = gradient.stops
			.map((stop) => {
				const colour = splitColor(stop.color)
				const opacity = colour.opacity
				return `<stop offset="${stop.offset}" stop-color="${colour.color}" stop-opacity="${num(opacity)}" />`
			})
			.join("")
		if (gradient.type === "radial") {
			defs.push(
				`<radialGradient id="${id}" cx="0.5" cy="0.5" r="0.5">${stops}</radialGradient>`
			)
		} else {
			const radians = (Number(gradient.angle) * Math.PI) / 180
			const dx = Math.sin(radians)
			const dy = -Math.cos(radians)
			defs.push(
				`<linearGradient id="${id}" x1="${num(0.5 - dx / 2)}" y1="${num(0.5 - dy / 2)}" x2="${num(0.5 + dx / 2)}" y2="${num(0.5 + dy / 2)}">${stops}</linearGradient>`
			)
		}
		return id
	}

	const shadowId = (value) => {
		const spec = shadowSpec(value)
		if (!spec) return null
		const key = JSON.stringify(spec)
		const cached = filters.get(key)
		if (cached) return cached
		const id = `shadow-${filters.size + 1}`
		filters.set(key, id)
		const colour = splitColor(spec.color)
		defs.push(
			`<filter id="${id}" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="${num(spec.dx)}" dy="${num(spec.dy)}" stdDeviation="${num(spec.blur / 2)}" flood-color="${colour.color}" flood-opacity="${num(colour.opacity)}" /></filter>`
		)
		return id
	}

	const boxMarkup = (item) => {
		if (item.w <= 0 || item.h <= 0) return ""
		const attributes = [
			`x="${num(item.x)}"`,
			`y="${num(item.y)}"`,
			`width="${num(item.w)}"`,
			`height="${num(item.h)}"`
		]
		if (item.radius > 0) attributes.push(`rx="${num(item.radius)}"`)
		const fill = splitColor(item.fill)
		const gradient = item.gradient ? gradientId(item.gradient) : null
		if (gradient) {
			attributes.push(`fill="url(#${gradient})"`)
			if (fill.opacity > 0) {
				attributes.push(`fill-opacity="${num(fill.opacity)}"`)
			}
		} else if (fill.opacity > 0) {
			attributes.push(`fill="${fill.color}"`)
			if (fill.opacity < 1)
				attributes.push(`fill-opacity="${num(fill.opacity)}"`)
		} else if (!item.stroke) {
			return ""
		}
		if (item.stroke && item.strokeWidth > 0) {
			const stroke = splitColor(item.stroke)
			attributes.push(
				`stroke="${stroke.color}"`,
				`stroke-width="${num(item.strokeWidth)}"`
			)
			if (stroke.opacity < 1) {
				attributes.push(`stroke-opacity="${num(stroke.opacity)}"`)
			}
		}
		const filter = item.shadow ? shadowId(item.shadow) : null
		if (filter) attributes.push(`filter="url(#${filter})"`)
		if (item.opacity < 1) attributes.push(`opacity="${num(item.opacity)}"`)
		const animation = item.blink
			? `<animate attributeName="opacity" values="1;0" keyTimes="0;0.5" calcMode="discrete" dur="1.2s" repeatCount="indefinite" />`
			: ""
		return `<rect ${attributes.join(" ")}>${animation}</rect>`
	}

	const textMarkup = (item) => {
		const attributes = [
			`x="${num(item.x)}"`,
			`y="${num(item.y)}"`,
			`font-family="${escapeXml(item.fontFamily)}"`,
			`font-size="${num(item.fontSize)}"`,
			`font-weight="${item.fontWeight}"`,
			`font-style="${item.fontStyle}"`
		]
		if (item.letterSpacing)
			attributes.push(`letter-spacing="${num(item.letterSpacing)}"`)
		const fill = splitColor(item.fill)
		if (item.gradient) {
			attributes.push(`fill="url(#${gradientId(item.gradient)})"`)
		} else {
			attributes.push(`fill="${fill.color}"`)
			if (fill.opacity < 1)
				attributes.push(`fill-opacity="${num(fill.opacity)}"`)
		}
		if (item.opacity < 1) attributes.push(`opacity="${num(item.opacity)}"`)
		return `<text ${attributes.join(" ")} xml:space="preserve">${escapeXml(item.text)}</text>`
	}

	const pathMarkup = (item) => {
		const [vx = 0, vy = 0, vw = 24, vh = 24] = item.viewBox ?? [0, 0, 24, 24]
		const scale = Math.min(item.w / vw, item.h / vh)
		const ox = item.x + (item.w - vw * scale) / 2 - vx * scale
		const oy = item.y + (item.h - vh * scale) / 2 - vy * scale
		const fill = splitColor(item.fill)
		const attributes = [
			`d="${escapeXml(item.d)}"`,
			`transform="translate(${num(ox)} ${num(oy)}) scale(${num(scale)})"`,
			`fill="${fill.color}"`
		]
		if (fill.opacity < 1) attributes.push(`fill-opacity="${num(fill.opacity)}"`)
		if (item.opacity < 1) attributes.push(`opacity="${num(item.opacity)}"`)
		return `<path ${attributes.join(" ")} />`
	}

	const body = scene.items
		.map((item) => {
			if (item.kind === "box") return boxMarkup(item)
			if (item.kind === "text") return textMarkup(item)
			if (item.kind === "path") return pathMarkup(item)
			return ""
		})
		.filter(Boolean)
		.join("\n\t")

	const grid = target.decor.grid
	const gridLine = splitColor(theme.gridLine)
	const glow = target.decor.glow
	const accent = splitColor(theme.accent)

	defs.push(
		`<pattern id="grid" width="${num(grid)}" height="${num(grid)}" patternUnits="userSpaceOnUse"><path d="M${num(grid)} 0H0V${num(grid)}" fill="none" stroke="${gridLine.color}" stroke-opacity="${num(gridLine.opacity)}" stroke-width="1" /></pattern>`,
		`<radialGradient id="grid-fade-gradient"><stop offset="0.24" stop-color="#ffffff" /><stop offset="0.78" stop-color="#000000" /></radialGradient>`,
		`<mask id="grid-fade" maskUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}"><ellipse cx="${num(width * 0.5)}" cy="${num(height * 0.42)}" rx="${num(width * 0.54)}" ry="${num(height * 0.66)}" fill="url(#grid-fade-gradient)" /></mask>`,
		`<radialGradient id="glow"><stop offset="0" stop-color="${accent.color}" stop-opacity="0.2" /><stop offset="0.68" stop-color="${accent.color}" stop-opacity="0" /></radialGradient>`
	)
	if (target.decor.topAccent) {
		defs.push(
			`<linearGradient id="top-accent" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="${accent.color}" stop-opacity="0" /><stop offset="16%" stop-color="${accent.color}" stop-opacity="0.5" /><stop offset="64%" stop-color="${accent.color}" stop-opacity="0.5" /><stop offset="92%" stop-color="${accent.color}" stop-opacity="0" /></linearGradient>`
		)
	}

	const label = `${config.name} — ${target.label} banner (${width}x${height})`
	const fontFaces = embeddedFontFaceCss(fonts)

	return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(label)}">
	<title>${escapeXml(label)}</title>
	<desc>Generated by .skills/social-banner/build.mjs from banner.config.json. Edit the config and rebuild instead of editing this file.</desc>
	<defs>
		<style>${fontFaces}</style>
		${defs.join("\n\t\t")}
	</defs>
	<rect width="${width}" height="${height}" fill="${theme.background}" />
	<rect width="${width}" height="${height}" fill="url(#grid)" mask="url(#grid-fade)" />
	<ellipse cx="${num(width * glow.x)}" cy="${num(height * glow.y)}" rx="${num(width * glow.rx)}" ry="${num(height * glow.ry)}" fill="url(#glow)" />
	${target.decor.topAccent ? `<rect width="${width}" height="${num(unit * 0.55)}" fill="url(#top-accent)" />` : ""}
	${body}
</svg>
`
}
