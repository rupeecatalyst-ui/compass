"use client";

import { forwardRef, useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { useDiscoveryOptional } from "@/components/home-loan-experience/discovery/discovery-context";
import { discoveryLaunchHref } from "@/discovery-template/launch-discovery";

export const DiscoverLaunchAnchor = forwardRef<
  HTMLAnchorElement,
  {
    preservedSearch?: string;
    onClick: (event: MouseEvent<HTMLAnchorElement>) => void;
    className?: string;
    children: ReactNode;
  }
>(function DiscoverLaunchAnchor({ preservedSearch = "", onClick, className, children }, ref) {
  const discovery = useDiscoveryOptional();
  const [href, setHref] = useState(() => discoveryLaunchHref(preservedSearch));
  const [opening, setOpening] = useState(false);

  useEffect(() => {
    setHref(discoveryLaunchHref(window.location.search));
  }, [preservedSearch]);

  useEffect(() => {
    if (discovery?.isOpen) setOpening(false);
  }, [discovery?.isOpen]);

  return (
    <a
      ref={ref}
      href={href}
      className={className}
      aria-busy={opening || Boolean(discovery?.isOpen)}
      onClick={(event) => {
        setOpening(true);
        onClick(event);
      }}
    >
      {opening && !discovery?.isOpen ? "Opening your journey..." : children}
    </a>
  );
});
