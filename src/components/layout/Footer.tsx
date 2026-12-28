import Link from "@/components/layout/Link";

export function Footer() {
  return (
    <footer className="mt-16 border-t border-night-line text-foreground-muted">
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 text-sm sm:px-6 md:grid-cols-[2fr_1fr]">
        <div className="max-w-prose space-y-2">
          <p className="text-foreground">Probabilities describe how often something should happen, not what will happen. A 70% favourite still fails to win three times in ten.</p>
          <p>Formbook is for analysis and entertainment. It is not betting advice, and a price that looks generous here can still lose.</p>
        </div>
        <ul className="space-y-1.5">
          <li><Link className="hover:text-foreground hover:underline" href="/sources">How the model works</Link></li>
          <li><Link className="hover:text-foreground hover:underline" href="/performance">Track record</Link></li>
          <li><Link className="hover:text-foreground hover:underline" href="/data">Data sources and licences</Link></li>
          <li>Event data by <a className="underline" href="https://statsbomb.com" target="_blank" rel="noopener noreferrer">StatsBomb</a>. German fixtures by <a className="underline" href="https://www.openligadb.de" target="_blank" rel="noopener noreferrer">OpenLigaDB</a>.</li>
        </ul>
      </div>
    </footer>
  );
}
