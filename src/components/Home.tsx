import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { allPlayers, isSquadMember, topPlayers, V } from "../lib/game";
import { AWARDS, AWARDS_NAME, MATCHES, awardsClosed, countdownParts, photoUrl } from "../lib/results";
import { go, openPlayer, showTeam, useData, useUi } from "../lib/store";
import { Avatar, CardView, FutCard } from "./FutCard";
import { useDialog } from "./PlayerDialog";
import { AwardsMark } from "./AwardsMark";

const MAPS = "https://www.google.com/maps/place/Estadio+Centenario+-+C.A.+Sarmiento+de+Resistencia/@-27.4426378,-59.0133138,17z/data=!3m1!4b1!4m6!3m5!1s0x94450c783ef7a051:0xcd239a4a8f9ad665!8m2!3d-27.4426378!4d-59.0107389!16s%2Fg%2F1tfcv9pc!5m1!1e4";

export function Home() {
  const data = useData(), ui = useUi();
  const top = topPlayers(data, data.bets);
  const [staff, setStaff] = useState<number | null>(null);
  const closeStaff = useCallback(() => setStaff(null), []);
  const off = (r: number) => (r === 0 ? 0 : (r % 2 ? -1 : 1) * Math.ceil(r / 2)); // el mejor al centro
  return <section className={`screen home${ui.screen === "home" ? " active" : ""}`} id="inicio" aria-label="Inicio">
    <StadiumBackground active={ui.screen === "home"} />
    <StaffDialog m={staff === null ? null : STAFF[staff]} onClose={closeStaff} />
    <div className="home-shade" aria-hidden="true" />
    <div className="home-grid">
      <div className="home-logo">
        <h1 className="sr-only">UTN contra Sarmiento de Resistencia</h1>
        <p className="home-title">El partido<br />del año</p>
        <div className="home-meta">
          <button type="button" className="meta-date meta-final" id="home-final" onClick={() => go("results")}>
            <small>Final<span className="mf-date"> · Sábado 5/12</span></small><span>{MATCHES.map((m, k) => <b key={m.n} className={k ? "mf-minor" : undefined}>{m.s[0]}–{m.s[1]}</b>)}</span></button>
          <a className="meta-place" href={MAPS} target="_blank" rel="noopener">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12Z" /><circle cx="12" cy="10" r="2.6" /></svg>
            <span>Estadio Centenario<small>Cómo llegar<em className="meta-park-inline"> · Estacionamiento adentro</em></small></span>
          </a>
          <span className="meta-parking">
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="4" /><path d="M9.5 16.5v-9h3.2a2.8 2.8 0 0 1 0 5.6H9.5" /></svg>
            <span>Estacionamiento<small>Dentro del predio</small></span>
          </span>
        </div>
        <div className="home-staff">
          {STAFF.map((m, k) => <StaffCard key={m.name} m={m} onOpen={el => { staffOrigin = el.querySelector(".fut")?.getBoundingClientRect() ?? null; setStaff(k); }} />)}
        </div>
      </div>
      <div className="home-center">
      <AwardsCta active={ui.screen === "home"} />
      <div className="home-fan" role="group" aria-label="Los mejor puntuados">
        {top.length ? top.map((x, r) => <button key={`${x.t}_${x.i}_${x.p.n}`} type="button" className="fan-card" data-fan={`${x.t}_${x.i}`}
          style={{ "--off": off(r), "--abs": Math.abs(off(r)), "--r": r } as React.CSSProperties}
          aria-label={`${x.p.n}, media ${x.ovr}`}
          onClick={e => { showTeam(x.t as 0 | 1); openPlayer(x.t, x.i, e.currentTarget.querySelector(".fut")?.getBoundingClientRect()); }}>
          <FutCard t={x.t} i={x.i} />
        </button>)
          : [0, -1, 1, -2, 2].map((o, r) => <div key={r} className="fan-card ghost" style={{ "--off": o, "--abs": Math.abs(o), "--r": r } as React.CSSProperties}>
            <div className="fut fut-xl empty"><div className="fut-in"><span className="fut-plus">+</span></div></div></div>)}
      </div>
      </div>
      <div className="home-tiles">
        <TeamsBoard onOpen={() => showTeam(ui.view)} />
        <ResultsTile onOpen={() => go("results")} />
      </div>
    </div>
  </section>;
}

