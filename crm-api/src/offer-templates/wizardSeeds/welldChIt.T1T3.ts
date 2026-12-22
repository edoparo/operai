/**
 * "Progetto a corpo con SLA" (mockup T13, code `T1+T3`) in the offer markup of specs/20261115-crm-offer-wizard § Template text, converted from
 * the mockup of 2026-11-14: the header and signature the CRM draws are gone (DD-1), headings carry no number and the
 * mockup's layout markers are gone (DD-5), a literal CHF is `[VALUTA]` (DD-12), the cost table is `@@costs` (DD-13).
 *
 * Revision 3 (2026-12-22): the maintenance part follows WellD's SLA model («WellD_Modelli_SLA_v1.0.pdf», slaModel.ts):
 * the four profiles with their fee, the hours a regia or in a prepaid package, the weekend on-call option, the solar
 * year, and the «Modelli di servizio SLA» document as the annex SLA. The project part is unchanged. Revision 2 is
 * `revisions/welldChIt.T1T3.r2.ts`.
 */
import { SLA_COST_LINES, SLA_COST_NOTES, SLA_DECLARATIONS, SLA_HOURS, SLA_MODEL_ANNEX, SLA_ON_CALL, SLA_PROFILE_TABLE, SLA_TERM, slaInvoicing } from "./slaModel";

