-- Execute no SQL Editor da Unieuro. Nao altera CRM, inscritos ou matriculados.
-- Esta area registra envios informados; nao envia WhatsApp nem e-mail.
begin;
create schema if not exists disparos_private;
revoke all on schema disparos_private from public,anon,authenticated;

create or replace function disparos_private.acesso() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users where id=auth.uid()
   and lower(email) in ('lucasctdebritto@gmail.com','diego.eger@unieuro.edu.br'))
$$;
create or replace function disparos_private.chave(v text) returns text
language sql immutable set search_path='' as $$
 select btrim(regexp_replace(translate(lower(coalesce(v,'')),'áàãâäéèêëíìîïóòõôöúùûüçñ','aaaaaeeeeiiiiooooouuuucn'),'[^a-z0-9]+',' ','g'))
$$;
create or replace function disparos_private.cpf(v text) returns text
language sql immutable set search_path='' as $$
 with n as (select regexp_replace(coalesce(v,''),'[^0-9]','','g') d)
 select case when coalesce(v,'') ~ '^[0-9.\-[:space:]]+$' and length(d) between 1 and 11
   and lpad(d,11,'0') !~ '^([0-9])\1{10}$' then lpad(d,11,'0') end from n
$$;
create or replace function disparos_private.dia(v text) returns date
language plpgsql immutable set search_path='' as $$
declare m text[];
begin
 if coalesce(v,'') ~ '^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$' then
   return (v::timestamptz at time zone 'America/Sao_Paulo')::date;
 end if;
 m:=regexp_match(v,'^(\d{4})-(\d{2})-(\d{2})($|[ T])');
 if m is not null then return make_date(m[1]::int,m[2]::int,m[3]::int); end if;
 m:=regexp_match(v,'^(\d{1,2})/(\d{1,2})/(\d{4})($|[ T])');
 if m is not null then return make_date(m[3]::int,m[2]::int,m[1]::int); end if;
 return null;
exception when others then return null;
end $$;

create or replace function disparos_private.telefone(v text) returns text
language plpgsql immutable set search_path='' as $$
declare d text;
begin
 if coalesce(v,'') !~ '^[+0-9().\-[:space:]]+$' then return null;end if;
 d:=regexp_replace(v,'[^0-9]','','g');
 if left(d,4)='0055' and length(d) in (14,15) then d:=substr(d,5);
 elsif left(d,2)='55' and length(d) in (12,13) then d:=substr(d,3);end if;
 return case when d ~ '^[1-9][0-9][2-9][0-9]{7,8}$' then d end;
end $$;

