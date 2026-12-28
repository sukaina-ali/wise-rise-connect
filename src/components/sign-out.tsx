import { signOut } from '@/app/login/actions'

export function SignOut() {
  return <form action={signOut}><button className="btn btn-secondary btn-small">Sign out</button></form>
}
