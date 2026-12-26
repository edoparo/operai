/**
 * @vitest-environment jsdom
 *
 * BrandsCard's states (design S1, the common ladder; F2 "No brands yet"; AC-1.2). The card is rendered on its own so each state of
 * the brands read is shown without the page's other cards.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import BrandsCard from './BrandsCard'
import type { ResourceState } from '../hooks/useLoadedResource'
import type { BrandView } from '../lib/types'
import { ApiError } from '../lib/api'
import { brandView } from '../test-support/fakeApi'
import { strings } from '../strings'

afterEach(cleanup)

const show = (state: ResourceState<BrandView[]>) =>
  render(
    <BrandsCard
      state={state}
      canManage
      showNew
      onNew={vi.fn()}
      onRename={vi.fn()}
      onArchive={vi.fn()}
      onRetry={vi.fn()}
    />,
  )

describe('BrandsCard states', () => {
  it('a brands read the person may not make shows the permission-denied state in the card, with no table and no New brand', () => {
    show({ status: 'forbidden' })
    expect(screen.getByTestId('social-denied')).not.toBeNull()
    expect(screen.queryByTestId('social-brands-table')).toBeNull()
    expect(screen.queryByTestId('social-brand-new')).toBeNull()
  })

  it('an empty list says "No brands yet", not an empty table', () => {
    show({ status: 'loaded', data: [] })
    expect(screen.getByTestId('social-brands-empty').textContent).toContain(strings.brands.none)
    expect(screen.queryByTestId('social-brands-table')).toBeNull()
  })

  it('New brand is offered once the brands are known, and not while they load or after the read failed', () => {
    show({ status: 'loaded', data: [brandView()] })
    expect(screen.getByTestId('social-brand-new')).not.toBeNull()
    cleanup()
    show({ status: 'loading' })
    expect(screen.queryByTestId('social-brand-new')).toBeNull()
    cleanup()
    show({ status: 'error', error: new ApiError({ status: 500, title: 'x' }) })
    expect(screen.queryByTestId('social-brand-new')).toBeNull()
    expect(screen.getByRole('alert')).not.toBeNull()
  })
})
