import { Button, type Locale } from '@operai/ui'
import { useRef, type ReactNode } from 'react'
import { privacyNoticeUrl } from '../config'
import { useLocale, useStrings } from '../lib/localeContext'

const MAIN_ID = 'portal-main'

/**
 * PortalFrame — what every page and state of the portal stands in (AC-3.11): the name, the language button, the one
 * `<main>` and the link to the privacy notice. No Operai chrome and no link into Operai (AC-3.10). The column is
 * the library's narrow one everywhere, so the width never jumps between screens.
 */
export function PortalFrame({ children }: { children: ReactNode }) {
  const { locale, setLocale } = useLocale()
  const t = useStrings().frame
  const main = useRef<HTMLElement>(null)
  const other: Locale = locale === 'en' ? 'it' : 'en'

  return (
    <div className="flex min-h-full flex-col">
      <a
        href={`#${MAIN_ID}`}
        className="link sr-only focus:not-sr-only focus:px-6 focus:py-2"
        onClick={(event) => {
          // Focus alone: no history entry, the address stays the router's.
          event.preventDefault()
          main.current?.focus()
        }}
      >
        {t.skipToContent}
      </a>
      <header className="border-b border-rule bg-ink-soft">
        <div className="tool-width-narrow">
          <div className="tool-container flex flex-wrap items-center justify-between gap-3 py-3">
            <span className="font-disp text-base font-bold text-text">{t.product}</span>
            <Button variant="ghost" size="sm" lang={other} onClick={() => setLocale(other)}>
              {t.otherLanguage}
            </Button>
          </div>
        </div>
      </header>
      <main id={MAIN_ID} ref={main} tabIndex={-1} className="flex-1 focus:outline-none">
        {children}
      </main>
      <footer className="border-t border-rule">
        <div className="tool-width-narrow">
          <div className="tool-container py-4 text-xs">
            <a className="link inline-block py-1" href={privacyNoticeUrl()} target="_blank" rel="noreferrer">
              {t.privacyNotice} <span className="visually-hidden">{t.opensInNewTab}</span>
            </a>
          </div>
        </div>
      </footer>
    </div>
  )
}
