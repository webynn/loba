const communityForm = document.querySelector('form');
function updateGuide() {
  const guide = document.getElementById('details-hint');
  if (!guide) return;
  const tips = {
    bug: [
      'What did you tap? What happened instead of what you expected?',
      'Où as-tu appuyé ? Que s’est-il passé et à quoi t’attendais-tu ?',
    ],
    idea: [
      'What would you like to do, and how would it help you learn?',
      'Que voudrais-tu faire et en quoi cela t’aiderait-il à apprendre ?',
    ],
    other: [
      'Mention the lesson or screen if it helps explain your message.',
      'Précise la leçon ou l’écran si cela aide à comprendre ton message.',
    ],
  };
  guide.textContent = tips[communityForm.elements.kind.value][document.documentElement.lang === 'fr' ? 1 : 0];
}
function validate(field) {
  const error = document.getElementById('error-' + field.name);
  const fr = document.documentElement.lang === 'fr';
  const valid = field.validity.valid && field.value.trim().length > 0;
  error.textContent = valid
    ? ''
    : field.type === 'email'
      ? fr
        ? 'Indique ton adresse e-mail complète.'
        : 'Enter your full email address.'
      : fr
        ? 'Remplis ce champ.'
        : 'Please fill in this field.';
  if (!valid && field.type === 'tel' && field.validity.customError) error.textContent = field.validationMessage;
  field.setAttribute('aria-invalid', String(!valid));
}
if (communityForm) {
  for (const field of communityForm.querySelectorAll('.field input[required],textarea[required]')) {
    const error = document.createElement('small');
    error.id = 'error-' + field.name;
    error.setAttribute('role', 'alert');
    field.after(error);
    if (field.name === 'details') field.setAttribute('aria-details', 'details-hint');
    field.setAttribute('aria-describedby', field.name === 'details' ? 'details-hint ' + error.id : error.id);
    function check() {
      if (field.type === 'tel') return;
      field.setCustomValidity(
        field.value && !field.value.trim()
          ? document.documentElement.lang === 'fr'
            ? 'Remplis ce champ.'
            : 'Please fill in this field.'
          : '',
      );
    }
    field.addEventListener('blur', () => {
      check();
      validate(field);
    });
    field.addEventListener('invalid', () => validate(field));
    field.addEventListener('input', () => {
      check();
      if (error.textContent) validate(field);
    });
  }
  communityForm.addEventListener('change', updateGuide);
  communityForm.addEventListener('reset', () => queueMicrotask(updateGuide));
  updateGuide();
}
document.getElementById('language').addEventListener('click', () => {
  updateGuide();
  document.querySelectorAll('[aria-invalid=true]').forEach(validate);
});
