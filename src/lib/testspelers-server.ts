import type { Payload } from 'payload'

import { hasRole } from './access'
import { hasFunctionGrant } from './function-grants'
import { isSupportersMode } from './score-mode'
import { TEST_FUNCTIE, type TestRecht } from './testspelers'

/**
 * Krijgt deze gebruiker testspelers op het aantekenscherm? Enkel in de supportersmodus: in de federatieflow kiest de
 * coach echte spelers. Een admin mag altijd, maar zet ze zelf aan; anders stond er ook bij een echte wedstrijd een extra
 * tik tussen elk doelpunt.
 */
export async function testRecht(payload: Payload, user: { id?: unknown } | null | undefined): Promise<TestRecht> {
  if (!user || !(await isSupportersMode(payload))) return null
  if (await hasFunctionGrant(payload, user.id as number, TEST_FUNCTIE)) return 'aan'
  return hasRole(user, 'admin') ? 'uit' : null
}
