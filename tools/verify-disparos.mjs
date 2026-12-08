import assert from 'node:assert/strict'
import {readFile,mkdir} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {spawn} from 'node:child_process'
const {PGlite}=createRequire(import.meta.url)(resolve(process.argv[3]))
const {chromium}=await import(pathToFileURL(resolve(process.argv[2],'playwright/index.mjs')).href)
const db=new PGlite()
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5201','--strictPort'],{windowsHide:true,stdio:'pipe'})
const ready=new Promise((res,rej)=>{const timer=setTimeout(()=>rej(new Error('Vite timeout')),20000);server.stdout.on('data',d=>{if(String(d).includes('Local:')){clearTimeout(timer);res()}});server.on('exit',c=>{clearTimeout(timer);rej(new Error('Vite '+c))})})
let browser
try {
 await db.exec(`create role anon;create role authenticated;create schema auth;
 create table auth.users(id uuid primary key,email text);
 create function auth.uid() returns uuid language sql stable as $$select '00000000-0000-0000-0000-000000000001'::uuid$$;
 insert into auth.users values('00000000-0000-0000-0000-000000000001','lucasctdebritto@gmail.com');
 create table inscritos_20271(cpf text,ano_semestre text,data_inscricao text,curso text);
 create table matriculados_20271(cpf text,periodo_letivo text,data_de_matricula text,contrato text,tipo_aluno text);
 insert into inscritos_20271 values('90000000001','2027.1','12/11/2026','DIREITO'),('90000000002','2027.1','12/11/2026','DIREITO'),('90000000003','2027.1','09/11/2026','DIREITO');
 insert into matriculados_20271 values('90000000001','2027.1','15/11/2026','ATIVO','CALOURO'),('90000000002','2027.1','15/11/2026','ATIVO','CALOURO'),('90000000003','2027.1','14/11/2026','ATIVO','CALOURO');`)
 await db.exec("alter table inscritos_20271 add column contato_2 text;update inscritos_20271 set contato_2='61911112222' where cpf='90000000001'")
 await db.exec(await readFile('sql/disparos_captacao.sql','utf8'));await ready
 browser=await chromium.launch({channel:'msedge',headless:true})
 const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[],calls=[]
 page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.message))
 const waitMetrics=async(label,values)=>{
  await page.waitForFunction(({label,values})=>{
   const root=document.querySelector(`[aria-label="${label}"]`)
   return JSON.stringify(Array.from(root?.querySelectorAll('p.text-xl')??[],el=>el.textContent))===JSON.stringify(values)
  },{label,values})
 }
 await page.clock.install({time:new Date('2026-12-08T12:00:00Z')})
 await page.route('https://fonts.googleapis.com/**',r=>r.abort());await page.route('https://fonts.gstatic.com/**',r=>r.abort())
 await page.route('**/src/main.tsx',r=>r.fulfill({contentType:'application/javascript',body:"import '/tools/disparos-preview-entry.tsx';"}))
 const configs={disparos_relatorio:['p_periodo','p_dias','p_corte','p_campanha','p_pagina','p_busca'],disparos_criar:['p_nome','p_periodo','p_canal'],disparos_importar:['p_campanha','p_chave','p_arquivo','p_linhas'],disparos_salvar_destinatario:['p_dados'],disparos_base_listar:['p_periodo','p_pagina','p_busca'],disparos_base_abrir:['p_periodo']}
 await page.route('**/rest/v1/rpc/**',async r=>{
  const name=new URL(r.request().url()).pathname.split('/').at(-1),args=r.request().postDataJSON();calls.push({name,args});assert.ok(configs[name],name)
  try {const keys=configs[name],value=(await db.query(`select public.${name}(${keys.map((_,i)=>'$'+(i+1)).join(',')}) r`,keys.map(k=>args[k]))).rows[0].r;await r.fulfill({contentType:'application/json',body:JSON.stringify(value)})}
  catch(e){await r.fulfill({status:400,contentType:'application/json',body:JSON.stringify({message:e.message,code:e.code})})}
 })
 await page.goto('http://127.0.0.1:5201');await page.getByText('Nenhum contato na base deste processo.',{exact:true}).waitFor()
 assert.equal(calls.some(c=>c.name==='disparos_relatorio'),false,'Opening the base does not query academic conversions')
 await page.getByRole('button',{name:'Importar base',exact:true}).click()
 let baseDialog=page.getByRole('dialog',{name:'Importar base de público',exact:true})
 await baseDialog.getByLabel('Planilha da base').setInputFiles(resolve('tools/fixtures/disparos-importacao.xlsx'))
 await baseDialog.getByRole('alert').filter({hasText:'somente referência'}).waitFor()
 await baseDialog.getByLabel('Aba da planilha').selectOption('Base Histórica')
 await baseDialog.getByText('3 contatos na base · nenhum envio contabilizado · 1 duplicatas idênticas · 0 linhas vazias',{exact:true}).waitFor()
 assert.equal(await baseDialog.getByLabel('Status padrão',{exact:true}).count(),0)
 await baseDialog.getByRole('button',{name:'Importar registros',exact:true}).click();await baseDialog.waitFor({state:'hidden'})
 await page.getByRole('status').filter({hasText:'3 registros processados na base'}).waitFor()
 await waitMetrics('Resumo da base',['3','1','0'])
 assert.equal(calls.some(c=>c.name==='disparos_relatorio'),false)
 await mkdir('outputs/disparos-20261208/check',{recursive:true});await page.screenshot({path:'outputs/disparos-20261208/check/base-desktop.png',fullPage:true})
 const baseCalls=calls.length;await page.clock.fastForward(5*60000);assert.equal(calls.length,baseCalls,'No base polling')
 await page.setViewportSize({width:390,height:844});await page.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth);await page.screenshot({path:'outputs/disparos-20261208/check/base-mobile.png',fullPage:true});await page.setViewportSize({width:1440,height:1000})
 await page.getByRole('tab',{name:'Disparos',exact:true}).click();await page.getByText('Nenhuma campanha cadastrada neste processo.',{exact:true}).waitFor()
 assert.equal((await page.request.get('http://127.0.0.1:5201/templates/modelo-disparos.xlsx')).status(),200)
 await page.getByRole('button',{name:'Nova campanha',exact:true}).click()
 let dialog=page.getByRole('dialog',{name:'Nova campanha',exact:true});await dialog.getByLabel('Nome da campanha').fill('Reativação Direito');await dialog.getByRole('button',{name:'Criar campanha',exact:true}).click();await dialog.waitFor({state:'hidden'})
 await page.getByRole('button',{name:'Importar público e envios',exact:true}).click()
 dialog=page.getByRole('dialog',{name:'Importar público e envios',exact:true});await dialog.getByLabel('Planilha de disparos').setInputFiles(resolve('tools/fixtures/disparos-importacao.xlsx'))
 await dialog.getByText('4 destinatários únicos · 2 envios informados · 1 duplicatas idênticas · 0 linhas vazias',{exact:true}).waitFor()
 assert.equal(await dialog.getByLabel('Aba da planilha').inputValue(),'Lista Completa')
 assert.equal(await dialog.getByRole('button',{name:'Importar registros',exact:true}).isDisabled(),true)
 await mkdir('outputs/disparos-20261208/check',{recursive:true});await dialog.screenshot({path:'outputs/disparos-20261208/check/importacao-desktop.png'})
 await dialog.getByRole('checkbox').check();await dialog.getByRole('button',{name:'Importar registros',exact:true}).click();await dialog.waitFor({state:'hidden'})
 const metrics=page.getByLabel('Resultado da campanha',{exact:true})
 await page.getByRole('status').filter({hasText:'4 registros processados'}).waitFor()
 await waitMetrics('Resultado da campanha',['4','2','2','0','1','2'])
 assert.deepEqual(await metrics.locator('p.text-xl').allTextContents(),['4','2','2','0','1','2'])
 await page.getByRole('button',{name:'Editar registro de Pessoa Um',exact:true}).click();dialog=page.getByRole('dialog',{name:'Pessoa Um',exact:true})
 await dialog.getByLabel('Status do destinatário').selectOption('enviado');await dialog.getByLabel('Data do envio do destinatário').fill('2026-11-10T09:00');await dialog.getByRole('checkbox').check();await dialog.getByRole('button',{name:'Salvar registro',exact:true}).click();await dialog.waitFor({state:'hidden'})
 await page.waitForFunction(()=>document.querySelectorAll('[aria-label="Resultado da campanha"] p.text-xl')[2]?.textContent==='3')
 assert.deepEqual(await metrics.locator('p.text-xl').allTextContents(),['4','1','3','0','2','3'])
 const campaign=calls.find(c=>c.name==='disparos_importar'&&c.args.p_linhas.some(r=>r.status==='enviado')).args.p_campanha
 await db.query("update disparos_destinatarios set enviado_em='2026-11-10T12:00:47.123Z' where campanha_id=$1 and cpf='90000000002'",[campaign])
 await page.getByLabel('Atualizar resultados',{exact:true}).click();await page.getByRole('button',{name:'Editar registro de Pessoa Dois',exact:true}).click();dialog=page.getByRole('dialog',{name:'Pessoa Dois',exact:true})
 assert.equal(await dialog.getByLabel('Mensagem do destinatário').isDisabled(),true);assert.equal(await dialog.getByLabel('Data do envio do destinatário').isDisabled(),true)
 assert.equal(await dialog.getByLabel('lido',{exact:true}).inputValue(),'')
 await dialog.getByLabel('respondeu',{exact:true}).selectOption('true');await dialog.getByRole('button',{name:'Salvar registro',exact:true}).click();await dialog.waitFor({state:'hidden'})
 assert.equal(new Date(calls.findLast(c=>c.name==='disparos_salvar_destinatario').args.p_dados.enviado_em).getTime(),new Date('2026-11-10T12:00:47.123Z').getTime())
 await page.getByRole('tab',{name:'Mensagens e cursos',exact:true}).click();await page.getByLabel('Resultados por mensagem e curso',{exact:true}).locator('tbody tr').first().waitFor()
 await page.screenshot({path:'outputs/disparos-20261208/check/mensagens-desktop.png',fullPage:true})
 await page.getByRole('tab',{name:'Público e envios',exact:true}).click();await page.getByLabel('Buscar destinatários').fill('Pessoa Três');await page.getByRole('button',{name:'Buscar',exact:true}).click()
 await page.getByLabel('Destinatários da campanha',{exact:true}).getByText('1 destinatários',{exact:true}).waitFor()
 assert.equal(await page.getByLabel('Destinatários da campanha',{exact:true}).locator('tbody tr').count(),1)
 const before=calls.length;await page.clock.fastForward(15*60000);assert.equal(calls.length,before,'No polling')
 await page.setViewportSize({width:390,height:844});await page.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth);await page.screenshot({path:'outputs/disparos-20261208/check/publico-mobile.png',fullPage:true})
 await page.getByRole('button',{name:'Importar público e envios',exact:true}).click();dialog=page.getByRole('dialog',{name:'Importar público e envios',exact:true});await dialog.getByLabel('Planilha de disparos').setInputFiles(resolve('public/templates/modelo-disparos.xlsx'));await dialog.getByRole('alert').filter({hasText:'Nenhum destinatário'}).waitFor();await dialog.screenshot({path:'outputs/disparos-20261208/check/modelo-mobile.png'});await dialog.getByLabel('Fechar',{exact:true}).click()
 await page.getByRole('button',{name:'Nova campanha',exact:true}).click();dialog=page.getByRole('dialog',{name:'Nova campanha',exact:true});await dialog.getByLabel('Nome da campanha').fill('Público sem CPF');await dialog.getByRole('button',{name:'Criar campanha',exact:true}).click();await dialog.waitFor({state:'hidden'})
 await page.getByRole('button',{name:'Importar público e envios',exact:true}).click();dialog=page.getByRole('dialog',{name:'Importar público e envios',exact:true});await dialog.getByLabel('Planilha de disparos').setInputFiles(resolve('tools/fixtures/disparos-importacao.xlsx'));await dialog.getByLabel('Aba da planilha').selectOption('Sem CPF')
 await dialog.getByText('1 destinatários únicos · 1 envios informados · 1 duplicatas idênticas · 0 linhas vazias',{exact:true}).waitFor();await dialog.getByRole('checkbox').check();await dialog.getByRole('button',{name:'Importar registros',exact:true}).click();await dialog.waitFor({state:'hidden'})
 await page.getByRole('button',{name:'Editar registro de Pessoa Telefone',exact:true}).waitFor()
 await waitMetrics('Resultado da campanha',['1','0','1','0','1','1'])
 assert.deepEqual(await metrics.locator('p.text-xl').allTextContents(),['1','0','1','0','1','1'])
 await page.getByRole('button',{name:'Editar registro de Pessoa Telefone',exact:true}).click();dialog=page.getByRole('dialog',{name:'Pessoa Telefone',exact:true})
 await dialog.getByText('CPF: Não informado',{exact:true}).waitFor();await dialog.getByText('Cruzamento: Telefone',{exact:true}).waitFor();await dialog.getByLabel('respondeu',{exact:true}).selectOption('true');await dialog.getByRole('button',{name:'Salvar registro',exact:true}).click();await dialog.waitFor({state:'hidden'})
 await page.waitForFunction(()=>document.querySelectorAll('[aria-label="Resultado da campanha"] p.text-xl')[3]?.textContent==='1')
 await page.screenshot({path:'outputs/disparos-20261208/check/telefone-mobile.png',fullPage:true})
 await page.getByLabel('Processo seletivo dos disparos').selectOption('2027.2');await page.getByRole('status').filter({hasText:'Bases indisponíveis:'}).waitFor()
 assert.deepEqual(errors,[])
 console.log('PASS: real Excel to SQL, planned/sent confirmation, dedup, before-send exclusion, exact send timestamp retained, unknown receipts, course/message views, server search, no polling, template download and mobile layout.')
}catch(e){console.error(e.stack);process.exitCode=1}finally{await browser?.close();server.kill();await db.close()}
