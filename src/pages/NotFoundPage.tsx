import { ArrowLeft, Compass } from "lucide-react";
import { Link } from "react-router-dom";
import { Logo } from "@/components/Logo";
import { buttonStyles } from "@/components/ui";

export function NotFoundPage() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-paper px-6 text-center">
      <Link to="/" aria-label="FlowDesk — Accueil">
        <Logo />
      </Link>
      <div className="mt-10 flex size-14 items-center justify-center rounded-2xl bg-forest-50 text-forest-700 ring-1 ring-inset ring-forest-100">
        <Compass className="size-6" aria-hidden />
      </div>
      <p className="mt-6 font-display text-[56px] font-semibold leading-none text-forest-200">
        404
      </p>
      <h1 className="mt-3 font-display text-[30px] font-semibold text-ink">
        Cette page n’existe pas
      </h1>
      <p className="mt-2 max-w-sm text-[14.5px] leading-relaxed text-muted">
        Le lien est peut-être ancien, ou la page a été déplacée. Revenez à l’accueil pour retrouver
        votre espace ou la démonstration.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
        <Link to="/" className={buttonStyles("primary")}>
          <ArrowLeft className="size-4" aria-hidden />
          Retour à l’accueil
        </Link>
        <Link to="/demo" className={buttonStyles("secondary")}>
          Ouvrir la démonstration
        </Link>
      </div>
    </div>
  );
}
