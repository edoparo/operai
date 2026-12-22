/**
 * The product order forms (owner, 2026-12-22): one wizard template per WellD SaaS product, each the product's "Modulo
 * d'ordine" followed by the WellD SaaS licence contract and its DPA as annexes (saasLicence.ts). Unlike the seven
 * general seeds (welldChIt.ts, welldItIt.ts), a product belongs to ONE entity: Koordy is sold by welld_ch in CHF under
 * Swiss law, Sparkle by welld_it in EUR under Italian law.
 *
 * The checkboxes of the paper form are the wizard's choices and blocks: what the person picks prints, the rest does not,
 * and the price lists stay printed in full beside the cost table. Seeded by `seedProductTemplates`
 * (offerTemplates.routes.ts) under `<entity>-product-v1:<code>`, once per key (archived rows counting), like the others.
 */

import { SAAS_LICENCE_FIELDS, saasLicenceAnnexes } from "./saasLicence";

export type ProductSeedCode = "koordy" | "sparkle";

export interface ProductSeed {
  readonly code: ProductSeedCode;
  readonly entity: "welld_ch" | "welld_it";
  readonly seedKey: `${"welld_ch" | "welld_it"}-product-v1:${ProductSeedCode}`;
  readonly name: string;
  readonly description: string;
  readonly uses: readonly string[];
  /** The document title's Italian words (page 1, before the reference). */
  readonly documentTitle: string;
  readonly source: string;
}

