/**
 * strings — every user-facing string of social-ui, in English and Italian (AC-10.1).
 *
 * Convention (design § Copy keys; the `strings.ts` rule of operai-ui/docs/design-system.md § Copy): one catalog per
 * language, `en` first and `it: typeof en` so a missing key does not compile, and
 * `strings = selectStrings({ en, it })`, resolved once by @operai/ui. A sentence with a value in it is a FUNCTION,
 * because word order around the value differs between the languages. Sentence case; Italian in the impersonal form the
 * suite already uses ("Impossibile…", "Chiedere a…"). `strings.test.ts` checks `catalogGaps(en, it)` is `[]` and that
 * every key of design § Copy keys that this scaffold owns is present; `lib/noHardcodedStrings.test.ts` scans every `.tsx`
 * under `src/` for inline copy. Dates and numbers come from the `@operai/ui` formatters (AC-10.3), never from a catalog.
 *
 * "Postforge" is a proper noun, the same in both catalogs.
 *
 * T14 holds the frame: the title, the tabs, the page-state ladder, the not-found panel, the two page headings and the
 * `problem.*` sentence of every code social-api can return today. The Accounts and OAuth-return task (T15) added `accounts`,
 * `brands`, `connect`, `reconnect`, `disconnect`, `changeBrand`, `flash`, `token`, `return`, `runs.outcome` and `runError`; the
 * Metrics page (T16) added `metrics`, `kpi`, `period`, `filter`, `table`, `type`, `mark`, `diag` and `sync` (their own file,
 * `strings/metrics.ts`, spread in below: this file had passed 500 lines) and the `runs.*` of the Recent runs drawer; the detail
 * task (T17) appends its own namespace and adds the cross-package check that every code of `social-api/src/lib/problemCodes.ts`
 * has a sentence here (AC-10.2).
 */
import { selectStrings } from '@operai/ui'
import { detailEn, detailIt } from './strings/detail'
import { metricsEn, metricsIt } from './strings/metrics'

