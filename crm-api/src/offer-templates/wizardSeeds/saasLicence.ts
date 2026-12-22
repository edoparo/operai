/**
 * The WellD SaaS licence contract (Modello 1.0 del 17.12.2026) and its DPA, as the two text annexes of a product order
 * form (products.ts: Koordy, Sparkle). Both products ship the same contract; it differs only in the currency the fees are
 * invoiced in and in the law and court that govern it, so the text is written once here and the products pass those in.
 *
 * Differences from the owner's PDFs (2026-12-22), all forced by the CRM's document: the issuer is the entity profile
 * (`[EMITTENTE]`, `[INDIRIZZO_EMITTENTE]`, DD-59) and not a literal "WellD Sagl"; the index is not printed (the CRM
 * numbers the sections itself: "7" is still "Supporto e livelli di servizio"); the order form is "il presente Modulo
 * d'ordine", not "Allegato B", because in the CRM it is the document the annexes belong to.
 */

export interface SaasLicenceTerms {
  /** How the fees are invoiced: "franchi svizzeri", "euro". */
  readonly currency: string;
  /** "svizzero", "italiano". */
  readonly law: string;
  /** The contract's court, after "dei tribunali competenti di": "Lugano, Svizzera". */
  readonly court: string;
  /** The DPA's court, after "del tribunale di": "Lugano, Svizzera". */
  readonly dpaCourt: string;
  /** The calendar of a «Giornata lavorativa», after "una giornata prevista dal". */
  readonly calendar: string;
  /** The data-protection law of section 10, after "in conformità con". */
  readonly dataLaw: string;
  /** The same law in the DPA's list of the Fornitore's duties, after "degli obblighi legali previsti". */
  readonly dataLawDuties: string;
  /** The DPA's whole transfers paragraph. */
  readonly transfers: string;
}

/** WellD Sagl's terms (Koordy): the owner's PDF as written. */
export const SWISS_TERMS: SaasLicenceTerms = {
  currency: "franchi svizzeri",
  law: "svizzero",
  court: "Lugano, Svizzera",
  dpaCourt: "Lugano, Svizzera",
  calendar: "Calendario Ufficiale della Repubblica e Cantone Ticino",
  dataLaw: "la Legge federale sulla protezione dei dati (nLPD) e, ove applicabile, con il GDPR",
  dataLawDuties: "dalla nLPD e dal GDPR",
  transfers:
    "Se i dati personali vengono trasferiti al di fuori della Svizzera o dello SEE, il Fornitore garantisce che siano in atto adeguate misure di salvaguardia, per esempio clausole contrattuali standard (SCC) o protezioni equivalenti riconosciute dall'IFPDT svizzero e dalla Commissione UE.",
};

/**
 * WellD Italia's terms (Sparkle; owner, 2026-12-22): every Swiss reference replaced by its Italian counterpart, in the
 * wording welldItIt.ts already uses for the general seeds (national holidays, the GDPR and the Italian law, the EEA, the
 * Commission or the Garante), with Italian law and the court of Genova.
 */
export const ITALIAN_TERMS: SaasLicenceTerms = {
  currency: "euro",
  law: "italiano",
  court: "Genova, Italia",
  dpaCourt: "Genova, Italia",
  calendar: "calendario dei giorni lavorativi in Italia, esclusi i giorni festivi nazionali italiani",
  dataLaw: "il Regolamento (UE) 2016/679 (GDPR) e la normativa italiana in materia di protezione dei dati personali",
  dataLawDuties: "dal GDPR e dalla normativa italiana in materia di protezione dei dati personali",
  transfers:
    "Se i dati personali vengono trasferiti al di fuori dello Spazio Economico Europeo, il Fornitore garantisce che siano in atto adeguate misure di salvaguardia, per esempio clausole contrattuali standard (SCC) o protezioni equivalenti riconosciute dalla Commissione europea o dal Garante per la protezione dei dati personali.",
};

