import type { ReactNode } from 'react'

import { FedShellGate } from '@/components/fed-shell/FedShellGate'

// Clubstaf, coaches en trainers krijgen hier het clubplatform (zijbalk); federatie het federatieplatform;
// iedereen anders ziet de pagina ongewijzigd.
export default function Layout({ children }: { children: ReactNode }) {
  return <FedShellGate>{children}</FedShellGate>
}
