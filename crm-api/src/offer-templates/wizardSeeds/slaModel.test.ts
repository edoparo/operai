/**
 * WellD's SLA model (owner, 2026-12-22: «WellD_Modelli_SLA_v1.0.pdf») in T3, revision 2, and T1+T3, revision 3: the
 * PDF's contract and its «Modelli di servizio SLA» annex, the profile that fills the fee, the hours a regia or in a
 * prepaid package, the weekend on-call option, the solar year. The mockup's texts these replace keep their own tests
 * (conversion.T3, conversion.T1T3, fidelity), because welld_it still derives from them (welldItIt.ts).
 */
import { describe, expect, it } from "bun:test";
import { chooseOption, initialAnswers, sampleContext, setField, type WizardAnswers } from "../../offers/engine/answers";
import { printable } from "../../offers/engine/printable";
import { resolveOffer } from "../../offers/engine/resolve";
import { parseTemplate, type TemplateAst } from "../../offers/engine/syntax";
import { costsOf } from "../../test-support/documentText";
import { SLA_MODEL_ANNEX } from "./slaModel";
import { WELLD_CH_IT_V1, type WizardSeedCode } from "./welldChIt";
import { BEFORE_SLA_MODEL, WELLD_IT_IT_V1 } from "./welldItIt";

const CODES: readonly WizardSeedCode[] = ["T3", "T1+T3"];
const sourceOf = (code: WizardSeedCode): string => WELLD_CH_IT_V1.find((seed) => seed.code === code)!.source;
const astOf = (code: WizardSeedCode): TemplateAst => parseTemplate(sourceOf(code)).ast;
const CONTEXT = sampleContext("it");

/** The cost lines a set of answers prints, by name, with their totals in whole francs. */
function lines(code: WizardSeedCode, answers: (ast: TemplateAst, start: WizardAnswers) => WizardAnswers): Record<string, number | null> {
  const ast = astOf(code);
  const resolved = resolveOffer(ast, answers(ast, initialAnswers(ast, CONTEXT)), CONTEXT, { reference: "0042/2026" });
  const out: Record<string, number | null> = {};
  for (const row of costsOf(resolved).rows) {
    if (row.type === "line") out[row.name.replace(/^cost:/, "")] = row.totalCents === null ? null : row.totalCents / 100;
    else out[`total:${row.label}`] = row.totalCents === null ? null : row.totalCents / 100;
  }
  return out;
}

const profile = (name: string) => (ast: TemplateAst, start: WizardAnswers) => setField(ast, start, "PROFILO", name);

describe("the two SLA texts read cleanly", () => {
  for (const code of CODES) {
    it(`${code}: no problem, not even a warning, and every character prints`, () => {
      const { problems } = parseTemplate(sourceOf(code));
      expect(problems).toEqual([]);
      expect(printable(sourceOf(code))).toBe(sourceOf(code).normalize("NFC"));
      expect(sourceOf(code)).not.toContain("WellD Sagl");
    });
  }

  it("share one annex, the PDF's seven sections in its order (the contract's «sezioni da 2 a 6» are its 2 to 6)", () => {
    for (const code of CODES) {
      expect(sourceOf(code), code).toContain(SLA_MODEL_ANNEX);
      const annexes = astOf(code).annexes.filter((annex) => annex.designation === "SLA");
      expect(annexes, code).toHaveLength(1);
      expect(annexes[0]!.sections.map((section) => section.heading)).toEqual([
        "Scopo del documento",
        "Come funziona il modello",
        "I quattro profili in sintesi",
        "Confronto dei livelli di servizio",
        "Canoni indicativi",
        "Opzioni ed esclusioni",
        "Come scegliere il profilo",
      ]);
      expect(sourceOf(code), code).toContain("descritti nelle sezioni da 2 a 6");
    }
  });
});

