// Every limit and rule, each with the source it came from. data/clinical-review.md lists them for a clinician.

import limitRows from "../../data/rules/limits.json";
import highRows from "../../data/rules/highs.json";
import factRows from "../../data/rules/facts.json";

export type Limit = { ingredient: string; maxDay: number; stopDay: number; maxTimes: number; longTerm: boolean; source: string; quote: string; highest?: { mg: number; source: string; quote: string } };
type High = { ingredient: string; mg: number; source: string; quote: string };
/** The highest dose an official source gives for any use, when it is above our stop line. */
const HIGHS = new Map((highRows as High[]).map((h) => [h.ingredient, h]));
/**
 * Usual adult maximum in mg a day, and the total that stops a print.
 * A stop never sits below a published standard dose, such as cefixime 1,200 mg for typhoid.
 */
export const LIMITS = new Map(
  (limitRows as Limit[]).filter((l) => l.source).map((l) => {
    const high = HIGHS.get(l.ingredient);
    return [l.ingredient, high && high.mg > l.stopDay ? { ...l, stopDay: high.mg, highest: high } : l] as const;
  }),
);

/** A first dose that its label gives above the usual day's most. */
export const LOADING = new Map([
  // `elder` is the most the label gives without a word of caution at 75 or over.
  ["CLOPIDOGREL", { mg: 600, elder: 300, source: "EU product information, Plavix, section 4.2, https://www.ema.europa.eu/en/documents/product-information/plavix-epar-product-information_en.pdf", quote: "Clopidogrel should be initiated at a loading dose of 600 mg in patients undergoing primary PCI" }],
]);

type Fact = { kind: string; name: string; source: string; quote: string };
const FACTS = factRows as Fact[];
const source = (kind: string, name: string) => {
  const f = FACTS.find((x) => x.kind === kind && x.name === name);
  return f ? `${f.source}: "${f.quote.slice(0, 200)}"` : "";
};

/** Weekly by ingredient, form and strength, because some of these also come as a daily tablet. */
export const WEEKLY: { ingredient: string; applies: (mg: number | null, form: string) => boolean; source: string }[] = [
  { ingredient: "METHOTREXATE", applies: (mg, form) => form !== "gel" && !(form === "injection" && mg !== null && mg > 30), source: source("weekly", "METHOTREXATE") },
  { ingredient: "ALENDRONIC ACID", applies: (mg) => mg !== null && mg >= 35, source: source("weekly", "ALENDRONIC ACID") },
  { ingredient: "RISEDRONIC ACID", applies: (mg) => mg !== null && mg >= 35, source: source("weekly", "RISEDRONIC ACID") },
  { ingredient: "SEMAGLUTIDE", applies: (_, form) => form === "injection", source: source("weekly", "SEMAGLUTIDE") },
  { ingredient: "DULAGLUTIDE", applies: () => true, source: source("weekly", "DULAGLUTIDE") },
];
/** 60,000 IU vitamin D comes as a weekly dose in practice. Taken daily it is fifteen times the daily upper limit. */
export const VITAMIN_D_HIGH_IU = 50000;
export const VITAMIN_D_UPPER = "Institute of Medicine 2011, Dietary Reference Intakes for Calcium and Vitamin D, chapter 6: adult upper intake level 4,000 IU a day, https://www.ncbi.nlm.nih.gov/books/NBK56058/";

