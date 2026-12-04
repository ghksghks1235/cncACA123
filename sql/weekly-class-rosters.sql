create schema if not exists cnc_roster_private;
revoke all on schema cnc_roster_private from public,anon,authenticated;
create table cnc_roster_private.devices (digest text primary key check(digest ~ '^[0-9a-f]{64}$'));
create table public.weekly_class_rosters (
 category text not null check(category in ('regular','saturday')), week_start date not null check(extract(isodow from week_start)=1),
 sheet_name text not null, snapshot jsonb not null, updated_at timestamptz not null default now(), primary key(category,week_start));
alter table public.weekly_class_rosters enable row level security;
revoke all on public.weekly_class_rosters from public,anon,authenticated;
grant select on public.weekly_class_rosters to anon,authenticated;
create policy recent_rosters on public.weekly_class_rosters for select to anon,authenticated using
 (week_start between date_trunc('week',now() at time zone 'Asia/Seoul')::date-7 and date_trunc('week',now() at time zone 'Asia/Seoul')::date);
create function public.save_weekly_class_roster(p_device text,p_category text,p_week date,p_snapshot jsonb) returns void language plpgsql security definer set search_path='' as $$
declare monday date:=date_trunc('week',now() at time zone 'Asia/Seoul')::date;
begin
 if p_device is null or not exists(select 1 from cnc_roster_private.devices where digest=encode(sha256(convert_to(p_device,'UTF8')),'hex')) then raise exception '이 기기의 명단 관리 권한을 먼저 등록해주세요.'; end if;
 if p_week not in (monday,monday-7) then raise exception '이번 주 또는 지난주만 수정할 수 있어요.'; end if;
 if jsonb_typeof(p_snapshot->'cells') is distinct from 'array' or octet_length(p_snapshot::text)>5000000 then raise exception '시트 형식을 확인해주세요.'; end if;
 insert into public.weekly_class_rosters(category,week_start,sheet_name,snapshot) values(p_category,p_week,p_snapshot->>'sheet',p_snapshot)
 on conflict(category,week_start) do update set sheet_name=excluded.sheet_name,snapshot=excluded.snapshot,updated_at=now();
end $$;
revoke all on function public.save_weekly_class_roster(text,text,date,jsonb) from public;
grant execute on function public.save_weekly_class_roster(text,text,date,jsonb) to anon,authenticated;
create extension if not exists pg_cron;
select cron.schedule('cnc-purge-old-weekly-rosters','0 15 * * 0',$cron$delete from public.weekly_class_rosters where week_start < date_trunc('week',now() at time zone 'Asia/Seoul')::date-7$cron$);
create table cnc_roster_private.invites(digest text primary key, expires_at timestamptz not null);
create function public.claim_roster_device(p_invite text,p_device text) returns void language plpgsql security definer set search_path='' as $$
begin
 if p_device is null or p_device !~ '^[a-f0-9]{64}$' then raise exception '기기 키를 확인해주세요.'; end if;
 delete from cnc_roster_private.invites where digest=encode(sha256(convert_to(p_invite,'UTF8')),'hex') and expires_at>now();
 if not found then raise exception '이미 사용했거나 만료된 등록 링크예요.'; end if;
 insert into cnc_roster_private.devices values(encode(sha256(convert_to(p_device,'UTF8')),'hex')) on conflict do nothing;
end $$;
revoke all on function public.claim_roster_device(text,text) from public;
grant execute on function public.claim_roster_device(text,text) to anon,authenticated;