// ÚNICO sitio con los datos legales que solo puede decidir el responsable de OuiOui.
// Alimenta: Privacidad y Términos dentro de la app, las páginas web públicas (scripts/build-legal-site.mjs) y
// `npm run check:release` (que BLOQUEA la publicación mientras quede algo en null o reviewedByProfessional = false).
// NO inventar valores: lo que falte se muestra como «PENDIENTE DE DATOS DEL RESPONSABLE».
// El email de soporte de la app va aparte, en app.json → expo.extra.supportEmail (lo usa «Ayuda y contacto»).

export interface Localized { es: string | null; en: string | null }

export interface LegalConfig {
  /** Nombre o razón social del responsable del tratamiento */
  controllerName: string | null;
  /** Domicilio postal del responsable (si la normativa aplicable lo exige) */
  controllerAddress: string | null;
  /** Email para ejercer derechos de privacidad y pedir el borrado (puede ser el mismo que el de soporte) */
  contactEmail: string | null;
  /** Edad mínima para usar la app (años) */
  minimumAge: number | null;
  /** Ley aplicable y jurisdicción */
  governingLaw: Localized;
  /** Cuándo se puede suspender una cuenta por uso indebido */
  suspensionPolicy: Localized;
  /** Cómo se avisa de cambios en los textos */
  changesNotice: Localized;
  /** Fecha de la versión vigente (texto libre, p. ej. «1 de noviembre de 2026») */
  effectiveDate: Localized;
  /** URLs públicas (Google Play las pide): se rellenan al desplegar /legal-site en un hosting */
  publicUrls: { privacy: string | null; terms: string | null; accountDeletion: string | null };
  /** Solo el responsable lo pone a true tras la revisión profesional. Mientras sea false, los textos dicen BORRADOR. */
  reviewedByProfessional: boolean;
}

export const LEGAL_CONFIG: LegalConfig = {
  controllerName: null,
  controllerAddress: null,
  contactEmail: null,
  minimumAge: null,
  governingLaw: { es: null, en: null },
  suspensionPolicy: { es: null, en: null },
  changesNotice: { es: null, en: null },
  effectiveDate: { es: null, en: null },
  publicUrls: { privacy: null, terms: null, accountDeletion: null },
  reviewedByProfessional: false,
};

/** Marcadores que delatan un dato sin rellenar (los busca check:release en los textos visibles). */
export const PENDING = { es: 'PENDIENTE DE DATOS DEL RESPONSABLE', en: 'PENDING CONTROLLER DETAILS' } as const;
export const PLACEHOLDER_RE = /PENDIENTE|PENDING|TODO|CHANGE_ME|FIXME|BORRADOR|DRAFT/;

/** Qué falta para poder publicar (lista vacía = completo). */
export function missingLegalFields(c: LegalConfig = LEGAL_CONFIG): string[] {
  const out: string[] = [];
  if (!c.controllerName) out.push('controllerName');
  if (!c.controllerAddress) out.push('controllerAddress');
  if (!c.contactEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c.contactEmail)) out.push('contactEmail');
  if (!c.minimumAge || c.minimumAge < 1) out.push('minimumAge');
  for (const k of ['governingLaw', 'suspensionPolicy', 'changesNotice', 'effectiveDate'] as const) {
    if (!c[k].es || !c[k].en) out.push(k);
  }
  if (!c.reviewedByProfessional) out.push('reviewedByProfessional');
  return out;
}
