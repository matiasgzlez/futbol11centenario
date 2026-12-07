// Después del partido: resultados, Centenario Awards (votación) y fotos de Sando.
import type { Bet, ListedPlayer } from "./game";

/** Nombre de la votación, con su edición. */
export const AWARDS_NAME = "Centenario Awards";
export const AWARDS_EDITION = "Edición 2026";

/** Goles de cada partido: `s[0]` es el Equipo 1 y `s[1]` el Equipo 2. */
export interface Match { n: number; s: readonly [number, number]; note?: string }
export const MATCHES: readonly Match[] = [
  { n: 1, s: [2, 3] },
  { n: 2, s: [7, 3], note: "Suspendido por inclemencias climáticas" },
];
export const winnerOf = (m: Match) => (m.s[0] > m.s[1] ? 0 : m.s[0] < m.s[1] ? 1 : null);

/** Camisetas con las que se jugó: el Equipo 1 de amarillo y negro, el Equipo 2 con la de Argentina. */
export const KITS = [
  { name: "Amarilla y negra", short: "Amarilla" },
  { name: "Argentina", short: "Argentina" },
] as const;
/** Cómo se llama a cada equipo en el marcador (debajo va la camiseta: el 2 jugó con la de Argentina). */
export const TEAM_NAMES = ["Equipo 1", "Equipo 2"] as const;
/** "el Equipo 1" / "el Equipo 2 (Argentina)": cómo se nombra al ganador de un partido. */
export const winnerName = (t: number) => (t === 1 ? "el Equipo 2 (Argentina)" : "el Equipo 1");

/** El Prode se cierra cuando arranca el partido (sábado 5/12, 17 hs de Argentina). */
export const PRODE_CLOSES = Date.parse("2026-12-05T20:00:00Z");
export const prodeClosed = () => Date.now() >= PRODE_CLOSES;

/** Boletas que acertaron el ganador y el resultado exacto de un partido. */
export function prodeHits(bets: Bet[], m: Match) {
  const w = winnerOf(m);
  return {
    winner: bets.filter(b => (b.s0 > b.s1 ? 0 : b.s0 < b.s1 ? 1 : null) === w),
    exact: bets.filter(b => b.s0 === m.s[0] && b.s1 === m.s[1]),
  };
}

/** Categorías, con guiños a partidos que todo argentino tiene grabados.
 *  `pool`: "coaches" se vota entre los DT y "referee" solo al árbitro; el resto, entre titulares y suplentes. */
