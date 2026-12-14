/* llmwiki client behavior: search, navigation drawer, metadata anchor and the research map. */

const SEARCH_COPY={
  zh:{loading:'正在加载搜索索引…',error:'搜索暂时不可用，请刷新页面重试。',emptyTitle:'没有找到页面',emptyHint:'换个关键词试试：主题、标签、论文名或英文标题。',count:n=>`找到 ${n} 个页面`,
    kinds:{topic:'专题',source:'论文笔记',entity:'方法实体',claim:'证据判断',question:'开放问题',portal:'入口',graph:'地图'},other:'文档'},
  en:{loading:'Loading search index…',error:'Search is unavailable right now. Please reload the page.',emptyTitle:'No pages found',emptyHint:'Try another keyword: a topic, tag, paper name or Chinese title.',count:n=>`${n} page${n===1?'':'s'} found`,
    kinds:{topic:'Topic',source:'Paper note',entity:'Entity',claim:'Claim',question:'Question',portal:'Portal',graph:'Map'},other:'Document'}
};
// Readers usually want the synthesized page first; internal documents rank last.
const SEARCH_KIND_WEIGHT={topic:40,entity:24,claim:20,question:20,source:12,portal:8,graph:8};
const SEARCH_LIMIT=12;

function rankSearch(pages,query,lang){
  const tokens=query.toLowerCase().split(/\s+/).filter(Boolean);
  const phrase=tokens.join(' ');
  return pages.map(page=>{
    const haystack=(page.search_text||`${page.title} ${page.title_en||''} ${page.slug}`).toLowerCase();
    if(!tokens.every(token=>haystack.includes(token))) return null;
    const title=(lang==='en' ? (page.title_en||page.title) : page.title).toLowerCase();
    const other=(lang==='en' ? page.title : (page.title_en||'')).toLowerCase();
    let score=SEARCH_KIND_WEIGHT[page.kind]||0;
    if(title.startsWith(phrase)) score+=60;
    else if(title.includes(phrase)||other.includes(phrase)) score+=40;
    score+=tokens.filter(token=>title.includes(token)).length*10;
    return {page,score};
  }).filter(Boolean).sort((a,b)=>b.score-a.score||a.page.title.localeCompare(b.page.title)).slice(0,SEARCH_LIMIT).map(hit=>hit.page);
}

