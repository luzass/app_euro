import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type PropsWithChildren } from 'react'
import { ChevronLeft, ChevronRight, Download, FileUp, LoaderCircle, MessageSquare, Pencil, Plus, RefreshCw, Search, Users, X } from 'lucide-react'
import { useProfile } from '../hooks/useProfile'
import { EmptyState } from '../components/UI/EmptyState'
import { Loading } from '../components/UI/Loading'
import { crmButton, crmInput } from '../components/CRM/CrmContactForm'
import { canAccessDisparos, disparoDate, disparoFileKey, disparoIdentityLabels, disparoKey, disparoLocalDate, disparoStatuses, disparoStatusLabels, outcomeLabels, parseDisparoBaseRows, parseDisparoRows, todayDisparos, type DisparoBase, type DisparoDashboard, type DisparoGroup, type DisparoImportDefaults, type DisparoMetrics, type DisparoRecipient, type DisparoStatus } from '../lib/disparos'
import { createDisparo, importDisparo, loadDisparoBase, loadDisparos, openDisparoBase, saveDisparoRecipient } from '../lib/disparosApi'

const periods = ['2024.1','2024.2','2025.1','2025.2','2026.1','2026.2','2027.1','2027.2']
const tones = ['Não classificado','Consultivo','Informativo','Acolhedor','Direto','Promocional']
const show = (n: number|null|undefined) => n===null||n===undefined?'—':new Intl.NumberFormat('pt-BR').format(n)
const rate = (n: number|null, base: number) => n===null||!base?'—':new Intl.NumberFormat('pt-BR',{style:'percent',maximumFractionDigits:1}).format(n/base)
const stamp = (value: string) => new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}).format(new Date(value))
const errorText = (e: unknown) => e instanceof Error?e.message:'Não foi possível concluir a operação.'

