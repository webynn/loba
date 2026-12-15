import { useRef, useState } from 'react'
import { useT } from '../i18n/useT'
import mum from './family/mum-call.webp'
import './mum.css'

type Phrase = { ln: string; sw: string; en: string; fr: string }
const greeting: Phrase = {
  ln: 'Mbote mwana na ngai! Ozali malamu?',
  sw: 'Jambo mtoto wangu! Habari yako?',
  en: 'Hello, my child! How are you?',
  fr: 'Bonjour mon enfant ! Comment vas-tu ?',
}
const paths: { reply: Phrase; answer: Phrase }[] = [
  {
    reply: {
      ln: 'Ee mama, nazali malamu. Matondo!',
      sw: 'Nzuri mama, asante!',
      en: 'I’m fine, Mum. Thank you!',
      fr: 'Je vais bien, maman. Merci !',
    },
    answer: {
      ln: 'Nazali na esengo mingi!',
      sw: 'Nimefurahi sana!',
      en: 'I’m so happy!',
      fr: 'Je suis très heureuse !',
    },
  },
  {
    reply: {
      ln: 'Nazali malamu. Bongo yo, mama?',
      sw: 'Niko vizuri. Na wewe, mama?',
      en: 'I’m well. And you, Mum?',
      fr: 'Je vais bien. Et toi, maman ?',
    },
    answer: {
      ln: 'Ngai mpe nazali malamu!',
      sw: 'Mimi pia niko vizuri!',
      en: 'I’m well too!',
      fr: 'Moi aussi, je vais bien !',
    },
  },
]
export function MumCall({ initial }: { initial: string }) {
  const { ui } = useT()
  const tr = (en: string, fr: string) => (ui === 'fr' ? fr : en)
  const [lang, setLang] = useState<'ln' | 'sw'>(initial === 'sw' ? 'sw' : 'ln')
  const [translated, translate] = useState(false)
  const [choice, choose] = useState<number | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const path = choice === null ? undefined : paths[choice]
  const line = path?.answer ?? greeting
  function select(index: number | null) {
    choose(index)
    heading.current?.focus({ preventScroll: true })
  }
  return (
    <section className="mum-call" aria-label={tr('Practise a call with Mum', 'Dialogue avec maman')}>
      <div className="mum-stage">
        <div className="mum-copy">
          <h3 ref={heading} tabIndex={-1} lang={lang} key={lang}>
            {line[lang]}
          </h3>
          <button aria-expanded={translated} onClick={() => translate(!translated)}>
            <svg
              aria-hidden="true"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
              strokeLinecap="round"
            >
              <path d="M2 5h12M8 2v3m3 0c0 5-4 10-9 12m2-9c1 3 4 6 7 7m1 6 5-13 5 13m-8-4h6" />
            </svg>
            {translated ? tr('Hide translation', 'Masquer') : tr('Translate', 'Traduire')}
          </button>
        </div>
        <div aria-hidden="true" className="mum-art">
          <img src={mum} alt="" width="1200" height="600" className={path ? 'happy' : ''} />
        </div>
      </div>
      <div className="mum-body">
        {translated && <p className="mum-meaning">{line[ui]}</p>}
        <div className="mum-tools">
          <strong>{path ? tr('You said', 'Ta réponse') : tr('Your turn', 'À toi')}</strong>
          <select
            aria-label={tr('Conversation language', 'Langue du dialogue')}
            value={lang}
            onChange={(e) => {
              setLang(e.target.value === 'sw' ? 'sw' : 'ln')
              choose(null)
            }}
          >
            <option value="ln">Lingala</option>
            <option value="sw">Swahili</option>
          </select>
        </div>
        {path ? (
          <div className="mum-result" role="status">
            <span className="mum-sr">{line[lang]}</span>
            <strong lang={lang}>{path.reply[lang]}</strong>
            <span>{path.reply[ui]}</span>
            <button onClick={() => select(null)}>
              {tr('Try another reply', 'Essayer une autre réponse')}
              <svg
                width="21"
                height="21"
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M4 10a8 8 0 1 1 1 7M4 4v6h6" />
              </svg>
            </button>
          </div>
        ) : (
          paths.map(({ reply }, i) => (
            <button key={i} className="mum-reply" onClick={() => select(i)}>
              <span>
                <strong lang={lang}>{reply[lang]}</strong>
                {translated && <span>{reply[ui]}</span>}
              </span>
              <svg
                width="22"
                height="22"
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
              >
                <path d="M3 12h17m-7-7 7 7-7 7" />
              </svg>
            </button>
          ))
        )}
      </div>
    </section>
  )
}
