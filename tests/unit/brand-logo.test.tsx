// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { NeerguardLogo } from '../../src/components/brand/NeerguardLogo.tsx';

describe('NeerguardLogo brand icon', () => {
  it('renders the inline vector mark using the exact navy and teal palette', () => {
    const { container } = render(<NeerguardLogo size="sm" variant="mark" />);
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveClass('h-8', 'w-8', 'shrink-0');
    expect(svg?.innerHTML).toContain('#0b6e75');
    expect(svg?.innerHTML).toContain('#0f2942');
    expect(svg?.innerHTML).toContain('#ffffff');
    expect(svg?.querySelector('rect')).toBeNull();
  });

  it('renders the badge variant with a navy outer frame for light surfaces', () => {
    const { container } = render(<NeerguardLogo size="xs" variant="badge" />);
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
    expect(svg).toHaveClass('h-6', 'w-6');
    const rect = svg?.querySelector('rect');
    expect(rect).toHaveAttribute('fill', '#0f2942');
  });
});
