/**
 * @vitest-environment jsdom
 *
 * AccountSwitch (design F7, a11y plan): "one polite status says which account is shown after a CHANGE (never on first render)".
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AccountSwitch from './AccountSwitch'
import { accountView } from '../test-support/fakeApi'
import { strings } from '../strings'

afterEach(cleanup)

const accounts = [accountView({ id: 'a1', username: 'one' }), accountView({ id: 'a2', username: 'two' })]

describe('AccountSwitch', () => {
  it('says nothing on first render, and names the account after a change', async () => {
    const onChoose = vi.fn()
    render(<AccountSwitch accounts={accounts} chosenId="a1" onChoose={onChoose} />)
    expect(screen.getByTestId('social-account-status').textContent).toBe('')
    await userEvent.selectOptions(screen.getByTestId('social-account-switch'), 'a2')
    expect(onChoose).toHaveBeenCalledWith('a2')
    expect(screen.getByTestId('social-account-status').textContent).toBe(strings.metrics.account.showing('@two'))
  })

  it('offers no picker for fewer than two accounts', () => {
    render(<AccountSwitch accounts={accounts.slice(0, 1)} chosenId="a1" onChoose={vi.fn()} />)
    expect(screen.queryByTestId('social-account-switch')).toBeNull()
  })

  it('ignores a value that is none of its accounts: nothing is chosen, nothing is announced', () => {
    const onChoose = vi.fn()
    render(<AccountSwitch accounts={accounts} chosenId="a1" onChoose={onChoose} />)
    const select = screen.getByTestId('social-account-switch') as HTMLSelectElement
    const option = document.createElement('option')
    option.value = 'gone'
    select.append(option)
    const failures: unknown[] = []
    const record = (event: ErrorEvent) => {
      event.preventDefault()
      failures.push(event.error)
    }
    window.addEventListener('error', record)
    fireEvent.change(select, { target: { value: 'gone' } })
    window.removeEventListener('error', record)
    expect(failures).toEqual([])
    expect(onChoose).not.toHaveBeenCalled()
    expect(screen.getByTestId('social-account-status').textContent).toBe('')
  })
})
