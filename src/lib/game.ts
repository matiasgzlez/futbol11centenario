// Reglas del partido: posiciones, cartas, pálpitos y boletas.
// Portado de la versión anterior (app.js) sin cambiar el comportamiento.

export const PN = ["Arquero", "Lateral izq", "Central izq", "Central der", "Lateral der", "Medio izq", "Medio centro", "Medio der", "Extremo izq", "Delantero", "Extremo der"];
export const POS = ["ARQ", "LI", "DFC", "DFC", "LD", "MC", "MC", "MC", "EI", "DC", "ED"];
/** Coordenadas 4-3-3 en vertical: x de izquierda a derecha, y desde el arco rival (0) al propio (100). */
// Escalonada para que ninguna carta quede justo detrás de otra en la cancha.
export const V: [number, number][] = [[50, 90], [10, 68], [35, 72], [65, 72], [90, 68], [28, 41], [50, 43], [72, 41], [11, 16], [50, 11], [89, 16]];
export const COACH = 16;
/** Triangular: tres equipos de 11 con suplentes. En la base son team 0, 1 y 3 (el 2 es el árbitro). */
export const TEAMS = [0, 1, 3] as const;
export type TeamId = typeof TEAMS[number];
export const REF = 2;
/** Número que ve la gente: Equipo 1, 2 o 3. */
export const teamNo = (t: number) => (t === 3 ? 3 : t + 1);
export const teamName = (t: number) => `Equipo ${teamNo(t)}`;
export const TEAM_COLOR: Record<TeamId, string> = { 0: "Azul", 1: "Rojo", 3: "Violeta" };
/** Clase del puntito de color de cada equipo. */
export const teamDot = (t: number) => (t === 0 ? "blue" : t === 1 ? "red" : "violet");
/** Suplentes por equipo. En la base ocupan las posiciones 11 a 15 y 17 a 18 (la 16 es del DT). */
export const SUBS = 7;
export const subPos = (k: number) => (k < 5 ? 11 + k : 12 + k);
export const subIndex = (pos: number) => (pos >= 11 && pos <= 15 ? pos - 11 : pos === 17 || pos === 18 ? pos - 12 : -1);
/** Duración de cada partido, en minutos. */
export const MATCH_MIN = 20;

export interface Player { n?: string; f?: string; o?: string; id?: string; c?: boolean }
export type Team = 0 | 1;
export interface ChatMsg { id: string; author: string; team: number | null; photo: string | null; text: string; time: string; owner?: string; image?: string | null }
export interface Bet {
  /** s0-s1: partido 1 (Equipo 1 vs 2). m2: ganador del 1° vs Equipo 3. m3: perdedor del 1° vs Equipo 3. */
  id: string; user: string; s0: number; s1: number; m2: Score; m3: Score; team_pick: string; total_goals: string;
  scorer: string; mvp: string; defender: string; keeper: string; assist: string; yellow_card: string; blooper: string;
  refs: Record<string, string>; amount: number; time: string; owner: string;
  /** Hasta 3 jugadores por premio (IDs estables y nombres para mostrar). */
  sel: Record<StatId, { ids: string[]; names: string[] }>;
}
export type Score = [number, number];
/** `S`, `subs` y `coach` se indexan por id de equipo (0, 1 y 3); el lugar 2 queda vacío. */
export interface Squads { S: Player[][]; subs: Player[][]; coach: Player[]; referee: Player }

export const STAT_CATEGORIES = [
  { id: "scorer", icon: "⚽", title: "Goleador", sub: "Quién mete los goles o abre el marcador", defaultVal: "Cualquiera" },
  { id: "mvp", icon: "👑", title: "Figura (MVP)", sub: "El crack y mejor jugador del partido", defaultVal: "Cualquiera" },
  { id: "defender", icon: "🛡️", title: "Muralla", sub: "El candado que corta todo y no pasa nadie", defaultVal: "Cualquiera" },
  { id: "keeper", icon: "🧤", title: "Arquero", sub: "La salvada heroica bajo los tres palos", defaultVal: "Cualquiera" },
  { id: "assist", icon: "🪄", title: "Asistencia / Caño", sub: "El pase gol milimétrico o la jugada de lujo", defaultVal: "Cualquiera" },
  { id: "yellow", icon: "🟨", title: "Amarilla", sub: "El más rústico: patada criminal o foul táctico", defaultVal: "Nadie" },
  { id: "blooper", icon: "🥩", title: "Paga el asado", sub: "El blooper o el gol errado insólito", defaultVal: "Nadie" },
] as const;
export type StatId = typeof STAT_CATEGORIES[number]["id"];
export const MAX_PICKS = 3;
/** Campo de la boleta donde se guarda cada premio. */
export const betField = (id: StatId) => (id === "yellow" ? "yellow_card" : id) as keyof Bet;

