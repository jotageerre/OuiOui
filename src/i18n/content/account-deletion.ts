// Página pública «Solicitar la eliminación de la cuenta» (Google Play exige una URL externa). Describe SOLO lo que
// hace el código: borrado en la app (Edge Function delete-account → CASCADE en todas las tablas del alumno) y,
// sin acceso a la app, por email al contacto de src/config/legal.ts. Se genera con scripts/build-legal-site.mjs.
import { LEGAL_CONFIG as C, PENDING } from '../../config/legal.ts';

export interface DeletionPage { title: string; intro: string; sections: { title: string; items: string[] }[] }

const email = (lang: 'es' | 'en') => C.contactEmail ?? PENDING[lang];

export const ACCOUNT_DELETION: Record<'es' | 'en', DeletionPage> = {
  es: {
    title: 'OuiOui · Eliminar tu cuenta y tus datos',
    intro: 'Puedes eliminar tu cuenta de OuiOui y todos los datos asociados en cualquier momento.',
    sections: [
      { title: 'Desde la app (inmediato)', items: [
        'Abre OuiOui e inicia sesión.',
        'Ve a Perfil → Privacidad y datos → «Eliminar mi cuenta».',
        'Escribe ELIMINAR y tu contraseña para confirmar. La cuenta se borra al momento.',
      ] },
      { title: 'Si ya no tienes acceso a la app', items: [
        `Escribe a ${email('es')} desde el email de tu cuenta con el asunto «Eliminar mi cuenta de OuiOui».`,
        'Por seguridad, solo se atienden solicitudes enviadas desde el email de la cuenta.',
      ] },
      { title: 'Qué se elimina', items: [
        'Tu cuenta (email, nombre de usuario, contraseña) y tu perfil.',
        'Tu progreso: ruta, lecciones, repasos (FSRS), errores, evidencias de aprendizaje, plan semanal, logros, gemas y liga.',
        'Lo que creaste: textos de Écrire, transcripciones de Parler, conversaciones, favoritos, notas del carnet, vocabulario personal, intentos DELF y misiones.',
        'Tu registro de uso de la IA (metadatos de consumo).',
      ] },
      { title: 'Qué se conserva sin identificarte', items: [
        'Estadísticas de uso anónimas (nunca estuvieron asociadas a tu cuenta).',
        'Totales diarios de uso de la IA y registros de seguridad, sin tu cuenta.',
        'Reportes de contenido que hubieras enviado, desvinculados de tu cuenta.',
      ] },
      { title: 'Plazo', items: ['El borrado desde la app es inmediato. Las solicitudes por email se atienden lo antes posible.'] },
    ],
  },
  en: {
    title: 'OuiOui · Delete your account and data',
    intro: 'You can delete your OuiOui account and all associated data at any time.',
    sections: [
      { title: 'From the app (immediate)', items: [
        'Open OuiOui and log in.',
        'Go to Profile → Privacy and data → "Delete my account".',
        'Type DELETE and your password to confirm. The account is deleted right away.',
      ] },
      { title: 'If you no longer have access to the app', items: [
        `Email ${email('en')} from your account's email address with the subject "Delete my OuiOui account".`,
        'For security, only requests sent from the account\'s email address are handled.',
      ] },
      { title: 'What is deleted', items: [
        'Your account (email, username, password) and your profile.',
        'Your progress: path, lessons, reviews (FSRS), mistakes, learning evidence, weekly plan, achievements, gems and league.',
        'What you created: Écrire texts, Parler transcripts, conversations, favourites, notebook notes, personal vocabulary, DELF attempts and missions.',
        'Your AI usage log (consumption metadata).',
      ] },
      { title: 'What is kept without identifying you', items: [
        'Anonymous usage statistics (never linked to your account).',
        'Daily AI usage totals and security logs, without your account.',
        'Content reports you sent, unlinked from your account.',
      ] },
      { title: 'Timing', items: ['Deleting from the app is immediate. Email requests are handled as soon as possible.'] },
    ],
  },
};
