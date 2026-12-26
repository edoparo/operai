/**
 * writeFailure (design S1, F2, F9; AC-8.9, AC-8.10, AC-10.2; specs/20261222-postforge QE pass at a0ae8038): how a refused write reads in a
 * dialog. The verdict (stale / forbidden / plain) decides whether the page reloads behind the dialog and whether the controls leave.
 */
import { describe, expect, it } from 'vitest'
import { ApiError } from './api'
import { writeFailure } from './writeFailure'
import { strings } from '../strings'

const problem = (status: number, code?: string): ApiError =>
  new ApiError({ status, title: 'x', ...(code === undefined ? {} : { code }), detail: 'SECRET-DETAIL' })

describe('writeFailure', () => {
  it('a 403 is "forbidden": the permission sentence, the controls must leave, nothing to reload', () => {
    expect(writeFailure(problem(403, 'account_manage_required'))).toEqual({
      message: strings.accounts.noPermission,
      stale: false,
      forbidden: true,
    })
  })

  it('a 428 and a version_conflict are stale and read as "changed by someone else" whatever else they carry', () => {
    expect(writeFailure(problem(428))).toEqual({ message: strings.brands.conflict, stale: true, forbidden: false })
    expect(writeFailure(problem(409, 'version_conflict'))).toEqual({
      message: strings.brands.conflict,
      stale: true,
      forbidden: false,
    })
    // a 409 with ANOTHER code is not "changed by someone else"
    expect(writeFailure(problem(409, 'brand_name_taken')).stale).toBe(false)
  })

  it.each(['precondition_required', 'brand_not_found', 'brand_archived', 'account_not_found'])(
    'the record-moved code %s is stale (the list reloads) and keeps its own catalog sentence, not the conflict one',
    (code) => {
      const failure = writeFailure(problem(code === 'precondition_required' ? 428 : 422, code))
      expect(failure.stale).toBe(true)
      expect(failure.forbidden).toBe(false)
    },
  )

  it("brand_archived / brand_not_found / account_not_found are stale with the CODE's sentence (a 404 and a 422 alike)", () => {
    for (const code of ['brand_archived', 'brand_not_found', 'account_not_found']) {
      const failure = writeFailure(problem(code === 'brand_archived' ? 422 : 404, code))
      expect(failure).toMatchObject({ stale: true, forbidden: false })
      expect(failure.message).not.toBe(strings.brands.conflict)
      expect(failure.message).not.toBe(strings.accounts.noPermission)
    }
  })

  it('any other problem is plain: its catalog sentence or the generic one, never the detail, and no reload', () => {
    const failure = writeFailure(problem(500, 'internal_error'))
    expect(failure).toMatchObject({ stale: false, forbidden: false })
    expect(failure.message).not.toContain('SECRET-DETAIL')
    expect(writeFailure(problem(422)).message).toBe(strings.common.unknownError)
  })

  it('a failure that never reached the server says so and is neither stale nor forbidden', () => {
    expect(writeFailure(new TypeError('Failed to fetch'))).toEqual({
      message: strings.common.networkError,
      stale: false,
      forbidden: false,
    })
  })
})

describe('writeFailure, a thrown value of any shape', () => {
  it.each([null, undefined, 'boom', 7])(
    'reads %j as a failure that never reached the server, without throwing',
    (thrown) => {
      expect(writeFailure(thrown)).toEqual({ message: strings.common.networkError, stale: false, forbidden: false })
    },
  )
})