export function safePhoto(photo: unknown): string {
  return typeof photo === "string" && /^(https:\/\/|data:image\/(jpeg|png|webp);base64,|\/assets\/[\w.-]+\.(jpe?g|png|webp)$)/i.test(photo) ? photo : "";
}
export const initials = (name?: string) => String(name || "").trim().slice(0, 2).toUpperCase();

export function getSlot(sq: Squads, t: number, i: number): Player {
  if (t === REF) return sq.referee;
  if (i === COACH) return sq.coach[t] || {};
  if (i >= 11) return sq.subs[t]?.[subIndex(i)] || {};
  return sq.S[t]?.[i] || {};
}
/** Un lugar libre lo puede tomar cualquiera; uno ocupado, solo el acceso que lo cargó. */
export function isMine(sq: Squads, me: string, t: number, i: number) {
  const p = getSlot(sq, t, i);
  if (!p.n) return true;
  return !!me && (!p.o || p.o === me);
}

export interface Votes { goals: number; mvp: number; defender: number; keeper: number; assist: number; cards: number; bloopers: number; list: { user: string; items: string[]; score: string; chips: number }[] }
export function getPlayerBets(bets: Bet[], name?: string, playerId?: string): Votes {
  const out: Votes = { goals: 0, mvp: 0, defender: 0, keeper: 0, assist: 0, cards: 0, bloopers: 0, list: [] };
  if (!name) return out;
  const target = name.trim().toLowerCase();
  const rows: [keyof Bet, string, keyof Omit<Votes, "list">, string][] = [
    ["scorer", "scorer", "goals", "⚽ Gol"], ["mvp", "mvp", "mvp", "👑 MVP"], ["defender", "defender", "defender", "🛡️ Muralla"],
    ["keeper", "keeper", "keeper", "🧤 Atajadón"], ["assist", "assist", "assist", "🪄 Asistencia"], ["yellow_card", "yellow", "cards", "🟨 Amarilla"], ["blooper", "blooper", "bloopers", "🥩 Paga asado"],
  ];
  for (const b of bets) {
    const items: string[] = [];
    for (const [, cat, key, label] of rows) {
      const pick = b.sel?.[cat as StatId];
      if (!pick) continue;
      const hit = playerId && pick.ids.length ? pick.ids.includes(playerId) : pick.names.some(n => n.trim().toLowerCase() === target);
      if (hit) { out[key]++; items.push(label); }
    }
    if (items.length) out.list.push({ user: b.user, items, score: `${b.s0} - ${b.s1}`, chips: b.amount || 500 });
  }
  return out;
}

/** La media arranca en 75 y suma 2 por cada pálpito positivo del Prode. */
export function cardInfo(sq: Squads, bets: Bet[], t: number, i: number, overrideName?: string) {
  const p = getSlot(sq, t, i), name = overrideName ?? p.n;
  const b = getPlayerBets(bets, p.n, p.id);
  const votes = b.goals + b.mvp + b.defender + b.keeper + b.assist;
  const ovr = name ? Math.min(99, 75 + votes * 2 + (p.c ? 1 : 0)) : null;
  const tier = t === REF ? "ref" : i === COACH ? "coach" : (ovr ?? 0) >= 85 ? "inform" : "";
  const pos = t === REF ? "ÁRB" : i === COACH ? "DT" : i >= 11 ? "SUP" : POS[i] ?? "";
  return { p, b, ovr, tier, pos, votes };
}

