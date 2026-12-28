'use client'

import { requestCall } from './live-call'

/** Starts a live call to a guardian who has the app. */
export function CallButton({ guardian, name }: { guardian: string; name: string }) {
  return <button type="button" className="btn btn-secondary btn-row" aria-label={`Call ${name}`} onClick={() => requestCall(name, guardian)}>Call</button>
}
