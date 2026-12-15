import { useEffect, useRef, useState } from 'react'
import './gallery.css'

const files = import.meta.glob('./screens/*.webp', { eager: true, import: 'default' }) as Record<string, string>
const entries = [
  ['01-Lingala', 'Match Lingala greetings with their meanings', 'Associe les salutations en lingala à leur traduction'],
  ['02-Swahili', 'Build a sentence in Swahili', 'Compose une phrase en swahili'],
  ['03-Word-Hunt', 'Find hidden Lingala words', 'Retrouve les mots cachés en lingala'],
  ['05-Gem-Quest', 'Match gems to learn words in Gem Quest', 'Associe des pierres pour apprendre des mots dans Gem Quest'],
  ['06-Heritage', 'Explore the geography and history of the DRC', 'Explore la géographie et l’histoire de la RDC'],
  ['06-one-more-page', 'Read Lingala stories with Kapi', 'Lis des histoires en lingala avec Kapi'],
] as const

export function StoreGallery({ fr }: { fr: boolean }) {
  const rail = useRef<HTMLDivElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const [selected, select] = useState(0)
  const [edges, setEdges] = useState({ start: true, end: false })
  const slides = entries.map(([name, en, french]) => ({
    label: fr ? french : en,
    small: files['./screens/' + name + '.webp'],
    full: files['./screens/' + name + '-full.webp'],
  }))
  const active = slides[selected]!
  useEffect(() => {
    const el = rail.current!
    const update = () => setEdges({ start: el.scrollLeft < 2, end: el.scrollWidth - el.scrollLeft - el.clientWidth < 2 })
    const observer = new ResizeObserver(update)
    observer.observe(el)
    el.addEventListener('scroll', update)
    return () => {
      observer.disconnect()
      el.removeEventListener('scroll', update)
    }
  }, [])
  function move(direction: number) {
    const el = rail.current!
    const offsets = Array.from(el.children, item => item.getBoundingClientRect().left - el.getBoundingClientRect().left)
    const delta = direction > 0 ? offsets.find(x => x > 2) : offsets.reverse().find(x => x < -2)
    el.scrollBy({ left: delta ?? direction * el.clientWidth })
  }
  function step(direction: number) {
    select(i => (i + direction + slides.length) % slides.length)
  }
  function controls(expanded: boolean) {
    return ([-1, 1] as const).map(dir => (
      <button key={dir} type="button" className="gallery-arrow"
        disabled={!expanded && (dir < 0 ? edges.start : edges.end)}
        onClick={() => expanded ? step(dir) : move(dir)}
        aria-label={dir < 0 ? (fr ? 'Image précédente' : 'Previous screenshot') : (fr ? 'Image suivante' : 'Next screenshot')}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
          <path d={dir < 0 ? 'M21 12H3m8-8-8 8 8 8' : 'M3 12h18m-8-8 8 8-8 8'} />
        </svg>
      </button>
    ))
  }
  function shot(i: number) {
    const slide = slides[i]!
    return (
      <button className="gallery-shot" type="button" aria-label={(fr ? 'Agrandir — ' : 'Enlarge — ') + slide.label}
        onClick={() => { select(i); dialog.current?.showModal() }}>
        <img src={slide.small} alt={slide.label} loading="lazy" />
      </button>
    )
  }
  return (
    <section id="games" className="fc-wrap store-gallery" aria-labelledby="gallery-title">
      <div className="gallery-heading">
        <h2 id="gallery-title">{fr ? 'Un aperçu de CongoLingo' : 'A little look inside CongoLingo'}</h2>
        <div className="gallery-controls">{controls(false)}</div>
      </div>
      <div ref={rail} className="gallery-rail">
        {shot(0)}{shot(1)}{shot(2)}
        <div className="gallery-tablets">{shot(3)}{shot(4)}</div>
        {shot(5)}
      </div>
      <dialog ref={dialog} className="gallery-view" aria-labelledby="gallery-caption"
        onClick={e => { if (e.target === e.currentTarget) dialog.current?.close() }}
        onKeyDown={e => {
          if (e.key === 'ArrowLeft') step(-1)
          if (e.key === 'ArrowRight') step(1)
        }}>
        <button type="button" className="gallery-arrow gallery-close" aria-label={fr ? 'Fermer' : 'Close'}
          onClick={() => dialog.current?.close()}>×</button>
        <div className="gallery-picture">
          <img src={active.small} alt="" loading="lazy" />
          <img key={active.full} src={active.full} alt={active.label} loading="lazy" />
        </div>
        <div className="gallery-controls">
          {controls(true)}
          <span id="gallery-caption" aria-live="polite">{selected + 1} / {slides.length} — {active.label}</span>
        </div>
      </dialog>
    </section>
  )
}
