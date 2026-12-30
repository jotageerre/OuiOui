// Production readiness (2026-10-10): ruta inexistente, fallo de pantalla, ayuda y contacto, voz y micrófono,
// exportar datos, estadísticas anónimas y pequeños avisos de formularios.
export const notFound = {
  title: 'Esta pantalla no existe',
  body: 'Puede que el enlace sea antiguo o esté incompleto.',
  home: 'Volver al inicio',
};

export const fallback = {
  title: 'Algo ha ido mal',
  body: 'Esta pantalla ha fallado. Tu progreso está guardado en el servidor.',
  retry: 'Reintentar',
  home: 'Volver al inicio',
};

export const help = {
  title: 'Ayuda y contacto',
  supportTitle: 'Soporte',
  email: 'Email de soporte',
  emailPending: 'PENDIENTE: el responsable todavía no ha definido el email de soporte.',
  write: 'Escribir al soporte',
  feedback: 'Enviar comentarios',
  feedbackHint: 'Cuéntanos qué mejorarías o qué no ha funcionado. Se abre tu app de correo con la versión de OuiOui ya puesta.',
  feedbackSubject: 'OuiOui · comentarios ({{version}})',
  feedbackBody: 'Cuéntanos qué ha pasado:\n- ¿Qué estabas haciendo?\n- ¿Qué esperabas que pasara?\n- ¿Qué pasó?\n\n(OuiOui {{version}} · build {{build}} · {{platform}})',
  addressTitle: 'Responsable',
  addressPending: 'PENDIENTE DE DATOS DEL RESPONSABLE',
  report: 'Si un ejercicio o una corrección tiene un problema, usa «⋯ → Reportar problema» en el propio ejercicio.',
  legalTitle: 'Documentos',
  privacy: 'Política de privacidad',
  terms: 'Términos de uso',
  about: 'Acerca de OuiOui',
  versionTitle: 'Versión',
  version: 'OuiOui {{version}}',
  build: 'Build {{build}}',
  buildExpoGo: 'Expo Go (desarrollo)',
};

export const voice = {
  noticeTitle: 'Tu voz',
  noticeBody: 'Para corregirte, la grabación se envía al servidor de OuiOui y a su proveedor de IA (Groq) para transcribirla. El audio no se guarda: solo la transcripción y el feedback.',
  record: 'Grabar',
  notNow: 'Ahora no',
};

export const mic = {
  deniedTitle: 'Sin acceso al micrófono',
  denied: 'OuiOui necesita el micrófono para los ejercicios orales. Puedes activarlo en los ajustes del móvil.',
  openSettings: 'Abrir ajustes',
  alternativeConversation: 'Mientras tanto, puedes escribir tus respuestas.',
  alternativeSpeaking: 'Mientras tanto, puedes practicar con Écrire o con el dictado.',
};

export const dataExport = {
  button: 'Exportar mis datos',
  hint: 'Un fichero JSON con tu perfil, progreso, evidencias, favoritos, carnet, vocabulario personal, textos y transcripciones.',
  working: 'Preparando tus datos…',
  done: 'Fichero listo: elige dónde guardarlo o compartirlo.',
  shareUnavailable: 'No se puede compartir un fichero en este dispositivo.',
};

export const analyticsPref = {
  title: 'Estadísticas de uso anónimas',
  text: 'Eventos sin tu cuenta, tu email ni tu contenido (pantallas, lecciones empezadas y terminadas, errores). Ayudan a mejorar OuiOui.',
};

export const forms = {
  studyTimeRange: 'Escribe un número entre 30 y 2100 minutos por semana.',
  carnetSaved: 'Frase guardada en tu carnet.',
  carnetRequired: 'Escribe la frase en francés para guardarla.',
  carnetTooLong: 'La frase es demasiado larga (máximo 500 caracteres).',
};

export const a11y = {
  seeAllMistakes: 'Ver todos mis errores',
};
