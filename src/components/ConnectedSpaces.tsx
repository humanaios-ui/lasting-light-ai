/* Public navigation only. No account handoff or private source transfer. */
const spaces = [
  {
    name: 'Family Living Room',
    description: 'Meet LDER. Explore 24 source-linked historical cards, including Native nation treaty history.',
    detail: 'Read-only history preview · No account',
    href: '/living-room/index.html',
  },
  {
    name: 'The Anderson Story',
    description: 'Read the original family manuscript from your own device. Keep memories and photographs as local drafts.',
    detail: 'Family reader · Files remain on your device',
    href: '/family-story/index.html',
  },
  {
    name: 'INTENT-OS and Resource Miner',
    description: 'Understand how human intentions, evidence and possible resources connect. Personal workspaces stay private.',
    detail: 'Public system map · Private workspace not linked',
    href: '/ecosystem.html',
  },
  {
    name: 'Find Local Tattoo Artists',
    description: 'See the FLTA project and its controlled portfolio and review approach. No live sign-up or booking here.',
    detail: 'Public project introduction · Live service not confirmed',
    href: '/flta.html',
  },
] as const;

export function ConnectedSpaces() {
  return (
    <section aria-labelledby="connected-spaces-title" className="relative z-10 py-12 md:py-16 border-t border-[#554831]/60">
      <div className="max-w-5xl mx-auto px-6">
        <p className="font-mono text-xs tracking-widest text-accent-amber mb-3">CONNECTED SPACES · PUBLIC ENTRANCES</p>
        <h2 id="connected-spaces-title" className="font-serif text-3xl md:text-5xl font-light text-white">
          Explore together. Keep control.
        </h2>
        <p className="text-silver mt-3 max-w-3xl leading-relaxed">
          Four useful doors. Each leads to an existing public research or project surface.
          Nothing here grants access to a private workspace, submits a contribution, or verifies a personal claim.
        </p>
        <nav aria-label="Connected projects" className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-7">
          {spaces.map((space) => (
            <a key={space.name} href={space.href}
              className="block rounded-xl border border-[#554831] bg-[#1d1915]/95 p-5 hover:border-[#d4a04a] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d4a04a] no-underline">
              <span className="block font-mono text-xs text-accent-amber">{space.detail}</span>
              <span className="block font-serif text-2xl text-white mt-2">{space.name}</span>
              <span className="block text-sm text-silver mt-2 leading-relaxed">{space.description}</span>
              <span aria-hidden="true" className="block text-accent-amber text-sm mt-4">Explore →</span>
            </a>
          ))}
        </nav>
        <p className="text-xs text-silver mt-5">
          Looking for research into AI provider families? The existing{' '}
          <a className="underline text-accent-amber" href="/family-rooms.html">AI Family Rooms</a>
          {' '}and <a className="underline text-accent-amber" href="/recording-hall.html">Recording Hall</a>
          remain separate from human-family genealogy.
        </p>
      </div>
    </section>
  );
}
