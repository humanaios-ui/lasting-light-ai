/* LDER prototype: deterministic local navigation assistance. No AI, data collection or remote calls. */
(()=>{
  'use strict';
  const replies={
    national:'Start with twenty-four historical records below, including twelve additional Native nation treaties. Each has a link to its source. Each has an illustrative background, documentary sources, and limits; this is a selected set, not a complete timeline. Native history is part of the story from before the United States began.',
    sources:'A document can prove what its author or institution recorded. It cannot, alone, prove every interpretation. This room links to the original source, names its limits, and keeps disagreements visible.',
    family:'The Family Room leads to the existing Anderson Story reader and local memory drafts. The 1992 manuscript remains unchanged. No shared accounts or family publishing are active in this preview.',
    privacy:'Reading here requires no account. These source links open official sites only when you select them. Family login, private research and public submissions are planned, not enabled.',
    contribute:'Yes. Family memories can be saved without proof of every detail. Choose the family edition and Add a memory. Your photo and words remain a private local draft; sharing or historical verification is a separate review.'
  };
  const output=document.getElementById('lder-reply');
  for(const button of document.querySelectorAll('[data-lder]')){
    button.addEventListener('click',()=>{
      const answer=replies[button.dataset.lder];
      if(answer && output)output.textContent=answer;
    });
  }
})();

/* Optional client-side topic filter. No network, analytics or storage. */
(()=>{const buttons=[...document.querySelectorAll('[data-history-filter]')];const cards=[...document.querySelectorAll('[data-history-tags]')];const count=document.getElementById('history-count');for(const button of buttons){button.addEventListener('click',()=>{const tag=button.dataset.historyFilter;let shown=0;for(const card of cards){const match=tag==='all'||card.dataset.historyTags.split(' ').includes(tag);card.hidden=!match;if(match)shown++;}for(const b of buttons)b.setAttribute('aria-pressed',String(b===button));if(count)count.textContent='Showing '+shown+' of '+cards.length+' selected records.';});}})();
