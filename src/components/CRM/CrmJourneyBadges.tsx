import type { CrmContact } from '../../lib/crmKanban'
import { crmInteractionLevel, crmInteractionMarker } from '../../lib/crmJourney'

export function CrmJourneyBadges({ contact, now }: { contact: CrmContact; now: number }) {
  const level = crmInteractionLevel(contact), marker = crmInteractionMarker(contact, now)
  return <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-medium">
    {level && <span data-interaction-level={level.id} className={'inline-flex items-center gap-1 rounded px-1.5 py-0.5 ' + level.className}>
      <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ backgroundColor: level.color }} />{level.label}{level.defaulted ? ' · padrão' : ''}
    </span>}
    {marker && <span className={'rounded px-1.5 py-0.5 ' + marker.className}>{marker.label}</span>}
  </div>
}
