import { render, screen, within } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { ConnectedSpaces } from './ConnectedSpaces';

describe('ConnectedSpaces', () => {
  it('shows four truthful public doors and preserves the two kinds of family rooms', () => {
    render(<ConnectedSpaces />);
    const nav = screen.getByRole('navigation', {name: 'Connected projects'});
    const links = within(nav).getAllByRole('link');
    expect(links).toHaveLength(4);
    expect(within(nav).getByRole('link', {name: /Family Living Room/})).toHaveAttribute('href', '/living-room/index.html');
    expect(within(nav).getByRole('link', {name: /The Anderson Story/})).toHaveAttribute('href', '/family-story/index.html');
    expect(within(nav).getByRole('link', {name: /INTENT-OS and Resource Miner/})).toHaveAttribute('href', '/ecosystem.html');
    expect(within(nav).getByRole('link', {name: /Find Local Tattoo Artists/})).toHaveAttribute('href', '/flta.html');
    expect(screen.getByRole('link', {name:'AI Family Rooms'})).toHaveAttribute('href', '/family-rooms.html');
    expect(screen.getByText(/private workspace, submits a contribution/i)).toBeInTheDocument();
  });
});
