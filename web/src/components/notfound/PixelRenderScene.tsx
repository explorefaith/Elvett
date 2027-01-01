import { useEffect, useRef } from 'react';
import { PALS, S, type Palette, type Sprite } from './sprites';

const W = 384;
const H = 216;
const GROUND = 182;
const CLIP_SECONDS = 18;
const TOTAL_FRAMES = 432;
const TAU = Math.PI * 2;

type EyeBox = { x: number; y: number; w: number; h: number };

type Critter = {
  id: string;
  kind: 'cat' | 'panda';
  sprite: Sprite;
  pal: Palette;
  scale: number;
  x: number;
  y: number;
  minX: number;
  maxX: number;
  homeX: number;
  movable: boolean;
  speed: number;
  facing: 1 | -1;
  phase: number;
  eyes: EyeBox[];
  excited: boolean;
  nextHeart: number;
  roll: number;
};

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  kind: 'heart' | 'star';
};

type Cloud = { x: number; y: number; scale: number; speed: number };

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function seeded(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function drawSprite(
  ctx: CanvasRenderingContext2D,
  sprite: Sprite,
  pal: Palette,
  left: number,
  top: number,
  scale: number,
  flip = false,
) {
  const cols = sprite[0].length;
  for (let r = 0; r < sprite.length; r += 1) {
    const row = sprite[r];
    for (let c = 0; c < cols; c += 1) {
      const ch = row[c];
      if (!ch || ch === '.') continue;
      const color = pal[ch];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(left + (flip ? cols - 1 - c : c) * scale, top + r * scale, scale, scale);
    }
  }
}

function fillChecker(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  w: number,
  h: number,
  cell: number,
  on: string,
  off: string,
) {
  for (let y = y0; y < y0 + h; y += cell) {
    for (let x = x0; x < x0 + w; x += cell) {
      const even = ((Math.floor(x / cell) + Math.floor(y / cell)) & 1) === 0;
      ctx.fillStyle = even ? on : off;
      ctx.fillRect(x, y, cell, cell);
    }
  }
}

function pixelCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  cell: number,
  color: string,
) {
  ctx.fillStyle = color;
  for (let y = cy - radius; y < cy + radius; y += cell) {
    for (let x = cx - radius; x < cx + radius; x += cell) {
      const dx = x + cell / 2 - cx;
      const dy = y + cell / 2 - cy;
      if (dx * dx + dy * dy <= radius * radius) {
        ctx.fillRect(Math.floor(x / cell) * cell, Math.floor(y / cell) * cell, cell, cell);
      }
    }
  }
}

