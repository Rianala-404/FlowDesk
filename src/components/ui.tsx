import * as DialogPrimitive from "@radix-ui/react-dialog";
import * as DropdownPrimitive from "@radix-ui/react-dropdown-menu";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import {
  Check,
  ChevronDown,
  CircleAlert,
  Info,
  Loader2,
  TriangleAlert,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  forwardRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { REQUEST_STATUS_LABELS } from "@shared/labels";
import { initials } from "@shared/format";
import type { RequestStatus } from "@shared/api";
import { avatarTone, cn } from "@/lib/utils";

/* ---------------------------------- Bouton --------------------------------- */

export type ButtonVariant =
  "primary" | "secondary" | "ghost" | "subtle" | "danger" | "danger-ghost";
export type ButtonSize = "sm" | "md" | "lg" | "icon" | "icon-sm";

const buttonBase =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl font-semibold transition-all duration-150 select-none disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-500";

const buttonVariants: Record<ButtonVariant, string> = {
  primary:
    "bg-forest-700 text-cream shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_8px_18px_-10px_rgba(20,49,39,0.75)] hover:bg-forest-800 active:bg-forest-900",
  secondary:
    "border border-line-strong bg-surface text-ink shadow-[0_1px_2px_rgba(22,36,29,0.04)] hover:border-forest-300 hover:bg-forest-50/70",
  ghost: "text-ink-soft hover:bg-ink/5 hover:text-ink",
  subtle: "bg-forest-50 text-forest-800 hover:bg-forest-100",
  danger: "bg-brick-600 text-white hover:bg-brick-700",
  "danger-ghost": "text-brick-600 hover:bg-brick-50",
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: "h-9 px-3.5 text-[13px] rounded-lg",
  md: "h-10 px-4 text-sm",
  lg: "h-12 px-6 text-[15px]",
  icon: "h-10 w-10 rounded-xl",
  "icon-sm": "h-8 w-8 rounded-lg",
};

export function buttonStyles(
  variant: ButtonVariant = "primary",
  size: ButtonSize = "md",
  className?: string,
): string {
  return cn(buttonBase, buttonVariants[variant], buttonSizes[size], className);
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: LucideIcon;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "primary",
    size = "md",
    loading = false,
    icon: Icon,
    className,
    children,
    disabled,
    type = "button",
    ...props
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={buttonStyles(variant, size, className)}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? (
        <Loader2 className="size-4 animate-spin" aria-hidden />
      ) : Icon ? (
        <Icon className="size-4" aria-hidden />
      ) : null}
      {children}
    </button>
  );
});

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("size-4 animate-spin", className)} aria-hidden />;
}

/* --------------------------------- Champs ---------------------------------- */

export const inputClass =
  "h-11 w-full rounded-xl border border-line-strong bg-surface px-3.5 text-[15px] text-ink shadow-[inset_0_1px_2px_rgba(22,36,29,0.04)] transition placeholder:text-muted/60 hover:border-line-strong focus:border-forest-500 focus:ring-4 focus:ring-forest-500/15 focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-paper disabled:text-muted aria-[invalid=true]:border-brick-500";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...props }, ref) {
    return <input ref={ref} className={cn(inputClass, className)} {...props} />;
  },
);

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement>
>(function Textarea({ className, ...props }, ref) {
  return (
    <textarea
      ref={ref}
      className={cn(inputClass, "min-h-[104px] resize-y py-2.5 leading-relaxed", className)}
      {...props}
    />
  );
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, children, ...props }, ref) {
    return (
      <div className="relative">
        <select
          ref={ref}
          className={cn(inputClass, "cursor-pointer appearance-none pr-9", className)}
          {...props}
        >
          {children}
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted"
          aria-hidden
        />
      </div>
    );
  },
);

export function NativeCheckbox({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      type="checkbox"
      className={cn(
        "size-[18px] shrink-0 cursor-pointer rounded-[5px] border-line-strong accent-forest-700",
        className,
      )}
      {...props}
    />
  );
}

interface FieldProps {
  label: string;
  htmlFor?: string;
  required?: boolean;
  description?: string;
  error?: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}

