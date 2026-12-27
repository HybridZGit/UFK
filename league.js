/* UCS league layout. Runs only when <html> has class "lg". Uses the data app.js already loads. */
(function(){
 if(!document.documentElement.classList.contains('lg'))return;
 const el=(h)=>{const t=document.createElement('template');t.innerHTML=h.trim();return t.content.firstElementChild;};
 const main=[['home','Home'],['rankings','Rankings'],['fights','Fights'],['events','Events'],['titles','Titles'],['news','News'],['replays','Replays']];
 const more=[['watch','Watch live'],['matchups','Matchups'],['community','Community'],['tournaments','Tournaments'],['betting','Betting'],['photography','Photos'],['admin','Admin']];
 const link=([id,t])=>'<a href="#'+id+'" data-lg="'+id+'">'+t+'</a>';
 const bar=el('<div class="lg-nav"><div class="lg-nav-main" role="navigation" aria-label="Main">'+main.map(link).join('')+'</div><details class="lg-more"><summary>More</summary><div>'+'<button type="button" data-lg-compare="">Compare fighters</button>'+more.map(link).join('')+'</div></details></div>');
 const scores=el('<div class="lg-scores" aria-label="Latest results"><div class="lg-wrap"><a href="#titles" data-lg-go="titles">Results</a><div class="lg-scores-row"></div></div></div>');
 const top=document.querySelector('.topbar');top.querySelector('.brand').after(bar);top.after(scores);
 const find=el('<button type="button" class="lg-find" aria-label="Search fighters" title="Search fighters (/)"><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg></button>');bar.after(find);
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
  const cmp=e.target.closest('[data-lg-compare]');if(cmp){m.open=false;search.close();openCompare(cmp.dataset.lgCompare,cmp.dataset.lgWith);return;}
  const f=e.target.closest('[data-lg-fighter]');if(f){search.close();compare.close();openFighterProfile(f.dataset.lgFighter);}
 });
 document.addEventListener('keydown',e=>{if(e.key==='Escape')bar.querySelector('.lg-more').open=false;});
 const baseShow=window.showPage;window.showPage=function(id){baseShow(id);mark();};

 const method=m=>{const s=String(m||'').trim(),u=s.toUpperCase();return /^(KO|TKO|UD|SD|MD|DQ|NC|KO\/TKO)$/.test(u)?u:(s||'Result');};
 const day=d=>{const x=new Date(String(d||'').slice(0,10)+'T12:00:00');return isNaN(x)?'':x.toLocaleDateString(undefined,{day:'numeric',month:'short'});};
 function fights(){
  const out=[],seen=new Set(),add=(id,w,l,m,d,k)=>{if(!w||!l||seen.has(id))return;seen.add(id);const u=String(m||'').trim().toUpperCase();out.push({w,l,m:method(m),d:String(d||''),k,n:/^(NC|NO CONTEST)$/.test(u)?'no contest with':/^DRAW$/.test(u)?'drew with':''});};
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

 /* ---- stats shared by the leaders and the comparison ---- */
 const stats=(id,all)=>{
  const f=fighterById(id),mine=all.filter(x=>!x.n&&(x.w===id||x.l===id)),[w,l,d]=rec(f).split('-').map(Number);
  let run=0;const won=mine[0]?.w===id;for(const x of mine){if((x.w===id)!==won)break;run++;}
  if(won&&!l&&!d)run=Math.max(run,w); /* unbeaten: some older wins are only in the record, not the fight list */
  return {f,w,l,d,total:w+l+d,ko:Math.max(mine.filter(x=>x.w===id&&/KO/i.test(x.m)).length,(state.results||[]).filter(r=>r.winner_id===id&&/KO/i.test(r.method||'')).length+(typeof ucsOfflineFor==='function'?ucsOfflineFor(f).filter(r=>(r.fighter_id===id?r.result==='W':r.result==='L')&&/KO/i.test(r.method||'')).length:0)+(state.ucsLeaderboardCompletedContractsByFighter?.[id]||[]).filter(r=>r.winner_fighter_id===id&&/KO/i.test(r.result_method||'')).length),run:won?run:-run,last:mine.slice(0,5).reverse().map(x=>x.w===id?'W':'L'),rate:w+l+d?Math.round(w/(w+l+d)*100):0,rating:Number(f.score||0)};
 };
 function leaders(all){
  const s=state.fighters.map(f=>stats(f.id,all));
  const list=(t,key,unit)=>{const top=s.filter(x=>x[key]>0).sort((a,b)=>b[key]-a[key]||b.rating-a.rating).slice(0,5);if(!top.length)return '';const max=top[0][key];
   return '<div><h3>'+t+'</h3><ol>'+top.map(x=>'<li>'+name(x.f.id)+'<b>'+x[key]+'<span class="lg-sr"> '+unit+'</span></b><i style="width:'+Math.max(4,Math.round(x[key]/max*100))+'%"></i></li>').join('')+'</ol></div>';};
  return '<section class="lg-leaders"><header><h2>League leaders</h2><button type="button" class="lg-btn" data-lg-compare="">Compare two fighters</button></header><div class="lg-leader-cols">'+list('Wins','w','wins')+list('Knockouts','ko','knockouts')+list('Win streak','run','wins in a row')+list('Fights','total','fights')+'</div></section>';
 }
 /* ---- search ---- */
 const search=el('<dialog class="lg-dialog lg-search" aria-label="Search fighters"><form method="dialog"><input type="search" placeholder="Search fighters" aria-label="Fighter name" autocomplete="off"><button aria-label="Close search">Close</button></form><ul></ul></dialog>');
 const compare=el('<dialog class="lg-dialog lg-compare" aria-label="Compare fighters"><form method="dialog"><h2>Head to head</h2><button aria-label="Close comparison">Close</button></form><div class="lg-picks"><select aria-label="First fighter"></select><select aria-label="Second fighter"></select></div><div class="lg-versus" aria-live="polite"></div></dialog>');
 document.body.append(search,compare);
 for(const d of [search,compare])d.addEventListener('click',e=>{if(e.target===d)d.close();});
 const box=search.querySelector('input'),hits=search.querySelector('ul');
 const find2=()=>{const q=box.value.trim().toLowerCase();
  const m=(state.fighters||[]).filter(f=>f.name.toLowerCase().includes(q)).sort((a,b)=>(b.name.toLowerCase().startsWith(q)-a.name.toLowerCase().startsWith(q))||Number(b.score)-Number(a.score)).slice(0,8);
  hits.innerHTML=m.length?m.map(f=>'<li><span class="lg-f">'+pic(f)+name(f.id)+'</span><span class="lg-num">'+esc(rec(f))+'</span><button type="button" class="lg-link" data-lg-compare="'+esc(f.id)+'">Compare</button></li>').join(''):'<li class="lg-nohit">No fighter called “'+esc(box.value.trim())+'”. Check the spelling.</li>';};
 const openSearch=()=>{box.value='';find2();if(!search.open)search.showModal();box.focus();};
 box.addEventListener('input',find2);
 search.querySelector('form').addEventListener('submit',e=>{if(e.submitter)return;e.preventDefault();});
 box.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();hits.querySelector('[data-lg-fighter]')?.click();}});
 document.querySelector('.lg-find').addEventListener('click',openSearch);
 document.addEventListener('keydown',e=>{if(e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)&&!document.querySelector('dialog[open]')){e.preventDefault();openSearch();}});
 /* ---- head to head ---- */
 const [pa,pb]=compare.querySelectorAll('select'),vs=compare.querySelector('.lg-versus');
 function drawCompare(){
  const all=fights();if(!fighterById(pa.value)||!fighterById(pb.value))return;
  if(pa.value===pb.value){vs.innerHTML='<p class="lg-none">Pick two different fighters.</p>';return;}
  const a=stats(pa.value,all),b=stats(pb.value,all),belt=x=>(state.champions||[]).filter(c=>c.fighter_id===x.f.id).map(c=>title(c.division)).join(', ')||'None';
  const run=x=>x.run?Math.abs(x.run)+(x.run>0?' won':' lost'):'None',form=x=>x.last.map(r=>'<b class="'+r+'">'+r+'</b>').join('')||'None';
  const line=(t,x,y,p,q)=>'<tr><td'+(p>q?' class="lg-up"':'')+'>'+x+'</td><th scope="row">'+t+'</th><td'+(q>p?' class="lg-up"':'')+'>'+y+'</td></tr>';
  const met=all.filter(x=>(x.w===a.f.id&&x.l===b.f.id)||(x.w===b.f.id&&x.l===a.f.id)),aw=met.filter(x=>!x.n&&x.w===a.f.id).length,bw=met.filter(x=>!x.n&&x.w===b.f.id).length;
  vs.innerHTML='<div class="lg-faces"><div>'+pic(a.f)+name(a.f.id)+'</div><strong>'+aw+'<span>–</span>'+bw+'</strong><div>'+pic(b.f)+name(b.f.id)+'</div></div><p class="lg-meet">'+(met.length?'Fights between them':'They have never fought.')+'</p>'
   +'<table class="lg-form"><tbody>'+line('Record',esc(rec(a.f)),esc(rec(b.f)),0,0)+line('Rating',a.rating.toFixed(1),b.rating.toFixed(1),a.rating,b.rating)+line('Win rate',a.rate+'%',b.rate+'%',a.rate,b.rate)+line('Knockouts',a.ko,b.ko,a.ko,b.ko)+line('Streak',run(a),run(b),a.run,b.run)+line('Last 5',form(a),form(b),0,0)+line('Belts',esc(belt(a)),esc(belt(b)),0,0)+'</tbody></table>'
   +(met.length?'<ul class="lg-list">'+met.map(x=>'<li><span class="lg-date">'+esc(day(x.d))+'</span><span class="lg-vs">'+name(x.w,x.n?'':'lg-won')+' <small>'+(x.n||'beat')+'</small> '+name(x.l)+'</span><span class="lg-tag">'+esc(x.m)+'</span></li>').join('')+'</ul>':'')
   +'<button type="button" class="lg-btn lg-share">Copy link</button>';
 }
 function openCompare(first,second){
  const list=[...(state.fighters||[])].sort((x,y)=>x.name.localeCompare(y.name));if(list.length<2)return;
  const top=[...list].sort((x,y)=>Number(y.score)-Number(x.score)),opts=list.map(f=>'<option value="'+esc(f.id)+'">'+esc(f.name)+'</option>').join('');
  pa.innerHTML=pb.innerHTML=opts;pa.value=first||top[0].id;pb.value=second||top.find(f=>f.id!==pa.value).id;
  drawCompare();if(!compare.open)compare.showModal();
 }
 pa.addEventListener('change',drawCompare);pb.addEventListener('change',drawCompare);
 vs.addEventListener('click',async e=>{const b=e.target.closest('.lg-share');if(!b)return;
  const u=new URL(location.pathname,location.origin);u.searchParams.set('vs',fighterById(pa.value).name+'~'+fighterById(pb.value).name);
  try{await navigator.clipboard.writeText(u.href);b.textContent='Link copied';}catch{prompt('Copy this link',u.href);}});
 let linked=new URLSearchParams(location.search).get('vs');
 const openLinked=()=>{if(!linked||!(state.fighters||[]).length)return;const [x,y]=linked.split('~').map(n=>state.fighters.find(f=>f.name.toLowerCase()===String(n||'').toLowerCase()));linked=null;if(x&&y)openCompare(x.id,y.id);};

 /* ---- big fight takeover: the next booked main event that has a poster ---- */
 const eventsTop=el('<div id="lgEvent"></div>');document.getElementById('events').prepend(eventsTop);
 const today=()=>{const n=new Date();return new Date(n.getFullYear(),n.getMonth(),n.getDate());};
 const local=d=>{const [y,m,x]=String(d).slice(0,10).split('-').map(Number);return new Date(y,m-1,x);};
 const longDay=d=>local(d).toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'long'});
 function bigFight(){
  const bouts=(state.scheduledBouts||[]).filter(b=>b.status==='scheduled'&&!b.is_co_main&&b.bout_date&&local(b.bout_date)>=today()&&fighterById(b.fighter_a_id)&&fighterById(b.fighter_b_id)).sort((a,b)=>a.bout_date.localeCompare(b.bout_date));
  for(const b of bouts){
   const na=fighterById(b.fighter_a_id).name.toLowerCase(),nb=fighterById(b.fighter_b_id).name.toLowerCase();
   const ev=(state.events||[]).find(e=>e.id===b.event_id)||(state.events||[]).find(e=>String(e.event_date).slice(0,10)===b.bout_date&&e.name.toLowerCase().includes(na)&&e.name.toLowerCase().includes(nb));
   const poster=[b.poster_url,ev?.poster_url].find(safeHttps);if(poster)return {b,ev,poster};
  }
  return null;
 }
 function story(a,b,all,belt){
  const real=all.filter(x=>!x.n&&!/walkover|forfeit/i.test(x.m)),last=real.find(x=>x.w===a.f.id||x.l===a.f.id),out=[];
  const away=last?Math.round((Date.now()-local(last.d))/864e5):0,champ=(state.champions||[]).some(c=>c.fighter_id===a.f.id&&String(c.division).toLowerCase()===String(belt||'').toLowerCase());
  const since=last?local(last.d).toLocaleDateString(undefined,{day:'numeric',month:'long'}):'';
  if(away>=30)out.push((champ?'The champion':a.f.name)+' hasn’t fought since '+since+'.');
  const beatA=[...new Set(real.filter(x=>x.l===a.f.id).map(x=>x.w))].filter(id=>id!==b.f.id),link=beatA.find(id=>real.some(x=>x.w===b.f.id&&x.l===id));
  if(link)out.push('Waiting for him is '+b.f.name+', who beat '+fighterById(link).name+(beatA.length===1&&a.l===1?', the only fighter ever to beat '+a.f.name+'.':', who has beaten '+a.f.name+'.'));
  else if(b.w>0&&!b.l)out.push(b.f.name+' has never lost.');
  return {head:away>=30?a.f.name+' returns':a.f.name+' v '+b.f.name,text:out.join(' ')};
 }
 /* mega fights: extra build-up for one event, keyed by event id. a = left of the poster, b = right */
 const MEGA={'db4960ac-fb90-4dd7-a544-8917393723a3':{
  head:'Both of them fought RAFA. Both of them were winning.',
  a:{cut:'assets/faceoff-hymas.webp',fighter:'Hymas',when:'21 July, 1K bout',up:'4 points up',verdict:'KO',how:'Knocked out in the 9th round',after:'He was in control. Then RAFA put him to sleep. It was a 1K bout, so it doesn’t count on his UCS record. Nobody’s forgotten it.'},
  b:{cut:'assets/faceoff-bbk.webp',fighter:'BBK',when:'21 October',up:'Won it on points',verdict:'DQ',how:'Controversial disqualification',after:'The win was taken off him, until UCS overturned it. Now he wants the belt.'},
  trailer:'assets/hymas-vs-bbk-trailer.mp4',
  city:'Las Vegas',
  hero:'assets/hymas-vs-bbk-hero.mp4',heroSmall:'assets/hymas-vs-bbk-hero-small.mp4',side:'assets/hymas-vs-bbk-side.mp4',strip:'assets/hymas-vs-bbk-strip.mp4',
  gone:'RAFA has since left the league for personal reasons. That leaves these two.',
  zero:'Someone’s 0 has got to go...',
  blood:['There’s bad, bad, bad','Blood'],
  belt:'The biggest belt in UCS',
  vow:{head:'Loser has to retire. Forever.',text:'One of them hangs up the gloves for good. No rematch. No comeback.',ends:[['Can BBK finally be the one to end Hymas, and send him away for good?','If he does, he’s the new UCS World champion and you all get what you want.'],['Can Hymas finally be the one to send BBK away for good?','If he does, he keeps the belt and you have to live with it.']]}}};
 const until=d=>{const s=Math.max(0,Math.floor((local(d)-Date.now())/1000)),p=n=>String(n).padStart(2,'0');return [Math.floor(s/86400),p(Math.floor(s/3600)%24),p(Math.floor(s/60)%60),p(s%60)];};
 const fightDay=d=>local(d)<=Date.now();
 function tick(){
  document.querySelectorAll('[data-lg-clock]').forEach(n=>{const d=n.dataset.lgClock;if(fightDay(d)){if(!n.dataset.done){n.dataset.done=1;n.innerHTML='<strong>Fight day</strong>';}return;}const t=until(d);n.querySelectorAll('b').forEach((b,i)=>{if(b.textContent!==String(t[i]))b.textContent=t[i];});});
  document.querySelectorAll('[data-lg-short]').forEach(n=>{const d=n.dataset.lgShort,t=until(d);n.textContent=fightDay(d)?'Fight day':t[0]+'d '+t[1]+'h '+t[2]+'m';});
 }
 setInterval(tick,1000);
 const seen='IntersectionObserver' in window?new IntersectionObserver(es=>{for(const e of es)if(e.isIntersecting){document.documentElement.classList.add('lg-hit');seen.disconnect();}},{threshold:.35}):null;
 if(!seen)document.documentElement.classList.add('lg-hit');
 function mega(x,m,a,b,head,tag,closer,cut,run){
  const at=x.b.bout_date,A=a.f.name===m.a.fighter?a:b,B=A===a?b:a;
  const side=(c,s,k)=>'<article class="lg-mega-side lg-mega-'+k+'"><div class="lg-mega-face"><img src="'+esc(x.poster)+'" alt=""></div><div class="lg-mega-tale"><h3>'+name(s.f.id)+'</h3><p class="lg-mega-date">'+esc(c.when)+'</p><p class="lg-mega-up">'+esc(c.up)+'</p><strong class="lg-mega-verdict">'+esc(c.verdict)+'</strong><p class="lg-mega-how">'+esc(c.how)+'</p><p class="lg-mega-after">'+esc(c.after)+'</p></div></article>';
  const row=(k,p,q)=>'<tr><td>'+p+'</td><th scope="row">'+k+'</th><td>'+q+'</td></tr>';
  return '<section class="lg-big lg-mega" aria-label="'+esc('UCS mega fight, '+a.f.name+' versus '+b.f.name)+'"><div class="lg-big-poster"><img class="lg-big-glow" src="'+esc(x.poster)+'" alt="" aria-hidden="true"><img class="lg-big-img" src="'+esc(x.poster)+'" alt="'+esc(a.f.name+' versus '+b.f.name+' fight poster')+'"></div>'
   +'<div class="lg-mega-slab"><div><h2>UCS mega fight</h2><div class="lg-mega-count"><div class="lg-mega-clock" data-lg-clock="'+esc(at)+'" role="timer" aria-label="'+esc('Fight day is '+longDay(at))+'"><span><b></b>days</span><span><b></b>hours</span><span><b></b>mins</span><span><b></b>secs</span></div><p>until '+esc(longDay(at))+'</p></div></div></div>'
   +(m.city?'<div class="lg-vegas"><i class="lg-bulbs" aria-hidden="true"></i><h2>'+esc(m.city)+'</h2><i class="lg-bulbs" aria-hidden="true"></i></div>':'')
   +'<div class="lg-mega-open"><div><h2>'+esc(head)+'</h2><p class="lg-big-tag">'+esc(tag)+'</p></div><div class="lg-mega-belt"><p>'+esc(m.belt)+'</p><h3>'+esc(x.b.belt?'UCS '+title(x.b.belt)+' Championship':'')+'</h3></div></div>'
   +'<div class="lg-mega-rafa"><h2>'+esc(m.head)+'</h2><div class="lg-mega-sides">'+side(m.a,A,'a')+side(m.b,B,'b')+'</div>'+(m.gone?'<p class="lg-mega-gone">'+esc(m.gone)+'</p>':'')+'</div>'
   /* only shown while both fighters really are undefeated on the site */
   +(m.zero&&A.w&&B.w&&!A.l&&!B.l?'<div class="lg-mega-zero"><div class="lg-mega-zeros"><p>'+esc(A.f.name)+'<b>'+A.w+'-0</b></p><p>'+esc(B.f.name)+'<b>'+B.w+'-0</b></p></div><h2>'+esc(m.zero)+'</h2></div>':'')
   +(m.vow?'<div class="lg-mega-vow"><div><h2>'+esc(m.vow.head)+'</h2><p class="lg-mega-vow-text">'+esc(m.vow.text)+'</p><dl>'+m.vow.ends.map(e=>'<div><dt>'+esc(e[0])+'</dt><dd>'+esc(e[1])+'</dd></div>').join('')+'</dl></div></div>':'')
   +(m.blood?'<h2 class="lg-mega-blood"><span>'+esc(m.blood[0])+'</span> '+esc(m.blood[1])+'</h2>':'')
   +'<table class="lg-big-tape"><thead><tr><td>'+name(A.f.id)+'</td><th><span class="lg-sr">Compared on</span></th><td>'+name(B.f.id)+'</td></tr></thead><tbody>'+row('Record',esc(rec(A.f)),esc(rec(B.f)))+row('Knockouts',A.ko,B.ko)+row('Win streak',run(A),run(B))+'</tbody></table>'
   +'<div class="lg-mega-end">'+(closer?'<p class="lg-big-close">'+(cut?'<span>'+esc(closer.slice(0,cut))+'</span> ':'')+esc(closer.slice(cut).trim())+'</p>':'')+'<div class="lg-big-act"><button type="button" class="lg-btn" data-lg-cal="'+esc(at)+'" data-lg-city="'+esc(m.city||'')+'" data-lg-title="'+esc(a.f.name+' vs '+b.f.name)+'">Add to calendar</button><button type="button" class="lg-btn" data-lg-share="'+esc(a.f.name+' vs '+b.f.name)+'">Share the fight</button><button type="button" class="lg-btn" data-lg-compare="'+esc(a.f.id)+'" data-lg-with="'+esc(b.f.id)+'">Head to head</button><a href="#watch" data-lg-go="watch">Where to watch</a></div></div></section>';
 }
 /* rankings page: the face-off takes the place of the champion bar and title fight box */
 const faceoff=el('<div id="lgFaceoff"></div>'),bannerBox=document.getElementById('worldChampionBanner');bannerBox?.before(faceoff);
 function drawFaceoff(){
  const x=bigFight(),m=x?.ev&&MEGA[x.ev.id],on=!!(m&&m.a.cut&&m.b.cut&&String(x.b.belt||'').toLowerCase()===String(state.rankingDivision||'').toLowerCase());
  document.getElementById('rankings').classList.toggle('lg-has-face',on);if(!on){faceoff.innerHTML='';faceoff._h='';return;}
  const p=fighterById(x.b.fighter_a_id),q=fighterById(x.b.fighter_b_id),A=p.name===m.a.fighter?p:q,B=A===p?q:p,champ=f=>(state.champions||[]).some(c=>c.fighter_id===f.id&&c.division===x.b.belt),art=ucsBeltArt(x.b.belt);
  const side=(c,f,k)=>'<div class="lg-face-half lg-face-'+k+'"><img src="'+esc(c.cut)+'" alt="'+esc(f.name)+'"></div>';
  const tag=(f,k)=>'<div class="lg-face-tag lg-face-tag-'+k+'"><p>'+(champ(f)?'Champion':'Challenger')+'</p><h3>'+name(f.id)+'</h3><strong>'+esc(rec(f).replace(/-0$/,''))+'</strong></div>';
  const h='<section class="lg-face" aria-label="'+esc(A.name+' versus '+B.name)+'"><div class="lg-face-stage">'+side(m.a,A,'a')+side(m.b,B,'b')+'<i class="lg-face-cut" aria-hidden="true"></i>'+(art?'<img class="lg-face-belt" src="'+esc(art)+'" alt="'+esc(x.b.belt)+' belt">':'')+tag(A,'a')+tag(B,'b')+'</div><div class="lg-face-bar"><h2>'+esc(m.vow?m.vow.head:title(x.b.belt)+' title on the line')+'</h2><p>'+(m.city?esc(m.city)+', ':'')+esc(longDay(x.b.bout_date))+' <span data-lg-short="'+esc(x.b.bout_date)+'"></span></p><button type="button" class="lg-btn" data-lg-compare="'+esc(A.id)+'" data-lg-with="'+esc(B.id)+'">Head to head</button></div></section>';
  if(faceoff._h!==h){faceoff._h=h;faceoff.innerHTML=h;tick();}
 }
 /* rankings: top three as big cards, the rest as a clean list, people without a result kept apart */
 const board=el('<div id="lgRanks"></div>');document.querySelector('#rankings .rank-table-wrap')?.before(board);
 /* level on rating: more wins, then fewer losses, then name, so places never swap between visits */
 const byRank=(a,b)=>{const p=rec(a).split('-').map(Number),q=rec(b).split('-').map(Number);return Number(b.score||0)-Number(a.score||0)||q[0]-p[0]||p[1]-q[1]||String(a.name).localeCompare(String(b.name));};
 const contenders=div=>{const plat=['UCS PS5','UCS PC','UCS XBOX'].includes(div)?div.slice(4):null,champs=new Set((state.champions||[]).filter(c=>c.fighter_id&&c.division===div).map(c=>String(c.fighter_id)));
  const l=(state.fighters||[]).filter(f=>!champs.has(String(f.id))&&(div!=='UCS SIM World'||f.sim_division===true)&&(!plat||(f.platform||'').toUpperCase()===plat)&&ucsEligibleForDivision(f,div));
  l.sort(byRank);if(div==='UCS OPEN')l.sort((a,b)=>ucsOpenStats(b.id).w-ucsOpenStats(a.id).w||ucsOpenStats(a.id).l-ucsOpenStats(b.id).l||String(a.name).localeCompare(String(b.name)));
  const r=f=>div==='UCS OPEN'?ucsOpenStats(f.id).record.split(' ')[0]:rec(f),fought=f=>r(f).split('-').some(n=>Number(n)>0);
  return {r,ranked:l.filter(fought),waiting:l.filter(f=>!fought(f))};};
 const worldRank=f=>{const i=contenders((state.champions||[]).find(c=>/^ucs world$/i.test(c.division))?.division||'UCS World').ranked.findIndex(x=>x.id===f.id);return i<0?null:i+1;};
 const PARTS=[['resume','Resume'],['momentum','Momentum'],['finishing','Finishing'],['activity','Activity'],['big_fight','Big fight']];
 let openAll='';
 function drawRanks(){
  document.querySelectorAll('#rankingTabs button').forEach(b=>{const t=title(b.dataset.div);if(b.textContent!==t)b.textContent=t;b.setAttribute('aria-pressed',b.classList.contains('active'));});
  if(!(state.fighters||[]).length)return;
  const div=state.rankingDivision,open=div==='UCS OPEN',{r,ranked,waiting}=contenders(div),term=(document.getElementById('fighterSearch')?.value||'').trim().toLowerCase(),hit=f=>!term||f.name.toLowerCase().includes(term);
  const form={};if(!open)for(const x of fights()){if(x.n)continue;(form[x.w]??=[]).push('W');(form[x.l]??=[]).push('L');}
  const last=f=>'<span class="lr-form" aria-label="Last five">'+(form[f.id]||[]).slice(0,5).reverse().map(k=>'<b class="'+k+'">'+k+'</b>').join('')+'</span>';
  const score=f=>open?ucsOpenStats(f.id).w+(ucsOpenStats(f.id).w===1?' win':' wins'):Number(f.score||0).toFixed(1);
  const shot=f=>ucsFlagHtml(f.region);
  const note=f=>{const b=(state.scheduledBouts||[]).find(b=>b.status==='scheduled'&&(b.fighter_a_id===f.id||b.fighter_b_id===f.id)&&b.bout_date&&local(b.bout_date)>=today());if(b){const o=fighterById(b.fighter_a_id===f.id?b.fighter_b_id:b.fighter_a_id);return '<em class="lr-next">'+(b.belt===div?'Title fight':'Fights '+esc(o?.name||'TBA'))+' '+esc(day(b.bout_date))+'</em>';}
   const c=(state.champions||[]).filter(c=>c.fighter_id===f.id&&c.division!==div).map(c=>title(c.division));return c.length?'<em class="lr-belt">'+esc(c.join(' and '))+' champion</em>':'';};
  const portrait=f=>{const c=(state.champions||[]).find(c=>c.fighter_id===f.id&&safeHttps(c.showcase_image_url));return c?'<img class="lr-cut" src="'+esc(c.showcase_image_url)+'" alt="" loading="lazy">':pic(f);};
  const meter=(f,k,t)=>{const v=Number(f[k]||0);return '<span class="lr-m"><small>'+t+'</small><b>'+v.toFixed(1)+'</b><i><u style="width:'+Math.min(100,v*10)+'%"></u></i></span>';};
  const short=x=>x.replace(/-0$/,'');
  const card=(f,n)=>'<li class="lr-card" data-lg-fighter="'+esc(f.id)+'"><div class="lr-shot">'+portrait(f)+'<span class="lr-n"><span class="lg-sr">Number </span>'+n+'</span></div><div class="lr-info"><h3>'+shot(f)+name(f.id)+'</h3><p class="lr-sub"><span>'+esc(f.platform||'')+'</span>'+note(f)+'</p><div class="lr-big"><span><small>Record</small><b>'+esc(short(r(f)))+'</b></span><span><small>'+(open?'Open':'Rating')+'</small><b>'+score(f)+'</b></span>'+(open?'':'<span><small>Last 5</small>'+last(f)+'</span>')+'</div>'+(open?'':'<div class="lr-bars">'+PARTS.map(p=>meter(f,...p)).join('')+'</div>')+'</div></li>';
  const row=(f,n)=>'<li class="lr-row" data-lg-fighter="'+esc(f.id)+'"><span class="lr-pos">'+n+'</span><span class="lr-pic">'+pic(f)+'</span><span class="lr-who"><strong>'+shot(f)+name(f.id)+'</strong><span class="lr-sub" data-r="'+esc(short(r(f)))+'"><span>'+esc(f.platform||'')+'</span>'+note(f)+'</span></span><span class="lr-rec">'+esc(short(r(f)))+'</span>'+(open?'<span></span>'.repeat(6):last(f)+PARTS.map(p=>meter(f,...p)).join(''))+'<strong class="lr-score">'+score(f)+'</strong></li>';
  const all=ranked.map((f,i)=>[f,i+1]).filter(([f])=>hit(f)),top=term?[]:all.slice(0,3),rest=term?all:all.slice(3),full=term||openAll===div||rest.length<=15,wait=waiting.filter(hit);
  const h=(top.length?'<ol class="lr-top">'+top.map(x=>card(...x)).join('')+'</ol>':'')
   +(rest.length?'<div class="lr-head" aria-hidden="true"><span>Rank</span><span></span><span>Fighter</span><span>Record</span>'+(open?'<span></span>'.repeat(6):'<span>Last 5</span>'+PARTS.map(p=>'<span>'+p[1]+'</span>').join(''))+'<span>'+(open?'Wins':'Rating')+'</span></div><ol class="lr-list">'+(full?rest:rest.slice(0,12)).map(x=>row(...x)).join('')+'</ol>'+(full?'':'<button type="button" class="lg-btn lr-more" data-lr-all>Show all '+ranked.length+' ranked fighters</button>'):'')
   +(!all.length&&!wait.length?'<p class="lr-none">'+(term?'No fighter called “'+esc(term)+'” in this division.':'Nobody is in this division yet.')+'</p>':'')
   +(wait.length?'<section class="lr-wait"><h3>Waiting on a first result</h3><ul>'+wait.map(f=>'<li>'+pic(f)+name(f.id)+'</li>').join('')+'</ul></section>':'');
  if(board._h!==h){board._h=h;board.innerHTML=h;}
 }
 board.addEventListener('click',e=>{if(e.target.closest('[data-lr-all]')){openAll=state.rankingDivision;const n=board.querySelectorAll('.lr-row').length;drawRanks();board.querySelectorAll('.lr-row')[n]?.querySelector('button').focus({preventScroll:true});}});
 const baseRanks=window.renderRanks;if(typeof baseRanks==='function')window.renderRanks=function(){const x=baseRanks.apply(this,arguments);try{drawRanks();}catch(e){console.error('Rankings:',e);board.innerHTML='';board._h='';}return x;};
 /* champions: big cutouts with their belts, vacant belts on one line */
 const wall=el('<section id="lgChamps" aria-label="Champions"></section>'),oldWall=document.getElementById('ucsChampionShowcase');oldWall?.before(wall);
 function drawChamps(){
  if(!(state.fighters||[]).length)return;
  const divs=['UCS World','UCS International',...ucsDivisions().filter(d=>!['UCS World','UCS International'].includes(d))],off=fighterById(String(state.settings?.ucs_offline_champion||''));
  const held=[],gone=[];for(const d of divs){const c=(state.champions||[]).find(c=>c.division===d&&c.fighter_id),f=c&&fighterById(c.fighter_id);if(f)held.push({d:title(d),f,img:[c.showcase_image_url,f.avatar_url].find(safeHttps),cut:safeHttps(c.showcase_image_url),belt:ucsBeltArt(d)});else gone.push(title(d));}
  if(off){const o=state.settings?.ucs_offline_champion_image;held.push({d:'Offline',f:off,img:[o,off.avatar_url].find(safeHttps),cut:safeHttps(o),belt:null});}else gone.push('Offline');
  const list=gone.length>1?gone.slice(0,-1).join(', ')+' and '+gone[gone.length-1]:gone[0];
  const h=(held.length?'<ul class="lc-row">'+held.map(x=>'<li class="lc'+(x.cut?'':' lc-flat')+'" data-lg-fighter="'+esc(x.f.id)+'"><div class="lc-pic">'+(x.img?'<img class="lc-man" src="'+esc(x.img)+'" alt="'+esc(x.f.name)+'" loading="lazy">':'')+'</div>'+(x.belt?'<img class="lc-belt" src="'+esc(x.belt)+'" alt="'+esc(x.d)+' belt" loading="lazy">':'')+'<div class="lc-txt"><p>'+esc(x.d)+' champion</p><h3>'+name(x.f.id)+'</h3><strong>'+esc(rec(x.f).replace(/-0$/,''))+'</strong></div></li>').join('')+'</ul>':'')
   +(gone.length?'<p class="lc-vacant"><strong>Up for grabs</strong> The '+esc(list)+' '+(gone.length>1?'titles have':'title has')+' no champion.</p>':'');
  if(wall._h!==h){wall._h=h;wall.innerHTML=h;}
 }
 const baseWall=window.renderChampionShowcase;if(typeof baseWall==='function')window.renderChampionShowcase=function(){const x=baseWall.apply(this,arguments);try{drawChamps();}catch(e){console.error('Champions:',e);wall.innerHTML='';wall._h='';}return x;};
 /* the closed-doors fight. When the YouTube video is out, put its link in "video" and the button appears */
 const CLOSED={a:'Hymas',b:'LeftHookLarry',belt:'UCS World Championship',city:'Las Vegas',wide:'assets/hymas-vs-larry-wide.webp',clip:'assets/hymas-vs-larry.mp4',clipSmall:'assets/hymas-vs-larry-small.mp4',video:''};
 function closedCard(f){
  const by=n=>(state.fighters||[]).find(x=>x.name.toLowerCase()===n.toLowerCase()),a=by(CLOSED.a),b=by(CLOSED.b);if(!a||!b||f&&f.id!==a.id&&f.id!==b.id)return '';
  const last=fights().find(x=>!x.n&&(x.w===a.id&&x.l===b.id||x.w===b.id&&x.l===a.id)),W=last&&fighterById(last.w),L=last&&fighterById(last.l);
  const story=last?W.name+(/KO/.test(last.m)?' knocked '+L.name+' out':' beat '+L.name)+' last time. Now they run it back with the belt on the line.':'The belt is on the line.';
  const vid=safeHttps(CLOSED.video)?CLOSED.video:'';
  return '<section class="cd" aria-label="'+esc(a.name+' versus '+b.name)+', behind closed doors"><div class="cd-vid"><img src="'+CLOSED.wide+'" alt="'+esc(a.name+' versus '+b.name)+' fight poster"></div><div class="cd-copy"><h2>Behind closed doors</h2><div><p class="cd-what">'+esc(CLOSED.belt)+', '+esc(CLOSED.city)+'</p><p>No crowd. No stream. '+esc(story)+'</p></div>'+(vid?'<a class="cd-yt" href="'+esc(vid)+'" target="_blank" rel="noopener noreferrer">Watch on YouTube</a>':'<p class="cd-yt">Coming soon to YouTube</p>')+'</div></section>';
 }
 /* puts the moving poster over the still one, with its own sound and pause buttons */
 function closedPlay(root){
  const box=root?.querySelector('.cd-vid');if(!box||box.querySelector('video'))return;
  const v=clip(innerWidth<800?CLOSED.clipSmall:CLOSED.clip,9),nav=el('<div class="lg-slide-nav"><button type="button">Turn sound on</button><button type="button"></button></div>'),[snd,hold]=nav.children;
  v.onplaying=()=>{v.classList.add('on');hold.textContent='Pause';};v.onpause=()=>{hold.textContent='Play';};hold.textContent=halted?'Play':'Pause';v.onerror=()=>{v.remove();nav.remove();};
  snd.onclick=()=>{v.muted=!v.muted;if(!v.muted){v._held=false;v.currentTime=0;v.play().catch(()=>{});}snd.textContent=v.muted?'Turn sound on':'Turn sound off';};
  hold.onclick=()=>{v._held=!v.paused;if(v._held)v.pause();else v.play().catch(()=>{});};
  box.append(v,nav);
 }
 /* the mega fight inside a fighter's profile */
 function megaCard(f){
  const x=bigFight(),m=x?.ev&&MEGA[x.ev.id];if(!m||![x.b.fighter_a_id,x.b.fighter_b_id].includes(f.id))return '';
  const p=fighterById(x.b.fighter_a_id),q=fighterById(x.b.fighter_b_id),A=p.name===m.a.fighter?p:q,B=A===p?q:p,art=ucsBeltArt(x.b.belt);
  const tag=(s,k)=>'<div class="lv-tag lv-tag-'+k+'"><h3>'+(s.id===f.id?esc(s.name):name(s.id))+'</h3><strong>'+esc(rec(s).replace(/-0$/,''))+'</strong></div>';
  return '<section class="lv" aria-label="'+esc(A.name+' versus '+B.name)+'"><i class="lg-bulbs" aria-hidden="true"></i><div class="lv-stage"><img class="lv-man lv-a" src="'+esc(m.a.cut)+'" alt=""><img class="lv-man lv-b" src="'+esc(m.b.cut)+'" alt=""><div class="lv-mid"><p>'+esc(longDay(x.b.bout_date))+'</p><h2>'+esc(m.city||'Mega fight')+'</h2>'+(art?'<img class="lv-belt" src="'+esc(art)+'" alt="'+esc(x.b.belt)+' belt">':'')+'<div class="lg-mega-clock" data-lg-clock="'+esc(x.b.bout_date)+'" role="timer" aria-label="'+esc('Fight day is '+longDay(x.b.bout_date))+'"><span><b></b>days</span><span><b></b>hours</span><span><b></b>mins</span><span><b></b>secs</span></div></div>'+tag(A,'a')+tag(B,'b')+'</div><div class="lv-bar"><h2>'+esc(m.vow?m.vow.head:'UCS mega fight')+'</h2><button type="button" class="lg-btn" data-lv-go>See the mega fight</button></div><i class="lg-bulbs" aria-hidden="true"></i></section>';
 }
 document.addEventListener('click',e=>{if(e.target.closest('[data-lv-go]')){document.querySelector('#fighterModal .profile-close')?.click();go('home');scrollTo(0,0);}});
 /* where a fight is, when it isn't the usual arena */
 window.ucsFightPlace=o=>{const x=bigFight(),m=x?.ev&&MEGA[x.ev.id];return m?.city&&(o.id===x.b.id||o.id===x.ev.id)?'<img src="https://flagcdn.com/w40/us.png" alt="US flag" style="width:20px;height:14px;vertical-align:middle;margin-right:5px"> '+esc(m.city):'';};
 /* fighter profile: same live elements, new layout */
 const profile=(()=>{
  const panel=document.querySelector('#fighterModal .fighter-profile-panel'),$i=id=>document.getElementById(id);if(!panel||!$i('profileName'))return null;
  const P=el('<div id="lgProf"><header class="lp-hero"><div class="lp-bg"></div><div class="lp-photo"></div><div class="lp-id"><p class="lp-line"></p><div class="lp-name"></div><div class="lp-meta"></div><div class="lp-badges"></div><div class="lp-act"></div></div><div class="lp-right"><img class="lp-belt" alt="" hidden></div></header><div class="lp-mega"></div><div class="lp-stats"></div><div class="lp-body"><section class="lp-main"><div class="lp-head"><h3>Fights</h3></div></section><aside class="lp-side"><section class="lp-next"><h3>Next fight</h3></section><section class="lp-rate"><h3>Ratings</h3></section><section class="lp-about"><h3>About</h3></section></aside></div></div>');
  const q=s=>P.querySelector(s),put=(s,...ids)=>q(s).append(...ids.map(i=>typeof i==='string'?$i(i):i).filter(Boolean));
  const old=[...panel.children].filter(n=>!n.classList.contains('profile-close')),off=el('<div class="lg-off" hidden></div>'),wld=panel.querySelector('.ucs-dossier-wld');
  const keep=[...panel.querySelectorAll('.profile-history')].filter(n=>!n.contains($i('profileUpcomingFights'))&&!n.contains($i('profileFightHistory')));
  panel.append(P,off);
  put('.lp-name','profileName');put('.lp-meta','profilePlatform','profileRegion','ucsProfileDiscordPresence','ucsMatcherinoVerifiedProfile','profileServerIcon');
  put('.lp-badges','ucsProfileFightTempoBadge','profileUnderdog','profileFormerTitles');
  const cmp=el('<button type="button" class="lp-cmp">Head to head</button>');put('.lp-act','ucsFollowFighter','profileContractBtn',cmp,'ucsDownloadProfile');$i('ucsDownloadProfile').textContent='Download';
  q('.lp-right').append(wld);[...wld.querySelectorAll('small')].forEach((n,i)=>n.textContent=['Wins','Losses','Draws'][i]);
  const form=el('<div class="lp-form"></div>');
  for(const [k,n] of [['Rank',$i('profileRank')],['Rating',$i('profileScore')],['Knockouts',$i('profileKOs')],['KO rate',$i('profileKoRatio')],['Last 5',form],['Earnings',$i('profileEarnings')],['Followers',$i('ucsFollowCount')]]){const d=el('<div><small>'+k+'</small></div>');d.append(n);q('.lp-stats').append(d);}
  put('.lp-head','ucsDossierTabs');for(const b of $i('ucsDossierTabs').children)b.textContent={pro:'Pro',offline:'Offline',all:'All',open:'Open'}[b.dataset.ucsRecordTab]||b.textContent;
  put('.lp-main','profileFightHistory');put('.lp-next','profileUpcomingFights');put('.lp-rate','profileRatingBars');
  put('.lp-about','profileBio','ucsProfileDebut','ucsProfileActivityDetail','ucsProfileSocialLinks','ucsProfileMatcherino','ucsPublicFighterId');
  if($i('ucsProfileBoutBanners'))P.append(...keep,$i('ucsProfileBoutBanners'));
  off.append(...old.filter(n=>n!==P&&n!==off&&!P.contains(n)));
  const streak=$i('profileStreak'),drawForm=()=>{form.innerHTML=(streak.textContent.match(/NC|[WLD]/g)||[]).reverse().map(r=>'<b class="'+r+'">'+r+'</b>').join('')||'–';};new MutationObserver(drawForm).observe(streak,{childList:true,characterData:true,subtree:true});
  const cnt=$i('ucsFollowCount');new MutationObserver(()=>{const t=cnt.textContent.replace(/ followers?$/,'').replace('Loading followers…','–');if(t!==cnt.textContent)cnt.textContent=t;}).observe(cnt,{childList:true});
  const fol=$i('ucsFollowFighter');new MutationObserver(()=>{const t=/FOLLOWED/.test(fol.textContent)?'Following':/◎ FOLLOW/.test(fol.textContent)?'Follow':fol.textContent;if(t!==fol.textContent)fol.textContent=t;}).observe(fol,{childList:true});
  return id=>{
   const f=fighterById(id);if(!f)return;const mine=(state.champions||[]).filter(c=>c.fighter_id===f.id),offChamp=String(state.settings?.ucs_offline_champion||'')===String(f.id),rank=worldRank(f);
   q('.lp-line').textContent=mine.length||offChamp?[...mine.map(c=>title(c.division)),...(offChamp?['Offline']:[])].join(' and ')+' champion':rank?'Ranked number '+rank:'Unranked';q('.lp-line').classList.toggle('lp-gold',!!(mine.length||offChamp));
   $i('profileRank').textContent=mine.length?'Champ':rank?'#'+rank:'–';
   const shot=[...mine.map(c=>c.showcase_image_url),f.avatar_url].find(safeHttps);q('.lp-photo').innerHTML=shot?'<img src="'+esc(shot)+'" alt="'+esc(f.name)+'">':'<span>'+esc((f.name||'?')[0].toUpperCase())+'</span>';
   const ban=safeHttps(f.banner_url)?f.banner_url:'';q('.lp-bg').style.backgroundImage=ban?'url("'+ban.replace(/["\\]/g,encodeURIComponent)+'")':'';
   const art=mine.map(c=>ucsBeltArt(c.division)).find(Boolean),belt=q('.lp-belt');belt.hidden=!art;if(art){belt.src=art;belt.alt=mine[0].division+' belt';}
   const mg=megaCard(f);q('.lp-mega').innerHTML=mg+closedCard(f);closedPlay(q('.lp-mega'));q('.lp-next').hidden=!!mg&&(state.scheduledBouts||[]).filter(b=>b.status==='scheduled'&&(b.fighter_a_id===f.id||b.fighter_b_id===f.id)).length<2;if(mg)tick();
   cmp.dataset.lgCompare=f.id;const own=$i('profileBio');own.hidden=!f.fighter_bio?.trim();
   const soc=$i('ucsProfileSocialLinks');soc.classList.add('lp-soc');panel.scrollTop=0;
  };
 })();
 if(profile){const baseOpen=window.openFighterProfile;window.openFighterProfile=function(id){const r=baseOpen.apply(this,arguments);try{profile(id);}catch(e){console.error('Profile:',e);}return r;};}
 const baseChamp=window.renderRankingChampion;if(typeof baseChamp==='function')window.renderRankingChampion=function(){const r=baseChamp.apply(this,arguments);try{drawFaceoff();}catch(e){console.error('Face-off:',e);}return r;};
 document.addEventListener('click',async e=>{
  const c=e.target.closest('[data-lg-cal]'),s=e.target.closest('[data-lg-share]');
  if(c){
   const d=local(c.dataset.lgCal),f=n=>n.getFullYear()+String(n.getMonth()+1).padStart(2,'0')+String(n.getDate()).padStart(2,'0'),n=new Date(d);n.setDate(n.getDate()+1);
   const ics=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//UCS//Fights//EN','BEGIN:VEVENT','UID:ucs-'+f(d)+'@ucsleague.vercel.app','DTSTAMP:'+new Date().toISOString().replace(/[-:]|\.\d+/g,''),'DTSTART;VALUE=DATE:'+f(d),'DTEND;VALUE=DATE:'+f(n),'SUMMARY:UCS MEGA FIGHT: '+c.dataset.lgTitle,...(c.dataset.lgCity?['LOCATION:'+c.dataset.lgCity]:[]),'URL:https://ucsleague.vercel.app/','END:VEVENT','END:VCALENDAR'].join('\r\n');
   const a=el('<a download="ucs-mega-fight.ics"></a>');a.href=URL.createObjectURL(new Blob([ics],{type:'text/calendar'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000);
  }
  if(s){
   const url=location.origin+location.pathname,data={title:'UCS MEGA FIGHT: '+s.dataset.lgShare,url};
   try{if(navigator.share&&matchMedia('(pointer:coarse)').matches)await navigator.share(data);else{await navigator.clipboard.writeText(data.title+' '+url);s.textContent='Link copied';setTimeout(()=>s.textContent='Share the fight',2200);}}catch(_){}
  }
 });
 /* poster banner: after 10 seconds on screen it swipes to the trailer once, then back to the poster */
 let trailerPlayed=false;
 /* clips always play; anyone who wants them to stop can press Pause, and that is remembered */
 let halted=false;try{halted=localStorage.getItem('ucsClips')==='off';}catch(_){}
 const run=v=>{if(!halted&&!v._held)v.play().catch(()=>{});};
 const moving=new Set(),onscreen=v=>{const r=v.getBoundingClientRect();return v.isConnected&&r.width&&r.bottom>-120&&r.top<innerHeight+120;};
 const kick=()=>{for(const v of moving){if(!v.isConnected){moving.delete(v);continue;}if(v.paused&&!halted&&onscreen(v))run(v);}};
 for(const e of['pointerdown','touchend','scroll','keydown'])addEventListener(e,kick,{passive:true});document.addEventListener('visibilitychange',()=>{if(!document.hidden)kick();});setInterval(kick,3000);
 /* silent looping clip that only runs while it is on screen */
 const clips='IntersectionObserver' in window?new IntersectionObserver(es=>{for(const e of es)e.isIntersecting?run(e.target):e.target.pause();},{rootMargin:'120px'}):null;
 const clip=(src,at)=>{const v=document.createElement('video');v.muted=v.loop=v.playsInline=true;v.setAttribute('muted','');v.setAttribute('playsinline','');v.setAttribute('aria-hidden','true');v.tabIndex=-1;v.autoplay=!halted;v.preload=halted?'metadata':'auto';v.src=halted?src+'#t='+at:src;moving.add(v);clips?clips.observe(v):run(v);return v;};
 const invite='https://discord.gg/eqdBfCwZSC';
 const stripLink=src=>{const a=el('<a class="lg-strip" href="'+invite+'" target="_blank" rel="noopener noreferrer" aria-label="Hymas versus BBK, Las Vegas, Friday 1 January. Sign up in the UCS Discord"></a>');a.append(clip(src,2));return a;};
 const pageStrip=el('<div id="lgStrip"></div>');document.querySelector('.ucs-footer')?.before(pageStrip);
 const eventsClosed=el('<div class="lg-closed"></div>');eventsTop.after(eventsClosed);
 function drawClips(m){
  const slot=home.querySelector(':scope>.lg-stripslot'),side=home.querySelector('.lg-side');
  for(const[n,on]of[[slot,m?.strip],[pageStrip,m?.strip]])if(n&&n._s!==(on||'')){n._s=on||'';n.replaceChildren(...(on?[stripLink(on)]:[]));}
  if(side&&side._s!==(m?.side||'')){side._s=m?.side||'';const a=m?.side?el('<a href="#watch" data-lg-go="watch" aria-label="Hymas versus BBK. Where to watch"></a>'):null;if(a)a.append(clip(m.side,2));side.replaceChildren(...(a?[a]:[]));}
 }
 function addTrailer(box,src,m){
  if(!box)return;
  const a=el('<div class="lg-slide"></div>'),b=el('<div class="lg-slide lg-slide-v"><video muted playsinline preload="none" aria-label="Fight trailer"></video><button type="button" class="lg-sound">Turn sound on</button></div>'),nav=el('<div class="lg-slide-nav"><button type="button" aria-pressed="true">Poster</button><button type="button" aria-pressed="false">Trailer</button><button type="button" class="lg-halt"></button></div>');
  a.append(...box.childNodes);box.append(a,b,nav);box.classList.add('lg-slides');b.inert=true;
  const v=b.querySelector('video'),snd=b.querySelector('.lg-sound'),[p0,p1]=nav.children;v.muted=true;
  /* the poster itself moves: it plays once, hands over to the trailer, then keeps looping */
  let hero=null;if(m?.hero){hero=document.createElement('video');hero.className='lg-hero';hero.muted=hero.playsInline=true;hero.setAttribute('muted','');hero.setAttribute('playsinline','');hero.setAttribute('aria-hidden','true');hero.preload='auto';hero.src=innerWidth<800&&m.heroSmall?m.heroSmall:m.hero;hero.onplaying=()=>a.classList.add('lg-hero-on');hero.onerror=()=>{hero?.remove();hero=null;a.classList.remove('lg-hero-on');};a.append(hero);
   hero.autoplay=!halted;
   hero.ontimeupdate=()=>{if(hero&&hero.duration-hero.currentTime<7)load();};hero.onended=()=>{if(!trailerPlayed&&vis&&v.readyState>=3)show(true);else{hero.currentTime=0;run(hero);}};}
  const load=()=>{if(!v.src){v.src=src;v.preload='auto';v.load();}};
  let on=false,vis=false,held=false,left=10,x0=null;
  const label=()=>{snd.textContent=v.muted?'Turn sound on':'Mute';};
  const show=t=>{on=t;box.classList.toggle('lg-on-v',t);a.inert=t;b.inert=!t;p0.setAttribute('aria-pressed',!t);p1.setAttribute('aria-pressed',t);if(t){trailerPlayed=true;held=false;load();if(v.ended||v.currentTime)v.currentTime=0;hero?.pause();v.play().catch(()=>{});}else{v.pause();if(hero){hero.currentTime=0;if(vis)run(hero);}}};
  const halt=nav.children[2],haltLabel=()=>{halt.textContent=halted?'Play':'Pause';};haltLabel();halt.onclick=()=>{halted=!halted;try{localStorage.setItem('ucsClips',halted?'off':'on');}catch(_){}haltLabel();if(halted){for(const c of moving)c.pause();hero?.pause();v.pause();}else{if(on)v.play().catch(()=>{});else if(hero)run(hero);kick();}};
  p0.onclick=()=>show(false);p1.onclick=()=>{if(!on)show(true);};
  snd.onclick=()=>{v.muted=!v.muted;v.volume=1;label();if(v.paused){held=false;v.play().catch(()=>{});}};
  v.onclick=()=>{held=!v.paused;if(held)v.pause();else v.play().catch(()=>{});};
  v.onended=()=>show(false);v.onerror=()=>{if(on)show(false);nav.hidden=true;trailerPlayed=true;};
  box.addEventListener('touchstart',e=>{x0=e.touches[0].clientX;},{passive:true});
  box.addEventListener('touchend',e=>{if(x0===null)return;const d=e.changedTouches[0].clientX-x0;x0=null;if(d<-50&&!on)show(true);else if(d>50&&on)show(false);},{passive:true});
  new IntersectionObserver(es=>{vis=es[es.length-1].isIntersecting;if(!on){if(hero)vis?run(hero):hero.pause();return;}if(!vis)v.pause();else if(!held)v.play().catch(()=>{});},{threshold:.4}).observe(box);
  const t=setInterval(()=>{if(trailerPlayed||!box.isConnected){clearInterval(t);return;}if(hero&&!vis||hero&&hero.paused&&!halted&&vis&&!on)run(hero);if(hero||halted||!vis||document.hidden)return;left--;if(left<=6)load();if(left<=0&&v.readyState>=3)show(true);},1000);
 }
 function takeover(all){
  const x=bigFight();if(!x)return '';
  let a=stats(x.b.fighter_a_id,all),b=stats(x.b.fighter_b_id,all);
  const isChamp=s=>(state.champions||[]).some(c=>c.fighter_id===s.f.id&&String(c.division).toLowerCase()===String(x.b.belt||'').toLowerCase());
  if(isChamp(b)&&!isChamp(a))[a,b]=[b,a];
  const t=story(a,b,all,x.b.belt),d=String(x.ev?.details||'').trim(),own=d.length>30&&d.toLowerCase()!==String(x.ev?.name||'').toLowerCase()?d:'';
  /* event details written as: headline, tagline, the story, then a closing line, one per line */
  const lines=own.split(/\n+/).map(l=>l.trim()).filter(Boolean),told=lines.length>2&&lines[0].length<=40,closer=told&&lines.length>3?lines.pop():'',cut=closer.indexOf('?')+1;
  const days=Math.round((local(x.b.bout_date)-today())/864e5),run=s=>s.run>0?s.run+' in a row':s.run<0?'Lost last '+-s.run:'None';
  const row=(k,p,q)=>'<tr><td>'+p+'</td><th scope="row">'+k+'</th><td>'+q+'</td></tr>';
  const m=x.ev&&MEGA[x.ev.id];if(m)return mega(x,m,a,b,told?lines[0]:t.head,told?lines[1]:'',closer,cut,run);
  return '<section class="lg-big" aria-label="'+esc(a.f.name+' versus '+b.f.name)+'"><div class="lg-big-poster"><img class="lg-big-glow" src="'+esc(x.poster)+'" alt="" aria-hidden="true"><img class="lg-big-img" src="'+esc(x.poster)+'" alt="'+esc(a.f.name+' versus '+b.f.name+' fight poster')+'"></div>'
   +'<div class="lg-big-body'+(told?' lg-big-told':'')+'"><div class="lg-big-copy">'+(told?'<h2>'+esc(lines[0])+'</h2><p class="lg-big-tag">'+esc(lines[1])+'</p>'+lines.slice(2).map(l=>'<p>'+esc(l)+'</p>').join(''):'<h2>'+esc(t.head)+'</h2><p>'+esc(own||t.text)+'</p>')+'<div class="lg-big-act"><button type="button" class="lg-btn" data-lg-compare="'+esc(a.f.id)+'" data-lg-with="'+esc(b.f.id)+'">Head to head</button><a href="#watch" data-lg-go="watch">Where to watch</a></div></div>'
   +'<div class="lg-big-when"><strong>'+(days===0?'Tonight':days===1?'Tomorrow':days+'<span>days</span>')+'</strong><p>'+esc(longDay(x.b.bout_date))+(x.b.belt?'<br>For the UCS '+esc(title(x.b.belt))+' Championship':'')+'</p></div>'
   +'<table class="lg-big-tape"><thead><tr><td>'+name(a.f.id)+'</td><th><span class="lg-sr">Compared on</span></th><td>'+name(b.f.id)+'</td></tr></thead><tbody>'+row('Record',esc(rec(a.f)),esc(rec(b.f)))+row('Knockouts',a.ko,b.ko)+row('Win streak',run(a),run(b))+'</tbody></table>'+(closer?'<p class="lg-big-close">'+(cut?'<span>'+esc(closer.slice(0,cut))+'</span> ':'')+esc(closer.slice(cut).trim())+'</p>':'')+'</div></section>';
 }

 function draw(){
  if(!(state.fighters||[]).length){home.innerHTML='<p class="lg-empty">Loading the league…</p>';return;}
  const all=fights(),form={};
  for(const x of all){if(x.n)continue;(form[x.w]??=[]).push('W');(form[x.l]??=[]).push('L');}
  const mf=bigFight(),chip=mf?.ev&&MEGA[mf.ev.id]?'<a class="lg-chip" href="#home" data-lg-go="home"><strong>Mega fight</strong> '+esc(fighterById(mf.b.fighter_a_id).name+' v '+fighterById(mf.b.fighter_b_id).name)+' <span data-lg-short="'+esc(mf.b.bout_date)+'"></span></a>':'';
  const old=scores.querySelector('.lg-chip');if(chip&&!old)scores.querySelector('.lg-wrap').insertAdjacentHTML('afterbegin',chip);else if(!chip)old?.remove();
  scores.querySelector('.lg-scores-row').innerHTML=all.slice(0,10).map(x=>'<span class="lg-score">'+name(x.w)+'<small>'+(x.n||'beat')+'</small>'+name(x.l)+'<em>'+esc(x.m)+'</em></span>').join('');

  const champs=(state.champions||[]),world=champs.find(c=>/^ucs world$/i.test(c.division)&&c.fighter_id),wf=world&&fighterById(world.fighter_id);
  const lead=wf?'<section class="lg-champ"><div class="lg-champ-art">'+(safeHttps(world.showcase_image_url)?'<img src="'+esc(world.showcase_image_url)+'" alt="'+esc(wf.name)+'">':'<img class="lg-champ-logo" src="assets/ucs-white-flat-logo.svg" alt="">')+'</div><div class="lg-champ-copy"><p>World champion</p><h1>'+esc(wf.name)+'</h1><dl><div><dt>Record</dt><dd>'+esc(rec(wf))+'</dd></div><div><dt>Rating</dt><dd>'+Number(wf.score||0).toFixed(1)+'</dd></div><div><dt>Defences</dt><dd>'+Number(world.defenses||0)+'</dd></div></dl><button type="button" class="lg-btn" data-lg-fighter="'+esc(wf.id)+'">View profile</button></div></section>'
   :'<section class="lg-champ"><div class="lg-champ-art"><img class="lg-champ-logo" src="assets/ucs-white-flat-logo.svg" alt="UCS"></div><div class="lg-champ-copy"><p>World title</p><h1>Vacant</h1><button type="button" class="lg-btn" data-lg-go="rankings">See the contenders</button></div></section>';

  const ranked=state.fighters.filter(f=>f.id!==wf?.id&&(Number(f.wins)+Number(f.losses)+Number(f.draws))>0).sort(byRank).slice(0,wf?9:10);
  const row=(f,n)=>'<tr'+(n==='C'?' class="lg-c"':'')+'><td class="lg-pos">'+n+'</td><td><span class="lg-f">'+pic(f)+name(f.id)+'</span></td><td class="lg-num">'+esc(rec(f))+'</td><td class="lg-form">'+(form[f.id]||[]).slice(0,5).reverse().map(r=>'<b class="'+r+'">'+r+'</b>').join('')+'</td><td class="lg-num lg-rate">'+Number(f.score||0).toFixed(1)+'</td></tr>';
  const table='<section class="lg-box lg-table"><header><h2>Standings</h2><a href="#rankings" data-lg-go="rankings">Full rankings</a></header><table><thead><tr><th scope="col"><span class="lg-sr">Position</span>#</th><th scope="col">Fighter</th><th scope="col">Record</th><th scope="col" class="lg-form">Last 5</th><th scope="col">Rating</th></tr></thead><tbody>'+(wf?row(wf,'C'):'')+ranked.map((f,i)=>row(f,i+1)).join('')+'</tbody></table></section>';

  const divs=[...new Set([...(typeof ucsDivisions==='function'?ucsDivisions():[]),...champs.filter(c=>c.fighter_id).map(c=>c.division)])];
  const belts='<section class="lg-belts"><h2>Champions</h2><ul>'+divs.map(d=>{const c=champs.find(x=>String(x.division).toLowerCase()===String(d).toLowerCase()),f=c&&fighterById(c.fighter_id);return '<li'+(f?'':' class="lg-vacant"')+'><span>'+esc(title(d))+'</span>'+(f?'<span class="lg-f">'+pic(f)+name(f.id)+'</span>':'<em>Vacant</em>')+'</li>';}).join('')+'</ul></section>';

  const up=(state.scheduledBouts||[]).filter(b=>b.status==='scheduled'&&fighterById(b.fighter_a_id)&&fighterById(b.fighter_b_id)).slice(0,4);
  const next='<section class="lg-box"><header><h2>Next fights</h2><a href="#fights" data-lg-go="fights">Fight card</a></header>'+(up.length?'<ul class="lg-list">'+up.map(b=>'<li><span class="lg-date">'+(b.bout_date?esc(day(b.bout_date)):'TBA')+'</span><span class="lg-vs">'+name(b.fighter_a_id)+' <small>v</small> '+name(b.fighter_b_id)+'</span><span class="lg-tag">'+(b.belt?esc(title(b.belt))+' title':'')+'</span></li>').join('')+'</ul>':'<div class="lg-none"><p>No fights are booked yet.</p><a class="lg-btn" href="https://discord.gg/eqdBfCwZSC" target="_blank" rel="noopener noreferrer">Sign up in Discord</a></div>')+'</section>';
  const results='<section class="lg-box"><header><h2>Results</h2><a href="#titles" data-lg-go="titles">Title history</a></header><ul class="lg-list">'+all.slice(0,8).map(x=>'<li><span class="lg-date">'+esc(day(x.d))+'</span><span class="lg-vs">'+name(x.w,x.n?'':'lg-won')+' <small>'+(x.n||'beat')+'</small> '+name(x.l)+'</span><span class="lg-tag">'+esc(x.m)+'</span></li>').join('')+'</ul></section>';
  const news=(state.news||[]).filter(n=>n.is_published!==false).slice(0,4);
  const press=news.length?'<section class="lg-box"><header><h2>News</h2><a href="#news" data-lg-go="news">All news</a></header><ul class="lg-press">'+news.map(n=>'<li><a href="#news" data-lg-go="news">'+esc(n.headline)+'</a><span class="lg-date">'+esc(day(n.published_at))+'</span></li>').join('')+'</ul></section>':'';
  const big=takeover(all);home.classList.toggle('lg-has-big',!!big);
  if(eventsTop.dataset.h!==big){eventsTop.dataset.h=big;eventsTop.innerHTML=big;}
  const bf=bigFight(),dupe=bf?.ev&&document.querySelector('#ucsEventsGrid [data-open-ucs-event="'+CSS.escape(bf.ev.id)+'"]');document.querySelectorAll('.lg-dupe').forEach(n=>n.classList.remove('lg-dupe'));dupe?.closest('article,.ucs-event-card')?.classList.add('lg-dupe');
  /* the big fight is only rebuilt when it changes, so live updates never restart the trailer */
  if(!home.querySelector('.lg-rest'))home.innerHTML='<div class="lg-bigwrap"></div><div class="lg-closed"></div><div class="lg-stripslot"></div><div class="lg-split"><div class="lg-rest"></div><aside class="lg-side"></aside></div>';
  drawClips(bf?.ev&&MEGA[bf.ev.id]);
  const cd=closedCard();for(const n of[home.querySelector(':scope>.lg-closed'),eventsClosed])if(n&&n._h!==cd){n._h=cd;n.innerHTML=cd;closedPlay(n);}
  const wrap=home.firstElementChild;if(wrap._h!==big){wrap._h=big;wrap.innerHTML=big;const mv=bf?.ev&&MEGA[bf.ev.id]?.trailer;if(mv)addTrailer(wrap.querySelector('.lg-big-poster'),mv,MEGA[bf.ev.id]);}
  home.querySelector('.lg-rest').innerHTML='<div class="lg-top">'+lead+table+'</div>'+belts+leaders(all)+'<div class="lg-cols">'+results+'<div class="lg-stack">'+next+press+'</div></div>';
  if(!draw.placed&&bf?.ev&&MEGA[bf.ev.id]?.city){draw.placed=true;try{renderEvents();}catch(_){}}
  drawFaceoff();drawRanks();drawChamps();tick();if(seen)document.querySelectorAll('.lg-mega-sides').forEach(n=>seen.observe(n));
 }
 let queued=0;const soon=()=>{if(!queued)queued=requestAnimationFrame(()=>{queued=0;try{draw();openLinked();if(compare.open)drawCompare();}catch(e){console.error('League layout:',e);}});};
 for(const fn of ['renderAll','renderHome']){const base=window[fn];if(typeof base==='function')window[fn]=function(){const r=base.apply(this,arguments);soon();return r;};}
 const ad=document.querySelector('.ucs-sponsor-original');if(ad){const off=()=>ad.closest('.ucs-sponsor-banner').classList.add('lg-broken');ad.loading='eager';if(ad.complete&&!ad.naturalWidth)off();ad.addEventListener('error',off);ad.addEventListener('load',()=>ad.closest('.ucs-sponsor-banner').classList.remove('lg-broken'));}
 mark();soon();
})();
