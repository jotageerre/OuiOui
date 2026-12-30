// À la une: actividades de comprensión escrita sobre actualidad y sociedad.
// Los TEXTOS son educativos y ORIGINALES de OuiOui: no son artículos de prensa ni noticias reales, no tienen fuente
// periodística y se rotulan como tales en la pantalla. Cuando una actividad se base en una noticia real, deberá
// identificar fuente, fecha y enlace (`realSource`), y hoy ninguna lo hace.
// No hay actividades de comprensión oral con preguntas: no se generan preguntas sobre audios que no se han podido verificar
// (ver la «Écoute guidée» genérica, que no pregunta sobre ningún audio concreto).
import type { Level } from '../lib/types';
import { READING_A2 } from './reading/a2.ts';
import { READING_B1 } from './reading/b1.ts';
import { READING_B2 } from './reading/b2.ts';
import { READING_C1 } from './reading/c1.ts';

export type ReadingQuestion =
  | { id: string; kind: 'mcq' | 'main'; q_fr: string; q_es: string; options: string[]; correct: number; explain: string }
  | { id: string; kind: 'tf'; statement_fr: string; statement_es: string; correct: boolean; explain: string };

export interface ReadingActivity {
  id: string;
  level: Level;
  topic: string;
  title_fr: string;
  title_es: string;
  text_fr: string;
  vocab: { fr: string; es: string }[];
  questions: ReadingQuestion[];
  summary_prompt_fr: string;
  /** Actividad de opinión (Expresión libre) que continúa la lectura. */
  opinion_id: string;
  /** Solo si la actividad parte de una noticia real. Hoy: ninguna. */
  realSource?: { name: string; date: string; url: string };
}

