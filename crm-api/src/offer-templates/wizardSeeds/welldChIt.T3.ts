/**
 * "Manutenzione e SLA" (code `T3`), revision 2 (2026-12-22): the contract of WellD's SLA model («WellD_Modelli_SLA_v1.0.pdf»,
 * "Contratto di supporto e manutenzione applicativa"), with the «Modelli di servizio SLA» document as its annex
 * (slaModel.ts). The PDF's articles 1 to 7 are the sections, in its order, with one section added: the cost table the
 * CRM prints (DD-13), after the option, so the PDF's articles 5, 6 and 7 are sections 6, 7 and 8. The check boxes are
 * the wizard's choices (profile, hours, on-call), the "canone annuale concordato" is the fee the profile fills and the
 * person may change, the client's details are the deal's. Revision 1 (the mockup's T3, three profiles and the long
 * annex) is `revisions/welldChIt.T3.r1.ts`. The text has no backslash, backtick or template placeholder except the
 * shared pieces, so a plain template literal holds it as it is.
 */
import {
  SLA_COST_LINES,
  SLA_COST_NOTES,
  SLA_DECLARATIONS,
  SLA_HOURS,
  SLA_MODEL_ANNEX,
  SLA_ON_CALL,
  SLA_PROFILE_TABLE,
  SLA_TERM,
  slaInvoicing,
} from "./slaModel";

