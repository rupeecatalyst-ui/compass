import { SAARATHI_BRAND } from "@/config/saarathi-entry";
import { cn } from "@/lib/utils";

/** Founder-approved Sarthi character. The file is used as supplied. */
export function SaarathiPortrait({
  className,
  variant = "face",
}: {
  className?: string;
  variant?: "face" | "full";
}) {
  return (
    <div className={cn("relative overflow-hidden", variant === "face" ? "rounded-full bg-[#071428]" : "bg-transparent", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={SAARATHI_BRAND.asset}
        alt={`${SAARATHI_BRAND.name}, ${SAARATHI_BRAND.title}`}
        className={cn("h-full w-full", variant === "face" ? "object-cover object-[center_12%]" : "object-contain object-bottom")}
      />
    </div>
  );
}
