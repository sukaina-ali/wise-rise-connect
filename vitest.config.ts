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
        test: { name: 'db', include: ['tests/db/**/*.test.ts'], exclude: ['tests/db/rls.test.ts'], sequence: { groupOrder: 1 }, setupFiles: ['tests/db/env.ts'], testTimeout: 20_000, hookTimeout: 40_000 },
      },
      {
        resolve: { alias },
        // Runs after the others: it reads any audit row, and the others add and remove whole test schools.
        test: { name: 'db-rules', include: ['tests/db/rls.test.ts'], sequence: { groupOrder: 2 }, setupFiles: ['tests/db/env.ts'], testTimeout: 20_000, hookTimeout: 40_000 },
      },
    ],
  },
})
