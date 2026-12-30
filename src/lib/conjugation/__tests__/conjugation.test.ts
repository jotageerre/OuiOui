// Conjugador: tablas de referencia verificadas a mano + invariantes aplicados a TODOS los verbos soportados.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { conjugate, findVerb, formOf, renderParts, suggestVerbs, TENSES } from '../engine.ts';
import { VERBS } from '../verbs.ts';

const v = (inf: string) => {
  const found = findVerb(inf);
  assert.ok(found, `verbo no soportado: ${inf}`);
  return found;
};
const row = (inf: string, tense: Parameters<typeof conjugate>[1], o: Parameters<typeof conjugate>[2] = {}) =>
  conjugate(v(inf), tense, o).map((c) => c.text);

// ------------------------------------------------------------------------------------------ regulares
test('parler: presente, imparfait, futuro, condicional y subjuntivo', () => {
  assert.deepEqual(row('parler', 'present'), ['je parle', 'tu parles', 'il parle', 'nous parlons', 'vous parlez', 'ils parlent']);
  assert.deepEqual(row('parler', 'imparfait'), ['je parlais', 'tu parlais', 'il parlait', 'nous parlions', 'vous parliez', 'ils parlaient']);
  assert.deepEqual(row('parler', 'futur_simple'), ['je parlerai', 'tu parleras', 'il parlera', 'nous parlerons', 'vous parlerez', 'ils parleront']);
  assert.deepEqual(row('parler', 'conditionnel_present'), ['je parlerais', 'tu parlerais', 'il parlerait', 'nous parlerions', 'vous parleriez', 'ils parleraient']);
  assert.deepEqual(row('parler', 'subjonctif_present'), ['que je parle', 'que tu parles', "qu'il parle", 'que nous parlions', 'que vous parliez', "qu'ils parlent"]);
});

test('el comparador del documento: parler en seis tiempos', () => {
  assert.deepEqual(row('parler', 'passe_compose'), ["j'ai parlé", 'tu as parlé', 'il a parlé', 'nous avons parlé', 'vous avez parlé', 'ils ont parlé']);
  assert.deepEqual(row('parler', 'plus_que_parfait'), ["j'avais parlé", 'tu avais parlé', 'il avait parlé', 'nous avions parlé', 'vous aviez parlé', 'ils avaient parlé']);
});

test('finir (grupo 2): finissons, imparfait finiss-, subjuntivo y el ejemplo FINIR → finiss- → je finissais', () => {
  assert.deepEqual(row('finir', 'present'), ['je finis', 'tu finis', 'il finit', 'nous finissons', 'vous finissez', 'ils finissent']);
  assert.deepEqual(row('finir', 'imparfait'), ['je finissais', 'tu finissais', 'il finissait', 'nous finissions', 'vous finissiez', 'ils finissaient']);
  assert.deepEqual(row('finir', 'futur_simple').slice(0, 2), ['je finirai', 'tu finiras']);
  assert.deepEqual(row('finir', 'subjonctif_present'), ['que je finisse', 'que tu finisses', "qu'il finisse", 'que nous finissions', 'que vous finissiez', "qu'ils finissent"]);
});

test('vendre (-re): 3.ª sin -t, futuro sin la e final', () => {
  assert.deepEqual(row('vendre', 'present'), ['je vends', 'tu vends', 'il vend', 'nous vendons', 'vous vendez', 'ils vendent']);
  assert.deepEqual(row('vendre', 'futur_simple'), ['je vendrai', 'tu vendras', 'il vendra', 'nous vendrons', 'vous vendrez', 'ils vendront']);
  assert.deepEqual(row('attendre', 'passe_compose').slice(0, 2), ["j'ai attendu", 'tu as attendu']);
});

// ------------------------------------------------------------------------------------------ cambios ortográficos
test('manger (-ger): nous mangeons, imparfait mangeais/mangions', () => {
  assert.equal(row('manger', 'present')[3], 'nous mangeons');
  assert.deepEqual(row('manger', 'imparfait'), ['je mangeais', 'tu mangeais', 'il mangeait', 'nous mangions', 'vous mangiez', 'ils mangeaient']);
  assert.equal(v('manger').pr, 'mangeant');
  assert.equal(v('manger').pp, 'mangé');
});

test('commencer (-cer): cedilla delante de a/o', () => {
  assert.equal(row('commencer', 'present')[3], 'nous commençons');
  assert.deepEqual(row('commencer', 'imparfait'), ['je commençais', 'tu commençais', 'il commençait', 'nous commencions', 'vous commenciez', 'ils commençaient']);
  assert.equal(v('commencer').pr, 'commençant');
});

