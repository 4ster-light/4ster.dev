import { BCP47, type Lang } from "./site.ts"

const DATE_OPTIONS = {
	long: { year: "numeric", month: "long", day: "numeric" },
	short: { year: "numeric", month: "short", day: "numeric" },
	monthYear: { year: "numeric", month: "short" }
} as const satisfies Record<string, Intl.DateTimeFormatOptions>

const formatters = new Map<string, Intl.DateTimeFormat>()

function formatterFor(
	kind: keyof typeof DATE_OPTIONS,
	lang: Lang
): Intl.DateTimeFormat {
	const key = `${kind}:${lang}`
	const cached = formatters.get(key)
	if (cached) return cached

	const created = new Intl.DateTimeFormat(BCP47[lang], DATE_OPTIONS[kind])
	formatters.set(key, created)
	return created
}

export function formatDate(date: Date | string, lang: Lang = "en"): string {
	return formatterFor("long", lang).format(new Date(date))
}

export function formatShortDate(
	date: Date | string,
	lang: Lang = "en"
): string {
	return formatterFor("short", lang).format(new Date(date))
}

/**
 * Human-friendly "last updated" label. Accepts an ISO string (GitHub API) or a
 * pre-formatted date and degrades gracefully when the value cannot be parsed.
 */
export function formatUpdated(date: Date | string, lang: Lang = "en"): string {
	const parsed = new Date(date)
	if (Number.isNaN(parsed.valueOf())) return String(date)

	const prefix = lang === "es" ? "Actualizado" : "Updated"
	const now = new Date()

	if (parsed.getFullYear() === now.getFullYear()) {
		const month = new Intl.DateTimeFormat(BCP47[lang], {
			month: "short"
		}).format(parsed)
		return `${prefix} ${month} ${parsed.getFullYear()}`
	}

	return `${prefix} ${formatterFor("monthYear", lang).format(parsed)}`
}

export function readingTime(
	text: string | undefined,
	lang: Lang = "en"
): string {
	const words = (text ?? "").trim().split(/\s+/).filter(Boolean).length
	const minutes = Math.max(1, Math.round(words / 200))
	return lang === "es" ? `${minutes} min de lectura` : `${minutes} min read`
}

// A subset of GitHub's language colours (github-linguist) used for the small
// coloured dot on project cards. Unknown languages fall back to a neutral gray.
const LANGUAGE_COLORS: Record<string, string> = {
	Astro: "#ff5a03",
	C: "#555555",
	"C#": "#178600",
	"C++": "#f34b7d",
	"Common Lisp": "#3fb68b",
	CSS: "#563d7c",
	Dart: "#00B4AB",
	Dockerfile: "#384d54",
	Elixir: "#6e4a7e",
	Go: "#00ADD8",
	Haskell: "#5e5086",
	HTML: "#e34c26",
	Java: "#b07219",
	JavaScript: "#f1e05a",
	Julia: "#a270ba",
	Kotlin: "#A97BFF",
	Lua: "#000080",
	Nix: "#7e7eff",
	"Objective-C": "#438eff",
	Odin: "#60AFFE",
	PHP: "#4F5D95",
	Python: "#3572A5",
	Ruby: "#701516",
	Rust: "#dea584",
	Scala: "#c22d40",
	Shell: "#89e051",
	SQL: "#e38c00",
	Svelte: "#ff3e00",
	Swift: "#F05138",
	TypeScript: "#3178c6",
	Vue: "#41b883",
	Zig: "#ec915c"
}

const FALLBACK_COLOR = "#8b949e"

export function languageColor(language?: string): string {
	if (!language) return FALLBACK_COLOR
	return LANGUAGE_COLORS[language] ?? FALLBACK_COLOR
}

// Builds a CSS `mask-image` URL for an inline SVG. Astro inlines imported SVGs
// as data URIs containing single quotes, which breaks an unquoted `url()` in a
// style attribute, so the SVG is re-encoded and single-quoted explicitly.
export function svgMaskUrl(svg: string): string {
	const encoded = encodeURIComponent(svg)
		.replaceAll("'", "%27")
		.replaceAll("(", "%28")
		.replaceAll(")", "%29")
	return `url('data:image/svg+xml,${encoded}')`
}

const UI = {
	en: {
		blog: {
			eyebrow: "Writing",
			title: "Notes on programming and computer science",
			description:
				"I write about the things I am learning and building: interpreters, procedural generation, tooling, and whatever else catches my attention.",
			empty: "No English posts yet.",
			filterLabel: "Browse posts by language",
			searchLabel: "Search posts",
			searchPlaceholder: "Search titles, descriptions, and tags…",
			clearSearch: "Clear search",
			tagFilterLabel: "Filter by tag",
			moreTags: "+{count} more",
			lessTags: "Show less",
			resetFilters: "Reset filters",
			noResults: "No posts match your search.",
			resultsSummary: "Showing {shown} of {total} posts"
		},
		post: {
			older: "← Older",
			morePosts: "More posts",
			newer: "Newer →",
			allPosts: "All posts",
			backToAllPosts: "Back to all posts",
			sponsor: "Sponsor",
			switchTo: "Leer en español 🇪🇸",
			sources: "Sources",
			sourceRef: "Source {n}",
			backToCitation: "Back to text"
		}
	},
	es: {
		blog: {
			eyebrow: "Artículos",
			title: "Notas sobre programación y ciencias de la computación",
			description:
				"Escribo sobre lo que voy aprendiendo y construyendo: intérpretes, generación procedural, herramientas y cualquier otra cosa que me llame la atención.",
			empty: "Ningún artículo en español por ahora...",
			filterLabel: "Explorar artículos por idioma",
			searchLabel: "Buscar artículos",
			searchPlaceholder: "Buscar en títulos, descripciones y etiquetas…",
			clearSearch: "Limpiar búsqueda",
			tagFilterLabel: "Filtrar por etiqueta",
			moreTags: "+{count} más",
			lessTags: "Mostrar menos",
			resetFilters: "Restablecer filtros",
			noResults: "Ningún artículo coincide con tu búsqueda.",
			resultsSummary: "Mostrando {shown} de {total} artículos"
		},
		post: {
			older: "← Más antiguo",
			morePosts: "Más artículos",
			newer: "Más reciente →",
			allPosts: "Todos los artículos",
			backToAllPosts: "Volver a todos los artículos",
			sponsor: "Patrocinar",
			switchTo: "Read in English 🇬🇧",
			sources: "Fuentes",
			sourceRef: "Fuente {n}",
			backToCitation: "Volver al texto"
		}
	}
} satisfies Record<Lang, Record<string, Record<string, string>>>

export const ui = (lang: Lang) => UI[lang]