create table if not exists public.disparos_campanhas (
 id uuid primary key default gen_random_uuid(),nome text not null check(length(btrim(nome)) between 1 and 200),
 periodo text not null check(periodo in ('2024.1','2024.2','2025.1','2025.2','2026.1','2026.2','2027.1','2027.2')),
 canal text not null check(canal in ('whatsapp','email','outro')),
 criado_por uuid references auth.users(id) on delete set null,criado_em timestamptz not null default now()
);
alter table public.disparos_campanhas add column if not exists finalidade text not null default 'disparo' check(finalidade in ('base','disparo'));
create unique index if not exists disparos_base_periodo_idx on public.disparos_campanhas(periodo) where finalidade='base';
create table if not exists public.disparos_importacoes (
 id uuid primary key default gen_random_uuid(),campanha_id uuid not null references public.disparos_campanhas(id),
 chave text not null check(chave ~ '^[a-f0-9]{64}$'),arquivo text not null check(length(arquivo) between 1 and 255),
 criado_por uuid references auth.users(id) on delete set null,criado_em timestamptz not null default now(),unique(campanha_id,chave)
);
create table if not exists public.disparos_linhas (
 importacao_id uuid not null references public.disparos_importacoes(id),linha int not null check(linha between 2 and 20021),
 dados jsonb not null,criado_em timestamptz not null default now(),primary key(importacao_id,linha)
);
create table if not exists public.disparos_destinatarios (
 id uuid not null default gen_random_uuid(),campanha_id uuid not null references public.disparos_campanhas(id),cpf text check(cpf ~ '^[0-9]{11}$'),
 nome text,telefone text,curso text,campus text,mensagem text,versao text,
 grupo text not null default 'envio' check(grupo in ('envio','controle')),
 status text not null default 'planejado' check(status in ('planejado','enviado','entregue','lido','respondeu','falhou')),
 enviado_em timestamptz,entregue boolean,lido boolean,respondeu boolean,dados jsonb not null default '{}',
 arquivo text,linha int,atualizado_em timestamptz not null default clock_timestamp(),
 primary key(id),
 check(status not in ('enviado','entregue','lido','respondeu') or (enviado_em is not null and nullif(btrim(mensagem),'') is not null)),
 check(status not in ('planejado','falhou') or enviado_em is null),
 check(grupo<>'controle' or (status='planejado' and enviado_em is null)),
 check(greatest(length(nome),length(telefone),length(curso),length(campus),length(mensagem),length(versao))<=8000)
);
-- Tambem atualiza a primeira versao sem apagar destinatarios nem linhas importadas.
alter table public.disparos_destinatarios add column if not exists id uuid not null default gen_random_uuid();
alter table public.disparos_destinatarios drop constraint if exists disparos_destinatarios_pkey;
alter table public.disparos_destinatarios alter column cpf drop not null;
alter table public.disparos_destinatarios add column if not exists telefone_chave text generated always as (disparos_private.telefone(telefone)) stored;
alter table public.disparos_destinatarios add primary key(id);
alter table public.disparos_destinatarios drop constraint if exists disparos_destinatarios_identidade;
alter table public.disparos_destinatarios add constraint disparos_destinatarios_identidade check(cpf is not null or telefone_chave is not null);
create unique index if not exists disparos_destinatarios_campanha_cpf_idx on public.disparos_destinatarios(campanha_id,cpf) where cpf is not null;
create unique index if not exists disparos_destinatarios_campanha_tel_idx on public.disparos_destinatarios(campanha_id,telefone_chave) where cpf is null;
create index if not exists disparos_destinatarios_telefone_idx on public.disparos_destinatarios(telefone_chave) where telefone_chave is not null;
create index if not exists disparos_destinatarios_cpf_idx on public.disparos_destinatarios(cpf,enviado_em) where enviado_em is not null;
create index if not exists disparos_campanhas_periodo_idx on public.disparos_campanhas(periodo,criado_em desc,id);
alter table public.disparos_campanhas enable row level security;
alter table public.disparos_importacoes enable row level security;
alter table public.disparos_linhas enable row level security;
alter table public.disparos_destinatarios enable row level security;
revoke all on public.disparos_campanhas,public.disparos_importacoes,public.disparos_linhas,public.disparos_destinatarios from public,anon,authenticated;

create or replace function public.disparos_criar(p_nome text,p_periodo text,p_canal text) returns uuid
language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
 if not disparos_private.acesso() then raise exception 'Acesso restrito' using errcode='42501'; end if;
 insert into public.disparos_campanhas(nome,periodo,canal,criado_por) values(btrim(p_nome),p_periodo,p_canal,auth.uid()) returning id into result;
 return result;
end $$;

create or replace function disparos_private.aplicar(p_campanha uuid,r jsonb,p_arquivo text) returns void
language plpgsql set search_path='' as $$
declare c text;t text;s text;g text;instant timestamptz;old public.disparos_destinatarios;msg text;ver text;data jsonb;
 rank_old int;rank_new int;inserted int:=0;matches int;
