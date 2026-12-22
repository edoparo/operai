/**
 * WellD's SLA model (owner, 2026-12-22: «WellD_Modelli_SLA_v1.0.pdf», revised 16 December 2026), the reference for the
 * SLA part of every WellD CH offer: the four service profiles Micro, Base, Standard and Premium, the prepaid hour
 * packages, the weekend on-call option, the solar-year term, and the «Modelli di servizio SLA» document as the annex.
 * The pieces here are shared by T3 ("Manutenzione e SLA", the PDF's contract) and T1+T3 ("Progetto a corpo con SLA",
 * its maintenance part), so the two print the same tables, cost lines and annex.
 *
 * Kept from the PDF word for word, except where the CRM owns the value: the issuer is the entity profile
 * (`[EMITTENTE]`, DD-59), an amount is in the deal's currency (`[VALUTA]`, DD-12), the reference is the offer's
 * (`[RIF]`); the check boxes are the wizard's choices; the profile cards of section 3 are a table; the index and the
 * "Destinatari" line are not printed (the CRM numbers the sections). The annex keeps the PDF's section order, so the
 * contract's "sezioni da 2 a 6" are the annex's 2 to 6.
 */

/** Art. 2 of the PDF: the four profiles and their fees, as a reference; the chosen one is `[PROFILO]`. */
export const SLA_PROFILE_TABLE = `| Profilo | Canone annuale | Equivalente mensile, indicativo |
|---|---|---|
| Micro (solo siti web base) | 3’360 | 280 |
| Base | 6’720 | 560 |
| Standard | 20’160 | 1’680 |
| Premium | 45’600 | 3’800 |`;

/** Art. 3 of the PDF: how the hours of work are paid, the chosen way, then the rule of the solar year. */
export const SLA_HOURS = `Il canone non include ore di intervento. Il Cliente sceglie una delle seguenti modalità: **{{ore_regia::a regia, senza pacchetto}}{{ore_40::pacchetto prepagato 40 h}}{{ore_80::pacchetto prepagato 80 h}}{{ore_120::pacchetto prepagato 120 h}}**.

| Modalità | Tariffa oraria | Costo |
|---|---|---|
| A regia, senza pacchetto | 140 | a consumo |
| Pacchetto prepagato 40 h | 140 | 5’600 |
| Pacchetto prepagato 80 h | 133 | 10’640 |
| Pacchetto prepagato 120 h | 126 | 15’120 |

Le ore del pacchetto valgono per l'anno solare e non sono riportabili all'anno successivo. Esaurito il pacchetto, gli interventi proseguono a regia alla tariffa di 140.- [VALUTA] all'ora. La manutenzione evolutiva è quotata a parte.`;

/** Art. 4 of the PDF: the one option, and whether this offer takes it. */
export const SLA_ON_CALL = `Reperibilità S1 nei weekend e nei festivi (9–18), disponibile per i profili Standard e Premium: 1’150.- [VALUTA] al mese, con interventi effettivi fatturati al 150% della tariffa oraria. {{reperibilita_si::L'opzione è attivata.}}{{reperibilita_no::L'opzione non è attivata.}}`;

/** The yearly cost lines of the service: the fee, the chosen package (none a regia), the option. */
export const SLA_COST_LINES = `@@line canone yearly | Canone annuale, profilo **[PROFILO]** | unit=[CANONE_ANNUO] | qty=1
@@OPT_START ore_40
@@line ore_40 yearly | Pacchetto prepagato di ore di intervento, anno solare | unit=140 | qty=40
@@OPT_END
@@OPT_START ore_80
@@line ore_80 yearly | Pacchetto prepagato di ore di intervento, anno solare | unit=133 | qty=80
@@OPT_END
@@OPT_START ore_120
@@line ore_120 yearly | Pacchetto prepagato di ore di intervento, anno solare | unit=126 | qty=120
@@OPT_END
@@OPT_START reperibilita_si
@@line reperibilita yearly | Reperibilità S1 nei weekend e nei festivi (9–18), 12 mesi | unit=1150 | qty=12
@@OPT_END`;

/** The notes under the cost table that speak of the service. */
export const SLA_COST_NOTES = `- Il canone e l'eventuale pacchetto ore si riferiscono all'anno solare: per il primo periodo, dalla data di decorrenza al 31 dicembre, si applicano per la quota parte corrispondente.
- Gli interventi a regia, compresi quelli oltre l'eventuale pacchetto ore, sono fatturati a consumo alla tariffa di 140.- [VALUTA]/ora.`;