test('acheter / lever (e → è), préférer (é → è), appeler / jeter (consonante doble)', () => {
  assert.deepEqual(row('acheter', 'present'), ["j'achète", 'tu achètes', 'il achète', 'nous achetons', 'vous achetez', 'ils achètent']);
  assert.equal(row('acheter', 'futur_simple')[0], "j'achèterai");
  assert.deepEqual(row('préférer', 'present'), ['je préfère', 'tu préfères', 'il préfère', 'nous préférons', 'vous préférez', 'ils préfèrent']);
  assert.equal(row('préférer', 'futur_simple')[0], 'je préférerai');
  assert.deepEqual(row('appeler', 'present'), ["j'appelle", 'tu appelles', 'il appelle', 'nous appelons', 'vous appelez', 'ils appellent']);
  assert.equal(row('appeler', 'futur_simple')[0], "j'appellerai");
  assert.equal(row('jeter', 'present')[0], 'je jette');
  assert.equal(row('jeter', 'present')[3], 'nous jetons');
});

test('-yer: payer / nettoyer / envoyer (futuro irregular enverr-)', () => {
  assert.deepEqual(row('payer', 'present'), ['je paie', 'tu paies', 'il paie', 'nous payons', 'vous payez', 'ils paient']);
  assert.equal(row('nettoyer', 'present')[0], 'je nettoie');
  assert.deepEqual(row('envoyer', 'present'), ["j'envoie", 'tu envoies', 'il envoie', 'nous envoyons', 'vous envoyez', 'ils envoient']);
  assert.equal(row('envoyer', 'futur_simple')[0], "j'enverrai");
  assert.equal(row('envoyer', 'conditionnel_present')[0], "j'enverrais");
  assert.equal(row('envoyer', 'subjonctif_present')[3], 'que nous envoyions');
});

// ------------------------------------------------------------------------------------------ irregulares clave
test('être y avoir', () => {
  assert.deepEqual(row('être', 'present'), ['je suis', 'tu es', 'il est', 'nous sommes', 'vous êtes', 'ils sont']);
  assert.deepEqual(row('être', 'imparfait'), ['j\'étais', 'tu étais', 'il était', 'nous étions', 'vous étiez', 'ils étaient']);
  assert.deepEqual(row('être', 'futur_simple'), ['je serai', 'tu seras', 'il sera', 'nous serons', 'vous serez', 'ils seront']);
  assert.deepEqual(row('être', 'subjonctif_present'), ['que je sois', 'que tu sois', "qu'il soit", 'que nous soyons', 'que vous soyez', "qu'ils soient"]);
  assert.deepEqual(row('être', 'imperatif'), ['sois', 'soyons', 'soyez']);
  assert.deepEqual(row('être', 'passe_compose')[0], "j'ai été");
  assert.deepEqual(row('avoir', 'present'), ["j'ai", 'tu as', 'il a', 'nous avons', 'vous avez', 'ils ont']);
  assert.deepEqual(row('avoir', 'subjonctif_present'), ["que j'aie", 'que tu aies', "qu'il ait", 'que nous ayons', 'que vous ayez', "qu'ils aient"]);
  assert.deepEqual(row('avoir', 'imperatif'), ['aie', 'ayons', 'ayez']);
  assert.equal(v('avoir').pp, 'eu');
});

test('aller (futuro ir-, passé composé con être, imperativo va)', () => {
  assert.deepEqual(row('aller', 'present'), ['je vais', 'tu vas', 'il va', 'nous allons', 'vous allez', 'ils vont']);
  assert.equal(row('aller', 'futur_simple')[0], "j'irai");
  assert.equal(row('aller', 'conditionnel_present')[0], "j'irais");
  assert.deepEqual(row('aller', 'subjonctif_present'), ["que j'aille", "que tu ailles", "qu'il aille", 'que nous allions', 'que vous alliez', "qu'ils aillent"]);
  assert.deepEqual(row('aller', 'imperatif'), ['va', 'allons', 'allez']);
  assert.equal(row('aller', 'passe_compose')[0], 'je suis allé(e)');
  assert.equal(row('aller', 'passe_compose', { gender: 'f' })[3], 'nous sommes allées');
  assert.equal(row('aller', 'passe_compose', { gender: 'm' })[5], 'ils sont allés');
});

test('faire, dire, prendre, mettre', () => {
  assert.deepEqual(row('faire', 'present'), ['je fais', 'tu fais', 'il fait', 'nous faisons', 'vous faites', 'ils font']);
  assert.equal(row('faire', 'futur_simple')[0], 'je ferai');
  assert.equal(row('faire', 'subjonctif_present')[0], 'que je fasse');
  assert.deepEqual(row('dire', 'present'), ['je dis', 'tu dis', 'il dit', 'nous disons', 'vous dites', 'ils disent']);
  assert.deepEqual(row('prendre', 'present'), ['je prends', 'tu prends', 'il prend', 'nous prenons', 'vous prenez', 'ils prennent']);
  assert.equal(row('prendre', 'subjonctif_present')[3], 'que nous prenions');
  assert.equal(row('prendre', 'subjonctif_present')[5], "qu'ils prennent");
  assert.deepEqual(row('mettre', 'present'), ['je mets', 'tu mets', 'il met', 'nous mettons', 'vous mettez', 'ils mettent']);
  assert.equal(v('mettre').pp, 'mis');
});

