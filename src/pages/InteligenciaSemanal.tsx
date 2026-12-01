import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ClipboardList, Download, LoaderCircle, Plus, RefreshCw, Save, Sparkles, X } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { Loading } from '../components/UI/Loading'
import { EmptyState } from '../components/UI/EmptyState'
import { crmButton, crmInput } from '../components/CRM/CrmContactForm'
import { canAccessWeekly } from '../../supabase/functions/_shared/weeklyAccess'
import { weeklyAIInput, weeklyMonday, weeklyActionsForWeek, weeklyActionIsOpen, weeklyPriorActions, type WeeklyAction, type WeeklyMember, type WeeklyReport, type WeeklySuggestion } from '../../supabase/functions/_shared/weeklyIntelligence'
import { captureWeeklyReport, generateWeeklyDiagnosis, loadWeeklyReport, loadWeeklyWorkspace, saveWeeklyAction, type WeeklyWorkspace } from '../lib/weeklyIntelligenceApi'

const empty: WeeklyWorkspace = {reports:[],actions:[],members:[]}
const statusLabels = {planejada:'Planejada',andamento:'Em andamento',concluida:'Concluída',nao_realizada:'Não realizada',cancelada:'Cancelada'}
const outcomes = {pendente:'Ainda não avaliado',melhorou:'Melhora observada',igual:'Sem mudança observada',piorou:'Piora observada',inconclusivo:'Inconclusivo'}
const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date())
const previousDay = () => { const day = new Date(today()+'T12:00:00Z'); day.setUTCDate(day.getUTCDate()-1); return day.toISOString().slice(0,10) }
const showDate = (value: string) => new Intl.DateTimeFormat('pt-BR',{timeZone:'UTC'}).format(new Date(value.slice(0,10)+'T12:00:00Z'))
const showStamp = (value: string) => new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}).format(new Date(value))
const number = (value: number | null | undefined) => value === null || value === undefined ? '—' : new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2}).format(value)
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Não foi possível concluir a operação.'

