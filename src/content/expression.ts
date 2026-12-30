// Actividades de EXPRESIÓN libre: «Décris l'image» (con imagen) y preguntas de opinión (sin imagen, À la une).
// Contenido ORIGINAL de OuiOui. Las actividades con imagen NO son «reales» hasta que exista un fichero de imagen con
// procedencia y licencia compatibles (ver expression-images.ts): sin imagen no se ofrecen ni se cuentan.
// Los mínimos de palabras son valores orientativos de OuiOui por nivel, NO requisitos oficiales de ningún examen.
import { LEVEL_TARGETS, type ExpressionActivity, type ExpressionKind, type ImageInfo, type QuestionType } from './expression-types.ts';
import { IMAGE_INFO } from './expression-images-info.ts';
import { buildSceneActivities, SCENES } from './expression-scenes.ts';

export { LEVEL_TARGETS };
export type { ExpressionActivity, ExpressionKind, ImageInfo, QuestionType };

const T = LEVEL_TARGETS;
const q = (fr: string, es: string, type: QuestionType = 'visible') => ({ fr, es, type });

const COMMON_Q = {
  see: q('Que vois-tu sur cette image ?', '¿Qué ves en esta imagen?'),
  where: q('Où se déroule la scène ?', '¿Dónde ocurre la escena?'),
  weather: q('Quel temps fait-il ?', '¿Qué tiempo hace?'),
  doing: q('Que font les personnes ?', '¿Qué hacen las personas?'),
  background: q('Que peut-on voir à l’arrière-plan ?', '¿Qué se ve al fondo?'),
  before: q('Que s’est-il probablement passé avant cette scène ?', '¿Qué pasó probablemente antes de esta escena?', 'hypothesis' as QuestionType),
  after: q('Que pourrait-il se passer ensuite ?', '¿Qué podría pasar después?', 'hypothesis' as QuestionType),
  opinion: q('Quelle est ton opinion sur cette situation ?', '¿Cuál es tu opinión sobre esta situación?', 'opinion' as QuestionType),
};

const PENDING_NOTE = 'pendiente de imagen con licencia';
void PENDING_NOTE;

