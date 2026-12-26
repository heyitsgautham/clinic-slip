import type { HardCase } from "@/samples/cases";

/** What the doctor tapped on another page. The visit page does it once it has opened. */
export type Arrival = { kind: "speak" } | { kind: "type" } | { kind: "audio"; file: File } | { kind: "photo"; file: File } | { kind: "case"; one: HardCase };

let arrival: Arrival | null = null;

export const arriveWith = (next: Arrival) => void (arrival = next);

/** Handed over once, so coming back to the page later doesn't start the microphone again. */
export function takeArrival(): Arrival | null {
  const taken = arrival;
  arrival = null;
  return taken;
}
