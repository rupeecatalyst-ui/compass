"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { CompassLogo } from "@/components/branding/compass-logo";
import { PublicContactActions } from "@/components/contact/public-contact-actions";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { mainNavigation } from "@/config/navigation";
import { saarathiHref } from "@/config/saarathi-entry";
import { ROUTES } from "@/constants/routes";
import { cn } from "@/lib/utils";

function FitnessCheckActions({
  stacked,
  onNavigate,
}: {
  stacked?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <div className={cn("flex gap-2", stacked ? "mt-4 flex-col" : "items-center")}>
      <Button asChild className={stacked ? "w-full" : undefined}>
        <Link href={saarathiHref("home")} onClick={onNavigate} aria-label="Loan Fitness Check">
          Loan Fitness Check
        </Link>
      </Button>
      <Button
        type="button"
        variant="outline"
        disabled
        aria-disabled="true"
        aria-label="Investment Fitness Check, coming soon"
        className={cn("cursor-not-allowed border-[#d4af6a]/40 text-[#d4af6a]", stacked ? "w-full" : undefined)}
      >
        <span className="flex flex-col leading-tight">
          <span>Investment Fitness Check</span>
          <span className="text-[10px] font-medium uppercase tracking-[0.16em]">Coming Soon</span>
        </span>
      </Button>
    </div>
  );
}

export function SiteHeader() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const isLanding = pathname === ROUTES.HOME || pathname === ROUTES.HOME_LOAN;
  const conversation = Boolean(pathname?.startsWith("/quick-compare"));

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 16);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={cn(
        "sticky top-0 z-50 w-full transition-all duration-500",
        scrolled || !isLanding
          ? "border-b border-border/60 bg-background/80 shadow-[0_8px_32px_-12px_rgba(0,0,0,0.5)] backdrop-blur-xl"
          : "border-b border-transparent bg-transparent",
      )}
    >
      <div
        className={cn(
          "mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 sm:gap-4 sm:px-6 lg:px-8",
          conversation ? "min-h-12 py-1" : "min-h-16 py-2",
        )}
      >
        <CompassLogo showTagline={!conversation} />

        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main navigation">
          {mainNavigation.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={cn(
                "rounded-lg px-3 py-2 text-sm transition-colors duration-300",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                pathname === link.href || pathname.startsWith(`${link.href}/`)
                  ? "text-foreground font-medium"
                  : "text-muted-foreground hover:text-foreground hover:bg-white/5",
              )}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="hidden lg:block">
          <FitnessCheckActions />
        </div>

        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild className="lg:hidden">
            <Button
              variant="outline"
              size="icon"
              aria-label="Open menu"
              className="shrink-0 border-border/60 bg-transparent"
            >
              <Menu className="h-5 w-5" />
            </Button>
          </SheetTrigger>
          <SheetContent className="border-border/60 bg-background">
            <SheetHeader>
              <SheetTitle className="sr-only">Main menu</SheetTitle>
              <CompassLogo showTagline />
            </SheetHeader>
            <nav className="mt-8 flex flex-col gap-1" aria-label="Mobile navigation">
              {mainNavigation.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setOpen(false)}
                  className={cn(
                    "rounded-lg px-3 py-3 text-sm font-medium hover:bg-white/5",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  )}
                >
                  {link.label}
                </Link>
              ))}
              <FitnessCheckActions stacked onNavigate={() => setOpen(false)} />
              <div className="mt-8 border-t border-border/50 pt-6">
                <PublicContactActions className="flex-col items-start gap-3" />
              </div>
            </nav>
          </SheetContent>
        </Sheet>
      </div>
    </header>
  );
}