/** Actividades con imagen. TODAS están a la espera de una imagen real con licencia: `image` se rellena al añadirla. */
/** Actividades de imagen redactadas a mano cuya imagen aún NO está aprobada: se quedan pendientes (no se ofrecen ni se cuentan). */
const PENDING_IMAGE_ACTIVITIES: readonly ExpressionActivity[] = [
  {
    id: 'img-a2-parc-famille', kind: 'image', level: 'A2', category: 'vie_quotidienne', title_fr: 'Un pique-nique au parc', title_es: 'Un pícnic en el parque',
    image: null, scene_description: null, topic_fr: null,
    observable: [
      { id: 'famille', label_fr: 'une famille', label_es: 'una familia' }, { id: 'parc', label_fr: 'un parc', label_es: 'un parque' },
      { id: 'repas', label_fr: 'un repas sur l’herbe', label_es: 'una comida sobre la hierba' }, { id: 'soleil', label_fr: 'du soleil', label_es: 'sol' },
    ],
    questions: [COMMON_Q.see, COMMON_Q.where, COMMON_Q.weather, COMMON_Q.doing],
    vocab: [{ fr: 'un pique-nique', es: 'un pícnic' }, { fr: 'l’herbe', es: 'la hierba' }, { fr: 'jouer', es: 'jugar' }, { fr: 'manger', es: 'comer' }],
    grammar_goals: ['présent', 'il y a', 'situer dans l’espace'],
    instructions_fr: 'Décris cette image : les personnes, le lieu et ce qu’elles font.', instructions_es: 'Describe esta imagen: las personas, el lugar y lo que hacen.',
    min_words: T.A2.min, rec_words: T.A2.rec, max_words: T.A2.max,
    example_response: "Sur l'image, il y a une famille dans un parc. Ils mangent sur l'herbe. Il fait beau et il y a du soleil. Les enfants jouent.",
  },
  {
    id: 'img-a2-cafe', kind: 'image', level: 'A2', category: 'vie_quotidienne', title_fr: 'Dans un café', title_es: 'En una cafetería',
    image: null, scene_description: null, topic_fr: null,
    observable: [{ id: 'serveur', label_fr: 'un serveur', label_es: 'un camarero' }, { id: 'tables', label_fr: 'des tables', label_es: 'mesas' }, { id: 'boissons', label_fr: 'des boissons', label_es: 'bebidas' }, { id: 'clients', label_fr: 'des clients', label_es: 'clientes' }],
    questions: [COMMON_Q.see, COMMON_Q.where, COMMON_Q.doing, q('Combien de personnes vois-tu ?', '¿Cuántas personas ves?')],
    vocab: [{ fr: 'un café', es: 'un café' }, { fr: 'un serveur', es: 'un camarero' }, { fr: 'commander', es: 'pedir' }, { fr: 'une table', es: 'una mesa' }],
    grammar_goals: ['présent', 'il y a', 'les nombres'],
    instructions_fr: 'Décris la scène : où sont les personnes et que font-elles ?', instructions_es: 'Describe la escena: ¿dónde están las personas y qué hacen?',
    min_words: T.A2.min, rec_words: T.A2.rec, max_words: T.A2.max,
    example_response: "C'est un café. Il y a trois tables et des clients. Un serveur apporte des boissons. Une femme lit le journal.",
  },
  {
    id: 'img-b1-gare', kind: 'image', level: 'B1', category: 'voyage', title_fr: 'Une gare un jour de départ', title_es: 'Una estación el día de salida',
    image: null, scene_description: null, topic_fr: null,
    observable: [{ id: 'voyageurs', label_fr: 'des voyageurs', label_es: 'viajeros' }, { id: 'valises', label_fr: 'des valises', label_es: 'maletas' }, { id: 'panneau', label_fr: 'un panneau des départs', label_es: 'un panel de salidas' }, { id: 'train', label_fr: 'un train', label_es: 'un tren' }],
    questions: [COMMON_Q.see, COMMON_Q.where, COMMON_Q.doing, COMMON_Q.background, COMMON_Q.before, COMMON_Q.after],
    vocab: [{ fr: 'le quai', es: 'el andén' }, { fr: 'un billet', es: 'un billete' }, { fr: 'le retard', es: 'el retraso' }, { fr: 'une correspondance', es: 'un transbordo' }],
    grammar_goals: ['imparfait', 'passé composé', 'hypothèses simples (peut-être que…)'],
    instructions_fr: 'Décris la scène et imagine ce qui s’est passé avant et ce qui va se passer ensuite.', instructions_es: 'Describe la escena e imagina qué pasó antes y qué pasará después.',
    min_words: T.B1.min, rec_words: T.B1.rec, max_words: T.B1.max,
    example_response: "Cette photo montre une gare. Au premier plan, des voyageurs attendent avec leurs valises. Peut-être que le train a du retard. À l'arrière-plan, on voit un grand panneau. Ensuite, ils vont probablement monter dans le train.",
  },
  {
    id: 'img-b1-marche', kind: 'image', level: 'B1', category: 'vie_quotidienne', title_fr: 'Un marché français', title_es: 'Un mercado francés',
    image: null, scene_description: null, topic_fr: null,
    observable: [{ id: 'etals', label_fr: 'des étals', label_es: 'puestos' }, { id: 'fruits', label_fr: 'des fruits et des légumes', label_es: 'frutas y verduras' }, { id: 'vendeur', label_fr: 'un vendeur', label_es: 'un vendedor' }, { id: 'clients', label_fr: 'des clients', label_es: 'clientes' }],
    questions: [COMMON_Q.see, COMMON_Q.where, COMMON_Q.doing, COMMON_Q.weather, COMMON_Q.opinion],
    vocab: [{ fr: 'un étal', es: 'un puesto' }, { fr: 'frais', es: 'fresco' }, { fr: 'le prix', es: 'el precio' }, { fr: 'goûter', es: 'probar' }],
    grammar_goals: ['présent', 'comparatifs', 'exprimer une opinion simple'],
    instructions_fr: 'Décris le marché et dis si tu aimerais y faire tes courses.', instructions_es: 'Describe el mercado y di si te gustaría hacer allí la compra.',
    min_words: T.B1.min, rec_words: T.B1.rec, max_words: T.B1.max,
    example_response: "Sur cette image, il y a un marché avec beaucoup d'étals. Un vendeur propose des fruits à une cliente. Les produits ont l'air très frais. À mon avis, c'est plus agréable que le supermarché.",
  },
  {
    id: 'img-b2-teletravail', kind: 'image', level: 'B2', category: 'travail', title_fr: 'Le télétravail à la maison', title_es: 'El teletrabajo en casa',
    image: null, scene_description: null, topic_fr: null,
    observable: [{ id: 'ordinateur', label_fr: 'un ordinateur portable', label_es: 'un portátil' }, { id: 'enfant', label_fr: 'un enfant', label_es: 'un niño' }, { id: 'salon', label_fr: 'un salon', label_es: 'un salón' }, { id: 'appel', label_fr: 'un appel en visioconférence', label_es: 'una videollamada' }],
    questions: [COMMON_Q.see, COMMON_Q.doing, COMMON_Q.before, COMMON_Q.after, q('Quels sont les avantages et les inconvénients de cette situation ?', '¿Qué ventajas e inconvenientes tiene esta situación?', 'opinion'), COMMON_Q.opinion],
    vocab: [{ fr: 'le télétravail', es: 'el teletrabajo' }, { fr: 'la visioconférence', es: 'la videoconferencia' }, { fr: 'concilier', es: 'conciliar' }, { fr: 'se concentrer', es: 'concentrarse' }],
    grammar_goals: ['conditionnel présent', 'subjonctif (il faut que…)', 'connecteurs d’opposition et de conséquence'],
    instructions_fr: 'Décris la scène, puis donne ton opinion sur le télétravail en justifiant tes idées.', instructions_es: 'Describe la escena y da tu opinión sobre el teletrabajo justificando tus ideas.',
    min_words: T.B2.min, rec_words: T.B2.rec, max_words: T.B2.max,
    example_response: "Cette photographie représente une personne qui télétravaille dans son salon. Il semble qu'elle participe à une visioconférence pendant qu'un enfant joue à côté. Selon moi, le télétravail permet de gagner du temps, mais il faut que chacun sache séparer vie professionnelle et vie personnelle. Par conséquent, il serait préférable d'avoir un espace dédié.",
  },
  {
    id: 'img-b2-pluie-paris', kind: 'image', level: 'B2', category: 'ville', title_fr: 'Une rue de Paris sous la pluie', title_es: 'Una calle de París bajo la lluvia',
    image: null, scene_description: null, topic_fr: null,
    observable: [{ id: 'pluie', label_fr: 'de la pluie', label_es: 'lluvia' }, { id: 'parapluies', label_fr: 'des parapluies', label_es: 'paraguas' }, { id: 'rue', label_fr: 'une rue pavée', label_es: 'una calle adoquinada' }, { id: 'passants', label_fr: 'des passants', label_es: 'transeúntes' }],
    questions: [COMMON_Q.see, COMMON_Q.weather, COMMON_Q.doing, COMMON_Q.before, COMMON_Q.after],
    vocab: [{ fr: 'un parapluie', es: 'un paraguas' }, { fr: 'trempé', es: 'empapado' }, { fr: 'pressé', es: 'con prisa' }, { fr: 'l’ambiance', es: 'el ambiente' }],
    grammar_goals: ['imparfait et passé composé', 'hypothèses (il semble que, on dirait que)', 'plus-que-parfait'],
    instructions_fr: 'Décris l’ambiance de la scène et formule des hypothèses sur ce qui s’est passé.', instructions_es: 'Describe el ambiente de la escena y formula hipótesis sobre lo ocurrido.',
    min_words: T.B2.min, rec_words: T.B2.rec, max_words: T.B2.max,
    example_response: "On dirait qu'il pleut depuis longtemps : les rues sont trempées. Au premier plan, des passants se pressent sous leurs parapluies. Il est possible qu'ils soient en train de rentrer du travail.",
  },
  {
    id: 'img-c1-manifestation', kind: 'image', level: 'C1', category: 'societe', title_fr: 'Une manifestation dans une grande ville', title_es: 'Una manifestación en una gran ciudad',
    image: null, scene_description: null, topic_fr: null,
    observable: [{ id: 'foule', label_fr: 'une foule', label_es: 'una multitud' }, { id: 'pancartes', label_fr: 'des pancartes', label_es: 'pancartas' }, { id: 'rue', label_fr: 'une avenue', label_es: 'una avenida' }, { id: 'police', label_fr: 'des forces de l’ordre', label_es: 'fuerzas del orden' }],
    questions: [COMMON_Q.see, COMMON_Q.doing, COMMON_Q.before, COMMON_Q.after, q('Quels enjeux cette scène soulève-t-elle ?', '¿Qué cuestiones plantea esta escena?', 'opinion'), COMMON_Q.opinion],
    vocab: [{ fr: 'revendiquer', es: 'reivindicar' }, { fr: 'un enjeu', es: 'una cuestión en juego' }, { fr: 'défiler', es: 'desfilar' }, { fr: 'le rassemblement', es: 'la concentración' }],
    grammar_goals: ['subjonctif', 'conditionnel passé', 'modalisation prudente', 'connecteurs argumentatifs'],
    instructions_fr: 'Décris la scène avec précision, formule des hypothèses prudentes et discute les enjeux.', instructions_es: 'Describe la escena con precisión, formula hipótesis prudentes y analiza lo que está en juego.',
    min_words: T.C1.min, rec_words: T.C1.rec, max_words: T.C1.max,
    example_response: "Ce cliché montre un cortège qui défile sur une grande avenue. Il semblerait que les manifestants revendiquent de meilleures conditions de vie, bien qu'on ne puisse pas l'affirmer avec certitude. Quoi qu'il en soit, de tels rassemblements témoignent de l'importance du débat public.",
  },
  {
    id: 'img-c1-ecrans', kind: 'image', level: 'C1', category: 'technologie', title_fr: 'Des téléphones partout', title_es: 'Móviles por todas partes',
    image: null, scene_description: null, topic_fr: null,
    observable: [{ id: 'groupe', label_fr: 'un groupe de personnes', label_es: 'un grupo de personas' }, { id: 'telephones', label_fr: 'des téléphones portables', label_es: 'teléfonos móviles' }, { id: 'regards', label_fr: 'des regards baissés', label_es: 'miradas bajas' }, { id: 'transport', label_fr: 'un lieu public', label_es: 'un lugar público' }],
    questions: [COMMON_Q.see, COMMON_Q.doing, COMMON_Q.after, q('Que pensez-vous de la dépendance au téléphone portable ?', '¿Qué opinas de la dependencia del móvil?', 'opinion'), COMMON_Q.opinion],
    vocab: [{ fr: 'la dépendance', es: 'la dependencia' }, { fr: 'déconnecter', es: 'desconectar' }, { fr: 'le lien social', es: 'el vínculo social' }, { fr: 'les réseaux sociaux', es: 'las redes sociales' }],
    grammar_goals: ['subjonctif', 'concession (bien que, quoique)', 'nominalisation', 'conditionnel'],
    instructions_fr: 'Décris l’image, puis analyse l’impact des écrans sur les relations sociales.', instructions_es: 'Describe la imagen y analiza el impacto de las pantallas en las relaciones sociales.',
    min_words: T.C1.min, rec_words: T.C1.rec, max_words: T.C1.max,
    example_response: "Sur cette image, plusieurs personnes semblent absorbées par leur téléphone. Bien que ces outils facilitent la communication, on peut se demander s'ils n'affaiblissent pas le lien social. Il serait donc souhaitable que chacun apprenne à se déconnecter.",
  },
];

