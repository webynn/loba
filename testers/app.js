import {testerNumber} from './number.js';
const form = document.getElementById('signup');
let locale = navigator.language.startsWith('fr') ? 'fr' : 'en';
const words = (en, fr) => locale === 'fr' ? fr : en;
const {country, phone} = form.elements;
const lib = window.libphonenumber;
function populateCountries() {
  const names = new Intl.DisplayNames([locale], {type:'region'});
  const selected = country.value || new Intl.Locale(navigator.language).region;
  const regions = lib.getCountries().sort((a,b) => names.of(a).localeCompare(names.of(b),locale));
  country.replaceChildren(new Option(words('Select country','Choisir un pays'), '', true));
  for (const code of regions) {
    country.add(new Option(`+${lib.getCountryCallingCode(code)}  ${names.of(code)}`, code, code === selected, code === selected));
  }
}
function checkPhone() {
  const invalid = phone.value && country.value && !testerNumber(lib, country.value, phone.value);
  phone.setCustomValidity(invalid ? words('Check the number and country code.', 'Vérifie le numéro et l’indicatif.') : '');
}
phone.addEventListener('input', checkPhone, true);
phone.addEventListener('blur', checkPhone, true);
country.addEventListener('change', () => phone.dispatchEvent(new Event('input')));
function translate() {
  populateCountries();
  checkPhone();
  document.documentElement.lang = locale;
  document.querySelectorAll('[data-en]').forEach(el => { el.textContent = el.dataset[locale]; });
  document.getElementById('language').textContent = locale === 'fr' ? 'English' : 'Français';
  document.getElementById('email-label').textContent = form.elements.platform.value === 'ios' ? words('Apple Account email', 'E-mail du compte Apple') : words('Google Play email', 'E-mail Google Play');
}
document.getElementById('language').onclick = () => { locale = locale === 'fr' ? 'en' : 'fr'; translate(); };
form.querySelectorAll('[name=platform]').forEach(radio => radio.addEventListener('change', translate));
translate();
form.addEventListener('submit', async event => {
  event.preventDefault();
  checkPhone();
  if (!form.reportValidity()) return;
  const button = form.querySelector('[type=submit]');
  const result = document.getElementById('result');
  button.disabled = true;
  result.textContent = words('Saving…', 'Enregistrement…');
  try {
    const response = await fetch('/api/testers', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({
      name:form.elements.name.value, email:form.elements.email.value, platform:form.elements.platform.value,
      country:country.value, phone:phone.value, consent:form.elements.consent.checked,
      channelConsent:form.elements.consent.checked
    })});
    if (!response.ok) throw new Error();
    result.textContent = words('You’re on the list! Watch your inbox for your testing invitation.', 'Tu es sur la liste ! Surveille tes e-mails pour recevoir ton invitation.');
    form.reset();
    translate();
  } catch {
    result.textContent = words('We couldn’t save your signup. Please check your details and try again shortly.', 'Impossible d’enregistrer ton inscription. Vérifie les informations et réessaie dans un instant.');
  } finally { button.disabled = false; }
});
