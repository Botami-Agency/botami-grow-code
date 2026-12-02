/**
 * Audit IA côté page : prépare la demande à partir des réponses, la garde en cache,
 * et la résume pour le CRM. Les règles (verdicts, fourchettes, repli) sont partagées
 * avec la fonction serveur, dans supabase/functions/simulateur/audit-regles.ts.
 */
import {
  auditDeRepli,
  calculerAudit,
  COUT_HORAIRE,
  fourchette,
  hypotheseReprise,
  LIBELLE_SOLUTION,
  LIBELLE_VERDICT,
  MAX_TACHES,
  nettoyerAudit,
  type Audit,
  type AuditBrut,
  type EntreeAudit,
  type TacheEntree,
} from "../../../supabase/functions/simulateur/audit-regles";
import { demanderAudit, nomEntreprise } from "./api";
import { ASSISTANTS, BUDGETS, FREINS, IMPACTS, OUTILS, POLE_PAR_ID, STATUTS, TAILLES, tachesDuPole, USAGES } from "./donnees";
import { trouvaillesSite, type Parcours } from "./parcours";

export * from "../../../supabase/functions/simulateur/audit-regles";

const libelles = <T extends { id: string; label: string }>(liste: T[], ids: string[]) =>
  ids.map((id) => liste.find((x) => x.id === id)?.label).filter((x): x is string => !!x);

/** Les tâches cochées, rattachées à leur pôle, puis la tâche ajoutée à la main. */
export function entreeAudit(p: Parcours): EntreeAudit {
  const effectif = p.effectif ?? TAILLES.find((t) => t.id === p.taille)?.effectifType ?? 5;
  const restantes = new Set(p.taches);
  const taches: TacheEntree[] = [];
  for (const pole of p.poles) {
    const def = POLE_PAR_ID[pole];
    const proposees = tachesDuPole(pole, p.statut === "dirigeant", effectif, p.lookup?.site?.tachesParPole?.[pole] ?? []);
    for (const t of proposees) {
      if (!restantes.has(t)) continue;
      restantes.delete(t);
      taches.push({
        n: taches.length + 1,
        tache: t,
        pole: def.label,
        nature: def.decision.includes(t) ? "decision" : "execution",
        part: def.partAutomatisable,
      });
    }
  }
  // Tâches cochées qu'on ne sait plus rattacher (pôle retiré entre-temps) : on les garde.
  for (const t of restantes) taches.push({ n: taches.length + 1, tache: t, pole: "Autre", nature: "execution", part: 0.3 });
  const libre = p.tachesLibre.trim();
  if (libre.length >= 3) taches.push({ n: taches.length + 1, tache: libre.slice(0, 120), pole: "Ajoutée par vous", nature: "libre", part: 0.3 });

  return {
    taches: taches.slice(0, MAX_TACHES),
    taille: p.taille,
    effectif: p.effectif,
    outilIdeal: p.outilIdeal.trim().replace(/\s+/g, " "),
    projetNom: p.projetNom ?? null,
  };
}

/** Ce que l'IA doit savoir de l'entreprise pour rédiger l'audit. */
export function contexteAudit(p: Parcours) {
  const site = trouvaillesSite(p.lookup);
  const taille = TAILLES.find((t) => t.id === p.taille)?.label ?? "";
  const statut = STATUTS.find((s) => s.id === p.statut)?.label ?? "";
  const poste = p.poste === "Autre" ? p.posteAutre.trim() : p.poste;
  const assistants = libelles(ASSISTANTS, p.assistants.filter((a) => a !== "aucun"));
  return {
    entreprise: nomEntreprise(p),
    secteur: p.secteur,
    activite: site.activite ?? "",
    services: site.services,
    clientele: site.clientele ?? "",
    taille: `${taille}${p.effectif ? ` (${p.effectif} salariés)` : ""}`,
    role: [statut, poste].filter(Boolean).join(", "),
    outils: [...libelles(OUTILS, p.outils), ...site.outils.map((o) => o.nom)],
    budget: BUDGETS.find((b) => b.id === p.budget)?.label ?? "",
    ia: [
      p.noteIA ? `${p.noteIA}/10` : "",
      assistants.length ? `assistants : ${assistants.join(", ")}` : "aucun assistant",
      p.usages.length ? `usages : ${libelles(USAGES, p.usages).join(", ")}` : "",
    ]
      .filter(Boolean)
      .join(" ; "),
    impacts: [...libelles(IMPACTS, p.impacts), ...(p.impactAutre.trim() ? [p.impactAutre.trim()] : [])],
    freins: libelles(FREINS, p.freins),
  };
}

