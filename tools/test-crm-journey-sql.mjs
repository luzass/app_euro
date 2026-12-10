import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const { PGlite } = await import(pathToFileURL(resolve(process.argv[2], '@electric-sql/pglite/dist/index.js')).href)
const db = new PGlite()
try {
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create table public.profiles(id uuid primary key,role text,nome text);
    insert into public.profiles values('11111111-1111-1111-1111-111111111111','captacao','Teste');
    create function public.crm_kanban_manager() returns boolean language sql stable as $$select coalesce(current_setting('test.manager',true),'false')='true'$$;
    create function public.crm_kanban_can_read(p_owner uuid) returns boolean language sql stable as $$select public.crm_kanban_manager() or p_owner is null or p_owner=auth.uid()$$;
    create function public.crm_kanban_key(p text) returns text language sql immutable as $$select lower(regexp_replace(coalesce(p,''),'[^a-zA-Z0-9]','','g'))$$;
    create function public.crm_kanban_date(p text) returns date language sql immutable as $$select case when p ~ '^\\d{4}-\\d{2}-\\d{2}$' then p::date else null end$$;
    create function public.crm_kanban_cpf(p text) returns text language sql immutable as $$select case when regexp_replace(coalesce(p,''),'[^0-9]','','g') ~ '^[0-9]{11}$' and regexp_replace(p,'[^0-9]','','g') !~ '^0+$' then regexp_replace(p,'[^0-9]','','g') end$$;
    create function public.crm_kanban_pick(p jsonb,variadic keys text[]) returns text language plpgsql immutable as $$declare k text;begin foreach k in array keys loop if nullif(btrim(p->>k),'') is not null then return p->>k; end if; end loop; return null;end$$;
    create function public.crm_kanban_canonical(source text,p jsonb) returns jsonb language sql immutable as $$select jsonb_strip_nulls(jsonb_build_object('nome',coalesce(p->>'nome',p->>'candidato'),'email',p->>'email','telefone',coalesce(p->>'telefone',p->>'contato_principal')))$$;
    create sequence public.crm_kanban_position_seq;
    create table public.crm_kanban_contacts(
      id uuid primary key default gen_random_uuid(),cpf text not null unique check(cpf ~ '^[0-9]{11}$' and cpf !~ '^0+$'),owner_id uuid,stage text default 'primeiro_contato',position float8 default 0,
      source_data jsonb not null default '{}',manual_data jsonb not null default '{}',current_data jsonb generated always as(source_data||manual_data) stored,
      official_enrollment boolean default false,has_inscription boolean default false,test_only boolean default false,archived boolean default false,loss_data jsonb,
      stage_entered_at timestamptz default now(),created_at timestamptz default now(),updated_at timestamptz default now(),version int default 1,
      next_action_at timestamptz,checklist jsonb not null default '{}',last_outreach_at timestamptz,last_response_at timestamptz,last_interaction_at timestamptz);
    create table public.crm_kanban_activities(id uuid primary key default gen_random_uuid(),contact_id uuid,author_id uuid,note text,channel text,occurred_at timestamptz,direction text,updated_at timestamptz default now());
    create table public.crm_kanban_events(id bigint generated always as identity,contact_id uuid,event_type text,actor_id uuid,payload jsonb,created_at timestamptz default now());
    create table public.crm_kanban_sources(source text,source_key text,contact_id uuid,source_date date,is_test boolean,payload jsonb,payload_hash text,canonical_data jsonb,source_date_inferred boolean,observed_at timestamptz default now(),primary key(source,source_key));
    create function public.crm_kanban_refresh(p_id uuid) returns void language plpgsql as $$begin update public.crm_kanban_contacts set has_inscription=exists(select 1 from public.crm_kanban_sources where contact_id=p_id and source='inscritos_20271') where id=p_id;end$$;
    select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false);
    insert into public.crm_kanban_contacts(id,cpf,owner_id,stage,stage_entered_at) values('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','00000000001',auth.uid(),'negociacao',now()-interval '2 days');
  `)
  const legacy = await readFile('sql/crm_kanban_funil_cadencias.sql', 'utf8')
  for (const name of ['crm_kanban_save','crm_kanban_activity_v2','crm_kanban_resume_cadence']) {
    const definition = legacy.match(new RegExp('create or replace function public\\.' + name + '\\([\\s\\S]*?end \\$\\$;', 'i'))?.[0]
    assert.ok(definition, name)
    await db.exec(definition)
  }
  const structure = await readFile('sql/crm_kanban_estrutura.sql','utf8')
  for (const name of ['crm_kanban_create','crm_kanban_import']) {
    const definitions = [...structure.matchAll(new RegExp('create or replace function public\\.' + name + '\\([\\s\\S]*?end \\$\\$;', 'ig'))]
    assert.ok(definitions.length, name)
    await db.exec(definitions.at(-1)[0])
  }
  await db.exec(await readFile('sql/crm_kanban_jornada_comercial.sql','utf8'))
  const id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
  const contact = async () => (await db.query('select to_jsonb(c) contact from public.crm_kanban_contacts c where id=$1',[id])).rows[0].contact
  const patch = async values => db.query('select public.crm_kanban_save($1,$2::jsonb,$3)',[id,JSON.stringify(values),(await contact()).version])
  const original = await contact()
  assert.equal(original.current_data.interaction_level, undefined, 'Installation never rewrites legacy cadence anchors')
  await patch({ manual_data: { interaction_level: 'negociacao' } })
  const selected = await contact()
  assert.equal(Date.parse(selected.current_data.interaction_entered_at), Date.parse(original.stage_entered_at), 'Selecting the existing commercial level retains cadence anchor')
  await patch({ manual_data: { process_stage: 'inscrito_parcial' } })
  let current = await contact()
  assert.equal(current.current_data.process_stage, 'inscrito_parcial')
  assert.equal(current.stage, original.stage)
  assert.equal(current.current_data.interaction_entered_at, selected.current_data.interaction_entered_at)
  const anchor = current.current_data.interaction_entered_at
  const activity = (code, occurred='now()', customAnchor=anchor, direction='outbound') => db.query(`select public.crm_kanban_activity_v3($1,'Teste','whatsapp',${occurred},null,$2,$3,$4)`,[id,direction,code,customAnchor])
  await activity('N1')
  current = await contact()
  assert.equal(current.checklist['cadence:negociacao:' + Date.parse(anchor) + ':N1'],true)
  await assert.rejects(activity('N1'), /ja foi registrada/)
  await assert.rejects(activity('N2','now()','2000-01-01T00:00:00Z'), /desatualizada/)
  await activity(null, 'now()', anchor, 'inbound')
  await assert.rejects(activity('N2'), /pausada/)
  current = await contact()
  await db.query('select public.crm_kanban_resume_cadence_v3($1,$2)',[id,current.version])
  await activity('N2')
  await patch({ manual_data: { interaction_level: 'fechamento' } })
  current = await contact()
  await activity('F1', "now()-interval '1 day'",current.current_data.interaction_entered_at)
  current = await contact()
  assert.ok(!Object.keys(current.checklist).some(key => key.startsWith('cadence:fechamento:')), 'Retroactive activity does not complete a new cadence')
  assert.equal((await db.query("select count(*)::int n from public.crm_kanban_events where event_type='cadence_retroactive'")).rows[0].n,1)
  await assert.rejects(patch({ manual_data: { interaction_entered_at: '2000-01-01' } }), /nao permitido/)
  await assert.rejects(patch({ manual_data: { interaction_level: 'fake' } }), /invalido/)
  await assert.rejects(patch({ manual_data: { process_stage: 'matriculado' } }), /base oficial/)
  await db.exec(`update public.crm_kanban_contacts set has_inscription=true where id='${id}'`)
  assert.equal((await contact()).current_data.process_stage, undefined, 'Official inscription clears the old partial override')
  await db.exec(`insert into public.crm_kanban_contacts(cpf,owner_id,manual_data) values('00000000002',auth.uid(),'{}')`)
  const fresh = (await db.query("select current_data from public.crm_kanban_contacts where cpf='00000000002'")).rows[0].current_data
  assert.equal(fresh.interaction_level,'abordagem')
  assert.ok(fresh.interaction_entered_at)
  const partialData = { nome: 'Pessoa Parcial', email: 'pessoa@example.test', telefone: '61990001122' }
  const partialResult = await db.query('select public.crm_kanban_create_partial($1::jsonb,null) c',[JSON.stringify(partialData)])
  const partial = partialResult.rows[0].c
  assert.equal(partial.cpf,null)
  assert.equal(partial.current_data.process_stage,'inscrito_parcial')
  assert.equal((await db.query('select public.crm_kanban_create_partial($1::jsonb,null) c',[JSON.stringify(partialData)])).rows[0].c.id, partial.id, 'Repeated three-field intake is idempotent')
  await assert.rejects(db.query("update public.crm_kanban_contacts set manual_data=manual_data||'{\"email\":\"\"}'::jsonb where id=$1",[partial.id]), /partial_identity_check/)
  await assert.rejects(db.query('select public.crm_kanban_create_partial($1::jsonb,null)',[JSON.stringify({ ...partialData, curso:'Direito' })]), /somente nome/)
  await assert.rejects(db.query('select public.crm_kanban_create_partial($1::jsonb,null)',[JSON.stringify({ ...partialData, email:'outro@example.test' })]), /coincidente/)
  await db.query("select public.crm_kanban_import('inscritos_20271','chave-parcial',$1::jsonb,current_date,false)",[JSON.stringify({ ...partialData, cpf:'00000000003', data_inscricao:'2026-12-10' })])
  const linked = (await db.query('select to_jsonb(c) c from public.crm_kanban_contacts c where id=$1',[partial.id])).rows[0].c
  assert.equal(linked.cpf,'00000000003')
  assert.equal(linked.has_inscription,true)
  assert.equal(linked.owner_id,partial.owner_id)
  assert.equal(linked.current_data.process_stage,undefined)
  assert.equal((await db.query("select count(*)::int n from public.crm_kanban_contacts where current_data->>'email'='pessoa@example.test'")).rows[0].n,1)
  const secondData = { nome:'Segundo Parcial',email:'segundo@example.test',telefone:'61990002233' }
  const second = (await db.query('select public.crm_kanban_create_partial($1::jsonb,null) c',[JSON.stringify(secondData)])).rows[0].c
  await db.query('select public.crm_kanban_identify_partial($1,$2,$3::jsonb,$4)',[second.id,'00000000004','{}',second.version])
  assert.equal((await db.query('select cpf from public.crm_kanban_contacts where id=$1',[second.id])).rows[0].cpf,'00000000004')
  const thirdData = { nome:'Terceiro Parcial',email:'terceiro@example.test',telefone:'61990003344' }
  const third = (await db.query('select public.crm_kanban_create_partial($1::jsonb,null) c',[JSON.stringify(thirdData)])).rows[0].c
  const thirdCompleted = (await db.query('select public.crm_kanban_create($1,$2::jsonb,null) c',['00000000005',JSON.stringify(thirdData)])).rows[0].c
  assert.equal(thirdCompleted.id,third.id)
  assert.equal(thirdCompleted.owner_id,third.owner_id)
  await db.exec(await readFile('sql/crm_kanban_jornada_comercial.sql','utf8'))
  await db.exec("select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false)")
  await assert.rejects(activity(null), /nao permitido/)
  await assert.rejects(db.query('select public.crm_kanban_create_partial($1::jsonb,null)',[JSON.stringify(thirdData)]), /ja possui atendimento/)
  const permission = await db.query("select has_function_privilege('anon','public.crm_kanban_activity_v3(uuid,text,text,timestamptz,uuid,text,text,timestamptz)','execute') allowed")
  assert.equal(permission.rows[0].allowed,false)
  console.log('PASS: PostgreSQL migration, triggers, legacy anchors, official precedence, partial/manual intake, outbound/inbound/pause/resume, stale and retroactive cadence, role guards and anon restrictions. Production untouched.')
} finally { await db.close() }
