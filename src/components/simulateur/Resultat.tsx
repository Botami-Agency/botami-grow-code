/**
 * Audit IA : rédigé dès la question 10, affiché en partie (titre, synthèse, décompte)
 * puis débloqué par le mur de contact (l'adresse passe en /simulateur/merci).
 * Le même audit part par e-mail une fois le lead enregistré.
 */
import { useEffect, useMemo, useState } from "react";
import { Bot, Check, ChevronDown, Clock, Flag, Hand, Lock, LockOpen, Sparkles, UserCheck, Wrench } from "lucide-react";
import { calculerResultat, type Resultat as R } from "@/lib/simulateur/bareme";
import { POLE_PAR_ID } from "@/lib/simulateur/donnees";
import { conversionLead, enregistrerLead, envoyerAuditParEmail, nomEntreprise, suivreEvenement } from "@/lib/simulateur/api";
import {
  auditDuParcours,
  auditSousDelai,
  chargerAudit,
  cleAudit,
  entreeAudit,
  fourchette,
  HYPOTHESES_AUDIT,
  hypotheseReprise,
  LIBELLE_CONTROLE,
  LIBELLE_SOLUTION,
  resumeAudit,
  type Audit,
  type TacheAuditee,
  type Verdict,
} from "@/lib/simulateur/audit";
import type { Contact, Parcours } from "@/lib/simulateur/parcours";
import { ArrowRightIcon, Brand } from "@/components/home/atoms";
import { cn } from "@/lib/utils";
import theo from "@/assets/theo.webp";
import elias from "@/assets/elias.webp";
import { ChampTelephone, ModalePartage, useFormulaireContact } from "./Modales";
import { BoutonAction, Champ } from "./ui";

const CALENDLY = "https://calendly.com/elias-botami-agency/30min";
const nb = (n: number) => n.toLocaleString("fr-FR");

export function resultatDuParcours(p: Parcours): R {
  return calculerResultat({
    effectif: p.effectif,
    taille: p.taille,
    poles: p.poles,
    outils: p.outils,
    freins: p.freins,
    noteIA: p.noteIA,
    assistants: p.assistants,
    budget: p.budget,
  });
}

function lienRdv(p: Parcours) {
  const params = new URLSearchParams({ utm_source: "simulateur", utm_medium: "audit" });
  if (p.contact) {
    params.set("name", p.contact.nom);
    params.set("email", p.contact.email);
  }
  return `${CALENDLY}?${params.toString()}`;
}

/* ---------- Verdicts ---------- */
const VERDICTS: Record<Verdict, { badge: string; compte: (n: number) => string; icone: typeof Bot; classe: string }> = {
  automatiser: {
    badge: "À automatiser",
    compte: (n) => `${n} ${n > 1 ? "tâches" : "tâche"} à automatiser`,
    icone: Bot,
    classe: "bg-ambre text-white border-ambre",
  },
  assister: {
    badge: "À automatiser, vous validez",
    compte: (n) => `${n} à automatiser avec votre validation`,
    icone: UserCheck,
    classe: "bg-ambre-bg text-ambre-dark border-ambre/40",
  },
  humain: {
    badge: "À garder humain",
    compte: (n) => `${n} à garder ${n > 1 ? "humaines" : "humaine"}`,
    icone: Hand,
    classe: "bg-n-200 text-n-700 border-n-300",
  },
};
const ORDRE_VERDICTS: Verdict[] = ["automatiser", "assister", "humain"];

function BadgeVerdict({ verdict }: { verdict: Verdict }) {
  const v = VERDICTS[verdict];
  const Icone = v.icone;
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-medium", v.classe)}>
      <Icone className="w-3.5 h-3.5" aria-hidden />
      {v.badge}
    </span>
  );
}

function Decompte({ audit }: { audit: Audit }) {
  return (
    <ul className="mt-6 flex flex-wrap gap-2.5">
      {ORDRE_VERDICTS.filter((v) => audit.compte[v] > 0).map((v) => {
        const Icone = VERDICTS[v].icone;
        return (
          <li key={v} className={cn("inline-flex items-center gap-2 rounded-[10px] border px-3.5 py-2 text-[14px] font-medium", VERDICTS[v].classe)}>
            <Icone className="w-4 h-4" aria-hidden />
            {VERDICTS[v].compte(audit.compte[v])}
          </li>
        );
      })}
    </ul>
  );
}

