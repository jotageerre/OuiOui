// Cartes express · nivel A2 (contenido original de OuiOui). Bloques de SOLO AÑADIR (ver dsl.ts).
import { block } from './dsl.ts';

export const BLOCKS_A2 = [
  block('A2', 'famille', 'vocab.famille', 'fa', [
    'n:La madre|La mère', 'n:El padre|Le père', 'n:El hermano|Le frère', 'n:La hermana|La sœur', 'n:Los abuelos|Les grands-parents',
    'n:El tío|L\'oncle', 'n:La tía|La tante', 'n:El primo|Le cousin|La cousine', 'n:El hijo|Le fils', 'n:La hija|La fille',
    'Tengo dos hermanos|J\'ai deux frères|J\'ai deux frères et sœurs', 'Mi madre se llama Ana|Ma mère s\'appelle Ana',
    'Vivo con mis padres|J\'habite avec mes parents|Je vis avec mes parents', 'Mi hermana tiene diez años|Ma sœur a dix ans',
  ]),
  block('A2', 'alimentation', 'vocab.alimentation', 'al', [
    'n:El pan|Le pain', 'n:La leche|Le lait', 'n:El queso|Le fromage', 'n:La manzana|La pomme', 'n:El pollo|Le poulet', 'n:El pescado|Le poisson',
    'n:El arroz|Le riz', 'n:La ensalada|La salade', 'n:El agua|L\'eau', 'n:El zumo|Le jus', 'n:La mantequilla|Le beurre', 'n:El huevo|L\'œuf',
    'Tengo hambre|J\'ai faim', 'Tengo sed|J\'ai soif', 'Quiero un vaso de agua|Je voudrais un verre d\'eau|Je veux un verre d\'eau',
    'Me gusta el chocolate|J\'aime le chocolat', 'No como carne|Je ne mange pas de viande', 'La cuenta, por favor|L\'addition, s\'il vous plaît',
  ]),
  block('A2', 'voyage', 'vocab.voyage', 'vy', [
    'n:El pasaporte|Le passeport', 'n:El hotel|L\'hôtel', 'n:La reserva|La réservation', 'n:El mapa|La carte|Le plan', 'n:El turista|Le touriste',
    '¿Dónde está el hotel?|Où est l\'hôtel ?', 'Quisiera una habitación doble|Je voudrais une chambre double', 'Voy de vacaciones a Francia|Je pars en vacances en France|Je vais en vacances en France',
    'Hemos llegado ayer|Nous sommes arrivés hier|Nous sommes arrivées hier', '¿Cuánto cuesta una noche?|Combien coûte une nuit ?',
  ]),
  block('A2', 'transport', 'vocab.transport', 'tp', [
    'n:El autobús|Le bus|L\'autobus', 'n:El tren|Le train', 'n:El metro|Le métro', 'n:El billete|Le billet', 'n:La parada|L\'arrêt', 'n:El coche|La voiture',
    'n:La bicicleta|Le vélo|La bicyclette', 'n:El avión|L\'avion',
    '¿A qué hora sale el tren?|À quelle heure part le train ?', 'Voy al trabajo en metro|Je vais au travail en métro', 'Cojo el autobús todos los días|Je prends le bus tous les jours|Je prends l\'autobus tous les jours',
  ]),
  block('A2', 'profession', 'vocab.profession', 'pf', [
    'n:El médico|Le médecin', 'n:La profesora|La professeure|La prof', 'n:El camarero|Le serveur', 'n:La cocinera|La cuisinière', 'n:El ingeniero|L\'ingénieur',
    'n:La abogada|L\'avocate', 'n:El conductor|Le chauffeur', 'n:La enfermera|L\'infirmière',
    'Soy estudiante|Je suis étudiant|Je suis étudiante', 'Mi padre es panadero|Mon père est boulanger', '¿A qué te dedicas?|Qu\'est-ce que tu fais dans la vie ?|Tu fais quoi dans la vie ?',
  ]),
  block('A2', 'education', 'vocab.education', 'ed', [
    'n:La escuela|L\'école', 'n:La clase|La classe|Le cours', 'n:El profesor|Le professeur', 'n:El libro|Le livre', 'n:El cuaderno|Le cahier', 'n:El examen|L\'examen',
    'Tengo clase a las nueve|J\'ai cours à neuf heures', 'Estudio francés desde hace un año|J\'étudie le français depuis un an|J\'apprends le français depuis un an',
    'Hago mis deberes|Je fais mes devoirs', 'No entiendo la pregunta|Je ne comprends pas la question',
  ]),
  block('A2', 'logement', 'vocab.logement', 'lg', [
    'n:La casa|La maison', 'n:El piso|L\'appartement', 'n:La cocina|La cuisine', 'n:El dormitorio|La chambre', 'n:El baño|La salle de bains', 'n:El salón|Le salon',
    'n:El jardín|Le jardin', 'n:La ventana|La fenêtre', 'n:La puerta|La porte',
    'Vivo en un piso pequeño|J\'habite dans un petit appartement', 'Mi habitación está al fondo|Ma chambre est au fond', 'Hay una cama y un armario|Il y a un lit et une armoire',
  ]),
  block('A2', 'sante', 'vocab.sante', 'sa', [
    'n:La cabeza|La tête', 'n:El estómago|Le ventre|L\'estomac', 'n:La mano|La main', 'n:El doctor|Le docteur', 'n:La farmacia|La pharmacie', 'n:La fiebre|La fièvre',
    'Me duele la cabeza|J\'ai mal à la tête', 'Estoy enfermo|Je suis malade', 'Tengo que ir al médico|Je dois aller chez le médecin|Il faut que j\'aille chez le médecin',
    'Necesito una medicina|J\'ai besoin d\'un médicament', 'Me siento mejor|Je me sens mieux',
  ]),
  block('A2', 'vetements', 'vocab.vetements', 'vt', [
    'n:La camisa|La chemise', 'n:El pantalón|Le pantalon', 'n:Los zapatos|Les chaussures', 'n:El abrigo|Le manteau', 'n:El vestido|La robe', 'n:La falda|La jupe',
    'Llevo un jersey azul|Je porte un pull bleu', '¿Puedo probármelo?|Je peux l\'essayer ?|Puis-je l\'essayer ?', 'Es demasiado grande|C\'est trop grand', '¿Tiene una talla más pequeña?|Vous avez une taille plus petite ?',
  ]),
  block('A2', 'meteo', 'vocab.meteo', 'mt', [
    'n:La lluvia|La pluie', 'n:El sol|Le soleil', 'n:La nieve|La neige', 'n:El viento|Le vent', 'n:La nube|Le nuage',
    'Hace buen tiempo|Il fait beau', 'Hace mucho frío|Il fait très froid', 'Llueve desde esta mañana|Il pleut depuis ce matin', 'Mañana hará calor|Demain, il fera chaud',
  ]),
  block('A2', 'technologie', 'vocab.technologie', 'te', [
    'n:El ordenador|L\'ordinateur', 'n:El móvil (aparato)|Le smartphone|Le mobile', 'n:La contraseña|Le mot de passe', 'n:El correo electrónico|Le courriel|Le mail',
    'Te envío un mensaje|Je t\'envoie un message', 'Mi móvil no funciona|Mon téléphone ne marche pas|Mon portable ne marche pas',
  ]),
  block('A2', 'quotidien', 'vocab.quotidien', 'qd', [
    'Buenos días|Bonjour', 'Buenas noches|Bonne nuit', 'Hasta mañana|À demain', 'Mucho gusto|Enchanté|Enchantée', '¿Cómo te llamas?|Comment tu t\'appelles ?|Comment t\'appelles-tu ?',
    'Me llamo Pablo|Je m\'appelle Pablo', '¿Cómo estás?|Comment vas-tu ?|Comment ça va ?|Ça va ?', 'Estoy bien, gracias|Je vais bien, merci|Ça va bien, merci',
    'No hablo bien francés|Je ne parle pas bien français', '¿Puede repetir, por favor?|Pouvez-vous répéter, s\'il vous plaît ?|Vous pouvez répéter, s\'il vous plaît ?',
    'No entiendo|Je ne comprends pas', 'Perdone, ¿dónde están los servicios?|Excusez-moi, où sont les toilettes ?|Pardon, où sont les toilettes ?',
    'Son las tres y media|Il est trois heures et demie', 'Quedamos el lunes|On se voit lundi|Rendez-vous lundi',
  ]),
  block('A2', 'emotions', 'vocab.emotions', 'em', [
    'Estoy contento|Je suis content|Je suis contente', 'Estoy cansado|Je suis fatigué|Je suis fatiguée', 'Tengo miedo|J\'ai peur', 'Estoy enfadado|Je suis en colère|Je suis fâché',
    'Estoy triste|Je suis triste', 'Me da vergüenza|J\'ai honte', 'Estoy muy nervioso|Je suis très nerveux|Je suis très stressé', 'Me aburro|Je m\'ennuie',
  ]),
  block('A2', 'relations', 'vocab.relations', 'rl', [
    'n:El amigo|L\'ami|La amie', 'n:El vecino|Le voisin', 'n:El compañero|Le camarade|Le copain', 'n:La pareja|Le couple',
    'Es mi mejor amigo|C\'est mon meilleur ami', 'Quedo con mis amigos el sábado|Je retrouve mes amis samedi|Je vois mes amis samedi', 'Te presento a mi hermana|Je te présente ma sœur|Je vous présente ma sœur',
    'Nos conocemos desde hace años|Nous nous connaissons depuis des années',
  ]),
  block('A2', 'verbes', 'verbes.base', 'vb', [
    'Hablar|Parler', 'Comer|Manger', 'Beber|Boire', 'Dormir|Dormir', 'Trabajar|Travailler', 'Vivir|Vivre|Habiter', 'Querer|Vouloir', 'Poder|Pouvoir', 'Saber|Savoir', 'Hacer|Faire',
    'Ir|Aller', 'Venir|Venir', 'Tener|Avoir', 'Ser|Être', 'Ver|Voir', 'Decir|Dire',
  ]),
  block('A2', 'connecteurs', 'connecteurs.base', 'cn', [
    'Y|Et', 'Pero|Mais', 'Porque|Parce que|Car', 'Por eso|C\'est pourquoi', 'Primero|D\'abord|Premièrement', 'Después|Ensuite|Puis|Après', 'Finalmente|Enfin|Finalement', 'También|Aussi|Également',
  ]),
  block('A2', 'idiomes', 'idiomes.base', 'id', [
    'Estar en las nubes|Être dans la lune', 'Tener buen oído|Avoir de l\'oreille', 'Costar un ojo de la cara|Coûter les yeux de la tête',
    'Llover a cántaros|Pleuvoir des cordes|Pleuvoir à verse',
  ]),
  block('A2', 'registre', 'registre.base', 'rg', [
    'Hola, ¿qué tal? (informal)|Salut, ça va ?', 'Buenos días, señora (formal)|Bonjour, madame', 'Gracias (formal)|Je vous remercie|Merci beaucoup', '¿Qué pasa? (informal)|Quoi de neuf ?|Qu\'est-ce qui se passe ?',
    '¿Te importa que nos tuteemos?|On peut se tutoyer ?|Je peux vous tutoyer ?', 'Usted: ¿Cómo se llama?|Comment vous appelez-vous ?|Comment vous vous appelez ?', 'Adiós (informal)|Salut|À plus|Ciao', 'Disculpe (formal)|Excusez-moi|Veuillez m\'excuser',
  ]),
  block('A2', 'societe', 'vocab.societe', 'sc', [
    'n:La ciudad|La ville', 'n:El pueblo|Le village', 'n:El país|Le pays', 'n:La calle|La rue', 'n:El barrio|Le quartier', 'n:La tienda|Le magasin|La boutique',
    'Vivo en el centro de la ciudad|J\'habite en centre-ville|J\'habite dans le centre-ville',
  ]),
  block('A2', 'economie', 'vocab.economie', 'ec', [
    'n:El dinero|L\'argent', 'n:El precio|Le prix', 'n:La tarjeta bancaria|La carte bancaire', 'n:El banco|La banque', '¿Cuánto cuesta?|Combien ça coûte ?|C\'est combien ?', 'Pago con tarjeta|Je paie par carte|Je paye par carte',
  ]),
  block('A2', 'environnement', 'vocab.environnement', 'en', [
    'n:El árbol|L\'arbre', 'n:La playa|La plage', 'n:La montaña|La montagne', 'n:El río|La rivière|Le fleuve', 'Me gusta pasear por el campo|J\'aime me promener à la campagne', 'Hay que reciclar|Il faut recycler',
  ]),
  block('A2', 'medias', 'vocab.medias', 'md', [
    'n:La televisión|La télévision|La télé', 'n:La película|Le film', 'n:La emisora|La station de radio|La station', 'Veo la tele por la noche|Je regarde la télé le soir', 'Escucho la radio por la mañana|J\'écoute la radio le matin',
  ]),
  block('A2', 'actualite', 'vocab.actualite', 'ac', [
    'n:La noticia|La nouvelle|L\'information', 'n:La prensa|La presse', 'Leo las noticias en internet|Je lis les nouvelles sur Internet|Je lis les actualités sur Internet', 'Hoy hay huelga de trenes|Aujourd\'hui, il y a une grève des trains',
  ]),
  block('A2', 'universite', 'vocab.universite', 'un', [
    'n:La universidad|L\'université|La fac', 'n:El estudiante|L\'étudiant|L\'étudiante', 'Estudio en la universidad|J\'étudie à l\'université', 'Tengo un examen mañana|J\'ai un examen demain',
  ]),
  block('A2', 'travail', 'vocab.travail', 'tw', [
    'n:La oficina|Le bureau', 'n:La empresa|L\'entreprise', 'n:El horario|L\'horaire', 'Trabajo desde casa|Je travaille de chez moi|Je télétravaille',
    'Termino a las seis|Je finis à six heures', 'Mi jefe es simpático|Mon chef est sympathique|Mon patron est sympa',
  ]),
  block('A2', 'grammaire', 'present.formation', 'cj', [
    'Yo hablo|Je parle', 'Tú comes|Tu manges', 'Él vive|Il vit|Il habite', 'Nosotros vamos|Nous allons', 'Vosotros tenéis|Vous avez', 'Ellos hacen|Ils font', 'Yo soy|Je suis', 'Tú puedes|Tu peux',
    'Ella quiere|Elle veut', 'Nosotros sabemos|Nous savons', 'Yo he comido|J\'ai mangé', 'Tú has hablado|Tu as parlé', 'Nosotros hemos terminado|Nous avons fini|Nous avons terminé', 'Voy a comer|Je vais manger',
    'Acabamos de comer|Nous venons de manger', 'Ellos hablaban|Ils parlaient|Elles parlaient', 'Tú vivías|Tu vivais', 'Nosotros íbamos|Nous allions', 'Mañana hablaré|Demain, je parlerai', 'Ella irá|Elle ira',
  ]),
] as const;
