import type { CrmContact } from './crmKanban'

export const crmProcessStages = [
  { id: 'leads_spike', label: 'Leads Spike', color: '#64748b' },
  { id: 'inscrito_parcial', label: 'Inscrito parcial', color: '#c2410c' },
  { id: 'inscrito', label: 'Inscrito', color: '#0284c7' },
  { id: 'em_avaliacao', label: 'Em avaliação', color: '#7c3aed' },
  { id: 'pre_matriculado', label: 'Pré-matriculado', color: '#0d9488' },
  { id: 'matriculado', label: 'Matriculado', color: '#059669' },
] as const
export type CrmProcessStage = (typeof crmProcessStages)[number]['id']
export function isCrmPartialIntake(data: Record<string, string | null>, cpf: string) {
  if (cpf.trim() || !data.nome?.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email?.trim() ?? '') ||
    !/^\d{10,15}$/.test((data.telefone ?? '').replace(/\D/g, ''))) return false
  return Object.entries(data).every(([key, value]) => !value?.trim() || ['nome','email','telefone'].includes(key))
}
export const crmInteractionLevels = [
  { id: 'abordagem', label: 'Abordagem', color: '#0284c7', className: 'bg-sky-50 text-sky-800' },
  { id: 'negociacao', label: 'Negociação', color: '#ca8a04', className: 'bg-yellow-50 text-yellow-900' },
  { id: 'fechamento', label: 'Fechamento', color: '#16a34a', className: 'bg-green-50 text-green-800' },
] as const
export const crmInteractionStatuses = [
  { id: '', label: 'Automático' },
  { id: 'never', label: 'Nunca interagiu' },
  { id: 'stopped', label: 'Parou de responder' },
  { id: 'invalid', label: 'Contato inválido' },
] as const
export function crmProcessStage(contact: CrmContact): CrmProcessStage {
  if (contact.official_enrollment) return 'matriculado'
  const manual = contact.current_data.process_stage
  if (manual === 'inscrito_parcial' && contact.has_inscription) return 'inscrito'
  if (crmProcessStages.some(stage => stage.id === manual && stage.id !== 'matriculado')) return manual as CrmProcessStage
  if (contact.stage === 'aguardando_matricula') return 'pre_matriculado'
  if (contact.stage === 'vestibular') return 'em_avaliacao'
  if (contact.has_inscription || contact.stage === 'inscrito') return 'inscrito'
  return 'leads_spike'
}
export const crmProcessLabel = (id: string) => crmProcessStages.find(stage => stage.id === id)?.label ?? id
export function crmInteractionLevel(contact: CrmContact) {
  const level = contact.current_data.interaction_level || contact.stage
  const selected = crmInteractionLevels.find(item => item.id === level)
  if (selected) return { ...selected, defaulted: false }
  if (contact.official_enrollment || contact.loss_data) return undefined
  return { ...crmInteractionLevels[0], defaulted: true }
}
export function crmCardPalette(contact: CrmContact) {
  const level = crmInteractionLevel(contact)?.id
  if (level === 'abordagem') return { background: '#075985', ink: '#ffffff', muted: '#e0f2fe', alert: '#ffffff', divider: '#7dd3fc', border: '#075985' }
  if (level === 'negociacao') return { background: '#fde047', ink: '#422006', muted: '#713f12', alert: '#7f1d1d', divider: '#a16207', border: '#ca8a04' }
  if (level === 'fechamento') return { background: '#166534', ink: '#ffffff', muted: '#dcfce7', alert: '#ffffff', divider: '#86efac', border: '#166534' }
  return { background: '#ffffff', ink: '#0f172a', muted: '#475569', alert: '#b91c1c', divider: '#cbd5e1', border: '#cbd5e1' }
}
export function crmInteractionMarker(contact: CrmContact, now: number) {
  if (contact.loss_data || contact.official_enrollment) return null
  const status = contact.current_data.interaction_status
  if (status === 'invalid') return { label: 'Contato inválido', className: 'bg-red-50 text-red-800' }
  if (status === 'stopped') return { label: 'Parou de responder', className: 'bg-rose-50 text-rose-800' }
  if (status === 'never' || !contact.last_interaction_at) return { label: 'Sem interação', className: 'bg-gray-100 text-gray-700' }
  const outreach = Date.parse(contact.last_outreach_at || '')
  const response = Date.parse(contact.last_response_at || '')
  if (outreach + 3 * 86400000 <= now && (!Number.isFinite(response) || response < outreach))
    return { label: 'Sem resposta', className: 'bg-rose-50 text-rose-800' }
  return null
}
export function crmJourneyMovePreview(contacts: CrmContact[], id: string, over: string, after: boolean) {
  const active = contacts.find(contact => contact.id === id)
  const destination = over.startsWith('stage:') ? over.slice(6) : contacts.find(contact => contact.id === over)
  const target = typeof destination === 'string' ? destination : destination && crmProcessStage(destination)
  if (!active || active.archived || active.loss_data || active.intake_visible === false || active.official_enrollment ||
    !target || target === 'matriculado' || !crmProcessStages.some(stage => stage.id === target) || over === id) return contacts
  const list = contacts.filter(contact => contact.id !== id && !contact.archived && !contact.loss_data && contact.intake_visible !== false && crmProcessStage(contact) === target)
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
  const index = over.startsWith('stage:') ? list.length : Math.max(0, list.findIndex(contact => contact.id === over) + (after ? 1 : 0))
  const before = list[index - 1]?.position, next = list[index]?.position
  const position = before === undefined ? (next ?? 1024) - 1024 : next === undefined ? before + 1024 : before + (next - before) / 2
  return contacts.map(contact => contact.id === id ? { ...contact, position, current_data: { ...contact.current_data, process_stage: target } } : contact)
}
