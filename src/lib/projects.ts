import { markdownRenderer } from "./marked.ts"

export const FEATURED_REPOS = [
	"artscii",
	"sentinel",
	"sqlson",
	"pgtop",
	"http",
	"bfcompiler",
	"perlin"
] as const

export interface Repository {
	name: string
	full_name: string
	url: string
	description?: string
	stars: number
	forks: number
	language?: string
	topics?: string[]
	updated_at: string
	readme?: string
}

function githubHeaders(token: string): Headers {
	const headers = new Headers({
		Accept: "application/vnd.github.v3+json",
		"User-Agent": "4ster-dev-site"
	})

	if (token) headers.set("Authorization", `Bearer ${token}`)
	return headers
}

async function fetchGitHub(url: string, token: string): Promise<Response> {
	const headers = githubHeaders(token)
	const response = await fetch(url, { method: "GET", headers })

	// A missing, expired or revoked token must never take the projects routes
	// down. Retry anonymously so a stale `GH_API` still returns data within the
	// lower unauthenticated rate limit.
	if (token && (response.status === 401 || response.status === 403)) {
		console.warn(
			`GitHub rejected the GH_API token (HTTP ${response.status}); retrying anonymously.`
		)
		headers.delete("Authorization")
		return await fetch(url, { method: "GET", headers })
	}

	return response
}

function isAbsoluteUrl(href: string): boolean {
	return (
		href === "" ||
		href.startsWith("#") ||
		href.startsWith("//") ||
		href.startsWith("?") ||
		/^[a-z][a-z0-9+.-]*:/i.test(href)
	)
}

/**
 * Resolves README-relative URLs against the repository: links point at the
 * GitHub blob view, images at raw.githubusercontent.com so they render
 * directly instead of linking to an HTML page.
 */
export function resolveReadmeUrl(
	owner: string,
	repo: string,
	href: string,
	kind: "link" | "image"
): string | undefined {
	if (isAbsoluteUrl(href)) return undefined
	const match = /^([^?#]*)(.*)$/.exec(href)
	if (!match) return undefined
	const path = (match[1] ?? "").replace(/^(?:\.\/)+/, "").replace(/^\/+/, "")
	const suffix = match[2] ?? ""
	if (!path || path === ".") return undefined
	const base =
		kind === "image"
			? `https://raw.githubusercontent.com/${owner}/${repo}/HEAD/`
			: `https://github.com/${owner}/${repo}/blob/HEAD/`
	return `${base}${path}${suffix}`
}

async function renderReadme(
	owner: string,
	repo: string,
	markdown: string
): Promise<string> {
	return await markdownRenderer.render(markdown, {
		rewriteUrl: (href, kind) => resolveReadmeUrl(owner, repo, href, kind)
	})
}

async function fetchReadmeMarkdown(
	owner: string,
	repo: string,
	token: string
): Promise<string> {
	const response = await fetchGitHub(
		`https://api.github.com/repos/${owner}/${repo}/readme`,
		token
	)

	if (response.ok) {
		const { content } = (await response.json()) as { content?: string }
		if (content) {
			const decodedContent = atob(content.replace(/\s/g, ""))
			const bytes = Uint8Array.from(decodedContent, (char) =>
				char.charCodeAt(0)
			)
			const utf8Content = new TextDecoder("utf-8").decode(bytes)
			return await renderReadme(owner, repo, utf8Content)
		}
	}

	// The GitHub API is rate-limited per IP, including on build machines. The
	// raw CDN is not subject to that limit, so fall back to it for READMEs.
	for (const file of ["README.md", "readme.md"]) {
		const rawResponse = await fetch(
			`https://raw.githubusercontent.com/${owner}/${repo}/HEAD/${file}`
		).catch(() => null)
		if (rawResponse?.ok) {
			return await renderReadme(owner, repo, await rawResponse.text())
		}
	}

	return ""
}

async function fetchRepositoriesFromGitHub(
	githubToken: string
): Promise<Repository[]> {
	const response = await fetchGitHub(
		"https://api.github.com/users/4ster-light/repos?per_page=100&sort=updated",
		githubToken
	)

	if (!response.ok) {
		const detail = await response.text().catch(() => "")
		throw new Error(
			`GitHub API responded with ${response.status}${detail ? `: ${detail.slice(0, 300)}` : ""}`
		)
	}

	const data = (await response.json()) as {
		full_name: string
		name: string
		html_url: string
		description?: string
		stargazers_count: number
		forks: number
		language?: string
		topics?: string[]
		updated_at: string
	}[]

	return data
		.filter((repo) =>
			FEATURED_REPOS.includes(repo.name as (typeof FEATURED_REPOS)[number])
		)
		.sort(
			(a, b) =>
				FEATURED_REPOS.indexOf(a.name as (typeof FEATURED_REPOS)[number]) -
				FEATURED_REPOS.indexOf(b.name as (typeof FEATURED_REPOS)[number])
		)
		.map((repo) => ({
			name: repo.name,
			full_name: repo.full_name,
			url: repo.html_url,
			description: repo.description,
			stars: repo.stargazers_count,
			forks: repo.forks,
			language: repo.language,
			topics: repo.topics ?? [],
			updated_at: repo.updated_at
		}))
}

// Cloudflare build and runtime secrets are configured independently, so the
// build machine can be missing `GH_API` (or be rate-limited) even when the
// deployed Worker has a working secret. When the prerendered routes cannot
// reach GitHub, fall back to the deployed API, which runs with the runtime
// secret, so the project pages are still generated.
async function fetchProjectsFromSite(): Promise<Repository[]> {
	try {
		const response = await fetch(`${import.meta.env.SITE}/api/projects.json`, {
			headers: { Accept: "application/json" }
		})
		if (!response.ok) return []
		const data = (await response.json()) as { projects?: Repository[] }
		return Array.isArray(data.projects) ? data.projects : []
	} catch {
		return []
	}
}

/** GitHub projects service with per-process memoization of API/README fetches. */
export class GitHubProjects {
	private readonly projectsCache = new Map<string, Promise<Repository[]>>()
	private readonly readmeCache = new Map<string, Promise<string>>()

	async list(
		githubToken: string,
		options: { fallbackToSite?: boolean } = {}
	): Promise<Repository[]> {
		const cacheKey = githubToken || "__no_token__"
		const cached = this.projectsCache.get(cacheKey)
		if (cached) return cached

		const promise = fetchRepositoriesFromGitHub(githubToken).catch(
			async (error) => {
				// Do not cache failures, otherwise a transient GitHub error would keep the
				// projects routes empty for the lifetime of the process.
				this.projectsCache.delete(cacheKey)
				console.error(`Failed to fetch GitHub repositories: ${error}`)

				if (!options.fallbackToSite) return []

				console.warn(
					`Falling back to ${import.meta.env.SITE}/api/projects.json for the project list.`
				)
				return await fetchProjectsFromSite()
			}
		)
		this.projectsCache.set(cacheKey, promise)
		return promise
	}

	async readme(
		owner: string,
		repo: string,
		githubToken: string
	): Promise<string> {
		const cacheKey = `${githubToken || "__no_token__"}:${owner}/${repo}`
		const cached = this.readmeCache.get(cacheKey)
		if (cached) return cached

		const promise = fetchReadmeMarkdown(owner, repo, githubToken).catch(
			() => ""
		)
		this.readmeCache.set(cacheKey, promise)
		return promise
	}
}

export const projects = new GitHubProjects()