/** Pizarra táctica: la formación en tiza y las caras de los que ya se anotaron. */
function TeamsBoard({ onOpen }: { onOpen: () => void }) {
  const data = useData();
  const players = allPlayers(data);
  const faces = [...players.filter(p => p.f), ...players.filter(p => !p.f)].slice(0, 7);
  const free = 22 - data.S.flat().filter(p => p.n).length;
  return <button type="button" className="tile-board" id="tile-teams" onClick={onOpen}>
    <span className="board-left">
      <span className="tile-faces" aria-hidden="true">
        {faces.map(p => <Avatar key={p.key} className={`tile-face t${p.t}`} name={p.n} photo={p.f} />)}
        {players.length > faces.length && <span className="tile-face more">+{players.length - faces.length}</span>}
      </span>
      <span className="tile-copy"><b>Equipos</b><em>{free === 1 ? "Queda 1 lugar en cancha" : free ? `Quedan ${free} lugares en cancha` : "Mirá las formaciones y quién juega dónde"}</em></span>
    </span>
    <svg className="board-chalk" viewBox="0 0 160 104" aria-hidden="true">
      <rect x="2" y="2" width="156" height="100" rx="1.5" /><line x1="80" y1="2" x2="80" y2="102" /><circle cx="80" cy="52" r="13" />
      <rect x="2" y="28" width="20" height="48" /><rect x="138" y="28" width="20" height="48" /><rect x="2" y="40" width="7" height="24" /><rect x="151" y="40" width="7" height="24" />
      {V.map(([x, y], k) => <circle key={k} className="board-dot" cx={8 + (88 - y) * .88} cy={6 + x * .92} r="2.8" style={{ "--k": k } as React.CSSProperties} />)}
      {V.map(([x, y], k) => <path key={`x${k}`} className="board-x" d={`M${150 - (88 - y) * .88} ${4 + x * .92}l4 4m0 -4l-4 4`} />)}
      <path className="board-arrow" d="M47 52 C 60 30, 78 30, 96 40" />
    </svg>
  </button>;
}

/** El botón grande del medio: votar en los Awards, con la cuenta regresiva al cierre. */
function AwardsCta({ active }: { active: boolean }) {
  const data = useData();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
  const closed = awardsClosed(data.awards, now);
  const member = isSquadMember(data, data.me);
  const voted = AWARDS.filter(a => data.awards.mine[a.id]).length;
  const { h, m, s } = countdownParts(data.awards.closesAt - now);
  const pad = (n: number) => String(n).padStart(2, "0");
  const sub = closed ? "Mirá los ganadores"
    : member && voted === AWARDS.length ? "Ya votaste todo · mirá cómo van"
    : member && voted ? `Votaste ${voted} de ${AWARDS.length} · seguí votando`
    : `${AWARDS.length} categorías · votá desde el celu`;
  return <button type="button" className={`awards-cta${closed ? " closed" : ""}`} id="home-awards" onClick={() => go("results")}
    style={{ "--ph": `url(${photoUrl("edicion", true)})` } as React.CSSProperties}>
    <AwardsMark className="ac-mark" />
    <span className="ac-copy">
      <small>{closed ? "Los ganadores de los" : "Votá en los"}</small>
      <b>{AWARDS_NAME} 2026</b>
      <span className="ac-sub">{closed ? sub : <><span className="ac-clock" aria-label={`Cierra en ${h} horas y ${m} minutos`}>Cierra en <b>{pad(h)}:{pad(m)}:{pad(s)}</b></span><span className="ac-more">{sub}</span></>}</span>
    </span>
    <span className="ac-go" aria-hidden="true">›</span>
  </button>;
}

/** Resultados: los dos partidos sobre la foto del partido. */
function ResultsTile({ onOpen }: { onOpen: () => void }) {
  return <button type="button" className="tile-results" id="tile-results" onClick={onOpen} style={{ backgroundImage: `url(${photoUrl("7220", true)})` }}>
    <span className="tile-copy"><b>Resultados</b><em>Marcador, fotos y el Prode</em></span>
    <span className="tr-score" aria-label={MATCHES.map(m => `Partido ${m.n}: ${m.s[0]} a ${m.s[1]}${m.note ? `, ${m.note.toLowerCase()}` : ""}`).join(". ")}>
      {MATCHES.map((m, k) => <span key={m.n} className={k ? "minor" : "main"}><small>P{m.n}{m.note ? " · susp." : ""}</small><b>{m.s[0]}<i>–</i>{m.s[1]}</b></span>)}
    </span>
  </button>;
}

