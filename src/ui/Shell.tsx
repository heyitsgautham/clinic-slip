import { TopBar } from "./TopBar";

/** The pages beside the slip share one plain layout. */
export function Shell({
  title,
  intro,
  here,
  children,
}: {
  title: string;
  intro: string;
  here?: React.ComponentProps<typeof TopBar>["here"];
  children: React.ReactNode;
}) {
  return (
    <div className="page">
      <TopBar here={here} />
      <main className="page-sheet">
        <h1>{title}</h1>
        <p className="page-intro">{intro}</p>
        {children}
      </main>
    </div>
  );
}