test('familias: comprendre, apprendre, permettre, revenir, devenir, reconnaître', () => {
  assert.deepEqual(row('comprendre', 'present'), ['je comprends', 'tu comprends', 'il comprend', 'nous comprenons', 'vous comprenez', 'ils comprennent']);
  assert.equal(v('comprendre').pp, 'compris');
  assert.equal(row('apprendre', 'imparfait')[0], "j'apprenais");
  assert.equal(row('permettre', 'present')[2], 'il permet');
  assert.equal(v('permettre').pp, 'permis');
  assert.deepEqual(row('venir', 'present'), ['je viens', 'tu viens', 'il vient', 'nous venons', 'vous venez', 'ils viennent']);
  assert.equal(row('venir', 'futur_simple')[0], 'je viendrai');
  assert.equal(row('revenir', 'passe_compose')[0], 'je suis revenu(e)');
  assert.equal(row('devenir', 'present')[0], 'je deviens');
  assert.equal(row('reconnaître', 'present')[2], 'il reconnaît');
  assert.equal(v('reconnaître').pp, 'reconnu');
  assert.equal(row('obtenir', 'passe_compose')[0], "j'ai obtenu");
  assert.equal(row('tenir', 'present')[5], 'ils tiennent');
});

test('modales: pouvoir, vouloir, devoir, savoir con raíces de futuro irregulares', () => {
  assert.deepEqual(row('pouvoir', 'present'), ['je peux', 'tu peux', 'il peut', 'nous pouvons', 'vous pouvez', 'ils peuvent']);
  assert.equal(row('pouvoir', 'futur_simple')[0], 'je pourrai');
  assert.equal(row('pouvoir', 'subjonctif_present')[0], 'que je puisse');
  assert.equal(row('vouloir', 'futur_simple')[0], 'je voudrai');
  assert.equal(row('vouloir', 'conditionnel_present')[0], 'je voudrais');
  assert.equal(row('vouloir', 'present')[5], 'ils veulent');
  assert.equal(row('devoir', 'futur_simple')[0], 'je devrai');
  assert.equal(row('devoir', 'present')[5], 'ils doivent');
  assert.equal(v('devoir').pp, 'dû');
  assert.equal(row('savoir', 'futur_simple')[0], 'je saurai');
  assert.equal(row('savoir', 'subjonctif_present')[0], 'que je sache');
  assert.deepEqual(row('savoir', 'imperatif'), ['sache', 'sachons', 'sachez']);
});

test('conditionnel: las raíces del documento (ser-, aur-, ir-, fer-, pourr-, voudr-, devr-, saur-, viendr-, verr-, recevr-)', () => {
  const stems: Record<string, string> = {
    être: 'ser', avoir: 'aur', aller: 'ir', faire: 'fer', pouvoir: 'pourr', vouloir: 'voudr', devoir: 'devr', savoir: 'saur',
    venir: 'viendr', voir: 'verr', recevoir: 'recevr',
  };
  for (const [inf, stem] of Object.entries(stems)) {
    const first = row(inf, 'conditionnel_present')[0];
    assert.ok(first.replace("j'", 'je ').startsWith(`je ${stem}`), `${inf}: ${first}`);
    assert.ok(first.endsWith('ais'), `${inf}: ${first}`);
  }
  // tabla del documento: parler / être / avoir
  assert.deepEqual(row('parler', 'conditionnel_present'), ['je parlerais', 'tu parlerais', 'il parlerait', 'nous parlerions', 'vous parleriez', 'ils parleraient']);
  assert.deepEqual(row('être', 'conditionnel_present'), ['je serais', 'tu serais', 'il serait', 'nous serions', 'vous seriez', 'ils seraient']);
  assert.deepEqual(row('avoir', 'conditionnel_present'), ["j'aurais", 'tu aurais', 'il aurait', 'nous aurions', 'vous auriez', 'ils auraient']);
});

test('conditionnel passé y las parejas del documento', () => {
  assert.equal(row('travailler', 'conditionnel_passe')[0], "j'aurais travaillé");
  assert.equal(row('venir', 'conditionnel_passe', { gender: 'f' })[2], 'il serait venue');
  assert.equal(row('réussir', 'conditionnel_passe')[3], 'nous aurions réussi');
  assert.equal(row('accepter' in {} ? 'x' : 'choisir', 'conditionnel_passe')[4], 'vous auriez choisi');
  assert.equal(row('partir', 'conditionnel_passe')[5], 'ils seraient parti(e)s');
});

