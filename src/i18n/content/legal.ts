// Política de privacidad y términos de uso (BORRADOR) en cada idioma de interfaz.
// No es un texto legal revisado ni afirma cumplir ninguna normativa. Describe lo que hace el código
// (revisado el 2026-10-10: tablas, Edge Functions, retención en _purge_old_records, borrado en cascada;
//  2026-10-31: Anthropic (evaluaciones), anuncios recompensados opcionales solo para adultos (AdMob + UMP), comprobación de edad,
//  borradores de Parler y «Mis audios», contador de usos de IA.
//  2026-10-11: AI Gateway — registro de uso de IA solo con metadatos, cuotas, retención 90 días, exportación y borrado).
// Lo que solo puede decidir el responsable sale de src/config/legal.ts (único sitio): si falta, se muestra PENDIENTE.
// Mientras reviewedByProfessional = false, los títulos dicen BORRADOR. Las páginas web públicas se generan de AQUÍ
// (scripts/build-legal-site.mjs): mismo contenido, sin copias que se desactualicen.
import { LEGAL_CONFIG as C, PENDING } from '../../config/legal.ts';
import type { InterfaceLanguage } from '../core.ts';

const REVIEWED = C.reviewedByProfessional;
/** Valor configurado o el marcador PENDIENTE (nunca un dato inventado). */
const v = (x: string | number | null, lang: 'es' | 'en') => (x === null || x === '' ? PENDING[lang] : String(x));

export interface LegalSection { title: string; paragraphs: string[] }
export interface LegalDocument {
  draftTitle: string;
  draftNotice: string;
  version: string;
  privacyTitle: string;
  privacy: LegalSection[];
  termsTitle: string;
  terms: LegalSection[];
}

