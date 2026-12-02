import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { PublicUtilitySection } from './PublicUtilitySection';
describe('PublicUtilitySection', () => {
  it('exposes six utility links and keeps referrals explicit', () => {
    render(<PublicUtilitySection />);
    const nav = screen.getByRole('navigation', {name: 'Public utilities'});
    expect(nav.querySelectorAll('a')).toHaveLength(6);
    expect(screen.getByRole('link', {name: 'Observe — External resource'})).toHaveAttribute('href','https://worldmonitor.app/');
    expect(screen.getByText(/not live telemetry/i)).toBeInTheDocument();
  });
  it('retains the same uncertainty across presentations', () => {
    render(<PublicUtilitySection />);
    for (const name of ['Visualize','Listen','Read']) {
      fireEvent.click(screen.getByRole('button',{name}));
      expect(screen.getByText('Raw measurement access is on hold.')).toBeInTheDocument();
      expect(screen.getByText('No global status conclusion is established: UNKNOWN.')).toBeInTheDocument();
    }
  });
  it('provides a visual text alternative and a manual audio fallback', () => {
    render(<PublicUtilitySection />);
    fireEvent.click(screen.getByRole('button',{name:'Visualize'}));
    expect(screen.getByRole('img',{name:/two identified measurement sources/i})).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Listen'}));
    fireEvent.click(screen.getByRole('button',{name:'Play narration'}));
    expect(screen.getByRole('status')).toHaveTextContent(/audio unavailable|no local english voice/i);
    expect(screen.getByRole('list',{name:'Evidence transcript'})).toBeInTheDocument();
  });
});