function buildBackground(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  if (!g) return canvas;
  g.imageSmoothingEnabled = false;

  // Dither-stepped sky.
  const bands: [number, string][] = [
    [0, '#b5e3ff'],
    [30, '#c2eaff'],
    [60, '#ceefff'],
    [92, '#dbf3ff'],
    [122, '#e8f7ff'],
    [146, '#f1fbff'],
  ];
  for (let i = 0; i < bands.length; i += 1) {
    const [y0, color] = bands[i];
    const y1 = i + 1 < bands.length ? bands[i + 1][0] : 164;
    g.fillStyle = color;
    g.fillRect(0, y0, W, y1 - y0);
    if (i + 1 < bands.length) {
      fillChecker(g, 0, y1 - 6, W, 6, 2, bands[i + 1][1], color);
    }
  }

  // Pixel sun.
  pixelCircle(g, 332, 43, 27, 3, '#e8f8ff');
  pixelCircle(g, 332, 43, 21, 3, '#fff0b8');
  pixelCircle(g, 332, 43, 13, 3, '#ffe08a');

  // Layered hills.
  for (let x = 0; x < W; x += 4) {
    const far = Math.round(130 + Math.sin(x * 0.021 + 0.7) * 9 + Math.sin(x * 0.053 + 2) * 4);
    g.fillStyle = '#b4dff9';
    g.fillRect(x, far, 4, 168 - far);
  }
  for (let x = 0; x < W; x += 4) {
    const near = Math.round(145 + Math.sin(x * 0.018 + 2.4) * 8 + Math.sin(x * 0.047) * 3);
    g.fillStyle = '#9ed3f2';
    g.fillRect(x, near, 4, 168 - near);
  }

  // Meadow.
  g.fillStyle = '#99d386';
  g.fillRect(0, 158, W, H - 158);
  for (let x = 0; x < W; x += 4) {
    const top = Math.round(156 + Math.sin(x * 0.05) * 2 + Math.sin(x * 0.013 + 1) * 2);
    g.fillStyle = '#b4e6a0';
    g.fillRect(x, top, 4, 6);
    g.fillStyle = '#a5de91';
    g.fillRect(x, top + 6, 4, 5);
  }

  const rng = seeded(404);
  for (let i = 0; i < 34; i += 1) {
    const x = Math.floor(rng() * W);
    const y = 170 + Math.floor(rng() * 42);
    g.fillStyle = rng() > 0.45 ? '#8cc879' : '#a9da96';
    g.fillRect(Math.floor(x / 4) * 4, Math.floor(y / 2) * 2, 4 + Math.floor(rng() * 3) * 4, 2);
  }

  const flowers: [number, number][] = [
    [22, 196],
    [60, 208],
    [128, 198],
    [206, 206],
    [286, 195],
    [352, 209],
    [374, 189],
    [100, 186],
    [184, 212],
  ];
  for (const [fx, fy] of flowers) {
    drawSprite(g, S.flower, PALS.prop, fx, fy, 2);
  }

  const tufts: [number, number][] = [
    [12, 184],
    [88, 193],
    [168, 201],
    [242, 189],
    [304, 207],
    [340, 184],
    [366, 202],
  ];
  for (const [tx, ty] of tufts) {
    drawSprite(g, S.tuft, PALS.prop, tx, ty, 2);
  }

  // A tiny wooden sign marking the missing page.
  const signX = 282;
  g.fillStyle = '#7a573a';
  g.fillRect(signX + 15, 166, 4, 22);
  g.fillStyle = '#4a2b16';
  g.fillRect(signX + 3, 152, 28, 20);
  g.fillStyle = '#f6e4c8';
  g.fillRect(signX + 5, 154, 24, 16);
  const digits: Record<string, readonly string[]> = {
    '4': ['101', '101', '111', '001', '001'],
    '0': ['111', '101', '101', '101', '111'],
  };
  const label = '404';
  g.fillStyle = '#4a2b16';
  for (let d = 0; d < label.length; d += 1) {
    const rows = digits[label[d]];
    for (let r = 0; r < rows.length; r += 1) {
      for (let c = 0; c < 3; c += 1) {
        if (rows[r][c] === '1') g.fillRect(signX + 7 + d * 8 + c * 2, 157 + r * 2, 2, 2);
      }
    }
  }

  return canvas;
}

type SceneRefs = {
  canvas: HTMLCanvasElement;
  screen: HTMLElement;
  frame: HTMLElement | null;
  time: HTMLElement | null;
  bar: HTMLElement | null;
  pct: HTMLElement | null;
  playhead: HTMLElement | null;
};

