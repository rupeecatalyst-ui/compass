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
    description: "A guided path for buying or building the home you have in mind.",
    href: ROUTES.HOME_LOAN,
    context: "home-loan",
    availability: "guided",
  },
  {
    id: "home-loan-balance-transfer",
    title: "Home Loan Balance Transfer",
    description: "Review whether moving an existing home loan could suit you.",
    href: `${ROUTES.HOME_LOAN}?product=home-loan-balance-transfer`,
    context: "home-loan-balance-transfer",
    availability: "guided",
  },
  {
    id: "personal-loan",
    title: "Personal Loan",
    description: "Explore personal financing without locking the purpose in advance.",
    href: ROUTES.PERSONAL_LOAN,
    context: "personal-loan",
    availability: "guided",
  },
  {
    id: "loan-against-property",
    title: "Loan Against Property",
    description: "See how a residential or commercial property can support funding.",
    href: ROUTES.LOAN_AGAINST_PROPERTY,
    context: "loan-against-property",
    availability: "guided",
  },
  {
    id: "business-loan",
    title: "Unsecured Business Loan",
    description: "Look at business funding that does not start with a property pledge.",
    href: ROUTES.BUSINESS_LOAN,
    context: "business-loan",
    availability: "guided",
  },
  {
    id: "education-loan",
    title: "Education Loan",
    description: "Information for study plans. A full customer journey is not open yet.",
    href: "/apply/education-loan",
    context: "education-loan",
    availability: "information",
  },
  {
    id: "working-capital",
    title: "Working Capital",
    description: "Understand day-to-day business funding. Launch remains deferred.",
    href: ROUTES.WORKING_CAPITAL,
    context: "working-capital",
    availability: "information",
  },
  {
    id: "construction-finance",
    title: "Construction Funding",
    description: "Assisted construction funding, shown only through the existing route.",
    href: ROUTES.CONSTRUCTION_FINANCE,
    context: "home",
    availability: "information",
  },
  {
    id: "project-finance",
    title: "Project Finance",
    description: "Larger project funding through the existing assisted information path.",
    href: `${ROUTES.CONSTRUCTION_FINANCE}?product=project-finance`,
    context: "home",
    availability: "information",
  },
];