function StadiumBackground({ active }: { active: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const api = useRef<{ setActive(v: boolean): void; dispose(): void } | null>(null);
  const activeRef = useRef(active);
  activeRef.current = active;
  useEffect(() => {
    let alive = true;
    import("../lib/stadium").then(m => {
      if (!alive || !ref.current) return;
      try { api.current = m.mountStadium(ref.current); api.current.setActive(activeRef.current); ref.current.classList.add("ready"); }
      catch { /* sin WebGL: queda el degradé de fondo */ }
    }).catch(() => { /* sin WebGL */ });
    return () => { alive = false; api.current?.dispose(); api.current = null; };
  }, []);
  useEffect(() => { api.current?.setActive(active); }, [active]);
  return <canvas ref={ref} id="field-bg" aria-hidden="true" />;
}

interface Staff { kind: "ref" | "coach"; label: string; role: string; name: string; photo: string; pos: string; quote: string }
/** Árbitro, organizador y fotógrafo: no se anotan en la web, sus fotos están en public/assets. */
const STAFF: Staff[] = [
  { kind: "ref", label: "Árbitro confirmado", role: "Árbitro", name: "Mateo Pitana", photo: "/assets/arbitro.jpg", pos: "ÁRB", quote: "Si tenés pelo largo, no te cobra falta." },
  { kind: "coach", label: "Organizador", role: "Organizador", name: "Chiqui Mafia", photo: "/assets/organizador.jpg", pos: "ORG", quote: "Consiguió la cancha, armó los equipos y ya está pensando en el asado. Si algo sale mal, la culpa es del árbitro." },
  { kind: "coach", label: "Fotógrafo confirmado", role: "Fotógrafo", name: "Sando", photo: "/assets/fotografo.jpg", pos: "FOT", quote: "Experto en ciberseguridad. Si tenés un F5 mixto, llamalo: va sí o sí." },
];
const NO_VOTES = { goals: 0, mvp: 0, defender: 0, keeper: 0, assist: 0, cards: 0, bloopers: 0, list: [] };
let staffOrigin: DOMRect | null = null;

function StaffCard({ m, onOpen }: { m: Staff; onOpen: (el: HTMLElement) => void }) {
  return <button type="button" className={`staff-card ${m.kind}`} aria-label={`${m.label}: ${m.name}. Ver ficha`} onClick={e => onOpen(e.currentTarget)}>
    <CardView compact face={{ t: 2, ovr: null, pos: m.pos, tier: m.kind, name: m.name, photo: m.photo, votes: NO_VOTES }} />
    <span className="staff-cap">{m.label}</span>
  </button>;
}

/** Ficha del staff: misma salida que la de los jugadores, con la carta grande y su frase. */
function StaffDialog({ m, onClose }: { m: Staff | null; onClose: () => void }) {
  const ref = useDialog(!!m, onClose);
  const card = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = card.current, from = staffOrigin; staffOrigin = null;
    if (!m || !el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const to = el.getBoundingClientRect();
    if (from && to.width) {
      const dx = from.left + from.width / 2 - (to.left + to.width / 2), dy = from.top + from.height / 2 - (to.top + to.height / 2);
      el.animate([
        { transform: `translate(${dx}px,${dy}px) scale(${from.width / to.width})` },
        { transform: "translate(0,0) scale(1.1) rotateY(-200deg)", offset: .55 },
        { transform: "translate(0,0) scale(.97) rotateY(-360deg)", offset: .82 },
        { transform: "none" },
      ], { duration: 900, easing: "cubic-bezier(.22,.8,.24,1)" });
    }
  }, [m]);
  return <dialog ref={ref} className="pm staff-pm" aria-labelledby="staff-title">
    {m && <div className="pm-grid">
      <div className="pm-stage">
        <span className="pm-burst" aria-hidden="true" />
        <div ref={card} className="pm-flip">
          <div className="fut-back" aria-hidden="true"><svg viewBox="0 0 40 46"><path d="M20 1 38 7v16c0 11-8 18-18 22C10 41 2 34 2 23V7Z" /></svg><b>11</b></div>
          <CardView tilt compact face={{ t: 2, ovr: null, pos: m.pos, tier: m.kind, name: m.name, photo: m.photo, votes: NO_VOTES }} />
        </div>
      </div>
      <div className="pm-info">
        <button type="button" className="btn-close pm-close" aria-label="Cerrar" onClick={onClose}>✕</button>
        <p className="pm-kicker"><i className="team-dot" />Staff confirmado · {m.role}</p>
        <h2 id="staff-title" className="pm-name">{m.name}</h2>
        <blockquote className="staff-quote">{m.quote}</blockquote>
      </div>
    </div>}
  </dialog>;
}
