import { Settings } from 'lucide-react'
import { PlaceholderPage } from '../components/ui/PlaceholderPage'

export function SettingsPage() {
  return (
    <PlaceholderPage
      title="Settings"
      description="Workspace and account preferences."
      icon={Settings}
      stateTitle="No settings available yet"
      stateDescription="Account, workspace, and integration settings will appear here once the backend exists. The sidebar collapse preference is the only thing saved right now, in this browser only."
    />
  )
}
