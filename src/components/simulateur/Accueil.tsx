import { Bot, Check, Hand, UserCheck } from "lucide-react";
import theo from "@/assets/theo.webp";
import elias from "@/assets/elias.webp";
import { BoutonAction } from "./ui";
import { ArrowRightIcon, Brand } from "@/components/home/atoms";

/** Extraits d'un audit d'exemple, posés sur la photo des fondateurs. */
function CarteExemple({ icone, verdict, tache, classeBadge, className }: { icone: React.ReactNode; verdict: string; tache: string; classeBadge: string; className: string }) {
  return (
    <div className={`absolute max-w-[250px] rounded-card bg-white/95 backdrop-blur px-4 py-3 shadow-[0_8px_30px_rgba(26,26,26,0.12)] border border-n-300 ${className}`}>
      <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${classeBadge}`}>
        {icone}
        {verdict}
      </span>
      <p className="mt-1.5 font-display font-semibold text-[16px] leading-snug text-ink">{tache}</p>
    </div>
  );
}

export default function Accueil({ onDemarrer }: { onDemarrer: () => void }) {
  const promesses = [
    ["Vos tâches passées en revue", " : à automatiser, à automatiser avec votre validation, ou à garder humaines"],
    ["Le contrôle à garder", " pour chaque tâche confiée à un outil"],
    ["Le temps en jeu", ", en fourchette, avec les hypothèses écrites à côté"],
    ["Par où commencer", ", et ce que ferait votre outil idéal"],
  ];
  return (
    <div className="min-h-[100dvh] flex items-center">
      <div className="bo-wrap w-full py-12 grid lg:grid-cols-2 gap-12 lg:gap-16 items-center">
        <div className="animate-fade-up">
          <Brand brandName="Botami" brandSuffix="Software" />
          <h1 className="mt-10 font-display font-semibold tracking-[-0.035em] text-ink text-[40px] leading-[1.02] sm:text-[58px]">
            Votre <span className="italic text-ambre">audit IA gratuit</span>, tâche par tâche
          </h1>
          <p className="mt-6 text-[17px] text-n-700">En 5 minutes, vous repartez avec :</p>
          <ul className="mt-3 space-y-2.5">
            {promesses.map(([fort, suite]) => (
              <li key={fort} className="flex items-start gap-3 text-[16px] text-n-700">
                <span className="mt-0.5 grid place-items-center w-5 h-5 rounded-[5px] bg-ambre-bg text-ambre-dark flex-none">
                  <Check className="w-3.5 h-3.5" strokeWidth={3} aria-hidden />
                </span>
                <span>
                  <strong className="font-semibold text-ink">{fort}</strong>
                  {suite}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-9 flex flex-wrap items-center gap-4">
            <BoutonAction onClick={onDemarrer} icone={<ArrowRightIcon className="w-[14px] h-[14px]" />} className="px-6 py-3.5 text-[16px]">
              Je lance mon audit
            </BoutonAction>
            <span className="text-[13px] text-n-500">Gratuit · 10 questions · reçu par e-mail</span>
          </div>
        </div>

        <figure className="animate-fade-up [animation-delay:120ms]">
          <div className="relative">
            <div className="grid grid-cols-2 gap-3 rounded-band overflow-hidden bg-n-200 p-3">
              <img src={theo} alt="Théo, cofondateur de Botami Software" className="w-full h-[300px] sm:h-[420px] object-cover rounded-card" />
              <img src={elias} alt="Elias, cofondateur de Botami Software" className="w-full h-[300px] sm:h-[420px] object-cover object-top rounded-card" />
            </div>
            <CarteExemple
              icone={<Bot className="w-3 h-3" aria-hidden />}
              verdict="À automatiser"
              tache="Relancer les factures impayées"
              classeBadge="bg-ambre text-white border-ambre"
              className="left-2 sm:-left-6 top-8"
            />
            <CarteExemple
              icone={<UserCheck className="w-3 h-3" aria-hidden />}
              verdict="À automatiser, vous validez"
              tache="Rédiger les devis"
              classeBadge="bg-ambre-bg text-ambre-dark border-ambre/40"
              className="right-2 sm:-right-6 top-1/2 -translate-y-1/2"
            />
            <CarteExemple
              icone={<Hand className="w-3 h-3" aria-hidden />}
              verdict="À garder humain"
              tache="Arbitrer les remises"
              classeBadge="bg-n-200 text-n-700 border-n-300"
              className="left-6 -bottom-6"
            />
          </div>
          <figcaption className="mt-10 text-[13px] italic text-n-500">
            Extraits d'un audit d'exemple. Le vôtre est rédigé à partir de vos réponses.
          </figcaption>
        </figure>
      </div>
    </div>
  );
}