// ------------------------------------------------------------------------------------------ opinión (sin imagen)
const op = (
  a: Pick<ExpressionActivity, 'id' | 'level' | 'category' | 'title_fr' | 'title_es' | 'topic_fr' | 'instructions_fr' | 'instructions_es' | 'vocab' | 'grammar_goals' | 'example_response'> & { questions: ExpressionActivity['questions'] },
): ExpressionActivity => ({
  ...a, kind: 'opinion', image: null, scene_description: null, observable: [], min_words: T[a.level].min, rec_words: T[a.level].rec, max_words: T[a.level].max,
});

export const OPINION_ACTIVITIES: readonly ExpressionActivity[] = [
  op({
    id: 'op-a2-journal', level: 'A2', category: 'medias', title_fr: 'Lire le journal ?', title_es: '¿Leer el periódico?',
    topic_fr: 'Les habitudes pour s’informer',
    instructions_fr: 'Réponds à la question en quelques phrases : comment t’informes-tu ?', instructions_es: 'Responde en unas frases: ¿cómo te informas?',
    questions: [q('Comment t’informes-tu : journal, radio, téléphone ?', '¿Cómo te informas: periódico, radio, móvil?', 'opinion'), q('Pourquoi ?', '¿Por qué?', 'opinion')],
    vocab: [{ fr: 'les informations', es: 'las noticias' }, { fr: 'un journal', es: 'un periódico' }, { fr: 'regarder', es: 'mirar' }],
    grammar_goals: ['présent', 'parce que'], example_response: "Je m'informe avec mon téléphone. Je regarde les informations le matin parce que c'est rapide.",
  }),
  op({
    id: 'op-b1-reseaux', level: 'B1', category: 'medias', title_fr: 'Les réseaux sociaux et l’information', title_es: 'Redes sociales e información',
    topic_fr: 'Selon vous, les réseaux sociaux sont-ils une source d’information fiable ?',
    instructions_fr: 'Donne ton opinion et justifie-la avec deux raisons.', instructions_es: 'Da tu opinión y justifícala con dos razones.',
    questions: [q('Selon vous, les réseaux sociaux sont-ils une source d’information fiable ?', '¿Son las redes sociales una fuente de información fiable?', 'opinion'), q('Comment vérifies-tu une information ?', '¿Cómo compruebas una información?', 'opinion')],
    vocab: [{ fr: 'fiable', es: 'fiable' }, { fr: 'une source', es: 'una fuente' }, { fr: 'vérifier', es: 'verificar' }, { fr: 'partager', es: 'compartir' }],
    grammar_goals: ['donner son avis', 'parce que / car', 'présent'], example_response: "À mon avis, les réseaux sociaux ne sont pas toujours fiables. Tout le monde peut publier une information, même si elle est fausse. Je pense qu'il faut vérifier plusieurs sources.",
  }),
  op({
    id: 'op-b1-quatrejours', level: 'B1', category: 'travail', title_fr: 'Travailler quatre jours par semaine', title_es: 'Trabajar cuatro días a la semana',
    topic_fr: 'Préféreriez-vous travailler quatre jours par semaine ?',
    instructions_fr: 'Explique si tu préférerais travailler quatre jours et pourquoi.', instructions_es: 'Explica si preferirías trabajar cuatro días y por qué.',
    questions: [q('Préféreriez-vous travailler quatre jours par semaine ?', '¿Preferiría trabajar cuatro días a la semana?', 'opinion'), q('Quels seraient les avantages ?', '¿Cuáles serían las ventajas?', 'opinion')],
    vocab: [{ fr: 'le temps libre', es: 'el tiempo libre' }, { fr: 'la fatigue', es: 'el cansancio' }, { fr: 'un horaire', es: 'un horario' }, { fr: 'le salaire', es: 'el sueldo' }],
    grammar_goals: ['conditionnel présent', 'si + imparfait', 'exprimer une préférence'], example_response: "Je préférerais travailler quatre jours, car j'aurais plus de temps libre. Si je travaillais moins, je serais moins fatigué.",
  }),
  op({
    id: 'op-b2-ia-education', level: 'B2', category: 'technologie', title_fr: 'L’IA et l’éducation', title_es: 'La IA y la educación',
    topic_fr: 'Quel rôle l’intelligence artificielle pourrait-elle jouer dans l’éducation ?',
    instructions_fr: 'Présente deux avantages et un risque, puis donne ta conclusion.', instructions_es: 'Presenta dos ventajas y un riesgo, y da tu conclusión.',
    questions: [q('Quel rôle l’intelligence artificielle pourrait-elle jouer dans l’éducation ?', '¿Qué papel podría desempeñar la inteligencia artificial en la educación?', 'opinion'), q('Quels risques voyez-vous ?', '¿Qué riesgos ves?', 'opinion')],
    vocab: [{ fr: 'personnaliser', es: 'personalizar' }, { fr: 'un outil', es: 'una herramienta' }, { fr: 'la triche', es: 'las trampas' }, { fr: 'l’esprit critique', es: 'el espíritu crítico' }],
    grammar_goals: ['conditionnel présent', 'subjonctif (il faut que…)', 'connecteurs de conséquence'], example_response: "L'intelligence artificielle pourrait personnaliser l'apprentissage. Toutefois, il faut que les élèves gardent leur esprit critique. Par conséquent, les enseignants devraient guider son usage.",
  }),
  op({
    id: 'op-b2-fausses-infos', level: 'B2', category: 'medias', title_fr: 'Lutter contre les fausses informations', title_es: 'Combatir las noticias falsas',
    topic_fr: 'Comment peut-on lutter contre les fausses informations ?',
    instructions_fr: 'Propose des solutions concrètes et explique leurs limites.', instructions_es: 'Propón soluciones concretas y explica sus límites.',
    questions: [q('Comment peut-on lutter contre les fausses informations ?', '¿Cómo se pueden combatir las noticias falsas?', 'opinion'), q('Qui doit agir : les plateformes, l’école, chacun de nous ?', '¿Quién debe actuar: las plataformas, la escuela, cada uno?', 'opinion')],
    vocab: [{ fr: 'une fausse information', es: 'una noticia falsa' }, { fr: 'la désinformation', es: 'la desinformación' }, { fr: 'recouper', es: 'contrastar' }, { fr: 'la responsabilité', es: 'la responsabilidad' }],
    grammar_goals: ['subjonctif', 'concession', 'connecteurs de conséquence'], example_response: "Pour lutter contre la désinformation, il faut que l'école apprenne à vérifier les sources. Même si les plateformes agissent, chacun doit rester vigilant. Ainsi, on réduira la diffusion des rumeurs.",
  }),
  op({
    id: 'op-b2-bien-etre', level: 'B2', category: 'travail', title_fr: 'Le bien-être au travail', title_es: 'El bienestar en el trabajo',
    topic_fr: 'Le bien-être au travail est-il aussi important que le salaire ?',
    instructions_fr: 'Compare les deux et défends ton point de vue.', instructions_es: 'Compara ambos y defiende tu punto de vista.',
    questions: [q('Le bien-être au travail est-il aussi important que le salaire ?', '¿Es el bienestar en el trabajo tan importante como el sueldo?', 'opinion'), q('Que pensent les différentes générations de ce sujet ?', '¿Qué piensan las distintas generaciones de este tema?', 'opinion')],
    vocab: [{ fr: 'l’équilibre vie pro / vie perso', es: 'el equilibrio vida laboral y personal' }, { fr: 'la rémunération', es: 'la remuneración' }, { fr: 'épanouissant', es: 'gratificante' }, { fr: 'une génération', es: 'una generación' }],
    grammar_goals: ['comparatif', 'conditionnel', 'connecteurs d’opposition'], example_response: "Pour moi, le bien-être est au moins aussi important que le salaire. Un emploi bien payé mais stressant n'est pas épanouissant. En revanche, un salaire décent reste indispensable.",
  }),
  op({
    id: 'op-c1-infobesite', level: 'C1', category: 'medias', title_fr: 'L’infobésité', title_es: 'La infoxicación',
    topic_fr: 'La surabondance d’informations rend-elle les citoyens mieux ou moins bien informés ?',
    instructions_fr: 'Construis une réponse nuancée : thèse, arguments, contre-arguments et conclusion.', instructions_es: 'Construye una respuesta matizada: tesis, argumentos, contraargumentos y conclusión.',
    questions: [q('La surabondance d’informations rend-elle les citoyens mieux ou moins bien informés ?', '¿La sobreabundancia de información hace que los ciudadanos estén mejor o peor informados?', 'opinion'), q('Quelle responsabilité ont les médias traditionnels ?', '¿Qué responsabilidad tienen los medios tradicionales?', 'opinion')],
    vocab: [{ fr: 'l’infobésité', es: 'la sobrecarga de información' }, { fr: 'hiérarchiser', es: 'jerarquizar' }, { fr: 'le fil d’actualité', es: 'el feed de noticias' }, { fr: 'un algorithme', es: 'un algoritmo' }],
    grammar_goals: ['subjonctif', 'concession', 'nominalisation', 'conditionnel'], example_response: "Si l'accès à l'information n'a jamais été aussi facile, il n'est pas certain que les citoyens soient mieux informés. En effet, la quantité nuit souvent à la qualité. Il conviendrait donc que les médias hiérarchisent davantage les contenus.",
  }),
  op({
    id: 'op-c1-telephone', level: 'C1', category: 'societe', title_fr: 'La dépendance au téléphone portable', title_es: 'La dependencia del móvil',
    topic_fr: 'Faut-il limiter l’usage du téléphone portable chez les jeunes ?',
    instructions_fr: 'Prends position de manière argumentée et envisage les objections.', instructions_es: 'Toma posición argumentando y considera las objeciones.',
    questions: [q('Faut-il limiter l’usage du téléphone portable chez les jeunes ?', '¿Hay que limitar el uso del móvil entre los jóvenes?', 'opinion'), q('Quels équilibres faut-il trouver ?', '¿Qué equilibrios hay que encontrar?', 'opinion')],
    vocab: [{ fr: 'la dépendance', es: 'la dependencia' }, { fr: 'encadrer', es: 'regular / supervisar' }, { fr: 'sensibiliser', es: 'concienciar' }, { fr: 'l’autonomie', es: 'la autonomía' }],
    grammar_goals: ['subjonctif', 'concession', 'hypothèse', 'connecteurs argumentatifs'], example_response: "Bien qu'il soit difficile d'interdire le téléphone, il paraît raisonnable d'en encadrer l'usage. Il faudrait que les adultes sensibilisent les jeunes plutôt que de les punir.",
  }),
];

const sceneIds = new Set(SCENES.map((x) => x[0]));

/** Actividades de imagen: las escenas revisadas (con su imagen y su descripción verificada) + las que siguen pendientes de imagen. */
export const IMAGE_ACTIVITIES: readonly ExpressionActivity[] = [
  ...buildSceneActivities((id) => IMAGE_INFO[id] ?? null),
  ...PENDING_IMAGE_ACTIVITIES.filter((a) => !sceneIds.has(a.id)),
];

export const ALL_ACTIVITIES: readonly ExpressionActivity[] = [...IMAGE_ACTIVITIES, ...OPINION_ACTIVITIES];
export const activityById = (id: string): ExpressionActivity | undefined => ALL_ACTIVITIES.find((a) => a.id === id);
