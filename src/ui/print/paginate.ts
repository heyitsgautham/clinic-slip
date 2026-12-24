// Decides which block goes on which sheet, so the preview and the paper break in the same places in every browser.

export type Sized = { key: string; height: number; /** Must not be the last thing on a sheet, such as a heading. */ withNext?: boolean };

/** Fills sheets from the top. A block is never split, and a heading never stays behind without its first line. */
export function paginate(blocks: Sized[], room: number): string[][] {
  const sheets: string[][] = [];
  let sheet: string[] = [];
  let used = 0;
  let i = 0;
  while (i < blocks.length) {
    let end = i;
    while (blocks[end].withNext && end + 1 < blocks.length) end += 1;
    const group = blocks.slice(i, end + 1);
    const height = group.reduce((sum, b) => sum + b.height, 0);
    if (sheet.length && used + height > room) {
      sheets.push(sheet);
      sheet = [];
      used = 0;
    }
    sheet.push(...group.map((b) => b.key));
    used += height;
    i = end + 1;
  }
  if (sheet.length) sheets.push(sheet);
  return sheets;
}

/** Both halves share one sheet when they fit. Otherwise the patient's half starts on a sheet of its own. */
export function layOut(chemist: Sized[], patient: Sized[], room: number): { chemist: string[]; patient: string[] }[] {
  const total = [...chemist, ...patient].reduce((sum, b) => sum + b.height, 0);
  if (total <= room) return [{ chemist: chemist.map((b) => b.key), patient: patient.map((b) => b.key) }];
  return [
    ...paginate(chemist, room).map((keys) => ({ chemist: keys, patient: [] })),
    ...paginate(patient, room).map((keys) => ({ chemist: [], patient: keys })),
  ];
}
