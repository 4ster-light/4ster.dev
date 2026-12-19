import path from "node:path"
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin"
import { defineConfig } from "vitest/config"

const migrations = await readD1Migrations(
	path.join(import.meta.dirname, "migrations")
)

// The unit tests don't use the Worker secrets, but the plugin warns when
// bindings declared in cloudflare.config.ts have no local values.
for (const key of [
	"GH_API",
	"KEYSTATIC_GITHUB_CLIENT_ID",
	"KEYSTATIC_GITHUB_CLIENT_SECRET",
	"KEYSTATIC_SECRET"
]) {
	process.env[key] ??= "test"
}

export default defineConfig({
	plugins: [
		cloudflareTest({
			config: true,
			miniflare: {
				bindings: { TEST_MIGRATIONS: migrations }
			}
		})
	],
	test: {
		include: ["tests/unit/**/*.test.ts"],
		setupFiles: ["./tests/unit/setup.ts"]
	}
})
