// Banco de Cartes express: contenido ORIGINAL de OuiOui (no copiado de fichas ni de bancos de terceros).
// Cada tarjeta: ES → FR, con traducciones alternativas verificadas y la categoría. Los ids son estables: el progreso
// del alumno los referencia, así que NO se renombran ni se reutilizan.
import type { Level } from '../lib/types.ts';
import { expand } from './cartes/dsl.ts';
import { BLOCKS_A2 } from './cartes/a2.ts';
import { BLOCKS_B1 } from './cartes/b1.ts';
import { BLOCKS_B2 } from './cartes/b2.ts';
import { BLOCKS_C1 } from './cartes/c1.ts';

export type CardCategory =
  | 'travail' | 'medias' | 'connecteurs' | 'quotidien' | 'voyage' | 'societe' | 'grammaire'
  | 'famille' | 'alimentation' | 'transport' | 'profession' | 'education' | 'universite' | 'logement' | 'sante' | 'vetements' | 'meteo'
  | 'technologie' | 'actualite' | 'environnement' | 'economie' | 'emotions' | 'relations' | 'idiomes' | 'verbes' | 'registre';
export type CardKind = 'noun' | 'phrase';

export interface BankCard {
  id: string;
  level: Level;
  category: CardCategory;
  kind: CardKind;
  es: string;
  fr: string;
  alternatives?: string[];
  /** Concepto pedagógico asociado (para «Mes erreurs» y el repaso por conceptos). */
  concept: string;
  /** «conjugate»: tarjeta de conjugación (prompt = persona · tiempo · verbo) en vez de traducción. */
  hint?: 'conjugate';
}

type Row = [id: string, level: Level, category: CardCategory, kind: CardKind, es: string, fr: string, concept: string, alts?: string[]];

