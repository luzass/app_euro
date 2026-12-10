-- Separa situacao no processo de nivel comercial. Nao apaga nem migra historicos.
-- Execute antes de publicar a interface nova. Rotinas e cadencias antigas continuam validas.
begin;

-- Identidade provisoria real: NULL, nunca CPF inventado. A unicidade de CPFs continua.
alter table public.crm_kanban_contacts alter column cpf drop not null;

create or replace function public.crm_kanban_phone_key(p text) returns text
language sql immutable set search_path='' as $$
  select case when length(d) in (12,13) and left(d,2)='55' then substring(d from 3) else d end
  from (select regexp_replace(coalesce(p,''),'[^0-9]','','g') d) x
$$;
create index if not exists crm_kanban_contact_phone_lookup on public.crm_kanban_contacts(public.crm_kanban_phone_key(current_data->>'telefone'));
create index if not exists crm_kanban_contact_email_lookup on public.crm_kanban_contacts(lower(btrim(current_data->>'email')));
do $$ begin
  if not exists(select 1 from pg_constraint where conrelid='public.crm_kanban_contacts'::regclass and conname='crm_kanban_partial_identity_check') then
    alter table public.crm_kanban_contacts add constraint crm_kanban_partial_identity_check check(
      cpf is not null or coalesce(nullif(btrim(current_data->>'nome'),'') is not null
        and btrim(current_data->>'email') ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
        and public.crm_kanban_phone_key(current_data->>'telefone') ~ '^[0-9]{10,15}$',false));
  end if;
end $$;

create or replace function public.crm_kanban_link_partial(p_cpf text,p_name text,p_email text,p_phone text) returns uuid
language plpgsql security definer set search_path='' as $$
declare email_key text:=lower(btrim(coalesce(p_email,''))); phone_key text:=public.crm_kanban_phone_key(p_phone);
  candidate public.crm_kanban_contacts; candidates integer; identified uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_cpf,731));
  if phone_key<>'' then perform pg_advisory_xact_lock(hashtextextended('partial-phone:'||phone_key,732)); end if;
  if email_key<>'' then perform pg_advisory_xact_lock(hashtextextended('partial-email:'||email_key,732)); end if;
  select count(*) into candidates from public.crm_kanban_contacts c where c.cpf is null and
    ((phone_key<>'' and public.crm_kanban_phone_key(c.current_data->>'telefone')=phone_key) or (email_key<>'' and lower(btrim(c.current_data->>'email'))=email_key));
  if candidates=0 then return null; end if;
  if candidates<>1 then raise exception 'Cadastro parcial ambiguo. O gestor deve conferir os contatos antes de vincular o CPF.'; end if;
  select * into candidate from public.crm_kanban_contacts c where c.cpf is null and
    ((phone_key<>'' and public.crm_kanban_phone_key(c.current_data->>'telefone')=phone_key) or (email_key<>'' and lower(btrim(c.current_data->>'email'))=email_key)) for update;
  if phone_key='' or email_key='' or public.crm_kanban_phone_key(candidate.current_data->>'telefone')<>phone_key
    or lower(btrim(coalesce(candidate.current_data->>'email','')))<>email_key
    or public.crm_kanban_key(candidate.current_data->>'nome')<>public.crm_kanban_key(p_name) then
    raise exception 'Cadastro parcial com identificacao divergente. Confira nome, email e telefone; nao houve mesclagem.';
  end if;
  select id into identified from public.crm_kanban_contacts where cpf=p_cpf for update;
  if identified is not null then raise exception 'Este CPF e o cadastro parcial ja possuem fichas distintas. O gestor deve revisar sem apagar o historico.'; end if;
  update public.crm_kanban_contacts set cpf=p_cpf,version=version+1,updated_at=now() where id=candidate.id;
  insert into public.crm_kanban_events(contact_id,event_type,actor_id,payload) values(candidate.id,'identity_confirmed',auth.uid(),jsonb_build_object('basis','name_email_phone','previous_cpf',null));
  return candidate.id;
end $$;

