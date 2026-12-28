import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const alias = { '@': fileURLToPath(new URL('./src', import.meta.url)) }

export default defineConfig({
  test: {
    projects: [
      { resolve: { alias }, test: { name: 'unit', include: ['tests/unit/**/*.test.ts'] } },
      {
        resolve: { alias },
        // These run against the project's own Supabase database and remove what they add.
        test: { name: 'db', include: ['tests/db/**/*.test.ts'], setupFiles: ['tests/db/env.ts'], testTimeout: 20_000, hookTimeout: 40_000 },
      },
    ],
  },
})
