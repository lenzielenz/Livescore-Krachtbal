import Ic from '@/components/Ic'
import { SiteHeader } from '@/components/SiteHeader'
import { IdeasForm } from './IdeasForm'
import './ideeenbus.css'

export const metadata = {
  title: 'Ideeënbus — krachtbal.live',
  description: 'Deel een idee, aanpassing of probleem voor krachtbal.live.',
}

export default function IdeeenbusPage() {
  return (
    <>
      <SiteHeader />
      <div className="site ideas-page">
        <span className="ideas-kicker">SAMEN BETER</span>
        <h1 className="page-title"><Ic>💡</Ic> <span className="brand">Ideeënbus</span></h1>
        <p className="ideas-intro">Wat kan beter? Elk voorstel wordt gelezen.</p>
        <IdeasForm />
      </div>
    </>
  )
}
