import { SaarathiBanner } from "@/components/saarathi/saarathi-banner";

/** Information only. This page does not start a customer journey. */
export function EducationLoanPageContent() {
  return (
    <div className="bg-[#05070c] px-5 py-16 sm:px-8 sm:py-20">
      <div className="mx-auto w-full max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#2dd4bf]">Education Loan</p>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
          Finance your education and career aspirations.
        </h1>
        <p className="mt-4 text-base leading-7 text-slate-300">
          Education Loan guidance is available here. A full customer journey is not open yet, and this page does not start an application.
        </p>
        <div className="mt-8">
          <SaarathiBanner context="education-loan" />
        </div>
      </div>
    </div>
  );
}