begin
 c:=disparos_private.cpf(r->>'cpf');t:=disparos_private.telefone(r->>'telefone');s:=coalesce(r->>'status','planejado');g:=coalesce(r->>'grupo','envio');
 if nullif(btrim(r->>'cpf'),'') is not null and c is null then raise exception 'CPF preenchido invalido' using errcode='22023';end if;
 if s not in ('planejado','enviado','entregue','lido','respondeu','falhou') or g not in ('envio','controle') then
   raise exception 'Status ou grupo invalido na linha %',r->>'linha' using errcode='22023'; end if;
 if exists(select 1 from jsonb_each(r) e where e.key not in ('id','linha','cpf','nome','telefone','curso','campus','mensagem','versao','status','grupo','enviado_em','dados','entregue','lido','respondeu','atualizado_em','campanha_id')) then
   raise exception 'Coluna de importacao invalida' using errcode='22023';end if;
 if exists(select 1 from jsonb_each(r) e where e.key in ('cpf','nome','telefone','curso','campus','mensagem','versao','status','grupo','enviado_em')
   and (jsonb_typeof(e.value) not in ('string','null') or length(e.value#>>'{}')>8000)) then raise exception 'Valor de texto invalido' using errcode='22023';end if;
 if exists(select 1 from jsonb_each(r) e where e.key in ('entregue','lido','respondeu') and jsonb_typeof(e.value) not in ('boolean','null')) then raise exception 'Retorno invalido' using errcode='22023';end if;
 msg:=nullif(btrim(r->>'mensagem'),''); ver:=nullif(btrim(r->>'versao'),'');
 if nullif(r->>'enviado_em','') is not null then
   if (r->>'enviado_em') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$' then raise exception 'Informe data, hora e fuso do envio' using errcode='22023';end if;
   instant:=(r->>'enviado_em')::timestamptz;
   if instant>clock_timestamp() then raise exception 'Envio futuro deve permanecer planejado' using errcode='22023';end if;
 end if;
 if s in ('enviado','entregue','lido','respondeu') and (instant is null or msg is null) then raise exception 'Envio confirmado exige mensagem e data/hora' using errcode='22023';end if;
 if s in ('planejado','falhou') and instant is not null or g='controle' and s<>'planejado' then raise exception 'Grupo/status nao permite envio confirmado' using errcode='22023';end if;
 if s in ('planejado','falhou') and exists(select 1 from jsonb_each(r) e where e.key in ('entregue','lido','respondeu') and jsonb_typeof(e.value)<>'null') then
   raise exception 'Retornos exigem envio confirmado' using errcode='22023';end if;
 if exists(select 1 from public.disparos_campanhas where id=p_campanha and finalidade='base')
   and (s<>'planejado' or instant is not null or g<>'envio') then
   raise exception 'Base de publico nao registra envios. Use uma campanha de disparo.' using errcode='22023';end if;
 data:=coalesce(r->'dados','{}');
 if jsonb_typeof(data)<>'object' or octet_length(data::text)>16000 then raise exception 'Dados adicionais invalidos' using errcode='22023';end if;
 if data ? 'score' and nullif(data->>'score','') is not null then
   if (data->>'score') !~ '^\d+(\.\d+)?$' or (data->>'score')::numeric not between 0 and 100 then raise exception 'Score invalido' using errcode='22023';end if;
 end if;
 if ver is null then ver:=case when msg is null then 'Não definida' else 'Texto '||left(md5(msg),12) end;end if;
 perform pg_advisory_xact_lock(hashtextextended('disparos:'||p_campanha::text,0));
 if nullif(r->>'id','') is not null then
   select * into old from public.disparos_destinatarios where id=(r->>'id')::uuid and campanha_id=p_campanha for update;
   if not found then raise exception 'Destinatario nao encontrado' using errcode='22023';end if;
   if old.cpf is distinct from c then raise exception 'Identidade do destinatario preservada' using errcode='PT409';end if;
 else
   select * into old from public.disparos_destinatarios where campanha_id=p_campanha and cpf=c for update;
   if old.id is null and t is not null then
     select count(*) into matches from public.disparos_destinatarios where campanha_id=p_campanha and telefone_chave=t;
     if c is null and matches>1 then raise exception 'Telefone compartilhado: informe o CPF para distinguir a pessoa' using errcode='PT409';end if;
     if matches=1 then
       select * into old from public.disparos_destinatarios where campanha_id=p_campanha and telefone_chave=t and (c is null or cpf is null) for update;
     elsif c is not null and exists(select 1 from public.disparos_destinatarios where campanha_id=p_campanha and telefone_chave=t and cpf is null) then
       raise exception 'Telefone compartilhado com cadastro sem CPF. Revise os destinatarios.' using errcode='PT409';
     end if;
   end if;
 end if;
 if c is null and t is null and old.id is null then raise exception 'Informe CPF ou telefone valido com DDD' using errcode='22023';end if;
 if old.id is null then
   insert into public.disparos_destinatarios(campanha_id,cpf,telefone) values(p_campanha,c,t) returning * into old;inserted:=1;
 end if;
 if old.enviado_em is not null then
   if s='planejado' then
     if old.cpf is null and c is not null then
       update public.disparos_destinatarios set cpf=c,atualizado_em=clock_timestamp() where id=old.id;
     end if;
     return;
   end if;
   if old.enviado_em is distinct from instant or old.mensagem is distinct from msg or old.versao is distinct from ver or old.grupo is distinct from g then
     raise exception 'Envio ja confirmado: mensagem, versao, grupo e data sao preservados. Registre outra campanha para novo envio.' using errcode='PT409';end if;
 end if;
 if old.grupo='controle' and g<>'controle' and inserted=0 then raise exception 'Grupo de controle preservado. Registre outra campanha.' using errcode='PT409';end if;
 rank_old:=case old.status when 'respondeu' then 5 when 'lido' then 4 when 'entregue' then 3 when 'enviado' then 2 else 0 end;
 rank_new:=case s when 'respondeu' then 5 when 'lido' then 4 when 'entregue' then 3 when 'enviado' then 2 else 0 end;
 if old.enviado_em is not null and rank_new<rank_old then s:=old.status;end if;
 update public.disparos_destinatarios set
   cpf=coalesce(old.cpf,c),
   nome=case when old.enviado_em is not null then old.nome else coalesce(nullif(btrim(r->>'nome'),''),old.nome) end,
   telefone=case when old.enviado_em is not null then old.telefone else coalesce(t,old.telefone) end,
   curso=case when old.enviado_em is not null then old.curso else coalesce(nullif(btrim(r->>'curso'),''),old.curso) end,
   campus=case when old.enviado_em is not null then old.campus else coalesce(nullif(btrim(r->>'campus'),''),old.campus) end,
   mensagem=msg,versao=ver,grupo=g,status=s,enviado_em=instant,
   entregue=case when s in ('entregue','lido','respondeu') or (r->>'lido')::boolean or (r->>'respondeu')::boolean then true when r ? 'entregue' then (r->>'entregue')::boolean else old.entregue end,
   lido=case when s='lido' then true when r ? 'lido' then (r->>'lido')::boolean else old.lido end,
   respondeu=case when s='respondeu' then true when r ? 'respondeu' then (r->>'respondeu')::boolean else old.respondeu end,
   dados=case when old.enviado_em is not null then old.dados else old.dados||jsonb_strip_nulls(data) end,
   arquivo=coalesce(p_arquivo,old.arquivo),linha=coalesce((r->>'linha')::integer,old.linha),atualizado_em=clock_timestamp()
 where id=old.id;
end $$;

create or replace function public.disparos_importar(p_campanha uuid,p_chave text,p_arquivo text,p_linhas jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare batch uuid;r jsonb;fresh int;processed int:=0;
begin
 if not disparos_private.acesso() then raise exception 'Acesso restrito' using errcode='42501';end if;
 if not exists(select 1 from public.disparos_campanhas where id=p_campanha) then raise exception 'Campanha nao encontrada' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('disparos:'||p_campanha::text,0));
 if p_chave is null or p_chave !~ '^[a-f0-9]{64}$' or coalesce(length(p_arquivo),0) not between 1 and 255 or coalesce(jsonb_typeof(p_linhas),'')<>'array' then raise exception 'Arquivo invalido' using errcode='22023';end if;
 if jsonb_array_length(p_linhas) not between 1 and 250 then raise exception 'Lote deve ter de 1 a 250 linhas' using errcode='22023';end if;
 insert into public.disparos_importacoes(campanha_id,chave,arquivo,criado_por) values(p_campanha,p_chave,p_arquivo,auth.uid()) on conflict(campanha_id,chave) do nothing;
 select id into batch from public.disparos_importacoes where campanha_id=p_campanha and chave=p_chave;
 for r in select value from jsonb_array_elements(p_linhas) loop
   if jsonb_typeof(r)<>'object' or coalesce(r->>'linha','') !~ '^\d{1,5}$' or (r->>'linha')::int not between 2 and 20021 then raise exception 'Linha invalida' using errcode='22023';end if;
   insert into public.disparos_linhas(importacao_id,linha,dados) values(batch,(r->>'linha')::int,r) on conflict do nothing;
   get diagnostics fresh=row_count;
   if fresh>0 then perform disparos_private.aplicar(p_campanha,r,p_arquivo);processed:=processed+1;end if;
 end loop;
 return jsonb_build_object('processados',processed);
end $$;

create or replace function public.disparos_salvar_destinatario(p_dados jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare old public.disparos_destinatarios;c uuid;
begin
 if not disparos_private.acesso() then raise exception 'Acesso restrito' using errcode='42501';end if;
 c:=(p_dados->>'campanha_id')::uuid;
 if exists(select 1 from public.disparos_campanhas where id=c and finalidade='base') then
   raise exception 'Atualize a base por importacao. Envios pertencem as campanhas.' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('disparos:'||c::text,0));
 select * into old from public.disparos_destinatarios where campanha_id=c and
   case when nullif(p_dados->>'id','') is not null then id=(p_dados->>'id')::uuid
     else cpf=disparos_private.cpf(p_dados->>'cpf') end for update;
 if not found then raise exception 'Destinatario nao encontrado' using errcode='22023';end if;
 if nullif(p_dados->>'atualizado_em','')::timestamptz is distinct from old.atualizado_em then raise exception 'Registro atualizado por outra pessoa. Recarregue a lista.' using errcode='PT409';end if;
 perform disparos_private.aplicar(c,p_dados,null);
end $$;

create or replace function public.disparos_base_abrir(p_periodo text) returns uuid
language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
 if not disparos_private.acesso() then raise exception 'Acesso restrito' using errcode='42501';end if;
 if p_periodo is null or p_periodo not in ('2024.1','2024.2','2025.1','2025.2','2026.1','2026.2','2027.1','2027.2') then
   raise exception 'Periodo invalido' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('disparos-base:'||p_periodo,0));
 insert into public.disparos_campanhas(nome,periodo,canal,finalidade,criado_por)
   values('Base de publico',p_periodo,'outro','base',auth.uid()) on conflict(periodo) where finalidade='base' do nothing;
 select id into result from public.disparos_campanhas where periodo=p_periodo and finalidade='base';
 return result;
end $$;

create or replace function public.disparos_base_listar(p_periodo text,p_pagina int default 0,p_busca text default '') returns jsonb
language plpgsql security definer set search_path='' as $$
declare base uuid;result jsonb;
begin
 if not disparos_private.acesso() then raise exception 'Acesso restrito' using errcode='42501';end if;
 if p_periodo is null or p_periodo not in ('2024.1','2024.2','2025.1','2025.2','2026.1','2026.2','2027.1','2027.2')
   or p_pagina is null or p_pagina not between 0 and 100000 or length(p_busca)>200 then
   raise exception 'Filtro invalido' using errcode='22023';end if;
 select id into base from public.disparos_campanhas where periodo=p_periodo and finalidade='base';
 with audience as materialized (
   select * from public.disparos_destinatarios where campanha_id=base
 ), filtered as materialized (
   select * from audience where coalesce(p_busca,'')='' or
     position(disparos_private.chave(p_busca) in disparos_private.chave(concat_ws(' ',nome,cpf,telefone,curso,campus,dados->>'onda')))>0
 ), details as (
   select * from filtered order by nome nulls last,id limit 50 offset p_pagina*50
 ) select jsonb_build_object('base_id',base,'periodo',p_periodo,'consultado_em',clock_timestamp(),
   'total',(select count(*) from audience),'sem_cpf',(select count(*) from audience where cpf is null),
   'sem_telefone',(select count(*) from audience where telefone_chave is null),
   'total_linhas',(select count(*) from filtered),'pagina',p_pagina,
   'linhas',coalesce((select jsonb_agg(to_jsonb(d) order by nome nulls last,id) from details d),'[]')) into result;
 return result;
end $$;

create or replace function disparos_private.metricas(items jsonb,missing_reg boolean,missing_mat boolean) returns jsonb
language sql set search_path='' as $$
 select jsonb_build_object(
 'total',count(*),'planejados',count(*) filter(where r->>'status'='planejado' and r->>'grupo'='envio'),
 'controle',count(*) filter(where r->>'grupo'='controle'),'falhos',count(*) filter(where r->>'status'='falhou'),
 'enviados',count(*) filter(where (r->>'envio_valido')::boolean),
 'entregues',count(*) filter(where (r->>'envio_valido')::boolean and (r->>'entregue')::boolean),
 'lidos',count(*) filter(where (r->>'envio_valido')::boolean and (r->>'lido')::boolean),
 'respostas',count(*) filter(where (r->>'envio_valido')::boolean and (r->>'respondeu')::boolean),
 'retornos_informados',count(*) filter(where (r->>'envio_valido')::boolean and r->>'respondeu' is not null),
 'ja_inscritos',count(*) filter(where r->>'inscricao_status'='antes'),'ja_matriculados',count(*) filter(where r->>'matricula_status'='antes'),
 'mesmo_dia_inscricao',count(*) filter(where r->>'inscricao_status'='mesmo_dia'),'mesmo_dia_matricula',count(*) filter(where r->>'matricula_status'='mesmo_dia'),
 'pendentes_inscricao',count(*) filter(where r->>'inscricao_status'='pendente'),'pendentes_matricula',count(*) filter(where r->>'matricula_status'='pendente'),
 'elegiveis_inscricao',count(*) filter(where r->>'inscricao_status' in ('posterior','nao_localizado','fora_janela')),
 'elegiveis_matricula',count(*) filter(where r->>'matricula_status' in ('posterior','nao_localizado','fora_janela')),
 'inscritos',case when missing_reg then null else count(*) filter(where r->>'inscricao_status'='posterior') end,
 'matriculados',case when missing_mat then null else count(*) filter(where r->>'matricula_status'='posterior') end,
 'janela_concluida',count(*) filter(where (r->>'envio_valido')::boolean and (r->>'janela_concluida')::boolean),
 'revisar_identificacao',count(*) filter(where r->>'identificacao_criterio'='ambiguo' or (r->>'cruzamento_duplicado')::boolean),
 'multiplos_disparos',count(*) filter(where (r->>'multiplos_disparos')::boolean))
 from jsonb_array_elements(coalesce(items,'[]')) r
$$;

create or replace function public.disparos_relatorio(p_periodo text default '2027.1',p_dias int default 30,
 p_corte date default (now() at time zone 'America/Sao_Paulo')::date,p_campanha uuid default null,p_pagina int default 0,p_busca text default '') returns jsonb
language plpgsql security definer set search_path='' set statement_timeout='20s' as $$
declare suffix text;tab text;kind text;source_sql text:='';missing jsonb:='[]';result jsonb;
begin
 if not disparos_private.acesso() then raise exception 'Acesso restrito' using errcode='42501';end if;
 if p_periodo is null or p_periodo not in ('2024.1','2024.2','2025.1','2025.2','2026.1','2026.2','2027.1','2027.2') or p_dias is null or p_dias not in (0,7,14,30,60,90)
   or p_pagina is null or p_pagina not between 0 and 100000 or length(p_busca)>200 or p_corte is null or p_corte>(now() at time zone 'America/Sao_Paulo')::date then raise exception 'Filtro invalido' using errcode='22023';end if;
 if p_campanha is not null and not exists(select 1 from public.disparos_campanhas where id=p_campanha and periodo=p_periodo and finalidade='disparo') then raise exception 'Campanha fora do periodo' using errcode='22023';end if;
 suffix:=replace(p_periodo,'.','');
 foreach kind in array array['inscritos','matriculados'] loop
   tab:=kind||'_'||suffix;
   if to_regclass('public.'||tab) is null then missing:=missing||jsonb_build_array(kind);continue;end if;
   if source_sql<>'' then source_sql:=source_sql||' union all ';end if;
   source_sql:=source_sql||format($q$
    select %L::text kind,disparos_private.cpf(r->>'cpf') cpf,
      array_remove(array[disparos_private.telefone(r->>'telefone'),disparos_private.telefone(r->>'contato_principal'),
        disparos_private.telefone(r->>'contato_2'),disparos_private.telefone(r->>'celular')],null) phones,
      disparos_private.dia(r->>%L) dia,disparos_private.chave(r->>'contrato') contract,
      disparos_private.chave(r->>'tipo_aluno') student_type
    from (select to_jsonb(t) r from public.%I t) src
    where regexp_replace(coalesce(nullif(r->>%L,''),%L),'[^0-9]','','g')=%L
      and disparos_private.chave(coalesce(r->>'nivel_de_ensino',r->>'nivel_ensino')) !~ '(pos ?graduacao|extensao|mestrado|doutorado)'
      and disparos_private.chave(r->>'processo_seletivo') !~ '(pos ?graduacao|extensao|mestrado|doutorado)'
      and not (%L='inscritos' and coalesce(r->>'codcoligada','')='2' and ((%L='20242' and coalesce(r->>'codigo_do_processo','') in ('292','294')) or (%L='20251' and coalesce(r->>'codigo_do_processo','') in ('316','357'))))
   $q$,kind,case when kind='inscritos' then 'data_inscricao' else 'data_de_matricula' end,tab,
   case when kind='inscritos' then 'ano_semestre' else 'periodo_letivo' end,case when kind='inscritos' then suffix else '' end,suffix,kind,suffix,suffix);
 end loop;
 if source_sql='' then source_sql:='select null::text kind,null::text cpf,null::text[] phones,null::date dia,null::text contract,null::text student_type where false';end if;
 execute format($q$
 with raw as materialized (%s), regs as (
  select cpf,min(dia) dia,bool_or(dia is null) pendente from raw where kind='inscritos' and cpf is not null group by cpf
 ), mats as (
  select cpf,min(dia) dia,bool_or(dia is null) pendente from raw where kind='matriculados' and cpf is not null and contract in ('ativo','contrato ativo')
  group by cpf having bool_and(student_type='calouro')
 ), phone_tokens as (
  select phone,count(distinct cpf) candidates,min(cpf) cpf,bool_or(cpf is null) sem_cpf
  from (
   select cpf,phone from raw cross join lateral unnest(phones) phone
   union all
   select d.cpf,d.telefone_chave from public.disparos_destinatarios d join public.disparos_campanhas c on c.id=d.campanha_id
    where c.periodo=$3 and c.finalidade='base' and d.cpf is not null and d.telefone_chave is not null
  ) identity_tokens group by phone
 ), resolved as materialized (
  select d.*,case when d.cpf is not null then d.cpf when p.candidates=1 and not p.sem_cpf then p.cpf end cpf_cruzamento,
   case when d.cpf is not null then 'cpf' when p.candidates>1 or p.sem_cpf then 'ambiguo'
    when p.candidates=1 then 'telefone' else 'nao_localizado' end identificacao_criterio
  from public.disparos_destinatarios d join public.disparos_campanhas c on c.id=d.campanha_id
  left join phone_tokens p on p.phone=d.telefone_chave where c.periodo=$3 and c.finalidade='disparo'
 ), exposures as materialized (
  select coalesce('cpf:'||cpf_cruzamento,'tel:'||telefone_chave) token,count(distinct campanha_id) campanhas
  from resolved where enviado_em is not null and (enviado_em at time zone 'America/Sao_Paulo')::date<=$1
  group by coalesce('cpf:'||cpf_cruzamento,'tel:'||telefone_chave)
 ), repeated_tokens as (
  select coalesce(jsonb_object_agg(token,true) filter(where campanhas>1),'{}') tokens from exposures
 ), ranked as (
  select d.*,cpf_cruzamento is not null and row_number() over(partition by campanha_id,cpf_cruzamento
    order by (enviado_em is not null and (enviado_em at time zone 'America/Sao_Paulo')::date<=$1) desc,enviado_em,id)>1 cruzamento_duplicado
  from resolved d
 ), prepared as (
  select d.*,c.nome campanha,c.canal,(d.enviado_em at time zone 'America/Sao_Paulo')::date envio_dia,
   d.grupo='envio' and d.enviado_em is not null and (d.enviado_em at time zone 'America/Sao_Paulo')::date<=$1 envio_valido,
   r.dia inscricao_dia,m.dia matricula_dia,
   coalesce(r.pendente,false) or identificacao_criterio='ambiguo' or cruzamento_duplicado reg_pendente,
   coalesce(m.pendente,false) or identificacao_criterio='ambiguo' or cruzamento_duplicado mat_pendente,
   case when $2=0 then $1 else least($1,(d.enviado_em at time zone 'America/Sao_Paulo')::date+$2) end fim_janela,
   $2<>0 and (d.enviado_em at time zone 'America/Sao_Paulo')::date+$2<=$1 janela_concluida,
   e.tokens ? coalesce('cpf:'||d.cpf_cruzamento,'tel:'||d.telefone_chave) multiplos_disparos
  from ranked d join public.disparos_campanhas c on c.id=d.campanha_id
  left join regs r on r.cpf=d.cpf_cruzamento left join mats m on m.cpf=d.cpf_cruzamento
  cross join repeated_tokens e
 ), classified as materialized (
  select p.*,
   case when grupo='controle' then 'controle' when not envio_valido then 'nao_enviado' when $4 ? 'inscritos' or reg_pendente then 'pendente'
    when inscricao_dia is null then 'nao_localizado' when inscricao_dia<envio_dia then 'antes' when inscricao_dia=envio_dia then 'mesmo_dia'
    when inscricao_dia>fim_janela then 'fora_janela' else 'posterior' end inscricao_status,
   case when grupo='controle' then 'controle' when not envio_valido then 'nao_enviado' when $4 ? 'matriculados' or mat_pendente then 'pendente'
    when matricula_dia is null then 'nao_localizado' when matricula_dia<envio_dia then 'antes' when matricula_dia=envio_dia then 'mesmo_dia'
    when matricula_dia>fim_janela then 'fora_janela' else 'posterior' end matricula_status
  from prepared p
 ), campaign_stats as (
  select c.id,c.nome,c.periodo,c.canal,c.criado_em,disparos_private.metricas(
    coalesce(jsonb_agg(to_jsonb(d)) filter(where d.id is not null),'[]'),$4 ? 'inscritos',$4 ? 'matriculados') metricas
  from public.disparos_campanhas c left join classified d on d.campanha_id=c.id where c.periodo=$3 and c.finalidade='disparo' group by c.id
 ), groups as (
  select campanha_id,min(campanha) campanha,min(canal) canal,coalesce(curso,'Não informado') curso,versao,coalesce(nullif(dados->>'tom',''),'Não classificado') tom,
   coalesce(to_jsonb((array_agg(distinct mensagem) filter(where mensagem is not null))[1:3]),'[]') textos,
   disparos_private.metricas(jsonb_agg(to_jsonb(d)),$4 ? 'inscritos',$4 ? 'matriculados') metricas
  from classified d where $5 is null or campanha_id=$5 group by campanha_id,curso,versao,coalesce(nullif(dados->>'tom',''),'Não classificado')
 ), filtered as materialized (
  select * from classified where campanha_id=$5 and (coalesce($7,'')='' or
   position(disparos_private.chave($7) in disparos_private.chave(concat_ws(' ',nome,cpf,telefone,curso,campus)))>0)
 ), details as (
  select * from filtered order by nome nulls last,id limit 50 offset $6*50
 ) select jsonb_build_object('periodo',$3,'corte',$1,'dias',$2,'consultado_em',clock_timestamp(),'fontes_ausentes',$4,
  'campanhas',coalesce((select jsonb_agg(to_jsonb(c) order by criado_em desc,id) from campaign_stats c),'[]'),
  'grupos',coalesce((select jsonb_agg(to_jsonb(g) order by campanha,curso,versao) from groups g),'[]'),
  'linhas',coalesce((select jsonb_agg(to_jsonb(d) order by nome nulls last,id) from details d),'[]'),
  'total_linhas',(select count(*) from filtered),'pagina',$6)
 $q$,source_sql) into result using p_corte,p_dias,p_periodo,missing,p_campanha,p_pagina,p_busca;
 return result;
end $$;

revoke all on all functions in schema disparos_private from public,anon,authenticated;
revoke all on function public.disparos_criar(text,text,text),public.disparos_importar(uuid,text,text,jsonb),
 public.disparos_salvar_destinatario(jsonb),public.disparos_relatorio(text,int,date,uuid,int,text),
 public.disparos_base_abrir(text),public.disparos_base_listar(text,int,text) from public,anon,authenticated;
grant execute on function public.disparos_criar(text,text,text),public.disparos_importar(uuid,text,text,jsonb),
 public.disparos_salvar_destinatario(jsonb),public.disparos_relatorio(text,int,date,uuid,int,text),
 public.disparos_base_abrir(text),public.disparos_base_listar(text,int,text) to authenticated;
commit;