create or replace function public.crm_kanban_create_partial(p_data jsonb,p_owner uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.crm_kanban_contacts; email_key text; phone_key text; candidates integer; v_owner uuid; k text; v jsonb;
begin
  if not public.crm_kanban_can_read(null) or auth.uid() is null then raise exception 'Acesso negado' using errcode='42501'; end if;
  perform public.crm_kanban_validate_data(p_data);
  for k,v in select * from jsonb_each(p_data) loop
    if k not in ('nome','email','telefone') and nullif(btrim(v#>>'{}'),'') is not null then raise exception 'Inscrito parcial exige somente nome, email e telefone, sem CPF'; end if;
  end loop;
  email_key:=lower(btrim(coalesce(p_data->>'email',''))); phone_key:=public.crm_kanban_phone_key(p_data->>'telefone');
  if nullif(btrim(p_data->>'nome'),'') is null or email_key !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' or phone_key !~ '^[0-9]{10,15}$' then raise exception 'Preencha nome, email e telefone validos para cadastrar um inscrito parcial'; end if;
  if not public.crm_kanban_manager() and p_owner is not null and p_owner<>auth.uid() then raise exception 'Vendedor nao pode atribuir outro responsavel' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('partial-phone:'||phone_key,732));
  perform pg_advisory_xact_lock(hashtextextended('partial-email:'||email_key,732));
  select count(*) into candidates from public.crm_kanban_contacts where public.crm_kanban_phone_key(current_data->>'telefone')=phone_key or lower(btrim(current_data->>'email'))=email_key;
  if candidates>0 then
    if candidates<>1 then raise exception 'Identificacao ambigua. Procure o gestor para revisar os contatos existentes.'; end if;
    select * into c from public.crm_kanban_contacts where public.crm_kanban_phone_key(current_data->>'telefone')=phone_key or lower(btrim(current_data->>'email'))=email_key for update;
    if public.crm_kanban_phone_key(c.current_data->>'telefone')<>phone_key or lower(btrim(coalesce(c.current_data->>'email','')))<>email_key
      or public.crm_kanban_key(c.current_data->>'nome')<>public.crm_kanban_key(p_data->>'nome') then raise exception 'Ha um contato com telefone ou email coincidente. O gestor deve revisar; nao foi criado outro atendimento.'; end if;
    if not public.crm_kanban_can_read(c.owner_id) then raise exception 'Este contato ja possui atendimento. Procure o gestor para conferir o responsavel.' using errcode='42501'; end if;
    -- A repeticao nao rebaixa inscricao, nao muda vendedor e nao apaga dados mais completos.
    insert into public.crm_kanban_events(contact_id,event_type,actor_id,payload) values(c.id,'manual_registration',auth.uid(),jsonb_build_object('source','manual','partial_duplicate',true));
    return to_jsonb(c);
  end if;
  v_owner:=case when public.crm_kanban_manager() then p_owner else auth.uid() end;
  if v_owner is not null and not exists(select 1 from public.profiles where id=v_owner and role='captacao') then raise exception 'Responsavel nao habilitado'; end if;
  insert into public.crm_kanban_contacts(cpf,manual_data,owner_id) values(null,jsonb_build_object('nome',btrim(p_data->>'nome'),'email',btrim(p_data->>'email'),'telefone',btrim(p_data->>'telefone'),'process_stage','inscrito_parcial'),v_owner) returning * into c;
  insert into public.crm_kanban_events(contact_id,event_type,actor_id,payload) values(c.id,'created',auth.uid(),jsonb_build_object('source','manual','stage',c.stage,'process_stage','inscrito_parcial'));
  return to_jsonb(c);
end $$;

create or replace function public.crm_kanban_identify_partial(p_id uuid,p_cpf text,p_data jsonb,p_version integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.crm_kanban_contacts; v_cpf text;
begin
  v_cpf:=public.crm_kanban_cpf(p_cpf);
  if v_cpf is null or length(regexp_replace(coalesce(p_cpf,''),'[^0-9]','','g'))<>11 then raise exception 'Informe um CPF valido com 11 digitos'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_cpf,731));
  select * into c from public.crm_kanban_contacts where id=p_id for update;
  if not found or not public.crm_kanban_can_read(c.owner_id) or not coalesce(public.crm_kanban_manager() or c.owner_id=auth.uid(),false) then raise exception 'Atendimento nao permitido' using errcode='42501'; end if;
  if c.cpf is not null then raise exception 'O contato ja possui CPF. Atualize a ficha.' using errcode='PT409'; end if;
  if p_version is null or p_version<>c.version then raise exception 'Contato atualizado. Reabra a ficha.' using errcode='PT409'; end if;
  if exists(select 1 from public.crm_kanban_contacts where cpf=v_cpf and id<>p_id) then raise exception 'CPF ja vinculado a outra ficha. O gestor deve revisar antes de unir atendimentos.'; end if;
  perform public.crm_kanban_validate_data(p_data);
  update public.crm_kanban_contacts set cpf=v_cpf where id=p_id;
  perform public.crm_kanban_save(p_id,jsonb_build_object('manual_data',p_data),p_version);
  insert into public.crm_kanban_events(contact_id,event_type,actor_id,payload) values(p_id,'identity_confirmed',auth.uid(),jsonb_build_object('basis','staff_confirmation','previous_cpf',null));
  select * into c from public.crm_kanban_contacts where id=p_id;
  return to_jsonb(c);
end $$;

create or replace function public.crm_kanban_validate_data(p jsonb) returns jsonb
language plpgsql immutable set search_path='' as $$
declare k text; v jsonb;
begin
  if jsonb_typeof(p)<>'object' then raise exception 'Dados do contato invalidos'; end if;
  for k,v in select * from jsonb_each(p) loop
    if k not in ('nome','telefone','curso','campus','turno','forma_ingresso','email','data_de_nascimento','bairro','cidade','estado','observacao','primeira_graduacao','via_ingresso_opcao','situacao_graduacao','ingressante_outra_ies','ies_origem','process_stage','interaction_level','interaction_status')
      or jsonb_typeof(v) not in ('string','null') or length(coalesce(v#>>'{}',''))>10000 then raise exception 'Campo nao permitido ou invalido: %',k; end if;
  end loop;
  if p ? 'nome' and coalesce(btrim(p->>'nome'),'')='' then raise exception 'Informe o nome'; end if;
  if p ? 'telefone' and coalesce(p->>'telefone','')<>'' and length(regexp_replace(p->>'telefone','[^0-9]','','g')) not between 10 and 15 then raise exception 'Telefone invalido'; end if;
  if coalesce(p->>'data_de_nascimento','')<>'' and public.crm_kanban_date(p->>'data_de_nascimento') is null then raise exception 'Nascimento invalido'; end if;
  if p ? 'ingressante_outra_ies' and coalesce(p->>'ingressante_outra_ies','') not in ('','Sim','Não') then raise exception 'Informe Sim, Nao ou deixe outra IES em branco'; end if;
  if length(coalesce(p->>'ies_origem',''))>200 then raise exception 'IES de origem deve ter ate 200 caracteres'; end if;
  if p ? 'process_stage' and coalesce(p->>'process_stage','') not in ('','leads_spike','inscrito_parcial','inscrito','em_avaliacao','pre_matriculado','matriculado') then raise exception 'Situacao no processo invalida'; end if;
  if p ? 'interaction_level' and coalesce(p->>'interaction_level','') not in ('','abordagem','negociacao','fechamento') then raise exception 'Nivel de atendimento invalido'; end if;
  if p ? 'interaction_status' and coalesce(p->>'interaction_status','') not in ('','never','stopped','invalid') then raise exception 'Situacao da interacao invalida'; end if;
  return p;
end $$;

create or replace function public.crm_kanban_journey_guard() returns trigger
language plpgsql set search_path='' as $$
declare previous jsonb:='{}'; level text;
begin
  if tg_op='UPDATE' then previous:=old.manual_data; end if;
  if tg_op='INSERT' and nullif(new.manual_data->>'interaction_level','') is null then
    new.manual_data:=new.manual_data||jsonb_build_object('interaction_level','abordagem');
  end if;
  level:=nullif(new.manual_data->>'interaction_level','');
  if tg_op='UPDATE' and old.loss_data is not null and
    (new.manual_data->'process_stage' is distinct from previous->'process_stage' or
     new.manual_data->'interaction_level' is distinct from previous->'interaction_level' or
     new.manual_data->'interaction_status' is distinct from previous->'interaction_status') then
    raise exception 'Reabra o atendimento antes de alterar sua jornada';
  end if;
  if new.manual_data->>'process_stage'='matriculado' and not new.official_enrollment then
    raise exception 'Matricula precisa estar confirmada na base oficial';
  end if;
  if new.has_inscription and new.manual_data->>'process_stage'='inscrito_parcial' then
    new.manual_data:=new.manual_data-'process_stage';
  end if;
  -- A inscricao concluida confirmada na origem supera o cadastro parcial anterior.
  if tg_op='UPDATE' and ((new.has_inscription and not old.has_inscription) or new.official_enrollment is distinct from old.official_enrollment
    or new.stage is distinct from old.stage and new.stage in ('inscrito','vestibular','aguardando_matricula','matriculado')) then
    new.manual_data:=new.manual_data-'process_stage';
  end if;
  if new.manual_data->'interaction_level' is distinct from previous->'interaction_level' then
    if level is null then new.manual_data:=new.manual_data-'interaction_entered_at';
    else
      new.manual_data:=new.manual_data||jsonb_build_object('interaction_entered_at',
        case when tg_op='UPDATE' and nullif(previous->>'interaction_level','') is null and old.stage=level then old.stage_entered_at else now() end);
    end if;
  end if;
  return new;
end $$;
drop trigger if exists crm_kanban_journey_guard on public.crm_kanban_contacts;
create trigger crm_kanban_journey_guard before insert or update on public.crm_kanban_contacts
for each row execute function public.crm_kanban_journey_guard();

create or replace function public.crm_kanban_journey_audit() returns trigger
language plpgsql set search_path='' as $$
begin
  if jsonb_build_array(new.manual_data->'process_stage',new.manual_data->'interaction_level',new.manual_data->'interaction_status')
    is distinct from jsonb_build_array(old.manual_data->'process_stage',old.manual_data->'interaction_level',old.manual_data->'interaction_status') then
    insert into public.crm_kanban_events(contact_id,event_type,actor_id,payload) values(new.id,'journey',auth.uid(),jsonb_build_object(
      'process_from',old.current_data->'process_stage','process_to',new.current_data->'process_stage',
      'level_from',old.current_data->'interaction_level','level_to',new.current_data->'interaction_level',
      'status_from',old.current_data->'interaction_status','status_to',new.current_data->'interaction_status'));
  end if;
  return new;
end $$;
drop trigger if exists crm_kanban_journey_audit on public.crm_kanban_contacts;
create trigger crm_kanban_journey_audit after update on public.crm_kanban_contacts
for each row execute function public.crm_kanban_journey_audit();

create or replace function public.crm_kanban_activity_v3(p_contact uuid,p_note text,p_channel text,p_occurred timestamptz,
  p_activity uuid default null,p_direction text default 'outbound',p_code text default null,p_anchor timestamptz default null) returns uuid
language plpgsql security definer set search_path='' as $$
declare c public.crm_kanban_contacts; level text; anchor_at timestamptz; prefix text; task_key text; allowed_codes text[]; activity_id uuid;
begin
  select * into c from public.crm_kanban_contacts where id=p_contact for update;
  if not found or not public.crm_kanban_can_read(c.owner_id) or not coalesce(public.crm_kanban_manager() or c.owner_id=auth.uid(),false) then raise exception 'Atendimento nao permitido' using errcode='42501'; end if;
  level:=nullif(c.current_data->>'interaction_level','');
  if level is null then return public.crm_kanban_activity_v2(p_contact,p_note,p_channel,p_occurred,p_activity,p_direction,p_code,p_anchor); end if;
  anchor_at:=(c.current_data->>'interaction_entered_at')::timestamptz;
  if anchor_at is null or level not in ('abordagem','negociacao','fechamento') then raise exception 'Nivel de atendimento invalido'; end if;
  prefix:=level||':'||floor(extract(epoch from anchor_at)*1000)::bigint::text;
  if p_code is not null then
    allowed_codes:=case level when 'abordagem' then array['A1','A2','A3'] when 'negociacao' then array['N1','N2','N3'] when 'fechamento' then array['F1'] else '{}'::text[] end;
    if p_anchor is distinct from anchor_at or p_direction<>'outbound' or p_activity is not null or not(p_code=any(allowed_codes)) then
      raise exception 'Cadencia desatualizada. Confira o nivel atual do atendimento.' using errcode='PT409'; end if;
    if p_occurred>=anchor_at then
      task_key:='cadence:'||prefix||':'||p_code;
      if c.checklist->>('cadence-paused:'||prefix)='true' then raise exception 'Cadencia pausada apos resposta do candidato'; end if;
      if c.checklist->>task_key='true' then raise exception 'Esta cadencia ja foi registrada'; end if;
    end if;
  end if;
  -- A rotina consolidada conserva validacoes, autoria, historico, relogios e retornos.
  activity_id:=public.crm_kanban_activity_v2(p_contact,p_note,p_channel,p_occurred,p_activity,p_direction,null,null);
  if task_key is not null then
    update public.crm_kanban_contacts set checklist=checklist||jsonb_build_object(task_key,true) where id=p_contact;
    insert into public.crm_kanban_events(contact_id,event_type,actor_id,payload) values(p_contact,'cadence_completed',auth.uid(),
      jsonb_build_object('code',p_code,'stage',level,'activity_id',activity_id,'occurred_at',p_occurred));
  elsif p_direction='inbound' and p_occurred>=anchor_at then
    update public.crm_kanban_contacts set checklist=checklist||jsonb_build_object('cadence-paused:'||prefix,true),
      manual_data=manual_data||jsonb_build_object('interaction_status','') where id=p_contact;
  elsif p_code is not null and p_occurred<anchor_at then
    insert into public.crm_kanban_events(contact_id,event_type,actor_id,payload) values(p_contact,'cadence_retroactive',auth.uid(),
      jsonb_build_object('code',p_code,'anchor',anchor_at,'activity_id',activity_id,'occurred_at',p_occurred));
  end if;
  return activity_id;
end $$;

create or replace function public.crm_kanban_resume_cadence_v3(p_id uuid,p_version integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.crm_kanban_contacts; level text; anchor_at timestamptz; pause_key text;
begin
  select * into c from public.crm_kanban_contacts where id=p_id for update;
  if not found or not public.crm_kanban_can_read(c.owner_id) or not coalesce(public.crm_kanban_manager() or c.owner_id=auth.uid(),false) then raise exception 'Atendimento nao permitido' using errcode='42501'; end if;
  if p_version is null or p_version<>c.version then raise exception 'Contato atualizado. Reabra a ficha.' using errcode='PT409'; end if;
  level:=nullif(c.current_data->>'interaction_level','');
  if level is null then return public.crm_kanban_resume_cadence(p_id,p_version); end if;
  anchor_at:=(c.current_data->>'interaction_entered_at')::timestamptz;
  if anchor_at is null or level not in ('abordagem','negociacao','fechamento') then raise exception 'Nivel de atendimento invalido'; end if;
  pause_key:='cadence-paused:'||level||':'||floor(extract(epoch from anchor_at)*1000)::bigint::text;
  update public.crm_kanban_contacts set checklist=checklist-pause_key,version=version+1,updated_at=now() where id=p_id returning * into c;
  insert into public.crm_kanban_events(contact_id,event_type,actor_id,payload) values(p_id,'cadence_resumed',auth.uid(),jsonb_build_object('stage',level));
  return to_jsonb(c);
end $$;

-- Preserva o corpo instalado (incluindo otimizacoes/hotfixes), inserindo apenas a
-- conciliacao antes da busca pelo CPF. Mudanca inesperada interrompe a instalacao.
do $$
declare definition text; marker text; addition text;
begin
  definition:=pg_get_functiondef('public.crm_kanban_import(text,text,jsonb,date,boolean)'::regprocedure);
  if position('perform public.crm_kanban_link_partial(' in definition)=0 then
    marker:='  select * into person from public.crm_kanban_contacts where cpf=v_cpf for update;';
    if (length(definition)-length(replace(definition,marker,'')))/length(marker)<>1 then raise exception 'Importacao mudou. Revise a conciliacao dos parciais antes de instalar.'; end if;
    addition:='  perform public.crm_kanban_link_partial(v_cpf,public.crm_kanban_canonical(p_source,p_raw)->>''nome'',public.crm_kanban_canonical(p_source,p_raw)->>''email'',public.crm_kanban_canonical(p_source,p_raw)->>''telefone'');';
    execute replace(definition,marker,addition||chr(10)||marker);
  end if;
  definition:=pg_get_functiondef('public.crm_kanban_create(text,jsonb,uuid)'::regprocedure);
  if position('perform public.crm_kanban_link_partial(' in definition)=0 then
    marker:='  select * into c from public.crm_kanban_contacts where cpf=v_cpf for update;';
    if (length(definition)-length(replace(definition,marker,'')))/length(marker)<>1 then raise exception 'Cadastro mudou. Revise a conciliacao dos parciais antes de instalar.'; end if;
    addition:='  perform public.crm_kanban_link_partial(v_cpf,p_data->>''nome'',p_data->>''email'',p_data->>''telefone'');';
    execute replace(definition,marker,addition||chr(10)||marker);
  end if;
end $$;

revoke all on function public.crm_kanban_link_partial(text,text,text,text) from public,anon,authenticated;
revoke all on function public.crm_kanban_create_partial(jsonb,uuid),public.crm_kanban_identify_partial(uuid,text,jsonb,integer) from public,anon;
grant execute on function public.crm_kanban_create_partial(jsonb,uuid),public.crm_kanban_identify_partial(uuid,text,jsonb,integer) to authenticated;
revoke all on function public.crm_kanban_activity_v3(uuid,text,text,timestamptz,uuid,text,text,timestamptz) from public,anon;
revoke all on function public.crm_kanban_resume_cadence_v3(uuid,integer) from public,anon;
revoke all on function public.crm_kanban_journey_guard(),public.crm_kanban_journey_audit() from public,anon,authenticated;
grant execute on function public.crm_kanban_activity_v3(uuid,text,text,timestamptz,uuid,text,text,timestamptz),public.crm_kanban_resume_cadence_v3(uuid,integer) to authenticated;

notify pgrst,'reload schema';
commit;
