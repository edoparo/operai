/**
 * The Metrics page's copy (T16, design § Copy keys), English and Italian, split out of `strings.ts` (which had passed its own
 * "split near 500 lines" note). `strings.ts` spreads `metricsEn` and `metricsIt` into its two catalogs, so the app still has ONE
 * catalog per language, resolved once by `selectStrings`; this file only holds the namespaces `metrics`, `kpi`, `period`, `filter`,
 * `table`, `type`, `mark`, `diag` and `sync`. `metricsIt: typeof metricsEn` makes a missing Italian key a compile error.
 *
 * A sentence with a value in it is a function. Dates, times and numbers are passed in already formatted by the `@operai/ui`
 * formatters (AC-10.3); nothing here formats one. The diagnosis reasons and rules are typed `Record<…>`, so a reason or a rule
 * added to the contract without a sentence fails the typecheck (plan R-D19, R-D21).
 */
import type { DiagnosisRule, NotMeasuredReason } from '../lib/types'

export const metricsEn = {
  metrics: {
    heading: 'Metrics',
    mediaTitle: 'Media',
    loading: 'Loading metrics…',
    lead: (count: number, days: number) =>
      `${count === 1 ? '1 media item' : `${count} media`} in the last ${days} days`,
    account: {
      label: 'Account',
      option: (handle: string, brand: string) => `${handle} · ${brand}`,
      showing: (handle: string) => `Showing ${handle}`,
      unavailable: (handle: string) => `That account is not available. Showing ${handle}.`,
    },
    empty: {
      title: 'No Instagram account connected',
      manager: 'Connect an Instagram account to see how its posts perform.',
      other: 'An account manager connects Instagram accounts. Ask one to connect it.',
    },
    noData: {
      title: 'No measurements yet',
      body: 'The first sync starts within a few minutes of connecting. You can start it with Sync now.',
    },
    brandsFailed: 'Could not load the brands.',
  },
  kpi: {
    followers: 'Followers',
    views: 'Views, last 7 days',
    savesShares: 'Saves and shares, last 7 days',
    up: (change: string, date: string) => `Up ${change} since ${date}`,
    down: (change: string, date: string) => `Down ${change} since ${date}`,
    flat: (date: string) => `No change since ${date}`,
    trendLater: 'Trend available after 7 days',
    noMeasure: 'No measurement yet',
    fromMedia: (count: number) =>
      count === 1
        ? 'from 1 media item published in the last 7 days'
        : `from ${count} media published in the last 7 days`,
    noMedia: 'No media published in the last 7 days',
    sameMedia: (count: number) =>
      count === 1 ? 'the same media item: the strongest signal' : `the same ${count} media: the strongest signal`,
    asOf: (time: string) => `Figures as of ${time}.`,
    fixedNote: 'The followers trend and the 7-day figures do not change with the period.',
  },
  period: {
    label: 'Period',
    hint: 'Sets which media are listed and compared. The figures above always cover the last 7 days.',
    option: (days: number) => `Last ${days} days`,
    loading: (days: number) => `Loading the last ${days} days…`,
    showing: (count: number, days: number) =>
      `Showing ${count === 1 ? '1 media item' : `${count} media`} from the last ${days} days`,
    loadError: 'Could not load this period.',
    empty: {
      title: (days: number) => `No media in the last ${days} days`,
      longer: 'Choose a longer period to see older media.',
      none: (days: number) => `No media was published in the last ${days} days.`,
    },
  },
  filter: {
    label: 'Type',
    hint: 'The figures above and the comparison do not change with the filter.',
    all: 'All',
    reels: 'Reels',
    posts: 'Posts and carousels',
    stories: 'Stories',
    // The type in a sentence ("Showing 12 reels", "No reels in the last 60 days").
    plural: { all: 'media', reel: 'reels', post: 'posts and carousels', story: 'stories' },
    singular: { all: 'media item', reel: 'reel', post: 'post or carousel', story: 'story' },
    // The noun for a count: "1 story", "2 stories".
    noun: (filter: 'all' | 'reel' | 'post' | 'story', count: number): string =>
      count === 1 ? metricsEn.filter.singular[filter] : metricsEn.filter.plural[filter],
    shown: (count: number, type: string) => `Showing ${count} ${type}`,
    empty: (type: string, days: number) => `No ${type} in the last ${days} days`,
  },
  table: {
    caption: (days: number) => `Media published in the last ${days} days`,
    media: 'Media',
    captionColumn: 'Caption',
    views: 'Views',
    reach: 'Reach',
    saves: 'Saves',
    shares: 'Shares',
    comments: 'Comments',
    diagnosis: 'What is missing',
    open: (date: string, type: string, caption: string) => `Open details: ${date}, ${type}, ${caption}`,
    noCaption: 'No caption',
    changeUp: (count: string, since: string) => `up ${count} since ${since}`,
    changeDown: (count: string, since: string) => `down ${count} since ${since}`,
    changeFlat: (since: string) => `no change since ${since}`,
    rateOfReach: (percent: string) => `${percent} of reach`,
    rateOfViews: (percent: string) => `${percent} of views`,
    footnote:
      'Instagram can update its data with up to 48 hours of delay. The change under views compares with the measurement taken at least 20 hours earlier. Rates are over reach, or over views when reach is not available. Postforge reads a media for 60 days after it is published; older media keep their last figures.',
  },
  type: { reel: 'Reel', post: 'Post', carousel: 'Carousel', story: 'Story' },
  mark: { live: 'Live', final: 'Final figures', mayChange: 'Figures may still change' },
  diag: {
    awaiting: 'Awaiting the first measurement',
    tooFew: 'At least 3 media of the same type are needed to compare.',
    inLine: 'In line or above',
    // One sentence per reason of a media that is "not measured" (R-D19, R-D21, R-D22); the record is typed, so a reason without a
    // sentence does not compile. `generic` is for a reason this build does not know: it still reads "Not measured".
    reason: {
      story_ended_unread: 'It ended before it could be read.',
      outside_tracking_window: 'Postforge no longer reads a media this old, and this one was never read.',
      no_platform_data: 'Instagram returned neither views nor reach for it.',
    } satisfies Record<NotMeasuredReason, string>,
    generic: 'No measurement is available.',
    label: {
      views: 'Few views',
      saved: 'Few saves',
      comments: 'Few comments',
      likes: 'Few likes',
      shares: 'Few shares',
    } satisfies Record<DiagnosisRule, string>,
    advice: {
      views: 'Weak opening. Promise something interesting right away.',
      saved: 'Little worth keeping. Teach something or make a collection.',
      comments: 'No reason to write. Make a clear statement or ask for a keyword.',
      likes: 'It does not resonate. Say it another way or widen the topic.',
      shares: 'People do not see themselves in it. Make them feel understood, or useful to friends.',
    } satisfies Record<DiagnosisRule, string>,
    flaggedUnknown: 'Below similar media',
  },
  sync: {
    title: 'Synchronisation',
    hint: 'Postforge reads this account about every hour.',
    never: 'Not synced yet.',
    last: (time: string) => `Last run ${time}`,
    counts: (media: number, stories: number, snapshots: number) =>
      `${media === 1 ? '1 media item' : `${media} media`}, ${stories === 1 ? '1 story' : `${stories} stories`}, ${
        snapshots === 1 ? '1 snapshot' : `${snapshots} snapshots`
      }`,
    now: 'Sync now',
    busy: 'Syncing…',
    reason: {
      running: 'A sync is already running.',
      throttled: (time: string) => `Available again at ${time}.`,
      disconnected: 'The account is disconnected. Reconnect it to sync.',
    },
    started: 'Sync started.',
    finishedOk: 'Sync finished.',
    finishedFailed: 'Sync failed.',
    stale: 'Still running after 25 minutes. See Recent runs.',
    pollFailed: "Could not check the sync's progress.",
    startFailed: 'Could not start the sync.',
    warning: { stories_unavailable: 'Stories could not be listed in the last run.' },
    failedLast: 'The last run failed.',
  },
}