export function Field({
  label,
  htmlFor,
  required,
  description,
  error,
  hint,
  className,
  children,
}: FieldProps) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label
        htmlFor={htmlFor}
        className="flex items-center gap-1 text-[13.5px] font-semibold text-ink"
      >
        {label}
        {required ? (
          <span className="text-brick-500" aria-label="obligatoire">
            *
          </span>
        ) : null}
      </label>
      {description ? <p className="text-[13px] leading-relaxed text-muted">{description}</p> : null}
      {children}
      {error ? (
        <p className="flex items-start gap-1.5 text-[13px] font-medium text-brick-600" role="alert">
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>{error}</span>
        </p>
      ) : hint ? (
        <p className="text-[12.5px] text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

export function Switch({
  checked,
  onCheckedChange,
  disabled,
  id,
  ariaLabel,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  id?: string;
  ariaLabel?: string;
}) {
  return (
    <SwitchPrimitive.Root
      id={id}
      aria-label={ariaLabel}
      checked={checked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        checked ? "bg-forest-700" : "bg-line-strong",
      )}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          "block size-5 rounded-full bg-surface shadow-sm transition-transform",
          checked ? "translate-x-[22px]" : "translate-x-0.5",
        )}
      />
    </SwitchPrimitive.Root>
  );
}

/* ---------------------------------- Badge ---------------------------------- */

export type BadgeTone = "neutral" | "green" | "amber" | "red" | "sky" | "ochre" | "outline";

const badgeTones: Record<BadgeTone, string> = {
  neutral: "bg-stone-100 text-stone-700 ring-stone-200",
  green: "bg-forest-50 text-forest-800 ring-forest-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  red: "bg-brick-50 text-brick-700 ring-brick-200",
  sky: "bg-sky-50 text-sky-800 ring-sky-200",
  ochre: "bg-ochre-50 text-ochre-700 ring-ochre-200",
  outline: "bg-transparent text-ink-soft ring-line-strong",
};

const badgeDots: Record<BadgeTone, string> = {
  neutral: "bg-stone-400",
  green: "bg-forest-600",
  amber: "bg-amber-500",
  red: "bg-brick-500",
  sky: "bg-sky-600",
  ochre: "bg-ochre-500",
  outline: "bg-muted",
};

export function Badge({
  tone = "neutral",
  dot = false,
  className,
  children,
}: {
  tone?: BadgeTone;
  dot?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-[3px] text-[12px] font-semibold leading-5 ring-1 ring-inset",
        badgeTones[tone],
        className,
      )}
    >
      {dot ? <span className={cn("size-1.5 rounded-full", badgeDots[tone])} aria-hidden /> : null}
      {children}
    </span>
  );
}

export const REQUEST_STATUS_TONES: Record<RequestStatus, BadgeTone> = {
  draft: "neutral",
  pending: "amber",
  in_progress: "sky",
  approved: "green",
  refused: "red",
};

export function StatusBadge({ status, className }: { status: RequestStatus; className?: string }) {
  return (
    <Badge tone={REQUEST_STATUS_TONES[status]} dot className={className}>
      {REQUEST_STATUS_LABELS[status]}
    </Badge>
  );
}

export const VERSION_STATUS_TONES: Record<string, BadgeTone> = {
  draft: "ochre",
  published: "green",
  retired: "neutral",
};

/* --------------------------------- Avatar ---------------------------------- */

const avatarSizes = {
  xs: "size-6 text-[10px]",
  sm: "size-8 text-[11px]",
  md: "size-10 text-[13px]",
  lg: "size-12 text-sm",
};

export function Avatar({
  name,
  size = "md",
  className,
}: {
  name: string;
  size?: keyof typeof avatarSizes;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-bold tracking-wide ring-1 ring-inset ring-ink/5",
        avatarTone(name),
        avatarSizes[size],
        className,
      )}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}

/* ---------------------------------- Carte ---------------------------------- */

export function Card({
  className,
  children,
  as: Component = "div",
}: {
  className?: string;
  children: ReactNode;
  as?: "div" | "section" | "article";
}) {
  return (
    <Component className={cn("rounded-2xl border border-line bg-surface shadow-card", className)}>
      {children}
    </Component>
  );
}

