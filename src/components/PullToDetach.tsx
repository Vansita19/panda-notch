import {useLayoutEffect, useRef} from 'react';
import {bindPullToDetach, panelPullTransform} from '../pull-to-detach.mjs';
import './pull-to-detach.css';

export type TearOffGeometry = {
  x: number;
  y: number;
  width: number;
  height: number;
  pointerX: number;
  pointerY: number;
};

type Props = {
  onActiveChange: (active: boolean) => void;
  onDetach: () => void;
  onTearOff?: (geometry: TearOffGeometry) => void;
  reducedMotion?: boolean;
};

export function PullToDetach(props: Props) {
  const actions = useRef(props);
  const grip = useRef<HTMLButtonElement>(null);
  const canTearOff = Boolean(props.onTearOff);
  useLayoutEffect(() => { actions.current = props; });
  useLayoutEffect(() => {
    const button = grip.current;
    const anchor = button?.closest<HTMLElement>('.notch-pull-anchor');
    const overlay = button?.closest<HTMLElement>('.toast-position');
    const surface = button?.closest<HTMLElement>('.notch-surface');
    const visual = surface?.querySelector<HTMLElement>('.notch-visual');
    if (!button || !anchor || !overlay || !surface || !visual) return;

    const systemMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const reducedMotion = () => actions.current.reducedMotion || systemMotion.matches;
    let height = 0;
    let availablePull = 0;
    let paintedTravel = 0;
    let measuringArrival = false;
    function measureEdge() {
      // The visual can retain a much taller native canvas after switching
      // views. This anchor follows its actual clipped bottom instead.
      const bottom = anchor.getBoundingClientRect().top;
      height = Math.max(1, bottom - surface.getBoundingClientRect().top);
      availablePull = Math.max(0, window.screen.height - bottom - 16);
      measuringArrival = surface.hasAttribute('data-moving');
    }
    return bindPullToDetach(button, {
      reducedMotion,
      onActiveChange: active => {
        if (active) measureEdge();
        actions.current.onActiveChange(active);
      },
      onDetach: () => actions.current.onDetach(),
      onTearOff: canTearOff ? (event: PointerEvent) => {
        const bounds = surface.getBoundingClientRect();
        // The canvas can retain the width of a previous view. Its inset
        // clips equally on both sides of the painted panel during sizing.
        const clip = getComputedStyle(visual).clipPath;
        const horizontalInset = Number(clip.match(/^inset\(\S+\s+([\d.]+)px/)?.[1] ?? 0);
        const width = visual.offsetWidth - 2 * horizontalInset;
        actions.current.onTearOff?.({
          x: bounds.left + (bounds.width - width) / 2,
          y: bounds.top,
          width,
          height: height + paintedTravel,
          pointerX: event.clientX,
          pointerY: event.clientY,
        });
      } : undefined,
      paint: (travel, ready) => {
        // Follow an interrupted opening animation to its final edge. A
        // settled panel needs no layout reads in the pointer/frame loop.
        if (travel && (measuringArrival || surface.hasAttribute('data-moving'))) measureEdge();
        const distance = Math.min(availablePull, travel);
        paintedTravel = distance;
        if (distance) {
          visual.style.transformOrigin = '50% 0';
          visual.style.transform = panelPullTransform(height, distance, reducedMotion());
          overlay.style.setProperty('--pull-offset', `${distance}px`);
          button.style.transform = `translate(-50%, ${distance}px)`;
        } else {
          visual.style.removeProperty('transform');
          visual.style.removeProperty('transform-origin');
          overlay.style.removeProperty('--pull-offset');
          button.style.removeProperty('transform');
        }
        button.toggleAttribute('data-ready', ready);
      }
    });
  }, [canTearOff]);

  return <div className="notch-pull">
    <button ref={grip} type="button" className="notch-pull-grip"
      aria-label="Pull down to open Panda in a window" title="Pull down to open in a window">
      <span aria-hidden="true"/>
    </button>
  </div>;
}
