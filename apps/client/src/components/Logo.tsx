/** Rentee logo (pin + car + road, purple wordmark). The artwork is dark, so it always sits on a white pill. */
export function LogoMark({ size = 36 }: { size?: number }) {
  return <img src="/mark.png" width={size} height={size} alt="Rentee" className="select-none" draggable={false} />;
}

export default function Logo({ size = 34, className = '' }: { size?: number; text?: boolean; className?: string }) {
  return (
    <span className={`inline-flex items-center rounded-xl bg-white px-3 py-1 shadow-md ${className}`}>
      <img src="/logo.png" alt="Rentee" style={{ height: size }} className="w-auto select-none" draggable={false} />
    </span>
  );
}