export type AllergyClass = { name: string; heard: string; members: string[]; source: string };
/** `heard` finds the class in the words of an allergy. Members clash with each other. */
export const ALLERGY_CLASSES: AllergyClass[] = [
  { name: "penicillin", heard: "penicillins?|penicilin|penicillan|pencillin|पेनिसिलिन|பென்சிலின்|பெனிசிலின்", members: ["AMOXICILLIN", "AMPICILLIN", "CLOXACILLIN", "DICLOXACILLIN", "FLUCLOXACILLIN", "PIPERACILLIN", "BENZYLPENICILLIN", "BENZATHINE BENZYLPENICILLIN", "PENICILLIN G", "PENICILLIN G BENZATHINE", "PENICILLIN V", "PHENOXYMETHYLPENICILLIN", "TICARCILLIN", "BACAMPICILLIN", "SULTAMICILLIN"], source: source("allergy", "PENICILLINS") },
  { name: "cephalosporin", heard: "cephalosporins?|cefalosporins?|सेफालोस्पोरिन", members: ["CEFIXIME", "CEFUROXIME", "CEFPODOXIME", "CEFALEXIN", "CEFADROXIL", "CEFACLOR", "CEFDINIR", "CEFTRIAXONE", "CEFOTAXIME", "CEFTAZIDIME", "CEFEPIME", "CEFOPERAZONE", "CEFAZOLIN", "CEFPROZIL", "CEFDITOREN", "CEFTIBUTEN"], source: source("allergy", "CEPHALOSPORINS") },
  { name: "macrolide", heard: "macrolides?|mycin", members: ["AZITHROMYCIN", "ERYTHROMYCIN", "CLARITHROMYCIN", "ROXITHROMYCIN"], source: source("allergy", "MACROLIDES") },
  { name: "quinolone", heard: "quinolones?|fluoroquinolones?|floxacin", members: ["CIPROFLOXACIN", "LEVOFLOXACIN", "OFLOXACIN", "NORFLOXACIN", "MOXIFLOXACIN", "GATIFLOXACIN", "GEMIFLOXACIN", "PRULIFLOXACIN", "NADIFLOXACIN", "SPARFLOXACIN"], source: source("allergy", "QUINOLONES") },
  { name: "tetracycline", heard: "tetracyclines?", members: ["DOXYCYCLINE", "MINOCYCLINE", "TETRACYCLINE", "OXYTETRACYCLINE", "TIGECYCLINE"], source: source("allergy", "TETRACYCLINES") },
  { name: "sulfa", heard: "sulfa|sulpha|sulfonamides?|sulphonamides?|sulfa drugs?|sulfur drugs?|सल्फा|சல்ஃபா|சல்பா", members: ["SULFAMETHOXAZOLE", "SULFADIAZINE", "SILVER SULFADIAZINE", "SULFADOXINE", "SULFASALAZINE", "SULFACETAMIDE"], source: source("allergy", "SULFONAMIDE ANTIBIOTICS") },
  { name: "aspirin or painkiller", heard: "nsaids?|painkillers?|pain killers?|दर्द की दवा|dard ki (?:dawa|dawai|goli)|brufen group", members: ["ASPIRIN", "IBUPROFEN", "DICLOFENAC", "ACECLOFENAC", "NAPROXEN", "KETOROLAC", "MEFENAMIC ACID", "PIROXICAM", "MELOXICAM", "ETORICOXIB", "CELECOXIB", "NIMESULIDE", "INDOMETACIN", "INDOMETHACIN", "KETOPROFEN", "DEXKETOPROFEN", "FLURBIPROFEN", "LORNOXICAM", "ETODOLAC", "TENOXICAM", "FENOPROFEN"], source: source("allergy", "NSAIDS") },
  { name: "nitroimidazole", heard: "nitroimidazoles?", members: ["METRONIDAZOLE", "TINIDAZOLE", "ORNIDAZOLE", "SECNIDAZOLE", "SATRANIDAZOLE"], source: source("allergy", "NITROIMIDAZOLES") },
  { name: "acid blocker", heard: "ppis?|proton pump inhibitors?", members: ["PANTOPRAZOLE", "OMEPRAZOLE", "ESOMEPRAZOLE", "RABEPRAZOLE", "LANSOPRAZOLE", "DEXLANSOPRAZOLE", "DEXRABEPRAZOLE", "ILAPRAZOLE"], source: source("allergy", "PPIS") },
  { name: "ACE inhibitor", heard: "ace inhibitors?", members: ["RAMIPRIL", "ENALAPRIL", "LISINOPRIL", "PERINDOPRIL", "CAPTOPRIL", "QUINAPRIL", "FOSINOPRIL", "TRANDOLAPRIL"], source: source("allergy", "ACE INHIBITORS") },
  { name: "cetirizine", heard: "cetirizines?", members: ["CETIRIZINE", "LEVOCETIRIZINE", "HYDROXYZINE"], source: source("allergy", "CETIRIZINE GROUP") },
  { name: "carbamazepine", heard: "carbamazepines?", members: ["CARBAMAZEPINE", "OXCARBAZEPINE", "ESLICARBAZEPINE"], source: source("allergy", "CARBAMAZEPINE GROUP") },
];
/** Related, but not close enough to stop a print. */
export const PENICILLIN_CEPHALOSPORIN = source("allergy", "PENICILLIN AND CEPHALOSPORIN");

