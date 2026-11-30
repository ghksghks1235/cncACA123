import {moveRow,orderedRows} from './row-order-domain.mjs?v=20261130-order1';
export function createRowOrdering({getState,mutate,rpc,modal,toast}){
 const wrap=document.querySelector('#tableWrap');let drag=null,scrollFrame=null,scrollY=0,preview=null;
 function available(){const s=getState();return s.view==='attendance'&&s.ready&&s.sheet&&!s.pending&&!s.loading;}
 function clearMarks(){wrap.querySelectorAll('.row-drop-before,.row-drop-after').forEach(r=>r.classList.remove('row-drop-before','row-drop-after'));}
 function cancel(){clearMarks();wrap.querySelectorAll('.row-being-dragged').forEach(r=>r.classList.remove('row-being-dragged'));if(scrollFrame)cancelAnimationFrame(scrollFrame);scrollFrame=null;scrollY=0;preview?.remove();preview=null;document.body.classList.remove('attendance-row-dragging');drag=null;}
 function start(source){
  const focused=document.activeElement;if(focused?.matches('.row-name,.row-car'))focused.blur();
  if(!available())return false;
  const s=getState(),ids=orderedRows(s.rows).filter(r=>!r.deleted_at).map(r=>r.id);if(ids.length<2||!ids.includes(source))return false;
  drag={source,sheetId:s.sheet.id,ids,target:source,after:false};wrap.querySelector(`[data-attendance-row="${source}"]`)?.classList.add('row-being-dragged');return true;
 }
 function scroll(){if(!drag){scrollFrame=null;return;}if(scrollY){wrap.scrollTop+=scrollY;aim(drag.x,drag.y);}scrollFrame=requestAnimationFrame(scroll);}
 function aim(clientX,clientY){
  if(!drag)return;drag.x=clientX;drag.y=clientY;clearMarks();const bounds=wrap.getBoundingClientRect();
  if(preview){preview.style.left=Math.max(4,Math.min(innerWidth-150,clientX+12))+'px';preview.style.top=Math.max(4,Math.min(innerHeight-36,clientY-16))+'px';}
  if(clientX<bounds.left-24||clientX>bounds.right+24||clientY<bounds.top-24||clientY>bounds.bottom+24){drag.target=null;scrollY=0;return;}
  scrollY=clientY<bounds.top+36?-7:clientY>bounds.bottom-36?7:0;if(!scrollFrame)scrollFrame=requestAnimationFrame(scroll);
  // Use vertical row centers, not the element under the pointer. Inputs and
  // sticky cells cannot steal the drop target, and no sideways detour is needed.
  const rows=[...wrap.querySelectorAll('tr[data-attendance-row]')];let row=null,distance=Infinity;
  for(const candidate of rows){const box=candidate.getBoundingClientRect(),d=Math.abs(clientY-(box.top+box.height/2));if(d<distance){distance=d;row=candidate;}}
  if(!row||Number(row.dataset.attendanceRow)===drag.source){drag.target=null;return;}
  drag.target=Number(row.dataset.attendanceRow);drag.after=drag.ids.indexOf(drag.target)>drag.ids.indexOf(drag.source);row.classList.add(drag.after?'row-drop-after':'row-drop-before');
 }
 async function setup(){
  try{const response=await fetch('attendance-order.sql',{cache:'no-store'});if(!response.ok)throw Error();const sql=await response.text();
   const pre=document.createElement('pre');pre.textContent=sql;
   modal('<h2>학생 순서 저장 연결</h2><p>Supabase SQL Editor의 새 쿼리에 아래 SQL을 한 번 실행해주세요. 실행만으로 기존 명단과 출결은 바뀌지 않아요.</p><div id="rowOrderSQL"></div><div class="actions"><button class="secondary" data-close>닫기</button><a class="secondary" href="attendance-order.sql" download>SQL 다운로드</a><button class="primary" id="copyRowOrderSQL">SQL 복사</button></div>');
   document.querySelector('#rowOrderSQL').append(pre);document.querySelector('#copyRowOrderSQL').onclick=async()=>{try{await navigator.clipboard.writeText(sql);toast('SQL을 복사했어요. Supabase 새 쿼리에 붙여넣고 실행해주세요.');}catch{toast('아래 SQL을 직접 선택해 복사해주세요.');}};
  }catch{toast('순서 저장 설정 SQL을 불러오지 못했어요. 새로고침 후 다시 시도해주세요.');}
 }
 async function save(next,context){
  if(!available()||getState().sheet.id!==context.sheetId||next.every((id,i)=>id===context.ids[i]))return;
  let needsSetup=false;
  // Show the move immediately while the atomic save runs. On failure mutate()
  // reloads server rows, restoring the authoritative order.
  const tbody=wrap.querySelector('tbody'),rows=new Map([...wrap.querySelectorAll('tr[data-attendance-row]')].map(r=>[Number(r.dataset.attendanceRow),r]));
  if(tbody)next.forEach((id,i)=>{const row=rows.get(id);if(row){tbody.append(row);row.querySelector('.sticky-num').textContent=String(i+1);}});
  const ok=await mutate(async()=>{try{return await rpc('reorder_attendance_rows',{p_sheet_id:context.sheetId,p_row_ids:next,p_expected_ids:context.ids});}
   catch(error){needsSetup=/Could not find.*reorder_attendance_rows|reorder_attendance_rows.*(?:schema cache|does not exist)|PGRST202/i.test(error.message);throw error;}},'학생 순서를 저장했어요',false);
  if(needsSetup){await setup();return;}if(ok){const handle=wrap.querySelector(`[data-row-drag="${context.source}"]`);handle?.focus({preventScroll:true});}
 }
 function finish(){const context=drag;cancel();if(!context?.target)return;save(moveRow(context.ids,context.source,context.target,context.after),context);}
 function bind(){
  cancel();const state=getState(),handles=wrap.querySelectorAll('[data-row-drag]');
  handles.forEach(handle=>{
   handle.disabled=state.pending>0||state.loading||state.rows.filter(r=>!r.deleted_at).length<2;
   handle.draggable=false;handle.ondragstart=event=>event.preventDefault();handle.ondragend=null;
   handle.onkeydown=event=>{if(!['ArrowUp','ArrowDown'].includes(event.key))return;event.preventDefault();if(!start(Number(handle.dataset.rowDrag)))return;const context=drag,index=context.ids.indexOf(context.source),nextIndex=index+(event.key==='ArrowUp'?-1:1);cancel();if(nextIndex<0||nextIndex>=context.ids.length)return;save(moveRow(context.ids,context.source,context.ids[nextIndex],event.key==='ArrowDown'),context);};
   handle.onpointerdown=event=>{if(event.button!==0||event.isPrimary===false)return;if(!start(Number(handle.dataset.rowDrag)))return;event.preventDefault();handle.focus({preventScroll:true});drag.pointerId=event.pointerId;drag.startX=event.clientX;drag.startY=event.clientY;drag.active=false;handle.setPointerCapture(event.pointerId);};
   handle.onpointermove=event=>{if(!drag||drag.pointerId!==event.pointerId)return;event.preventDefault();if(!available()){cancel();return;}
    if(!drag.active){if(Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY)<4)return;drag.active=true;document.body.classList.add('attendance-row-dragging');preview=document.createElement('div');preview.className='row-drag-preview';preview.textContent=getState().rows.find(r=>r.id===drag.source)?.student_name||'학생 이동';preview.setAttribute('aria-hidden','true');document.body.append(preview);}
    aim(event.clientX,event.clientY);
   };
   handle.onpointerup=event=>{if(!drag||drag.pointerId!==event.pointerId)return;event.preventDefault();if(drag.active){aim(event.clientX,event.clientY);finish();}else cancel();};handle.onpointercancel=event=>{if(drag?.pointerId===event.pointerId)cancel();};handle.onlostpointercapture=event=>{if(drag?.pointerId===event.pointerId)cancel();};
  });
  wrap.ondragover=null;wrap.ondrop=null;
 }
 window.addEventListener('blur',cancel);document.addEventListener('keydown',event=>{if(event.key==='Escape'&&drag){event.preventDefault();cancel();}});
 return {bind,isDragging:()=>!!drag,cancel};
}