export const KOORDY_TEXT = `@@salutation Spett.le
@@acceptance Il Cliente

Modulo d'ordine per la soluzione Koordy, emesso ai sensi del Contratto di licenza SaaS tra il Fornitore e il Cliente e da esso regolato. Importi in franchi svizzeri, IVA esclusa.

## DATI DEL CLIENTE
@@step scope

**Ragione sociale:** [CLIENTE]

**Sede legale:** [INDIRIZZO_CLIENTE]

**Referente:** [REFERENTE]

**Contatto di fatturazione:** [CONTATTO_FATTURAZIONE]

## ABBONAMENTO

| Voce | Condizioni |
|---|---|
| **Soluzione** | Koordy |
| **Metrica di licenza** | Utenti. Fanno stato gli account Utente attivi nel Servizio all'ultimo giorno di ciascun mese solare. |
| **Durata dell'impegno** | Annuale, con rinnovo tacito alle medesime condizioni per un ulteriore anno, salvo disdetta per raccomandata con preavviso di 3 mesi. |
| **Data di inizio** | [DATA_INIZIO] |
| **Data di rinnovo** | [DATA_RINNOVO] |

## CANONE DI LICENZA

| Tier | Utenti inclusi | Canone annuale | Utente aggiuntivo, al mese |
|---|---|---|---|
| **Koordy — Small** | 20 | 12'000 | 25 |
| **Koordy — Standard** | 50 | 20'000 | 25 |

Tier scelto: **{{tier_small::Koordy — Small}}{{tier_standard::Koordy — Standard}}**.

Utenti previsti all'avvio: **[UTENTI_PREVISTI]**.

Gli Utenti oltre quelli inclusi nel tier scelto sono fatturati a consuntivo, in base agli account attivi a fine mese. I costi di licenza escludono tutto ciò che non è esplicitamente dichiarato. Moduli aggiuntivi, integrazioni e consulenze sono quotati e fatturati separatamente.

## PIANO DI SUPPORTO
@@step conditions

Piano di supporto scelto: **{{supporto_incluso::Incluso}}{{supporto_base::Base}}{{supporto_standard::Standard}}{{supporto_premium::Premium}}**, secondo la sezione 7 del Contratto di licenza SaaS (Allegato CG).

In assenza di scelta si applica il piano Incluso. Tariffa a regia per le attività escluse dal supporto (nuove funzionalità, change request, affiancamento e handover a fine servizio): CHF 140 all'ora.

@@OPT_START setup
## ANALISI E SETUP

Servizio di analisi e setup iniziale, una tantum, a corpo.

**Attività comprese:** [ATTIVITA_SETUP]
@@OPT_END

## RIEPILOGO DEI COSTI
@@step costs
@@costs position unit
@@OPT_START tier_small
@@line canone_small yearly | Canone annuale Koordy — Small, 20 Utenti inclusi | unit=12000 | qty=1
@@OPT_END
@@OPT_START tier_standard
@@line canone_standard yearly | Canone annuale Koordy — Standard, 50 Utenti inclusi | unit=20000 | qty=1
@@OPT_END
@@OPT_START supporto_base
@@line supporto_base yearly | Piano di supporto Base, canone annuo | unit=? | qty=1
@@OPT_END
@@OPT_START supporto_standard
@@line supporto_standard yearly | Piano di supporto Standard, canone annuo | unit=? | qty=1
@@OPT_END
@@OPT_START supporto_premium
@@line supporto_premium yearly | Piano di supporto Premium, canone annuo | unit=? | qty=1
@@OPT_END
@@OPT_START setup
@@line setup one_off | Analisi e setup iniziale, una tantum, a corpo | unit=? | qty=1
@@OPT_END
@@total **TOTALE primo anno**
@@end

Importi in franchi svizzeri, IVA esclusa. Gli Utenti aggiuntivi (25 al mese ciascuno) non sono compresi nel totale: sono fatturati a consuntivo.

## TERMINI DI PAGAMENTO

- Canone annuale: fatturato in anticipo rispetto al periodo di riferimento.
- Utenti aggiuntivi: fatturati mensilmente, nel mese successivo al loro conteggio.
@@OPT_START setup
- Analisi e setup: fatturato una tantum all'avvio del servizio.
@@OPT_END
- Le fatture sono pagabili a 30 giorni data fattura.

## ACCETTAZIONE
@@step annexes

Con la firma del presente Modulo d'ordine il Cliente accetta il Contratto di licenza SaaS di WellD (Modello 1.0 del 17.12.2026), riportato nell'Allegato CG, incluso l'Allegato A — Contratto di elaborazione dati (DPA), che dichiara di avere ricevuto. Non è richiesta una firma separata del Contratto.

${saasLicenceAnnexes({ currency: "franchi svizzeri", law: "svizzero", court: "Lugano, Svizzera", dpaCourt: "Lugano, Svizzera" })}

${SAAS_LICENCE_FIELDS}

@@field INDIRIZZO_CLIENTE
source: clientAddress

@@field REFERENTE
label: Referente del Cliente
example: nome, email, telefono

@@field CONTATTO_FATTURAZIONE
label: Contatto di fatturazione
example: nome, email

@@field DATA_INIZIO
label: Data di inizio
kind: date

@@field DATA_RINNOVO
label: Data di rinnovo
kind: date

@@field UTENTI_PREVISTI
label: Utenti previsti all'avvio
kind: number

@@field ATTIVITA_SETUP
label: Attività comprese nell'analisi e setup
kind: longtext

@@block tier_small
label: Koordy — Small
explain: 20 Utenti inclusi, 12'000 all'anno.

@@block tier_standard
label: Koordy — Standard
explain: 50 Utenti inclusi, 20'000 all'anno.

@@choice tier
label: Tier
options: tier_small | tier_standard
default: tier_small

@@block supporto_incluso
label: Incluso
explain: Compreso nella licenza, presa in carico non garantita.

@@block supporto_base
label: Base
explain: Canone aggiuntivo; S1 preso in carico entro 1 giornata lavorativa.

@@block supporto_standard
label: Standard
explain: Canone aggiuntivo; S1 entro 6 ore, referente dedicato.

@@block supporto_premium
label: Premium
explain: Canone aggiuntivo; S1 entro 2 ore, Lun–Ven 8–20, referente dedicato con sostituto.

@@choice supporto
label: Piano di supporto
options: supporto_incluso | supporto_base | supporto_standard | supporto_premium
default: supporto_incluso

@@block setup
label: Analisi e setup
explain: Servizio di analisi e setup iniziale, una tantum, a corpo.
`;

