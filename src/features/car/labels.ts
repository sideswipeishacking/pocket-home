/** Choice lists shared by the car screens. */
import type { CarCostKind, CarFuel } from '@/db/schema';

export const FUELS: { value: CarFuel; label: string }[] = [
  { value: 'petrol', label: 'Petrol' },
  { value: 'diesel', label: 'Diesel' },
  { value: 'hybrid', label: 'Hybrid' },
  { value: 'plugin_hybrid', label: 'Plug-in hybrid' },
  { value: 'electric', label: 'Electric' },
  { value: 'lpg', label: 'LPG' },
  { value: 'cng', label: 'Natural gas' },
  { value: 'other', label: 'Other' },
];

export const COST_KINDS: { value: CarCostKind; label: string }[] = [
  { value: 'fuel', label: 'Fuel' },
  { value: 'charging', label: 'Charging' },
  { value: 'service', label: 'Service' },
  { value: 'repair', label: 'Repair' },
  { value: 'tyres', label: 'Tyres' },
  { value: 'insurance', label: 'Insurance' },
  { value: 'tax', label: 'Tax' },
  { value: 'vignette', label: 'Vignette' },
  { value: 'pickerl', label: 'Pickerl' },
  { value: 'parking', label: 'Parking' },
  { value: 'toll', label: 'Toll' },
  { value: 'wash', label: 'Car wash' },
  { value: 'other', label: 'Other' },
];

export const DOC_LABELS: Record<string, string> = {
  photo: 'Photo of the car',
  registration: 'Zulassungsschein',
  inspection: 'Pickerl report',
  service: 'Invoice',
  quote: 'Quote',
  insurance: 'Insurance policy',
  other: 'Document',
};
