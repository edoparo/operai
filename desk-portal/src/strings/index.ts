/**
 * Every user-facing string of the portal, in English and Italian (AC-8.1). One file per namespace beside this one,
 * aggregated here; components read them with `useStrings()` and never inline copy (strings.test.ts and
 * lib/noHardcodedStrings.test.ts hold both).
 *
 * Unlike the suite's apps, the catalog is NOT chosen once with `selectStrings`: the guest switches language in
 * place, without a reload that would lose what they typed (design § US-8).
 */
import type { Locale } from '@operai/ui'
import { frame } from './frame'
import { states } from './states'

/** The English catalog: the reference every other language is checked against. */
export const en = {
  frame: frame.en,
  states: states.en,
}

export type Strings = typeof en

/** Typed as the English, so a missing key does not compile. */
export const it: Strings = {
  frame: frame.it,
  states: states.it,
}

export const catalogs: Record<Locale, Strings> = { en, it }
