import { useEffect, useRef } from 'react';
import { tsParticles, type Container } from '@tsparticles/engine';
import { loadSlim } from '@tsparticles/slim';
import rough from 'roughjs';
import bikiniBottomSky from '../assets/images/bikini_bottom_sky_1795951076709.jpg';

let slimInitPromise: Promise<void> | null = null;
function ensureParticlesReady(): Promise<void> {
  if (!slimInitPromise) {
    slimInitPromise = (async () => {
      await loadSlim(tsParticles);
      await tsParticles.init();
    })();
  }
  return slimInitPromise;
}

function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function makeFlowerSvg(strokeColor: string): string {
  return svgToDataUri(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-60 -60 120 120"><g fill="none" stroke="${strokeColor}" stroke-width="7.5" stroke-linejoin="round" stroke-linecap="round"><path d="M0-14 C-18-50 18-50 0-14 M13-4 C48-22 50 16 13-4 M8 11 C38 40 4 56 8 11 M-8 11 C-4 56 -38 40 -8 11 M-13-4 C-50 16 -48-22 -13-4"/><circle cx="0" cy="0" r="10"/></g></svg>`
  );
}

function makeBubbleSvg(): string {
  return svgToDataUri(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="26" fill="rgba(224,242,254,0.16)" stroke="rgba(255,255,255,0.72)" stroke-width="3.2"/><path d="M20 20 A16 16 0 0 1 34 12" fill="none" stroke="rgba(255,255,255,0.85)" stroke-width="3.5" stroke-linecap="round"/><circle cx="43" cy="43" r="3" fill="rgba(255,255,255,0.7)"/></svg>`
  );
}

function makeJellyfishSvg(color: string): string {
  return svgToDataUri(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path d="M14 28 C14 14 50 14 50 28 C50 33 44 34 32 34 C20 34 14 33 14 28 Z" fill="${color}"/><path d="M22 34 Q19 46 23 54 M32 34 Q35 46 31 56 M42 34 Q45 45 40 53" fill="none" stroke="${color}" stroke-width="3.2" stroke-linecap="round"/></svg>`
  );
}

const SPONGEBOB_SVGS = [
  makeFlowerSvg('rgba(253,224,71,0.58)'),
  makeFlowerSvg('rgba(34,211,238,0.54)'),
  makeFlowerSvg('rgba(251,113,133,0.48)'),
  makeFlowerSvg('rgba(192,132,252,0.48)'),
  makeJellyfishSvg('rgba(244,114,182,0.68)'),
  makeJellyfishSvg('rgba(244,114,182,0.62)'),
  makeBubbleSvg(),
];

