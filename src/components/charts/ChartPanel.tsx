import type { LucideIcon } from "lucide-react";

export function ChartPanel({
  title,
  subtitle,
  children,
  className = "",
  icon: Icon,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  className?: string;
  icon?: LucideIcon;
}) {
  return (
    <section className={`panel p-5 ${className}`}>
      <h2 className="flex items-center gap-3 font-display text-lg font-bold">{Icon && <span className="icon-tile"><Icon size={19} aria-hidden="true" /></span>}{title}</h2>
      {subtitle && <p className="mt-1 text-xs text-foreground-muted">{subtitle}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}
