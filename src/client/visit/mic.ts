// Says in plain words why the microphone can't be used, and what to do instead.

export type MicTrouble = { title: string; text: string; /** The page can be opened in a full browser instead. */ copyLink: boolean };

// Chat and social apps open links in a cut-down browser that often has no microphone.
const IN_APP = /FBAN|FBAV|Instagram|LinkedInApp|Line\/|MicroMessenger|Snapchat|Twitter|WhatsApp|Teams\/|Slack|; wv\)/i;

export const isInApp = (userAgent: string) => IN_APP.test(userAgent);

export function micTrouble(cause: unknown, userAgent: string, hasMic: boolean): MicTrouble {
  const name = cause instanceof Error || cause instanceof DOMException ? cause.name : "";
  if (isInApp(userAgent) || (!hasMic && name !== "NotFoundError")) {
    return {
      title: "This app’s browser blocks the microphone.",
      text: "Copy the link and open it in Chrome or Safari. Typing, audio files and photos work here.",
      copyLink: true,
    };
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return { title: "No microphone was found.", text: "Plug one in, or type, paste or add an audio file.", copyLink: false };
  }
  if (name === "NotReadableError" || name === "AbortError") {
    return { title: "Another app is using the microphone.", text: "Close it and tap Speak again, or type instead.", copyLink: false };
  }
  return {
    title: "The microphone is off for this page.",
    text: "Allow it from the icon beside the web address, then tap Speak again. Or type, paste or add an audio file.",
    copyLink: false,
  };
}