/** Art. 5 of the PDF: term, renewal and notice, after the line that names the start date. */
export const SLA_TERM = `- Il canone e l'eventuale pacchetto ore si riferiscono all'anno solare. Il primo periodo va dalla data di decorrenza al 31 dicembre dello stesso anno e si applica per la quota parte corrispondente.
- Alla scadenza il contratto si rinnova automaticamente, alle stesse condizioni, per il nuovo anno solare.
- Ciascuna parte può disdire il contratto per lettera raccomandata, con almeno 3 mesi di anticipo sulla scadenza.`;

/** Art. 6 of the PDF: how the fee, the package and the hours a regia are invoiced; `profileRef` names where the fees are listed. */
export const slaInvoicing = (profileRef: string): string => `- Il canone è annuale ed è fatturato in un'unica soluzione anticipata: all'inizio di ogni anno solare oppure, se il servizio è attivato in corso d'anno, all'inizio del servizio per la quota parte restante. Non è previsto il pagamento mensile: l'equivalente mensile indicato ${profileRef} è puramente indicativo.
- Il pacchetto ore prepagato è fatturato con le stesse scadenze del canone.
- Le ore a regia sono fatturate alla fine di ogni mese, in base agli interventi effettuati.`;

/** The «Modelli di servizio SLA» document, sections 1 to 7, as the annex SLA. */
export const SLA_MODEL_ANNEX = `@@annex SLA Modelli di servizio SLA
@@subtitle Supporto e manutenzione applicativa dopo il go-live: i quattro profili WellD

Versione 1.0, data ultima revisione 16 dicembre 2026. Allegato al contratto Rif. **[RIF]**, di cui è parte integrante.

## Scopo del documento
Questo documento spiega in modo sintetico come WellD organizza il supporto e la manutenzione di un'applicazione dopo la messa in produzione. Descrive i quattro profili di servizio disponibili (Micro, Base, Standard e Premium), che cosa comprende ciascuno e quanto costa indicativamente.

Serve a scegliere il profilo adatto e a formalizzare la scelta: il modello di contratto che accompagna questo documento permette di sottoscriverlo. Gli impegni vincolanti sono quelli del contratto firmato per il singolo progetto.

Il documento si riferisce ai servizi erogati da [EMITTENTE] (Svizzera): gli importi sono in [VALUTA] e i giorni lavorativi sono quelli del Calendario Ufficiale della Repubblica e Cantone Ticino.

## Come funziona il modello
Ogni profilo si compone di due voci distinte: un canone fisso e le ore di intervento, prepagate oppure a regia.

- **Canone fisso annuale**, pagato in anticipo. Copre il presidio: la disponibilità del team nella fascia oraria concordata, la ricezione e classificazione delle segnalazioni, i tempi di presa in carico garantiti e il referente previsto dal profilo.
- **Pacchetto ore prepagato**, facoltativo. Copre il lavoro effettivo: correzioni, patch, aggiornamenti e piccoli adeguamenti. Le ore valgono per l'anno solare e non sono riportabili all'anno successivo. Più grande è il pacchetto, più bassa è la tariffa oraria.
- **Ore a regia**. Se non viene scelto un pacchetto, o una volta esaurito, gli interventi sono fatturati a consumo alla tariffa oraria di riferimento.

### Livelli di severità

Ogni segnalazione viene classificata in uno di quattro livelli, che determinano i tempi di risposta.

| Livello | Significato |
|---|---|
| **S1 — Bloccante** | L'applicazione non è utilizzabile oppure una funzione essenziale è ferma, senza alternative. |
| **S2 — Grave** | Una funzione importante è compromessa, ma si può lavorare con una soluzione temporanea. |
| **S3 — Minore** | Malfunzionamento che non impedisce l'uso normale dell'applicazione. |
| **S4 — Lieve** | Difetto estetico, domanda o richiesta di piccolo miglioramento. |

### Che cosa è garantito

- **La presa in carico**, cioè il tempo entro cui WellD conferma la segnalazione e inizia a lavorarci. I tempi si contano in ore e giorni lavorativi, nella fascia di copertura del profilo.
- **Calendario di riferimento**. Le giornate lavorative sono quelle previste dal Calendario Ufficiale della Repubblica e Cantone Ticino: sono esclusi sabati, domeniche e giorni festivi ufficiali del Cantone. Gli orari delle fasce di copertura sono espressi in ora CET.
- **I tempi di risoluzione sono obiettivi**, non garanzie. Per le segnalazioni S1 WellD lavora in best effort su tutti i profili fino al ripristino.
- **Nessuna garanzia di uptime**. La disponibilità dipende dall'infrastruttura di hosting, che ha i propri livelli di servizio.

### Durata e rinnovo

- **Anno solare**. Il canone e l'eventuale pacchetto ore si riferiscono sempre all'anno solare, dal 1° gennaio al 31 dicembre. Se il contratto parte in corso d'anno, si applicano per la quota parte restante.
- **Pagamento anticipato**. Canone e pacchetto si pagano una volta all'anno, all'inizio dell'anno solare o all'inizio del servizio se attivato in corso d'anno. Non è previsto il pagamento mensile.
- **Rinnovo automatico**. Di norma il contratto si rinnova automaticamente, alle stesse condizioni, per il nuovo anno solare.
- **Disdetta**. Va comunicata per raccomandata con almeno 3 mesi di anticipo sulla scadenza, quindi entro il 30 settembre.

## I quattro profili in sintesi
| Profilo | In sintesi | Indicato per |
|---|---|---|
| **Micro** | Presidio minimo, con canone pari a metà del profilo Base e tempi di presa in carico doppi. | Riservato ai siti web base: siti vetrina e istituzionali, senza logica applicativa né integrazioni. |
| **Base** | Presa in carico garantita entro un giorno lavorativo per i blocchi, senza obiettivi di risoluzione. Solo patch di sicurezza critiche. | Applicazioni a bassa criticità e strumenti interni con pochi utenti. |
| **Standard** | Presa in carico in giornata per i blocchi, obiettivi di risoluzione, referente dedicato e monitoraggio proattivo. | Applicazioni di business usate ogni giorno. È il profilo di riferimento. |
| **Premium** | Presa in carico in 2 ore, copertura estesa 8–20, aggiornamenti frequenti durante gli incidenti e report mensile. | Applicazioni critiche, dove un fermo ha un impatto diretto su utenti o ricavi. |

## Confronto dei livelli di servizio
Dove compaiono due valori, il primo è la presa in carico garantita e il secondo l'obiettivo di risoluzione. «gg» indica giorni lavorativi, «h» ore lavorative, secondo il Calendario Ufficiale della Repubblica e Cantone Ticino; gli orari sono in ora CET.

| Voce | Micro | Base | Standard | Premium |
|---|---|---|---|---|
| **Copertura** | Lun–Ven 9–18 | Lun–Ven 9–18 | Lun–Ven 9–18 | Lun–Ven 8–20 |
| **S1 presa in carico** | 2 gg | 1 gg | 6 h | 2 h |
| **S1 risoluzione** | best effort | best effort | best effort | best effort |
| **S1 aggiornamenti** | al cambio di stato | al cambio di stato | giornalieri | ogni 4 h |
| **S2** | 4 gg / nessun obiettivo | 2 gg / nessun obiettivo | 1 gg / 3 gg | 4 h / 2 gg |
| **S3** | 10 gg / nessun obiettivo | 5 gg / nessun obiettivo | 2 gg / 10 gg | 1 gg / 5 gg |
| **S4** | 20 gg / backlog | 10 gg / backlog | 5 gg / prossimo rilascio | 3 gg / prossimo rilascio |
| **Referente** | team di supporto | team di supporto | dedicato | dedicato, con sostituto |
| **Monitoraggio proattivo** | — | — | sì | sì, con alerting |
| **Manutenzione adattiva** | patch di sicurezza critiche di CMS e plugin | patch di sicurezza critiche | patch e 1 aggiornamento major all'anno | patch e 2 aggiornamenti major all'anno |
| **Preavviso manutenzione** | 5 gg | 5 gg | 5 gg | 10 gg |
| **Report di servizio** | — | — | — | mensile |

## Canoni indicativi
Importi in [VALUTA], IVA esclusa, calcolati sulla tariffa oraria di riferimento di 140.- [VALUTA]. Canone ed eventuale pacchetto ore si riferiscono all'anno solare; per un contratto avviato in corso d'anno si applica la quota parte.

### Canone per profilo

| Voce | Micro | Base | Standard | Premium |
|---|---|---|---|---|
| **Canone annuale** | **3’360** | **6’720** | **20’160** | **45’600** |
| Equivalente mensile, indicativo | 280 | 560 | 1’680 | 3’800 |

Il canone è annuale e si paga in un'unica soluzione anticipata: all'inizio dell'anno solare oppure, se il servizio viene attivato in corso d'anno, all'inizio del servizio per la quota parte restante. L'equivalente mensile è riportato solo come riferimento e non corrisponde a una rata.

### Ore di intervento

Il canone non include ore di intervento e nessun profilo impone un pacchetto minimo. Chi vuole può acquistare un pacchetto prepagato, con uno sconto che cresce con la dimensione; se non viene scelto alcun pacchetto, gli interventi sono fatturati a regia.

| Pacchetto prepagato | Tariffa oraria | Sconto | Costo del pacchetto |
|---|---|---|---|
| 40 h | 140 | — | 5’600 |
| 80 h | 133 | -5% | 10’640 |
| 120 h | 126 | -10% | 15’120 |
| A regia, senza pacchetto | 140 | — | a consumo |

I pacchetti valgono per l'anno solare e le ore non utilizzate non sono riportabili. Esaurito il pacchetto, gli interventi proseguono a regia.

I valori sono indicativi e servono a orientare la scelta. Canone ed eventuale pacchetto ore vengono dimensionati sul singolo progetto: fanno fede gli importi riportati nel contratto firmato.

## Opzioni ed esclusioni
### Opzioni a richiesta

- **Reperibilità S1 nei weekend e nei festivi** (9–18), per i profili Standard e Premium: 1’150.- [VALUTA] al mese, con interventi effettivi fatturati al 150% della tariffa oraria. Non è inclusa in nessun profilo.

### Che cosa resta fuori

- **Manutenzione evolutiva**: nuove funzionalità e modifiche rilevanti sono sempre quotate a parte, a corpo o a consumo.
- **Infrastruttura e hosting**: disponibilità, backup e ripristino seguono i livelli di servizio del fornitore di hosting o gli accordi specifici di progetto.
- **Cause esterne all'applicazione**: problemi dovuti a sistemi di terzi, a modifiche non eseguite da WellD o a un uso non conforme.

## Come scegliere il profilo
La domanda da porsi è una: che cosa succede se l'applicazione resta ferma per un giorno?

| Situazione | Profilo indicato |
|---|---|
| Sito web vetrina o istituzionale: un fermo è un disagio d'immagine, non blocca il lavoro di nessuno. | **Micro** |
| Applicazione interna o a bassa criticità: gli utenti possono attendere un giorno o usare un'alternativa. | **Base** |
| Applicazione usata ogni giorno per lavorare: un fermo rallenta l'operatività e va gestito in giornata. | **Standard** |
| Applicazione critica o esposta al pubblico: un fermo di poche ore ha un costo diretto. | **Premium** |

Il profilo Micro è disponibile solo per i siti web base. Un sito con area riservata, e-commerce o integrazioni con altri sistemi è un'applicazione a tutti gli effetti e parte dal profilo Base. Il profilo si può cambiare a ogni rinnovo annuale, in entrambe le direzioni, in base a come l'applicazione viene effettivamente usata.`;

