import type { ReactNode } from 'react'

import { FedShellGate } from '@/components/fed-shell/FedShellGate'

// Wie ingelogd is, krijgt hier Mijn Krachtbal (zijbalk met zijn blokken) om de pagina heen.
export default function Layout({ children }: { children: ReactNode }) {
  return <FedShellGate>{children}</FedShellGate>
}