/** Empreinte des réponses qui changent l'audit : un audit gardé en session n'est réutilisé que si elle n'a pas bougé. */
export function cleAudit(p: Parcours): string {
  // Le nom du projet arrive après coup : il ne doit pas faire régénérer l'audit.
  const { projetNom: _nomArriveApres, ...entree } = entreeAudit(p);
  const texte = JSON.stringify([entree, contexteAudit(p)]);
  let h = 0;
  for (let i = 0; i < texte.length; i++) h = (Math.imul(31, h) + texte.charCodeAt(i)) | 0;
  return `${texte.length}-${(h >>> 0).toString(36)}`;
}

const enCours = new Map<string, Promise<AuditBrut>>();

/**
 * Demande l'audit une seule fois par jeu de réponses (lancé dès la question 10, repris par la page
 * et par l'enregistrement du lead). Sans réponse du serveur, audit de repli calculé ici.
 */
export function chargerAudit(p: Parcours): Promise<AuditBrut> {
  const cle = cleAudit(p);
  const deja = enCours.get(cle);
  if (deja) return deja;
  const entree = entreeAudit(p);
  const promesse = demanderAudit(entree, contexteAudit(p)).then((brut) => (brut ? nettoyerAudit(brut, entree) : auditDeRepli(entree)));
  enCours.set(cle, promesse);
  return promesse;
}

/** L'audit, s'il arrive avant `ms` ; sinon null (le lead part sans attendre davantage). */
export function auditSousDelai(p: Parcours, ms: number): Promise<AuditBrut | null> {
  if (p.audit && p.auditCle === cleAudit(p)) return Promise.resolve(p.audit);
  return Promise.race([chargerAudit(p), new Promise<null>((r) => setTimeout(() => r(null), ms))]);
}

export function auditDuParcours(p: Parcours, brut: AuditBrut | null): Audit | null {
  return brut ? calculerAudit(brut, entreeAudit(p)) : null;
}

/** Lignes de l'audit pour le CRM : de quoi reprendre chaque tâche pendant l'appel. */
export function resumeAudit(a: Audit): string[] {
  const lignes = [
    `Audit IA (${a.source === "ia" ? "rédigé par l'IA" : "repli sans IA"}) : ${a.compte.automatiser} à automatiser, ${a.compte.assister} avec validation, ${a.compte.humain} à garder humaines`,
    `Temps récupérable affiché : ≈ ${fourchette(a.total.heures, "h/mois")} · ≈ ${fourchette(a.total.euros, "€/mois")} (hypothèses : un outil reprend ${hypotheseReprise("automatiser")} d'une tâche à automatiser, ${hypotheseReprise("assister")} d'une tâche validée ; ${COUT_HORAIRE} €/h)`,
  ];
  for (const t of a.taches) {
    const heures = t.verdict === "humain" ? fourchette(t.semaine, "h/sem") : `${fourchette(t.semaine, "h/sem")} → ≈ ${fourchette(t.mois, "h/mois")}`;
    const libelle = LIBELLE_SOLUTION[t.solution];
    const solution = t.solution !== "aucune" ? ` ; ${libelle.charAt(0).toLowerCase()}${libelle.slice(1)}` : "";
    lignes.push(`  · [${LIBELLE_VERDICT[t.verdict]}] ${t.tache} (${t.pole}) — ${heures} ; contrôle : ${t.controle.replace(/\.$/, "")}${solution}`);
  }
  if (a.parOuCommencer) lignes.push(`Par où commencer : ${a.parOuCommencer.tache.tache} — ${a.parOuCommencer.texte}`);
  if (a.outilIdeal?.fonctions.length) lignes.push(`Outil idéal (${a.outilIdeal.nom}) : ${a.outilIdeal.fonctions.join(" ; ")}`);
  return lignes;
}
