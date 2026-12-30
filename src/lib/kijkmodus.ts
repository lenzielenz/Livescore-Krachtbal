import { userClubId } from './access'
import { rollenMetClub } from './clublid'

// Kijkmodus: een beheerder bekijkt de site zoals een gewoon lid ze ziet — zonder rollen, functies of
// analyse-toegang. Zijn eigen club blijft staan: wie een club koos, is er lid van. Puur visueel: de cookie kan rechten enkel AFNEMEN (de echte
// sessie en alle API-permissies blijven onaangeroerd), dus ze mag zonder extra auth gezet en
// gehonoreerd worden. Niet-httpOnly: ook de client-navigatie (SiteHeader) leest ze.

export const KIJKMODUS_COOKIE = 'kb-kijkmodus'

/** Staat de kijkmodus aan volgens deze cookiewaarde? */
export function kijkmodusAan(waarde: string | undefined | null): boolean {
  return waarde === '1'
}

/**
 * Strip een account tot wat een zelfregistratie standaard krijgt: de basisrol (scorekeeper —
 * iedereen mag de score doorgeven), gewoon lid van de gekozen club, geen functies, geen
 * scheidsrechter-koppeling, geen analyse.
 * Identiteit (id, e-mail, naam) blijft, zodat de "ingelogd"-ervaring klopt.
 */
export function alsVersLid<T extends object>(user: T): T {
  return {
    ...user,
    roles: rollenMetClub(['scorekeeper'], userClubId(user) != null),
    clubFuncties: [],
    functieTeams: [],
    official: null,
    analyseAccess: false,
    trainingAccess: false,
    analyseToegangTot: [],
    analyseBewerkTot: [],
    analyseDeeltMet: [],
  } as T
}

/** Voor een route die enkel toont: in kijkmodus krijgt ook het scherm dat zelf ververst wat een gewoon lid krijgt. */
export function zoalsBekeken<T extends object | null>(user: T, req: Request): T {
  const aan = new RegExp(`(?:^|;\\s*)${KIJKMODUS_COOKIE}=1(?:;|$)`).test(req.headers.get('cookie') ?? '')
  return user && aan ? alsVersLid(user) : user
}
