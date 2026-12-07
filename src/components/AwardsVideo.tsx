// Video de los ganadores de los Centenario Awards (solo admins, después del cierre).
// Se dibuja en un canvas vertical de 1080x1920 (para historias y estados) y se graba en tiempo real
// con MediaRecorder. Usa los colores de la web. Antes de cada ganador puede pasar un clip de la
// categoría (con el cartel "CATEGORÍA ..."), y la música puede ser una cargada por el admin; si no,
// se sintetiza en el momento. Los clips y la música quedan en el dispositivo: no se suben a ningún lado.
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { allPlayers, cardInfo, initials, safePhoto, teamCoaches, teamReferee, type ListedPlayer } from "../lib/game";
import { AWARDS, AWARDS_NAME, KITS, MATCHES, TEAM_NAMES, awardWinners, mostDecorated, photoUrl, winnerName, winnerOf, type Award } from "../lib/results";
import { useData } from "../lib/store";
import { useDialog } from "./PlayerDialog";

const W = 1080, H = 1920, FPS = 30;
const C = { bg0: "#050d0a", bg1: "#0f3027", band: "#134537", lime: "#c6f24e", teal: "#37c9a6", ink: "#0b1300", amber: "#e0a04a", gold0: "#f8e7a8", gold1: "#d9ad54", gold2: "#9c7128" };
const DISPLAY = '"Barlow Condensed", "Arial Narrow", sans-serif', AW = '"Montserrat", "Helvetica Neue", Arial, sans-serif';

// Ritmo: 100 pulsos por minuto; cada categoría dura 4 pulsos.
const BEAT = 0.6;
const INTRO = 6 * BEAT, SCORES = 6 * BEAT, LEAD = 4 * BEAT, AWARD = 4 * BEAT, FINALE = 10 * BEAT;
const CLIP_MAX = 10;     // de cada clip pasan los primeros 10 s…
const CLIP_WHOLE = 15;   // …o entero, si dura hasta 15 s (y 15 s si dura hasta 20)…
const CLIP_MID = 20;
const CLIP_FULL = new Set(["rustico"]); // …y estos siempre completos
const TRANS = .35;       // cada mitad de una transición: la que tapa y la que destapa
const DUCK = .4;         // cuánto queda la música mientras suena un clip (nunca se corta)
const CLIP_REVEAL = 1.2; // el ganador aparece sobre el clip, al ratito de arrancar
const CROWN = 7 * BEAT;  // el jugador más condecorado, antes del cierre
const TEAM = 7 * BEAT;   // el ganador del partido 1, después de los resultados (si suena su canción, dura lo que la canción)
const TEAM_PHOTO = "7201"; // la foto del plantel que ganó el partido 1 (Equipo 2, camiseta de Argentina)
const SONG_DUCK = .12;   // la música de fondo casi se apaga mientras suena la canción del ganador
const REVEAL = 0.55;     // cuándo aparece el ganador dentro de cada categoría
const CROWN_REVEAL = 1.5;

/** Clips sugeridos para cada categoría, en YouTube. El admin los baja por su cuenta y los carga acá. */
const CLIP_IDEAS: Record<string, { yt: string; what: string }> = {
  mvp: { yt: "FA1sR2SZAlY", what: "Resumen de la final de Qatar 2022" },
  goleador: { yt: "r9y8ejrjgGQ", what: "Los 10 mejores goles de Batistuta" },
  puskas: { yt: "O8G9ytZg-bM", what: "El gol de Maradona a los ingleses, con Víctor Hugo" },
  asist: { yt: "oD3As8KkokI", what: "El pase de Messi a Molina" },
  lujo: { yt: "5C0StTWlZ1A", what: "El caño de Riquelme a Yepes" },
  manoamano: { yt: "G8BiXNQeWnI", what: "La vaselina de Di María a Brasil" },
  cerebro: { yt: "E7N-BI0X7fk", what: "Pablo Aimar, magia pura" },
  motor: { yt: "21Slgl4Okos", what: "Mac Allister contra Francia" },
  pulmones: { yt: "UCHxFgFJnn4", what: "De Paul cuidando a Messi" },
  comodin: { yt: "JfjnYsbRx8Q", what: "Zanetti, un monstruo" },
  muralla: { yt: "QL4ls6vQqFM", what: "Cuti, Otamendi y Lisandro" },
  barrida: { yt: "dmPEM9-qRAc", what: "El cierre de Mascherano a Robben" },
  arquero: { yt: "wHGgILHKjW0", what: "Goycochea en los penales de Italia '90" },
  atajada: { yt: "0JXErRqlhNg", what: "La atajada del Dibu a Kolo Muani" },
  revelacion: { yt: "BuW9dctELZs", what: "El golazo de Enzo a México" },
  tecnico: { yt: "LfRDZqfj_dA", what: "La reacción de Scaloni en la final" },
  arbitro: { yt: "dLSRpNM4pm8", what: "Momentos graciosos de árbitros" },
  rustico: { yt: "0YxCFoplEPI", what: "Patadas inolvidables del fútbol argentino" },
  falta: { yt: "OmhXwoAXn0A", what: "La expulsión de Rattín en Wembley" },
  roja: { yt: "_zTne4JzgBM", what: "Beckham y Simeone en el '98" },
  errado: { yt: "z9XYzG2nyYk", what: "Higuaín contra Neuer" },
  blooper: { yt: "QMtc_s481ZE", what: "Fútbol comedia: tratá de no reírte" },
  alcoholico: { yt: "g0NT6aUwN8c", what: "Gascoigne y el festejo de la silla del dentista" },
  decepcion: { yt: "53475jUreDU", what: "Palermo erra tres penales" },
  pechofrio: { yt: "XRyMf5NJR_s", what: "Thiago se agacha en la barrera" },
};
/** La música de los Coscu Army Awards, para bajarla y cargarla. */
const MUSIC_IDEAS = [
  { yt: "ivkJE-E55iU", what: "Coscu Army Awards 2025 · Opening" },
  { yt: "0OQkWENtvd4", what: "Coscu Army Awards 2022 · Aftermovie" },
];
const ytUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;

interface Winner { award: Award; people: ListedPlayer[]; votes: number }
interface Scene { kind: "intro" | "scores" | "team" | "lead" | "clip" | "award" | "crown" | "finale"; start: number; dur: number; k: number }

/** Cada categoría con clip dura lo que su clip (y el ganador aparece encima); sin clip, lo de siempre. */
function timeline(n: number, clipLen: (k: number) => number, crown: boolean, songLen = 0): { scenes: Scene[]; total: number } {
  const scenes: Scene[] = [];
  let t = 0;
  const push = (kind: Scene["kind"], dur: number, k = 0) => { scenes.push({ kind, start: t, dur, k }); t += dur; };
  push("intro", INTRO); push("scores", SCORES);
  push("team", songLen > 0 ? songLen + 2 * TRANS : TEAM);
  push("lead", LEAD);
  // el clip queda quieto en su primer cuadro mientras la transición lo destapa y en el último mientras lo tapa
  for (let k = 0; k < n; k++) { const len = clipLen(k); if (len > 0) push("clip", len + 2 * TRANS, k); else push("award", AWARD, k); }
  if (crown) push("crown", CROWN);
  push("finale", FINALE);
  return { scenes, total: t };
}

/** "1:23", "83" o "83.5" a segundos. */
function parseTime(v: string) {
  const m = v.trim().match(/^(?:(\d+):)?(\d+(?:[.,]\d+)?)$/);
  if (!m) return NaN;
  return (m[1] ? Number(m[1]) * 60 : 0) + Number(m[2].replace(",", "."));
}
const timeLabel = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
/** De qué categoría es un archivo, por su nombre: el número ("12.mp4"), "barrida.mp4", "mejor barrida.mov" o el código de YouTube. */
function awardForFile(fileName: string) {
  const base = fileName.replace(/\.[^.]+$/, ""), n = norm(base), bare = n.replace(/^\d+/, "");
  const num = base.trim().match(/^0*(\d{1,2})$/);
  if (num && AWARDS[Number(num[1]) - 1]) return AWARDS[Number(num[1]) - 1].id;
  return AWARDS.find(a => CLIP_IDEAS[a.id] && base.includes(CLIP_IDEAS[a.id].yt))?.id
    ?? AWARDS.find(a => bare === a.id || bare.startsWith(a.id))?.id
    ?? AWARDS.find(a => n.includes(norm(a.title)))?.id ?? null;
}

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const prog = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const outCubic = (x: number) => 1 - (1 - x) ** 3;
const outBack = (x: number) => { const c = 1.9; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; };
const inOut = (x: number) => (x < .5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
/** Números pseudoaleatorios repetibles: el video sale igual cada vez. */
const rand = (seed: number) => { const x = Math.sin(seed * 12.9898) * 43758.5453; return x - Math.floor(x); };

// ---------- Imágenes ----------
type Pic = HTMLImageElement | HTMLCanvasElement | HTMLVideoElement;
function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise(res => {
    if (!src) return res(null);
    const img = new Image();
    img.crossOrigin = "anonymous"; // sin CORS falla la carga (y se usan las iniciales) en vez de manchar el canvas
    img.decoding = "async";
    img.onload = () => res(img); img.onerror = () => res(null);
    img.src = src;
  });
}
/** Desenfoque barato y prolijo: achicar mucho y volver a agrandar con suavizado. */
function blurred(img: Pic, w: number, h: number, factor = 22): HTMLCanvasElement {
  const small = document.createElement("canvas");
  small.width = Math.max(2, Math.round(w / factor)); small.height = Math.max(2, Math.round(h / factor));
  const s = small.getContext("2d")!; s.imageSmoothingQuality = "high";
  cover(s, img, 0, 0, small.width, small.height);
  const out = document.createElement("canvas"); out.width = w; out.height = h;
  const o = out.getContext("2d")!; o.imageSmoothingQuality = "high"; o.drawImage(small, 0, 0, w, h);
  return out;
}
function cover(ctx: CanvasRenderingContext2D, img: Pic, x: number, y: number, w: number, h: number, fy = .4) {
  const [iw, ih] = img instanceof HTMLVideoElement ? [img.videoWidth, img.videoHeight] : [img.width, img.height];
  const r = Math.max(w / iw, h / ih), sw = w / r, sh = h / r;
  ctx.drawImage(img, (iw - sw) / 2, (ih - sh) * fy, sw, sh, x, y, w, h);
}
function grainTile(): HTMLCanvasElement {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d")!, d = g.createImageData(256, 256);
  for (let i = 0; i < d.data.length; i += 4) { const v = rand(i + 1) * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 26; }
  g.putImageData(d, 0, 0); return c;
}

