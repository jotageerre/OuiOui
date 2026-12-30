// Cartes express · nivel B2 (contenido original de OuiOui). Bloques de SOLO AÑADIR (ver dsl.ts).
import { block } from './dsl.ts';

export const BLOCKS_B2 = [
  block('B2', 'famille', 'vocab.famille', 'fc', [
    'n:La custodia compartida|La garde alternée', 'n:La conciliación familiar|La conciliation vie familiale et professionnelle|L\'équilibre vie familiale vie professionnelle', 'n:La herencia|L\'héritage', 'n:La brecha generacional|Le fossé entre les générations|Le conflit de générations',
    'Mis padres no aprueban mi decisión|Mes parents n\'approuvent pas ma décision', 'Me crié con mis abuelos|J\'ai grandi chez mes grands-parents|J\'ai été élevé par mes grands-parents|J\'ai été élevée par mes grands-parents', 'Los jóvenes se independizan cada vez más tarde|Les jeunes quittent le foyer familial de plus en plus tard|Les jeunes s\'émancipent de plus en plus tard',
    'Tengo la suerte de contar con el apoyo de mi familia|J\'ai la chance de pouvoir compter sur le soutien de ma famille',
  ]),
  block('B2', 'alimentation', 'vocab.alimentation', 'ae', [
    'n:La dieta equilibrada|L\'alimentation équilibrée|Le régime équilibré', 'n:Los productos de temporada|Les produits de saison', 'n:Los alimentos ultraprocesados|Les aliments ultra-transformés', 'n:La comida rápida|La restauration rapide|Le fast-food',
    'Intento comer de forma más saludable|J\'essaie de manger plus sainement|J\'essaie de manger de façon plus saine', 'Prefiero los productos ecológicos aunque sean más caros|Je préfère les produits bio même s\'ils sont plus chers',
    'Se me ha quemado el arroz|J\'ai laissé brûler le riz|Mon riz a brûlé', 'Sustituyo el azúcar por miel|Je remplace le sucre par du miel',
  ]),
  block('B2', 'voyage', 'vocab.voyage', 'vc', [
    'n:El alojamiento|L\'hébergement|Le logement', 'n:El turismo sostenible|Le tourisme durable', 'n:La agencia de viajes|L\'agence de voyages', 'n:El itinerario|L\'itinéraire',
    'Si hubiera sabido que había huelga, habría cambiado de fecha|Si j\'avais su qu\'il y avait une grève, j\'aurais changé de date', 'Prefiero viajar fuera de temporada para evitar las aglomeraciones|Je préfère voyager hors saison pour éviter la foule',
    'Nos retuvieron en la aduana durante dos horas|On nous a retenus à la douane pendant deux heures|Nous avons été retenus à la douane pendant deux heures', 'Quisiera reclamar por la pérdida de mi equipaje|Je voudrais faire une réclamation pour la perte de mes bagages',
  ]),
  block('B2', 'transport', 'vocab.transport', 'tc', [
    'n:El carril bici|La piste cyclable', 'n:El coche compartido|Le covoiturage', 'n:La movilidad urbana|La mobilité urbaine', 'n:Las horas punta|Les heures de pointe',
    'Dejé el coche para ir en bicicleta|J\'ai abandonné la voiture pour aller à vélo', 'Hay que fomentar el transporte público|Il faut encourager les transports en commun|Il faut favoriser les transports publics', 'El tren habría llegado a tiempo sin la avería|Le train serait arrivé à l\'heure sans la panne',
  ]),
  block('B2', 'travail', 'vocab.travail', 'tc2', [
    'n:El reparto de las tareas domésticas|Le partage des tâches ménagères', 'n:La jornada reducida|Le temps de travail réduit|La réduction du temps de travail', 'n:El clima laboral|L\'ambiance de travail|Le climat social', 'n:El agotamiento profesional|L\'épuisement professionnel|Le burn-out',
    'n:El convenio colectivo|La convention collective', 'n:El periodo de prueba|La période d\'essai',
    'Me gustaría negociar mi sueldo|J\'aimerais négocier mon salaire|Je voudrais négocier mon salaire', 'Si me ofrecieran un horario flexible, aceptaría|Si on m\'offrait un horaire flexible, j\'accepterais',
    'Hay que evitar que los empleados se quemen|Il faut éviter que les employés ne s\'épuisent|Il faut éviter que les salariés fassent un burn-out', 'Llevo cinco años en la empresa|Je travaille dans l\'entreprise depuis cinq ans|Cela fait cinq ans que je travaille dans l\'entreprise',
    'Me han ofrecido un contrato indefinido|On m\'a proposé un contrat à durée indéterminée|On m\'a offert un CDI', 'El teletrabajo me permite ahorrar tiempo|Le télétravail me permet de gagner du temps',
  ]),
  block('B2', 'profession', 'vocab.profession', 'pc', [
    'n:La directora de recursos humanos|La directrice des ressources humaines|La DRH', 'n:El autónomo|Le travailleur indépendant|L\'auto-entrepreneur', 'n:La investigadora|La chercheuse', 'n:El contable|Le comptable', 'n:La gerente|La gérante',
    'n:El becario|Le stagiaire', 'La profesión más estresante es la de urgencias|Le métier le plus stressant est celui d\'urgentiste|La profession la plus stressante est celle d\'urgentiste', 'Es la mejor candidata del equipo|C\'est la meilleure candidate de l\'équipe',
    'Se dedica a la formación de adultos|Elle travaille dans la formation pour adultes|Il travaille dans la formation pour adultes',
  ]),
  block('B2', 'education', 'vocab.education', 'ec2', [
    'n:El fracaso escolar|L\'échec scolaire', 'n:La formación continua|La formation continue', 'n:La enseñanza a distancia|L\'enseignement à distance', 'n:Las competencias|Les compétences',
    'Hay que reforzar la educación en medios de comunicación|Il faut renforcer l\'éducation aux médias', 'Los alumnos que repiten curso necesitan más apoyo|Les élèves qui redoublent ont besoin de plus de soutien', 'Es importante que los niños aprendan a pensar por sí mismos|Il est important que les enfants apprennent à penser par eux-mêmes',
    'La escuela debería preparar mejor para el mundo laboral|L\'école devrait mieux préparer au monde du travail',
  ]),
  block('B2', 'universite', 'vocab.universite', 'uc', [
    'n:El máster|Le master', 'n:La tesis doctoral|La thèse', 'n:La matrícula|Les frais d\'inscription|L\'inscription', 'n:La prórroga|La prolongation|Le délai supplémentaire',
    'Me gustaría hacer un máster en el extranjero|J\'aimerais faire un master à l\'étranger', 'Si hubiera estudiado más, habría aprobado|Si j\'avais plus étudié, j\'aurais réussi|Si j\'avais davantage étudié, j\'aurais réussi', 'Es necesario que presentes el trabajo antes del plazo|Il faut que tu remettes le travail avant la date limite',
  ]),
  block('B2', 'logement', 'vocab.logement', 'lc', [
    'n:La fianza|La caution|Le dépôt de garantie', 'n:La hipoteca|Le prêt immobilier|L\'hypothèque', 'n:La comunidad de vecinos|La copropriété', 'n:La reforma|Les travaux|La rénovation',
    'Estamos pensando en comprar un piso|Nous pensons acheter un appartement', 'Tardaron un mes en terminar la reforma|Les travaux ont duré un mois|La rénovation a pris un mois', 'Si el casero no arregla la calefacción, reclamaré|Si le propriétaire ne répare pas le chauffage, je ferai une réclamation',
    'Los precios de la vivienda no paran de subir|Les prix de l\'immobilier ne cessent d\'augmenter|Les prix des logements ne cessent de monter',
  ]),
  block('B2', 'sante', 'vocab.sante', 'sc2', [
    'n:La seguridad social|La sécurité sociale', 'n:Las urgencias|Les urgences', 'n:El estrés|Le stress', 'n:La sanidad pública|Le système de santé public|La santé publique',
    'Hace falta que descanses más|Il faut que tu te reposes davantage|Il faut que tu te reposes plus', 'Si hubiera ido antes al médico, no habría empeorado|Si j\'étais allé plus tôt chez le médecin, cela n\'aurait pas empiré|Si j\'étais allée plus tôt chez le médecin, cela n\'aurait pas empiré',
    'Dudo que esta medicina sea eficaz|Je doute que ce médicament soit efficace', 'Las listas de espera son demasiado largas|Les listes d\'attente sont trop longues', 'Se recomienda dormir al menos siete horas|Il est recommandé de dormir au moins sept heures',
  ]),
  block('B2', 'technologie', 'vocab.technologie', 'tc3', [
    'n:La inteligencia artificial|L\'intelligence artificielle', 'n:La protección de datos|La protection des données', 'n:El tiempo de pantalla|Le temps d\'écran', 'n:La ciberseguridad|La cybersécurité', 'n:La brecha digital|La fracture numérique',
    'Me preocupa que usen mis datos personales|Cela m\'inquiète qu\'on utilise mes données personnelles|Je m\'inquiète qu\'on utilise mes données personnelles', 'La tecnología facilita la vida, pero crea dependencia|La technologie facilite la vie, mais elle crée une dépendance',
    'Es probable que el robot sustituya algunos empleos|Il est probable que le robot remplace certains emplois', 'Desconecté las notificaciones para concentrarme|J\'ai désactivé les notifications pour me concentrer',
  ]),
  block('B2', 'actualite', 'vocab.actualite', 'ac2', [
    'n:La rueda de prensa|La conférence de presse', 'n:La reforma de las pensiones|La réforme des retraites', 'n:El balance|Le bilan', 'n:La polémica|La polémique',
    'El presidente ha declarado que no dimitirá|Le président a déclaré qu\'il ne démissionnerait pas', 'Según fuentes cercanas, la reunión habría sido cancelada|Selon des sources proches du dossier, la réunion aurait été annulée', 'El debate sigue abierto|Le débat reste ouvert|Le débat est toujours ouvert',
    'Los sindicatos convocan una huelga general|Les syndicats appellent à une grève générale', 'Me parece importante contrastar la información|Je trouve important de recouper l\'information|Il me semble important de vérifier l\'information',
  ]),
  block('B2', 'medias', 'vocab.medias', 'mc', [
    'n:La manipulación informativa|La manipulation de l\'information', 'n:La noticia falsa|La fausse information|L\'infox', 'n:La fuente fiable|La source fiable', 'n:La burbuja de filtros|La bulle de filtres', 'n:El algoritmo|L\'algorithme', 'n:El periodismo de investigación|Le journalisme d\'investigation',
    'No todo lo que se publica en internet es cierto|Tout ce qui est publié sur Internet n\'est pas vrai', 'Hay que verificar la fuente antes de compartir|Il faut vérifier la source avant de partager', 'Los medios tradicionales pierden audiencia|Les médias traditionnels perdent de l\'audience',
    'Es posible que esta imagen esté manipulada|Il est possible que cette image soit manipulée|Cette image est peut-être manipulée', 'Los jóvenes se informan sobre todo por las redes sociales|Les jeunes s\'informent surtout par les réseaux sociaux',
  ]),
  block('B2', 'environnement', 'vocab.environnement', 'nc', [
    'n:El calentamiento global|Le réchauffement climatique', 'n:La huella de carbono|L\'empreinte carbone', 'n:La biodiversidad|La biodiversité', 'n:Los residuos|Les déchets', 'n:La sequía|La sécheresse',
    'Es urgente que reduzcamos las emisiones|Il est urgent que nous réduisions les émissions', 'Si no actuamos ahora, será demasiado tarde|Si nous n\'agissons pas maintenant, il sera trop tard', 'Cada vez hay más fenómenos meteorológicos extremos|Il y a de plus en plus de phénomènes météorologiques extrêmes',
    'Los paneles solares reducen la factura de la luz|Les panneaux solaires réduisent la facture d\'électricité', 'Aunque reciclemos, no es suficiente|Même si nous recyclons, cela ne suffit pas|Bien que nous recyclions, cela ne suffit pas',
  ]),
  block('B2', 'economie', 'vocab.economie', 'ec3', [
    'n:La inflación|L\'inflation', 'n:El desempleo|Le chômage', 'n:El poder adquisitivo|Le pouvoir d\'achat', 'n:La crisis económica|La crise économique', 'n:La deuda|La dette', 'n:El salario mínimo|Le salaire minimum|Le SMIC',
    'Los precios han subido un cinco por ciento|Les prix ont augmenté de cinq pour cent', 'Es probable que el desempleo baje el año próximo|Il est probable que le chômage baisse l\'année prochaine', 'Muchos hogares no pueden llegar a fin de mes|Beaucoup de ménages n\'arrivent pas à boucler leurs fins de mois',
    'La empresa ha registrado pérdidas|L\'entreprise a enregistré des pertes',
  ]),
  block('B2', 'societe', 'vocab.societe', 'sc3', [
    'n:La desigualdad|L\'inégalité', 'n:La integración|L\'intégration', 'n:El envejecimiento de la población|Le vieillissement de la population', 'n:La ciudadanía|La citoyenneté', 'n:El voluntariado|Le bénévolat',
    'Hay que luchar contra la discriminación|Il faut lutter contre la discrimination', 'Me parece injusto que no todos tengan las mismas oportunidades|Je trouve injuste que tout le monde n\'ait pas les mêmes chances', 'La participación en las elecciones ha disminuido|La participation aux élections a diminué|La participation électorale a baissé',
    'Las diferencias entre generaciones son cada vez más visibles|Les différences entre les générations sont de plus en plus visibles',
  ]),
  block('B2', 'emotions', 'vocab.emotions', 'ec4', [
    'Me sorprende que no haya venido|Cela me surprend qu\'il ne soit pas venu|Je suis surpris qu\'il ne soit pas venu', 'Lamento que no hayas podido asistir|Je regrette que tu n\'aies pas pu venir|Je suis désolé que tu n\'aies pas pu venir', 'Me da rabia que siempre lleguen tarde|Ça m\'énerve qu\'ils arrivent toujours en retard|Cela m\'agace qu\'ils arrivent toujours en retard',
    'Me siento aliviado|Je me sens soulagé|Je me sens soulagée', 'Tengo la sensación de que no me escuchan|J\'ai l\'impression qu\'on ne m\'écoute pas', 'Me da pena verte así|Ça me fait de la peine de te voir comme ça|Ça m\'attriste de te voir ainsi',
    'Estoy agotado emocionalmente|Je suis épuisé émotionnellement|Je suis émotionnellement épuisé', 'Me llena de orgullo ver tu progreso|Je suis fier de voir tes progrès|Je suis rempli de fierté de voir tes progrès',
  ]),
  block('B2', 'relations', 'vocab.relations', 'rc', [
    'n:La convivencia|La cohabitation|La vie en commun', 'n:El compromiso|L\'engagement|Le compromis', 'n:La ruptura|La rupture', 'n:La complicidad|La complicité',
    'Necesito que me digas la verdad|J\'ai besoin que tu me dises la vérité', 'Aunque pensemos distinto, nos respetamos|Même si nous pensons différemment, nous nous respectons|Bien que nous pensions différemment, nous nous respectons', 'Hemos perdido el contacto|Nous avons perdu contact|Nous avons perdu le contact',
    'No me fío de las apariencias|Je ne me fie pas aux apparences|Je me méfie des apparences', 'Antes de decidir, conviene hablar con todos|Avant de décider, il convient de parler à tout le monde',
  ]),
  block('B2', 'connecteurs', 'connecteurs.consequence', 'cc', [
    'Por consiguiente|Par conséquent|En conséquence', 'De ahí que|D\'où le fait que|De là le fait que', 'Así pues|Ainsi|Du coup', 'De modo que|Si bien que|De sorte que', 'Tan… que|Si… que|Tellement… que', 'Por esa razón|C\'est la raison pour laquelle|C\'est pour cette raison que',
    'Dado que|Étant donné que|Puisque|Vu que', 'Con tal de que|À condition que|Pourvu que', 'Sin embargo (más formal)|Toutefois|Néanmoins|Nonobstant', 'Por el contrario|Au contraire|En revanche', 'Cabe señalar que|Il convient de noter que|Notons que', 'En definitiva|En somme|Somme toute|En fin de compte',
    'Hizo tanto frío que cancelaron el partido|Il faisait si froid qu\'on a annulé le match|Il faisait tellement froid qu\'ils ont annulé le match', 'Había mucho tráfico, así que llegué tarde|Il y avait beaucoup de circulation, alors je suis arrivé en retard|Il y avait beaucoup de circulation, du coup je suis arrivé en retard',
  ]),
  block('B2', 'idiomes', 'idiomes.base', 'ic', [
    'Tomar el pelo a alguien|Se moquer de quelqu\'un|Faire marcher quelqu\'un', 'Ponerse en el lugar del otro|Se mettre à la place de l\'autre', 'No tener ni idea|Ne pas en avoir la moindre idée|Ne pas avoir la moindre idée', 'Costar caro|Coûter cher|Revenir cher',
    'Estar entre la espada y la pared|Être entre le marteau et l\'enclume|Être le dos au mur', 'A buen entendedor, pocas palabras bastan|À bon entendeur, salut', 'Más vale tarde que nunca|Mieux vaut tard que jamais', 'Dar la vuelta a la tortilla|Renverser la situation|Retourner la situation',
    'No hay mal que por bien no venga|À quelque chose malheur est bon', 'Quien algo quiere, algo le cuesta|On n\'a rien sans rien', 'Ir al grano|Aller droit au but|Aller à l\'essentiel',
  ]),
  block('B2', 'registre', 'registre.base', 'rc2', [
    'Le escribo para solicitar información (formal)|Je vous écris afin de solliciter des renseignements|Je vous écris pour demander des renseignements', 'Quedo a su disposición (formal)|Je reste à votre disposition|Je me tiens à votre disposition',
    'Adjunto mi currículum (formal)|Veuillez trouver ci-joint mon CV|Je joins mon CV|Vous trouverez ci-joint mon CV', 'Lamento comunicarle que… (formal)|J\'ai le regret de vous informer que', 'Me da igual (informal)|Ça m\'est égal|Peu importe|Je m\'en fiche',
    'Es genial (informal)|C\'est super|C\'est génial', 'Qué rollo (informal)|Quelle galère|Quelle barbe|Quel pensum', 'Tengo que irme pitando (informal)|Il faut que je file|Il faut que je me sauve',
  ]),
  block('B2', 'verbes', 'verbes.formes', 'vc2', [
    'Concordar|Convenir|Être d\'accord', 'Lograr|Parvenir à|Réussir à|Arriver à', 'Aprovechar|Profiter de|Tirer parti de', 'Enfrentarse a|Faire face à|Affronter', 'Tener en cuenta|Tenir compte de|Prendre en compte', 'Darse cuenta de|Se rendre compte de|Réaliser',
    'Acordarse de|Se souvenir de|Se rappeler', 'Dedicarse a|Se consacrer à|Se livrer à', 'Quejarse de|Se plaindre de', 'Atreverse a|Oser',
  ]),
  block('B2', 'grammaire', 'conditionnel.formation', 'gc', [
    'Nosotros hablaríamos|Nous parlerions', 'Vosotros podríais|Vous pourriez', 'Nosotros iríamos|Nous irions', 'Tú tendrías|Tu aurais', 'Nosotros seríamos|Nous serions', 'Vosotros haríais|Vous feriez', 'Él vendría|Il viendrait',
    'Yo habría ido|Je serais allé|Je serais allée', 'Tú habrías podido|Tu aurais pu', 'Nosotros habríamos terminado|Nous aurions fini|Nous aurions terminé', 'Nosotras habríamos ido|Nous serions allées|Nous serions allés',
    'Había terminado cuando llegó|J\'avais terminé quand il est arrivé|J\'avais fini quand il est arrivé', 'Ya habíamos cenado|Nous avions déjà dîné', 'Ella ya se había ido|Elle était déjà partie',
    'Es necesario que vengas|Il faut que tu viennes', 'Necesito que me ayudes|J\'ai besoin que tu m\'aides', 'Dudo que sea verdad|Je doute que ce soit vrai', 'Espero que tengas razón|J\'espère que tu as raison',
    'Para que lo entiendas|Pour que tu le comprennes', 'Antes de que llegues|Avant que tu n\'arrives|Avant que tu arrives',
  ]),
] as const;