export const welldChItT3Text = `@@salutation Spett.le
@@acceptance Il Cliente

Con riferimento alle discussioni intercorse, abbiamo il piacere di sottoporVi la nostra migliore offerta per la fornitura in oggetto.

Il presente contratto di supporto e manutenzione applicativa viene stipulato tra [EMITTENTE]{{?INDIRIZZO_EMITTENTE::, [INDIRIZZO_EMITTENTE]}}, di seguito «WellD» o «Fornitore», e **[CLIENTE]**{{?INDIRIZZO_CLIENTE::, [INDIRIZZO_CLIENTE]}}{{?IDI_CLIENTE::, [IDI_CLIENTE]}}, di seguito «Cliente».

{{?REFERENTE_CLIENTE::Referente del Cliente: **[REFERENTE_CLIENTE]**{{?EMAIL_REFERENTE_CLIENTE::, [EMAIL_REFERENTE_CLIENTE]}}.}}

## OGGETTO
@@step scope
Il Cliente affida a WellD il supporto e la manutenzione della seguente applicazione o sito web, di seguito «Applicazione»: **[PIATTAFORMA]**.{{?PERIMETRO:: Ambienti e perimetro: **[PERIMETRO]**.}}

Il servizio è erogato secondo il profilo scelto al par. 2, con i livelli di servizio, le garanzie e le esclusioni descritti nelle sezioni da 2 a 6 del documento «Modelli di servizio SLA» di WellD, versione 1.0, allegato al presente contratto (Allegato SLA) e sua parte integrante. La fornitura esclude quanto non esplicitamente dichiarato.

{{attivazione::Il servizio comprende inoltre l'**attivazione del servizio**, una tantum: acquisizione del codice sorgente e della documentazione dell'Applicazione, configurazione degli ambienti e degli accessi.}}

Le giornate lavorative sono quelle previste dal Calendario Ufficiale della Repubblica e Cantone Ticino. Gli orari della fascia di copertura sono espressi in ora CET.

Il rispetto dei tempi di servizio presuppone che il Cliente designi un referente unico e fornisca i dati e gli accessi necessari.

## PROFILO DI SERVIZIO E CANONE
@@step conditions
Il Cliente sceglie il profilo **[PROFILO]** tra i seguenti. Importi in [VALUTA], IVA esclusa.

${SLA_PROFILE_TABLE}

Canone annuale concordato per il profilo **[PROFILO]**: **[CANONE_ANNUO] [VALUTA]**, IVA esclusa.

## ORE DI INTERVENTO
${SLA_HOURS}

## OPZIONI
${SLA_ON_CALL}

## COSTI
@@step costs
@@costs position unit
${SLA_COST_LINES}
@@OPT_START attivazione
@@line attivazione one_off | Attivazione del servizio, una tantum | unit=? | qty=1
@@OPT_END
@@total **TOTALE primo anno**
@@end

**Note:**

- I costi si intendono IVA esclusa.
${SLA_COST_NOTES}
- {{attivazione::L'attivazione del servizio è fatturata una sola volta, all'avvio del servizio.}}

## DURATA, RINNOVO E DISDETTA
La presente offerta è valida per **[VALIDITA_GIORNI]** giorni solari.

Data di decorrenza: **[DATA_AVVIO_SERVIZIO]**.

${SLA_TERM}

## FATTURAZIONE E PAGAMENTO
${slaInvoicing("al par. 2")}
- {{attivazione::L'attivazione del servizio è fatturata all'avvio del servizio, in soluzione unica.}}
- Le fatture sono pagabili a 30 giorni data fattura.
- I costi si intendono IVA esclusa.

## CONDIZIONI GENERALI
@@step annexes
In aggiunta a quanto sopra specificato, valgono le seguenti Condizioni Generali di fornitura.

1. **Limitazione di responsabilità.** Il Fornitore dichiara di esercitare il controllo diretto delle risorse fornite. Le responsabilità del Fornitore e delle sue risorse sono limitate all'esecuzione della fornitura in oggetto, che viene portata avanti a regola d'arte e in conformità con le specifiche concordate con il Cliente.
2. **Legislazione del lavoro.** Il personale del Fornitore opera nel pieno rispetto della legislazione del lavoro. Qualora il Cliente necessitasse di documentazione in merito, sarà cura del Fornitore presentarla.
3. **Riservatezza e proprietà.** Il Fornitore si impegna a mantenere la massima riservatezza per quanto concerne l'uso di documenti, disegni e informazioni di cui verrà a conoscenza per effetto del contratto di fornitura. I diritti di proprietà, inclusi i diritti di proprietà intellettuale, siano essi registrabili o meno, di tutto quello che verrà sviluppato secondo il presente contratto apparterranno al Cliente. Il Fornitore garantisce che quanto fornito in esecuzione del presente accordo non viola diritti di proprietà intellettuale o industriale di terzi.
4. **Privacy e trattamento dei dati personali.** Il Cliente e il Fornitore si fanno entrambi garanti del rispetto delle norme vigenti sulla Privacy. Il Cliente è autorizzato a comunicare a terzi i dati del Fornitore per operazioni legate alla fornitura in oggetto. All'accettazione del presente contratto il Cliente accetta egualmente la politica sulla Privacy di [EMITTENTE], la cui documentazione integrale viene fornita su richiesta o allegata.
5. **Foro competente.** Per qualsiasi controversia che dovesse sorgere in relazione al presente contratto di fornitura, il foro competente è quello di Lugano (Svizzera).
6. **Clausola di inefficacia.** Nell'eventualità in cui una qualsiasi clausola del presente contratto dovesse in seguito risultare inefficace per un qualsiasi motivo giuridico, ciò non inficerà la validità delle restanti clausole. In luogo della norma inefficace si considererà come voluta e dichiarata quella regolamentazione giuridicamente valida che maggiormente si avvicinerà al senso e allo scopo della clausola inefficace e del contratto nel suo insieme, tenendo in considerazione la buona fede, l'usanza commerciale nonché gli usi e i costumi del settore. Eventuali lacune contrattuali saranno trattate analogamente.

${SLA_MODEL_ANNEX}

@@field CLIENTE
source: client

@@field INDIRIZZO_CLIENTE
source: clientAddress

@@field IDI_CLIENTE
label: Numero IDI / partita IVA del Cliente
example: CHE-123.456.789

@@field REFERENTE_CLIENTE
source: contacts

@@field EMAIL_REFERENTE_CLIENTE
label: E-mail del referente del Cliente

@@field EMITTENTE
source: issuer

@@field INDIRIZZO_EMITTENTE
source: issuerAddress

@@field PIATTAFORMA
label: Applicazione
example: Nome dell'applicazione o del sito web in manutenzione

@@field PERIMETRO
label: Ambienti e perimetro
example: produzione e staging, applicazione web e API

${SLA_DECLARATIONS}

@@field VALUTA
source: currency

@@field VALIDITA_GIORNI
label: Validità dell'offerta (giorni)
kind: number
source: validityDays

@@field DATA_AVVIO_SERVIZIO
label: Data di decorrenza
example: una data, oppure «la data di messa in produzione»

@@field RIF
source: reference

@@block attivazione
label: Attivazione del servizio
explain: Voce una tantum per la presa in carico di un'applicazione non sviluppata da WellD.
`;
