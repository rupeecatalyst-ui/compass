import type { ReactNode } from "react";

function Frame({ id, children }: { id: string; children: ReactNode }) {
  const sky = `${id}-sky`;
  const gold = `${id}-gold`;
  return (
    <svg viewBox="0 0 160 120" role="img" className="h-full w-full" aria-hidden>
      <defs>
        <linearGradient id={sky} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#12324a" />
          <stop offset="1" stopColor="#071428" />
        </linearGradient>
        <linearGradient id={gold} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f3e2b3" />
          <stop offset="1" stopColor="#d4af6a" />
        </linearGradient>
      </defs>
      <rect width="160" height="120" rx="18" fill={`url(#${sky})`} />
      {children}
    </svg>
  );
}

export function ProductMiniature({ id }: { id: string }) {
  const scenes: Record<string, () => ReactNode> = {
    "home-loan": () => (
      <Frame id={id}>
        <path d="M28 78 L80 40 L132 78 V104 H28 Z" fill="#0e7490" />
        <path d="M22 80 L80 34 L138 80" fill="none" stroke={`url(#${id}-gold)`} strokeWidth="4" />
        <rect x="70" y="78" width="20" height="26" rx="2" fill="#d4af6a" />
        <circle cx="118" cy="92" r="7" fill="none" stroke="#f3e2b3" strokeWidth="2" />
        <path d="M118 85 v14 M111 92 h14" stroke="#f3e2b3" strokeWidth="2" />
      </Frame>
    ),
    "home-loan-balance-transfer": () => (
      <Frame id={id}>
        <path d="M36 82 L78 48 L120 82 V104 H36 Z" fill="#0e7490" />
        <path d="M24 92h28" stroke="#2dd4bf" strokeWidth="3" />
        <path d="M46 86 l8 6 -8 6" fill="none" stroke="#2dd4bf" strokeWidth="3" />
        <path d="M136 48h-28" stroke="#d4af6a" strokeWidth="3" />
        <path d="M114 42 l-8 6 8 6" fill="none" stroke="#d4af6a" strokeWidth="3" />
      </Frame>
    ),
    "personal-loan": () => (
      <Frame id={id}>
        <rect x="38" y="42" width="64" height="44" rx="10" fill="#0f766e" />
        <rect x="46" y="52" width="36" height="8" rx="4" fill="#d4af6a" />
        <circle cx="112" cy="64" r="16" fill="#d4af6a" />
        <text x="104" y="69" fill="#071428" fontSize="14" fontFamily="sans-serif">₹</text>
      </Frame>
    ),
    "loan-against-property": () => (
      <Frame id={id}>
        <rect x="24" y="58" width="54" height="42" fill="#155e75" />
        <path d="M20 60 L51 36 L82 60" fill="#0e7490" />
        <rect x="88" y="40" width="46" height="60" fill="#134e4a" />
        <rect x="98" y="52" width="10" height="12" fill="#d4af6a" />
        <rect x="114" y="52" width="10" height="12" fill="#d4af6a" />
      </Frame>
    ),
    "business-loan": () => (
      <Frame id={id}>
        <path d="M30 104 V58 h70 v46" fill="#115e59" />
        <path d="M24 60 h82" stroke="#d4af6a" strokeWidth="4" />
        <rect x="46" y="72" width="22" height="32" fill="#d4af6a" />
        <path d="M112 88c10-18 22-18 28 0" fill="none" stroke="#2dd4bf" strokeWidth="3" />
        <path d="M136 70 l6 8 -8 2" fill="#2dd4bf" />
      </Frame>
    ),
    "education-loan": () => (
      <Frame id={id}>
        <path d="M40 58 L80 42 L120 58 L80 74 Z" fill="#0e7490" />
        <path d="M58 66 v22 c14 8 30 8 44 0 V66" fill="none" stroke="#d4af6a" strokeWidth="3" />
        <rect x="36" y="84" width="28" height="8" rx="2" fill="#d4af6a" />
        <rect x="96" y="84" width="28" height="8" rx="2" fill="#2dd4bf" />
      </Frame>
    ),
    "working-capital": () => (
      <Frame id={id}>
        <rect x="28" y="48" width="36" height="28" fill="#0e7490" />
        <rect x="34" y="40" width="36" height="28" fill="#155e75" />
        <rect x="40" y="32" width="36" height="28" fill="#134e4a" />
        <circle cx="112" cy="70" r="18" fill="#d4af6a" />
        <path d="M104 70 h16 M112 62 v16" stroke="#071428" strokeWidth="2" />
      </Frame>
    ),
    "construction-finance": () => (
      <Frame id={id}>
        <rect x="36" y="46" width="48" height="58" fill="#155e75" />
        <path d="M84 30 v74" stroke="#d4af6a" strokeWidth="3" />
        <path d="M84 34 h36" stroke="#d4af6a" strokeWidth="3" />
        <path d="M116 34 v16" stroke="#2dd4bf" strokeWidth="3" />
        <rect x="48" y="58" width="10" height="10" fill="#d4af6a" />
        <rect x="64" y="74" width="10" height="10" fill="#2dd4bf" />
      </Frame>
    ),
    "project-finance": () => (
      <Frame id={id}>
        <path d="M24 104 L48 48 h16 l10 56" fill="#0e7490" />
        <path d="M78 104 V36 h18 v68" fill="#134e4a" />
        <path d="M104 104 V58 h28 v46" fill="#155e75" />
        <path d="M20 104 h124" stroke="#d4af6a" strokeWidth="3" />
      </Frame>
    ),
  };
  const Scene = scenes[id] ?? scenes["home-loan"];
  return <Scene />;
}