function Evidence({keys,report}:{keys:string[];report:WeeklyReport}) {
  return <ul className="mt-2 space-y-1 text-xs text-slate-600">{keys.map(key => { const fact=report.snapshot.facts.find(fact=>fact.key===key); return fact ? <li key={key}>{fact.scope} · {fact.label}: <strong>{number(fact.value)}</strong> {fact.unit}</li> : null })}</ul>
}
function ActionEditor({report,action,suggestion,index,members,weekStart,onClose,onSaved}:{report:WeeklyReport;action?:WeeklyAction;suggestion?:WeeklySuggestion;index?:number;members:WeeklyMember[];weekStart:string;onClose:()=>void;onSaved:()=>Promise<void>}) {
  const [id] = useState(()=>action?.id || crypto.randomUUID())
  const [form,setForm] = useState({week_start:action?.week_start || weekStart,title:action?.title || suggestion?.title || '',hypothesis:action?.hypothesis || suggestion?.hypothesis || '',audience:action?.audience || suggestion?.audience || '',plan:action?.plan || suggestion?.action || '',owner_id:action?.owner_id || '',due_date:action?.due_date || (today()>weekStart ? today() : weekStart),metric_key:action?.metric_key || suggestion?.metric_key || report.snapshot.facts.find(fact=>fact.value!==null)?.key || '',target:action?.target?.toString() || '',status:action?.status || 'planejada',execution:action?.execution || '',review:action?.review || '',outcome:action?.outcome || 'pendente'})
  const [busy,setBusy] = useState(false), [error,setError] = useState('')
  const dialog=useRef<HTMLElement>(null), busyRef=useRef(false)
  useEffect(()=>{busyRef.current=busy},[busy])
  useEffect(()=>{
    const previous=document.activeElement as HTMLElement | null, overflow=document.body.style.overflow
    document.body.style.overflow='hidden'; dialog.current?.querySelector<HTMLElement>('button')?.focus()
    const key=(event:KeyboardEvent)=>{
      if(event.key==='Escape' && !busyRef.current) onClose()
      if(event.key!=='Tab') return
      const items=[...(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)') || [])]
      if(!items.length){event.preventDefault();dialog.current?.focus();return}
      if(event.shiftKey && document.activeElement===items[0]){event.preventDefault();items.at(-1)?.focus()}
      if(!event.shiftKey && document.activeElement===items.at(-1)){event.preventDefault();items[0]?.focus()}
    }
    window.addEventListener('keydown',key)
    return()=>{document.body.style.overflow=overflow;window.removeEventListener('keydown',key);previous?.focus()}
  },[onClose])
  const set=(key:keyof typeof form,value:string)=>setForm(current=>({...current,[key]:value}))
  const save=async()=>{
    setBusy(true);setError('')
    try{
      await saveWeeklyAction(id,report.id,action?.version ?? null,{...form,owner_id:form.owner_id || null,target:form.target==='' ? null : Number(form.target),suggestion_index:action?.suggestion_index ?? index ?? null})
      await onSaved()
    }catch(error){setError(errorText(error))}finally{setBusy(false)}
  }
  const metric=report.snapshot.facts.find(fact=>fact.key===form.metric_key)
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-3"><section ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="weekly-action-title" className="max-h-[94dvh] w-full max-w-3xl overflow-y-auto rounded-lg bg-white p-5 shadow-xl">
    <header className="mb-4 flex items-center justify-between gap-3"><h2 id="weekly-action-title" className="text-lg font-semibold">{action ? 'Revisar compromisso' : 'Compromisso da semana'}</h2><button className={crmButton} disabled={busy} onClick={onClose} aria-label="Fechar compromisso" title="Fechar"><X size={17}/></button></header>
    <form onSubmit={event=>{event.preventDefault();void save()}} className="space-y-4"><fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
      <label className="space-y-1 text-xs text-slate-600 sm:col-span-2">Ação<input className={crmInput} value={form.title} maxLength={200} required onChange={event=>set('title',event.target.value)}/></label>
      <label className="space-y-1 text-xs text-slate-600">Semana da reunião<input className={crmInput} type="date" value={form.week_start} required onChange={event=>set('week_start',event.target.value)}/></label>
      <label className="space-y-1 text-xs text-slate-600">Prazo<input className={crmInput} type="date" min={form.week_start} value={form.due_date} required onChange={event=>set('due_date',event.target.value)}/></label>
      <label className="space-y-1 text-xs text-slate-600">Responsável<select aria-label="Responsável" className={crmInput} value={form.owner_id} onChange={event=>set('owner_id',event.target.value)}><option value="">Definir na reunião</option>{members.map(member=><option key={member.id} value={member.id}>{member.nome}</option>)}</select></label>
      <label className="space-y-1 text-xs text-slate-600">Situação<select aria-label="Situação" className={crmInput} value={form.status} onChange={event=>set('status',event.target.value)}>{Object.entries(statusLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      <label className="space-y-1 text-xs text-slate-600 sm:col-span-2">Hipótese<textarea className={crmInput+' h-20 py-2'} value={form.hypothesis} maxLength={4000} onChange={event=>set('hypothesis',event.target.value)}/></label>
      <label className="space-y-1 text-xs text-slate-600 sm:col-span-2">Público / recorte<textarea className={crmInput+' h-16 py-2'} value={form.audience} maxLength={4000} onChange={event=>set('audience',event.target.value)}/></label>
      <label className="space-y-1 text-xs text-slate-600 sm:col-span-2">O que ficou combinado<textarea className={crmInput+' h-24 py-2'} value={form.plan} required maxLength={4000} onChange={event=>set('plan',event.target.value)}/></label>
      <label className="min-w-0 space-y-1 text-xs text-slate-600 sm:col-span-2">Indicador<select aria-label="Indicador" className={crmInput+' w-full'} value={form.metric_key} disabled={Boolean(action)} onChange={event=>set('metric_key',event.target.value)}>{report.snapshot.facts.filter(fact=>fact.value!==null).map(fact=><option key={fact.key} value={fact.key}>{fact.scope} · {fact.label}</option>)}</select><span className="block">Base na fotografia: {number(action?.baseline ?? metric?.value)} {metric?.unit}</span></label>
      <label className="space-y-1 text-xs text-slate-600">Resultado-alvo (opcional)<input className={crmInput} type="number" min={0} max={1000000000} step="any" value={form.target} onChange={event=>set('target',event.target.value)}/></label>
      <label className="space-y-1 text-xs text-slate-600">Avaliação do resultado<select aria-label="Avaliação do resultado" className={crmInput} value={form.outcome} onChange={event=>set('outcome',event.target.value)}>{Object.entries(outcomes).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      <label className="space-y-1 text-xs text-slate-600 sm:col-span-2">O que foi efetivamente feito / motivo da não execução<textarea className={crmInput+' h-24 py-2'} value={form.execution} required={['concluida','nao_realizada'].includes(form.status)} maxLength={4000} onChange={event=>set('execution',event.target.value)}/></label>
      <label className="space-y-1 text-xs text-slate-600 sm:col-span-2">Resultado observado e contexto<textarea className={crmInput+' h-24 py-2'} value={form.review} required={form.outcome!=='pendente'} maxLength={4000} onChange={event=>set('review',event.target.value)}/></label>
    </fieldset>{error && <p role="alert" className="text-sm text-red-700">{error}</p>}<footer className="flex justify-end gap-2"><button type="button" className={crmButton} disabled={busy} onClick={onClose}>Cancelar</button><button type="submit" className={crmButton} disabled={busy}>{busy ? <LoaderCircle size={16} className="animate-spin"/> : <Save size={16}/>}Salvar compromisso</button></footer></form>
  </section></div>
}

export function InteligenciaSemanalView() {
  const [workspace,setWorkspace]=useState<WeeklyWorkspace>(empty), [report,setReport]=useState<WeeklyReport | null>(null)
  const [loading,setLoading]=useState(true), [busy,setBusy]=useState(''), [error,setError]=useState(''), [notice,setNotice]=useState('')
  const [selected,setSelected]=useState(''), [cutoff,setCutoff]=useState(previousDay), [tab,setTab]=useState('diagnostico')
  const [includeNotes,setIncludeNotes]=useState(false), [reviewed,setReviewed]=useState(false), [week,setWeek]=useState(()=>weeklyMonday(today()))
  const [editor,setEditor]=useState<{report:WeeklyReport;action?:WeeklyAction;suggestion?:WeeklySuggestion;index?:number} | null>(null)
  const selection=useRef(0)
  const closeEditor=useCallback(()=>setEditor(null),[])
  useEffect(()=>{let live=true;void loadWeeklyWorkspace().then(data=>{if(live){setWorkspace(data);setSelected(data.reports[0]?.id || '');setLoading(false)}}).catch(error=>{if(live){setError(errorText(error));setLoading(false)}});return()=>{live=false}},[])
  useEffect(()=>{if(!selected)return;let live=true;const version=++selection.current;void loadWeeklyReport(selected).then(data=>{if(live && version===selection.current){setReport(data);setReviewed(false)}}).catch(error=>{if(live)setError(errorText(error))});return()=>{live=false}},[selected])
  const refresh=async()=>{setBusy('refresh');setError('');try{const data=await loadWeeklyWorkspace();setWorkspace(data);if(selected)setReport(await loadWeeklyReport(selected));setReviewed(false)}catch(error){setError(errorText(error))}finally{setBusy('')}}
  const capture=async()=>{setBusy('capture');setError('');setNotice('');try{const result=await captureWeeklyReport(crypto.randomUUID(),cutoff);setReport(result);setSelected(result.id);setWeek(result.week_start);setReviewed(false);setWorkspace(await loadWeeklyWorkspace());setNotice('Fotografia preservada. Nenhum dado foi enviado à OpenAI.')}catch(error){setError(errorText(error))}finally{setBusy('')}}
  const generate=async()=>{if(!report || !reviewed)return;setBusy('generate');setError('');setNotice('');try{setReport(await generateWeeklyDiagnosis(report.id,includeNotes));setWorkspace(await loadWeeklyWorkspace());setNotice('Diagnóstico salvo. Nenhuma sugestão foi aplicada ao CRM.')}catch(error){setError(errorText(error))}finally{setBusy('')}}
  const facts=report?.snapshot.facts ?? []
  const previousActions=useMemo(()=>report ? weeklyPriorActions(workspace.actions,report.week_start,report.id) : [],[workspace.actions,report])
  const payload=useMemo(()=>report ? weeklyAIInput(report.snapshot,previousActions,includeNotes,report.week_start) : null,[report,previousActions,includeNotes])
  const plan=weeklyActionsForWeek(workspace.actions,week,tab==='revisao')
  const value=(key:string)=>facts.find(fact=>fact.key===key)?.value
  const openAction=async(action?:WeeklyAction,suggestion?:WeeklySuggestion,index?:number)=>{
    if(!report)return
    setError('')
    try{const source=action && action.report_id!==report.id ? await loadWeeklyReport(action.report_id) : report;setEditor({report:source,action,suggestion,index})}catch(error){setError(errorText(error))}
  }
  const download=()=>{if(!payload)return;const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download=`analise-semanal-${report?.cutoff}.json`;link.click();URL.revokeObjectURL(url)}
  if(loading)return <Loading message="Carregando inteligência comercial…"/>
  return <div className="min-w-0 space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-xl font-semibold text-slate-950">Inteligência comercial semanal</h1><p className="mt-1 text-xs text-slate-500">Reunião de captação · acesso exclusivo de Lucas Britto</p></div><button className={crmButton} disabled={Boolean(busy)} title="Atualizar fotografias e compromissos" aria-label="Atualizar inteligência semanal" onClick={()=>void refresh()}><RefreshCw size={16} className={busy==='refresh' ? 'animate-spin' : ''}/></button></header>
    {error && <p role="alert" className="break-words border-l-4 border-red-500 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {notice && <p role="status" className="border-l-4 border-emerald-600 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    <section aria-label="Fotografias da semana" className="flex flex-wrap items-end gap-3 border-y border-slate-200 py-4">
      <label className="min-w-0 flex-1 space-y-1 text-xs text-slate-600 sm:min-w-72">Fotografia<select aria-label="Fotografia" className={crmInput} value={selected} disabled={Boolean(busy)} onChange={event=>{selection.current++;setReport(null);setSelected(event.target.value);setReviewed(false)}}><option value="">Nenhuma selecionada</option>{workspace.reports.map(item=><option key={item.id} value={item.id}>Semana {showDate(item.week_start)} · corte {showDate(item.cutoff)} · {showStamp(item.created_at)}</option>)}</select></label>
      <label className="space-y-1 text-xs text-slate-600">Data de corte<input className={crmInput} type="date" min="2026-09-01" max={today()} value={cutoff} disabled={Boolean(busy)} onChange={event=>setCutoff(event.target.value)}/></label>
      <button className={crmButton} disabled={Boolean(busy) || !cutoff} onClick={()=>void capture()}>{busy==='capture' ? <LoaderCircle size={16} className="animate-spin"/> : <Plus size={16}/>}Nova fotografia</button>
    </section>
    <nav aria-label="Visões da inteligência semanal" className="flex gap-1 overflow-x-auto border-b border-slate-200">{[['diagnostico','Diagnóstico'],['plano','Plano da semana'],['revisao','Revisão dos resultados']].map(([key,label])=><button key={key} type="button" aria-pressed={tab===key} className={'shrink-0 border-b-2 px-3 py-3 text-sm '+(tab===key ? 'border-sky-600 font-semibold text-sky-800' : 'border-transparent text-slate-500')} onClick={()=>setTab(key)}>{label}</button>)}</nav>
    {!report ? <p className="py-10 text-center text-sm text-slate-500">{selected ? 'Carregando fotografia…' : 'Nenhuma fotografia selecionada.'}</p> : <>
    {tab==='diagnostico' && <div className="space-y-6">
      <div className="text-xs text-slate-500">Fotografia de {showStamp(report.created_at)} · atividades de {showDate(report.snapshot.window_start)} a {showDate(report.cutoff)} · período 2027.1</div>
      <div className="grid grid-cols-2 gap-4 border-b border-slate-200 pb-5 xl:grid-cols-4">{[['crm/contatos','Contatos no CRM'],['crm/atendimentos_7d','Interações registradas · 7 dias'],['crm/acoes_vencidas','Ações vencidas na captura'],['crm/sem_registro_3d','Sem interação registrada · 3 dias']].map(([key,label])=><div key={key}><p className="min-h-10 text-xs text-slate-500">{label}</p><strong className="text-2xl text-slate-950">{number(value(key))}</strong></div>)}</div>
      <section aria-label="Comparativo acadêmico semanal"><h2 className="mb-3 text-base font-semibold">Comparativo na mesma data</h2><div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm"><thead className="text-xs text-slate-500"><tr><th className="p-3">Processo</th>{['Inscritos até o corte','Calouros ativos até o corte','Inscrições · 7 dias','Matrículas · 7 dias'].map(label=><th key={label} className="p-3 text-right">{label}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{['2024.1','2025.1','2026.1','2027.1'].map(period=><tr key={period}><th className="p-3 font-medium">{period}</th>{['inscritos/total','calouros/total','inscritos/7d','calouros/7d'].map(key=><td key={key} className="p-3 text-right">{number(value(`academico/${period}/geral/${key}`))}</td>)}</tr>)}</tbody></table></div></section>
      {report.analysis ? <section aria-label="Diagnóstico da IA" className="space-y-4 border-t border-slate-200 pt-5"><header><h2 className="text-lg font-semibold">Diagnóstico da semana</h2><p className="mt-1 text-xs text-slate-500">{report.model} · {report.generated_at && showStamp(report.generated_at)}</p></header><p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">{report.analysis.summary}</p>{report.analysis.findings.map((finding,index)=><article key={index} className="border-t border-slate-100 pt-3"><h3 className="font-semibold">{finding.title}</h3><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-600">{finding.detail}</p><Evidence keys={finding.evidence} report={report}/></article>)}<h3 className="pt-3 font-semibold">Prioridades propostas</h3>{report.analysis.suggestions.map((suggestion,index)=>{const approved=workspace.actions.some(action=>action.report_id===report.id && action.suggestion_index===index);return <article key={index} className="rounded-md border border-slate-200 bg-white p-4"><header className="flex flex-wrap justify-between gap-2"><h4 className="min-w-0 break-words font-semibold">{index+1}. {suggestion.title}</h4><span className="text-xs text-slate-500">Prioridade {suggestion.priority === 'media' ? 'média' : suggestion.priority}</span></header><p className="mt-2 text-sm leading-6 text-slate-600">{suggestion.hypothesis}</p><p className="mt-2 text-sm"><strong>Público:</strong> {suggestion.audience}</p><p className="mt-2 text-sm leading-6">{suggestion.action}</p><Evidence keys={suggestion.evidence} report={report}/><button className={crmButton+' mt-3'} disabled={approved || Boolean(busy)} onClick={()=>void openAction(undefined,suggestion,index)}><ClipboardList size={16}/>{approved ? 'No plano da semana' : 'Revisar e levar ao plano'}</button></article>})}<div className="border-l-4 border-amber-500 pl-3 text-xs leading-5 text-slate-600">{report.analysis.limitations.map((text,index)=><p key={index}>{text}</p>)}</div></section> : <section aria-label="Preparar diagnóstico da IA" className="space-y-3 border-t border-slate-200 pt-5"><h2 className="text-lg font-semibold">Preparar diagnóstico</h2>{report.last_error && <p className="text-sm text-amber-800">{report.last_error}</p>}{report.generation_started && <p role="status" className="text-sm text-amber-800">Geração iniciada em {showStamp(report.generation_started)}. Atualize a lista antes de repetir.</p>}<label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={includeNotes} disabled={Boolean(busy)} onChange={event=>{setIncludeNotes(event.target.checked);setReviewed(false)}}/>Incluir amostra de resumos e textos de execução revisados ({Math.min(report.snapshot.notes.length,40)} de {report.snapshot.notes_total} resumos, até 600 caracteres cada)</label><details className="border-y border-slate-200 py-3"><summary className="cursor-pointer text-sm font-medium">Conteúdo que será enviado à OpenAI</summary><button className={crmButton+' my-3'} onClick={download}><Download size={15}/>Baixar conteúdo</button><pre className="max-h-80 overflow-auto bg-slate-50 p-3 text-xs">{JSON.stringify(payload,null,2)}</pre></details><p className="text-xs leading-5 text-slate-500">Envio externo cobrado por uso. Identificadores conhecidos são removidos dos resumos, mas textos livres podem conter dados pessoais não detectados. Nomes dos contatos e da equipe não fazem parte dos campos enviados; a equipe usa aliases. Revise os textos antes de autorizar.</p><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={reviewed} disabled={Boolean(busy)} onChange={event=>setReviewed(event.target.checked)}/>Revisei o conteúdo e confirmo que não contém dados pessoais ou sensíveis desnecessários.</label><button className={crmButton+' !border-sky-700 !bg-sky-700 !text-white'} disabled={!reviewed || Boolean(busy)} onClick={()=>void generate()}>{busy==='generate' ? <LoaderCircle size={16} className="animate-spin"/> : <Sparkles size={16}/>}Gerar diagnóstico com IA</button></section>}
      <details className="border-t border-slate-200 pt-4"><summary className="cursor-pointer text-sm font-medium">Indicadores e cobertura da fotografia</summary><div className="my-3 space-y-1 text-xs leading-5 text-slate-600">{report.snapshot.warnings.map((warning,index)=><p key={index}>{warning}</p>)}</div><div className="max-h-96 overflow-auto"><table className="w-full min-w-[640px] text-left text-xs"><thead><tr><th className="p-2">Recorte</th><th className="p-2">Indicador</th><th className="p-2 text-right">Valor</th></tr></thead><tbody>{facts.map(fact=><tr key={fact.key} className="border-t border-slate-100"><td className="p-2">{fact.scope}</td><td className="p-2">{fact.label}</td><td className="p-2 text-right">{number(fact.value)} {fact.unit}</td></tr>)}</tbody></table></div></details>
    </div>}
    {tab!=='diagnostico' && <section className="space-y-4" aria-label={tab==='plano' ? 'Compromissos da semana' : 'Resultados da semana'}><header className="flex flex-wrap items-end justify-between gap-3"><label className="space-y-1 text-xs text-slate-600">Semana da reunião<select aria-label="Semana da reunião" className={crmInput} value={week} onChange={event=>setWeek(event.target.value)}>{[...new Set([weeklyMonday(today()),report.week_start,...workspace.actions.map(action=>action.week_start)])].sort().reverse().map(date=><option key={date} value={date}>{showDate(date)}</option>)}</select></label><button className={crmButton} disabled={Boolean(busy)} onClick={()=>void openAction()}><Plus size={16}/>Novo compromisso</button></header><div className="flex flex-wrap gap-5 text-sm text-slate-600"><span>{plan.length} {plan.length===1 ? 'combinado' : 'combinados'}</span><span>{plan.filter(action=>action.status==='concluida').length} {plan.filter(action=>action.status==='concluida').length===1 ? 'concluído' : 'concluídos'}</span><span>{plan.filter(action=>action.status==='nao_realizada').length} {plan.filter(action=>action.status==='nao_realizada').length===1 ? 'não realizado' : 'não realizados'}</span></div>{plan.map(action=>{
      const baselineReport=workspace.reports.find(item=>item.id===action.report_id)
      const current=report.id!==action.report_id && baselineReport && report.cutoff>=baselineReport.cutoff && report.created_at>baselineReport.created_at ? facts.find(fact=>fact.key===action.metric_key) : null
      return <article key={action.id} className="rounded-md border border-slate-200 bg-white p-4">
        <header className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0">
          <h3 className="break-words font-semibold">{action.title}</h3>
          <p className="mt-1 text-xs text-slate-500">{workspace.members.find(member=>member.id===action.owner_id)?.nome || 'Sem responsável'} · prazo {showDate(action.due_date)} · {statusLabels[action.status]}</p>
          {action.week_start<week && <p className="mt-1 text-xs font-medium text-amber-800">{weeklyActionIsOpen(action) ? 'Pendência de semana anterior' : 'Resultado aguardando revisão'} · origem {showDate(action.week_start)}</p>}
        </div><button className={crmButton} onClick={()=>void openAction(action)}>Revisar compromisso</button></header>
        <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-600">{action.plan}</p>
        <p className="mt-2 text-xs text-slate-500">Base: {number(action.baseline)} · alvo: {number(action.target)}{current && ` · fotografia selecionada: ${number(current.value)}`}</p>
        {tab==='revisao' && <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 text-sm"><p><strong>Execução:</strong> {action.execution || 'Ainda não registrada'}</p><p><strong>Avaliação:</strong> {outcomes[action.outcome]}</p><p className="whitespace-pre-wrap">{action.review || 'Resultado ainda não revisado.'}</p>{current?.value!==null && current?.value!==undefined && action.baseline!==null && <p className="text-xs text-slate-500">Variação observada: {number(current.value-action.baseline)} {current.unit}. A mudança não comprova efeito da ação.</p>}<p className="text-xs text-slate-500">Registro atualizado em {showStamp(action.updated_at)}.</p></div>}
      </article>
    })}{!plan.length && <p className="py-8 text-center text-sm text-slate-500">Nenhum compromisso nesta semana.</p>}<p className="text-xs leading-5 text-slate-500">Compromissos e avaliações ficam nesta área privada. Atribuir responsável aqui não altera a carteira do Kanban. Evolução de indicadores é descritiva e não comprova causalidade.</p></section>}
    </>}
    {editor && <ActionEditor {...editor} weekStart={week} members={workspace.members} onClose={closeEditor} onSaved={async()=>{setWorkspace(await loadWeeklyWorkspace());setReviewed(false);setEditor(null);setNotice('Compromisso salvo com histórico de alterações.')}}/>}
  </div>
}
export function InteligenciaSemanal() {
  const {user,loading}=useAuth()
  if(loading)return <Loading message="Validando acesso…"/>
  if(!canAccessWeekly(user?.email))return <EmptyState title="Acesso restrito" description="Esta área está disponível somente para Lucas Britto."/>
  return <InteligenciaSemanalView/>
}
