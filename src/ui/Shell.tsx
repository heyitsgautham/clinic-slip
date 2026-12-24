import Link from "next/link";
import { Back } from "./icons";

/** The two pages behind the pad share one plain sheet and one way back. */
export function Shell({ title, intro, children }: { title: string; intro: string; children: React.ReactNode }) {
  return (
    <div className="page">
      <header className="page-top on-desk">
        <Link href="/" className="desk-btn">
          <Back /> Back to the pad
        </Link>
      </header>
      <main className="page-sheet">
        <h1>{title}</h1>
        <p className="page-intro">{intro}</p>
        {children}
      </main>
    </div>
  );
}
