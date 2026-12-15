import { useState, type FormEvent } from 'react'
import { useT } from '../i18n/useT'

export function FamilyContact({ product }: { product?: string }) {
  const { ui } = useT()
  const tr = (en: string, fr: string) => (ui === 'fr' ? fr : en)
  const [status, set] = useState<'idle' | 'busy' | 'done' | 'error'>('idle')
  const [invalid, setInvalid] = useState<Record<string, boolean>>({})
  function validate(input: HTMLInputElement) {
    if (product) setInvalid((previous) => ({ ...previous, [input.name]: !input.validity.valid }))
  }
  const preview = import.meta.env.MODE === 'showcase'
  const title = product ? product : 'CongoLingo for schools'
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (status === 'busy' || preview) return
    const form = new FormData(event.currentTarget)
    set('busy')
    try {
      const response = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.get('name'),
          email: form.get('email'),
          title,
          platform: 'web',
          kind: 'other',
          consent: true,
          details: product
            ? 'Please email me when ' + product + ' is available. Language: ' + ui
            : 'School enquiry (' + ui + '): ' + form.get('message'),
        }),
      })
      if (!response.ok || !(await response.json()).id) throw new Error()
      set('done')
    } catch {
      set('error')
    }
  }
  const label = product
    ? tr('Notify me at launch', 'Me prévenir à la sortie')
    : tr('Send enquiry', 'Envoyer ma demande')
  if (status === 'done')
    return (
      <p role="status">
        {product
          ? tr(
              'Thank you! We’ll email you when this item launches.',
              'Merci ! Nous vous écrirons à la sortie de cet article.',
            )
          : tr('Thank you! Your enquiry reached our team.', 'Merci ! Notre équipe a reçu votre demande.')}
      </p>
    )
  if (preview)
    return (
      <div className="fc-preview">
        <p>
          {tr(
            'This preview doesn’t collect personal details. Contact us through CongoLingo and mention',
            'Cet aperçu ne collecte pas de données personnelles. Contactez CongoLingo en précisant',
          )}{' '}
          « {title} ».
        </p>
        <a className="fc-button" href="https://congolingo.com/feedback" target="_blank" rel="noreferrer">
          {tr('Contact CongoLingo', 'Contacter CongoLingo')} ↗
        </a>
      </div>
    )
  return (
    <form onSubmit={send}>
      <label>
        {tr('Your name', 'Votre nom')}
        <input
          name="name"
          required
          maxLength={80}
          autoComplete="name"
          pattern=".*\S.*"
          onBlur={(e) => validate(e.currentTarget)}
          onChange={(e) => {
            if (invalid.name) validate(e.currentTarget)
          }}
          onInvalid={(e) => validate(e.currentTarget)}
          aria-invalid={invalid.name}
          aria-describedby={invalid.name ? 'ks-name-error' : undefined}
        />
        {invalid.name && (
          <span role="alert" id="ks-name-error">
            {tr('Enter your name.', 'Indiquez votre nom.')}
          </span>
        )}
      </label>
      <label>
        {tr('Your email', 'Votre e-mail')}
        <input
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={254}
          onBlur={(e) => validate(e.currentTarget)}
          onChange={(e) => {
            if (invalid.email) validate(e.currentTarget)
          }}
          onInvalid={(e) => validate(e.currentTarget)}
          aria-invalid={invalid.email}
          aria-describedby={invalid.email ? 'ks-email-error' : undefined}
        />
        {invalid.email && (
          <span role="alert" id="ks-email-error">
            {tr('Enter an email like name@example.com.', 'Indiquez une adresse comme nom@example.com.')}
          </span>
        )}
      </label>
      {!product && (
        <label>
          {tr('School or group, location and learning goals', 'École ou groupe, lieu et objectifs')}
          <textarea name="message" required maxLength={1200} />
        </label>
      )}
      <label className="fc-check">
        <input type="checkbox" required />
        {tr(
          'I’m an adult and agree to be contacted about this request.',
          'Je suis adulte et j’accepte d’être contacté au sujet de cette demande.',
        )}
      </label>
      <button disabled={status === 'busy'} className="fc-button">
        {status === 'busy' ? tr('Sending…', 'Envoi…') : label}
      </button>
      {status === 'error' && (
        <p role="alert">
          {tr(
            'Couldn’t send. Please check your details or try again later.',
            'Échec de l’envoi. Vérifiez vos coordonnées ou réessayez plus tard.',
          )}
        </p>
      )}
    </form>
  )
}
