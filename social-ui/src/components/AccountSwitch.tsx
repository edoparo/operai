import { useState } from 'react'
import { Field, VisuallyHidden } from '@operai/ui'
import type { AccountView } from '../lib/types'
import { strings } from '../strings'

const t = strings.metrics.account

/**
 * AccountSwitch — the account picker of the Metrics page (design F7; AC-7.1): a labelled native `select` in the header, offered only
 * with two or more accounts, in the server's order (brand name, then username). The choice is written to the address by the page;
 * focus stays on the control, and one polite status says which account is shown after a CHANGE (never on first render).
 */
export default function AccountSwitch({
  accounts,
  chosenId,
  onChoose,
}: {
  accounts: readonly AccountView[]
  chosenId: string
  onChoose: (id: string) => void
}) {
  const [announced, setAnnounced] = useState<string | null>(null)
  if (accounts.length < 2) return null
  return (
    <div>
      <Field label={t.label}>
        {(control) => (
          <select
            {...control}
            value={chosenId}
            onChange={(event) => {
              const next = accounts.find((account) => account.id === event.target.value)
              if (next === undefined) return
              setAnnounced(strings.accounts.handle(next.username))
              onChoose(next.id)
            }}
            data-testid="social-account-switch"
          >
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {t.option(strings.accounts.handle(account.username), account.brand.name)}
              </option>
            ))}
          </select>
        )}
      </Field>
      <VisuallyHidden live data-testid="social-account-status">
        {announced !== null ? t.showing(announced) : ''}
      </VisuallyHidden>
    </div>
  )
}
