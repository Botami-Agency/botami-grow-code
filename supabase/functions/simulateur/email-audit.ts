// E-mail de l'audit IA : le même contenu que la page, en HTML compatible messagerie.
import {
  fourchette,
  HYPOTHESES_AUDIT,
  LIBELLE_CONTROLE,
  LIBELLE_SOLUTION,
  LIBELLE_VERDICT,
  type Audit,
} from "./audit-regles.ts";

const echapper = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const COULEUR_VERDICT = { automatiser: "#C4872C", assister: "#A06B1E", humain: "#6B7280" } as const;

export function htmlAudit(a: Audit, prenom: string, entreprise: string, lienRdv: string) {
  const e = echapper;
  const parPole = new Map<string, Audit["taches"]>();
  for (const t of a.taches) parPole.set(t.pole, [...(parPole.get(t.pole) ?? []), t]);
  const carte = (t: Audit["taches"][number]) => `
    <div style="border:1px solid #E5E0D8;border-radius:10px;padding:14px 16px;margin:0 0 10px;background:#fff">
      <p style="margin:0 0 6px;font-size:12px;font-weight:600;color:${COULEUR_VERDICT[t.verdict]};text-transform:uppercase;letter-spacing:.04em">${e(LIBELLE_VERDICT[t.verdict])}${t.solution !== "aucune" ? ` · <span style="color:#6B7280">${e(LIBELLE_SOLUTION[t.solution])}</span>` : ""}</p>
      <p style="margin:0 0 6px;font-size:16px;font-weight:600">${e(t.tache)}</p>
      <p style="margin:0 0 6px;font-size:14px;color:#3F3F46">${e(t.pourquoi)}</p>
      <p style="margin:0 0 6px;font-size:14px;color:#3F3F46"><strong>${e(LIBELLE_CONTROLE[t.verdict])} :</strong> ${e(t.controle)}</p>
      <p style="margin:0;font-size:13px;color:#6B7280">Aujourd'hui : ${fourchette(t.semaine, "h par semaine")}${t.verdict === "humain" ? "" : ` · Récupérable : ≈ ${fourchette(t.mois, "h par mois")}`}</p>
    </div>`;
  const poles = [...parPole.entries()]
    .map(([pole, taches]) => `<p style="margin:22px 0 8px;font-size:13px;font-weight:600;color:#6B7280;text-transform:uppercase;letter-spacing:.06em">${e(pole)}</p>${taches.map(carte).join("")}`)
    .join("");
  const depart = a.parOuCommencer
    ? `<div style="background:#1A1A1A;color:#FAF7F2;border-radius:12px;padding:18px 20px;margin:24px 0">
        <p style="margin:0 0 4px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#D4A04A">Par où commencer</p>
        <p style="margin:0 0 6px;font-size:17px;font-weight:600">${e(a.parOuCommencer.tache.tache)}</p>
        <p style="margin:0;font-size:14px;color:#E5E0D8">${e(a.parOuCommencer.texte)}</p>
      </div>`
    : "";
  const outil = a.outilIdeal
    ? `<div style="background:#FEF3E2;border:1px solid #EBD3A8;border-radius:12px;padding:18px 20px;margin:24px 0">
        <p style="margin:0 0 4px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#9A6A1F">Votre outil idéal</p>
        <p style="margin:0 0 6px;font-size:17px;font-weight:600">${e(a.outilIdeal.nom.charAt(0).toUpperCase() + a.outilIdeal.nom.slice(1))}</p>
        <p style="margin:0 0 8px;font-size:14px;color:#3F3F46;font-style:italic">« ${e(a.outilIdeal.description)} »</p>
        ${a.outilIdeal.fonctions.map((f) => `<p style="margin:0 0 4px;font-size:14px">✓ ${e(f)}</p>`).join("")}
        <p style="margin:10px 0 0;font-size:13px;color:#6B7280">Sans abonnement. Le code source vous appartient.</p>
      </div>`
    : "";
  return `
  <div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#1A1A1A;line-height:1.55;max-width:600px;background:#FAF7F2;padding:24px">
    <p>Bonjour${prenom ? ` ${e(prenom)}` : ""},</p>
    <p>Voici l'audit IA${entreprise ? ` de <strong>${e(entreprise)}</strong>` : ""}, tâche par tâche. Les durées sont des hypothèses, à affiner ensemble.</p>
    <p style="font-size:16px">${e(a.synthese)}</p>
    <div style="background:#fff;border:1px solid #E5E0D8;border-radius:12px;padding:16px 20px;margin:20px 0">
      <p style="margin:0;font-size:13px;color:#6B7280">Temps récupérable estimé</p>
      <p style="margin:4px 0 0;font-size:22px;font-weight:700">≈ ${fourchette(a.total.heures, "h par mois")}</p>
      <p style="margin:2px 0 0;font-size:14px;color:#3F3F46">soit ≈ ${fourchette(a.total.euros, "€")} de temps salarié par mois</p>
    </div>
    ${depart}
    ${poles}
    ${outil}
    <p style="margin-top:24px">On en parle 30 minutes, gratuitement ? On reprend ces tâches avec vous et on ajuste les hypothèses à votre réalité.</p>
    <p><a href="${lienRdv}" style="display:inline-block;background:#C4872C;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600">Je réserve mon échange gratuit</a></p>
    <p style="color:#6B7280;font-size:12px;margin-top:24px">${e(HYPOTHESES_AUDIT)}</p>
    <p style="color:#6B7280;font-size:13px">L'équipe Botami Software</p>
  </div>`;
}
