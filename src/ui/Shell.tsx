import { TopBar } from "./TopBar";

/** The pages beside the slip share one plain layout. */
export function Shell({
  title,
  intro,
  here,
  className = "",
  children,
}: {
  title: string;
  intro: string;
  here?: React.ComponentProps<typeof TopBar>["here"];
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`page ${className}`}>
      <TopBar here={here} />
      <main className="page-sheet">
        <h1>{title}</h1>
        <p className="page-intro">{intro}</p>
        {children}
      </main>
    </div>
  );
}
