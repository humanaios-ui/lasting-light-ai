import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { ResearchRooms } from './ResearchRooms';

describe('ResearchRooms', () => {
  it('switches between existing room groups and separates audio from exhibitions', () => {
    render(<ResearchRooms />);
    expect(screen.getByRole('link', {name: 'Music Hall'})).toHaveAttribute('href', '/music-hall.html');
    expect(screen.getByRole('link', {name: 'Recording Hall'})).toHaveAttribute('href', '/recording-hall.html');
    fireEvent.click(screen.getByRole('button', {name: /The Source/}));
    expect(screen.getByRole('link', {name: 'Global telemetry sources'})).toHaveAttribute('href','https://github.com/humanaios-ui/operations/issues/1506');
    expect(screen.getByText(/access held/i)).toBeInTheDocument();
    expect(screen.queryByRole('link', {name: 'Music Hall'})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', {name: /The Commons/}));
    expect(screen.getByRole('link', {name: 'Writable Wall'})).toHaveAttribute('href','/writable-wall.html');
    expect(screen.getByText(/submissions do not persist/i)).toBeInTheDocument();
    expect(screen.getByText(/INTENT-OS remains private/i)).toBeInTheDocument();
    expect(screen.getByRole('link', {name: 'Family Living Room'})).toHaveAttribute('href', '/living-room/index.html');
    expect(screen.getByRole('link', {name: 'Family Story reader'})).toHaveAttribute('href', '/family-story/index.html');
    expect(screen.getByRole('link', {name: 'FLTA project'})).toHaveAttribute('href', '/flta.html');
    fireEvent.click(screen.getByRole('button', {name: /The Source/}));
    expect(screen.getByRole('link', {name: 'INTENT-OS public map'})).toHaveAttribute('href', '/ecosystem.html');
    fireEvent.click(screen.getByRole('button', {name: /The Luminarium/}));
    expect(screen.getByRole('link', {name: 'Family Rooms'})).toHaveAttribute('href', '/family-rooms.html');
  });
});
