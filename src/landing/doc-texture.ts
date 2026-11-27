// Paints the support ticket onto a canvas used as the front sheet's texture.
// The original text is drawn once; redaction bars, the stamp and the cursor
// lens are composited on top only when something changes.

type Segment =
  | string
  | { pii: string; alias: string; type: EntityKind }
  | { kept: string; note: string };
type EntityKind = 'email' | 'phone' | 'ip' | 'pan' | 'aadhaar' | 'card';

const LINES: Segment[][] = [
  [
    'From: Riya Kapoor <',
    { pii: 'riya.kapoor@northwind.example', alias: 'EMAIL_01', type: 'email' },
    '>',
  ],
  ['Charged twice for order ORD-7741-2290.'],
  ['Card used: ', { pii: '4111 1111 1111 1111', alias: 'CARD_01', type: 'card' }],
  ['Call ', { pii: '+91 98200 41736', alias: 'PHONE_01', type: 'phone' }, ' after 6 PM,'],
  ['or WhatsApp ', { pii: '098200 41736', alias: 'PHONE_01', type: 'phone' }, '.'],
  ['PAN ', { pii: 'AFZPK7190K', alias: 'PAN_01', type: 'pan' }, ' · Aadhaar'],
  [{ pii: '4812 0375 5910', alias: 'AADHAAR_01', type: 'aadhaar' }, ' for KYC.'],
  [''],
  ['-- Agent notes ---------------------------'],
  ['Reply sent to ', { pii: 'riya.kapoor@Northwind.Example', alias: 'EMAIL_01', type: 'email' }],
  ['Escalated: ', { pii: 'billing.ops@northwind.example', alias: 'EMAIL_02', type: 'email' }],
  ['Txn ', { kept: '5532 8841 0927 6613', note: 'KEPT · FAILS LUHN' }],
  [''],
  ['-- Gateway log ---------------------------'],
  ['POST /v2/refunds 502'],
  ['client=', { pii: '203.0.113.42', alias: 'IP_01', type: 'ip' }],
  ['upstream=', { pii: '10.20.4.17', alias: 'IP_02', type: 'ip' }, ' build=v2.10.4.1'],
];

// Midnight-palette hues read well as labels on the ink bars.
const ALIAS_COLOR: Record<EntityKind, string> = {
  email: '#88b0dd',
  phone: '#8dc597',
  ip: '#b0a1e4',
  pan: '#dab868',
  aadhaar: '#6cc6c4',
  card: '#ea8fb8',
};

const PAPER = '#fbf7ee';
const INK = '#1e2433';
const MUTED = '#6b6f7c';
const ACCENT = '#ad3420';

interface Bar {
  x: number;
  y: number;
  w: number;
  h: number;
  alias: string;
  color: string;
  delay: number;
}

const easeOut = (t: number) => 1 - Math.pow(1 - Math.min(Math.max(t, 0), 1), 3);

export class DocumentTexture {
  readonly canvas: HTMLCanvasElement;
  readonly width: number;
  readonly height: number;

  private readonly ctx: CanvasRenderingContext2D;
  private readonly original: HTMLCanvasElement;
  private readonly bars: Bar[] = [];
  private readonly introEnd: number;
  private lastKey = '';

  constructor(width = 1024, height = 1323) {
    this.width = width;
    this.height = height;
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx = this.canvas.getContext('2d')!;
    this.original = document.createElement('canvas');
    this.original.width = width;
    this.original.height = height;
    this.paintOriginal();
    const last = this.bars[this.bars.length - 1];
    this.introEnd = (last?.delay ?? 0) + 0.7;
  }

  /** Total seconds until the bars and stamp have all landed. */
  get duration(): number {
    return this.introEnd + 0.9;
  }

  /**
   * Draws the frame for intro time `t` (seconds). `lens` is a point in texture
   * UV space where the original shows through. Returns false when the frame is
   * identical to the last one, so the caller can skip a texture upload.
   */
  render(t: number, lens: { u: number; v: number } | null): boolean {
    const settled = t >= this.duration;
    const key = `${settled ? 'end' : t.toFixed(3)}|${lens ? `${lens.u.toFixed(3)},${lens.v.toFixed(3)}` : '-'}`;
    if (key === this.lastKey) return false;
    this.lastKey = key;

    const { ctx } = this;
    ctx.drawImage(this.original, 0, 0);

    ctx.font = '500 19px "IBM Plex Mono", monospace';
    ctx.textBaseline = 'middle';
    for (const bar of this.bars) {
      const p = easeOut((t - bar.delay) / 0.55);
      if (p <= 0) continue;
      const w = bar.w * p;
      ctx.fillStyle = INK;
      roundRect(ctx, bar.x - 4, bar.y, w + 8, bar.h, 4);
      ctx.fill();
      if (p > 0.6) {
        ctx.save();
        ctx.globalAlpha = (p - 0.6) / 0.4;
        ctx.fillStyle = bar.color;
        ctx.beginPath();
        ctx.rect(bar.x - 4, bar.y, w + 8, bar.h);
        ctx.clip();
        ctx.fillText(bar.alias, bar.x + 8, bar.y + bar.h / 2 + 1);
        ctx.restore();
      }
    }

    this.paintStamp(t - this.introEnd);

    if (lens) this.paintLens(lens);
    return true;
  }

