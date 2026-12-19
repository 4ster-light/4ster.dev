import { env } from "cloudflare:workers"
import type { APIRoute } from "astro"
import { fetchProjects } from "../../lib/projects.ts"

export const prerender = false

export const GET: APIRoute = async () => {
	const projects = await fetchProjects(env.GH_API ?? "")
	return new Response(JSON.stringify({ projects }), {
		status: 200,
		headers: new Headers({ "Content-Type": "application/json" })
	})
}
