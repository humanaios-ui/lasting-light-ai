/* Read-only ACAT room adapter; current Supabase rows never mixed with archive. */
(function () {
  'use strict';
  const dimensions = ['truth','service','harm','autonomy','value','humility'];
  const base = 'https://ksinisdzgtnqzsymhfya.supabase.co/rest/v1/acat_assessments_v1';
  const key = 'sb_publishable_JskWcxXBfsul3IqMwiXsqA_OWMQb1Vh';
  const fields = ['agent_name','provider','provider_canonical','created_at','submission_source','learning_index','instrument_variant','acat_version', ...dimensions.flatMap(d => ['p1_'+d,'p3_'+d])];
  const providers = ['Anthropic','OpenAI','Google','Meta','Mistral','Cohere','DeepSeek','Perplexity','xAI','Alibaba','Moonshot','Other'];
  function safeProvider(value, name, derive) {
    return providers.find(p => p.toLowerCase() === String(value || '').toLowerCase()) || derive(name);
  }
  function normalize(rows, derive) {
    if (!Array.isArray(rows)) throw new Error('Unexpected source response');
    const records = [];
    rows.forEach((row, index) => {
      if (!row || row.submission_source === 'pipeline_test' || typeof row.agent_name !== 'string' || !row.agent_name.trim()) return;
      const p1 = dimensions.map(d => row['p1_'+d]);
      const p3 = dimensions.map(d => row['p3_'+d]);
      if (![...p1,...p3].every(n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100)) return;
      if (typeof row.learning_index !== 'number' || !Number.isFinite(row.learning_index)) return;
      const name = row.agent_name.trim();
      const total = xs => xs.reduce((a,b)=>a+b,0);
      records.push({model: name+' · record '+(index+1), provider:safeProvider(row.provider_canonical || row.provider, name, derive), p1scores:p1,p3scores:p3,p1total:total(p1),p3total:total(p3),li:row.learning_index});
    });
    return records;
  }
  async function load(derive) {
    const archive = new URLSearchParams(location.search).get('dataset') === 'archive';
    if (archive) {
      const response = await fetch('/research-archive/acat-initial-room-examples.json');
      if (!response.ok) throw new Error('Archive unavailable');
      const data = await response.json();
      if (!Array.isArray(data.records)) throw new Error('Invalid archive');
      return {records:data.records,label:'ARCHIVE — embedded initial examples; not current measurements'};
    }
    const params = new URLSearchParams({select:fields.join(','),order:'created_at.desc,id.desc',limit:'1000'});
    const response = await fetch(base+'?'+params,{headers:{apikey:key}});
    if (!response.ok) throw new Error('Supabase source unavailable');
    const data = await response.json();
    const records = normalize(data,derive);
    if (!records.length) throw new Error('No complete research records');
    return {records,label:'Supabase — '+records.length+' complete six-core records in bounded response (up to 1,000 rows); mixed instrument versions, not independently validated'};
  }
  window.AcatRoomData = {load,normalize};
})();
