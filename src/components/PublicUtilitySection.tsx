/* FDS: F3-Component | Z1 draft, operations #1507 */
import { useEffect, useState } from 'react';
import { ResearchRooms } from './ResearchRooms';

const entries = [
  { name: 'Observe', description: 'Check global system observations at their source.', href: 'https://worldmonitor.app/', state: 'External resource' },
  { name: 'Verify', description: 'Practice separating claims from evidence.', href: '/lab/witness-challenge', state: 'Research preview' },
  { name: 'Discover', description: 'Find possible benefits and assistance.', href: 'https://www.usa.gov/benefit-finder', state: 'External resource' },
  { name: 'Understand', description: 'Explore AI behavior and calibration data.', href: '/observatory.html', state: 'Existing research' },
  { name: 'Participate', description: 'Explore research methods and exercises.', href: '/lab', state: 'Research preview' },
  { name: 'Outcomes', description: 'Inspect how actual human benefit is evaluated.', href: 'https://github.com/humanaios-ui/operations/issues/1043', state: 'Research record' },
] as const;

const evidence = [
  'IODA and RIPE Atlas are identified measurement sources.',
  'Raw measurement access is on hold.',
  'No global status conclusion is established: UNKNOWN.',
] as const;
const transcript = evidence.join(' ');

export function PublicUtilitySection() {
  const [mode, setMode] = useState<'text' | 'audio' | 'visual'>('text');
  const [audioStatus, setAudioStatus] = useState('');
  useEffect(() => () => {
    if (typeof window.speechSynthesis !== 'undefined') window.speechSynthesis.cancel();
  }, []);

  function changeMode(next: typeof mode) {
    if (typeof window.speechSynthesis !== 'undefined') window.speechSynthesis.cancel();
    setAudioStatus('');
    setMode(next);
  }
  function listen() {
    const speech = window.speechSynthesis;
    if (!speech || typeof window.SpeechSynthesisUtterance !== 'function') {
      setAudioStatus('Audio unavailable on this device. Read the transcript.');
      return;
    }
    const voice = speech.getVoices().find(v => v.localService && /^en(?:-|$)/i.test(v.lang));
    if (!voice) {
      setAudioStatus('No local English voice available. Read the transcript; no remote voice is used.');
      return;
    }
    speech.cancel();
    const utterance = new SpeechSynthesisUtterance(transcript);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.onend = () => setAudioStatus('Narration ended.');
    utterance.onerror = () => setAudioStatus('Narration stopped or unavailable. Read the transcript.');
    try { speech.speak(utterance); setAudioStatus('Narration requested.'); }
    catch { setAudioStatus('Audio unavailable. Read the transcript.'); }
  }
  return (
    <section aria-labelledby="public-utility-title" className="relative z-10 py-14 md:py-20">
      <div className="max-w-5xl mx-auto px-6">
        <p className="font-mono text-xs tracking-widest text-accent-amber mb-4">OPEN RESEARCH · PUBLIC UTILITY</p>
        <h1 id="public-utility-title" className="font-serif text-4xl md:text-6xl text-white font-light">Understand your world.</h1>
        <p className="font-serif text-2xl md:text-4xl text-accent-amber mt-2">Improve your circumstances.</p>
        <p className="text-silver mt-4">Choose an action. Inspect the evidence. Decide for yourself.</p>
        <nav aria-label="Public utilities" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-8">
          {entries.map(entry => (
            <a key={entry.name} href={entry.href} aria-label={`${entry.name} — ${entry.state}`} aria-describedby={`utility-description-${entry.name.toLowerCase()}`} className="block rounded-xl border border-[#554831] bg-[#1d1915]/90 p-5 hover:border-[#d4a04a] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d4a04a]">
              <span className="block text-xs text-accent-amber font-mono">{entry.state}</span>
              <span className="block text-xl text-white mt-2">{entry.name} <span aria-hidden="true">↗</span></span>
              <span id={`utility-description-${entry.name.toLowerCase()}`} className="block text-sm text-silver mt-2">{entry.description}</span>
            </a>
          ))}
        </nav>
        <ResearchRooms />
        <div className="mt-8 rounded-xl border border-[#554831] bg-[#1d1915]/90 p-5 md:p-7">
          <p className="font-mono text-xs text-accent-amber">RESEARCH SPOTLIGHT · HISTORICAL RESEARCH STATE</p>
          <h2 className="text-2xl text-white mt-2">Global system observability</h2>
          <p className="text-sm text-silver mt-2">Recorded December 1, 2026. Not live telemetry.</p>
          <div role="group" aria-label="Evidence presentation" className="flex flex-wrap gap-2 mt-4">
            {(['text','audio','visual'] as const).map(m => (
              <button key={m} type="button" aria-pressed={mode===m} onClick={() => changeMode(m)} className={`rounded-lg border border-[#d4a04a] px-4 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${mode===m ? 'bg-[#d4a04a] text-black' : 'text-white'}`}>{m==='text'?'Read':m==='audio'?'Listen':'Visualize'}</button>
            ))}
          </div>
          {mode==='visual' && <svg role="img" aria-labelledby="utility-evidence-title utility-evidence-desc" viewBox="0 0 320 124" className="w-full max-w-lg mt-4">
            <title id="utility-evidence-title">Two identified measurement sources; access held</title>
            <desc id="utility-evidence-desc">{transcript}</desc>
            <g stroke="#d4a04a" fill="none"><rect x="5" y="5" width="145" height="33" rx="5"/><rect x="170" y="5" width="145" height="33" rx="5"/><path d="M77 38 V52 L160 68 M242 38 V52 L160 68" strokeDasharray="4 4"/><rect x="50" y="68" width="220" height="48" rx="5"/></g>
            <g fill="#f4ebdf" textAnchor="middle" fontSize="12"><text x="77" y="26">IODA</text><text x="242" y="26">RIPE Atlas</text><text x="160" y="88">Access on hold</text><text x="160" y="105">Global status: UNKNOWN</text></g>
          </svg>}
          {mode==='audio' && <div className="flex flex-wrap gap-3 mt-4">
            <button type="button" onClick={listen} className="border border-[#d4a04a] rounded-lg px-4 py-2 text-white">Play narration</button>
            <button type="button" onClick={() => { window.speechSynthesis?.cancel(); setAudioStatus('Narration stopped.'); }} className="border border-[#d4a04a] rounded-lg px-4 py-2 text-white">Stop narration</button>
            <p role="status" className="w-full text-sm text-silver">{audioStatus}</p>
          </div>}
          <ul aria-label="Evidence transcript" className="mt-4 space-y-2 text-silver">
            {evidence.map(line => <li key={line}>{line}</li>)}
          </ul>
          <a className="inline-block mt-4 underline text-accent-amber" href="https://github.com/humanaios-ui/operations/issues/1506">Inspect research record</a>
          <p className="mt-4 text-sm text-silver">External resources are referrals, not integrated feeds. Public benefit has not yet been independently measured.</p>
        </div>
      </div>
    </section>
  );
}
