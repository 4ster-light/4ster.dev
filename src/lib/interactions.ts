const VISITOR_COOKIE = "aster_visitor"
const VISITOR_PATTERN = /^[a-f0-9-]{36}$/

export const COMMENT_LIMIT = 100
const COMMENT_COOLDOWN = "-30 seconds"

const commentsQuery = `
	SELECT id, author, body,
		strftime('%Y-%m-%dT%H:%M:%fZ', created_at) AS createdAt
	FROM comments
	WHERE post_slug = ?
	ORDER BY created_at DESC, id DESC
	LIMIT ${COMMENT_LIMIT}
`

export const isValidSlug = (slug: string) =>
	/^[a-z0-9][a-z0-9-]{0,149}$/.test(slug)

export const jsonResponse = (
	body: unknown,
	status = 200,
	headers = new Headers()
) => {
	headers.set("Content-Type", "application/json; charset=utf-8")
	headers.set("Cache-Control", "no-store")
	return new Response(JSON.stringify(body), { status, headers })
}

export const getVisitor = async (request: Request) => {
	const cookies = request.headers.get("Cookie") ?? ""
	const cookie = cookies
		.split(";")
		.map((part) => part.trim())
		.find((part) => part.startsWith(`${VISITOR_COOKIE}=`))
	const existingToken = cookie?.slice(VISITOR_COOKIE.length + 1)
	const token =
		existingToken && VISITOR_PATTERN.test(existingToken)
			? existingToken
			: crypto.randomUUID()
	const digest = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(token)
	)
	const hash = Array.from(new Uint8Array(digest), (byte) =>
		byte.toString(16).padStart(2, "0")
	).join("")

	return { token, hash }
}

export const hasInteractionConsent = (request: Request) =>
	request.headers.get("X-Engagement-Consent") === "accepted"

export const setVisitorCookie = (
	headers: Headers,
	request: Request,
	token: string
) => {
	const secure = new URL(request.url).protocol === "https:" ? "; Secure" : ""
	headers.append(
		"Set-Cookie",
		`${VISITOR_COOKIE}=${token}; Max-Age=31536000; Path=/; HttpOnly; SameSite=Lax${secure}`
	)
	return headers
}

export const clearVisitorCookie = (request: Request) => {
	const secure = new URL(request.url).protocol === "https:" ? "; Secure" : ""
	const headers = new Headers()
	headers.append(
		"Set-Cookie",
		`${VISITOR_COOKIE}=; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/; HttpOnly; SameSite=Lax${secure}`
	)
	return headers
}

export const errorResponse = (message: string, status: number) =>
	jsonResponse({ error: message }, status)

export const validateCommentInput = (input: {
	author?: unknown
	body?: unknown
	website?: unknown
}):
	| { ok: true; author: string; body: string }
	| { ok: false; error: string } => {
	// This field is visually hidden and should remain empty for human readers.
	if (typeof input.website === "string" && input.website.length > 0) {
		return { ok: false, error: "Comment could not be submitted" }
	}

	const author = typeof input.author === "string" ? input.author.trim() : ""
	const body = typeof input.body === "string" ? input.body.trim() : ""
	if (author.length < 1 || author.length > 40) {
		return { ok: false, error: "Name must be between 1 and 40 characters" }
	}
	if (body.length < 1 || body.length > 1000) {
		return { ok: false, error: "Comment must be between 1 and 1000 characters" }
	}

	return { ok: true, author, body }
}

/** D1 repository for likes and comments. One instance per request/DB binding. */
export class PostInteractions {
	constructor(private readonly db: D1Database) {}

	/**
	 * `postKey` groups a translation pair: it is the post's `translationKey` when
	 * one exists and the post id otherwise.
	 */
	async getLikeState(postKey: string, visitorHash: string) {
		const [total, visitor] = await Promise.all([
			this.db
				.prepare("SELECT COUNT(*) AS count FROM likes WHERE post_key = ?")
				.bind(postKey)
				.first<{ count: number }>(),
			this.db
				.prepare(
					"SELECT 1 AS liked FROM likes WHERE post_key = ? AND visitor_hash = ?"
				)
				.bind(postKey, visitorHash)
				.first<{ liked: number }>()
		])

		return {
			likes: Number(total?.count ?? 0),
			liked: Boolean(visitor?.liked)
		}
	}

	async toggleLike(postKey: string, visitorHash: string) {
		const inserted = await this.db
			.prepare(
				"INSERT OR IGNORE INTO likes (post_key, visitor_hash) VALUES (?, ?)"
			)
			.bind(postKey, visitorHash)
			.run()

		if (inserted.meta.changes === 0) {
			await this.db
				.prepare("DELETE FROM likes WHERE post_key = ? AND visitor_hash = ?")
				.bind(postKey, visitorHash)
				.run()
		}

		return this.getLikeState(postKey, visitorHash)
	}

	async listComments(slug: string) {
		const result = await this.db
			.prepare(commentsQuery)
			.bind(slug)
			.all<{ id: number; author: string; body: string; createdAt: string }>()
		return result.results
	}

	async hasRecentComment(visitorHash: string): Promise<boolean> {
		const recent = await this.db
			.prepare(
				"SELECT 1 FROM comments WHERE visitor_hash = ? AND created_at >= datetime('now', ?) LIMIT 1"
			)
			.bind(visitorHash, COMMENT_COOLDOWN)
			.first()
		return Boolean(recent)
	}

	async createComment(
		slug: string,
		author: string,
		body: string,
		visitorHash: string
	) {
		await this.db
			.prepare(
				"INSERT INTO comments (post_slug, author, body, visitor_hash) VALUES (?, ?, ?, ?)"
			)
			.bind(slug, author, body, visitorHash)
			.run()
		return this.listComments(slug)
	}
}
