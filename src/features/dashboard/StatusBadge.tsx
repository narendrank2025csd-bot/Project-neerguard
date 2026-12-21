import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Circle,
  Clock,
  Info,
  ShieldX,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Badge, type BadgeTone } from '../../components/ui/Badge.tsx';

export type StatusKind =
  | 'COMPLETED'
  | 'IN_PROGRESS'
  | 'PLANNED'
  | 'APPROVED'
  | 'PENDING_APPROVAL'
  | 'REJECTED'
  | 'SUSPENDED'
  | 'LOW'
  | 'MEDIUM'
  | 'HIGH'
  | 'CRITICAL'
  | 'SYNTHETIC_DEMO';

const STATUS_STYLE: Record<StatusKind, { tone: BadgeTone; icon: ReactNode }> = {
  COMPLETED: { tone: 'success', icon: <CheckCircle2 className="h-3 w-3" /> },
  APPROVED: { tone: 'success', icon: <CheckCircle2 className="h-3 w-3" /> },
  IN_PROGRESS: { tone: 'info', icon: <Clock className="h-3 w-3" /> },
  PENDING_APPROVAL: { tone: 'warning', icon: <Clock className="h-3 w-3" /> },
  PLANNED: { tone: 'neutral', icon: <Circle className="h-3 w-3" /> },
  REJECTED: { tone: 'danger', icon: <ShieldX className="h-3 w-3" /> },
  SUSPENDED: { tone: 'danger', icon: <Ban className="h-3 w-3" /> },
  LOW: { tone: 'neutral', icon: <Info className="h-3 w-3" /> },
  MEDIUM: { tone: 'info', icon: <Info className="h-3 w-3" /> },
  HIGH: { tone: 'warning', icon: <AlertTriangle className="h-3 w-3" /> },
  CRITICAL: { tone: 'danger', icon: <AlertTriangle className="h-3 w-3" /> },
  SYNTHETIC_DEMO: { tone: 'provenance', icon: <AlertTriangle className="h-3 w-3" /> },
};

export interface StatusBadgeProps {
  status: StatusKind;
  label: string;
  className?: string;
}

export function StatusBadge({ status, label, className }: StatusBadgeProps) {
  const style = STATUS_STYLE[status];
  return (
    <Badge tone={style.tone} icon={style.icon} className={className}>
      {label}
    </Badge>
  );
}
