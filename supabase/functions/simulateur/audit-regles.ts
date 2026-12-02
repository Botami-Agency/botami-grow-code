/**
 * Règles de l'audit IA du simulateur, partagées par la fonction serveur et la page.
 *
 * Le serveur demande l'audit à l'IA puis le nettoie ici ; la page affiche le même objet
 * et refait le calcul des fourchettes ; l'e-mail repasse par ces règles avant l'envoi.
 * Aucun import : ce fichier doit tourner tel quel sous Deno et dans Vite.
 */

export type Verdict = "automatiser" | "assister" | "humain";
export type Solution = "assistant_ia" | "sur_mesure" | "aucune";
export type TailleAudit = "seul" | "micro" | "petite" | "moyenne" | "grande";
/** execution : tâche d'exécution du barème ; decision : arbitrage ; libre : ajoutée par le visiteur. */
export type NatureTache = "execution" | "decision" | "libre";

export const VERSION_AUDIT = 1;
export const MAX_TACHES = 20;

/**
 * Part d'une tâche qu'un outil reprend, selon le verdict (hypothèse affichée au visiteur).
 * Une seule valeur : la fourchette vient du temps passé aujourd'hui, pas de la reprise.
 */
export const REPRISE: Record<Verdict, number> = { automatiser: 0.7, assister: 0.4, humain: 0 };
/** Le haut de la fourchette d'heures ne dépasse pas deux fois le bas. */
const ECART_MAX = 2;
export const SEMAINES_PAR_MOIS = 4.33;
/** Coût employeur d'une heure : 3 500 € par mois pour 151,67 h, arrondi. */
export const COUT_HORAIRE = 23;
export const COUT_EMPLOYEUR_MENSUEL = 3500;

const EFFECTIF_TYPE: Record<TailleAudit, number> = { seul: 1, micro: 5, petite: 20, moyenne: 100, grande: 300 };
/** Plafond d'heures par semaine pour une seule tâche, toute l'équipe confondue. */
const PLAFOND_TACHE: Record<TailleAudit, number> = { seul: 8, micro: 15, petite: 30, moyenne: 60, grande: 120 };
/** Temps par semaine retenu quand l'IA ne répond pas. */
const HEURES_REPLI: Record<TailleAudit, [number, number]> = {
  seul: [1, 2],
  micro: [2, 4],
  petite: [3, 6],
  moyenne: [6, 12],
  grande: [12, 24],
};
/** Les tâches auditées ne prennent jamais plus de la moitié du temps de l'équipe. */
const PART_MAX_EQUIPE = 0.5;
const HEURES_SEMAINE = 35;

export const LIBELLE_VERDICT: Record<Verdict, string> = {
  automatiser: "À automatiser",
  assister: "À automatiser avec votre validation",
  humain: "À garder humain",
};
export const LIBELLE_SOLUTION: Record<Solution, string> = {
  assistant_ia: "Un assistant IA suffit",
  sur_mesure: "Outil sur mesure",
  aucune: "",
};
export const LIBELLE_CONTROLE: Record<Verdict, string> = {
  automatiser: "Votre contrôle",
  assister: "Votre validation",
  humain: "Ce qu'un outil peut préparer",
};

export interface TacheEntree {
  n: number;
  tache: string;
  pole: string;
  nature: NatureTache;
  /** Part automatisable du pôle (barème), sert au verdict de repli. */
  part: number;
}

export interface EntreeAudit {
  taches: TacheEntree[];
  taille: TailleAudit | null;
  effectif: number | null;
  /** Description de l'outil idéal, dans les mots du visiteur. */
  outilIdeal: string;
  /** Nom court déjà donné par l'IA (« générateur de devis »), s'il est arrivé. */
  projetNom: string | null;
}

/** Audit au format de la réponse de l'IA, une fois nettoyé. C'est cet objet qui est gardé et renvoyé. */
export interface AuditBrut {
  version: number;
  source: "ia" | "repli";
  modele: string | null;
  synthese: string;
  taches: {
    n: number;
    verdict: Verdict;
    pourquoi: string;
    controle: string;
    solution: Solution;
    heures_semaine_min: number;
    heures_semaine_max: number;
  }[];
  par_ou_commencer: { n: number; texte: string } | null;
  outil_ideal: { nom: string; fonctions: string[] } | null;
}

