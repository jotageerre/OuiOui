// Ressources: biblioteca de recursos EXTERNOS recomendados. OuiOui NO aloja, copia ni redistribuye su contenido:
// solo enlaza a la página oficial y explica cómo aprovecharla. Sin logotipos, artículos ni audios de terceros y sin
// acuerdos con estas organizaciones.
//
// Comprobación de enlaces: ver `linkCheck` (código HTTP de una petición HEAD a la URL oficial, en la fecha indicada).
// El tipo de acceso es ORIENTATIVO (los medios cambian sus condiciones): se indica cuándo se revisó y qué no se pudo comprobar.
import type { Level } from '../lib/types';

export type ResourceSection = 'presse' | 'oral' | 'langue';
export type Skill = 'grammaire' | 'conjugaison' | 'vocabulaire' | 'ecrit' | 'oral' | 'expression_orale' | 'expression_ecrite';
export type Access = 'free' | 'partial' | 'paid' | 'account';

export interface Resource {
  id: string;
  section: ResourceSection;
  name: string;
  /** URL oficial tal y como se proporcionó. */
  url: string;
  /** URL a la que redirige hoy (la que se abre), si es distinta. */
  openUrl: string;
  /** Qué ofrece y a qué público va. */
  description: string;
  contentType: string;
  levels: Level[];
  skills: Skill[];
  /** Cómo aprovecharlo (por nivel o por tarea). */
  tips: string[];
  access: Access;
  accessNote: string;
  /** Transcripciones / subtítulos (solo para audio). */
  transcripts?: string;
  /** Resultado de la comprobación de enlace. */
  linkCheck: { date: string; status: number | null; note: string };
}

const CHECKED = '2026-11-24';