const preg = (name: string) => source("pregnancy", name);
export const PREGNANCY: { members: string[]; source: string }[] = [
  { members: ["DOXYCYCLINE", "MINOCYCLINE", "TETRACYCLINE"], source: preg("DOXYCYCLINE") },
  { members: ["TELMISARTAN", "LOSARTAN", "OLMESARTAN", "VALSARTAN", "CANDESARTAN", "IRBESARTAN", "AZILSARTAN"], source: preg("TELMISARTAN") },
  { members: ["RAMIPRIL", "ENALAPRIL", "LISINOPRIL", "PERINDOPRIL"], source: preg("RAMIPRIL") },
  { members: ["ISOTRETINOIN", "ACITRETIN"], source: preg("ISOTRETINOIN") },
  { members: ["METHOTREXATE"], source: preg("METHOTREXATE") },
  { members: ["VALPROATE"], source: preg("VALPROATE") },
  { members: ["WARFARIN", "ACENOCOUMAROL"], source: preg("WARFARIN") },
  { members: ["ATORVASTATIN", "ROSUVASTATIN", "SIMVASTATIN"], source: preg("ATORVASTATIN") },
];

const NSAIDS = ALLERGY_CLASSES.find((c) => c.name === "aspirin or painkiller")!.members;
/** Low-dose aspirin beside a painkiller is often meant, so it is left out of "two painkillers". */
const PAINKILLERS = NSAIDS.filter((i) => i !== "ASPIRIN");
const NITRATES = ["NITROGLYCERIN", "ISOSORBIDE MONONITRATE", "ISOSORBIDE DINITRATE", "NICORANDIL"];
const VKA = ["WARFARIN", "ACENOCOUMAROL"];
const both = (name: string) => source("pair", name);
/**
 * Well-known pairs that hurt people, and nothing wider: an alert on everything is an alert nobody reads.
 * Amber only. `risk` finishes "The label warns of". `anyForm` counts sprays and ointments too.
 */
export const PAIRS: { a: string[]; b: string[]; risk: string; source: string; anyForm?: true }[] = [
  { a: NITRATES, b: ["SILDENAFIL", "TADALAFIL", "VARDENAFIL"], risk: "dangerously low blood pressure", source: both("NITRATE WITH PDE5"), anyForm: true },
  { a: [...VKA, "RIVAROXABAN", "APIXABAN", "DABIGATRAN"], b: NSAIDS, risk: "bleeding", source: both("ANTICOAGULANT WITH NSAID") },
  { a: VKA, b: ["METRONIDAZOLE"], risk: "bleeding", source: both("WARFARIN WITH METRONIDAZOLE") },
  { a: VKA, b: ["FLUCONAZOLE"], risk: "bleeding", source: both("WARFARIN WITH FLUCONAZOLE") },
  { a: VKA, b: ["SULFAMETHOXAZOLE"], risk: "bleeding", source: both("WARFARIN WITH COTRIMOXAZOLE") },
  { a: ["METHOTREXATE"], b: ["TRIMETHOPRIM"], risk: "bone marrow damage", source: both("METHOTREXATE WITH TRIMETHOPRIM") },
  { a: ["SIMVASTATIN", "LOVASTATIN"], b: ["CLARITHROMYCIN", "ERYTHROMYCIN", "ITRACONAZOLE", "KETOCONAZOLE"], risk: "muscle breakdown", source: both("SIMVASTATIN WITH CLARITHROMYCIN") },
  { a: ["LINEZOLID"], b: ["ESCITALOPRAM", "CITALOPRAM", "FLUOXETINE", "SERTRALINE", "PAROXETINE", "FLUVOXAMINE", "VENLAFAXINE", "DESVENLAFAXINE", "DULOXETINE"], risk: "serotonin syndrome", source: both("LINEZOLID WITH ANTIDEPRESSANT") },
  { a: ["TRAMADOL", "CODEINE", "TAPENTADOL", "MORPHINE"], b: ["ALPRAZOLAM", "CLONAZEPAM", "DIAZEPAM", "LORAZEPAM", "CLOBAZAM", "ETIZOLAM", "CHLORDIAZEPOXIDE", "NITRAZEPAM"], risk: "slowed breathing", source: both("OPIOID WITH BENZODIAZEPINE") },
  { a: ["TIZANIDINE"], b: ["CIPROFLOXACIN", "FLUVOXAMINE"], risk: "very low blood pressure", source: both("TIZANIDINE WITH CIPROFLOXACIN") },
  { a: ["THEOPHYLLINE", "AMINOPHYLLINE"], b: ["CIPROFLOXACIN"], risk: "theophylline poisoning", source: both("THEOPHYLLINE WITH CIPROFLOXACIN") },
  { a: ["CLOPIDOGREL"], b: ["OMEPRAZOLE", "ESOMEPRAZOLE"], risk: "a weaker clopidogrel effect", source: both("CLOPIDOGREL WITH OMEPRAZOLE") },
  { a: ["AZATHIOPRINE", "MERCAPTOPURINE"], b: ["FEBUXOSTAT"], risk: "bone marrow damage", source: both("AZATHIOPRINE WITH FEBUXOSTAT") },
  { a: ["AZATHIOPRINE", "MERCAPTOPURINE"], b: ["ALLOPURINOL"], risk: "bone marrow damage", source: both("AZATHIOPRINE WITH ALLOPURINOL") },
  { a: ["LITHIUM CARBONATE"], b: PAINKILLERS, risk: "too much lithium", source: both("LITHIUM WITH NSAID") },
  { a: ["SPIRONOLACTONE", "EPLERENONE"], b: ["POTASSIUM CHLORIDE"], risk: "dangerously high potassium", source: both("SPIRONOLACTONE WITH POTASSIUM") },
  { a: PAINKILLERS, b: PAINKILLERS, risk: "stomach bleeding", source: both("TWO NSAIDS") },
];

