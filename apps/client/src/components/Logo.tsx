/** Rentee logo: a vector map-pin mark (car on a road) and the wordmark as live text, so each can be used alone. */
export function LogoMark({ size = 36, className = '' }: { size?: number; className?: string }) {
  return <img src="/mark.svg" width={size} height={size} alt="Rentee" className={`select-none drop-shadow-md ${className}`} draggable={false} />;
}

export function LogoWord({ size = 34, className = '' }: { size?: number; className?: string }) {
  return <span style={{ fontSize: size * 0.72 }} className={`font-extrabold leading-none tracking-tight ${className}`}>Rentee</span>;
}

/** Mark + word. Text is white by default (for the blue hero/header); pass `className` for other backgrounds. */
export default function Logo({ size = 34, className = 'text-white', mark = true, word = true }: { size?: number; text?: boolean; className?: string; mark?: boolean; word?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2" aria-label="Rentee">
      {mark && <LogoMark size={size + 6} />}
      {word && <LogoWord size={size} className={className} />}
    </span>
  );
}
