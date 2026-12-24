// Every limit and rule, each with the source it came from. data/clinical-review.md lists them for a clinician.

import limitRows from "../../data/rules/limits.json";
import factRows from "../../data/rules/facts.json";

export type Limit = { ingredient: string; maxDay: number; stopDay: number; maxTimes: number; longTerm: boolean; source: string; quote: string };
/** Usual adult maximum in mg a day, and the total that stops a print. */
export const LIMITS = new Map((limitRows as Limit[]).filter((l) => l.source).map((l) => [l.ingredient, l]));

type Fact = { kind: string; name: string; source: string; quote: string };
const FACTS = factRows as Fact[];
const source = (kind: string, name: string) => {
  const f = FACTS.find((x) => x.kind === kind && x.name === name);
  return f ? `${f.source}: "${f.quote.slice(0, 200)}"` : "";
};

/** Weekly by ingredient, form and strength, because some of these also come as a daily tablet. */
export const WEEKLY: { ingredient: string; applies: (mg: number | null, form: string) => boolean; source: string }[] = [
  { ingredient: "METHOTREXATE", applies: (_, form) => form !== "injection" && form !== "gel", source: source("weekly", "METHOTREXATE") },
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
  { members: ["WARFARIN"], source: preg("WARFARIN") },
  { members: ["ATORVASTATIN", "ROSUVASTATIN", "SIMVASTATIN"], source: preg("ATORVASTATIN") },
];

/** mg per kg. Amber above the maximum, stop above one and a half times it. */
export const CHILD: { ingredient: string; dose?: number; day: number; source: string }[] = [
  { ingredient: "PARACETAMOL", dose: 20, day: 60, source: source("child", "PARACETAMOL") },
  { ingredient: "IBUPROFEN", dose: 10, day: 40, source: source("child", "IBUPROFEN") },
  { ingredient: "AMOXICILLIN", day: 45, source: source("child", "AMOXICILLIN") },
  { ingredient: "AZITHROMYCIN", day: 10, source: source("child", "AZITHROMYCIN") },
  { ingredient: "CEFIXIME", day: 8, source: source("child", "CEFIXIME") },
  { ingredient: "CEFPODOXIME", day: 10, source: source("child", "CEFPODOXIME") },
  { ingredient: "CEFALEXIN", day: 100, source: source("child", "CEFALEXIN") },
  { ingredient: "METRONIDAZOLE", day: 50, source: source("child", "METRONIDAZOLE") },
  { ingredient: "TRIMETHOPRIM", day: 8, source: source("child", "COTRIMOXAZOLE") },
];
export const CHILD_STOP = 1.5;
/** Under this age a dose goes by weight. Between 12 and 17 the adult limits apply, with a note. */
export const CHILD_AGE = 12;
/** With no age recorded, a body weight under this means a child. */
export const CHILD_WEIGHT = 35;
/** Blood pressure, sugar, thyroid and cholesterol medicines ordered for less than this get an amber mark. */
export const SHORT_COURSE_DAYS = 14;

export const LIST_SOURCE = "Common Drug Codes for India, C-DAC, 15 Dec 2026, and makers' own lists";
export const NAME_CLASH_SOURCE = "National Human Rights Commission notice, 2024, on one brand name for different medicines, https://nhrc.nic.in";
