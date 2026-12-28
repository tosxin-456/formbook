import { CalendarDays, History } from "lucide-react";
import Link from "@/components/layout/Link";

export function WhichMatches({ past = false }: { past?: boolean }) {
  return (
    <nav aria-label="Which matches" className="mt-8 flex gap-2">
      <Link href="/fixtures" className={`btn ${past ? "" : "btn-solid"}`} aria-current={past ? undefined : "page"}><CalendarDays size={17} aria-hidden="true" />Coming up</Link>
      <Link href="/fixtures/past" className={`btn ${past ? "btn-solid" : ""}`} aria-current={past ? "page" : undefined}><History size={17} aria-hidden="true" />Past matches</Link>
    </nav>
  );
}
