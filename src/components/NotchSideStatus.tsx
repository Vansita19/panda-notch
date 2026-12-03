import type {CSSProperties} from 'react';
import {ListTodo, Timer} from 'lucide-react';
import {ClosedTaskCount} from './ClosedTaskCount';
import './side-status.css';

type Props = {
  done: number;
  total: number;
  timerRunning: boolean;
  closing: boolean;
  timerLabel: string;
  onTasks: () => void;
  onFocus: () => void;
};

// Includes the gap between a pod and the panel. Reserve equal space on
// both sides so the main notch stays centered on the physical camera.
const sideStatusWidth = 62;
const sideStatusGap = 26;
export const notchSideReserve = 2 * (sideStatusWidth + sideStatusGap);
const sideGeometry = {
  '--side-status-width': `${sideStatusWidth}px`,
  '--side-status-gap': `${sideStatusGap}px`,
} as CSSProperties;

export function NotchSideStatus({done, total, closing, timerRunning, timerLabel, onTasks, onFocus}: Props) {
  if (total <= 0 && !timerRunning) return null;
  const showTaskIcon = String(done).length + String(total).length <= 4;

  return <div className="notch-side-status" data-notch-side-status="" style={sideGeometry} inert={closing} aria-hidden={closing || undefined}
    onPointerDown={event => event.stopPropagation()}
    onClick={event => event.stopPropagation()}>
    {total > 0 && <div className="notch-side-pod notch-side-tasks" data-icon={showTaskIcon}>
      {showTaskIcon && <ListTodo aria-hidden="true" size={12} strokeWidth={1.8}/>}
      <ClosedTaskCount done={done} total={total} onOpen={onTasks}/>
    </div>}
    {timerRunning && <button type="button" className="notch-side-pod notch-side-timer"
      aria-label={`Open timer, ${timerLabel} remaining`} title="Open focus timer" onClick={onFocus}>
      <Timer aria-hidden="true" size={12} strokeWidth={1.8}/>
      <span>{timerLabel}</span>
    </button>}
  </div>;
}
