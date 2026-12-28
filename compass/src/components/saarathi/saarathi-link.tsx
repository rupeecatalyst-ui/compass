"use client";

import { forwardRef, Suspense, type ComponentPropsWithoutRef } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { saarathiContextForLocation, saarathiHref, type SaarathiContext } from "@/config/saarathi-entry";

type SaarathiLinkProps = Omit<ComponentPropsWithoutRef<typeof Link>, "href"> & {
  /** Omit to use the product of the current route. */
  context?: SaarathiContext;
};

const ResolvedSaarathiLink = forwardRef<HTMLAnchorElement, SaarathiLinkProps>(function ResolvedSaarathiLink(
  { context, ...props },
  ref,
) {
  const pathname = usePathname() || "/";
  const search = useSearchParams()?.toString() ?? "";
  const resolved = context ?? saarathiContextForLocation(pathname, search);
  return <Link ref={ref} href={saarathiHref(resolved, search)} data-saarathi-context={resolved} {...props} />;
});

/** Saarthi entry that follows the active product route and keeps campaign attribution. */
export const SaarathiLink = forwardRef<HTMLAnchorElement, SaarathiLinkProps>(function SaarathiLink(props, ref) {
  const pathname = usePathname() || "/";
  const { context, ...rest } = props;
  const fallback = context ?? saarathiContextForLocation(pathname, "");
  return (
    <Suspense fallback={<Link ref={ref} href={saarathiHref(fallback)} data-saarathi-context={fallback} {...rest} />}>
      <ResolvedSaarathiLink ref={ref} {...props} />
    </Suspense>
  );
});
