/** The name a screen puts on the browser tab and the focus it takes when the guest moves to it. */
import { useEffect, type RefObject } from 'react'
import { useStrings } from './localeContext'

/** The screen shown last, so that the first one a page load shows leaves the focus where the browser put it. */
let lastScreen: string | null = null

export const forgetScreens = () => {
  lastScreen = null
}

/** A route change focuses the new screen's heading (design § Accessibility). `screen` names what is shown. */
export function useScreenFocus(screen: string, heading?: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const previous = lastScreen
    lastScreen = screen
    if (previous !== null && previous !== screen) heading?.current?.focus()
  }, [screen, heading])
}

/** Tab titles hold no personal data and no ticket text: only the kind of screen. */
export function useTabTitle(screen: string | null): void {
  const { product } = useStrings().frame
  useEffect(() => {
    document.title = screen ? `${screen} · ${product}` : product
    return () => {
      document.title = product
    }
  }, [screen, product])
}
