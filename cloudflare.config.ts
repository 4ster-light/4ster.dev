import { bindings, defineConfig } from "cf/config"

const PRODUCTION_DB = {
	name: "aster-interactions",
	id: "3f4e41db-e71d-4ba7-b8c6-af7a5d221f06"
}

const PRODUCTION_KV_ID = "61cbbc3b87e843b4855b4e521e84aec3"

// Isolated resources for Worker Previews so testing on the dev branch cannot
// read or mutate production likes/comments/sessions.
const DEV_DB = {
	name: "aster-interactions-dev",
	id: "51d49a6f-8410-4fdf-b490-9e58e76a35c6"
}

const DEV_KV_ID = "74fef9e6b6234425900727d34c457d54"

export default defineConfig(({ isPreview }) => ({
	worker: {
		name: "aster",
		compatibilityDate: "2026-08-04",
		compatibilityFlags: ["nodejs_compat", "global_fetch_strictly_public"],
		workersDev: false,
		// Keep production off workers.dev, but allow Worker Preview URLs there.
		previewUrls: true,
		observability: {
			enabled: true
		},
		env: {
			DB: bindings.d1(isPreview ? DEV_DB : PRODUCTION_DB),
			SESSION: bindings.kv({ id: isPreview ? DEV_KV_ID : PRODUCTION_KV_ID }),
			// Production secrets stay production-only. Previews can run without
			// them (projects falls back to anonymous GitHub access); configure
			// preview-specific secrets in the dashboard if Keystatic/API access
			// is needed there.
			...(isPreview
				? {}
				: {
						GH_API: bindings.secret(),
						KEYSTATIC_GITHUB_CLIENT_ID: bindings.secret(),
						KEYSTATIC_GITHUB_CLIENT_SECRET: bindings.secret(),
						KEYSTATIC_SECRET: bindings.secret()
					})
		}
	}
}))
