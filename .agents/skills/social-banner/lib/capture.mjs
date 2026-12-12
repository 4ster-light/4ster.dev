// Samples the rendered page and returns a renderer-agnostic scene.
//
// Runs inside the browser (`page.evaluate`), so it can use getComputedStyle()
// and getBoundingClientRect() to turn the HTML/CSS template into primitives
// that lib/svg.mjs can serialise. Keeping the SVG backend derived from the same
// DOM is what makes the PNG and the SVG agree instead of drifting apart.
//
// This function must stay self-contained: Playwright serialises its source.

export function sampleScene() {
	const canvas = document.querySelector(".canvas")
	if (!canvas) throw new Error("template has no .canvas element")

	const base = canvas.getBoundingClientRect()
	const context = document.createElement("canvas").getContext("2d")
	const round = (value) => Math.round(value * 100) / 100

	const splitTopLevel = (input) => {
		const parts = []
		let depth = 0
		let current = ""
		for (const character of input) {
			if (character === "(") depth += 1
			if (character === ")") depth -= 1
			if (character === "," && depth === 0) {
				parts.push(current)
				current = ""
				continue
			}
			current += character
		}
		if (current.trim().length > 0) parts.push(current)
		return parts.map((part) => part.trim())
	}

	const angleFromKeyword = (keyword) => {
		const directions = {
			"to top": 0,
			"to top right": 45,
			"to right top": 45,
			"to right": 90,
			"to bottom right": 135,
			"to right bottom": 135,
			"to bottom": 180,
			"to bottom left": 225,
			"to left bottom": 225,
			"to left": 270,
			"to top left": 315,
			"to left top": 315
		}
		return directions[keyword] ?? 180
	}

	const parseGradient = (value) => {
		if (!value || value === "none") return null
		const match = value.match(/^(linear|radial)-gradient\(([\s\S]*)\)$/)
		if (!match) return null
		const [, type, body] = match
		const parts = splitTopLevel(body)
		let angle = 180
		let stopParts = parts
		if (type === "linear") {
			const head = parts[0]
			const degrees = head.match(/^(-?[\d.]+)deg$/)
			if (degrees) {
				angle = Number(degrees[1])
				stopParts = parts.slice(1)
			} else if (head.startsWith("to ")) {
				angle = angleFromKeyword(head)
				stopParts = parts.slice(1)
			}
		}
		const stops = stopParts
			.map((part, index) => {
				const color = part.match(/^(rgba?\([^)]*\)|#[0-9a-f]{3,8})/i)
				if (!color) return null
				const offset = part.match(/([\d.]+)%\s*$/)
				const fallback = (index / Math.max(stopParts.length - 1, 1)) * 100
				return {
					offset: `${offset ? offset[1] : fallback}%`,
					color: color[1]
				}
			})
			.filter(Boolean)
		if (stops.length === 0) return null
		return { type, angle, stops }
	}

	const localRect = (element) => {
		const rect = element.getBoundingClientRect()
		return {
			x: round(rect.left - base.left),
			y: round(rect.top - base.top),
			w: round(rect.width),
			h: round(rect.height)
		}
	}

	const boxItem = (element, style) => {
		const box = localRect(element)
		const radius = parseFloat(style.borderTopLeftRadius) || 0
		const borderWidth = parseFloat(style.borderTopWidth) || 0
		const bottomBorder = parseFloat(style.borderBottomWidth) || 0
		const item = {
			kind: "box",
			...box,
			radius: round(radius),
			fill: style.backgroundColor,
			gradient: parseGradient(style.backgroundImage),
			stroke: borderWidth > 0 ? style.borderTopColor : null,
			strokeWidth: round(borderWidth),
			shadow:
				style.boxShadow && style.boxShadow !== "none" ? style.boxShadow : null,
			opacity: parseFloat(style.opacity),
			blink: element.classList.contains("cursor")
		}
		const items = [item]
		if (borderWidth === 0 && bottomBorder > 0) {
			items.push({
				kind: "box",
				x: box.x,
				y: round(box.y + box.h - bottomBorder),
				w: box.w,
				h: round(bottomBorder),
				radius: 0,
				fill: style.borderBottomColor,
				gradient: null,
				stroke: null,
				strokeWidth: 0,
				shadow: null,
				opacity: parseFloat(style.opacity),
				blink: false
			})
		}
		return items
	}

	const textItem = (element, style) => {
		const raw = element.textContent ?? ""
		if (raw.trim().length === 0) return null
		const transform = style.textTransform
		const text =
			transform === "uppercase"
				? raw.toUpperCase()
				: transform === "lowercase"
					? raw.toLowerCase()
					: raw
		const size = parseFloat(style.fontSize)
		context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
		const metrics = context.measureText(text)
		const ascent = metrics.fontBoundingBoxAscent ?? size * 0.8
		const descent = metrics.fontBoundingBoxDescent ?? size * 0.2
		const box = localRect(element)
		const baseline = box.y + (box.h - (ascent + descent)) / 2 + ascent
		const clipsToText =
			style.backgroundClip === "text" || style.webkitBackgroundClip === "text"
		const gradient = clipsToText ? parseGradient(style.backgroundImage) : null
		return {
			kind: "text",
			x: box.x,
			y: round(baseline),
			text,
			fontSize: round(size),
			fontWeight: style.fontWeight,
			fontFamily: style.fontFamily,
			fontStyle: style.fontStyle,
			letterSpacing:
				style.letterSpacing === "normal"
					? 0
					: round(parseFloat(style.letterSpacing)),
			fill: gradient ? null : style.color,
			gradient,
			opacity: parseFloat(style.opacity)
		}
	}

	const pathItem = (element, style) => {
		const shape = element.querySelector("path")
		if (!shape) return null
		const box = localRect(element)
		const viewBox = (element.dataset.viewbox ?? "0 0 24 24")
			.split(" ")
			.map(Number)
		return {
			kind: "path",
			x: box.x,
			y: box.y,
			w: box.w,
			h: box.h,
			d: shape.getAttribute("d"),
			viewBox,
			fill: style.color,
			opacity: parseFloat(style.opacity)
		}
	}

	const items = []
	for (const element of canvas.querySelectorAll("[data-svg]")) {
		const style = getComputedStyle(element)
		if (style.display === "none" || style.visibility === "hidden") continue
		const kind = element.dataset.svg
		if (kind === "box") items.push(...boxItem(element, style))
		else if (kind === "text") {
			const item = textItem(element, style)
			if (item) items.push(item)
		} else if (kind === "path") {
			const item = pathItem(element, style)
			if (item) items.push(item)
		}
	}

	return {
		width: round(base.width),
		height: round(base.height),
		items
	}
}

// Bounding boxes and overflow diagnostics for the build log.
export function sampleDiagnostics() {
	const canvas = document.querySelector(".canvas")
	const base = canvas.getBoundingClientRect()
	const round = (value) => Math.round(value * 10) / 10

	const boxes = {}
	for (const [name, selector] of Object.entries({
		identity: ".identity",
		name: ".name",
		terminal: ".terminal",
		body: ".terminal-body"
	})) {
		const element = canvas.querySelector(selector)
		if (!element) continue
		const rect = element.getBoundingClientRect()
		boxes[name] = {
			x: round(rect.left - base.left),
			y: round(rect.top - base.top),
			w: round(rect.width),
			h: round(rect.height),
			right: round(rect.right - base.left),
			bottom: round(rect.bottom - base.top)
		}
	}

	const overflowing = []
	const elements = []
	for (const element of canvas.querySelectorAll(
		"[data-svg], .identity, .terminal"
	)) {
		const rect = element.getBoundingClientRect()
		const box = {
			x: round(rect.left - base.left),
			y: round(rect.top - base.top),
			w: round(rect.width),
			h: round(rect.height),
			className: element.className,
			text: (element.textContent ?? "").trim().slice(0, 40)
		}
		if (element.dataset.svg) elements.push(box)
		const right = box.x + box.w
		const bottom = box.y + box.h
		if (
			right > base.width + 0.5 ||
			bottom > base.height + 0.5 ||
			box.x < -0.5 ||
			box.y < -0.5
		) {
			overflowing.push({
				tag: element.tagName.toLowerCase(),
				className: element.className,
				text: (element.textContent ?? "").trim().slice(0, 40),
				right: round(right),
				bottom: round(bottom)
			})
		}
	}

	return { boxes, overflowing, elements }
}
