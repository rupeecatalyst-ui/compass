import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { BorrowProductCard } from "@/config/borrow-products";

export function BorrowProductCardView({ product }: { product: BorrowProductCard }) {
  return (
    <Link
      href={product.href}
      className="group flex items-center gap-3 rounded-2xl border border-white/10 bg-[#0b1730] p-3 transition duration-300 hover:-translate-y-0.5 hover:border-[#2dd4bf]/45 motion-reduce:transform-none"
    >
      {/* Approved mockup illustration, cropped as its own asset. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/brand/products/${product.id}.png`}
        alt=""
        width={116}
        height={108}
        className="h-[4.75rem] w-[5.25rem] shrink-0 rounded-xl object-cover sm:h-[5.5rem] sm:w-24"
      />
      <div className="min-w-0 flex-1">
        <h2 className="text-sm font-semibold leading-5 tracking-tight text-white sm:text-base">{product.title}</h2>
        <p className="mt-1 text-xs leading-5 text-slate-300 sm:text-sm">{product.description}</p>
      </div>
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#2dd4bf]" aria-hidden>
        <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5 motion-reduce:transform-none" />
      </span>
    </Link>
  );
}