const es: LegalDocument = {
  draftTitle: REVIEWED ? '' : 'BORRADOR — REVISAR ANTES DE PUBLICAR',
  draftNotice: REVIEWED ? '' : 'Estos textos son un borrador orientativo que describe lo que hace la app. No han sido revisados por un profesional del derecho y no garantizan el cumplimiento de ninguna normativa.',
  version: REVIEWED ? `Versión vigente desde ${v(C.effectiveDate.es, 'es')}` : 'Borrador · 31 de octubre de 2026',
  privacyTitle: REVIEWED ? 'Política de privacidad' : 'Política de privacidad (BORRADOR)',
  privacy: [
    { title: '1. Responsable y contacto', paragraphs: [
      `Responsable del tratamiento: ${v(C.controllerName, 'es')}. Domicilio: ${v(C.controllerAddress, 'es')}.`,
      `Contacto para privacidad, derechos y borrado de datos: ${v(C.contactEmail, 'es')}.`,
    ] },
    { title: '2. Datos de tu cuenta', paragraphs: [
      'Email, nombre de usuario e idioma de la app. La contraseña la gestiona Supabase Auth: OuiOui no la ve ni la guarda.',
    ] },
    { title: '3. Datos de aprendizaje', paragraphs: [
      'Progreso en la Ruta, respuestas a los ejercicios, errores y evidencias de aprendizaje (qué aciertas y fallas en cada punto de gramática), repasos de vocabulario (FSRS), XP, vidas, gemas, racha y liga.',
      'Tu objetivo (por ejemplo, DELF B1 y su fecha), el tiempo de estudio semanal, el plan de la semana y el resultado del test de nivel.',
      'Préparer le DELF: tus intentos, notas y el borrador de la Production écrite (se guarda en el servidor para no perderlo).',
      'Escenarios: las decisiones que tomas y lo que dices en ellos. Favoritos, frases de Mon carnet (con sus correcciones y lo que decidiste) y tus tarjetas de vocabulario personal.',
    ] },
    { title: '4. Lo que escribes y lo que dices', paragraphs: [
      'Écrire: tus textos y sus correcciones.',
      'Parler, Shadowing, la parte oral del DELF y Conversation por voz: la grabación se envía al servidor de OuiOui para transcribirla y NO se guarda. Se guardan la transcripción, la duración y el feedback.',
      'Parler (respuesta libre): primero se transcribe tu grabación y puedes revisar y editar el texto antes de enviarlo a corregir. Si no lo envías, ese borrador se borra solo a los 14 días. Al corregirlo, «Mis audios» guarda en tu cuenta la transcripción original, tu versión editada, la nota y las correcciones.',
      'Conversation: tus mensajes y el resumen final. Los mensajes se borran automáticamente a los 12 meses (el resumen se conserva).',
      'Antes de tu primera grabación la app te recuerda brevemente qué pasa con tu voz.',
    ] },
    { title: '5. Inteligencia artificial', paragraphs: [
      'La corrección de Écrire y del carnet, la transcripción y el feedback de Parler, Conversation (incluido el contexto de un escenario: tus decisiones y lo que ya dijiste), los mazos, las sugerencias y los ejercicios extra envían el texto o el audio necesario a un proveedor de IA a través del servidor de OuiOui.',
      'Proveedores actuales: Anthropic (modelo Claude Haiku) corrige tus textos de Écrire, Mon carnet y el DELF escrito, y evalúa tus respuestas de Parler y del DELF oral; Groq responde en Conversation y en los escenarios, hace los resúmenes, los ejercicios extra, los mazos y las sugerencias, y transcribe tu voz. A cada proveedor se le envía solo lo necesario para esa función y un identificador seudónimo (un resumen criptográfico de tu cuenta), nunca tu email ni tu nombre. El audio se envía solo para transcribirlo y no se guarda en OuiOui.',
      'Cada proveedor trata los datos según sus propias condiciones y políticas de privacidad (por ejemplo, plazos de conservación).',
      'Tienes 5 usos gratuitos de IA al día, compartidos entre todas las funciones, más los usos extra que consigas viendo anuncios opcionales si eres adulto (apartado 12). OuiOui guarda ese contador y tus usos extra con tu cuenta mientras la tengas.',
      'Para proteger el servicio y controlar su coste, OuiOui registra el USO de la IA con tu cuenta: qué función, cuándo, si funcionó, cuánto ocupó (tokens o segundos de audio), cuánto tardó y su coste estimado. Ese registro NO guarda lo que escribes, lo que dices, la transcripción, el audio ni las respuestas de la IA. Sirve para los límites de uso diarios, para detectar abusos (por ejemplo, demasiadas peticiones seguidas, que pueden bloquear la IA unos minutos) y para no superar el presupuesto. Solo es accesible para OuiOui, nunca para otros usuarios.',
      'Cada función con IA tiene un límite de uso diario y la IA puede pausarse temporalmente para todos si se alcanza el presupuesto o el proveedor falla; el resto de la app sigue funcionando sin IA.',
      'El feedback de la IA es orientativo: puede contener errores y puedes reportarlo con «⋯ → Reportar problema».',
    ] },
    { title: '6. Transcripción en vivo (experimental)', paragraphs: [
      'Está desactivada en la app normal. Si se activa en una versión de prueba, usa el reconocimiento de voz de tu sistema (Google en Android, Apple en iOS) para enseñar un texto provisional mientras grabas; ese texto no se guarda y la corrección usa siempre la transcripción final.',
    ] },
    { title: '6 bis. Funciones del test cerrado', paragraphs: [
      'Cartes express por voz: usa el reconocimiento de voz de tu sistema (Google en Android, Apple en iOS). Si tu dispositivo lo permite, el reconocimiento se hace en el propio dispositivo; si no, el sistema puede enviar el audio a su proveedor según sus propias condiciones. OuiOui no guarda ninguna grabación ni la transcripción: solo se usa para comprobar tu respuesta en ese momento. El micrófono se desactiva al terminar o salir de la sesión.',
      'Escuchas y lecturas: los textos son originales de OuiOui y se leen con la voz de tu dispositivo, sin enviar nada. Tus respuestas y resultados se guardan en tu dispositivo.',
      'Expresión libre: el texto que escribes o dictas se envía al servidor de OuiOui y a su proveedor de IA para evaluarlo, igual que Écrire. El historial de tus textos se guarda en tu dispositivo y puedes borrarlo.',
      'Actividad de práctica: para dar XP y logros sin duplicados, el servidor registra de qué tipo fue la actividad (sesión de tarjetas, práctica de verbos, lectura o expresión), una referencia, el XP concedido y, en Cartes, los identificadores de las tarjetas superadas. Se borra al eliminar la cuenta.',
      'Reportes del test cerrado: si usas «Reportar un problema», se guardan la categoría, la pantalla, el identificador de la actividad, el nivel, la versión de la app, el sistema operativo y el comentario que escribas (máximo 600 caracteres). No se adjuntan grabaciones ni tus respuestas. Se borran al eliminar la cuenta.',
    ] },
    { title: '7. Estadísticas de uso anónimas', paragraphs: [
      'Para saber qué funciona, la app registra eventos de uso: qué pantalla se abre, si una lección o un examen se empieza y se termina, errores de red y fallos de la app.',
      'Estos eventos NO llevan tu cuenta, tu email ni un identificador de tu móvil, ni nada de lo que escribes o dices. Se borran a los 13 meses.',
      'Puedes desactivarlos en Perfil → Privacidad y datos.',
    ] },
    { title: '8. Dónde se guardan', paragraphs: [
      'En Supabase (base de datos, autenticación y funciones del servidor), con la base de datos en la Unión Europea (Irlanda). Anthropic, Groq y, si eliges ver anuncios, Google pueden tratar datos fuera de tu país o del Espacio Económico Europeo; sus condiciones se aplican a ese tratamiento.',
      'La voz del dispositivo (lectura en voz alta), los ajustes de sonido y algunos borradores funcionan o se guardan solo en tu móvil.',
    ] },
    { title: '9. Cuánto tiempo', paragraphs: [
      'Mientras tengas la cuenta. Además: registros de seguridad, 90 días; registro de uso de la IA (metadatos con tu cuenta), 90 días, y totales diarios sin identificar, 13 meses; registro antiguo de la IA (anterior al 11/10/2026), sin identificar a los 180 días; mensajes de Conversation, 12 meses; reportes de contenido cerrados, 12 meses; borradores de transcripción de Parler sin enviar, 14 días; sesiones de anuncios y su registro, 60 días; estadísticas anónimas, 13 meses. Mientras tengas la cuenta también se conservan tu banda de edad (adulto / no adulto), tu contador de usos de IA y tus usos extra.',
    ] },
    { title: '10. Tus opciones', paragraphs: [
      'Perfil → Privacidad y datos: exportar tus datos (un fichero con tu perfil, progreso, evidencias, favoritos, carnet, vocabulario personal y tu registro de uso de la IA), desactivar las estadísticas anónimas y eliminar tu cuenta.',
      'Al eliminar la cuenta se borran tu usuario, todos tus datos de aprendizaje y tu registro de uso de la IA. Los totales diarios de uso (sin identificar), el registro antiguo de la IA y los reportes de contenido que hubieras enviado quedan sin identificar.',
      'Para cualquier otra solicitud, usa el contacto de «Ayuda y contacto».',
    ] },
    { title: '11. Lo que ven otras personas y lo que no hacemos', paragraphs: [
      'En la liga semanal, otros alumnos ven tu nombre de usuario, la inicial de tu avatar y tu XP de la semana. Nunca tu email.',
      'OuiOui no vende datos. No hay anuncios para menores de edad ni para quien no haya indicado su edad; los anuncios son opcionales, solo para personas adultas, y se explican en el apartado 12.',
    ] },
    { title: '12. Anuncios opcionales (solo personas adultas)', paragraphs: [
      'Para conseguir un uso extra de IA puedes elegir ver un anuncio recompensado de Google AdMob. Es siempre opcional: sin anuncios sigues usando OuiOui y tus 5 usos gratuitos diarios. Solo se ofrece a personas adultas (18 años o más) que hayan indicado su edad; si eres menor de edad o no la has indicado, no se muestran anuncios ni se inicia el componente de publicidad.',
      'Comprobación de edad: te pedimos tu año de nacimiento solo para decidir si puedes ver anuncios. No lo guardamos: conservamos únicamente si eres adulto o no y cuándo se comprobó. Es una declaración tuya, no una verificación de documentos.',
      'Consentimiento: antes del primer anuncio, Google te muestra un formulario de consentimiento (Google User Messaging Platform) cuando la normativa de tu región lo exige. Puedes cambiar tu elección en Ayuda y contacto → Opciones de privacidad de anuncios. Por defecto se piden anuncios no personalizados.',
      'Qué recibe Google: al ver un anuncio, Google AdMob puede tratar datos de tu dispositivo (por ejemplo, el identificador de publicidad, la dirección IP y datos del dispositivo y de la app) según su propia política de privacidad. OuiOui no envía a Google tu email, tu nombre, tus textos ni tus grabaciones: solo un identificador aleatorio de esa sesión de anuncio.',
      'Recompensa: Google avisa al servidor de OuiOui de que has visto el anuncio y, tras verificar su firma, se añade 1 uso extra a tu cuenta. Valores actuales: máximo 3 anuncios al día y 5 usos extra acumulados; los usos extra caducan a los 7 días. Guardamos una sesión por anuncio (identificador aleatorio, estado y fecha) durante 60 días.',
    ] },
  ],
  termsTitle: REVIEWED ? 'Términos de uso' : 'Términos de uso (BORRADOR)',
  terms: [
    { title: '1. El servicio', paragraphs: ['OuiOui es una app para aprender francés. Es gratuita y no incluye compras: las gemas no tienen valor económico. Puede cambiar, interrumpirse o tener errores.'] },
    { title: '2. Tu cuenta', paragraphs: [
      'Eres responsable de tu contraseña. Elige un nombre de usuario respetuoso: aparece en la liga.',
      `Edad mínima para usar la app: ${C.minimumAge ? `${C.minimumAge} años` : PENDING.es}. Los anuncios opcionales para conseguir usos extra de IA son solo para personas adultas (18 años o más).`,
    ] },
    { title: '3. Contenido educativo', paragraphs: [
      'Los ejercicios y textos de OuiOui son propios. «Préparer le DELF» es preparación y simulación: no es un examen oficial, no lo certifica y OuiOui no está vinculado a los organismos que organizan el DELF. Las notas y estimaciones son orientativas.',
    ] },
    { title: '4. Inteligencia artificial', paragraphs: ['El contenido y el feedback generados por IA pueden contener errores. No sustituyen a un profesor. Puedes reportarlos desde la app.'] },
    { title: '5. Lo que tú creas', paragraphs: ['Lo que escribes o dices sigue siendo tuyo. Nos permites tratarlo solo para darte el servicio (guardarlo, corregirlo y mostrártelo).'] },
    { title: '6. Uso indebido', paragraphs: ['No intentes alterar el funcionamiento de la app, acceder a datos de otras personas, abusar de las funciones de IA ni usarlas para generar contenido ilegal u ofensivo.'] },
    { title: '7. Disponibilidad y límites', paragraphs: ['El servicio se ofrece tal cual, sin garantía de disponibilidad. Las funciones de IA tienen 5 usos gratuitos diarios en total (más los extra que consigas con anuncios opcionales) y pueden tener límites adicionales.'] },
    { title: '8. Propiedad intelectual', paragraphs: ['El nombre, el diseño y los textos de OuiOui pertenecen a su titular. Las bibliotecas de código abierto se listan en «Acerca de» con su licencia. DELF es una marca de su titular.'] },
    { title: '9. Baja', paragraphs: [`Puedes eliminar tu cuenta cuando quieras desde la app. Suspensión de una cuenta por uso indebido: ${v(C.suspensionPolicy.es, 'es')}.`] },
    { title: '10. Cambios y ley aplicable', paragraphs: [`Cambios en estos términos: ${v(C.changesNotice.es, 'es')}.`, `Ley aplicable: ${v(C.governingLaw.es, 'es')}.`] },
  ],
};

