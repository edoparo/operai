/** An answer about tickets that is not the plan's is a failed read, never an empty desk or another ticket. */
import { expect, it } from 'vitest'
import { ticket } from '../test-support/tickets'
import { readFileUrl, readTicket, readTicketPage } from './tickets'

it.each([
  ['a list', () => readTicketPage({})],
  ['a ticket', () => readTicket({ ...ticket(), title: 7 }, 'tk-1')],
  ['a file address', () => readFileUrl({ url: 'data:text/html,x' })],
])('fails %s that cannot be read as an invalid response', (_name, read) => {
  expect(read).toThrow(expect.objectContaining({ name: 'ApiError', code: 'invalid_response' }))
})
