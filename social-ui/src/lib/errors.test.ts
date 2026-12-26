import { describe, expect, it } from 'vitest'
import { ApiError } from './api'
import { codeOf, errorMessage, statusOf } from './errors'
import { strings } from '../strings'

const problem = (init: { status: number; code?: string; detail?: string }) =>
  new ApiError({ title: 'Problem', ...init })

describe('statusOf / codeOf', () => {
  it('read the status and the Problem code of an ApiError, and nothing of anything else', () => {
    expect(statusOf(problem({ status: 503, code: 'authz_unavailable' }))).toBe(503)
    expect(codeOf(problem({ status: 503, code: 'authz_unavailable' }))).toBe('authz_unavailable')
    expect(codeOf(problem({ status: 500 }))).toBeNull()
    expect(statusOf(new TypeError('Failed to fetch'))).toBeNull()
    expect(codeOf(new TypeError('Failed to fetch'))).toBeNull()
    expect(statusOf('boom')).toBeNull()
  })
})

describe('errorMessage (AC-8.10, AC-10.2)', () => {
  it('is the catalog sentence of the Problem code, never the server detail', () => {
    const error = problem({ status: 404, code: 'not_found', detail: 'Account acc_42 does not exist' })
    expect(errorMessage(error)).toBe(strings.problem['not_found'])
    expect(errorMessage(error)).not.toContain('acc_42')
  })

  it('is the generic sentence for a code this build does not know, or for no code, and never the detail', () => {
    expect(errorMessage(problem({ status: 418, code: 'teapot', detail: 'Short and stout' }))).toBe(
      strings.common.unknownError,
    )
    expect(errorMessage(problem({ status: 500, detail: 'stack trace here' }))).toBe(strings.common.unknownError)
  })

  it('is the network sentence for a failure that never reached the server', () => {
    expect(errorMessage(new TypeError('Failed to fetch'))).toBe(strings.common.networkError)
  })

  it('does not read a code that is an Object.prototype member as a catalog key', () => {
    expect(errorMessage(problem({ status: 400, code: 'constructor' }))).toBe(strings.common.unknownError)
    expect(errorMessage(problem({ status: 400, code: '__proto__' }))).toBe(strings.common.unknownError)
  })
})