  private paintOriginal(): void {
    const c = this.original.getContext('2d')!;
    const { width: W, height: H } = this;

    c.fillStyle = PAPER;
    c.fillRect(0, 0, W, H);

    // Paper grain: sparse, faint specks so the sheet does not look flat.
    let seed = 7;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 4000; i++) {
      c.fillStyle = rand() > 0.5 ? 'rgba(120,100,60,0.05)' : 'rgba(255,255,255,0.35)';
      c.fillRect(rand() * W, rand() * H, 1.4, 1.4);
    }

    const left = 84;
    c.fillStyle = MUTED;
    c.font = '600 20px "IBM Plex Sans", sans-serif';
    c.fillText('NORTHWIND SUPPORT  ·  ESCALATION', left, 108);

    c.fillStyle = INK;
    c.font = '600 54px "Fraunces", Georgia, serif';
    c.fillText('Ticket #48213', left, 178);

    c.fillStyle = MUTED;
    c.font = '400 21px "IBM Plex Mono", monospace';
    c.fillText('Priority P2  ·  Opened 2026-11-26 09:14 IST', left, 224);

    c.strokeStyle = 'rgba(30,36,51,0.18)';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(left, 258);
    c.lineTo(W - left, 258);
    c.stroke();

    const lineHeight = 52;
    const font = '400 26px "IBM Plex Mono", monospace';
    c.font = font;
    c.textBaseline = 'middle';
    let y = 312;
    let order = 0;

    for (const line of LINES) {
      let x = left;
      for (const seg of line) {
        if (typeof seg === 'string') {
          c.fillStyle = seg.startsWith('--') ? MUTED : INK;
          c.fillText(seg, x, y);
          x += c.measureText(seg).width;
        } else if ('pii' in seg) {
          const w = c.measureText(seg.pii).width;
          c.fillStyle = INK;
          c.fillText(seg.pii, x, y);
          this.bars.push({
            x,
            y: y - lineHeight * 0.38,
            w,
            h: lineHeight * 0.76,
            alias: seg.alias,
            color: ALIAS_COLOR[seg.type],
            delay: 0.6 + order++ * 0.16,
          });
          x += w;
        } else {
          const w = c.measureText(seg.kept).width;
          c.fillStyle = INK;
          c.fillText(seg.kept, x, y);
          c.save();
          c.setLineDash([7, 5]);
          c.strokeStyle = MUTED;
          c.lineWidth = 2;
          c.strokeRect(x - 6, y - lineHeight * 0.38, w + 12, lineHeight * 0.76);
          c.restore();
          c.fillStyle = MUTED;
          c.font = '600 15px "IBM Plex Sans", sans-serif';
          c.fillText(seg.note, x + w + 20, y + 1);
          c.font = font;
          x += w;
        }
      }
      y += lineHeight;
    }
  }

  private paintStamp(t: number): void {
    if (t <= 0) return;
    const p = Math.min(t / 0.45, 1);
    const scale = 1.7 - 0.7 * easeOut(p) - (p > 0.7 ? 0.04 * Math.sin((p - 0.7) * 10) : 0);
    const { ctx } = this;
    ctx.save();
    ctx.translate(this.width - 270, this.height - 150);
    ctx.rotate(-0.13);
    ctx.scale(scale, scale);
    ctx.globalAlpha = Math.min(p * 2, 0.92);
    ctx.strokeStyle = ACCENT;
    ctx.fillStyle = ACCENT;
    ctx.lineWidth = 5;
    ctx.strokeRect(-170, -46, 340, 92);
    ctx.lineWidth = 2;
    ctx.strokeRect(-160, -36, 320, 72);
    ctx.font = '600 44px "Fraunces", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SANITIZED', 0, 3);
    ctx.restore();
  }

  private paintLens(lens: { u: number; v: number }): void {
    const { ctx } = this;
    const x = lens.u * this.width;
    const y = (1 - lens.v) * this.height;
    const r = 132;
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(this.original, 0, 0);
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = ACCENT;
    roundRect(ctx, x - 52, y - r - 16, 104, 30, 15);
    ctx.fill();
    ctx.fillStyle = PAPER;
    ctx.font = '600 15px "IBM Plex Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ORIGINAL', x, y - r - 1);
    ctx.restore();
  }
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** A plain manila sheet with faint ruled text lines, for the sheets behind. */
export function paintBlankSheet(width = 512, height = 662, tint = '#f3ead6'): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d')!;
  c.fillStyle = tint;
  c.fillRect(0, 0, width, height);
  c.fillStyle = 'rgba(30,36,51,0.12)';
  let seed = 3;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let y = 70; y < height - 50; y += 26) {
    c.fillRect(42, y, 120 + rand() * (width - 220), 7);
  }
  return canvas;
}
