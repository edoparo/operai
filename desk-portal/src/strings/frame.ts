/** The frame every page stands in (design § Portal frame). */
const en = {
  /** The product's name, not translated (AC-3.11). */
  product: 'Service desk by wellD',
  skipToContent: 'Skip to content',
  privacyNotice: 'Privacy notice',
  opensInNewTab: '(opens in a new tab)',
  /** The language button names the OTHER language, in that language. */
  otherLanguage: 'Italiano',
  changeDesk: 'Change desk',
  changeDeskCurrent: (name: string) => `Change desk, current: ${name}`,
  signOut: 'Sign out',
  signingOut: 'Signing out…',
  signOutFailed: 'You are still signed in: signing out failed. Try again.',
}

const it: typeof en = {
  product: 'Service desk by wellD',
  skipToContent: 'Vai al contenuto',
  privacyNotice: 'Informativa sulla privacy',
  opensInNewTab: '(si apre in una nuova scheda)',
  otherLanguage: 'English',
  changeDesk: 'Cambia desk',
  changeDeskCurrent: (name) => `Cambia desk, attuale: ${name}`,
  signOut: 'Esci',
  signingOut: 'Uscita…',
  signOutFailed: 'Sei ancora connesso: l’uscita non è riuscita. Riprova.',
}

export const frame = { en, it }
