import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ProductMiniature } from "@/components/platform/product-miniatures";
import type { BorrowProductCard } from "@/config/borrow-products";

export function BorrowProductCardView({ product }: { product: BorrowProductCard }) {
  return (
    <article className="group flex flex-row items-center gap-4 rounded-3xl border border-white/10 bg-[#0b1730] p-3 transition duration-300 hover:-translate-y-0.5 hover:border-[#2dd4bf]/50 hover:shadow-[0_18px_40px_-28px_rgba(45,212,191,0.7)] motion-reduce:transform-none sm:flex-col sm:items-stretch sm:p-4">
      <div className="h-20 w-28 shrink-0 sm:h-36 sm:w-full">
        <ProductMiniature id={product.id} />
      </div>
      <div className="min-w-0 flex-1">
        <h2 className="text-base font-semibold tracking-tight text-white sm:text-lg">{product.title}</h2>
        <p className="mt-1 text-sm leading-6 text-slate-300">{product.description}</p>
        {product.availability === "information" ? (
          <p className="mt-2 text-[11px] uppercase tracking-[0.16em] text-[#d4af6a]">Information</p>
        ) : null}
        <Link
          href={product.href}
          className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-[#2dd4bf]"
        >
          Continue
          <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5 motion-reduce:transform-none" aria-hidden />
        </Link>
      </div>
    </article>
  );
}
