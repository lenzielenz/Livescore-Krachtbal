// De twee manieren van werpen, naast elkaar. De beweging zit in krachtbal.css (geen JavaScript nodig).
function Figuur({ soort }: { soort: 'nek' | 'rug' }) {
  const nek = soort === 'nek'
  return (
    <svg viewBox="0 0 260 170" className={`kb-werper ${soort}`} aria-hidden>
      <path d="M10 156H250" stroke="var(--line)" strokeWidth="3" strokeLinecap="round" />
      <path d="M182 156h68" stroke="#2fd18b" strokeWidth="7" strokeLinecap="round" />
      <g className="kb-lijf" stroke="#6fb2ff" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d={nek ? 'M70 154l8-34 6-22M106 152l-10-26-12-28' : 'M68 154l8-34 8-22M108 154l-10-30-14-26'} strokeWidth="11" />
        <path d="M84 98V64" strokeWidth="17" />
        <circle cx={nek ? 87 : 81} cy="42" r="12" fill="#f3c9a5" stroke="none" />
        <path d={nek ? 'M96 41h4' : 'M72 41h-4'} stroke="#f3c9a5" strokeWidth="4" />
        <g className="kb-arm">
          <path d="M84 66L80 30M84 66L88 30" strokeWidth="7" stroke="#a9d0ff" />
          <circle cx="84" cy="20" r="12" fill="#fff" stroke="#9aa19d" strokeWidth="1.5" className="kb-vast" />
        </g>
      </g>
      <g className="kb-vlucht-x">
        <circle cx="0" cy="0" r="12" fill="#fff" stroke="#9aa19d" strokeWidth="1.5" className="kb-vlucht-y" />
      </g>
    </svg>
  )
}

export function Worpen() {
  return (
    <section className="kb-worpen">
      <h2>Twee manieren om te gooien</h2>
      <div>
        <article>
          <Figuur soort="nek" />
          <h3>Nekworp</h3>
          <p>Over je hoofd naar voren. Aanloop mag.</p>
          <b className="kb-punt">1 punt</b>
        </article>
        <article>
          <Figuur soort="rug" />
          <h3>Rugworp</h3>
          <p>Achterwaarts over je hoofd. Zonder aanloop.</p>
          <b className="kb-punt twee">2 punten</b>
        </article>
      </div>
    </section>
  )
}
