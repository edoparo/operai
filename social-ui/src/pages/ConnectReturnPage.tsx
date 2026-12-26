import { useEffect, useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { Spinner, StatePanel, buttonClassName } from '@operai/ui'
import { useSocial } from '../hooks/useSocial'
import { setFlash } from '../lib/flash'
import { clearReturnQuery, completeOnce, parseReturnQuery, takeReturnQuery } from '../lib/returnQuery'
import type { Refusal } from '../lib/returnQuery'
import { strings } from '../strings'

const t = strings.return

/** The invalid-link panel, shown at once and with no request when the address carries no usable return (design F4 step 2). */
const INVALID: Refusal = { kind: 'invalid' }

/** The title and the one sentence of a refusal (design F4's table). `mismatch` names the account only when the server gave a usable name. */
function panelText(refusal: Refusal): { title: string; body: string } {
  if (refusal.kind === 'mismatch') {
    return {
      title: t.mismatch.title,
      body: refusal.expectedUsername !== undefined ? t.mismatch.body(refusal.expectedUsername) : t.mismatch.bodyNoName,
    }
  }
  return t[refusal.kind]
}

/**
 * ConnectReturnPage — where Instagram sends the browser back (`/social/connect/instagram`, design F4, S2; AC-2.2, AC-2.4 to AC-2.8,
 * ADR 20261222-a-third-party-account-is-connected-through-its-oauth-flow-completed-by-the-signed-in-person-…). It is not a tab.
 *
 *   1. The address's query (`code`/`state`, or `error`/`error_reason`/`state`) is read ONCE and removed with `history.replaceState`
 *      BEFORE anything is sent, so the back button, a reload and a copied link never hold it. Nothing of it is printed, logged or
 *      stored (AC-2.8); a reload lands on the invalid-link panel, by design.
 *   2. No usable return → the invalid-link panel at once, and no request.
 *   3. Otherwise ONE `POST /v1/connections/complete` per state (strict mode and a remount get the same answer: a state is
 *      single-use, a second call would report a failure for a connection that worked), with the signed-in person's Bearer JWT.
 *   4. Success → the in-memory flash, the account list read again, and `replace` to Accounts, which shows the confirmation.
 *   5. Any refusal → an alert panel with a title, one sentence, the reason code in monospace and **Back to Accounts**. Nothing was
 *      stored in any of them. There is no Retry: the state is already consumed.
 *
 * `account_mismatch`'s `expectedUsername` comes from the problem body, never the address, and is printed as text only when it looks
 * like an Instagram username (R-D19).
 */
export default function ConnectReturnPage() {
  const { reloadAccounts } = useSocial()
  const navigate = useNavigate()
  // Held from the first render: by the effect the address has already been rewritten.
  const [request] = useState(() => parseReturnQuery(takeReturnQuery()))
  const [refusal, setRefusal] = useState<Refusal | null>(null)

  useEffect(() => {
    clearReturnQuery()
    if (request === null) return
    let cancelled = false
    void completeOnce(request).then((result) => {
      if (cancelled) return
      if (!result.ok) {
        setRefusal(result.refusal)
        // "Could not confirm": the connection may have been made, so Accounts must read its list again to show it.
        if (result.refusal.kind === 'unconfirmed') reloadAccounts()
        return
      }
      setFlash(result.completed)
      reloadAccounts()
      void navigate({ to: '/accounts', replace: true })
    })
    return () => {
      cancelled = true
    }
  }, [request, reloadAccounts, navigate])

  const shown = request === null ? INVALID : refusal

  return (
    <section aria-labelledby="social-return-heading" data-testid="social-return-page">
      {shown === null ? (
        <StatePanel
          role="status"
          headingLevel={2}
          title={t.loading.title}
          titleId="social-return-heading"
          testId="social-return-loading"
        >
          <p className="flex items-center justify-center gap-2">
            <Spinner />
            <span>{t.loading.body}</span>
          </p>
        </StatePanel>
      ) : (
        <StatePanel
          role="alert"
          focusOnMount
          headingLevel={2}
          title={panelText(shown).title}
          titleId="social-return-heading"
          testId={`social-return-${shown.kind}`}
          headingTestId="social-return-heading"
          action={
            <Link to="/accounts" className={buttonClassName({ variant: 'secondary' })} data-testid="social-return-back">
              {strings.common.back}
            </Link>
          }
        >
          <p>{panelText(shown).body}</p>
          {shown.code !== undefined && (
            <p className="mt-2 text-sm">
              <span className="text-soft">{t.code}</span>{' '}
              <code className="font-mono" data-testid="social-return-code">
                {shown.code}
              </code>
            </p>
          )}
        </StatePanel>
      )}
    </section>
  )
}
