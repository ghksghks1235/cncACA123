import {createRosterView} from './weekly-rosters.mjs?v=20261207-register';
import {createDeletedRows} from './permanent-delete.mjs?v=20261130-purge1';
import {createRowOrdering} from './row-order.mjs?v=20261130-order2';
import {orderedRows} from './row-order-domain.mjs?v=20261130-order1';
import {createExamSeating} from './exam-seating.mjs?v=20261128-solver1';
import {createUsageGuide} from './usage-guide.mjs?v=20261130-purge1';
import {createAttendanceExport} from './attendance-export.mjs?v=20261127-excel2';
import {sortTeachers} from './ui-order.mjs?v=20261126-order2';
import {createDailyNotice} from './daily-notice.mjs?v=20261202-duty1';
import {isClosed} from './closures-domain.mjs?v=20261126-features1';
import {createDuties} from './duties.mjs?v=20261202-duty1';
import {createAttendanceTools} from './attendance-tools.js?v=20261126-features1';
import {createCalendar} from './calendar.js?v=20261127-monthnav1';
import {createProgress} from './progress.js?v=20261126-order2';
import {STATUSES,statusClass,esc,monthDays,lessonDays,eligible,previousMonth,stats,groupStudentAttendance,withdrawalDate} from './domain.mjs?v=20261126-features1';
const URL='https://chmkxpuwwvuxyzyghmzw.supabase.co';
const KEY='sb_publishable_xSyxCjBiH3P-fSG8i0Zakw_v0UeaGLT';
const $=s=>document.querySelector(s);
const teacherCodes=['SH','NA','K','D','A','S','E'];
const assignments={SH:['6MS3','6응용','6TS1','4-2진도','1-2진도'],NA:['5MS1','2-1심화','6TS0','5-2진도','삼육심화'],K:['6MS2','3-1진도','5TS1','1-1응용','1-2응용'],D:['6MS1','4-2진도','5TS2','2-1진도','2-2심화'],A:['6영재','1-1진도','6TS3','6-1응용','KJMO'],S:['5MS2','1-1응용','4TS1','6-2응용','1-1다지기'],E:['4MS1','2-1진도','6TS2','1-1진도','1-2진도','1-1다지기']};
const slots=['월수 현행','월수 선행','화목 현행','화목 선행','토특1','토특2'];
let state={demo:new URLSearchParams(location.search).get('demo')==='1',teacher:localStorage.getItem('cnc-teacher')||'SH',day:'월수',month:'2026-12',view:'attendance',teachers:teacherCodes.map((code,i)=>({id:i+1,code,active:true})),classes:[],classId:null,sheet:null,rows:[],records:[],ready:false,pending:0,loading:false,calendarClassId:null};
let demoStore;try{demoStore=JSON.parse(localStorage.getItem('cnc-demo-documents')||'{}')}catch{demoStore={}}
let closureEvents=[];
async function readClosures(month=state.month){if(state.demo){try{return JSON.parse(localStorage.getItem('cnc-demo-events')||'[]').filter(e=>!e.deleted_at&&e.event_date.startsWith(month))}catch{return []}}return all(`academy_events?select=*&deleted_at=is.null&event_date=gte.${month}-01&event_date=lte.${monthDays(month).at(-1)}&order=id`)}
const closed=date=>isClosed(closureEvents,state.sheet?.class_id,date);
let selectedDate='';
let dateSheetId=null, manualDate='', renderedToday='';
function attendanceDate(options, asOf, selected){
  return options.includes(selected)?selected:(options.filter(date=>date<=asOf).at(-1)||'');
}
function shortLessonDate(d){
  return Number(d.slice(5,7))+'/'+Number(d.slice(8))+'('+['일','월','화','수','목','금','토'][new Date(d+'T00:00:00Z').getUTCDay()]+')';
}
let demoNext=Date.now();
let toastTimer,saveQueue=Promise.resolve(),setupSQL='';
const persistDemo=()=>localStorage.setItem('cnc-demo-documents',JSON.stringify(demoStore));
const currentClass=()=>state.classes.find(c=>c.id===state.classId);
const dates=()=>lessonDays(state.month,state.sheet?.slot||currentClass()?.slot||'월수 현행');
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date());
function toast(message,undo){clearTimeout(toastTimer);const el=$('#toast');el.hidden=false;el.textContent=message;if(undo){const b=document.createElement('button');b.textContent='실행취소';b.onclick=()=>{el.hidden=true;undo()};el.append(b)}toastTimer=setTimeout(()=>el.hidden=true,undo?12000:6000)}
function setSave(text,error=false){$('#saveState').textContent=text;$('#saveState').classList.toggle('error',error)}
function setBusy(){const disabled=!state.ready||!state.sheet||state.loading||state.pending>0;for(const id of ['addBtn','bulkBtn','deletedBtn','importBtn'])$('#'+id).disabled=disabled||(id==='bulkBtn'&&(!selectedDate||closed(selectedDate)||!state.rows.some(row=>!row.deleted_at)));for(const sel of ['#teacher','#month','#dayTabs button','#classTabs button','#refreshBtn','.row-actions button','.attendance-cell select','.row-name','.row-car','.row-drag-handle'])document.querySelectorAll(sel).forEach(el=>el.disabled=state.pending>0||state.loading||(el.matches('.row-drag-handle')&&state.rows.filter(r=>!r.deleted_at).length<2))}
async function api(path,{method='GET',body}={}){const r=await fetch(`${URL}/rest/v1/${path}`,{method,signal:AbortSignal.timeout(12000),headers:{apikey:KEY,'Content-Type':'application/json',...(['PATCH','POST'].includes(method)?{Prefer:'return=representation'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});const text=await r.text();let data;try{data=text?JSON.parse(text):null}catch{throw new Error('서버 응답을 읽을 수 없어요. 잠시 후 다시 시도해주세요.')}if(!r.ok)throw new Error(data?.message||`연결 오류 (${r.status})`);return data}
async function all(path){let result=[],offset=0;for(;;){const batch=await api(path+`${path.includes('?')?'&':'?'}limit=1000&offset=${offset}`);result.push(...batch);if(batch.length<1000)return result;offset+=1000;if(offset>100000)throw new Error('조회 범위를 줄여주세요.')}}
async function rpc(name,args){if(!state.demo)return api('rpc/'+name,{method:'POST',body:args});return demoRPC(name,args)}
function demoDocument(id){return Object.values(demoStore).find(d=>d.sheet.id===id)}
function demoRow(id){for(const d of Object.values(demoStore)){const row=d.rows.find(r=>r.id===id);if(row)return {d,row}}throw new Error('학생 행을 찾을 수 없어요.')}
function demoRPC(name,a){let result=null;if(name==='open_attendance_document'){const key=`${a.p_class_id}:${a.p_month}`;if(!demoStore[key]){const c=state.classes.find(c=>c.id===a.p_class_id);const prev=demoStore[`${c.id}:${previousMonth(a.p_month.slice(0,7))}-01`];const initial=!prev&&a.p_month==='2026-12-01';const names=['가상민준','가상서윤','가상도현','가상지우','가상하준','가상수아','가상예준','가상서연','가상시우','가상지안','가상유준','가상하린'];const sheet={id:++demoNext,class_id:c.id,month:a.p_month,class_name:c.name,teacher_code:state.teacher,slot:c.slot};let rows=initial?names.map((n,i)=>({id:++demoNext,sheet_id:sheet.id,position:i+1,student_name:n,vehicle:['27','11','19','도보'][i%4],starts_on:null,ends_on:null,deleted_at:null})):[];let records=[];if(initial){lessonDays('2026-12',c.slot).slice(0,3).forEach((date,di)=>rows.forEach((row,ri)=>{if(ri===10&&di===2)return;records.push({id:++demoNext,row_id:row.id,lesson_date:date,status:ri===3&&di===1?'결석':ri===7&&di===2?'지각':'출석',updated_by:state.teacher})}))}demoStore[key]={sheet,rows,records}}result=demoStore[key].sheet.id}
else if(name==='import_previous_roster'){
  const target=demoDocument(a.p_sheet_id);
  if(target.records.length)throw new Error('이미 출결 기록이 있어 명단을 덮어쓸 수 없어요.');
  const prev=demoStore[`${target.sheet.class_id}:${previousMonth(target.sheet.month.slice(0,7))}-01`];
  if(!prev)throw new Error('같은 반의 이전 달 출석부가 없어요.');
  const last=monthDays(target.sheet.month.slice(0,7)).at(-1);
  const rows=orderedRows(prev.rows).filter(r=>!r.deleted_at&&r.student_name.trim()&&(!r.ends_on||r.ends_on>=target.sheet.month)&&(!r.starts_on||r.starts_on<=last));
  if(!rows.length)throw new Error('이전 달에 불러올 학생 명단이 없어요.');
  if(target.rows.some(r=>!r.deleted_at)&&!a.p_replace)throw new Error('현재 명단 교체를 확인해주세요.');
  target.rows.forEach(r=>{if(!r.deleted_at)r.deleted_at=new Date().toISOString()});
  rows.forEach((r,i)=>target.rows.push({...r,id:++demoNext,sheet_id:target.sheet.id,position:i+1,deleted_at:null}));
  result=rows.length;
}
else if(name==='add_attendance_row'){const d=demoDocument(a.p_sheet_id);const row={id:++demoNext,sheet_id:a.p_sheet_id,position:Math.max(0,...d.rows.map(r=>r.position))+1,student_name:a.p_student_name||'',vehicle:a.p_vehicle||'',starts_on:null,ends_on:null,deleted_at:null};d.rows.push(row);result=row.id}
else if(name==='reorder_attendance_rows'){
 const d=demoDocument(a.p_sheet_id),active=orderedRows(d.rows).filter(r=>!r.deleted_at),current=active.map(r=>r.id);
 if(JSON.stringify(current)!==JSON.stringify(a.p_expected_ids))throw Error('명단이나 순서가 바뀌었어요. 새로 불러온 명단에서 다시 이동해주세요.');
 if(a.p_row_ids.length!==current.length||new Set(a.p_row_ids).size!==current.length||a.p_row_ids.some(id=>!current.includes(id)))throw Error('학생이 중복되거나 누락되었어요.');
 const next=[...a.p_row_ids,...orderedRows(d.rows).filter(r=>r.deleted_at).map(r=>r.id)];next.forEach((id,i)=>d.rows.find(r=>r.id===id).position=i+1);d.rows=orderedRows(d.rows);result=current.length;
}
else if(name==='permanently_delete_attendance_row'){
 const d=demoDocument(a.p_sheet_id),row=d.rows.find(r=>r.id===a.p_row_id);
 if(!row)result=0;else{
  if(!row.deleted_at)throw Error('복구된 학생은 영구 삭제할 수 없어요.');
  if(row.deleted_at!==a.p_deleted_at||row.student_name!==a.p_student_name)throw Error('학생 정보가 변경됐어요. 다시 확인해주세요.');
  if(d.records.filter(r=>r.row_id===row.id).length!==a.p_record_count)throw Error('출결 건수가 변경됐어요. 다시 확인해주세요.');
  d.records=d.records.filter(r=>r.row_id!==row.id);d.rows=d.rows.filter(r=>r.id!==row.id);result=1;
 }
}
else if(name==='edit_attendance_row'){Object.assign(demoRow(a.p_row_id).row,{student_name:a.p_student_name,vehicle:a.p_vehicle})}
else if(name==='set_attendance_row_deleted'){demoRow(a.p_row_id).row.deleted_at=a.p_deleted?new Date().toISOString():null}
else if(name==='save_attendance'){const {d,row}=demoRow(a.p_row_id);if(!eligible(row,a.p_lesson_date))throw new Error('수강 기간 밖의 칸이에요.');d.records=d.records.filter(r=>!(r.row_id===row.id&&r.lesson_date===a.p_lesson_date));if(a.p_status)d.records.push({id:++demoNext,row_id:row.id,lesson_date:a.p_lesson_date,status:a.p_status,updated_by:a.p_teacher_code})}
else if(name==='mark_all_present'){const d=demoDocument(a.p_sheet_id);result=0;d.rows.forEach(row=>{if(row.student_name.trim()&&eligible(row,a.p_lesson_date)&&!d.records.some(r=>r.row_id===row.id&&r.lesson_date===a.p_lesson_date)){d.records.push({id:++demoNext,row_id:row.id,lesson_date:a.p_lesson_date,status:'출석',updated_by:a.p_teacher_code});result++}})}
else if(name==='set_attendance_period'){const {d,row}=demoRow(a.p_row_id);const conflicts=d.records.filter(r=>r.row_id===row.id&&((a.p_starts_on&&r.lesson_date<a.p_starts_on)||(a.p_ends_on&&r.lesson_date>a.p_ends_on)));if(conflicts.length&&!a.p_clear_conflicts)throw new Error('기간 밖에 출결이 있어요. 확인 후 다시 적용해주세요.');d.records=d.records.filter(r=>!conflicts.includes(r));Object.assign(row,{starts_on:a.p_starts_on,ends_on:a.p_ends_on});result=conflicts.length}
persistDemo();return result}
function demoClasses(){let id=0;return Object.entries(assignments).flatMap(([teacher,names])=>names.map((name,i)=>({id:++id,teacher_id:teacherCodes.indexOf(teacher)+1,teacher_code:teacher,name,slot:slots[i],school_year:2027,starts_on:'2026-12-01',ends_on:null,active:true})))}
function renderTeacher(){state.teachers=sortTeachers(state.teachers);if(!state.teachers.some(t=>t.code===state.teacher))state.teacher=state.teachers[0]?.code||'SH';$('#teacher').innerHTML=state.teachers.map(t=>`<option value="${esc(t.code)}">${esc(t.code)} 선생님</option>`).join('');$('#teacher').value=state.teacher;$('#avatar').textContent=state.teacher;$('#modeBadge').textContent=state.demo?'가짜 명단 · 체험 모드':state.ready?'Supabase 연결':'연결 설정 필요';$('#modeBadge').classList.toggle('demo',state.demo);duties.render()}
function visibleClasses(){const t=state.teachers.find(t=>t.code===state.teacher);const first=state.month+'-01',last=monthDays(state.month).at(-1);return state.classes.filter(c=>c.teacher_id===t?.id&&c.slot.startsWith(state.day)&&c.starts_on<=last&&(!c.ends_on||c.ends_on>=first))}
function renderClassTabs(){if(state.view!=='attendance'){if(state.view==='search')$('#classTabs').innerHTML='';return}const classes=visibleClasses();if(!classes.some(c=>c.id===state.classId))state.classId=classes[0]?.id??null;$('#classTabs').innerHTML=classes.map(c=>`<button class="class-tab ${c.id===state.classId?'active':''}" data-class="${c.id}">${esc(c.slot.startsWith('토특')?c.slot:c.slot.replace(state.day,'').trim())}<small>${esc(c.name)}</small></button>`).join('')||'<span class="class-tab">등록된 반이 없어요</span>';document.querySelectorAll('[data-class]').forEach(b=>b.onclick=async()=>{state.classId=Number(b.dataset.class);renderClassTabs();await loadSheet()})}
async function init(){renderTeacher();state.ready=false;state.sheet=null;state.rows=[];state.records=[];setSave('연결 확인 중');setBusy();try{if(state.demo){state.classes=demoClasses();state.teachers=teacherCodes.map((code,i)=>({id:i+1,code,active:true}))}else{const [ts,cs]=await Promise.all([all('teachers?select=*&active=eq.true&order=id'),all('classes?select=*&order=id')]);if(!ts.length)throw new Error('선생님 목록을 읽을 수 없어요. 연결용 SQL을 실행해주세요.');state.teachers=ts;state.classes=cs}state.ready=true;$('#connectionNotice').hidden=true;renderTeacher();renderClassTabs();if(['progress','calendar','search','exam','roster'].includes(new URLSearchParams(location.search).get('view')))await switchView(new URLSearchParams(location.search).get('view'));else await loadSheet();dailyNotice.show();if(state.demo)toast('체험 모드예요. 가짜 기록은 이 브라우저에만 저장돼요.')}catch(e){state.ready=false;renderTeacher();$('#connectionNotice').hidden=false;$('#sheetTitle').textContent='출석부 연결을 마무리해주세요';$('#sheetMeta').textContent='기존 반·선생님 자료는 Supabase에 그대로 있어요.';$('#tableWrap').innerHTML='<div class="empty"><strong>연결 설정 한 번이면 준비 끝</strong>상단의 ‘연결 방법 보기’에서 SQL을 복사해 실행해주세요.<br>가짜 명단으로 먼저 화면을 둘러볼 수도 있어요.</div>';renderStats();setSave('DB 연결 대기',true);setBusy();console.info('DB 연결 대기:',e.message)}}
async function readSheetData(id){if(state.demo){const d=demoDocument(id);return {rows:orderedRows(structuredClone(d.rows)),records:structuredClone(d.records)}}const [rows,records]=await Promise.all([all(`attendance_rows?select=*&sheet_id=eq.${id}&order=position,id`),all(`attendance_records?select=*,attendance_rows!inner(sheet_id)&attendance_rows.sheet_id=eq.${id}&order=lesson_date,id`)]);return {rows,records}}
async function loadSheet(){if(!state.ready)return;if(state.view==='roster'){await roster.enter();return}if(state.view==='exam')return;if(state.view==='progress'){progress.onTeacherChange();return}if(state.view==='calendar'){await renderCalendar();return}if(state.view==='search'){if($('#searchInput').value.trim())await searchStudents();return}state.loading=true;state.sheet=null;setLessonDate('');renderStats();setBusy();try{if(state.classId===null){state.rows=[];state.records=[];renderEmpty();return}const id=await openDocument(state.classId,state.month+'-01');state.sheet=state.demo?structuredClone(demoDocument(id).sheet):(await api(`attendance_sheets?select=*&id=eq.${id}`))[0];if(!state.sheet)throw new Error('출석부를 불러오지 못했어요.');const [data,eventData]=await Promise.all([readSheetData(id),readClosures()]);Object.assign(state,data);closureEvents=eventData;renderSheet();setSave(state.demo?'체험 기록 · 브라우저 저장':'저장된 기록을 불러왔어요');if(state.view==='calendar')await renderCalendar();if(state.view==='search')$('#searchResults').innerHTML='<div class="empty">이름을 입력하면 기록을 보여드려요.</div>'}catch(e){setSave('불러오기 실패',true);$('#tableWrap').innerHTML=`<div class="empty"><strong>출석부를 열지 못했어요</strong>${esc(e.message)}<br>‘DB 연결 안내’와 ‘새로 불러오기’를 확인해주세요.</div>`;toast(e.message);if(/open_attendance_document/.test(e.message))openRosterUpdate()}finally{state.loading=false;setBusy()}}
function renderEmpty(){$('#sheetTitle').textContent='이 기간에 등록된 반이 없어요';$('#sheetMeta').textContent='다른 수업 구분이나 월을 선택해주세요.';$('#tableWrap').innerHTML='<div class="empty">등록된 반이 없습니다.</div>';renderStats();setSave('선택한 기간에 반 없음')}
function setLessonDate(date){
  selectedDate=date;
  $('#bulkBtn').textContent=(date?shortLessonDate(date)+' ':'')+'전원 출석';
}
function renderStats(){
  const date=state.sheet?selectedDate:'';
  const s=stats(state.rows,state.records,date?[date]:[]);
  const prefix=date?shortLessonDate(date)+' ':'';
  const unit=date?'명':'';
$('#stats').innerHTML=[['우리 반 학생',s.students,'명','♧'],[prefix+'출석',date?s.present:'–',unit,'✓'],[prefix+'결석',date?s.absent:'–',unit,'−']].map(([label,n,unit,icon])=>`<div class="stat"><div><div class="stat-label">${label}</div><div class="stat-value">${n}<small>${unit}</small></div></div><span class="stat-icon">${icon}</span></div>`).join('')+'<button class="stat vehicle-stat" id="vehicleView"><div><div class="vehicle-stat-action">차량 명단 보기</div></div><span class="stat-icon">▤</span></button>';$('#vehicleView').onclick=attendanceTools.vehicles}
function renderSheet(){const sheet=state.sheet;if(!sheet)return;$('#sheetTag').textContent=sheet.slot;$('#sheetTitle').textContent=sheet.class_name;const [y,m]=state.month.split('-');$('#sheetMeta').textContent=`${y}년 ${Number(m)}월 · ${sheet.teacher_code} 선생님 · 월별 출석부`;const ds=dates(),active=orderedRows(state.rows).filter(r=>!r.deleted_at);if(dateSheetId!==sheet.id){dateSheetId=sheet.id;manualDate=''}
renderedToday=today();
const available=ds.filter(d=>!closed(d));
if(!available.includes(manualDate))manualDate='';
setLessonDate(attendanceDate(available,renderedToday,manualDate));$('#bulkBtn').disabled=state.pending>0||!selectedDate||!active.length;$('#deletedCount').textContent=state.rows.length-active.length;renderStats();if(!active.length){$('#tableWrap').innerHTML='<div class="empty"><strong>우리 반 첫 명단을 입력해보세요</strong>‘학생 추가’로 이름과 차량을 입력하면 자동 저장돼요.<br>이전 달 명단이 있으면 ‘이전 달 명단 불러오기’를 눌러주세요.</div>';return}const map=new Map(state.records.map(r=>[`${r.row_id}:${r.lesson_date}`,r]));$('#tableWrap').innerHTML=`<table><caption class="sr-only">${esc(sheet.class_name)} ${state.month} 월별 출석부</caption><thead><tr><th class="sticky-num">번호</th><th class="sticky-name">학생 이름</th><th class="sticky-car">차량</th>${ds.map(d=>`<th scope="col" class="lesson-head ${d===today()?'today':''}"><button type="button" data-lesson="${d}" aria-label="${shortLessonDate(d)} ${closed(d)?'휴강':'선택'}" aria-pressed="${d===selectedDate}" ${closed(d)?'disabled':''}>${Number(d.slice(5,7))}/${Number(d.slice(8))}<small>${closed(d)?'휴강':'일월화수목금토'[new Date(d+'T00:00:00Z').getUTCDay()]}</small></button></th>`).join('')}<th>관리</th></tr></thead><tbody>${active.map((r,i)=>`<tr data-attendance-row="${r.id}"><td class="sticky-num">${i+1}</td><td class="sticky-name"><div class="row-name-layout"><button type="button" class="row-drag-handle" data-row-drag="${r.id}" draggable="false" aria-label="${esc(r.student_name)} 순서 이동" title="드래그로 순서 이동 · ↑↓로 한 칸 이동"><svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor" aria-hidden="true"><circle cx="3" cy="4" r="1"/><circle cx="7" cy="4" r="1"/><circle cx="3" cy="8" r="1"/><circle cx="7" cy="8" r="1"/><circle cx="3" cy="12" r="1"/><circle cx="7" cy="12" r="1"/></svg></button><div class="row-name-fields"><input class="row-name" value="${esc(r.student_name)}" data-row="${r.id}" aria-label="${i+1}번 학생 이름">${r.ends_on?`<span class="withdraw-badge">${Number(withdrawalDate(r).slice(5,7))}/${Number(withdrawalDate(r).slice(8))} 퇴원</span>`:''}</div></div></td><td class="sticky-car"><input class="row-car" value="${esc(r.vehicle)}" data-row="${r.id}" aria-label="${esc(r.student_name)} 차량"></td>${ds.map(d=>{const a=map.get(`${r.id}:${d}`);if(closed(d))return '<td class="attendance-cell closure-cell" title="휴강일 · 기존 기록은 보관됩니다">휴강</td>';return eligible(r,d)?`<td class="attendance-cell ${d===today()?'today':''}"><select data-row="${r.id}" data-date="${d}" class="${statusClass(a?.status)}" aria-label="${esc(r.student_name)} ${d} 출결"><option value="">—</option>${STATUSES.map(s=>`<option value="${s}" ${a?.status===s?'selected':''}>${s==='출석'?'O 출석':s==='결석'?'X 결석':s}</option>`).join('')}</select></td>`:`<td class="attendance-cell inactive" title="${r.ends_on&&d>r.ends_on?'퇴원 후':'수강 기간 밖'}">${withdrawalDate(r)===d?'<span class="withdraw-cell">퇴원</span>':'—'}</td>`}).join('')}<td class="row-actions"><button class="icon-btn" data-withdraw="${r.id}" aria-label="${esc(r.student_name)} 퇴원 설정">퇴원</button><button class="icon-btn" data-delete="${r.id}" aria-label="${esc(r.student_name)} 행 삭제">삭제</button></td></tr>`).join('')}</tbody></table><button class="add-row" id="bottomAdd">＋ 학생 행 추가</button>`;
rowOrdering.bind();$('#bottomAdd').onclick=openAdd;document.querySelectorAll('.row-name,.row-car').forEach(input=>{input.addEventListener('change',()=>{const row=state.rows.find(r=>r.id===Number(input.dataset.row));const name=input.classList.contains('row-name')?input.value.trim():row.student_name;const vehicle=input.classList.contains('row-car')?input.value.trim():row.vehicle;if(!name){toast('이름을 입력해주세요. 행을 없애려면 삭제를 눌러주세요.');input.value=row.student_name;return}mutate(async()=>{if(state.demo)return rpc('edit_attendance_row',{p_row_id:row.id,p_student_name:name,p_vehicle:vehicle});const body=input.classList.contains('row-name')?{student_name:name}:{vehicle};const updated=await api(`attendance_rows?id=eq.${row.id}&deleted_at=is.null`,{method:'PATCH',body});if(!updated.length)throw new Error('행이 삭제되었거나 수정 권한이 없어요.');},'학생 정보를 저장했어요')})});document.querySelectorAll('.attendance-cell select').forEach(input=>input.onchange=()=>mutate(()=>rpc('save_attendance',{p_row_id:Number(input.dataset.row),p_lesson_date:input.dataset.date,p_status:input.value,p_teacher_code:state.teacher,p_memo:map.get(`${input.dataset.row}:${input.dataset.date}`)?.memo||''}),'출결을 저장했어요',false));document.querySelectorAll('[data-delete]').forEach(b=>b.onclick=()=>openDelete(Number(b.dataset.delete)));document.querySelectorAll('[data-withdraw]').forEach(b=>b.onclick=()=>attendanceTools.withdraw(Number(b.dataset.withdraw)))}
function mutate(action,message,showToast=true,after){state.pending++;setSave('저장 중…');setBusy();const work=saveQueue.then(async()=>{try{const result=await action();Object.assign(state,await readSheetData(state.sheet.id));renderSheet();setSave(state.demo?'체험 기록 저장됨':'저장됨');if(showToast)toast(typeof message==='function'?message(result):message);if(after)after(result);return true}catch(e){setSave('저장 실패 · 다시 시도해주세요',true);toast(e.message);try{Object.assign(state,await readSheetData(state.sheet.id));renderSheet()}catch{}return false}finally{state.pending--;setBusy()}});saveQueue=work.catch(()=>{});return work}
function modal(html){$('#dialogContent').innerHTML=html;if(!$('#dialog').open)$('#dialog').showModal();$('#dialogContent').querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>$('#dialog').close())}
function openAdd(){if(!state.sheet)return;modal(`<h2>학생 추가</h2><p>이 달의 출석부에 새 행을 추가해요.</p><form id="addForm"><label class="field">학생 이름<input id="newName" required maxlength="80" placeholder="이름 입력" autofocus></label><label class="field">차량<input id="newVehicle" maxlength="40" placeholder="예: 27, 도보"></label><div class="actions"><button type="button" class="secondary" data-close>취소</button><button class="primary">추가하고 저장</button></div></form>`);$('#addForm').onsubmit=async e=>{e.preventDefault();const name=$('#newName').value.trim(),vehicle=$('#newVehicle').value.trim();if(!name)return;$('#dialog').close();await mutate(()=>rpc('add_attendance_row',{p_sheet_id:state.sheet.id,p_student_name:name,p_vehicle:vehicle}),'학생을 추가했어요')}}
function openDelete(id){const row=state.rows.find(r=>r.id===id),count=state.records.filter(r=>r.row_id===id).length;modal(`<h2>학생 행 삭제</h2><p><strong>${esc(row.student_name||'이름 없는 행')}</strong>을 이번 달 출석부에서 숨길까요?</p><p>${count?`출결 ${count}건은 보관되며, 복구하면 함께 돌아와요.`:'나중에 삭제한 행 목록에서 복구할 수 있어요.'}<br>다른 달의 명단과 기록에는 영향이 없어요.</p><div class="actions"><button class="secondary" data-close>취소</button><button class="primary danger" id="confirmDelete">행 삭제</button></div>`);$('#confirmDelete').onclick=()=>{$('#dialog').close();mutate(()=>rpc('set_attendance_row_deleted',{p_row_id:id,p_deleted:true}),'학생 행을 삭제했어요',false,()=>toast('학생 행을 삭제했어요',()=>restoreRow(id)))}}
function restoreRow(id){return mutate(()=>rpc('set_attendance_row_deleted',{p_row_id:id,p_deleted:false}),'학생 행과 출결을 복구했어요')}
function openDeleted(){deletedRows.open()}

async function openDocument(classId,month){
  if(state.demo)return rpc('open_attendance_document',{p_class_id:classId,p_month:month});
  const existing=await api(`attendance_sheets?select=id&class_id=eq.${classId}&month=eq.${month}`);
  if(existing.length)return existing[0].id;
  return rpc('open_attendance_document',{p_class_id:classId,p_month:month});
}
async function openRosterUpdate(){
  const response=await fetch('roster-update.sql');
  if(!response.ok){toast('업데이트 SQL을 불러오지 못했어요.');return}
  const sql=await response.text();
  modal(`<h2>명단 불러오기 기능 업데이트</h2><p>이번에는 DB 함수도 한 번 바꿔야 해요.<br>이 SQL 실행 자체로 기존 명단·출결을 바꾸지는 않아요.</p><ol><li>아래 ‘업데이트 SQL 복사’ 클릭</li><li>Supabase SQL Editor에서 붙여넣고 Run</li><li>이 화면에서 ‘업데이트 후 다시 열기’ 클릭</li></ol><pre>${esc(sql)}</pre><div class="actions"><button class="secondary" id="copyRosterSQL">업데이트 SQL 복사</button><button class="primary" id="retryRoster">업데이트 후 다시 열기</button><button class="text-btn" data-close>닫기</button></div>`);
  $('#copyRosterSQL').onclick=async()=>{try{await navigator.clipboard.writeText(sql);toast('업데이트 SQL을 복사했어요. Supabase에서 실행해주세요.')}catch{toast('위 SQL을 직접 선택해 복사해주세요.')}};
  $('#retryRoster').onclick=()=>{$('#dialog').close();loadSheet()};
}
async function openRosterImport(){
  if(!state.sheet||state.pending||state.loading)return;
  const sheet=state.sheet,month=sheet.month.slice(0,7),prevMonth=previousMonth(month);
  modal('<h2>이전 달 명단 불러오기</h2><p>최신 명단을 확인하고 있어요.</p><div class="actions"><button class="secondary" data-close>취소</button></div>');
  try{
    const current=await readSheetData(sheet.id);
    if(!$('#dialog').open)return;
    if(current.records.length){modal('<h2>출결이 입력된 출석부입니다.</h2><p>이전 명단 불러오기가 불가능하니<br>학생 추가·행 삭제로 필요한 부분만 수정해주세요.</p><div class="actions"><button class="primary" data-close>확인</button></div>');return}
    let previous;
    if(state.demo)previous=Object.values(demoStore).find(d=>d.sheet.class_id===sheet.class_id&&d.sheet.month===prevMonth+'-01');
    else{const sheets=await api(`attendance_sheets?select=*&class_id=eq.${sheet.class_id}&month=eq.${prevMonth}-01`);if(sheets.length)previous={sheet:sheets[0],...await readSheetData(sheets[0].id)}}
    if(!$('#dialog').open)return;
    const last=monthDays(month).at(-1);
    const source=previous?.rows.filter(r=>!r.deleted_at&&r.student_name.trim()&&(!r.ends_on||r.ends_on>=sheet.month)&&(!r.starts_on||r.starts_on<=last))||[];
    if(!source.length){modal(`<h2>불러올 명단이 없어요</h2><p>${esc(prevMonth)}에 같은 반의 불러올 학생 명단이 없어요.<br>‘학생 추가’로 직접 입력할 수 있어요.</p><div class="actions"><button class="primary" data-close>확인</button></div>`);return}
    const replace=current.rows.some(r=>!r.deleted_at);
    modal(`<h2>이전 달 명단 불러오기</h2><p><strong>${esc(prevMonth)} · ${esc(previous.sheet.class_name)}</strong>의 최신 명단 ${source.length}명을 가져올까요?</p><p>${source.map(r=>esc(r.student_name)).join(' · ')}</p>${replace?'<p class="warning">현재 달의 명단을 교체해요. 기존 행은 ‘삭제한 행’에서 복구할 수 있어요.</p>':''}<p>출결은 복사하지 않아요. 이전 달 문서는 변경하지 않아요.</p><div class="actions"><button class="secondary" data-close>취소</button><button class="primary" id="confirmImport">${replace?'명단 교체해서 불러오기':'명단 불러오기'}</button></div>`);
    $('#confirmImport').onclick=()=>{$('#dialog').close();mutate(async()=>{try{return await rpc('import_previous_roster',{p_sheet_id:sheet.id,p_replace:replace})}catch(e){if(/import_previous_roster/.test(e.message)){await openRosterUpdate();throw new Error('업데이트 SQL을 실행한 뒤 명단을 불러와주세요.')}throw e}},n=>`${n}명의 최신 명단을 불러왔어요`)};
  }catch(e){if($('#dialog').open)modal(`<h2>명단을 확인하지 못했어요</h2><p>${esc(e.message)}</p><div class="actions"><button class="secondary" data-close>닫기</button></div>`)}
}

async function monthData(){
  const month=state.month;
  if(state.demo){const es=await readClosures(month);return Object.values(demoStore).filter(d=>d.sheet.month===month+'-01').map(d=>({...d,records:d.records.filter(r=>!isClosed(es,d.sheet.class_id,r.lesson_date))}))}
  const sheets=await all(`attendance_sheets?select=*&month=eq.${month}-01&order=id`);
  if(!sheets.length)return [];
  const ids=sheets.map(s=>s.id).join(',');
  const [rows,records]=await Promise.all([
    all(`attendance_rows?select=*&sheet_id=in.(${ids})&order=position,id`),
    all(`attendance_records?select=*,attendance_rows!inner(sheet_id)&attendance_rows.sheet_id=in.(${ids})&order=lesson_date,id`)
  ]);
  const eventData=await readClosures(month);const rowSheets=new Map(rows.map(r=>[r.id,r.sheet_id]));
  return sheets.map(sheet=>({sheet,rows:rows.filter(r=>r.sheet_id===sheet.id),records:records.filter(r=>rowSheets.get(r.row_id)===sheet.id&&!isClosed(eventData,sheet.class_id,r.lesson_date))}));
}
// Read-only export of any selected month; never opens or creates documents.
async function exportMonthDocuments(month){
 if(state.demo)return structuredClone(Object.values(demoStore).filter(d=>d.sheet.month===month+'-01'));
 const sheets=await all(`attendance_sheets?select=*&month=eq.${month}-01&order=id`);
 if(!sheets.length)return [];
 const ids=sheets.map(s=>s.id).join(',');
 const [rows,records]=await Promise.all([all(`attendance_rows?select=*&sheet_id=in.(${ids})&order=position,id`),all(`attendance_records?select=*,attendance_rows!inner(sheet_id)&attendance_rows.sheet_id=in.(${ids})&order=lesson_date,id`)]);
 const rowSheets=new Map(rows.map(r=>[r.id,r.sheet_id]));
 return sheets.map(sheet=>({sheet,rows:rows.filter(r=>r.sheet_id===sheet.id),records:records.filter(r=>rowSheets.get(r.row_id)===sheet.id)}));
}
async function renderCalendar(){return calendar.render()}
async function searchStudents(e){e?.preventDefault();const name=$('#searchInput').value.trim();if(!name)return;const target=state.month;$('#searchResults').innerHTML='<div class="empty">검색 중…</div>';try{const docs=await monthData();if(target!==state.month||state.view!=='search')return;const found=[];for(const d of docs){for(const row of d.rows.filter(r=>!r.deleted_at&&r.student_name.includes(name))){found.push({row,sheet:d.sheet,records:d.records.filter(r=>r.row_id===row.id)})}}$('#searchResults').classList.remove('empty');$('#searchResults').innerHTML=groupStudentAttendance(found).map(student=>`<article class="search-result"><h3>${esc(student.name)}</h3><div class="student-date-list">${student.dates.map(({date,records})=>`<section class="student-date"><h4>${Number(date.slice(5,7))}월 ${Number(date.slice(8))}일</h4><div class="student-day-records">${records.map(r=>`<div class="student-class-record"><span class="student-class-label"><strong>${esc(r.sheet.class_name)}</strong><small>${esc(r.sheet.teacher_code)} · ${esc(r.sheet.slot)}</small></span><span class="record-pill ${r.status==='결석'?'record-absent':['지각','조퇴'].includes(r.status)?'record-warning':''}">${esc(r.status)}</span></div>`).join('')}</div></section>`).join('')}</div>${student.unentered.length?`<div class="student-unentered">${student.unentered.map(sheet=>`${esc(sheet.class_name)} · ${esc(sheet.teacher_code)} · ${esc(sheet.slot)}`).join('<br>')}<span>입력된 출결 없음</span></div>`:''}</article>`).join('')||'<div class="empty">해당 월의 명단에 일치하는 이름이 없어요.</div>'}catch(e){$('#searchResults').innerHTML=`<div class="empty">${esc(e.message)}</div>`}}
async function switchView(view){if(state.view==='exam'&&view!=='exam'&&!examSeating.canLeave())return;if(state.pending){toast('저장이 끝난 뒤 이동해주세요.');return}if(state.view==='roster'&&view!=='roster')roster.leave();state.view=view;document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===view));for(const v of ['attendance','calendar','search','progress','exam','roster'])$('#'+v+'View').hidden=v!==view;const names={attendance:'월별 출석부',calendar:'씨앤씨 캘린더',search:'학생 출결 검색',progress:'진도표',exam:'정기고사 자리배치',roster:'반배치명단 보기'};$('#pageHeading').textContent=$('#breadcrumb').textContent=names[view];document.title=names[view]+' · 씨앤씨 클래스룸';$('#pageDescription').textContent={attendance:'',calendar:'',search:'',progress:''}[view];$('#pageDescription').hidden=true;$('.filter-card').hidden=['progress','calendar','exam','roster'].includes(view);$('#dayTabs').hidden=view==='search';$('.filter-bottom').hidden=view==='search';if(view==='attendance'){renderClassTabs();if(state.ready)await loadSheet()}else if(view==='calendar'&&state.ready)await calendar.enter();else if(view==='search'&&state.ready&&$('#searchInput').value.trim())await searchStudents();else if(view==='progress')await progress.enter();else if(view==='exam')await examSeating.enter();else if(view==='roster'){setSave('');await roster.enter()}}
async function openSetup(){if(!setupSQL)try{setupSQL=await (await fetch('connect.sql')).text()}catch{setupSQL='파일을 불러오지 못했어요. 페이지를 새로고침해주세요.'}modal(`<h2>${state.demo?'체험 모드로 보고 있어요':'Supabase 연결 마무리'}</h2><p>현재 연결 정보는 등록되어 있어요. 기존 DB의 사이트 접근 권한만 설정하면 돼요.</p><ol><li>아래 SQL 복사</li><li>Supabase의 SQL Editor에서 실행</li><li>이 화면에서 ‘실제 DB 다시 연결’ 선택</li></ol><p class="warning">선생님 기호만 선택해 함께 쓰는 방식이에요. 아래 SQL은 공개 키를 가진 방문자에게 출석부 조회·수정 권한을 허용해요. 관리자 비밀 키는 사용하지 않아요.</p><pre>${esc(setupSQL)}</pre><div class="actions"><button class="secondary" id="copySQL">연결 SQL 복사</button><button class="secondary" id="rosterUpdateShortcut">명단 불러오기 업데이트</button><button class="secondary" id="demoFromSetup">체험 모드</button><button class="primary" id="retryConnect">실제 DB 다시 연결</button><button class="text-btn" data-close>닫기</button></div>`);$('#copySQL').onclick=async()=>{try{await navigator.clipboard.writeText(setupSQL);toast('SQL을 복사했어요. Supabase SQL Editor에서 실행해주세요.')}catch{toast('자동 복사가 안 돼요. 위 SQL을 직접 선택해 복사해주세요.')}};$('#rosterUpdateShortcut').onclick=openRosterUpdate;$('#demoFromSetup').onclick=()=>{$('#dialog').close();state.demo=true;state.classId=null;init()};$('#retryConnect').onclick=()=>{$('#dialog').close();state.demo=false;state.classId=null;init()}}
$('#teacher').onchange=async e=>{state.teacher=e.target.value;localStorage.setItem('cnc-teacher',state.teacher);renderTeacher();state.classId=null;renderClassTabs();dailyNotice.show();await loadSheet()};$('#month').onchange=async e=>{if(!/^\d{4}-\d{2}$/.test(e.target.value)||e.target.value<'2026-12'){e.target.value=state.month;toast('2026년 12월 이후를 선택해주세요.');return}state.month=e.target.value;renderClassTabs();await loadSheet()};document.querySelectorAll('[data-day]').forEach(b=>b.onclick=async()=>{state.day=b.dataset.day;document.querySelectorAll('[data-day]').forEach(x=>x.classList.toggle('selected',x===b));state.classId=null;renderClassTabs();await loadSheet()});document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>switchView(b.dataset.view));$('#refreshBtn').onclick=()=>state.ready?loadSheet():init();$('#addBtn').onclick=openAdd;$('#deletedBtn').onclick=openDeleted;$('#importBtn').onclick=openRosterImport;$('#tableWrap').addEventListener('click',e=>{
  const button=e.target.closest('button[data-lesson]');
  if(!button||button.disabled||state.loading||state.pending||!state.sheet)return;
  manualDate=button.dataset.lesson;
  setLessonDate(manualDate);
  document.querySelectorAll('#tableWrap [data-lesson]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
  renderStats();setBusy();
});$('#bulkBtn').onclick=()=>{const date=selectedDate;if(!date)return;if(closed(date)){toast('휴강일에는 출결을 입력할 수 없어요.');return;}modal(`<h2>전원 출석 처리</h2><p>${esc(date)}의 <strong>입력 가능한 빈칸만</strong> 출석으로 채울까요?<br>기존 결석·지각·조퇴는 그대로 유지해요.</p><div class="actions"><button class="secondary" data-close>취소</button><button class="primary" id="confirmBulk">빈칸 출석 처리</button></div>`);$('#confirmBulk').onclick=()=>{$('#dialog').close();mutate(()=>rpc('mark_all_present',{p_sheet_id:state.sheet.id,p_lesson_date:date,p_teacher_code:state.teacher}),n=>n?`${n}명의 빈칸을 출석 처리했어요`:'출석 처리할 빈칸이 없어요')}};$('#setupBtn').onclick=openSetup;$('#demoBtn').onclick=()=>{state.demo=true;state.classId=null;init()};$('#searchForm').onsubmit=searchStudents;
$('#dialog').addEventListener('cancel',e=>{if(state.pending)e.preventDefault()});
window.addEventListener('beforeunload',e=>{if(state.pending){e.preventDefault();e.returnValue=''}});
setInterval(async()=>{if(!state.ready||state.loading||state.pending||$('#dialog').open||document.hidden||rowOrdering.isDragging()||['INPUT','SELECT'].includes(document.activeElement?.tagName))return;if(state.view==='calendar'){await renderCalendar();return}if(state.view==='search'){if($('#searchInput').value.trim())await searchStudents();return}if(['progress','exam','roster'].includes(state.view))return;if(!state.sheet)return;const id=state.sheet.id;try{const [data,eventData]=await Promise.all([readSheetData(id),readClosures()]);const closureChanged=JSON.stringify(eventData)!==JSON.stringify(closureEvents);if(state.sheet?.id!==id||state.pending||state.loading)return;closureEvents=eventData;if(renderedToday!==today()||closureChanged||JSON.stringify(data.rows)!==JSON.stringify(state.rows)||JSON.stringify(data.records)!==JSON.stringify(state.records)){Object.assign(state,data);renderSheet();setSave(state.demo?'체험 기록 저장됨':'최신 기록 반영됨');if(state.view==='calendar')renderCalendar()}}catch{setSave('연결 확인 필요 · 새로 불러오기',true)}},15000);
const dailyNotice=createDailyNotice({getState:()=>state,readEvents:async date=>{if(state.demo){try{return JSON.parse(localStorage.getItem('cnc-demo-events')||'[]')}catch{return []}}return all(`academy_events?select=*&deleted_at=is.null&event_date=eq.${date}&order=id`)}});
const duties=createDuties({teacher:()=>state.teacher,modal});
const usageGuide=createUsageGuide({modal,isBusy:()=>state.pending>0,toast});
$('#usageGuide').onclick=usageGuide.open;
const roster=createRosterView({state,api});
const examSeating=createExamSeating({getState:()=>state,all,api,readDocuments:exportMonthDocuments,modal,toast});
const attendanceExport=createAttendanceExport({getState:()=>state,readDocuments:exportMonthDocuments,readEvents:readClosures,modal,toast,setBusy});
$('#exportAttendance').onclick=attendanceExport.open;
const deletedRows=createDeletedRows({getState:()=>state,readSheetData,restoreRow,mutate,rpc,modal,toast});
const rowOrdering=createRowOrdering({getState:()=>state,mutate,rpc,modal,toast});
const attendanceTools=createAttendanceTools({getState:()=>state,monthData,modal,toast,mutate,rpc});
const calendar=createCalendar({getState:()=>state,api,all,monthData,modal,toast,setSave,eventsChanged:async()=>{closureEvents=await readClosures()},changeMonth:month=>{state.month=month;$('#month').value=month}});
const progress=createProgress({getState:()=>state,api,all,modal,toast,setSave});
const sidebarToggle=$('#sidebarToggle');
const mobileMenuQuery=window.matchMedia('(max-width:800px)');
const menuStorageKey=()=>mobileMenuQuery.matches?'cnc-mobile-menu-collapsed':'cnc-sidebar-collapsed';
function setSidebarCollapsed(collapsed){document.body.classList.toggle('sidebar-collapsed',collapsed);sidebarToggle.setAttribute('aria-expanded',String(!collapsed));const label=collapsed?'메뉴 펼치기':'메뉴 접기';sidebarToggle.setAttribute('aria-label',label);sidebarToggle.title=label;try{localStorage.setItem(menuStorageKey(),String(collapsed))}catch{}}
function restoreMenu(){let collapsed=mobileMenuQuery.matches;try{const saved=localStorage.getItem(menuStorageKey());if(saved!==null)collapsed=saved==='true'}catch{}setSidebarCollapsed(collapsed)}
restoreMenu();mobileMenuQuery.addEventListener('change',restoreMenu);
sidebarToggle.onclick=()=>setSidebarCollapsed(!document.body.classList.contains('sidebar-collapsed'));
init().then(async()=>{try{if(await roster.claim())toast('이 기기를 명단 관리용으로 등록했어요.')}catch(e){toast(e.message)}});






