import type { Case } from "../case";
import { council } from "./council";
import { heard } from "./heard";
import { polite } from "./polite";
import { practice } from "./practice";
import { tricky } from "./tricky";
import { visits } from "./visits";

export const cases: Case[] = [...council, ...visits, ...polite, ...tricky, ...heard, ...practice];