/** The declarations the pieces above use (each template adds its own). */
export const SLA_DECLARATIONS = `@@field PROFILO
label: Profilo di servizio
hint: Scegliendo il profilo si compila il canone annuale del modello SLA; modificalo se il canone concordato è diverso.
options: Micro | Base | Standard | Premium
fills Micro: CANONE_ANNUO = 3360
fills Base: CANONE_ANNUO = 6720
fills Standard: CANONE_ANNUO = 20160
fills Premium: CANONE_ANNUO = 45600

@@field CANONE_ANNUO
label: Canone annuale concordato
kind: amount

@@block ore_regia
label: A regia, senza pacchetto
explain: Gli interventi sono fatturati a consumo alla tariffa oraria di riferimento.

@@block ore_40
label: Pacchetto prepagato 40 h
explain: Tariffa oraria 140, costo del pacchetto 5’600 all'anno.

@@block ore_80
label: Pacchetto prepagato 80 h
explain: Tariffa oraria 133 (sconto 5%), costo del pacchetto 10’640 all'anno.

@@block ore_120
label: Pacchetto prepagato 120 h
explain: Tariffa oraria 126 (sconto 10%), costo del pacchetto 15’120 all'anno.

@@choice ore
label: Ore di intervento
options: ore_regia | ore_40 | ore_80 | ore_120
default: ore_regia

@@block reperibilita_no
label: Non attivata
explain: Nessuna reperibilità nei weekend e nei festivi.

@@block reperibilita_si
label: Attivata
explain: Reperibilità S1 nei weekend e nei festivi (9–18), solo profili Standard e Premium, 1’150 al mese.

@@choice reperibilita
label: Reperibilità S1 nei weekend e nei festivi
options: reperibilita_no | reperibilita_si
default: reperibilita_no`;
