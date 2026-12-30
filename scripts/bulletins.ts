// Fabrique bulletins.json, lu par Carte rando et par la carte de Tignes – Val d'Isère : vigilance et risque d'avalanche de Météo-France (Licence Ouverte 2.0).
// Lancé par .github/workflows/bulletins.yml, qui le publie sur la branche « bulletins ». Format : src/lib/bulletins.ts.
//
//   node scripts/bulletins.ts <sortie.json> [<précédent.json>]
//
// Vigilance : fichiers publics de data.gouv.fr, déposés quelques secondes après leur émission.
// Avalanche : le bulletin en direct demande une clé gratuite (portail-api.meteofrance.fr), à mettre dans le secret METEOFRANCE_API_KEY.
// Sans clé, l'archive publique, ouverte avec un jour de retard : son bulletin est périmé, mais il annonçait la tendance pour aujourd'hui.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const VIGILANCE = 'https://files.data.gouv.fr/meteofrance/data/vigilance/metropole/';
const ARCHIVE = 'https://files.data.gouv.fr/meteofrance/data/BULLETIN/BRA/';
const AVALANCHE = 'https://public-api.meteofrance.fr/public/DPBRA/v1/massif/BRA';

interface Domaine { domain_id: string; phenomenon_items: { phenomenon_id: string; phenomenon_max_color_id: number | string; timelaps_items: { begin_time: string; end_time: string; color_id: number | string }[] }[] }
interface Carte { product: { update_time: string; periods: { begin_validity_time: string; end_validity_time: string; timelaps: { domain_ids: Domaine[] } }[] } }

/** Phénomène, couleur la plus forte (2 jaune, 3 orange, 4 rouge), et heures où elle est au moins jaune. */
type Alerte = [phenomene: string, couleur: number, heures: [de: string, a: string, couleur: number][]];
export interface Vigilance { emis: string; periodes: { de: string; a: string; departements: Record<string, Alerte[]> }[] }
export interface Avalanche { nom: string; emis: string; fin: string; risque: number; bas: number; haut?: number; altitude?: number; texte: string; resume: string; suite?: { jour: string; risque: number } }

export function trierVigilance({ product }: Carte): Vigilance {
  if (!(Date.parse(product.update_time) > 0) || !product.periods.length) throw new Error('Vigilance illisible');
  return {
    emis: product.update_time,
    periodes: product.periods.map((p) => {
      const connus = new Set(p.timelaps.domain_ids.map((d) => d.domain_id));
      // Un fichier incomplet ferait passer un département au vert.
      if ([...connus].filter((c) => /^(\d\d|2[AB])$/.test(c)).length < 96) throw new Error('Vigilance incomplète');
      const departements: Record<string, Alerte[]> = {};
      for (const d of p.timelaps.domain_ids) {
        // « 2A10 » : le littoral de la Corse-du-Sud, réuni à son département.
        const code = /^(\d\d|2[AB])(10)?$/.exec(d.domain_id)?.[1];
        if (!code) continue;
        const alertes = d.phenomenon_items.map((x): Alerte => [x.phenomenon_id, Number(x.phenomenon_max_color_id), x.timelaps_items.filter((t) => Number(t.color_id) >= 2).map((t) => [t.begin_time, t.end_time, Number(t.color_id)])]).filter((x) => x[1] >= 2);
        if (alertes.length) departements[code] = [...(departements[code] ?? []), ...alertes].sort((a, b) => b[1] - a[1]);
      }
      return { de: p.begin_validity_time, a: p.end_validity_time, departements };
    }),
  };
}

const texte = (s: string): string => s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, '’').replace(/&amp;/g, '&').trim();
/** Les bulletins donnent l'heure de Paris, sans le dire. */
function heureDeParis(local: string): string {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(local)) throw new Error(`Date illisible : ${local}`);
  const utc = Date.parse(`${local}Z`);
  const decalage = Number(/GMT\+(\d)/.exec(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', timeZoneName: 'shortOffset' }).format(utc))?.[1] ?? 1);
  return new Date(utc - decalage * 3_600_000).toISOString();
}

export function trierAvalanche(xml: string): [id: string, Avalanche] {
  const attributs = (balise: string): Record<string, string> => {
    const corps = new RegExp(`<${balise}\\s([^>]*)>`).exec(xml)?.[1];
    if (corps === undefined) throw new Error(`Bulletin sans ${balise}`);
    return Object.fromEntries([...corps.matchAll(/([\w:]+)="([^"]*)"/g)].map((m) => [m[1]!, texte(m[2]!)]));
  };
  const [tete, r] = [attributs('BULLETINS_NEIGE_AVALANCHE'), attributs('RISQUE')];
  const degre = (v: string | undefined) => (/^[1-5]$/.test(v ?? '') ? Number(v) : undefined);
  const [bas, haut, risque, suite] = [degre(r.RISQUE1), degre(r.RISQUE2), degre(r.RISQUEMAXI), degre(r.RISQUEMAXIJ2)];
  // Sans degré (début ou fin de saison), le bulletin n'est qu'un texte : on renvoie au site.
  if (!tete.ID || bas === undefined || risque === undefined) throw new Error(`Bulletin sans degré de risque : ${tete.MASSIF ?? '?'}`);
  const altitude = Number(r.ALTITUDE);
  return [tete.ID, {
    nom: tete.MASSIF ?? '', emis: heureDeParis(tete.DATEDIFFUSION ?? ''), fin: heureDeParis(tete.DATEVALIDITE ?? ''),
    // Un risque qui change dans la journée : le plus fort compte.
    risque: Math.max(risque, bas, haut ?? 0), bas, ...(haut === undefined ? {} : { haut }), ...(altitude > 0 ? { altitude } : {}),
    texte: (r.COMMENTAIRE ?? '').slice(0, 300), resume: texte(/<RESUME>([\s\S]*?)<\/RESUME>/.exec(xml)?.[1] ?? '').slice(0, 600),
    ...(suite !== undefined && r.DATE_RISQUE_J2 ? { suite: { jour: r.DATE_RISQUE_J2.slice(0, 10), risque: suite } } : {}),
  }];
}

async function lire(url: string, headers: Record<string, string> = {}): Promise<Response> {
  for (let essai = 0; ; essai++) {
    const r = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) });
    if (r.ok) return r;
    if (essai === 2 || (r.status < 500 && r.status !== 429)) throw new Error(`${new URL(url).pathname} : ${r.status}`);
    await new Promise((ok) => setTimeout(ok, 5000 * (essai + 1)));
  }
}