export function PageTitle({
  title,
  description,
  actions,
  eyebrow,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow ? (
          <div className="mb-1.5 text-[12px] font-bold uppercase tracking-[0.14em] text-forest-600">
            {eyebrow}
          </div>
        ) : null}
        <h1 className="font-display text-[28px] font-semibold leading-tight tracking-[-0.01em] text-ink sm:text-[34px]">
          {title}
        </h1>
        {description ? (
          <p className="mt-2 max-w-2xl text-[14.5px] leading-relaxed text-muted">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/* ---------------------------------- Alertes -------------------------------- */

const alertTones = {
  info: "border-sky-200 bg-sky-50 text-sky-900",
  warning: "border-amber-200 bg-amber-50 text-amber-900",
  error: "border-brick-200 bg-brick-50 text-brick-700",
  success: "border-forest-200 bg-forest-50 text-forest-800",
};

const alertIcons: Record<keyof typeof alertTones, LucideIcon> = {
  info: Info,
  warning: TriangleAlert,
  error: CircleAlert,
  success: Check,
};

export function Alert({
  tone = "info",
  title,
  children,
  className,
  action,
}: {
  tone?: keyof typeof alertTones;
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
  action?: ReactNode;
}) {
  const Icon = alertIcons[tone];
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-xl border px-4 py-3 text-[13.5px] leading-relaxed",
        alertTones[tone],
        className,
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        {title ? <div className="font-semibold">{title}</div> : null}
        {children ? <div className={cn(title && "mt-0.5 opacity-90")}>{children}</div> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

/* -------------------------------- Squelettes ------------------------------- */

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-lg", className)} aria-hidden />;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-2xl border border-dashed border-line-strong bg-cream/60 px-6 py-12 text-center",
        className,
      )}
    >
      <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-forest-50 text-forest-700 ring-1 ring-inset ring-forest-100">
        <Icon className="size-5" aria-hidden />
      </div>
      <h3 className="font-display text-xl font-semibold text-ink">{title}</h3>
      {description ? (
        <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted">{description}</p>
      ) : null}
      {action ? (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">{action}</div>
      ) : null}
    </div>
  );
}

export function FullScreenLoader({ label = "Chargement…" }: { label?: string }) {
  return (
    <div
      className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-paper text-muted"
      role="status"
      aria-live="polite"
    >
      <div className="flex size-12 items-center justify-center rounded-2xl bg-forest-700 text-cream shadow-lift">
        <Loader2 className="size-5 animate-spin" aria-hidden />
      </div>
      <span className="text-sm font-medium">{label}</span>
    </div>
  );
}

/* --------------------------------- Dialogues ------------------------------- */

const dialogSizes = {
  sm: "max-w-md",
  md: "max-w-lg",
  lg: "max-w-2xl",
  xl: "max-w-4xl",
};

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

export function DialogContent({
  title,
  description,
  children,
  size = "md",
  footer,
  hideClose = false,
}: {
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  size?: keyof typeof dialogSizes;
  footer?: ReactNode;
  hideClose?: boolean;
}) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-ink/45 backdrop-blur-[3px] data-[state=open]:animate-fade-in" />
      <DialogPrimitive.Content
        className={cn(
          "fixed left-1/2 top-1/2 z-50 flex max-h-[min(90dvh,760px)] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-pop focus:outline-none data-[state=open]:animate-scale-in",
          dialogSizes[size],
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line/80 px-6 pb-4 pt-5">
          <div className="min-w-0">
            <DialogPrimitive.Title className="font-display text-[22px] font-semibold leading-snug text-ink">
              {title}
            </DialogPrimitive.Title>
            {description ? (
              <DialogPrimitive.Description className="mt-1 text-[13.5px] leading-relaxed text-muted">
                {description}
              </DialogPrimitive.Description>
            ) : null}
          </div>
          {!hideClose ? (
            <DialogPrimitive.Close
              className="rounded-lg p-1.5 text-muted transition hover:bg-ink/5 hover:text-ink"
              aria-label="Fermer"
            >
              <X className="size-4.5" aria-hidden />
            </DialogPrimitive.Close>
          ) : null}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer ? (
          <div className="flex flex-col-reverse gap-2 border-t border-line/80 bg-cream/60 px-6 py-4 sm:flex-row sm:justify-end">
            {footer}
          </div>
        ) : null}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirmer",
  cancelLabel = "Annuler",
  tone = "default",
  onConfirm,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "default" | "danger";
  onConfirm: () => Promise<void> | void;
  children?: ReactNode;
}) {
  const [pending, setPending] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(next) => (!pending ? onOpenChange(next) : undefined)}>
      <DialogContent
        title={title}
        description={description}
        size="sm"
        hideClose={pending}
        footer={
          <>
            <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={pending}>
              {cancelLabel}
            </Button>
            <Button
              variant={tone === "danger" ? "danger" : "primary"}
              loading={pending}
              onClick={async () => {
                setPending(true);
                try {
                  await onConfirm();
                  onOpenChange(false);
                } catch {
                  // L'appelant affiche le message d'erreur ; la boîte reste ouverte.
                } finally {
                  setPending(false);
                }
              }}
            >
              {confirmLabel}
            </Button>
          </>
        }
      >
        {children}
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------ Menu déroulant ----------------------------- */

