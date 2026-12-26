import { useEffect, useState } from 'react'
import { isInstagramAuthorizeUrl, startConnection } from '../lib/connectionsApi'
import type { ConnectTarget } from '../lib/connectionsApi'
import { navigateTo } from '../lib/navigate'
import { writeFailure } from '../lib/writeFailure'
import { strings } from '../strings'

/**
 * The start of a connect or a reconnect, shared by their two dialogs (design F3, F5; AC-2.1): `POST /v1/connections`, then a
 * top-level navigation to the `authorizeUrl` the server built, once it is exactly Instagram's authorization page (anything else is a
 * generic error and the browser stays: the URL is the server's, never the client's, and is vetted all the same).
 *
 * After the navigation starts the dialog stays busy: the page is about to go away. Coming back with Back (the browser restores the
 * page from its cache) fires `pageshow` with `persisted`, which ends the busy state so the dialog is usable again.
 */
export function useConnectStart(effects: { onStale: () => void; onForbidden: () => void }) {
  const { onStale, onForbidden } = effects
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) setBusy(false)
    }
    window.addEventListener('pageshow', restored)
    return () => window.removeEventListener('pageshow', restored)
  }, [])

  const start = async (target: ConnectTarget) => {
    setBusy(true)
    setError(null)
    try {
      const { authorizeUrl } = await startConnection(target)
      if (!isInstagramAuthorizeUrl(authorizeUrl)) {
        setBusy(false)
        setError(strings.common.unknownError)
        return
      }
      navigateTo(authorizeUrl)
    } catch (failure) {
      setBusy(false)
      const { message, stale, forbidden } = writeFailure(failure)
      setError(message)
      if (stale) onStale()
      if (forbidden) onForbidden()
    }
  }

  return { busy, error, start }
}
