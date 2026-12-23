import {
  operator,
  legalVersion,
} from '../../../../functions/src/automotive/terms';
/** Responsable de la marcha blanca. Publicar solo canales confirmados. */
export const LEGAL_IDENTITY = {
  legalName: operator,
  dataController: operator,
  contactPath: '/contacto',
  whatsappEnabled: true,
  whatsappLabel: '+56 9 9103 6780',
  whatsappUrl: 'https://wa.me/56991036780',
  supportHours: 'Lunes a viernes de 09:00 a 18:00, excepto festivos',
  termsLastUpdated: '23 de diciembre de 2026',
  termsVersion: legalVersion,
  privacyLastUpdated: '23 de diciembre de 2026',
  privacyPolicyVersion: legalVersion,
} as const;
