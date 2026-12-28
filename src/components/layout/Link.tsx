import NextLink from "next/link";
import type { ComponentProps } from "react";

/** Next loads every link on screen in advance. Our pages hold hundreds, which would fill the host's allowance, so ours load when chosen. */
export default function Link(props: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={false} {...props} />;
}
