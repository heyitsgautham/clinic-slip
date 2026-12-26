import Link from "next/link";

/** The strip at the head of every page. On the visit page it holds that page's own buttons instead of the links. */
export function TopBar({ here, held, children }: { here?: "new" | "samples" | "my-pad" | "tested"; held?: boolean; children?: React.ReactNode }) {
  return (
    <header className="top">
      {/* Leaving the visit would hide the recording light, so the way out waits. */}
      {held ? (
        <span className="brand">Clinic Slip</span>
      ) : (
        <Link href="/" className="brand">
          Clinic Slip
        </Link>
      )}
      {children ?? (
        <nav className="top-links" aria-label="Pages">
          <Link href="/my-pad" aria-current={here === "my-pad" ? "page" : undefined}>
            My pad
          </Link>
          <Link href="/new" aria-current={here === "new" ? "page" : undefined}>
            New slip
          </Link>
          <Link href="/samples" aria-current={here === "samples" ? "page" : undefined}>
            Samples
          </Link>
          <Link href="/tested" aria-current={here === "tested" ? "page" : undefined}>
            How we tested it
          </Link>
        </nav>
      )}
    </header>
  );
}

/** The same words on every page that can lead to a slip. */
export const DemoNote = () => (
  <p className="demo-note">
    <b>Demo. Invented patients only. It can be wrong without warning, so never use a slip from it.</b> Sound, words and photos go to outside
    services to be read. The sound here is deleted at sign-off.
  </p>
);
