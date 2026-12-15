import { useState, useRef } from 'react'
import phone from './family/print-0.webp'
import wave from '../kapi/kapi-wave.webp'
import story from './family/print-1.webp'
import box from './family/print-2.webp'
import drum from './family/print-3.webp'

export function Flyers({ fr, practice }: { fr: boolean; practice: (lang: string) => void }) {
  const t = (a: string, b: string) => (fr ? b : a)
  const slides = [
    [
      phone,
      'Mbote!',
      t('Grandma’s calling. What do you say?', 'Mamie appelle. Tu lui dis quoi ?'),
      t('Learn Lingala and Swahili with your family.', 'Apprenez le lingala et le swahili en famille.'),
      t('Try a free lesson', 'Essayer une leçon gratuite'),
      'play',
      'ln',
      t('Kapi answers a giant red phone', 'Kapi décroche un énorme téléphone rouge'),
    ],
    [
      wave,
      'Jambo!',
      t('Say hello in Swahili.', 'Dis bonjour en swahili.'),
      t('Take turns greeting each other at the door.', 'À la porte, saluez-vous à tour de rôle.'),
      t('Try Swahili', 'Essayer le swahili'),
      'play',
      'sw',
      t('Kapi waves', 'Kapi fait signe de la main'),
    ],
    [
      story,
      t('A crocodile and a hen', 'Un crocodile et une poule'),
      t('Who’s telling the story tonight?', 'Qui raconte l’histoire ce soir ?'),
      t('Read a Kongo folktale together before bed.', 'Lisez un conte kongo avant de dormir.'),
      t('Find the story', 'Découvrir le conte'),
      'stories',
      '',
      t('Kapi reads to a hen', 'Kapi lit avec une poule'),
    ],
    [
      box,
      t('What’s in the box?', 'Dans la boîte ?'),
      t('Can you name that fruit in Lingala?', 'Tu connais le nom de ce fruit en lingala ?'),
      t('A first look at the Kapi collection.', 'Un aperçu de la collection Kapi.'),
      t('Explore the shop', 'Voir la boutique'),
      'shop',
      '',
      t('Kapi holds up picture cards', 'Kapi montre deux cartes illustrées'),
    ],
    [
      drum,
      t('Your turn.', 'À toi de jouer.'),
      t('Clap the beat of each new word.', 'Frappe dans tes mains à chaque syllabe.'),
      t('Start with “mbote”. Two claps.', 'Commence par « mbote ». Deux fois.'),
      t('Try a free lesson', 'Essayer une leçon gratuite'),
      'play',
      'ln',
      t('Kapi plays a drum', 'Kapi joue du tambour'),
    ],
  ]
  const [index, set] = useState(0)
  const move = (n: number) => set((i) => (i + n + slides.length) % slides.length)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const [src, title, line, caption, cta, id, lang, alt] = slides[index]!
  return (
    <section
      className="fly"
      data-page={index}
      aria-label={t('Family activities', 'Activités en famille')}
      aria-roledescription={t('carousel', 'carrousel')}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault()
          move(e.key === 'ArrowLeft' ? -1 : 1)
        }
      }}
      onTouchStart={(e) => {
        const p = e.touches[0]
        touch.current = p && e.touches.length === 1 ? { x: p.clientX, y: p.clientY } : null
      }}
      onTouchEnd={(e) => {
        const p = e.changedTouches[0],
          s = touch.current
        touch.current = null
        if (!p || !s) return
        const dx = p.clientX - s.x
        if (Math.abs(dx) > Math.max(48, Math.abs(p.clientY - s.y) * 1.6)) move(dx < 0 ? 1 : -1)
      }}
    >
      <div className="fc-wrap spread">
        <div className="type" aria-live="polite" aria-atomic="true">
          <h1>{title}</h1>
          <p>{line}</p>
          <div>{caption}</div>
          <a
            href={id === 'shop' ? '/learn/store' : '#' + id}
            className="fc-button"
            onClick={() => {
              if (lang) practice(lang)
            }}
          >
            {cta} <span aria-hidden="true">→</span>
          </a>
        </div>
        <img key={src} alt={alt} src={src} fetchPriority="high" width="627" height="627" draggable="false" />
        <div className="paging">
          {[-1, 1].map((n) => (
            <button
              key={n}
              onClick={() => move(n)}
              aria-label={
                n === 1 ? t('Next flyer', 'Affiche suivante') : t('Previous flyer', 'Affiche précédente')
              }
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path d={n === 1 ? 'M2 12H22M14 4L22 12L14 20' : 'M22 12H2M10 4L2 12L10 20'} />
              </svg>
            </button>
          ))}
          <span>
            {index + 1} / {slides.length}
          </span>
        </div>
      </div>
    </section>
  )
}
