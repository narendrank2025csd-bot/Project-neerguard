import { ChevronDown, LogOut, ShieldCheck, User } from 'lucide-react';
import type { AuthenticatedUserDto } from '../../../shared/auth.ts';
import type { Messages } from '../../i18n/index.ts';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../ui/DropdownMenu.tsx';

export interface UserMenuProps {
  profile: AuthenticatedUserDto;
  t: Messages;
  onLogout: () => void | Promise<void>;
}

export function UserMenu({ profile, t, onLogout }: UserMenuProps) {
  const roleLabel = profile.role ? t.roles[profile.role] : t.roles.UNASSIGNED;
  const scopeLabel = profile.scope.hasStatewideRead
    ? t.shell.statewide
    : `${t.shell.scopedCounts}: ${profile.scope.districtIds.length} / ${profile.scope.zoneIds.length}`;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="inline-flex h-9 max-w-[220px] shrink-0 items-center gap-2 rounded-sm border border-border-default bg-surface-card px-2.5 text-left text-xs text-ink-primary transition-colors duration-150 hover:bg-surface-hover cursor-pointer"
          aria-label={t.topbar.userMenu}
        >
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-sm bg-civic-navy text-ink-inverse">
            <User className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <span className="hidden min-w-0 flex-col sm:flex">
            <span className="truncate font-semibold text-ink-primary">
              {profile.fullName}
            </span>
          </span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="space-y-1">
          <p className="truncate text-sm font-semibold text-civic-navy">{profile.fullName}</p>
          <p className="truncate text-xs text-ink-muted">{profile.email}</p>
          <div className="flex items-center gap-1.5 pt-1 text-xs font-medium text-ink-secondary">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-water-teal" aria-hidden="true" />
            <span className="truncate">{roleLabel}</span>
          </div>
          <p className="text-xs text-ink-muted tabular-nums">{scopeLabel}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem danger onSelect={() => void onLogout()}>
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t.nav.logout}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