export const AWARDS = [
  { id: "mvp", icon: "👑", title: "Figura del partido", ref: "El crack de la tarde. Messi en Lusail, versión Centenario." },
  { id: "goleador", icon: "⚽", title: "Goleador", ref: "El que más la metió. Hambre de gol como Batigol." },
  { id: "puskas", icon: "🚀", title: "Premio Puskás", ref: "El golazo del partido. Barrilete cósmico, ¿de qué planeta viniste?" },
  { id: "asist", icon: "🎯", title: "Mejor asistencia", ref: "El pase sin mirar de Messi a Molina contra Países Bajos." },
  { id: "lujo", icon: "🪄", title: "Mejor lujo", ref: "Caño, rabona o taco. El caño de Riquelme a Yepes." },
  { id: "manoamano", icon: "🥅", title: "Mejor mano a mano", ref: "Solo contra el arquero, como la vaselina de Di María en el Maracaná." },
  { id: "cerebro", icon: "🧠", title: "Cerebro del equipo", ref: "Pensaba antes que todos. Aimar, el ídolo de Messi." },
  { id: "motor", icon: "⚙️", title: "Motor del equipo", ref: "Empujó de punta a punta, como Mac Allister en Qatar." },
  { id: "pulmones", icon: "🫁", title: "3 pulmones", ref: "Corrió por tres, como De Paul cuidándole la espalda a Messi." },
  { id: "comodin", icon: "🃏", title: "Comodín", ref: "Lo pusieron de todo y cumplió en todas. Un Zanetti." },
  { id: "muralla", icon: "🧱", title: "Muralla", ref: "No pasaba ni el aire. El Cuti Romero del Centenario." },
  { id: "barrida", icon: "🧹", title: "Mejor barrida", ref: "La de Mascherano a Robben en la semi del 2014." },
  { id: "arquero", icon: "🧤", title: "Mejor arquero", ref: "Seguro abajo de los tres palos, como Goycochea en Italia '90." },
  { id: "atajada", icon: "🖐️", title: "Mejor atajada", ref: "La del Dibu a Kolo Muani en el último minuto de la final." },
  { id: "revelacion", icon: "🌟", title: "Revelación", ref: "Nadie daba un peso y la rompió, como Enzo en Qatar." },
  { id: "tecnico", icon: "📋", title: "Mejor técnico", ref: "El que la vio desde el banco. Menotti, Bilardo o Scaloni.", pool: "coaches" },
  { id: "arbitro", icon: "🏁", title: "Mejor árbitro", ref: "Como Pitana en la final de Rusia 2018: ¿la vio todas?", pool: "referee" },
  { id: "rustico", icon: "🟨", title: "Rústico", ref: "Amarilla asegurada: entró fuerte a todas." },
  { id: "falta", icon: "🦶", title: "Mejor falta", ref: "La patada del día. Para irse como Rattín en el '66." },
  { id: "roja", icon: "🟥", title: "Mejor roja", ref: "A las duchas antes de tiempo. Como Beckham después de la picardía del Cholo en el '98." },
  { id: "errado", icon: "🙈", title: "Mejor errado", ref: "Más increíble que el de Higuaín en la final del 2014." },
  { id: "blooper", icon: "🤡", title: "Blooper del partido", ref: "El que va a circular en el grupo toda la semana. Y paga el asado." },
  { id: "alcoholico", icon: "🍺", title: "Jugador alcohólico", ref: "Vino derecho del tercer tiempo. Corría con el fernet todavía en la sangre." },
  { id: "decepcion", icon: "📉", title: "Decepción", ref: "Llegó con cartel y no apareció. Le pesó la camiseta." },
  { id: "pechofrio", icon: "🥶", title: "Pecho frío", ref: "Se escondió cuando quemaba. Ni el VAR lo encontró." },
] as { id: string; icon: string; title: string; ref: string; pool?: "coaches" | "referee" }[];
export type Award = typeof AWARDS[number];
/** A quién se puede votar: jugadores (titulares y suplentes), DT y árbitro. */
export interface Pools { players: ListedPlayer[]; coaches: ListedPlayer[]; referees: ListedPlayer[] }
/** Candidatos de una categoría: los DT para "Mejor técnico", el árbitro para "Mejor árbitro", los jugadores para el resto. */
export const candidatesFor = (a: Award, pools: Pools) => (a.pool === "coaches" ? pools.coaches : a.pool === "referee" ? pools.referees : pools.players);

/** Cierre de la votación: domingo 6/12 a las 23 hs de Argentina. Manda el que informa la base
 *  (centenario_awards_cierre); este valor solo se usa hasta la primera respuesta. */
export const AWARDS_CLOSES = Date.parse("2026-12-07T02:00:00Z");

/** Votos confirmados por la base: totales por categoría y jugador, cuántos votaron, los votos propios y el cierre. */
export interface Awards { voters: number; tally: Record<string, Record<string, number>>; mine: Record<string, string>; closesAt: number }
export const NO_AWARDS: Awards = { voters: 0, tally: {}, mine: {}, closesAt: AWARDS_CLOSES };
export const awardsClosed = (a: Awards, now = Date.now()) => now >= a.closesAt;
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
export function mapAwards(v: unknown): Awards | null {
  if (!isRecord(v)) return null;
  const tally: Awards["tally"] = {}, mine: Awards["mine"] = {};
  if (isRecord(v.tally)) for (const [cat, row] of Object.entries(v.tally)) {
    if (!isRecord(row)) continue;
    tally[cat] = {};
    for (const [id, n] of Object.entries(row)) if (Number(n) > 0) tally[cat][id] = Math.floor(Number(n));
  }
  if (isRecord(v.mine)) for (const [cat, id] of Object.entries(v.mine)) if (typeof id === "string" && id) mine[cat] = id;
  const closesAt = typeof v.closes_at === "string" ? Date.parse(v.closes_at) : typeof v.closesAt === "number" ? v.closesAt : NaN;
  return { voters: Math.max(0, Math.floor(Number(v.voters) || 0)), tally, mine, closesAt: Number.isFinite(closesAt) ? closesAt : AWARDS_CLOSES };
}