export const RESOURCES: readonly Resource[] = [
  // ------------------------------------------------------------------------------------------ prensa
  {
    id: 'lexpress', section: 'presse', name: "L'Express", url: 'https://www.lexpress.fr/', openUrl: 'https://www.lexpress.fr/',
    description: 'Semanario de actualidad, política, economía y sociedad con reportajes y análisis largos.',
    contentType: 'Revista de actualidad (texto)', levels: ['B2', 'C1'], skills: ['ecrit', 'vocabulaire', 'expression_ecrite'],
    tips: ['Lee solo el titular y el primer párrafo y resume la idea principal en una frase.', 'Anota 5 palabras nuevas y úsalas en una frase propia.', 'B2: busca el argumento principal; C1: identifica la postura del autor y los matices.'],
    access: 'partial', accessNote: 'Parte de los artículos es de pago (suscripción). Comprueba en el propio sitio qué puedes leer gratis.',
    linkCheck: { date: CHECKED, status: 200, note: 'Responde correctamente.' },
  },
  {
    id: '20minutes', section: 'presse', name: '20 Minutes', url: 'https://www.20minutes.fr/', openUrl: 'https://www.20minutes.fr/',
    description: 'Diario gratuito de información general, con noticias breves y un estilo directo.',
    contentType: 'Periódico digital (texto)', levels: ['B1', 'B2'], skills: ['ecrit', 'vocabulaire'],
    tips: ['Ideal para empezar a leer prensa: noticias cortas y frases directas.', 'Elige una noticia de 10 líneas y contesta: ¿qué?, ¿quién?, ¿dónde?, ¿cuándo?, ¿por qué?', 'Lee los titulares de la portada y subraya los verbos en presente histórico.'],
    access: 'free', accessNote: 'Acceso gratuito financiado con publicidad (según su información pública en la fecha de revisión).',
    linkCheck: { date: CHECKED, status: 200, note: 'Responde correctamente.' },
  },
  {
    id: 'nouvelobs', section: 'presse', name: 'Le Nouvel Obs', url: 'https://www.nouvelobs.com/', openUrl: 'https://www.nouvelobs.com/',
    description: 'Semanario de actualidad con dossiers, opinión y cultura.',
    contentType: 'Revista de actualidad (texto)', levels: ['B2', 'C1'], skills: ['ecrit', 'vocabulaire', 'expression_ecrite'],
    tips: ['Fíjate en cómo se estructuran los editoriales (tesis, argumentos, conclusión).', 'Prepara después una opinión de 100 palabras con conectores de consecuencia y oposición.'],
    access: 'partial', accessNote: 'Muchos artículos son para abonados; algunos son gratuitos. Comprueba en el sitio.',
    linkCheck: { date: CHECKED, status: 200, note: 'Responde correctamente.' },
  },
  {
    id: 'leparisien', section: 'presse', name: 'Le Parisien', url: 'https://www.leparisien.fr/', openUrl: 'https://www.leparisien.fr/',
    description: 'Diario de información general con mucha vida cotidiana, sociedad y noticias locales de la región de París.',
    contentType: 'Periódico digital (texto, vídeo)', levels: ['B1', 'B2'], skills: ['ecrit', 'vocabulaire'],
    tips: ['Busca las secciones de sociedad y vida cotidiana: vocabulario muy útil para el día a día.', 'Haz una lista de expresiones de tiempo y de cantidad que aparezcan en un artículo.'],
    access: 'partial', accessNote: 'Mezcla de artículos libres y reservados a abonados.',
    linkCheck: { date: CHECKED, status: 200, note: 'Responde correctamente.' },
  },
  // ------------------------------------------------------------------------------------------ comprensión oral
  {
    id: 'franceinfo', section: 'oral', name: 'Franceinfo · podcasts', url: 'https://www.francetvinfo.fr/replay-radio/emissions-podcasts.html',
    openUrl: 'https://www.franceinfo.fr/replay-radio/emissions-podcasts.html',
    description: 'Boletines y programas de la radio pública de información: noticias, entrevistas y reportajes.',
    contentType: 'Radio y podcast (audio)', levels: ['B2', 'C1'], skills: ['oral', 'vocabulaire'],
    tips: ['Empieza por un boletín corto (3–5 min). Primera escucha: solo el tema. Segunda: cifras y nombres. Tercera: la idea de cada noticia.', 'Escribe 5 palabras que no entiendas, búscalas y vuelve a escuchar.', 'No esperes transcripción en todos los programas.'],
    access: 'free', accessNote: 'Escucha gratuita (según su información pública). El enlace que proporcionaste redirige a franceinfo.fr.',
    transcripts: 'En general sin transcripción completa; algunos programas incluyen resumen escrito.',
    linkCheck: { date: CHECKED, status: 200, note: 'Redirige a franceinfo.fr y responde correctamente.' },
  },
  {
    id: 'franceinter', section: 'oral', name: 'France Inter · émissions', url: 'https://www.franceinter.fr/emissions',
    openUrl: 'https://www.radiofrance.fr/franceinter/podcasts',
    description: 'Radio generalista de la radio pública: actualidad, cultura, humor, ciencia y sociedad.',
    contentType: 'Radio y podcast (audio)', levels: ['B2', 'C1'], skills: ['oral', 'vocabulaire'],
    tips: ['Elige un programa corto (chronique de 3–4 min) y escúchalo dos veces.', 'Intenta resumir en voz alta, en francés, lo que has entendido (y grábate con Cartes express o Parler).', 'El ritmo es natural: no te frustres si al principio no entiendes todo.'],
    access: 'free', accessNote: 'Escucha gratuita (según su información pública). El enlace redirige a radiofrance.fr.',
    transcripts: 'Sin transcripción general; algunos programas ofrecen texto de apoyo.',
    linkCheck: { date: CHECKED, status: 200, note: 'Redirige a radiofrance.fr/franceinter/podcasts y responde correctamente.' },
  },
  {
    id: 'tv5mondeplus', section: 'oral', name: 'TV5MONDEplus', url: 'https://www.tv5mondeplus.com/', openUrl: 'https://www.tv5mondeplus.com/',
    description: 'Plataforma de vídeo de la televisión francófona: series, documentales, cine, información y contenidos para aprender francés.',
    contentType: 'Vídeo a la carta', levels: ['A2', 'B1', 'B2', 'C1'], skills: ['oral', 'vocabulaire'],
    tips: ['Activa los subtítulos en francés (no en español) para unir sonido y escritura.', 'A2–B1: busca contenidos marcados para aprender francés; B2–C1: documentales e informativos.', 'La disponibilidad cambia según el país.'],
    access: 'account', accessNote: 'Contenido gratuito, pero puede requerir crear una cuenta y su catálogo depende del país. No se pudo comprobar automáticamente: confírmalo en el sitio.',
    transcripts: 'Subtítulos disponibles en muchos vídeos (idiomas según el contenido).',
    linkCheck: { date: CHECKED, status: 403, note: 'El servidor rechaza peticiones automáticas (403). El enlace es el oficial; ábrelo en el navegador para confirmarlo.' },
  },
  {
    id: 'rfi-facile', section: 'oral', name: 'RFI · Journal en français facile', url: 'https://francaisfacile.rfi.fr/fr/podcasts/journal-en-fran%C3%A7ais-facile/',
    openUrl: 'https://francaisfacile.rfi.fr/fr/podcasts/journal-en-fran%C3%A7ais-facile/',
    description: 'Noticias del día leídas despacio y con vocabulario sencillo, pensadas para quienes aprenden francés.',
    contentType: 'Podcast diario (audio)', levels: ['A2', 'B1', 'B2'], skills: ['oral', 'vocabulaire'],
    tips: ['Es el mejor punto de partida para la comprensión oral: ritmo lento y frases claras.', 'Escucha sin leer; luego lee la transcripción si la hay y vuelve a escuchar.', 'Practica el dictado: pausa cada frase y escríbela.'],
    access: 'free', accessNote: 'Acceso gratuito (según su información pública).',
    transcripts: 'La web de RFI Savoirs suele ofrecer transcripción y ejercicios; confirma en cada episodio.',
    linkCheck: { date: CHECKED, status: 200, note: 'Responde correctamente.' },
  },
  // ------------------------------------------------------------------------------------------ práctica de la lengua
  {
    id: 'lepointdufle', section: 'langue', name: 'Le Point du FLE', url: 'https://www.lepointdufle.net/', openUrl: 'https://www.lepointdufle.net/',
    description: 'Gran directorio de ejercicios y recursos de francés lengua extranjera, clasificados por tema y nivel.',
    contentType: 'Directorio de ejercicios y recursos', levels: ['A2', 'B1', 'B2', 'C1'], skills: ['grammaire', 'vocabulaire', 'oral', 'ecrit', 'expression_ecrite'],
    tips: ['Busca por el tema que estés estudiando en OuiOui (p. ej. «subjonctif») y haz 1–2 ejercicios extra.', 'Es un directorio: muchos enlaces llevan a otros sitios con sus propias condiciones.'],
    access: 'free', accessNote: 'Recursos gratuitos (según su información pública); los sitios enlazados pueden tener sus propias condiciones.',
    linkCheck: { date: CHECKED, status: 200, note: 'Responde correctamente.' },
  },
  {
    id: 'leconjugueur', section: 'langue', name: 'Le Conjugueur (Le Figaro)', url: 'https://leconjugueur.lefigaro.fr/', openUrl: 'https://leconjugueur.lefigaro.fr/',
    description: 'Conjugador en línea para consultar cualquier verbo en todos los tiempos.',
    contentType: 'Conjugador', levels: ['A2', 'B1', 'B2', 'C1'], skills: ['conjugaison', 'grammaire'],
    tips: ['Para un verbo que no esté en el conjugador de OuiOui, consúltalo aquí y vuelve a la lección.', 'Compara siempre con la tabla de OuiOui y su regla de formación.'],
    access: 'free', accessNote: 'Consulta gratuita con publicidad (según su información pública).',
    linkCheck: { date: CHECKED, status: 200, note: 'Responde correctamente.' },
  },
  {
    id: 'francaisfacile', section: 'langue', name: 'Français Facile', url: 'https://www.francaisfacile.com/', openUrl: 'https://www.francaisfacile.com/',
    description: 'Ejercicios gratuitos de gramática, conjugación, vocabulario y comprensión, con corrección automática.',
    contentType: 'Ejercicios en línea', levels: ['A2', 'B1', 'B2', 'C1'], skills: ['grammaire', 'conjugaison', 'vocabulaire', 'ecrit'],
    tips: ['Elige un tema y haz una serie completa; revisa las respuestas incorrectas y vuelve a la lección de OuiOui.', 'Combina con Cartes express para fijar el vocabulario que falles.'],
    access: 'free', accessNote: 'Ejercicios gratuitos (según su información pública).',
    linkCheck: { date: CHECKED, status: 200, note: 'Responde correctamente.' },
  },
];

export const SECTIONS: readonly ResourceSection[] = ['presse', 'oral', 'langue'];
export const SKILLS: readonly Skill[] = ['grammaire', 'conjugaison', 'vocabulaire', 'ecrit', 'oral', 'expression_orale', 'expression_ecrite'];

export interface ResourceFilter { level: Level | null; skill: Skill | null; section: ResourceSection | null; onlyFavorites: boolean }

export function filterResources(list: readonly Resource[], f: ResourceFilter, favorites: readonly string[]): Resource[] {
  return list.filter((r) =>
    (!f.level || r.levels.includes(f.level)) &&
    (!f.skill || r.skills.includes(f.skill)) &&
    (!f.section || r.section === f.section) &&
    (!f.onlyFavorites || favorites.includes(r.id)));
}

/** Solo se abren enlaces https de los dominios del catálogo (nunca una URL llegada de fuera). */
export function isOpenable(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && RESOURCES.some((r) => new URL(r.openUrl).hostname === u.hostname || new URL(r.url).hostname === u.hostname);
  } catch {
    return false;
  }
}
