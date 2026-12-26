/**
 * The media detail drawer's copy (T17, design S4, F10), English and Italian, in its own file like `strings/metrics.ts` (`strings.ts`
 * is past its own "split near 500 lines" note). `strings.ts` spreads `detailEn` and `detailIt` into its two catalogs, so the app
 * still has ONE catalog per language; this file only holds the namespace `detail`. `detailIt: typeof detailEn` makes a missing
 * Italian key a compile error.
 *
 * A sentence with a value in it is a function. Dates, times and numbers are passed in already formatted by the `@operai/ui`
 * formatters (AC-10.3). The unit words ("s", "min") are catalog entries: the figure in front of them is formatted for the language.
 */

export const detailEn = {
  detail: {
    title: (type: string, time: string) => `${type} · ${time}`,
    lastMeasured: (time: string) => `Last measured ${time}`,
    notMeasuredYet: 'Not measured yet',
    notMeasured: (reason: string) => `Not measured. ${reason}`,
    openOnInstagram: 'Open on Instagram',
    figures: 'Figures',
    figuresMissing: 'Metrics that Instagram did not return are not listed.',
    delay: 'Instagram can update its data with up to 48 hours of delay.',
    mayChange: 'This media was published less than 48 hours ago: its figures may still change.',
    carousel: 'This carousel is one item with the figures of the whole carousel; individual slides have no figures.',
    storyLive: 'Measured on every sync while it is online.',
    storyFinal: 'Final measurement: the story has ended.',
    // The label of each metric Instagram can return, by the platform's own name; a name this build does not know is shown as it is.
    metric: {
      views: 'Views',
      reach: 'Reach',
      likes: 'Likes',
      comments: 'Comments',
      saved: 'Saves',
      shares: 'Shares',
      total_interactions: 'Total interactions',
      ig_reels_avg_watch_time: 'Average watch time',
      ig_reels_video_view_total_time: 'Total watch time',
      replies: 'Replies',
      navigation: 'Navigation actions',
      follows: 'Follows',
      profile_visits: 'Profile visits',
    } as Record<string, string>,
    navigationPart: (part: string) => `Navigation: ${part}`,
    seconds: (value: string) => `${value} s`,
    minutes: (value: string) => `${value} min`,
    chart: {
      title: 'Views over time',
      loading: 'Loading the measurements…',
      tooFew: 'At least two measurements are needed.',
      gone: 'This media is no longer available.',
      loadError: 'Could not load the measurements.',
      rose: (from: string, fromTime: string, to: string, toTime: string, count: number) =>
        `Views rose from ${from} on ${fromTime} to ${to} on ${toTime} over ${count} measurements`,
      fell: (from: string, fromTime: string, to: string, toTime: string, count: number) =>
        `Views fell from ${from} on ${fromTime} to ${to} on ${toTime} over ${count} measurements`,
      flat: (value: string, fromTime: string, toTime: string, count: number) =>
        `Views stayed at ${value} from ${fromTime} to ${toTime} over ${count} measurements`,
      show: 'Show measurements',
      hide: 'Hide measurements',
      tableCaption: 'Views at each measurement',
      time: 'Measured at',
      views: 'Views',
    },
  },
}

export const detailIt: typeof detailEn = {
  detail: {
    title: (type, time) => `${type} · ${time}`,
    lastMeasured: (time) => `Ultima misura: ${time}`,
    notMeasuredYet: 'Non ancora misurato',
    notMeasured: (reason) => `Non misurato. ${reason}`,
    openOnInstagram: 'Apri su Instagram',
    figures: 'Dati',
    figuresMissing: 'Le metriche che Instagram non ha restituito non sono elencate.',
    delay: 'Instagram può aggiornare i propri dati con un ritardo fino a 48 ore.',
    mayChange: 'Questo contenuto è stato pubblicato meno di 48 ore fa: i dati possono ancora cambiare.',
    carousel: "Questo carosello è un unico elemento con i dati dell'intero carosello; le singole slide non hanno dati.",
    storyLive: 'Misurata a ogni sincronizzazione finché è online.',
    storyFinal: 'Misura finale: la storia è terminata.',
    metric: {
      views: 'Visualizzazioni',
      reach: 'Copertura',
      likes: 'Mi piace',
      comments: 'Commenti',
      saved: 'Salvataggi',
      shares: 'Condivisioni',
      total_interactions: 'Interazioni totali',
      ig_reels_avg_watch_time: 'Tempo di visione medio',
      ig_reels_video_view_total_time: 'Tempo di visione totale',
      replies: 'Risposte',
      navigation: 'Azioni di navigazione',
      follows: 'Nuovi follower',
      profile_visits: 'Visite al profilo',
    },
    navigationPart: (part) => `Navigazione: ${part}`,
    seconds: (value) => `${value} s`,
    minutes: (value) => `${value} min`,
    chart: {
      title: 'Visualizzazioni nel tempo',
      loading: 'Caricamento delle misure…',
      tooFew: 'Servono almeno due misure.',
      gone: 'Questo contenuto non è più disponibile.',
      loadError: 'Impossibile caricare le misure.',
      rose: (from, fromTime, to, toTime, count) =>
        `Le visualizzazioni sono salite da ${from} il ${fromTime} a ${to} il ${toTime} in ${count} misure`,
      fell: (from, fromTime, to, toTime, count) =>
        `Le visualizzazioni sono scese da ${from} il ${fromTime} a ${to} il ${toTime} in ${count} misure`,
      flat: (value, fromTime, toTime, count) =>
        `Le visualizzazioni sono rimaste a ${value} dal ${fromTime} al ${toTime} in ${count} misure`,
      show: 'Mostra le misure',
      hide: 'Nascondi le misure',
      tableCaption: 'Visualizzazioni a ogni misura',
      time: 'Misurato il',
      views: 'Visualizzazioni',
    },
  },
}
