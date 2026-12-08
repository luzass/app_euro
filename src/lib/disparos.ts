import type { Profile } from './types'

export const disparosEmails = ['lucasctdebritto@gmail.com', 'diego.eger@unieuro.edu.br']
export const canAccessDisparos = (profile?: Pick<Profile, 'email'> | null) => disparosEmails.includes(profile?.email.trim().toLowerCase() ?? '')
export const disparoStatuses = ['planejado', 'enviado', 'entregue', 'lido', 'respondeu', 'falhou'] as const
export type DisparoStatus = typeof disparoStatuses[number]
export const disparoStatusLabels: Record<DisparoStatus, string> = { planejado: 'Planejado', enviado: 'Enviado', entregue: 'Entregue', lido: 'Lido', respondeu: 'Respondeu', falhou: 'Falhou' }
export interface DisparoImportRow {
  linha: number; cpf: string | null; nome: string | null; telefone: string | null; curso: string | null; campus: string | null
  mensagem: string | null; versao: string | null; status: DisparoStatus; grupo: 'envio' | 'controle'; enviado_em: string | null
  dados: Record<string, string | number | null>
}
export interface DisparoMetrics {
  total: number; planejados: number; controle: number; falhos: number; enviados: number
  entregues: number; lidos: number; respostas: number; retornos_informados: number
  ja_inscritos: number; ja_matriculados: number; mesmo_dia_inscricao: number; mesmo_dia_matricula: number
  pendentes_inscricao: number; pendentes_matricula: number; elegiveis_inscricao: number; elegiveis_matricula: number
  inscritos: number | null; matriculados: number | null; janela_concluida: number; multiplos_disparos: number; revisar_identificacao: number
}
export interface DisparoCampaign { id: string; nome: string; periodo: string; canal: string; criado_em: string; metricas: DisparoMetrics }
export interface DisparoGroup { campanha_id: string; campanha: string; canal: string; curso: string; versao: string; tom: string; textos: string[]; metricas: DisparoMetrics }
export interface DisparoRecipient extends DisparoImportRow {
  id: string; campanha_id: string; entregue: boolean | null; lido: boolean | null; respondeu: boolean | null
  identificacao_criterio: string; cpf_cruzamento: string | null; cruzamento_duplicado: boolean
  inscricao_status: string; matricula_status: string; inscricao_dia: string | null; matricula_dia: string | null
  janela_concluida: boolean; multiplos_disparos: boolean; arquivo: string; atualizado_em: string
}
export interface DisparoDashboard {
  periodo: string; corte: string; dias: number; consultado_em: string; fontes_ausentes: string[]
  campanhas: DisparoCampaign[]; grupos: DisparoGroup[]; linhas: DisparoRecipient[]; total_linhas: number; pagina: number
}
export interface DisparoBase {
  base_id:string|null;periodo:string;consultado_em:string;total:number;sem_cpf:number;sem_telefone:number
  total_linhas:number;pagina:number;linhas:Array<DisparoImportRow&{id:string;arquivo:string}>
}
export const outcomeLabels: Record<string, string> = {
  antes: 'Já existia antes', mesmo_dia: 'Mesmo dia, ordem desconhecida', posterior: 'Posterior ao envio',
  fora_janela: 'Fora da janela', nao_localizado: 'Não localizado', pendente: 'Conferir base ou data',
  nao_enviado: 'Envio não confirmado', controle: 'Grupo de controle',
}
export const disparoKey = (value: unknown) => String(value ?? '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
export function disparoCpf(value: unknown) {
  const text = String(value ?? '').trim()
  if (!/^[\d.\-\s]+$/.test(text)) return null
  const digits = text.replace(/\D/g, '')
  const padded = digits.padStart(11, '0')
  return digits.length >= 1 && digits.length <= 11 && !/^(\d)\1{10}$/.test(padded) ? padded : null
}
export function disparoPhone(value: unknown) {
  const text=String(value??'').trim()
  if(!/^[+\d().\-\s]+$/.test(text))return null
  let digits=text.replace(/\D/g,'')
  if(digits.startsWith('0055')&&[14,15].includes(digits.length))digits=digits.slice(4)
  else if(digits.startsWith('55')&&[12,13].includes(digits.length))digits=digits.slice(2)
  return /^[1-9]\d[2-9]\d{7,8}$/.test(digits)?digits:null
}
export const disparoIdentityLabels:Record<string,string>={cpf:'CPF',telefone:'Telefone',ambiguo:'Telefone compartilhado: revisar',nao_localizado:'Telefone sem correspondência'}
export function disparoDate(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null
  const text = value instanceof Date ? value.toISOString().replace(/\.000Z$/, '') : String(value).trim()
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/.test(text)) {
    const [year,month,day]=text.slice(0,10).split('-').map(Number),calendar=new Date(Date.UTC(year,month-1,day))
    if(calendar.getUTCFullYear()!==year||calendar.getUTCMonth()!==month-1||calendar.getUTCDate()!==day)throw new Error('Data/hora de envio inválida.')
    if (!Number.isFinite(new Date(text).getTime())) throw new Error('Data/hora de envio inválida.')
    return new Date(text).toISOString()
  }
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(text)
  const local = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(text)
  const parts = br ? [br[3], br[2], br[1], br[4], br[5], br[6] ?? '00'] : local ? local.slice(1).map(p => p ?? '00') : null
  if (!parts) throw new Error('Informe data e hora do envio. Exemplo: 08/12/2026 09:30.')
  const [year, month, day, hour, minute, second] = parts.map(Number)
  const check = new Date(Date.UTC(year, month - 1, day, hour, minute, second))
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day || hour > 23 || minute > 59 || second > 59) throw new Error('Data/hora de envio inválida.')
  return `${parts[0]}-${parts[1].padStart(2,'0')}-${parts[2].padStart(2,'0')}T${parts[3].padStart(2,'0')}:${parts[4]}:${parts[5]}-03:00`
}
const aliases: Record<string,string> = {
  nome:'nome', candidato:'nome', cpf:'cpf', telefone:'telefone', celular:'telefone', 'contato principal':'telefone', 'contato 2':'telefone_2',
  curso:'curso', campus:'campus', mensagem:'mensagem', 'mensagem enviada':'mensagem', texto:'mensagem',
  versao:'versao', 'versao mensagem':'versao', 'versao da mensagem':'versao', modelo:'versao', template:'versao',
  status:'status', 'status envio':'status', 'status do envio':'status', grupo:'grupo',
  'data envio':'enviado_em', 'data de envio':'enviado_em', 'data hora envio':'enviado_em', 'data hora do envio':'enviado_em', 'enviado em':'enviado_em',
  onda:'onda', score:'score', faixa_score:'faixa_score', 'faixa score':'faixa_score',
  'ultima inscricao':'ultima_inscricao', 'qtd inscricoes':'qtd_inscricoes', semestres:'semestres', turno:'turno', 'forma ingresso':'forma_ingresso', email:'email', tom:'tom', 'tom mensagem':'tom',
  'motivo sem score':'motivo_sem_score', 'faixa na inscricao':'faixa_na_inscricao',
  'indice idade':'indice_idade', 'indice campus':'indice_campus', 'indice turno':'indice_turno', 'indice forma':'indice_forma',
  etapa:'etapa', cidade:'cidade', bairro:'bairro',
}
export interface DisparoImportDefaults { mensagem: string; versao: string; status: DisparoStatus; enviado_em: string; tom?: string }
export function parseDisparoRows(matrix: unknown[][], defaults: DisparoImportDefaults) {
  const header = matrix.slice(0,20).findIndex(row => row.some(cell => ['cpf','telefone','telefone_2'].includes(aliases[disparoKey(cell)])))
  if (header < 0) throw new Error('A aba precisa de uma coluna CPF ou telefone com DDD. Selecione Lista Completa ou a aba dos destinatários.')
  const fields = matrix[header].map(cell => aliases[disparoKey(cell)])
  const known = fields.filter(Boolean)
  if (new Set(known).size !== known.length) throw new Error('Há colunas equivalentes repetidas no cabeçalho.')
  const candidates:DisparoImportRow[]=[], result: DisparoImportRow[] = [], issues: string[] = [], byIdentity = new Map<string,DisparoImportRow>()
  let blanks = 0, duplicates = 0
  const text = (v: unknown) => {
    if (v === undefined || v === null || v === '') return null
    if (typeof v === 'object' && !(v instanceof Date)) throw new Error('Célula não reconhecida.')
    const value = String(v).trim(); if (value.length > 8000) throw new Error('Célula acima de 8.000 caracteres.'); return value || null
  }
  for (let i=header+1;i<matrix.length;i++) {
    if (!matrix[i].some(v => v!==null && v!==undefined && String(v).trim()!=='')) { blanks++; continue }
    try {
      if (i>20000 || candidates.length>=20000) throw new Error('Limite de 20.000 linhas por arquivo.')
      const raw: Record<string,unknown> = {}; fields.forEach((field,j) => { if (field) raw[field] = matrix[i][j] })
      const cpf = disparoCpf(raw.cpf),telefone=disparoPhone(raw.telefone)||disparoPhone(raw.telefone_2)
      if(text(raw.cpf)&&!cpf)throw new Error('CPF preenchido com formato inválido. Corrija ou deixe vazio para usar o telefone.')
      if (!cpf&&!telefone) throw new Error('Informe CPF ou telefone válido com DDD.')
      const statusKey = disparoKey(raw.status || defaults.status)
      if (!(disparoStatuses as readonly string[]).includes(statusKey)) throw new Error('Status deve ser planejado, enviado, entregue, lido, respondeu ou falhou.')
      const status = statusKey as DisparoStatus, groupKey = disparoKey(raw.grupo || 'envio')
      if (!['envio','controle'].includes(groupKey)) throw new Error('Grupo deve ser envio ou controle.')
      const mensagem = text(raw.mensagem) || defaults.mensagem.trim() || null
      const enviado = disparoDate(raw.enviado_em || defaults.enviado_em)
      if (groupKey==='controle' && (status!=='planejado' || enviado)) throw new Error('Controle não pode ter envio confirmado.')
      if (['enviado','entregue','lido','respondeu'].includes(status) && (!enviado || !mensagem)) throw new Error('Envio confirmado exige mensagem e data/hora.')
      if (['planejado','falhou'].includes(status) && enviado) throw new Error('Planejado/falhou não pode ter data de envio confirmado.')
      const dados: Record<string,string|number|null> = {}
      for (const field of ['onda','score','faixa_score','motivo_sem_score','ultima_inscricao','qtd_inscricoes','semestres','turno','forma_ingresso','email','tom','faixa_na_inscricao','indice_idade','indice_campus','indice_turno','indice_forma','etapa','cidade','bairro','telefone_2']) {
        const value = text(raw[field]); if (value) dados[field]=value
      }
      if (!dados.tom && defaults.tom?.trim()) dados.tom=defaults.tom.trim()
      if (dados.score && (!Number.isFinite(Number(dados.score)) || Number(dados.score)<0 || Number(dados.score)>100)) throw new Error('Score deve estar entre 0 e 100.')
      candidates.push({ linha:i+1,cpf,nome:text(raw.nome),telefone,curso:text(raw.curso),campus:text(raw.campus),mensagem,versao:text(raw.versao)||defaults.versao.trim()||null,status,grupo:groupKey as 'envio'|'controle',enviado_em:enviado,dados })
    } catch(e) { issues.push(`Linha ${i+1}: ${e instanceof Error?e.message:'Registro inválido.'}`) }
  }
  const phoneCpfs=new Map<string,Set<string>>()
  for(const row of candidates)if(row.telefone&&row.cpf){const ids=phoneCpfs.get(row.telefone)??new Set<string>();ids.add(row.cpf);phoneCpfs.set(row.telefone,ids)}
  for(const original of candidates){
    const ids=original.telefone?phoneCpfs.get(original.telefone):undefined
    if(!original.cpf&&ids&&ids.size>1){issues.push(`Linha ${original.linha}: telefone ligado a CPFs diferentes. Informe o CPF para distinguir a pessoa.`);continue}
    const row={...original,cpf:original.cpf||(ids?.size===1?[...ids][0]:null)}
    const key=row.cpf?'cpf:'+row.cpf:'tel:'+row.telefone,previous=byIdentity.get(key)
    if(previous){
      if(JSON.stringify({...previous,linha:0})!==JSON.stringify({...row,linha:0}))issues.push(`Linha ${row.linha}: CPF/telefone repetido com dados diferentes. Separe campanhas/envios ou corrija a duplicidade.`)
      else duplicates++
    }else{byIdentity.set(key,row);result.push(row)}
  }
  if (issues.length) throw new Error(`${issues.length} linha(s) precisam de revisão. ${issues.slice(0,8).join(' ')}`)
  if (!result.length) throw new Error('Nenhum destinatário válido na aba selecionada.')
  return { rows:result,blanks,duplicates }
}
export function disparoLocalDate(value: string) {
  const parts = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(value))
  return parts.replace(' ','T')
}
export function parseDisparoBaseRows(matrix:unknown[][]){
  const result=parseDisparoRows(matrix,{mensagem:'',versao:'',status:'planejado',enviado_em:''})
  if(result.rows.some(r=>r.status!=='planejado'||r.enviado_em||r.grupo!=='envio'))throw new Error('A base é somente referência. Registre os envios realizados em uma campanha de disparo.')
  return result
}
export const todayDisparos = () => disparoLocalDate(new Date().toISOString()).slice(0,10)
export async function disparoFileKey(bytes: ArrayBuffer, context: unknown) {
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(v=>v.toString(16).padStart(2,'0')).join('')
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([hash,context]))))].map(v=>v.toString(16).padStart(2,'0')).join('')
}
