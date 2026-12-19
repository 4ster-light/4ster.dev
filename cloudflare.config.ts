import { bindings, defineConfig } from "cf/config"

export default defineConfig({
	worker: {
		name: "aster",
		compatibilityDate: "2026-08-04",
		compatibilityFlags: ["nodejs_compat", "global_fetch_strictly_public"],
		workersDev: false,
		previewUrls: false,
		observability: {
			enabled: true
		},
		env: {
			DB: bindings.d1({
				name: "aster-interactions",
				id: "3f4e41db-e71d-4ba7-b8c6-af7a5d221f06"
			}),
			SESSION: bindings.kv({}),
			GH_API: bindings.secret(),
			KEYSTATIC_GITHUB_CLIENT_ID: bindings.secret(),
			KEYSTATIC_GITHUB_CLIENT_SECRET: bindings.secret(),
			KEYSTATIC_SECRET: bindings.secret()
		}
	}
})