/** The English catalog: the reference every other language is checked against. */
export const en = {
  appTitle: 'Postforge',
  nav: {
    landmark: 'Postforge sections',
    metrics: 'Metrics',
    accounts: 'Accounts',
    loading: 'Loading Postforge…',
  },
  common: {
    dismiss: 'Dismiss',
    retry: 'Retry',
    cancel: 'Cancel',
    close: 'Close',
    back: 'Back to Accounts',
    denied: {
      heading: 'No access to Postforge',
      body: 'Ask an administrator to give you access.',
    },
    authUnavailable: {
      heading: 'Authorization service unavailable',
      body: 'We cannot verify your access right now. Nothing was changed.',
    },
    // The third rung of the failure ladder: the banner's title, then the sentence for a failed page.
    loadErrorTitle: 'Could not load',
    loadError: 'Could not load this page.',
    unknownError: 'Something went wrong. Try again.',
    networkError: 'The server could not be reached. Check your connection and try again.',
    notMeasured: 'Not measured',
    dash: '–',
    opensNewTab: '(opens in a new tab)',
    accessChanged: 'Your access changed.',
    notFound: {
      heading: 'Page not found',
      body: 'This page does not exist in Postforge.',
      link: 'Go to Metrics',
    },
  },
  // The Metrics page (T16): `metrics`, `kpi`, `period`, `filter`, `table`, `type`, `mark`, `diag`, `sync` (strings/metrics.ts).
  ...metricsEn,
  // The media detail drawer (T17): `detail` (strings/detail.ts).
  ...detailEn,
  accounts: {
    heading: 'Accounts',
    empty: {
      title: 'No accounts yet',
      noBrand: 'Create a brand, then connect its Instagram account to start collecting metrics.',
      hasBrand: 'Connect an Instagram account to start collecting metrics.',
      other: 'An account manager connects Instagram accounts. Ask one to connect yours.',
    },
    fact: {
      platform: 'Platform',
      brand: 'Brand',
      token: 'Token',
      expires: 'Expires',
      refreshed: 'Last refresh',
      lastError: 'Last error',
      lastSync: 'Last sync',
    },
    platform: { instagram: 'Instagram' },
    handle: (username: string) => `@${username}`,
    archivedBrand: 'Archived',
    neverSynced: 'Not synced yet',
    connect: 'Connect Instagram',
    reconnect: 'Reconnect',
    changeBrand: 'Change brand',
    disconnect: 'Disconnect',
    reconnectAria: (account: string) => `Reconnect ${account}`,
    changeBrandAria: (account: string) => `Change brand of ${account}`,
    disconnectAria: (account: string) => `Disconnect ${account}`,
    notConfigured:
      'Connecting Instagram is not set up in this environment. Ask an administrator to add the Meta app credentials.',
    noPermission: 'You no longer have permission to manage accounts.',
  },
  runs: {
    outcome: { running: 'Running', ok: 'Completed', failed: 'Failed', interrupted: 'Interrupted' },
    // The Recent runs drawer of the Metrics page (T16, design S5, F9).
    open: 'Recent runs',
    title: (handle: string) => `Recent runs of ${handle}`,
    caption: 'Last 20 runs, newest first',
    empty: 'No runs yet',
    loading: 'Loading the runs…',
    loadError: 'Could not load the runs.',
    interruptedNote: 'The instance running it stopped.',
    col: {
      started: 'Started',
      trigger: 'Trigger',
      outcome: 'Outcome',
      duration: 'Duration',
      media: 'Media',
      stories: 'Stories',
      snapshots: 'Snapshots',
      skipped: 'Skipped',
      problem: 'Problem',
    },
    trigger: { scheduled: 'Scheduled', manual: 'Manual', import: 'Imported' },
  },
  // What an account's `lastErrorCode` (a run's error code) says, in a phrase. A code this build does not know shows its code only.
  runError: {
    token_invalid: 'Instagram rejected the access',
    refresh_failed: 'The access could not be renewed',
    credential_replaced: 'The access was replaced during the run',
    rate_limited: 'Instagram is limiting requests',
    instagram_unavailable: 'Instagram did not answer',
    run_timeout: 'The run took too long',
    account_disconnected: 'The account is disconnected',
    lease_lost: 'The run was stopped before it finished',
    internal: 'Something went wrong on our side',
    imported_failure: 'The imported run had failed',
  } as Record<string, string>,
  token: {
    state: { connected: 'Connected', expiring: 'Expiring', disconnected: 'Disconnected' },
    reason: {
      not_connected: 'Not connected',
      token_invalid: 'Instagram no longer accepts the access',
      token_expired: 'The access has expired',
      key_unavailable: 'The stored access can no longer be read',
      disconnected_by_user: 'Disconnected on purpose',
    },
    banner: {
      expiring: (account: string, date: string) =>
        `${account}: the access expires on ${date}. Syncs are not renewing it.`,
      disconnected: (account: string, why: string) => `${account} is disconnected: ${why}.`,
      lastError: (code: string) => `Last error: ${code}.`,
      askManager: 'Ask an account manager to reconnect it.',
      label: (account: string) => `Access state of ${account}`,
    },
  },
  brands: {
    title: 'Brands',
    caption: 'List of brands',
    name: 'Name',
    status: 'Status',
    actions: 'Actions',
    active: 'Active',
    archived: 'Archived',
    none: 'No brands yet.',
    new: 'New brand',
    rename: 'Rename',
    archive: 'Archive',
    saving: 'Saving…',
    create: 'Create',
    save: 'Save',
    loading: 'Loading brands…',
    renameAria: (name: string) => `Rename ${name}`,
    archiveAria: (name: string) => `Archive ${name}`,
    noActions: 'No actions available',
    nameLabel: 'Name',
    nameRequired: 'Enter a name.',
    nameTaken: 'A brand with this name already exists.',
    newTitle: 'New brand',
    renameTitle: (name: string) => `Rename ${name}`,
    archiveTitle: (name: string) => `Archive ${name}?`,
    archiveBody:
      'It will not be offered when connecting accounts. Its accounts and metrics stay visible. This cannot be undone in this version.',
    archiving: 'Archiving…',
    created: (name: string) => `Brand ${name} created.`,
    renamed: (name: string) => `Brand renamed to ${name}.`,
    archivedDone: (name: string) => `Brand ${name} archived.`,
    conflict: 'Changed by someone else. The list was reloaded; check and try again.',
    loadError: 'Could not load the brands.',
  },
  connect: {
    title: 'Connect Instagram',
    brand: 'Brand',
    noBrand: 'Create a brand in Accounts first.',
    noBrandLink: 'Go to Accounts',
    body: 'You will be sent to Instagram to sign in and allow two permissions: basic profile information and insights. Sign in with the Instagram account you want to connect. While the Meta app is in development mode, only accounts added as testers can connect.',
    submit: 'Continue to Instagram',
    busy: 'Opening Instagram…',
    understood: 'OK',
  },
  reconnect: {
    title: (account: string) => `Reconnect ${account}?`,
    body: (account: string) =>
      `You will be sent to Instagram. Sign in as ${account}; any other Instagram account is refused.`,
    confirm: 'Continue to Instagram',
  },
  disconnect: {
    title: (account: string) => `Disconnect ${account}?`,
    body: "Postforge stops syncing it and erases the stored access. Its history stays and you can reconnect later. Instagram keeps the access valid until it expires, up to 60 days, unless the account owner removes the app in Instagram's settings.",
    confirm: 'Disconnect',
    busy: 'Disconnecting…',
  },
  changeBrand: {
    title: (account: string) => `Change the brand of ${account}`,
    save: 'Save',
    saving: 'Saving…',
    archivedOption: (name: string) => `${name} (archived)`,
  },
  flash: {
    connected: (account: string, brand: string) => `Connected ${account} under ${brand}.`,
    reconnected: (account: string) => `Reconnected ${account}. Brand, history and settings are kept.`,
    already: (account: string, brand: string) =>
      `${account} was already connected. Its access was renewed and it keeps its brand ${brand} and its history. To change the brand use Change brand.`,
    disconnected: (account: string) => `Disconnected ${account}. Its history stays.`,
    brandChanged: (account: string, brand: string) => `${account} now belongs to ${brand}.`,
  },
  return: {
    loading: {
      title: 'Connecting your Instagram account…',
      body: 'This takes a few seconds. Do not close this page.',
    },
    code: 'Reason code:',
    cancelled: {
      title: 'Instagram account not connected',
      body: 'You cancelled or refused access at Instagram, so nothing was saved.',
    },
    refused: {
      title: 'Instagram refused the sign-in',
      body: 'Nothing was saved. While the Meta app is in development mode, only Instagram accounts added as testers can connect: the account may need to be added as a tester of the Meta app. Ask an administrator, then try again.',
    },
    invalid: {
      title: 'This sign-in link is not valid',
      body: 'It is unknown, older than 10 minutes, already used or started by someone else. Nothing was saved. Start again from Accounts.',
    },
    mismatch: {
      title: 'Wrong Instagram account',
      body: (username: string) =>
        `You signed in as a different Instagram account than the one you are reconnecting. Nothing changed. Try again and sign in as @${username}.`,
      bodyNoName:
        'You signed in as a different Instagram account than the one you are reconnecting. Nothing changed. Try again and sign in as the account you are reconnecting.',
    },
    scopeMissing: {
      title: 'Permissions missing',
      body: 'Instagram did not grant access to insights. Try again and allow both permissions.',
    },
    exchangeFailed: {
      title: 'Instagram did not complete the connection',
      body: 'Nothing was saved. Try again; if it keeps failing, tell an administrator the code below.',
    },
    unavailable: {
      title: 'Instagram is not available',
      body: 'Nothing was saved. Try again later.',
    },
    brandArchived: {
      title: 'The brand was archived',
      body: 'The brand was archived while you were connecting. Choose another brand and start again.',
    },
    noPermission: {
      title: 'No permission to connect accounts',
      body: 'Only account managers can connect accounts.',
    },
    authUnavailable: {
      title: 'Authorization service unavailable',
      body: 'We cannot verify your access right now. Nothing was changed.',
    },
    unconfirmed: {
      title: 'Could not confirm the result',
      body: 'Check Accounts to see whether the account was connected before you try again.',
    },
  },
  // A sentence per Problem `code` (AC-8.10, AC-10.2). The server's `detail` is English for operators and is never shown.
  problem: {
    unauthorized: 'Your session has ended. Sign in again.',
    forbidden: 'You do not have access to Postforge.',
    account_manage_required: 'Only account managers can do this.',
    authz_unavailable: 'We cannot verify your access right now. Nothing was changed.',
    invalid_request: 'The request was not valid. Reload the page and try again.',
    not_found: 'This item is not available. It may have been removed, or you may not have access to it.',
    payload_too_large: 'The request was too large.',
    internal_error: 'Something went wrong on our side. Try again later.',
    request_refused: 'The request was refused.',
    brand_name_taken: 'A brand with this name already exists.',
    brand_not_found: 'This brand is not available any more. The list was reloaded.',
    brand_archived: 'This brand was archived. Choose another brand.',
    account_not_found: 'This account is not available any more. The list was reloaded.',
    version_conflict: 'Changed by someone else. The list was reloaded; check and try again.',
    precondition_required: 'Changed by someone else. The list was reloaded; check and try again.',
    platform_not_supported: 'This platform cannot be connected.',
    oauth_not_configured: 'Connecting Instagram is not set up in this environment. Ask an administrator.',
    oauth_state_invalid: 'This sign-in link is not valid. Start again from Accounts.',
    connect_cancelled: 'Access was cancelled at Instagram, so nothing was saved.',
    instagram_refused: 'Instagram refused the sign-in. Nothing was saved.',
    account_mismatch: 'You signed in as a different Instagram account. Nothing changed.',
    scope_missing: 'Instagram did not grant access to insights. Try again and allow both permissions.',
    instagram_exchange_failed: 'Instagram did not complete the connection. Nothing was saved.',
    instagram_token_upgrade_failed: 'Instagram did not complete the connection. Nothing was saved.',
    instagram_unavailable: 'Instagram is not available. Try again later.',
    sync_in_progress: 'A sync is already running for this account.',
    sync_throttled: 'A sync was started a moment ago. Try again in a few minutes.',
    account_disconnected: 'The account is disconnected. Reconnect it to sync.',
    run_not_found: 'This sync run is not available any more.',
    media_not_found: 'This media is no longer available.',
    thumbnail_not_stored: 'There is no stored thumbnail for this media.',
    storage_unconfigured: 'Thumbnails are not set up in this environment.',
    invalid_cursor: 'The list position is no longer valid. Reload the page and try again.',
  } as Record<string, string>,
}