/** Pixel-art 404 scene wrapped in a fake video-render monitor. */
export function PixelRenderScene() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const screenRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<HTMLSpanElement | null>(null);
  const timeRef = useRef<HTMLSpanElement | null>(null);
  const barRef = useRef<HTMLSpanElement | null>(null);
  const pctRef = useRef<HTMLSpanElement | null>(null);
  const playheadRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const screen = screenRef.current;
    if (!canvas || !screen) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;

    const refs: SceneRefs = {
      canvas,
      screen,
      frame: frameRef.current,
      time: timeRef.current,
      bar: barRef.current,
      pct: pctRef.current,
      playhead: playheadRef.current,
    };

    const bg = buildBackground();
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const critters: Critter[] = [
      {
        id: 'catA',
        kind: 'cat',
        sprite: S.catSit,
        pal: PALS.orangeCat,
        scale: 3,
        x: 74,
        y: GROUND,
        minX: 58,
        maxX: 100,
        homeX: 74,
        movable: false,
        speed: 0,
        facing: 1,
        phase: 0.4,
        eyes: [
          { x: 4, y: 5, w: 2, h: 2 },
          { x: 10, y: 5, w: 2, h: 2 },
        ],
        excited: false,
        nextHeart: 0,
        roll: 0,
      },
      {
        id: 'catB',
        kind: 'cat',
        sprite: S.catSit,
        pal: PALS.whiteCat,
        scale: 2,
        x: 148,
        y: GROUND,
        minX: 112,
        maxX: 196,
        homeX: 148,
        movable: true,
        speed: 34,
        facing: 1,
        phase: 1.9,
        eyes: [
          { x: 4, y: 5, w: 2, h: 2 },
          { x: 10, y: 5, w: 2, h: 2 },
        ],
        excited: false,
        nextHeart: 0,
        roll: 0,
      },
      {
        id: 'pandaA',
        kind: 'panda',
        sprite: S.pandaSit,
        pal: PALS.panda,
        scale: 3,
        x: 228,
        y: GROUND,
        minX: 210,
        maxX: 240,
        homeX: 228,
        movable: false,
        speed: 0,
        facing: 1,
        phase: 3.1,
        eyes: [
          { x: 4, y: 6, w: 2, h: 1 },
          { x: 10, y: 6, w: 2, h: 1 },
        ],
        excited: false,
        nextHeart: 0,
        roll: 0,
      },
      {
        id: 'pandaB',
        kind: 'panda',
        sprite: S.pandaSit,
        pal: PALS.pandaBaby,
        scale: 2,
        x: 326,
        y: GROUND,
        minX: 292,
        maxX: 366,
        homeX: 326,
        movable: true,
        speed: 26,
        facing: 1,
        phase: 4.4,
        eyes: [
          { x: 4, y: 6, w: 2, h: 1 },
          { x: 10, y: 6, w: 2, h: 1 },
        ],
        excited: false,
        nextHeart: 0,
        roll: 0,
      },
    ];

    const pointer = { x: W * 0.5, y: H * 0.5, active: false };
    const yarn = { x: 182, y: GROUND - 10, vx: 32, vy: 0 };
    const bfly = { x: 196, y: 104, vx: 0, vy: 0 };
    const clouds: Cloud[] = [
      { x: 24, y: 26, scale: 2, speed: 3.2 },
      { x: 164, y: 44, scale: 3, speed: 2.2 },
      { x: 286, y: 18, scale: 2, speed: 2.8 },
    ];
    const particles: Particle[] = [];

    const spawnParticle = (x: number, y: number, kind: 'heart' | 'star', burst = false) => {
      const angle = burst ? rand(0, TAU) : rand(-0.55, 0.55) - Math.PI / 2;
      const speed = burst ? rand(26, 78) : rand(12, 26);
      const life = burst ? rand(0.7, 1.1) : rand(0.85, 1.3);
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (burst ? 0 : 12),
        life,
        max: life,
        kind,
      });
      if (particles.length > 70) particles.splice(0, particles.length - 70);
    };

    const toLogical = (event: PointerEvent) => {
      const rect = screen.getBoundingClientRect();
      return {
        x: ((event.clientX - rect.left) / Math.max(1, rect.width)) * W,
        y: ((event.clientY - rect.top) / Math.max(1, rect.height)) * H,
      };
    };

    const onMove = (event: PointerEvent) => {
      const p = toLogical(event);
      pointer.x = p.x;
      pointer.y = p.y;
      pointer.active = true;
    };

    const onDown = (event: PointerEvent) => {
      const p = toLogical(event);
      pointer.x = p.x;
      pointer.y = p.y;
      pointer.active = true;
      for (const critter of critters) critter.roll = 1;
      for (let i = 0; i < 7; i += 1) {
        spawnParticle(p.x + rand(-4, 4), p.y + rand(-4, 4), i % 2 === 0 ? 'heart' : 'star', true);
      }
      const ddx = yarn.x - p.x;
      const ddy = yarn.y - p.y;
      const d = Math.hypot(ddx, ddy);
      if (d < 90 && d > 0.01) {
        yarn.vx += (ddx / d) * 130;
        yarn.vy -= 70;
      }
    };

    const onLeave = () => {
      pointer.active = false;
    };

    screen.addEventListener('pointermove', onMove);
    screen.addEventListener('pointerdown', onDown);
    screen.addEventListener('pointerleave', onLeave);
    screen.addEventListener('pointercancel', onLeave);

    const drawTail = (c: Critter, left: number, top: number, t: number) => {
      const s = c.scale;
      const facing = c.facing;
      const baseCol = facing > 0 ? 12 : 3;
      const swaySpeed = c.excited ? 10 : 4.4;
      const amp = c.excited ? 2.4 : 1.5;
      const pts: [number, number][] = [];
      for (let i = 0; i < 6; i += 1) {
        const u = i / 5;
        const col = baseCol + facing * u * 4.6;
        const row = 12 + Math.sin(u * Math.PI * 0.95) * 2.6 + Math.sin(t * swaySpeed + c.phase + u * 2.4) * amp * u;
        pts.push([left + Math.round(col) * s, top + Math.round(row) * s]);
      }
      for (const [x, y] of pts) {
        ctx.fillStyle = c.pal.d;
        ctx.fillRect(x - 1, y - 1, s + 2, s + 2);
      }
      for (const [x, y] of pts) {
        ctx.fillStyle = c.pal.f;
        ctx.fillRect(x, y, s, s);
      }
      const tip = pts[pts.length - 1];
      ctx.fillStyle = c.pal.w;
      ctx.fillRect(tip[0], tip[1], s, s);
    };

    const drawSwat = (c: Critter, top: number, t: number, nx: number, ny: number, w: number, h: number) => {
      const s = c.scale;
      const startX = c.x + (nx >= 0 ? 0.2 : -0.2) * w;
      const startY = top + h * 0.5;
      const reach = 10 + Math.sin(t * 10 + c.phase) * 3;
      const angle = Math.atan2(ny - 0.45, nx * 1.2);
      const steps = Math.max(2, Math.floor(reach / s));
      const pts: [number, number][] = [];
      for (let i = 1; i <= steps; i += 1) {
        pts.push([
          Math.round(startX + Math.cos(angle) * i * s),
          Math.round(startY + Math.sin(angle) * i * s),
        ]);
      }
      for (const [x, y] of pts) {
        ctx.fillStyle = c.pal.d;
        ctx.fillRect(x - 2, y - 2, s + 4, s + 4);
      }
      pts.forEach(([x, y], index) => {
        ctx.fillStyle = index === pts.length - 1 ? c.pal.p : c.pal.f;
        ctx.fillRect(x, y, s, s);
      });
    };

    const drawWave = (c: Critter, top: number, t: number, h: number, w: number) => {
      const s = c.scale;
      const wave = Math.sin(t * 8 + c.phase) * 2.4;
      const baseX = c.x + c.facing * w * 0.3;
      const baseY = top + h * 0.52;
      const pts: [number, number][] = [];
      for (let i = 1; i <= 3; i += 1) {
        pts.push([
          Math.round(baseX + c.facing * (i * s * 0.9 + wave * (i / 3))),
          Math.round(baseY - i * s * 1.05),
        ]);
      }
      for (const [x, y] of pts) {
        ctx.fillStyle = c.pal.d;
        ctx.fillRect(x - 1, y - 1, s + 2, s + 2);
      }
      for (const [x, y] of pts) {
        ctx.fillStyle = c.pal.d;
        ctx.fillRect(x, y, s, s);
      }
    };

    const drawCritter = (c: Critter, t: number, dt: number) => {
      const spriteW = c.sprite[0].length;
      const spriteH = c.sprite.length;
      const w = spriteW * c.scale;
      const h = spriteH * c.scale;
      const centerY = c.y - h * 0.55;
      let dx = 0;
      let dy = 0;
      let dist = Infinity;
      if (pointer.active) {
        dx = pointer.x - c.x;
        dy = pointer.y - centerY;
        dist = Math.hypot(dx, dy);
      }
      const radius = 66 + c.scale * 10;
      c.excited = pointer.active && dist < radius;
      const nx = Number.isFinite(dist) && dist > 0 ? dx / dist : 0;
      const ny = Number.isFinite(dist) && dist > 0 ? dy / dist : 0;

      c.roll = Math.max(0, c.roll - dt * 2.4);

      let moving = false;
      if (c.movable) {
        const mid = (c.minX + c.maxX) / 2;
        const span = (c.maxX - c.minX) / 2;
        let target = mid + Math.sin(t * (c.id === 'catB' ? 0.55 : 0.42) + c.phase) * span * 0.76;
        if (c.id === 'catB') {
          const nearYarn = Math.abs(yarn.x - c.x) < 82 && yarn.y > GROUND - 46;
          if (c.excited && pointer.active) target = Math.max(c.minX, Math.min(c.maxX, pointer.x));
          else if (nearYarn || dist < 120) target = Math.max(c.minX, Math.min(c.maxX, yarn.x));
        } else if (c.excited && pointer.active) {
          target = Math.max(c.minX, Math.min(c.maxX, pointer.x));
        }
        const delta = target - c.x;
        const maxStep = (c.excited ? c.speed * 2.6 : c.speed) * dt;
        if (Math.abs(delta) > 1.5) {
          c.x += Math.sign(delta) * Math.min(Math.abs(delta), maxStep);
          c.facing = delta >= 0 ? 1 : -1;
          moving = true;
        }
      } else if (c.kind === 'cat' && pointer.active) {
        c.facing = dx < 0 ? -1 : 1;
      }

      const idleHop = moving ? Math.abs(Math.sin(t * 9 + c.phase)) * 5 : 0;
      const exciteHop = c.excited
        ? Math.abs(Math.sin(t * (c.movable ? 9 : 7) + c.phase)) * (c.kind === 'panda' ? 4 : 5)
        : 0;
      const clickHop = c.roll > 0 ? Math.sin((1 - c.roll) * Math.PI) * 12 : 0;
      const hop = Math.max(idleHop, exciteHop) + clickHop;

      const lean = !c.movable && pointer.active ? Math.max(-2, Math.min(2, dx * 0.025)) : 0;
      const left = Math.round(c.x + lean - w / 2);
      const top = Math.round(c.y - h - hop);

      // Shadow.
      ctx.fillStyle = 'rgba(11, 27, 63, 0.14)';
      ctx.fillRect(Math.round(c.x - w * 0.32), c.y - 2, Math.round(w * 0.64), 4);

      if (c.kind === 'cat') drawTail(c, left, top, t);

      drawSprite(ctx, c.sprite, c.pal, left, top, c.scale, c.facing < 0);

      // Eyes: pupils track the pointer, periodic blink.
      const blink = !c.excited && ((t + c.phase * 2.1) % 5.2) < 0.12;
      for (const eye of c.eyes) {
        const exCol = c.facing < 0 ? spriteW - eye.x - eye.w : eye.x;
        const ex = left + exCol * c.scale;
        const ey = top + eye.y * c.scale;
        if (blink) {
          ctx.fillStyle = c.pal.f;
          ctx.fillRect(ex, ey, eye.w * c.scale, eye.h * c.scale);
          ctx.fillStyle = c.pal.d;
          ctx.fillRect(ex, ey + Math.floor((eye.h * c.scale) / 2), eye.w * c.scale, Math.max(1, c.scale - 1));
        } else {
          const ox = nx > 0.25 ? eye.w - 1 : 0;
          const oy = eye.h > 1 && ny > 0.25 ? eye.h - 1 : 0;
          ctx.fillStyle = c.pal.d;
          ctx.fillRect(ex + ox * c.scale, ey + oy * c.scale, c.scale, c.scale);
        }
      }

      if (c.id === 'catA' && c.excited) drawSwat(c, top, t, nx, ny, w, h);
      if ((c.id === 'pandaA' || c.id === 'pandaB') && (c.excited || c.roll > 0.2)) {
        drawWave(c, top, t, h, w);
      }

      if (c.excited && pointer.active && t > c.nextHeart) {
        spawnParticle(c.x + rand(-10, 10), top - 4, 'heart');
        c.nextHeart = t + 0.55;
      }
    };

    const updateYarn = (t: number, dt: number) => {
      yarn.vy += 220 * dt;
      yarn.x += yarn.vx * dt;
      yarn.y += yarn.vy * dt;
      const floor = GROUND - 9;
      if (yarn.y > floor) {
        yarn.y = floor;
        yarn.vy = -Math.abs(yarn.vy) * 0.55;
        if (Math.abs(yarn.vy) < 24) yarn.vy = 0;
        yarn.vx *= 0.985;
      }
      if (yarn.x < 14) {
        yarn.x = 14;
        yarn.vx = Math.abs(yarn.vx) * 0.9;
      }
      if (yarn.x > W - 14) {
        yarn.x = W - 14;
        yarn.vx = -Math.abs(yarn.vx) * 0.9;
      }
      if (Math.abs(yarn.vx) < 8 && yarn.y >= floor - 0.5) {
        yarn.vx = Math.sin(t * 0.6) > 0 ? 14 : -14;
      }
      yarn.vx = Math.max(-150, Math.min(150, yarn.vx));

      if (pointer.active) {
        const ddx = yarn.x - pointer.x;
        const ddy = yarn.y - pointer.y;
        const d = Math.hypot(ddx, ddy);
        if (d < 48 && d > 0.01) {
          const push = (1 - d / 48) * 360 * dt;
          yarn.vx += (ddx / d) * push;
          yarn.vy += (ddy / d) * push * 0.5 - 24 * dt;
        }
      }

      const catB = critters[1];
      const cdx = yarn.x - catB.x;
      if (Math.abs(cdx) < 19 && yarn.y > GROUND - 32) {
        yarn.vx += Math.sign(cdx || 1) * 110;
        yarn.vy -= 65;
      }
    };

    const drawYarn = (t: number) => {
      const moving = Math.abs(yarn.vx) > 10 || Math.abs(yarn.vy) > 4;
      const frame = moving && Math.floor(t * 12) % 2 === 0 ? S.yarnB : S.yarnA;
      ctx.fillStyle = 'rgba(11, 27, 63, 0.12)';
      ctx.fillRect(Math.round(yarn.x - 6), GROUND - 3, 12, 3);
      drawSprite(ctx, frame, PALS.prop, Math.round(yarn.x - 8), Math.round(yarn.y - 7), 2);
    };

    const updateButterfly = (t: number, dt: number) => {
      const anchorX = 196 + Math.sin(t * 0.33) * 54 + Math.sin(t * 1.1) * 10;
      const anchorY = 102 + Math.sin(t * 0.74) * 20 + Math.cos(t * 1.6) * 5;
      bfly.vx += (anchorX - bfly.x) * 2.4 * dt;
      bfly.vy += (anchorY - bfly.y) * 2.4 * dt;
      if (pointer.active) {
        const ddx = bfly.x - pointer.x;
        const ddy = bfly.y - pointer.y;
        const d = Math.hypot(ddx, ddy);
        if (d < 58 && d > 0.01) {
          bfly.vx += (ddx / d) * 620 * dt;
          bfly.vy += (ddy / d) * 520 * dt;
        }
      }
      const damp = Math.pow(0.12, dt);
      bfly.vx *= damp;
      bfly.vy *= damp;
      bfly.x = Math.max(22, Math.min(W - 22, bfly.x + bfly.vx * dt));
      bfly.y = Math.max(28, Math.min(GROUND - 44, bfly.y + bfly.vy * dt));
    };

    const drawButterfly = (t: number) => {
      const frame = Math.floor(t * 11) % 2 === 0 ? S.butterflyA : S.butterflyB;
      drawSprite(ctx, frame, PALS.bfly, Math.round(bfly.x - 8), Math.round(bfly.y - 4), 2);
    };

    const updateParticles = (dt: number) => {
      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 14 * dt;
        p.life -= dt;
        if (p.life <= 0) particles.splice(i, 1);
      }
    };

    const drawParticles = () => {
      for (const p of particles) {
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.max));
        const sprite = p.kind === 'heart' ? S.heart : S.star;
        drawSprite(ctx, sprite, PALS.prop, Math.round(p.x - 5), Math.round(p.y - 4), 2);
      }
      ctx.globalAlpha = 1;
    };

    const drawClouds = (dt: number) => {
      for (const cloud of clouds) {
        cloud.x += cloud.speed * dt;
        const width = S.cloud[0].length * cloud.scale;
        if (cloud.x > W + 8) cloud.x = -width - 8;
        ctx.globalAlpha = 0.92;
        drawSprite(ctx, S.cloud, PALS.cloud, Math.round(cloud.x), Math.round(cloud.y), cloud.scale);
      }
      ctx.globalAlpha = 1;
    };

    const drawScene = (t: number, dt: number) => {
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = 1;
      ctx.drawImage(bg, 0, 0);
      drawClouds(dt);
      updateYarn(t, dt);
      updateButterfly(t, dt);
      drawYarn(t);
      for (const critter of critters) drawCritter(critter, t, dt);
      drawButterfly(t);
      updateParticles(dt);
      drawParticles();
    };

    const updateHud = (progress: number) => {
      const p = Math.max(0, Math.min(1, progress));
      const frames = Math.round(p * TOTAL_FRAMES);
      const totalSeconds = p * CLIP_SECONDS;
      const seconds = Math.floor(totalSeconds);
      const framesPart = Math.floor((totalSeconds - seconds) * 24);
      const minutes = Math.floor(seconds / 60);
      const secs = seconds % 60;
      if (refs.frame) {
        refs.frame.textContent = p > 0.985 ? 'Finalizing MP4…' : `Rendering frame ${String(frames).padStart(3, '0')} / ${TOTAL_FRAMES}`;
      }
      if (refs.time) {
        refs.time.textContent = `00:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(framesPart).padStart(2, '0')}`;
      }
      const pct = Math.round(p * 100);
      if (refs.bar) refs.bar.style.width = `${pct}%`;
      if (refs.pct) refs.pct.textContent = `${pct}%`;
      if (refs.playhead) refs.playhead.style.left = `${(p * 100).toFixed(2)}%`;
    };

    let raf = 0;
    let last = performance.now();
    let elapsed = 0;
    let disposed = false;

    const tick = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      elapsed += dt;
      drawScene(elapsed, dt);
      updateHud((elapsed % CLIP_SECONDS) / CLIP_SECONDS);
      raf = requestAnimationFrame(tick);
    };

    if (reduced) {
      drawScene(1.4, 0);
      updateHud(0.62);
    } else {
      raf = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      screen.removeEventListener('pointermove', onMove);
      screen.removeEventListener('pointerdown', onDown);
      screen.removeEventListener('pointerleave', onLeave);
      screen.removeEventListener('pointercancel', onLeave);
    };
  }, []);

  return (
    <div className="pxr">
      <div className="pxr-frame">
        <div className="pxr-topbar">
          <span className="pxr-rec">
            <i aria-hidden="true" />
            Rendering
          </span>
          <span className="pxr-file">meowpack_404.mp4</span>
          <span className="pxr-spec">24 fps · 1280×720 · H.264</span>
        </div>

        <div className="pxr-screen" ref={screenRef}>
          <canvas
            ref={canvasRef}
            width={W}
            height={H}
            className="pxr-canvas"
            role="img"
            aria-label="Pixel art scene of two cats and two pandas playing in a meadow while a video renders"
          />
          <span className="pxr-scan" aria-hidden="true" />
          <span className="pxr-sweep" aria-hidden="true" />
          <span className="pxr-corner pxr-corner--tl" aria-hidden="true" />
          <span className="pxr-corner pxr-corner--tr" aria-hidden="true" />
          <span className="pxr-corner pxr-corner--bl" aria-hidden="true" />
          <span className="pxr-corner pxr-corner--br" aria-hidden="true" />
          <div className="pxr-hud">
            <span className="pxr-hud__chip" ref={frameRef}>
              Rendering frame 000 / {TOTAL_FRAMES}
            </span>
            <span className="pxr-hud__chip pxr-hud__chip--time" ref={timeRef}>
              00:00:00:00
            </span>
          </div>
          <div className="pxr-progress" aria-hidden="true">
            <span className="pxr-progress__fill" ref={barRef} />
          </div>
        </div>

        <div className="pxr-timeline" aria-hidden="true">
          <div className="pxr-timeline__head">
            <span>clip_404.mp4</span>
            <span className="pxr-timeline__pct" ref={pctRef}>
              0%
            </span>
          </div>
          <div className="pxr-track">
            <span className="pxr-playhead" ref={playheadRef} />
          </div>
          <div className="pxr-timeline__meta">
            <span>scene 01 · 404_not_found</span>
            <span>render queue 1/1</span>
          </div>
        </div>
      </div>
    </div>
  );
}