export interface TacheAuditee {
  n: number;
  tache: string;
  pole: string;
  verdict: Verdict;
  pourquoi: string;
  controle: string;
  solution: Solution;
  /** Temps passé aujourd'hui, en heures par semaine (hypothèse). */
  semaine: [number, number];
  /** Temps récupérable, en heures par mois. */
  mois: [number, number];
}

export interface Audit {
  source: "ia" | "repli";
  synthese: string;
  taches: TacheAuditee[];
  compte: Record<Verdict, number>;
  parOuCommencer: { tache: TacheAuditee; texte: string } | null;
  outilIdeal: { nom: string; description: string; fonctions: string[] } | null;
  total: { heures: [number, number]; euros: [number, number] };
}

/* ---------- Nettoyage des textes ---------- */
const URL_OU_DOMAINE = /(https?:\/\/|www\.)\S*|\b[\w-]+\.(com|fr|net|org|io|ai|co|eu|be|biz|info|app|dev|xyz|ly)\b\S*/gi;

/** Texte affichable : sans lien, sans retour à la ligne, coupé proprement. */
export function texteSur(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  let t = v.replace(URL_OU_DOMAINE, "").replace(/[<>{}\p{Cc}]/gu, " ").replace(/\s+/g, " ").trim();
  if (t.length > max) {
    const coupe = t.slice(0, max);
    const espace = coupe.lastIndexOf(" ");
    t = `${(espace > max * 0.6 ? coupe.slice(0, espace) : coupe).replace(/[\s,;:–-]+$/, "")}…`;
  }
  return t;
}

/** Texte rédigé par l'IA : aucun chiffre (les durées vont dans les champs dédiés), sinon rejeté. */
function texteRedige(v: unknown, max: number): string {
  const t = texteSur(v, max);
  if (!t || /\d/.test(t) || /[!?]{2,}/.test(t)) return "";
  return /[.…!?]$/.test(t) ? t : `${t}.`;
}