const en: LegalDocument = {
  draftTitle: REVIEWED ? '' : 'DRAFT — REVIEW BEFORE PUBLISHING',
  draftNotice: REVIEWED ? '' : 'These texts are an indicative draft describing what the app does. They have not been reviewed by a legal professional and do not guarantee compliance with any regulation.',
  version: REVIEWED ? `In force since ${v(C.effectiveDate.en, 'en')}` : 'Draft · October 31, 2026',
  privacyTitle: REVIEWED ? 'Privacy policy' : 'Privacy policy (DRAFT)',
  privacy: [
    { title: '1. Controller and contact', paragraphs: [
      `Data controller: ${v(C.controllerName, 'en')}. Address: ${v(C.controllerAddress, 'en')}.`,
      `Contact for privacy, your rights and data deletion: ${v(C.contactEmail, 'en')}.`,
    ] },
    { title: '2. Your account data', paragraphs: [
      'Email, username and app language. The password is handled by Supabase Auth: OuiOui never sees or stores it.',
    ] },
    { title: '3. Learning data', paragraphs: [
      'Path progress, exercise answers, mistakes and learning evidence (what you get right and wrong for each grammar point), vocabulary reviews (FSRS), XP, lives, gems, streak and league.',
      'Your goal (for example, DELF B1 and its date), weekly study time, the weekly plan and the level test result.',
      'Préparer le DELF: your attempts, scores and the Production écrite draft (stored on the server so it is never lost).',
      'Scenarios: the decisions you make and what you say in them. Favourites, Mon carnet sentences (with their corrections and what you decided) and your personal vocabulary cards.',
    ] },
    { title: '4. What you write and say', paragraphs: [
      'Écrire: your texts and their corrections.',
      'Parler, Shadowing, the DELF speaking task and voice Conversation: the recording is sent to the OuiOui server to be transcribed and is NOT stored. The transcript, duration and feedback are stored.',
      'Parler (free answer): your recording is transcribed first and you can review and edit the text before sending it for correction. If you do not send it, that draft is deleted automatically after 14 days. Once corrected, "My audios" stores in your account the original transcript, your edited version, the score and the corrections.',
      'Conversation: your messages and the final summary. Messages are deleted automatically after 12 months (the summary is kept).',
      'Before your first recording the app briefly reminds you what happens to your voice.',
    ] },
    { title: '5. Artificial intelligence', paragraphs: [
      'Écrire and notebook corrections, Parler transcription and feedback, Conversation (including a scenario\'s context: your decisions and what you already said), decks, suggestions and extra exercises send the necessary text or audio to an AI provider through the OuiOui server.',
      'Current providers: Anthropic (Claude Haiku model) corrects your Écrire, Mon carnet and written DELF texts and evaluates your Parler and spoken DELF answers; Groq answers in Conversation and scenarios, writes the summaries, extra exercises, decks and suggestions, and transcribes your voice. Each provider receives only what that feature needs and a pseudonymous identifier (a cryptographic digest of your account), never your email or your name. Audio is sent only to be transcribed and is not stored by OuiOui.',
      'Each provider processes data under its own terms and privacy policies (for example, retention periods).',
      'You get 5 free AI uses per day, shared across all features, plus any bonus uses you earn by watching optional ads if you are an adult (section 12). OuiOui keeps that counter and your bonus uses with your account for as long as you have it.',
      'To protect the service and control its cost, OuiOui logs your AI USAGE with your account: which feature, when, whether it worked, its size (tokens or seconds of audio), how long it took and its estimated cost. This log does NOT store what you write or say, the transcript, the audio or the AI\'s answers. It is used for daily usage limits, to detect abuse (for example, too many requests in a row, which can pause the AI for a few minutes) and to stay within budget. Only OuiOui can access it, never other users.',
      'Each AI feature has a daily usage limit, and the AI may be paused for everyone if the budget is reached or the provider fails; the rest of the app keeps working without AI.',
      'AI feedback is indicative: it may contain mistakes, and you can report it with "⋯ → Report a problem".',
    ] },
    { title: '6. Live transcription (experimental)', paragraphs: [
      'It is off in the normal app. If it is turned on in a test version, it uses your system\'s speech recognition (Google on Android, Apple on iOS) to show provisional text while you record; that text is not stored and corrections always use the final transcript.',
    ] },
    { title: '6 bis. Closed-test features', paragraphs: [
      'Cartes express by voice: it uses your system’s speech recognition (Google on Android, Apple on iOS). If your device supports it, recognition happens on the device; otherwise the system may send the audio to its provider under its own terms. OuiOui stores no recording or transcript: it is only used to check your answer at that moment. The microphone is turned off when you finish or leave the session.',
      'Listening and reading: the texts are original to OuiOui and are read with your device’s voice; nothing is sent. Your answers and results are stored on your device.',
      'Free expression: the text you type or dictate is sent to the OuiOui server and its AI provider to be evaluated, like Écrire. Your text history is stored on your device and you can delete it.',
      'Practice activity: to award XP and achievements without duplicates, the server records the type of activity (card session, verb practice, reading or expression), a reference, the XP granted and, in Cartes, the identifiers of the cards you passed. It is deleted when you delete your account.',
      'Closed-test reports: if you use "Report a problem", the category, screen, activity identifier, level, app version, operating system and the comment you write (up to 600 characters) are stored. No recordings or your answers are attached. They are deleted when you delete your account.',
    ] },
    { title: '7. Anonymous usage statistics', paragraphs: [
      'To learn what works, the app records usage events: which screen opens, whether a lesson or an exam is started and finished, network errors and app failures.',
      'These events do NOT carry your account, your email or an identifier of your phone, nor anything you write or say. They are deleted after 13 months.',
      'You can turn them off in Profile → Privacy and data.',
    ] },
    { title: '8. Where it is stored', paragraphs: [
      'In Supabase (database, authentication and server functions), with the database in the European Union (Ireland). Anthropic, Groq and, if you choose to watch ads, Google may process data outside your country or the European Economic Area; their terms apply to that processing.',
      'The device voice (reading aloud), sound settings and some drafts work or are stored only on your phone.',
    ] },
    { title: '9. How long', paragraphs: [
      'For as long as you have the account. Also: security logs, 90 days; AI usage log (metadata linked to your account), 90 days, and de-identified daily totals, 13 months; older AI log (before 11/10/2026), de-identified after 180 days; Conversation messages, 12 months; closed content reports, 12 months; unsent Parler transcript drafts, 14 days; ad sessions and their log, 60 days; anonymous statistics, 13 months. For as long as you have the account we also keep your age band (adult / not adult), your AI use counter and your bonus uses.',
    ] },
    { title: '10. Your choices', paragraphs: [
      'Profile → Privacy and data: export your data (a file with your profile, progress, evidence, favourites, notebook, personal vocabulary and your AI usage log), turn off anonymous statistics and delete your account.',
      'Deleting the account deletes your user, all your learning data and your AI usage log. De-identified daily usage totals, the older AI log and any content reports you sent are left unidentified.',
      'For any other request, use the contact in "Help and contact".',
    ] },
    { title: '11. What others see and what we do not do', paragraphs: [
      'In the weekly league, other learners see your username, your avatar initial and your weekly XP. Never your email.',
      'OuiOui does not sell data. There are no ads for minors or for anyone who has not stated their age; ads are optional, for adults only, and are explained in section 12.',
    ] },
    { title: '12. Optional ads (adults only)', paragraphs: [
      'To earn an extra AI use you can choose to watch a rewarded ad from Google AdMob. It is always optional: without ads you keep using OuiOui and your 5 free daily uses. It is offered only to adults (18 or older) who have stated their age; if you are a minor or have not stated your age, no ads are shown and the advertising component is not started.',
      'Age check: we ask for your year of birth only to decide whether you can watch ads. We do not store it: we only keep whether you are an adult or not and when it was checked. It is your own statement, not a document verification.',
      'Consent: before the first ad, Google shows you a consent form (Google User Messaging Platform) when the rules in your region require it. You can change your choice in Help and contact → Ad privacy options. Non-personalized ads are requested by default.',
      'What Google receives: when you watch an ad, Google AdMob may process data from your device (for example the advertising ID, IP address and device and app data) under its own privacy policy. OuiOui does not send Google your email, your name, your texts or your recordings: only a random identifier for that ad session.',
      'Reward: Google tells the OuiOui server that you watched the ad and, after verifying its signature, 1 extra use is added to your account. Current values: at most 3 ads per day and 5 bonus uses stored; bonus uses expire after 7 days. We keep one session per ad (random identifier, status and date) for 60 days.',
    ] },
  ],
  termsTitle: REVIEWED ? 'Terms of use' : 'Terms of use (DRAFT)',
  terms: [
    { title: '1. The service', paragraphs: ['OuiOui is an app for learning French. It is free and has no purchases: gems have no monetary value. It may change, be interrupted or contain errors.'] },
    { title: '2. Your account', paragraphs: [
      'You are responsible for your password. Choose a respectful username: it appears in the league.',
      `Minimum age to use the app: ${C.minimumAge ? `${C.minimumAge} years` : PENDING.en}. Optional ads to earn extra AI uses are for adults only (18 or older).`,
    ] },
    { title: '3. Educational content', paragraphs: [
      'OuiOui\'s exercises and texts are its own. "Préparer le DELF" is preparation and practice: it is not an official exam, it does not certify anything and OuiOui is not linked to the bodies that run the DELF. Scores and estimates are indicative.',
    ] },
    { title: '4. Artificial intelligence', paragraphs: ['AI-generated content and feedback may contain mistakes. They do not replace a teacher. You can report them from the app.'] },
    { title: '5. What you create', paragraphs: ['What you write or say remains yours. You allow us to process it only to provide the service (store it, correct it and show it to you).'] },
    { title: '6. Misuse', paragraphs: ['Do not try to tamper with the app, access other people\'s data, abuse the AI features or use them to generate illegal or offensive content.'] },
    { title: '7. Availability and limits', paragraphs: ['The service is provided as is, with no availability guarantee. AI features have 5 free uses per day in total (plus any extra ones you earn with optional ads) and may have additional limits.'] },
    { title: '8. Intellectual property', paragraphs: ['The OuiOui name, design and texts belong to their owner. Open-source libraries are listed in "About" with their licence. DELF is a trademark of its owner.'] },
    { title: '9. Leaving', paragraphs: [`You can delete your account at any time from the app. Suspending an account for misuse: ${v(C.suspensionPolicy.en, 'en')}.`] },
    { title: '10. Changes and governing law', paragraphs: [`Changes to these terms: ${v(C.changesNotice.en, 'en')}.`, `Governing law: ${v(C.governingLaw.en, 'en')}.`] },
  ],
};

export const LEGAL: Record<InterfaceLanguage, LegalDocument> = { 'es-ES': es, en };