export const metricsIt: typeof metricsEn = {
  metrics: {
    heading: 'Metriche',
    mediaTitle: 'Contenuti',
    loading: 'Caricamento delle metriche…',
    lead: (count, days) => `${count === 1 ? '1 contenuto' : `${count} contenuti`} negli ultimi ${days} giorni`,
    account: {
      label: 'Account',
      option: (handle, brand) => `${handle} · ${brand}`,
      showing: (handle) => `Account mostrato: ${handle}`,
      unavailable: (handle) => `Quell'account non è disponibile. Mostrato: ${handle}.`,
    },
    empty: {
      title: 'Nessun account Instagram collegato',
      manager: 'Collegare un account Instagram per vedere come vanno i contenuti.',
      other:
        'Gli account Instagram vengono collegati da chi gestisce gli account. Chiedere a una di queste persone di collegarlo.',
    },
    noData: {
      title: 'Nessuna misura ancora',
      body: 'La prima sincronizzazione parte entro pochi minuti dal collegamento. Si può avviare con Aggiorna ora.',
    },
    brandsFailed: 'Impossibile caricare i marchi.',
  },
  kpi: {
    followers: 'Follower',
    views: 'Visualizzazioni, ultimi 7 giorni',
    savesShares: 'Salvataggi e condivisioni, ultimi 7 giorni',
    up: (change, date) => `In aumento di ${change} dal ${date}`,
    down: (change, date) => `In calo di ${change} dal ${date}`,
    flat: (date) => `Nessuna variazione dal ${date}`,
    trendLater: 'Andamento disponibile dopo 7 giorni',
    noMeasure: 'Nessuna misura ancora',
    fromMedia: (count) =>
      count === 1 ? 'da 1 contenuto degli ultimi 7 giorni' : `dai ${count} contenuti degli ultimi 7 giorni`,
    noMedia: 'Nessun contenuto negli ultimi 7 giorni',
    sameMedia: (count) =>
      count === 1 ? 'lo stesso contenuto: il segnale più forte' : `gli stessi ${count} contenuti: il segnale più forte`,
    asOf: (time) => `Dati aggiornati al ${time}.`,
    fixedNote: "L'andamento dei follower e i dati degli ultimi 7 giorni non cambiano con il periodo.",
  },
  period: {
    label: 'Periodo',
    hint: 'Stabilisce quali contenuti sono elencati e confrontati. I dati sopra riguardano sempre gli ultimi 7 giorni.',
    option: (days) => `Ultimi ${days} giorni`,
    loading: (days) => `Caricamento degli ultimi ${days} giorni…`,
    showing: (count, days) =>
      `${count === 1 ? 'Mostrato 1 contenuto' : `Mostrati ${count} contenuti`} degli ultimi ${days} giorni`,
    loadError: 'Impossibile caricare questo periodo.',
    empty: {
      title: (days) => `Nessun contenuto negli ultimi ${days} giorni`,
      longer: 'Scegliere un periodo più lungo per vedere i contenuti più vecchi.',
      none: (days) => `Nessun contenuto pubblicato negli ultimi ${days} giorni.`,
    },
  },
  filter: {
    label: 'Tipo',
    hint: 'I dati sopra e il confronto non cambiano con il filtro.',
    all: 'Tutti',
    reels: 'Reel',
    posts: 'Post e caroselli',
    stories: 'Storie',
    plural: { all: 'contenuti', reel: 'reel', post: 'post e caroselli', story: 'storie' },
    singular: { all: 'contenuto', reel: 'reel', post: 'post o carosello', story: 'storia' },
    noun: (filter, count): string =>
      count === 1 ? metricsIt.filter.singular[filter] : metricsIt.filter.plural[filter],
    shown: (count, type) => `${count === 1 ? 'Mostrato' : 'Mostrati'} ${count} ${type}`,
    empty: (type, days) => `Nessun contenuto di tipo ${type} negli ultimi ${days} giorni`,
  },
  table: {
    caption: (days) => `Contenuti pubblicati negli ultimi ${days} giorni`,
    media: 'Contenuto',
    captionColumn: 'Didascalia',
    views: 'Visualizzazioni',
    reach: 'Copertura',
    saves: 'Salvataggi',
    shares: 'Condivisioni',
    comments: 'Commenti',
    diagnosis: 'Cosa manca',
    open: (date, type, caption) => `Apri i dettagli: ${date}, ${type}, ${caption}`,
    noCaption: 'Senza didascalia',
    changeUp: (count, since) => `in aumento di ${count} dal ${since}`,
    changeDown: (count, since) => `in calo di ${count} dal ${since}`,
    changeFlat: (since) => `nessuna variazione dal ${since}`,
    rateOfReach: (percent) => `${percent} della copertura`,
    rateOfViews: (percent) => `${percent} delle visualizzazioni`,
    footnote:
      'Instagram può aggiornare i dati con fino a 48 ore di ritardo. La variazione sotto le visualizzazioni confronta con la misura di almeno 20 ore prima. Le percentuali sono sulla copertura, o sulle visualizzazioni se la copertura non è disponibile. Postforge legge un contenuto per 60 giorni dalla pubblicazione; quelli più vecchi mantengono gli ultimi dati.',
  },
  type: { reel: 'Reel', post: 'Post', carousel: 'Carosello', story: 'Storia' },
  mark: { live: 'In corso', final: 'Dati finali', mayChange: 'I dati possono ancora cambiare' },
  diag: {
    awaiting: 'In attesa della prima misura',
    tooFew: 'Servono almeno 3 contenuti dello stesso tipo per confrontare.',
    inLine: 'In linea o sopra la media dei contenuti simili',
    reason: {
      story_ended_unread: 'È terminata prima di poter essere letta.',
      outside_tracking_window: 'Postforge non legge più un contenuto così vecchio e questo non è mai stato letto.',
      no_platform_data: 'Instagram non ha fornito né visualizzazioni né copertura.',
    },
    generic: 'Nessuna misura disponibile.',
    label: {
      views: 'Poche visualizzazioni',
      saved: 'Pochi salvataggi',
      comments: 'Pochi commenti',
      likes: 'Pochi like',
      shares: 'Poche condivisioni',
    },
    advice: {
      views: "L'inizio è debole. Prometti subito qualcosa di interessante.",
      saved: 'Poco valore da conservare. Insegna qualcosa o fai una raccolta.',
      comments: "Nessun motivo per scrivere. Un'affermazione netta o una parola chiave.",
      likes: 'Non risuona. Dillo in un altro modo o allarga il tema.',
      shares: 'Non ci si riconosce. Fai sentire capiti o utili agli amici.',
    },
    flaggedUnknown: 'Sotto i contenuti simili',
  },
  sync: {
    title: 'Sincronizzazione',
    hint: 'Postforge legge questo account circa ogni ora.',
    never: 'Mai sincronizzato.',
    last: (time) => `Ultima esecuzione: ${time}`,
    counts: (media, stories, snapshots) =>
      `${media === 1 ? '1 contenuto' : `${media} contenuti`}, ${stories === 1 ? '1 storia' : `${stories} storie`}, ${
        snapshots === 1 ? '1 misura' : `${snapshots} misure`
      }`,
    now: 'Aggiorna ora',
    busy: 'Sincronizzazione…',
    reason: {
      running: 'Una sincronizzazione è già in corso.',
      throttled: (time) => `Di nuovo disponibile alle ${time}.`,
      disconnected: "L'account è scollegato. Ricollegarlo per sincronizzare.",
    },
    started: 'Sincronizzazione avviata.',
    finishedOk: 'Sincronizzazione terminata.',
    finishedFailed: 'Sincronizzazione non riuscita.',
    stale: 'Ancora in corso dopo 25 minuti. Vedere Esecuzioni recenti.',
    pollFailed: "Impossibile controllare l'avanzamento.",
    startFailed: 'Impossibile avviare la sincronizzazione.',
    warning: { stories_unavailable: "Non è stato possibile elencare le storie nell'ultima esecuzione." },
    failedLast: "L'ultima esecuzione non è riuscita.",
  },
}
