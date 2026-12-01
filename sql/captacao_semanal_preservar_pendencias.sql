-- Atualiza somente a selecao de compromissos. Nao move, duplica ou conclui tarefas.
-- Execute no projeto que ja recebeu captacao_inteligencia_semanal.sql.
begin;
create or replace function public.weekly_list() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.weekly_can_access() then raise exception 'Area exclusiva de Lucas' using errcode='42501'; end if;
 return jsonb_build_object('reports',(select coalesce(jsonb_agg(to_jsonb(r) order by created_at desc),'[]') from
  (select id,cutoff,week_start,created_at,generated_at,model,last_error from public.captacao_weekly_reports order by created_at desc limit 60) r),
  'actions',(select coalesce(jsonb_agg(to_jsonb(a) order by week_start desc,updated_at desc),'[]') from
   (select * from public.captacao_weekly_actions where status in ('planejada','andamento') or (status<>'cancelada' and outcome='pendente')
    union all
    select * from (select * from public.captacao_weekly_actions where status not in ('planejada','andamento') and (status='cancelada' or outcome<>'pendente')
      order by week_start desc,updated_at desc limit 300) recent_closed) a),
  'members',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'nome',nome,'alias','Equipe-'||substr(md5(id::text),1,8)) order by nome),'[]') from public.profiles where role in ('captacao','captacao_gerente') or id=auth.uid()));
end $$;

create or replace function public.weekly_ai_claim(p_id uuid,p_job uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r public.captacao_weekly_reports;
begin
 if not public.weekly_can_access() then raise exception 'Area exclusiva de Lucas' using errcode='42501'; end if;
 if p_job is null then raise exception 'Identificador obrigatorio'; end if;
 select * into r from public.captacao_weekly_reports where id=p_id for update;
 if not found then raise exception 'Fotografia nao encontrada'; end if;
 if r.analysis is not null then return jsonb_build_object('already_done',true,'report',to_jsonb(r)-'generation_job'); end if;
 if r.generation_started>now()-interval '5 minutes' then raise exception 'Analise em andamento. Atualize para conferir.' using errcode='PT409'; end if;
 if (select count(*) from public.captacao_weekly_ai_attempts where at>=now()-interval '24 hours')>=10 then raise exception 'Limite de dez tentativas em 24 horas atingido' using errcode='PT429'; end if;
 insert into public.captacao_weekly_ai_attempts(job,report_id) values(p_job,p_id);
 update public.captacao_weekly_reports set generation_job=p_job,generation_started=now(),last_error=null where id=p_id returning * into r;
 return jsonb_build_object('already_done',false,'report',to_jsonb(r)-'generation_job',
  'actions',(select coalesce(jsonb_agg(to_jsonb(a)),'[]') from (select * from public.captacao_weekly_actions
   where report_id<>p_id and week_start<=r.week_start and (week_start>=r.week_start-28 or status in ('planejada','andamento') or (status<>'cancelada' and outcome='pendente'))
   order by case when status in ('planejada','andamento') then 0 when status<>'cancelada' and outcome='pendente' then 1 else 2 end,due_date,week_start,id) a));
end $$;

revoke all on function public.weekly_list(),public.weekly_ai_claim(uuid,uuid) from public,anon;
grant execute on function public.weekly_list(),public.weekly_ai_claim(uuid,uuid) to authenticated;
commit;