const ROWS: Row[] = [
  // ---------------------------------------------------------------- trabajo (vocabulario profesional)
  ['tr-001', 'A2', 'travail', 'noun', 'El trabajo', 'Le travail', 'vocab.travail'],
  ['tr-002', 'A2', 'travail', 'noun', 'Una entrevista de trabajo', "Un entretien d'embauche", 'vocab.travail', ["Un entretien d'emploi"]],
  ['tr-003', 'A2', 'travail', 'phrase', 'Estoy buscando trabajo', 'Je cherche du travail', 'vocab.travail', ['Je cherche un emploi', "Je suis à la recherche d'un emploi"]],
  ['tr-004', 'A2', 'travail', 'noun', 'El sueldo', 'Le salaire', 'vocab.travail', ['La paie']],
  ['tr-005', 'A2', 'travail', 'noun', 'Un compañero de trabajo', 'Un collègue', 'vocab.travail', ['Une collègue']],
  ['tr-006', 'A2', 'travail', 'noun', 'El jefe', 'Le chef', 'vocab.travail', ['Le patron', 'Le responsable']],
  ['tr-007', 'A2', 'travail', 'noun', 'La jefa', 'La cheffe', 'vocab.profession_genre', ['La patronne', 'La responsable', 'La chef']],
  ['tr-008', 'A2', 'travail', 'noun', 'Una enfermera', 'Une infirmière', 'vocab.profession_genre'],
  ['tr-009', 'A2', 'travail', 'noun', 'Un enfermero', 'Un infirmier', 'vocab.profession_genre'],
  ['tr-010', 'A2', 'travail', 'noun', 'Una profesora', 'Une professeure', 'vocab.profession_genre', ['Une prof', 'Une enseignante']],
  ['tr-011', 'A2', 'travail', 'noun', 'Un actor', 'Un acteur', 'vocab.profession_genre'],
  ['tr-012', 'A2', 'travail', 'noun', 'Una actriz', 'Une actrice', 'vocab.profession_genre'],
  ['tr-013', 'A2', 'travail', 'phrase', 'Trabajo de lunes a viernes', 'Je travaille du lundi au vendredi', 'vocab.travail'],
  ['tr-014', 'A2', 'travail', 'phrase', 'Empiezo a las ocho', 'Je commence à huit heures', 'vocab.travail', ['Je débute à huit heures']],
  ['tr-015', 'B1', 'travail', 'noun', 'Un contrato indefinido', 'Un contrat à durée indéterminée', 'vocab.contrat', ['Un CDI']],
  ['tr-016', 'B1', 'travail', 'noun', 'Un contrato temporal', 'Un contrat à durée déterminée', 'vocab.contrat', ['Un CDD']],
  ['tr-017', 'B1', 'travail', 'noun', 'Las prácticas', 'Un stage', 'vocab.travail', ['Les stages']],
  ['tr-018', 'B1', 'travail', 'noun', 'La experiencia profesional', "L'expérience professionnelle", 'vocab.travail'],
  ['tr-019', 'B1', 'travail', 'noun', 'La jornada a tiempo parcial', 'Le temps partiel', 'vocab.horaires', ['Un temps partiel']],
  ['tr-020', 'B1', 'travail', 'noun', 'Las horas extra', 'Les heures supplémentaires', 'vocab.horaires', ['Les heures sup']],
  ['tr-021', 'B1', 'travail', 'phrase', 'Me gustaría cambiar de trabajo', "J'aimerais changer de travail", 'conditionnel.politesse', ["J'aimerais changer d'emploi", "Je voudrais changer de travail"]],
  ['tr-022', 'B1', 'travail', 'phrase', 'Tengo cinco años de experiencia', "J'ai cinq ans d'expérience", 'vocab.travail', ["J'ai cinq ans d'expérience professionnelle"]],
  ['tr-023', 'B1', 'travail', 'phrase', 'Envié mi currículum ayer', "J'ai envoyé mon CV hier", 'passe_compose.avoir', ["J'ai envoyé mon curriculum vitæ hier"]],
  ['tr-024', 'B1', 'travail', 'phrase', 'Teletrabajo dos días por semana', 'Je télétravaille deux jours par semaine', 'vocab.horaires', ['Je fais du télétravail deux jours par semaine']],
  ['tr-025', 'B1', 'travail', 'phrase', 'Mi horario es flexible', 'Mes horaires sont flexibles', 'vocab.horaires', ['Mon horaire est flexible']],
  ['tr-026', 'B2', 'travail', 'noun', 'La conciliación de la vida laboral y personal', "L'équilibre entre vie professionnelle et vie personnelle", 'vocab.conciliation', ['La conciliation vie professionnelle vie personnelle', "L'équilibre vie pro vie perso"]],
  ['tr-027', 'B2', 'travail', 'noun', 'El bienestar en el trabajo', 'Le bien-être au travail', 'vocab.conciliation'],
  ['tr-028', 'B2', 'travail', 'noun', 'La semana laboral de cuatro días', 'La semaine de quatre jours', 'vocab.conciliation', ['La semaine de travail de quatre jours']],
  ['tr-029', 'B2', 'travail', 'phrase', 'Si tuviera más tiempo, aprendería francés', "Si j'avais plus de temps, j'apprendrais le français", 'conditionnel.si'],
  ['tr-030', 'B2', 'travail', 'phrase', 'Es el mejor profesional del equipo', "C'est le meilleur professionnel de l'équipe", 'vocab.superlatif', ["C'est le meilleur de l'équipe"]],
  ['tr-031', 'B2', 'travail', 'phrase', 'Han renegociado su salario', 'Ils ont renégocié leur salaire', 'passe_compose.avoir', ['Elles ont renégocié leur salaire']],
  ['tr-032', 'B2', 'travail', 'phrase', 'Aceptaría el puesto si me subieran el sueldo', "J'accepterais le poste si on augmentait mon salaire", 'conditionnel.si', ["J'accepterais le poste si on m'augmentait"]],
  ['tr-033', 'C1', 'travail', 'phrase', 'Si hubiera sabido las condiciones, no habría aceptado', "Si j'avais su les conditions, je n'aurais pas accepté", 'conditionnel.passe', ["Si j'avais connu les conditions, je n'aurais pas accepté"]],
  ['tr-034', 'C1', 'travail', 'phrase', 'Es necesario que la empresa mejore las condiciones laborales', "Il faut que l'entreprise améliore les conditions de travail", 'subjonctif.present', ["Il est nécessaire que l'entreprise améliore les conditions de travail"]],
  ['tr-035', 'C1', 'travail', 'phrase', 'Aunque el sueldo sea alto, no me convence', "Bien que le salaire soit élevé, cela ne me convainc pas", 'subjonctif.present', ["Bien que le salaire soit élevé, ça ne me convainc pas"]],

  // ---------------------------------------------------------------- medios y actualidad
  ['me-001', 'A2', 'medias', 'noun', 'El periódico', 'Le journal', 'vocab.medias', ['Le quotidien']],
  ['me-002', 'A2', 'medias', 'noun', 'La revista', 'Le magazine', 'vocab.medias', ['La revue']],
  ['me-003', 'A2', 'medias', 'noun', 'Las noticias', 'Les nouvelles', 'vocab.medias', ['Les informations', "L'actualité", 'Les infos']],
  ['me-004', 'A2', 'medias', 'noun', 'La radio', 'La radio', 'vocab.medias'],
  ['me-005', 'A2', 'medias', 'phrase', 'Leo el periódico por la mañana', 'Je lis le journal le matin', 'vocab.medias', ['Je lis le journal tous les matins']],
  ['me-006', 'B1', 'medias', 'noun', 'La portada', 'La une', 'vocab.medias', ['La première page']],
  ['me-007', 'B1', 'medias', 'noun', 'Un suceso', 'Un fait divers', 'vocab.medias'],
  ['me-008', 'B1', 'medias', 'noun', 'Un diario', 'Un quotidien', 'vocab.medias', ['Un journal quotidien']],
  ['me-009', 'B1', 'medias', 'noun', 'Una revista semanal', 'Un hebdomadaire', 'vocab.medias', ['Un magazine hebdomadaire']],
  ['me-010', 'B1', 'medias', 'noun', 'Un boletín de noticias', 'Un flash info', 'vocab.medias', ["Un flash d'information"]],
  ['me-011', 'B1', 'medias', 'noun', 'Las redes sociales', 'Les réseaux sociaux', 'vocab.medias'],
  ['me-012', 'B1', 'medias', 'phrase', 'Consulto las noticias en mi móvil', "Je consulte l'actualité sur mon téléphone", 'vocab.medias', ["Je consulte les informations sur mon portable", "Je regarde les infos sur mon téléphone"]],
  ['me-013', 'B2', 'medias', 'noun', 'Una fuente fiable', 'Une source fiable', 'vocab.fiabilite', ['Une source sûre']],
  ['me-014', 'B2', 'medias', 'noun', 'Una noticia falsa', 'Une fausse information', 'vocab.fiabilite', ['Une fake news', 'Une infox']],
  ['me-015', 'B2', 'medias', 'noun', 'La desinformación', 'La désinformation', 'vocab.fiabilite'],
  ['me-016', 'B2', 'medias', 'noun', 'La sobrecarga de información', "L'infobésité", 'vocab.fiabilite', ["La surcharge d'information", "La surinformation"]],
  ['me-017', 'B2', 'medias', 'phrase', 'Hay que verificar la información antes de compartirla', "Il faut vérifier l'information avant de la partager", 'vocab.fiabilite', ["Il faut vérifier les informations avant de les partager"]],
  ['me-018', 'B2', 'medias', 'phrase', 'Dudo de que esta información sea verdadera', 'Je doute que cette information soit vraie', 'subjonctif.present', ["Je doute que cette information soit véridique"]],
  ['me-019', 'C1', 'medias', 'phrase', 'Las redes sociales influyen mucho en la opinión pública', "Les réseaux sociaux influencent beaucoup l'opinion publique", 'vocab.medias', ["Les réseaux sociaux ont une grande influence sur l'opinion publique"]],
  ['me-020', 'C1', 'medias', 'phrase', 'Sea cual sea la fuente, hay que verificar la información', "Quelle que soit la source, il faut vérifier l'information", 'subjonctif.present', ["Quelle que soit la source, il faut vérifier les informations", "Quelle que soit la source, il faut recouper l'information"]],

  // ---------------------------------------------------------------- conectores de consecuencia
  ['co-001', 'A2', 'connecteurs', 'phrase', 'Tengo frío, así que cierro la ventana', 'J\'ai froid, alors je ferme la fenêtre', 'connecteurs.consequence', ["J'ai froid, donc je ferme la fenêtre"]],
  ['co-002', 'A2', 'connecteurs', 'phrase', 'Pienso, luego existo', 'Je pense, donc je suis', 'connecteurs.consequence'],
  ['co-003', 'B1', 'connecteurs', 'phrase', 'Llovía, por eso nos quedamos en casa', "Il pleuvait, c'est pourquoi nous sommes restés à la maison", 'connecteurs.consequence', ["Il pleuvait, c'est pourquoi nous sommes restées à la maison", "Il pleuvait, donc nous sommes restés à la maison"]],
  ['co-004', 'B1', 'connecteurs', 'phrase', 'No he estudiado, así que no apruebo', "Je n'ai pas étudié, donc je ne réussis pas", 'connecteurs.consequence', ["Je n'ai pas étudié, alors je ne réussis pas"]],
  ['co-005', 'B1', 'connecteurs', 'phrase', 'Había un atasco, de modo que llegué tarde', "Il y avait un embouteillage, du coup je suis arrivé en retard", 'connecteurs.consequence', ["Il y avait un embouteillage, du coup je suis arrivée en retard", "Il y avait un embouteillage, alors je suis arrivé en retard"]],
  ['co-006', 'B2', 'connecteurs', 'phrase', 'En consecuencia, la empresa ha cerrado', "Par conséquent, l'entreprise a fermé", 'connecteurs.consequence', ["En conséquence, l'entreprise a fermé"]],
  ['co-007', 'B2', 'connecteurs', 'phrase', 'Estaba tan cansado que me dormí enseguida', "J'étais si fatigué que je me suis endormi tout de suite", 'connecteurs.consequence', ["J'étais tellement fatigué que je me suis endormi tout de suite", "J'étais si fatiguée que je me suis endormie tout de suite"]],
  ['co-008', 'B2', 'connecteurs', 'phrase', 'Ha trabajado mucho, de modo que ha conseguido el ascenso', "Il a beaucoup travaillé, si bien qu'il a obtenu la promotion", 'connecteurs.consequence', ["Elle a beaucoup travaillé, si bien qu'elle a obtenu la promotion", "Il a beaucoup travaillé, de sorte qu'il a obtenu la promotion"]],
  ['co-009', 'C1', 'connecteurs', 'phrase', 'Así, los resultados mejoraron', 'Ainsi, les résultats se sont améliorés', 'connecteurs.consequence', ['Ainsi, les résultats ont été améliorés']],

  // ---------------------------------------------------------------- vida cotidiana
  ['qu-001', 'A2', 'quotidien', 'noun', 'La panadería', 'La boulangerie', 'vocab.quotidien'],
  ['qu-002', 'A2', 'quotidien', 'noun', 'El desayuno', 'Le petit-déjeuner', 'vocab.quotidien', ['Le petit déjeuner']],
  ['qu-003', 'A2', 'quotidien', 'phrase', '¿Dónde está la estación?', 'Où est la gare ?', 'vocab.quotidien'],
  ['qu-004', 'A2', 'quotidien', 'phrase', 'Quisiera un café, por favor', "Je voudrais un café, s'il vous plaît", 'conditionnel.politesse', ["Je voudrais un café s'il te plaît", "J'aimerais un café, s'il vous plaît"]],
  ['qu-005', 'A2', 'quotidien', 'phrase', 'Me levanto a las siete', 'Je me lève à sept heures', 'verbes.pronominaux'],
  ['qu-006', 'A2', 'quotidien', 'phrase', 'Ayer fui al mercado', 'Hier, je suis allé au marché', 'passe_compose.etre', ['Hier, je suis allée au marché', "Je suis allé au marché hier", "Je suis allée au marché hier"]],
  ['qu-007', 'A2', 'quotidien', 'phrase', 'Ayer comí pizza', "Hier, j'ai mangé une pizza", 'passe_compose.avoir', ["J'ai mangé une pizza hier", "Hier, j'ai mangé de la pizza"]],
  ['qu-008', 'A2', 'quotidien', 'phrase', 'Voy a viajar mañana', 'Je vais voyager demain', 'futur.proche', ['Demain, je vais voyager']],
  ['qu-009', 'A2', 'quotidien', 'phrase', 'Acabo de llegar', 'Je viens d\'arriver', 'passe.recent', ['Je viens juste d\'arriver']],
  ['qu-010', 'B1', 'quotidien', 'phrase', 'Cuando era niño, jugaba en el parque', "Quand j'étais enfant, je jouais dans le parc", 'imparfait.habitude', ["Quand j'étais petit, je jouais dans le parc", "Quand j'étais petite, je jouais dans le parc", "Quand j'étais enfant, je jouais au parc"]],
  ['qu-011', 'B1', 'quotidien', 'phrase', 'Cuando llegué, ella ya había comido', "Quand je suis arrivé, elle avait déjà mangé", 'plus_que_parfait', ["Quand je suis arrivée, elle avait déjà mangé"]],
  ['qu-012', 'B1', 'quotidien', 'phrase', 'Me gustaría viajar a Francia', "J'aimerais voyager en France", 'conditionnel.politesse', ["Je voudrais voyager en France", "J'aimerais aller en France", "Je voudrais aller en France"]],
  ['qu-013', 'B1', 'quotidien', 'phrase', 'Si hace buen tiempo, saldremos', "S'il fait beau, nous sortirons", 'conditionnel.si', ["S'il fait beau, on sortira", "S'il fait beau, nous allons sortir"]],
  ['qu-014', 'B1', 'quotidien', 'phrase', 'Se ha despertado tarde', "Il s'est réveillé tard", 'verbes.pronominaux', ["Elle s'est réveillée tard"]],
  ['qu-015', 'B2', 'quotidien', 'phrase', 'Es importante que vengas', 'Il est important que tu viennes', 'subjonctif.present', ["Il est important que vous veniez"]],
  ['qu-016', 'B2', 'quotidien', 'phrase', 'Quiero que me ayudes', "Je veux que tu m'aides", 'subjonctif.present', ["Je voudrais que tu m'aides"]],
  ['qu-017', 'B2', 'quotidien', 'phrase', 'Los libros que he leído son interesantes', "Les livres que j'ai lus sont intéressants", 'passe_compose.accord'],
  ['qu-018', 'C1', 'quotidien', 'phrase', 'Si hubiera tenido tiempo, habría viajado', "Si j'avais eu le temps, j'aurais voyagé", 'conditionnel.passe', ["Si j'avais eu du temps, j'aurais voyagé"]],
  ['qu-019', 'C1', 'quotidien', 'phrase', 'Habría podido ayudarte', "J'aurais pu t'aider", 'conditionnel.passe', ["J'aurais pu vous aider"]],

  // ---------------------------------------------------------------- viajes
  ['vo-001', 'A2', 'voyage', 'noun', 'El billete de tren', 'Le billet de train', 'vocab.voyage'],
  ['vo-002', 'A2', 'voyage', 'noun', 'La maleta', 'La valise', 'vocab.voyage'],
  ['vo-003', 'A2', 'voyage', 'noun', 'El aeropuerto', "L'aéroport", 'vocab.voyage'],
  ['vo-004', 'A2', 'voyage', 'phrase', 'Quisiera reservar una habitación', 'Je voudrais réserver une chambre', 'conditionnel.politesse', ["J'aimerais réserver une chambre"]],
  ['vo-005', 'B1', 'voyage', 'phrase', 'El tren sale con retraso', 'Le train part avec du retard', 'vocab.voyage', ['Le train a du retard', 'Le train part en retard']],
  ['vo-006', 'B1', 'voyage', 'phrase', 'He perdido mi equipaje', "J'ai perdu mes bagages", 'passe_compose.avoir', ["J'ai perdu mon bagage"]],
  ['vo-007', 'B2', 'voyage', 'phrase', 'Aunque llueva, iremos a la playa', "Même s'il pleut, nous irons à la plage", 'conditionnel.si', ["Même s'il pleut, on ira à la plage"]],

  // ---------------------------------------------------------------- sociedad, tecnología y debate
  ['so-001', 'B1', 'societe', 'noun', 'El teléfono móvil', 'Le téléphone portable', 'vocab.societe', ['Le portable', 'Le téléphone mobile']],
  ['so-002', 'B1', 'societe', 'noun', 'El medioambiente', "L'environnement", 'vocab.societe'],
  ['so-003', 'B1', 'societe', 'phrase', 'Creo que la tecnología es útil', 'Je pense que la technologie est utile', 'vocab.opinion', ['Je crois que la technologie est utile']],
  ['so-004', 'B2', 'societe', 'noun', 'La dependencia del teléfono móvil', 'La dépendance au téléphone portable', 'vocab.societe', ['La dépendance au portable', 'La dépendance au smartphone']],
  ['so-005', 'B2', 'societe', 'noun', 'Las diferencias entre generaciones', 'Les différences entre les générations', 'vocab.societe', ['Les différences générationnelles']],
  ['so-006', 'B2', 'societe', 'phrase', 'En mi opinión, hay que proteger el medioambiente', "À mon avis, il faut protéger l'environnement", 'vocab.opinion', ["Selon moi, il faut protéger l'environnement", "D'après moi, il faut protéger l'environnement"]],
  ['so-007', 'B2', 'societe', 'phrase', 'Me sorprende que haya tantas noticias falsas', "Je suis surpris qu'il y ait autant de fausses informations", 'subjonctif.present', ["Je suis surprise qu'il y ait autant de fausses informations", "Cela me surprend qu'il y ait autant de fausses informations", "Ça me surprend qu'il y ait autant de fausses informations"]],
  ['so-008', 'C1', 'societe', 'phrase', 'La inteligencia artificial podría transformar la educación', "L'intelligence artificielle pourrait transformer l'éducation", 'conditionnel.present', ["L'intelligence artificielle pourrait révolutionner l'éducation"]],
  ['so-009', 'C1', 'societe', 'phrase', 'Según algunos expertos, la situación empeoraría', 'Selon certains experts, la situation empirerait', 'conditionnel.present', ["D'après certains experts, la situation empirerait", "Selon certains experts, la situation s'aggraverait"]],

  // ---------------------------------------------------------------- gramática (formas)
  ['gr-001', 'B1', 'grammaire', 'phrase', 'Yo hablaba', 'Je parlais', 'imparfait.formation'],
  ['gr-002', 'B1', 'grammaire', 'phrase', 'Nosotros terminábamos', 'Nous finissions', 'imparfait.formation'],
  ['gr-003', 'B1', 'grammaire', 'phrase', 'Él era', 'Il était', 'imparfait.formation', ['Elle était', 'On était']],
  ['gr-004', 'B1', 'grammaire', 'phrase', 'Nosotros comíamos', 'Nous mangions', 'imparfait.orthographe'],
  ['gr-005', 'B1', 'grammaire', 'phrase', 'Nosotros empezábamos', 'Nous commencions', 'imparfait.orthographe'],
  ['gr-006', 'B1', 'grammaire', 'phrase', 'Yo hablaría', 'Je parlerais', 'conditionnel.formation'],
  ['gr-007', 'B1', 'grammaire', 'phrase', 'Él sería', 'Il serait', 'conditionnel.formation', ['Elle serait', 'On serait']],
  ['gr-008', 'B1', 'grammaire', 'phrase', 'Nosotros tendríamos', 'Nous aurions', 'conditionnel.formation'],
  ['gr-009', 'B1', 'grammaire', 'phrase', 'Yo iría', "J'irais", 'conditionnel.formation'],
  ['gr-010', 'B1', 'grammaire', 'phrase', 'Ellos podrían', 'Ils pourraient', 'conditionnel.formation', ['Elles pourraient']],
  ['gr-011', 'B2', 'grammaire', 'phrase', 'Ella había llegado', 'Elle était arrivée', 'plus_que_parfait', ['Elle était partie']],
  ['gr-012', 'B2', 'grammaire', 'phrase', 'Nosotros habíamos entendido', 'Nous avions compris', 'plus_que_parfait'],
  ['gr-013', 'B2', 'grammaire', 'phrase', 'Que yo tenga', "Que j'aie", 'subjonctif.formation'],
  ['gr-014', 'B2', 'grammaire', 'phrase', 'Que él sea', 'Qu\'il soit', 'subjonctif.formation', ["Qu'elle soit", "Qu'on soit"]],
  ['gr-015', 'B2', 'grammaire', 'phrase', 'Que nosotros vayamos', 'Que nous allions', 'subjonctif.formation'],
  ['gr-016', 'B2', 'grammaire', 'phrase', 'Que ellos hagan', 'Qu\'ils fassent', 'subjonctif.formation', ["Qu'elles fassent"]],
  ['gr-017', 'C1', 'grammaire', 'phrase', 'Yo habría trabajado', "J'aurais travaillé", 'conditionnel.passe'],
  ['gr-018', 'C1', 'grammaire', 'phrase', 'Ella habría venido', 'Elle serait venue', 'conditionnel.passe'],
  ['gr-019', 'C1', 'grammaire', 'phrase', 'Ellos habrían salido', 'Ils seraient sortis', 'conditionnel.passe', ['Elles seraient sorties']],
];

const LEGACY: readonly BankCard[] = ROWS.map(([id, level, category, kind, es, fr, concept, alternatives]) => ({
  id, level, category, kind, es, fr, concept, ...(alternatives ? { alternatives } : {}),
}));

/** Banco completo: las tarjetas históricas (ids tr-/me-/co-/qu-/vo-/so-/gr-) + los bloques por nivel (solo añadir). */
export const CARTES_BANK: readonly BankCard[] = [...LEGACY, ...expand([...BLOCKS_A2, ...BLOCKS_B1, ...BLOCKS_B2, ...BLOCKS_C1])];

export const CARD_CATEGORIES: readonly CardCategory[] = [
  'famille', 'alimentation', 'voyage', 'transport', 'travail', 'profession', 'education', 'universite', 'logement', 'sante', 'vetements', 'meteo',
  'technologie', 'actualite', 'medias', 'environnement', 'economie', 'societe', 'emotions', 'relations', 'idiomes', 'connecteurs', 'verbes',
  'grammaire', 'quotidien', 'registre',
];

export const cardById = (id: string): BankCard | undefined => CARTES_BANK.find((c) => c.id === id);
