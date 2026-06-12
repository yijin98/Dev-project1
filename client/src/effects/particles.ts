/**
 * Tiny imperative particle system rendered on one full-screen canvas.
 * Components register the canvas once; effects are fired from anywhere.
 */

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  gravity: number;
  shape: 'dot' | 'rect';
  rot: number;
  vr: number;
}

let canvas: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
let particles: Particle[] = [];
let running = false;

export function registerParticleCanvas(el: HTMLCanvasElement): () => void {
  canvas = el;
  ctx = el.getContext('2d');
  const resize = () => {
    el.width = window.innerWidth * devicePixelRatio;
    el.height = window.innerHeight * devicePixelRatio;
  };
  resize();
  window.addEventListener('resize', resize);
  return () => {
    window.removeEventListener('resize', resize);
    canvas = null;
    ctx = null;
    particles = [];
  };
}

function loop() {
  if (!ctx || !canvas) {
    running = false;
    return;
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const dpr = devicePixelRatio;
  particles = particles.filter((p) => p.life < p.maxLife);
  for (const p of particles) {
    p.life += 1;
    p.x += p.vx;
    p.y += p.vy;
    p.vy += p.gravity;
    p.vx *= 0.985;
    p.rot += p.vr;
    const alpha = Math.max(0, 1 - p.life / p.maxLife);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    if (p.shape === 'rect') {
      ctx.save();
      ctx.translate(p.x * dpr, p.y * dpr);
      ctx.rotate(p.rot);
      ctx.fillRect((-p.size / 2) * dpr, (-p.size / 4) * dpr, p.size * dpr, (p.size / 2) * dpr);
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(p.x * dpr, p.y * dpr, p.size * dpr * alpha, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  if (particles.length > 0) {
    requestAnimationFrame(loop);
  } else {
    running = false;
  }
}

function ensureLoop() {
  if (!running && particles.length > 0) {
    running = true;
    requestAnimationFrame(loop);
  }
}

export interface ExplodeOptions {
  x?: number; // 0..1 of viewport, defaults to center
  y?: number;
  count?: number;
  colors?: string[];
  speed?: number;
  gravity?: number;
}

export function explode(opts: ExplodeOptions = {}): void {
  const cx = (opts.x ?? 0.5) * window.innerWidth;
  const cy = (opts.y ?? 0.45) * window.innerHeight;
  const colors = opts.colors ?? ['#ff9f1c', '#ff4d00', '#ffd166', '#fff3b0'];
  const count = opts.count ?? 90;
  const speed = opts.speed ?? 11;
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random() * 0.7);
    particles.push({
      x: cx,
      y: cy,
      vx: Math.cos(angle) * v,
      vy: Math.sin(angle) * v,
      life: 0,
      maxLife: 50 + Math.random() * 40,
      size: 3 + Math.random() * 5,
      color: colors[Math.floor(Math.random() * colors.length)]!,
      gravity: opts.gravity ?? 0.18,
      shape: 'dot',
      rot: 0,
      vr: 0,
    });
  }
  ensureLoop();
}

export function rocketBlast(): void {
  explode({ colors: ['#ffd700', '#fff8dc', '#ffae00'], count: 110, speed: 13 });
  setTimeout(
    () => explode({ colors: ['#b388ff', '#7c4dff', '#e1bee7', '#ffd700'], count: 110, speed: 10 }),
    180,
  );
}

export function confetti(): void {
  const colors = ['#ff5252', '#ffd740', '#69f0ae', '#40c4ff', '#e040fb', '#ffab40'];
  for (let burst = 0; burst < 3; burst++) {
    setTimeout(() => {
      for (let i = 0; i < 80; i++) {
        particles.push({
          x: Math.random() * window.innerWidth,
          y: -20 - Math.random() * 80,
          vx: (Math.random() - 0.5) * 3,
          vy: 2 + Math.random() * 3,
          life: 0,
          maxLife: 140 + Math.random() * 80,
          size: 6 + Math.random() * 7,
          color: colors[Math.floor(Math.random() * colors.length)]!,
          gravity: 0.05,
          shape: 'rect',
          rot: Math.random() * Math.PI,
          vr: (Math.random() - 0.5) * 0.25,
        });
      }
      ensureLoop();
    }, burst * 350);
  }
}