// ---------- Texto ----------
function font(ctx: CanvasRenderingContext2D, f: string) { ctx.font = f; }
/** Texto con espaciado entre letras (ctx.letterSpacing no anda en todos los navegadores). */
function spaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, gap: number, align: "center" | "left" | "right" = "center") {
  const chars = [...text], widths = chars.map(ch => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + gap * (chars.length - 1);
  let cx = align === "center" ? x - total / 2 : align === "right" ? x - total : x;
  const prev = ctx.textAlign; ctx.textAlign = "left";
  chars.forEach((ch, i) => { ctx.fillText(ch, cx, y); cx += widths[i] + gap; });
  ctx.textAlign = prev; return total;
}
function spacedWidth(ctx: CanvasRenderingContext2D, text: string, gap: number) {
  const chars = [...text]; return chars.reduce((a, ch) => a + ctx.measureText(ch).width, 0) + gap * (chars.length - 1);
}
/** Parte un título en renglones que entren en `max` con ese espaciado. */
function wrapSpaced(ctx: CanvasRenderingContext2D, text: string, max: number, gap: number) {
  const words = text.split(" "), lines: string[] = [];
  let line = "";
  for (const w of words) { const next = line ? `${line} ${w}` : w; if (line && spacedWidth(ctx, next, gap) > max) { lines.push(line); line = w; } else line = next; }
  if (line) lines.push(line);
  return lines;
}
/** Achica la fuente hasta que el texto espaciado entre en `max`; devuelve el tamaño y deja puesta la fuente. */
function fitSpaced(ctx: CanvasRenderingContext2D, text: string, weight: string, size: number, family: string, gap: number, max: number) {
  let s = size;
  do { font(ctx, `${weight} ${s}px ${family}`); if (spacedWidth(ctx, text, gap * s / size) <= max) break; s -= 2; } while (s > 20);
  return { size: s, gap: gap * s / size };
}
/** Achica la fuente hasta que el texto entre en `max`. */
function fit(ctx: CanvasRenderingContext2D, text: string, weight: string, size: number, family: string, max: number) {
  let s = size;
  do { font(ctx, `${weight} ${s}px ${family}`); if (ctx.measureText(text).width <= max) break; s -= 4; } while (s > 24);
  return s;
}

// ---------- Formas ----------
const UTN = [
  "M89 84A254 254 0 0 0 597 84H493A150 150 0 0 1 193 84Z",
  "M89 682A254 254 0 0 1 597 682H493A150 150 0 0 0 193 682Z",
  "M291 84h104v598H291Z",
  "M89 331h508v104H89Z",
].map(d => new Path2D(d));
function utn(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color = "#fff") {
  const s = size / 640;
  ctx.save(); ctx.translate(cx - 343 * s, cy - 383 * s); ctx.scale(s, s); ctx.fillStyle = color;
  UTN.forEach(p => ctx.fill(p)); ctx.restore();
}
const SHIELD = new Path2D("M10 .8 19 4v8.2c0 5.8-4 9.4-9 11C5 21.6 1 18 1 12.2V4Z");
function crest(ctx: CanvasRenderingContext2D, t: number, cx: number, cy: number, h: number) {
  const s = h / 24;
  ctx.save(); ctx.translate(cx - 10 * s, cy - 12 * s); ctx.scale(s, s);
  ctx.save(); ctx.clip(SHIELD);
  if (t === 0) { ctx.fillStyle = "#ffd400"; ctx.fillRect(0, 0, 20, 24); ctx.fillStyle = "#141414"; ctx.fillRect(0, 0, 20, 7); ctx.fillRect(8.6, 7, 2.8, 17); }
  else { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, 20, 24); ctx.fillStyle = "#75aadb"; [1.2, 7.4, 13.6].forEach(x => ctx.fillRect(x, 0, 3.6, 24)); }
  ctx.restore();
  ctx.lineWidth = .9; ctx.strokeStyle = "rgba(255,255,255,.6)"; ctx.stroke(SHIELD);
  ctx.restore();
}
function cardPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const r = w * .07, n = w * .13; // esquinas de arriba con muesca, como las cartas de la web
  ctx.beginPath();
  ctx.moveTo(x + n, y); ctx.lineTo(x + w - n, y);
  ctx.quadraticCurveTo(x + w - n * .2, y + n * .2, x + w, y + n);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + n); ctx.quadraticCurveTo(x + n * .2, y + n * .2, x + n, y);
  ctx.closePath();
}
/** Carta dorada del ganador: foto (o iniciales), posición y nombre. (cx, cy) es el centro. */
function goldCard(ctx: CanvasRenderingContext2D, p: { name: string; pos: string; photo: Pic | null }, cx: number, cy: number, w: number) {
  const h = w * 1.42, x = cx - w / 2, y = cy - h / 2;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.55)"; ctx.shadowBlur = w * .18; ctx.shadowOffsetY = w * .08;
  cardPath(ctx, x, y, w, h);
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, C.gold0); g.addColorStop(.48, C.gold1); g.addColorStop(1, C.gold2);
  ctx.fillStyle = g; ctx.fill(); ctx.restore();
  ctx.save(); cardPath(ctx, x, y, w, h); ctx.clip();
  // brillo diagonal
  const sh = ctx.createLinearGradient(x, y, x + w, y + h);
  sh.addColorStop(.3, "rgba(255,255,255,0)"); sh.addColorStop(.42, "rgba(255,255,255,.28)"); sh.addColorStop(.5, "rgba(255,255,255,0)");
  ctx.fillStyle = sh; ctx.fillRect(x, y, w, h);
  const px = x + w * .12, py = y + h * .1, pw = w * .76, ph = h * .58;
  if (p.photo) {
    ctx.save(); ctx.beginPath(); ctx.rect(px, py, pw, ph); ctx.clip(); cover(ctx, p.photo, px, py, pw, ph, .3);
    const fade = ctx.createLinearGradient(0, py + ph * .55, 0, py + ph);
    fade.addColorStop(0, "rgba(217,173,84,0)"); fade.addColorStop(1, "rgba(217,173,84,1)");
    ctx.fillStyle = fade; ctx.fillRect(px, py, pw, ph); ctx.restore();
  } else {
    font(ctx, `italic 900 ${w * .42}px ${DISPLAY}`); ctx.textAlign = "center"; ctx.fillStyle = "rgba(90,60,15,.35)";
    ctx.fillText(initials(p.name), cx + w * .08, py + ph * .66);
  }
  ctx.textAlign = "left"; ctx.fillStyle = "#3b2a08";
  font(ctx, `800 ${w * .1}px ${DISPLAY}`); ctx.fillText(p.pos, x + w * .1, y + h * .17);
  ctx.textAlign = "center";
  const s = fit(ctx, p.name, "italic 900", w * .17, DISPLAY, w * .84);
  font(ctx, `italic 900 ${s}px ${DISPLAY}`); ctx.fillText(p.name.toUpperCase(), cx, y + h * .83);
  ctx.fillStyle = "rgba(59,42,8,.45)"; ctx.fillRect(x + w * .3, y + h * .88, w * .4, Math.max(2, w * .008));
  ctx.restore();
  ctx.save(); cardPath(ctx, x, y, w, h); ctx.lineWidth = Math.max(2, w * .012); ctx.strokeStyle = "rgba(255,244,200,.75)"; ctx.stroke(); ctx.restore();
}

// ---------- Música ----------
function noiseBuffer(ac: AudioContext) {
  const b = ac.createBuffer(1, ac.sampleRate * 1.5, ac.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
/** Dónde baja la música de fondo: en cada clip (a `DUCK`) y en la canción del ganador (casi a cero). */
interface Duck { start: number; end: number; low: number }
function ducksFor(scenes: Scene[], song: boolean): Duck[] {
  return scenes.flatMap(x => x.kind === "clip" ? [{ start: x.start, end: x.start + x.dur, low: DUCK }]
    : x.kind === "team" && song ? [{ start: x.start, end: x.start + x.dur, low: SONG_DUCK }] : []);
}
/** Baja un volumen en cada tramo (sin cortarlo) y lo vuelve a subir al terminar. */
function duckUnder(gain: AudioParam, t0: number, ducks: Duck[], full: number) {
  for (const d of ducks) {
    gain.setTargetAtTime(full * d.low, t0 + d.start + .1, .2);
    gain.setTargetAtTime(full, t0 + d.end - .2, .2);
  }
}
/** Programa toda la música de una vez: bombo, platillos, acordes, subidas y golpes en cada ganador.
 *  Con `beat` en false (cuando hay una música cargada) quedan solo las subidas y los golpes. */
function scoreMusic(ac: AudioContext, out: AudioNode, t0: number, scenes: Scene[], total: number, ducks: Duck[], beat = true) {
  const noise = noiseBuffer(ac);
  // La música de fondo va por su propio canal: baja mientras pasa un clip pero no se corta nunca.
  const bed = ac.createGain(); bed.connect(out);
  duckUnder(bed.gain, t0, ducks, 1);
  const env = (g: GainNode, at: number, peak: number, attack: number, decay: number) => {
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(peak, at + attack); g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  };
  const kick = (at: number, v = 1) => {
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(140, at); o.frequency.exponentialRampToValueAtTime(42, at + .14);
    env(g, at, .9 * v, .004, .32); o.connect(g).connect(bed); o.start(at); o.stop(at + .4);
  };
  const hat = (at: number, v = .18) => {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noise; f.type = "highpass"; f.frequency.value = 7500; env(g, at, v, .002, .05);
    s.connect(f).connect(g).connect(bed); s.start(at, Math.random()); s.stop(at + .08);
  };
  const clap = (at: number) => {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noise; f.type = "bandpass"; f.frequency.value = 1800; f.Q.value = .8; env(g, at, .35, .003, .14);
    s.connect(f).connect(g).connect(bed); s.start(at, Math.random()); s.stop(at + .2);
  };
  const riser = (at: number, dur: number) => {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noise; s.loop = true; f.type = "bandpass"; f.Q.value = 4;
    f.frequency.setValueAtTime(300, at); f.frequency.exponentialRampToValueAtTime(5000, at + dur);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(.22, at + dur); g.gain.setValueAtTime(0.0001, at + dur + .01);
    s.connect(f).connect(g).connect(out); s.start(at); s.stop(at + dur + .05);
  };
  // el corte entre escenas: un barrido de ruido que sube hasta el corte y se apaga
  const whoosh = (at: number) => {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noise; s.loop = true; f.type = "bandpass"; f.Q.value = 1.6;
    f.frequency.setValueAtTime(300, at - TRANS); f.frequency.exponentialRampToValueAtTime(3600, at); f.frequency.exponentialRampToValueAtTime(500, at + TRANS);
    g.gain.setValueAtTime(0.0001, at - TRANS); g.gain.exponentialRampToValueAtTime(.3, at - .02); g.gain.exponentialRampToValueAtTime(0.0001, at + TRANS);
    s.connect(f).connect(g).connect(out); s.start(at - TRANS, Math.random()); s.stop(at + TRANS + .05);
  };
  const impact = (at: number, big = false) => {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = "sine"; o.frequency.setValueAtTime(big ? 90 : 75, at); o.frequency.exponentialRampToValueAtTime(28, at + .9);
    env(g, at, big ? 1 : .8, .005, big ? 1.6 : 1); o.connect(g).connect(out); o.start(at); o.stop(at + 1.8);
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), gn = ac.createGain();
    s.buffer = noise; f.type = "lowpass"; f.frequency.setValueAtTime(6000, at); f.frequency.exponentialRampToValueAtTime(300, at + .6);
    env(gn, at, .5, .002, .7); s.connect(f).connect(gn).connect(out); s.start(at); s.stop(at + .9);
    [1318.5, 1975.5, 2637].forEach((fr, i) => { // destello agudo
      const b = ac.createOscillator(), bg = ac.createGain(); b.type = "triangle"; b.frequency.value = fr;
      env(bg, at + i * .03, .06, .005, .9); b.connect(bg).connect(out); b.start(at); b.stop(at + 1.2);
    });
  };
  const lead = scenes.find(s => s.kind === "lead")!, fin = scenes.find(s => s.kind === "finale")!;
  if (beat) {
  // Acordes de fondo: La menor, Fa, Do, Sol (un acorde cada 4 pulsos)
  const chords = [[220, 261.63, 329.63], [174.61, 220, 261.63], [261.63, 329.63, 392], [196, 246.94, 293.66]];
  const pad = ac.createGain(), lp = ac.createBiquadFilter();
  lp.type = "lowpass"; lp.frequency.value = 1100; lp.Q.value = .7;
  pad.gain.setValueAtTime(0.0001, t0); pad.gain.exponentialRampToValueAtTime(.09, t0 + 2.4);
  pad.gain.setValueAtTime(.09, t0 + total - 2); pad.gain.exponentialRampToValueAtTime(0.0001, t0 + total);
  pad.connect(lp).connect(bed);
  const bar = 4 * BEAT, bars = Math.ceil(total / bar);
  [0, 1, 2].forEach(v => [-5, 5].forEach(det => {
    const o = ac.createOscillator(); o.type = "sawtooth"; o.detune.value = det;
    for (let b = 0; b < bars; b++) o.frequency.setValueAtTime(chords[b % 4][v], t0 + b * bar);
    o.connect(pad); o.start(t0); o.stop(t0 + total + .1);
  }));
  const bass = ac.createOscillator(), bg = ac.createGain();
  bass.type = "triangle"; bg.gain.value = 0; bass.connect(bg).connect(bed);
  for (let b = 0; b < bars; b++) bass.frequency.setValueAtTime(chords[b % 4][0] / 2, t0 + b * bar);
  bass.start(t0); bass.stop(t0 + total + .1);
  // Ritmo
  const beats = Math.floor(total / BEAT);
  for (let i = 0; i < beats; i++) {
    const at = t0 + i * BEAT, tt = i * BEAT;
    if (tt >= fin.start + 6 * BEAT) break;
    if (tt < INTRO) { if (i % 2 === 0) kick(at, .55); continue; }
    kick(at); hat(at + BEAT / 2);
    if (i % 2 === 1) clap(at);
    if (tt >= lead.start) { hat(at + BEAT / 4, .08); hat(at + 3 * BEAT / 4, .08); }
    bg.gain.setValueAtTime(.16, at); bg.gain.exponentialRampToValueAtTime(.02, at + BEAT * .9);
  }
  }
  impact(t0 + INTRO * .18, true);
  impact(t0 + INTRO);
  riser(t0 + lead.start, lead.dur);
  scenes.slice(1).forEach(s => whoosh(t0 + s.start));
  for (const s of scenes) {
    if (s.kind === "clip") impact(t0 + s.start + CLIP_REVEAL);
    if (s.kind === "team") impact(t0 + s.start + TRANS + .25, true);
    if (s.kind === "award") { riser(t0 + s.start, REVEAL - .02); impact(t0 + s.start + REVEAL); }
    if (s.kind === "crown") { riser(t0 + s.start + .2, CROWN_REVEAL - .22); impact(t0 + s.start + CROWN_REVEAL, true); }
  }
  impact(t0 + fin.start, true);
}

// ---------- Dibujo ----------
interface Assets { edition: Pic | null; editionBlur: HTMLCanvasElement | null; team: Pic | null; teamBlur: HTMLCanvasElement | null; grain: HTMLCanvasElement; photos: Map<string, Pic | null>; blurs: Map<string, HTMLCanvasElement> }
interface Who { name: string; pos: string; photo: Pic | null; team: string; key: string }

function background(ctx: CanvasRenderingContext2D, a: Assets, t: number, blur: HTMLCanvasElement | null = null, blurAlpha = 0) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, C.bg1); g.addColorStop(.55, "#0a1d17"); g.addColorStop(1, C.bg0);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  if (blur && blurAlpha > 0) {
    ctx.save(); ctx.globalAlpha = blurAlpha * .55; ctx.drawImage(blur, -40, -40, W + 80, H + 80); ctx.restore();
    const v = ctx.createLinearGradient(0, 0, 0, H); v.addColorStop(0, "rgba(6,18,14,.55)"); v.addColorStop(1, "rgba(5,13,10,.92)");
    ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  }
  // franjas del pasto cortado
  ctx.fillStyle = "rgba(255,255,255,.022)";
  for (let x = 0; x < W; x += 180) ctx.fillRect(x, 0, 90, H);
  // luces del estadio, con un leve titileo
  [[0, -60], [W, -60]].forEach(([lx, ly], i) => {
    const fl = .1 + .02 * Math.sin(t * 7 + i * 2);
    const r = ctx.createRadialGradient(lx, ly, 0, lx, ly, 1100);
    r.addColorStop(0, `rgba(214,255,236,${fl + .06})`); r.addColorStop(1, "rgba(214,255,236,0)");
    ctx.fillStyle = r; ctx.fillRect(0, 0, W, H);
  });
}
function finish(ctx: CanvasRenderingContext2D, a: Assets, t: number) {
  const f = Math.floor(t * FPS);
  ctx.save(); ctx.globalCompositeOperation = "overlay"; ctx.globalAlpha = .9;
  const pat = ctx.createPattern(a.grain, "repeat")!; ctx.translate((f * 37) % 256, (f * 61) % 256);
  ctx.fillStyle = pat; ctx.fillRect(-256, -256, W + 512, H + 512); ctx.restore();
  const v = ctx.createRadialGradient(W / 2, H / 2, H * .35, W / 2, H / 2, H * .75);
  v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,.5)");
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
}
function flash(ctx: CanvasRenderingContext2D, alpha: number, color = "255,255,255") {
  if (alpha <= 0) return; ctx.fillStyle = `rgba(${color},${alpha})`; ctx.fillRect(0, 0, W, H);
}
function brandTop(ctx: CanvasRenderingContext2D, alpha: number) {
  ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = "rgba(255,255,255,.75)";
  font(ctx, `500 26px ${AW}`); spaced(ctx, `${AWARDS_NAME.toUpperCase()} 2026`, W / 2, 120, 9);
  ctx.restore();
}

