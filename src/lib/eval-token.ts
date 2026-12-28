import 'server-only'
import { timingSafeEqual } from 'node:crypto'

/** Whether a request carries EVAL_TOKEN. Nothing is allowed when the token is not set. */
export function hasEvalToken(request: Request) {
  const expected = Buffer.from(process.env.EVAL_TOKEN ?? '')
  const given = Buffer.from(request.headers.get('authorization')?.replace(/^Bearer /, '') ?? request.headers.get('x-eval-token') ?? '')
  return expected.length > 0 && expected.length === given.length && timingSafeEqual(expected, given)
}
