export function SetupNotice({ what = "matches" }: { what?: string }) {
  return (
    <div className="panel max-w-2xl p-6">
      <h2 className="font-display text-lg font-bold">Import the football data first</h2>
      <p className="mt-2 text-sm text-foreground-muted">There are no {what} to show because the local database hasn&apos;t been built. Run this once in the project folder. It downloads about 30 years of results, trains the models and predicts the coming weeks.</p>
      <pre className="mt-4 overflow-x-auto rounded bg-night p-3 text-sm">npm run data:setup</pre>
    </div>
  );
}
