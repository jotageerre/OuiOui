// Explicaciones gramaticales ampliadas de los tiempos verbales. Contenido ORIGINAL en español con ejemplos en francés.
// Las TABLAS de conjugación no se escriben aquí: salen del conjugador determinista (src/lib/conjugation), de modo que
// explicación, tabla y respuestas esperadas no pueden contradecirse.
import type { TenseId } from '../lib/conjugation/types';
import type { Level } from '../lib/types';

export interface Ex { fr: string; es: string }

export type Exercise =
  /** La respuesta se calcula con el conjugador. */
  | { id: string; kind: 'conj'; verb: string; tense: TenseId; person: number; gender?: 'm' | 'f'; explain: string; concept: string }
  | { id: string; kind: 'choice'; prompt: string; options: string[]; correct: number; explain: string; concept: string }
  | { id: string; kind: 'fill'; prompt: string; answers: string[]; hint?: string; explain: string; concept: string };

export interface TimelineMark {
  /** Posición 0–1 en la línea (0 = pasado lejano, 1 = futuro). */
  at: number;
  /** Fin de un tramo (acción en desarrollo / estado). */
  to?: number;
  label: string;
  kind: 'now' | 'point' | 'span';
}

export type Diagram =
  | { type: 'timeline'; title: string; marks: TimelineMark[]; caption: string }
  | { type: 'hypothesis'; title: string; rows: { condition: string; result: string; meaning: string }[]; caption: string };

export interface TenseLesson {
  id: TenseId;
  level: Level;
  /** Los tiempos «avanzados» no se presentan con la misma prioridad. */
  priority: 'core' | 'advanced';
  title: string;
  definition: string;
  /** Equivalencia ORIENTATIVA en español (no siempre coincide). */
  spanish: string;
  uses: { title: string; text: string; example: Ex }[];
  formula: string;
  /** De dónde sale la raíz y qué parte se conserva. */
  root: string[];
  endings: string[];
  regular: string[];
  irregular: string[];
  orthography: string[];
  examples: Ex[];
  negative: Ex & { note: string };
  interrogative: Ex & { note: string };
  mistakes: { wrong: string; right: string; why: string }[];
  compare: { with: TenseId; text: string; examples: Ex[] }[];
  /** Verbos para abrir en el conjugador. */
  verbs: string[];
  diagrams: Diagram[];
  exercises: Exercise[];
}



