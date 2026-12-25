-- 判定用の数値の保存先(公式サイトと同じSupabaseプロジェクト)
-- 2026-12-25 代表者の承認を得て本番適用済み(migration bpm_check_reports)。
-- 取り消し:
--   select cron.unschedule('bpm-check-reports-cleanup');
--   drop function public.submit_bpm_report(uuid, jsonb, jsonb); drop table private.bpm_check_reports;
create table private.bpm_check_reports (
  id uuid primary key,
  created_at timestamptz not null default now(),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 16000),
  truth jsonb check (truth is null or (jsonb_typeof(truth) = 'object' and octet_length(truth::text) <= 200))
);
comment on table private.bpm_check_reports is 'VOCALINK BPM CHECK: 同意した利用者の判定用の数値。音声、曲名、IPアドレスは入れない。90日で削除';
create index bpm_check_reports_created_idx on private.bpm_check_reports (created_at);
alter table private.bpm_check_reports enable row level security;
revoke all on table private.bpm_check_reports from public, anon, authenticated;

create function public.submit_bpm_report(p_id uuid, p_data jsonb, p_truth jsonb default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_id is null or p_data is null or jsonb_typeof(p_data) <> 'object' or not (p_data ? 'version')
     or p_data ?| array['song', 'name', 'fileName'] then
    raise exception 'invalid report' using errcode = '22023';
  end if;
  -- 同じ解析に正解だけを後から足せる。idは推測できない乱数
  update private.bpm_check_reports set truth = coalesce(p_truth, truth)
    where id = p_id and created_at > now() - interval '1 day';
  if found then return; end if;
  if (select count(*) from private.bpm_check_reports where created_at > now() - interval '1 hour') >= 500
     or (select count(*) from private.bpm_check_reports) >= 50000 then
    raise exception 'too many reports' using errcode = '54000';
  end if;
  insert into private.bpm_check_reports (id, data, truth) values (p_id, p_data, p_truth) on conflict (id) do nothing;
end;
$$;
revoke all on function public.submit_bpm_report(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.submit_bpm_report(uuid, jsonb, jsonb) to anon;

select cron.schedule('bpm-check-reports-cleanup', '17 18 * * *',
  $$delete from private.bpm_check_reports where created_at < now() - interval '90 days'$$);
