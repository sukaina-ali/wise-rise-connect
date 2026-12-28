import { execSync } from 'node:child_process'
import { test } from '@playwright/test'

test('load fresh demo data', () => { execSync('npm run -s db:seed', { stdio: 'inherit' }) })