export function teamPlayers(sq: Squads, t: number) {
  return [...(sq.S[t] || []).map((p, pos) => ({ ...p, t, pos })), ...(sq.subs[t] || []).map((p, k) => ({ ...p, t, pos: subPos(k) }))]
    .filter(p => typeof p.n === "string" && p.n.trim())
    .map(p => ({ ...p, n: p.n!.trim(), key: p.id || `${t}_${p.pos}` }));
}
export type ListedPlayer = ReturnType<typeof teamPlayers>[number];
export const allPlayers = (sq: Squads) => TEAMS.flatMap(t => teamPlayers(sq, t));

export function teamAvg(sq: Squads, bets: Bet[], t: number) {
  const r = (sq.S[t] || []).map((p, i) => (p.n ? cardInfo(sq, bets, t, i).ovr! : 0)).filter(Boolean);
  return r.length ? Math.round(r.reduce((a, b) => a + b, 0) / r.length) : 0;
}
export function topPlayers(sq: Squads, bets: Bet[], n = 5) {
  return TEAMS.flatMap(t => [...(sq.S[t] || []).map((p, i) => ({ t: t as number, i, p })), ...(sq.subs[t] || []).map((p, k) => ({ t: t as number, i: subPos(k), p }))])
    .filter(x => x.p.n).map(x => ({ ...x, ovr: cardInfo(sq, bets, x.t, x.i).ovr! }))
    .sort((a, b) => b.ovr - a.ovr || Number(!!b.p.f) - Number(!!a.p.f) || a.p.n!.localeCompare(b.p.n!)).slice(0, n);
}

const goals = (v: unknown) => Math.max(0, Math.min(15, Number(v) || 0));

// ---------- Triangular ----------
export interface Match { n: 1 | 2 | 3; home: number | null; away: number; label: string; homeLabel: string; score: Score }
/** Los tres partidos según el resultado del primero. Si empata, el 2° y el 3° quedan "a sorteo". */
export function fixture(r: { s0: number; s1: number; m2: Score; m3: Score }): Match[] {
  const w = r.s0 > r.s1 ? 0 : r.s0 < r.s1 ? 1 : null, l = w === null ? null : 1 - w;
  return [
    { n: 1, home: 0, away: 1, label: "Equipo 1 vs Equipo 2", homeLabel: "Equipo 1", score: [r.s0, r.s1] },
    { n: 2, home: w, away: 3, label: "Ganador del 1° vs Equipo 3", homeLabel: w === null ? "Ganador del sorteo" : teamName(w), score: r.m2 },
    { n: 3, home: l, away: 3, label: "Perdedor del 1° vs Equipo 3", homeLabel: l === null ? "Perdedor del sorteo" : teamName(l), score: r.m3 },
  ];
}
/** Campeón del triangular: puntos (3/1/0), diferencia de gol y goles a favor. null si no se puede definir. */
export function champion(r: { s0: number; s1: number; m2: Score; m3: Score }): number | null {
  const rank = (w: number) => {
    const l = 1 - w, t: Record<number, { pts: number; gd: number; gf: number }> = { 0: { pts: 0, gd: 0, gf: 0 }, 1: { pts: 0, gd: 0, gf: 0 }, 3: { pts: 0, gd: 0, gf: 0 } };
    for (const [a, b, [x, y]] of [[0, 1, [r.s0, r.s1]], [w, 3, r.m2], [l, 3, r.m3]] as [number, number, Score][]) {
      t[a].gf += x; t[b].gf += y; t[a].gd += x - y; t[b].gd += y - x;
      if (x > y) t[a].pts += 3; else if (x < y) t[b].pts += 3; else { t[a].pts++; t[b].pts++; }
    }
    const order = [0, 1, 3].sort((a, b) => t[b].pts - t[a].pts || t[b].gd - t[a].gd || t[b].gf - t[a].gf);
    const [a, b] = [t[order[0]], t[order[1]]];
    return a.pts === b.pts && a.gd === b.gd && a.gf === b.gf ? null : order[0];
  };
  if (r.s0 !== r.s1) return rank(r.s0 > r.s1 ? 0 : 1);
  const a = rank(0), b = rank(1);
  return a === b ? a : null;
}

