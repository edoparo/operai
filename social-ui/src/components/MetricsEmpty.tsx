import { useState } from 'react'
import { Banner, StatePanel } from '@operai/ui'
import { useLoadedResource } from '../hooks/useLoadedResource'
import { getBrands } from '../lib/brandsApi'
import { strings } from '../strings'
import AccountsDialogsHost from './AccountsDialogsHost'
import InstagramButton, { NOT_CONFIGURED_ID } from './InstagramButton'

/**
 * MetricsEmpty — the Metrics page when no account is connected (design S3; AC-7.1). An `account:manage` holder gets **Connect
 * Instagram** (the same dialog as Accounts, with the brands read for it; with no brand yet the dialog says so and links to Accounts,
 * F3b) and, when Instagram is not set up here, the "not set up" note that describes the disabled button (AC-2.9). Everyone else gets
 * the explanation and no control.
 */
export default function MetricsEmpty({
  canManage,
  configured,
  onStale,
  onForbidden,
}: {
  canManage: boolean
  configured: boolean
  onStale: () => void
  onForbidden: () => void
}) {
  const brands = useLoadedResource(() => getBrands(), canManage)
  const [open, setOpen] = useState(false)

  return (
    <>
      {canManage && !configured && (
        <Banner
          tone="info"
          live="off"
          dismissible={false}
          id={NOT_CONFIGURED_ID}
          className="mb-3"
          data-testid="social-not-configured"
        >
          {strings.accounts.notConfigured}
        </Banner>
      )}
      <StatePanel
        title={strings.metrics.empty.title}
        testId="social-metrics-empty"
        action={
          canManage ? (
            <InstagramButton
              label={strings.accounts.connect}
              variant="primary"
              configured={configured}
              onOpen={() => setOpen(true)}
              testId="social-connect-instagram"
            />
          ) : undefined
        }
      >
        {canManage ? strings.metrics.empty.manager : strings.metrics.empty.other}
      </StatePanel>
      {canManage && open && brands.status === 'error' && (
        <Banner tone="warning" className="mt-3" onRetry={brands.reload} retryLabel={strings.common.retry}>
          {strings.metrics.brandsFailed}
        </Banner>
      )}
      {canManage && open && brands.status === 'loaded' && (
        <AccountsDialogsHost
          dialog={{ kind: 'connect' }}
          accounts={[]}
          brands={brands.data}
          onClose={() => setOpen(false)}
          onStale={() => {
            brands.reload()
            onStale()
          }}
          onForbidden={onForbidden}
          onDone={() => setOpen(false)}
        />
      )}
    </>
  )
}
