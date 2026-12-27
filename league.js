/* UCS league layout. Runs only when <html> has class "lg". Uses the data app.js already loads. */
(function(){
 if(!document.documentElement.classList.contains('lg'))return;
 const el=(h)=>{const t=document.createElement('template');t.innerHTML=h.trim();return t.content.firstElementChild;};
 const main=[['home','Home'],['rankings','Rankings'],['fights','Fights'],['events','Events'],['titles','Titles'],['news','News'],['replays','Replays']];
 const more=[['watch','Watch live'],['matchups','Matchups'],['community','Community'],['tournaments','Tournaments'],['betting','Betting'],['photography','Photos'],['admin','Admin']];
 const link=([id,t])=>'<a href="#'+id+'" data-lg="'+id+'">'+t+'</a>';
 const bar=el('<div class="lg-nav"><div class="lg-nav-main" role="navigation" aria-label="Main">'+main.map(link).join('')+'</div><details class="lg-more"><summary>More</summary><div>'+more.map(link).join('')+'</div></details></div>');
 const scores=el('<div class="lg-scores" aria-label="Latest results"><div class="lg-wrap"><a href="#titles" data-lg-go="titles">Results</a><div class="lg-scores-row"></div></div></div>');
 const top=document.querySelector('.topbar');top.querySelector('.brand').after(bar);top.after(scores);
 const watch=top.querySelector('.ucs-watch-button');if(watch)watch.innerHTML='<span class="ucs-watch-live-dot" aria-hidden="true"></span> Watch live';
 const home=el('<div id="lgHome" class="lg-wrap"></div>');
 document.getElementById('home').prepend(home);

 const mark=()=>{
  const id=document.querySelector('.page.active')?.id||'home';
  document.body.dataset.page=id;
  bar.querySelectorAll('[data-lg]').forEach(a=>{const on=a.dataset.lg===id;a.classList.toggle('on',on);on?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current');});
  bar.querySelector('.lg-more').classList.toggle('on',more.some(m=>m[0]===id));
 };
 const go=id=>{showPage(id);history.replaceState(null,'','#'+id);bar.querySelector('.lg-more').open=false;mark();};
 bar.addEventListener('click',e=>{const a=e.target.closest('[data-lg]');if(a){e.preventDefault();go(a.dataset.lg);}});
 document.addEventListener('click',e=>{
  const m=bar.querySelector('.lg-more');if(m.open&&!m.contains(e.target))m.open=false;
  const g=e.target.closest('[data-lg-go]');if(g){e.preventDefault();go(g.dataset.lgGo);return;}
  const f=e.target.closest('[data-lg-fighter]');if(f)openFighterProfile(f.dataset.lgFighter);
 });
 document.addEventListener('keydown',e=>{if(e.key==='Escape')bar.querySelector('.lg-more').open=false;});
 const baseShow=window.showPage;window.showPage=function(id){baseShow(id);mark();};

 const method=m=>{const s=String(m||'').trim(),u=s.toUpperCase();return /^(KO|TKO|UD|SD|MD|DQ|NC|KO\/TKO)$/.test(u)?u:(s||'Result');};
 const day=d=>{const x=new Date(String(d||'').slice(0,10)+'T12:00:00');return isNaN(x)?'':x.toLocaleDateString(undefined,{day:'numeric',month:'short'});};
 function fights(){
  const out=[],seen=new Set(),add=(id,w,l,m,d,k)=>{if(!w||!l||seen.has(id))return;seen.add(id);out.push({w,l,m:method(m),d:String(d||''),k});};
  for(const r of state.results||[])add('r'+r.id,r.winner_id,r.loser_id,r.method,r.event_date,'Pro');
  for(const b of state.ucsHomeOfflineResults||[])add('o'+b.id,b.winner_fighter_id,b.winner_fighter_id===b.red_fighter_id?b.blue_fighter_id:b.red_fighter_id,b.result_method,b.completed_at||b.created_at,'Offline');
  for(const list of Object.values(state.ucsLeaderboardCompletedContractsByFighter||{}))for(const c of list)
   add('c'+c.id,c.winner_fighter_id,c.winner_fighter_id===c.challenger_fighter_id?c.target_fighter_id:c.challenger_fighter_id,c.result_method,c.concluded_at||c.created_at,'Contract');
  return out.filter(x=>fighterById(x.w)&&fighterById(x.l)).sort((a,b)=>b.d.slice(0,10).localeCompare(a.d.slice(0,10)));
 }
 const name=(id,c='')=>'<button type="button" class="lg-name '+c+'" data-lg-fighter="'+esc(id)+'">'+esc(fighterById(id)?.name||'TBA')+'</button>';
 const rec=f=>String(ucsAllBoutsLeaderboardRecord(f)).split(' ')[0];
 const pic=f=>safeHttps(f?.avatar_url)?'<img src="'+esc(f.avatar_url)+'" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement(\'i\'),{textContent:this.dataset.i}))" data-i="'+esc((f.name||'?')[0].toUpperCase())+'">':'<i>'+esc((f?.name||'?')[0].toUpperCase())+'</i>';
 const title=d=>String(d||'').replace(/^UCS\s+/i,'').replace(/\bDIVISION\b/i,'').replace(/\bCHAMPIONSHIP\b/i,'').trim().toLowerCase().replace(/(^|\s)\S/g,c=>c.toUpperCase()).replace(/^Eu$/,'EU');

 function draw(){
  if(!(state.fighters||[]).length){home.innerHTML='<p class="lg-empty">Loading the league…</p>';return;}
  const all=fights(),form={};
  for(const x of all){(form[x.w]??=[]).push('W');(form[x.l]??=[]).push('L');}
  scores.querySelector('.lg-scores-row').innerHTML=all.slice(0,10).map(x=>'<span class="lg-score">'+name(x.w)+'<small>beat</small>'+name(x.l)+'<em>'+esc(x.m)+'</em></span>').join('');

  const champs=(state.champions||[]),world=champs.find(c=>/^ucs world$/i.test(c.division)&&c.fighter_id),wf=world&&fighterById(world.fighter_id);
  const lead=wf?'<section class="lg-champ"><div class="lg-champ-art">'+(safeHttps(world.showcase_image_url)?'<img src="'+esc(world.showcase_image_url)+'" alt="'+esc(wf.name)+'">':'<img class="lg-champ-logo" src="assets/ucs-white-flat-logo.svg" alt="">')+'</div><div class="lg-champ-copy"><p>World champion</p><h1>'+esc(wf.name)+'</h1><dl><div><dt>Record</dt><dd>'+esc(rec(wf))+'</dd></div><div><dt>Rating</dt><dd>'+Number(wf.score||0).toFixed(1)+'</dd></div><div><dt>Defences</dt><dd>'+Number(world.defenses||0)+'</dd></div></dl><button type="button" class="lg-btn" data-lg-fighter="'+esc(wf.id)+'">View profile</button></div></section>'
   :'<section class="lg-champ"><div class="lg-champ-art"><img class="lg-champ-logo" src="assets/ucs-white-flat-logo.svg" alt="UCS"></div><div class="lg-champ-copy"><p>World title</p><h1>Vacant</h1><button type="button" class="lg-btn" data-lg-go="rankings">See the contenders</button></div></section>';

  const ranked=state.fighters.filter(f=>f.id!==wf?.id&&(Number(f.wins)+Number(f.losses)+Number(f.draws))>0).sort((a,b)=>Number(b.score)-Number(a.score)).slice(0,wf?9:10);
  const row=(f,n)=>'<tr'+(n==='C'?' class="lg-c"':'')+'><td class="lg-pos">'+n+'</td><td><span class="lg-f">'+pic(f)+name(f.id)+'</span></td><td class="lg-num">'+esc(rec(f))+'</td><td class="lg-form">'+(form[f.id]||[]).slice(0,5).reverse().map(r=>'<b class="'+r+'">'+r+'</b>').join('')+'</td><td class="lg-num lg-rate">'+Number(f.score||0).toFixed(1)+'</td></tr>';
  const table='<section class="lg-box lg-table"><header><h2>Standings</h2><a href="#rankings" data-lg-go="rankings">Full rankings</a></header><table><thead><tr><th scope="col"><span class="lg-sr">Position</span>#</th><th scope="col">Fighter</th><th scope="col">Record</th><th scope="col" class="lg-form">Last 5</th><th scope="col">Rating</th></tr></thead><tbody>'+(wf?row(wf,'C'):'')+ranked.map((f,i)=>row(f,i+1)).join('')+'</tbody></table></section>';

  const divs=[...new Set([...(typeof ucsDivisions==='function'?ucsDivisions():[]),...champs.filter(c=>c.fighter_id).map(c=>c.division)])];
  const belts='<section class="lg-belts"><h2>Champions</h2><ul>'+divs.map(d=>{const c=champs.find(x=>String(x.division).toLowerCase()===String(d).toLowerCase()),f=c&&fighterById(c.fighter_id);return '<li'+(f?'':' class="lg-vacant"')+'><span>'+esc(title(d))+'</span>'+(f?'<span class="lg-f">'+pic(f)+name(f.id)+'</span>':'<em>Vacant</em>')+'</li>';}).join('')+'</ul></section>';

  const up=(state.scheduledBouts||[]).filter(b=>b.status==='scheduled'&&fighterById(b.fighter_a_id)&&fighterById(b.fighter_b_id)).slice(0,4);
  const next='<section class="lg-box"><header><h2>Next fights</h2><a href="#fights" data-lg-go="fights">Fight card</a></header>'+(up.length?'<ul class="lg-list">'+up.map(b=>'<li><span class="lg-date">'+(b.bout_date?esc(day(b.bout_date)):'TBA')+'</span><span class="lg-vs">'+name(b.fighter_a_id)+' <small>v</small> '+name(b.fighter_b_id)+'</span><span class="lg-tag">'+(b.belt?esc(title(b.belt))+' title':'')+'</span></li>').join('')+'</ul>':'<div class="lg-none"><p>No fights are booked yet.</p><a class="lg-btn" href="https://discord.gg/eqdBfCwZSC" target="_blank" rel="noopener noreferrer">Sign up in Discord</a></div>')+'</section>';
  const results='<section class="lg-box"><header><h2>Results</h2><a href="#titles" data-lg-go="titles">Title history</a></header><ul class="lg-list">'+all.slice(0,8).map(x=>'<li><span class="lg-date">'+esc(day(x.d))+'</span><span class="lg-vs">'+name(x.w,'lg-won')+' <small>beat</small> '+name(x.l)+'</span><span class="lg-tag">'+esc(x.m)+'</span></li>').join('')+'</ul></section>';
  const news=(state.news||[]).filter(n=>n.is_published!==false).slice(0,4);
  const press=news.length?'<section class="lg-box"><header><h2>News</h2><a href="#news" data-lg-go="news">All news</a></header><ul class="lg-press">'+news.map(n=>'<li><a href="#news" data-lg-go="news">'+esc(n.headline)+'</a><span class="lg-date">'+esc(day(n.published_at))+'</span></li>').join('')+'</ul></section>':'';
  home.innerHTML='<div class="lg-top">'+lead+table+'</div>'+belts+'<div class="lg-cols">'+results+'<div class="lg-stack">'+next+press+'</div></div>';
 }
 let queued=0;const soon=()=>{if(!queued)queued=requestAnimationFrame(()=>{queued=0;try{draw();}catch(e){console.error('League layout:',e);}});};
 for(const fn of ['renderAll','renderHome']){const base=window[fn];if(typeof base==='function')window[fn]=function(){const r=base.apply(this,arguments);soon();return r;};}
 const ad=document.querySelector('.ucs-sponsor-original');if(ad){const off=()=>ad.closest('.ucs-sponsor-banner').classList.add('lg-broken');ad.loading='eager';if(ad.complete&&!ad.naturalWidth)off();ad.addEventListener('error',off);ad.addEventListener('load',()=>ad.closest('.ucs-sponsor-banner').classList.remove('lg-broken'));}
 mark();soon();
})();
