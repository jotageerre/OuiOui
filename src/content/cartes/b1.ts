// Cartes express · nivel B1 (contenido original de OuiOui). Bloques de SOLO AÑADIR (ver dsl.ts).
import { block } from './dsl.ts';

export const BLOCKS_B1 = [
  block('B1', 'famille', 'vocab.famille', 'fb', [
    'n:El cuñado|Le beau-frère', 'n:La suegra|La belle-mère', 'n:Los sobrinos|Les neveux et nièces|Les neveux', 'n:La pareja de hecho|Le conjoint|La conjointe', 'n:Los gemelos|Les jumeaux',
    'Mis padres se divorciaron cuando yo era pequeño|Mes parents ont divorcé quand j\'étais petit|Mes parents ont divorcé quand j\'étais petite',
    'Me parezco mucho a mi padre|Je ressemble beaucoup à mon père', 'Cuido de mis abuelos los fines de semana|Je m\'occupe de mes grands-parents le week-end',
    'Mi hermano mayor se acaba de casar|Mon grand frère vient de se marier', 'Somos una familia numerosa|Nous sommes une famille nombreuse',
  ]),
  block('B1', 'alimentation', 'vocab.alimentation', 'ab', [
    'n:Los ingredientes|Les ingrédients', 'n:La receta|La recette', 'n:El plato del día|Le plat du jour', 'n:La carta del restaurante|Le menu|La carte des plats', 'n:El postre|Le dessert', 'n:Las verduras|Les légumes',
    'Soy vegetariano|Je suis végétarien|Je suis végétarienne', 'Soy alérgico a los frutos secos|Je suis allergique aux fruits à coque|Je suis allergique aux noix',
    'Prefiero cocinar en casa a comer fuera|Je préfère cuisiner à la maison plutôt que manger au restaurant', 'Pelo las patatas y las corto en rodajas|J\'épluche les pommes de terre et je les coupe en rondelles',
    '¿Qué nos recomienda?|Qu\'est-ce que vous nous conseillez ?|Que nous recommandez-vous ?', 'Para mí, el plato del día|Pour moi, le plat du jour',
    'La comida estaba deliciosa|Le repas était délicieux', 'Está un poco salado|C\'est un peu salé',
  ]),
  block('B1', 'voyage', 'vocab.voyage', 'vg', [
    'n:La escala|L\'escale', 'n:El equipaje de mano|Le bagage à main', 'n:La tarjeta de embarque|La carte d\'embarquement', 'n:El retraso|Le retard', 'n:La aduana|La douane', 'n:El albergue|L\'auberge de jeunesse|L\'auberge',
    'Mi vuelo ha sido cancelado|Mon vol a été annulé', 'He perdido la maleta|J\'ai perdu ma valise', 'Quisiera cambiar mi reserva|Je voudrais modifier ma réservation|Je voudrais changer ma réservation',
    'El tren llevaba una hora de retraso|Le train avait une heure de retard', 'Nos alojamos en un pequeño hotel|Nous avons logé dans un petit hôtel|Nous étions dans un petit hôtel', '¿Hay descuento para estudiantes?|Il y a une réduction pour les étudiants ?',
    'Hicimos una excursión por la montaña|Nous avons fait une randonnée en montagne|Nous avons fait une excursion en montagne',
  ]),
  block('B1', 'transport', 'vocab.transport', 'tb', [
    'n:El carné de conducir|Le permis de conduire', 'n:El atasco|L\'embouteillage|Les bouchons', 'n:El abono de transporte|L\'abonnement de transport|Le titre de transport', 'n:La gasolinera|La station-service',
    'Se me ha averiado el coche|Ma voiture est tombée en panne', 'Hay huelga de transportes|Il y a une grève des transports', 'Tengo que hacer transbordo|Je dois changer de ligne|Je dois faire une correspondance',
    'Llego tarde por culpa del tráfico|Je suis en retard à cause de la circulation|Je suis en retard à cause des embouteillages', 'Prefiero ir en bicicleta|Je préfère y aller à vélo|Je préfère aller à vélo',
  ]),
  block('B1', 'travail', 'vocab.travail', 'tx', [
    'n:La nómina|La fiche de paie', 'n:Las vacaciones pagadas|Les congés payés', 'n:La entrevista de trabajo|L\'entretien d\'embauche', 'n:El compañero de trabajo|Le collègue', 'n:El ascenso|La promotion',
    'He solicitado un puesto de contable|J\'ai postulé pour un poste de comptable|J\'ai posé ma candidature à un poste de comptable', 'Trabajo a tiempo parcial|Je travaille à temps partiel',
    'Tengo una reunión a las diez|J\'ai une réunion à dix heures', 'Mi contrato termina en diciembre|Mon contrat se termine en décembre|Mon contrat finit en décembre', 'Estoy de baja por enfermedad|Je suis en arrêt maladie',
    'Me gustaría un horario más flexible|J\'aimerais un horaire plus flexible|Je voudrais un horaire plus flexible',
  ]),
  block('B1', 'profession', 'vocab.profession', 'pg', [
    'n:La arquitecta|L\'architecte', 'n:El periodista|Le journaliste', 'n:El fontanero|Le plombier', 'n:El electricista|L\'électricien', 'n:La informática|L\'informaticienne', 'n:El funcionario|Le fonctionnaire',
    'n:El peluquero|Le coiffeur', 'n:La veterinaria|La vétérinaire',
    'Mi madre es la mejor médica del hospital|Ma mère est la meilleure médecin de l\'hôpital', 'Quiero ser traductor|Je veux devenir traducteur|Je veux être traducteur',
  ]),
  block('B1', 'education', 'vocab.education', 'eb', [
    'n:El instituto|Le lycée', 'n:La beca|La bourse', 'n:La asignatura|La matière', 'n:Las notas|Les notes', 'n:El título|Le diplôme',
    'Repaso para el examen de francés|Je révise pour l\'examen de français', 'He sacado una buena nota|J\'ai eu une bonne note', 'Me he matriculado en un curso de inglés|Je me suis inscrit à un cours d\'anglais|Je me suis inscrite à un cours d\'anglais',
    'Aprobé el examen a la primera|J\'ai réussi l\'examen du premier coup|J\'ai réussi l\'examen à la première tentative', 'El profesor nos ha puesto muchos deberes|Le professeur nous a donné beaucoup de devoirs',
  ]),
  block('B1', 'universite', 'vocab.universite', 'ub', [
    'n:La carrera|Les études|La filière', 'n:El campus|Le campus', 'n:El trabajo de fin de grado|Le mémoire', 'n:La facultad|La faculté',
    'Estudio derecho en la universidad|J\'étudie le droit à l\'université', 'Estoy haciendo un intercambio en Francia|Je fais un échange en France|Je suis en échange universitaire en France',
    'Tengo que entregar el trabajo el viernes|Je dois rendre mon travail vendredi|Je dois rendre le devoir vendredi', 'Me gradúo el año que viene|Je serai diplômé l\'année prochaine|J\'aurai mon diplôme l\'année prochaine',
  ]),
  block('B1', 'logement', 'vocab.logement', 'lb', [
    'n:El alquiler|Le loyer', 'n:El propietario|Le propriétaire', 'n:El inquilino|Le locataire', 'n:Los gastos|Les charges', 'n:El contrato de alquiler|Le bail', 'n:El ascensor|L\'ascenseur',
    'Busco un piso para alquilar|Je cherche un appartement à louer', 'El alquiler incluye los gastos|Le loyer comprend les charges', 'Nos hemos mudado a un barrio tranquilo|Nous avons déménagé dans un quartier calme',
    'Tengo que arreglar el grifo de la cocina|Je dois réparer le robinet de la cuisine', 'Vivo en un cuarto piso sin ascensor|J\'habite au quatrième étage sans ascenseur',
  ]),
  block('B1', 'sante', 'vocab.sante', 'sb', [
    'n:La receta médica|L\'ordonnance', 'n:El seguro médico|L\'assurance maladie|La mutuelle', 'n:La cita médica|Le rendez-vous médical|Le rendez-vous chez le médecin', 'n:La alergia|L\'allergie', 'n:El resfriado|Le rhume',
    'Pido cita con el médico|Je prends rendez-vous chez le médecin', 'Llevo tres días con tos|Je tousse depuis trois jours|Ça fait trois jours que je tousse', 'El médico me ha recetado antibióticos|Le médecin m\'a prescrit des antibiotiques',
    'Tengo que guardar reposo|Je dois me reposer|Je dois rester au repos', 'Me he torcido el tobillo|Je me suis foulé la cheville', 'Hago deporte para mantenerme en forma|Je fais du sport pour rester en forme',
  ]),
  block('B1', 'vetements', 'vocab.vetements', 'vv', [
    'n:La chaqueta|La veste', 'n:Las botas|Les bottes', 'n:El bolso|Le sac à main|Le sac', 'n:La bufanda|L\'écharpe', 'n:Los guantes|Les gants',
    'Esta camisa me queda grande|Cette chemise est trop grande pour moi|Cette chemise me va trop grande', 'Voy a devolver estos zapatos|Je vais rendre ces chaussures', 'Está de rebajas|C\'est en solde|C\'est soldé',
    'Siempre me visto de manera cómoda|Je m\'habille toujours de façon confortable|Je m\'habille toujours confortablement',
  ]),
  block('B1', 'meteo', 'vocab.meteo', 'mb', [
    'n:La tormenta|L\'orage', 'n:La niebla|Le brouillard', 'n:El chubasco|L\'averse', 'n:La ola de calor|La canicule|La vague de chaleur', 'n:El pronóstico del tiempo|La météo|Les prévisions météo',
    'Según la previsión, mañana lloverá|Selon la météo, il pleuvra demain', 'Hacía un frío que pelaba|Il faisait un froid de canard', 'El cielo está cubierto|Le ciel est couvert', 'Las temperaturas bajarán esta noche|Les températures baisseront cette nuit',
  ]),
  block('B1', 'technologie', 'vocab.technologie', 'tb2', [
    'n:La aplicación|L\'application|L\'appli', 'n:La pantalla|L\'écran', 'n:La batería|La batterie', 'n:La conexión wifi|La connexion wifi|Le wifi', 'n:El cargador|Le chargeur',
    'Se me ha acabado la batería|Je n\'ai plus de batterie', 'Descargué una aplicación para aprender idiomas|J\'ai téléchargé une application pour apprendre les langues', 'No tengo cobertura|Je n\'ai pas de réseau',
    'Hay que actualizar el programa|Il faut mettre à jour le logiciel|Il faut mettre le programme à jour', 'Hice una copia de seguridad de mis fotos|J\'ai fait une sauvegarde de mes photos',
  ]),
  block('B1', 'quotidien', 'vocab.quotidien', 'qb', [
    'Me levanto temprano todos los días|Je me lève tôt tous les jours', 'Suelo acostarme tarde|J\'ai l\'habitude de me coucher tard|D\'habitude, je me couche tard', 'Estoy harto de esperar|J\'en ai marre d\'attendre|Je suis fatigué d\'attendre',
    'Hace mucho que no te veía|Ça fait longtemps que je ne t\'ai pas vu|Ça faisait longtemps que je ne t\'avais pas vu', '¿Te importa si abro la ventana?|Ça te dérange si j\'ouvre la fenêtre ?|Ça te dérange que j\'ouvre la fenêtre ?',
    'Me he equivocado de número|Je me suis trompé de numéro|Je me suis trompée de numéro', 'Se me ha olvidado el paraguas|J\'ai oublié mon parapluie', 'Perdona el retraso|Excuse-moi pour le retard|Désolé pour le retard',
    'Llámame cuando llegues|Appelle-moi quand tu arriveras', 'No te preocupes, no pasa nada|Ne t\'inquiète pas, ce n\'est pas grave', 'Voy a ver qué puedo hacer|Je vais voir ce que je peux faire',
    'Quedamos en la puerta del cine|On se retrouve devant le cinéma|Rendez-vous devant le cinéma',
  ]),
  block('B1', 'emotions', 'vocab.emotions', 'eb2', [
    'Estoy muy emocionado por el viaje|Je suis très excité par le voyage|Je suis très enthousiaste pour ce voyage', 'Me he llevado una gran decepción|J\'ai été très déçu|J\'ai été très déçue', 'Me siento solo|Je me sens seul|Je me sens seule',
    'Estoy preocupado por el examen|Je suis inquiet pour l\'examen|Je suis inquiète pour l\'examen', 'Me da miedo hablar en público|J\'ai peur de parler en public', 'Estoy orgulloso de ti|Je suis fier de toi|Je suis fière de toi',
    'No soporto esperar|Je ne supporte pas d\'attendre|Je déteste attendre', 'Me alegro mucho por ti|Je suis très content pour toi|Je suis ravi pour toi',
  ]),
  block('B1', 'relations', 'vocab.relations', 'rb', [
    'n:La confianza|La confiance', 'n:El malentendido|Le malentendu', 'n:La discusión|La dispute|La discussion', 'n:La amistad|L\'amitié',
    'Nos llevamos muy bien|Nous nous entendons très bien', 'Me he peleado con mi mejor amigo|Je me suis disputé avec mon meilleur ami|Je me suis disputée avec ma meilleure amie', 'Hemos hecho las paces|Nous nous sommes réconciliés|Nous avons fait la paix',
    'Confío en él|J\'ai confiance en lui|Je lui fais confiance', 'Echo de menos a mis amigos|Mes amis me manquent', 'Me presentó a su familia|Il m\'a présenté à sa famille|Elle m\'a présenté à sa famille',
  ]),
  block('B1', 'societe', 'vocab.societe', 'sb2', [
    'n:Los vecinos|Les voisins', 'n:El ayuntamiento|La mairie', 'n:La manifestación|La manifestation', 'n:Las elecciones|Les élections', 'n:El voluntario|Le bénévole',
    'Participo como voluntario en una asociación|Je suis bénévole dans une association', 'Mi barrio tiene muchos servicios|Mon quartier a beaucoup de services', 'Hay que respetar las normas|Il faut respecter les règles',
    'La vida en la ciudad es más cara|La vie en ville est plus chère', 'Cada vez hay más turistas|Il y a de plus en plus de touristes',
  ]),
  block('B1', 'economie', 'vocab.economie', 'eb3', [
    'n:El presupuesto|Le budget', 'n:El ahorro|L\'épargne|Les économies', 'n:Los impuestos|Les impôts', 'n:La factura|La facture', 'n:La oferta|L\'offre|La promo',
    'Intento ahorrar cada mes|J\'essaie d\'économiser chaque mois', 'Me han subido el alquiler|On a augmenté mon loyer|Mon loyer a augmenté', 'Pagué la factura de la luz|J\'ai payé la facture d\'électricité',
    'No llego a fin de mes|Je n\'arrive pas à boucler mes fins de mois|J\'ai du mal à finir le mois', 'Está en oferta|C\'est en promotion|C\'est en promo',
  ]),
  block('B1', 'environnement', 'vocab.environnement', 'nb', [
    'n:El reciclaje|Le recyclage', 'n:La contaminación|La pollution', 'n:Las energías renovables|Les énergies renouvelables', 'n:El cambio climático|Le changement climatique', 'n:El transporte público|Les transports en commun|Les transports publics',
    'Separo la basura en casa|Je trie mes déchets à la maison', 'Intento gastar menos agua|J\'essaie de consommer moins d\'eau', 'Hay que proteger la naturaleza|Il faut protéger la nature', 'Voy al trabajo en transporte público para contaminar menos|Je vais au travail en transports en commun pour moins polluer',
  ]),
  block('B1', 'medias', 'vocab.medias', 'mb2', [
    'n:El titular|Le titre|Le gros titre', 'n:El reportaje|Le reportage', 'n:La entrevista|L\'interview|L\'entretien', 'n:La cadena de televisión|La chaîne de télévision|La chaîne', 'n:Los subtítulos|Les sous-titres',
    'Veo series con subtítulos en francés|Je regarde des séries avec des sous-titres en français', 'Leí un reportaje muy interesante|J\'ai lu un reportage très intéressant', 'Me suscribí a un canal de noticias|Je me suis abonné à une chaîne d\'actualités|Je me suis abonnée à une chaîne d\'actualités',
  ]),
  block('B1', 'actualite', 'vocab.actualite', 'ab2', [
    'n:La huelga|La grève', 'n:El accidente|L\'accident', 'n:La noticia de última hora|L\'information de dernière minute|L\'info de dernière minute', 'n:La encuesta|Le sondage',
    'Se ha producido un accidente en la autopista|Il y a eu un accident sur l\'autoroute|Un accident s\'est produit sur l\'autoroute', 'Según una encuesta, la mayoría está de acuerdo|Selon un sondage, la majorité est d\'accord',
    'Me interesa la actualidad internacional|L\'actualité internationale m\'intéresse|Je m\'intéresse à l\'actualité internationale', 'El gobierno ha anunciado nuevas medidas|Le gouvernement a annoncé de nouvelles mesures',
  ]),
  block('B1', 'connecteurs', 'connecteurs.base', 'cb', [
    'Sin embargo|Cependant|Pourtant|Néanmoins', 'Además|De plus|En plus|Par ailleurs', 'Por lo tanto|Donc|Alors', 'Aunque|Bien que|Même si', 'A pesar de|Malgré', 'Por un lado… por otro|D\'un côté… de l\'autre|D\'une part… d\'autre part',
    'En primer lugar|Tout d\'abord|En premier lieu|D\'abord', 'En conclusión|En conclusion|Pour conclure|Pour finir', 'Es decir|C\'est-à-dire', 'Por ejemplo|Par exemple', 'Mientras que|Alors que|Tandis que', 'A menos que|À moins que',
  ]),
  block('B1', 'idiomes', 'idiomes.base', 'ib', [
    'Estar hecho polvo|Être crevé|Être épuisé', 'Tirar la casa por la ventana|Jeter l\'argent par les fenêtres|Faire les choses en grand', 'Ser pan comido|C\'est du gâteau|C\'est simple comme bonjour', 'Meter la pata|Faire une gaffe|Gaffer',
    'Hablar por los codos|Être bavard comme une pie|Parler sans arrêt', 'Estar sin blanca|Être fauché|Ne plus avoir un sou', 'Ponerse las pilas|Se secouer|Se mettre au boulot', 'Dar en el clavo|Mettre dans le mille|Taper dans le mille',
  ]),
  block('B1', 'registre', 'registre.base', 'rb2', [
    'Quedamos luego (informal)|On se voit tout à l\'heure|À tout à l\'heure', '¿Te apetece un café? (informal)|Ça te dit un café ?|Tu veux un café ?', 'Le agradecería que me respondiera (formal)|Je vous serais reconnaissant de bien vouloir me répondre|Je vous serais reconnaissante de bien vouloir me répondre',
    'Estimado señor (formal)|Monsieur,|Cher Monsieur,', 'Un abrazo (informal, al final de un mensaje)|Bises|Amicalement|Bisous', 'Atentamente (formal, al final de una carta)|Cordialement|Veuillez agréer mes salutations distinguées',
    'Ya te contaré (informal)|Je te raconterai plus tard|Je te dirai ça plus tard', 'Perdone la molestia (formal)|Excusez-moi de vous déranger|Pardon de vous déranger',
  ]),
  block('B1', 'grammaire', 'imparfait.usage', 'gb', [
    'Cuando era niño, vivía en el campo|Quand j\'étais enfant, je vivais à la campagne', 'Mientras comíamos, sonó el teléfono|Pendant que nous mangions, le téléphone a sonné|Pendant que nous mangions, le téléphone sonna',
    'Hacía sol y los niños jugaban|Il faisait beau et les enfants jouaient', 'Siempre llegaba tarde|Il arrivait toujours en retard|Elle arrivait toujours en retard', 'Íbamos a la playa todos los veranos|Nous allions à la plage tous les étés',
    'Ayer comí en casa de mi madre|Hier, j\'ai mangé chez ma mère', 'El año pasado viajé a Italia|L\'année dernière, j\'ai voyagé en Italie|L\'année dernière, je suis allé en Italie', 'Se levantó y salió|Il s\'est levé et il est sorti|Il s\'est levé et est sorti',
    'Si tuviera dinero, viajaría|Si j\'avais de l\'argent, je voyagerais', 'Si llueve, nos quedaremos en casa|S\'il pleut, nous resterons à la maison|S\'il pleut, on restera à la maison', 'Me gustaría hablar mejor francés|J\'aimerais mieux parler français|J\'aimerais parler mieux français',
    '¿Podría ayudarme?|Pourriez-vous m\'aider ?|Pouvez-vous m\'aider ?', 'Deberías descansar más|Tu devrais te reposer davantage|Tu devrais te reposer plus', 'Voy a llamarte mañana|Je vais t\'appeler demain', 'Acaban de salir|Ils viennent de sortir|Elles viennent de sortir',
  ]),
] as const;
