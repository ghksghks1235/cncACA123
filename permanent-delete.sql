-- 삭제한 행 영구 삭제 기능. 실행 자체로 학생·출결은 삭제하지 않습니다.
begin;

-- 휴강일의 정상 명단 출결은 계속 보호합니다.
-- 이미 삭제한 학생 행의 DELETE만 허용해 영구 삭제 시 정리할 수 있게 합니다.
create or replace function public.prevent_closed_attendance() returns trigger
language plpgsql set search_path=pg_catalog as $guard$
declare v_date date; v_row_id bigint; v_class_id bigint; v_deleted_at timestamptz;
begin
 if tg_op='DELETE' then v_date:=old.lesson_date;v_row_id:=old.row_id;
 else v_date:=new.lesson_date;v_row_id:=new.row_id;end if;
 perform pg_advisory_xact_lock(hashtextextended('cnc-closure:'||v_date::text,0));
 select s.class_id,r.deleted_at into v_class_id,v_deleted_at
 from public.attendance_rows r join public.attendance_sheets s on s.id=r.sheet_id
 where r.id=v_row_id;
 if tg_op='DELETE' and v_deleted_at is not null then return old;end if;
 if exists(select 1 from public.academy_events e
  where e.deleted_at is null and e.is_closure and e.event_date=v_date
  and (e.closure_all or v_class_id=any(e.closure_class_ids))) then
  raise exception '휴강일에는 출결을 변경할 수 없습니다. 일정의 휴강 설정을 먼저 해제해주세요.';
 end if;
 if tg_op='DELETE' then return old;end if;
 return new;
end $guard$;

create or replace function public.permanently_delete_attendance_row(
 p_sheet_id bigint,p_row_id bigint,p_deleted_at timestamptz,
 p_student_name text,p_record_count integer
)
returns integer language plpgsql set search_path=pg_catalog as $fn$
declare v_row public.attendance_rows%rowtype;v_count integer;
begin
 perform 1 from public.attendance_sheets where id=p_sheet_id for update;
 if not found then raise exception '출석부를 찾을 수 없어요.';end if;
 select * into v_row from public.attendance_rows where id=p_row_id for update;
 if not found then return 0;end if;
 if v_row.sheet_id is distinct from p_sheet_id then
  raise exception '해당 월 출석부의 학생 행이 아니에요.';
 end if;
 if v_row.deleted_at is null then
  raise exception '복구된 학생은 영구 삭제할 수 없어요. 삭제한 행 목록을 다시 확인해주세요.';
 end if;
 if v_row.deleted_at is distinct from p_deleted_at
  or v_row.student_name is distinct from p_student_name then
  raise exception '학생 정보가 변경됐어요. 삭제한 행 목록에서 다시 확인해주세요.';
 end if;
 perform 1 from public.attendance_records where row_id=p_row_id order by id for update;
 select count(*) into v_count from public.attendance_records where row_id=p_row_id;
 if p_record_count is distinct from v_count then
  raise exception '출결 건수가 변경됐어요. 삭제 내용을 다시 확인해주세요.';
 end if;
 delete from public.attendance_records where row_id=p_row_id;
 delete from public.attendance_rows where id=p_row_id and sheet_id=p_sheet_id;
 return 1;
end $fn$;

revoke execute on function public.prevent_closed_attendance() from public,anon,authenticated;
revoke all on function public.permanently_delete_attendance_row(bigint,bigint,timestamptz,text,integer) from public;
grant execute on function public.permanently_delete_attendance_row(bigint,bigint,timestamptz,text,integer) to anon;
notify pgrst,'reload schema';
commit;