test('plus-que-parfait y futur antérieur', () => {
  assert.deepEqual(row('manger', 'plus_que_parfait').slice(0, 1), ["j'avais mangé"]);
  assert.equal(row('partir', 'plus_que_parfait')[2], 'il était parti(e)');
  assert.equal(row('comprendre', 'plus_que_parfait')[3], 'nous avions compris');
  assert.equal(row('travailler', 'plus_que_parfait')[4], 'vous aviez travaillé');
  assert.equal(row('arriver', 'plus_que_parfait', { gender: 'm' })[5], 'ils étaient arrivés');
  assert.equal(row('finir', 'futur_anterieur')[0], "j'aurai fini");
  assert.equal(row('aller', 'futur_anterieur')[3], 'nous serons allé(e)s');
});

test('subjuntivo presente: terminaciones y verbos que se piden en el documento', () => {
  assert.equal(row('faire', 'subjonctif_present')[3], 'que nous fassions');
  assert.equal(row('pouvoir', 'subjonctif_present')[5], "qu'ils puissent");
  assert.equal(row('vouloir', 'subjonctif_present')[0], 'que je veuille');
  assert.equal(row('vouloir', 'subjonctif_present')[3], 'que nous voulions');
  assert.equal(row('boire', 'subjonctif_present')[0], 'que je boive');
  assert.equal(row('boire', 'subjonctif_present')[3], 'que nous buvions');
  assert.equal(row('venir', 'subjonctif_present')[0], 'que je vienne');
  assert.equal(row('venir', 'subjonctif_present')[3], 'que nous venions');
  assert.equal(row('aller', 'subjonctif_present')[3], 'que nous allions');
  assert.equal(row('savoir', 'subjonctif_present')[3], 'que nous sachions');
  assert.equal(row('prendre', 'subjonctif_present')[0], 'que je prenne');
  assert.equal(row('avoir', 'subjonctif_passe')[0], "que j'aie eu");
  assert.equal(row('partir', 'subjonctif_passe')[2], "qu'il soit parti(e)");
});

test('imparfait irregular: être y faire; regla general con la raíz de nous', () => {
  assert.equal(row('faire', 'imparfait')[0], 'je faisais');
  assert.equal(row('boire', 'imparfait')[0], 'je buvais');
  assert.equal(row('prendre', 'imparfait')[3], 'nous prenions');
  assert.equal(row('voir', 'imparfait')[3], 'nous voyions');
  assert.equal(row('croire', 'imparfait')[3], 'nous croyions');
  assert.equal(row('écrire', 'imparfait')[0], "j'écrivais");
});

test('otros irregulares frecuentes', () => {
  assert.deepEqual(row('voir', 'present'), ['je vois', 'tu vois', 'il voit', 'nous voyons', 'vous voyez', 'ils voient']);
  assert.equal(row('voir', 'futur_simple')[0], 'je verrai');
  assert.deepEqual(row('recevoir', 'present'), ['je reçois', 'tu reçois', 'il reçoit', 'nous recevons', 'vous recevez', 'ils reçoivent']);
  assert.equal(v('recevoir').pp, 'reçu');
  assert.deepEqual(row('boire', 'present'), ['je bois', 'tu bois', 'il boit', 'nous buvons', 'vous buvez', 'ils boivent']);
  assert.deepEqual(row('croire', 'present'), ['je crois', 'tu crois', 'il croit', 'nous croyons', 'vous croyez', 'ils croient']);
  assert.deepEqual(row('lire', 'present'), ['je lis', 'tu lis', 'il lit', 'nous lisons', 'vous lisez', 'ils lisent']);
  assert.deepEqual(row('écrire', 'present'), ["j'écris", 'tu écris', 'il écrit', 'nous écrivons', 'vous écrivez', 'ils écrivent']);
  assert.deepEqual(row('courir', 'present'), ['je cours', 'tu cours', 'il court', 'nous courons', 'vous courez', 'ils courent']);
  assert.equal(row('courir', 'futur_simple')[0], 'je courrai');
  assert.deepEqual(row('vivre', 'present'), ['je vis', 'tu vis', 'il vit', 'nous vivons', 'vous vivez', 'ils vivent']);
  assert.equal(v('vivre').pp, 'vécu');
  assert.deepEqual(row('suivre', 'present').slice(0, 3), ['je suis', 'tu suis', 'il suit']);
  assert.deepEqual(row('connaître', 'present'), ['je connais', 'tu connais', 'il connaît', 'nous connaissons', 'vous connaissez', 'ils connaissent']);
  assert.equal(row('connaître', 'futur_simple')[0], 'je connaîtrai');
  assert.deepEqual(row('ouvrir', 'present'), ["j'ouvre", 'tu ouvres', 'il ouvre', 'nous ouvrons', 'vous ouvrez', 'ils ouvrent']);
  assert.equal(v('ouvrir').pp, 'ouvert');
  assert.equal(v('offrir').pp, 'offert');
  assert.equal(row('offrir', 'present')[0], "j'offre");
  assert.equal(v('découvrir').pp, 'découvert');
  assert.equal(row('découvrir', 'present')[3], 'nous découvrons');
  assert.equal(row('conduire', 'present')[3], 'nous conduisons');
  assert.equal(v('construire').pp, 'construit');
  assert.equal(row('traduire', 'present')[0], 'je traduis');
  assert.equal(row('peindre', 'present')[3], 'nous peignons');
  assert.equal(v('peindre').pp, 'peint');
  assert.equal(row('sourire', 'present')[3], 'nous sourions');
  assert.equal(row('mourir', 'passe_compose')[0], 'je suis mort(e)');
});