/** Boletas nuevas y antiguas comparten un único formato en pantalla. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapBetRow(b: any): Bet | null {
  if (!b) return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let p: any = {};
  if (typeof b.team_pick === "string" && b.team_pick.trim().startsWith("{")) { try { p = JSON.parse(b.team_pick); } catch { /* boleta antigua */ } }
  let s0 = p.s0 ?? b.s0, s1 = p.s1 ?? b.s1;
  if (s0 === undefined || s1 === undefined) {
    const m = String(b.team_pick || "").match(/(\d+)\s*-\s*(\d+)/);
    [s0, s1] = m ? [Number(m[1]), Number(m[2])] : b.team_pick === "1" ? [1, 2] : b.team_pick === "emp" ? [1, 1] : [2, 1];
  }
  s0 = goals(s0); s1 = goals(s1);
  const score = (v: unknown): Score => (Array.isArray(v) ? [goals(v[0]), goals(v[1])] : [0, 0]);
  return {
    id: b.id, user: b.user_name || b.user || "Anónimo", s0, s1, m2: score(p.m2), m3: score(p.m3),
    team_pick: s0 > s1 ? "0" : s0 < s1 ? "1" : "emp", total_goals: s0 + s1 >= 3 ? "mas" : "menos",
    scorer: b.scorer || "", mvp: p.mvp || b.mvp || "", defender: p.defender || b.defender || "",
    keeper: p.keeper || b.keeper || "", assist: p.assist || b.assist || "",
    yellow_card: b.yellow_card || "", blooper: p.blooper || b.blooper || "",
    refs: p.refs || b.refs || {}, amount: Number(b.amount) || 500,
    time: b.created_at || b.time || new Date().toISOString(), owner: b.owner || "",
    sel: Object.fromEntries(STAT_CATEGORIES.map(c => {
      const field = c.id === "yellow" ? "yellow_card" : c.id;
      const legacyName = (c.id === "scorer" ? b.scorer : c.id === "yellow" ? b.yellow_card : p[c.id] || b[field]) || "";
      const ids: string[] = Array.isArray(p.multi?.[c.id]) ? p.multi[c.id] : (p.refs?.[c.id] ? [p.refs[c.id]] : []);
      const names: string[] = Array.isArray(p.names?.[c.id]) ? p.names[c.id] : (legacyName && !/^(Cualquiera|Nadie|Otro)/.test(legacyName) ? [legacyName] : []);
      return [c.id, { ids, names }];
    })) as Bet["sel"],
  };
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function canonicalBets(rows: any[]): Bet[] {
  const seen = new Set<string>();
  return rows.map(mapBetRow).filter((b): b is Bet => !!b).sort((a, b) => +new Date(b.time) - +new Date(a.time)).filter(b => {
    if (!b.owner) return true;
    if (seen.has(b.owner)) return false;
    seen.add(b.owner); return true;
  });
}
/** Los votos guardados por ID muestran el nombre actual del jugador aunque lo hayan cambiado. */
export function refreshBetNames(bets: Bet[], sq: Squads): Bet[] {
  const players = allPlayers(sq);
  return bets.map(b => {
    const next = { ...b };
    for (const [cat, id] of Object.entries(b.refs || {})) {
      const pl = players.find(p => p.id === id);
      if (pl) (next as unknown as Record<string, unknown>)[cat === "yellow" ? "yellow_card" : cat] = pl.n;
    }
    if (b.sel) next.sel = Object.fromEntries(Object.entries(b.sel).map(([cat, v]) => [cat, {
      ids: v.ids, names: v.ids.length ? v.ids.map((id, k) => players.find(p => p.id === id)?.n ?? v.names[k] ?? "") : v.names,
    }])) as Bet["sel"];
    return next;
  });
}

export function formatRelativeTime(ts?: string) {
  if (!ts) return "Ahora";
  const diff = Math.floor((Date.now() - new Date(ts).getTime()) / 1000);
  if (diff < 60) return "Ahora";
  if (diff < 3600) return `hace ${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `hace ${Math.floor(diff / 3600)}h`;
  return "hace días";
}
