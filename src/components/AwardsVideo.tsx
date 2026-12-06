// Video de los ganadores de los Centenario Awards (solo admins, después del cierre).
// Se dibuja en un canvas vertical de 1080x1920 (para historias y estados) y se graba en tiempo real
// con MediaRecorder, con una música sintetizada en el momento. Usa los colores de la web.
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { allPlayers, cardInfo, initials, safePhoto, teamCoaches, teamReferee, type ListedPlayer } from "../lib/game";
import { AWARDS_NAME, KITS, MATCHES, TEAM_NAMES, awardWinners, photoUrl, winnerName, winnerOf, type Award } from "../lib/results";
import { useData } from "../lib/store";
import { useDialog } from "./PlayerDialog";

const W = 1080, H = 1920, FPS = 30;
const C = { bg0: "#050d0a", bg1: "#0f3027", band: "#134537", lime: "#c6f24e", teal: "#37c9a6", ink: "#0b1300", amber: "#e0a04a", gold0: "#f8e7a8", gold1: "#d9ad54", gold2: "#9c7128" };
const DISPLAY = '"Barlow Condensed", "Arial Narrow", sans-serif', AW = '"Montserrat", "Helvetica Neue", Arial, sans-serif';

// Ritmo: 100 pulsos por minuto; cada categoría dura 4 pulsos.
const BEAT = 0.6;
const INTRO = 6 * BEAT, SCORES = 6 * BEAT, LEAD = 4 * BEAT, AWARD = 4 * BEAT, FINALE = 10 * BEAT;
const REVEAL = 0.55; // cuándo aparece el ganador dentro de cada categoría

interface Winner { award: Award; people: ListedPlayer[]; votes: number }
interface Scene { kind: "intro" | "scores" | "lead" | "award" | "finale"; start: number; dur: number; k: number }