function initSearch(){
  const form=document.querySelector('.search-box');
  const input=document.getElementById('site-search');
  const box=document.getElementById('search-results');
  const status=document.getElementById('search-status');
  if(!form||!input||!box) return;
  const lang=document.documentElement.lang==='en' ? 'en' : 'zh';
  const copy=SEARCH_COPY[lang];
  const href=document.querySelector('link[rel="stylesheet"]').getAttribute('href');
  const prefix=href.replace(/assets\/wiki\.css(?:\?v=[^#]+)?$/,'');
  const version=document.body.dataset.assetVersion || '';
  let pages=null;
  let failed=false;
  let dismissed=false;  // Escape closed the list; don't reopen when focus returns to the input
  const announce=text=>{ if(status) status.textContent=text; };
  const open=()=>{ box.classList.add('is-open'); input.setAttribute('aria-expanded','true'); };
  const close=()=>{ box.classList.remove('is-open'); input.setAttribute('aria-expanded','false'); };
  const message=(title,hint,kind)=>{
    const node=document.createElement('p'); node.className=`search-state search-state--${kind}`;
    node.textContent=title;
    if(hint){ const small=document.createElement('small'); small.textContent=hint; node.appendChild(small); }
    box.replaceChildren(node); open(); announce(hint ? `${title}。${hint}` : title);
  };
  const results=()=>[...box.querySelectorAll('a.search-hit')];
  const render=()=>{
    const query=input.value.trim();
    if(!query){ box.replaceChildren(); close(); announce(''); return; }
    if(failed){ message(copy.error,'','error'); return; }
    if(!pages){ message(copy.loading,'','loading'); return; }
    const hits=rankSearch(pages,query,lang);
    if(!hits.length){ message(copy.emptyTitle,copy.emptyHint,'empty'); return; }
    box.replaceChildren(...hits.map(page=>{
      const link=document.createElement('a'); link.className='search-hit';
      link.href=prefix+(lang==='en' ? (page.url_en||page.url) : page.url);
      link.textContent=lang==='en' ? (page.title_en||page.title) : page.title;
      const meta=document.createElement('small'); meta.textContent=copy.kinds[page.kind]||copy.other;
      link.appendChild(meta);
      return link;
    }));
    open(); announce(copy.count(hits.length));
  };
  input.setAttribute('aria-controls','search-results');
  input.setAttribute('aria-expanded','false');
  input.addEventListener('input',()=>{ dismissed=false; render(); });
  input.addEventListener('focus',()=>{ if(input.value.trim()&&!dismissed) render(); });
  form.addEventListener('submit',event=>{
    event.preventDefault();
    const first=results()[0];
    if(first) window.location.href=first.href;
    else render();
  });
  form.addEventListener('keydown',event=>{
    const items=results();
    const index=items.indexOf(document.activeElement);
    if(event.key==='Escape'&&box.classList.contains('is-open')){ event.stopPropagation(); dismissed=true; close(); input.focus(); return; }
    if(event.key==='ArrowDown'&&items.length){ event.preventDefault(); items[Math.min(index+1,items.length-1)].focus(); }
    if(event.key==='ArrowUp'&&index>=0){ event.preventDefault(); (index===0 ? input : items[index-1]).focus(); }
  });
  form.addEventListener('focusout',()=>{ setTimeout(()=>{ if(!form.contains(document.activeElement)) close(); },0); });
  document.addEventListener('click',event=>{ if(!form.contains(event.target)) close(); });
  fetch(prefix+'assets/search-index.json'+(version ? '?v='+encodeURIComponent(version) : ''), {cache:'no-cache'})
    .then(response=>{ if(!response.ok) throw new Error(`HTTP ${response.status}`); return response.json(); })
    .then(data=>{ pages=Array.isArray(data) ? data : []; })
    .catch(error=>{ failed=true; console.error('llmwiki search index failed to load',error); })
    .finally(()=>{ if(input.value.trim()) render(); });
}

function initMobileNav(){
  const toggle=document.querySelector('.menu-toggle');
  const sidebar=document.getElementById('wiki-sidebar');
  if(!toggle||!sidebar) return;
  const main=document.getElementById('content');
  const backdrop=document.querySelector('[data-nav-backdrop]');
  const mobile=window.matchMedia('(max-width: 860px)');
  const label=toggle.querySelector('.menu-toggle-label');
  const isOpen=()=>document.body.classList.contains('nav-open');
  const sync=()=>{
    const open=isOpen();
    const text=open ? toggle.dataset.closeLabel : toggle.dataset.menuLabel;
    toggle.setAttribute('aria-expanded',String(open));
    toggle.setAttribute('aria-label',text);
    toggle.setAttribute('title',text);
    if(label) label.textContent=text;
    // Off-canvas drawer is unreachable while closed; the page behind it is unreachable while open.
    sidebar.inert=mobile.matches&&!open;
    if(main) main.inert=mobile.matches&&open;
    if(backdrop) backdrop.hidden=!(mobile.matches&&open);
  };
  const openNav=()=>{
    document.body.classList.add('nav-open'); sync();
    (document.getElementById('site-search')||sidebar.querySelector('a'))?.focus({preventScroll:true});
  };
  const close=()=>{
    const hadFocus=sidebar.contains(document.activeElement);
    document.body.classList.remove('nav-open'); sync();
    if(hadFocus) toggle.focus();
  };
  toggle.addEventListener('click',()=>{ isOpen() ? close() : openNav(); });
  sidebar.addEventListener('click',event=>{ if(event.target.closest('a')) close(); });
  backdrop?.addEventListener('click',close);
  document.addEventListener('keydown',event=>{ if(event.key==='Escape'&&isOpen()) close(); });
  if(mobile.addEventListener) mobile.addEventListener('change',()=>{ if(!mobile.matches) document.body.classList.remove('nav-open'); sync(); });
  sync();
}

// Appearance: follow system (default), or a saved light/dark choice. The <head> script applies the
// saved choice before first paint; this wires the buttons, browser chrome colour and other open tabs.
const THEME_KEY='llmwiki.theme';
function initThemeSwitch(){
  const switcher=document.querySelector('.theme-switch');
  if(!switcher) return;
  const root=document.documentElement;
  const metas=[...document.querySelectorAll('meta[name="theme-color"]')];
  const systemMedia=metas.map(meta=>meta.getAttribute('media'));
  const read=()=>{
    try{ const value=localStorage.getItem(THEME_KEY); return value==='light'||value==='dark' ? value : 'system'; }
    catch(error){ return 'system'; }
  };
  const apply=choice=>{
    if(choice==='system') delete root.dataset.theme;
    else root.dataset.theme=choice;
    metas.forEach((meta,index)=>{
      if(choice==='system'){ meta.setAttribute('media',systemMedia[index]); return; }
      const matches=(systemMedia[index]||'').includes(choice);
      meta.setAttribute('media',matches ? 'all' : 'not all');
    });
    switcher.querySelectorAll('[data-theme-choice]').forEach(button=>{
      button.setAttribute('aria-pressed',String(button.dataset.themeChoice===choice));
    });
  };
  switcher.addEventListener('click',event=>{
    const button=event.target.closest('[data-theme-choice]');
    if(!button) return;
    const choice=button.dataset.themeChoice;
    try{
      if(choice==='system') localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY,choice);
    }catch(error){ /* private mode: the choice still applies to this page */ }
    apply(choice);
  });
  window.addEventListener('storage',event=>{ if(event.key===THEME_KEY) apply(read()); });
  apply(read());
  switcher.hidden=false;
}

// A failed page-preview thumbnail is hidden rather than shown as the browser's broken-image icon.
function initImageFallbacks(){
  document.querySelectorAll('.preview-strip img').forEach(img=>{
    const hide=()=>img.closest('a')?.classList.add('is-broken');
    if(img.complete&&img.naturalWidth===0&&img.currentSrc) hide();
    img.addEventListener('error',hide,{once:true});
  });
}

// Work with the original HTML even when the search index is offline.
function initCatalog(){
  const root=document.querySelector('.catalog-library');
  if(!root) return;
  const input=root.querySelector('[data-catalog-search]');
  const clear=root.querySelector('[data-catalog-clear]');
  const more=root.querySelector('[data-catalog-more]');
  const status=root.querySelector('[data-catalog-status]');
  const buttons=[...root.querySelectorAll('[data-catalog-kind]')];
  const rows=[...root.querySelectorAll('.catalog-rows > li')].map(row=>({
    row, text:(row.textContent+' '+row.dataset.keywords).toLowerCase(), kind:row.dataset.kind
  }));
  const params=new URLSearchParams(location.search);
  const zh=document.body.dataset.lang==='zh';
  const step=12;
  let kind=buttons.some(b=>b.dataset.catalogKind===params.get('kind')) ? params.get('kind') : 'all';
  let limit=Math.max(step,Math.min(rows.length,Number.parseInt(params.get('limit'),10)||step));
  input.value=params.get('q')||'';
  const update=(save=true)=>{
    const words=input.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    let count=0;
    for(const item of rows){
      const hit=(kind==='all'||item.kind===kind)&&words.every(word=>item.text.includes(word));
      if(hit) count++;
      item.row.hidden=!hit||count>limit;
    }
    for(const button of buttons) button.setAttribute('aria-pressed',String(button.dataset.catalogKind===kind));
    status.textContent=count ? (zh?'已显示 '+Math.min(count,limit)+' / '+count+' 条':'Showing '+Math.min(count,limit)+' of '+count)
      : (zh?'没有匹配项，试试其他关键词或分类。':'No matches. Try another term or category.');
    more.hidden=count<=limit;
    clear.hidden=!words.length&&kind==='all';
    if(save){
      const url=new URL(location.href);
      for(const [k,v] of [['kind',kind==='all'?'':kind],['q',input.value.trim()],['limit',limit===step?'':String(limit)]]){
        if(v) url.searchParams.set(k,v); else url.searchParams.delete(k);
      }
      url.hash='';
      try{ history.replaceState(history.state,'',url); }catch(_){}
    }
  };
  input.addEventListener('input',()=>{ limit=step; update(); });
  buttons.forEach(button=>button.addEventListener('click',()=>{
    kind=button.dataset.catalogKind; limit=step; update();
  }));
  clear.addEventListener('click',()=>{ kind='all'; input.value=''; limit=step; update(); input.focus(); });
  more.addEventListener('click',()=>{
    const previous=limit;
    limit+=step; update();
    root.querySelectorAll('.catalog-rows > li:not([hidden]) a')[previous]?.focus();
  });
  update(false);
  document.querySelector('.catalog-archive').open=false;
  root.hidden=false;
}

function initReader(){
  const mobile=matchMedia('(max-width: 860px)');
  const settings=document.querySelector('.reader-settings');
  const apply=()=>{
    if(!settings) return;
    if(mobile.matches) document.querySelector('.sidebar-panel').append(settings);
    else document.querySelector('.page-tabs').prepend(settings);
  };
  apply();
  mobile.addEventListener('change',apply);
  const button=document.querySelector('[data-reading-toggle]');
  if(!button) return;
  const sections=[...document.querySelectorAll('.reading-section')];
  const all=()=>sections.every(section=>section.open);
  const sync=()=>{
    button.textContent=all()?button.dataset.close:button.dataset.open;
    button.setAttribute('aria-expanded',String(all()));
  };
  button.addEventListener('click',()=>{
    const expand=!all();
    sections.forEach(section=>{section.open=expand;});
    sync();
  });
  sections.forEach(section=>section.addEventListener('toggle',sync));
  button.hidden=false;
  sync();
}

function initDetailsAnchors(){
  // A hash can target a section, a nested heading, or a whole disclosure.
  const reveal=(hash=location.hash)=>{
    if(!hash) return;
    let id;
    try{ id=decodeURIComponent(hash.slice(1)); }catch(_){ return; }
    const target=document.getElementById(id);
    if(!target) return;
    const parents=[];
    for(let el=target;el;el=el.parentElement){
      if(el instanceof HTMLDetailsElement) parents.push(el);
    }
    if(!parents.length) return;
    parents.reverse().forEach(parent=>{parent.open=true;});
    const focus=target instanceof HTMLDetailsElement ? target.querySelector('summary') : target.closest('summary')||target;
    if(!focus) return;
    if(!focus.matches('summary,a,button,input')) focus.tabIndex=-1;
    focus.focus({preventScroll:true});
    requestAnimationFrame(()=>focus.scrollIntoView({block:'start',behavior:'instant'}));
  };
  document.addEventListener('click',event=>{
    const a=event.target.closest('a[href^="#"]');
    if(!a||event.defaultPrevented||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey) return;
    if(a.closest('.toc')&&matchMedia('(max-width: 1180px)').matches) a.closest('.toc').open=false;
    reveal(a.hash);
  });
  window.addEventListener('hashchange',()=>reveal());
  reveal();
}

function initDesktopSidebar(){
  const root=document.documentElement;
  const toggle=document.querySelector('.sidebar-collapse-toggle');
  const panel=document.getElementById('sidebar-panel');
  if(!toggle||!panel) return;
  const desktop=window.matchMedia('(min-width: 861px)');
  const storageKey='llmwiki.sidebarCollapsed';
  const readStoredState=()=>{
    try{return localStorage.getItem(storageKey)==='true';}
    catch(error){return false;}
  };
  const persist=collapsed=>{
    try{localStorage.setItem(storageKey,String(collapsed));}
    catch(error){}
  };
  if(readStoredState()) root.classList.add('sidebar-collapsed');
  const sync=()=>{
    const collapsed=desktop.matches&&root.classList.contains('sidebar-collapsed');
    const label=collapsed ? toggle.dataset.expandLabel : toggle.dataset.collapseLabel;
    toggle.setAttribute('aria-expanded',String(!collapsed));
    toggle.setAttribute('aria-label',label);
    toggle.setAttribute('title',label);
    panel.inert=collapsed;
    if(collapsed) panel.setAttribute('aria-hidden','true');
    else panel.removeAttribute('aria-hidden');
  };
  toggle.addEventListener('click',()=>{
    if(!desktop.matches) return;
    const collapsed=root.classList.toggle('sidebar-collapsed');
    persist(collapsed);
    sync();
  });
  desktop.addEventListener('change',sync);
  sync();
}

function initResponsiveToc(){
  const toc=document.querySelector('details.toc');
  if(!toc) return;
  const narrow=window.matchMedia('(max-width: 1180px)');
  const sync=()=>{ toc.open=!narrow.matches; };
  sync();
  narrow.addEventListener('change', sync);
}

function initMotion(){
  const targets=[...document.querySelectorAll('[data-motion="reveal"]')];
  if(!targets.length) return;
  document.body.classList.add('motion-ready');
  targets.forEach((el,index)=>el.style.setProperty('--motion-delay', `${Math.min(index * 70, 350)}ms`));
  const reveal=el=>el.classList.add('is-visible');
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(reduced || !('IntersectionObserver' in window)){
    targets.forEach(reveal);
    return;
  }
  const observer=new IntersectionObserver(entries=>{
    entries.forEach(entry=>{
      if(!entry.isIntersecting) return;
      reveal(entry.target);
      observer.unobserve(entry.target);
    });
  }, {threshold:0.08, rootMargin:'0px 0px -6% 0px'});
  targets.forEach(target=>observer.observe(target));
}

function initKnowledgeGraph(){
  const root=document.querySelector('[data-knowledge-graph]');
  const dataNode=document.getElementById('knowledge-graph-data');
  const svg=document.getElementById('knowledge-graph-svg');
  if(!root||!dataNode||!svg) return;

  const showGraphError=error=>{
    console.error('llmwiki research map data failed to load',error);
    const panel=document.getElementById('graph-detail');
    const message=document.createElement('p'); message.className='graph-error'; message.setAttribute('role','alert');
    message.textContent=document.documentElement.lang==='en'
      ? 'The research map could not be loaded. Use the node list below or the catalog instead.'
      : '研究地图加载失败。可以改用下方的节点目录或完整目录。';
    if(panel) panel.replaceChildren(message); else svg.replaceWith(message);
  };
  let data;
  try{ data=JSON.parse(dataNode.textContent); }
  catch(error){ showGraphError(error); return; }
  if(!Array.isArray(data.nodes)||!Array.isArray(data.edges)){ showGraphError(new Error('graph data has no nodes/edges arrays')); return; }

  const lang=document.documentElement.lang==='en' ? 'en' : 'zh';
  const copy=lang==='en' ? {
    groups:{concept:'Foundation',research:'Research topic',roadmap:'Application roadmap',entity:'Method entity',claim:'Evidence claim',question:'Open question'},
    evidence:'Evidence links',relations:'Direct relations',updated:'Updated',
    open:{concept:'Read the foundation',research:'Explore this research topic',roadmap:'Open the application roadmap',entity:'Inspect the method entity',claim:'Review the evidence claim',question:'Explore the open question'},
    neighbors:'Connections',relationSuffix:'direct relations',empty:'No visible nodes',visible:'visible nodes',edges:'relations'
  } : {
    groups:{concept:'基础概念',research:'研究专题',roadmap:'应用路线',entity:'方法实体',claim:'证据判断',question:'开放问题'},
    evidence:'证据入口',relations:'直接关系',updated:'更新于',
    open:{concept:'阅读基础概念',research:'查看研究专题',roadmap:'打开应用路线',entity:'查看方法实体',claim:'核对证据判断',question:'查看开放问题'},
    neighbors:'关联节点',relationSuffix:'个直接关系',empty:'没有符合条件的节点',visible:'个可见节点',edges:'条关系'
  };
  const viewport=svg.querySelector('.knowledge-graph-viewport');
  const detail=document.getElementById('graph-detail');
  const emptyDetailMarkup=detail?.innerHTML||'';
  const status=document.getElementById('graph-status');
  const search=document.getElementById('graph-search-input');
  const filterButtons=[...document.querySelectorAll('[data-graph-filter]')];
  const listItems=[...document.querySelectorAll('[data-graph-list-group]')];
  const nodeById=new Map(data.nodes.map(node=>[node.id,node]));
  const adjacency=new Map(data.nodes.map(node=>[node.id,new Set()]));
  data.edges.forEach(edge=>{
    if(adjacency.has(edge.source)&&adjacency.has(edge.target)){
      adjacency.get(edge.source).add(edge.target);
      adjacency.get(edge.target).add(edge.source);
    }
  });

  const centers={
    concept:[230,205], research:[515,300], roadmap:[280,540],
    entity:[805,160], claim:[820,385], question:[710,570]
  };
  const hash=text=>{
    let value=2166136261;
    for(let i=0;i<text.length;i++) value=Math.imul(value^text.charCodeAt(i),16777619);
    return value>>>0;
  };
  const positions=new Map();
  data.nodes.forEach((node,index)=>{
    const seed=hash(node.id);
    const center=centers[node.group]||[520,340];
    const angle=((seed%360)/180)*Math.PI;
    const spread=42+((seed>>>9)%88);
    positions.set(node.id,{
      x:center[0]+Math.cos(angle)*spread,
      y:center[1]+Math.sin(angle)*spread*.72,
      index
    });
  });

  // A small deterministic force pass keeps related clusters organic without
  // importing a runtime dependency or changing positions between page loads.
  for(let iteration=0;iteration<210;iteration++){
    const cooling=1-iteration/250;
    const force=new Map(data.nodes.map(node=>[node.id,{x:0,y:0}]));
    data.nodes.forEach(node=>{
      const p=positions.get(node.id);
      const center=centers[node.group]||[520,340];
      force.get(node.id).x+=(center[0]-p.x)*.0055;
      force.get(node.id).y+=(center[1]-p.y)*.0055;
    });
    for(let i=0;i<data.nodes.length;i++){
      for(let j=i+1;j<data.nodes.length;j++){
        const a=data.nodes[i], b=data.nodes[j];
        const pa=positions.get(a.id), pb=positions.get(b.id);
        let dx=pa.x-pb.x, dy=pa.y-pb.y;
        const distance2=Math.max(dx*dx+dy*dy,72);
        const distance=Math.sqrt(distance2);
        const repel=1050/distance2;
        dx/=distance; dy/=distance;
        force.get(a.id).x+=dx*repel;
        force.get(a.id).y+=dy*repel;
        force.get(b.id).x-=dx*repel;
        force.get(b.id).y-=dy*repel;
      }
    }
    data.edges.forEach(edge=>{
      const pa=positions.get(edge.source), pb=positions.get(edge.target);
      if(!pa||!pb) return;
      let dx=pb.x-pa.x, dy=pb.y-pa.y;
      const distance=Math.max(Math.sqrt(dx*dx+dy*dy),1);
      const same=nodeById.get(edge.source).group===nodeById.get(edge.target).group;
      const desired=same ? 92 : 138;
      const spring=(distance-desired)*.0038;
      dx/=distance; dy/=distance;
      force.get(edge.source).x+=dx*spring;
      force.get(edge.source).y+=dy*spring;
      force.get(edge.target).x-=dx*spring;
      force.get(edge.target).y-=dy*spring;
    });
    data.nodes.forEach(node=>{
      const p=positions.get(node.id), f=force.get(node.id);
      p.x=Math.max(36,Math.min(1004,p.x+f.x*cooling*9));
      p.y=Math.max(42,Math.min(646,p.y+f.y*cooling*9));
    });
  }

  const svgNode=(name,attributes={})=>{
    const element=document.createElementNS('http://www.w3.org/2000/svg',name);
    Object.entries(attributes).forEach(([key,value])=>element.setAttribute(key,String(value)));
    return element;
  };
  const edgeLayer=svgNode('g',{class:'graph-edge-layer','aria-hidden':'true'});
  const edgeElements=[];
  data.edges.forEach(edge=>{
    const source=positions.get(edge.source), target=positions.get(edge.target);
    if(!source||!target) return;
    const line=svgNode('line',{
      x1:source.x,y1:source.y,x2:target.x,y2:target.y,
      class:'graph-edge','data-source':edge.source,'data-target':edge.target
    });
    edgeLayer.appendChild(line);
    edgeElements.push({edge,element:line});
  });
  viewport.appendChild(edgeLayer);

  const nodeLayer=svgNode('g',{class:'graph-node-layer'});
  const nodeElements=new Map();
  data.nodes.forEach(node=>{
    const p=positions.get(node.id);
    const radius=Math.min(17,6.5+Math.sqrt(Math.max(node.evidence_count,0))*1.05+Math.min(node.connection_count,12)*.22);
    const group=svgNode('g',{
      class:`graph-node graph-node--${node.group}`,
      transform:`translate(${p.x} ${p.y})`, tabindex:'-1', role:'button',
      'aria-label':`${node.title}，${copy.groups[node.group]}，${node.connection_count} ${copy.relations}`,
      'data-node-id':node.id
    });
    const circle=svgNode('circle',{r:radius});
    const label=svgNode('text',{y:-(radius+7),class:`graph-node-label${['concept','research','roadmap'].includes(node.group)?' graph-node-label--persistent':''}`});
    const compact=node.label || (node.title.length>15 ? `${node.title.slice(0,14)}…` : node.title);
    label.textContent=compact.length>16 ? compact.slice(0,15)+'…' : compact;
    const title=svgNode('title'); title.textContent=node.title;
    group.append(circle,label,title);
    nodeLayer.appendChild(group);
    nodeElements.set(node.id,group);
  });
  viewport.appendChild(nodeLayer);

  let selectedId='';
  let activeFilter='all';
  let query='';
  const visibleNodes=new Set(data.nodes.map(node=>node.id));
  const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
  // Reserve the node discs first, then fit labels above or below by measured width.
  // Text remains available on focus/hover and in the complete, keyboard-friendly list.
  const placeLabels=()=>{
    const visible=data.nodes.filter(n=>visibleNodes.has(n.id));
    const occupied=visible.map(n=>{
      const {x,y}=positions.get(n.id), r=nodeElements.get(n.id).querySelector('circle').r.baseVal.value+3;
      return [x-r,y-r,x+r,y+r];
    });
    const candidates=visible.sort((a,b)=>b.connection_count-a.connection_count||b.evidence_count-a.evidence_count);
    for(const node of candidates){
      const el=nodeElements.get(node.id), label=el.querySelector('text');
      const {x,y}=positions.get(node.id), r=el.querySelector('circle').r.baseVal.value;
      label.classList.remove('graph-node-label--persistent');
      if(activeFilter==='all'&&!query&&node.kind!=='topic') continue;
      const half=label.getComputedTextLength()/2+4;
      for(const offset of [-(r+9), r+18]){
        const box=[x-half,y+offset-13,x+half,y+offset+4];
        if(occupied.some(b=>box[0]<b[2]&&box[2]>b[0]&&box[1]<b[3]&&box[3]>b[1])) continue;
        label.setAttribute('y',offset);
        label.classList.add('graph-node-label--persistent');
        occupied.push(box);
        break;
      }
    }
  };

  const replayGraphDetailMotion=()=>{
    if(!detail) return;
    detail.classList.remove('is-refreshing');
    if(reducedMotion.matches) return;
    void detail.offsetWidth;
    detail.classList.add('is-refreshing');
  };

  const renderEmptyDetail=()=>{
    if(!detail) return;
    detail.innerHTML=emptyDetailMarkup;
    detail.classList.add('graph-detail-empty');
    detail.classList.remove('graph-detail-selected');
    replayGraphDetailMotion();
  };

  const renderDetail=node=>{
    if(!detail||!node) return;
    const neighbors=[...(adjacency.get(node.id)||[])].map(id=>nodeById.get(id)).filter(Boolean)
      .sort((a,b)=>b.connection_count-a.connection_count||a.title.localeCompare(b.title));
    detail.replaceChildren();
    detail.scrollTop=0;
    detail.classList.remove('graph-detail-empty');
    detail.classList.add('graph-detail-selected');
    const header=document.createElement('div'); header.className='graph-detail-header';
    const kicker=document.createElement('p'); kicker.className='graph-detail-kind';
    const kickerDot=document.createElement('span'); kickerDot.className=`graph-filter-dot graph-filter-dot--${node.group}`; kickerDot.setAttribute('aria-hidden','true');
    const kickerText=document.createElement('span'); kickerText.textContent=copy.groups[node.group];
    kicker.append(kickerDot,kickerText);
    const heading=document.createElement('h2'); heading.textContent=node.title;
    const back=document.createElement('button');
    back.className='graph-return'; back.type='button'; back.textContent=lang==='zh'?'返回地图':'Back to map';
    back.addEventListener('click',()=>{
      clearSelection();
      if(mobileGraph.matches) svg.scrollIntoView({block:'center'});
    });
    header.append(kicker,back,heading);
    if(node.title_en&&!node.title.toLowerCase().includes(node.title_en.toLowerCase())){
      const translation=document.createElement('p'); translation.className='graph-detail-translation'; translation.lang='en'; translation.textContent=node.title_en;
      header.appendChild(translation);
    }
    if(node.summary){ const summary=document.createElement('p'); summary.className='graph-detail-summary'; summary.textContent=node.summary; header.appendChild(summary); }
    detail.appendChild(header);
    const metrics=document.createElement('dl'); metrics.className='graph-detail-metrics';
    [[copy.evidence,node.evidence_count],[copy.relations,node.connection_count],[copy.updated,node.updated||'—']].forEach(([label,value],index)=>{
      const cell=document.createElement('div'), dt=document.createElement('dt'), dd=document.createElement('dd');
      if(index===2) cell.className='graph-detail-metric graph-detail-metric--updated';
      else cell.className='graph-detail-metric';
      dt.textContent=label; dd.textContent=String(value); cell.append(dt,dd); metrics.appendChild(cell);
    });
    detail.appendChild(metrics);
    if(neighbors.length){
      const relationSection=document.createElement('section'); relationSection.className='graph-relations';
      const neighborHeading=document.createElement('div'); neighborHeading.className='graph-detail-section-heading';
      const neighborHeadingCopy=document.createElement('div');
      const neighborLabel=document.createElement('p'); neighborLabel.className='graph-detail-label'; neighborLabel.textContent=copy.neighbors;
      const neighborCount=document.createElement('span'); neighborCount.className='graph-neighbor-count'; neighborCount.textContent=String(neighbors.length);
      neighborHeadingCopy.append(neighborLabel); neighborHeading.append(neighborHeadingCopy,neighborCount);
      const list=document.createElement('ul'); list.className='graph-neighbor-list';
      neighbors.forEach(neighbor=>{
        const li=document.createElement('li'), button=document.createElement('button');
        button.type='button'; button.className='graph-neighbor-card'; button.dataset.graphNeighbor=neighbor.id;
        const dot=document.createElement('span'); dot.className=`graph-filter-dot graph-filter-dot--${neighbor.group}`; dot.setAttribute('aria-hidden','true');
        const cardCopy=document.createElement('span'); cardCopy.className='graph-neighbor-copy';
        const title=document.createElement('strong'); title.textContent=neighbor.title;
        const meta=document.createElement('small'); meta.textContent=`${copy.groups[neighbor.group]} · ${neighbor.connection_count} ${copy.relationSuffix}`;
        const arrow=document.createElement('span'); arrow.className='graph-neighbor-arrow'; arrow.textContent='→'; arrow.setAttribute('aria-hidden','true');
        cardCopy.append(title,meta); button.append(dot,cardCopy,arrow);
        li.appendChild(button); list.appendChild(li);
      });
      relationSection.append(neighborHeading,list); detail.appendChild(relationSection);
    }
    const open=document.createElement('a'); open.className='graph-open-page'; open.href=node.href;
    open.setAttribute('aria-label',`${copy.open[node.group]}：${node.title}`);
    const openCopy=document.createElement('span'); openCopy.className='graph-open-page-copy';
    const openLabel=document.createElement('strong'); openLabel.textContent=copy.open[node.group];
    const openArrow=document.createElement('span'); openArrow.className='graph-open-page-arrow'; openArrow.textContent='→'; openArrow.setAttribute('aria-hidden','true');
    openCopy.append(openLabel); open.append(openCopy,openArrow); header.after(open);
    replayGraphDetailMotion();
  };

  const highlight=id=>{
    const related=id ? adjacency.get(id)||new Set() : new Set();
    nodeElements.forEach((element,nodeId)=>{
      element.classList.toggle('is-selected',nodeId===id);
      element.classList.toggle('is-related',Boolean(id)&&related.has(nodeId));
      element.classList.toggle('is-dimmed',Boolean(id)&&nodeId!==id&&!related.has(nodeId));
    });
    edgeElements.forEach(({edge,element})=>{
      const active=Boolean(id)&&(edge.source===id||edge.target===id);
      element.classList.toggle('is-active',active);
      element.classList.toggle('is-dimmed',Boolean(id)&&!active);
    });
  };
  // One tab stop for the whole node layer; arrow keys move between visible nodes.
  const setRovingNode=id=>{
    nodeElements.forEach((element,nodeId)=>element.setAttribute('tabindex',nodeId===id ? '0' : '-1'));
  };
  const orderedVisibleIds=()=>data.nodes.map(node=>node.id).filter(id=>visibleNodes.has(id));
  const selectNode=id=>{
    if(!nodeById.has(id)||!visibleNodes.has(id)) return;
    selectedId=id;
    highlight(id);
    setRovingNode(id);
    renderDetail(nodeById.get(id));
    revealNode(id);
    if(mobileGraph.matches) detail.scrollIntoView({block:'start'});
  };
  const clearSelection=()=>{
    const previous=selectedId;
    selectedId=''; highlight(''); renderEmptyDetail();
    if(previous&&nodeElements.has(previous)) nodeElements.get(previous).focus();
  };
  let suppressClickUntil=0;
  const suppressGestureClick=()=>{ suppressClickUntil=Date.now()+450; };
  const gestureClickSuppressed=()=>Date.now()<suppressClickUntil;

  nodeElements.forEach((element,id)=>{
    element.addEventListener('click',event=>{
      if(gestureClickSuppressed()){ event.preventDefault(); event.stopPropagation(); return; }
      event.stopPropagation(); selectNode(id);
    });
    element.addEventListener('dblclick',event=>{ event.stopPropagation(); window.location.href=nodeById.get(id).href; });
    element.addEventListener('keydown',event=>{
      if(event.key==='Enter'||event.key===' '){ event.preventDefault(); selectNode(id); return; }
      if(event.key==='Escape'&&selectedId){ event.preventDefault(); clearSelection(); return; }
      const ids=orderedVisibleIds();
      const index=ids.indexOf(id);
      const moves={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1};
      let next='';
      if(event.key in moves) next=ids[(index+moves[event.key]+ids.length)%ids.length];
      else if(event.key==='Home') next=ids[0];
      else if(event.key==='End') next=ids[ids.length-1];
      if(!next) return;
      event.preventDefault();
      setRovingNode(next);
      nodeElements.get(next).focus();
    });
    element.addEventListener('focus',()=>revealNode(id));
    element.addEventListener('mouseenter',()=>{ if(!selectedId) highlight(id); });
    element.addEventListener('mouseleave',()=>{ if(!selectedId) highlight(''); });
  });
  detail?.addEventListener('click',event=>{
    const button=event.target.closest('[data-graph-neighbor]');
    if(!button) return;
    if(!visibleNodes.has(button.dataset.graphNeighbor)){
      activeFilter='all'; query='';
      if(search) search.value='';
      filterButtons.forEach(item=>{
        const active=item.dataset.graphFilter==='all';
        item.classList.toggle('is-active',active);
        item.setAttribute('aria-pressed',String(active));
      });
      applyFilter();
    }
    selectNode(button.dataset.graphNeighbor);
    // renderDetail replaced the clicked card; keep keyboard focus in the panel instead of dropping to <body>.
    const heading=detail.querySelector('h2');
    if(heading){ heading.tabIndex=-1; heading.focus({preventScroll:true}); }
  });
  detail?.addEventListener('keydown',event=>{ if(event.key==='Escape'&&selectedId){ event.preventDefault(); clearSelection(); } });

  const applyFilter=()=>{
    visibleNodes.clear();
    data.nodes.forEach(node=>{
      const text=`${node.title} ${node.title_zh||''} ${node.title_en||''} ${node.summary||''} ${node.id}`.toLowerCase();
      const visible=(activeFilter==='all'||node.group===activeFilter)&&(!query||text.includes(query));
      nodeElements.get(node.id).classList.toggle('is-filtered-out',!visible);
      if(visible) visibleNodes.add(node.id);
    });
    let visibleEdgeCount=0;
    edgeElements.forEach(({edge,element})=>{
      const visible=visibleNodes.has(edge.source)&&visibleNodes.has(edge.target);
      element.classList.toggle('is-filtered-out',!visible);
      if(visible) visibleEdgeCount++;
    });
    listItems.forEach(item=>{
      item.hidden=!visibleNodes.has(item.dataset.listId);
    });
    if(selectedId&&!visibleNodes.has(selectedId)){ selectedId=''; highlight(''); renderEmptyDetail(); }
    const rovingId=[...nodeElements].find(([,element])=>element.getAttribute('tabindex')==='0')?.[0];
    if(!rovingId||!visibleNodes.has(rovingId)) setRovingNode(selectedId||orderedVisibleIds()[0]||'');
    placeLabels();
    if(status){
      status.textContent=visibleNodes.size ? `${visibleNodes.size} ${copy.visible} · ${visibleEdgeCount} ${copy.edges}` : copy.empty;
    }
  };
  filterButtons.forEach(button=>button.addEventListener('click',()=>{
    activeFilter=button.dataset.graphFilter;
    filterButtons.forEach(item=>{
      const active=item===button;
      item.classList.toggle('is-active',active);
      item.setAttribute('aria-pressed',String(active));
    });
    applyFilter();
    if(activeFilter==='all') applyDefaultView();
    else if(visibleNodes.size) revealNode(orderedVisibleIds()[0]);
  }));
  search?.addEventListener('input',()=>{
    query=search.value.trim().toLowerCase(); applyFilter();
    if(query&&visibleNodes.size) revealNode(orderedVisibleIds()[0]);
    else if(!query) applyDefaultView();
  });

  const desktopDefaultView={x:-130,y:-85,scale:1.2};
  const mobileDefaultView={x:-114,y:-66,scale:1.22};
  const mobileGraph=window.matchMedia('(max-width: 860px)');
  const view={x:0,y:0,scale:1};
  const MIN_SCALE=.62, MAX_SCALE=3.2;
  const clampScale=value=>Math.max(MIN_SCALE,Math.min(MAX_SCALE,value));
  const zoomButtons={in:document.querySelector('[data-graph-view="in"]'),out:document.querySelector('[data-graph-view="out"]')};
  const syncView=()=>{
    viewport.setAttribute('transform',`translate(${view.x} ${view.y}) scale(${view.scale})`);
    svg.setAttribute('data-graph-scale',view.scale.toFixed(3));
    if(zoomButtons.in) zoomButtons.in.disabled=view.scale>=MAX_SCALE-.001;
    if(zoomButtons.out) zoomButtons.out.disabled=view.scale<=MIN_SCALE+.001;
  };
  // Keyboard focus can land on a node outside the visible (sliced) canvas; pan it into view.
  function revealNode(id){
    const element=nodeElements.get(id);
    if(!element) return;
    const box=element.getBoundingClientRect(), frame=svg.getBoundingClientRect();
    const inside=box.left>=frame.left&&box.right<=frame.right&&box.top>=frame.top&&box.bottom<=frame.bottom;
    if(inside) return;
    const target=toSvgPoint(box.left+box.width/2,box.top+box.height/2);
    const centre=toSvgPoint(frame.left+frame.width/2,frame.top+frame.height/2);
    view.x+=centre.x-target.x; view.y+=centre.y-target.y;
    syncView();
  }
  const toSvgPoint=(clientX,clientY)=>{
    const matrix=svg.getScreenCTM();
    if(matrix){
      const point=svg.createSVGPoint();
      point.x=clientX; point.y=clientY;
      const mapped=point.matrixTransform(matrix.inverse());
      return {x:mapped.x,y:mapped.y};
    }
    const rect=svg.getBoundingClientRect();
    return {x:(clientX-rect.left)*1040/rect.width,y:(clientY-rect.top)*680/rect.height};
  };
  const zoomAt=(next,point)=>{
    const scale=clampScale(next);
    const anchor={x:(point.x-view.x)/view.scale,y:(point.y-view.y)/view.scale};
    view.x=point.x-anchor.x*scale;
    view.y=point.y-anchor.y*scale;
    view.scale=scale;
    syncView();
  };
  const applyDefaultView=()=>{
    const defaults=mobileGraph.matches ? mobileDefaultView : desktopDefaultView;
    Object.assign(view,defaults);
    svg.setAttribute('preserveAspectRatio',mobileGraph.matches ? 'xMidYMid slice' : 'xMidYMid meet');
    svg.setAttribute('data-graph-mode',mobileGraph.matches ? 'mobile' : 'desktop');
    syncView();
  };
  const zoomBy=factor=>{
    const rect=svg.getBoundingClientRect();
    zoomAt(view.scale*factor,toSvgPoint(rect.left+rect.width/2,rect.top+rect.height/2));
  };
  document.querySelectorAll('[data-graph-view]').forEach(button=>button.addEventListener('click',()=>{
    const action=button.dataset.graphView;
    if(action==='in') zoomBy(1.18);
    else if(action==='out') zoomBy(1/1.18);
    else applyDefaultView();
  }));
  svg.addEventListener('wheel',event=>{
    event.preventDefault();
    zoomAt(view.scale*Math.exp(-event.deltaY*.0012),toSvgPoint(event.clientX,event.clientY));
  },{passive:false});

  const activePointers=new Map();
  let gesture=null;
  const pointerDistance=(a,b)=>Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
  const startSingleGesture=(pointer,type='pan')=>{
    const point=toSvgPoint(pointer.clientX,pointer.clientY);
    gesture={
      type,pointerId:pointer.pointerId,startX:point.x,startY:point.y,
      startClientX:pointer.clientX,startClientY:pointer.clientY,
      originX:view.x,originY:view.y
    };
    if(type==='pan') svg.classList.add('is-panning');
  };
  const startPinch=()=>{
    const pointers=[...activePointers.values()].slice(0,2);
    if(pointers.length<2) return;
    const midpoint={
      x:(pointers[0].clientX+pointers[1].clientX)/2,
      y:(pointers[0].clientY+pointers[1].clientY)/2
    };
    const point=toSvgPoint(midpoint.x,midpoint.y);
    gesture={
      type:'pinch',
      startDistance:Math.max(pointerDistance(pointers[0],pointers[1]),1),
      startScale:view.scale,
      anchorX:(point.x-view.x)/view.scale,
      anchorY:(point.y-view.y)/view.scale
    };
    activePointers.forEach((_,pointerId)=>{
      try{ svg.setPointerCapture(pointerId); }catch(error){}
    });
    svg.classList.add('is-panning');
    suppressGestureClick();
  };
  svg.addEventListener('pointerdown',event=>{
    if(event.pointerType==='mouse'&&event.button!==0) return;
    const onNode=Boolean(event.target.closest('.graph-node'));
    if(event.pointerType==='mouse'&&onNode) return;
    const pointer={pointerId:event.pointerId,clientX:event.clientX,clientY:event.clientY,onNode};
    activePointers.set(event.pointerId,pointer);
    if(!onNode){ try{ svg.setPointerCapture(event.pointerId); }catch(error){} }
    if(activePointers.size===1) startSingleGesture(pointer,onNode ? 'tap' : 'pan');
    else if(activePointers.size===2) startPinch();
  });
  svg.addEventListener('pointermove',event=>{
    const previous=activePointers.get(event.pointerId);
    if(!previous) return;
    const pointer={...previous,clientX:event.clientX,clientY:event.clientY};
    activePointers.set(event.pointerId,pointer);
    if(activePointers.size>=2){
      if(gesture?.type!=='pinch') startPinch();
      const pointers=[...activePointers.values()].slice(0,2);
      const midpoint={
        x:(pointers[0].clientX+pointers[1].clientX)/2,
        y:(pointers[0].clientY+pointers[1].clientY)/2
      };
      const point=toSvgPoint(midpoint.x,midpoint.y);
      const next=clampScale(gesture.startScale*pointerDistance(pointers[0],pointers[1])/gesture.startDistance);
      view.x=point.x-gesture.anchorX*next;
      view.y=point.y-gesture.anchorY*next;
      view.scale=next;
      suppressGestureClick();
      syncView();
      return;
    }
    if(!gesture||gesture.pointerId!==event.pointerId||!['tap','pan'].includes(gesture.type)) return;
    const moved=Math.hypot(event.clientX-gesture.startClientX,event.clientY-gesture.startClientY);
    if(gesture.type==='tap'&&moved<=5) return;
    if(gesture.type==='tap'){
      gesture.type='pan';
      try{ svg.setPointerCapture(event.pointerId); }catch(error){}
      svg.classList.add('is-panning');
    }
    if(moved>3) suppressGestureClick();
    const point=toSvgPoint(event.clientX,event.clientY);
    view.x=gesture.originX+(point.x-gesture.startX);
    view.y=gesture.originY+(point.y-gesture.startY);
    syncView();
  });
  const endPointer=event=>{
    if(!activePointers.has(event.pointerId)) return;
    const wasPinch=gesture?.type==='pinch';
    activePointers.delete(event.pointerId);
    try{ svg.releasePointerCapture(event.pointerId); }catch(error){}
    if(wasPinch) suppressGestureClick();
    if(wasPinch&&activePointers.size===1){
      startSingleGesture([...activePointers.values()][0]);
      return;
    }
    if(!activePointers.size||gesture?.pointerId===event.pointerId){
      gesture=null;
      svg.classList.remove('is-panning');
    }
  };
  svg.addEventListener('pointerup',endPointer);
  svg.addEventListener('pointercancel',endPointer);
  svg.addEventListener('click',event=>{
    if(gestureClickSuppressed()){ event.preventDefault(); event.stopPropagation(); return; }
    if(event.target.closest('.graph-node')) return;
    selectedId=''; highlight(''); renderEmptyDetail();
  });
  const resetResponsiveView=()=>applyDefaultView();
  if(mobileGraph.addEventListener) mobileGraph.addEventListener('change',resetResponsiveView);
  else mobileGraph.addListener(resetResponsiveView);
  applyDefaultView();
  applyFilter();
  setRovingNode(orderedVisibleIds()[0]||'');
}

initThemeSwitch();
initSearch();
initDesktopSidebar();
initMobileNav();
initImageFallbacks();
initResponsiveToc();
const paperInfo=document.querySelector('.paper-info');
if(paperInfo && matchMedia('(max-width: 1180px)').matches) paperInfo.open=false;
initCatalog();
initReader();
initDetailsAnchors();
initMotion();
initKnowledgeGraph();
