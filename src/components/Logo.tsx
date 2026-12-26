import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-9", className)} aria-hidden focusable="false">
      <rect width="64" height="64" rx="17" fill="currentColor" />
      <path
        d="M18 22c0-2.4 2-4.4 4.4-4.4h8.2v8.2h-8.2v12.4h9.8v8.2H22.4C20 46.4 18 44.4 18 42V22z"
        fill="#fbf8f1"
      />
      <path
        d="M34 31.6h7.2c2.4 0 4.4 2 4.4 4.4v6.2h3.8v8.2h-7.8c-2.4 0-4.4-2-4.4-4.4v-6.2H34v-8.2z"
        fill="#e8b87d"
      />
    </svg>
  );
}

export function Logo({
  tone = "dark",
  className,
  showText = true,
}: {
  tone?: "dark" | "light";
  className?: string;
  showText?: boolean;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark
        className={cn("size-9", tone === "light" ? "text-forest-600" : "text-forest-700")}
      />
      {showText ? (
        <span
          className={cn(
            "font-display text-[22px] font-semibold leading-none tracking-[-0.02em]",
            tone === "light" ? "text-cream" : "text-ink",
          )}
        >
          Flow<span className={tone === "light" ? "text-ochre-200" : "text-forest-600"}>Desk</span>
        </span>
      ) : null}
    </span>
  );
}
