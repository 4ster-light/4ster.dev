import { env } from "cloudflare:workers"
import type { APIRoute } from "astro"
import { projects } from "../../lib/projects.ts"

export const prerender = false

export const GET: APIRoute = async () => {
	const repositories = await projects.list(env.GH_API ?? "")
	return new Response(JSON.stringify({ projects: repositories }), {
		status: 200,
		headers: new Headers({ "Content-Type": "application/json" })
	})
}
