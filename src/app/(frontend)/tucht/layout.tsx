import type { ReactNode } from 'react'

import { FedShellGate } from '@/components/fed-shell/FedShellGate'

export default function Layout({ children }: { children: ReactNode }) {
  return <FedShellGate>{children}</FedShellGate>
}
