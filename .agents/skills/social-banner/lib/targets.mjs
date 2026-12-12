// Per-network canvas specs and design tokens.
//
// This file is the only place where pixel geometry lives. The HTML template
// reads these values through CSS custom properties (see `styleVars`) so the
// stylesheet stays resolution independent, and the SVG backend reuses the same
// numbers for the decorative layers it draws by hand (grid, glow, accent rule).

export const TARGETS = [
	{
		id: "linkedin",
		label: "LinkedIn",
		width: 1584,
		height: 396,
		ratio: "4:1",
		description:
			"LinkedIn company/profile cover. Bottom-left ~26% is covered by the round avatar.",
		css: {
			"--safe": "26%",
			"--gutter": "4%",
			"--edge": "9%",
			"--terminal-ratio": "1.12",
			"--name-scale": "17"
		},
		decor: {
			grid: 38,
			glow: { x: 0.74, y: 0.46, rx: 0.62, ry: 0.78 },
			topAccent: false
		}
	},
	{
		id: "twitter",
		label: "X / Twitter",
		width: 1500,
		height: 500,
		ratio: "3:1",
		description:
			"X (Twitter) header. Bottom-left ~26% is covered by the round avatar.",
		css: {
			"--safe": "19%",
			"--gutter": "5%",
			"--edge": "10.5%",
			"--terminal-ratio": "0.94",
			"--name-scale": "17",
			"--pad-top": "6",
			"--pad-bottom": "6",
			"--shift-u": "4"
		},
		decor: {
			grid: 48,
			glow: { x: 0.74, y: 0.46, rx: 0.62, ry: 0.78 },
			topAccent: false
		},
		views: [
			{
				id: "mobile",
				label: "X app (iPhone 12, 390 x 130)",
				width: 390,
				height: 130,
				avatar: { size: 72, left: 12, overlap: 30 }
			},
			{
				id: "desktop",
				label: "X web profile header (600 x 200)",
				width: 600,
				height: 200,
				avatar: { size: 141, left: 4, overlap: 70 }
			}
		]
	},
	{
		id: "bluesky",
		label: "Bluesky",
		width: 1500,
		height: 500,
		ratio: "3:1",
		description:
			"Bluesky profile banner. Uploaded at 3000x1000 by the @2x export; the avatar covers the bottom-left and phones crop the sides.",
		css: {
			"--safe": "22.5%",
			"--gutter": "5.5%",
			"--edge": "13%",
			"--terminal-ratio": "0.92",
			"--name-scale": "17",
			"--pad-top": "6",
			"--pad-bottom": "6",
			"--shift-u": "4",
			"--site-bottom": "15"
		},
		decor: {
			grid: 48,
			glow: { x: 0.74, y: 0.46, rx: 0.62, ry: 0.78 },
			topAccent: false
		},
		views: [
			{
				id: "mobile",
				label: "Bluesky app (iPhone 12, 390 x 150)",
				width: 390,
				height: 150,
				avatar: { size: 96, left: 10, overlap: 40 }
			},
			{
				id: "desktop",
				label: "Bluesky web profile header (600 x 150)",
				width: 600,
				height: 150,
				avatar: { size: 94, left: 10, overlap: 46 }
			}
		]
	},
	{
		id: "og-card",
		label: "Open Graph card",
		width: 1200,
		height: 630,
		ratio: "1.91:1",
		description:
			"Link preview card for 4ster.dev. No avatar safe zone; the composition is centred and scaled up for thumbnails.",
		css: {
			"--safe": "0%",
			"--gutter": "0%",
			"--edge": "8%",
			"--terminal-ratio": "0.72",
			"--name-scale": "15"
		},
		decor: {
			grid: 60,
			glow: { x: 0.7, y: 0.42, rx: 0.64, ry: 0.8 },
			topAccent: true
		},
		publish: { file: "public/og.png", from: "png" }
	}
]

export const targetById = (id) => {
	const target = TARGETS.find((candidate) => candidate.id === id)
	if (!target) throw new Error(`Unknown banner target: ${id}`)
	return target
}

// Design tokens derived from the configured accent colour.
export const themeTokens = (config) => {
	const accent = normalizeHex(config.accentColor)
	return {
		accent,
		accentBright: mix(accent, "#ffffff", 0.18),
		accentDeep: mix(accent, "#000000", 0.42),
		accentGlow: rgba(accent, 0.2),
		accentLine: rgba(accent, 0.24),
		accentSoft: rgba(accent, 0.12),
		panel: "#161b22",
		panelAlt: "#10161d",
		background: "#0d1117",
		text: "#e6edf3",
		muted: "#9fb3b6",
		dim: "#c8d8da",
		faint: "#6b7d80",
		gridLine: "rgba(220, 232, 234, 0.045)",
		electronRed: "#e06a72",
		electronAmber: "#e0b483",
		electronGreen: "#5cc9a7"
	}
}

const normalizeHex = (value) => {
	const hex = String(value ?? "").trim()
	if (/^#[0-9a-f]{6}$/i.test(hex)) return hex.toLowerCase()
	if (/^#[0-9a-f]{3}$/i.test(hex)) {
		const [r, g, b] = hex.slice(1).split("")
		return `#${r}${r}${g}${g}${b}${b}`.toLowerCase()
	}
	throw new Error(`accentColor must be a hex colour, received: ${value}`)
}

const hexToRgb = (hex) => {
	const value = Number.parseInt(hex.slice(1), 16)
	return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff]
}

const rgbToHex = ([r, g, b]) =>
	`#${[r, g, b].map((n) => Math.round(n).toString(16).padStart(2, "0")).join("")}`

const mix = (from, to, amount) => {
	const a = hexToRgb(normalizeHex(from))
	const b = hexToRgb(normalizeHex(to))
	return rgbToHex(
		a.map((channel, index) => channel + (b[index] - channel) * amount)
	)
}

const rgba = (hex, alpha) => {
	const [r, g, b] = hexToRgb(normalizeHex(hex))
	return `rgba(${r}, ${g}, ${b}, ${alpha})`
}
