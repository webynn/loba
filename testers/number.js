// Shared by the public form and the API. Never infer consent or a country from a number.
export function testerNumber(lib, country, raw) {
  if (typeof country !== 'string' || !lib.isSupportedCountry(country) ||
      typeof raw !== 'string' || raw.length > 32 || !/^\+?[0-9 ().-]+$/.test(raw.trim())) return null;
  const parsed = lib.parsePhoneNumberFromString(raw.trim(), {defaultCountry: country, extract: false});
  if (!parsed?.isValid() || parsed.countryCallingCode !== lib.getCountryCallingCode(country) ||
      (parsed.country && parsed.country !== country)) return null;
  return parsed.number;
}
