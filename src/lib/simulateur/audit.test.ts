import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: vi.fn() }, from: vi.fn() } }));

import { auditDeRepli, calculerAudit, entreeAudit, nettoyerAudit, resumeAudit, texteSur, type EntreeAudit } from "./audit";
import { nouveauParcours } from "./parcours";

const entree = (): EntreeAudit => ({
  taches: [
    { n: 1, tache: "Rédiger les devis", pole: "Commercial", nature: "execution", part: 0.3 },
    { n: 2, tache: "Arbitrer les remises", pole: "Commercial", nature: "decision", part: 0.3 },
    { n: 3, tache: "Relancer les factures", pole: "Finance", nature: "execution", part: 0.3 },
  ],
  taille: "petite",
  effectif: null,
  outilIdeal: "préparer mes devis à partir d'un vocal",
  projetNom: null,
});

describe("tâches envoyées à l'audit", () => {
  it("rattache chaque tâche cochée à son pôle et distingue les décisions", () => {
    const p = {
      ...nouveauParcours(),
      statut: "dirigeant" as const,
      taille: "petite" as const,
      poles: ["commercial" as const],
      taches: ["Rédiger les devis", "Arbitrer les remises"],
      tachesLibre: "classer les mails",
    };
    const e = entreeAudit(p);
    expect(e.taches.map((t) => [t.n, t.tache, t.pole, t.nature])).toEqual([
      [1, "Arbitrer les remises", "Commercial", "decision"],
      [2, "Rédiger les devis", "Commercial", "execution"],
      [3, "classer les mails", "Ajoutée par vous", "libre"],
    ]);
  });
});

describe("nettoyage de la réponse de l'IA", () => {
  it("complète les tâches oubliées et ignore les numéros inconnus", () => {
    const a = nettoyerAudit(
      {
        synthese: "Vos devis prennent du temps à l'équipe commerciale.",
        taches: [
          { n: 1, verdict: "assister", pourquoi: "Les devis suivent un modèle stable.", controle: "Vous relisez les prix.", solution: "sur_mesure", heures_semaine_min: 3, heures_semaine_max: 6 },
          { n: 9, verdict: "automatiser", pourquoi: "Inventée.", controle: "Rien.", solution: "sur_mesure", heures_semaine_min: 1, heures_semaine_max: 2 },
        ],
      },
      entree(),
      "google/gemini-3-flash",
    );
    expect(a.source).toBe("ia");
    expect(a.taches.map((t) => t.n)).toEqual([1, 2, 3]);
    expect(a.taches[0].verdict).toBe("assister");
    expect(a.taches[1].verdict).toBe("humain");
    expect(a.taches[2].verdict).toBe("automatiser");
  });

  it("refuse les textes chiffrés ou avec un lien, et borne les durées", () => {
    const a = nettoyerAudit(
      {
        synthese: "Vous gagnerez 40 % de temps.",
        taches: [
          { n: 1, verdict: "automatiser", pourquoi: "Gain de 10 heures par semaine.", controle: "Voir www.exemple.com pour la suite", solution: "inconnue", heures_semaine_min: 0, heures_semaine_max: 500 },
        ],
      },
      entree(),
    );
    const t = a.taches[0];
    expect(t.pourquoi).not.toMatch(/\d/);
    expect(t.controle).not.toMatch(/exemple\.com|www/);
    expect(t.solution).toBe("sur_mesure");
    expect(t.heures_semaine_max).toBe(30);
    expect(t.heures_semaine_min).toBe(15);
    expect(a.synthese).not.toMatch(/40/);
  });

  it("ne garde « par où commencer » que sur une tâche confiable à un outil", () => {
    const a = nettoyerAudit(
      {
        taches: [
          { n: 1, verdict: "automatiser", pourquoi: "Répétitif.", controle: "Vous relisez.", solution: "sur_mesure", heures_semaine_min: 2, heures_semaine_max: 4 },
          { n: 2, verdict: "humain", pourquoi: "Jugement.", controle: "Un outil prépare l'historique.", solution: "aucune", heures_semaine_min: 1, heures_semaine_max: 2 },
          { n: 3, verdict: "automatiser", pourquoi: "Répétitif.", controle: "Vous relisez.", solution: "sur_mesure", heures_semaine_min: 4, heures_semaine_max: 8 },
        ],
        par_ou_commencer: { n: 2, texte: "Commencez par les remises." },
      },
      entree(),
    );
    expect(a.par_ou_commencer?.n).toBe(3);
  });

  it("donne au moins deux fonctions à l'outil idéal, sinon aucune", () => {
    const une = nettoyerAudit({ outil_ideal: { nom: "Générateur de devis", fonctions: ["Transcrit le vocal en devis"] } }, entree());
    expect(une.outil_ideal).toEqual({ nom: "générateur de devis", fonctions: [] });
    expect(nettoyerAudit(null, entree()).outil_ideal).toEqual({ nom: "votre outil sur mesure", fonctions: [] });
    const deux = nettoyerAudit(
      { taches: [{ n: 1, verdict: "automatiser", pourquoi: "a b c.", controle: "d e f.", heures_semaine_min: 1, heures_semaine_max: 2 }], outil_ideal: { nom: "Générateur de devis", fonctions: ["Transcrit le vocal en devis", "Reprend vos prix habituels"] } },
      entree(),
    );
    expect(deux.outil_ideal?.nom).toBe("générateur de devis");
    expect(deux.outil_ideal?.fonctions).toHaveLength(2);
  });
});