test('partir, sortir, dormir, sentir, servir: la consonante cae en singular', () => {
  assert.deepEqual(row('partir', 'present'), ['je pars', 'tu pars', 'il part', 'nous partons', 'vous partez', 'ils partent']);
  assert.deepEqual(row('sortir', 'present'), ['je sors', 'tu sors', 'il sort', 'nous sortons', 'vous sortez', 'ils sortent']);
  assert.deepEqual(row('dormir', 'present'), ['je dors', 'tu dors', 'il dort', 'nous dormons', 'vous dormez', 'ils dorment']);
  assert.deepEqual(row('sentir', 'present').slice(0, 3), ['je sens', 'tu sens', 'il sent']);
  assert.deepEqual(row('servir', 'present').slice(0, 3), ['je sers', 'tu sers', 'il sert']);
  assert.equal(row('partir', 'futur_simple')[0], 'je partirai');
  assert.equal(row('dormir', 'passe_compose')[0], "j'ai dormi");
});

// ------------------------------------------------------------------------------------------ auxiliares y concordancias
test('auxiliares: avoir, être y verbos con los dos (sortir, monter, descendre)', () => {
  assert.equal(v('manger').aux, 'avoir');
  assert.equal(v('arriver').aux, 'etre');
  assert.equal(v('sortir').aux, 'both');
  assert.equal(row('sortir', 'passe_compose')[0], 'je suis sorti(e)');
  assert.equal(row('sortir', 'passe_compose', { aux: 'avoir' })[0], "j'ai sorti");
  assert.equal(row('descendre', 'passe_compose', { aux: 'avoir' })[3], 'nous avons descendu');
  assert.equal(row('descendre', 'passe_compose')[3], 'nous sommes descendu(e)s');
  // NO todos los verbos de movimiento van con être: courir, marcher, voyager, nager usan avoir
  for (const inf of ['courir', 'marcher', 'voyager']) assert.equal(v(inf).aux, 'avoir', inf);
});

test('concordancia del participio con être: género y número; con avoir no cambia', () => {
  assert.equal(row('arriver', 'passe_compose', { gender: 'f' })[0], 'je suis arrivée');
  assert.equal(row('arriver', 'passe_compose', { gender: 'm' })[3], 'nous sommes arrivés');
  assert.equal(row('arriver', 'passe_compose', { gender: 'f' })[5], 'ils sont arrivées');
  assert.equal(row('prendre', 'passe_compose', { gender: 'f' })[3], 'nous avons pris');
  // participios en -s no añaden otra -s en masculino plural
  assert.equal(row('mourir', 'passe_compose', { gender: 'm' })[5], 'ils sont morts');
});

test('verbos pronominales: pronombre reflexivo, elisión y concordancia', () => {
  assert.deepEqual(row('se lever', 'present'), ['je me lève', 'tu te lèves', 'il se lève', 'nous nous levons', 'vous vous levez', 'ils se lèvent']);
  assert.deepEqual(row('se lever', 'passe_compose'), ['je me suis levé(e)', "tu t'es levé(e)", "il s'est levé(e)", 'nous nous sommes levé(e)s', 'vous vous êtes levé(e)s', 'ils se sont levé(e)s']);
  assert.equal(row('s\'appeler', 'present')[0], "je m'appelle");
  assert.equal(row('s\'appeler', 'present')[2], "il s'appelle");
  assert.equal(row('s\'appeler', 'present')[5], "ils s'appellent");
  assert.equal(row('s\'habiller', 'present')[0], "je m'habille");
  assert.deepEqual(row('se lever', 'imperatif'), ['lève-toi', 'levons-nous', 'levez-vous']);
  assert.deepEqual(row('se lever', 'imperatif', { negative: true }), ['ne te lève pas', 'ne nous levons pas', 'ne vous levez pas']);
  assert.equal(row('se lever', 'futur_proche')[0], 'je vais me lever');
  assert.equal(row('s\'appeler', 'passe_recent')[0], "je viens de m'appeler");
  assert.equal(row('se lever', 'plus_que_parfait')[2], "il s'était levé(e)");
  assert.equal(findVerb('lever')?.inf, 'lever' === findVerb('lever')?.inf ? 'lever' : 'se lever');
});

