export const levels = {
  A2: 'Plataforma',
  B1: 'Umbral',
  B2: 'Avanzado',
  C1: 'Autonomía',
};

export const profile = {
  title: 'Perfil',
  avatarOf: 'Avatar de {{name}}',
  weeklyXp: '{{count}} XP esta semana',
  stats: {
    streak: 'Racha actual',
    bestStreak: 'Mejor racha',
    wordsLearned: 'Palabras aprendidas',
    mastered: 'Dominadas',
    reviews: 'Repasos',
    nodes: 'Nodos completados',
    writings: 'Écrits',
    speaking: 'Ejercicios orales',
    accuracy: 'Precisión',
    studyTime: 'Tiempo de estudio (aprox.)',
    hoursMinutes: '{{h}} h {{m}} min',
    minutesOnly: '{{m}} min',
  },
  badges: 'Insignias ({{have}}/{{total}})',
  menu: {
    shop: 'Vidas, gemas y racha',
    league: 'Liga semanal',
    privacy: 'Privacidad y datos',
    about: 'Acerca de OuiOui',
  },
  logout: 'Cerrar sesión',
  logoutConfirm: '¿Cerrar sesión?',
  logoutFailed: 'No se pudo cerrar sesión',
  memberSince: 'Miembro desde {{date}}',
  weekly: {
    title: 'Esta semana',
    goal: '{{total}} / {{goal}} puntos',
    days: ['L', 'M', 'X', 'J', 'V', 'S', 'D'].join(','),
  },
};

export const privacy = {
  title: 'Privacidad y datos',
  lead: 'Qué datos guarda OuiOui y para qué.',
  items: {
    account: { title: 'Tu cuenta', text: 'Email, nombre de usuario, idioma y contraseña (cifrada por Supabase Auth).' },
    learning: { title: 'Tu aprendizaje', text: 'Progreso, respuestas, errores, repasos, XP, vidas, gemas, racha y liga.' },
    writing: { title: 'Écrire', text: 'Tus textos y sus correcciones.' },
    speaking: { title: 'Tu voz (Parler, Shadowing, DELF, Conversation)', text: 'Las grabaciones se envían para transcribirlas y no se guardan: solo la transcripción y el feedback. Los mensajes de Conversation se borran a los 12 meses.' },
    ai: { title: 'Inteligencia artificial', text: 'Lo que corriges o conversas con la IA (también las frases del carnet que pides corregir) se envía a Groq desde el servidor, con un identificador seudónimo, nunca tu email.' },
    noTracking: { title: 'Sin venta de datos', text: 'No vendemos tus datos. Los anuncios son opcionales y solo para personas adultas. Las estadísticas de uso son anónimas y puedes desactivarlas aquí abajo.' },
    league: { title: 'Liga semanal', text: 'Otros alumnos ven tu nombre de usuario, tu inicial y tu XP semanal. Nunca tu email.' },
  },
  legal: 'Política de privacidad y términos (borrador)',
  legalTitle: 'Privacidad y términos',
  deleteAccount: 'Eliminar mi cuenta',
};

export const about = {
  title: 'Acerca de OuiOui',
  version: 'Versión {{version}}',
  support: 'Soporte',
  supportText: 'Contacto de soporte: pendiente de definir antes de publicar la app.',
  contentTitle: 'Contenido e inteligencia artificial',
  contentText: 'Los ejercicios de la Ruta, la gramática, los escenarios de Conversation y las consignas de Écrire y Parler son contenido propio de OuiOui. Las correcciones, la conversación, algunos mazos y la práctica extra se generan con IA (Groq) y pueden contener errores: repórtalos con «⋯ → Reportar problema».',
  soundTitle: 'Sonido',
  soundText: 'Música de fondo: ninguna. OuiOui utiliza únicamente efectos de sonido breves asociados a eventos y audio educativo solicitado o requerido por el ejercicio. No existen canciones, loops, música ambiental, música de menú ni música durante las lecciones. Los efectos son originales, creados para OuiOui.',
  licenses: 'Licencias de código abierto',
};

export const deleteAccount = {
  title: 'Eliminar mi cuenta',
  whatTitle: 'Qué se borra',
  what: {
    user: 'Tu usuario (email, nombre y contraseña).',
    progress: 'Tu progreso: Ruta, XP, vidas, gemas, racha, liga e insignias.',
    content: 'Tus mazos, repasos, textos de Écrire, intentos de Parler y conversaciones.',
    ai: 'Los registros de uso de la IA quedan sin identificar.',
  },
  warning: 'Esta acción es definitiva. Si solo quieres descansar, puedes cerrar sesión.',
  password: 'Tu contraseña',
  typeWord: 'Escribe {{word}} para confirmar',
  word: 'ELIMINAR',
  button: 'Eliminar mi cuenta',
  confirmTitle: '¿Eliminar tu cuenta para siempre?',
  confirmBody: 'Se borrarán tu progreso, tus mazos, tus textos y tus conversaciones. No se puede deshacer.',
  doneTitle: 'Cuenta eliminada',
  doneBody: 'Tus datos se han borrado. ¡Gracias por aprender con OuiOui!',
  wrongPassword: 'Contraseña incorrecta.',
  tooMany: 'Demasiados intentos. Prueba dentro de una hora.',
  failed: 'No se pudo eliminar la cuenta. Inténtalo de nuevo.',
};
