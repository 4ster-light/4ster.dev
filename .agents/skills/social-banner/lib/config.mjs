// Loads and validates `banner.config.json`.
//
// The config is intentionally small: text, one accent colour, and the terminal
// session. Everything else (geometry, palette, fonts) is derived so there is a
// single source of truth for the banners.

import { existsSync } from "node:fs"
import { readFile } from "node:fs/promises"
import path from "node:path"

// Walk up from the skill directory until the project's banner.config.json is
// found, so the skill can be dropped into any repository without hard-coding
// how deep `.agents/skills/<name>/lib` happens to be.
export const findProjectRoot = (start = import.meta.dirname) => {
	let directory = path.resolve(start)
	while (true) {
		if (existsSync(path.join(directory, "banner.config.json"))) return directory
		const parent = path.dirname(directory)
		if (parent === directory) {
			throw new Error(
				`Could not find banner.config.json above ${start}; create one at the project root or pass --config`
			)
		}
		directory = parent
	}
}

export const PROJECT_ROOT = findProjectRoot()
export const DEFAULT_CONFIG_PATH = path.join(PROJECT_ROOT, "banner.config.json")

const asString = (value, field, { required = true } = {}) => {
	if (typeof value === "string" && value.trim().length > 0) return value
	if (required)
		throw new Error(`banner.config.json: "${field}" must be a non-empty string`)
	return ""
}

const asStringList = (value, field) => {
	if (value === undefined) return []
	if (!Array.isArray(value))
		throw new Error(`banner.config.json: "${field}" must be an array`)
	return value.map((entry, index) => asString(entry, `${field}[${index}]`))
}

const normalizeTerminalLine = (entry, index) => {
	if (typeof entry === "string") return { command: entry, output: [] }
	if (entry === null || typeof entry !== "object") {
		throw new Error(
			`banner.config.json: "terminalLines[${index}]" must be a string or object`
		)
	}
	const command = asString(entry.command, `terminalLines[${index}].command`)
	const output =
		entry.output === undefined
			? []
			: asStringList([entry.output].flat(), `terminalLines[${index}].output`)
	return { command, output }
}

export const loadConfig = async (configPath = DEFAULT_CONFIG_PATH) => {
	const raw = await readFile(configPath, "utf8")
	let parsed
	try {
		parsed = JSON.parse(raw)
	} catch (error) {
		throw new Error(`banner.config.json is not valid JSON: ${error.message}`)
	}

	const config = {
		name: asString(parsed.name, "name"),
		tagline: asString(parsed.tagline, "tagline"),
		fullName: asString(parsed.fullName, "fullName", { required: false }),
		accentColor:
			asString(parsed.accentColor, "accentColor", { required: false }) ||
			"#4fd1c5",
		website: asString(parsed.website, "website", { required: false }),
		stack: asStringList(parsed.stack, "stack"),
		showSparkles: parsed.showSparkles !== false,
		terminalTitle: asString(parsed.terminalTitle, "terminalTitle", {
			required: false
		}),
		terminalUser: asString(parsed.terminalUser, "terminalUser", {
			required: false
		}),
		terminalLines: Array.isArray(parsed.terminalLines)
			? parsed.terminalLines.map(normalizeTerminalLine)
			: [],
		outputDir:
			asString(parsed.output?.dir, "output.dir", { required: false }) ||
			"dist/banners"
	}

	if (config.terminalLines.length === 0) {
		throw new Error(
			'banner.config.json: "terminalLines" must contain at least one entry'
		)
	}

	return config
}
