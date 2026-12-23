import { cn } from '../ui/cn.ts';

export type NeerguardLogoSize = 'xs' | 'sm' | 'md' | 'lg';
export type NeerguardLogoVariant = 'badge' | 'mark';

export interface NeerguardLogoProps {
  size?: NeerguardLogoSize;
  variant?: NeerguardLogoVariant;
  className?: string;
}

const SIZE_CLASSES: Record<NeerguardLogoSize, string> = {
  xs: 'h-6 w-6',
  sm: 'h-8 w-8',
  md: 'h-9 w-9',
  lg: 'h-10 w-10',
};

/**
 * Lightweight vector brand mark for PROJECT NEERGUARD:
 * a civic shield enclosing a water droplet with an interior geographic signal node,
 * rendered strictly in the existing civic navy (#0f2942) and water teal (#0b6e75) palette.
 */
export function NeerguardLogo({
  size = 'sm',
  variant = 'mark',
  className,
}: NeerguardLogoProps) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
      className={cn('shrink-0', SIZE_CLASSES[size], className)}
    >
      {variant === 'badge' ? <rect width="40" height="40" rx="9" fill="#0f2942" /> : null}
      <path
        d={
          variant === 'badge'
            ? 'M20 5.5L31.5 9.8V19C31.5 26.5 26.5 32.3 20 35C13.5 32.3 8.5 26.5 8.5 19V9.8L20 5.5Z'
            : 'M20 3L34 8.2V19C34 27.9 28 34.7 20 37.8C12 34.7 6 27.9 6 19V8.2L20 3Z'
        }
        fill="#0b6e75"
      />
      <path
        d={
          variant === 'badge'
            ? 'M20 11.4C20 11.4 13.7 18.6 13.7 23.0C13.7 26.5 16.5 29.3 20 29.3C23.5 29.3 26.3 26.5 26.3 23.0C26.3 18.6 20 11.4 20 11.4Z'
            : 'M20 9.6C20 9.6 12.6 18.1 12.6 23.3C12.6 27.4 15.9 30.7 20 30.7C24.1 30.7 27.4 27.4 27.4 23.3C27.4 18.1 20 9.6 20 9.6Z'
        }
        fill="#ffffff"
      />
      <path
        d={
          variant === 'badge'
            ? 'M16.9 21.8C17.7 20.5 18.8 19.8 20 19.8C21.2 19.8 22.3 20.5 23.1 21.8'
            : 'M16.3 21.9C17.2 20.4 18.5 19.6 20 19.6C21.5 19.6 22.8 20.4 23.7 21.9'
        }
        stroke="#0b6e75"
        strokeWidth={variant === 'badge' ? '1.65' : '1.8'}
        strokeLinecap="round"
      />
      <circle cx="20" cy={variant === 'badge' ? '24.5' : '25.1'} r={variant === 'badge' ? '2.1' : '2.35'} fill="#0f2942" />
    </svg>
  );
}