/** Ranking de una categoría con los jugadores que siguen anotados (los votos van por ID estable). */
export function awardRanking(awards: Awards, cat: string, players: ListedPlayer[]) {
  return Object.entries(awards.tally[cat] || {})
    .map(([id, votes]) => ({ p: players.find(x => x.id === id), votes }))
    .filter((x): x is { p: ListedPlayer; votes: number } => !!x.p)
    .sort((a, b) => b.votes - a.votes || a.p.n.localeCompare(b.p.n));
}

/** Ganadores de cada categoría (con empates), en el orden de AWARDS. */
export function awardWinners(awards: Awards, pools: Pools) {
  return AWARDS.map(a => {
    const rank = awardRanking(awards, a.id, candidatesFor(a, pools));
    const top = rank[0]?.votes ?? 0;
    const total = rank.reduce((s, r) => s + r.votes, 0);
    return { award: a, winners: rank.filter(r => r.votes === top && top > 0).map(r => r.p), votes: top, total };
  });
}

/** Jugador más condecorado: el que gana (o va ganando) más categorías. Cuentan solo las de jugadores
 *  (no "Mejor técnico" ni "Mejor árbitro"); un empate en una categoría cuenta para cada uno. */
export function mostDecorated(winners: { award: Award; winners: ListedPlayer[] }[]) {
  const byKey = new Map<string, { p: ListedPlayer; awards: Award[] }>();
  for (const w of winners) {
    if (w.award.pool) continue;
    for (const p of w.winners) {
      const e = byKey.get(p.key) ?? { p, awards: [] };
      e.awards.push(w.award); byKey.set(p.key, e);
    }
  }
  const all = [...byKey.values()].sort((a, b) => b.awards.length - a.awards.length || a.p.n.localeCompare(b.p.n));
  const count = all[0]?.awards.length ?? 0;
  return { count, leaders: all.filter(e => e.awards.length === count) };
}

/** "domingo 6/12 a las 23 hs": la hora de cierre, en hora de Argentina. */
export function closeLabel(ms: number) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Argentina/Buenos_Aires" })
    .formatToParts(ms).map(p => [p.type, p.value]));
  return `${parts.weekday} ${parts.day}/${parts.month} a las ${Number(parts.hour)}${parts.minute !== "00" ? `:${parts.minute}` : ""} hs`;
}

/** Horas, minutos y segundos que faltan. */
export function countdownParts(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return { h: Math.floor(s / 3600), m: Math.floor(s / 60) % 60, s: s % 60 };
}

/** Álbum completo del fotógrafo. */
export const ALBUM_URL = "https://drive.google.com/drive/folders/18bhOy8RyNDc4KeojMaWM0VEwlro3Z7Sb?usp=sharing";
export const photoUrl = (id: string, small = false) => `/assets/fotos/${id}${small ? "-sm" : ""}.jpg`;
/** Foto grupal de cada plantel (índice = equipo). */
export const TEAM_PHOTOS = ["7203", "7200"] as const;
export interface MatchPhoto { id: string; caption: string; wide?: boolean }
/** Las elegidas del álbum de Sando, en el orden en que se muestran. */
export const PHOTOS: MatchPhoto[] = [
  { id: "edicion", caption: "Todos en el Centenario · Edición 2026", wide: true },
  { id: "7220", caption: "El 11 contra el 10", wide: true },
  { id: "7206", caption: "Achicó y la abrazó" },
  { id: "7207", caption: "Por arriba del arquero" },
  { id: "7241", caption: "Pierna fuerte en la mitad" },
  { id: "7209", caption: "Le pegó con el alma", wide: true },
  { id: "7244", caption: "Encarar siempre" },
  { id: "7270", caption: "Abrazados hasta el final" },
  { id: "7237", caption: "El capitán" },
  { id: "7213", caption: "Pelota dividida", wide: true },
  { id: "7287", caption: "Todo bajo control" },
  { id: "7294", caption: "El 1" },
  { id: "7275", caption: "El banco", wide: true },
  { id: "7280", caption: "Con la sonrisa puesta" },
  { id: "7203", caption: "Equipo 1 · camiseta amarilla", wide: true },
  { id: "7200", caption: "Equipo 2 · camiseta de Argentina", wide: true },
];
