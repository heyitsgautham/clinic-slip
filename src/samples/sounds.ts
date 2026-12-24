import lengths from "./audio-lengths.json";

/** Where each spoken line of the samples is served from. */
export const soundUrl = (lineId: string) => `/samples/${lineId}.mp3`;
export const SAMPLE_SOUNDS = Object.keys(lengths).map(soundUrl);