export const SPARKLE_TEXT = `@@salutation Spett.le
@@acceptance Il Cliente

Modulo d'ordine per la soluzione Sparkle (moduli EMS e CER), emesso ai sensi del Contratto di licenza SaaS tra il Fornitore e il Cliente e da esso regolato.

**Entità e valuta.** Per Sparkle il Fornitore opera tramite la succursale [EMITTENTE]. Gli importi di questo modulo sono in euro, IVA esclusa.

## DATI DEL CLIENTE
@@step scope

**Ragione sociale:** [CLIENTE]

**Sede legale:** [INDIRIZZO_CLIENTE]

**Referente:** [REFERENTE]

**Contatto di fatturazione:** [CONTATTO_FATTURAZIONE]

**Data di inizio:** [DATA_INIZIO] · **Data di rinnovo:** [DATA_RINNOVO]

**Durata dell'impegno:** annuale, con rinnovo automatico salvo disdetta.

@@OPT_START ems
## MODULO EMS — ENERGY MANAGEMENT SYSTEM

### Licenza SaaS annuale

| Edizione e fascia | Punti inclusi | Canone annuale | Punto aggiuntivo, all'anno |
|---|---|---|---|
| **EMS Base — Small** | 30 | 4.500 | 125 |
| **EMS Base — Medium** | 100 | 9.500 | 70 |
| **EMS Avanzato — Small** | 30 | 8.000 | 150 |
| **EMS Avanzato — Medium** | 100 | 14.000 | 90 |
| **Enterprise, oltre 250 punti** | — | su preventivo | — |

Edizione e fascia scelte: **{{ems_enterprise::Enterprise, oltre 250 punti}}{{ems_small::{{ems_base::EMS Base}}{{ems_avanzato::EMS Avanzato}} — Small}}{{ems_medium::{{ems_base::EMS Base}}{{ems_avanzato::EMS Avanzato}} — Medium}}**.

Punti di misura attivi: **[PUNTI_ATTIVI]** · Numero di siti: **[NUMERO_SITI]**

- **EMS Base:** monitoraggio multivettore, dashboard personalizzabile, alert su soglie, reportistica standard.
- **EMS Avanzato:** comprende tutto EMS Base, più anomaly detection, baseline e profilo tipico, supporto ESG e previsioni dei consumi. È un'edizione alternativa a EMS Base, non si somma.
- **Conteggio dei punti:** i punti di misura si contano per Cliente, sommando tutti i siti: un solo canone e una sola fascia. La fascia Medium copre fino a 250 punti.
- **Fascia minima:** per consumi superiori a 2 GWh all'anno si applica almeno la fascia Medium.
- **Nuovo sito in corso di contratto:** supplemento di setup una tantum e ricalcolo del canone sui punti totali, in rateo dalla data di attivazione.

### Servizi EMS

| Voce | Fascia Small | Fascia Medium |
|---|---|---|
| Setup e formazione, una tantum | 3.500 | 5.500 |
| Supplemento setup per ogni sito aggiuntivo, una tantum | 1.250 | 1.250 |
| Canone SLA Base, annuale | 3.000 | 6.000 |
| Analisi e ottimizzazione energetica, una tantum | 6.500 | 11.000 |

Oltre 5 siti il setup è su preventivo. Per la fascia Enterprise tutti i servizi sono su richiesta.
@@OPT_END

@@OPT_START cer
## MODULO CER — COMMUNITY ENERGY RENEWAL

### Licenza SaaS annuale

Il canone è composto da un canone base, in funzione della potenza fotovoltaica totale della comunità, e da una componente di 15 euro all'anno per ogni POD attivo.

| Fascia di potenza | Canone base annuale | Setup e formazione, una tantum | Canone SLA Base, annuale |
|---|---|---|---|
| **Fino a 200 kW** | 1.500 | 1.000 | 1.000 |
| **200–600 kW** | 3.000 | 1.800 | 2.000 |
| **600 kW–1 MW** | 6.000 | 3.200 | 3.000 |
| **1–2 MW** | 10.000 | 5.000 | 5.000 |
| **Oltre 2 MW** | su richiesta | su richiesta | su richiesta |

Fascia di potenza scelta: **{{cer_200::Fino a 200 kW}}{{cer_600::200–600 kW}}{{cer_1000::600 kW–1 MW}}{{cer_2000::1–2 MW}}{{cer_oltre::Oltre 2 MW}}**.

Potenza totale: **[POTENZA_KW] kW** · POD attivi: **[POD_ATTIVI]**

{{cer_consulenza::Consulenza professionale CER (costituzione, bandi e incentivi, formazione dei membri), a corpo.}}
@@OPT_END

## SUPPORTO E CONDIZIONI COMUNI
@@step conditions

- **Canone SLA Base:** monitoraggio proattivo, presa in carico dei ticket, reporting mensile, SecOps reporting e patch di sicurezza. Senza Canone SLA Base si applica il piano Incluso della sezione 7 del Contratto di licenza SaaS (Allegato CG).
- **Interventi a consumo:** 55 euro all'ora in orario ordinario, 65 euro all'ora in orario straordinario; è possibile un pacchetto di ore prepagato.
- **Dispositivi di misura e connettività:** forniti su richiesta e quotati a parte.

{{?DEFINIZIONE_PUNTO::Definizione di punto di misura adottata: **[DEFINIZIONE_PUNTO]**.}}

## COSTI
@@step costs
@@costs position unit
@@OPT_START ems
@@OPT_START ems_small
@@OPT_START ems_base
@@line ems_base_small yearly | Licenza EMS Base — Small, 30 punti inclusi | unit=4500 | qty=1
@@OPT_END
@@OPT_START ems_avanzato
@@line ems_avanzato_small yearly | Licenza EMS Avanzato — Small, 30 punti inclusi | unit=8000 | qty=1
@@OPT_END
@@OPT_START ems_punti
@@OPT_START ems_base
@@line ems_punti_base_small yearly | Punti di misura aggiuntivi EMS Base — Small | unit=125 | qty=[PUNTI_AGGIUNTIVI]
@@OPT_END
@@OPT_START ems_avanzato
@@line ems_punti_avanzato_small yearly | Punti di misura aggiuntivi EMS Avanzato — Small | unit=150 | qty=[PUNTI_AGGIUNTIVI]
@@OPT_END
@@OPT_END
@@OPT_START ems_setup
@@line ems_setup_small one_off | Setup e formazione EMS, una tantum | unit=3500 | qty=1
@@OPT_END
@@OPT_START ems_siti
@@line ems_siti_small one_off | Supplemento setup per sito aggiuntivo, una tantum | unit=1250 | qty=[SITI_AGGIUNTIVI]
@@OPT_END
@@OPT_START ems_sla
@@line ems_sla_small yearly | Canone SLA Base EMS | unit=3000 | qty=1
@@OPT_END
@@OPT_START ems_analisi
@@line ems_analisi_small one_off | Analisi e ottimizzazione energetica, una tantum | unit=6500 | qty=1
@@OPT_END
@@OPT_END
@@OPT_START ems_medium
@@OPT_START ems_base
@@line ems_base_medium yearly | Licenza EMS Base — Medium, 100 punti inclusi | unit=9500 | qty=1
@@OPT_END
@@OPT_START ems_avanzato
@@line ems_avanzato_medium yearly | Licenza EMS Avanzato — Medium, 100 punti inclusi | unit=14000 | qty=1
@@OPT_END
@@OPT_START ems_punti
@@OPT_START ems_base
@@line ems_punti_base_medium yearly | Punti di misura aggiuntivi EMS Base — Medium | unit=70 | qty=[PUNTI_AGGIUNTIVI]
@@OPT_END
@@OPT_START ems_avanzato
@@line ems_punti_avanzato_medium yearly | Punti di misura aggiuntivi EMS Avanzato — Medium | unit=90 | qty=[PUNTI_AGGIUNTIVI]
@@OPT_END
@@OPT_END
@@OPT_START ems_setup
@@line ems_setup_medium one_off | Setup e formazione EMS, una tantum | unit=5500 | qty=1
@@OPT_END
@@OPT_START ems_siti
@@line ems_siti_medium one_off | Supplemento setup per sito aggiuntivo, una tantum | unit=1250 | qty=[SITI_AGGIUNTIVI]
@@OPT_END
@@OPT_START ems_sla
@@line ems_sla_medium yearly | Canone SLA Base EMS | unit=6000 | qty=1
@@OPT_END
@@OPT_START ems_analisi
@@line ems_analisi_medium one_off | Analisi e ottimizzazione energetica, una tantum | unit=11000 | qty=1
@@OPT_END
@@OPT_END
@@OPT_START ems_enterprise
@@line ems_enterprise yearly | Licenza EMS {{ems_base::Base}}{{ems_avanzato::Avanzato}} — Enterprise, oltre 250 punti, su preventivo | unit=? | qty=1
@@OPT_START ems_setup
@@line ems_setup_enterprise one_off | Setup e formazione EMS, una tantum, su preventivo | unit=? | qty=1
@@OPT_END
@@OPT_START ems_sla
@@line ems_sla_enterprise yearly | Canone SLA Base EMS, su preventivo | unit=? | qty=1
@@OPT_END
@@OPT_START ems_analisi
@@line ems_analisi_enterprise one_off | Analisi e ottimizzazione energetica, una tantum, su preventivo | unit=? | qty=1
@@OPT_END
@@OPT_END
@@OPT_END
@@OPT_START cer
@@OPT_START cer_200
@@line cer_base_200 yearly | Canone base CER, fino a 200 kW | unit=1500 | qty=1
@@OPT_START cer_setup
@@line cer_setup_200 one_off | Setup e formazione CER, una tantum | unit=1000 | qty=1
@@OPT_END
@@OPT_START cer_sla
@@line cer_sla_200 yearly | Canone SLA Base CER | unit=1000 | qty=1
@@OPT_END
@@OPT_END
@@OPT_START cer_600
@@line cer_base_600 yearly | Canone base CER, 200–600 kW | unit=3000 | qty=1
@@OPT_START cer_setup
@@line cer_setup_600 one_off | Setup e formazione CER, una tantum | unit=1800 | qty=1
@@OPT_END
@@OPT_START cer_sla
@@line cer_sla_600 yearly | Canone SLA Base CER | unit=2000 | qty=1
@@OPT_END
@@OPT_END
@@OPT_START cer_1000
@@line cer_base_1000 yearly | Canone base CER, 600 kW–1 MW | unit=6000 | qty=1
@@OPT_START cer_setup
@@line cer_setup_1000 one_off | Setup e formazione CER, una tantum | unit=3200 | qty=1
@@OPT_END
@@OPT_START cer_sla
@@line cer_sla_1000 yearly | Canone SLA Base CER | unit=3000 | qty=1
@@OPT_END
@@OPT_END
@@OPT_START cer_2000
@@line cer_base_2000 yearly | Canone base CER, 1–2 MW | unit=10000 | qty=1
@@OPT_START cer_setup
@@line cer_setup_2000 one_off | Setup e formazione CER, una tantum | unit=5000 | qty=1
@@OPT_END
@@OPT_START cer_sla
@@line cer_sla_2000 yearly | Canone SLA Base CER | unit=5000 | qty=1
@@OPT_END
@@OPT_END
@@OPT_START cer_oltre
@@line cer_base_oltre yearly | Canone base CER, oltre 2 MW, su richiesta | unit=? | qty=1
@@OPT_START cer_setup
@@line cer_setup_oltre one_off | Setup e formazione CER, una tantum, su richiesta | unit=? | qty=1
@@OPT_END
@@OPT_START cer_sla
@@line cer_sla_oltre yearly | Canone SLA Base CER, su richiesta | unit=? | qty=1
@@OPT_END
@@OPT_END
@@line cer_pod yearly | Componente POD attivi, 15 euro all'anno per POD | unit=15 | qty=[POD_ATTIVI]
@@OPT_START cer_consulenza
@@line cer_consulenza one_off | Consulenza professionale CER, a corpo | unit=? | qty=1
@@OPT_END
@@OPT_END
@@total **TOTALE primo anno**
@@end

Importi in euro, IVA esclusa. Gli interventi a consumo non sono compresi nel totale: sono fatturati a consuntivo mensile.

## TERMINI DI PAGAMENTO

- Canoni annuali: pagamento in anticipo, in un'unica soluzione.
- Setup, analisi e consulenza: fatturati una tantum alla messa in servizio.
- Interventi a consumo: fatturati a consuntivo mensile.
- Le fatture sono pagabili a 30 giorni data fattura.

## ACCETTAZIONE
@@step annexes

Con la firma del presente Modulo d'ordine il Cliente accetta il Contratto di licenza SaaS di WellD (Modello 1.0 del 17.12.2026), riportato nell'Allegato CG, incluso l'Allegato A — Contratto di elaborazione dati (DPA), che dichiara di avere ricevuto. Non è richiesta una firma separata del Contratto.

${saasLicenceAnnexes({ currency: "euro", law: "italiano", court: "Genova, Italia", dpaCourt: "Genova, Italia" })}

${SAAS_LICENCE_FIELDS}

@@field INDIRIZZO_CLIENTE
source: clientAddress

@@field REFERENTE
label: Referente del Cliente
example: nome, email, telefono

@@field CONTATTO_FATTURAZIONE
label: Contatto di fatturazione
example: nome, email

@@field DATA_INIZIO
label: Data di inizio
kind: date

@@field DATA_RINNOVO
label: Data di rinnovo
kind: date

@@field PUNTI_ATTIVI
label: Punti di misura attivi
kind: number

@@field NUMERO_SITI
label: Numero di siti
kind: number

@@field PUNTI_AGGIUNTIVI
label: Punti di misura oltre quelli inclusi
kind: number

@@field SITI_AGGIUNTIVI
label: Siti aggiuntivi
kind: number

@@field POTENZA_KW
label: Potenza fotovoltaica totale (kW)
kind: number

@@field POD_ATTIVI
label: POD attivi
kind: number

@@field DEFINIZIONE_PUNTO
label: Definizione di punto di misura adottata
kind: longtext

@@block ems
label: Modulo EMS
explain: Energy Management System: licenza annuale per punti di misura.
default: on

@@block ems_base
label: EMS Base
explain: Monitoraggio multivettore, dashboard, alert su soglie, reportistica standard.

@@block ems_avanzato
label: EMS Avanzato
explain: Tutto EMS Base, più anomaly detection, baseline, supporto ESG e previsioni.

@@choice ems_edizione
label: Edizione EMS
options: ems_base | ems_avanzato
default: ems_base

@@block ems_small
label: Small
explain: 30 punti inclusi.

@@block ems_medium
label: Medium
explain: 100 punti inclusi, fino a 250 punti; obbligatoria oltre 2 GWh all'anno.

@@block ems_enterprise
label: Enterprise
explain: Oltre 250 punti: canone e servizi su preventivo.

@@choice ems_fascia
label: Fascia EMS
options: ems_small | ems_medium | ems_enterprise
default: ems_small

@@block ems_punti
label: Punti aggiuntivi
explain: Punti di misura oltre quelli inclusi nella fascia, al prezzo annuo per punto.

@@block ems_setup
label: Setup e formazione EMS
explain: Una tantum, secondo la fascia.

@@block ems_siti
label: Siti aggiuntivi
explain: Supplemento setup di 1.250 per ogni sito aggiuntivo.

@@block ems_sla
label: Canone SLA Base EMS
explain: Annuale, secondo la fascia.

@@block ems_analisi
label: Analisi e ottimizzazione energetica
explain: Una tantum, secondo la fascia.

@@block cer
label: Modulo CER
explain: Community Energy Renewal: canone per fascia di potenza più 15 euro per POD attivo.

@@block cer_200
label: Fino a 200 kW

@@block cer_600
label: 200–600 kW

@@block cer_1000
label: 600 kW–1 MW

@@block cer_2000
label: 1–2 MW

@@block cer_oltre
label: Oltre 2 MW
explain: Canone e servizi su richiesta.

@@choice cer_fascia
label: Fascia di potenza CER
options: cer_200 | cer_600 | cer_1000 | cer_2000 | cer_oltre
default: cer_200

@@block cer_setup
label: Setup e formazione CER
explain: Una tantum, secondo la fascia di potenza.

@@block cer_sla
label: Canone SLA Base CER
explain: Annuale, secondo la fascia di potenza.

@@block cer_consulenza
label: Consulenza professionale CER
explain: Costituzione, bandi e incentivi, formazione dei membri; a corpo.
`;

export const PRODUCT_SEEDS: readonly ProductSeed[] = [
  {
    code: "koordy",
    entity: "welld_ch",
    seedKey: "welld_ch-product-v1:koordy",
    name: "Koordy — Modulo d'ordine SaaS",
    description: "Licenza SaaS Koordy per Utenti (tier Small o Standard), piano di supporto, con Contratto di licenza e DPA.",
    uses: ["SaaS", "Koordy", "Licenze"],
    documentTitle: "MODULO D'ORDINE SAAS KOORDY",
    source: KOORDY_TEXT,
  },
  {
    code: "sparkle",
    entity: "welld_it",
    seedKey: "welld_it-product-v1:sparkle",
    name: "Sparkle — Modulo d'ordine SaaS",
    description: "Licenze SaaS Sparkle, moduli EMS e CER, con servizi, Contratto di licenza e DPA.",
    uses: ["SaaS", "Sparkle", "EMS", "CER"],
    documentTitle: "MODULO D'ORDINE SAAS SPARKLE",
    source: SPARKLE_TEXT,
  },
];