async function lireVigilance(maintenant: Date): Promise<Vigilance> {
  // Juste après minuit, la dernière carte est encore dans le dossier de la veille.
  for (const recul of [0, 1]) {
    const jour = new Date(maintenant.getTime() - recul * 86_400_000).toISOString().slice(0, 10).replaceAll('-', '/');
    const page = await (await lire(`${VIGILANCE}${jour}/`)).text();
    const dernier = [...page.matchAll(new RegExp(`${jour}/(\\d{6})/"`, 'g'))].map((m) => m[1]!).sort().at(-1);
    if (dernier) return trierVigilance((await (await lire(`${VIGILANCE}${jour}/${dernier}/CDP_CARTE_EXTERNE.json`)).json()) as Carte);
  }
  throw new Error('Aucune carte de vigilance depuis deux jours');
}

/** Bulletins de l'archive, dans le dernier dossier ouvert. `connus` évite de les relire toutes les heures. */
async function lireArchive(maintenant: Date, connus: Record<string, Avalanche>): Promise<Record<string, Avalanche>> {
  for (const recul of [1, 2]) {
    const jour = new Date(maintenant.getTime() - recul * 86_400_000).toISOString().slice(0, 10);
    if (Object.values(connus).filter((b) => b.emis.startsWith(jour)).length > 30) return {};
    const dossier = `${ARCHIVE}${jour.replaceAll('-', '/')}/xml/`;
    const page = await (await lire(dossier)).text().catch(() => '');
    const noms = [...page.matchAll(/xml\/([^"/]+\.xml)"/g)].map((m) => m[1]!);
    if (!noms.length) continue;
    const lus: Record<string, Avalanche> = {};
    for (const nom of noms) {
      try {
        const [massif, b] = trierAvalanche(await (await lire(dossier + encodeURI(decodeURI(nom)))).text());
        // Deux bulletins le même jour : le second corrige le premier.
        if (!lus[massif] || lus[massif].emis < b.emis) lus[massif] = b;
      } catch (e) {
        console.warn(`Avalanche, ${nom} :`, String(e));
      }
    }
    return lus;
  }
  return {};
}

async function lireAvalanche(cle: string): Promise<Record<string, Avalanche>> {
  const { avalanche } = JSON.parse(readFileSync(new URL('../src/donnees/contours.json', import.meta.url), 'utf8')) as { avalanche: { id: string }[] };
  const lus: Record<string, Avalanche> = {};
  // L'un après l'autre : le service accepte cinquante demandes par minute.
  for (const { id } of avalanche) {
    try {
      const [massif, bulletin] = trierAvalanche(await (await lire(`${AVALANCHE}?id-massif=${id}&format=xml`, { apikey: cle })).text());
      lus[massif] = bulletin;
    } catch (e) {
      console.warn(`Avalanche, massif ${id} :`, String(e));
    }
    await new Promise((ok) => setTimeout(ok, 1300));
  }
  return lus;
}

async function principal(sortie: string, precedent: string | undefined): Promise<void> {
  const maintenant = new Date();
  const ancien = precedent && existsSync(precedent) ? (JSON.parse(readFileSync(precedent, 'utf8')) as { vigilance?: Vigilance; avalanche?: Record<string, Avalanche> }) : {};
  const jour = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(maintenant);
  const encore = Object.fromEntries(Object.entries(ancien.avalanche ?? {}).filter(([, b]) => Date.parse(b.fin) > maintenant.getTime() || (b.suite?.jour ?? '') >= jour));
  const vigilance = await lireVigilance(maintenant).catch((e) => {
    console.warn(String(e));
    return ancien.vigilance;
  });
  const cle = process.env.METEOFRANCE_API_KEY;
  const mois = maintenant.getUTCMonth() + 1;
  const lus = mois > 6 && mois < 11 ? {} : cle ? await lireAvalanche(cle) : await lireArchive(maintenant, encore).catch((e) => {
    console.warn(String(e));
    return {};
  });
  writeFileSync(sortie, JSON.stringify({ format: 'bulletins', version: 1, ...(vigilance ? { vigilance } : {}), avalanche: { ...encore, ...lus } }));
  console.log(`Vigilance du ${vigilance?.emis ?? '?'}, ${Object.keys(lus).length} bulletins d’avalanche lus ${cle ? 'en direct' : 'dans l’archive (pas de clé)'}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [sortie, precedent] = process.argv.slice(2);
  if (!sortie) throw new Error('Usage : npm run bulletins -- <sortie.json> [<précédent.json>]');
  await principal(sortie, precedent);
}