function drawIntro(ctx: CanvasRenderingContext2D, a: Assets, u: number) {
  background(ctx, a, u);
  if (a.edition) {
    const z = 1.1 - .08 * outCubic(u / INTRO), ph = 1300;
    ctx.save(); ctx.globalAlpha = prog(u, 0, .8);
    const w = W * z, h = ph * z; cover(ctx, a.edition, (W - w) / 2, 60 - (h - ph) / 2, w, h, .45);
    ctx.restore();
    const g = ctx.createLinearGradient(0, 760, 0, 1400); g.addColorStop(0, "rgba(10,29,23,0)"); g.addColorStop(1, "rgba(10,29,23,1)");
    ctx.fillStyle = g; ctx.fillRect(0, 700, W, 760);
    const top = ctx.createLinearGradient(0, 0, 0, 300); top.addColorStop(0, "rgba(5,13,10,.85)"); top.addColorStop(1, "rgba(5,13,10,0)");
    ctx.fillStyle = top; ctx.fillRect(0, 0, W, 300);
  }
  const m = outBack(prog(u, .5, 1.2));
  ctx.save(); ctx.globalAlpha = prog(u, .5, .9); utn(ctx, W / 2, 1250, 120 * m); ctx.restore();
  ctx.fillStyle = "#fff"; ctx.textAlign = "center";
  const k1 = outCubic(prog(u, .9, 1.9));
  ctx.save(); ctx.globalAlpha = k1;
  font(ctx, `300 34px ${AW}`); spaced(ctx, "LOS PREMIOS DEL PARTIDO", W / 2, 1390, 14);
  font(ctx, `800 118px ${AW}`); spaced(ctx, "CENTENARIO", W / 2, 1530, 6 + 40 * (1 - k1));
  ctx.restore();
  const k2 = outCubic(prog(u, 1.25, 2.2));
  ctx.save(); ctx.globalAlpha = k2; font(ctx, `800 118px ${AW}`); spaced(ctx, "AWARDS", W / 2, 1660, 10 + 50 * (1 - k2)); ctx.restore();
  const k3 = outCubic(prog(u, 1.7, 2.6));
  ctx.save(); ctx.globalAlpha = k3; ctx.fillStyle = C.lime; font(ctx, `300 54px ${AW}`); spaced(ctx, "2026", W / 2, 1760, 46); ctx.restore();
  ctx.save(); ctx.globalAlpha = prog(u, 2.2, 2.9) * .8; ctx.fillStyle = "#fff"; font(ctx, `500 26px ${AW}`);
  spaced(ctx, "EDICIÓN 2026 · ESTADIO CENTENARIO", W / 2, 1840, 6); ctx.restore();
  flash(ctx, (1 - prog(u, 0, .35)) * .9, "0,0,0");
}

function drawScores(ctx: CanvasRenderingContext2D, a: Assets, u: number) {
  background(ctx, a, u, a.editionBlur, .7);
  brandTop(ctx, prog(u, 0, .4));
  ctx.textAlign = "left"; ctx.fillStyle = "#fff";
  const k = outCubic(prog(u, 0, .6));
  font(ctx, `italic 900 170px ${DISPLAY}`); ctx.fillText("RESULTADOS", 80 - 120 * (1 - k), 360);
  ctx.fillStyle = C.lime; ctx.fillRect(84, 395, 260 * k, 8);
  // Partido 1 al 100%, Partido 2 al 60%
  MATCHES.forEach((m, i) => {
    const z = i === 0 ? 1 : .6, top = i === 0 ? 520 : 1270, start = .35 + i * .5;
    const p = outCubic(prog(u, start, start + .6)); if (p <= 0) return;
    const bw = 920 * z, bh = 560 * z, x = (W - bw) / 2;
    ctx.save(); ctx.globalAlpha = p; ctx.translate(0, 80 * (1 - p));
    ctx.fillStyle = i === 0 ? "rgba(12,39,25,.92)" : "rgba(11,37,24,.85)"; ctx.fillRect(x, top, bw, bh);
    ctx.strokeStyle = i === 0 ? "rgba(198,242,78,.55)" : "rgba(255,255,255,.14)"; ctx.lineWidth = 3; ctx.strokeRect(x, top, bw, bh);
    ctx.fillStyle = "rgba(0,0,0,.25)"; ctx.fillRect(x, top, bw, 90 * z);
    ctx.fillStyle = "#fff"; ctx.textAlign = "left"; font(ctx, `800 ${46 * z}px ${DISPLAY}`); ctx.fillText(`PARTIDO ${m.n}`, x + 40 * z, top + 60 * z);
    const cy = top + 250 * z;
    [0, 1].forEach(t => {
      const cx = W / 2 + (t ? 1 : -1) * 300 * z;
      crest(ctx, t, cx, cy - 20 * z, 130 * z);
      ctx.textAlign = "center"; ctx.fillStyle = winnerOf(m) === t ? "#fff" : "rgba(255,255,255,.6)";
      font(ctx, `800 ${50 * z}px ${DISPLAY}`); ctx.fillText(TEAM_NAMES[t].toUpperCase(), cx, cy + 100 * z);
      ctx.fillStyle = "rgba(255,255,255,.45)"; font(ctx, `500 ${26 * z}px ${AW}`); ctx.fillText(KITS[t].name, cx, cy + 140 * z);
    });
    const roll = prog(u, start + .2, start + 1.1), sc = m.s.map(v => Math.round(v * outCubic(roll)));
    ctx.fillStyle = "#fff"; font(ctx, `italic 900 ${200 * z}px ${DISPLAY}`); ctx.textAlign = "center";
    ctx.fillText(`${sc[0]}-${sc[1]}`, W / 2, cy + 70 * z);
    const w = winnerOf(m);
    ctx.fillStyle = "rgba(0,0,0,.2)"; ctx.fillRect(x, top + bh - 90 * z, bw, 90 * z);
    ctx.textAlign = "left"; ctx.fillStyle = C.lime; font(ctx, `600 ${32 * z}px ${AW}`);
    ctx.fillText(w === null ? "Empate" : `Ganó ${winnerName(w)}`, x + 40 * z, top + bh - 34 * z);
    if (m.note) { ctx.textAlign = "center"; ctx.fillStyle = C.amber; font(ctx, `600 28px ${AW}`); ctx.fillText(m.note, W / 2, top + bh + 56); }
    ctx.restore();
  });
  flash(ctx, (1 - prog(u, 0, .25)) * .8);
}

