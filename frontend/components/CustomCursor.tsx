'use client';
import { useEffect } from 'react';

export default function CustomCursor() {
  useEffect(() => {
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!finePointer || prefersReducedMotion) return;

    document.documentElement.classList.add('has-custom-cursor');
    const cursor = document.createElement('div');
    cursor.id = 'ssq-cursor';
    cursor.setAttribute('aria-hidden', 'true');
    cursor.innerHTML =
      '<svg width="20" height="22" viewBox="0 0 22 24" fill="none"><path d="M2 2L19 10.5L11.5 12.8L8.5 20.5L2 2Z"/></svg>';
    document.body.appendChild(cursor);

    let tx = 0;
    let ty = 0;
    let rafId: number | null = null;

    const render = () => {
      cursor.style.transform = `translate3d(${tx - 2}px, ${ty - 2}px, 0)`;
      rafId = null;
    };

    const onMove = (e: MouseEvent) => {
      tx = e.clientX;
      ty = e.clientY;
      const target = e.target as HTMLElement | null;
      const overInput = Boolean(target && target.closest('input, textarea, select'));
      cursor.classList.toggle('is-visible', !overInput);
      const interactive = Boolean(
        target && target.closest('a, button, [role="button"], .dir-row, summary, label[for]')
      );
      cursor.classList.toggle('is-hovering', interactive);
      if (rafId === null) rafId = window.requestAnimationFrame(render);
    };

    const onLeave = () => cursor.classList.remove('is-visible');
    const onDown = () => cursor.classList.add('is-pressed');
    const onUp = () => cursor.classList.remove('is-pressed');

    document.addEventListener('mousemove', onMove, { passive: true });
    document.addEventListener('mouseleave', onLeave);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('mouseup', onUp);

    return () => {
      document.documentElement.classList.remove('has-custom-cursor');
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseleave', onLeave);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('mouseup', onUp);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      cursor.remove();
    };
  }, []);

  return null;
}
