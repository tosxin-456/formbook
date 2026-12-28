import { useSearchParams } from "next/navigation";
import { useState, useSyncExternalStore } from "react";

const never = () => () => {};

/** What followed the question mark when the page opened. A ready-made page was built without it, so this stays empty until the browser has taken over; otherwise React would keep the unfiltered version. */
export function useAddress(): Record<string, string> | null {
  const now = useSearchParams(), [first] = useState(() => Object.fromEntries(now)), awake = useSyncExternalStore(never, () => true, () => false);
  return awake && Object.keys(first).length ? first : null;
}