function Dialog({title,busy=false,onClose,children}:PropsWithChildren<{title:string;busy?:boolean;onClose:()=>void}>) {
  const ref=useRef<HTMLElement>(null), state=useRef({busy,onClose})
  useEffect(()=>{state.current={busy,onClose}},[busy,onClose])
  useEffect(()=>{
    const previous=document.activeElement as HTMLElement|null,overflow=document.body.style.overflow
    document.body.style.overflow='hidden';ref.current?.querySelector<HTMLElement>('button')?.focus()
    const key=(e:KeyboardEvent)=>{
      if(e.key==='Escape'&&!state.current.busy)state.current.onClose()
      if(e.key!=='Tab')return
      const controls=[...(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href]')??[])].filter(el=>el.offsetParent!==null)
      if(!controls.length){e.preventDefault();return}
      if(e.shiftKey&&document.activeElement===controls[0]){e.preventDefault();controls.at(-1)?.focus()}
      if(!e.shiftKey&&document.activeElement===controls.at(-1)){e.preventDefault();controls[0]?.focus()}
    }
    window.addEventListener('keydown',key)
    return()=>{document.body.style.overflow=overflow;window.removeEventListener('keydown',key);previous?.focus()}
  },[])
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-3"><section ref={ref} role="dialog" aria-modal="true" aria-label={title} className="max-h-[94dvh] w-full max-w-5xl overflow-y-auto rounded-lg bg-white p-5 shadow-xl"><header className="mb-5 flex items-center justify-between gap-3"><h2 className="text-lg font-semibold text-slate-950">{title}</h2><button className={crmButton} title="Fechar" aria-label="Fechar" disabled={busy} onClick={onClose}><X size={17}/></button></header>{children}</section></div>
}
function CreateDialog({period,onClose,onCreated}:{period:string;onClose:()=>void;onCreated:(id:string)=>void}) {
  const [name,setName]=useState(''),[channel,setChannel]=useState('whatsapp'),[busy,setBusy]=useState(false),[error,setError]=useState('')
  const save=async(e:FormEvent)=>{e.preventDefault();setBusy(true);setError('');try{onCreated(await createDisparo(name.trim(),period,channel))}catch(e){setError(errorText(e))}finally{setBusy(false)}}
  return <Dialog title="Nova campanha" busy={busy} onClose={onClose}><form onSubmit={e=>void save(e)} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><label className="space-y-1 text-xs text-slate-600"><span>Campanha</span><input className={crmInput} aria-label="Nome da campanha" required maxLength={200} value={name} onChange={e=>setName(e.target.value)}/></label><label className="space-y-1 text-xs text-slate-600"><span>Canal</span><select className={crmInput} value={channel} onChange={e=>setChannel(e.target.value)}><option value="whatsapp">WhatsApp</option><option value="email">E-mail</option><option value="outro">Outro</option></select></label></div><p className="text-xs text-slate-500">Processo seletivo {period}</p>{error&&<p role="alert" className="text-sm text-red-700">{error}</p>}<footer className="flex justify-end gap-2"><button type="button" className={crmButton} disabled={busy} onClick={onClose}>Cancelar</button><button className={crmButton} disabled={busy||!name.trim()}>{busy?<LoaderCircle size={16} className="animate-spin"/>:<Plus size={16}/>}Criar campanha</button></footer></form></Dialog>
}
function ImportDialog({campaign,base=false,onClose,onImported}:{campaign:string;base?:boolean;onClose:()=>void;onImported:(count:number)=>void}) {
  const [file,setFile]=useState<File|null>(null),[bytes,setBytes]=useState<ArrayBuffer|null>(null),[sheets,setSheets]=useState<Array<{sheet:string;data:unknown[][]}>>([]),[sheet,setSheet]=useState('')
  const [defaults,setDefaults]=useState<DisparoImportDefaults>({mensagem:'',versao:'',status:'planejado',enviado_em:'',tom:''})
  const [confirmed,setConfirmed]=useState(false),[reading,setReading]=useState(false),[busy,setBusy]=useState(false),[progress,setProgress]=useState(0),[error,setError]=useState('')
  const generation=useRef(0)
  useEffect(()=>()=>{generation.current++},[])
  const prepared=useMemo(()=>{
    const matrix=sheets.find(s=>s.sheet===sheet)?.data;if(!matrix)return null
    try{return{value:base?parseDisparoBaseRows(matrix):parseDisparoRows(matrix,defaults),error:''}}catch(e){return{value:null,error:errorText(e)}}
  },[sheets,sheet,defaults,base])
  const sentCount=prepared?.value?.rows.filter(r=>r.enviado_em).length??0
  const read=async(f:File|null)=>{
    const current=++generation.current;setFile(null);setSheets([]);setBytes(null);setError('');setConfirmed(false);setReading(false)
    if(!f)return
    if(!f.name.toLowerCase().endsWith('.xlsx')||f.size>10*1024*1024){setError('Selecione um arquivo .xlsx de até 10 MB.');return}
    setReading(true)
    try{const buffer=await f.arrayBuffer(),{default:readExcel}=await import('read-excel-file/browser'),values=await readExcel(buffer)
      if(current!==generation.current)return
      setFile(f);setBytes(buffer);setSheets(values);setSheet(values.find(s=>disparoKey(s.sheet)==='lista completa')?.sheet??values[0].sheet)
    }catch{if(current===generation.current)setError('Não foi possível ler a planilha.')}
    finally{if(current===generation.current)setReading(false)}
  }
  const save=async()=>{
    if(!file||!bytes||!prepared?.value||busy||sentCount>0&&!confirmed)return
    setBusy(true);setError('');setProgress(0)
    try{const key=await disparoFileKey(bytes,[campaign,sheet,defaults]),count=await importDisparo(campaign,key,file.name,prepared.value.rows,setProgress);onImported(count)}
    catch(e){setError(errorText(e)+' Os lotes já gravados foram preservados. Repetir o mesmo arquivo retoma sem duplicar.')}
    finally{setBusy(false)}
  }
  const change=(key:keyof DisparoImportDefaults,value:string)=>{setDefaults(d=>({...d,[key]:value}));setConfirmed(false)}
  return <Dialog title={base?'Importar base de público':'Importar público e envios'} busy={busy} onClose={onClose}><div className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><label className="space-y-1 text-xs text-slate-600"><span>Planilha (.xlsx)</span><input className={crmInput} aria-label={base?'Planilha da base':'Planilha de disparos'} type="file" accept=".xlsx" disabled={busy||reading} onChange={e=>void read(e.target.files?.[0]??null)}/></label><label className="space-y-1 text-xs text-slate-600"><span>Aba</span><select aria-label="Aba da planilha" className={crmInput} value={sheet} disabled={!sheets.length||busy} onChange={e=>{setSheet(e.target.value);setConfirmed(false)}}>{sheets.map(s=><option key={s.sheet}>{s.sheet}</option>)}</select></label></div>
    {!base&&<fieldset disabled={busy} className="grid gap-4 border-t border-slate-200 pt-4 sm:grid-cols-2"><legend className="mb-2 text-sm font-medium text-slate-900">Valores padrão para campos vazios</legend><label className="space-y-1 text-xs text-slate-600"><span>Versão da mensagem</span><input aria-label="Versão padrão" className={crmInput} value={defaults.versao} onChange={e=>change('versao',e.target.value)} maxLength={200}/></label><label className="space-y-1 text-xs text-slate-600"><span>Tom declarado</span><select className={crmInput} value={defaults.tom} onChange={e=>change('tom',e.target.value)}><option value="">Não classificado</option>{tones.slice(1).map(t=><option key={t}>{t}</option>)}</select></label><label className="space-y-1 text-xs text-slate-600"><span>Status padrão</span><select aria-label="Status padrão" className={crmInput} value={defaults.status} onChange={e=>{change('status',e.target.value);if(['planejado','falhou'].includes(e.target.value))setDefaults(d=>({...d,enviado_em:''}))}}>{disparoStatuses.map(s=><option key={s} value={s}>{disparoStatusLabels[s]}</option>)}</select></label><label className="space-y-1 text-xs text-slate-600"><span>Data/hora do envio realizado (Brasília)</span><input aria-label="Data e hora padrão" className={crmInput} type="datetime-local" value={defaults.enviado_em} onChange={e=>change('enviado_em',e.target.value)} disabled={['planejado','falhou'].includes(defaults.status)}/></label><label className="space-y-1 text-xs text-slate-600 sm:col-span-2"><span>Mensagem padrão</span><textarea aria-label="Mensagem padrão" className={crmInput+' min-h-28'} maxLength={8000} value={defaults.mensagem} onChange={e=>change('mensagem',e.target.value)}/></label></fieldset>}
    {reading&&<p role="status" className="text-sm text-slate-500">Lendo planilha…</p>}{(error||prepared?.error)&&<p role="alert" className="break-words border-l-4 border-red-500 bg-red-50 p-3 text-sm text-red-800">{error||prepared?.error}</p>}
    {prepared?.value&&<>
      <p role="status" className="text-sm text-slate-600">{base?`${show(prepared.value.rows.length)} contatos na base · nenhum envio contabilizado`:`${show(prepared.value.rows.length)} destinatários únicos · ${show(sentCount)} envios informados`} · {show(prepared.value.duplicates)} duplicatas idênticas · {show(prepared.value.blanks)} linhas vazias</p>
      <div className="overflow-x-auto"><table className="w-full min-w-[1000px] text-left text-xs">
        <thead className="border-b text-slate-500"><tr>{(base?['Linha','Nome','CPF / telefone','Curso / campus','Onda','Score']:['Linha','Nome','CPF / telefone','Curso / campus','Versão','Status','Mensagem']).map(t=><th className="p-2" key={t}>{t}</th>)}</tr></thead>
        <tbody>{prepared.value.rows.slice(0,8).map(r=><tr className="border-b border-slate-100" key={r.cpf?'cpf:'+r.cpf:'tel:'+r.telefone}>
          <td className="p-2">{r.linha}</td><td className="p-2">{r.nome||'—'}</td>
          <td className="p-2">{r.cpf||'Sem CPF'}<span className="block text-slate-500">{r.telefone||'Sem telefone'}</span></td>
          <td className="p-2">{[r.curso,r.campus].filter(Boolean).join(' / ')||'—'}</td>
          {base?<><td className="p-2">{r.dados.onda||'—'}</td><td className="p-2">{r.dados.score??'—'}</td></>:<><td className="p-2">{r.versao||'Texto individual'}</td><td className="p-2">{r.grupo==='controle'?'Controle':disparoStatusLabels[r.status]}</td><td className="max-w-xs break-words p-2">{r.mensagem||'Não definida'}</td></>}
        </tr>)}</tbody>
      </table></div>
      {sentCount>0&&<label className="flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/>Confirmo que os envios informados já foram realizados.</label>}
    </>}
    {busy&&<p role="status" className="text-sm text-slate-500">{progress} de {prepared?.value?.rows.length} registros processados…</p>}<footer className="flex justify-end gap-2"><button className={crmButton} disabled={busy} onClick={onClose}>Cancelar</button><button className={crmButton} disabled={busy||reading||!prepared?.value||sentCount>0&&!confirmed} onClick={()=>void save()}>{busy?<LoaderCircle className="animate-spin" size={16}/>:<FileUp size={16}/>}Importar registros</button></footer>
  </div></Dialog>
}
function RecipientDialog({row,onClose,onSaved}:{row:DisparoRecipient;onClose:()=>void;onSaved:()=>void}) {
  const [status,setStatus]=useState(row.status),[message,setMessage]=useState(row.mensagem??''),[version,setVersion]=useState(row.versao??''),[tone,setTone]=useState(String(row.dados.tom??''))
  const [date,setDate]=useState(row.enviado_em?disparoLocalDate(row.enviado_em):''),[receipt,setReceipt]=useState({entregue:row.entregue,lido:row.lido,respondeu:row.respondeu})
  const [confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('')
  const isSent=['enviado','entregue','lido','respondeu'].includes(status),locked=Boolean(row.enviado_em)
  const save=async(e:FormEvent)=>{e.preventDefault();setBusy(true);setError('');try{
    if(isSent&&(!message.trim()||!date))throw new Error('Envio confirmado exige mensagem e data/hora.')
    await saveDisparoRecipient({id:row.id,campanha_id:row.campanha_id,cpf:row.cpf,mensagem:locked?row.mensagem:message.trim()||null,versao:locked?row.versao:version.trim()||null,status,grupo:row.grupo,enviado_em:locked?row.enviado_em:isSent?disparoDate(date):null,...receipt,atualizado_em:row.atualizado_em,dados:{...row.dados,tom:tone||null}});onSaved()
  }catch(e){setError(errorText(e))}finally{setBusy(false)}}
  return <Dialog title={row.nome||'Destinatário'} busy={busy} onClose={onClose}><form className="space-y-4" onSubmit={e=>void save(e)}><div className="grid gap-2 border-b border-slate-200 pb-4 text-sm text-slate-600 sm:grid-cols-2">
    <p>CPF: {row.cpf||'Não informado'}</p><p>Telefone: {row.telefone||'—'}</p>
    <p>{row.curso||'Curso não informado'} / {row.campus||'Campus não informado'}</p><p>{row.arquivo||'Cadastro manual'} · linha {row.linha||'—'}</p>
    <p>Cruzamento: {disparoIdentityLabels[row.identificacao_criterio]||row.identificacao_criterio}</p>
    {row.cruzamento_duplicado&&<p className="text-amber-800">Mesmo candidato em outro registro desta campanha. Resultado não duplicado.</p>}
    <p>Inscrição: {outcomeLabels[row.inscricao_status]||row.inscricao_status}</p><p>Matrícula: {outcomeLabels[row.matricula_status]||row.matricula_status}</p>
    {row.dados.score!==undefined&&<p>Score externo importado: {row.dados.score}. Semelhança, não probabilidade.</p>}
  </div>
    <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2"><label className="space-y-1 text-xs text-slate-600"><span>Status do envio</span><select aria-label="Status do destinatário" className={crmInput} value={status} disabled={row.grupo==='controle'} onChange={e=>setStatus(e.target.value as DisparoStatus)}>{disparoStatuses.map(s=><option key={s} value={s}>{disparoStatusLabels[s]}</option>)}</select></label><label className="space-y-1 text-xs text-slate-600"><span>Data/hora do envio (Brasília)</span><input aria-label="Data do envio do destinatário" type="datetime-local" className={crmInput} value={date} disabled={locked||!isSent} onChange={e=>setDate(e.target.value)}/></label><label className="space-y-1 text-xs text-slate-600"><span>Versão</span><input className={crmInput} aria-label="Versão do destinatário" value={version} maxLength={200} disabled={locked} onChange={e=>setVersion(e.target.value)}/></label><label className="space-y-1 text-xs text-slate-600"><span>Tom declarado</span><select className={crmInput} value={tone} disabled={locked} onChange={e=>setTone(e.target.value)}><option value="">Não classificado</option>{tones.filter(t=>t!=='Não classificado').map(t=><option key={t}>{t}</option>)}{tone&&!tones.includes(tone)&&<option>{tone}</option>}</select></label><label className="space-y-1 text-xs text-slate-600 sm:col-span-2"><span>Mensagem original</span><textarea aria-label="Mensagem do destinatário" className={crmInput+' min-h-32'} disabled={locked} value={message} maxLength={8000} onChange={e=>setMessage(e.target.value)}/></label><div className="grid gap-3 sm:col-span-2 sm:grid-cols-3">{(['entregue','lido','respondeu'] as const).map(k=><label key={k} className="space-y-1 text-xs text-slate-600"><span>{k==='entregue'?'Entrega':k==='lido'?'Leitura':'Resposta'}</span><select aria-label={k} className={crmInput} disabled={!isSent} value={receipt[k]===null?'':String(receipt[k])} onChange={e=>setReceipt(v=>({...v,[k]:e.target.value===''?null:e.target.value==='true'}))}><option value="">Não informado</option><option value="true">Sim</option><option value="false">Não</option></select></label>)}</div></fieldset>
    {!locked&&isSent&&<label className="flex gap-2 text-sm text-slate-700"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>Confirmo que este envio já ocorreu.</label>}{error&&<p role="alert" className="text-sm text-red-700">{error}</p>}<footer className="flex justify-end gap-2"><button type="button" className={crmButton} disabled={busy} onClick={onClose}>Cancelar</button><button className={crmButton} disabled={busy||!locked&&isSent&&!confirmed}>{busy?<LoaderCircle size={16} className="animate-spin"/>:<Pencil size={16}/>}Salvar registro</button></footer></form></Dialog>
}

function Metrics({m}:{m:DisparoMetrics}) {
  return <div className="grid grid-cols-2 gap-x-5 gap-y-3 sm:grid-cols-4 xl:grid-cols-6">{[['Destinatários',m.total],['Planejados',m.planejados],['Enviados',m.enviados],['Respostas confirmadas',m.respostas],['Novas inscrições',m.inscritos],['Novos calouros ativos',m.matriculados]].map(([label,n])=><div key={String(label)}><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-xl font-semibold text-slate-950">{show(n as number|null)}</p></div>)}</div>
}
function DisparosCampaignView() {
  const [period,setPeriod]=useState('2027.1'),[days,setDays]=useState(30),[cut,setCut]=useState(todayDisparos),[selected,setSelected]=useState<string|null>(null),[page,setPage]=useState(0),[refresh,setRefresh]=useState(0)
  const [view,setView]=useState<'campanhas'|'mensagens'|'publico'>('campanhas'),[search,setSearch]=useState(''),[applied,setApplied]=useState(''),[course,setCourse]=useState('')
  const [data,setData]=useState<DisparoDashboard|null>(null),[loadedKey,setLoadedKey]=useState(''),[fetchError,setError]=useState(''),[notice,setNotice]=useState('')
  const [creating,setCreating]=useState(false),[importing,setImporting]=useState(false),[editing,setEditing]=useState<DisparoRecipient|null>(null),[group,setGroup]=useState<DisparoGroup|null>(null),[groupPage,setGroupPage]=useState(0)
  const requestKey=JSON.stringify([period,days,cut,selected,page,applied,refresh])
  const loading=loadedKey!==requestKey,error=loading?'':fetchError
  useEffect(()=>{let live=true;void loadDisparos(period,days,cut,selected,page,applied).then(value=>{if(live){setData(value);setError('')}}).catch(e=>{if(live)setError(errorText(e))}).finally(()=>{if(live)setLoadedKey(requestKey)});return()=>{live=false}},[period,days,cut,selected,page,applied,refresh,requestKey])
  const closeCreate=useCallback(()=>setCreating(false),[]),closeImport=useCallback(()=>setImporting(false),[]),closeEdit=useCallback(()=>setEditing(null),[]),closeGroup=useCallback(()=>setGroup(null),[])
  const reload=()=>setRefresh(v=>v+1)
  const pick=(id:string|null)=>{setSelected(id);setPage(0);setApplied('');setSearch('');setCourse('');setGroupPage(0)}
  const campaigns=data?.campanhas??[],active=campaigns.find(c=>c.id===selected)
  const groups=(data?.grupos??[]).filter(g=>!course||g.curso===course)
  return <div className="min-w-0 space-y-5"><header className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-xl font-semibold text-slate-950">Disparos e resultados</h1><p className="mt-1 text-xs text-slate-500">{data?`Consulta em ${stamp(data.consultado_em)}`:'Captação comercial'}</p></div><div className="flex flex-wrap gap-2"><a className={crmButton} href="/templates/modelo-disparos.xlsx" download><Download size={16}/>Modelo Excel</a><button className={crmButton} disabled={loading} onClick={()=>setCreating(true)}><Plus size={16}/>Nova campanha</button><button className={crmButton} disabled={!selected||loading} onClick={()=>setImporting(true)}><FileUp size={16}/>Importar público e envios</button><button className={crmButton} disabled={loading} title="Atualizar resultados" aria-label="Atualizar resultados" onClick={reload}><RefreshCw size={16} className={loading?'animate-spin':''}/></button></div></header>
    <section aria-label="Filtros dos disparos" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><label className="space-y-1 text-xs text-slate-600"><span>Processo seletivo</span><select aria-label="Processo seletivo dos disparos" className={crmInput} value={period} onChange={e=>{setPeriod(e.target.value);setData(null);pick(null)}}>{periods.map(p=><option key={p}>{p}</option>)}</select></label><label className="space-y-1 text-xs text-slate-600"><span>Campanha</span><select aria-label="Campanha selecionada" className={crmInput} value={selected??''} onChange={e=>pick(e.target.value||null)}><option value="">Todas as campanhas</option>{campaigns.map(c=><option key={c.id} value={c.id}>{c.nome}</option>)}</select></label><label className="space-y-1 text-xs text-slate-600"><span>Janela após o envio</span><select aria-label="Janela de análise" className={crmInput} value={days} onChange={e=>{setDays(Number(e.target.value));setPage(0)}}>{[7,14,30,60,90].map(d=><option key={d} value={d}>{d} dias</option>)}<option value={0}>Até o corte</option></select></label><label className="space-y-1 text-xs text-slate-600"><span>Data de corte</span><input aria-label="Data de corte dos disparos" className={crmInput} type="date" max={todayDisparos()} value={cut} onChange={e=>{if(e.target.value){setCut(e.target.value);setPage(0)}}}/></label></section>
    {notice&&<p role="status" className="border-l-4 border-emerald-600 bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}{error&&<p role="alert" className="break-words border-l-4 border-red-500 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    <div role="tablist" aria-label="Visões dos disparos" className="flex gap-1 overflow-x-auto border-b border-slate-200">{[['campanhas','Campanhas',Users],['mensagens','Mensagens e cursos',MessageSquare],['publico','Público e envios',FileUp]].map(([key,label,Icon])=><button key={String(key)} role="tab" aria-selected={view===key} className={'inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-4 py-3 text-sm '+(view===key?'border-sky-600 font-medium text-sky-700':'border-transparent text-slate-500')} onClick={()=>setView(key as typeof view)}>{typeof Icon!=='string'&&<Icon size={16}/>} {String(label)}</button>)}</div>
    {loading?<Loading message="Consultando disparos e cruzamentos…"/>:!error&&data&&<>
      {data.fontes_ausentes.length>0&&<p role="status" className="border-l-4 border-amber-500 bg-amber-50 p-3 text-sm text-amber-900">Bases indisponíveis: {data.fontes_ausentes.join(', ')}. Os resultados correspondentes estão pendentes.</p>}
      {active&&<section aria-label="Resultado da campanha" className="space-y-3 border-b border-slate-200 pb-5"><h2 className="text-base font-semibold text-slate-950">{active.nome}</h2><Metrics m={active.metricas}/><p className="text-xs text-slate-500">{active.metricas.janela_concluida} janelas concluídas · {active.metricas.multiplos_disparos} pessoas com outro disparo · {active.metricas.controle} em controle</p>{active.metricas.revisar_identificacao>0&&<p role="status" className="text-sm text-amber-800">{active.metricas.revisar_identificacao} identificações para revisar: telefone compartilhado ou candidato repetido. Resultados não atribuídos automaticamente.</p>}</section>}
      {view==='campanhas'&&<section aria-label="Campanhas de disparos"><div className="overflow-x-auto"><table className="w-full min-w-[1050px] text-left text-sm"><thead className="border-b border-slate-200 text-xs text-slate-500"><tr>{['Campanha','Canal','Público','Planejados','Enviados','Respostas confirmadas','Novas inscrições','Novos calouros ativos'].map(t=><th key={t} className="p-3">{t}</th>)}</tr></thead><tbody>{campaigns.map(c=><tr key={c.id} className="border-b border-slate-100"><td className="p-3"><button className="text-left font-medium text-sky-700 underline" onClick={()=>{pick(c.id);setView('publico')}}>{c.nome}</button></td><td className="p-3">{c.canal==='whatsapp'?'WhatsApp':c.canal==='email'?'E-mail':'Outro'}</td>{[c.metricas.total,c.metricas.planejados,c.metricas.enviados,c.metricas.respostas,c.metricas.inscritos,c.metricas.matriculados].map((n,i)=><td key={i} className="p-3 text-right">{show(n)}</td>)}</tr>)}</tbody></table></div>{!campaigns.length&&<p className="py-10 text-center text-sm text-slate-500">Nenhuma campanha cadastrada neste processo.</p>}</section>}
      {view==='mensagens'&&<section aria-label="Resultados por mensagem e curso" className="space-y-4"><label className="block max-w-sm space-y-1 text-xs text-slate-600"><span>Curso informado no disparo</span><select className={crmInput} value={course} onChange={e=>{setCourse(e.target.value);setGroupPage(0)}}><option value="">Todos os cursos</option>{[...new Set(data.grupos.map(g=>g.curso))].sort().map(c=><option key={c}>{c}</option>)}</select></label><div className="overflow-x-auto"><table className="w-full min-w-[1300px] text-left text-xs"><thead className="border-b border-slate-200 text-slate-500"><tr>{['Campanha / versão','Curso','Tom declarado','Enviados','Respostas confirmadas','Novas inscrições','Inscrições / elegíveis','Novos calouros','Matrículas / elegíveis','Janelas concluídas'].map(t=><th key={t} className="p-3">{t}</th>)}</tr></thead><tbody>{groups.slice(groupPage*20,(groupPage+1)*20).map((g,i)=><tr key={[g.campanha_id,g.curso,g.versao,g.tom,i].join('|')} className="border-b border-slate-100"><td className="p-3"><button className="max-w-64 break-words text-left text-sky-700 underline" onClick={()=>setGroup(g)}>{g.campanha}<span className="block">{g.versao}</span></button></td><td className="p-3">{g.curso}</td><td className="p-3">{g.tom}</td><td className="p-3 text-right">{show(g.metricas.enviados)}</td><td className="p-3 text-right">{show(g.metricas.respostas)}<span className="block text-slate-500">{show(g.metricas.retornos_informados)} retornos informados</span></td><td className="p-3 text-right">{show(g.metricas.inscritos)}</td><td className="p-3 text-right">{rate(g.metricas.inscritos,g.metricas.elegiveis_inscricao)}</td><td className="p-3 text-right">{show(g.metricas.matriculados)}</td><td className="p-3 text-right">{rate(g.metricas.matriculados,g.metricas.elegiveis_matricula)}</td><td className="p-3 text-right">{show(g.metricas.janela_concluida)} / {show(g.metricas.enviados)}</td></tr>)}</tbody></table></div>{!groups.length&&<p className="py-8 text-sm text-slate-500">Nenhuma mensagem neste recorte.</p>}<div className="flex items-center justify-end gap-3 text-xs text-slate-500"><button className={crmButton} aria-label="Mensagens anteriores" disabled={!groupPage} onClick={()=>setGroupPage(v=>v-1)}><ChevronLeft size={16}/></button><span>{groupPage+1} / {Math.max(1,Math.ceil(groups.length/20))}</span><button className={crmButton} aria-label="Próximas mensagens" disabled={(groupPage+1)*20>=groups.length} onClick={()=>setGroupPage(v=>v+1)}><ChevronRight size={16}/></button></div></section>}
      {view==='publico'&&<section aria-label="Destinatários da campanha" className="space-y-4">
        {!selected?<p className="py-8 text-sm text-slate-500">Selecione uma campanha.</p>:<>
          <form className="flex max-w-xl gap-2" onSubmit={e=>{e.preventDefault();setApplied(search.trim());setPage(0)}}>
            <input aria-label="Buscar destinatários" className={crmInput} maxLength={200} value={search} placeholder="Nome, CPF, telefone, curso ou campus" onChange={e=>setSearch(e.target.value)}/>
            <button className={crmButton} type="submit" title="Buscar" aria-label="Buscar"><Search size={16}/></button>
          </form>
          <div className="overflow-x-auto"><table className="w-full min-w-[1350px] text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500"><tr>{['Destinatário / telefone','Curso / campus','Cruzamento','Versão','Envio informado','Inscrição','Matrícula','Registro'].map(t=><th key={t} className="p-3">{t}</th>)}</tr></thead>
            <tbody>{data.linhas.map(r=><tr key={r.id} className="border-b border-slate-100">
              <td className="p-3"><strong className="font-medium">{r.nome||'Nome não informado'}</strong><span className="block text-slate-500">{r.telefone||'Telefone não informado'}</span></td>
              <td className="p-3">{r.curso||'Não informado'}<span className="block text-slate-500">{r.campus||'Não informado'}</span></td>
              <td className="max-w-44 p-3">{disparoIdentityLabels[r.identificacao_criterio]||r.identificacao_criterio}{r.cruzamento_duplicado&&<span className="block text-amber-800">Candidato repetido: revisar</span>}</td>
              <td className="max-w-52 break-words p-3">{r.versao||'Não definida'}</td>
              <td className="p-3">{r.grupo==='controle'?'Controle':disparoStatusLabels[r.status]}{r.enviado_em&&<span className="block text-slate-500">{stamp(r.enviado_em)}</span>}</td>
              <td className="max-w-40 p-3">{outcomeLabels[r.inscricao_status]}</td><td className="max-w-40 p-3">{outcomeLabels[r.matricula_status]}</td>
              <td className="p-3"><button className={crmButton} aria-label={`Editar registro de ${r.nome||r.cpf||r.telefone}`} title="Abrir registro" onClick={()=>setEditing(r)}><Pencil size={16}/></button></td>
            </tr>)}</tbody>
          </table></div>
          {!data.total_linhas&&<p className="py-6 text-sm text-slate-500">Nenhum destinatário neste recorte.</p>}
          <div className="flex items-center justify-between gap-3 text-xs text-slate-500"><span>{show(data.total_linhas)} destinatários</span><div className="flex items-center gap-3">
            <button className={crmButton} aria-label="Destinatários anteriores" disabled={!page} onClick={()=>setPage(v=>v-1)}><ChevronLeft size={16}/></button>
            <span>{page+1} / {Math.max(1,Math.ceil(data.total_linhas/50))}</span>
            <button className={crmButton} aria-label="Próximos destinatários" disabled={(page+1)*50>=data.total_linhas} onClick={()=>setPage(v=>v+1)}><ChevronRight size={16}/></button>
          </div></div>
        </>}
      </section>}
      <p className="border-t border-slate-200 pt-4 text-xs leading-5 text-slate-500">Cruzamento por CPF ou, sem CPF, telefone com correspondência única nas bases do PS. Telefones compartilhados ficam para revisão. Inscrições e calouros ativos em qualquer curso; somente datas posteriores ao dia do envio entram como novas. Mesmo dia tem ordem desconhecida. Recibos e contratos refletem a informação conhecida na consulta. Grupos de controle não são enviados nem usados para atribuição. Comparações são descritivas e não comprovam efeito causal.</p>
    </>}
    {creating&&<CreateDialog period={period} onClose={closeCreate} onCreated={id=>{setCreating(false);pick(id);setView('publico');setNotice('Campanha criada. Nenhum envio foi realizado pelo aplicativo.')}}/>}
    {importing&&selected&&<ImportDialog campaign={selected} onClose={closeImport} onImported={count=>{setImporting(false);setNotice(`${show(count)} registros processados. Listas planejadas não contam como envios.`);setPage(0);reload()}}/>}
    {editing&&<RecipientDialog row={editing} onClose={closeEdit} onSaved={()=>{setEditing(null);setNotice('Registro atualizado.');reload()}}/>}
    {group&&<Dialog title={`${group.versao} / ${group.curso}`} onClose={closeGroup}>
      <div className="space-y-4">
        <p className="text-sm text-slate-600">{group.campanha} · {group.tom} · {group.canal}</p>
        <Metrics m={group.metricas}/>
        <div className="grid gap-3 border-y border-slate-200 py-4 text-xs text-slate-600 sm:grid-cols-2">
          <p>Já inscritos antes: {group.metricas.ja_inscritos}</p><p>Já matriculados antes: {group.metricas.ja_matriculados}</p>
          <p>Inscrição no mesmo dia: {group.metricas.mesmo_dia_inscricao}</p><p>Matrícula no mesmo dia: {group.metricas.mesmo_dia_matricula}</p>
          <p>Pendências de inscrição: {group.metricas.pendentes_inscricao}</p><p>Pendências de matrícula: {group.metricas.pendentes_matricula}</p>
          <p>Elegíveis para nova inscrição: {group.metricas.elegiveis_inscricao}</p><p>Elegíveis para nova matrícula: {group.metricas.elegiveis_matricula}</p>
          <p>Entregas confirmadas: {group.metricas.entregues}</p><p>Leituras confirmadas: {group.metricas.lidos}</p>
        </div>
        <h3 className="text-sm font-medium">Amostra de textos originais</h3>
        {group.textos.length?group.textos.map((t,i)=><p key={i} className="whitespace-pre-wrap break-words border-l-2 border-slate-200 pl-3 text-sm text-slate-700">{t}</p>):<p className="text-sm text-slate-500">Mensagem ainda não definida.</p>}
      </div>
    </Dialog>}
  </div>
}
function DisparosBaseView(){
  const [period,setPeriod]=useState('2027.1'),[page,setPage]=useState(0),[search,setSearch]=useState(''),[applied,setApplied]=useState(''),[refresh,setRefresh]=useState(0)
  const [data,setData]=useState<DisparoBase|null>(null),[loadedKey,setLoadedKey]=useState(''),[fetchError,setError]=useState(''),[notice,setNotice]=useState('')
  const [target,setTarget]=useState<string|null>(null),[opening,setOpening]=useState(false)
  const requestKey=JSON.stringify([period,page,applied,refresh]),loading=loadedKey!==requestKey
  useEffect(()=>{let live=true;void loadDisparoBase(period,page,applied).then(value=>{if(live){setData(value);setError('')}}).catch(e=>{if(live)setError(errorText(e))}).finally(()=>{if(live)setLoadedKey(requestKey)});return()=>{live=false}},[period,page,applied,refresh,requestKey])
  const closeImport=useCallback(()=>setTarget(null),[])
  const openImport=async()=>{setOpening(true);setError('');try{setTarget(await openDisparoBase(period))}catch(e){setError(errorText(e))}finally{setOpening(false)}}
  return <div className="min-w-0 space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-xl font-semibold text-slate-950">Base de público</h1><p className="mt-1 text-xs text-slate-500">Referência de contatos · sem envios contabilizados</p></div><div className="flex flex-wrap gap-2">
      <a className={crmButton} href="/templates/modelo-disparos.xlsx" download><Download size={16}/>Modelo Excel</a>
      <button className={crmButton} disabled={loading||opening} onClick={()=>void openImport()}>{opening?<LoaderCircle size={16} className="animate-spin"/>:<FileUp size={16}/>}Importar base</button>
      <button className={crmButton} disabled={loading||opening} title="Atualizar base" aria-label="Atualizar base" onClick={()=>setRefresh(v=>v+1)}><RefreshCw size={16} className={loading?'animate-spin':''}/></button>
    </div></header>
    <div className="grid gap-3 sm:grid-cols-[220px_minmax(0,1fr)]">
      <label className="space-y-1 text-xs text-slate-600"><span>Processo seletivo</span><select aria-label="Processo seletivo da base" className={crmInput} value={period} disabled={opening} onChange={e=>{setPeriod(e.target.value);setPage(0);setApplied('');setSearch('');setNotice('')}}>{periods.map(p=><option key={p}>{p}</option>)}</select></label>
      <form className="flex items-end gap-2" onSubmit={e=>{e.preventDefault();setApplied(search.trim());setPage(0)}}><label className="min-w-0 flex-1 space-y-1 text-xs text-slate-600"><span>Buscar contatos</span><input className={crmInput} aria-label="Buscar contatos da base" maxLength={200} placeholder="Nome, CPF, telefone, curso, campus ou onda" value={search} onChange={e=>setSearch(e.target.value)}/></label><button className={crmButton} aria-label="Buscar na base" title="Buscar na base"><Search size={16}/></button></form>
    </div>
    {notice&&<p role="status" className="border-l-4 border-emerald-600 bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}
    {!loading&&fetchError&&<p role="alert" className="border-l-4 border-red-500 bg-red-50 p-3 text-sm text-red-800">{fetchError}</p>}
    {loading?<Loading message="Consultando base de público…"/>:!fetchError&&data&&<>
      <section aria-label="Resumo da base" className="grid grid-cols-3 gap-4 border-b border-slate-200 pb-5">
        {([['Contatos na base',data.total],['Sem CPF',data.sem_cpf],['Sem telefone',data.sem_telefone]] as const).map(([label,n])=><div key={label}><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-xl font-semibold text-slate-950">{show(n)}</p></div>)}
      </section>
      <section aria-label="Contatos da base" className="space-y-4"><div className="overflow-x-auto"><table className="w-full min-w-[1050px] text-left text-xs">
        <thead className="border-b border-slate-200 text-slate-500"><tr>{['Contato','CPF / telefone','Curso / campus','Onda','Score externo','Faixa de aderência','Arquivo'].map(t=><th className="p-3" key={t}>{t}</th>)}</tr></thead>
        <tbody>{data.linhas.map(r=><tr key={r.id} className="border-b border-slate-100"><td className="p-3 font-medium">{r.nome||'Não informado'}</td><td className="p-3">{r.cpf||'Sem CPF'}<span className="block text-slate-500">{r.telefone||'Sem telefone'}</span></td><td className="p-3">{r.curso||'Não informado'}<span className="block text-slate-500">{r.campus||'Não informado'}</span></td><td className="p-3">{r.dados.onda||'—'}</td><td className="p-3 text-right">{r.dados.score??'—'}</td><td className="p-3">{r.dados.faixa_score||r.dados.motivo_sem_score||'—'}</td><td className="max-w-52 break-words p-3">{r.arquivo} · linha {r.linha}</td></tr>)}</tbody>
      </table></div>
      {!data.total_linhas&&<p className="py-8 text-center text-sm text-slate-500">{data.total?'Nenhum contato neste recorte.':'Nenhum contato na base deste processo.'}</p>}
      <div className="flex items-center justify-between gap-3 text-xs text-slate-500"><span>{show(data.total_linhas)} contatos</span><div className="flex items-center gap-3"><button className={crmButton} aria-label="Contatos anteriores da base" disabled={!page} onClick={()=>setPage(v=>v-1)}><ChevronLeft size={16}/></button><span>{page+1} / {Math.max(1,Math.ceil(data.total_linhas/50))}</span><button className={crmButton} aria-label="Próximos contatos da base" disabled={(page+1)*50>=data.total_linhas} onClick={()=>setPage(v=>v+1)}><ChevronRight size={16}/></button></div></div>
      </section>
      <p className="border-t border-slate-200 pt-4 text-xs leading-5 text-slate-500">Score externo é semelhança com o histórico, não probabilidade de matrícula. Esta base não representa disparos nem grupo de controle. Envios e resultados são registrados separadamente nas campanhas.</p>
    </>}
    {target&&<ImportDialog campaign={target} base onClose={closeImport} onImported={count=>{setTarget(null);setNotice(`${show(count)} registros processados na base. Nenhum envio contabilizado.`);setPage(0);setRefresh(v=>v+1)}}/>}
  </div>
}

export function DisparosCaptacaoView(){
  const [area,setArea]=useState<'base'|'disparos'>('base')
  return <div className="min-w-0 space-y-5">
    <div role="tablist" aria-label="Área de disparos" className="flex gap-1 border-b border-slate-200">
      <button role="tab" aria-selected={area==='base'} className={'inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm '+(area==='base'?'border-sky-600 font-medium text-sky-700':'border-transparent text-slate-500')} onClick={()=>setArea('base')}><Users size={16}/>Base de público</button>
      <button role="tab" aria-selected={area==='disparos'} className={'inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm '+(area==='disparos'?'border-sky-600 font-medium text-sky-700':'border-transparent text-slate-500')} onClick={()=>setArea('disparos')}><MessageSquare size={16}/>Disparos</button>
    </div>
    {area==='base'?<DisparosBaseView/>:<DisparosCampaignView/>}
  </div>
}

export function DisparosCaptacao() {
  const {profile,loading}=useProfile()
  if(loading)return <Loading message="Validando acesso…"/>
  if(!canAccessDisparos(profile))return <EmptyState title="Acesso restrito" description="Esta área está disponível somente para Lucas Britto e Diego."/>
  return <DisparosCaptacaoView/>
}
