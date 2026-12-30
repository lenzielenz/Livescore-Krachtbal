import * as THREE from 'three'

// Een echte krachtbal: acht bolle schelpen (zoals de partjes van een meloen) die aan beide kanten samenkomen in een
// ronde dop. De naden liggen diep, ook in de rand van de bal, en op één schelp staat KRACHTBAL. Naar de foto van
// Robin (30/12/2026). Dit is het enige model: alle ballen op de site zijn er beelden van.

const STROKEN = 8
/** Hoe groot de dop aan elke kant is (hoek vanaf de pool, radialen). */
const KAP = 0.29
const NAAD_DIEP = 0.062
const NAAD_BREED = 0.042

/** De polen liggen op de x-as (doppen links en rechts), de schelp met de tekst kijkt naar +z. */
export function krachtbalGeometrie(straal, detail = 1) {
  const geo = new THREE.SphereGeometry(straal, Math.round(160 * detail), Math.round(120 * detail))
  const pos = geo.attributes.position
  const kleuren = new Float32Array(pos.count * 3)
  const v = new THREE.Vector3()
  const deel = (Math.PI * 2) / STROKEN
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize()
    const theta = Math.acos(Math.min(1, Math.abs(v.y)))
    const phi = Math.atan2(v.x, v.z) + deel / 2
    const inStrook = ((phi % deel) + deel) % deel
    const naarNaad = Math.min(inStrook, deel - inStrook)
    let groef
    let bol
    if (theta < KAP) {
      groef = KAP - theta
      bol = 0.02 + 0.012 * (1 - theta / KAP)
    } else {
      groef = Math.min(naarNaad * Math.sin(theta), theta - KAP)
      bol = 0.036 * Math.sin((naarNaad / (deel / 2)) * (Math.PI / 2)) * Math.min(1, (theta - KAP) / 0.4)
    }
    const naad = Math.exp(-((groef / NAAD_BREED) ** 2))
    const r = 1 + bol - NAAD_DIEP * naad
    pos.setXYZ(i, v.x * r * straal, v.y * r * straal, v.z * r * straal)
    const k = 1 - 0.34 * naad
    kleuren.set([k, k * (1 - 0.06 * naad), k * (1 - 0.12 * naad)], i * 3)
  }
  geo.setAttribute('color', new THREE.BufferAttribute(kleuren, 3))
  geo.computeVertexNormals()
  geo.rotateZ(Math.PI / 2)
  return geo
}

/** Het leder: een basiskleur met wat slijtage, en KRACHTBAL op de schelp die naar voren kijkt. */
export function krachtbalTextuur(kleur, tekst) {
  const W = 2048
  const H = 1024
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')
  g.fillStyle = kleur
  g.fillRect(0, 0, W, H)
  let z = 4242
  const rnd = () => (z = (z * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 700; i++) {
    g.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,.035)' : 'rgba(255,255,255,.04)'
    const r = 2 + rnd() * 8
    g.beginPath()
    g.ellipse(rnd() * W, rnd() * H, r * (1 + rnd() * 2), r, rnd() * Math.PI, 0, Math.PI * 2)
    g.fill()
  }
  g.save()
  g.translate(W * 0.25, H / 2)
  g.rotate(Math.PI / 2)
  g.fillStyle = tekst
  g.strokeStyle = tekst
  g.lineWidth = H * 0.008
  g.lineJoin = 'round'
  g.font = `900 ${Math.round(H * 0.115)}px "DejaVu Sans Condensed", "Arial Black", sans-serif`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.strokeText('KRACHTBAL', 0, 0, H * 0.47)
  g.fillText('KRACHTBAL', 0, 0, H * 0.47)
  g.restore()
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}
