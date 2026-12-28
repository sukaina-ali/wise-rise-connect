// Waits until the live site runs the commit that was just pushed.
import { execSync } from 'node:child_process'
const want = execSync('git rev-parse HEAD').toString().slice(0, 7)
const start = Date.now()
while (Date.now() - start < 110_000) {
  const seen = await fetch('https://wise-rise-connect.vercel.app/api/health', {
    headers: { 'x-eval-token': process.env.EVAL_TOKEN ?? '' },
  }).then((r) => r.json()).then((j) => j.version).catch(() => null)
  if (seen === want) {
    console.log(`[live] ${want} after ${Math.round((Date.now() - start) / 1000)}s`)
    process.exit(0)
  }
  await new Promise((r) => setTimeout(r, 4000))
}
console.error(`[live] ${want} is not live after 110s`)
process.exit(1)
