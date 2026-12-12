/** Original hero illustration: a gift-bowed car, a key and cash on a soft blob. Theme colors via CSS variables. */
export default function HeroArt({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 560 430" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="ha-blob" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="rgb(var(--accent))" /><stop offset="1" stopColor="rgb(var(--b-500))" />
        </linearGradient>
        <linearGradient id="ha-inner" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="rgb(var(--b-700))" /><stop offset="1" stopColor="rgb(var(--b-900))" />
        </linearGradient>
        <linearGradient id="ha-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9db9e8" /><stop offset="1" stopColor="#4b73b8" />
        </linearGradient>
        <linearGradient id="ha-glass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6f8fc4" /><stop offset="1" stopColor="#1b2d52" />
        </linearGradient>
        <pattern id="ha-dots" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.4" fill="#fff" opacity=".22" /></pattern>
      </defs>

      {/* blobs */}
      <path d="M96 150C84 70 170 22 268 30c112 8 176 72 168 162-6 70-70 122-158 128C170 328 104 250 96 150z" fill="url(#ha-blob)" />
      <path d="M130 160c-6-60 56-96 140-92 86 4 134 52 128 118-5 54-58 96-124 100-76 4-140-48-144-126z" fill="url(#ha-inner)" />
      <path d="M130 160c-6-60 56-96 140-92 86 4 134 52 128 118-5 54-58 96-124 100-76 4-140-48-144-126z" fill="url(#ha-dots)" />

      {/* leaves + plants */}
      <path d="M60 330c10-50 50-70 98-70-4 52-40 78-98 70z" fill="rgb(var(--accent))" opacity=".55" />
      <path d="M96 340c4-36 30-58 66-62-2 38-26 58-66 62z" fill="rgb(var(--b-500))" opacity=".5" />
      <g stroke="rgb(var(--b-500))" strokeWidth="2" fill="none" opacity=".7" strokeLinecap="round">
        <path d="M470 380c-4-40 2-80 20-112M470 380c14-30 30-50 56-62M456 380c-8-26-6-52 2-76" />
      </g>
      <g fill="rgb(var(--accent))" opacity=".7"><ellipse cx="492" cy="288" rx="6" ry="11" transform="rotate(25 492 288)" /><ellipse cx="528" cy="316" rx="6" ry="11" transform="rotate(60 528 316)" /><ellipse cx="458" cy="306" rx="5" ry="10" transform="rotate(-20 458 306)" /></g>
      <ellipse cx="300" cy="402" rx="200" ry="12" fill="rgb(var(--b-900))" opacity=".25" />

      {/* key */}
      <g transform="translate(176 118) rotate(28)">
        <circle cx="0" cy="0" r="17" fill="none" stroke="#fff" strokeWidth="5" />
        <rect x="14" y="-6" width="74" height="12" rx="6" fill="#fff" />
        <path d="M62 6v14h9V6M76 6v10h8V6" fill="#fff" />
        <rect x="-30" y="-14" width="22" height="30" rx="8" fill="#0f172a" transform="rotate(-20)" />
      </g>
      <path d="M118 190c8 34 30 54 62 62" fill="none" stroke="#fff" strokeWidth="2" strokeDasharray="4 7" strokeLinecap="round" opacity=".7" />

      {/* cash */}
      <g transform="translate(372 116) rotate(-12)">
        <rect x="-52" y="-28" width="104" height="56" rx="6" fill="#dbeafe" stroke="#93c5fd" strokeWidth="2" />
        <rect x="-44" y="-20" width="88" height="40" rx="3" fill="none" stroke="#3b82f6" strokeWidth="1.5" />
        <circle cx="0" cy="0" r="14" fill="#3b82f6" /><text x="0" y="6" textAnchor="middle" fontSize="17" fontWeight="700" fill="#1e3a8a">$</text>
        <circle cx="-34" cy="0" r="3" fill="#3b82f6" /><circle cx="34" cy="0" r="3" fill="#3b82f6" />
      </g>
      <path d="M440 180c-10 20-26 36-48 46" fill="none" stroke="#fff" strokeWidth="2" strokeDasharray="4 7" strokeLinecap="round" opacity=".7" />

      {/* car (front view) */}
      <g transform="translate(110 0)">
        <rect x="64" y="352" width="34" height="34" rx="8" fill="#0f172a" /><rect x="222" y="352" width="34" height="34" rx="8" fill="#0f172a" />
        <path d="M92 300l20-66q4-10 14-10h68q10 0 14 10l20 66z" fill="url(#ha-body)" />
        <path d="M110 292l17-54q2-6 8-6h50q6 0 8 6l17 54z" fill="url(#ha-glass)" />
        <path d="M128 244l40-6" stroke="#fff" strokeWidth="3" opacity=".25" strokeLinecap="round" />
        <rect x="52" y="286" width="216" height="92" rx="26" fill="url(#ha-body)" />
        <rect x="52" y="338" width="216" height="40" rx="18" fill="#335b9c" />
        <rect x="46" y="296" width="18" height="14" rx="6" fill="#4b73b8" /><rect x="256" y="296" width="18" height="14" rx="6" fill="#4b73b8" />
        {/* lights */}
        <path d="M62 302l62 8q6 1 5 8l-1 6q-1 6-8 6l-50-4q-8-1-9-9z" fill="#e8f0ff" stroke="#2d4c82" strokeWidth="1.5" />
        <path d="M258 302l-62 8q-6 1-5 8l1 6q1 6 8 6l50-4q8-1 9-9z" fill="#e8f0ff" stroke="#2d4c82" strokeWidth="1.5" />
        <circle cx="96" cy="316" r="5" fill="rgb(var(--accent))" /><circle cx="224" cy="316" r="5" fill="rgb(var(--accent))" />
        {/* grille, plate */}
        <path d="M130 326h60l-5 26h-50z" fill="#0f172a" />
        <path d="M137 334h46M139 342h42" stroke="#334155" strokeWidth="2" />
        <rect x="142" y="358" width="36" height="12" rx="3" fill="#fff" />
        <circle cx="86" cy="356" r="7" fill="#fef3c7" /><circle cx="234" cy="356" r="7" fill="#fef3c7" />
        {/* gift bow */}
        <path d="M70 296q90-12 180 0" fill="none" stroke="#fff" strokeWidth="3" />
        <path d="M160 294c-22-22-40-18-34-4s24 8 34 4zM160 294c22-22 40-18 34-4s-24 8-34 4z" fill="none" stroke="#fff" strokeWidth="3" strokeLinejoin="round" />
        <circle cx="160" cy="294" r="5" fill="#fff" />
        <path d="M156 298l-8 14M164 298l8 14" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      </g>
    </svg>
  );
}