export function BikiniBottomBackdrop() {
  const patternSvgRef = useRef<SVGSVGElement | null>(null);
  const patternTileRef = useRef<SVGPatternElement | null>(null);
  const bubblesHostRef = useRef<HTMLDivElement | null>(null);
  const elementsHostRef = useRef<HTMLDivElement | null>(null);

  // 1. Procedurally generate tiling Bikini Bottom SVG pattern with Rough.js
  useEffect(() => {
    const svgEl = patternSvgRef.current;
    const tileEl = patternTileRef.current;
    if (!svgEl || !tileEl) return;

    tileEl.replaceChildren();
    const rc = rough.svg(svgEl);

    // Subtle hand-drawn bamboo & ocean wave ribs (Bikini Bottom motif)
    const bambooXs = [36, 118, 204];
    for (let i = 0; i < bambooXs.length; i++) {
      const x = bambooXs[i];
      tileEl.appendChild(
        rc.line(x, 0, x + 2, 260, {
          seed: 10 + i,
          roughness: 1.4,
          stroke: 'rgba(255, 255, 255, 0.26)',
          strokeWidth: 2.4,
        })
      );
      tileEl.appendChild(
        rc.line(x + 26, 0, x + 28, 260, {
          seed: 20 + i,
          roughness: 1.2,
          stroke: 'rgba(253, 224, 71, 0.22)',
          strokeWidth: 1.6,
        })
      );
    }

    // Rough.js Bikini Bottom 5-petal flower clouds in pattern tile
    const flowerSpecs = [
      { cx: 52, cy: 56, scale: 0.78, color: 'rgba(253, 224, 71, 0.62)', seed: 101 },
      { cx: 190, cy: 84, scale: 0.9, color: 'rgba(34, 211, 238, 0.56)', seed: 102 },
      { cx: 110, cy: 196, scale: 0.74, color: 'rgba(251, 113, 133, 0.52)', seed: 103 },
      { cx: 224, cy: 214, scale: 0.54, color: 'rgba(192, 132, 252, 0.5)', seed: 104 },
    ];

    const flowerPath =
      'M0-14 C-16-48 16-48 0-14 M13-4 C46-20 48 14 13-4 M8 11 C36 38 4 54 8 11 M-8 11 C-4 54 -36 38 -8 11 M-13-4 C-48 14 -46-20 -13-4';

    for (const fl of flowerSpecs) {
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('transform', `translate(${fl.cx}, ${fl.cy}) scale(${fl.scale})`);
      g.appendChild(
        rc.path(flowerPath, {
          seed: fl.seed,
          roughness: 1.1,
          stroke: fl.color,
          strokeWidth: 3.6,
          fill: 'none',
        })
      );
      g.appendChild(
        rc.circle(0, 0, 14, {
          seed: fl.seed + 50,
          roughness: 1,
          stroke: fl.color,
          strokeWidth: 2.8,
          fill: 'none',
        })
      );
      tileEl.appendChild(g);
    }

    // Rough.js sketchy bubbles inside pattern tile
    const bubbleSpecs = [
      { cx: 138, cy: 46, d: 24, seed: 201 },
      { cx: 34, cy: 162, d: 20, seed: 202 },
      { cx: 176, cy: 146, d: 16, seed: 204 },
      { cx: 88, cy: 118, d: 12, seed: 205 },
    ];

    for (const b of bubbleSpecs) {
      tileEl.appendChild(
        rc.circle(b.cx, b.cy, b.d, {
          seed: b.seed,
          roughness: 0.9,
          stroke: 'rgba(255, 255, 255, 0.48)',
          strokeWidth: 1.8,
          fill: 'rgba(224, 242, 254, 0.14)',
          fillStyle: 'solid',
        })
      );
    }

    return () => {
      tileEl.replaceChildren();
    };
  }, []);

  // 2. Animated SpongeBob bubbles, flower clouds, and jellyfish via tsParticles
  useEffect(() => {
    let active = true;
    let bubblesContainer: Container | undefined;
    let elementsContainer: Container | undefined;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    void (async () => {
      await ensureParticlesReady();
      if (!active) return;

      if (bubblesHostRef.current) {
        bubblesContainer = await tsParticles.load({
          id: 'midsnap-bubbles',
          element: bubblesHostRef.current,
          options: {
            fullScreen: { enable: false },
            fpsLimit: 60,
            detectRetina: true,
            particles: {
              number: {
                value: 28,
                density: { enable: true, width: 1280, height: 800 },
              },
              color: { value: ['#ffffff', '#e0f2fe', '#a5f3fc'] },
              shape: { type: 'circle' },
              opacity: {
                value: { min: 0.18, max: 0.48 },
                animation: {
                  enable: !prefersReduced,
                  speed: 0.6,
                  sync: false,
                },
              },
              size: {
                value: { min: 5, max: 18 },
              },
              stroke: {
                width: 1.5,
                color: { value: 'rgba(255,255,255,0.72)' },
              },
              move: {
                enable: !prefersReduced,
                direction: 'top',
                speed: { min: 0.45, max: 1.15 },
                random: true,
                straight: false,
                outModes: { default: 'out' },
              },
            },
          },
        });
      }

      if (!active) {
        bubblesContainer?.destroy();
        return;
      }

      if (elementsHostRef.current) {
        elementsContainer = await tsParticles.load({
          id: 'midsnap-spongebob-elements',
          element: elementsHostRef.current,
          options: {
            fullScreen: { enable: false },
            fpsLimit: 60,
            detectRetina: true,
            particles: {
              number: {
                value: 22,
                density: { enable: true, width: 1280, height: 800 },
              },
              shape: {
                type: 'image',
                options: {
                  image: SPONGEBOB_SVGS.map((src) => ({
                    src,
                    width: 64,
                    height: 64,
                    replaceColor: false,
                  })),
                },
              },
              opacity: {
                value: { min: 0.5, max: 0.85 },
                animation: {
                  enable: !prefersReduced,
                  speed: 0.4,
                  sync: false,
                },
              },
              size: {
                value: { min: 20, max: 48 },
              },
              rotate: {
                value: { min: 0, max: 360 },
                animation: {
                  enable: !prefersReduced,
                  speed: 3.5,
                  sync: false,
                },
              },
              move: {
                enable: !prefersReduced,
                direction: 'none',
                speed: { min: 0.25, max: 0.65 },
                random: true,
                straight: false,
                outModes: { default: 'bounce' },
              },
            },
          },
        });
      }
    })();

    return () => {
      active = false;
      bubblesContainer?.destroy();
      elementsContainer?.destroy();
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-0 pointer-events-none select-none overflow-hidden bikini-banner-bg"
      aria-hidden="true"
    >
      {/* Bikini Bottom Underwater Scenery Base Layer */}
      <img
        src={bikiniBottomSky}
        alt=""
        className="h-full w-full object-cover opacity-95 saturate-110"
      />

      {/* Translucent Striped #MIDSA1om + Flower/Bubble Pattern Overlay */}
      <div className="bikini-backdrop-overlay absolute inset-0 h-full w-full" />

      {/* Rough.js Generated Bikini Bottom Flower, Bubble & Bamboo Pattern Layer */}
      <svg
        ref={patternSvgRef}
        className="absolute inset-0 h-full w-full opacity-95"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern
            ref={patternTileRef}
            id="bikini-rough-pattern"
            width="260"
            height="260"
            patternUnits="userSpaceOnUse"
          />
        </defs>
        <rect width="100%" height="100%" fill="url(#bikini-rough-pattern)" />
      </svg>

      {/* tsParticles Generated Floating SpongeBob Flowers, Jellyfish & Bubbles */}
      <div ref={elementsHostRef} className="absolute inset-0 h-full w-full" />
      <div ref={bubblesHostRef} className="absolute inset-0 h-full w-full" />
    </div>
  );
}
