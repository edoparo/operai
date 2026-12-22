/**
 * The seven wizard templates welld_it ships in Italian (owner, 2026-12-17; specs/20261115-crm-offer-wizard AC-9.1 as
 * amended): the welld_ch texts (`welldChIt.ts`, at their current revision) with every Swiss reference replaced by its
 * Italian counterpart, as the owner chose it — court of Milan and Italian law, travel in Lombardy, Italian national
 * holidays, data centres in the European Union, the GDPR and the Garante instead of the LPD and the IFPDT, and the rate
 * written "140 [VALUTA]/ora + IVA". The issuer is already the entity profile (`[EMITTENTE]`), so nothing else changes.
 *
 * The texts are derived, not copied: each replacement names the exact CH wording it replaces and must be found, and the
 * result must hold no Swiss reference (`SWISS`), else this module throws at import. A later revision of a CH text
 * therefore reaches a NEW welld_it row only through a new key prefix here; a row already seeded is never rewritten.
 *
 * WellD's SLA model (2026-12-22, slaModel.ts) is WellD CH's: its profiles, fees in francs and Swiss calendar are not
 * welld_it's. T3 and T1+T3 are therefore derived from the CH texts as they were before it (`BEFORE_SLA_MODEL`), so a
 * welld_it row seeded now holds what one seeded before it holds.
 */

import { WELLD_CH_IT_V1, type WizardSeedCode } from "./welldChIt";
import { welldChItT1T3TextR2 } from "./revisions/welldChIt.T1T3.r2";
import { welldChItT3TextR1 } from "./revisions/welldChIt.T3.r1";

export interface ItalianWizardSeed {
  readonly code: WizardSeedCode;
  /** `welld-it-it-v1:<code>`: one row per key per entity, archived rows counting (the partial unique index). */
  readonly seedKey: `welld-it-it-v1:${WizardSeedCode}`;
  readonly name: string;
  readonly description: string;
  readonly uses: readonly string[];
  readonly source: string;
}

/** Each pair: the CH wording (exact) and the Italian one. Applied to every text, in order; each must match somewhere. */
export const ITALIAN_REPLACEMENTS: readonly (readonly [string | RegExp, string])[] = [
  ["il foro competente è quello di Lugano (Svizzera).", "il foro competente è quello di Milano."],
  [
    "è competente il foro di Lugano (Svizzera). Si applica il diritto svizzero.",
    "è competente il foro di Milano. Si applica il diritto italiano.",
  ],
  ["le trasferte in Canton Ticino, Svizzera.", "le trasferte in Lombardia."],
  ["secondo il calendario ufficiale della Repubblica e Cantone Ticino", "secondo il calendario dei giorni festivi nazionali italiani"],
  ["esclusi i giorni festivi ufficiali della Repubblica e Cantone Ticino", "esclusi i giorni festivi nazionali italiani"],
  ["fornitori con data center in Svizzera", "fornitori con data center nell'Unione europea"],
  [
    "nel rispetto della Legge federale sulla protezione dei dati (LPD) e, ove applicabile, del GDPR.",
    "nel rispetto del Regolamento (UE) 2016/679 (GDPR) e della normativa italiana in materia di protezione dei dati personali.",
  ],
  ["al di fuori della Svizzera o dello Spazio Economico Europeo", "al di fuori dello Spazio Economico Europeo"],
  [
    "riconosciute dall'Incaricato federale della protezione dei dati e della trasparenza (IFPDT) e dalla Commissione europea.",
    "riconosciute dalla Commissione europea o dal Garante per la protezione dei dati personali.",
  ],
  [
    "Il presente allegato è regolato dal diritto svizzero, in particolare dalla Legge federale sulla protezione dei dati (LPD). Per le controversie è competente il foro di Lugano (Svizzera).",
    "Il presente allegato è regolato dal diritto italiano e dal Regolamento (UE) 2016/679 (GDPR). Per le controversie è competente il foro di Milano.",
  ],
  [/(\d+)\.- \[VALUTA\]\/ora oltre IVA/g, "$1 [VALUTA]/ora + IVA"],
  [/(\d+)\.- \[VALUTA\]\/ora/g, "$1 [VALUTA]/ora"],
];

/** Wording that must not survive in a welld_it text. */
export const SWISS = /Svizzer|svizzer|Canton|Ticino|Lugano|Incaricato federale|Legge federale|\bLPD\b|IFPDT|\d\.- /;

function italianise(texts: readonly string[]): string[] {
  let out = [...texts];
  for (const [from, to] of ITALIAN_REPLACEMENTS) {
    const hits = out.filter((text) => (typeof from === "string" ? text.includes(from) : new RegExp(from.source).test(text))).length;
    if (hits === 0) throw new Error(`welldItIt: the CH wording "${String(from)}" is in no text; update ITALIAN_REPLACEMENTS`);
    out = out.map((text) => (typeof from === "string" ? text.split(from).join(to) : text.replace(from, to)));
  }
  out.forEach((text, i) => {
    const left = SWISS.exec(text);
    if (left) throw new Error(`welldItIt: ${WELLD_CH_IT_V1[i]!.code} still holds "${left[0]}"; add a replacement`);
  });
  return out;
}

/** The CH texts welld_it derives from where they are not the current ones (see above). */
export const BEFORE_SLA_MODEL: Partial<Record<WizardSeedCode, string>> = { T3: welldChItT3TextR1, "T1+T3": welldChItT1T3TextR2 };

const SOURCES = italianise(WELLD_CH_IT_V1.map((seed) => BEFORE_SLA_MODEL[seed.code] ?? seed.source));

/** The seven seeds, in the CH order, with the same names, descriptions and uses. */
export const WELLD_IT_IT_V1: readonly ItalianWizardSeed[] = WELLD_CH_IT_V1.map((seed, i) => ({
  code: seed.code,
  seedKey: `welld-it-it-v1:${seed.code}`,
  name: seed.name,
  description: seed.description,
  uses: seed.uses,
  source: SOURCES[i]!,
}));
