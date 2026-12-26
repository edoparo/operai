import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'
import { Loading, LoadFailure, PermissionDenied, Saved } from './LoadState'
import type { LoadFailureCopy } from './LoadState'

/**
 * The four states every page repeats: loading, forbidden (403), a failed load and the confirmation of the person's own
 * action. They hold no copy and no test id of their own: an app keeps a thin adapter that binds its strings, its
 * `data-testid` prefix and its own error helpers (`statusOf`, `errorMessage`). A page shows exactly one at a time.
 */
const meta = {
  title: 'Components/Feedback/LoadState',
  component: LoadFailure,
  tags: ['autodocs'],
  parameters: { controls: { disable: true } },
} satisfies Meta<typeof LoadFailure>
export default meta

type Story = StoryObj<typeof meta>

const copy: LoadFailureCopy = {
  title: 'Could not load',
  authUnavailableTitle: 'Authorization service unavailable',
  authUnavailableBody: 'Access could not be checked right now. Try again in a moment.',
  retry: 'Retry',
  permissionDenied: { title: 'No access to Items', body: 'Ask an administrator to grant you access.' },
}

const failure = { message: 'The items could not be loaded.', onRetry: fn(), copy }

/** Loading: a polite "Loading items…" line for screen readers and skeleton rows. */
export const LoadingState: Story = {
  name: 'Loading',
  args: { status: null, ...failure },
  render: () => (
    <div className="max-w-3xl">
      <Loading label="Loading items…" />
    </div>
  ),
}

/** 403: replaces the page, the heading takes focus, no Retry (a denial is not transient). */
export const Forbidden: Story = {
  name: 'PermissionDenied (403)',
  args: { status: 403, ...failure },
  render: () => (
    <PermissionDenied title="No access to Items">Ask an administrator to grant you access.</PermissionDenied>
  ),
}

/** `LoadFailure` with status 403 is the same panel. */
export const FailureForbidden: Story = {
  name: 'LoadFailure 403',
  args: { status: 403, ...failure },
}

/** 503 from an authorization-enforcing API: the warning banner titled for the authorization service, with Retry. */
export const FailureAuthUnavailable: Story = {
  name: 'LoadFailure 503',
  args: { status: 503, ...failure },
}

/** Any other failure, or none: the card's own sentence under a generic title, with Retry. */
export const FailureOther: Story = {
  name: 'LoadFailure other',
  args: { status: 500, ...failure },
}

/** The compact confirmation of the person's own action; it dismisses itself after three seconds or by its ×. */
export const SavedState: Story = {
  name: 'Saved',
  args: { status: null, ...failure },
  render: () => <Saved message="Item saved." onDismiss={fn()} dismissLabel="Dismiss" />,
}