const IAP = "Indian Academy of Pediatrics, Standard Treatment Guidelines 2022";
const NCDC = "National Centre for Disease Control, National Treatment Guidelines for Antimicrobial Use 2016, paediatric dose table";
const AOM = "American Academy of Family Physicians, Otitis Media, 2013, giving the American Academy of Pediatrics guideline: amoxicillin 80 to 90 mg/kg a day, https://www.aafp.org/pubs/afp/issues/2013/1001/p435.html";
export type ChildLimit = { ingredient: string; dose?: number; day: number; stopDose?: number; stopDay: number; source: string };
/**
 * mg per kg. Amber sits above the usual range for common infections. A stop sits at one and a half times the
 * highest dose any official source gives for any use, so a published standard dose can never fire it.
 * Paracetamol is stricter, because the same source calls 150 mg/kg a day toxic.
 */
export const CHILD: ChildLimit[] = [
  { ingredient: "PARACETAMOL", dose: 20, day: 60, stopDose: 30, stopDay: 90, source: source("child", "PARACETAMOL") },
  { ingredient: "IBUPROFEN", dose: 10, day: 40, stopDose: 15, stopDay: 60, source: source("child", "IBUPROFEN") },
  { ingredient: "AMOXICILLIN", day: 90, stopDay: 135, source: `${AOM}. ${NCDC}: 20 to 50 mg/kg a day, 90 for resistant ear infection` },
  { ingredient: "AZITHROMYCIN", day: 12, stopDay: 45, source: `${IAP}: 12 mg/kg once a day for tonsillitis, 20 for enteric fever. US label: 30 mg/kg as a single dose for ear infection` },
  { ingredient: "CEFIXIME", day: 10, stopDay: 30, source: `${IAP}: 8 mg/kg a day for dysentery, 20 for enteric fever. ${NCDC}: 8 to 10, and 20 for enteric fever` },
  { ingredient: "CEFPODOXIME", day: 10, stopDay: 15, source: `${IAP}, Community-Acquired Pneumonia: 10 mg/kg a day. ICMR 2019: 5 mg/kg twice daily` },
  { ingredient: "CEFALEXIN", day: 100, stopDay: 150, source: source("child", "CEFALEXIN") },
  { ingredient: "METRONIDAZOLE", day: 50, stopDay: 75, source: `${NCDC}: 30 to 50 mg/kg a day. ${source("child", "METRONIDAZOLE")}` },
  { ingredient: "TRIMETHOPRIM", day: 10, stopDay: 30, source: `${NCDC}: cotrimoxazole 5 to 10 mg/kg a day of trimethoprim, 20 for Pneumocystis` },
];
/** Under this age a dose goes by weight. Between 12 and 17 the adult limits apply, with a note. */
export const CHILD_AGE = 12;
/** With no age recorded, a body weight under this means a child. */
export const CHILD_WEIGHT = 35;
export const LIST_SOURCE = "Common Drug Codes for India, C-DAC, 15 Dec 2026, and makers' own lists";
export const NAME_CLASH_SOURCE = "National Human Rights Commission notice, 2024, on one brand name for different medicines, https://nhrc.nic.in";
