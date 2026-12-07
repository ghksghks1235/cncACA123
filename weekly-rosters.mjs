import {rosterSnapshot} from './roster-model.mjs';
const $=s=>document.querySelector('#rosterView '+s);
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const categories={regular:'정규반',saturday:'토특반'};
function monday(offset){
  const iso=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date());
  const d=new Date(iso+'T00:00:00Z');
  d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7+offset);
  return d.toISOString().slice(0,10);
}
function weekLabel(week){
  const end=new Date(week+'T00:00:00Z');end.setUTCDate(end.getUTCDate()+6);
  return week.replaceAll('-','.')+' ~ '+end.toISOString().slice(5,10).replace('-','.');
}
function draw(container,data){
  const table=document.createElement('table');
  table.className='rr-table';table.classList.toggle('rr-grid',data.grid);
  table.setAttribute('aria-label',data.sheet);
  const widths=document.createElement('colgroup');
  let total=0;
  for(const [,width] of data.cols){const col=document.createElement('col');const px=Math.round(width*7+5);col.style.width=px+'px';widths.append(col);total+=px}
  table.style.width=total+'px';table.append(widths);
  const content=new Map(data.cells.map(([r,c,t,s])=>[r+','+c,[t,s]]));
  const spans=new Map(),covered=new Set();
  for(const [top,left,bottom,right] of data.merges){
    const rows=data.rows.filter(([r])=>r>=top&&r<=bottom),cols=data.cols.filter(([c])=>c>=left&&c<=right);
    if(!rows.length||!cols.length)continue;
    const anchor=rows[0][0]+','+cols[0][0];
    spans.set(anchor,[rows.length,cols.length,top+','+left]);
    for(const [r] of rows)for(const [c] of cols)if(r+','+c!==anchor)covered.add(r+','+c);
  }
  const body=table.createTBody();
  for(const [r,height] of data.rows){const row=body.insertRow();row.style.height=height+'pt';
    for(const [c] of data.cols){const key=r+','+c;if(covered.has(key))continue;
      const td=row.insertCell(),span=spans.get(key);if(span){td.rowSpan=span[0];td.colSpan=span[1]}
      const v=content.get(span?.[2]??key);if(v){td.textContent=v[0];Object.assign(td.style,data.styles[v[1]])}
    }
  }
  container.replaceChildren(table);container.scrollTop=container.scrollLeft=0;
}
let excelLoader;
function excel(){
  if(!excelLoader)excelLoader=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
    script.integrity='sha384-Pqp51FUN2/qzfxZxBCtF0stpc9ONI6MYZpVqmo8m20SoaQCzf+arZvACkLkirlPz';script.crossOrigin='anonymous';
    script.onload=()=>resolve(window.ExcelJS);
    script.onerror=()=>{excelLoader=null;script.remove();reject(Error('엑셀 읽기 도구를 불러오지 못했어요. 다시 시도해주세요.'))};
    document.head.append(script);
  });
  return excelLoader;
}
export function createRosterView({state,api}){
  let category='regular',offset=0,version=0,book=null,draft=null,uploadWeek='',fileVersion=0;
  const deviceKey='cnc-roster-owner-device';
  const dialog=$('.rr-manage');
  const status=t=>{$(dialog.open?'.rr-feedback':'.rr-status').textContent=t};
  function reset(){fileVersion++;book=null;draft=null;if(dialog.open)dialog.close();$('.rr-feedback').textContent='';$('.rr-preview').replaceChildren();$('.rr-file').value='';$('.rr-sheets').replaceChildren();$('.rr-publish').disabled=true}
  function controls(){
    document.querySelector('#rosterView').dataset.category=category;
    $('.rr-admin').hidden=state.teacher!=='SH'||state.demo;
    for(const b of document.querySelectorAll('#rosterView [data-category]'))b.setAttribute('aria-pressed',String(b.dataset.category===category));
    for(const b of document.querySelectorAll('#rosterView [data-offset]'))b.setAttribute('aria-pressed',String(Number(b.dataset.offset)===offset));
  }
  async function enter(){
    const seq=++version;reset();controls();const week=monday(offset);
    $('.rr-dates').textContent=weekLabel(week);$('.rr-sheet').replaceChildren();status('명단을 불러오는 중…');
    try{
      const rows=state.demo?[]:await api('weekly_class_rosters?select=snapshot&category=eq.'+category+'&week_start=eq.'+week);
      if(version!==seq||state.view!=='roster')return;
      if(!rows.length){status('이 주에 등록된 '+categories[category]+' 명단이 없어요.');return}
      draw($('.rr-sheet'),rows[0].snapshot);status(rows[0].snapshot.sheet);
    }catch(e){if(seq===version)status('명단을 불러오지 못했어요. '+e.message)}
  }
  async function registerDevice(invite){
    const key=localStorage.getItem(deviceKey)||hex(crypto.getRandomValues(new Uint8Array(32)));
    await api('rpc/claim_roster_device',{method:'POST',body:{p_invite:invite,p_device:key}});
    localStorage.setItem(deviceKey,key);
    $('.rr-access').hidden=true;
    $('.rr-registration').open=false;
    $('.rr-code').value='';
    $('.rr-publish').disabled=!draft;
  }
  async function claim(){
    const invite=new URLSearchParams(location.hash.slice(1)).get('roster-invite');
    if(!/^[0-9a-f]{64}$/.test(invite||''))return;
    await registerDevice(invite);
    history.replaceState(null,'',location.pathname+location.search);
    return true;
  }
  function preview(){draft=null;$('.rr-publish').disabled=true;$('.rr-preview').replaceChildren();
    try{draft=rosterSnapshot(book,book.getWorksheet(Number($('.rr-sheets').value)));draw($('.rr-preview'),draft);$('.rr-publish').disabled=!localStorage.getItem(deviceKey);status('미리보기를 확인한 뒤 저장해주세요.')}catch(e){status(e.message)}
  }
  document.querySelectorAll('#rosterView [data-category]').forEach(b=>b.onclick=()=>{category=b.dataset.category;enter()});
  document.querySelectorAll('#rosterView [data-offset]').forEach(b=>b.onclick=()=>{offset=Number(b.dataset.offset);enter()});
  $('.rr-admin').onclick=()=>{
    reset();uploadWeek=monday(offset);
    $('.rr-target').textContent=categories[category]+' · '+weekLabel(uploadWeek);
    $('.rr-access').hidden=Boolean(localStorage.getItem(deviceKey));
    $('.rr-registration').open=!localStorage.getItem(deviceKey);
    dialog.showModal();
  };
  $('.rr-register').onclick=async()=>{
    const invite=$('.rr-code').value.trim();
    if(!/^[a-f0-9]{32,64}$/.test(invite)){status('발급받은 등록 코드를 붙여넣어주세요.');return}
    $('.rr-register').disabled=true;
    try{await registerDevice(invite);status(draft?'등록했어요. 선택한 명단을 바로 저장할 수 있어요.':'등록했어요. 엑셀 파일을 선택해주세요.')}
    catch(e){status(e.message)}finally{$('.rr-register').disabled=false}
  };
  $('.rr-close').onclick=reset;
  $('.rr-file').onchange=async e=>{
    const file=e.target.files[0],seq=++fileVersion;book=null;draft=null;$('.rr-sheets').replaceChildren();$('.rr-preview').replaceChildren();$('.rr-publish').disabled=true;
    if(!file)return;
    try{if(file.size>12*1024*1024)throw Error('12MB 이하의 엑셀 파일을 선택해주세요.');
      const X=await excel(),next=new X.Workbook();await next.xlsx.load(await file.arrayBuffer());
      if(seq!==fileVersion)return;
      book=next;for(const sheet of book.worksheets.filter(s=>s.state==='visible'||!s.state))$('.rr-sheets').add(new Option(sheet.name,sheet.id));
      if(!$('.rr-sheets').options.length)throw Error('표시할 시트가 없어요.');
      preview();
    }catch(e){if(seq===fileVersion)status(e.message)}
  };
  $('.rr-sheets').onchange=preview;
  $('.rr-publish').onclick=async()=>{
    if(!draft||state.teacher!=='SH'||state.view!=='roster')return;
    const seq=version;$('.rr-publish').disabled=true;
    try{await api('rpc/save_weekly_class_roster',{method:'POST',body:{p_device:localStorage.getItem(deviceKey),p_category:category,p_week:uploadWeek,p_snapshot:draft}});
      if(seq===version&&state.view==='roster')await enter();
    }catch(e){if(seq===version){status(e.message);if(e.message.includes('권한')){$('.rr-registration').open=true;$('.rr-access').hidden=false;$('.rr-code').focus()}else{$('.rr-publish').disabled=false}}}
  };
  return {enter,claim,leave(){version++;reset()}};
}