/** El ganador del partido 1: la foto del plantel, el resultado y, si se cargó, su canción sonando. */
function drawTeam(ctx: CanvasRenderingContext2D, a: Assets, u: number, dur: number) {
  const m = MATCHES[0], w = winnerOf(m);
  background(ctx, a, u, a.teamBlur ?? a.editionBlur, .9);
  ctx.fillStyle = "rgba(5,13,10,.5)"; ctx.fillRect(0, 0, W, H);
  brandTop(ctx, 1);
  const r = TRANS + .1, k = outCubic(prog(u, r, r + .5));
  ctx.textAlign = "center";
  ctx.save(); ctx.globalAlpha = k; ctx.fillStyle = C.lime; font(ctx, `600 40px ${AW}`); spaced(ctx, `PARTIDO ${m.n}`, W / 2, 250, 22); ctx.restore();
  ctx.save(); ctx.globalAlpha = outCubic(prog(u, r + .1, r + .6)); ctx.fillStyle = "#fff"; font(ctx, `500 44px ${AW}`);
  spaced(ctx, w === null ? "TERMINÓ" : "GANÓ EL", W / 2, 345, 14); ctx.restore();
  const title = w === null ? "EMPATE" : TEAM_NAMES[w].toUpperCase(), ts = fit(ctx, title, "italic 900", 230, DISPLAY, 980), tk = outBack(prog(u, r + .15, r + .65));
  ctx.save(); ctx.translate(W / 2, 560); ctx.scale(tk, tk); ctx.fillStyle = "#fff"; ctx.shadowColor = "rgba(0,0,0,.5)"; ctx.shadowBlur = 40;
  font(ctx, `italic 900 ${ts}px ${DISPLAY}`); ctx.fillText(title, 0, 0); ctx.restore();
  // la foto del plantel, a lo ancho, con un zoom lento
  const top = 650, ph = 740, z = 1 + .05 * prog(u, 0, dur); // poco zoom: que no se corten los de las puntas
  ctx.save(); ctx.beginPath(); ctx.rect(0, top, W, ph); ctx.clip(); ctx.fillStyle = "#000"; ctx.fillRect(0, top, W, ph);
  if (a.team) { ctx.translate(W / 2, top + ph / 2); ctx.scale(z, z); cover(ctx, a.team, -W / 2, -ph / 2, W, ph, .55); }
  ctx.restore();
  const lk = outCubic(prog(u, 0, .5)); ctx.fillStyle = C.lime; ctx.fillRect(0, top - 8, W * lk, 8); ctx.fillRect(W * (1 - lk), top + ph, W * lk, 8);
  if (w !== null) {
    ctx.save(); ctx.globalAlpha = outCubic(prog(u, r + .4, r + .9)); ctx.fillStyle = "rgba(255,255,255,.8)"; font(ctx, `600 34px ${AW}`);
    spaced(ctx, `CON LA CAMISETA ${w === 1 ? "DE " : ""}${KITS[w].name.toUpperCase()}`, W / 2, top + ph + 80, 10); ctx.restore();
  }
  // el resultado, con los escudos
  const sk = outCubic(prog(u, r + .3, r + .9)), cy = 1700, roll = prog(u, r + .4, r + 1.3), sc = m.s.map(v => Math.round(v * outCubic(roll)));
  ctx.save(); ctx.globalAlpha = sk; ctx.translate(0, 60 * (1 - sk));
  [0, 1].forEach(t => {
    const cx = W / 2 + (t ? 1 : -1) * 330;
    ctx.save(); ctx.globalAlpha = sk * (w === null || w === t ? 1 : .45); crest(ctx, t, cx, cy - 40, 150);
    ctx.fillStyle = "#fff"; font(ctx, `800 40px ${DISPLAY}`); ctx.fillText(TEAM_NAMES[t].toUpperCase(), cx, cy + 90); ctx.restore();
  });
  ctx.fillStyle = "#fff"; font(ctx, `italic 900 210px ${DISPLAY}`); ctx.fillText(`${sc[0]}-${sc[1]}`, W / 2, cy + 40);
  ctx.restore();
  confetti(ctx, 41, u - r - .25);
  flash(ctx, Math.max(0, 1 - (u - r - .25) / .2) * (u >= r + .25 ? .5 : 0));
}

