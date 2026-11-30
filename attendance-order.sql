-- 학생 순서 저장 기능. 실행만으로 명단·출결을 변경하지 않습니다.
begin;
create or replace function public.reorder_attendance_rows(
 p_sheet_id bigint, p_row_ids bigint[], p_expected_ids bigint[]
)
returns integer language plpgsql set search_path=pg_catalog as $fn$
declare
 v_current bigint[];
 v_total integer;
 v_max bigint;
begin
 -- 같은 출석부의 순서 변경·명단 교체를 직렬화합니다.
 perform 1 from public.attendance_sheets where id=p_sheet_id for update;
 if not found then raise exception '출석부를 찾을 수 없어요.'; end if;
 perform 1 from public.attendance_rows where sheet_id=p_sheet_id order by id for update;
 select coalesce(array_agg(id order by position,id),array[]::bigint[])
 into v_current from public.attendance_rows
 where sheet_id=p_sheet_id and deleted_at is null;
 if p_expected_ids is distinct from v_current then
  raise exception '다른 화면에서 명단이나 순서가 바뀌었어요. 새로 불러온 명단에서 다시 이동해주세요.';
 end if;
 if p_row_ids is null or cardinality(p_row_ids)<>cardinality(v_current)
  or exists(select 1 from unnest(p_row_ids) as u(id) where id is null)
  or (select count(distinct id) from unnest(p_row_ids) as u(id))<>cardinality(v_current)
  or not(p_row_ids @> v_current and p_row_ids <@ v_current) then
  raise exception '학생이 중복되거나 누락되었어요. 명단을 다시 불러와주세요.';
 end if;
 if p_row_ids=v_current then return cardinality(v_current);end if;
 select count(*),coalesce(max(position),0) into v_total,v_max
 from public.attendance_rows where sheet_id=p_sheet_id;
 if v_max+v_total>2147483647 then raise exception '정렬 번호 범위를 확인해주세요.';end if;
 -- 양수 임시 번호를 사용해 (sheet_id,position) UNIQUE 제약과도 호환합니다.
 -- 삭제한 행은 뒤에 보관하므로 복구 시 현재 명단의 마지막에 표시됩니다.
 with numbered as (
  select id,v_max+row_number() over(order by position,id) as pos
  from public.attendance_rows where sheet_id=p_sheet_id
 )
 update public.attendance_rows r set position=n.pos::integer
 from numbered n where r.id=n.id;
 with ordered as (
  select u.id,u.ordinality as pos from unnest(p_row_ids) with ordinality as u(id,ordinality)
  union all
  select id,cardinality(p_row_ids)+row_number() over(order by position,id)
  from public.attendance_rows where sheet_id=p_sheet_id and deleted_at is not null
 )
 update public.attendance_rows r set position=o.pos::integer
 from ordered o where r.id=o.id;
 return cardinality(v_current);
end $fn$;
revoke all on function public.reorder_attendance_rows(bigint,bigint[],bigint[]) from public;
grant execute on function public.reorder_attendance_rows(bigint,bigint[],bigint[]) to anon;
notify pgrst,'reload schema';
commit;
