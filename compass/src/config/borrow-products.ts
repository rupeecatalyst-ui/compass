import { ROUTES } from "@/constants/routes";
import type { SaarathiContext } from "@/config/saarathi-entry";

export interface BorrowProductCard {
  id: string;
  title: string;
  description: string;
  href: string;
  context: SaarathiContext;
  availability: "guided" | "information";
}

export const featuredBorrowProducts: readonly BorrowProductCard[] = [
  {
    id: "home-loan",
    title: "Home Loan",
    description: "Buy your dream home with the right financing.",
    href: ROUTES.HOME_LOAN,
    context: "home-loan",
    availability: "guided",
  },
  {
    id: "home-loan-balance-transfer",
    title: "Home Loan Balance Transfer",
    description: "Move your existing home loan to a better fit.",
    href: `${ROUTES.HOME_LOAN}?product=home-loan-balance-transfer`,
    context: "home-loan-balance-transfer",
    availability: "guided",
  },
  {
    id: "personal-loan",
    title: "Personal Loan",
    description: "Flexible funds for your personal needs.",
    href: ROUTES.PERSONAL_LOAN,
    context: "personal-loan",
    availability: "guided",
  },
  {
    id: "loan-against-property",
    title: "Loan Against Property",
    description: "Unlock the value of your property for bigger goals.",
    href: ROUTES.LOAN_AGAINST_PROPERTY,
    context: "loan-against-property",
    availability: "guided",
  },
  {
    id: "business-loan",
    title: "Unsecured Business Loan",
    description: "Grow your business without property collateral.",
    href: ROUTES.BUSINESS_LOAN,
    context: "business-loan",
    availability: "guided",
  },
  {
    id: "education-loan",
    title: "Education Loan",
    description: "Finance your education and career aspirations.",
    href: ROUTES.EDUCATION_LOAN,
    context: "education-loan",
    availability: "information",
  },
  {
    id: "working-capital",
    title: "Working Capital",
    description: "Keep your business operations running smoothly with flexible funds.",
    href: ROUTES.WORKING_CAPITAL,
    context: "working-capital",
    availability: "information",
  },
  {
    id: "construction-finance",
    title: "Construction Funding",
    description: "Get timely financing to build and complete your project.",
    href: ROUTES.CONSTRUCTION_FINANCE,
    context: "home",
    availability: "information",
  },
  {
    id: "project-finance",
    title: "Project Finance",
    description: "Structured funding for large and long-term development projects.",
    href: `${ROUTES.CONSTRUCTION_FINANCE}?product=project-finance`,
    context: "home",
    availability: "information",
  },
];