function timeline(n: number): { scenes: Scene[]; total: number } {
  const scenes: Scene[] = [];
  let t = 0;
  const push = (kind: Scene["kind"], dur: number, k = 0) => { scenes.push({ kind, start: t, dur, k }); t += dur; };
  push("intro", INTRO); push("scores", SCORES); push("lead", LEAD);
  for (let k = 0; k < n; k++) push("award", AWARD, k);
  push("finale", FINALE);
  return { scenes, total: t };
}

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const prog = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const outCubic = (x: number) => 1 - (1 - x) ** 3;
const outBack = (x: number) => { const c = 1.9; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; };
const inOut = (x: number) => (x < .5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
/** Números pseudoaleatorios repetibles: el video sale igual cada vez. */
const rand = (seed: number) => { const x = Math.sin(seed * 12.9898) * 43758.5453; return x - Math.floor(x); };

// ---------- Imágenes ----------
type Pic = HTMLImageElement | HTMLCanvasElement;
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
  const iw = img.width, ih = img.height, r = Math.max(w / iw, h / ih), sw = w / r, sh = h / r;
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
/** Programa toda la música de una vez: bombo, platillos, acordes, subidas y golpes en cada ganador. */
function scoreMusic(ac: AudioContext, out: AudioNode, t0: number, scenes: Scene[], total: number) {
  const noise = noiseBuffer(ac);
  const env = (g: GainNode, at: number, peak: number, attack: number, decay: number) => {
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(peak, at + attack); g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  };
  const kick = (at: number, v = 1) => {
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(140, at); o.frequency.exponentialRampToValueAtTime(42, at + .14);
    env(g, at, .9 * v, .004, .32); o.connect(g).connect(out); o.start(at); o.stop(at + .4);
  };
  const hat = (at: number, v = .18) => {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noise; f.type = "highpass"; f.frequency.value = 7500; env(g, at, v, .002, .05);
    s.connect(f).connect(g).connect(out); s.start(at, Math.random()); s.stop(at + .08);
  };
  const clap = (at: number) => {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noise; f.type = "bandpass"; f.frequency.value = 1800; f.Q.value = .8; env(g, at, .35, .003, .14);
    s.connect(f).connect(g).connect(out); s.start(at, Math.random()); s.stop(at + .2);
  };
  const riser = (at: number, dur: number) => {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noise; s.loop = true; f.type = "bandpass"; f.Q.value = 4;
    f.frequency.setValueAtTime(300, at); f.frequency.exponentialRampToValueAtTime(5000, at + dur);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(.22, at + dur); g.gain.setValueAtTime(0.0001, at + dur + .01);
    s.connect(f).connect(g).connect(out); s.start(at); s.stop(at + dur + .05);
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
  // Acordes de fondo: La menor, Fa, Do, Sol (un acorde cada 4 pulsos)
  const chords = [[220, 261.63, 329.63], [174.61, 220, 261.63], [261.63, 329.63, 392], [196, 246.94, 293.66]];
  const pad = ac.createGain(), lp = ac.createBiquadFilter();
  lp.type = "lowpass"; lp.frequency.value = 1100; lp.Q.value = .7;
  pad.gain.setValueAtTime(0.0001, t0); pad.gain.exponentialRampToValueAtTime(.09, t0 + 2.4);
  pad.gain.setValueAtTime(.09, t0 + total - 2); pad.gain.exponentialRampToValueAtTime(0.0001, t0 + total);
  pad.connect(lp).connect(out);
  const bar = 4 * BEAT, bars = Math.ceil(total / bar);
  [0, 1, 2].forEach(v => [-5, 5].forEach(det => {
    const o = ac.createOscillator(); o.type = "sawtooth"; o.detune.value = det;
    for (let b = 0; b < bars; b++) o.frequency.setValueAtTime(chords[b % 4][v], t0 + b * bar);
    o.connect(pad); o.start(t0); o.stop(t0 + total + .1);
  }));
  const bass = ac.createOscillator(), bg = ac.createGain();
  bass.type = "triangle"; bg.gain.value = 0; bass.connect(bg).connect(out);
  for (let b = 0; b < bars; b++) bass.frequency.setValueAtTime(chords[b % 4][0] / 2, t0 + b * bar);
  bass.start(t0); bass.stop(t0 + total + .1);
  // Ritmo
  const beats = Math.floor(total / BEAT);
  const lead = scenes.find(s => s.kind === "lead")!, fin = scenes.find(s => s.kind === "finale")!;
  for (let i = 0; i < beats; i++) {
    const at = t0 + i * BEAT, tt = i * BEAT;
    if (tt >= fin.start + 6 * BEAT) break;
    if (tt < INTRO) { if (i % 2 === 0) kick(at, .55); continue; }
    kick(at); hat(at + BEAT / 2);
    if (i % 2 === 1) clap(at);
    if (tt >= lead.start) { hat(at + BEAT / 4, .08); hat(at + 3 * BEAT / 4, .08); }
    bg.gain.setValueAtTime(.16, at); bg.gain.exponentialRampToValueAtTime(.02, at + BEAT * .9);
  }
  impact(t0 + INTRO * .18, true);
  impact(t0 + INTRO);
  riser(t0 + lead.start, lead.dur);
  for (const s of scenes) if (s.kind === "award") { riser(t0 + s.start, REVEAL - .02); impact(t0 + s.start + REVEAL); }
  impact(t0 + fin.start, true);
}

// ---------- Dibujo ----------
interface Assets { edition: Pic | null; editionBlur: HTMLCanvasElement | null; grain: HTMLCanvasElement; photos: Map<string, Pic | null>; blurs: Map<string, HTMLCanvasElement> }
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

function drawLead(ctx: CanvasRenderingContext2D, a: Assets, u: number, count: number) {
  background(ctx, a, u, a.editionBlur, .35);
  const p = outCubic(prog(u, 0, .7)), q = outBack(prog(u, .7, 1.3));
  ctx.textAlign = "center"; ctx.fillStyle = "#fff";
  ctx.save(); ctx.globalAlpha = p; font(ctx, `300 76px ${AW}`); spaced(ctx, "Y LOS", W / 2, 820, 30);
  spaced(ctx, "GANADORES", W / 2, 930, 30); ctx.restore();
  ctx.save(); ctx.globalAlpha = clamp(q); ctx.translate(W / 2, 1110); ctx.scale(.6 + .4 * q, .6 + .4 * q);
  ctx.fillStyle = C.lime; font(ctx, `italic 900 230px ${DISPLAY}`); ctx.fillText("SON...", 0, 0); ctx.restore();
  ctx.save(); ctx.globalAlpha = prog(u, 1.1, 1.6) * .8; ctx.fillStyle = "#fff"; font(ctx, `500 30px ${AW}`);
  spaced(ctx, `${count} CATEGORÍAS · VOTÓ EL PLANTEL`, W / 2, 1250, 8); ctx.restore();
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
  const r = prog(u, REVEAL, REVEAL + .55), pop = outBack(r), cy = 1060;
  rays(ctx, W / 2, cy, u, prog(u, REVEAL, REVEAL + .3) * (1 - prog(u, AWARD - .3, AWARD)));
  if (people.length) {
    const many = people.length > 1, shown = people.slice(0, 3), cw = many ? (shown.length === 2 ? 360 : 290) : 500;
    shown.forEach((p, i) => {
      const off = (i - (shown.length - 1) / 2) * (cw + 30), d = outBack(prog(u, REVEAL + i * .08, REVEAL + .55 + i * .08));
      if (d <= 0) return;
      ctx.save(); ctx.translate(W / 2 + off, cy); ctx.rotate((-3 + i * 3) * Math.PI / 180 * (2 - d)); ctx.scale(.4 + .6 * d, .4 + .6 * d);
      goldCard(ctx, p, 0, 0, cw); ctx.restore();
    });
    const np = outCubic(prog(u, REVEAL + .25, REVEAL + .7)), name = shown.map(p => p.name).join(" Y ").toUpperCase();
    ctx.save(); ctx.globalAlpha = np; ctx.translate(0, 60 * (1 - np)); ctx.textAlign = "center"; ctx.fillStyle = "#fff";
    const s = fit(ctx, name, "italic 900", 150, DISPLAY, 960);
    font(ctx, `italic 900 ${s}px ${DISPLAY}`); ctx.fillText(name, W / 2, 1600);
    ctx.fillStyle = "rgba(255,255,255,.65)"; font(ctx, `500 30px ${AW}`);
    spaced(ctx, many ? "EMPATE" : lead.team, W / 2, 1660, 6);
    ctx.restore();
    const vp = outBack(prog(u, REVEAL + .45, REVEAL + .8));
    if (vp > 0) {
      const label = `${win.votes} ${win.votes === 1 ? "VOTO" : "VOTOS"}`;
      font(ctx, `800 34px ${AW}`); const tw = spacedWidth(ctx, label, 6) + 60;
      ctx.save(); ctx.translate(W / 2, 1740); ctx.scale(vp, vp); ctx.fillStyle = C.lime; ctx.fillRect(-tw / 2, -40, tw, 64);
      ctx.fillStyle = C.ink; spaced(ctx, label, 0, 5, 6); ctx.restore();
    }
  } else {
    const d = outCubic(r); ctx.save(); ctx.globalAlpha = d * .25; utn(ctx, W / 2, cy, 380); ctx.restore();
    ctx.save(); ctx.globalAlpha = d; ctx.fillStyle = "#fff"; ctx.textAlign = "center";
    font(ctx, `italic 900 150px ${DISPLAY}`); ctx.fillText("DESIERTO", W / 2, 1600);
    font(ctx, `500 30px ${AW}`); ctx.fillStyle = "rgba(255,255,255,.65)"; spaced(ctx, "SIN VOTOS", W / 2, 1660, 8); ctx.restore();
  }
  confetti(ctx, k + 1, u - REVEAL);
  flash(ctx, Math.max(0, 1 - (u - REVEAL) / .22) * (u >= REVEAL ? .85 : 0));
  // barrido de salida
  const out = prog(u, AWARD - .18, AWARD);
  if (out > 0) { ctx.fillStyle = C.lime; ctx.fillRect(0, H * (1 - out), W, H * out * .08); }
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
    ctx.fillStyle = "rgba(255,255,255,.7)"; f = fitSpaced(ctx, "FOTOS: SANDO · ESTADIO CENTENARIO", "500", 28, AW, 5, 960); spaced(ctx, "FOTOS: SANDO · ESTADIO CENTENARIO", W / 2, 1690, f.gap);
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
  const mime = useRef(pickMime());

  // Ganadores y personas, con lo que sabe la web en este momento.
  const pools = { players: allPlayers(data), coaches: teamCoaches(data), referees: teamReferee(data) };
  const winners: Winner[] = awardWinners(data.awards, pools).map(w => ({ award: w.award, people: w.winners, votes: w.votes }));
  const { scenes, total } = timeline(winners.length);
  const who = (p: ListedPlayer): Who => {
    const info = cardInfo(data, data.bets, p.t, p.pos), pic = assets.current?.photos.get(p.key) ?? null;
    const team = p.t === 2 ? "ÁRBITRO" : `${info.pos === "DT" ? "DT · " : ""}EQUIPO ${p.t + 1}`;
    return { name: p.n, pos: info.pos, photo: pic, team, key: p.key };
  };

  const draw = useCallback((t: number) => {
    const ctx = canvas.current?.getContext("2d"), a = assets.current;
    if (!ctx || !a) return;
    ctx.save();
    const s = scenes.find(x => t >= x.start && t < x.start + x.dur) ?? scenes[scenes.length - 1], u = clamp(t - s.start, 0, s.dur);
    if (s.kind === "intro") drawIntro(ctx, a, u);
    else if (s.kind === "scores") drawScores(ctx, a, u);
    else if (s.kind === "lead") drawLead(ctx, a, u, winners.length);
    else if (s.kind === "award") drawAward(ctx, a, u, s.k, winners.length, winners[s.k], winners[s.k].people.map(who));
    else drawFinale(ctx, a, u, winners.map(w => ({ award: w.award, who: w.people[0] ? who(w.people[0]) : null })));
    finish(ctx, a, t);
    ctx.restore();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, total]);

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
        const [edition, ...pics] = await Promise.all([
          loadImage(photoUrl("edicion-alto")),
          ...[...people.values()].map(p => loadImage(safePhoto(p.f))),
        ]);
        const photos = new Map<string, Pic | null>(), blurs = new Map<string, HTMLCanvasElement>();
        [...people.keys()].forEach((k, i) => { photos.set(k, pics[i]); if (pics[i]) blurs.set(k, blurred(pics[i]!, W, H)); });
        if (!alive) return;
        assets.current = { edition, editionBlur: edition ? blurred(edition, W, H, 16) : null, grain: grainTile(), photos, blurs };
        setPhase("ready"); requestAnimationFrame(() => draw(INTRO * .8));
      } catch { if (alive) setError("No se pudieron cargar las fotos. Cerrá y volvé a intentar."); }
    })();
    return () => { alive = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => { run.current?.stop(); }, []);
  useEffect(() => () => { if (file) URL.revokeObjectURL(file.url); }, [file]);

  const play = async (record: boolean) => {
    if (!canvas.current || !assets.current) return;
    setError("");
    if (record && !mime.current) { setError("Este navegador no puede grabar video. Probá con Chrome o Safari actualizados."); return; }
    const ac = new AudioContext();
    await ac.resume();
    const master = ac.createGain(), comp = ac.createDynamicsCompressor();
    master.gain.value = .8; master.connect(comp); comp.connect(ac.destination);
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
    scoreMusic(ac, master, t0, scenes, total);
    let raf = 0, stopped = false;
    const stop = (finished = false) => {
      if (stopped) return; stopped = true; cancelAnimationFrame(raf);
      if (rec && rec.state !== "inactive") { if (finished) rec.stop(); else { rec.onstop = null; rec.stop(); } }
      void ac.close();
      run.current = null;
      if (!finished || !rec) { setPhase(file ? "done" : "ready"); setProgress(0); }
    };
    run.current = { stop: () => stop(false) };
    setPhase(record ? "recording" : "playing");
    const tick = () => {
      const t = ac.currentTime - t0;
      draw(Math.max(0, t)); setProgress(clamp(t / total));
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
        : `Dura ${secs} segundos y se graba en tiempo real, con música. Formato vertical para historias.`}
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
  </dialog>;
}