export const TENSE_LESSONS: readonly TenseLesson[] = [
  // ------------------------------------------------------------------------------------------ présent
  {
    id: 'present', level: 'A2', priority: 'core', title: "Présent de l'indicatif",
    definition: 'Expresa lo que ocurre ahora, lo que se hace habitualmente y las verdades generales.',
    spanish: 'Presente de indicativo (hablo, como, vivo).',
    uses: [
      { title: 'Acciones habituales', text: 'Lo que haces con regularidad.', example: { fr: 'Je prends le bus tous les matins.', es: 'Cojo el autobús todas las mañanas.' } },
      { title: 'Ahora mismo', text: 'Lo que ocurre en este momento (también existe «être en train de»).', example: { fr: 'Elle écoute de la musique.', es: 'Ella escucha música.' } },
      { title: 'Verdades generales', text: 'Hechos que siempre son ciertos.', example: { fr: "L'eau bout à cent degrés.", es: 'El agua hierve a cien grados.' } },
    ],
    formula: 'raíz (infinitivo sin -er / -ir / -re) + terminación del grupo',
    root: [
      'Los verbos en -er (1.er grupo) quitan -er: PARLER → parl- → je parle.',
      'Los verbos en -ir del 2.º grupo quitan -ir y añaden -iss- en plural: FINIR → fin- → je finis, nous finissons.',
      'Los verbos en -re quitan -re: VENDRE → vend- → je vends.',
      'Los irregulares (être, avoir, aller, faire, prendre…) cambian de raíz y hay que aprenderlos como familia.',
    ],
    endings: ['-er: -e, -es, -e, -ons, -ez, -ent', '-ir (2.º grupo): -is, -is, -it, -issons, -issez, -issent', '-re: -s, -s, —, -ons, -ez, -ent'],
    regular: ['parler', 'finir', 'vendre'],
    irregular: ['être', 'avoir', 'aller', 'faire', 'prendre', 'pouvoir', 'vouloir'],
    orthography: [
      '-ger: nous mangeons (la «e» conserva el sonido suave de la «g»).',
      '-cer: nous commençons (la «ç» conserva el sonido /s/).',
      '-yer: je paie, nous payons (la «y» pasa a «i» delante de «e» muda).',
      'acheter / lever: j’achète, nous achetons; appeler / jeter: j’appelle, nous appelons.',
    ],
    examples: [
      { fr: 'Nous habitons à Lyon.', es: 'Vivimos en Lyon.' },
      { fr: 'Tu finis à quelle heure ?', es: '¿A qué hora terminas?' },
      { fr: 'Ils vendent des fruits.', es: 'Venden fruta.' },
    ],
    negative: { fr: 'Je ne parle pas anglais.', es: 'No hablo inglés.', note: '«ne» va delante del verbo y «pas» detrás: ne … pas. «ne» se elide ante vocal: je n’aime pas.' },
    interrogative: { fr: 'Parlez-vous français ?', es: '¿Habla francés?', note: 'Tres formas: entonación (Tu parles ?), «est-ce que» (Est-ce que tu parles ?) o inversión (Parles-tu ?).' },
    mistakes: [
      { wrong: 'Vous faisez', right: 'Vous faites', why: '«faire» es irregular: vous faites, ils font.' },
      { wrong: 'Je suis 20 ans', right: "J'ai 20 ans", why: 'La edad se dice con «avoir», no con «être».' },
      { wrong: 'Nous finons', right: 'Nous finissons', why: 'El 2.º grupo intercala «-iss-» en plural.' },
      { wrong: 'Ils prendent', right: 'Ils prennent', why: 'En la 3.ª persona del plural la raíz de «prendre» se desdobla: prenn-.' },
    ],
    compare: [
      { with: 'futur_proche', text: 'El presente describe lo actual o habitual; el futur proche anuncia algo que va a pasar pronto.', examples: [{ fr: 'Je pars.', es: 'Me voy / salgo.' }, { fr: 'Je vais partir.', es: 'Me voy a ir.' }] },
      { with: 'passe_compose', text: 'El presente es «ahora»; el passé composé, una acción terminada.', examples: [{ fr: 'Je mange.', es: 'Como.' }, { fr: "J'ai mangé.", es: 'He comido.' }] },
    ],
    verbs: ['parler', 'finir', 'vendre', 'être', 'avoir'],
    diagrams: [{ type: 'timeline', title: 'Présent', caption: 'El presente cubre el momento actual y se extiende un poco hacia ambos lados (hábito).', marks: [{ at: 0.5, to: 0.5, label: 'maintenant / chaque jour', kind: 'now' }] }],
    exercises: [
      { id: 'pr-1', kind: 'conj', verb: 'finir', tense: 'present', person: 3, explain: 'FINIR → fin- + -issons: el 2.º grupo intercala -iss- en plural.', concept: 'present.formation' },
      { id: 'pr-2', kind: 'conj', verb: 'faire', tense: 'present', person: 4, explain: '«vous faites» es irregular (no «vous faisez»).', concept: 'present.irreguliers' },
      { id: 'pr-3', kind: 'choice', prompt: 'Nous ___ le déjeuner. (manger)', options: ['mangons', 'mangeons', 'mangions'], correct: 1, explain: 'Delante de «o» se mantiene la «e»: nous mangeons.', concept: 'present.orthographe' },
      { id: 'pr-4', kind: 'fill', prompt: "Ils ___ un café. (prendre)", answers: ['prennent'], explain: '3.ª persona del plural de «prendre»: ils prennent (prenn-).', concept: 'present.irreguliers' },
    ],
  },

  // ------------------------------------------------------------------------------------------ imparfait
  {
    id: 'imparfait', level: 'A2', priority: 'core', title: 'Imparfait',
    definition: 'Tiempo del pasado que describe cómo eran las cosas, lo que se hacía habitualmente o lo que estaba pasando, sin marcar su principio ni su final.',
    spanish: 'Pretérito imperfecto (hablaba, comía, vivía).',
    uses: [
      { title: 'Descripciones en el pasado', text: 'Cómo era alguien o algo, el tiempo que hacía.', example: { fr: 'Il faisait beau et les rues étaient calmes.', es: 'Hacía buen tiempo y las calles estaban tranquilas.' } },
      { title: 'Hábitos en el pasado', text: 'Lo que se repetía con regularidad.', example: { fr: "Quand j'étais enfant, je jouais dans le parc.", es: 'Cuando era niño, jugaba en el parque.' } },
      { title: 'Acciones en desarrollo', text: 'Lo que estaba ocurriendo cuando pasó otra cosa.', example: { fr: 'Je lisais quand le téléphone a sonné.', es: 'Leía cuando sonó el teléfono.' } },
      { title: 'Contexto narrativo', text: 'El decorado de la historia; los hechos concretos van en passé composé.', example: { fr: "Il pleuvait quand nous sommes sortis.", es: 'Llovía cuando salimos.' } },
    ],
    formula: 'raíz de «nous» del presente (sin -ons) + -ais, -ais, -ait, -ions, -iez, -aient',
    root: [
      'Se parte de la forma «nous» del presente y se quita -ons: FINIR → nous finissons → finiss- → je finissais.',
      'PARLER → nous parlons → parl- → je parlais · PRENDRE → nous prenons → pren- → je prenais · FAIRE → nous faisons → fais- → je faisais.',
      'El único verbo que no sigue la regla es ÊTRE: su raíz es ét- (nous sommes no sirve): j’étais, nous étions.',
      'Las terminaciones son las MISMAS en todos los verbos: se conservan siempre.',
    ],
    endings: ['je -ais', 'tu -ais', 'il/elle/on -ait', 'nous -ions', 'vous -iez', 'ils/elles -aient'],
    regular: ['parler', 'finir', 'vendre'],
    irregular: ['être', 'faire', 'avoir', 'aller'],
    orthography: [
      'manger: je mangeais, il mangeait, ils mangeaient (con «e»), pero nous mangions, vous mangiez (sin «e»: la «i» ya suaviza la «g»).',
      'commencer: je commençais, il commençait (con «ç»), pero nous commencions, vous commenciez.',
      'Verbos en -ier: nous étudiions, vous étudiiez (se oyen dos «i»).',
    ],
    examples: [
      { fr: 'Nous habitions à Paris.', es: 'Vivíamos en París.' },
      { fr: 'Elle finissait toujours tôt.', es: 'Siempre terminaba temprano.' },
      { fr: 'Tu étais fatigué ce soir-là.', es: 'Estabas cansado esa noche.' },
    ],
    negative: { fr: "Je ne dormais pas.", es: 'No dormía.', note: 'Igual que en presente: ne + verbo + pas.' },
    interrogative: { fr: 'Où habitiez-vous ?', es: '¿Dónde vivía(n) usted(es)?', note: 'Se forma como en presente (inversión o est-ce que).' },
    mistakes: [
      { wrong: 'Nous mangeions', right: 'Nous mangions', why: 'Delante de «i» no hace falta la «e» de «manger».' },
      { wrong: "J'étaitais", right: "J'étais", why: 'La raíz de «être» ya es ét-: solo se añade -ais.' },
      { wrong: 'Hier, je travaillais toute la journée (hecho terminado)', right: "Hier, j'ai travaillé toute la journée.", why: 'Un hecho concreto y terminado va en passé composé.' },
    ],
    compare: [
      { with: 'passe_compose', text: 'El imparfait da el contexto o lo habitual; el passé composé cuenta el hecho concreto que lo interrumpe o lo sigue.', examples: [{ fr: 'Il pleuvait quand je suis arrivé.', es: 'Llovía cuando llegué.' }, { fr: "J'ai ouvert la porte et j'ai vu un chat.", es: 'Abrí la puerta y vi un gato.' }] },
    ],
    verbs: ['parler', 'finir', 'manger', 'commencer', 'être'],
    diagrams: [{ type: 'timeline', title: 'Imparfait y passé composé', caption: 'La acción larga (imparfait) está en curso cuando ocurre el hecho puntual (passé composé).', marks: [{ at: 0.1, to: 0.6, label: 'je lisais', kind: 'span' }, { at: 0.35, label: 'le téléphone a sonné', kind: 'point' }, { at: 0.8, label: 'maintenant', kind: 'now' }] }],
    exercises: [
      { id: 'im-1', kind: 'conj', verb: 'finir', tense: 'imparfait', person: 0, explain: 'FINIR → nous finissons → finiss- + -ais → je finissais.', concept: 'imparfait.formation' },
      { id: 'im-2', kind: 'conj', verb: 'être', tense: 'imparfait', person: 3, explain: '«être» es la excepción: raíz ét- → nous étions.', concept: 'imparfait.formation' },
      { id: 'im-3', kind: 'choice', prompt: 'Nous ___ au parc. (manger)', options: ['mangeions', 'mangions', 'mangons'], correct: 1, explain: 'Con -ions no se conserva la «e»: nous mangions.', concept: 'imparfait.orthographe' },
      { id: 'im-4', kind: 'choice', prompt: 'Quand j’___ enfant, je jouais dehors.', options: ['étais', 'ai été', 'serai'], correct: 0, explain: 'Describe un estado habitual en el pasado: imparfait.', concept: 'imparfait.usage' },
      { id: 'im-5', kind: 'fill', prompt: 'Il ___ beau hier matin. (faire)', answers: ['faisait'], explain: 'La raíz es fais- (nous faisons) + -ait.', concept: 'imparfait.formation' },
    ],
  },

  // ------------------------------------------------------------------------------------------ passé composé
  {
    id: 'passe_compose', level: 'A2', priority: 'core', title: 'Passé composé',
    definition: 'Tiempo del pasado para hechos concretos y terminados. Es un tiempo compuesto: auxiliar + participio pasado.',
    spanish: 'Pretérito perfecto compuesto y, a menudo, indefinido (he comido / comí).',
    uses: [
      { title: 'Hechos terminados', text: 'Acciones con principio y final.', example: { fr: "Hier, j'ai mangé une pizza.", es: 'Ayer comí una pizza.' } },
      { title: 'Sucesión de hechos', text: 'Cada acción hace avanzar la historia.', example: { fr: "Je me suis levé, j'ai pris un café et je suis parti.", es: 'Me levanté, tomé un café y me fui.' } },
      { title: 'Experiencias', text: 'Lo que se ha vivido hasta ahora.', example: { fr: "J'ai déjà visité Marseille.", es: 'Ya he visitado Marsella.' } },
    ],
    formula: 'avoir o être en presente + participe passé',
    root: [
      'Auxiliar conjugado en presente (ai, as, a, avons, avez, ont / suis, es, est, sommes, êtes, sont) + participio.',
      'Participio de -er: raíz + é (parlé). De -ir (2.º grupo): raíz + i (fini). De -re: raíz + u (vendu).',
      'Participios irregulares frecuentes: avoir → eu, être → été, faire → fait, dire → dit, écrire → écrit, prendre → pris, mettre → mis, voir → vu, pouvoir → pu, vouloir → voulu, devoir → dû, savoir → su, boire → bu, ouvrir → ouvert, venir → venu, naître → né, mourir → mort.',
    ],
    endings: ['El auxiliar cambia de persona; el participio no cambia (con avoir)', 'Con «être», el participio concuerda: allé / allée / allés / allées'],
    regular: ['parler', 'finir', 'vendre'],
    irregular: ['prendre', 'faire', 'voir', 'venir'],
    orthography: [
      'AVOIR es el auxiliar por defecto: j’ai mangé, il a fini, nous avons pris.',
      'ÊTRE se usa con: aller, venir, arriver, partir, entrer, sortir, monter, descendre, rester, tomber, naître, mourir, devenir, revenir, retourner, rentrer, passer… y con TODOS los verbos pronominales (je me suis levé).',
      'NO todos los verbos de movimiento usan «être»: courir, marcher, nager, voyager, conduire… usan «avoir» (j’ai couru, il a voyagé).',
      'Seis verbos admiten los dos auxiliares según tengan o no complemento directo: sortir, monter, descendre, rentrer, retourner, passer. «Je suis sorti» (salí) / «J’ai sorti la voiture» (saqué el coche).',
    ],
    examples: [
      { fr: "J'ai mangé une pizza.", es: 'Comí una pizza.' },
      { fr: "Nous avons fini à six heures.", es: 'Terminamos a las seis.' },
      { fr: 'Elle est allée au marché.', es: 'Fue al mercado.' },
      { fr: "Il est venu hier.", es: 'Vino ayer.' },
      { fr: 'Ils sont sortis tard.', es: 'Salieron tarde.' },
      { fr: "J'ai pris le train.", es: 'Cogí el tren.' },
      { fr: 'Elle est descendue à Lyon.', es: 'Bajó en Lyon.' },
    ],
    negative: { fr: "Je n'ai pas mangé.", es: 'No he comido.', note: 'ne + auxiliar + pas + participio: «ne» y «pas» rodean al AUXILIAR.' },
    interrogative: { fr: 'As-tu fini ?', es: '¿Has terminado?', note: 'La inversión afecta al auxiliar: As-tu fini ? A-t-il mangé ?' },
    mistakes: [
      { wrong: "J'ai allé", right: 'Je suis allé(e)', why: '«aller» se conjuga con «être».' },
      { wrong: 'Je suis mangé', right: "J'ai mangé", why: '«manger» se conjuga con «avoir».' },
      { wrong: 'Elle a levé', right: "Elle s'est levée", why: 'Los verbos pronominales siempre llevan «être».' },
      { wrong: 'Les livres que j’ai lu', right: 'Les livres que j’ai lus', why: 'Con «avoir» el participio concuerda con el complemento directo si va ANTES del verbo (que = les livres).' },
    ],
    compare: [
      { with: 'imparfait', text: 'Passé composé = hecho concreto; imparfait = contexto, hábito o acción en curso.', examples: [{ fr: "J'ai habité à Paris deux ans.", es: 'Viví dos años en París.' }, { fr: "J'habitais à Paris.", es: 'Vivía en París.' }] },
      { with: 'plus_que_parfait', text: 'El plus-que-parfait es anterior a otro hecho pasado.', examples: [{ fr: "Quand je suis arrivé, elle avait déjà mangé.", es: 'Cuando llegué, ella ya había comido.' }] },
    ],
    verbs: ['manger', 'finir', 'aller', 'venir', 'sortir', 'prendre', 'descendre', 'se lever'],
    diagrams: [{ type: 'timeline', title: 'Passé composé', caption: 'Un hecho situado y cerrado en el pasado; el resultado puede llegar hasta ahora.', marks: [{ at: 0.3, label: "j'ai mangé", kind: 'point' }, { at: 0.8, label: 'maintenant', kind: 'now' }] }],
    exercises: [
      { id: 'pc-1', kind: 'conj', verb: 'manger', tense: 'passe_compose', person: 0, explain: 'avoir (ai) + mangé: j’ai mangé.', concept: 'passe_compose.avoir' },
      { id: 'pc-2', kind: 'conj', verb: 'aller', tense: 'passe_compose', person: 1, gender: 'f', explain: '«aller» va con être y el participio concuerda: tu es allée.', concept: 'passe_compose.etre' },
      { id: 'pc-3', kind: 'choice', prompt: 'Hier, je ___ au cinéma.', options: ["suis allé", "ai allé", "suis alé"], correct: 0, explain: '«aller» se conjuga con «être».', concept: 'passe_compose.etre' },
      { id: 'pc-4', kind: 'choice', prompt: 'Elle ___ le matin à sept heures.', options: ['a levée', "s'est levée", 'est levée'], correct: 1, explain: 'Verbo pronominal: auxiliar «être» con pronombre reflexivo; concuerda con «elle» (levée).', concept: 'passe_compose.pronominal' },
      { id: 'pc-5', kind: 'choice', prompt: 'Les lettres que j’___ sont arrivées. (écrire)', options: ['ai écrit', 'ai écrites', 'ai écrite'], correct: 1, explain: 'El complemento directo «que = les lettres» va antes del verbo: el participio concuerda en femenino plural.', concept: 'passe_compose.accord' },
      { id: 'pc-6', kind: 'fill', prompt: 'Nous ___ le bus. (prendre, passé composé)', answers: ['avons pris'], explain: 'avoir (avons) + participio irregular de prendre: pris.', concept: 'passe_compose.avoir' },
    ],
  },

  // ------------------------------------------------------------------------------------------ plus-que-parfait
  {
    id: 'plus_que_parfait', level: 'B1', priority: 'core', title: 'Plus-que-parfait',
    definition: 'Tiempo compuesto que indica una acción terminada ANTES de otra acción pasada.',
    spanish: 'Pretérito pluscuamperfecto (había comido).',
    uses: [
      { title: 'Acción anterior a otra pasada', text: 'Se sitúa antes del hecho que se cuenta.', example: { fr: "Quand je suis arrivé, elle avait déjà mangé.", es: 'Cuando llegué, ella ya había comido.' } },
      { title: 'Explicar una causa', text: 'Lo que había pasado antes explica lo que ocurre.', example: { fr: "Il était fatigué parce qu'il n'avait pas dormi.", es: 'Estaba cansado porque no había dormido.' } },
      { title: 'Condición irreal del pasado', text: 'Detrás de «si»: Si + plus-que-parfait → conditionnel passé.', example: { fr: "Si j'avais su, je serais venu.", es: 'Si lo hubiera sabido, habría venido.' } },
    ],
    formula: 'avoir o être en imparfait + participe passé',
    root: [
      'Se toma el auxiliar en IMPARFAIT (avais, étais…) y se añade el participio: PARLER → j’avais parlé; ARRIVER → j’étais arrivé(e).',
      'El participio y la elección del auxiliar son los mismos que en el passé composé (y la concordancia también).',
    ],
    endings: ['avais / avais / avait / avions / aviez / avaient + participio', 'étais / étais / était / étions / étiez / étaient + participio'],
    regular: ['parler', 'finir', 'vendre'],
    irregular: ['prendre', 'faire', 'aller', 'venir'],
    orthography: ['Los mismos casos de «être» que en passé composé: Elle était partie; Ils étaient arrivés.'],
    examples: [
      { fr: "J'avais mangé.", es: 'Había comido.' }, { fr: 'Tu avais fini.', es: 'Habías terminado.' }, { fr: 'Elle était partie.', es: 'Se había ido.' },
      { fr: 'Nous avions compris.', es: 'Habíamos entendido.' }, { fr: 'Vous aviez travaillé.', es: 'Habíais trabajado.' }, { fr: 'Ils étaient arrivés.', es: 'Habían llegado.' },
    ],
    negative: { fr: "Je n'avais pas dormi.", es: 'No había dormido.', note: 'ne + auxiliar (imparfait) + pas + participio.' },
    interrogative: { fr: 'Avais-tu déjà mangé ?', es: '¿Ya habías comido?', note: 'Inversión con el auxiliar: Avais-tu déjà fini ?' },
    mistakes: [
      { wrong: "Quand je suis arrivé, elle a déjà mangé.", right: "Quand je suis arrivé, elle avait déjà mangé.", why: 'La acción de comer es anterior a mi llegada: plus-que-parfait.' },
      { wrong: 'Elle avait partie', right: 'Elle était partie', why: '«partir» usa «être».' },
    ],
    compare: [
      { with: 'passe_compose', text: 'Passé composé: el hecho principal. Plus-que-parfait: lo que ya había ocurrido antes.', examples: [{ fr: "J'ai appelé Marie, mais elle était déjà partie.", es: 'Llamé a Marie, pero ya se había ido.' }] },
    ],
    verbs: ['parler', 'arriver', 'comprendre', 'partir'],
    diagrams: [{ type: 'timeline', title: 'Plus-que-parfait', caption: 'La acción anterior (plus-que-parfait) queda antes del hecho pasado que se cuenta.', marks: [{ at: 0.2, label: 'elle avait mangé', kind: 'point' }, { at: 0.55, label: 'je suis arrivé', kind: 'point' }, { at: 0.85, label: 'maintenant', kind: 'now' }] }],
    exercises: [
      { id: 'pq-1', kind: 'conj', verb: 'comprendre', tense: 'plus_que_parfait', person: 3, explain: 'avions (imparfait de avoir) + compris.', concept: 'plus_que_parfait' },
      { id: 'pq-2', kind: 'conj', verb: 'partir', tense: 'plus_que_parfait', person: 2, gender: 'f', explain: '«partir» → être en imparfait + participio concordado: elle était partie.', concept: 'plus_que_parfait' },
      { id: 'pq-3', kind: 'choice', prompt: 'Quand je suis arrivé, le film ___ déjà commencé.', options: ['avait', 'a', 'aura'], correct: 0, explain: 'El film empezó ANTES de mi llegada: plus-que-parfait (avait commencé).', concept: 'plus_que_parfait' },
    ],
  },

  // ------------------------------------------------------------------------------------------ futur simple
  {
    id: 'futur_simple', level: 'A2', priority: 'core', title: 'Futur simple',
    definition: 'Expresa acciones futuras, promesas, predicciones y hechos que se prevén.',
    spanish: 'Futuro simple (hablaré, comeré).',
    uses: [
      { title: 'Planes y predicciones', text: 'Lo que ocurrirá más adelante.', example: { fr: 'Demain, il fera beau.', es: 'Mañana hará buen tiempo.' } },
      { title: 'Promesas', text: 'Compromisos con el futuro.', example: { fr: 'Je te téléphonerai ce soir.', es: 'Te llamaré esta noche.' } },
      { title: 'Después de «si» + presente', text: 'Si + présent → futur simple (condición posible).', example: { fr: "S'il pleut, nous resterons à la maison.", es: 'Si llueve, nos quedaremos en casa.' } },
    ],
    formula: 'infinitivo (o raíz irregular) + ai, as, a, ons, ez, ont',
    root: [
      'La raíz es el infinitivo: PARLER → je parlerai. Las terminaciones son el presente de «avoir» (ai, as, a, ons, ez, ont).',
      'Los verbos en -re pierden la «e» final: VENDRE → vendr- → je vendrai.',
      'Raíces irregulares (la misma que usa el conditionnel): être → ser-, avoir → aur-, aller → ir-, faire → fer-, pouvoir → pourr-, vouloir → voudr-, devoir → devr-, savoir → saur-, venir → viendr-, voir → verr-, envoyer → enverr-.',
    ],
    endings: ['je -ai', 'tu -as', 'il/elle/on -a', 'nous -ons', 'vous -ez', 'ils/elles -ont'],
    regular: ['parler', 'finir', 'vendre'],
    irregular: ['être', 'avoir', 'aller', 'faire', 'pouvoir', 'vouloir', 'venir', 'voir'],
    orthography: ['acheter → j’achèterai; appeler → j’appellerai; payer → je paierai; préférer → je préférerai.'],
    examples: [{ fr: 'Nous voyagerons en été.', es: 'Viajaremos en verano.' }, { fr: 'Tu finiras tôt.', es: 'Terminarás pronto.' }, { fr: 'Elle viendra demain.', es: 'Vendrá mañana.' }],
    negative: { fr: 'Je ne viendrai pas.', es: 'No vendré.', note: 'ne + verbo + pas.' },
    interrogative: { fr: 'Viendras-tu demain ?', es: '¿Vendrás mañana?', note: 'Inversión o est-ce que.' },
    mistakes: [
      { wrong: "J'allerai", right: "J'irai", why: 'El futuro de «aller» usa la raíz ir-.' },
      { wrong: 'Si je viendrai', right: 'Si je viens, …', why: 'Después de «si» no se usa futuro: si + presente.' },
    ],
    compare: [
      { with: 'futur_proche', text: 'El futur proche (aller + inf.) es más cercano e inmediato; el simple suena más formal o lejano.', examples: [{ fr: 'Je vais manger.', es: 'Voy a comer (ya).' }, { fr: 'Je mangerai plus tard.', es: 'Comeré más tarde.' }] },
      { with: 'conditionnel_present', text: 'Misma raíz; el futuro es real, el condicional hipotético.', examples: [{ fr: 'Je viendrai.', es: 'Vendré.' }, { fr: 'Je viendrais.', es: 'Vendría.' }] },
    ],
    verbs: ['parler', 'finir', 'vendre', 'être', 'aller', 'faire', 'pouvoir'],
    diagrams: [{ type: 'timeline', title: 'Futur simple', caption: 'Acción posterior al momento actual.', marks: [{ at: 0.3, label: 'maintenant', kind: 'now' }, { at: 0.8, label: 'je parlerai', kind: 'point' }] }],
    exercises: [
      { id: 'fs-1', kind: 'conj', verb: 'aller', tense: 'futur_simple', person: 0, explain: 'Raíz irregular ir- + ai → j’irai.', concept: 'futur_simple.formation' },
      { id: 'fs-2', kind: 'conj', verb: 'vendre', tense: 'futur_simple', person: 4, explain: 'VENDRE pierde la -e: vendr- + ez → vous vendrez.', concept: 'futur_simple.formation' },
      { id: 'fs-3', kind: 'choice', prompt: 'Si tu viens, nous ___ au cinéma.', options: ['irons', 'irions', 'allions'], correct: 0, explain: 'Si + presente → futuro simple.', concept: 'conditionnel.si' },
    ],
  },

  // ------------------------------------------------------------------------------------------ futur proche
  {
    id: 'futur_proche', level: 'A2', priority: 'core', title: 'Futur proche',
    definition: 'Expresa una acción futura inmediata o ya decidida. Es el futuro más habitual al hablar.',
    spanish: 'Perífrasis «ir a + infinitivo» (voy a comer).',
    uses: [
      { title: 'Futuro inmediato', text: 'Lo que está a punto de pasar.', example: { fr: 'Attention, tu vas tomber !', es: '¡Cuidado, te vas a caer!' } },
      { title: 'Planes decididos', text: 'Algo que ya has previsto.', example: { fr: 'Nous allons voyager en France.', es: 'Vamos a viajar a Francia.' } },
    ],
    formula: 'aller en presente + infinitivo',
    root: ['No hay raíz que calcular: se conjuga «aller» (vais, vas, va, allons, allez, vont) y el verbo principal queda en infinitivo.'],
    endings: ['No hay terminaciones nuevas: el infinitivo no cambia.'],
    regular: ['parler', 'finir'], irregular: ['aller'], orthography: ['Con verbos pronominales, el pronombre va delante del infinitivo: je vais me lever.'],
    examples: [{ fr: 'Je vais partir.', es: 'Me voy a ir.' }, { fr: 'Elle va finir bientôt.', es: 'Va a terminar pronto.' }, { fr: 'Ils vont se marier.', es: 'Se van a casar.' }],
    negative: { fr: 'Je ne vais pas partir.', es: 'No me voy a ir.', note: 'ne … pas rodean a «aller»: je ne vais pas partir.' },
    interrogative: { fr: 'Vas-tu partir ?', es: '¿Te vas a ir?', note: 'Inversión con «aller»: Vas-tu partir ?' },
    mistakes: [
      { wrong: 'Je vais à partir', right: 'Je vais partir', why: 'No lleva preposición entre «aller» y el infinitivo.' },
      { wrong: 'Je vais me lèvers', right: 'Je vais me lever', why: 'El verbo principal queda siempre en infinitivo.' },
    ],
    compare: [{ with: 'futur_simple', text: 'El futur proche es más oral y cercano; el futur simple más formal o lejano.', examples: [{ fr: 'Je vais finir.', es: 'Voy a acabar.' }, { fr: 'Je finirai.', es: 'Acabaré.' }] }],
    verbs: ['aller', 'parler', 'se lever'],
    diagrams: [{ type: 'timeline', title: 'Futur proche', caption: 'Muy cerca del presente.', marks: [{ at: 0.4, label: 'maintenant', kind: 'now' }, { at: 0.55, label: 'je vais partir', kind: 'point' }] }],
    exercises: [
      { id: 'fp-1', kind: 'conj', verb: 'manger', tense: 'futur_proche', person: 3, explain: 'aller en presente (allons) + infinitivo: nous allons manger.', concept: 'futur_proche' },
      { id: 'fp-2', kind: 'fill', prompt: 'Il ___ pleuvoir demain. (aller)', answers: ['va'], explain: '3.ª persona de «aller»: il va.', concept: 'futur_proche' },
    ],
  },

  // ------------------------------------------------------------------------------------------ futur antérieur
  {
    id: 'futur_anterieur', level: 'B2', priority: 'advanced', title: 'Futur antérieur',
    definition: 'Tiempo compuesto: acción futura que estará terminada antes de otra acción futura.',
    spanish: 'Futuro perfecto (habré terminado).',
    uses: [
      { title: 'Futuro anterior a otro futuro', text: 'Con «quand», «dès que», «après que».', example: { fr: "Quand j'aurai fini, je t'appellerai.", es: 'Cuando haya terminado, te llamaré.' } },
      { title: 'Suposición sobre el pasado reciente', text: 'Con valor de probabilidad.', example: { fr: 'Il aura oublié.', es: 'Se habrá olvidado.' } },
    ],
    formula: 'avoir o être en futur simple + participe passé',
    root: ['Auxiliar en futur simple (aurai, serai…) + participio: FINIR → j’aurai fini; PARTIR → je serai parti(e).'],
    endings: ['aurai / auras / aura / aurons / aurez / auront + participio', 'serai / seras / sera / serons / serez / seront + participio'],
    regular: ['finir', 'parler'], irregular: ['partir', 'aller'], orthography: ['Misma elección de auxiliar y misma concordancia que el passé composé.'],
    examples: [{ fr: "J'aurai terminé avant midi.", es: 'Habré terminado antes del mediodía.' }, { fr: 'Elle sera partie.', es: 'Se habrá ido.' }],
    negative: { fr: "Je n'aurai pas fini.", es: 'No habré terminado.', note: 'ne + auxiliar + pas + participio.' },
    interrogative: { fr: 'Auras-tu fini ?', es: '¿Habrás terminado?', note: 'Inversión con el auxiliar.' },
    mistakes: [{ wrong: "Quand j'ai fini, je t'appellerai.", right: "Quand j'aurai fini, je t'appellerai.", why: 'Si la primera acción queda terminada antes de la segunda en el futuro, se usa futur antérieur (el español usa subjuntivo: «cuando haya terminado»).' }],
    compare: [{ with: 'futur_simple', text: 'El futur antérieur es anterior al futur simple.', examples: [{ fr: "Quand j'aurai mangé, je partirai.", es: 'Cuando haya comido, me iré.' }] }],
    verbs: ['finir', 'partir'],
    diagrams: [{ type: 'timeline', title: 'Futur antérieur', caption: 'Dos momentos futuros: el primero (futur antérieur) queda terminado antes del segundo.', marks: [{ at: 0.2, label: 'maintenant', kind: 'now' }, { at: 0.55, label: "j'aurai fini", kind: 'point' }, { at: 0.85, label: "je t'appellerai", kind: 'point' }] }],
    exercises: [{ id: 'fa-1', kind: 'conj', verb: 'finir', tense: 'futur_anterieur', person: 0, explain: 'aurai (futur de avoir) + fini.', concept: 'futur_anterieur' }],
  },

  // ------------------------------------------------------------------------------------------ conditionnel présent
  {
    id: 'conditionnel_present', level: 'B1', priority: 'core', title: 'Conditionnel présent',
    definition: 'Expresa lo hipotético, los deseos, la cortesía, el consejo y la información no confirmada.',
    spanish: 'Condicional simple (hablaría, comería).',
    uses: [
      { title: 'Hipótesis', text: 'Si + imparfait → condicional.', example: { fr: "Si j'avais plus de temps, j'apprendrais le français.", es: 'Si tuviera más tiempo, aprendería francés.' } },
      { title: 'Deseos', text: 'Lo que te gustaría.', example: { fr: "J'aimerais voyager en France.", es: 'Me gustaría viajar a Francia.' } },
      { title: 'Cortesía', text: 'Para pedir con educación.', example: { fr: 'Pourriez-vous répéter, s’il vous plaît ?', es: '¿Podría repetir, por favor?' } },
      { title: 'Consejos', text: 'Suavizar una recomendación.', example: { fr: 'Tu devrais dormir plus.', es: 'Deberías dormir más.' } },
      { title: 'Información no confirmada', text: 'En prensa: según fuentes, pero sin certeza.', example: { fr: 'Selon la presse, le ministre démissionnerait.', es: 'Según la prensa, el ministro dimitiría.' } },
      { title: 'Futuro desde el pasado', text: 'Lo que iba a ocurrir visto desde un momento pasado.', example: { fr: 'Il a dit qu’il viendrait.', es: 'Dijo que vendría.' } },
    ],
    formula: 'raíz del futur simple + terminaciones del imparfait (-ais, -ais, -ait, -ions, -iez, -aient)',
    root: [
      'Se parte de la raíz del futuro (infinitivo o raíz irregular) y se añaden las terminaciones del imparfait: PARLER → parler- + ais → je parlerais.',
      'Los verbos regulares en -re quitan la «e» final: VENDRE → vendr- + ais → je vendrais.',
      'Raíces irregulares frecuentes: être → ser-, avoir → aur-, aller → ir-, faire → fer-, pouvoir → pourr-, vouloir → voudr-, devoir → devr-, savoir → saur-, venir → viendr-, voir → verr-, recevoir → recevr-.',
    ],
    endings: ['je -ais', 'tu -ais', 'il/elle/on -ait', 'nous -ions', 'vous -iez', 'ils/elles -aient'],
    regular: ['parler', 'finir', 'vendre'],
    irregular: ['être', 'avoir', 'aller', 'faire', 'pouvoir', 'vouloir', 'devoir', 'savoir', 'venir', 'voir', 'recevoir'],
    orthography: ['La -r- se oye siempre: je parlerais ≠ je parlais.', 'acheter → j’achèterais; appeler → j’appellerais.'],
    examples: [{ fr: 'Je voudrais un café.', es: 'Quisiera un café.' }, { fr: 'Ils pourraient venir.', es: 'Podrían venir.' }, { fr: 'Nous irions à la plage.', es: 'Iríamos a la playa.' }],
    negative: { fr: "Je ne voyagerais pas seul.", es: 'No viajaría solo.', note: 'ne + verbo + pas.' },
    interrogative: { fr: 'Pourriez-vous m’aider ?', es: '¿Podría ayudarme?', note: 'La inversión es muy habitual para pedir con cortesía.' },
    mistakes: [
      { wrong: "Si j'aurais le temps, je voyagerais.", right: "Si j'avais le temps, je voyagerais.", why: 'Después de «si» hipotético NO se usa el condicional: se usa el imparfait.' },
      { wrong: 'Je parlerai (queriendo decir «hablaría»)', right: 'Je parlerais', why: 'Futuro -ai ≠ condicional -ais: son dos tiempos distintos.' },
    ],
    compare: [
      { with: 'futur_simple', text: 'Futuro = real o probable; condicional = hipótesis o cortesía.', examples: [{ fr: "Si j'ai le temps, je voyagerai.", es: 'Si tengo tiempo, viajaré.' }, { fr: "Si j'avais le temps, je voyagerais.", es: 'Si tuviera tiempo, viajaría.' }] },
      { with: 'conditionnel_passe', text: 'El condicional presente es hipótesis sobre el presente/futuro; el pasado habla de lo que no ocurrió.', examples: [{ fr: "Si j'avais le temps, je voyagerais.", es: 'Si tuviera tiempo, viajaría.' }, { fr: "Si j'avais eu le temps, j'aurais voyagé.", es: 'Si hubiera tenido tiempo, habría viajado.' }] },
    ],
    verbs: ['parler', 'être', 'avoir', 'pouvoir', 'vouloir', 'aller'],
    diagrams: [{
      type: 'hypothesis', title: 'Estructuras con «si»', caption: 'Después de «si» el condicional NO aparece: va en la otra parte de la frase.',
      rows: [
        { condition: 'Si + présent', result: 'présent / futur simple / impératif', meaning: 'Condición posible o real: Si tu viens, nous irons au cinéma.' },
        { condition: 'Si + imparfait', result: 'conditionnel présent', meaning: 'Hipótesis irreal o poco probable en el presente: Si j’avais le temps, je voyagerais.' },
        { condition: 'Si + plus-que-parfait', result: 'conditionnel passé', meaning: 'Hipótesis irreal del pasado: Si j’avais su, je serais venu.' },
        { condition: 'Si + plus-que-parfait', result: 'conditionnel présent (mixta, B2+)', meaning: 'Pasado que afecta al presente: Si j’avais étudié, je serais médecin aujourd’hui.' },
      ],
    }],
    exercises: [
      { id: 'cp-1', kind: 'conj', verb: 'pouvoir', tense: 'conditionnel_present', person: 5, explain: 'Raíz irregular pourr- + aient → ils pourraient.', concept: 'conditionnel.formation' },
      { id: 'cp-2', kind: 'conj', verb: 'aller', tense: 'conditionnel_present', person: 0, explain: 'Raíz ir- + ais → j’irais.', concept: 'conditionnel.formation' },
      { id: 'cp-3', kind: 'choice', prompt: "Si j'___ le temps, je voyagerais.", options: ['avais', 'aurais', 'aurai'], correct: 0, explain: 'Después de «si» hipotético se usa el imparfait, no el condicional.', concept: 'conditionnel.si' },
      { id: 'cp-4', kind: 'fill', prompt: "Si j'avais plus d'argent, j'___ une maison. (acheter)", answers: ["achèterais"], explain: 'acheter → raíz achèter- (con «è») + ais.', concept: 'conditionnel.formation' },
      { id: 'cp-5', kind: 'choice', prompt: '___-vous m’aider, s’il vous plaît ?', options: ['Pourriez', 'Pouvez', 'Pourrez'], correct: 0, explain: 'Cortesía: condicional (pourriez-vous).', concept: 'conditionnel.politesse' },
    ],
  },

  // ------------------------------------------------------------------------------------------ conditionnel passé
  {
    id: 'conditionnel_passe', level: 'B2', priority: 'core', title: 'Conditionnel passé',
    definition: 'Tiempo compuesto que expresa lo que habría ocurrido (pero no ocurrió), arrepentimientos y noticias pasadas no confirmadas.',
    spanish: 'Condicional compuesto (habría trabajado).',
    uses: [
      { title: 'Hipótesis irreal del pasado', text: 'Si + plus-que-parfait → conditionnel passé.', example: { fr: "Si j'avais eu le temps, j'aurais voyagé.", es: 'Si hubiera tenido tiempo, habría viajado.' } },
      { title: 'Arrepentimientos y reproches', text: 'Lo que debería haberse hecho.', example: { fr: "J'aurais dû t'écouter.", es: 'Debería haberte escuchado.' } },
      { title: 'Lo que podría haber ocurrido', text: 'Posibilidades no realizadas.', example: { fr: "Tu aurais pu m'appeler.", es: 'Podrías haberme llamado.' } },
      { title: 'Información pasada no confirmada', text: 'Estilo periodístico.', example: { fr: "L'accident aurait fait deux blessés.", es: 'El accidente habría causado dos heridos.' } },
    ],
    formula: 'avoir o être en conditionnel présent + participe passé',
    root: ['Auxiliar en condicional (aurais, serais…) + participio: TRAVAILLER → j’aurais travaillé; VENIR → elle serait venue.'],
    endings: ['aurais / aurais / aurait / aurions / auriez / auraient + participio', 'serais / serais / serait / serions / seriez / seraient + participio'],
    regular: ['travailler', 'finir'], irregular: ['venir', 'partir'], orthography: ['Misma elección de auxiliar y concordancia que en el passé composé.'],
    examples: [
      { fr: "J'aurais travaillé.", es: 'Habría trabajado.' }, { fr: 'Tu aurais compris.', es: 'Habrías entendido.' }, { fr: 'Elle serait venue.', es: 'Habría venido.' },
      { fr: 'Nous aurions réussi.', es: 'Habríamos tenido éxito.' }, { fr: 'Vous auriez accepté.', es: 'Habríais aceptado.' }, { fr: 'Ils seraient partis.', es: 'Se habrían ido.' },
    ],
    negative: { fr: "Je n'aurais pas accepté.", es: 'No habría aceptado.', note: 'ne + auxiliar + pas + participio.' },
    interrogative: { fr: 'Auriez-vous accepté ?', es: '¿Habría aceptado?', note: 'Inversión con el auxiliar.' },
    mistakes: [
      { wrong: "Si j'aurais su, je serais venu.", right: "Si j'avais su, je serais venu.", why: 'Después de «si»: plus-que-parfait, no condicional.' },
      { wrong: "J'aurais venu", right: 'Je serais venu(e)', why: '«venir» se conjuga con «être» en los tiempos compuestos.' },
    ],
    compare: [{ with: 'conditionnel_present', text: 'Presente: «Si j’avais le temps, je voyagerais». Pasado: «Si j’avais eu le temps, j’aurais voyagé».', examples: [{ fr: "Si j'avais le temps, je voyagerais.", es: 'Si tuviera tiempo, viajaría.' }, { fr: "Si j'avais eu le temps, j'aurais voyagé.", es: 'Si hubiera tenido tiempo, habría viajado.' }] }],
    verbs: ['travailler', 'venir', 'réussir', 'partir'],
    diagrams: [{
      type: 'hypothesis', title: 'Hipótesis del pasado', caption: 'No ocurrió ni la condición ni el resultado.',
      rows: [{ condition: "Si j'avais su (plus-que-parfait)", result: "je serais venu (conditionnel passé)", meaning: 'No lo supe, así que no vine.' }],
    }],
    exercises: [
      { id: 'cpp-1', kind: 'conj', verb: 'venir', tense: 'conditionnel_passe', person: 2, gender: 'f', explain: '«venir» → être en condicional + participio concordado: elle serait venue.', concept: 'conditionnel.passe' },
      { id: 'cpp-2', kind: 'choice', prompt: "Si j'avais su, je ___ venu.", options: ['serais', 'suis', 'étais'], correct: 0, explain: 'Si + plus-que-parfait → conditionnel passé (serais venu).', concept: 'conditionnel.si' },
    ],
  },

  // ------------------------------------------------------------------------------------------ subjonctif présent
  {
    id: 'subjonctif_present', level: 'B1', priority: 'core', title: 'Subjonctif présent',
    definition: 'Modo de lo subjetivo: deseo, obligación, sentimiento, duda, finalidad. Va casi siempre después de «que».',
    spanish: 'Presente de subjuntivo (que hable, que venga).',
    uses: [
      { title: 'Deseos y voluntad', text: 'vouloir que, souhaiter que, préférer que.', example: { fr: 'Je veux que tu viennes.', es: 'Quiero que vengas.' } },
      { title: 'Obligación y necesidad', text: 'il faut que, il est nécessaire que.', example: { fr: 'Il faut que nous partions.', es: 'Hace falta que nos vayamos.' } },
      { title: 'Sentimientos', text: 'être content que, avoir peur que, regretter que.', example: { fr: 'Je suis content que tu sois là.', es: 'Me alegra que estés aquí.' } },
      { title: 'Duda y negación', text: 'douter que; ne pas penser que.', example: { fr: 'Je doute qu’il vienne.', es: 'Dudo que venga.' } },
      { title: 'Finalidad y construcciones impersonales', text: 'pour que, afin que; il est important que.', example: { fr: 'Il est important que tu apprennes.', es: 'Es importante que aprendas.' } },
      { title: 'Conjunciones que exigen subjuntivo', text: 'bien que, quoique, avant que, à condition que, jusqu’à ce que, sans que, pour que.', example: { fr: 'Bien qu’il soit fatigué, il travaille.', es: 'Aunque esté cansado, trabaja.' } },
    ],
    formula: 'que + raíz de «ils» del presente (sin -ent) + -e, -es, -e, -ions, -iez, -ent',
    root: [
      'Para je/tu/il/ils se parte de la 3.ª persona del plural del presente: ils parlent → parl- → que je parle; ils finissent → finiss- → que je finisse.',
      'Para nous y vous se usa la raíz del imparfait, es decir, de «nous»: que nous parlions, que vous finissiez (coinciden con el imparfait).',
      'Verbos con DOS raíces: prendre (prenn- / pren-): que je prenne, que nous prenions · venir (vienn- / ven-) · boire (boiv- / buv-) · voir (voi- / voy-) · recevoir (reçoiv- / recev-).',
      'Verbos con raíz totalmente irregular: être (sois…), avoir (aie…), aller (aille / allions), faire (fasse), savoir (sache), pouvoir (puisse), vouloir (veuille / voulions).',
    ],
    endings: ['-e', '-es', '-e', '-ions', '-iez', '-ent'],
    regular: ['parler', 'finir', 'vendre'],
    irregular: ['être', 'avoir', 'aller', 'faire', 'savoir', 'pouvoir', 'vouloir', 'prendre', 'boire', 'venir'],
    orthography: ['manger: que je mange, que nous mangions · commencer: que je commence, que nous commencions.', 'La regla de «ils» es una simplificación pedagógica útil; con los irregulares conviene aprender las formas.'],
    examples: [{ fr: "Il faut que tu finisses.", es: 'Hace falta que termines.' }, { fr: 'Je veux que vous soyez à l’heure.', es: 'Quiero que seáis puntuales.' }, { fr: "Pour qu'ils comprennent, parlez lentement.", es: 'Para que entiendan, hablad despacio.' }],
    negative: { fr: 'Je ne veux pas que tu partes.', es: 'No quiero que te vayas.', note: 'ne … pas en la oración principal; el subjuntivo se mantiene.' },
    interrogative: { fr: 'Veux-tu que je vienne ?', es: '¿Quieres que vaya?', note: 'La inversión va en la principal.' },
    mistakes: [
      { wrong: 'Je veux que tu viens', right: 'Je veux que tu viennes', why: 'Después de «vouloir que» hay que usar subjuntivo.' },
      { wrong: 'Je veux que je parte', right: 'Je veux partir', why: 'Con el MISMO sujeto se usa el infinitivo, no «que + subjuntivo».' },
      { wrong: 'Il faut que nous allons', right: 'Il faut que nous allions', why: '«aller» tiene subjuntivo propio: allions.' },
      { wrong: 'Je pense qu’il vienne', right: 'Je pense qu’il vient', why: '«penser que» afirmativo = certeza → indicativo. Con «ne pas penser que» sí subjuntivo.' },
    ],
    compare: [
      { with: 'present', text: 'Indicativo = hecho cierto; subjuntivo = deseo, duda o sentimiento sobre algo.', examples: [{ fr: 'Je sais qu’il vient.', es: 'Sé que viene.' }, { fr: 'Je veux qu’il vienne.', es: 'Quiero que venga.' }, { fr: 'Je pense qu’il est honnête.', es: 'Creo que es honrado.' }, { fr: 'Je ne pense pas qu’il soit honnête.', es: 'No creo que sea honrado.' }] },
    ],
    verbs: ['parler', 'finir', 'être', 'avoir', 'aller', 'faire', 'pouvoir', 'prendre', 'venir'],
    diagrams: [{
      type: 'hypothesis', title: 'Subjonctif: ¿cuándo?', caption: 'No es un tiempo con una posición en la línea temporal, sino un modo: depende de la actitud del hablante.',
      rows: [
        { condition: 'Certeza (savoir que, penser que)', result: 'indicatif', meaning: 'Je sais que tu viens.' },
        { condition: 'Deseo, orden, sentimiento, duda', result: 'subjonctif', meaning: 'Je veux que tu viennes.' },
        { condition: 'Mismo sujeto', result: 'infinitif', meaning: 'Je veux venir.' },
      ],
    }],
    exercises: [
      { id: 'sp-1', kind: 'conj', verb: 'finir', tense: 'subjonctif_present', person: 0, explain: 'ils finissent → finiss- + e → que je finisse.', concept: 'subjonctif.formation' },
      { id: 'sp-2', kind: 'conj', verb: 'aller', tense: 'subjonctif_present', person: 3, explain: '«aller» tiene dos raíces: aill- / all-. Nous → que nous allions.', concept: 'subjonctif.formation' },
      { id: 'sp-3', kind: 'conj', verb: 'prendre', tense: 'subjonctif_present', person: 0, explain: 'ils prennent → prenn- + e → que je prenne.', concept: 'subjonctif.formation' },
      { id: 'sp-4', kind: 'choice', prompt: 'Il faut que tu ___ à l’heure. (être)', options: ['es', 'sois', 'soit'], correct: 1, explain: '«être» en subjuntivo: que tu sois.', concept: 'subjonctif.formation' },
      { id: 'sp-5', kind: 'choice', prompt: 'Je pense qu’il ___ honnête.', options: ['est', 'soit', 'sera'], correct: 0, explain: '«penser que» afirmativo = certeza → indicativo.', concept: 'subjonctif.usage' },
      { id: 'sp-6', kind: 'choice', prompt: 'Je veux ___ chez moi.', options: ['rester', 'que je reste', 'que je restes'], correct: 0, explain: 'Mismo sujeto: infinitivo (vouloir + inf.).', concept: 'subjonctif.usage' },
    ],
  },

  // ------------------------------------------------------------------------------------------ subjonctif passé
  {
    id: 'subjonctif_passe', level: 'B2', priority: 'advanced', title: 'Subjonctif passé',
    definition: 'Subjuntivo compuesto: indica que la acción del subjuntivo está terminada ANTES que la de la oración principal.',
    spanish: 'Pretérito perfecto de subjuntivo (que haya hablado).',
    uses: [
      { title: 'Acción anterior a la principal', text: 'Con los mismos desencadenantes que el presente.', example: { fr: 'Je suis content que tu aies réussi.', es: 'Me alegra que hayas aprobado.' } },
      { title: 'Con conjunciones de tiempo', text: 'après que se usa con indicativo, pero avant que, jusqu’à ce que con subjuntivo.', example: { fr: 'Je partirai avant que tu sois arrivé.', es: 'Me iré antes de que hayas llegado.' } },
    ],
    formula: 'avoir o être en subjonctif présent + participe passé',
    root: ['Auxiliar en subjuntivo (aie, aies, ait, ayons, ayez, aient / sois, sois, soit, soyons, soyez, soient) + participio: que j’aie fini; qu’il soit parti.'],
    endings: ['que j’aie / tu aies / il ait / nous ayons / vous ayez / ils aient + participio', 'que je sois / tu sois / il soit / nous soyons / vous soyez / ils soient + participio'],
    regular: ['finir', 'parler'], irregular: ['partir', 'avoir'], orthography: ['Misma elección de auxiliar y concordancia que el passé composé.'],
    examples: [{ fr: 'Il est possible qu’elle soit partie.', es: 'Es posible que se haya ido.' }, { fr: 'Je regrette que tu n’aies pas pu venir.', es: 'Lamento que no hayas podido venir.' }],
    negative: { fr: "Je regrette que tu n'aies pas compris.", es: 'Lamento que no hayas entendido.', note: 'ne + auxiliar + pas + participio.' },
    interrogative: { fr: 'Est-il possible qu’il ait oublié ?', es: '¿Es posible que se haya olvidado?', note: 'La pregunta suele estar en la principal.' },
    mistakes: [{ wrong: "Je suis content que tu as réussi", right: "Je suis content que tu aies réussi", why: 'Tras un sentimiento se usa subjuntivo (aies), no indicativo (as).' }],
    compare: [{ with: 'subjonctif_present', text: 'Presente: simultáneo o posterior. Pasado: anterior a la principal.', examples: [{ fr: 'Je suis content que tu viennes.', es: 'Me alegra que vengas.' }, { fr: 'Je suis content que tu sois venu.', es: 'Me alegra que hayas venido.' }] }],
    verbs: ['finir', 'partir', 'avoir', 'être'],
    diagrams: [],
    exercises: [{ id: 'sa-1', kind: 'conj', verb: 'finir', tense: 'subjonctif_passe', person: 0, explain: 'aie (subjuntivo de avoir) + fini → que j’aie fini.', concept: 'subjonctif.passe' }],
  },

  // ------------------------------------------------------------------------------------------ impératif
  {
    id: 'imperatif', level: 'A2', priority: 'core', title: 'Impératif',
    definition: 'Sirve para dar órdenes, consejos, instrucciones e invitaciones. Solo tiene tres personas: tu, nous y vous.',
    spanish: 'Imperativo (¡habla! ¡hablemos! ¡hablad/hable!).',
    uses: [
      { title: 'Órdenes e instrucciones', text: 'Recetas, indicaciones, normas.', example: { fr: 'Ouvre la fenêtre, s’il te plaît.', es: 'Abre la ventana, por favor.' } },
      { title: 'Invitaciones (nous)', text: 'Proponer algo a un grupo en el que estás tú.', example: { fr: 'Allons au cinéma !', es: '¡Vamos al cine!' } },
      { title: 'Consejos', text: 'Aconsejar con claridad.', example: { fr: 'Prenez votre temps.', es: 'Tómese su tiempo.' } },
    ],
    formula: 'presente (tu, nous, vous) SIN pronombre sujeto',
    root: [
      'Se usa la forma del presente sin «tu / nous / vous»: tu parles → parle ; nous parlons → parlons ; vous parlez → parlez.',
      'En los verbos en -er (y ouvrir, offrir, aller) la forma de «tu» pierde la -s: Parle ! Ouvre ! Va !',
      'Cuatro verbos usan formas del subjuntivo: être (sois, soyons, soyez), avoir (aie, ayons, ayez), savoir (sache, sachons, sachez), vouloir (veuille, veuillons, veuillez).',
    ],
    endings: ['tu: presente de «tu» (sin -s en -er)', 'nous: presente de «nous»', 'vous: presente de «vous»'],
    regular: ['parler', 'finir', 'vendre'], irregular: ['être', 'avoir', 'aller', 'savoir', 'vouloir'],
    orthography: ['Delante de «y» y «en» la -s vuelve a aparecer por la pronunciación: Vas-y ! Parles-en !', 'Pronominales: afirmativo con el pronombre detrás y guion: Lève-toi ! Levons-nous ! Levez-vous ! Negativo: Ne te lève pas !'],
    examples: [{ fr: 'Finis tes devoirs !', es: '¡Termina los deberes!' }, { fr: 'Soyez à l’heure.', es: 'Sed puntuales.' }, { fr: 'Ne parlons pas fort.', es: 'No hablemos alto.' }],
    negative: { fr: 'Ne mange pas ça !', es: '¡No comas eso!', note: 'ne + verbo + pas; el pronombre reflexivo va entre «ne» y el verbo.' },
    interrogative: { fr: '—', es: 'El imperativo no se usa en preguntas.', note: 'Para preguntar se usa el presente.' },
    mistakes: [
      { wrong: 'Tu parles !', right: 'Parle !', why: 'En el imperativo se quita el pronombre y, en -er, la -s de «tu».' },
      { wrong: 'Sois-tu calme !', right: 'Sois calme !', why: 'No se usa pronombre sujeto en el imperativo.' },
      { wrong: 'Lève-te !', right: 'Lève-toi !', why: 'Con el imperativo afirmativo el pronombre es «toi», no «te».' },
    ],
    compare: [{ with: 'present', text: 'El presente describe; el imperativo ordena.', examples: [{ fr: 'Tu finis.', es: 'Terminas.' }, { fr: 'Finis !', es: '¡Termina!' }] }],
    verbs: ['parler', 'finir', 'être', 'avoir', 'aller', 'se lever'],
    diagrams: [],
    exercises: [
      { id: 'ip-1', kind: 'conj', verb: 'parler', tense: 'imperatif', person: 0, explain: 'tu parles → parle (se quita la -s en los verbos en -er).', concept: 'imperatif' },
      { id: 'ip-2', kind: 'conj', verb: 'être', tense: 'imperatif', person: 2, explain: '«être» toma el subjuntivo: soyez.', concept: 'imperatif' },
      { id: 'ip-3', kind: 'conj', verb: 'se lever', tense: 'imperatif', person: 0, explain: 'Afirmativo con verbo + guion + «toi».', concept: 'imperatif' },
    ],
  },

  // ------------------------------------------------------------------------------------------ passé récent
  {
    id: 'passe_recent', level: 'A2', priority: 'core', title: 'Passé récent',
    definition: 'Expresa una acción que acaba de ocurrir.',
    spanish: 'Perífrasis «acabar de + infinitivo» (acabo de llegar).',
    uses: [{ title: 'Pasado inmediato', text: 'Lo que ha ocurrido hace un momento.', example: { fr: "Je viens d'arriver.", es: 'Acabo de llegar.' } }],
    formula: 'venir en presente + de + infinitivo',
    root: ['Se conjuga «venir» (viens, viens, vient, venons, venez, viennent) y el verbo principal va en infinitivo con «de» (d’ delante de vocal).'],
    endings: ['No hay terminaciones nuevas: el infinitivo no cambia.'],
    regular: ['parler', 'finir'], irregular: ['venir'], orthography: ['de + vocal → d’: je viens d’arriver.'],
    examples: [{ fr: 'Il vient de partir.', es: 'Acaba de irse.' }, { fr: 'Nous venons de manger.', es: 'Acabamos de comer.' }],
    negative: { fr: 'Je ne viens pas de partir.', es: 'No acabo de irme.', note: 'ne … pas rodean a «venir». Es poco frecuente.' },
    interrogative: { fr: 'Viens-tu d’arriver ?', es: '¿Acabas de llegar?', note: 'Inversión con «venir».' },
    mistakes: [
      { wrong: 'Je viens arriver', right: "Je viens d'arriver", why: 'Hace falta «de» entre «venir» y el infinitivo.' },
      { wrong: 'Je suis venu de manger', right: 'Je viens de manger', why: 'Para «acabar de» se usa el presente de «venir».' },
    ],
    compare: [{ with: 'passe_compose', text: 'El passé récent subraya la inmediatez; el passé composé, el hecho terminado.', examples: [{ fr: 'Je viens de manger.', es: 'Acabo de comer.' }, { fr: "J'ai mangé.", es: 'He comido.' }] }],
    verbs: ['venir', 'arriver', 'partir'],
    diagrams: [{ type: 'timeline', title: 'Passé récent', caption: 'Muy cerca del momento actual, hacia atrás.', marks: [{ at: 0.4, label: 'je viens de manger', kind: 'point' }, { at: 0.5, label: 'maintenant', kind: 'now' }] }],
    exercises: [{ id: 'prc-1', kind: 'conj', verb: 'arriver', tense: 'passe_recent', person: 0, explain: 'venir + de (d’ ante vocal) + infinitivo.', concept: 'passe_recent' }],
  },
  // ------------------------------------------------------------------------------------------ passé simple
  {
    id: 'passe_simple', level: 'C1', priority: 'advanced', title: 'Passé simple',
    definition: 'Tiempo del pasado propio de la lengua escrita y literaria (novelas, cuentos, historia). Se lee mucho y se escribe poco: en la conversación se usa el passé composé.',
    spanish: 'Pretérito indefinido (habló, comió, vivió) en textos narrativos.',
    uses: [
      { title: 'Narración literaria e histórica', text: 'Hechos concretos y terminados contados desde la distancia.', example: { fr: 'Il ouvrit la porte et entra.', es: 'Abrió la puerta y entró.' } },
      { title: 'Cuentos y novelas', text: 'Se combina con el imparfait para el decorado (imparfait) y la acción (passé simple).', example: { fr: 'Il pleuvait quand elle arriva.', es: 'Llovía cuando llegó.' } },
    ],
    formula: 'raíz + terminaciones de uno de los cuatro grupos: -a / -i / -u / -in',
    root: [
      'Verbos en -er (y aller): raíz del infinitivo + -ai, -as, -a, -âmes, -âtes, -èrent → PARLER → je parlai, ils parlèrent.',
      'Verbos en -ir (finir, partir…) y en -re regulares (vendre): -is, -is, -it, -îmes, -îtes, -irent → je finis, il vendit.',
      'Muchos irregulares usan -us, -us, -ut, -ûmes, -ûtes, -urent: avoir (j’eus), être (je fus), pouvoir (je pus), vouloir (je voulus), savoir (je sus), croire (je crus), vivre (je vécus), connaître (je connus), boire (je bus), lire (je lus).',
      'Otros usan -is: prendre (je pris), mettre (je mis), faire (je fis), dire (je dis), voir (je vis), écrire (j’écrivis), conduire (je conduisis).',
      'Venir y tenir (y sus familias) usan -ins, -ins, -int, -înmes, -întes, -inrent: je vins, il tint.',
    ],
    endings: ['-er: -ai, -as, -a, -âmes, -âtes, -èrent', '-ir / -re: -is, -is, -it, -îmes, -îtes, -irent', 'irregulares en -u: -us, -us, -ut, -ûmes, -ûtes, -urent', 'venir/tenir: -ins, -ins, -int, -înmes, -întes, -inrent'],
    regular: ['parler', 'finir', 'vendre'],
    irregular: ['être', 'avoir', 'faire', 'venir', 'prendre', 'voir', 'pouvoir'],
    orthography: ['-ger: je mangeai, nous mangeâmes (con «e» delante de a/â), pero ils mangèrent (sin «e»).', '-cer: je commençai, nous commençâmes (con «ç»), pero ils commencèrent.'],
    examples: [
      { fr: 'Nous arrivâmes à minuit.', es: 'Llegamos a medianoche.' },
      { fr: 'Elle prit son manteau et sortit.', es: 'Cogió su abrigo y salió.' },
      { fr: 'Ils furent très surpris.', es: 'Se sorprendieron mucho.' },
    ],
    negative: { fr: 'Il ne répondit pas.', es: 'No respondió.', note: 'ne + verbo + pas, igual que en los demás tiempos.' },
    interrogative: { fr: 'Que fit-il ?', es: '¿Qué hizo?', note: 'Casi solo se encuentra en textos literarios; en el habla se usa el passé composé.' },
    mistakes: [
      { wrong: 'Hier, je parlai avec Marie (conversación)', right: "Hier, j'ai parlé avec Marie.", why: 'En la lengua hablada y en los textos cotidianos se usa el passé composé.' },
      { wrong: 'Il venit', right: 'Il vint', why: '«venir» usa -ins/-int: je vins, il vint.' },
      { wrong: 'Ils parlèrent / ils parlerent', right: 'Ils parlèrent', why: 'Hay que escribir la «è» abierta: parlèrent.' },
    ],
    compare: [
      { with: 'passe_compose', text: 'Mismo valor (hecho terminado), distinto registro: passé simple = escrito/literario; passé composé = hablado y cotidiano.', examples: [{ fr: 'Il ouvrit la porte.', es: 'Abrió la puerta (narración literaria).' }, { fr: 'Il a ouvert la porte.', es: 'Ha abierto / abrió la puerta (cotidiano).' }] },
      { with: 'imparfait', text: 'En un cuento, el imparfait da el contexto y el passé simple las acciones que hacen avanzar la historia.', examples: [{ fr: 'Il pleuvait quand elle arriva.', es: 'Llovía cuando llegó.' }] },
    ],
    verbs: ['parler', 'finir', 'être', 'avoir', 'venir', 'prendre'],
    diagrams: [{ type: 'timeline', title: 'Passé simple', caption: 'Un hecho cerrado en el pasado, sin conexión con el presente.', marks: [{ at: 0.3, label: 'il ouvrit la porte', kind: 'point' }, { at: 0.85, label: 'maintenant', kind: 'now' }] }],
    exercises: [
      { id: 'ps-1', kind: 'conj', verb: 'parler', tense: 'passe_simple', person: 5, explain: 'Verbo en -er: raíz + -èrent (3.ª plural) → ils parlèrent.', concept: 'passe_simple' },
      { id: 'ps-2', kind: 'conj', verb: 'venir', tense: 'passe_simple', person: 2, explain: '«venir» → -int en la 3.ª singular: il vint.', concept: 'passe_simple' },
      { id: 'ps-3', kind: 'conj', verb: 'être', tense: 'passe_simple', person: 3, explain: '«être» → fus, fus, fut, fûmes…: nous fûmes.', concept: 'passe_simple' },
      { id: 'ps-4', kind: 'choice', prompt: 'Il ___ la porte et entra. (ouvrir)', options: ['ouvrit', 'ouvra', 'ouvrait'], correct: 0, explain: '«ouvrir» tiene passé simple en -it (ouvrit); «ouvra» no existe y «ouvrait» es imparfait.', concept: 'passe_simple' },
    ],
  },

];

export const lessonById = (id: string): TenseLesson | undefined => TENSE_LESSONS.find((l) => l.id === id);

/** Lección a la que lleva un concepto de error (para «Ver explicación» en los ejercicios). */
export function lessonForConcept(concept: string): TenseLesson | undefined {
  const root = concept.split('.')[0];
  const map: Record<string, TenseId> = {
    present: 'present', imparfait: 'imparfait', passe_compose: 'passe_compose', plus_que_parfait: 'plus_que_parfait',
    futur_simple: 'futur_simple', futur: 'futur_proche', conditionnel: 'conditionnel_present', subjonctif: 'subjonctif_present',
    imperatif: 'imperatif', passe: 'passe_recent', verbes: 'passe_compose', futur_anterieur: 'futur_anterieur', passe_simple: 'passe_simple',
  };
  if (concept === 'conditionnel.passe') return lessonById('conditionnel_passe');
  if (concept === 'subjonctif.passe') return lessonById('subjonctif_passe');
  if (concept.startsWith('passe_recent')) return lessonById('passe_recent');
  const key = map[root];
  return key ? lessonById(key) : lessonById(root);
}