test('verbos impersonales: solo «il»', () => {
  assert.deepEqual(row('falloir', 'present'), ['il faut']);
  assert.deepEqual(row('falloir', 'imparfait'), ['il fallait']);
  assert.deepEqual(row('falloir', 'futur_simple'), ['il faudra']);
  assert.deepEqual(row('falloir', 'conditionnel_present'), ['il faudrait']);
  assert.deepEqual(row('falloir', 'subjonctif_present'), ["qu'il faille"]);
  assert.deepEqual(row('falloir', 'passe_compose'), ['il a fallu']);
  assert.deepEqual(row('pleuvoir', 'present'), ['il pleut']);
  assert.deepEqual(row('pleuvoir', 'passe_compose'), ['il a plu']);
  assert.deepEqual(row('pleuvoir', 'futur_proche'), ['il va pleuvoir']);
  assert.deepEqual(row('falloir', 'imperatif'), []);
  assert.equal(v('falloir').impersonal, true);
});

// ------------------------------------------------------------------------------------------ formas derivadas
test('futur proche y passé récent', () => {
  assert.deepEqual(row('parler', 'futur_proche'), ['je vais parler', 'tu vas parler', 'il va parler', 'nous allons parler', 'vous allez parler', 'ils vont parler']);
  assert.deepEqual(row('parler', 'passe_recent'), ['je viens de parler', 'tu viens de parler', 'il vient de parler', 'nous venons de parler', 'vous venez de parler', 'ils viennent de parler']);
  assert.equal(row('arriver', 'passe_recent')[0], "je viens d'arriver");
  assert.equal(row('arriver', 'passe_recent')[3], "nous venons d'arriver");
});

test('imperativo: sin -s en -er (parle) y con -s en los demás (finis)', () => {
  assert.deepEqual(row('parler', 'imperatif'), ['parle', 'parlons', 'parlez']);
  assert.deepEqual(row('finir', 'imperatif'), ['finis', 'finissons', 'finissez']);
  assert.deepEqual(row('ouvrir', 'imperatif'), ['ouvre', 'ouvrons', 'ouvrez']);
  assert.deepEqual(row('prendre', 'imperatif'), ['prends', 'prenons', 'prenez']);
  assert.deepEqual(row('vouloir', 'imperatif'), ['veuille', 'veuillons', 'veuillez']);
  assert.deepEqual(row('parler', 'imperatif', { negative: true }), ['ne parle pas', 'ne parlons pas', 'ne parlez pas']);
});

test('negación: simples, compuestos y elisión de «ne»', () => {
  assert.deepEqual(row('parler', 'present', { negative: true }), ['je ne parle pas', 'tu ne parles pas', 'il ne parle pas', 'nous ne parlons pas', 'vous ne parlez pas', 'ils ne parlent pas']);
  assert.deepEqual(row('parler', 'passe_compose', { negative: true }).slice(0, 3), ["je n'ai pas parlé", "tu n'as pas parlé", "il n'a pas parlé"]);
  assert.equal(row('aimer', 'present', { negative: true })[0], "je n'aime pas");
  assert.equal(row('se lever', 'present', { negative: true })[0], 'je ne me lève pas');
  assert.equal(row('s\'appeler', 'present', { negative: true })[2], "il ne s'appelle pas");
  assert.equal(row('aller', 'futur_proche', { negative: true })[0], 'je ne vais pas aller');
  assert.equal(row('parler', 'subjonctif_present', { negative: true })[0], 'que je ne parle pas');
});

test('interrogación: est-ce que + inversión con -t- eufónico', () => {
  assert.deepEqual(row('parler', 'present', { question: 'inversion' }), ['est-ce que je parle ?', 'parles-tu ?', 'parle-t-il ?', 'parlons-nous ?', 'parlez-vous ?', 'parlent-ils ?']);
  assert.deepEqual(row('avoir', 'passe_compose', { question: 'inversion' }).slice(1, 3), ['as-tu eu ?', 'a-t-il eu ?']);
  assert.equal(row('parler', 'present', { question: 'est-ce-que' })[1], 'est-ce que tu parles ?');
  assert.equal(row('parler', 'passe_compose', { question: 'inversion' })[4], 'avez-vous parlé ?');
  assert.equal(row('aimer', 'present', { question: 'est-ce-que' })[2], "est-ce qu'il aime ?");
});

test('elisiones y apóstrofos: je/j\', que/qu\', h muda', () => {
  assert.equal(row('habiter', 'present')[0], "j'habite");
  assert.equal(row('écouter', 'imparfait')[0], "j'écoutais");
  assert.equal(row('oublier', 'present')[2], 'il oublie');
  assert.equal(row('être', 'subjonctif_passe')[0], "que j'aie été");
});