/** The Italian catalog; `typeof en` makes a missing key a compile error. */
export const it: typeof en = {
  appTitle: 'Postforge',
  nav: {
    landmark: 'Sezioni di Postforge',
    metrics: 'Metriche',
    accounts: 'Account',
    loading: 'Caricamento di Postforge…',
  },
  common: {
    dismiss: 'Chiudi avviso',
    retry: 'Riprova',
    cancel: 'Annulla',
    close: 'Chiudi',
    back: 'Torna agli account',
    denied: {
      heading: 'Nessun accesso a Postforge',
      body: "Chiedere a un amministratore di abilitare l'accesso.",
    },
    authUnavailable: {
      heading: 'Servizio di autorizzazione non disponibile',
      body: "Impossibile verificare l'accesso in questo momento. Nulla è stato modificato.",
    },
    loadErrorTitle: 'Impossibile caricare',
    loadError: 'Impossibile caricare la pagina.',
    unknownError: 'Qualcosa è andato storto. Riprovare.',
    networkError: 'Impossibile raggiungere il server. Controllare la connessione e riprovare.',
    notMeasured: 'Non misurato',
    dash: '–',
    opensNewTab: '(si apre in una nuova scheda)',
    accessChanged: "L'accesso è cambiato.",
    notFound: {
      heading: 'Pagina non trovata',
      body: 'Questa pagina non esiste in Postforge.',
      link: 'Vai alle metriche',
    },
  },
  ...metricsIt,
  ...detailIt,
  accounts: {
    heading: 'Account',
    empty: {
      title: 'Nessun account',
      noBrand: 'Creare un marchio, poi collegare il suo account Instagram per iniziare a raccogliere metriche.',
      hasBrand: 'Collegare un account Instagram per iniziare a raccogliere metriche.',
      other:
        'Gli account Instagram vengono collegati da chi gestisce gli account. Chiedere a una di queste persone di collegare il proprio.',
    },
    fact: {
      platform: 'Piattaforma',
      brand: 'Marchio',
      token: 'Accesso',
      expires: 'Scadenza',
      refreshed: 'Ultimo rinnovo',
      lastError: 'Ultimo errore',
      lastSync: 'Ultima sincronizzazione',
    },
    platform: { instagram: 'Instagram' },
    handle: (username: string) => `@${username}`,
    archivedBrand: 'Archiviato',
    neverSynced: 'Mai sincronizzato',
    connect: 'Collega Instagram',
    reconnect: 'Ricollega',
    changeBrand: 'Cambia marchio',
    disconnect: 'Scollega',
    reconnectAria: (account: string) => `Ricollega ${account}`,
    changeBrandAria: (account: string) => `Cambia marchio di ${account}`,
    disconnectAria: (account: string) => `Scollega ${account}`,
    notConfigured:
      "Il collegamento a Instagram non è configurato in questo ambiente. Chiedere a un amministratore di aggiungere le credenziali dell'app Meta.",
    noPermission: 'Non si ha più il permesso di gestire gli account.',
  },
  runs: {
    outcome: { running: 'In corso', ok: 'Completata', failed: 'Non riuscita', interrupted: 'Interrotta' },
    open: 'Esecuzioni recenti',
    title: (handle) => `Esecuzioni recenti di ${handle}`,
    caption: 'Ultime 20 esecuzioni, dalla più recente',
    empty: 'Nessuna esecuzione',
    loading: 'Caricamento delle esecuzioni…',
    loadError: 'Impossibile caricare le esecuzioni.',
    interruptedNote: "L'istanza che la eseguiva si è fermata.",
    col: {
      started: 'Avvio',
      trigger: 'Origine',
      outcome: 'Esito',
      duration: 'Durata',
      media: 'Contenuti',
      stories: 'Storie',
      snapshots: 'Misure',
      skipped: 'Saltati',
      problem: 'Problema',
    },
    trigger: { scheduled: 'Pianificata', manual: 'Manuale', import: 'Importata' },
  },
  runError: {
    token_invalid: "Instagram ha rifiutato l'accesso",
    refresh_failed: "Non è stato possibile rinnovare l'accesso",
    credential_replaced: "L'accesso è stato sostituito durante l'esecuzione",
    rate_limited: 'Instagram sta limitando le richieste',
    instagram_unavailable: 'Instagram non ha risposto',
    run_timeout: "L'esecuzione ha impiegato troppo tempo",
    account_disconnected: "L'account è scollegato",
    lease_lost: "L'esecuzione è stata fermata prima della fine",
    internal: 'Qualcosa è andato storto da parte nostra',
    imported_failure: "L'esecuzione importata era fallita",
  },
  token: {
    state: { connected: 'Collegato', expiring: 'In scadenza', disconnected: 'Scollegato' },
    reason: {
      not_connected: 'Non collegato',
      token_invalid: "Instagram non accetta più l'accesso",
      token_expired: "L'accesso è scaduto",
      key_unavailable: "L'accesso memorizzato non è più leggibile",
      disconnected_by_user: 'Scollegato di proposito',
    },
    banner: {
      expiring: (account: string, date: string) =>
        `${account}: l'accesso scade il ${date} e le sincronizzazioni non lo rinnovano.`,
      disconnected: (account: string, why: string) => `${account} è scollegato: ${why}.`,
      lastError: (code: string) => `Ultimo errore: ${code}.`,
      askManager: 'Chiedere a chi gestisce gli account di ricollegarlo.',
      label: (account: string) => `Stato dell'accesso di ${account}`,
    },
  },
  brands: {
    title: 'Marchi',
    caption: 'Elenco dei marchi',
    name: 'Nome',
    status: 'Stato',
    actions: 'Azioni',
    active: 'Attivo',
    archived: 'Archiviato',
    none: 'Nessun marchio.',
    new: 'Nuovo marchio',
    rename: 'Rinomina',
    archive: 'Archivia',
    saving: 'Salvataggio…',
    create: 'Crea',
    save: 'Salva',
    loading: 'Caricamento dei marchi…',
    renameAria: (name: string) => `Rinomina ${name}`,
    archiveAria: (name: string) => `Archivia ${name}`,
    noActions: 'Nessuna azione disponibile',
    nameLabel: 'Nome',
    nameRequired: 'Inserire un nome.',
    nameTaken: 'Esiste già un marchio con questo nome.',
    newTitle: 'Nuovo marchio',
    renameTitle: (name: string) => `Rinomina ${name}`,
    archiveTitle: (name: string) => `Archiviare ${name}?`,
    archiveBody:
      'Non sarà più proposto quando si collegano account. I suoi account e le metriche restano visibili. In questa versione non si può annullare.',
    archiving: 'Archiviazione…',
    created: (name: string) => `Marchio ${name} creato.`,
    renamed: (name: string) => `Marchio rinominato in ${name}.`,
    archivedDone: (name: string) => `Marchio ${name} archiviato.`,
    conflict: "Modificato da qualcun altro. L'elenco è stato ricaricato; controllare e riprovare.",
    loadError: 'Impossibile caricare i marchi.',
  },
  connect: {
    title: 'Collega Instagram',
    brand: 'Marchio',
    noBrand: 'Creare prima un marchio in Account.',
    noBrandLink: 'Vai agli account',
    body: "Si verrà inviati a Instagram per accedere e consentire due permessi: informazioni di base del profilo e statistiche. Accedere con l'account Instagram da collegare. Finché l'app Meta è in modalità sviluppo, possono collegarsi solo gli account aggiunti come tester.",
    submit: 'Continua su Instagram',
    busy: 'Apertura di Instagram…',
    understood: 'OK',
  },
  reconnect: {
    title: (account: string) => `Ricollegare ${account}?`,
    body: (account: string) =>
      `Si verrà inviati a Instagram. Accedere come ${account}; qualsiasi altro account Instagram viene rifiutato.`,
    confirm: 'Continua su Instagram',
  },
  disconnect: {
    title: (account: string) => `Scollegare ${account}?`,
    body: "Postforge smette di sincronizzarlo e cancella l'accesso memorizzato. Lo storico resta e si può ricollegare in seguito. Instagram mantiene valido l'accesso fino alla scadenza, al massimo 60 giorni, a meno che il titolare non rimuova l'app dalle impostazioni di Instagram.",
    confirm: 'Scollega',
    busy: 'Scollegamento…',
  },
  changeBrand: {
    title: (account: string) => `Cambia il marchio di ${account}`,
    save: 'Salva',
    saving: 'Salvataggio…',
    archivedOption: (name: string) => `${name} (archiviato)`,
  },
  flash: {
    connected: (account: string, brand: string) => `Collegato ${account} sotto ${brand}.`,
    reconnected: (account: string) => `Ricollegato ${account}. Marchio, storico e impostazioni restano.`,
    already: (account: string, brand: string) =>
      `${account} era già collegato. L'accesso è stato rinnovato e resta nel marchio ${brand} con il suo storico. Per cambiare marchio usare Cambia marchio.`,
    disconnected: (account: string) => `Scollegato ${account}. Lo storico resta.`,
    brandChanged: (account: string, brand: string) => `${account} ora appartiene a ${brand}.`,
  },
  return: {
    loading: {
      title: "Collegamento dell'account Instagram…",
      body: 'Servono pochi secondi. Non chiudere la pagina.',
    },
    code: 'Codice:',
    cancelled: {
      title: 'Account Instagram non collegato',
      body: "L'accesso è stato annullato o rifiutato su Instagram, quindi non è stato salvato nulla.",
    },
    refused: {
      title: "Instagram ha rifiutato l'accesso",
      body: "Non è stato salvato nulla. Finché l'app Meta è in modalità sviluppo, possono collegarsi solo gli account Instagram aggiunti come tester: potrebbe essere necessario aggiungere l'account come tester dell'app Meta. Chiedere a un amministratore, poi riprovare.",
    },
    invalid: {
      title: 'Questo link di accesso non è valido',
      body: 'È sconosciuto, più vecchio di 10 minuti, già usato o avviato da un altro utente. Non è stato salvato nulla. Ricominciare da Account.',
    },
    mismatch: {
      title: 'Account Instagram sbagliato',
      body: (username: string) =>
        `Si è acceduti con un account Instagram diverso da quello che si sta ricollegando. Nulla è cambiato. Riprovare accedendo come @${username}.`,
      bodyNoName:
        "Si è acceduti con un account Instagram diverso da quello che si sta ricollegando. Nulla è cambiato. Riprovare accedendo con l'account che si sta ricollegando.",
    },
    scopeMissing: {
      title: 'Permessi mancanti',
      body: "Instagram non ha concesso l'accesso alle statistiche. Riprovare e consentire entrambi i permessi.",
    },
    exchangeFailed: {
      title: 'Instagram non ha completato il collegamento',
      body: 'Non è stato salvato nulla. Riprovare; se continua a non riuscire, comunicare a un amministratore il codice qui sotto.',
    },
    unavailable: {
      title: 'Instagram non è disponibile',
      body: 'Non è stato salvato nulla. Riprovare più tardi.',
    },
    brandArchived: {
      title: 'Il marchio è stato archiviato',
      body: 'Il marchio è stato archiviato durante il collegamento. Scegliere un altro marchio e ricominciare.',
    },
    noPermission: {
      title: 'Nessun permesso per collegare account',
      body: 'Solo chi gestisce gli account può collegarli.',
    },
    authUnavailable: {
      title: 'Servizio di autorizzazione non disponibile',
      body: "Impossibile verificare l'accesso in questo momento. Nulla è stato modificato.",
    },
    unconfirmed: {
      title: "Impossibile confermare l'esito",
      body: "Controllare in Account se l'account è stato collegato prima di riprovare.",
    },
  },
  problem: {
    unauthorized: 'La sessione è terminata. Accedere di nuovo.',
    forbidden: 'Nessun accesso a Postforge.',
    account_manage_required: 'Solo chi gestisce gli account può farlo.',
    authz_unavailable: "Impossibile verificare l'accesso in questo momento. Nulla è stato modificato.",
    invalid_request: 'La richiesta non è valida. Ricaricare la pagina e riprovare.',
    not_found: "Questo elemento non è disponibile. Potrebbe essere stato rimosso, oppure l'accesso non è consentito.",
    payload_too_large: 'La richiesta è troppo grande.',
    internal_error: 'Qualcosa è andato storto da parte nostra. Riprovare più tardi.',
    request_refused: 'La richiesta è stata rifiutata.',
    brand_name_taken: 'Esiste già un marchio con questo nome.',
    brand_not_found: "Questo marchio non è più disponibile. L'elenco è stato ricaricato.",
    brand_archived: 'Questo marchio è stato archiviato. Scegliere un altro marchio.',
    account_not_found: "Questo account non è più disponibile. L'elenco è stato ricaricato.",
    version_conflict: "Modificato da qualcun altro. L'elenco è stato ricaricato; controllare e riprovare.",
    precondition_required: "Modificato da qualcun altro. L'elenco è stato ricaricato; controllare e riprovare.",
    platform_not_supported: 'Questa piattaforma non può essere collegata.',
    oauth_not_configured:
      'Il collegamento a Instagram non è configurato in questo ambiente. Chiedere a un amministratore.',
    oauth_state_invalid: 'Questo link di accesso non è valido. Ricominciare da Account.',
    connect_cancelled: "L'accesso è stato annullato su Instagram, quindi non è stato salvato nulla.",
    instagram_refused: "Instagram ha rifiutato l'accesso. Non è stato salvato nulla.",
    account_mismatch: 'Si è acceduti con un account Instagram diverso. Nulla è cambiato.',
    scope_missing: "Instagram non ha concesso l'accesso alle statistiche. Riprovare e consentire entrambi i permessi.",
    instagram_exchange_failed: 'Instagram non ha completato il collegamento. Non è stato salvato nulla.',
    instagram_token_upgrade_failed: 'Instagram non ha completato il collegamento. Non è stato salvato nulla.',
    instagram_unavailable: 'Instagram non è disponibile. Riprovare più tardi.',
    sync_in_progress: 'Una sincronizzazione di questo account è già in corso.',
    sync_throttled: 'Una sincronizzazione è appena partita. Riprovare tra qualche minuto.',
    account_disconnected: "L'account è scollegato. Ricollegarlo per sincronizzare.",
    run_not_found: 'Questa sincronizzazione non è più disponibile.',
    media_not_found: 'Questo contenuto non è più disponibile.',
    thumbnail_not_stored: "Non c'è un'anteprima salvata per questo contenuto.",
    storage_unconfigured: 'Le anteprime non sono configurate in questo ambiente.',
    invalid_cursor: "La posizione nell'elenco non è più valida. Ricaricare la pagina e riprovare.",
  },
}

/** The catalog for the person's language, resolved once by @operai/ui. */
export const strings = selectStrings({ en, it })