function nomOutil(v: unknown): string {
  let nom = texteSur(v, 60).replace(/^["'«“\s]+|["'»”.\s]+$/g, "");
  if (nom.length < 3 || nom.split(/\s+/).length > 7 || /\d/.test(nom)) return "";
  if (!/^\p{Lu}{2}/u.test(nom)) nom = nom.charAt(0).toLowerCase() + nom.slice(1);
  return nom;
}

const arrondiDemi = (h: number) => Math.round(h * 2) / 2;
const estVerdict = (v: unknown): v is Verdict => v === "automatiser" || v === "assister" || v === "humain";
const estSolution = (v: unknown): v is Solution => v === "assistant_ia" || v === "sur_mesure" || v === "aucune";

export function effectifAudit(e: Pick<EntreeAudit, "effectif" | "taille">): number {
  if (e.effectif && e.effectif > 0) return Math.min(Math.round(e.effectif), 2000);
  return e.taille ? EFFECTIF_TYPE[e.taille] : 5;
}

/* ---------- Entrée : contrôlée côté serveur, car elle vient du navigateur ---------- */
const TAILLES_AUDIT: TailleAudit[] = ["seul", "micro", "petite", "moyenne", "grande"];

export function lireEntree(v: unknown): EntreeAudit {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const brutes = Array.isArray(o.taches) ? o.taches : [];
  const vus = new Set<number>();
  const taches: TacheEntree[] = [];
  for (const x of brutes.slice(0, MAX_TACHES)) {
    const t = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const n = Number(t.n);
    const tache = texteSur(t.tache, 120);
    if (!Number.isInteger(n) || n < 1 || n > 99 || vus.has(n) || tache.length < 3) continue;
    vus.add(n);
    const nature: NatureTache = t.nature === "decision" || t.nature === "libre" ? t.nature : "execution";
    const part = typeof t.part === "number" && isFinite(t.part) ? Math.min(1, Math.max(0, t.part)) : 0.25;
    taches.push({ n, tache, pole: texteSur(t.pole, 40) || "Autre", nature, part });
  }
  const taille = TAILLES_AUDIT.includes(o.taille as TailleAudit) ? (o.taille as TailleAudit) : null;
  const effectif = typeof o.effectif === "number" && isFinite(o.effectif) && o.effectif > 0 ? Math.min(Math.round(o.effectif), 100000) : null;
  return {
    taches,
    taille,
    effectif,
    outilIdeal: texteSur(o.outilIdeal, 240),
    projetNom: nomOutil(o.projetNom) || null,
  };
}

/* ---------- Audit de repli : déterministe, quand l'IA ne répond pas ---------- */
const TEXTES_REPLI: Record<Verdict, { pourquoi: string; controle: string }> = {
  automatiser: {
    pourquoi: "Tâche répétitive qui suit toujours les mêmes étapes : un outil peut la prendre en charge.",
    controle: "Vous relisez un échantillon chaque semaine et corrigez les cas particuliers.",
  },
  assister: {
    pourquoi: "Un outil peut préparer le travail, mais la tâche demande votre regard avant de partir.",
    controle: "Vous relisez et validez chaque envoi avant qu'il parte.",
  },
  humain: {
    pourquoi: "Elle repose sur votre jugement et sur la relation : elle reste entre vos mains.",
    controle: "Un outil peut rassembler les informations utiles avant que vous décidiez.",
  },
};

function verdictRepli(t: TacheEntree): Verdict {
  if (t.nature === "libre") return "assister";
  if (t.nature === "decision") return t.part >= 0.4 ? "assister" : "humain";
  return t.part >= 0.3 ? "automatiser" : "assister";
}

function tacheRepli(t: TacheEntree, taille: TailleAudit | null): AuditBrut["taches"][number] {
  const verdict = verdictRepli(t);
  const [min, max] = HEURES_REPLI[taille ?? "micro"];
  const facteur = t.nature === "decision" ? 0.5 : 1;
  return {
    n: t.n,
    verdict,
    ...TEXTES_REPLI[verdict],
    solution: verdict === "humain" ? "aucune" : "sur_mesure",
    heures_semaine_min: arrondiDemi(Math.max(0.5, min * facteur)),
    heures_semaine_max: arrondiDemi(max * facteur),
  };
}

/* ---------- Nettoyage de l'audit (réponse de l'IA, ou audit renvoyé par le navigateur) ---------- */
export function nettoyerAudit(objet: unknown, entree: EntreeAudit, modele: string | null = null): AuditBrut {
  const o = (objet && typeof objet === "object" ? objet : {}) as Record<string, unknown>;
  const recues = new Map<number, Record<string, unknown>>();
  for (const x of Array.isArray(o.taches) ? o.taches : []) {
    if (x && typeof x === "object") {
      const n = Number((x as Record<string, unknown>).n);
      if (Number.isInteger(n) && !recues.has(n)) recues.set(n, x as Record<string, unknown>);
    }
  }
  const plafond = PLAFOND_TACHE[entree.taille ?? "micro"];
  let completees = 0;

  const taches = entree.taches.map((t) => {
    const repli = tacheRepli(t, entree.taille);
    const r = recues.get(t.n);
    if (!r || !estVerdict(r.verdict)) {
      completees += 1;
      return repli;
    }
    const verdict = r.verdict;
    const textes = verdict === repli.verdict ? repli : { ...TEXTES_REPLI[verdict] };
    let min = Number(r.heures_semaine_min);
    let max = Number(r.heures_semaine_max);
    if (!isFinite(min) || !isFinite(max) || max <= 0) {
      min = repli.heures_semaine_min;
      max = repli.heures_semaine_max;
    }
    if (min > max) [min, max] = [max, min];
    max = Math.min(plafond, Math.max(0.5, max));
    min = Math.min(max, Math.max(0.5, min, max / ECART_MAX));
    const solution = verdict === "humain" ? "aucune" : estSolution(r.solution) && r.solution !== "aucune" ? r.solution : "sur_mesure";
    return {
      n: t.n,
      verdict,
      pourquoi: texteRedige(r.pourquoi, 220) || textes.pourquoi,
      controle: texteRedige(r.controle, 180) || textes.controle,
      solution,
      heures_semaine_min: arrondiDemi(min),
      heures_semaine_max: arrondiDemi(max),
    } as AuditBrut["taches"][number];
  });

  // Total plausible : les tâches auditées ne dépassent pas la moitié du temps de l'équipe.
  const plafondEquipe = effectifAudit(entree) * HEURES_SEMAINE * PART_MAX_EQUIPE;
  const somme = taches.reduce((s, t) => s + t.heures_semaine_max, 0);
  if (somme > plafondEquipe) {
    const f = plafondEquipe / somme;
    for (const t of taches) {
      t.heures_semaine_max = arrondiDemi(Math.max(0.5, t.heures_semaine_max * f));
      t.heures_semaine_min = arrondiDemi(Math.max(0.5, Math.min(t.heures_semaine_max, t.heures_semaine_min * f)));
    }
  }

  const iaUtile = taches.length > 0 && completees < taches.length;

  // Par où commencer : une tâche confiable à un outil, sinon celle qui libère le plus de temps.
  const outillables = taches.filter((t) => t.verdict !== "humain");
  const poc = (o.par_ou_commencer && typeof o.par_ou_commencer === "object" ? o.par_ou_commencer : {}) as Record<string, unknown>;
  let depart = outillables.find((t) => t.n === Number(poc.n)) ?? null;
  let texteDepart = depart ? texteRedige(poc.texte, 320) : "";
  if (!depart || !texteDepart) {
    const gain = (t: (typeof taches)[number]) => t.heures_semaine_max * REPRISE[t.verdict];
    depart = depart ?? [...outillables].sort((a, b) => gain(b) - gain(a))[0] ?? null;
    texteDepart = depart
      ? "C'est la tâche qui libère le plus de temps parmi celles qu'un outil peut prendre en charge. Elle se cadre vite, et le gain se voit dès les premières semaines."
      : "";
  }

  let outil: AuditBrut["outil_ideal"] = null;
  if (entree.outilIdeal) {
    const oi = (o.outil_ideal && typeof o.outil_ideal === "object" ? o.outil_ideal : {}) as Record<string, unknown>;
    const fonctions = (Array.isArray(oi.fonctions) ? oi.fonctions : [])
      .map((f) => texteRedige(f, 100).replace(/\.$/, ""))
      .filter((f) => f.length >= 6)
      .slice(0, 4);
    outil = {
      nom: entree.projetNom || nomOutil(oi.nom) || "votre outil sur mesure",
      fonctions: fonctions.length >= 2 ? fonctions : [],
    };
  }

  return {
    version: VERSION_AUDIT,
    source: iaUtile && o.source !== "repli" ? "ia" : "repli",
    modele: iaUtile ? (modele ?? (typeof o.modele === "string" ? o.modele.slice(0, 60) : null)) : null,
    synthese: (iaUtile && texteRedige(o.synthese, 520)) || syntheseRepli(taches),
    taches,
    par_ou_commencer: depart ? { n: depart.n, texte: texteDepart } : null,
    outil_ideal: outil,
  };
}

function syntheseRepli(taches: AuditBrut["taches"]): string {
  const c = compter(taches);
  const parts = [
    c.automatiser ? `${c.automatiser} peuvent être confiées à un outil` : "",
    c.assister ? `${c.assister} gagnent à être préparées par un outil, avec votre validation` : "",
    c.humain ? `${c.humain} restent entre vos mains` : "",
  ].filter(Boolean);
  const liste = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} et ${parts[parts.length - 1]}` : parts[0] ?? "";
  return `Sur les ${taches.length} tâches passées en revue, ${liste}. Le détail ci-dessous dit, pour chacune, quel contrôle garder.`;
}

function compter(taches: { verdict: Verdict }[]): Record<Verdict, number> {
  const c: Record<Verdict, number> = { automatiser: 0, assister: 0, humain: 0 };
  for (const t of taches) c[t.verdict] += 1;
  return c;
}

export function auditDeRepli(entree: EntreeAudit): AuditBrut {
  return nettoyerAudit(null, entree);
}

/* ---------- Calcul des fourchettes affichées ---------- */
const arrondiHeures = (h: number) => (h >= 20 ? Math.round(h / 5) * 5 : Math.round(h));
const arrondiEuros = (e: number) => (e >= 1000 ? Math.round(e / 100) * 100 : Math.round(e / 10) * 10);

export function calculerAudit(brut: AuditBrut, entree: EntreeAudit): Audit {
  const parN = new Map(entree.taches.map((t) => [t.n, t]));
  const taches: TacheAuditee[] = brut.taches
    .filter((t) => parN.has(t.n))
    .map((t) => {
      const e = parN.get(t.n)!;
      const r = REPRISE[t.verdict];
      const mois: [number, number] =
        t.verdict === "humain"
          ? [0, 0]
          : [
              Math.max(1, Math.round(t.heures_semaine_min * SEMAINES_PAR_MOIS * r)),
              Math.max(1, Math.round(t.heures_semaine_max * SEMAINES_PAR_MOIS * r)),
            ];
      return {
        n: t.n,
        tache: e.tache,
        pole: e.pole,
        verdict: t.verdict,
        pourquoi: t.pourquoi,
        controle: t.controle,
        solution: t.solution,
        semaine: [t.heures_semaine_min, t.heures_semaine_max],
        mois,
      };
    });
  // Par pôle (dans l'ordre choisi par le visiteur), puis les tâches confiables à un outil d'abord.
  const rangPole = new Map<string, number>();
  for (const t of taches) if (!rangPole.has(t.pole)) rangPole.set(t.pole, rangPole.size);
  const rangVerdict: Record<Verdict, number> = { automatiser: 0, assister: 1, humain: 2 };
  taches.sort((a, b) => rangPole.get(a.pole)! - rangPole.get(b.pole)! || rangVerdict[a.verdict] - rangVerdict[b.verdict] || a.n - b.n);
  const hMin = taches.reduce((s, t) => s + t.mois[0], 0);
  const hMax = taches.reduce((s, t) => s + t.mois[1], 0);
  const depart = brut.par_ou_commencer ? taches.find((t) => t.n === brut.par_ou_commencer!.n) : undefined;
  return {
    source: brut.source,
    synthese: brut.synthese,
    taches,
    compte: compter(taches),
    parOuCommencer: depart ? { tache: depart, texte: brut.par_ou_commencer!.texte } : null,
    outilIdeal: brut.outil_ideal ? { ...brut.outil_ideal, description: entree.outilIdeal } : null,
    total: {
      heures: [arrondiHeures(hMin), arrondiHeures(hMax)],
      euros: [arrondiEuros(hMin * COUT_HORAIRE), arrondiEuros(hMax * COUT_HORAIRE)],
    },
  };
}

/* ---------- Formulations communes à la page, à l'e-mail et au CRM ---------- */
const nb = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 1 });

export function fourchette([a, b]: [number, number], unite: string): string {
  return a === b ? `${nb(a)}\u00a0${unite}` : `${nb(a)} à ${nb(b)}\u00a0${unite}`;
}

export function hypotheseReprise(v: Verdict): string {
  return `${Math.round(REPRISE[v] * 100)}\u00a0%`;
}

export const HYPOTHESES_AUDIT =
  "Hypothèses : le temps actuel de chaque tâche est estimé d'après votre secteur et la taille de l'équipe. " +
  `Un outil reprend environ ${hypotheseReprise("automatiser")} d'une tâche à automatiser, ${hypotheseReprise("assister")} d'une tâche que vous validez. ` +
  `L'heure est comptée ${COUT_HORAIRE}\u00a0€ (coût employeur d'un temps plein à ${COUT_EMPLOYEUR_MENSUEL.toLocaleString("fr-FR")}\u00a0€ par mois).`;
