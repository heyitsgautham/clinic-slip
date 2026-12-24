import { MEDICINE_CREDIT, MEDICINE_CREDIT_LINKS } from "@/domain/credit";

/** The medicine list's licence asks for this wherever the list is used. */
export function Credit() {
  return (
    <footer className="credit">
      {MEDICINE_CREDIT} <a href={MEDICINE_CREDIT_LINKS.source}>Source</a>, <a href={MEDICINE_CREDIT_LINKS.licence}>licence</a>.
    </footer>
  );
}
