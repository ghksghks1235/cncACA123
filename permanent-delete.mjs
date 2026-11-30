import {esc} from './domain.mjs?v=20261126-features1';
export function createDeletedRows({getState,readSheetData,restoreRow,mutate,rpc,modal,toast}){
 const $=s=>document.querySelector(s);let request=0;
 const ready=()=>getState().sheet&&!getState().pending&&!getState().loading;
 function open(){
  if(!ready())return;request++;const s=getState(),rows=s.rows.filter(r=>r.deleted_at);
  modal(`<h2>삭제한 행</h2><p>이 달에 삭제한 학생 행만 표시해요.</p>${rows.map(r=>`<div class="deleted-row"><span>${esc(r.student_name||'이름 없음')} <small>· ${esc(r.vehicle||'차량 없음')}</small></span><div class="deleted-row-buttons"><button type="button" class="secondary" data-restore="${r.id}">복구</button><button type="button" class="secondary permanent-delete-button" data-purge="${r.id}">영구 삭제</button></div></div>`).join('')||'<p>삭제한 행이 없어요.</p>'}<div class="actions"><button class="secondary" data-close>닫기</button></div>`);
  document.querySelectorAll('[data-restore]').forEach(b=>b.onclick=async()=>{if(!ready())return;$('#dialog').close();await restoreRow(Number(b.dataset.restore));});
  document.querySelectorAll('[data-purge]').forEach(b=>b.onclick=()=>confirmPurge(Number(b.dataset.purge)));
 }
 async function setup(){
  try{const r=await fetch('permanent-delete.sql',{cache:'no-store'});if(!r.ok)throw Error();const sql=await r.text();
   modal(`<h2>영구 삭제 기능 연결</h2><p>Supabase SQL Editor에서 아래 SQL을 한 번 실행해주세요. SQL 실행 자체로 기존 학생·출결은 삭제되지 않아요.</p><pre>${esc(sql)}</pre><div class="actions"><button class="secondary" data-close>닫기</button><a class="secondary" href="permanent-delete.sql" download>SQL 다운로드</a><button class="primary" id="copyPurgeSQL">SQL 복사</button></div>`);
   $('#copyPurgeSQL').onclick=async()=>{try{await navigator.clipboard.writeText(sql);toast('SQL을 복사했어요. Supabase 새 쿼리에서 실행해주세요.');}catch{toast('위 SQL을 직접 선택해 복사해주세요.');}};
  }catch{toast('설정 SQL을 불러오지 못했어요. 새로고침 후 다시 시도해주세요.');}
 }
 async function confirmPurge(id){
  if(!ready())return;const sheet={...getState().sheet},version=++request;
  modal('<h2>영구 삭제 확인</h2><p>최신 학생 정보와 출결 건수를 확인하고 있어요.</p><div class="actions"><button class="secondary" data-close>취소</button></div>');
  try{const data=await readSheetData(sheet.id);if(version!==request||!$('#dialog').open||getState().sheet?.id!==sheet.id)return;
   const row=data.rows.find(r=>r.id===id);if(!row?.deleted_at){toast('이미 삭제되었거나 복구된 행이에요. 목록을 새로 확인해주세요.');$('#dialog').close();return;}
   const count=data.records.filter(r=>r.row_id===id).length;
   modal(`<h2>학생 행 영구 삭제</h2><p><strong>${esc(row.student_name||'이름 없음')}</strong><br>${esc(sheet.month.slice(0,7))} · ${esc(sheet.class_name)}<br>이 학생 행과 출결 기록 <strong>${count}건</strong>을 완전히 삭제할까요?</p><p class="warning">영구 삭제하면 복구할 수 없어요. 다른 월·다른 반의 명단과 기록은 그대로 남아요.</p><div class="actions"><button type="button" class="secondary" id="cancelPurge">취소</button><button type="button" class="secondary permanent-delete-button" id="confirmPurge">영구 삭제</button></div>`);
   $('#cancelPurge').onclick=open;
   $('#confirmPurge').onclick=async()=>{
    if(!ready()||getState().sheet.id!==sheet.id)return;
    $('#dialog').close();let missing=false;
    const ok=await mutate(async()=>{try{return await rpc('permanently_delete_attendance_row',{p_sheet_id:sheet.id,p_row_id:id,p_deleted_at:row.deleted_at,p_student_name:row.student_name,p_record_count:count});}
     catch(error){missing=/Could not find.*permanently_delete_attendance_row|permanently_delete_attendance_row.*(?:schema cache|does not exist)|PGRST202/i.test(error.message);throw error;}},'학생 행과 출결을 영구 삭제했어요');
    if(missing)await setup();else if(ok)open();
   };
  }catch(error){if(version===request&&$('#dialog').open){modal(`<h2>학생 정보를 확인하지 못했어요</h2><p>${esc(error.message)}</p><div class="actions"><button class="secondary" data-close>닫기</button></div>`);}}
 }
 return {open};
}