export const saasLicenceAnnexes = (terms: SaasLicenceTerms): string => `@@annex CG Contratto di licenza SaaS
@@subtitle Licenza d'uso, supporto e livelli di servizio per le soluzioni WellD erogate in SaaS

Il presente Contratto di licenza SaaS, di seguito «Contratto», è stipulato tra **[EMITTENTE]**{{?INDIRIZZO_EMITTENTE::, [INDIRIZZO_EMITTENTE]}}, di seguito «Fornitore», e il cliente indicato nel Modulo d'ordine, **[CLIENTE]**, di seguito «Cliente».

Il Contratto si conclude con la firma del Modulo d'ordine da parte del Cliente ed è efficace dalla data di inizio indicata nel Modulo d'ordine.

## Definizioni

- **«Servizio»** indica la soluzione software-as-a-service del Fornitore indicata nel Modulo d'ordine, inclusi aggiornamenti, documentazione e moduli correlati.
- **«Modulo d'ordine»** indica il documento firmato dal Cliente che identifica il Cliente e specifica la soluzione, l'edizione, le quantità, la durata, il piano di supporto, l'eventuale servizio di analisi e setup e i prezzi concordati.
- **«Utente»** indica qualsiasi individuo autorizzato dal Cliente a utilizzare il Servizio.
- **«Piano di supporto»** indica il livello di supporto e di servizio scelto dal Cliente tra quelli descritti nella sezione 7.
- **«Dati del Cliente»** indica tutti i dati caricati o inviati al Servizio dal Cliente o dai suoi Utenti.
- **«Giornata lavorativa»** indica una giornata prevista dal ${terms.calendar}, tra le ore 9.00 e le ore 18.00 CET, salvo la diversa fascia di copertura del Piano di supporto.

## Concessione della licenza

Il Fornitore concede al Cliente una licenza non esclusiva, non trasferibile e revocabile per accedere al Servizio e utilizzarlo per i propri scopi aziendali interni, in conformità con il presente Contratto e con il Modulo d'ordine applicabile.

## Canoni di licenza

- L'edizione del Servizio, la metrica di licenza (per esempio per Utente), le quantità e i prezzi unitari sono indicati nel Modulo d'ordine.
- I canoni sono IVA esclusa e fatturati in ${terms.currency}.
- Gli abbonamenti annuali sono fatturati in anticipo, in un'unica soluzione.
- Gli abbonamenti mensili sono fatturati mensilmente in anticipo.
- L'eventuale servizio di analisi e setup iniziale, se scelto nel Modulo d'ordine, è fatturato una tantum, a corpo.
- Moduli aggiuntivi, integrazioni, configurazioni specifiche e consulenze sono fatturati separatamente, su quotazione oppure a regia alla tariffa indicata nel Modulo d'ordine.

## Durata e rinnovo

- Il Contratto resta valido per la durata dell'abbonamento scelta nel Modulo d'ordine.
- Gli abbonamenti annuali si rinnovano automaticamente per successivi periodi di 12 mesi, salvo disdetta scritta con preavviso di tre (3) mesi rispetto al rinnovo.
- Gli abbonamenti mensili si rinnovano automaticamente ogni mese e possono essere disdetti con preavviso scritto di un (1) mese.
- La disdetta ha effetto alla fine del periodo di fatturazione corrente.
- Il Piano di supporto segue la durata, il rinnovo e la disdetta dell'abbonamento a cui si riferisce.

## Risoluzione

Ciascuna parte può recedere dal Contratto:

- per violazione sostanziale non sanata entro 30 giorni dalla notifica scritta; oppure
- immediatamente, se l'altra parte diventa insolvente o cessa l'attività.

Alla risoluzione l'accesso al Servizio termina e i canoni in sospeso diventano immediatamente esigibili. Il Fornitore elimina o restituisce i Dati del Cliente secondo quanto previsto dal DPA (Allegato A).

## Disponibilità e manutenzione del Servizio

- Il Servizio è di norma disponibile 24 ore su 24, tutti i giorni dell'anno, salvo gli interventi di manutenzione.
- La manutenzione programmata che comporta un'interruzione è comunicata al Cliente con un preavviso di almeno 5 Giornate lavorative, salvo gli interventi urgenti di sicurezza.
- Correzioni, aggiornamenti di sicurezza e nuove versioni del Servizio sono inclusi nel canone di licenza e rilasciati a tutti i clienti secondo il piano di rilascio del Fornitore.
- Il Fornitore non garantisce una percentuale minima di disponibilità, salvo diverso accordo riportato nel Modulo d'ordine.

## Supporto e livelli di servizio

Ogni licenza comprende il supporto di base. Il Cliente può abbinare alla licenza un Piano di supporto con tempi di presa in carico garantiti, scegliendolo nel Modulo d'ordine.

### Piani di supporto

Il supporto è erogato tramite il sistema di ticketing del Fornitore. «gg» indica Giornate lavorative, «h» ore lavorative; i tempi indicano la presa in carico garantita.

| Piano | Incluso | Base | Standard | Premium |
|---|---|---|---|---|
| **Costo** | compreso nella licenza | canone aggiuntivo | canone aggiuntivo | canone aggiuntivo |
| **Copertura** | Lun–Ven 9–18 | Lun–Ven 9–18 | Lun–Ven 9–18 | Lun–Ven 8–20 |
| **S1 — Bloccante** | non garantita | 1 gg | 6 h | 2 h |
| **S2 — Grave** | non garantita | 2 gg | 1 gg | 4 h |
| **S3 — Minore** | non garantita | 5 gg | 2 gg | 1 gg |
| **S4 — Lieve** | non garantita | 10 gg | 5 gg | 3 gg |
| **Aggiornamenti sulle segnalazioni S1** | al cambio di stato | al cambio di stato | giornalieri | ogni 4 h |
| **Referente** | team di supporto | team di supporto | dedicato | dedicato, con sostituto |

Il canone aggiuntivo dei piani Base, Standard e Premium è indicato nel Modulo d'ordine.

### Livelli di severità

| Livello | Significato |
|---|---|
| **S1 — Bloccante** | Il Servizio non è utilizzabile oppure una funzione essenziale è ferma, senza alternative. |
| **S2 — Grave** | Una funzione importante è compromessa, ma si può lavorare con una soluzione temporanea. |
| **S3 — Minore** | Malfunzionamento che non impedisce l'uso normale del Servizio. |
| **S4 — Lieve** | Difetto estetico, domanda o richiesta di piccolo miglioramento. |

### Regole del servizio

- **Presa in carico.** Per presa in carico si intende che la segnalazione è stata letta e che nel sistema di ticketing è stato inserito un messaggio di presa in carico. Il tempo è tracciato dal sistema di ticketing fornito dal Fornitore e si conta nella fascia di copertura del Piano di supporto.
- **Risoluzione.** I tempi di risoluzione non rientrano in nessun caso nei livelli di servizio, perché dipendono dal tipo di segnalazione. Per le segnalazioni S1 il Fornitore lavora in best effort fino al ripristino.
- **Penali.** I livelli di servizio non prevedono penali.
- **Che cosa è incluso.** L'analisi delle segnalazioni e la correzione dei difetti del Servizio sono comprese nel canone, con qualsiasi Piano di supporto, senza consumo di ore.
- **Che cosa è escluso.** Segnalazioni non inviate tramite il sistema di ticketing; richieste di nuove funzionalità, configurazioni specifiche, integrazioni e formazione; problemi dovuti a sistemi di terzi o a un uso non conforme del Servizio. Per queste richieste il Fornitore informa il Cliente, che può chiedere una quotazione separata oppure riconoscere per iscritto i tempi preventivati alla tariffa a regia indicata nel Modulo d'ordine.
- **Cambio di piano.** Il Cliente può passare a un Piano di supporto superiore in qualsiasi momento, con un nuovo Modulo d'ordine; il passaggio a un piano inferiore ha effetto dal rinnovo successivo.

## Obblighi del Cliente

Il Cliente si impegna a:

- garantire che i propri Utenti rispettino il presente Contratto;
- non condividere gli accessi, non effettuare reverse engineering e non rivendere il Servizio;
- mantenere sicure le credenziali di accesso;
- rispettare tutte le leggi applicabili nell'utilizzo del Servizio;
- designare un referente per le comunicazioni di supporto.

## Proprietà intellettuale

Tutti i diritti di proprietà intellettuale sul Servizio restano di esclusiva proprietà del Fornitore. Il Cliente mantiene la piena proprietà dei propri dati e dei contenuti caricati sul Servizio.

## Protezione dei dati

Il Fornitore agisce come Responsabile del trattamento dei dati e il Cliente come Titolare del trattamento. Il trattamento dei dati personali è disciplinato dall'Allegato A — Contratto di elaborazione dati (DPA), in conformità con ${terms.dataLaw}.

## Limitazione di responsabilità

Salvo nei casi di grave negligenza o dolo, la responsabilità complessiva del Fornitore ai sensi del presente Contratto non supera l'importo totale dei canoni pagati dal Cliente nei 12 mesi precedenti.

## Legge applicabile e giurisdizione

Il presente Contratto è regolato dal diritto ${terms.law}. Ogni controversia è soggetta alla giurisdizione esclusiva dei tribunali competenti di ${terms.court}.

## Intero accordo

Il presente Contratto, inclusi l'Allegato A e i Moduli d'ordine sottoscritti, costituisce l'intero accordo tra le parti e sostituisce tutti gli accordi, le proposte o le comunicazioni precedenti. In caso di condizioni contrastanti prevale il Modulo d'ordine.

Il Cliente accetta il presente Contratto, inclusi gli Allegati, con la firma del Modulo d'ordine: non è richiesta una firma separata. La firma digitale è equivalente.

@@annex A Contratto di elaborazione dati (DPA)

Il presente DPA costituisce parte integrante del Contratto di licenza SaaS.

## Ruoli

- **Titolare del trattamento:** il Cliente.
- **Responsabile del trattamento:** il Fornitore.

## Scopo e ambito di applicazione

Il Fornitore tratta i dati personali esclusivamente allo scopo di fornire al Cliente il Servizio e il relativo supporto. Il trattamento non può eccedere la finalità necessaria all'adempimento degli obblighi contrattuali.

## Categorie di dati e soggetti

- **Soggetti interessati:** dipendenti del Cliente, appaltatori e utenti finali.
- **Tipi di dati:** dati identificativi (nomi, e-mail, nomi utente), dati di utilizzo e altri dati caricati dal Cliente.

## Obblighi del Fornitore

Il Fornitore si impegna a:

- elaborare i Dati del Cliente solo in base alle istruzioni documentate del Cliente;
- implementare misure tecniche e organizzative appropriate (TOM) per garantire la sicurezza e la riservatezza;
- garantire che tutto il personale con accesso ai Dati del Cliente sia vincolato da obblighi di riservatezza;
- assistere il Cliente nel rispondere alle richieste degli interessati e nell'adempimento degli obblighi legali previsti ${terms.dataLawDuties};
- avvisare il Cliente senza indebito ritardo in caso di violazione dei dati;
- eliminare o restituire tutti i Dati del Cliente entro 30 giorni dalla risoluzione del Contratto, salvo obbligo di legge di conservarli.

## Sub-responsabili del trattamento

Il Fornitore può avvalersi di sub-responsabili per l'hosting, l'archiviazione e il supporto operativo. Un elenco aggiornato è messo a disposizione del Cliente su richiesta. Il Fornitore garantisce che i sub-responsabili siano vincolati da obblighi di protezione dei dati equivalenti a quelli previsti dal presente DPA.

## Trasferimenti transfrontalieri di dati

${terms.transfers}

## Diritti di revisione

Il Cliente può, non più di una volta all'anno, richiedere documentazione o condurre un audit a proprie spese per verificare la conformità al presente DPA, nel rispetto di un preavviso ragionevole e degli obblighi di riservatezza.

## Notifica di violazione dei dati

Il Fornitore informa il Cliente tempestivamente e senza indebito ritardo di qualsiasi violazione confermata dei dati personali, con i dettagli sulla natura, la portata e le misure di mitigazione adottate.

## Legge applicabile

Il presente DPA è regolato dal diritto ${terms.law}. Le controversie sono soggette alla giurisdizione esclusiva del tribunale di ${terms.dpaCourt}.`;

/** The declarations the annexes need; each product declares them once, beside its own. */
export const SAAS_LICENCE_FIELDS = `@@field CLIENTE
source: client

@@field EMITTENTE
source: issuer

@@field INDIRIZZO_EMITTENTE
source: issuerAddress`;
