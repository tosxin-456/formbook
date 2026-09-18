export function ChartPanel({
  title,
  subtitle,
  children,
  className = "",
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel p-5 ${className}`}>
      <h2 className="font-display text-base font-semibold sm:text-lg">{title}</h2>
      {subtitle && <p className="mt-1 text-xs text-foreground-muted">{subtitle}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}