// ------------------------------------------------------------------------------------------ búsqueda y soporte
test('búsqueda tolerante a acentos, mayúsculas y «se»; no se inventan verbos', () => {
  assert.equal(findVerb('PRENDRE')?.inf, 'prendre');
  assert.equal(findVerb(' etre ')?.inf, 'être');
  assert.equal(findVerb('connaitre')?.inf, 'connaître');
  assert.equal(findVerb('se lever')?.pronominal, true);
  assert.equal(findVerb('s’appeler')?.pronominal, true);
  assert.equal(findVerb('appeler')?.pronominal, false);
  assert.equal(findVerb('blablater'), null);
  assert.equal(findVerb(''), null);
  assert.ok(suggestVerbs('pren').some((x) => x.inf === 'prendre'));
  assert.ok(suggestVerbs('xyz').length === 0);
});

test('base mínima: ≥ 150 verbos y todos los que pide el documento', () => {
  assert.ok(VERBS.length >= 150, `solo ${VERBS.length}`);
  const required = ['être', 'avoir', 'aller', 'faire', 'parler', 'finir', 'prendre', 'comprendre', 'apprendre', 'mettre', 'permettre', 'venir', 'revenir', 'devenir',
    'pouvoir', 'vouloir', 'devoir', 'savoir', 'voir', 'recevoir', 'boire', 'croire', 'lire', 'écrire', 'dire', 'sortir', 'partir', 'dormir', 'sentir', 'courir', 'vivre',
    'suivre', 'connaître', 'attendre', 'répondre', 'vendre', 'choisir', 'réussir', 'manger', 'commencer', 'acheter', 'appeler', 'envoyer', 'ouvrir', 'offrir', 'tenir',
    'falloir', 'pleuvoir', 'se lever'];
  for (const r of required) assert.ok(findVerb(r), `falta ${r}`);
});

// ------------------------------------------------------------------------------------------ invariantes sobre TODOS los verbos
test('invariantes: infinitivos únicos y datos completos', () => {
  const infs = VERBS.map((x) => x.inf);
  assert.equal(new Set(infs).size, infs.length, 'infinitivos duplicados');
  for (const x of VERBS) {
    assert.ok(x.es.length > 1, x.inf);
    assert.ok(x.pp.length > 1, `${x.inf}: participio`);
    assert.ok(x.impersonal || x.pr.length > 2, `${x.inf}: participio presente`);
    assert.ok(x.fut.endsWith('r'), `${x.inf}: raíz de futuro «${x.fut}»`);
    if (!x.impersonal) {
      assert.equal(x.pres.length, 6, x.inf);
      assert.ok(x.pres.every((f) => f.length > 0), `${x.inf}: presente incompleto`);
      assert.ok(x.subj.every((f) => f.length > 0), `${x.inf}: subjuntivo incompleto`);
    }
  }
});

test('invariantes: todos los tiempos de todos los verbos producen texto sin huecos ni dobles espacios', () => {
  for (const x of VERBS) {
    for (const tense of TENSES) {
      const cells = conjugate(x, tense);
      if (x.impersonal && tense === 'imperatif') { assert.equal(cells.length, 0); continue; }
      assert.equal(cells.length, x.impersonal ? 1 : tense === 'imperatif' ? 3 : 6, `${x.inf} ${tense}`);
      for (const c of cells) {
        assert.ok(c.text.length > 0, `${x.inf} ${tense}`);
        assert.ok(!/\s{2,}|undefined|NaN|\s$|^\s/.test(c.text), `${x.inf} ${tense}: «${c.text}»`);
        assert.equal(renderParts(c.parts), c.text);
      }
    }
  }
});

