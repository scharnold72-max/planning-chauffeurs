/* AS Calendrier — AS Déplacements. Open Journey Planner 2.0. */
(function(){
'use strict';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const direct=(n,k)=>n&&Array.from(n.children||[]).find(e=>e.localName===k);
const all=(n,k)=>n?Array.from(n.getElementsByTagNameNS('*',k)):[];
const val=(n,k)=>direct(n,k)?.textContent.trim()||'';
const named=(n,k)=>val(direct(n,k),'Text')||val(n,k);
const hh=s=>{const d=new Date(s);return Number.isFinite(+d)?new Intl.DateTimeFormat('fr-CH',{timeZone:'Europe/Zurich',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(d):'—'};
const mins=s=>{const m=/^P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(s);return m?Math.ceil((+m[1]||0)*1440+(+m[2]||0)*60+(+m[3]||0)+(+m[4]||0)/60):null};
const duration=s=>{const m=mins(s);return m===null?'':m>=60?Math.floor(m/60)+' h '+String(m%60).padStart(2,'0'):m+' min'};
function parse(r){
 const doc=new DOMParser().parseFromString(r.xml,'application/xml');
 if(doc.querySelector('parsererror'))throw Error('Réponse de transport illisible.');
 let delivery=all(doc,'OJPLocationInformationDelivery')[0]||all(doc,'OJPTripDelivery')[0];
 if(delivery&&val(delivery,'Status')==='false')throw Error('Aucun résultat disponible pour cette recherche.');
 return doc;
}
// Catalogue GTFS FP2027 du 19.12.2026, mêmes arrêts que le module Lignes TL.
const TL_STOPS=[["Lausanne, Maladière",46.517523,6.604872,"8592068"],["Lausanne, Montoie",46.518135,6.608798,"8592080"],["Lausanne, Batelière",46.516373,6.612759,"8591983"],["Lausanne, Riant-Cour",46.515507,6.616469,"8592110"],["Lausanne, Cèdres",46.514747,6.619137,"8592005"],["Lausanne, jardin botanique",46.512478,6.623647,"8591985"],["Lausanne, Cour",46.512769,6.625767,"8592024"],["Lausanne, Dapples",46.514487,6.62556,"8592027"],["Lausanne, Epinettes",46.516119,6.62592,"8592040"],["Lausanne, gare",46.517108,6.631435,"8592050"],["Lausanne, Mirabeau",46.516892,6.634876,"8592072"],["Lausanne, Georgette",46.517461,6.637984,"8592051"],["Lausanne, St-François",46.51955,6.632944,"8579254"],["Lausanne, Bel-Air",46.522301,6.629154,"8591988"],["Lausanne, Riponne-M. Béjart",46.523228,6.631094,"8590442"],["Lausanne, Valentin",46.524551,6.631417,"8592125"],["Lausanne, Druey-Collège",46.528271,6.630797,"8592034"],["Lausanne, Oiseaux",46.530898,6.629558,"8592085"],["Lausanne, casernes",46.53206,6.627662,"8592003"],["Lausanne, Stade Olympique",46.534167,6.625991,"8592116"],["Lausanne, Parc Vélodrome",46.536268,6.623674,"8592088"],["Lausanne, Bois-Gentil",46.538666,6.622308,"8591996"],["Lausanne, Blécherette",46.542219,6.621033,"8591994"],["Lausanne, Druey",46.529779,6.627806,"8592033"],["Ecublens VD, EPFL/Colladon",46.51806,6.56222,"8510727"],["Ecublens VD, Campus des médias",46.517504,6.570449,"8511813"],["Ecublens VD, Champagne",46.518332,6.573242,"8591945"],["Ecublens VD, Blévallaire",46.519538,6.576979,"8596053"],["Ecublens VD, allée de Dorigny",46.520496,6.582693,"8591950"],["Lausanne, Bourdonnette",46.523382,6.591388,"8501210"],["Lausanne, Sablons",46.522239,6.595898,"8592114"],["Lausanne, Bois de Vaux",46.518864,6.600407,"8591995"],["St-Sulpice VD, Parc Scient.",46.516465,6.563145,"8595223"],["St-Sulpice VD, Pré-Fleuri",46.515353,6.560702,"8510528"],["Prilly-Malley, Galicien",46.528216,6.60365,"8592049"],["Lausanne, Halle de Sébeillon",46.526485,6.608259,"8592103"],["Lausanne, Prélaz",46.526312,6.612831,"8592102"],["Lausanne, Recordon",46.525305,6.618473,"8592109"],["Lausanne, Boston",46.523716,6.622785,"8592001"],["Lausanne, Chauderon",46.523265,6.625749,"8592010"],["Lausanne, Tunnel",46.526201,6.634481,"8504176"],["Lausanne, Mémise",46.527802,6.633061,"8592071"],["Lausanne, Grande-Borde",46.529891,6.631929,"8592053"],["Lausanne, Vieux-Moulin",46.532257,6.629809,"8592132"],["Lausanne, Pont Chauderon",46.523166,6.624419,"8592096"],["Lausanne, Cécil",46.520718,6.622722,"8592004"],["Lausanne, Maladière-Lac",46.516088,6.605663,"8593838"],["Lausanne, Théâtre de Vidy",46.513628,6.612229,"8592121"],["Lausanne, Bellerive",46.511235,6.617736,"8591989"],["Lausanne, Pêcheurs",46.509449,6.620503,"8592090"],["Lausanne, Ouchy-Olympique",46.507112,6.625929,"8592086"],["Lausanne, Beau-Rivage",46.508348,6.627644,"8591986"],["Lausanne, Jordils",46.510228,6.628552,"8592061"],["Lausanne, Croix d'Ouchy",46.512132,6.629746,"8592026"],["Lausanne, Mont-Fleuri",46.514277,6.631642,"8592079"],["Lausanne, Closelet",46.515415,6.633052,"8592020"],["Lausanne, Vinet",46.526813,6.628121,"8592135"],["Lausanne, Beaulieu-Jomini",46.527381,6.62574,"8592060"],["Lausanne, Beaulieu",46.528228,6.623431,"8591984"],["Lausanne, Presbytère",46.52931,6.621042,"8592104"],["Lausanne, Bergières",46.531003,6.61823,"8591992"],["Lausanne, Grey",46.533636,6.618895,"8592057"],["Lausanne, Pierrefleur",46.534952,6.616505,"8592094"],["Lausanne, Parc Rivier",46.53633,6.61532,"8592087"],["Lausanne, Désert",46.539247,6.61249,"8592030"],["Lausanne, Boisy",46.532672,6.618464,"8591998"],["Lausanne, Villard",46.51963,6.623629,"8592134"],["Lausanne, St-Roch",46.525731,6.626324,"8592120"],["Lausanne, Mont-Blanc",46.530428,6.627222,"8592076"],["Lausanne, Rouvraie",46.532566,6.631813,"8592111"],["Lausanne, Motte",46.533759,6.633483,"8592082"],["Lausanne, Forêt",46.535873,6.633421,"8592047"],["Lausanne, Bellevaux",46.53903,6.633798,"8587357"],["Lausanne, Entre-Bois",46.540767,6.632136,"8595004"],["Le Mont-sur-L., Rionzi/collège",46.544313,6.630034,"8511245"],["Le Mont-sur-L., Maillefer",46.54191,6.628273,"8595005"],["Lausanne, Faverges",46.51377,6.646042,"8592043"],["Lausanne, chemin du Cap",46.514636,6.649456,"8592012"],["Lausanne, Bonne-Espérance",46.515248,6.650201,"8591999"],["Lausanne, avenue du Léman",46.515804,6.645539,"8591981"],["Lausanne, Eglantine",46.516737,6.641029,"8592038"],["Lausanne, Hôpital ophtalmique",46.527406,6.621787,"8511845"],["Lausanne, Aubépines",46.527387,6.619227,"8591980"],["Lausanne, Dranse",46.530471,6.616227,"8592032"],["Lausanne, Béthanie",46.534668,6.613388,"8591993"],["Lausanne, Rapille",46.536843,6.612122,"8592107"],["Prilly, Mont-Goulin",46.538913,6.610954,"8592187"],["Prilly, Coudraie",46.540346,6.609768,"8592176"],["Lausanne, Gymnase de Beaulieu",46.525552,6.62212,"8592035"],["Lausanne, Chauderon-Ale",46.523821,6.627267,"8592011"],["Lausanne, Eugène-Rambert",46.51526,6.648198,"8510574"],["Lausanne, Trabandan",46.514512,6.644389,"8592123"],["Renens VD, gare",46.53777,6.57901,"8530749"],["Renens VD, Hôtel-de-Ville/ECAL",46.53591,6.585945,"8592213"],["Renens VD, Croisée/Tilleuls",46.533481,6.590715,"8592223"],["Renens VD, Perrelet",46.530317,6.597165,"8592217"],["Lausanne, Ecole des Métiers",46.524656,6.614888,"8592036"],["Lausanne, EPSIC",46.523401,6.620584,"8592041"],["Lausanne, Port-Franc",46.522103,6.627159,"8592098"],["Lausanne, Flon",46.520867,6.630663,"8591818"],["Lausanne, Figuiers",46.517096,6.612122,"8592044"],["Lausanne, Mont d'Or",46.516923,6.615212,"8592075"],["Lausanne, Fontenay",46.517065,6.618598,"8592046"],["Lausanne, Languedoc",46.518122,6.616775,"8592064"],["Lausanne, Pont Marc Dufour",46.519049,6.61805,"8592097"],["Lausanne, Bessières",46.520916,6.637499,"8589523"],["Lausanne, Ours",46.521244,6.640895,"8579237"],["Lausanne, Béthusy",46.522233,6.646788,"8588431"],["Lausanne, Allières/CHUV",46.524099,6.647605,"8591978"],["Lausanne, Virgile-Rossel",46.52612,6.648494,"8592136"],["Lausanne, Vallonnette",46.528451,6.64853,"8592126"],["Lausanne, Victor-Ruffy",46.531924,6.648467,"8592131"],["Lausanne, Sallaz",46.532511,6.646698,"8579238"],["Lausanne, St-Etienne",46.534816,6.64959,"8592118"],["Lausanne, Valmont",46.535199,6.655492,"8592127"],["Lausanne, Foyer",46.533432,6.659831,"8579245"],["Lausanne, Boveresses",46.535774,6.664107,"8592002"],["Lausanne, Praz-Séchaud",46.537547,6.667018,"8592101"],["Pully, Val-Vert",46.521849,6.667098,"8579256"],["Pully, Rosiaz",46.521547,6.662436,"8588434"],["Lausanne, Coudrette",46.52256,6.657846,"8592023"],["Lausanne, Chailly-Village",46.523339,6.655088,"8588432"],["Lausanne, Pont-de-Chailly",46.526386,6.651899,"8579255"],["Lausanne, Fauconnières",46.524495,6.649626,"8592042"],["Lausanne, César-Roux",46.524204,6.638056,"8510575"],["Prilly-Malley, gare/aréna",46.528234,6.601405,"8510543"],["Pully, gare",46.510308,6.65843,"8588445"],["Pully, Joliette",46.509894,6.652923,"8592182"],["Pully, C. F. Ramuz",46.50956,6.648054,"8592172"],["Pully, Pierraz-Portay",46.50935,6.643383,"8592193"],["Pully, Métairie",46.510079,6.640571,"8592186"],["Lausanne, Montchoisi",46.511477,6.637292,"8592077"],["Lausanne, Jurigoz",46.512936,6.636358,"8592062"],["Lausanne, Alpes",46.51526,6.636897,"8591979"],["Lausanne, Grangette",46.541663,6.633124,"8592055"],["Le Mont-sur-L., Rionzi",46.543547,6.632693,"8593249"],["Le Mont-sur-L., Martines",46.546772,6.631983,"8592143"],["Le Mont-sur-L., Côtes",46.549991,6.631642,"8592140"],["Le Mont-sur-L., Petit-Mont",46.554396,6.634777,"8587853"],["Le Mont-sur-L., Coppoz-Poste",46.557163,6.635541,"8593845"],["Le Mont-sur-L., Coppoz",46.560282,6.635612,"8579235"],["Le Mont-sur-L., Grand-Mont",46.563099,6.632783,"8504177"],["Lutry, Corniche",46.500799,6.694147,"8592155"],["Lutry, Voisinand",46.503816,6.686259,"8592164"],["Lutry, Grand-Pont",46.504329,6.679585,"8592150"],["Paudex, Marronnier",46.505807,6.675327,"8592167"],["Paudex, village",46.506611,6.673162,"8592169"],["Pully, Moulins",46.508911,6.669147,"8592189"],["Pully, Reymondin",46.509696,6.664942,"8592195"],["Pully, Clergère",46.511464,6.661502,"8588446"],["Pully, Montillier",46.512361,6.656912,"8592188"],["Pully, Perraudettaz",46.514209,6.654217,"8592190"],["Lausanne, St-Paul",46.527536,6.617386,"8592119"],["Lausanne, Montétan",46.530051,6.613217,"8592078"],["Lausanne, Valency",46.531392,6.611286,"8592124"],["Prilly, Huttins",46.53316,6.608699,"8592181"],["Prilly, centre",46.534439,6.605492,"8592173"],["Prilly, Corminjoz",46.536818,6.602788,"8592192"],["Renens VD, Temple de Broye",46.539475,6.597227,"8592178"],["Renens VD, Sur-la-Croix",46.541273,6.59332,"8592222"],["Renens VD, Baumettes",46.543732,6.590239,"8592203"],["Renens VD, Biondes",46.546531,6.583663,"8592204"],["Crissier, Place Centrale",46.549904,6.579468,"8588842"],["Lutry, Rive",46.501176,6.690194,"8592160"],["Lausanne, Montbenon",46.519791,6.629989,"8579253"],["Lausanne, Benj. Constant",46.51913,6.637265,"8591991"],["Lausanne, Mon Repos",46.518728,6.6412,"8592074"],["Lausanne, Chandolin",46.517393,6.644757,"8592009"],["Lausanne, Mousquines",46.516812,6.646734,"8592083"],["Lausanne, Floreyres",46.51717,6.648674,"8592045"],["Lausanne, Verdeil",46.518227,6.649671,"8592129"],["Lausanne, Provence nord",46.52413,6.606067,"8592105"],["Lausanne,Vallée de la Jeunesse",46.523234,6.607639,"8593844"],["Lausanne, Provence sud",46.521763,6.608241,"8592106"],["Lausanne, Cottages",46.521299,6.610145,"8592021"],["Lausanne, Montelly",46.520823,6.612634,"8501207"],["Lausanne, Belvédère",46.520848,6.616936,"8591990"],["Lausanne, Tivoli",46.521139,6.621078,"8592122"],["Lausanne, Barre",46.525743,6.636062,"8591982"],["Lausanne, Vulliemin",46.527709,6.633897,"8592138"],["Lausanne, Petit Château",46.527789,6.635657,"8592091"],["Lausanne, Hermitage",46.529853,6.636259,"8592059"],["Lausanne, Lisière",46.532486,6.637732,"8592067"],["Lausanne, Signal",46.532678,6.640625,"8592115"],["Lausanne, Chocolatière",46.536169,6.641092,"8592016"],["Lausanne, Lac Sauvabelin",46.53811,6.639107,"8592063"],["Lausanne, Cascades",46.540254,6.641164,"8592137"],["Lausanne, Libellules",46.540594,6.644263,"8592066"],["Lausanne, Grand Vennes",46.540118,6.646078,"8592054"],["Crissier, Jura",46.541916,6.573368,"8593815"],["Crissier, Vernie",46.544153,6.570116,"8591939"],["Crissier, Arc-en-Ciel",46.545376,6.568131,"8591935"],["Bussigny, Croix de Plan",46.547853,6.564044,"8591930"],["Bussigny, Buyère",46.550121,6.56355,"8591931"],["Bussigny, Cocagne",46.554785,6.561915,"8594177"],["Bussigny, Rente",46.557101,6.562579,"8594178"],["Villars-Ste-Croix, Croix-Péage",46.560875,6.565319,"8588846"],["Lausanne, Clochatte",46.542756,6.638496,"8592019"],["Lausanne, Piécettes",46.541879,6.635783,"8592092"],["Lausanne, Pavement",46.54089,6.633995,"8592089"],["Renens VD, Florissant",46.530787,6.598817,"8592211"],["Renens VD, Roche",46.532974,6.598539,"8511874"],["Renens VD, Vorsiaz",46.535384,6.598153,"8592207"],["Renens VD, Bourg-Dessus",46.538079,6.595386,"8592206"],["Crissier, bourg",46.553691,6.577015,"8588843"],["Crissier, Timonet",46.555773,6.573701,"8588845"],["Paudex, Verrière",46.506092,6.670296,"8592168"],["Pully, Vignes",46.507242,6.665284,"8592199"],["Pully, port",46.506716,6.660604,"8588439"],["Pully, Somais",46.506747,6.657415,"8588440"],["Pully, Châtaignier",46.506444,6.652689,"8588441"],["Pully, Verney",46.5065,6.649572,"8592198"],["Pully, Bourdonnière",46.506524,6.647021,"8592170"],["Pully, Tour Haldimand",46.506679,6.641775,"8592197"],["Lausanne, Denantou",46.507866,6.639242,"8592029"],["Lausanne, Musée Olympique",46.509962,6.63528,"8592084"],["Lausanne, Beau-Site",46.535218,6.620772,"8591987"],["Lausanne, Grattapaille",46.536713,6.618859,"8592056"],["Lausanne, Bossons",46.53929,6.617233,"8592000"],["Lausanne, sports UNIL-EPFL",46.520959,6.586052,"8595937"],["Lausanne, Parc Bourget",46.518839,6.593643,"8595939"],["Lausanne, Siège du CIO",46.517541,6.599015,"8595934"],["Lausanne, Stade de Coubertin",46.515365,6.603093,"8595935"],["Lausanne, Vidy-Port",46.515044,6.607765,"8595938"],["Lausanne, Parc Musée Olympique",46.506889,6.63466,"8595933"],["Lausanne, Tour Haldimand-Lac",46.505381,6.640688,"8595936"],["Chavannes-R., Glycines",46.536293,6.576315,"8593869"],["Renens VD, Simplon",46.534247,6.581956,"8510400"],["Renens VD, Censuy",46.532282,6.583995,"8592209"],["Renens VD, piscine",46.530354,6.585298,"8595534"],["Chavannes-R., Talluchet",46.528537,6.583286,"8510422"],["Chavannes-R., Campus Santé",46.526553,6.584489,"8595602"],["Lausanne, Bourdonnette nord",46.524798,6.589232,"8595521"],["Lausanne, Maladière-Figuiers",46.516904,6.606678,"8593837"],["Lausanne, Délices",46.511909,6.627851,"8592028"],["Lausanne, Elysée",46.510827,6.632334,"8592039"],["St-Sulpice VD, Venoge sud",46.512707,6.546589,"8579231"],["St-Sulpice VD, Laviau",46.511273,6.550587,"8588156"],["St-Sulpice VD, Chantres",46.510475,6.553497,"8588155"],["St-Sulpice VD, centre",46.510042,6.558088,"8588158"],["St-Sulpice VD, Bochet",46.513313,6.559498,"8588157"],["St-Sulpice VD, Russel",46.515241,6.564726,"8592226"],["St-Sulpice VD, Pâqueret",46.516552,6.570646,"8592227"],["Ecublens VD, Argand",46.520718,6.571904,"8591944"],["Ecublens VD, UNIL-Sorge",46.522189,6.573593,"8501213"],["Chavannes-R., Mouline",46.526158,6.579504,"8594987"],["Chavannes-R., Berges",46.527511,6.575021,"8594986"],["Chavannes-R., Plaine",46.52876,6.572434,"8593867"],["Chavannes-R., Cèdres",46.530465,6.573153,"8507227"],["Chavannes-R., Concorde",46.531998,6.574626,"8593868"],["Chavannes-R., Planta",46.534383,6.572946,"8591933"],["Prilly-Malley, gare",46.527418,6.602986,"8511846"],["Lausanne, Malley",46.524136,6.601234,"8501209"],["Renens VD, Longemalle",46.525626,6.596455,"8592215"],["Renens VD, Marais",46.52727,6.592637,"8592210"],["Renens VD, rue du Lac",46.528939,6.590212,"8592219"],["Renens VD, Caudray",46.531825,6.586241,"8592218"],["Chavannes-R., Préfaully",46.533642,6.579135,"8593866"],["Renens VD, 1er Août",46.536824,6.581956,"8592200"],["Crissier, Chicorée",46.540742,6.579701,"8510421"],["Crissier, Noutes",46.543819,6.579468,"8588840"],["Crissier, scierie",46.547322,6.579261,"8588841"],["Villars-Ste-Croix, Colice",46.562716,6.566361,"8595978"],["Villars-Ste-Croix, Le Sansy",46.568256,6.565176,"8588848"],["Villars-Ste-Croix, village",46.568034,6.561609,"8588847"],["Villars-Ste-Croix, En Coulaye",46.565792,6.559166,"8583748"],["Mex VD, Faraz",46.566218,6.550623,"8594270"],["St-Sulpice VD, Venoge nord",46.513987,6.545853,"8594988"],["Ecublens VD, Champs-Courbes",46.516608,6.550479,"8591959"],["Ecublens VD, Montaney",46.518172,6.551988,"8594890"],["Ecublens VD, Renges",46.522579,6.555294,"8591956"],["Ecublens VD, En Enjalin",46.524575,6.55719,"8591949"],["Ecublens VD, Perrettes",46.526368,6.558537,"8591954"],["Ecublens VD, Villars",46.529353,6.561061,"8591961"],["Ecublens VD, Pontet",46.529606,6.566164,"8588873"],["Ecublens VD, Veilloud",46.531281,6.56452,"8591960"],["Ecublens VD, Stand",46.532764,6.562543,"8591957"],["Ecublens VD, place de sport",46.535205,6.564071,"8591955"],["Ecublens VD, Croset",46.534587,6.566739,"8591948"],["Ecublens VD, Parc",46.536756,6.568266,"8591953"],["Ecublens VD, Suchet-Forêt",46.539914,6.570251,"8591958"],["Ecublens VD, Epenex/Pont-Bleu",46.538425,6.575398,"8510721"],["Renens VD, gare/Epenex",46.537183,6.577923,"8511875"],["Prilly, Flumeaux",46.530712,6.601342,"8592179"],["Prilly, Grand Vigne",46.531633,6.60365,"8592180"],["Prilly, Chasseur",46.539766,6.606974,"8592175"],["Bussigny, gare",46.547773,6.552428,"8581914"],["Bussigny, Grand-Record",46.550084,6.551907,"8581918"],["Bussigny, St-Germain",46.551171,6.545476,"8505529"],["Bussigny, Jordil",46.552203,6.547245,"8506907"],["Bussigny, Tatironne",46.55266,6.54941,"8506905"],["Bussigny, Sottelles",46.555298,6.550704,"8506903"],["Bussigny, Sauge",46.5556,6.553695,"8581920"],["Bussigny, Vieux-Four",46.553636,6.557378,"8581921"],["Bussigny, Condémine",46.555446,6.560612,"8581916"],["Bussigny, Sullens",46.552771,6.561241,"8581924"],["Bussigny, Riettaz",46.553537,6.559399,"8581922"],["Crissier, Marcolet",46.546939,6.574922,"8593816"],["Crissier, Mongevon",46.548502,6.573332,"8595516"],["Crissier, Lentillières",46.55093,6.572416,"8595986"],["Crissier, Feleire",46.551467,6.57044,"8593817"],["Crissier, Closalet",46.553543,6.569523,"8591936"],["Renens VD, Industrie",46.540859,6.581201,"8592214"],["Renens VD, 1er Mai",46.540742,6.583456,"8592201"],["Renens VD, Saugiaz",46.540161,6.586475,"8592220"],["Renens VD, Borjod",46.539698,6.588999,"8592205"],["Renens VD, Follieu",46.539574,6.592942,"8592212"],["Renens VD, Avenir",46.538208,6.583537,"8592202"],["Renens VD, 14 Avril",46.539179,6.580088,"8588839"],["Lausanne, Montolieu",46.543152,6.644039,"8592081"],["Lausanne, Cigale",46.543331,6.647291,"8592018"],["Lausanne, Abeilles",46.540964,6.647767,"8591977"],["Lausanne, Boissonnet",46.538678,6.646365,"8591997"],["Lausanne, Praz-Berthoud",46.536973,6.647901,"8592099"],["Lausanne, Champ-Rond",46.531979,6.648512,"8592008"],["Lausanne, Devin",46.53015,6.65207,"8592031"],["Lausanne, Rozavère",46.528803,6.655411,"8592112"],["Lausanne, Les Chavannes",46.530577,6.658205,"8592065"],["Lausanne, Craivavers",46.531318,6.659184,"8592025"],["Epalinges, Croisettes",46.543312,6.661601,"8579239"],["Epalinges, Vaugueny",46.544727,6.658645,"8511383"],["Epalinges, Florimont",46.54844,6.659032,"8593820"],["Epalinges, Montéclard",46.551362,6.662248,"8593822"],["Epalinges, Bois-de-Ban",46.554797,6.665463,"8593819"],["Epalinges, Ballègue",46.554822,6.669829,"8591962"],["Epalinges, Biolleyre",46.552728,6.667988,"8591963"],["Epalinges, Polny",46.554,6.665544,"8591969"],["Epalinges, Bois-Murat",46.545123,6.654369,"8591964"],["Epalinges, Tuileries",46.544455,6.657963,"8591971"],["Epalinges, Planches",46.544468,6.667853,"8589525"],["Epalinges, Croix-Blanche",46.547656,6.670997,"8591966"],["Epalinges, Giziaux",46.548669,6.674653,"8593821"],["Epalinges, Lion d'Or",46.552592,6.682864,"8587546"],["Epalinges, Grand Chemin",46.554519,6.684095,"8591968"],["Lausanne, En Marin",46.557497,6.684328,"8504171"],["Lausanne, Vulliette",46.558374,6.681103,"8587549"],["Lausanne, Cojonnex/EHL",46.561487,6.682127,"8592037"],["Lausanne, Mauvernay",46.564563,6.688999,"8592070"],["Lausanne, Chalet-à-Gobet",46.564878,6.691497,"8587929"],["Epalinges, Girarde",46.548317,6.673027,"8591965"],["Epalinges, En Praz Bin",46.550627,6.67168,"8591967"],["Grandvaux, Pra Grana",46.502808,6.714529,"8588454"],["Aran, Pra Forny",46.505263,6.711556,"8588453"],["Lutry, Jordillon",46.509183,6.708151,"8588452"],["Lutry, Sapelle",46.512243,6.7041,"8588451"],["Lutry, Croix/Lutry",46.517312,6.702995,"8579260"],["Lutry, Echerins",46.51866,6.700201,"8588438"],["Lutry, Landar",46.51785,6.689296,"8579259"],["Belmont-sur-L., Blessoney",46.519569,6.683951,"8579258"],["Belmont-sur-L., centre",46.519952,6.678211,"8579257"],["Belmont-sur-L., Grands Champs",46.523104,6.677195,"8588436"],["Pully, Chenaulaz",46.527078,6.672794,"8588435"],["Pully, Pré Pariset",46.518697,6.667,"8588450"],["Pully, Vallon",46.517807,6.667,"8588449"],["Pully, Boverattes",46.5162,6.66558,"8588448"],["Pully, Rochettaz",46.5139,6.663343,"8588447"],["Pully, Osches",46.509146,6.654253,"8588442"],["Pully, Roses",46.515217,6.656624,"8592196"],["Pully, Les Liaudes",46.517863,6.656534,"8592183"],["Pully, Pavillard",46.519513,6.658187,"8592191"],["Pully, Margerol",46.520032,6.661008,"8592185"],["Pully, Bruyère",46.524013,6.663011,"8592171"],["Pully, Daillettes",46.522999,6.666065,"8592177"],["Belmont-sur-L., Pâquis",46.520224,6.677133,"8595625"],["Belmont-sur-L., Rouvène",46.521479,6.674815,"8593806"],["Belmont-sur-L., Burenoz",46.521089,6.672111,"8593798"],["Belmont-sur-L., Chaffeises",46.513925,6.673764,"8593795"],["Pully,Centre Sportif Rochettaz",46.511742,6.669497,"8595191"],["Pully, Caudoz",46.511792,6.667646,"8593850"],["Pully, Ruisselet",46.512861,6.66452,"8595192"],["Belmont-sur-L., Malavaux",46.520694,6.676405,"8595190"],["Crissier, Chisaz",46.550399,6.576961,"8595148"],["Crissier, Montremoën",46.561709,6.577689,"8507632"],["Cheseaux-sur-L., Châtelard",46.578124,6.592439,"8595147"],["Cheseaux-sur-L., Martheray",46.581718,6.597227,"8577645"],["Cheseaux-sur-L., gare",46.584212,6.605106,"8570063"],["Morrens VD, village",46.589904,6.626782,"8582065"],["Cugy VD, Grillon",46.58775,6.640984,"8507540"],["Cugy VD, village",46.585453,6.640454,"8573634"],["Cugy VD, poste",46.583761,6.638784,"8504178"],["Cugy VD, Cavenette",46.580125,6.635648,"8591940"],["Le Mont-sur-L., Budron",46.575222,6.633331,"8592139"],["Le Mont-sur-L., Fougères",46.57043,6.634247,"8592142"],["Le Mont-sur-L., Etavez",46.566101,6.633987,"8592141"],["Lausanne, Chalet des Enfants",46.574098,6.670341,"8511583"],["Bussigny, Dallaz",46.5524,6.551324,"8581917"],["Vufflens-la-Ville, église",46.576982,6.539403,"8593781"],["Vufflens-la-Ville, Cuvillard",46.579668,6.535235,"8593780"],["Vufflens-la-Ville, gare",46.577043,6.531228,"8593782"],["Mex VD, Les Esserts",46.576506,6.56611,"8588850"],["Mex VD, Trésy",46.575697,6.562535,"8588851"],["Mex VD, village",46.577902,6.553776,"8588853"],["Vufflens-la-Ville,grande salle",46.581637,6.542125,"8593779"],["Penthaz, village",46.600102,6.537463,"8501299"],["Penthaz, La Vaux",46.602126,6.531408,"8570132"],["Penthalaz, Verney",46.604428,6.52892,"8581114"],["Cossonay-Penthalaz, gare",46.605391,6.52308,"8570129"],["Cossonay-Ville, centre",46.611951,6.508088,"8570109"],["Penthalaz, poste",46.609507,6.525461,"8570130"],["Cugy VD, Le Moulin",46.588898,6.642601,"8570164"],["Bretigny-sur-Morrens, croisée",46.598373,6.646985,"8570176"],["Bottens, croisée",46.61677,6.660002,"8570178"],["Bottens, La Rustériaz",46.606496,6.666514,"8570179"],["Froideville, village",46.599935,6.676252,"8570167"],["Froideville, croisée",46.60125,6.679262,"8570168"],["Froideville, Laiterie",46.600935,6.682451,"8570169"],["Lausanne, Chalet-à-Gobet/Jorat",46.564797,6.693518,"8509491"],["Lausanne, Praz-Collet",46.560023,6.696339,"8592100"],["Lausanne, Chevreuils",46.558553,6.696644,"8592015"],["Lausanne, Vers-chez-les-Blanc",46.554544,6.694784,"8587548"],["Lausanne, Molliettes",46.553,6.693581,"8592073"],["Lausanne, Chalet à Matthey",46.551109,6.691335,"8587547"],["Lausanne, Haute Combe",46.544573,6.684427,"8592058"],["Montblesson, Perronnaz",46.542379,6.679333,"8587550"],["Epalinges, Pré-d'Yverdon",46.543844,6.672758,"8591970"],["Lausanne, Vert-Bois/EHL",46.560258,6.684777,"8592130"],["Lutry, gare",46.503829,6.690158,"8593861"],["Lutry, Les Champs",46.504571,6.686888,"8592154"],["Lutry, Orzens",46.507192,6.683421,"8592158"],["Lutry, avenue William",46.509325,6.682208,"8592145"],["Lutry, Colline",46.510852,6.679064,"8592151"],["La Conversion, gare",46.5128,6.678202,"8591976"],["Lutry, Corsy-Dessous",46.51348,6.680232,"8592149"],["Lutry, Marionnettes",46.512694,6.685523,"8592157"],["Lutry, Ponfilet",46.513189,6.689475,"8592159"],["Lutry, Brûlées",46.514481,6.690464,"8592147"],["Lutry, Corsy-Dessus",46.514914,6.686304,"8592152"],["Lutry, Culturaz",46.503241,6.688586,"8593858"],["Lutry, Savuit-place",46.507272,6.693913,"8592162"],["Lutry, Bossières",46.50982,6.696967,"8593856"],["Lutry, Gravesse",46.511223,6.6958,"8592153"],["Lutry, Brélaz",46.513164,6.697542,"8592146"],["Lutry, Savoie",46.516113,6.701234,"8592161"],["Lausanne, Vigie",46.521695,6.623467,"8592133"],["Lausanne, Provence",46.523339,6.608259,"8501208"],["Chavannes-R., UNIL-Chamberonne",46.524359,6.584453,"8501211"],["Chavannes-R., UNIL-Mouline",46.524989,6.578803,"8501212"],["Ecublens VD, EPFL",46.522257,6.565697,"8501214"],["Ecublens VD, Bassenges",46.52523,6.56496,"8501215"],["Ecublens VD, Cerisaie",46.528043,6.566802,"8501216"],["Chavannes-R., Crochy",46.532962,6.57026,"8501217"],["Ecublens VD, Epenex",46.537862,6.573736,"8501218"],["Lausanne, Vennes",46.541304,6.657639,"8592128"],["Lausanne, Fourmi",46.538894,6.651037,"8592048"],["Lausanne, CHUV",46.526491,6.641541,"8592017"],["Lausanne, Grancy",46.514914,6.628848,"8592052"]].map(([name,lat,lon,id])=>({kind:'stop',name,lat,lon,ref:'ch:1:sloid:'+Number(id.slice(2))}));
const stopByRef=new Map(TL_STOPS.map(p=>[p.ref,p]));
const canonicalRef=ref=>/^85\d{5}$/.test(ref)?'ch:1:sloid:'+Number(ref.slice(2)):ref;
const normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\bsaint\b/g,'st').replace(/\bsainte\b/g,'ste').replace(/[^a-z0-9]+/g,' ').trim();
const priorities=['Lausanne, gare','Renens VD, gare','Pully, gare','Prilly-Malley, gare','Lutry, gare','Bussigny, gare'];
function rank(p,t){
 const n=normalize(p.name),stop=normalize(p.name.split(',').slice(1).join(','));
 const terms=t.split(' '),words=n.split(' ');
 if(!terms.every(term=>words.some(w=>w.startsWith(term))))return -1;
 if(terms.length>1&&(terms[0]==='st'||terms[0]==='ste')&&!words.some((w,i)=>w===terms[0]&&words[i+1]?.startsWith(terms[1])))return -1;
 if(n===t)return 1000;
 if(stop===t){const i=priorities.indexOf(p.name);return 800+(i<0?0:50-i);}
 if(stop.startsWith(t))return 600;
 if(n.startsWith(t)){const i=priorities.indexOf(p.name);return 500+(i<0?0:50-i);}
 if(n.includes(t))return 400;
 return 300;
}
function localSearch(raw){const t=normalize(raw);if(t.length<2)return [];
 return TL_STOPS.map(p=>[p,rank(p,t)]).filter(([p,r])=>r>=0).sort((a,b)=>b[1]-a[1]||a[0].name.localeCompare(b[0].name,'fr')).map(([p])=>p).slice(0,8);
}
function mergePlaces(local,remote){
 const seen=new Set();
 return [...local,...remote].filter(p=>{const k=p.kind==='stop'?canonicalRef(p.ref):normalize(p.name)+'|'+p.lat+'|'+p.lon;if(seen.has(k))return false;seen.add(k);return true}).slice(0,12);
}
function results(r){
 const doc=parse(r);
 return all(doc,'PlaceResult').map(el=>{
  const p=direct(el,'Place');if(!p)return null;
  const stop=direct(p,'StopPlace'), pos=direct(p,'GeoPosition');
  const latText=val(pos,'Latitude'),lonText=val(pos,'Longitude');
  const lat=latText?Number(latText):NaN,lon=lonText?Number(lonText):NaN;
  const ref=canonicalRef(val(stop,'StopPlaceRef'));
  const known=stopByRef.get(ref);
  const name=known?.name||named(stop,'StopPlaceName')||named(direct(p,'Address'),'Name')||named(p,'Name');
  if(!name)return null;
  if(ref)return {kind:'stop',ref,name,lat,lon};
  if(Number.isFinite(lat)&&Number.isFinite(lon))return {kind:'gps',name,lat,lon};
  return null;
 }).filter(Boolean);
}
const distance=(a,b)=>{let r=Math.PI/180,x=Math.sin((b.lat-a.lat)*r/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin((b.lon-a.lon)*r/2)**2;return Math.round(12742000*Math.asin(Math.min(1,Math.sqrt(x))))};
function timeParts(d){let p=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Zurich',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d);return Object.fromEntries(p.map(x=>[x.type,x.value]))}
function nowFields(){const p=timeParts(new Date());return [p.year+'-'+p.month+'-'+p.day,p.hour+':'+p.minute]}
function utc(date,time){
 const [y,m,d]=date.split('-').map(Number),[h,min]=time.split(':').map(Number);
 const target=Date.UTC(y,m-1,d,h,min);if(!Number.isFinite(target))throw Error('Choisissez une date et une heure.');
 let t=target;
 for(let i=0;i<3;i++){let p=timeParts(new Date(t)), represented=Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute);t+=target-represented;}
 let p=timeParts(new Date(t));if(Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute)!==target)throw Error('Cette heure n’existe pas (changement d’heure).');
 return new Date(t).toISOString();
}
function locName(n){return named(n,'StopPointName')||named(n,'Name')||'Arrêt';}
function serviceTime(n,k){const x=direct(n,k);return {time:val(x,'EstimatedTime')||val(x,'TimetabledTime'),estimated:!!val(x,'EstimatedTime')}}
// OJP 2.0 fournit le numéro public dans PublishedServiceName (et non PublishedLineName).
// Le TrainNumber des bus désigne une course interne, pas le numéro de ligne.
function transportLabel(service){
 const modeNode=direct(service,'Mode'),category=direct(service,'ProductCategory');
 const mode=val(modeNode,'PtMode').toLowerCase();
 const sub=Array.from(modeNode?.children||[]).filter(e=>/Submode$/i.test(e.localName)).map(e=>e.textContent.trim()).join(' ');
 const product=named(category,'Name'),short=named(category,'ShortName')||named(modeNode,'ShortName');
 const publicNames=['PublishedServiceName','PublishedLineName','LineName','PublicCode'].map(k=>named(service,k).trim()).filter(Boolean);
 const norm=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
 const generic=new Set(['bus','autobus','trolleybus','trolley','rail','train','zug','metro','underground','tram','tramway','bateau','ship','water','funicular','funiculaire','transport','publictransport','na','unknown','other','b','t','m'].map(norm));
 const useful=publicNames.filter(s=>!generic.has(norm(s)));
 let line=useful.find(s=>/\d/.test(s))||useful[0]||'';
 const info=[mode,sub,product,named(modeNode,'Name')].join(' ').toLowerCase();
 const metro=/metro|métro|underground|subway/.test(info)||(/^m[12]$/i.test(line)&&/^(rail|tram|metro|underground)$/.test(mode));
 const type=metro?'Métro':/trolley/.test(info)?'Trolleybus':mode==='rail'?'Train':/tram/.test(info)?'Tram':/bus|coach/.test(info)?'Bus':/funicular|funiculaire/.test(info)?'Funiculaire':/water|ship|ferry|bateau/.test(info)?'Bateau':/cable|gondola/.test(info)?'Téléphérique':'Transport';
 if(type==='Train'){
  if(/^\d+[a-z]?$/i.test(line)&&/^(?:S|R|RE|IR|IC|EC|ICE|TGV|RJX?|TER)$/i.test(short))line=short+' '+line;
  const number=val(service,'TrainNumber');
  if(!/\d/.test(line)&&/^\d+[a-z]?$/i.test(number)){
   const prefix=line||(/^(?:S|R|RE|IR|IC|EC|ICE|TGV|RJX?|TER)$/i.test(short)?short:'');
   line=(prefix?prefix+' · ':'')+'n° '+number;
  }
 }
 if(type==='Bus'||type==='Trolleybus')line=line.replace(/^(?:bus|autobus|trolleybus|B)\s+(?=\w)/i,'');
 if(type==='Métro')line=line.replace(/^(?:métro|metro)\s+/i,'');
 if(type==='Tram')line=line.replace(/^(?:tramway|tram)\s+/i,'');
 return {label:type+(line?' '+line:''),type,line};
}
function renderTrips(r){
 const doc=parse(r),trips=all(doc,'TripResult').map(x=>direct(x,'Trip')).filter(Boolean);
 if(!trips.length)return '<p class="asdp-message">Aucun itinéraire trouvé. Essayez un autre horaire.</p>';
 return trips.map((trip,i)=>{
  const legs=Array.from(trip.children).filter(n=>n.localName==='Leg');
  let cancelled=all(trip,'Cancelled').some(n=>n.textContent.trim()==='true');
  let transfers= Math.max(0,legs.filter(l=>direct(l,'TimedLeg')).length-1);
  const items=legs.map(l=>{
   const timed=direct(l,'TimedLeg'), walking=direct(l,'ContinuousLeg'),transfer=direct(l,'TransferLeg');
   if(timed){
    const a=direct(timed,'LegBoard'),b=direct(timed,'LegAlight'),service=direct(timed,'Service');
    const transport=transportLabel(service);
    const dest=named(service,'DestinationText'),dep=serviceTime(a,'ServiceDeparture'),arr=serviceTime(b,'ServiceArrival');
    const quay=named(a,'EstimatedQuay')||named(a,'PlannedQuay');
    const cancelled=all(timed,'Cancelled').some(n=>n.textContent.trim()==='true');
    let intermediates=Array.from(timed.children).filter(x=>x.localName==='LegIntermediate').map(n=>locName(n));
    return '<li><div class="asdp-leg-head"><span class="asdp-line">'+esc(transport.label)+'</span>'+(dest?'<strong>'+esc('Direction '+dest)+'</strong>':'')+'</div>'+
      (cancelled?'<p class="asdp-error">Course supprimée</p>':'')+
      '<div class="asdp-stop"><b>'+hh(dep.time)+'</b> '+esc(locName(a))+(quay?' · Quai '+esc(quay):'')+'</div>'+
      (intermediates.length?'<details><summary>'+intermediates.length+' arrêt(s) intermédiaire(s)</summary>'+intermediates.map(s=>'<div>'+esc(s)+'</div>').join('')+'</details>':'')+
      '<div class="asdp-stop"><b>'+hh(arr.time)+'</b> '+esc(locName(b))+'</div>'+
      (dep.estimated||arr.estimated?'<small>Horaire estimé si disponible</small>':'')+'</li>';
   }
   const leg=walking||transfer;if(!leg)return '';
   const type=val(leg,'TransferType'), personal=val(direct(leg,'Service'),'PersonalMode');
   const foot=personal==='foot'||type==='walk'||(!personal&&!transfer);
   const label=transfer?(type==='remainInVehicle'?'Rester à bord':foot?'Correspondance à pied':'Correspondance'):foot?'À pied':'Déplacement';
   const a=locName(direct(leg,'LegStart')),b=locName(direct(leg,'LegEnd'));
   const length=val(leg,'Length');
   return '<li class="asdp-walk"><strong>'+label+' · '+esc(duration(val(l,'Duration')||val(leg,'Duration'))||'Durée non précisée')+'</strong>'+(Number(length)>0?' · '+esc(length)+' m':'')+'<div>'+esc(a)+' → '+esc(b)+'</div></li>';
  }).join('');
  return '<article class="asdp-trip"><details '+(i===0?'open':'')+'><summary><div><strong>'+hh(val(trip,'StartTime'))+' – '+hh(val(trip,'EndTime'))+'</strong><small>'+esc(duration(val(trip,'Duration')))+' · '+transfers+' correspondance(s)'+(cancelled?' · Supprimé':'')+'</small></div><span>⌄</span></summary><ol>'+items+'</ol></details></article>';
 }).join('');
}
const style=document.createElement('style');
style.textContent=`
#asDeplacements{--dp-ink:var(--unified-ink,#203950);--dp-panel:var(--unified-panel,#fff);--dp-bg:var(--unified-day,#edf2f6);--dp-line:var(--unified-line,#d5dfe8);--dp-accent:#176fa3;width:min(94vw,680px);max-height:92dvh;box-sizing:border-box;padding:0;border:1px solid var(--dp-line);border-radius:21px;color:var(--dp-ink);background:var(--dp-panel);box-shadow:0 16px 45px #18354b44;font-family:inherit}
#asDeplacements::backdrop{background:#172a3dbb}#asDeplacements *{box-sizing:border-box}#asDeplacements header{position:sticky;top:0;z-index:2;display:flex;align-items:center;justify-content:space-between;padding:16px 18px;background:var(--dp-panel);border-bottom:1px solid var(--dp-line)}#asDeplacements h2{font-size:22px;margin:0}#asDeplacements h3{font-size:17px;margin:16px 0 8px}#asDeplacements button,#asDeplacements input,#asDeplacements select,#asDeplacements a.asdp-button{font:inherit;border:1px solid var(--dp-line);border-radius:10px;background:var(--dp-bg);color:var(--dp-ink);padding:10px;min-height:42px}#asDeplacements button:disabled{opacity:.5}#asDeplacements button{cursor:pointer}#asDeplacements .asdp-body{padding:16px;display:grid;gap:12px}#asDeplacements .asdp-place{border:1px solid var(--dp-line);border-radius:14px;padding:12px;display:grid;gap:7px;background:var(--dp-panel)}#asDeplacements label{font-size:13px;font-weight:700}#asDeplacements .asdp-row{display:flex;gap:7px;align-items:center}#asDeplacements .asdp-row input{min-width:0;flex:1;width:100%}#asDeplacements .asdp-row select{min-width:0}#asDeplacements .asdp-tools{display:flex;gap:7px;flex-wrap:wrap}#asDeplacements .asdp-tools button{font-size:13px;min-height:36px}#asDeplacements .asdp-confirm{display:grid;grid-template-columns:1fr 1fr;gap:8px}#asDeplacements .asdp-primary{background:#176fa3;color:#fff;font-weight:700;border:0}#asDeplacements [data-choices]:not(:empty){max-height:255px;overflow:auto;overscroll-behavior:contain}#asDeplacements .asdp-choice{display:block;text-align:left;width:100%;margin-top:5px;background:var(--dp-panel)}#asDeplacements .asdp-choice:hover,#asDeplacements .asdp-choice[aria-selected=true]{background:var(--dp-bg);border-color:var(--dp-accent)}#asDeplacements .asdp-choice small{margin-top:3px}#asDeplacements small{display:block;opacity:.8;font-size:12px;line-height:1.4}#asDeplacements .asdp-message{margin:4px 0;font-size:14px}#asDeplacements .asdp-error{color:#c13e52;font-weight:600}#asDeplacements .asdp-trip{border:1px solid var(--dp-line);border-radius:14px;margin-bottom:9px;overflow:hidden}#asDeplacements summary{cursor:pointer;padding:12px;list-style:none}#asDeplacements .asdp-trip>details>summary{display:flex;align-items:center;justify-content:space-between;background:var(--dp-bg)}#asDeplacements summary strong{font-size:19px}#asDeplacements ol{list-style:none;margin:0;padding:10px 14px}#asDeplacements li{border-left:3px solid #176fa3;padding:10px 0 10px 12px;margin:0 0 4px}#asDeplacements .asdp-walk{border-color:#8a9dab;font-size:14px}#asDeplacements .asdp-leg-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:14px}#asDeplacements .asdp-line{border-radius:6px;background:#176fa3;color:white;min-width:30px;text-align:center;padding:4px 8px;font-weight:700}#asDeplacements .asdp-stop{margin-top:9px;font-size:14px}#asDeplacements a.asdp-button{display:block;text-align:center;text-decoration:none}#asDeplacements [hidden]{display:none!important}#asDeplacements .asdp-time{display:grid;grid-template-columns:1fr 1fr;gap:7px}#asDeplacements .asdp-time input{width:100%;min-width:0}
`;
document.head.append(style);
const dialog=document.createElement('dialog');dialog.id='asDeplacements';
dialog.innerHTML='<header><h2>Déplacements</h2><button type="button" data-close aria-label="Fermer">✕</button></header><div class="asdp-body">'+
 ['from','to'].map((id,i)=>'<section class="asdp-place"><label for="asdp-'+id+'">'+(i?'Arrivée':'Départ')+'</label><div class="asdp-row"><input maxlength="160" type="search" id="asdp-'+id+'" placeholder="Arrêt, adresse ou lieu"><button type="button" data-search="'+id+'">Chercher</button></div><div class="asdp-tools">'+(!i?'<button type="button" data-gps>⌖ Ma position</button><button type="button" data-home>⌂ Domicile</button><button type="button" data-save>Enregistrer domicile</button>':'')+'</div><small data-selected="'+id+'"></small><div data-choices="'+id+'"></div></section>').join('')+
 '<div class="asdp-row"><button type="button" data-swap>⇅ Inverser</button><select id="asdp-moment" aria-label="Départ ou arrivée"><option value="dep">Partir à</option><option value="arr">Arriver à</option></select><button type="button" data-now>Maintenant</button></div>'+
 '<div class="asdp-time"><input id="asdp-date" type="date" aria-label="Date"><input id="asdp-time" type="time" aria-label="Heure"></div><button class="asdp-primary" type="button" data-trip>Rechercher les itinéraires</button><div role="status" data-status></div><section data-result></section><a class="asdp-button" href="https://www.sbb.ch/fr" target="_blank" rel="noopener noreferrer" data-cff>Ouvrir les CFF ↗</a></div>';
document.body.append(dialog);
const q=s=>dialog.querySelector(s), input=id=>q('#asdp-'+id), choices=id=>q('[data-choices="'+id+'"]');
let state={from:null,to:null}, busy=false, requestId=0, focus=null;
const field={from:{rev:0,timer:null,index:-1},to:{rev:0,timer:null,index:-1}};
let remoteQueue=Promise.resolve();
const resultCache=new Map();
function cancelSearch(id){const f=field[id];clearTimeout(f.timer);f.timer=null;f.rev++;f.index=-1;return f.rev;}
function closeSuggestions(id){cancelSearch(id);choices(id).replaceChildren();input(id).setAttribute('aria-expanded','false');input(id).removeAttribute('aria-activedescendant');}
const currentSession=()=>window.asDeplacementsAPI?.session()||null;
function homeKey(){const ctx=currentSession();return ctx?'as-deplacements-home:'+ctx.driver:null}
function status(s,error=false){q('[data-status]').innerHTML='<p class="asdp-message'+(error?' asdp-error':'')+'">'+esc(s)+'</p>'}
function clearResults(){q('[data-result]').replaceChildren();q('[data-status]').replaceChildren()}
function setPlace(id,p){closeSuggestions(id);state[id]=p;input(id).value=p?.name||'';q('[data-selected="'+id+'"]').textContent=p?'✓ '+p.name:'';choices(id).replaceChildren();clearResults();cff()}
function cff(){
 const a=state.from,b=state.to;const u=new URL('https://www.sbb.ch/fr');
 const numeric=p=>{
  if(p?.kind!=='stop')return null;
  if(/^\d{7}$/.test(p.ref))return p.ref;
  const match=/^ch:1:sloid:(\d{1,5})$/.exec(p.ref);
  return match?String(8500000+Number(match[1])):null;
 };
 const x=numeric(a),y=numeric(b);
 // Format de lien CFF fourni par l'utilisateur. Les adresses restent à saisir aux CFF.
 if(x&&y){u.searchParams.set('stops',a.name+'_I'+x+'~'+b.name+'_I'+y);u.searchParams.set('day',q('#asdp-date').value);u.searchParams.set('time',q('#asdp-time').value.replace(':','_'));u.searchParams.set('moment',q('#asdp-moment').value);}
 q('[data-cff]').href=u.href;
}
function resetTime(){const [d,t]=nowFields();q('#asdp-date').value=d;q('#asdp-time').value=t;cff()}
function locked(on){busy=on;dialog.querySelectorAll('button:not([data-close])').forEach(b=>b.disabled=on)}
async function run(task){if(busy)return;const ctx=currentSession();if(!ctx){status('Votre session n’est plus disponible. Fermez puis rouvrez Déplacements.',true);return}const n=++requestId;locked(true);try{await task(()=>dialog.open&&n===requestId&&ctx.isCurrent(),ctx.request)}catch(e){if(n===requestId&&dialog.open&&ctx.isCurrent())status(e.message||'Recherche indisponible.',true)}finally{if(n===requestId)locked(false)}}
function choiceMessage(id,msg){
 const target=choices(id);let el=target.querySelector('[data-progress]');
 if(!el){el=document.createElement('small');el.dataset.progress='';el.setAttribute('role','status');target.append(el)}
 el.textContent=msg;
}
function search(id,manual=false){
 const t=input(id).value.trim(),f=field[id],rev=cancelSearch(id);
 if(t.length<2){closeSuggestions(id);if(manual)choiceMessage(id,'Saisissez au moins deux caractères.');return}
 const local=localSearch(t);
 renderChoices(id,local,null);
 if(!manual&&local.length>=8)return;
 if(!manual&&t.length<3)return;
 const ctx=currentSession();
 if(!ctx){if(!local.length)choiceMessage(id,'Session indisponible. Rouvrez Déplacements.');return}
 const valid=()=>dialog.open&&f.rev===rev&&input(id).value.trim()===t&&ctx.isCurrent();
 f.timer=setTimeout(()=>{
  f.timer=null;
  remoteQueue=remoteQueue.catch(()=>{}).then(async()=>{
   if(!valid())return;
   const key=normalize(t),cacheKey=t.toLowerCase(),cached=resultCache.get(cacheKey);
   try{
    if(!cached)choiceMessage(id,local.length?'Autres lieux…':'Recherche des lieux…');
    const remote=cached||results(await ctx.request('ojpLocations',{query:t}));
    if(!cached){if(resultCache.size>=80)resultCache.delete(resultCache.keys().next().value);resultCache.set(cacheKey,remote)}
    if(!valid())return;
    const items=mergePlaces(local,remote.filter(p=>!local.length||rank(p,key)>=0));
    renderChoices(id,items,null);
    if(!items.length)choiceMessage(id,'Aucun lieu trouvé. Essayez un autre nom.');
   }catch(e){if(valid()){renderChoices(id,local,null);if(!local.length)choiceMessage(id,'Recherche indisponible. Réessayez.');}}
  });
 },manual?0:700);
}
function renderChoices(id,items,near){
 const target=choices(id),f=field[id];target.replaceChildren();f.index=-1;
 input(id).removeAttribute('aria-activedescendant');
 input(id).setAttribute('aria-expanded',String(!!items.length));
 if(near){const h=document.createElement('small');h.textContent='Arrêts à proximité · distance à vol d’oiseau';target.append(h);}
 for(const [i,p] of items.entries()){
  const b=document.createElement('button');b.className='asdp-choice';b.type='button';b.id='asdp-opt-'+id+'-'+i;b.setAttribute('role','option');b.setAttribute('aria-selected','false');b.disabled=busy;
  const main=document.createElement('span');main.textContent=p.name; b.append(main);
  const meta=document.createElement('small');meta.textContent=(p.kind==='stop'?'Arrêt':'Lieu')+(near&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)?' · '+distance(near,p)+' m':'');b.append(meta);
  b.onclick=()=>setPlace(id,p);target.append(b);
 }
}
for(const id of ['from','to']){
 const el=input(id);el.autocomplete='off';el.setAttribute('role','combobox');el.setAttribute('aria-autocomplete','list');el.setAttribute('aria-expanded','false');
 choices(id).id='asdp-choices-'+id;choices(id).setAttribute('role','listbox');el.setAttribute('aria-controls',choices(id).id);
 el.oninput=()=>{state[id]=null;q('[data-selected="'+id+'"]').textContent='';closeSuggestions(id);clearResults();cff();search(id)};
 el.onkeydown=e=>{
  const f=field[id],items=[...choices(id).querySelectorAll('button:not(:disabled)')];
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
   if(!items.length)return;e.preventDefault();
   const delta=e.key==='ArrowDown'?1:-1;
   f.index=f.index<0?(delta===1?0:items.length-1):(f.index+delta+items.length)%items.length;
   items.forEach((b,i)=>b.setAttribute('aria-selected',String(i===f.index)));
   el.setAttribute('aria-activedescendant',items[f.index].id);items[f.index].scrollIntoView({block:'nearest'});
  }else if(e.key==='Enter'){e.preventDefault();if(f.index>=0&&items[f.index])items[f.index].click();else if(items.length===1)items[0].click();else search(id,true)}
  else if(e.key==='Escape'&&choices(id).childElementCount){e.preventDefault();closeSuggestions(id)}
 };
 q('[data-search="'+id+'"]').onclick=()=>search(id,true);
}
q('[data-gps]').onclick=()=>run(async (alive,request)=>{
 const gpsRev=cancelSearch('from');
 if(!navigator.geolocation)throw Error('Position indisponible. Recherchez une adresse ou un arrêt.');
 status('Recherche de votre position…');
 const pos=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,()=>reject(Error('Position non accessible. Autorisez la localisation ou choisissez un arrêt.')),{enableHighAccuracy:true,timeout:15000,maximumAge:30000}));
 if(!alive()||field.from.rev!==gpsRev)return;const p={kind:'gps',name:'Ma position',lat:pos.coords.latitude,lon:pos.coords.longitude};setPlace('from',p);status('Position obtenue. Recherche des arrêts proches…');
 const selectedRev=field.from.rev;
 const items=results(await request('ojpLocations',p)).filter(x=>x.kind==='stop');if(!alive()||field.from.rev!==selectedRev)return;
 items.sort((a,b)=>(Number.isFinite(a.lat)?distance(p,a):Infinity)-(Number.isFinite(b.lat)?distance(p,b):Infinity));
 status(items.length?'Le trajet peut partir de votre position, ou choisissez un arrêt.':'Position obtenue. Vous pouvez rechercher un itinéraire.');
 renderChoices('from',mergePlaces([],items),p);
});
q('[data-save]').onclick=()=>{const p=state.from,key=homeKey();if(!key||!p){status('Choisissez d’abord votre domicile dans le champ Départ.',true);return}if(!confirm('Mémoriser ce lieu comme domicile uniquement sur cet appareil ?'))return;try{localStorage.setItem(key,JSON.stringify({...p,name:p.name==='Ma position'?'Domicile':p.name}));status('Domicile enregistré.')}catch{status('Stockage local indisponible.',true)}};
q('[data-home]').onclick=()=>{try{const k=homeKey(),p=k&&JSON.parse(localStorage.getItem(k)||'null');if(!p)throw Error();setPlace('from',p)}catch{status('Aucun domicile enregistré. Choisissez un lieu puis Enregistrer domicile.',true)}};
q('[data-swap]').onclick=()=>{const a=state.from,b=state.to;setPlace('from',b);setPlace('to',a)};
q('[data-now]').onclick=()=>{q('#asdp-moment').value='dep';resetTime();clearResults()};
for(const id of ['date','time','moment'])q('#asdp-'+id).onchange=()=>{clearResults();cff()};
q('[data-trip]').onclick=()=>{
 for(const id of ['from','to']){
  if(state[id])continue;
  const t=normalize(input(id).value),exact=localSearch(t).filter(p=>normalize(p.name)===t);
  if(exact.length===1)setPlace(id,exact[0]);
 }
 const missing=['from','to'].filter(id=>!state[id]);
 if(missing.length){for(const id of missing)search(id,true);status('Choisissez un arrêt ou un lieu proposé pour '+(missing.length===2?'le départ et l’arrivée':missing[0]==='from'?'le départ':'l’arrivée')+'.',true);input(missing[0]).focus();return}
 closeSuggestions('from');closeSuggestions('to');
 return run(async (alive,request)=>{
 const p={from:state.from,to:state.to,time:utc(q('#asdp-date').value,q('#asdp-time').value),moment:q('#asdp-moment').value};
 q('[data-result]').replaceChildren();status('Recherche des itinéraires…');
 const r=await request('ojpTrip',p);if(!alive()||state.from!==p.from||state.to!==p.to)return;
 q('[data-status]').replaceChildren();q('[data-result]').innerHTML=renderTrips(r);
});};
q('[data-close]').onclick=()=>dialog.close();
dialog.addEventListener('close',()=>{requestId++;closeSuggestions('from');closeSuggestions('to');resultCache.clear();locked(false);state={from:null,to:null};if(focus?.isConnected)focus.focus()});
window.asTLStopCoord=function(name){const hit=TL_STOPS.find(p=>p.name===name);return hit?[hit.lat,hit.lon]:null};
window.asOpenDeplacements=function(prefill){
 if(!currentSession()){alert('Votre session AS Calendrier est indisponible. Actualisez la page puis réessayez.');return}
 if(dialog.open)return;
 window.asDeplacementsAPI.closeMenus();
 focus=document.activeElement;state={from:null,to:null};setPlace('from',null);setPlace('to',null);resetTime();
 if(prefill?.kind==='gps'&&Number.isFinite(prefill.lat)&&Number.isFinite(prefill.lon))setPlace('to',prefill);
 dialog.showModal();
};
})();