/* ---------- Carte d'une tâche ---------- */
function CarteTache({ t }: { t: TacheAuditee }) {
  return (
    <article className="flex flex-col rounded-card border border-n-300 bg-white p-5">
      <div className="flex flex-wrap items-center gap-2">
        <BadgeVerdict verdict={t.verdict} />
        {t.solution !== "aucune" && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-n-300 px-2.5 py-1 text-[12px] text-n-700">
            {t.solution === "assistant_ia" ? <Sparkles className="w-3.5 h-3.5" aria-hidden /> : <Wrench className="w-3.5 h-3.5" aria-hidden />}
            {LIBELLE_SOLUTION[t.solution]}
          </span>
        )}
      </div>
      <h3 className="mt-3 font-medium text-[17px] leading-snug text-ink">{t.tache}</h3>
      <p className="mt-2 text-[14.5px] leading-relaxed text-n-700">{t.pourquoi}</p>
      <p className="mt-3 text-[14.5px] leading-relaxed text-n-700">
        <span className="font-medium text-ink">{LIBELLE_CONTROLE[t.verdict]} :</span> {t.controle}
      </p>
      <div className="mt-auto pt-4">
        <div className="flex flex-col gap-1 border-t border-n-200 pt-3 text-[13px] sm:flex-row sm:items-center sm:justify-between">
          <span className="inline-flex items-center gap-1.5 text-n-500">
            <Clock className="w-3.5 h-3.5" aria-hidden />
            Aujourd'hui : {fourchette(t.semaine, "h par semaine")}
          </span>
          {t.verdict === "humain" ? (
            <span className="text-n-500">À garder en main</span>
          ) : (
            <span className="font-medium text-ambre-dark">Récupérable : ≈ {fourchette(t.mois, "h par mois")}</span>
          )}
        </div>
      </div>
    </article>
  );
}

/* ---------- Attente ---------- */
function Redaction({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-3 text-[16px] text-n-700", className)} role="status">
      <span className="relative flex h-3 w-3" aria-hidden>
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ambre opacity-60" />
        <span className="relative inline-flex h-3 w-3 rounded-full bg-ambre" />
      </span>
      On rédige votre audit, tâche par tâche…
    </div>
  );
}

function Squelette() {
  return (
    <div className="mt-10 space-y-4" aria-hidden>
      <div className="h-36 rounded-band bg-white border border-n-300" />
      <div className="grid gap-4 md:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-56 rounded-card bg-white border border-n-300" />
        ))}
      </div>
    </div>
  );
}

/* ---------- Feuille de route ---------- */
function FeuilleDeRoute({ p }: { p: Parcours }) {
  const [ouverte, setOuverte] = useState(0);
  const pole = p.poles[0] ? POLE_PAR_ID[p.poles[0]].label.toLowerCase() : "premier pôle";
  const etapes = [
    { titre: "Échange gratuit (30 min)", texte: `En visio. On reprend l'audit de votre pôle ${pole}, on ajuste les hypothèses et on fixe la tâche à outiller en premier.` },
    { titre: "Cahier des charges", texte: "On écrit le périmètre, l'ordre des priorités et la proposition commerciale. Le cahier des charges est inclus." },
    { titre: "Développement", texte: "On construit votre outil sur mesure, branché sur les logiciels que vous utilisez déjà. Livraison en 4 à 8 semaines selon la complexité." },
    { titre: "Mise en service et suivi", texte: "Formation de l'équipe, ajustements sur vos vrais dossiers. Le code source vous appartient." },
  ];
  return (
    <section className="mt-14">
      <h2 className="font-display font-semibold text-[24px] tracking-[-0.02em] text-ink">La suite, étape par étape</h2>
      <div className="mt-6 grid gap-3 lg:grid-cols-4">
        {etapes.map((e, i) => (
          <button
            key={e.titre}
            type="button"
            onClick={() => setOuverte(i)}
            aria-expanded={ouverte === i}
            className={cn(
              "flex flex-col text-left rounded-card border-[1.5px] px-5 py-4 transition-colors bo-focus",
              ouverte === i ? "border-ambre bg-ambre-bg/60" : "border-n-300 bg-white hover:border-ambre/60",
            )}
          >
            <div className="flex w-full items-center justify-between">
              <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-ambre-dark">Étape {i + 1}</span>
              <ChevronDown className={cn("w-4 h-4 text-n-500 transition-transform lg:hidden", ouverte === i && "rotate-180")} aria-hidden />
            </div>
            <p className="mt-1 font-medium text-[15px] text-ink">{e.titre}</p>
            <p className={cn("mt-2 text-[14px] leading-relaxed text-n-700", ouverte === i ? "block" : "hidden lg:block lg:opacity-60")}>{e.texte}</p>
          </button>
        ))}
      </div>
    </section>
  );
}

