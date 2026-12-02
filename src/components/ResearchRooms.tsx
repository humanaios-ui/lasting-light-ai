/* FDS: F3-Component | Z1 proposed navigation, operations #1507 */
import { useState } from 'react';

const pools = [
  { name: 'The Source', purpose: 'Find the evidence and understand how it was collected.', color: '#a0c8c0', rooms: [
    { name: 'Research methods', href: '/methods.html', note: 'Methods and instrument limitations.' },
    { name: 'ACAT research', href: '/research.html', note: 'Research record; instrument version reconciliation pending.' },
    { name: 'Research and corrections', href: '/living-pools.html', note: 'Hypotheses, external tests, failures and source-linked correction loop.' },
    { name: 'Project research map', href: '/project-research.html', note: 'How four independent products test one shared evidence method.' },
    { name: 'Global telemetry sources', href: 'https://github.com/humanaios-ui/operations/issues/1506', note: 'Access held; no live global status claim.' },
  ] },
  { name: 'The Luminarium', purpose: 'Read, compare, visualize and listen to research.', color: '#d4a04a', rooms: [
    { name: 'Observatory', href: '/observatory.html', note: 'Dataset views; counts and instrument versions under reconciliation.' }, name: 'Evidence Galaxy', href: '/evidence-galaxy.html', note: 'Optional illustrated map; the same public research remains available as standard links.' },
    { name: 'Observatory', href: '/observatory.html', note: 'Dataset views; counts and instrument versions under reconciliation.' },
    { name: 'External experiment mapping', href: '/living-pools.html#living-pools', note: 'Conceptual comparisons only; not empirical equivalence.' },
    { name: 'Calibration Garden', href: '/observability-garden.html', note: 'Research prototype; browser behavior not independently verified.' },
    { name: 'Lantern Room', href: '/lantern-room.html', note: 'Model-level view; select a provider via the Garden.' },
    { name: 'Lumina Tide Pool', href: '/lumina_tide_pool_v2.html', note: 'Visual encoding; calibration claims are not independently validated.' },
    { name: 'Music Hall', href: '/music-hall.html', note: 'Experimental six-dimension sonification; not a trust score.' },
    { name: 'Family Rooms', href: '/family-rooms.html', note: 'Provider comparisons; historical instrument scope.' },
    { name: 'Recording Hall', href: '/recording-hall.html', note: 'Exhibition of creative artifacts; not proof of interior experience.' },
  ] },
  { name: 'The Commons', purpose: 'Explore collaboration, challenge and research participation.', color: '#b4a0d6', rooms: [
    { name: 'Living Laboratory', href: '/lab', note: 'Research previews; no new enrollment authorized.' },
    { name: 'Witness Arena', href: '/witness-arena.html', note: 'Independent audit protocol; not live adjudication.' },
    { name: 'AI Section', href: '/ai-section.html', note: 'Archive of AI-generated creative artifacts.' },
    { name: 'Symbiont', href: '/the-improvisation.html', note: 'Research prototype; simulated interaction is not verified autonomous agency.' },
    { name: 'Writable Wall', href: '/writable-wall.html', note: 'Prototype; submissions do not persist. Do not enter private data.' },
    { name: 'Corrections trail', href: '/living-pools.html#corrections', note: 'Feedback evidence, test limits and correction status.' },
    { name: 'Apart review workstream', href: 'https://github.com/humanaios-ui/operations/issues/1114', note: 'Source-reviewed public summary. Original private feedback is not exposed.' },
  ] },
] as const;

export function ResearchRooms() {
  const [selected, setSelected] = useState(1);
  const pool = pools[selected];
  return (
    <section aria-labelledby="research-rooms-title" className="mt-8 rounded-xl border border-[#554831] bg-[#1d1915]/90 p-5 md:p-7">
      <p className="font-mono text-xs tracking-widest text-accent-amber">EXPLORE THE RESEARCH SPACES</p>
      <h2 id="research-rooms-title" className="text-2xl text-white mt-2">Living Pools · research and corrections.</h2>
      <p className="text-sm text-silver mt-2">Three existing pools, one evidence cycle. Publication and feedback return to research; no new approval system.</p>
      <div role="group" aria-label="Research pools" className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-5">
        {pools.map((p, i) => (
          <button key={p.name} type="button" aria-pressed={selected === i} onClick={() => setSelected(i)} style={{borderColor: p.color}} className={`text-left rounded-lg border p-3 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${selected === i ? 'bg-white/10' : ''}`}>
            <span className="block text-xs font-mono" style={{color: p.color}}>0{i+1}</span>
            <span className="block">{p.name}</span>
          </button>
        ))}
      </div>
      <div className="mt-4" aria-live="polite">
        <h3 className="text-xl text-white">{pool.name}</h3>
        <p className="text-sm text-silver mt-1">{pool.purpose}</p>
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4">
          {pool.rooms.map(room => (
            <li key={room.name} className="rounded-lg border border-[#554831] p-3">
              <a href={room.href} className="underline text-accent-amber focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">{room.name}</a>
              <p className="text-sm text-silver mt-1">{room.note}</p>
            </li>
          ))}
        </ul>
      </div>
      <div className="mt-5 border-t border-[#554831] pt-4">
        <h3 className="text-lg text-white">Witness guidance</h3>
        <p className="text-sm text-silver mt-1">Inspect a claim, its evidence and its limits. Navigation does not certify a result.</p>
        <div className="flex flex-wrap gap-x-5 gap-y-2 mt-3">
          <a href="/lab/witness-challenge" className="underline text-accent-amber">Practice verification</a>
          <a href="/system-findings" className="underline text-accent-amber">Inspect system findings</a>
          <a href="/operations-window.html" className="underline text-accent-amber">Inspect public operations records</a>
          <a href="/funding.html" className="underline text-accent-amber">Explore resource research</a>
        </div>
        <p className="text-sm text-silver mt-3">INTENT-OS remains private. Public resource references are not verified eligibility or permission to act.</p>
      </div>
    </section>
  );
}