describe("calcul des fourchettes", () => {
  it("applique la reprise par verdict et laisse les tâches humaines à zéro", () => {
    const a = calculerAudit(auditDeRepli(entree()), entree());
    const [devis, remises, relances] = a.taches;
    expect(remises.verdict).toBe("humain");
    expect(remises.mois).toEqual([0, 0]);
    // petite entreprise : 3 à 6 h par semaine ; un outil reprend 70 % d'une tâche à automatiser.
    expect(devis.semaine).toEqual([3, 6]);
    expect(devis.mois).toEqual([Math.round(3 * 4.33 * 0.7), Math.round(6 * 4.33 * 0.7)]);
    expect(a.total.heures[0]).toBeLessThanOrEqual(a.total.heures[1]);
    expect(a.total.euros[1]).toBeGreaterThan(0);
    expect(relances.verdict).toBe("automatiser");
    expect(a.source).toBe("repli");
  });

  it("ne dépasse pas la moitié du temps d'une personne seule", () => {
    const e = { ...entree(), taille: "seul" as const };
    const a = nettoyerAudit(
      { taches: e.taches.map((t) => ({ n: t.n, verdict: "automatiser", pourquoi: "x y z.", controle: "x y z.", heures_semaine_min: 6, heures_semaine_max: 8 })) },
      e,
    );
    const total = a.taches.reduce((s, t) => s + t.heures_semaine_max, 0);
    expect(total).toBeLessThanOrEqual(35 * 0.5 + 1);
  });

  it("résume l'audit pour le CRM, une ligne par tâche", () => {
    const lignes = resumeAudit(calculerAudit(auditDeRepli(entree()), entree()));
    expect(lignes[0]).toMatch(/^Audit IA \(repli sans IA\) : 2 à automatiser, 0 avec validation, 1 à garder humaines$/);
    expect(lignes.filter((l) => l.startsWith("  · ["))).toHaveLength(3);
  });
});

describe("textes affichés", () => {
  it("retire les liens et coupe proprement", () => {
    expect(texteSur("Allez sur https://piege.io maintenant", 100)).toBe("Allez sur maintenant");
    expect(texteSur("un deux trois quatre cinq six", 14)).toBe("un deux trois…");
  });
});