describe("T3 is the PDF's contract", () => {
  it("has its articles in its order, with the cost table after the option", () => {
    expect(astOf("T3").sections.map((section) => section.heading)).toEqual([
      "OGGETTO",
      "PROFILO DI SERVIZIO E CANONE",
      "ORE DI INTERVENTO",
      "OPZIONI",
      "COSTI",
      "DURATA, RINNOVO E DISDETTA",
      "FATTURAZIONE E PAGAMENTO",
      "CONDIZIONI GENERALI",
    ]);
  });

  it("keeps the PDF's wording where the CRM does not own the value", () => {
    const text = sourceOf("T3");
    for (const sentence of [
      "Il Cliente affida a WellD il supporto e la manutenzione della seguente applicazione o sito web, di seguito «Applicazione»",
      "Le giornate lavorative sono quelle previste dal Calendario Ufficiale della Repubblica e Cantone Ticino. Gli orari della fascia di copertura sono espressi in ora CET.",
      "Il rispetto dei tempi di servizio presuppone che il Cliente designi un referente unico e fornisca i dati e gli accessi necessari.",
      "Le ore del pacchetto valgono per l'anno solare e non sono riportabili all'anno successivo.",
      "con interventi effettivi fatturati al 150% della tariffa oraria",
      "Ciascuna parte può disdire il contratto per lettera raccomandata, con almeno 3 mesi di anticipo sulla scadenza.",
      "Il pacchetto ore prepagato è fatturato con le stesse scadenze del canone.",
      "Le ore a regia sono fatturate alla fine di ogni mese, in base agli interventi effettuati.",
      "1. **Limitazione di responsabilità.**",
      "6. **Clausola di inefficacia.**",
      "il foro competente è quello di Lugano (Svizzera).",
      "la politica sulla Privacy di [EMITTENTE]",
    ]) {
      expect(text).toContain(sentence);
    }
  });
});

describe("the profile fills the fee, which the person may change (the PDF's «canone annuale concordato, se diverso»)", () => {
  const FEES: Record<string, number> = { Micro: 3360, Base: 6720, Standard: 20160, Premium: 45600 };
  for (const code of CODES) {
    it(`${code}: each profile prints its fee as the yearly fee line`, () => {
      for (const [name, fee] of Object.entries(FEES)) expect(lines(code, profile(name)).canone, `${code} ${name}`).toBe(fee);
    });

    it(`${code}: an agreed fee replaces the profile's`, () => {
      const agreed = lines(code, (ast, start) => setField(ast, setField(ast, start, "PROFILO", "Standard"), "CANONE_ANNUO", 1_800_000));
      expect(agreed.canone).toBe(18000);
    });
  }
});

describe("the hours: a regia by default, or one of the three prepaid packages; the on-call option", () => {
  for (const code of CODES) {
    it(`${code}: a regia prints no package line; each package prints its hours at its rate`, () => {
      const regia = lines(code, profile("Base"));
      expect(Object.keys(regia).filter((name) => name.startsWith("ore_"))).toEqual([]);
      expect(regia.reperibilita).toBeUndefined();
      const packaged = (option: string) => lines(code, (ast, start) => chooseOption(ast, profile("Base")(ast, start), "ore", option));
      expect(packaged("ore_40").ore_40).toBe(5600);
      expect(packaged("ore_80").ore_80).toBe(10640);
      expect(packaged("ore_120").ore_120).toBe(15120);
    });

    it(`${code}: the on-call option is 1'150 a month for twelve months, in the yearly total`, () => {
      const all = lines(code, (ast, start) => chooseOption(ast, chooseOption(ast, profile("Premium")(ast, start), "ore", "ore_80"), "reperibilita", "reperibilita_si"));
      expect(all.reperibilita).toBe(13800);
      const yearly = Object.entries(all).filter(([name]) => name.startsWith("total:")).at(-1)![1];
      expect(yearly).toBe(45600 + 10640 + 13800);
    });
  }

  it("T1+T3 keeps the project's one-off total before the yearly one", () => {
    const totals = Object.keys(lines("T1+T3", profile("Base"))).filter((name) => name.startsWith("total:"));
    expect(totals).toEqual(["total:TOTALE progetto, una tantum", "total:TOTALE manutenzione e supporto, annuo"]);
  });
});

describe("welld_it is not WellD CH's SLA model", () => {
  it("derives its T3 and T1+T3 from the texts before it, so nothing it seeds changes", () => {
    for (const code of CODES) {
      const italian = WELLD_IT_IT_V1.find((seed) => seed.code === code)!.source;
      expect(BEFORE_SLA_MODEL[code], code).toBeDefined();
      expect(italian, code).not.toContain("Modelli di servizio SLA");
      expect(italian, code).not.toContain("Micro");
    }
  });
});
