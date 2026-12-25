import { notFound } from 'next/navigation'

// Vangt elk adres dat nergens bij hoort. Er zijn meerdere root-layouts (site, admin, cast), en dan gebruikt
// Next voor zo'n adres anders zijn eigen witte pagina in plaats van not-found.tsx hiernaast.
export default function NietGevonden() {
  notFound()
}
