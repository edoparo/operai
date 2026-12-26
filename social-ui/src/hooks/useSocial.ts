import { createContext, useContext } from 'react'
import type { Me } from '../lib/meApi'
import type { AccountView } from '../lib/types'

/**
 * What the frame (`SocialShell`) shares with every page (design F1): the person's rights as `/v1/me` states them, the
 * accounts as `GET /v1/accounts` lists them (the server's order), and a way to read the accounts, or the rights, again after a
 * write or a connect. A page is only ever rendered with a loaded value, so neither member is nullable.
 */
export interface SocialContextValue {
  me: Me
  accounts: readonly AccountView[]
  /** Reads `GET /v1/accounts` again. The loaded list stays on screen until the new answer arrives. */
  reloadAccounts: () => void
  /** Reads `GET /v1/me` again, after a write answered 403: the controls the person lost then leave the page (design S1). */
  reloadMe: () => void
}

export const SocialContext = createContext<SocialContextValue | null>(null)

/** The frame's shared state. Throws outside `SocialShell`: a page that renders without its frame is a programming error. */
export function useSocial(): SocialContextValue {
  const value = useContext(SocialContext)
  if (value === null) throw new Error('useSocial must be used inside SocialShell')
  return value
}
