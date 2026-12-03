import {useLayoutEffect, useRef} from 'react';
import {bindPullToDetach, panelPullTransform} from '../pull-to-detach.mjs';
import './pull-to-detach.css';

export type TearOffGeometry = {
  x: number;
  y: number;
  width: number;
  height: number;
  restHeight?: number;
  pointerX: number;
  pointerY: number;
};

type Props = {
  onActiveChange: (active: boolean) => void;
  onDetach: () => void;
  onTearOff?: (geometry: TearOffGeometry) => void;
  onTearOffSettled?: () => void;
  reducedMotion?: boolean;
};

export function PullToDetach(props: Props) {
  const actions = useRef(props);
  const grip = useRef<HTMLButtonElement>(null);
  const canTearOff = Boolean(props.onTearOff);
  const canSettle = canTearOff && Boolean(props.onTearOffSettled);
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
    let detachedExtension = 0;
    let measuringArrival = false;
    let heldAnimations: Animation[] = [];
    function measureEdge() {
      // The visual can retain a much taller native canvas after switching
      // views. This anchor follows its actual clipped bottom instead.
      const bottom = anchor.getBoundingClientRect().top;
      height = Math.max(1, bottom - surface.getBoundingClientRect().top);
      availablePull = Math.max(0, window.screen.height - bottom - 16);
      measuringArrival = surface.hasAttribute('data-moving');
    }

    function holdFootprint() {
      surface.dataset.tearOffFootprint = 'held';
      if (!surface.hasAttribute('data-moving')) return;
      // A pull can cross the threshold halfway through opening. Keep the
      // shell and its grip at precisely the footprint being handed to AppKit.
      const edges: [Element, string][] = [[visual, 'clipPath'], [overlay, 'transform']];
      for (const wing of surface.querySelectorAll('.rail-leading, .rail-menu')) edges.push([wing, 'translate']);
      for (const [node, property] of edges) {
        for (const animation of node.getAnimations()) {
          const effect = animation.effect;
          if (animation.playState !== 'running' || !(effect instanceof KeyframeEffect) ||
              !effect.getKeyframes().some(frame => property in frame)) continue;
          const time = animation.currentTime;
          animation.pause();
          if (time !== null) animation.currentTime = time;
          heldAnimations.push(animation);
        }
      }
      measureEdge();
      if (paintedTravel) visual.style.transform = panelPullTransform(height, paintedTravel, reducedMotion());
    }

    function releaseFootprint() {
      delete surface.dataset.tearOffFootprint;
      surface.style.removeProperty('translate');
      for (const animation of heldAnimations) if (animation.playState === 'paused') animation.play();
      heldAnimations = [];
    }

    return bindPullToDetach(button, {
      reducedMotion,
      onActiveChange: active => {
        if (active) measureEdge();
        actions.current.onActiveChange(active);
      },
      onDetach: () => actions.current.onDetach(),
      onTearOffSettled: canSettle ? () => actions.current.onTearOffSettled?.() : undefined,
      onTearOff: canTearOff ? (event: PointerEvent) => {
        if (canSettle) holdFootprint();
        const bounds = surface.getBoundingClientRect();
        // The canvas can retain the width of a previous view. Its inset
        // clips equally on both sides of the painted panel during sizing.
        const clip = getComputedStyle(visual).clipPath;
        const horizontalInset = Number(clip.match(/^inset\(\S+\s+([\d.]+)px/)?.[1] ?? 0);
        const width = visual.offsetWidth - 2 * horizontalInset;
        detachedExtension = paintedTravel;
        actions.current.onTearOff?.({
          x: bounds.left + (bounds.width - width) / 2,
          y: bounds.top,
          width,
          height: height + paintedTravel,
          ...(canSettle ? {restHeight: height} : {}),
          pointerX: event.clientX,
          pointerY: event.clientY,
        });
      } : undefined,
      paint: (travel, ready, detached) => {
        if (!detached && surface.dataset.tearOffFootprint === 'held') releaseFootprint();
        // Follow an interrupted opening animation to its final edge. A
        // settled panel needs no layout reads in the pointer/frame loop.
        if (!detached && travel && (measuringArrival || surface.hasAttribute('data-moving'))) measureEdge();
        const distance = Math.min(availablePull, travel);
        paintedTravel = distance;
        // On release the short edge stays in the user's hand. As the panel
        // regains its original height, its top travels away from the screen edge.
        const topOffset = detached ? detachedExtension - distance : 0;
        if (topOffset) surface.style.translate = `0 ${topOffset}px`;
        else surface.style.removeProperty('translate');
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
        return distance;
      }
    });
  }, [canTearOff, canSettle]);

  return <div className="notch-pull">
    <button ref={grip} type="button" className="notch-pull-grip"
      aria-label="Pull down to open Panda in a window" title="Pull down to open in a window">
      <span aria-hidden="true"/>
    </button>
  </div>;
}