const READING_BASE: readonly ReadingActivity[] = [
  {
    id: 'rd-a2-journal', level: 'A2', topic: 'medias', title_fr: 'Comment Léa s’informe', title_es: 'Cómo se informa Léa',
    text_fr: 'Léa a vingt-deux ans. Le matin, elle ne lit pas le journal en papier. Elle regarde les informations sur son téléphone dans le bus. Le soir, elle écoute la radio avec sa mère. Léa trouve les nouvelles sur Internet très rapides, mais elle pense que les journaux sont plus complets. Le dimanche, elle achète un magazine et elle le lit tranquillement au café.',
    vocab: [{ fr: 'les informations', es: 'las noticias' }, { fr: 'un journal', es: 'un periódico' }, { fr: 'complet', es: 'completo' }, { fr: 'tranquillement', es: 'con calma' }],
    questions: [
      { id: 'q1', kind: 'mcq', q_fr: 'Où Léa regarde-t-elle les informations le matin ?', q_es: '¿Dónde mira Léa las noticias por la mañana?', options: ['Dans le bus, sur son téléphone', 'Au café, dans un magazine', 'À la maison, à la radio'], correct: 0, explain: 'El texto dice: «Elle regarde les informations sur son téléphone dans le bus».' },
      { id: 'q2', kind: 'tf', statement_fr: 'Léa lit le journal en papier le matin.', statement_es: 'Léa lee el periódico en papel por la mañana.', correct: false, explain: 'Al contrario: «Le matin, elle ne lit pas le journal en papier».' },
      { id: 'q3', kind: 'tf', statement_fr: 'Le dimanche, Léa lit un magazine au café.', statement_es: 'El domingo, Léa lee una revista en el café.', correct: true, explain: '«Le dimanche, elle achète un magazine et elle le lit tranquillement au café».' },
      { id: 'q4', kind: 'main', q_fr: 'Quelle est l’idée principale ?', q_es: '¿Cuál es la idea principal?', options: ['Léa s’informe de plusieurs façons', 'Léa déteste les journaux', 'Léa travaille à la radio'], correct: 0, explain: 'Usa el móvil, la radio y las revistas: varias formas de informarse.' },
    ],
    summary_prompt_fr: 'Résume le texte en deux phrases.', opinion_id: 'op-a2-journal',
  },
  {
    id: 'rd-b1-quatrejours', level: 'B1', topic: 'travail', title_fr: 'Une semaine de quatre jours ?', title_es: '¿Una semana de cuatro días?',
    text_fr: 'Imaginons une petite entreprise qui décide de tester la semaine de quatre jours. Les employés travaillent du lundi au jeudi, avec des journées un peu plus longues, et ils gardent leur salaire. Après six mois, la directrice constate que les salariés sont moins fatigués et plus motivés. Cependant, certains clients trouvent difficile de joindre l’équipe le vendredi. Si l’entreprise avait moins de clients, le problème serait plus simple. Certains employés demandent d’étudier cette expérience avec prudence : ce qui fonctionne dans un secteur ne marche pas forcément dans un autre.',
    vocab: [{ fr: 'un salarié', es: 'un asalariado' }, { fr: 'motivé', es: 'motivado' }, { fr: 'joindre', es: 'contactar' }, { fr: 'avec prudence', es: 'con prudencia' }],
    questions: [
      { id: 'q1', kind: 'mcq', q_fr: 'Que gardent les employés pendant le test ?', q_es: '¿Qué conservan los empleados durante la prueba?', options: ['Leur salaire', 'Leurs vacances d’été', 'Leur ancien horaire'], correct: 0, explain: '«…et ils gardent leur salaire».' },
      { id: 'q2', kind: 'tf', statement_fr: 'Après six mois, les salariés sont plus fatigués.', statement_es: 'Tras seis meses, los asalariados están más cansados.', correct: false, explain: 'La directora constata que están «moins fatigués et plus motivés».' },
      { id: 'q3', kind: 'tf', statement_fr: 'Le vendredi, certains clients ont du mal à joindre l’équipe.', statement_es: 'El viernes, a algunos clientes les cuesta contactar con el equipo.', correct: true, explain: '«certains clients trouvent difficile de joindre l’équipe le vendredi».' },
      { id: 'q4', kind: 'main', q_fr: 'Quelle phrase résume le mieux le texte ?', q_es: '¿Qué frase resume mejor el texto?', options: ['Le test a des avantages, mais il pose aussi des difficultés', 'La semaine de quatre jours est interdite', 'Les clients préfèrent travailler le vendredi'], correct: 0, explain: 'Hay ventajas (menos cansancio) e inconvenientes (clientes el viernes).' },
      { id: 'q5', kind: 'mcq', q_fr: 'Dans la phrase « Si l’entreprise avait moins de clients, le problème serait plus simple », que remarque-t-on ?', q_es: 'En la frase «Si l’entreprise avait moins de clients, le problème serait plus simple», ¿qué se observa?', options: ['Si + imparfait → conditionnel présent', 'Si + conditionnel → imparfait', 'Si + futur → futur'], correct: 0, explain: 'Hipótesis irreal: si + imparfait (avait) → conditionnel présent (serait). Nunca conditionnel después de «si».' },
    ],
    summary_prompt_fr: 'Résume en trois phrases les avantages et les difficultés de ce test.', opinion_id: 'op-b1-quatrejours',
  },
  {
    id: 'rd-b1-fil', level: 'B1', topic: 'reseaux', title_fr: 'Le fil d’actualité', title_es: 'El feed de noticias',
    text_fr: 'Le fil d’actualité d’un réseau social n’affiche pas les informations dans l’ordre. Un algorithme choisit les contenus qui retiendront le plus longtemps l’attention de l’utilisateur. Ainsi, une personne peut voir surtout des messages qui confirment ses opinions. De plus, un titre choquant est souvent partagé avant même d’être lu. C’est pourquoi les spécialistes de l’éducation aux médias conseillent de comparer plusieurs sources et de regarder qui a publié l’information et à quelle date.',
    vocab: [{ fr: 'un fil d’actualité', es: 'un feed de noticias' }, { fr: 'un algorithme', es: 'un algoritmo' }, { fr: 'choquant', es: 'impactante' }, { fr: 'une source', es: 'una fuente' }],
    questions: [
      { id: 'q1', kind: 'mcq', q_fr: 'Qu’est-ce qui choisit les contenus du fil ?', q_es: '¿Qué elige los contenidos del feed?', options: ['Un algorithme', 'Un journaliste', 'L’utilisateur uniquement'], correct: 0, explain: '«Un algorithme choisit les contenus…».' },
      { id: 'q2', kind: 'tf', statement_fr: 'Les informations s’affichent toujours dans l’ordre chronologique.', statement_es: 'Las noticias siempre se muestran en orden cronológico.', correct: false, explain: 'El texto empieza diciendo que el feed «n’affiche pas les informations dans l’ordre».' },
      { id: 'q3', kind: 'tf', statement_fr: 'Il est conseillé de vérifier l’auteur et la date d’une information.', statement_es: 'Se aconseja comprobar el autor y la fecha de una información.', correct: true, explain: '«…regarder qui a publié l’information et à quelle date».' },
      { id: 'q4', kind: 'main', q_fr: 'Quelle est l’idée principale ?', q_es: '¿Cuál es la idea principal?', options: ['Il faut garder un esprit critique face au fil d’actualité', 'Les réseaux sociaux sont interdits', 'Les titres choquants sont toujours vrais'], correct: 0, explain: 'El texto pide comparar fuentes y verificar antes de compartir.' },
    ],
    summary_prompt_fr: 'Explique en deux phrases pourquoi il faut comparer plusieurs sources.', opinion_id: 'op-b1-reseaux',
  },
  {
    id: 'rd-b2-verifier', level: 'B2', topic: 'desinformation', title_fr: 'Vérifier avant de partager', title_es: 'Verificar antes de compartir',
    text_fr: 'Une fausse information se propage souvent plus vite qu’un démenti, car elle suscite des émotions fortes : peur, colère ou indignation. Pour ne pas la relayer par erreur, il est utile de se poser quelques questions. Qui est l’auteur du message ? D’où provient l’image ? Une recherche inversée permet parfois de retrouver sa date réelle. Enfin, si aucun média sérieux ne mentionne l’événement, il faut se méfier. Cela dit, vérifier prend du temps, et peu d’utilisateurs le font systématiquement. Il serait donc préférable que l’école apprenne ces réflexes dès le collège.',
    vocab: [{ fr: 'un démenti', es: 'un desmentido' }, { fr: 'susciter', es: 'suscitar' }, { fr: 'relayer', es: 'difundir / reenviar' }, { fr: 'se méfier', es: 'desconfiar' }],
    questions: [
      { id: 'q1', kind: 'mcq', q_fr: 'Pourquoi une fausse information circule-t-elle vite ?', q_es: '¿Por qué circula rápido una noticia falsa?', options: ['Elle provoque des émotions fortes', 'Elle est toujours très longue', 'Elle est publiée par les médias sérieux'], correct: 0, explain: '«…car elle suscite des émotions fortes».' },
      { id: 'q2', kind: 'tf', statement_fr: 'Une recherche inversée peut aider à retrouver la date réelle d’une image.', statement_es: 'Una búsqueda inversa puede ayudar a encontrar la fecha real de una imagen.', correct: true, explain: '«Une recherche inversée permet parfois de retrouver sa date réelle».' },
      { id: 'q3', kind: 'tf', statement_fr: 'Selon le texte, la plupart des utilisateurs vérifient systématiquement les informations.', statement_es: 'Según el texto, la mayoría de los usuarios verifican sistemáticamente la información.', correct: false, explain: 'Dice lo contrario: «peu d’utilisateurs le font systématiquement».' },
      { id: 'q4', kind: 'main', q_fr: 'Quelle est la proposition finale du texte ?', q_es: '¿Cuál es la propuesta final del texto?', options: ['Enseigner ces réflexes à l’école dès le collège', 'Interdire les réseaux sociaux', 'Supprimer les démentis'], correct: 0, explain: 'Termina con «Il serait donc préférable que l’école apprenne ces réflexes dès le collège» (conditionnel + subjonctif).' },
      { id: 'q5', kind: 'mcq', q_fr: 'Quel connecteur introduit une nuance (« Cela dit, vérifier prend du temps ») ?', q_es: '¿Qué conector introduce un matiz («Cela dit…»)?', options: ['Cela dit', 'Donc', 'Ainsi'], correct: 0, explain: '«Cela dit» matiza o limita lo dicho antes (concesión). «Donc» y «ainsi» expresan consecuencia.' },
    ],
    summary_prompt_fr: 'Résume en quatre phrases les conseils du texte pour vérifier une information.', opinion_id: 'op-b2-fausses-infos',
  },
  {
    id: 'rd-b2-ia-ecole', level: 'B2', topic: 'ia', title_fr: 'L’IA à l’école', title_es: 'La IA en la escuela',
    text_fr: 'Dans certaines classes, des élèves utilisent des assistants d’intelligence artificielle pour réviser. Ces outils peuvent expliquer une notion de plusieurs façons et s’adapter au rythme de chacun. Cependant, ils comportent aussi des risques : un élève pourrait copier une réponse sans la comprendre, et les erreurs de l’outil sont parfois présentées avec beaucoup d’assurance. Les enseignants soulignent donc qu’il faut apprendre à poser de bonnes questions et à vérifier les réponses. Si l’on utilise l’IA comme un partenaire d’entraînement plutôt que comme une solution toute faite, elle pourrait devenir un véritable soutien.',
    vocab: [{ fr: 'réviser', es: 'repasar' }, { fr: 'un rythme', es: 'un ritmo' }, { fr: 'une assurance', es: 'una seguridad (al hablar)' }, { fr: 'un soutien', es: 'un apoyo' }],
    questions: [
      { id: 'q1', kind: 'mcq', q_fr: 'Quel est un avantage cité ?', q_es: '¿Qué ventaja se cita?', options: ['S’adapter au rythme de chacun', 'Remplacer les professeurs', 'Corriger tous les examens'], correct: 0, explain: '«…s’adapter au rythme de chacun».' },
      { id: 'q2', kind: 'tf', statement_fr: 'Les erreurs de l’outil sont toujours signalées clairement.', statement_es: 'Los errores de la herramienta siempre se señalan claramente.', correct: false, explain: 'El texto dice que a veces se presentan «avec beaucoup d’assurance».' },
      { id: 'q3', kind: 'mcq', q_fr: 'Que recommandent les enseignants ?', q_es: '¿Qué recomiendan los profesores?', options: ['Poser de bonnes questions et vérifier les réponses', 'Ne jamais utiliser ces outils', 'Copier les réponses rapidement'], correct: 0, explain: '«…apprendre à poser de bonnes questions et à vérifier les réponses».' },
      { id: 'q4', kind: 'main', q_fr: 'Quelle est l’idée principale ?', q_es: '¿Cuál es la idea principal?', options: ['L’IA peut aider si elle est utilisée avec esprit critique', 'L’IA est dangereuse en toutes circonstances', 'Les élèves n’ont plus besoin d’apprendre'], correct: 0, explain: 'Se presenta como apoyo si se usa como compañero de entrenamiento y con verificación.' },
    ],
    summary_prompt_fr: 'Présente en quatre phrases les avantages et les risques de l’IA à l’école.', opinion_id: 'op-b2-ia-education',
  },
  {
    id: 'rd-c1-infobesite', level: 'C1', topic: 'infobesite', title_fr: 'Trop d’informations ?', title_es: '¿Demasiada información?',
    text_fr: 'Jamais l’information n’a été aussi accessible, et pourtant beaucoup de personnes avouent se sentir dépassées. On parle d’infobésité pour décrire cette surabondance de messages, d’alertes et de flux continus qui finit par nuire à la compréhension. Bien que chacun puisse consulter des dizaines de sources en quelques minutes, rares sont ceux qui prennent le temps de hiérarchiser ce qu’ils lisent. Il en résulte une impression de savoir sans véritable maîtrise. Certains plaident pour des temps de déconnexion, d’autres pour une meilleure éducation aux médias. Quelle que soit la solution retenue, il semble indispensable que les médias traditionnels comme les plateformes assument leur part de responsabilité dans la manière dont l’information est présentée.',
    vocab: [{ fr: 'l’infobésité', es: 'la infoxicación' }, { fr: 'hiérarchiser', es: 'jerarquizar' }, { fr: 'plaider pour', es: 'abogar por' }, { fr: 'assumer', es: 'asumir' }],
    questions: [
      { id: 'q1', kind: 'mcq', q_fr: 'Que désigne le mot « infobésité » dans le texte ?', q_es: '¿Qué designa «infobésité» en el texto?', options: ['La surabondance de messages et d’alertes', 'Le manque d’informations', 'Un journal gratuit'], correct: 0, explain: 'Se define como la «surabondance de messages, d’alertes et de flux continus».' },
      { id: 'q2', kind: 'tf', statement_fr: 'Selon le texte, la plupart des gens hiérarchisent soigneusement ce qu’ils lisent.', statement_es: 'Según el texto, la mayoría hierarchiza con cuidado lo que lee.', correct: false, explain: '«rares sont ceux qui prennent le temps de hiérarchiser».' },
      { id: 'q3', kind: 'mcq', q_fr: 'Quelles solutions sont évoquées ?', q_es: '¿Qué soluciones se mencionan?', options: ['Des temps de déconnexion et une éducation aux médias', 'L’interdiction d’Internet', 'Plus d’alertes sur les téléphones'], correct: 0, explain: '«Certains plaident pour des temps de déconnexion, d’autres pour une meilleure éducation aux médias».' },
      { id: 'q4', kind: 'main', q_fr: 'Quel est l’argument final de l’auteur ?', q_es: '¿Cuál es el argumento final del autor?', options: ['Médias et plateformes doivent assumer leur responsabilité', 'Seuls les lecteurs sont responsables', 'Les médias traditionnels doivent disparaître'], correct: 0, explain: 'Cierra con «il semble indispensable que… assument leur part de responsabilité» (subjonctif).' },
      { id: 'q5', kind: 'mcq', q_fr: 'Quelle structure exprime une concession dans « Bien que chacun puisse consulter… » ?', q_es: '¿Qué estructura expresa concesión en «Bien que chacun puisse consulter…»?', options: ['Bien que + subjonctif', 'Parce que + indicatif', 'Donc + conditionnel'], correct: 0, explain: '«Bien que» exige subjuntivo (puisse) y expresa concesión (aunque).' },
    ],
    summary_prompt_fr: 'Rédige un résumé de cinq lignes en reformulant les arguments avec tes propres mots.', opinion_id: 'op-c1-infobesite',
  },
];

export const readingById = (id: string): ReadingActivity | undefined => READING.find((r) => r.id === id);

/** 6 lecturas iniciales + 34 nuevas = 40 (10 por nivel). */
export const READING: readonly ReadingActivity[] = [...READING_BASE, ...READING_A2, ...READING_B1, ...READING_B2, ...READING_C1];

/** Experiencia guiada para audios EXTERNOS: no hace preguntas sobre ningún audio concreto. */
export const GUIDED_LISTENING = [
  { id: 'before', es: 'Antes de escuchar: elige un fragmento corto (3–5 minutos) y anota el tema si lo conoces.' },
  { id: 'first', es: 'Primera escucha: solo el tema general. No pares el audio.' },
  { id: 'second', es: 'Segunda escucha: cifras, nombres y palabras repetidas. Anótalas.' },
  { id: 'third', es: 'Tercera escucha: cuenta en voz alta, en francés, la idea de cada noticia o parte.' },
  { id: 'after', es: 'Después: busca las palabras que no entendiste y úsalas en una frase (Cartes express te ayuda a fijarlas).' },
] as const;