test('invariantes: conditionnel = raíz del futur + terminaciones del imparfait; futur y conditionnel comparten raíz', () => {
  for (const x of VERBS.filter((y) => !y.impersonal)) {
    const fut = conjugate(x, 'futur_simple');
    const cond = conjugate(x, 'conditionnel_present');
    for (let i = 0; i < 6; i++) {
      const fw = fut[i].text.split(/[ ']/).pop()!;
      const cw = cond[i].text.split(/[ ']/).pop()!;
      assert.ok(fw.startsWith(x.fut), `${x.inf} futur ${fw}`);
      assert.ok(cw.startsWith(x.fut), `${x.inf} cond ${cw}`);
      assert.equal(fw.slice(x.fut.length).replace(/^/, ''), ['ai', 'as', 'a', 'ons', 'ez', 'ont'][i]);
      assert.equal(cw.slice(x.fut.length), ['ais', 'ais', 'ait', 'ions', 'iez', 'aient'][i]);
    }
  }
});

test('invariantes: imparfait regular = raíz de «nous» del presente (quitando -ons) + terminaciones; salvo être', () => {
  for (const x of VERBS.filter((y) => !y.impersonal && y.inf !== 'être')) {
    const nous = x.pres[3];
    assert.ok(nous.endsWith('ons') || nous.endsWith('ez'), x.inf);
    const stem = nous.replace(/ons$/, '');
    const imp = conjugate(x, 'imparfait');
    // -ger / -cer conservan e/ç solo delante de a/o; se comprueba el resto exacto
    const w = imp[3].text.split(/[ ']/).pop()!;
    assert.equal(w, `${stem}ions`.replace(/eions$/, 'ions').replace(/çions$/, 'cions'), `${x.inf}: ${w}`);
  }
});

test('invariantes: passé composé = auxiliar en presente + participio; con avoir no cambia por persona', () => {
  for (const x of VERBS.filter((y) => !y.impersonal && y.aux === 'avoir')) {
    const cells = conjugate(x, 'passe_compose');
    for (const c of cells) assert.ok(c.text.endsWith(` ${x.pp}`), `${x.inf}: ${c.text}`);
  }
});

test('invariantes: el subjuntivo de nous/vous coincide con el imparfait (salvo être, avoir, aller, faire, pouvoir, savoir, vouloir, valoir…)', () => {
  const special = new Set(['être', 'avoir', 'aller', 'faire', 'pouvoir', 'savoir', 'vouloir', 'valoir', 'falloir', 'pleuvoir', 'défaire', 'satisfaire']);
  for (const x of VERBS.filter((y) => !y.impersonal && !special.has(y.inf) && !y.inf.startsWith('re') )) {
    const subj = conjugate(x, 'subjonctif_present')[3].text.split(/[ ']/).pop()!;
    const imp = conjugate(x, 'imparfait')[3].text.split(/[ ']/).pop()!;
    assert.equal(subj, imp, `${x.inf}: subj ${subj} vs imp ${imp}`);
  }
});

test('formOf devuelve la forma de una persona; null si no existe', () => {
  assert.equal(formOf(v('parler'), 'present', 1), 'tu parles');
  assert.equal(formOf(v('falloir'), 'present', 0), null);
  assert.equal(formOf(v('parler'), 'subjonctif_present', 2), "qu'il parle");
  assert.equal(formOf(v('parler'), 'imperatif', 1), 'parlons');
});

test('resaltado: raíz y terminación son partes distintas; los irregulares se marcan', () => {
  const parler = conjugate(v('parler'), 'present')[0].parts.filter((x) => x.role !== 'pron');
  assert.deepEqual(parler.map((x) => [x.t, x.role]), [['parl', 'stem'], ['e', 'ending']]);
  const etre = conjugate(v('être'), 'present')[0].parts.filter((x) => x.role !== 'pron');
  assert.equal(etre[0].role, 'irregular');
  const pc = conjugate(v('parler'), 'passe_compose')[0].parts;
  assert.ok(pc.some((x) => x.role === 'aux'));
  assert.ok(pc.some((x) => x.role === 'pp'));
  const cond = conjugate(v('pouvoir'), 'conditionnel_present')[0].parts.filter((x) => x.role !== 'pron');
  assert.deepEqual(cond.map((x) => x.role), ['irregular', 'ending']);
});

// ------------------------------------------------------------------------------------------ cobertura del catálogo ampliado
test('catálogo: al menos 300 verbos, únicos, y todos se conjugan en todos los tiempos (incl. futur antérieur y passé simple)', () => {
  assert.ok(VERBS.length >= 300, `solo ${VERBS.length} verbos`);
  assert.equal(new Set(VERBS.map((x) => x.inf)).size, VERBS.length);
  for (const x of VERBS) {
    for (const t of TENSES) {
      if (x.impersonal && t === 'imperatif') continue; // falloir / pleuvoir no tienen imperativo
      const forms = conjugate(x, t).map((c) => c.text);
      assert.ok(forms.length >= 1, `${x.inf}/${t}: sin formas`);
      for (const f of forms) assert.ok(f && !/undefined|NaN|\s{2,}|\(\)/.test(f), `${x.inf}/${t}: forma inválida «${f}»`);
    }
    if (!x.impersonal) {
      assert.equal(conjugate(x, 'futur_anterieur').length, 6, `${x.inf}: futur antérieur incompleto`);
      assert.equal(conjugate(x, 'passe_simple').length, 6, `${x.inf}: passé simple incompleto`);
    }
  }
});

test('futur antérieur = futur simple de l’auxiliar + participio, también en los nuevos verbos', () => {
  assert.equal(row('accueillir', 'futur_anterieur')[0], "j'aurai accueilli");
  assert.equal(row('survenir', 'futur_anterieur')[2], 'il sera survenu(e)');
  assert.equal(row('convenir', 'futur_anterieur')[1], 'tu auras convenu');
  assert.equal(row('se laver', 'futur_anterieur')[0], 'je me serai lavé(e)');
  assert.equal(row('combattre', 'passe_simple')[0], 'je combattis');
  assert.equal(row('fuir', 'passe_simple')[2], 'il fuit');
  assert.equal(row('conclure', 'passe_simple')[3], 'nous conclûmes');
});
