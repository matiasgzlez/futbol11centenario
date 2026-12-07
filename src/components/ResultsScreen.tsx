import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { allPlayers, teamCoaches, teamReferee, type ListedPlayer } from "../lib/game";
import {
  ALBUM_URL, AWARDS, AWARDS_NAME, KITS, MATCHES, PHOTOS,
  TEAM_NAMES, awardRanking, awardWinners, awardsClosed, candidatesFor, closeLabel, countdownParts, mostDecorated, photoUrl, prodeHits, winnerName, winnerOf, type Award, type Match, type Pools,
} from "../lib/results";
import { go, saveVote, useData, useUi } from "../lib/store";
import { AwardsMark } from "./AwardsMark";
import { FutCard } from "./FutCard";
import { useDialog } from "./PlayerDialog";

export function TrophyIcon({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10v4.5a5 5 0 0 1-10 0V4Z" /><path d="M7 6H4.5v1.2A3.3 3.3 0 0 0 7.6 10.5M17 6h2.5v1.2a3.3 3.3 0 0 1-3.1 3.3M12 13.5V17m-3.5 3h7l-.8-3H9.3l-.8 3Z" /></svg>;
}

/** La hora actual, actualizada cada segundo mientras `active`. */
function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

const votesLabel = (n: number) => `${n} ${n === 1 ? "voto" : "votos"}`;
/** "Facu", "Facu y Gonza", "Facu, Gonza y Nico" o "Facu, Gonza, Nico y 2 más". */
const namesList = (names: string[], max = 3) => {
  const shown = names.slice(0, max), rest = names.length - shown.length;
  if (rest > 0) return `${shown.join(", ")} y ${rest} más`;
  return shown.length > 1 ? `${shown.slice(0, -1).join(", ")} y ${shown[shown.length - 1]}` : shown[0] ?? "";
};

/** Resultados: el marcador final, los Centenario Awards, las fotos de Sando y quién la vio en el Prode. */
export function ResultsScreen() {
  const data = useData(), ui = useUi();
  const active = ui.screen === "results";
  const now = useNow(active);
  const pools: Pools = { players: allPlayers(data), coaches: teamCoaches(data), referees: teamReferee(data) };
  const closed = awardsClosed(data.awards, now);
  // Vota cualquiera, desde cualquier dispositivo y sin decir quién es: una vez por categoría.
  const canVote = !closed;
  const [stage, setStage] = useState<number | null>(null);
  const [viewer, setViewer] = useState<number | null>(null);
  const [onlyMissing, setOnlyMissing] = useState(false);
  const closeViewer = useCallback(() => setViewer(null), []);
  useEffect(() => { if (!active) { setStage(null); setViewer(null); } }, [active]);
  const mine = data.awards.mine;
  const voted = AWARDS.filter(a => mine[a.id]).length, missing = AWARDS.length - voted;
  const firstMissing = AWARDS.findIndex(a => !mine[a.id]);
  const filtering = onlyMissing && canVote && missing > 0;
  const shown = AWARDS.map((a, k) => ({ a, k })).filter(({ a }) => !filtering || !mine[a.id]);
  return <section className={`screen results-screen${active ? " active" : ""}`} id="resultados" aria-labelledby="res-title">
    <div className="res-scroll">
      <header className="res-hero">
        <img className="res-hero-img" src={photoUrl("7220")} alt="" decoding="async" />
        <div className="res-hero-copy">
          <p className="res-kicker"><i className="live-dot" />Final · Sábado 5/12 · Estadio Centenario</p>
          <h2 id="res-title">Resultados</h2>
        </div>
      </header>

      <Scoreboard onPhotos={() => document.getElementById("photos-title")?.scrollIntoView({ behavior: "smooth", block: "start" })} />

      <section className="res-sec awards aw-world" aria-labelledby="awards-title">
        <div className="aw-head">
          <button type="button" className="aw-photo" onClick={() => setViewer(0)} aria-label="Ver la foto de la edición 2026"><img src={photoUrl("edicion")} alt="" decoding="async" /></button>
          <div className="aw-head-copy">
            <AwardsMark className="aw-mark" />
            <p className="aw-kicker">{closed ? "Los ganadores de los" : "Votá en los"}</p>
            <h3 id="awards-title" className="aw-title"><b>{AWARDS_NAME}</b><span>2026</span></h3>
            <p className="aw-lead">Edición 2026 · {AWARDS.length} categorías · votos anónimos</p>
          </div>
        </div>

        <Countdown closesAt={data.awards.closesAt} now={now} voters={data.awards.voters} />

        <div className="aw-cta" id="vote-cta">
          {canVote && <div className="aw-progress" role="img" aria-label={`Votaste ${voted} de ${AWARDS.length} categorías`}>
            <span className="aw-progress-n"><b>{voted}</b> / {AWARDS.length} votadas</span>
            <i style={{ "--p": voted / AWARDS.length } as CSSProperties} />
            <small>{voted === 0 ? "Empezá por la primera o elegí una categoría de abajo." : missing === 0 ? "Votaste todas las categorías." : `Te ${missing === 1 ? "falta 1" : `faltan ${missing}`}. Votalas cuando quieras.`}</small>
          </div>}
          <button type="button" className="aw-btn" id="vote-start" onClick={() => setStage(closed || firstMissing < 0 ? 0 : firstMissing)}>
            {closed ? "Ver los ganadores" : voted === 0 ? "Empezar a votar" : missing === 0 ? "Ver cómo van" : "Seguir votando"}<span aria-hidden="true">›</span></button>
        </div>

        {canVote && voted > 0 && missing > 0 && <div className="at-filter" role="group" aria-label="Qué categorías mostrar">
          <button type="button" aria-pressed={!filtering} onClick={() => setOnlyMissing(false)}>Todas · {AWARDS.length}</button>
          <button type="button" aria-pressed={filtering} id="filter-missing" onClick={() => setOnlyMissing(true)}>Me faltan · {missing}</button>
        </div>}

        <div className="award-tiles">
          {shown.map(({ a, k }) => <AwardTile key={a.id} k={k} cands={candidatesFor(a, pools)} closed={closed} canVote={canVote} onOpen={() => setStage(k)} />)}
          {!filtering && <DecoratedTile pools={pools} closed={closed} />}
        </div>
      </section>

      <section className="res-sec photos" aria-labelledby="photos-title">
        <div className="res-sec-head"><h3 id="photos-title">Las fotos</h3></div>
        <div className="ph-strip">
          {PHOTOS.map((p, k) => <button key={p.id} type="button" className={`ph-card${p.wide ? " wide" : ""}`} onClick={() => setViewer(k)} aria-label={`Ver foto: ${p.caption}`}>
            <img src={photoUrl(p.id, true)} alt="" loading="lazy" decoding="async" /></button>)}
        </div>
        <a className="cta ph-album" href={ALBUM_URL} target="_blank" rel="noopener">Ver el álbum completo<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 5h5v5M19 5l-8 8M10 6H6a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-4" /></svg></a>
      </section>

      <ProdeHits />
    </div>
    <VoteStage index={stage} setIndex={setStage} canVote={canVote} closed={closed} pools={pools} />
    <PhotoViewer index={viewer} setIndex={setViewer} onClose={closeViewer} />
  </section>;
}

/** Cuenta regresiva al cierre de la votación. */
function Countdown({ closesAt, now, voters }: { closesAt: number; now: number; voters: number }) {
  const left = closesAt - now;
  const when = closeLabel(closesAt);
  // Cuántas personas votaron (cada celu cuenta una vez).
  const people = voters === 1 ? "persona" : "personas";
  const turnout = <p className="aw-turnout" id="turnout">
    {!voters ? (left <= 0 ? "No votó nadie" : "Todavía no votó nadie. ¡Sé el primero!")
      : <>{left <= 0 ? (voters === 1 ? "Votó" : "Votaron") : voters === 1 ? "Ya votó" : "Ya votaron"} <b>{voters}</b> {people}</>}
  </p>;
  if (left <= 0) return <div className="aw-clock over" id="countdown" role="status">
    <span className="aw-clock-lbl">Votación cerrada</span>
    <span className="aw-clock-foot">Cerró el {when}</span>
    {turnout}
  </div>;
  const { h, m, s } = countdownParts(left);
  const pad = (n: number) => String(n).padStart(2, "0");
  return <div className={`aw-clock${left < 3600e3 ? " hurry" : ""}`} id="countdown" role="timer" aria-label={`La votación cierra en ${h} horas y ${m} minutos`}>
    <span className="aw-clock-lbl">La votación cierra en</span>
    <span className="aw-digits" aria-hidden="true">
      <span><b>{pad(h)}</b><small>horas</small></span><i>:</i>
      <span><b>{pad(m)}</b><small>min</small></span><i>:</i>
      <span><b>{pad(s)}</b><small>seg</small></span>
    </span>
    <span className="aw-clock-foot">Cierra el {when}</span>
    {turnout}
  </div>;
}

/** Escudito con los colores de cada camiseta. */
function Crest({ t }: { t: number }) {
  const shield = "M10 .8 19 4v8.2c0 5.8-4 9.4-9 11C5 21.6 1 18 1 12.2V4Z", id = `crest-${t}${useId().replace(/:/g, "")}`;
  return <svg className="mx-crest" viewBox="0 0 20 24" aria-hidden="true">
    <clipPath id={id}><path d={shield} /></clipPath>
    <g clipPath={`url(#${id})`}>
      {t === 0 ? <><rect width="20" height="24" fill="#ffd400" /><rect y="0" width="20" height="7" fill="#141414" /><rect x="8.6" y="7" width="2.8" height="17" fill="#141414" /></>
        : <><rect width="20" height="24" fill="#fff" />{[1.2, 7.4, 13.6].map(x => <rect key={x} x={x} width="3.6" height="24" fill="#75aadb" />)}</>}
    </g>
    <path d={shield} fill="none" stroke="rgba(255,255,255,.55)" strokeWidth=".9" />
  </svg>;
}

/** Un partido, como en Promiedos. El primero fue el que se jugó en serio: va al 100%; el segundo, al 60%. */
function MatchCard({ m, minor }: { m: Match; minor?: boolean }) {
  const w = winnerOf(m);
  return <article className={`mx-match${minor ? " mx-minor" : " mx-main"}`} data-match={m.n}
    aria-label={`Partido ${m.n}: ${TEAM_NAMES[0]} ${m.s[0]}, ${TEAM_NAMES[1]} ${m.s[1]}${m.note ? `. ${m.note}` : ""}`}>
    <header className="mx-head"><span className="mx-ball" aria-hidden="true" />Partido {m.n}<small>Sábado 5/12 · Estadio Centenario</small></header>
    <div className="mx-big">
      {[0, 1].map(t => <span key={t} className={`mx-side${w === t ? " win" : ""}`} style={{ order: t * 2 }}><Crest t={t} /><b>{TEAM_NAMES[t]}</b><small>{KITS[t].name}</small></span>)}
      <b className="mx-score"><span data-score={`p${m.n}-t0`}>{m.s[0]}</span><i>-</i><span data-score={`p${m.n}-t1`}>{m.s[1]}</span></b>
    </div>
    <p className="mx-foot"><span className={`mx-state${m.note ? " susp" : ""}`}>{m.note ? "Susp." : "Final"}</span>
      <span>{w === null ? `Empate ${m.s[0]} a ${m.s[1]}` : `Ganó ${winnerName(w)}`}</span>{m.note && <em>{m.note}</em>}</p>
  </article>;
}

function Scoreboard({ onPhotos }: { onPhotos: () => void }) {
  return <section className="mx" aria-labelledby="sb-title">
    <h3 id="sb-title" className="sr-only">Marcador final</h3>
    {MATCHES.map((m, k) => <MatchCard key={m.n} m={m} minor={k > 0} />)}
    <button type="button" className="mx-link" onClick={onPhotos}>Ver las fotos del partido ›</button>
  </section>;
}

/** Preview de una categoría (como las de los premios ESLAND): la carta del que va primero y sus votos. */
function AwardTile({ k, cands, closed, canVote, onOpen }: { k: number; cands: ListedPlayer[]; closed: boolean; canVote: boolean; onOpen: () => void }) {
  const data = useData();
  const a = AWARDS[k];
  const rank = awardRanking(data.awards, a.id, cands), top = rank[0];
  // Si van parejos, se ven hasta 3 cartas de los que van primeros y abajo, quiénes son.
  const leaders = top ? rank.filter(r => r.votes === top.votes) : [], tied = leaders.length;
  const names = namesList(leaders.map(r => r.p.n));
  const mine = cands.find(p => p.id === data.awards.mine[a.id]);
  const lead = closed ? (tied > 1 ? "Empate" : "Ganador") : tied > 1 ? "Van parejos" : "Va primero";
  return <button type="button" className={`award-tile${mine ? " voted" : ""}${top ? "" : " empty"}${tied > 1 ? " tied" : ""}`} data-award={a.id} onClick={onOpen}
    aria-label={`${a.title}. ${top ? `${lead}: ${names}, ${votesLabel(top.votes)}${tied > 1 ? " cada uno" : ""}` : "Sin votos todavía"}.${mine ? ` Tu voto: ${mine.n}.` : canVote ? " Votar." : ""}`}>
    <span className="at-media">
      <span className="at-num">{String(k + 1).padStart(2, "0")}</span>
      {top && <span className="at-tag">{votesLabel(top.votes)}</span>}
      {top ? <span className={`at-cards n${Math.min(tied, 3)}`}>
        {leaders.slice(0, 3).map(r => <span key={r.p.key} className="at-card"><FutCard t={r.p.t} i={r.p.pos} compact /></span>)}
      </span> : <AwardsMark className="at-ghost" />}
      {mine ? <span className="at-mine">✓ Votaste</span> : canVote ? <span className="at-mine go">Votar</span> : null}
    </span>
    <span className="at-band">
      <span className="at-title">{a.title}</span>
      <span className={`at-who${tied > 1 ? " tie" : ""}`}>{!top ? "Todavía sin votos" : tied > 1 ? <>{lead}<b>{names}</b></> : <>{lead} · <b>{top.p.n}</b></>}</span>
    </span>
  </button>;
}

/** Al final de las categorías: el jugador más condecorado, el que gana más categorías. No se vota: sale solo. */
function DecoratedTile({ pools, closed }: { pools: Pools; closed: boolean }) {
  const data = useData();
  const { count, leaders } = mostDecorated(awardWinners(data.awards, pools));
  const tied = leaders.length, names = namesList(leaders.map(l => l.p.n));
  const won = `${count} ${count === 1 ? "categoría" : "categorías"}${tied > 1 ? " cada uno" : ""}`;
  const lead = closed ? (tied > 1 ? "Empate" : "Ganó") : tied > 1 ? "Van parejos" : "Va primero";
  const awards = tied === 1 ? leaders[0].awards : [];
  return <article className={`award-decorated${count ? "" : " empty"}`} id="decorated" aria-labelledby="decorated-title">
    <span className="ad-media">
      <span className="ad-medal" aria-hidden="true">🏅</span>
      {count ? <span className={`at-cards n${Math.min(tied, 3)}`}>
        {leaders.slice(0, 3).map(l => <span key={l.p.key} className="at-card"><FutCard t={l.p.t} i={l.p.pos} compact /></span>)}
      </span> : <AwardsMark className="at-ghost" />}
    </span>
    <span className="ad-copy">
      <span className="ad-kicker">Premio final</span>
      <h4 className="ad-title" id="decorated-title">Jugador más condecorado</h4>
      <span className="ad-who" id="decorated-who">{count ? <>{lead} · <b>{names}</b></> : "Todavía sin votos"}</span>
      <span className="ad-count">{count ? `${closed ? (tied > 1 ? "Ganaron" : "Ganó") : tied > 1 ? "Van ganando" : "Va ganando"} ${won}` : "Sale solo: el que gane más categorías."}</span>
      {awards.length > 0 && <span className="ad-list">{awards.map(a => <i key={a.id}>{a.title}</i>)}</span>}
    </span>
  </article>;
}

/**
 * La votación, una categoría por pantalla (como en los premios ESLAND): arriba la categoría,
 * abajo las cartas de los dos equipos. Tocás una carta, confirmás abajo y pasa sola a la próxima
 * categoría que te falte. Cada voto es definitivo; las que faltan se votan cuando quieras.
 */
function VoteStage({ index, setIndex, canVote, closed, pools }: {
  index: number | null; setIndex: (n: number | null) => void; canVote: boolean; closed: boolean;
  pools: Pools;
}) {
  const data = useData();
  const close = useCallback(() => setIndex(null), [setIndex]);
  const ref = useDialog(index !== null, close);
  const [pending, setPending] = useState<string | null>(null), [saving, setSaving] = useState(false);
  const [justVoted, setJustVoted] = useState<string | null>(null), [error, setError] = useState("");
  // Sello "Voto enviado" después de confirmar; `all` cuando ya no queda ninguna categoría.
  const [sent, setSent] = useState<{ name: string; title: string; all: boolean } | null>(null);
  const timer = useRef(0), swipe = useRef<{ x: number; y: number } | null>(null), body = useRef<HTMLDivElement>(null);
  const i = Math.min(Math.max(index ?? 0, 0), AWARDS.length - 1), a: Award = AWARDS[i];
  const mine = data.awards.mine;
  const goTo = useCallback((n: number) => {
    clearTimeout(timer.current); setPending(null); setJustVoted(null); setError(""); setSent(null);
    setIndex((n + AWARDS.length) % AWARDS.length);
  }, [setIndex]);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => { if (index === null) { clearTimeout(timer.current); setPending(null); setJustVoted(null); setError(""); setSent(null); } }, [index]);
  useEffect(() => { body.current?.scrollTo({ top: 0 }); }, [i]);
  // La carta elegida siempre a la vista: la barra de confirmar puede taparla.
  useEffect(() => {
    if (!pending) return;
    const id = requestAnimationFrame(() => body.current?.querySelector(".vs-card.pending")?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
    return () => cancelAnimationFrame(id);
  }, [pending]);
  useEffect(() => {
    if (index === null) return;
    const key = (e: KeyboardEvent) => { if (e.key === "ArrowRight") goTo(i + 1); if (e.key === "ArrowLeft") goTo(i - 1); };
    addEventListener("keydown", key); return () => removeEventListener("keydown", key);
  }, [index, i, goTo]);
  const cands = candidatesFor(a, pools);
  const groups = a.pool === "referee" ? [2] : [0, 1], who = a.pool === "coaches" ? "DT" : a.pool === "referee" ? "árbitro" : "jugadores";
  const votedId = mine[a.id], voted = cands.find(p => p.id === votedId);
  const selectable = canVote && !votedId;
  const showCounts = !canVote || !!votedId; // los votos de cada carta se ven después de votar (o si no podés votar)
  const tally = data.awards.tally[a.id] || {};
  const rank = awardRanking(data.awards, a.id, cands), top = rank[0];
  const tied = top ? rank.filter(r => r.votes === top.votes).length : 0;
  const chosen = cands.find(p => p.key === pending);
  const done = AWARDS.filter(x => mine[x.id]).length;
  const nextMissing = (from: number, m: Record<string, string>) => {
    for (let d = 1; d <= AWARDS.length; d++) { const k = (from + d) % AWARDS.length; if (!m[AWARDS[k].id]) return k; }
    return -1;
  };
  const confirm = async () => {
    if (!chosen?.id || saving) return;
    setSaving(true); setError("");
    try {
      await saveVote(a.id, chosen.id);
      navigator.vibrate?.([15, 60, 25]);
      const next = nextMissing(i, { ...mine, [a.id]: chosen.id });
      setJustVoted(chosen.key); setPending(null); setSent({ name: chosen.n, title: a.title, all: next < 0 });
      // Después del sello pasa sola a la que falta; si votó todas, el sello queda hasta que toque "Listo".
      if (next >= 0) timer.current = window.setTimeout(() => goTo(next), 1500);
    } catch (e) { setError((e as Error).message); } finally { setSaving(false); }
  };
  // Deslizar a los costados también cambia de categoría (la grilla se desplaza en vertical).
  const onDown = (e: ReactPointerEvent) => { if (e.pointerType !== "mouse") swipe.current = { x: e.clientX, y: e.clientY }; };
  const onUp = (e: ReactPointerEvent) => {
    const s = swipe.current; swipe.current = null; if (!s) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (Math.abs(dx) > 70 && Math.abs(dy) < 45) goTo(dx < 0 ? i + 1 : i - 1);
  };
  const hint = voted ? <>✓ Voto enviado: <b>{voted.n}</b></>
    : closed ? "La votación cerró"
    : a.pool === "coaches" ? "Tocá un DT para votarlo" : a.pool === "referee" ? "Tocá al árbitro para votarlo" : "Tocá una carta para votar";
  return <dialog ref={ref} className="vote-stage aw-world" aria-labelledby="vote-title">
    {index !== null && <>
      <div className="vs-top">
        <button type="button" className="vs-back" id="vote-close" onClick={close} aria-label="Volver a las categorías"><span aria-hidden="true">‹</span>Categorías</button>
        <span className="vs-brand">{AWARDS_NAME} 2026</span>
        <span className="vs-done" aria-label={`Votaste ${done} de ${AWARDS.length}`}>{canVote || done ? `${done}/${AWARDS.length}` : ""}</span>
      </div>
      <div className="vs-body" ref={body} key={a.id} onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={() => { swipe.current = null; }}>
        <header className="vs-head">
          <AwardsMark className="vs-mark" />
          <h3 id="vote-title" className="vs-title">{a.title}</h3>
          <p className="vs-ref">{a.ref}</p>
        </header>
        <div className="vs-status">
          {top && <p className="vs-leader" id="vote-leader">{closed ? (tied > 1 ? "Empate" : "Ganador") : tied > 1 ? "Van parejos" : "Va primero"} · <b>{namesList(rank.filter(r => r.votes === top.votes).map(r => r.p.n), Infinity)}</b> · {votesLabel(top.votes)}{tied > 1 ? " cada uno" : ""}</p>}
          <p className={`vs-mine${voted ? " on" : ""}`} aria-live="polite">{hint}</p>
        </div>
        {cands.length ? groups.map(t => { const list = cands.filter(p => p.t === t); return <div key={t} className={`vs-team k${t}`}>
          <span className="vs-team-lbl">{t === 2 ? "Árbitro" : <>Equipo {t + 1}<small>{KITS[t].name}</small></>}</span>
          <div className={`vs-grid${a.pool ? " coaches" : ""}`}>
            {list.map(p => {
              const isMine = !!votedId && votedId === p.id, isPending = pending === p.key, n = p.id ? tally[p.id] || 0 : 0;
              const isLeader = !!top && n === top.votes; // los que van primeros (todos, si van parejos)
              return <button key={p.key} type="button" data-vote-player={p.n}
                className={`vs-card${isLeader ? " lead" : ""}${isMine ? " sel" : ""}${isPending ? " pending" : ""}${justVoted === p.key ? " flash" : ""}${(votedId && !isMine) || (pending && !isPending) ? " dim" : ""}`}
                aria-pressed={isMine || isPending} disabled={!selectable || !p.id || saving}
                aria-label={`${p.n}${isMine ? ", tu voto" : isPending ? ", elegido" : ""}${isLeader ? closed ? ", ganador" : ", va primero" : ""}${showCounts ? `, ${votesLabel(n)}` : ""}`}
                onClick={() => { setError(""); setPending(isPending ? null : p.key); }}>
                <span className="vs-fut"><FutCard t={p.t} i={p.pos} compact /></span>
                <span className="vs-band">{isMine ? "Tu voto" : isPending ? "Elegido" : <>{isLeader && <b className="vs-lead" aria-hidden="true">1°</b>}{p.n}</>}</span>
                {showCounts && n > 0 && <span className="vs-votes" aria-hidden="true">{votesLabel(n)}</span>}
              </button>;
            })}
            {!list.length && <p className="vs-none">{`Sin ${who === "jugadores" ? "jugadores anotados" : `${who} anotado`}.`}</p>}
          </div>
        </div>; }) : <p className="vs-empty">{a.pool === "referee" ? "Todavía no está anotado el árbitro." : `Todavía no hay ${who} anotados.`}</p>}
        {error && <p className="vs-error" role="alert">{error}</p>}
      </div>
      {sent && <div className={`vs-sent${sent.all ? " all" : ""}`} id="vote-sent" role="status">
        <span className="vs-sent-check" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5 10 17.5 19.5 7" /></svg></span>
        <b>{sent.all ? "Votación completa" : "Voto enviado"}</b>
        <span className="vs-sent-who">{sent.name}<small>{sent.title}</small></span>
        {sent.all ? <>
          <p>Votaste las {AWARDS.length} categorías. ¡Gracias! Los ganadores se conocen el {closeLabel(data.awards.closesAt)}.</p>
          <button type="button" className="aw-btn" id="vote-done" onClick={close}>Listo<span aria-hidden="true">›</span></button>
        </> : <p>Pasando a la que te falta…</p>}
      </div>}
      {chosen && selectable ? <div className="vs-confirm" role="group" aria-label="Confirmar voto">
        <span className="vs-cq"><small>Votar a</small><b>{chosen.n}</b><em>{a.title} · no se puede cambiar</em></span>
        <button type="button" className="vs-cancel" aria-label="Elegir otro" onClick={() => setPending(null)}>✕</button>
        <button type="button" className="vs-ok" id="vote-confirm" disabled={saving} onClick={() => void confirm()}>{saving ? "Guardando" : "Votar"}</button>
      </div> : <footer className="vs-foot">
        <button type="button" className="vs-arrow" id="vote-prev" aria-label="Categoría anterior" onClick={() => goTo(i - 1)}>‹</button>
        <span className="vs-count">Categoría <b>{i + 1}/{AWARDS.length}</b></span>
        <button type="button" className="vs-arrow" id="vote-next" aria-label="Categoría siguiente" onClick={() => goTo(i + 1)}>›</button>
      </footer>}
    </>}
  </dialog>;
}

/** Visor de fotos a pantalla completa: se pasa deslizando (o con las flechas en la compu). */
function PhotoViewer({ index, setIndex, onClose }: { index: number | null; setIndex: (n: number) => void; onClose: () => void }) {
  const ref = useDialog(index !== null, onClose);
  const track = useRef<HTMLDivElement>(null);
  const cur = useRef(-1);
  const open = index !== null;
  useLayoutEffect(() => {
    const el = track.current;
    if (!el || index === null) { cur.current = -1; return; }
    if (index === cur.current) return; // lo movió el propio deslizamiento
    el.scrollTo({ left: index * el.clientWidth, behavior: "instant" as ScrollBehavior }); cur.current = index;
  }, [index]);
  const step = useCallback((d: number) => {
    const el = track.current; if (!el) return;
    const n = (Math.round(el.scrollLeft / el.clientWidth) + d + PHOTOS.length) % PHOTOS.length;
    el.scrollTo({ left: n * el.clientWidth, behavior: "smooth" });
  }, []);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === "ArrowRight") step(1); if (e.key === "ArrowLeft") step(-1); };
    addEventListener("keydown", key); return () => removeEventListener("keydown", key);
  }, [open, step]);
  const onScroll = () => { const el = track.current; if (!el) return; const n = Math.round(el.scrollLeft / el.clientWidth); if (n !== cur.current) { cur.current = n; setIndex(n); } };
  return <dialog ref={ref} className="photo-viewer" aria-label="Fotos del partido">
    {open && <>
      <div className="pv-track" ref={track} onScroll={onScroll}>
        {PHOTOS.map((p, k) => <figure key={p.id} className="pv-slide">
          <img src={photoUrl(p.id)} alt={p.caption} loading={Math.abs(k - (index ?? 0)) <= 1 ? "eager" : "lazy"} decoding="async" />
          <figcaption><small>{k + 1} / {PHOTOS.length}</small></figcaption>
        </figure>)}
      </div>
      <button type="button" className="pv-arrow prev" aria-label="Foto anterior" onClick={() => step(-1)}>‹</button>
      <button type="button" className="pv-arrow next" aria-label="Foto siguiente" onClick={() => step(1)}>›</button>
      <button type="button" className="btn-close pv-close" aria-label="Cerrar" onClick={onClose}>✕</button>
    </>}
  </dialog>;
}

