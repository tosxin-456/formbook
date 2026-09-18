export function Footer() {
  return (
    <footer className="border-t border-panel-border">
      <div className="mx-auto max-w-6xl px-4 py-8 text-xs text-foreground-muted sm:px-6">
        <p>
          Formbook builds every prediction from live data — the official Fantasy Premier League API and
          ten seasons of Premier League results. Nothing here is hand-tuned per fixture.
        </p>
        <p className="mt-2">
          Probabilities are a model, not a promise. For entertainment and fantasy football planning only.
        </p>
      </div>
    </footer>
  );
}
