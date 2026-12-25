import type { Case } from "../case";
import { blind } from "./blind";
import { council } from "./council";
import { heard } from "./heard";
import { polite } from "./polite";
import { practice } from "./practice";
import { round2 } from "./round2";
import { round3 } from "./round3";
import { tricky } from "./tricky";
import { visits } from "./visits";

export { blind };
export const cases: Case[] = [...council, ...visits, ...polite, ...tricky, ...heard, ...practice, ...round2, ...round3];
