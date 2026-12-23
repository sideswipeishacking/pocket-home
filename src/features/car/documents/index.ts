/**
 * Reading Austrian car documents from the phone's own OCR: Zulassungsschein, §57a Gutachten,
 * workshop invoice or quote, and insurance policy. Plain rules, no network and no model; every
 * value is a candidate for the user to confirm.
 */
export type {
  CarDocKind,
  Found,
  Fuel,
  InspectionFields,
  InsuranceFields,
  RegistrationFields,
  ServiceFields,
} from './types';
export { guessDocKind } from './kind';
export { readRegistration } from './registration';
export { readInspection } from './inspection';
export { readService } from './service';
export { readInsurance } from './insurance';
export {
  normalisePlate,
  normaliseVin,
  parseDate,
  parseEuroCents,
  parseMonthYear,
  validVin,
} from './values';