/* ---------- En-tête de l'audit (visible avant le mur de contact) ---------- */
function EnTete({ p, audit }: { p: Parcours; audit: Audit | null }) {
  const entreprise = nomEntreprise(p);
  return (
    <div>
      <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-ambre-dark">Audit IA · tâche par tâche</p>
      <h1 className="mt-3 font-display font-semibold tracking-[-0.03em] text-ink text-[32px] leading-[1.08] sm:text-[48px] max-w-4xl">
        {entreprise ? (
          <>
            L'audit IA de <span className="italic text-ambre">{entreprise}</span>
          </>
        ) : (
          <>
            Votre <span className="italic text-ambre">audit IA</span>
          </>
        )}
      </h1>
      {audit ? (
        <>
          <p className="mt-5 max-w-3xl text-[16px] sm:text-[18px] leading-[1.6] text-n-700">{audit.synthese}</p>
          <Decompte audit={audit} />
        </>
      ) : (
        <Redaction className="mt-6" />
      )}
    </div>
  );
}

/* ---------- Corps de l'audit (derrière le mur de contact) ---------- */
function Corps({ p, r, audit, onPartager }: { p: Parcours; r: R; audit: Audit | null; onPartager: () => void }) {
  const entreprise = nomEntreprise(p);
  const rdv = lienRdv(p);
  const clicRdv = () => suivreEvenement("cta_click", "simulateur_rdv");
  const parPole = useMemo(() => {
    const groupes = new Map<string, TacheAuditee[]>();
    for (const t of audit?.taches ?? []) groupes.set(t.pole, [...(groupes.get(t.pole) ?? []), t]);
    return [...groupes.entries()];
  }, [audit]);

  if (!audit) return <Squelette />;
  const outil = audit.outilIdeal;
  const nomOutil = outil ? outil.nom.charAt(0).toUpperCase() + outil.nom.slice(1) : "";

  return (
    <div>
      <section className="mt-10 grid gap-4 lg:grid-cols-[1.15fr_1fr]">
        <div className="rounded-band border border-n-300 bg-white p-6 sm:p-8 flex flex-col">
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-n-500">Temps récupérable estimé</p>
          {audit.total.heures[1] > 0 ? (
            <>
              <p className="mt-3 font-display font-semibold text-[40px] sm:text-[48px] leading-none text-ink">
                <span className="text-[24px] font-normal text-n-500">≈ </span>
                {audit.total.heures[0] === audit.total.heures[1] ? nb(audit.total.heures[0]) : `${nb(audit.total.heures[0])} à ${nb(audit.total.heures[1])}`}
                <span className="text-[20px] font-normal text-n-500"> h par mois</span>
              </p>
              <p className="mt-2 text-[15px] text-n-700">soit ≈ {fourchette(audit.total.euros, "€")} de temps salarié par mois</p>
            </>
          ) : (
            <p className="mt-3 text-[16px] text-n-700">Les tâches cochées relèvent du jugement : on regarde ensemble ce qu'un outil peut préparer.</p>
          )}
          <p className="mt-4 text-[13px] leading-relaxed text-n-500">Des fourchettes, tâche par tâche, avec leurs hypothèses : on les ajuste avec vous pendant l'échange.</p>
          <a
            href={rdv}
            target="_blank"
            rel="noreferrer"
            onClick={clicRdv}
            className="mt-6 self-start inline-flex items-center gap-2 rounded-[10px] bg-ambre px-5 py-3 text-[15px] font-medium text-white hover:bg-ambre-dark transition-colors bo-focus"
          >
            Je réserve mon échange gratuit
            <ArrowRightIcon className="w-[14px] h-[14px]" />
          </a>
        </div>
        {audit.parOuCommencer && (
          <div className="rounded-band bg-ink p-6 sm:p-8 text-cream">
            <p className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-ambre">
              <Flag className="w-3.5 h-3.5" aria-hidden />
              Par où commencer
            </p>
            <p className="mt-3 font-display font-semibold text-[24px] leading-tight">{audit.parOuCommencer.tache.tache}</p>
            <p className="mt-3 text-[15px] leading-relaxed text-cream/75">{audit.parOuCommencer.texte}</p>
            {audit.parOuCommencer.tache.verdict !== "humain" && (
              <p className="mt-4 text-[14px] text-ambre">≈ {fourchette(audit.parOuCommencer.tache.mois, "h par mois")} à récupérer sur cette seule tâche</p>
            )}
          </div>
        )}
      </section>

      <section className="mt-14">
        <h2 className="font-display font-semibold text-[24px] tracking-[-0.02em] text-ink">Tâche par tâche</h2>
        <p className="mt-2 max-w-3xl text-[14px] text-n-500">
          Les durées sont des hypothèses tirées de votre secteur et de la taille de l'équipe. Un outil reprend environ {hypotheseReprise("automatiser")} d'une tâche à automatiser, {hypotheseReprise("assister")} d'une tâche que vous validez.
        </p>
        {parPole.map(([pole, taches]) => (
          <div key={pole} className="mt-8">
            <h3 className="font-mono text-[12px] uppercase tracking-[0.18em] text-n-500">{pole}</h3>
            <div className="mt-3 grid gap-4 md:grid-cols-2">
              {taches.map((t) => (
                <CarteTache key={t.n} t={t} />
              ))}
            </div>
          </div>
        ))}
      </section>

      {(outil || r.coutOutilsTroisAns > 0) && (
        <section className={cn("mt-14 grid gap-4", outil && r.coutOutilsTroisAns > 0 && "lg:grid-cols-2")}>
          {outil && (
            <div className="rounded-band border border-ambre/30 bg-ambre-bg/70 p-6 sm:p-8 flex flex-col">
              <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-ambre-dark">Votre outil idéal</p>
              <p className="mt-2 font-display font-semibold text-[26px] leading-tight text-ink">{nomOutil}</p>
              <p className="mt-2 text-[15px] italic text-n-700">{`«\u00a0${outil.description}\u00a0»`}</p>
              {outil.fonctions.length > 0 && (
                <ul className="mt-4 space-y-2">
                  {outil.fonctions.map((f) => (
                    <li key={f} className="flex items-start gap-2.5 text-[15px] text-ink">
                      <span className="mt-0.5 grid place-items-center w-5 h-5 flex-none rounded-[5px] bg-ambre text-white">
                        <Check className="w-3.5 h-3.5" strokeWidth={3} aria-hidden />
                      </span>
                      {f}
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-5 text-[14px] text-n-700">Sans abonnement. Le code source vous appartient.</p>
              <a href={rdv} target="_blank" rel="noreferrer" onClick={clicRdv} className="mt-5 self-start inline-flex items-center gap-2 rounded-[10px] border-[1.5px] border-ink px-5 py-3 text-[15px] font-medium text-ink hover:bg-ink hover:text-cream transition-colors bo-focus">
                J'en parle avec un fondateur
                <ArrowRightIcon className="w-[14px] h-[14px]" />
              </a>
            </div>
          )}
          {r.coutOutilsTroisAns > 0 && (
            <div className="rounded-band border border-n-300 bg-white p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-n-500">Vos abonnements logiciels sur 3 ans</p>
                <p className="mt-2 font-display font-semibold text-[40px] leading-none text-ink">≈ {nb(r.coutOutilsTroisAns)} €</p>
                <p className="mt-2 text-[14px] text-n-700">{nb(r.coutOutilsMensuel)} € par mois × 36 mois. Vous louez ces outils sans jamais les posséder.</p>
              </div>
              <div className="rounded-card bg-cream border border-n-300 p-5">
                <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-ambre-dark">Votre outil sur mesure</p>
                <p className="mt-2 font-display font-semibold text-[22px] leading-tight text-ink">À partir de 5 000 € HT, payé une fois</p>
              </div>
            </div>
          )}
        </section>
      )}

      <FeuilleDeRoute p={p} />

      <section className="mt-12 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <div className="relative overflow-hidden rounded-band bg-ink p-7 sm:p-9 text-cream">
          <div className="flex -space-x-3">
            <img src={theo} alt="Théo, cofondateur" className="w-14 h-14 rounded-full object-cover border-2 border-ink" />
            <img src={elias} alt="Elias, cofondateur" className="w-14 h-14 rounded-full object-cover object-top border-2 border-ink" />
          </div>
          <p className="mt-5 font-display font-semibold text-[26px] leading-tight">
            On reprend cet audit ensemble, pour {entreprise || "votre entreprise"}{"\u00a0?"}
          </p>
          <p className="mt-2 text-[15px] text-cream/70">30 minutes en visio avec Théo ou Elias, les fondateurs. Gratuit.</p>
          <a href={rdv} target="_blank" rel="noreferrer" onClick={clicRdv} className="mt-6 inline-flex items-center gap-2 rounded-[10px] bg-ambre px-5 py-3 text-[15px] font-medium text-white hover:bg-ambre-dark transition-colors bo-focus">
            Je réserve mon échange gratuit
            <ArrowRightIcon className="w-[14px] h-[14px]" />
          </a>
        </div>
        <div className="rounded-band border border-n-300 bg-white p-7 sm:p-9 flex flex-col justify-between">
          <div>
            <p className="font-display font-semibold text-[22px] leading-tight text-ink">Faites passer l'audit à votre équipe</p>
            <p className="mt-2 text-[15px] text-n-700">Chacun répond de son côté. Les écarts montrent où regarder.</p>
          </div>
          <BoutonAction variante="contour" className="mt-6 self-start" onClick={onPartager}>
            J'invite mes collaborateurs
          </BoutonAction>
        </div>
      </section>

      <p className="mt-10 max-w-3xl text-[12px] leading-relaxed text-n-500">{HYPOTHESES_AUDIT}</p>
    </div>
  );
}

/* ---------- Page avec mur de contact ---------- */
export function Resultat({
  p,
  maj,
  onDeverrouille,
  onRecommencer,
}: {
  p: Parcours;
  maj: (m: Partial<Parcours>) => void;
  onDeverrouille: (c: Contact) => void;
  onRecommencer: () => void;
}) {
  const r = useMemo(() => resultatDuParcours(p), [p]);
  const cle = useMemo(() => cleAudit(p), [p]);
  const brut = p.audit && p.auditCle === cle ? p.audit : null;
  const audit = useMemo(() => auditDuParcours(p, brut), [brut, cle]); // eslint-disable-line react-hooks/exhaustive-deps
  const verrouille = !p.contact;
  const [partage, setPartage] = useState(false);
  const f = useFormulaireContact(true);
  const [envoi, setEnvoi] = useState(false);

  // L'audit est demandé dès la question 10 ; ici on récupère la même promesse.
  useEffect(() => {
    if (brut) return;
    let actif = true;
    chargerAudit(p).then((a) => actif && maj({ audit: a, auditCle: cle }));
    return () => {
      actif = false;
    };
  }, [cle]); // eslint-disable-line react-hooks/exhaustive-deps

  // E-mail de l'audit : une seule fois, quand le lead est enregistré et l'audit prêt.
  useEffect(() => {
    if (!p.contact || !brut || p.auditEnvoye) return;
    maj({ auditEnvoye: true });
    void envoyerAuditParEmail(p, entreeAudit(p), brut, p.contact);
  }, [p.contact, brut, p.auditEnvoye]); // eslint-disable-line react-hooks/exhaustive-deps

  const deverrouiller = async (e: React.FormEvent) => {
    e.preventDefault();
    f.setTente(true);
    if (!f.valide || envoi) return;
    setEnvoi(true);
    const contact = f.contact();
    const parcours = { ...p, contact };
    // Le CRM reçoit l'audit détaillé s'il est prêt (il l'est presque toujours à ce stade).
    const auditLead = brut ?? (await auditSousDelai(p, 8000).catch(() => null));
    const lignesAudit = auditLead ? resumeAudit(auditDuParcours(p, auditLead)!) : [];
    await enregistrerLead({ parcours, resultat: r, contact, origine: "resultat", audit: auditLead, lignesAudit });
    conversionLead();
    suivreEvenement("cta_click", "simulateur_deverrouille");
    onDeverrouille(contact);
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="min-h-[100dvh]">
      <header className="bo-wrap pt-6 flex items-center justify-between">
        <Brand brandName="Botami" brandSuffix="Software" size={32} />
        {!verrouille && (
          <button type="button" onClick={onRecommencer} className="text-[13px] text-n-500 underline underline-offset-4 hover:text-ink bo-focus rounded">
            Refaire l'audit
          </button>
        )}
      </header>

      <main className="bo-wrap pt-10 pb-20">
        <EnTete p={p} audit={audit} />

        <div className={cn("relative", verrouille && "max-h-[1100px] overflow-hidden")}>
          <div className={cn(verrouille && "pointer-events-none select-none blur-[7px] opacity-80")} aria-hidden={verrouille}>
            <Corps p={p} r={r} audit={audit} onPartager={() => setPartage(true)} />
          </div>
          {verrouille && <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-b from-transparent to-cream" aria-hidden />}

          {verrouille && (
            <div className="absolute inset-x-0 top-6 z-20 flex justify-center px-1 sm:px-4">
              <form onSubmit={deverrouiller} noValidate className="w-full max-w-md rounded-band border border-n-300 bg-white p-6 sm:p-7 shadow-[0_24px_80px_rgba(26,26,26,0.18)] animate-fade-up">
                <p className="font-display font-semibold text-[26px] leading-tight text-ink">
                  {audit ? (
                    <>
                      Votre audit est <span className="italic text-ambre">prêt</span>
                    </>
                  ) : (
                    <>
                      Votre audit est <span className="italic text-ambre">en cours</span>
                    </>
                  )}
                </p>
                <p className="mt-2 text-[15px] text-n-700">
                  Trois informations pour le lire en entier : le détail de chaque tâche, le contrôle à garder et par où commencer. Vous le recevez aussi par e-mail.
                </p>
                <div className="mt-6 space-y-4">
                  <Champ id="contact-nom" label="Prénom et nom" valeur={f.champs.nom} onChange={f.champs.setNom} autoComplete="name" erreur={f.erreurs.nom} placeholder="Camille Martin" />
                  <Champ
                    id="contact-email"
                    label="Adresse e-mail"
                    type="email"
                    valeur={f.champs.email}
                    onChange={f.champs.setEmail}
                    onBlur={f.controlerEmail}
                    autoComplete="email"
                    erreur={f.erreurs.email}
                    placeholder="camille@votre-entreprise.fr"
                  />
                  <ChampTelephone label="Téléphone" valeur={f.champs.telephone} pays={f.champs.pays} onChange={f.champs.setTelephone} onPays={f.champs.setPays} erreur={f.erreurs.telephone} />
                </div>
                <BoutonAction
                  type="submit"
                  desactive={envoi}
                  className="mt-6 w-full py-3.5 text-[16px]"
                  icone={f.valide ? <LockOpen className="w-4 h-4" aria-hidden /> : <Lock className="w-4 h-4" aria-hidden />}
                >
                  {envoi ? "Un instant…" : "Je débloque mon audit"}
                </BoutonAction>
                <p className="mt-4 text-[12px] leading-relaxed text-n-500">
                  En validant, vous acceptez d'être recontacté par Botami au sujet de votre projet. Vous pouvez vous y opposer à tout moment.{" "}
                  <a href="/politique-de-confidentialite" target="_blank" rel="noreferrer" className="underline">
                    Politique de confidentialité
                  </a>
                  .
                </p>
              </form>
            </div>
          )}
        </div>
      </main>

      <footer className="bo-wrap pb-10 flex gap-5 text-[13px] text-n-500">
        <a href="/politique-de-confidentialite" className="underline underline-offset-4 hover:text-ink">Confidentialité</a>
        <a href="/mentions-legales" className="underline underline-offset-4 hover:text-ink">Mentions légales</a>
      </footer>

      <ModalePartage ouverte={partage} onFermer={() => setPartage(false)} />
    </div>
  );
}