export const welldChItT1T3Text = `@@salutation Spett.le
@@acceptance Il Cliente

Con riferimento alle discussioni intercorse, abbiamo il piacere di sottoporVi la nostra migliore offerta per la fornitura in oggetto.

Il presente contratto viene stipulato tra [EMITTENTE], di seguito denominata «Fornitore», e **[CLIENTE]**, di seguito denominato «Cliente».

## DEFINIZIONI
@@step scope
**A corpo:** attività svolta dal Fornitore presso la propria sede o luogo da esso gestito e fatturata sulla base del rilascio di un prodotto o servizio.

**A regia:** attività svolta dal Fornitore su richiesta scritta del Cliente e fatturata sulla base del tempo effettivamente impiegato.

**Collaudo:** verifica, da parte del Cliente, che quanto consegnato corrisponda a quanto descritto nel par. 2.1{{allegato_a:: e nell'Allegato A}}.

**Change Request:** richiesta di nuove funzionalità o di modifica dei requisiti rispetto a quanto descritto nel par. 2.1{{allegato_a:: e nell'Allegato A}}.

**Canone:** corrispettivo fisso annuale, pagato in anticipo, dovuto per il presidio del servizio di supporto e manutenzione secondo il profilo scelto, indipendentemente dal numero di segnalazioni.

**Pacchetto ore:** monte ore prepagato e facoltativo destinato agli interventi di supporto e manutenzione, valido per l'anno solare. Le ore non utilizzate non sono riportabili all'anno successivo.

**Allegato SLA:** il documento «Modelli di servizio SLA» di WellD, versione 1.0, parte integrante del presente contratto.

## OGGETTO DELLA FORNITURA
### Progetto

Oggetto della fornitura è **[OGGETTO_A_CORPO]**{{?DESCRIZIONE_IN_UNA_FRASE::: **[DESCRIZIONE_IN_UNA_FRASE]**}}.{{?FUNZIONALITÀ_O_DELIVERABLE:: La fornitura comprende:}}

- {{?FUNZIONALITÀ_O_DELIVERABLE::**[FUNZIONALITÀ_O_DELIVERABLE]**}}

{{allegato_a::Il perimetro funzionale{{?VOCE_DI_STIMA:: e le stime}} {{?VOCE_DI_STIMA::sono dettagliati}}{{!VOCE_DI_STIMA::è dettagliato}} nell'**Allegato A**, parte integrante del presente contratto.}}

### Manutenzione e supporto

A partire dalla data di avvio del servizio (par. 3), il Fornitore eroga il servizio di supporto e manutenzione della piattaforma **[PIATTAFORMA]**, di seguito «Piattaforma», secondo il profilo **[PROFILO]** descritto nell'**Allegato SLA**, con ore di intervento {{ore_regia::a regia}}{{ore_40::in un Pacchetto prepagato di 40 ore}}{{ore_80::in un Pacchetto prepagato di 80 ore}}{{ore_120::in un Pacchetto prepagato di 120 ore}} (par. 5.3).

## ATTIVITÀ E TEMPISTICHE
{{?ATTIVITÀ::Per la realizzazione del progetto il Fornitore condurrà le seguenti attività:}}

- {{?ATTIVITÀ::**[ATTIVITÀ]**}}

Durata prevista: **[DURATA]** dall'inizio dei lavori. Tale stima è soggetta a variazioni in corso d'opera, fermo restando che al Cliente è garantita evidenza periodica dello stato di avanzamento dei lavori.

La data di avvio del servizio di manutenzione e supporto è **[DATA_AVVIO_SERVIZIO]**.

## CONDIZIONI DI FORNITURA
@@step conditions
Il progetto (par. 2.1) è fornito a corpo. Il servizio di supporto e manutenzione (par. 2.2) è fornito a Canone, con ore di intervento {{ore_regia::a regia}}{{ore_40::in Pacchetto ore prepagato}}{{ore_80::in Pacchetto ore prepagato}}{{ore_120::in Pacchetto ore prepagato}}. Le attività si svolgeranno di norma presso la sede del Fornitore e, per le attività di coordinamento, presso la sede indicata dal Cliente.

Le licenze di software specifici, da concordarsi preventivamente, sono a carico del Cliente.

La fornitura esclude quanto non esplicitamente dichiarato nel par. 2 e negli allegati.

### Trasferte

I costi riportati al par. 6 includono le trasferte in Canton Ticino, Svizzera. Eventuali altre trasferte, approvate per iscritto dal Cliente, saranno esposte a rimborso unitamente ai giustificativi di spesa.

### Collaudo e accettazione

Il Fornitore rende disponibile quanto realizzato in un ambiente di prova. Il Cliente lo verifica entro 10 giorni lavorativi e segnala le eventuali anomalie in un'unica lista, distinguendo tra:

- **non conformità**: quanto previsto dal par. 2.1{{allegato_a:: e dall'Allegato A}} che manca o non funziona;
- **nuove richieste**: quanto non previsto, gestito come Change Request (par. 4.3).

Il Fornitore corregge le non conformità e ripresenta la consegna. A verifica conclusa le Parti sottoscrivono il verbale di collaudo, anche per posta elettronica: è il momento dell'accettazione. In assenza di riscontro del Cliente entro 10 giorni lavorativi dalla messa a disposizione, la consegna si intende accettata.

### Change Request

Le richieste che escono dal perimetro descritto nel par. 2.1{{allegato_a:: e nell'Allegato A}} sono segnalate dal Fornitore prima di procedere. Il Cliente può scegliere tra:

a. richiedere una stima e una quotazione separata;
b. riconoscere per iscritto i tempi di intervento preventivati, alla tariffa a regia di 140.- [VALUTA]/ora oltre IVA.

In assenza di approvazione scritta la richiesta resta sospesa. Le stesse condizioni si applicano alle Change Request richieste dopo la data di avvio del servizio, che non consumano il Pacchetto ore.

### Collaborazione del Cliente

Il rispetto delle tempistiche del par. 3 presuppone che il Cliente:

- designi un referente unico con potere di approvazione;
- fornisca i materiali, i dati e gli accessi necessari{{?MATERIALI_DATI_ACCESSI::: **[MATERIALI_DATI_ACCESSI]**}};
- dia riscontro alle consegne intermedie entro 5 giorni lavorativi.

I ritardi dovuti al mancato rispetto di questi punti si riflettono sulle tempistiche del par. 3.

### Infrastruttura

L'infrastruttura di produzione della Piattaforma è **[INFRASTRUTTURA]**. Disponibilità, backup e ripristino seguono i livelli di servizio del fornitore di hosting o gli accordi specifici di progetto: il servizio di supporto e manutenzione non prevede una garanzia di uptime (sezione 6.2 dell'Allegato SLA). I costi dell'infrastruttura di produzione (hosting, domini, certificati, servizi di terzi) non sono inclusi nei costi del par. 6, salvo dove espressamente indicato.

{{ai::### Sistemi di Intelligenza Artificiale}}

{{ai::I costi di utilizzo dei sistemi di Intelligenza Artificiale di terzi impiegati dalla soluzione (modelli, token, servizi cloud dedicati) sono a carico del Cliente e non sono inclusi nei costi del par. 6.}}

## RISORSE, GARANZIA, MANUTENZIONE
### Risorse

Le risorse tecniche allocate dal Fornitore hanno competenze e qualifiche adeguate allo svolgimento delle attività assegnate. Le risorse possono variare nel corso della fornitura.

### Garanzia

Quanto sviluppato con la presente fornitura è rilasciato con un periodo di garanzia di 6 mesi dalla data di primo rilascio in produzione. La garanzia copre la risoluzione di difetti (bug) applicativi rispetto a quanto collaudato.

Durante il periodo di garanzia la correzione di tali difetti non comporta costi per il Cliente e non consuma il Pacchetto ore. Le segnalazioni sono gestite attraverso i canali e con i tempi di presa in carico del servizio di manutenzione e supporto (par. 5.3).

### Manutenzione e Service Level Agreement

Dalla data di avvio del servizio la Piattaforma è coperta dal servizio di supporto e manutenzione, erogato secondo il profilo **[PROFILO]** con i livelli di servizio, le garanzie e le esclusioni descritti nelle sezioni da 2 a 6 dell'Allegato SLA. Le giornate lavorative sono quelle previste dal Calendario Ufficiale della Repubblica e Cantone Ticino. Gli orari della fascia di copertura sono espressi in ora CET.

**Profilo di servizio e canone.** Il Cliente sceglie il profilo **[PROFILO]** tra i seguenti. Importi in [VALUTA], IVA esclusa.

${SLA_PROFILE_TABLE}

Canone annuale concordato per il profilo **[PROFILO]**: **[CANONE_ANNUO] [VALUTA]**, IVA esclusa.

**Ore di intervento.** ${SLA_HOURS}

**Opzioni.** ${SLA_ON_CALL}

## COSTI
@@step costs
@@costs position unit
@@line oggetto one_off | **[VOCE_DI_COSTO]**, secondo quanto al par. 2.1, a corpo | unit=deal | qty=1
@@total **TOTALE progetto, una tantum**
${SLA_COST_LINES}
@@total **TOTALE manutenzione e supporto, annuo**
@@end

**Note:**

- I costi si intendono IVA esclusa.
- Le voci del servizio di supporto e manutenzione decorrono dalla data di avvio del servizio e si rinnovano secondo il par. 7.
${SLA_COST_NOTES}

## DURATA, RINNOVO E DISDETTA
La presente offerta è valida per **[VALIDITA_GIORNI]** giorni solari.

Il servizio di supporto e manutenzione decorre dalla data di avvio del servizio, indicata al par. 3. La disdetta non incide sul progetto né sulla garanzia del par. 5.2.

${SLA_TERM}

## FATTURAZIONE
La fatturazione avviene in base al seguente piano.

Progetto:

- **[ACCONTO]**% acconto a inizio lavori;
- **[SALDO]**% alla consegna, previo collaudo.

Manutenzione e supporto:

${slaInvoicing("al par. 5.3")}

Le fatture di acconto sono pagabili a vista, le restanti a 30 giorni data fattura.

## CONDIZIONI GENERALI
@@step annexes
In aggiunta a quanto sopra specificato, valgono le seguenti Condizioni Generali di fornitura.

### Limitazione di responsabilità

Il Fornitore dichiara di esercitare il controllo diretto delle risorse fornite. Le responsabilità del Fornitore e delle sue risorse sono limitate all'esecuzione della fornitura in oggetto, che viene portata avanti a regola d'arte e in conformità con le specifiche concordate con il Cliente.

### Legislazione del lavoro

Il personale del Fornitore opera nel pieno rispetto della legislazione del lavoro. Qualora il Cliente necessitasse di documentazione in merito, sarà cura del Fornitore presentarla.

### Riservatezza e proprietà

Il Fornitore si impegna a mantenere la massima riservatezza per quanto concerne l'uso di documenti, disegni e informazioni di cui verrà a conoscenza per effetto del contratto di fornitura.

I diritti di proprietà, inclusi i diritti di proprietà intellettuale, siano essi registrabili o meno, di tutto quello che verrà sviluppato secondo il presente contratto apparterranno al Cliente.

Il Fornitore garantisce che quanto fornito in esecuzione del presente accordo non viola diritti di proprietà intellettuale o industriale di terzi.

### Privacy e trattamento dei dati personali

Il Cliente e il Fornitore si fanno entrambi garanti del rispetto delle norme vigenti sulla Privacy. Il Cliente è autorizzato a comunicare a terzi i dati del Fornitore per operazioni legate alla fornitura in oggetto. All'accettazione del presente contratto il Cliente accetta egualmente la politica sulla Privacy di [EMITTENTE], la cui documentazione integrale viene fornita su richiesta o allegata.

### Foro competente

Per qualsiasi controversia che dovesse sorgere in relazione al presente contratto di fornitura, il foro competente è quello di Lugano (Svizzera).

### Clausola di inefficacia

Nell'eventualità in cui una qualsiasi clausola del presente contratto dovesse in seguito risultare inefficace per un qualsiasi motivo giuridico, ciò non inficerà la validità delle restanti clausole. In luogo della norma inefficace si considererà come voluta e dichiarata quella regolamentazione giuridicamente valida che maggiormente si avvicinerà al senso e allo scopo della clausola inefficace e del contratto nel suo insieme, tenendo in considerazione la buona fede, l'usanza commerciale nonché gli usi e i costumi del settore. Eventuali lacune contrattuali saranno trattate analogamente.

@@OPT_START allegato_a
@@annex A Perimetro funzionale{{?VOCE_DI_STIMA:: e stime}}
@@subtitle [PIATTAFORMA]

Il presente allegato integra il par. 2.1 del contratto di fornitura Rif. **[RIF]**. Per il contenuto della fornitura e la sua accettazione fa fede il presente allegato; per tutto il resto fa fede il contratto.

## Che cosa viene consegnato
| Funzionalità o deliverable | Descrizione | Criterio di accettazione |
|---|---|---|
| **[FUNZIONALITÀ]** | **[DESCRIZIONE]** | **[CRITERIO]** |

@@OPT_START ?VOCE_DI_STIMA
## Stime
| Attività | Profilo | Giorni/uomo |
|---|---|---|
| **[VOCE_DI_STIMA]** | **[PROFILO_RISORSA]** | **[GG]** |
| **Totale** | | **[TOTALE_GG]** |
@@OPT_END

## Requisiti tecnici
- {{?PIATTAFORME_SUPPORTATE::Piattaforme, browser e dispositivi supportati: **[PIATTAFORME_SUPPORTATE]**}}
- {{?INTEGRAZIONI::Integrazioni con sistemi di terzi: **[INTEGRAZIONI]**}}
- {{?AMBIENTI::Ambienti: **[AMBIENTI]**}}

## Non incluso
- {{?ESCLUSIONE::**[ESCLUSIONE]**}}

@@OPT_START ?RESPONSABILITÀ_FORNITORE,RESPONSABILITÀ_CLIENTE
## Responsabilità
| A carico del Fornitore | A carico del Cliente |
|---|---|
| {{?RESPONSABILITÀ_FORNITORE::**[RESPONSABILITÀ_FORNITORE]**}}{{!RESPONSABILITÀ_FORNITORE::—}} | {{?RESPONSABILITÀ_CLIENTE::**[RESPONSABILITÀ_CLIENTE]**}}{{!RESPONSABILITÀ_CLIENTE::—}} |
@@OPT_END

@@OPT_END
${SLA_MODEL_ANNEX}

@@field CLIENTE
source: client

@@field EMITTENTE
source: issuer

@@field OGGETTO_A_CORPO
label: Oggetto a corpo
hint: Completa la frase «Oggetto della fornitura è …». La riga della tabella costi ha una voce sua.
example: es. la progettazione e lo sviluppo dell'app …

@@field VOCE_DI_COSTO
label: Voce di costo
hint: La riga della tabella costi, di solito più sintetica dell'oggetto della fornitura.
example: es. Sviluppo app mobile

@@field DESCRIZIONE_IN_UNA_FRASE
label: Descrizione in una frase
kind: longtext

@@field PIATTAFORMA
label: Piattaforma
example: Nome del software in manutenzione

@@field DURATA
label: Durata prevista
example: es. 4 mesi

@@field DATA_AVVIO_SERVIZIO
label: Data di avvio del servizio
example: una data, oppure «la data di messa in produzione»

${SLA_DECLARATIONS}

@@field VALUTA
source: currency

@@field MATERIALI_DATI_ACCESSI
label: Materiali, dati e accessi necessari
hint: Se vuoto, resta l'impegno generico a fornire quanto necessario.
kind: longtext

@@field INFRASTRUTTURA
label: Infrastruttura di produzione
options: gestita da WellD | gestita dal Cliente

@@field VALIDITA_GIORNI
label: Validità dell'offerta (giorni)
kind: number
source: validityDays

@@field ACCONTO
label: Acconto (%)
kind: percentage
default: 50

@@field SALDO
label: Saldo (%)
kind: percentage
compute: 100 - ACCONTO

@@field RIF
source: reference

@@field DESCRIZIONE
label: Descrizione

@@field CRITERIO
label: Criterio di accettazione

@@field PROFILO_RISORSA
label: Profilo

@@field GG
label: Giorni/uomo
kind: number

@@field TOTALE_GG
label: Totale giorni/uomo
kind: number
compute: sum(GG)

@@field PIATTAFORME_SUPPORTATE
label: Piattaforme, browser e dispositivi

@@field INTEGRAZIONI
label: Integrazioni con sistemi di terzi

@@field AMBIENTI
label: Ambienti

@@field RESPONSABILITÀ_FORNITORE
label: A carico del Fornitore
kind: longtext

@@field RESPONSABILITÀ_CLIENTE
label: A carico del Cliente
kind: longtext

@@list FUNZIONALITÀ_O_DELIVERABLE
label: Funzionalità o deliverable

@@list ATTIVITÀ
label: Attività

@@list ESCLUSIONE
label: Esclusioni

@@table FUNZIONALITÀ
label: Funzionalità o deliverable
columns: FUNZIONALITÀ, DESCRIZIONE, CRITERIO

@@table VOCE_DI_STIMA
label: Attività
columns: VOCE_DI_STIMA, PROFILO_RISORSA, GG
step: annexes

@@block allegato_a
label: Allegato A
explain: Perimetro funzionale e stime in allegato.

@@block ai
label: Sistemi di Intelligenza Artificiale
explain: La soluzione usa modelli o servizi AI di terzi: i costi d'uso sono a carico del Cliente.
`;