/** ¿Quién la vio? Las boletas del Prode contra los resultados reales. */
function ProdeHits() {
  const data = useData();
  const total = data.bets.length;
  return <section className="res-sec prode-hits" aria-labelledby="hits-title">
    <div className="res-sec-head">
      <h3 id="hits-title">El Prode: ¿quién la vio?</h3>
      <p className="res-lead">{total ? `${total} ${total === 1 ? "boleta jugada" : "boletas jugadas"} antes del partido. El Prode ya cerró.` : "Nadie jugó el Prode. Ya cerró."}</p>
    </div>
    <div className="hits-grid">
      {MATCHES.map((m, k) => { const h = prodeHits(data.bets, m), w = winnerOf(m); return <div key={m.n} className={`hit-card${k ? " minor" : " main"}`} data-match={m.n}>
        <span className="hit-k">Partido {m.n}</span>
        <b className="hit-score"><i className="kit k0" aria-hidden="true" />{m.s[0]} – {m.s[1]}<i className="kit k1" aria-hidden="true" /></b>
        <p>{w === null ? "Empate" : `Ganó ${winnerName(w)}`}{m.note ? ` (${m.note.toLowerCase()})` : ""}. Acertaron el ganador: <b>{h.winner.length}</b> de {total}.</p>
        <p className="hit-exact">{h.exact.length ? <>Lo clavaron: <b>{h.exact.map(b => b.user).join(", ")}</b></> : "Nadie clavó el resultado exacto."}</p>
      </div>; })}
    </div>
    <button type="button" className="cta" id="hits-bets" onClick={() => go("bets")}>Ver todas las boletas</button>
  </section>;
}