function drawLead(ctx: CanvasRenderingContext2D, a: Assets, u: number, count: number, voters: number) {
  background(ctx, a, u, a.editionBlur, .35);
  const p = outCubic(prog(u, 0, .7)), q = outBack(prog(u, .7, 1.3));
  ctx.textAlign = "center"; ctx.fillStyle = "#fff";
  ctx.save(); ctx.globalAlpha = p; font(ctx, `300 76px ${AW}`); spaced(ctx, "Y LOS", W / 2, 820, 30);
  spaced(ctx, "GANADORES", W / 2, 930, 30); ctx.restore();
  ctx.save(); ctx.globalAlpha = clamp(q); ctx.translate(W / 2, 1110); ctx.scale(.6 + .4 * q, .6 + .4 * q);
  ctx.fillStyle = C.lime; font(ctx, `italic 900 230px ${DISPLAY}`); ctx.fillText("SON...", 0, 0); ctx.restore();
  ctx.save(); ctx.globalAlpha = prog(u, 1.1, 1.6) * .8; ctx.fillStyle = "#fff"; font(ctx, `500 30px ${AW}`);
  const line = voters ? `${count} CATEGORÍAS · ${voters} ${voters === 1 ? "VOTANTE" : "VOTANTES"}` : `${count} CATEGORÍAS`;
  spaced(ctx, line, W / 2, 1250, 8); ctx.restore();
  // la luz que barre la pantalla
  const sx = -400 + (W + 800) * inOut(prog(u, .2, LEAD));
  const g = ctx.createLinearGradient(sx - 200, 0, sx + 200, 0);
  g.addColorStop(0, "rgba(198,242,78,0)"); g.addColorStop(.5, "rgba(198,242,78,.14)"); g.addColorStop(1, "rgba(198,242,78,0)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}

function confetti(ctx: CanvasRenderingContext2D, seed: number, t: number) {
  if (t <= 0) return;
  const colors = [C.lime, "#ffffff", C.gold1, C.teal];
  for (let i = 0; i < 90; i++) {
    const r1 = rand(seed * 131 + i), r2 = rand(seed * 71 + i * 3), r3 = rand(seed * 17 + i * 7);
    const ang = -Math.PI / 2 + (r1 - .5) * 2.4, sp = 900 + r2 * 1100;
    const x = W / 2 + Math.cos(ang) * sp * t, y = 900 + Math.sin(ang) * sp * t + 1300 * t * t;
    if (y > H + 40) continue;
    ctx.save(); ctx.translate(x, y); ctx.rotate(r3 * 6 + t * (4 + r1 * 8));
    ctx.globalAlpha = clamp(1.6 - t); ctx.fillStyle = colors[i % 4];
    ctx.fillRect(-9, -5, 18 + r2 * 10, 10); ctx.restore();
  }
}
function rays(ctx: CanvasRenderingContext2D, cx: number, cy: number, t: number, alpha: number) {
  if (alpha <= 0) return;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * .25); ctx.globalAlpha = alpha;
  for (let i = 0; i < 14; i++) {
    ctx.rotate(Math.PI * 2 / 14);
    const g = ctx.createLinearGradient(0, 0, 0, -1100); g.addColorStop(0, "rgba(198,242,78,.22)"); g.addColorStop(1, "rgba(198,242,78,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-70, -1100); ctx.lineTo(70, -1100); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 560);
  glow.addColorStop(0, `rgba(198,242,78,${.28 * alpha})`); glow.addColorStop(1, "rgba(198,242,78,0)");
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
}

/** El ganador: rayos, cartas doradas, nombre, una línea abajo y el cartelito lima. */
function drawReveal(ctx: CanvasRenderingContext2D, u: number, at: number, end: number, people: Who[], sub: string, chip: string, seed: number) {
  const r = prog(u, at, at + .55), cy = 1060;
  rays(ctx, W / 2, cy, u, prog(u, at, at + .3) * (1 - prog(u, end - .3, end)));
  if (people.length) {
    const many = people.length > 1, shown = people.slice(0, 3), cw = many ? (shown.length === 2 ? 360 : 290) : 500;
    shown.forEach((p, i) => {
      const off = (i - (shown.length - 1) / 2) * (cw + 30), d = outBack(prog(u, at + i * .08, at + .55 + i * .08));
      if (d <= 0) return;
      ctx.save(); ctx.translate(W / 2 + off, cy); ctx.rotate((-3 + i * 3) * Math.PI / 180 * (2 - d)); ctx.scale(.4 + .6 * d, .4 + .6 * d);
      goldCard(ctx, p, 0, 0, cw); ctx.restore();
    });
    const np = outCubic(prog(u, at + .25, at + .7)), name = shown.map(p => p.name).join(" Y ").toUpperCase();
    ctx.save(); ctx.globalAlpha = np; ctx.translate(0, 60 * (1 - np)); ctx.textAlign = "center"; ctx.fillStyle = "#fff";
    const s = fit(ctx, name, "italic 900", 150, DISPLAY, 960);
    font(ctx, `italic 900 ${s}px ${DISPLAY}`); ctx.fillText(name, W / 2, 1600);
    ctx.fillStyle = "rgba(255,255,255,.65)";
    const f = fitSpaced(ctx, sub, "500", 30, AW, 6, 960); spaced(ctx, sub, W / 2, 1660, f.gap);
    ctx.restore();
    const vp = outBack(prog(u, at + .45, at + .8));
    if (vp > 0) {
      font(ctx, `800 34px ${AW}`); const tw = spacedWidth(ctx, chip, 6) + 60;
      ctx.save(); ctx.translate(W / 2, 1740); ctx.scale(vp, vp); ctx.fillStyle = C.lime; ctx.fillRect(-tw / 2, -40, tw, 64);
      ctx.fillStyle = C.ink; spaced(ctx, chip, 0, 5, 6); ctx.restore();
    }
  } else {
    const d = outCubic(r); ctx.save(); ctx.globalAlpha = d * .25; utn(ctx, W / 2, cy, 380); ctx.restore();
    ctx.save(); ctx.globalAlpha = d; ctx.fillStyle = "#fff"; ctx.textAlign = "center";
    font(ctx, `italic 900 150px ${DISPLAY}`); ctx.fillText("DESIERTO", W / 2, 1600);
    font(ctx, `500 30px ${AW}`); ctx.fillStyle = "rgba(255,255,255,.65)"; spaced(ctx, "SIN VOTOS", W / 2, 1660, 8); ctx.restore();
  }
  confetti(ctx, seed, u - at);
  flash(ctx, Math.max(0, 1 - (u - at) / .22) * (u >= at ? .85 : 0));
}

function drawAward(ctx: CanvasRenderingContext2D, a: Assets, u: number, k: number, n: number, win: Winner, people: Who[]) {
  const lead = people[0], blur = lead ? a.blurs.get(lead.key) ?? a.editionBlur : a.editionBlur;
  background(ctx, a, u, blur ?? null, prog(u, REVEAL, REVEAL + .4));
  brandTop(ctx, 1);
  // número de categoría
  ctx.fillStyle = "rgba(255,255,255,.8)"; font(ctx, `300 34px ${AW}`); ctx.textAlign = "center";
  spaced(ctx, `${String(k + 1).padStart(2, "0")} / ${n}`, W / 2, 230, 10);
  // título de la categoría
  const tp = outCubic(prog(u, .05, .45)), sc = 1.25 - .25 * tp;
  font(ctx, `300 78px ${AW}`);
  const lines = wrapSpaced(ctx, win.award.title.toUpperCase(), 940, 26);
  ctx.save(); ctx.globalAlpha = tp; ctx.translate(W / 2, 360); ctx.scale(sc, sc); ctx.fillStyle = "#fff";
  lines.forEach((l, i) => spaced(ctx, l, 0, i * 100 - (lines.length - 1) * 30, 26));
  ctx.restore();
  ctx.fillStyle = C.lime; ctx.fillRect(W / 2 - 60 * tp, 360 + lines.length * 70 + 10, 120 * tp, 6);
  // el ganador
  const label = `${win.votes} ${win.votes === 1 ? "VOTO" : "VOTOS"}`;
  drawReveal(ctx, u, REVEAL, AWARD, people, people.length > 1 ? "EMPATE" : lead?.team ?? "", label, k + 1);
  // barrido de salida
  const out = prog(u, AWARD - .18, AWARD);
  if (out > 0) { ctx.fillStyle = C.lime; ctx.fillRect(0, H * (1 - out), W, H * out * .08); }
}

/** Un fondo borroso del clip, sin crear canvas en cada cuadro. */
let soft: HTMLCanvasElement | null = null;
function softFrame(v: HTMLVideoElement) {
  if (!soft) { soft = document.createElement("canvas"); soft.width = 45; soft.height = 80; }
  const s = soft.getContext("2d")!; s.imageSmoothingQuality = "high"; cover(s, v, 0, 0, soft.width, soft.height, .5);
  return soft;
}
/** Categoría con clip: arriba "CATEGORÍA" y el nombre, al medio el clip entero (sin recortar) y,
 *  mientras pasa, abajo el ganador con su carta. Dura lo que el clip. */
function drawClipAward(ctx: CanvasRenderingContext2D, a: Assets, u: number, dur: number, k: number, n: number, win: Winner, people: Who[], v: HTMLVideoElement | null) {
  const ready = !!v && v.readyState >= 2 && v.videoWidth > 0;
  background(ctx, a, u, a.editionBlur, .25);
  if (ready) {
    ctx.save(); ctx.globalAlpha = .8; ctx.imageSmoothingQuality = "high"; ctx.drawImage(softFrame(v!), 0, 0, W, H); ctx.restore();
    ctx.fillStyle = "rgba(5,13,10,.55)"; ctx.fillRect(0, 0, W, H);
  }
  // el clip, entero, en el medio
  const top = 330, bottom = 1470, boxH = bottom - top;
  let cw = boxH * 9 / 16, ch = boxH;
  if (ready) { const r = v!.videoWidth / v!.videoHeight; if (W / boxH > r) { ch = boxH; cw = ch * r; } else { cw = W - 40; ch = cw / r; } }
  const cy = top + boxH / 2, cp = outCubic(prog(u, 0, .4)), z = .94 + .06 * cp;
  ctx.save(); ctx.translate(W / 2, cy); ctx.scale(z, z);
  ctx.shadowColor = "rgba(0,0,0,.6)"; ctx.shadowBlur = 50; ctx.fillStyle = "#000"; ctx.fillRect(-cw / 2, -ch / 2, cw, ch); ctx.shadowBlur = 0;
  if (ready) { ctx.imageSmoothingQuality = "high"; ctx.drawImage(v!, -cw / 2, -ch / 2, cw, ch); }
  ctx.strokeStyle = C.lime; ctx.lineWidth = 6; ctx.strokeRect(-cw / 2 - 3, -ch / 2 - 3, cw + 6, ch + 6);
  ctx.restore();
  // cuánto le queda al clip
  ctx.fillStyle = "rgba(255,255,255,.18)"; ctx.fillRect((W - cw) / 2, cy + ch / 2 + 14, cw, 6);
  ctx.fillStyle = C.lime; ctx.fillRect((W - cw) / 2, cy + ch / 2 + 14, cw * clamp((u - TRANS) / (dur - 2 * TRANS)), 6);
  // arriba: número, CATEGORÍA y el nombre
  const tp = outCubic(prog(u, .05, .45));
  ctx.save(); ctx.globalAlpha = .75; ctx.fillStyle = "#fff"; font(ctx, `500 24px ${AW}`);
  spaced(ctx, `${AWARDS_NAME.toUpperCase()} 2026 · ${String(k + 1).padStart(2, "0")} / ${n}`, W / 2, 78, 7); ctx.restore();
  ctx.save(); ctx.globalAlpha = tp; ctx.fillStyle = C.lime; font(ctx, `600 34px ${AW}`); spaced(ctx, "CATEGORÍA", W / 2, 158, 20); ctx.restore();
  const title = win.award.title.toUpperCase(), ts = fit(ctx, title, "italic 900", 130, DISPLAY, 1000);
  ctx.save(); ctx.globalAlpha = tp; ctx.translate(-90 * (1 - tp), 0); ctx.fillStyle = "#fff"; ctx.textAlign = "center";
  ctx.shadowColor = "rgba(0,0,0,.5)"; ctx.shadowBlur = 30;
  font(ctx, `italic 900 ${ts}px ${DISPLAY}`); ctx.fillText(title, W / 2, 190 + ts * .8); ctx.restore();
  // abajo: el ganador, sobre una franja oscura
  const shade = ctx.createLinearGradient(0, 1400, 0, 1560);
  shade.addColorStop(0, "rgba(5,13,10,0)"); shade.addColorStop(1, "rgba(5,13,10,.94)");
  ctx.fillStyle = shade; ctx.fillRect(0, 1400, W, 160); ctx.fillStyle = "rgba(5,13,10,.94)"; ctx.fillRect(0, 1560, W, H - 1560);
  const x0 = 400, maxW = W - x0 - 50;
  if (people.length) {
    const shown = people.slice(0, 3), many = shown.length > 1, cardW = many ? 190 : 250;
    shown.forEach((p, i) => {
      const d = outBack(prog(u, CLIP_REVEAL + i * .08, CLIP_REVEAL + .5 + i * .08));
      if (d <= 0) return;
      ctx.save(); ctx.translate(210 + (i - (shown.length - 1) / 2) * 80, 1660 + 140 * (1 - d));
      ctx.rotate((many ? -7 + i * 7 * (2 / Math.max(1, shown.length - 1)) : -3) * Math.PI / 180); ctx.scale(.5 + .5 * d, .5 + .5 * d);
      goldCard(ctx, p, 0, 0, cardW); ctx.restore();
    });
    const np = outCubic(prog(u, CLIP_REVEAL + .15, CLIP_REVEAL + .6));
    ctx.save(); ctx.globalAlpha = np; ctx.translate(70 * (1 - np), 0); ctx.textAlign = "left";
    ctx.fillStyle = C.lime; font(ctx, `600 30px ${AW}`); spaced(ctx, many ? "EMPATE" : "GANADOR", x0, 1585, 12, "left");
    const name = shown.map(p => p.name).join(" Y ").toUpperCase(), s = fit(ctx, name, "italic 900", 120, DISPLAY, maxW);
    ctx.fillStyle = "#fff"; font(ctx, `italic 900 ${s}px ${DISPLAY}`); ctx.fillText(name, x0, 1590 + s * .85);
    if (!many) { ctx.fillStyle = "rgba(255,255,255,.65)"; const f = fitSpaced(ctx, people[0].team, "500", 28, AW, 6, maxW); spaced(ctx, people[0].team, x0, 1730, f.gap, "left"); }
    ctx.restore();
    const vp = outBack(prog(u, CLIP_REVEAL + .4, CLIP_REVEAL + .75));
    if (vp > 0) {
      const label = `${win.votes} ${win.votes === 1 ? "VOTO" : "VOTOS"}${many ? " CADA UNO" : ""}`;
      font(ctx, `800 30px ${AW}`); const tw = spacedWidth(ctx, label, 5) + 44;
      ctx.save(); ctx.translate(x0, 1800); ctx.scale(vp, vp); ctx.fillStyle = C.lime; ctx.fillRect(0, -38, tw, 56);
      ctx.fillStyle = C.ink; spaced(ctx, label, 22, 2, 5, "left"); ctx.restore();
    }
  } else {
    const d = outCubic(prog(u, CLIP_REVEAL, CLIP_REVEAL + .5));
    ctx.save(); ctx.globalAlpha = d; ctx.fillStyle = "#fff"; ctx.textAlign = "center";
    font(ctx, `italic 900 120px ${DISPLAY}`); ctx.fillText("DESIERTO", W / 2, 1720);
    font(ctx, `500 28px ${AW}`); ctx.fillStyle = "rgba(255,255,255,.65)"; spaced(ctx, "SIN VOTOS", W / 2, 1780, 8); ctx.restore();
  }
  confetti(ctx, k + 1, u - CLIP_REVEAL);
  flash(ctx, Math.max(0, 1 - (u - CLIP_REVEAL) / .2) * (u >= CLIP_REVEAL ? .45 : 0));
}

// ---------- Transiciones ----------
/** Cada corte entre escenas lleva una transición; se van turnando. */
type Trans = "stripes" | "glitch" | "iris" | "whip" | "shutter" | "zoom";
const TRANS_KINDS: Trans[] = ["stripes", "glitch", "iris", "whip", "shutter", "zoom"];
interface TransLabel { big: string; small: string }
let tbuf: HTMLCanvasElement | null = null;
/** Una copia del cuadro ya dibujado, para moverlo, agrandarlo o romperlo. */
function snapshot(ctx: CanvasRenderingContext2D) {
  if (!tbuf) { tbuf = document.createElement("canvas"); tbuf.width = W; tbuf.height = H; }
  const b = tbuf.getContext("2d")!; b.clearRect(0, 0, W, H); b.drawImage(ctx.canvas, 0, 0);
  return tbuf;
}
/** El número y el nombre de la categoría que viene, impresos en lo que tapa la pantalla. */
function transLabel(ctx: CanvasRenderingContext2D, label: TransLabel | null) {
  if (!label) return;
  ctx.textAlign = "center"; ctx.fillStyle = C.lime;
  if (label.big) { font(ctx, `italic 900 460px ${DISPLAY}`); ctx.fillText(label.big, W / 2 - 10, H / 2 + 150); }
  ctx.fillStyle = "#fff"; const f = fitSpaced(ctx, label.small, "600", 44, AW, 12, W - 140);
  spaced(ctx, label.small, W / 2, H / 2 + (label.big ? 290 : 15), f.gap);
}
/** `p` va de -1 a 0 en la escena que se va (tapa) y de 0 a 1 en la que llega (destapa). */
function transition(ctx: CanvasRenderingContext2D, kind: Trans, p: number, label: TransLabel | null, frame: number) {
  const closing = p < 0, q = closing ? p + 1 : p, e = 1 - Math.abs(p); // e: 1 justo en el corte
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  if (kind === "stripes") {
    // tres franjas en diagonal (lima, blanca y oscura) cruzan de izquierda a derecha
    const cols = [C.lime, "#fff", C.bg0], skew = 520, n = cols.length;
    cols.forEach((col, i) => {
      const d = (closing ? i : n - 1 - i) * .14, k = inOut(clamp((q - d) / (1 - .28)));
      const L = closing ? -40 : k * (W + skew), R = closing ? k * (W + skew + 40) : W + skew + 40;
      if (R <= L) return;
      ctx.beginPath(); ctx.moveTo(L, 0); ctx.lineTo(R, 0); ctx.lineTo(R - skew, H); ctx.lineTo(L - skew, H); ctx.closePath();
      ctx.fillStyle = col; ctx.fill();
      if (i === n - 1) { ctx.save(); ctx.clip(); transLabel(ctx, label); ctx.restore(); }
    });
  } else if (kind === "iris") {
    // un círculo lima y uno oscuro crecen desde el centro; al destapar se abre un agujero con borde lima
    const R = Math.hypot(W, H) / 2 + 20, cx = W / 2, cy = H / 2;
    if (closing) {
      const r1 = R * inOut(clamp(q / .75)), r2 = R * inOut(clamp((q - .22) / .78));
      ctx.fillStyle = C.lime; ctx.beginPath(); ctx.arc(cx, cy, r1, 0, Math.PI * 2); ctx.fill();
      if (r2 > 0) { ctx.beginPath(); ctx.arc(cx, cy, r2, 0, Math.PI * 2); ctx.fillStyle = C.bg0; ctx.fill(); ctx.save(); ctx.clip(); transLabel(ctx, label); ctx.restore(); }
    } else {
      const rh = R * inOut(clamp(q / .85)), ring = 46 * (1 - q);
      ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.arc(cx, cy, rh + ring, 0, Math.PI * 2, true);
      ctx.fillStyle = C.bg0; ctx.fill("evenodd"); ctx.save(); ctx.clip("evenodd"); transLabel(ctx, label); ctx.restore();
      if (ring > 1) { ctx.beginPath(); ctx.arc(cx, cy, rh + ring / 2, 0, Math.PI * 2); ctx.lineWidth = ring; ctx.strokeStyle = C.lime; ctx.stroke(); }
    }
  } else if (kind === "shutter") {
    // persianas horizontales que se cierran desde el medio hacia afuera y se abren igual
    const n = 10, h = H / n, path = new Path2D();
    for (let i = 0; i < n; i++) {
      const d = Math.abs(i - (n - 1) / 2) / n * .5, k = inOut(clamp((q - d) / .75)), f = closing ? k : 1 - k;
      if (f <= 0) continue;
      const y = i * h + h / 2, hh = h * f + 1;
      path.rect(0, y - hh / 2, W, hh);
      ctx.fillStyle = C.lime; ctx.fillRect(0, y - hh / 2 - 5, W, hh + 10);
    }
    ctx.fillStyle = C.bg0; ctx.fill(path); ctx.save(); ctx.clip(path); transLabel(ctx, label); ctx.restore();
  } else if (kind === "glitch") {
    // la imagen se rompe en tiras corridas, con colores separados y un destello en el corte
    const snap = snapshot(ctx), amp = 170 * e ** 1.5;
    for (let i = 0; i < 16; i++) {
      const r1 = rand(frame * 31 + i * 7), r2 = rand(frame * 17 + i * 13), r3 = rand(frame * 7 + i * 29);
      const y = r1 * H, hh = 18 + r2 * 150, dx = (r3 - .5) * 2 * amp;
      ctx.drawImage(snap, 0, y, W, hh, dx, y, W, hh);
      if (r2 > .6) { ctx.fillStyle = r3 > .5 ? "rgba(198,242,78,.55)" : "rgba(255,40,140,.45)"; ctx.globalAlpha = e; ctx.fillRect(dx * .5, y, W, Math.max(4, hh * .12)); ctx.globalAlpha = 1; }
    }
    ctx.globalCompositeOperation = "screen"; ctx.globalAlpha = .3 * e;
    ctx.drawImage(snap, 18 * e, 0); ctx.fillStyle = "rgba(255,0,90,.12)"; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1;
    ctx.fillStyle = `rgba(0,0,0,${.18 * e})`; for (let y = (frame * 3) % 6; y < H; y += 6) ctx.fillRect(0, y, W, 2);
    flash(ctx, clamp((e - .75) * 4) * .6);
  } else if (kind === "zoom") {
    // un zoom de golpe hacia adentro, con estela, y la escena nueva llega desde cerca
    const snap = snapshot(ctx), k = closing ? q * q : (1 - q) ** 2, s0 = 1 + (closing ? .7 : .45) * k;
    ctx.fillStyle = C.bg0; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 6; i++) {
      const sc = s0 * (1 + i * .05 * k); ctx.globalAlpha = 1 / (i + 1);
      ctx.drawImage(snap, W / 2 - W * sc / 2, H / 2 - H * sc / 2, W * sc, H * sc);
    }
    ctx.globalAlpha = 1; flash(ctx, clamp((e - .55) / .45) * .9);
  } else {
    // whip: barrido lateral rápido con desenfoque de movimiento
    const snap = snapshot(ctx), k = closing ? q ** 2.4 : (1 - q) ** 2.4, x = (closing ? -1 : 1) * W * .6 * k, blur = W * .32 * k;
    ctx.fillStyle = C.bg0; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 8; i++) { ctx.globalAlpha = 1 / (i + 1); ctx.drawImage(snap, x - (closing ? -1 : 1) * blur * i / 7, 0); }
    ctx.globalAlpha = .9 * e ** 2; ctx.fillStyle = C.lime;
    for (let i = 0; i < 7; i++) { const y = rand(i * 11 + 3) * H; ctx.fillRect(0, y, W, 3 + rand(i * 5) * 10); }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

/** Antes del cierre: el jugador más condecorado, el que ganó más categorías. */
function drawCrown(ctx: CanvasRenderingContext2D, a: Assets, u: number, count: number, people: Who[], titles: string[]) {
  const lead = people[0], blur = lead ? a.blurs.get(lead.key) ?? a.editionBlur : a.editionBlur;
  background(ctx, a, u, blur ?? null, prog(u, CROWN_REVEAL, CROWN_REVEAL + .4));
  brandTop(ctx, 1);
  const tp = outCubic(prog(u, .05, .6)), sc = 1.3 - .3 * tp;
  ctx.save(); ctx.globalAlpha = tp; ctx.textAlign = "center";
  ctx.fillStyle = C.gold0; font(ctx, `600 40px ${AW}`); spaced(ctx, "PREMIO FINAL", W / 2, 240, 22);
  ctx.translate(W / 2, 400); ctx.scale(sc, sc); ctx.fillStyle = "#fff";
  const f1 = fitSpaced(ctx, "JUGADOR MÁS", "300", 84, AW, 22, 960); spaced(ctx, "JUGADOR MÁS", 0, 0, f1.gap);
  ctx.fillStyle = C.gold1; const s2 = fit(ctx, "CONDECORADO", "italic 900", 190, DISPLAY, 980);
  font(ctx, `italic 900 ${s2}px ${DISPLAY}`); ctx.fillText("CONDECORADO", 0, s2 * .82);
  ctx.restore();
  const many = people.length > 1;
  const sub = many ? "EMPATE" : titles.map(t => t.toUpperCase()).join(" · ");
  drawReveal(ctx, u, CROWN_REVEAL, CROWN, people, sub, `${count} ${count === 1 ? "PREMIO" : "PREMIOS"}${many ? " CADA UNO" : ""}`, 77);
  flash(ctx, (1 - prog(u, 0, .3)) * .9);
}

function drawFinale(ctx: CanvasRenderingContext2D, a: Assets, u: number, list: { award: Award; who: Who | null }[]) {
  background(ctx, a, u, a.editionBlur, .4);
  const end = 3.4;
  if (u < end + .6) {
    ctx.save(); ctx.globalAlpha = 1 - prog(u, end, end + .6);
    ctx.textAlign = "center"; ctx.fillStyle = "#fff"; font(ctx, `300 54px ${AW}`); spaced(ctx, "LOS GANADORES", W / 2, 180, 22);
    const cols = 4, rows = Math.ceil(list.length / cols), cw = 232, ch = Math.min(250, 1560 / rows), x0 = (W - cols * cw) / 2, y0 = 250;
    list.forEach((it, i) => {
      const p = outBack(prog(u, .1 + i * .045, .5 + i * .045)); if (p <= 0) return;
      const cx = x0 + (i % cols) * cw + cw / 2, cy = y0 + Math.floor(i / cols) * ch + ch / 2;
      ctx.save(); ctx.translate(cx, cy); ctx.scale(p, p);
      const r = Math.min(58, ch * .23), oy = -ch * .2;
      ctx.beginPath(); ctx.arc(0, oy, r, 0, Math.PI * 2); ctx.fillStyle = C.band; ctx.fill();
      if (it.who?.photo) { ctx.save(); ctx.clip(); cover(ctx, it.who.photo, -r, oy - r, r * 2, r * 2, .3); ctx.restore(); }
      else { ctx.fillStyle = "rgba(255,255,255,.7)"; font(ctx, `italic 900 ${r * .8}px ${DISPLAY}`); ctx.fillText(it.who ? initials(it.who.name) : "–", 0, oy + r * .28); }
      ctx.lineWidth = 4; ctx.strokeStyle = C.lime; ctx.beginPath(); ctx.arc(0, oy, r, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = "#fff"; const nm = (it.who?.name || "Desierto").toUpperCase();
      const s = fit(ctx, nm, "italic 900", 38, DISPLAY, cw - 16); font(ctx, `italic 900 ${s}px ${DISPLAY}`); ctx.fillText(nm, 0, oy + r + s + 6);
      ctx.fillStyle = C.lime; const t = it.award.title.toUpperCase(); const s2 = fit(ctx, t, "600", 19, AW, cw - 12);
      font(ctx, `600 ${s2}px ${AW}`); ctx.fillText(t, 0, oy + r + s + 36);
      ctx.restore();
    });
    ctx.restore();
  }
  const q = prog(u, end + .2, end + 1);
  if (q > 0) {
    if (a.edition) { ctx.save(); ctx.globalAlpha = q; cover(ctx, a.edition, 0, 0, W, 1320, .45); ctx.restore(); }
    const g = ctx.createLinearGradient(0, 760, 0, 1300); g.addColorStop(0, "rgba(10,29,23,0)"); g.addColorStop(1, `rgba(10,29,23,${q})`);
    ctx.fillStyle = g; ctx.fillRect(0, 760, W, 540); ctx.fillStyle = `rgba(10,29,23,${q})`; ctx.fillRect(0, 1299, W, H - 1299);
    ctx.save(); ctx.globalAlpha = outCubic(q); ctx.textAlign = "center"; ctx.fillStyle = "#fff";
    utn(ctx, W / 2, 1330, 110);
    let f = fitSpaced(ctx, "GRACIAS POR JUGAR", "800", 92, AW, 8, 960); spaced(ctx, "GRACIAS POR JUGAR", W / 2, 1520, f.gap);
    ctx.fillStyle = C.lime; f = fitSpaced(ctx, `${AWARDS_NAME.toUpperCase()} 2026`, "300", 40, AW, 14, 960); spaced(ctx, `${AWARDS_NAME.toUpperCase()} 2026`, W / 2, 1600, f.gap);
    ctx.restore();
  }
  flash(ctx, (1 - prog(u, 0, .3)) * .9);
  flash(ctx, prog(u, FINALE - .8, FINALE), "0,0,0");
}

// ---------- Componente ----------
type Phase = "loading" | "ready" | "playing" | "recording" | "done";
function pickMime() {
  const opts = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
  return typeof MediaRecorder === "undefined" ? "" : opts.find(m => MediaRecorder.isTypeSupported(m)) ?? "";
}

/** Un clip cargado: desde y hasta qué segundo pasa (`to` null: 10 s, o entero si dura hasta 15 o va completo). */
interface Clip { url: string; name: string; video: HTMLVideoElement; from: number; to: number | null; dur: number }
/** Hasta qué segundo pasa un clip. */
const clipEnd = (id: string, c: Clip) => {
  const span = c.dur - c.from;
  return Math.min(c.dur, c.to ?? (CLIP_FULL.has(id) || span <= CLIP_WHOLE ? c.dur : c.from + (span <= CLIP_MID ? CLIP_WHOLE : CLIP_MAX)));
};
interface Music { name: string; buffer: AudioBuffer; from: number }
/** La canción del ganador del partido 1: desde y hasta qué segundo suena (`to` null: la regla de los clips). */
interface Song { name: string; buffer: AudioBuffer; from: number; to: number | null }
const songEnd = (s: Song) => {
  const dur = s.buffer.duration, span = dur - s.from;
  return Math.min(dur, s.to ?? (span <= CLIP_WHOLE ? dur : s.from + (span <= CLIP_MID ? CLIP_WHOLE : CLIP_MAX)));
};

export default function AwardsVideo({ onClose }: { onClose: () => void }) {
  const data = useData();
  const ref = useDialog(true, onClose);
  const canvas = useRef<HTMLCanvasElement>(null);
  const assets = useRef<Assets | null>(null);
  const run = useRef<{ stop: () => void } | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [progress, setProgress] = useState(0);
  const [file, setFile] = useState<{ url: string; blob: Blob; name: string } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const mime = useRef(pickMime());
  // Un solo AudioContext para todo el diálogo: el audio de cada clip se conecta una vez y se reusa al grabar de nuevo.
  const acRef = useRef<AudioContext | null>(null);
  const clipSources = useRef(new Map<HTMLVideoElement, MediaElementAudioSourceNode>());
  // Clips de cada categoría y música: quedan en este dispositivo, no se suben a ningún lado.
  const [clips, setClips] = useState<Record<string, Clip>>({});
  const [music, setMusic] = useState<Music | null>(null);
  const [song, setSong] = useState<Song | null>(null);
  const clipsRef = useRef(clips); clipsRef.current = clips;

  // Ganadores y personas, con lo que sabe la web en este momento.
  const pools = { players: allPlayers(data), coaches: teamCoaches(data), referees: teamReferee(data) };
  const winners: Winner[] = awardWinners(data.awards, pools).map(w => ({ award: w.award, people: w.winners, votes: w.votes }));
  const crown = mostDecorated(winners.map(w => ({ award: w.award, winners: w.people })));
  const clipFor = (k: number) => clips[winners[k]?.award.id];
  const clipLen = (k: number) => { const id = winners[k]?.award.id, c = clipFor(k); return c && c.dur > 0 ? Math.max(1.5, clipEnd(id, c) - c.from) : 0; };
  const { scenes, total } = timeline(winners.length, clipLen, crown.count > 0, song ? Math.max(1.5, songEnd(song) - song.from) : 0);
  const who = (p: ListedPlayer): Who => {
    const info = cardInfo(data, data.bets, p.t, p.pos), pic = assets.current?.photos.get(p.key) ?? null;
    const team = p.t === 2 ? "ÁRBITRO" : `${info.pos === "DT" ? "DT · " : ""}EQUIPO ${p.t + 1}`;
    return { name: p.n, pos: info.pos, photo: pic, team, key: p.key };
  };

  const labelFor = (s: Scene): TransLabel | null =>
    s.kind === "clip" || s.kind === "award" ? { big: String(s.k + 1).padStart(2, "0"), small: winners[s.k].award.title.toUpperCase() }
    : s.kind === "crown" ? { big: "", small: "PREMIO FINAL" }
    : s.kind === "team" ? { big: "", small: `GANADOR DEL PARTIDO ${MATCHES[0].n}` } : null;
  const draw = useCallback((t: number) => {
    const ctx = canvas.current?.getContext("2d"), a = assets.current;
    if (!ctx || !a) return;
    ctx.save();
    const s = scenes.find(x => t >= x.start && t < x.start + x.dur) ?? scenes[scenes.length - 1], u = clamp(t - s.start, 0, s.dur);
    if (s.kind === "intro") drawIntro(ctx, a, u);
    else if (s.kind === "scores") drawScores(ctx, a, u);
    else if (s.kind === "team") drawTeam(ctx, a, u, s.dur);
    else if (s.kind === "lead") drawLead(ctx, a, u, winners.length, data.awards.voters);
    else if (s.kind === "clip") drawClipAward(ctx, a, u, s.dur, s.k, winners.length, winners[s.k], winners[s.k].people.map(who), clipFor(s.k)?.video ?? null);
    else if (s.kind === "award") drawAward(ctx, a, u, s.k, winners.length, winners[s.k], winners[s.k].people.map(who));
    else if (s.kind === "crown") drawCrown(ctx, a, u, crown.count, crown.leaders.slice(0, 3).map(l => who(l.p)), crown.leaders.length === 1 ? crown.leaders[0].awards.map(x => x.title) : []);
    else drawFinale(ctx, a, u, winners.map(w => ({ award: w.award, who: w.people[0] ? who(w.people[0]) : null })));
    // la transición del corte más cercano: tapa al final de esta escena o destapa al principio
    const i = scenes.indexOf(s), next = scenes[i + 1], frame = Math.floor(t * FPS);
    if (next && s.dur - u < TRANS) transition(ctx, TRANS_KINDS[(i + 1) % TRANS_KINDS.length], -(s.dur - u) / TRANS, labelFor(next), frame);
    else if (i > 0 && u < TRANS) transition(ctx, TRANS_KINDS[i % TRANS_KINDS.length], u / TRANS, labelFor(s), frame);
    finish(ctx, a, t);
    ctx.restore();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, total, clips]);
  // Para mostrar un cuadro del clip recién cargado (o cuando cambia desde dónde arranca).
  const previewClip = useRef((_id: string) => {});
  previewClip.current = (id: string) => {
    if (run.current) return;
    const s = scenes.find(x => x.kind === "clip" && winners[x.k].award.id === id);
    if (s) draw(s.start + Math.min(s.dur - .2, CLIP_REVEAL + 1.5));
  };

  // Carga fuentes y fotos una sola vez.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        await Promise.all([
          `italic 900 100px ${DISPLAY}`, `800 100px ${DISPLAY}`, `200 100px ${AW}`, `300 100px ${AW}`, `500 100px ${AW}`, `600 100px ${AW}`, `800 100px ${AW}`,
        ].map(f => document.fonts.load(f).catch(() => null)));
        const people = new Map<string, ListedPlayer>();
        winners.forEach(w => w.people.forEach(p => people.set(p.key, p)));
        const [edition, team, ...pics] = await Promise.all([
          loadImage(photoUrl("edicion-alto")), loadImage(photoUrl(TEAM_PHOTO)),
          ...[...people.values()].map(p => loadImage(safePhoto(p.f))),
        ]);
        const photos = new Map<string, Pic | null>(), blurs = new Map<string, HTMLCanvasElement>();
        [...people.keys()].forEach((k, i) => { photos.set(k, pics[i]); if (pics[i]) blurs.set(k, blurred(pics[i]!, W, H)); });
        if (!alive) return;
        assets.current = { edition, editionBlur: edition ? blurred(edition, W, H, 16) : null, team, teamBlur: team ? blurred(team, W, H, 16) : null, grain: grainTile(), photos, blurs };
        setPhase("ready"); requestAnimationFrame(() => draw(INTRO * .8));
      } catch { if (alive) setError("No se pudieron cargar las fotos. Cerrá y volvé a intentar."); }
    })();
    return () => { alive = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => { run.current?.stop(); }, []);
  useEffect(() => () => { if (file) URL.revokeObjectURL(file.url); }, [file]);
  useEffect(() => () => { Object.values(clipsRef.current).forEach(dropMedia); void acRef.current?.close(); }, []);

  // ---------- Clips y música ----------
  function dropMedia(c: Clip) {
    c.video.pause(); clipSources.current.get(c.video)?.disconnect(); clipSources.current.delete(c.video);
    c.video.removeAttribute("src"); c.video.load(); URL.revokeObjectURL(c.url);
  }
  const loadClip = (id: string, f: File) => {
    const url = URL.createObjectURL(f), v = document.createElement("video");
    const old = clipsRef.current[id], from = old?.from ?? 0, to = old?.to ?? null;
    v.muted = true; v.playsInline = true; v.preload = "auto";
    v.addEventListener("loadedmetadata", () => {
      const dur = Number.isFinite(v.duration) ? v.duration : 0;
      v.currentTime = Math.min(from, Math.max(0, dur - .5));
      setClips(x => x[id]?.video === v ? { ...x, [id]: { ...x[id], dur, from: Math.min(from, Math.max(0, dur - 1)) } } : x);
    }, { once: true });
    v.addEventListener("seeked", () => previewClip.current(id));
    v.addEventListener("error", () => {
      if (clipsRef.current[id]?.video !== v) return;
      setError(`No se pudo abrir "${f.name}". Probá con un MP4.`); removeClip(id);
    }, { once: true });
    v.src = url;
    if (old) dropMedia(old);
    setClips(c => ({ ...c, [id]: { url, name: f.name, video: v, from, to, dur: 0 } }));
  };
  const removeClip = (id: string) => {
    const old = clipsRef.current[id]; if (!old) return;
    dropMedia(old);
    setClips(c => { const next = { ...c }; delete next[id]; return next; });
    requestAnimationFrame(() => draw(INTRO * .8));
  };
  const setClipFrom = (id: string, value: string) => {
    const c = clipsRef.current[id], sec = parseTime(value);
    if (!c || !Number.isFinite(sec) || sec < 0) return;
    const at = c.dur ? Math.min(sec, Math.max(0, c.dur - 1)) : sec;
    setClips(x => ({ ...x, [id]: { ...c, from: at, to: c.to !== null && c.to <= at + .5 ? null : c.to } }));
    c.video.currentTime = at;
  };
  const setClipTo = (id: string, value: string) => {
    const c = clipsRef.current[id], sec = parseTime(value);
    if (!c || !Number.isFinite(sec) || sec <= c.from + .5) return;
    setClips(x => ({ ...x, [id]: { ...c, to: Math.min(sec, c.dur || sec) } }));
  };
  const loadMany = (files: FileList | null) => {
    if (!files?.length) return;
    setError(""); setNotice("");
    const placed: string[] = [], lost: string[] = [], extras: string[] = [];
    for (const f of files) {
      // "ganador" o "partido" en el nombre: la canción del ganador del partido 1; otro audio: la música de fondo
      if (/ganador|partido/.test(norm(f.name))) { void loadSong(f); extras.push(`la canción del ganador (${f.name})`); continue; }
      if (f.type.startsWith("audio/") || /\.(mp3|m4a|aac|wav|ogg|opus)$/i.test(f.name)) { void loadMusic(f); extras.push(`la música (${f.name})`); continue; }
      const id = awardForFile(f.name); if (id) { loadClip(id, f); placed.push(id); } else lost.push(f.name);
    }
    setNotice(`${placed.length} ${placed.length === 1 ? "clip ubicado" : "clips ubicados"}${extras.map(x => `, ${x}`).join("")}.${lost.length ? ` No sé de qué categoría ${lost.length === 1 ? "es" : "son"}: ${lost.join(", ")}. Cargalo${lost.length === 1 ? "" : "s"} en su categoría.` : ""}`);
  };
  const loadMusic = async (f: File | undefined) => {
    if (!f) return;
    setError("");
    try {
      const buffer = await new OfflineAudioContext(2, 44100, 44100).decodeAudioData(await f.arrayBuffer());
      setMusic({ name: f.name, buffer, from: 0 });
    } catch { setError(`No se pudo leer el audio de "${f.name}". Probá con un MP3, M4A o MP4.`); }
  };
  const loadSong = async (f: File | undefined) => {
    if (!f) return;
    setError("");
    try {
      const buffer = await new OfflineAudioContext(2, 44100, 44100).decodeAudioData(await f.arrayBuffer());
      setSong({ name: f.name, buffer, from: 0, to: null });
    } catch { setError(`No se pudo leer el audio de "${f.name}". Probá con un MP3, M4A o MP4.`); }
  };
  const setSongAt = (which: "from" | "to", value: string) => {
    const sec = parseTime(value);
    if (!song || !Number.isFinite(sec) || sec < 0) return;
    const dur = song.buffer.duration;
    if (which === "from") { const from = Math.min(sec, Math.max(0, dur - 1)); setSong({ ...song, from, to: song.to !== null && song.to <= from + .5 ? null : song.to }); }
    else if (sec > song.from + .5) setSong({ ...song, to: Math.min(sec, dur) });
  };
  const setMusicFrom = (value: string) => {
    const sec = parseTime(value);
    if (!music || !Number.isFinite(sec) || sec < 0) return;
    setMusic({ ...music, from: Math.min(sec, Math.max(0, music.buffer.duration - 1)) });
  };

  const play = async (record: boolean) => {
    if (!canvas.current || !assets.current) return;
    setError(""); setNotice("");
    if (record && !mime.current) { setError("Este navegador no puede grabar video. Probá con Chrome o Safari actualizados."); return; }
    const ac = acRef.current && acRef.current.state !== "closed" ? acRef.current : (acRef.current = new AudioContext());
    await ac.resume();
    const master = ac.createGain(), comp = ac.createDynamicsCompressor();
    master.gain.value = .8; master.connect(comp); comp.connect(ac.destination);
    // El audio de cada clip entra a la mezcla (y a la grabación); fuera de una grabación no suena.
    const clipBus = ac.createGain(); clipBus.gain.value = 1.1; clipBus.connect(master);
    const cueClips = scenes.filter(x => x.kind === "clip").map(x => clipFor(x.k)).filter((c): c is Clip => !!c);
    for (const c of cueClips) {
      let src = clipSources.current.get(c.video);
      if (!src) { src = ac.createMediaElementSource(c.video); clipSources.current.set(c.video, src); }
      src.connect(clipBus); c.video.muted = false;
    }
    const sources: AudioScheduledSourceNode[] = [];
    let rec: MediaRecorder | null = null;
    const chunks: Blob[] = [];
    if (record) {
      const dest = ac.createMediaStreamDestination(); comp.connect(dest);
      const stream = canvas.current.captureStream(FPS);
      dest.stream.getAudioTracks().forEach(tr => stream.addTrack(tr));
      rec = new MediaRecorder(stream, { mimeType: mime.current, videoBitsPerSecond: 12_000_000, audioBitsPerSecond: 192_000 });
      rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        const type = mime.current.split(";")[0], blob = new Blob(chunks, { type });
        const name = `centenario-awards-2026.${type.includes("mp4") ? "mp4" : "webm"}`;
        setFile({ url: URL.createObjectURL(blob), blob, name }); setPhase("done");
      };
      rec.start(1000);
    }
    const t0 = ac.currentTime + .15;
    // los clips pasan de a uno: su sonido entra y sale suave, sin cortes secos
    clipBus.gain.setValueAtTime(0, t0);
    for (const x of scenes) if (x.kind === "clip") {
      const a = t0 + x.start + TRANS, b = t0 + x.start + x.dur - TRANS;
      clipBus.gain.setValueAtTime(0, a); clipBus.gain.linearRampToValueAtTime(1.1, a + .03);
      clipBus.gain.setValueAtTime(1.1, b - .2); clipBus.gain.linearRampToValueAtTime(0, b);
    }
    // Música: la cargada (con las subidas y los golpes más bajos encima) o la sintetizada.
    const fx = ac.createGain(); fx.connect(master);
    if (music) {
      const src = ac.createBufferSource(), g = ac.createGain(), from = Math.min(music.from, Math.max(0, music.buffer.duration - 1));
      src.buffer = music.buffer; src.loop = true; src.loopStart = from; src.loopEnd = music.buffer.duration;
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(.9, t0 + .4);
      // mientras pasa un clip, la música baja para que se escuche el clip, pero sigue sonando
      duckUnder(g.gain, t0, ducksFor(scenes, !!song), .9);
      g.gain.setValueAtTime(.9, t0 + total - 2.2); g.gain.exponentialRampToValueAtTime(0.0001, t0 + total);
      src.connect(g).connect(master); src.start(t0, from); src.stop(t0 + total + .1); sources.push(src);
      fx.gain.value = .5;
    }
    const ducks = ducksFor(scenes, !!song);
    scoreMusic(ac, fx, t0, scenes, total, ducks, !music);
    // la canción del ganador del partido 1: suena entera en su escena, desde que la transición la destapa
    const team = scenes.find(x => x.kind === "team");
    if (song && team) {
      const src = ac.createBufferSource(), g = ac.createGain(), a = t0 + team.start + TRANS, len = team.dur - 2 * TRANS;
      src.buffer = song.buffer;
      g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(1, a + .04);
      g.gain.setValueAtTime(1, a + len - .25); g.gain.linearRampToValueAtTime(0, a + len + .05);
      src.connect(g).connect(master); src.start(a, song.from); src.stop(a + len + .1); sources.push(src);
    }
    // Cada clip se prepara 2 segundos antes, arranca con su escena y se frena al terminarla.
    const cues = scenes.filter(x => x.kind === "clip").map(x => ({ s: x, c: clipFor(x.k), step: 0 }));
    const syncClips = (t: number) => {
      for (const q of cues) {
        if (!q.c) continue;
        const v = q.c.video;
        if (q.step === 0 && t >= q.s.start - 2) { v.pause(); v.currentTime = q.c.from; q.step = 1; }
        // arranca del principio justo cuando la transición termina de destaparlo, y se congela al final
        if (q.step === 1 && t >= q.s.start + TRANS) { void v.play().catch(() => {}); q.step = 2; }
        if (q.step === 2 && t >= q.s.start + q.s.dur - TRANS) { v.pause(); q.step = 3; }
      }
    };
    let raf = 0, stopped = false;
    const stop = (finished = false) => {
      if (stopped) return; stopped = true; cancelAnimationFrame(raf);
      cues.forEach(q => q.c?.video.pause());
      if (rec && rec.state !== "inactive") { if (finished) rec.stop(); else { rec.onstop = null; rec.stop(); } }
      // corta lo de esta pasada (lo ya programado queda sin salida) y deja el AudioContext para la próxima
      sources.forEach(x => { try { x.stop(); } catch { /* ya parado */ } });
      cueClips.forEach(c => { clipSources.current.get(c.video)?.disconnect(); c.video.muted = true; });
      master.disconnect(); comp.disconnect();
      run.current = null;
      if (!finished || !rec) { setPhase(file ? "done" : "ready"); setProgress(0); }
    };
    run.current = { stop: () => stop(false) };
    setPhase(record ? "recording" : "playing");
    const tick = () => {
      const t = ac.currentTime - t0;
      syncClips(t); draw(Math.max(0, t)); setProgress(clamp(t / total));
      if (t >= total) { stop(true); if (!rec) { setPhase(file ? "done" : "ready"); setProgress(0); } return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  };

  const share = async () => {
    if (!file) return;
    const f = new File([file.blob], file.name, { type: file.blob.type });
    try {
      if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f], title: `${AWARDS_NAME} 2026` });
      else setError("Este navegador no deja compartir el archivo. Descargalo y mandalo desde la galería.");
    } catch (e) { if ((e as Error).name !== "AbortError") setError("No se pudo compartir. Descargalo y mandalo desde la galería."); }
  };

  const busy = phase === "playing" || phase === "recording";
  const secs = Math.round(total);
  const length = secs >= 90 ? `${Math.floor(secs / 60)} min ${secs % 60} s` : `${secs} segundos`;
  const loaded = winners.filter(w => clips[w.award.id]).length;
  return <dialog ref={ref} className="awards-video aw-world" aria-labelledby="avd-title">
    <div className="avd-hdr">
      <h2 id="avd-title">Video de los <b>ganadores</b></h2>
      <button type="button" className="btn-close" aria-label="Cerrar" onClick={() => { run.current?.stop(); ref.current?.close(); }}>✕</button>
    </div>
    <div className="avd-stage">
      <canvas ref={canvas} width={W} height={H} aria-label="Vista previa del video" />
      {phase === "done" && file && <video src={file.url} controls playsInline preload="metadata" aria-label="Video grabado" />}
      {busy && <span className="avd-bar" style={{ "--p": progress } as CSSProperties}><i /></span>}
    </div>
    <p className="avd-note" aria-live="polite">
      {phase === "loading" ? "Preparando fotos y tipografías…"
        : phase === "recording" ? `Grabando… ${Math.round(progress * secs)} de ${secs} s. Dejá esta pestaña abierta y con la pantalla prendida.`
        : phase === "playing" ? "Vista previa con sonido."
        : phase === "done" ? `Listo: ${file?.name}. Formato vertical 1080×1920, ideal para historias y estados.`
        : `Dura ${length} y se graba en tiempo real, ${music ? "con la música que cargaste" : "con música"}${loaded ? " y el sonido de cada clip" : ""}. Formato vertical para historias.`}
    </p>
    {error && <p className="vs-error" role="alert">{error}</p>}
    <div className="avd-actions">
      {busy ? <button type="button" className="aw-btn ghost" onClick={() => run.current?.stop()}>Detener</button> : <>
        <button type="button" className="aw-btn ghost" id="video-preview" disabled={phase === "loading"} onClick={() => void play(false)}>Ver vista previa</button>
        <button type="button" className="aw-btn" id="video-record" disabled={phase === "loading"} onClick={() => void play(true)}>{file ? "Grabar de nuevo" : "Grabar video"}</button>
      </>}
      {file && !busy && <>
        <a className="aw-btn" id="video-download" href={file.url} download={file.name}>Descargar</a>
        {typeof navigator.share === "function" && <button type="button" className="aw-btn ghost" onClick={() => void share()}>Compartir</button>}
      </>}
    </div>

    <details className="avd-media" id="video-media">
      <summary>Clips y música <span id="video-media-count">{loaded} / {winners.length} clips{music ? " · música ✓" : ""}{song ? " · canción ✓" : ""}</span></summary>
      <p className="avd-help">En cada categoría pasa su clip, con el cartel <b>CATEGORÍA</b> arriba y el ganador abajo, al mismo tiempo. Cada clip arranca desde el principio, con su sonido: pasa entero si dura hasta 15 s, 15 s si dura hasta 20 y los primeros 10 si es más largo (Rústico, completo). La música sigue abajo; con <b>desde</b> y <b>hasta</b> elegís el pedazo. Quedan en este dispositivo, no se suben a ningún lado. La categoría sin clip muestra solo al ganador.</p>
      {notice && <p className="avd-help ok" role="status">{notice}</p>}
      <div className="avd-row avd-music">
        <span className="avd-cat"><b>Música</b><small>Reemplaza a la sintetizada. Sugeridas: {MUSIC_IDEAS.map((m, i) => <span key={m.yt}>{i ? " o " : ""}<a href={ytUrl(m.yt)} target="_blank" rel="noopener">{m.what}</a></span>)}</small></span>
        <span className="avd-ctrl">
          <label className="avd-pick">{music ? music.name : "Elegir audio"}<input type="file" id="video-music" accept="audio/*,video/*" disabled={busy} onChange={e => { void loadMusic(e.target.files?.[0]); e.target.value = ""; }} /></label>
          {music && <><label className="avd-from">desde <input type="text" inputMode="numeric" defaultValue={timeLabel(music.from)} key={`m${music.name}`} aria-label="La música arranca en (minutos:segundos)" disabled={busy} onBlur={e => setMusicFrom(e.target.value)} /></label>
            <button type="button" className="avd-x" aria-label="Sacar la música" disabled={busy} onClick={() => setMusic(null)}>✕</button></>}
        </span>
      </div>
      <div className="avd-row avd-music" id="video-song-row">
        <span className="avd-cat"><b>Canción del ganador · Partido {MATCHES[0].n}</b><small>Suena cuando aparece el equipo que ganó, con su foto. Sirve un MP3 o el mismo video.</small></span>
        <span className="avd-ctrl">
          <label className="avd-pick">{song ? song.name : "Elegir audio"}<input type="file" id="video-song" accept="audio/*,video/*" disabled={busy} onChange={e => { void loadSong(e.target.files?.[0]); e.target.value = ""; }} /></label>
          {song && <><label className="avd-from">desde <input type="text" inputMode="numeric" defaultValue={timeLabel(song.from)} key={`sf${song.name}${song.from}`} aria-label="La canción del ganador arranca en (minutos:segundos)" disabled={busy} onBlur={e => setSongAt("from", e.target.value)} /></label>
            <label className="avd-from">hasta <input type="text" inputMode="numeric" defaultValue={timeLabel(songEnd(song))} key={`st${song.name}${song.from}${song.to}`} aria-label="La canción del ganador termina en (minutos:segundos)" disabled={busy} onBlur={e => setSongAt("to", e.target.value)} /></label>
            <button type="button" className="avd-x" aria-label="Sacar la canción del ganador" disabled={busy} onClick={() => setSong(null)}>✕</button></>}
        </span>
      </div>
      <label className="aw-btn ghost avd-many">Cargar varios clips juntos<input type="file" id="video-clips-many" accept="video/*,audio/*" multiple disabled={busy} onChange={e => { loadMany(e.target.files); e.target.value = ""; }} /></label>
      <p className="avd-help">Se ubican solos si el archivo se llama con el número de la categoría (<b>12.mp4</b> es Mejor barrida), con su nombre (<b>barrida.mp4</b>) o trae el código del video de YouTube. Si entre los archivos va un audio, queda como música; si el nombre dice <b>ganador</b> o <b>partido</b>, es la canción del ganador.</p>
      <ol className="avd-clips">
        {winners.map((w, k) => {
          const c = clips[w.award.id], idea = CLIP_IDEAS[w.award.id];
          return <li key={w.award.id} className={`avd-row${c ? " on" : ""}`} data-clip={w.award.id}>
            <span className="avd-cat"><b><i>{String(k + 1).padStart(2, "0")}</i>{w.award.title}</b>
              {idea && <small><a href={ytUrl(idea.yt)} target="_blank" rel="noopener">{idea.what}</a></small>}</span>
            <span className="avd-ctrl">
              <label className="avd-pick">{c ? c.name : "Elegir clip"}<input type="file" accept="video/*" aria-label={`Clip para ${w.award.title}`} disabled={busy} onChange={e => { const f = e.target.files?.[0]; if (f) loadClip(w.award.id, f); e.target.value = ""; }} /></label>
              {c && <><label className="avd-from">desde <input type="text" inputMode="numeric" defaultValue={timeLabel(c.from)} key={`${w.award.id}${c.name}${c.from}${c.dur}`} aria-label={`El clip de ${w.award.title} arranca en (minutos:segundos)`} disabled={busy || !c.dur} onBlur={e => setClipFrom(w.award.id, e.target.value)} /></label>
                <label className="avd-from">hasta <input type="text" inputMode="numeric" defaultValue={c.dur ? timeLabel(clipEnd(w.award.id, c)) : ""} key={`${w.award.id}${c.name}${c.to}${c.dur}${c.from}`} aria-label={`El clip de ${w.award.title} termina en (minutos:segundos)`} disabled={busy || !c.dur} onBlur={e => setClipTo(w.award.id, e.target.value)} /></label>
                <button type="button" className="avd-x" aria-label={`Sacar el clip de ${w.award.title}`} disabled={busy} onClick={() => removeClip(w.award.id)}>✕</button></>}
            </span>
          </li>;
        })}
      </ol>
    </details>
  </dialog>;
}