export const DropdownMenu = DropdownPrimitive.Root;
export const DropdownMenuTrigger = DropdownPrimitive.Trigger;

export function DropdownMenuContent({
  children,
  align = "end",
  className,
}: {
  children: ReactNode;
  align?: "start" | "center" | "end";
  className?: string;
}) {
  return (
    <DropdownPrimitive.Portal>
      <DropdownPrimitive.Content
        align={align}
        sideOffset={6}
        className={cn(
          "z-50 min-w-[200px] overflow-hidden rounded-xl border border-line bg-surface p-1.5 shadow-pop data-[state=open]:animate-scale-in",
          className,
        )}
      >
        {children}
      </DropdownPrimitive.Content>
    </DropdownPrimitive.Portal>
  );
}

const dropdownItemClass =
  "flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-[13.5px] font-medium text-ink outline-none transition data-[highlighted]:bg-forest-50 data-[highlighted]:text-forest-900 data-[disabled]:pointer-events-none data-[disabled]:opacity-50";

export function DropdownMenuItem({
  children,
  onSelect,
  danger = false,
  disabled = false,
  icon: Icon,
}: {
  children: ReactNode;
  onSelect?: (event: Event) => void;
  danger?: boolean;
  disabled?: boolean;
  icon?: LucideIcon;
}) {
  return (
    <DropdownPrimitive.Item
      disabled={disabled}
      onSelect={onSelect}
      className={cn(
        dropdownItemClass,
        danger && "text-brick-600 data-[highlighted]:bg-brick-50 data-[highlighted]:text-brick-700",
      )}
    >
      {Icon ? <Icon className="size-4 shrink-0" aria-hidden /> : null}
      {children}
    </DropdownPrimitive.Item>
  );
}

export function DropdownMenuSeparator() {
  return <DropdownPrimitive.Separator className="my-1.5 h-px bg-line" />;
}

export function DropdownMenuLabel({ children }: { children: ReactNode }) {
  return (
    <DropdownPrimitive.Label className="px-3 pb-1 pt-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-muted">
      {children}
    </DropdownPrimitive.Label>
  );
}

/* ---------------------------------- Onglets -------------------------------- */

export const Tabs = TabsPrimitive.Root;

export function TabsList({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <TabsPrimitive.List
      className={cn(
        "flex w-fit max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-line bg-cream/80 p-1 scrollbar-none",
        className,
      )}
    >
      {children}
    </TabsPrimitive.List>
  );
}

export function TabsTrigger({
  value,
  children,
  className,
}: {
  value: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <TabsPrimitive.Trigger
      value={value}
      className={cn(
        "inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3.5 text-[13.5px] font-semibold text-muted transition hover:text-ink data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[0_1px_3px_rgba(22,36,29,0.12)]",
        className,
      )}
    >
      {children}
    </TabsPrimitive.Trigger>
  );
}

export function TabsContent({
  value,
  children,
  className,
}: {
  value: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <TabsPrimitive.Content value={value} className={cn("focus-visible:outline-none", className)}>
      {children}
    </TabsPrimitive.Content>
  );
}
