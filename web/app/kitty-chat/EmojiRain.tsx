'use client';
import { useEffect, useImperativeHandle, useRef } from 'react';
import Matter from 'matter-js';
import { reducedMotion } from '../lib/scroll';

// Emoji from messages fall onto the bottom of the screen, bounce off each other and fade out.
// A full-screen canvas that ignores pointer events, so the chat underneath stays usable.
// The parent holds a ref to { drop(emoji[]) } and calls it to drop them from above.
export type RainHandle = { drop: (emoji: string[]) => void };
const LIFE = 7000, FADE = 1200, MAX = 60, SIZE = 34;

type Item = { body: Matter.Body; emoji: string; born: number };

export function EmojiRain({ handle }: { handle: React.Ref<RainHandle> }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const dropRef = useRef<((emoji: string[]) => void) | null>(null);
  useImperativeHandle(handle, () => ({ drop: (emoji) => dropRef.current?.(emoji) }), []);

  useEffect(() => {
    const canvas = cv.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || reducedMotion()) return;

    const { Engine, Bodies, Body, Composite } = Matter;
    const engine = Engine.create({ gravity: { y: 1.2 } });
    const items: Item[] = [];
    let walls: Matter.Body[] = [], raf = 0, last = 0, dpr = 1, running = false;

    const resize = () => {
      dpr = Math.min(2, devicePixelRatio || 1);
      canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
      Composite.remove(engine.world, walls);
      const t = 200;
      walls = [
        Bodies.rectangle(innerWidth / 2, innerHeight + t / 2, innerWidth * 3, t, { isStatic: true }),
        Bodies.rectangle(-t / 2, innerHeight / 2, t, innerHeight * 6, { isStatic: true }),
        Bodies.rectangle(innerWidth + t / 2, innerHeight / 2, t, innerHeight * 6, { isStatic: true }),
      ];
      Composite.add(engine.world, walls);
    };
    resize();
    addEventListener('resize', resize);

    const frame = (now: number) => {
      const dt = Math.min(32, now - (last || now)); last = now;
      Engine.update(engine, dt);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `${SIZE}px sans-serif`;
      for (let i = items.length - 1; i >= 0; i--) {
        const it = items[i], age = performance.now() - it.born;
        if (age > LIFE) { Composite.remove(engine.world, it.body); items.splice(i, 1); continue; }
        ctx.globalAlpha = age > LIFE - FADE ? (LIFE - age) / FADE : 1;
        ctx.save();
        ctx.translate(it.body.position.x, it.body.position.y);
        ctx.rotate(it.body.angle);
        ctx.fillText(it.emoji, 0, 0);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      if (items.length) raf = requestAnimationFrame(frame);
      else { running = false; last = 0; } // nothing left: stop drawing until the next drop
    };

    dropRef.current = (emoji) => {
      emoji.slice(0, 20).forEach((e, i) => {
        if (items.length >= MAX) return;
        const body = Bodies.circle(SIZE + Math.random() * Math.max(1, innerWidth - SIZE * 2), -SIZE - i * 40, SIZE * 0.5, {
          restitution: 0.55, friction: 0.2, frictionAir: 0.005,
        });
        Body.setVelocity(body, { x: (Math.random() - 0.5) * 6, y: 0 });
        Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.3);
        Composite.add(engine.world, body);
        items.push({ body, emoji: e, born: performance.now() });
      });
      if (!running && items.length) { running = true; raf = requestAnimationFrame(frame); }
    };

    return () => {
      dropRef.current = null;
      cancelAnimationFrame(raf); removeEventListener('resize', resize);
      Composite.clear(engine.world, false); Engine.clear(engine);
    };
  }, []);

  return <canvas ref={cv} aria-hidden="true" className="pointer-events-none fixed inset-0 z-40 h-full w-full" />;
}
