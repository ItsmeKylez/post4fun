import { Link2 } from 'lucide-react'
import { PlaceholderPage } from '../components/ui/PlaceholderPage'

export function ConnectedPagesPage() {
  return (
    <PlaceholderPage
      title="Connected pages"
      description="Facebook Pages this workspace is authorized to publish to."
      icon={Link2}
      stateTitle="No Meta connection yet"
      stateDescription="The Meta integration isn't built, so no Facebook Pages can be connected. Authorization and required permissions will be handled in a later milestone."
      planned={['Authorize with Meta', 'List and select Pages', 'Review granted permissions']}
    />
  )
}
