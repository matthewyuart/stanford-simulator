// Areas: every spot on the map resolves to a name, and entering an important place shows a video-game title banner.
// Tiers, most specific first (smallest area wins, see `rank`): curated places (PLACES), named buildings and grounds from
// the map data, named streets and malls (STREETS, generated once from OSM), broad regions (flag r), then "The Farm".
// The lookup is a uniform grid over flat typed arrays: no allocation, run 4 times a second at most (see tick()).
// Coordinates are local metres (+x east, +z south). Console: stanford.area.at(x, z), .announce(name), .here(), .bench().

// Shapes: b building names (footprints + pad; hull: their convex hull), a named data.areas entries, p polygon [x,z,...],
// c circle [x,z,r], l corridor [x,z,...] with half width w. Flags: i important (banner), r region (fallback + subtitle),
// eat also hides the names in b from the building tier. A single building in b is always hidden from that tier.
const PLACES = [
  // central campus
  { n: 'Main Quad', s: 'Begun 1887', b: ['Main Quad'], hull: 1, w: 10, i: 1 },
  { n: 'Memorial Church', s: 'Dedicated 1903', c: [-23, 54, 32], i: 1 },
  { n: 'Hoover Tower', s: '285 feet, 1941', b: ['Hoover Tower'], w: 14, i: 1 },
  { n: 'White Plaza', s: 'The campus crossroads', p: [40, 205, 120, 222, 92, 262, 88, 335, 30, 325, 45, 262], i: 1 },
  { n: 'The Claw', s: 'White Memorial Fountain', c: [73, 272, 13] },
  { n: 'Dinkelspiel Stage', c: [6.6, 340.9, 10] },
  { n: 'The Sieve of Eratosthenes', s: 'Mark di Suvero, 1999', c: [399.2, 227.2, 7] },
  { n: 'Circle of Death', s: 'Mind the cyclists', c: [107, 146, 14], i: 1 },
  { n: 'Clock Tower', s: 'Built 1983', c: [118.5, 158.4, 12], i: 1 }, // centre from clockTower() in landmarks-campus.js
  { n: 'The Oval', s: 'Where Palm Drive arrives', a: 'The Oval', w: 14, i: 1 },
  { n: 'Palm Drive', s: 'The way in', l: [375, -1434, 112, -449], w: 26, i: 1 },
  { n: 'Green Library', s: 'Stanford Libraries', b: ['Bing Wing', 'East Wing'], hull: 1, w: 10, eat: 1, i: 1 },
  { n: 'Meyer Green', s: 'Where Meyer Library stood', a: 'Meyer Green', w: 4, i: 1 },
  { n: 'Tresidder Union', s: 'Student union', b: ['Tresidder Memorial Union'], w: 12, i: 1 },
  { n: 'Tresidder Union', s: 'Student union', p: [-135, 280, 12, 280, 15, 410, -135, 410], i: 1 }, // the courts and terraces round it
  { n: 'Dinkelspiel Auditorium', b: ['Dinkelspiel Memorial Music Auditorium'], w: 30, i: 1 }, // takes its plaza back from Tresidder's polygon
  { n: 'Lathrop Library', b: ['Lathrop Library'], w: 26 }, // the wide pad takes in the west plaza and steps
  { n: 'Littlefield Center', b: ['Littlefield Center'], w: 12 },
  { n: 'Traitel Building', b: ['David & Joan Traitel Building'], w: 14 },
  { n: 'Amulets', c: [225, 250, 14] },
  { n: 'Green Earth Sciences', b: ['Green Earth Sciences Building'], w: 10 },
  { n: 'Kresge Plaza', c: [-327.6, 39, 24] }, // the sunken court in front of Green Earth Sciences
  { n: 'Computing & Data Science', s: 'CoDa', c: [-150, -268, 52], i: 1 }, // building plus its sunken court
  { n: 'Old Union', s: 'Student center', b: ['Old Union'], w: 10, i: 1 },
  { n: 'Memorial Auditorium', b: ['Memorial Hall'], w: 14, i: 1 },
  { n: 'Old Union Clubhouse', b: ['Clubhouse'], w: 7 },
  { n: 'Stanford Law School', b: ['School of Law'], w: 8 },
  { n: 'Graduate School of Education', s: 'GSE', b: ['Cubberly Education Building', 'Barnum Center'], hull: 1, w: 12, eat: 1, i: 1 },
  { n: 'Encina Hall', b: ['Encina Hall West', 'Encina Hall Center', 'Encina Hall East', 'Encina Commons'], hull: 1, w: 8, eat: 1 },
  { n: 'Science & Engineering Quad', p: [-515, -20, -300, -20, -255, -170, -215, -330, -300, -350, -490, -300], i: 1 },
  // arts district
  { n: 'Cantor Arts Center', s: 'Museum, 1894', b: ['Cantor Arts Center'], w: 12, i: 1 },
  { n: 'Rodin Sculpture Garden', s: 'Bronzes by Auguste Rodin', a: 'Rodin Sculpture Garden', w: 6, i: 1 },
  { n: 'Anderson Collection', s: 'Modern and contemporary art', b: ['Anderson Collection at Stanford University'], w: 12, i: 1 },
  { n: 'Bing Concert Hall', b: ['Bing Concert Hall'], w: 14, i: 1 },
  { n: 'Frost Amphitheater', c: [372, -395, 58], i: 1 },
  { n: 'Papua New Guinea Sculpture Garden', a: 'Papua New Guinea Sculpture Garden', w: 2, i: 1 },
  // arboretum
  { n: 'Stanford Arboretum', a: 'Stanford Arboretum', r: 1, i: 1 },
  { n: 'Arizona Garden', s: 'Cactus garden, 1880s', a: 'Arizona Garden', w: 2, i: 1 },
  { n: 'Stanford Mausoleum', s: 'Resting place of the Stanfords', b: ['Stanford Mausoleum'], w: 16, i: 1 },
  { n: 'Angel of Grief', s: 'Memorial to Henry Lathrop', c: [124, -1102, 14], i: 1 }, // OSM node 6477042804
  // residences
  { n: 'The Row', s: 'Row houses', p: [25, 450, 135, 460, 190, 545, 230, 640, 290, 620, 300, 770, 370, 900, 450, 980, 400, 1030, 240, 930, 90, 900, -90, 850, -130, 750, 0, 690, 20, 600, 40, 510], i: 1 },
  { n: 'The Row', s: 'Row houses', p: [610, 590, 780, 580, 790, 680, 700, 750, 640, 740, 610, 660], i: 1 },
  { n: 'The Row', s: 'Row houses', p: [-440, 680, -280, 680, -280, 870, -440, 870], i: 1 },
  { n: 'Wilbur Hall', s: 'Eight houses', b: ['Arroyo', 'Cedro', 'Junipero', 'Okada', 'Otero', 'Rinconada', 'Soto', 'Trancos'], hull: 1, w: 14, i: 1 },
  { n: 'Stern Hall', s: 'Residence hall', b: ['Lucie Stern Hall'], w: 12, i: 1 },
  { n: 'Roble Hall', s: 'Residence hall', b: ['Roble Hall'], w: 12, i: 1 },
  { n: 'FloMo', s: 'Florence Moore Hall', b: ['Florence Moore Hall'], w: 12, i: 1 },
  { n: 'Arrillaga Dining', s: 'Arrillaga Family Dining Commons', b: ['Arrillaga Family Dining Commons'], w: 12, i: 1 },
  { n: 'Lagunita Court', s: 'Residence halls', b: ['Meier Hall', 'Norcliffe', 'Adelfa', 'Eucalipto', 'Granada', 'Naranja', 'Lakeside Dining', 'Ujamaa A', 'Ujamaa B'], hull: 1, w: 10, i: 1 },
  { n: "Governor's Corner", s: 'Residence halls', b: ['Adams', 'Schiff', 'Potter House', 'Robinson House', 'Ricker Dining Hall', 'Bollard', 'Avanti', 'Beefeaters', 'Middle Earth', 'Murray House'], hull: 1, w: 14, i: 1 },
  { n: 'Manzanita Park', s: 'Residence halls', b: ['Castaño', 'Lantana', 'Kimball Hall', 'Mirrielees'], hull: 1, w: 14, i: 1 },
  { n: 'Windhover', s: 'Contemplative center', b: ['Windhover'], w: 16 }, // quiet on purpose: no banner
  // schools and medicine
  { n: 'Graduate School of Business', s: 'Knight Management Center', b: ['Lorenzo H. Zambrano Hall', 'North Building', 'W. Carter McClelland Building', 'MBA Class of 1968 Building', 'Faculty Building East', 'Faculty Building West', 'Anne T. & Robert M. Bass Center', 'William J. Patterson Building'], hull: 1, w: 12, i: 1 },
  { n: 'School of Medicine', s: 'Stanford Medicine', b: ['Alway Building', 'Beckman Center for Molecular and Genetic Medicine', 'Lane Building', 'Edwards Building', 'Grant Building', 'Boswell Building', 'Fairchild Building', 'Li Ka Shing Center'], hull: 1, w: 10, i: 1 },
  { n: 'Stanford Hospital', b: ['Stanford Hospital'], w: 12, i: 1 },
  // athletics
  { n: 'Stanford Stadium', s: 'Home of the Cardinal', a: 'Stanford Stadium', w: 14, i: 1 },
  { n: 'Maples Pavilion', a: 'Maples Pavilion', w: 12, i: 1 },
  { n: 'Angell Field', a: 'Angell Field', w: 6, i: 1 },
  { n: 'Sunken Diamond', s: 'Stanford baseball', a: 'Sunken Diamond Stadium', w: 6, i: 1 },
  { n: 'Taube Tennis Center', a: 'Taube Tennis Center', w: 6, i: 1 },
  // Real name: Arrillaga Outdoor Education and Recreation Center (AOERC). Students call it Farrillaga: it's far from the rest of campus.
  { n: 'Farrillaga', s: 'So far away, but it has a pool', b: ['Arrillaga Outdoor Education and Recreation Center'], w: 8, i: 1 },
  { n: 'Farrillaga', s: 'So far away, but it has a pool', p: [-670, 31, -570, 57, -588, 128, -689, 103], i: 1 }, // the pool yard and the south front
  // the land
  { n: 'Lake Lagunita', s: 'Seasonal lake', a: 'Lake Lagunita', w: 10, i: 1 },
  { n: 'The Dish', s: 'Radio telescope, 1961', c: [-774, 2074, 130], i: 1 },
  // regions: broad neighbourhoods, drawn against the map; anything outside them is The Farm
  { n: 'Central Campus', r: 1, p: [-135, -470, 440, -470, 470, -160, 540, 100, 490, 480, -140, 480, -140, 130] },
  { n: 'West Campus', r: 1, p: [-1000, -420, -135, -470, -140, 130, -1000, 130] },
  { n: 'Arts District', r: 1, p: [-200, -760, 440, -880, 440, -470, -135, -470] },
  { n: 'Stanford Medicine', r: 1, p: [-1000, -420, -135, -470, -200, -760, -100, -1100, -250, -1330, -700, -1330, -1050, -700] },
  { n: 'Stanford West', r: 1, p: [-1200, -1330, -700, -1330, -1050, -700, -1400, -700] },
  { n: 'Stock Farm', r: 1, p: [-1500, -700, -1050, -700, -1000, -420, -1000, -100, -1500, -100] },
  { n: 'Lagunita', r: 1, p: [-1060, 130, -140, 130, -140, 480, -130, 700, -450, 900, -1060, 620] },
  { n: 'East Campus', r: 1, p: [470, -160, 1400, -160, 1400, 60, 860, 100, 860, 540, 490, 480, 540, 100] },
  { n: 'Athletics District', r: 1, p: [440, -880, 1100, -880, 1400, -620, 1400, -160, 470, -160] },
  { n: 'South Campus', r: 1, p: [-140, 480, 490, 480, 860, 540, 860, 800, 600, 720, 240, 640, 20, 700, -130, 700] },
  { n: 'San Juan Hill', s: 'Faculty housing', r: 1, p: [-130, 700, 20, 700, 240, 640, 600, 720, 860, 800, 1150, 800, 1150, 1300, 200, 1400, -100, 1000, -450, 900] },
  { n: 'Escondido Village', s: 'Graduate housing', r: 1, i: 1, p: [860, 100, 1400, 60, 1500, -50, 1550, 800, 860, 800] },
  { n: 'Sand Hill', r: 1, p: [-2500, -700, -1500, -700, -1500, -100, -1000, -100, -1000, 130, -1060, 130, -1050, 250, -2200, 250, -2200, 1150, -2500, 1150] },
  { n: 'Stanford Arboretum', r: 1, p: [-300, -1400, 220, -1480, 350, -1480, 800, -1400, 800, -1200, 700, -880, 440, -880, -200, -760, -100, -1100, -250, -1330] },
  { n: 'El Camino', r: 1, p: [800, -1400, 1400, -1290, 1400, -620, 1100, -880, 700, -880, 800, -1200] },
  { n: 'Stanford Golf Course', r: 1, i: 1, p: [-2200, 250, -1050, 250, -1040, 590, -1150, 720, -1100, 1150, -2200, 1150] },
  { n: 'The Foothills', r: 1, i: 1, p: [-1150, 720, -1060, 620, -450, 900, -100, 1000, 200, 1400, 500, 2500, -2500, 2500, -2500, 1150, -1100, 1150] },
  { n: 'College Terrace', r: 1, p: [1150, 760, 1800, 760, 1800, 1250, 1150, 1250] },
  { n: 'Palo Alto', r: 1, p: [1400, -1290, 2500, -1250, 2500, 2500, 500, 2500, 200, 1400, 1150, 1300, 1150, 800, 1550, 800, 1500, -50, 1400, -160] },
  { n: 'Downtown Palo Alto', r: 1, p: [300, -2500, 2500, -2500, 2500, -1250, 1400, -1290, 800, -1400, 350, -1480, 220, -1480, 220, -1980] },
  { n: 'Town & Country Village', r: 1, p: [800, -1330, 1090, -1330, 1090, -1200, 800, -1200] },
  { n: 'Palo Alto High School', r: 1, p: [1090, -1170, 1370, -1130, 1370, -820, 1180, -820] },
  { n: 'Stanford Shopping Center', r: 1, p: [-420, -1980, 220, -1980, 220, -1480, -300, -1400, -420, -1500] },
  { n: 'Menlo Park', r: 1, p: [-2500, -2500, 300, -2500, 220, -1980, -420, -1980, -420, -1500, -300, -1400, -1400, -700, -2500, -700] },
];
const FALLBACK = 'The Farm'; // Stanford's nickname: the land was Leland Stanford's Palo Alto Stock Farm

// Building names from the map that read badly as a place label.
const HIDE = new Set(['288', 'Admin', 'cclc', 'Press', 'Lasuen HFD', 'Building 1', 'Building 3', 'Cooperative housing', 'Modular 1', 'Modular 2', 'Modular 3', 'Modular 4', 'Modular 5']);

// name=x,z,x,z,...;more polylines|...  Generated once from data/stanford-osm.json (named highways, simplified to 4 m).
const STREETS = 'Alma Street=1097,-1343,1347,-1148|Alta Road=-1103,669,-1093,678,-1078,718,-1063,729,-1040,731,-1016,721,-997,698,-981,695,-904,730,-860,765,-855,786,-859,796,-898,815,-919,847,-921,867,-903,895|Alvarado Row=387,506,471,658,520,731,545,758,637,830,687,854,785,881,806,894,834,929,849,973,842,1017,812,1111|Alway Courtyard=-427,-562,-430,-548,-397,-539,-394,-553,-427,-562|Amherst Street=1167,994,1510,1219|Arboretum Road=42,-1289,346,-1148,579,-1000,626,-967,637,-951;647,-970,579,-1000|Arguello Mall=519,108,513,177,486,250;450,501,449,425,474,338,477,298,495,252|Arguello Way=519,108,598,-170,626,-301,638,-312|Arthur Cooley Courtyard=189,334,184,352,215,360,220,342,189,334|Avery Mall=693,-189,949,-419|Ayrshire Farm Lane=831,457,970,604,1020,643|Barbara F. & Arnold N. Silverman Staircase=-587,-788,-584,-779|Blake Wilbur Drive=-587,-967,-562,-961,-577,-906,-587,-894,-592,-901,-579,-949,-587,-967,-661,-1046,-674,-1081,-701,-1112|Bowdoin Lane=769,507,467,425,441,424,317,391;744,498,757,517|Bowdoin Street=774,539,847,626,916,694,1018,785,1077,819,1012,767,880,642,791,540,787,528;1077,819,1563,1141|Buckeye Lane=683,201,690,175,665,144,644,133,629,89,600,81,574,88,528,76|Cabrillo Avenue=144,976,364,1192,369,1234,364,1352|Campus Drive=-716,-379,-492,-347,-414,-328,-365,-333,-337,-354,-322,-380,-251,-640,-216,-715,-200,-734,-163,-757,-130,-765,22,-745,160,-783,214,-780,250,-758,517,-464,528,-473,543,-467,547,-455,536,-443,594,-372,861,-82,913,-55,931,-39,952,5,947,50;966,55,966,1,940,-46,654,-323,545,-450;527,-472,448,-578,345,-694,295,-747,257,-773,191,-794,44,-784,-111,-798,-153,-789,-192,-772,-246,-716,-279,-633,-283,-554,-330,-382,-355,-349,-382,-337,-406,-336,-629,-382,-714,-405;517,-464,522,-447,536,-443|Campus Drive East=-507,879,-482,873,-396,911,-317,922,-238,918,-118,896,-47,868,15,829,91,747,158,663,245,592,374,512,414,497,456,495,573,539,644,552,712,546,739,536,755,522;938,83,925,146,882,239,851,333,868,338,888,258,932,159,947,98,955,88;236,600,391,514,430,500,450,501,574,552,619,563,691,561,768,539;851,333,842,341,842,353,850,361,861,361,836,446,823,474,787,524;861,361,871,351,868,338;845,357,816,463,798,491,776,508|Campus Drive West=-988,84,-1011,113,-1032,155,-1044,197,-1066,322,-1068,393,-1048,531,-1069,605;-714,-405,-757,-406,-813,-385,-851,-354,-882,-314,-910,-245,-947,-68,-990,54;-938,-121,-956,-70,-953,-61;-1003,76,-1011,113;-977,60,-977,28;-1048,221,-1026,150;-911,-230,-876,-292,-829,-337,-781,-367,-716,-379|Capistrano Way=-175,424,-163,472,-162,526|Charles Marx Way=-784,-1048,-955,-1233|Churchill Mall=1003,-358,1286,-614,1289,-630|Circle of Death=101,141,102,152,113,152,113,141,101,141|Clark Way=-874,-1145,-721,-1290,-692,-1269,-640,-1304,-538,-1319;-879,-1150,-957,-1082;-942,-1066,-866,-1136|Columbia Street=1273,837,1615,1063|Comstock Circle=1216,461,1197,506;1209,370,1186,408,1183,428,1205,455,1245,462,1292,450,1326,432,1353,393,1366,347|Constanzo Street=77,764,98,794,136,783,198,809,437,1024,475,978|Cooksey Lane=58,974,43,894|Cooper Lane=-45,-482,-63,-472,-73,-456,-99,-448,-274,-486,-382,-516,-390,-511,-842,-634|Coronado Avenue=630,748,640,757,644,770,618,855,593,908,523,1010|Cowell Lane=630,748,586,713,557,680,463,525|Crothers Way=519,108,399,77,388,71,383,57,205,9|Dartmouth Street=1325,759,1386,801|Dolores Street=422,934,389,964,340,995,283,1062,266,1095,262,1161,239,1185,201,1198,182,1215,165,1269,125,1293,108,1293,89,1283|Duena Street=-37,109,-84,290|Durand Way=-796,-1215,-701,-1112|Edward S. & Margaret W. Arnold Courtyard=-129,-392,-127,-401,-118,-399,-122,-385,-129,-392|El Camino Real=674,-1326,1365,-561;900,-1100,670,-1353|El Escarpado=-315,1006,-283,1016,-233,995|Electioneer Road=-1139,155,-1036,186|Embarcadero Road=886,-1093,1061,-1156,1148,-1173,1270,-1215,1316,-1231,1401,-1280;1316,-1231,1344,-1238,1404,-1273|Encina Avenue=935,-1332,749,-1266|Escondido Mall=348,206,270,191,344,217;216,180,139,162,125,150,113,152;218,174,139,151,132,154;-21,109,-52,101;125,150,114,142;412,219,363,210;-216,63,-201,72,-181,66;101,141,-181,66,-202,42;359,223,429,245,442,238|Escondido Road=866,359,901,359,1027,397,1404,638;412,219,430,224,442,238,814,336,846,337;901,359,871,343;814,336,842,353|Esplanada Way=726,989,880,1022,974,1012,1017,998,1087,959|Galvez Mall=416,-64,407,-34,428,-28,436,-59;357,205,382,161,386,118,428,-28;407,-34,383,57;346,221,330,270,335,284,344,276,356,224;417,-31,428,-73|Galvez Street=543,-467,573,-593,544,-527,528,-473;637,-947,620,-885,639,-923,652,-935;573,-593,603,-713,620,-885;673,-954,689,-972,880,-1083,886,-1093,873,-1092,663,-970;428,-73,521,-412,535,-443;522,-447,521,-412;317,391,312,372,335,284|Gerona Road=-298,922,-315,1006,-349,1078,-346,1094,-330,1102,-244,1114,-217,1126,-198,1141,-149,1204,147,1359,362,1486,390,1482,458,1417,495,1309,521,1296|Governor\'s Lane=-702,-369,-702,-745|Governors Avenue=-1062,301,-727,373,-714,365,-719,351,-703,320,-702,139;-707,-49,-703,119|High Street=1073,-1473,1343,-1262|Hulme Court=1338,-162,1365,-128|Jane Stanford Way=936,55,902,55,324,-100,317,-89,300,-86,287,-95,286,-109,-241,-251,-248,-262,-258,-256,-535,-328;-115,-216,-97,-211;902,55,931,69;970,79,972,64,960,51,947,50,933,61,933,76,943,86,959,87,970,79;324,-100,322,-113,307,-124,296,-122,286,-109;-258,-256,-252,-244,-241,-251|Jordan Way=-574,-637,-571,-631,-612,-477|Junipero Serra Boulevard=-1165,591,-1099,598,-963,639,-690,734,-594,782,-549,819,-520,856,-446,1005,-373,1109,-133,1328|Kaplan Drive=-606,-645,-588,-709|Kingsley Avenue=1316,-1169,1355,-1218|Knight Way=569,-66,618,-73,838,-15|Koret Court=202,100,218,129,192,142,202,100|Lagunita Drive=-278,468,-161,419,-12,424,17,534|Lasuen Mall=110,139,245,-363;68,421,66,371;71,363,64,362,64,369,71,369,71,363;102,152,104,162,109,154;104,162,93,208;67,361,94,243,94,217;85,221,94,234;92,203,86,205;72,423,63,425,64,433,74,432,72,423;99,529,70,434;79,215,64,228,42,309|Lasuen Street=245,-363,327,-663,382,-893,406,-1326,419,-1366,444,-1408,464,-1436,516,-1480|Lincoln Avenue=1207,-1256,1631,-1792|Links Road=-1069,605,-1134,718,-1157,742,-1191,764|Lomita Court=-278,678,-265,702,-278,734,-289,740,-299,728,-268,655,-247,580|Lomita Drive=-255,243,-295,392,-289,437,-267,503,-256,561,-221,626,-208,639,-166,662,-91,683,-66,700,-76,740,-53,765,-34,750,-32,738,-40,714,-56,701,-66,700;44,-784,-57,-401|Lomita Mall=-106,-210,-166,16,-202,42;-258,118,-261,129;-235,60,-244,82,-247,121,-265,115,-263,91,-256,79,-247,80,-257,71,-250,44,-234,45,-235,60,-216,63,-214,51,-202,42,-206,29,-136,-222;-190,29,-201,14;-57,-401,-104,-217;-148,-173,-119,-166;-227,138,-255,243|Los Arboles Avenue=-956,225,-960,186,-956,143,-919,60,-886,-80;-957,255,-985,317|Mayfield Avenue=-265,514,40,536,101,534,151,651,198,716,450,958,523,1010,615,1060,691,1088,812,1111;101,534,99,529,40,529,-266,508|Memorial Way=217,-260,205,-269,181,-307,197,-361,243,-401;181,-307,138,-350,122,-404;82,-415,45,-382,-74,-333;196,-284,459,-214;469,-222,315,-262|Mosher Way=-1020,-1150,-860,-978|Museum Way=-3,-609,292,-533|Nathan Abbott Way=192,468,317,391;170,487,195,473,189,462,164,476|Nelson Mall=889,-507,910,-482,909,-465,1073,-279,1135,-220|Nelson Road=895,-515,805,-609,598,-689;1021,-675,963,-832,942,-861,883,-918,827,-952,785,-964,752,-959|Nolop Courtyard=-254,-418,-226,-410,-232,-402,-230,-394,-221,-392,-226,-372,-264,-382,-254,-418|O\'Conner Lane=150,322,128,409,236,600|Oak Creek Drive=-1543,-587,-1539,-622,-1526,-635,-1488,-636,-1410,-663,-1349,-660,-1323,-679,-1277,-697,-1254,-723,-1233,-756,-1224,-786,-1190,-828,-1180,-828,-1103,-755|Oak Road=-1224,-433,-1197,-467,-1174,-485,-1030,-569,-957,-584,-864,-568|Olmsted Road=938,204,960,144,981,124,1033,113,1062,124,1044,159;1443,497,1429,527,1414,544,1357,576,1340,597|Pac 12 Plaza=840,-560,889,-507,874,-495,825,-545,840,-560|Pampas Lane=1193,-332,1323,-183|Panama Mall=-56,184,-704,11;61,209,79,213|Panama Street=-56,184,61,209;-714,-405,-720,-206,-710,-155,-693,-119,-663,-79,-609,-42,-491,-6,-470,11,-439,55|Pasteur Drive=-1051,-803,-1019,-773,-979,-747,-574,-637,-557,-701,-827,-772,-874,-770,-929,-752,-994,-756|Pearce Mitchell Place=211,705,297,792;351,767,283,644,198,716|Pine Hill Court=1077,819,1099,786,1078,774,1123,705,1082,678|Pine Hill Road=834,929,874,913,941,912,990,900,1029,877,1077,819|Quarry Road=-88,-1331,-259,-882,-259,-846,-245,-795,-178,-704,-160,-657,-154,-692,-159,-710,-236,-817,-247,-858,-247,-891,-91,-1286|Quarry Road Extension=-360,-574,-296,-814,-284,-829,-243,-839|Quillen Court=1044,159,981,124|Roble Drive=-357,317,-309,226|Rosse Lane=1082,678,1197,506|Roth Way=-360,-574,258,-410|Running Farm Lane=1133,464,1020,643|Salvatierra Street=298,592,403,771,467,846,578,932,656,968|Salvatierra Walk=218,454,281,565|Sam MacDonald Mall=840,-560,634,-366|Sam McDonald Road=980,-638,1161,-792|Samuel Morris Way=-346,105,-373,209|San Francisco Court=760,871,774,830,824,798,860,795,924,811|San Francisco Terrace=796,812,762,767|San Juan Street=41,866,71,884,85,864,117,846,154,868,169,867,214,904;311,1028,359,1040,376,1056,387,1077,383,1095,361,1105,324,1108,303,1129|Sand Hill Road=-511,-1300,-1333,-543;-1366,-496,-503,-1291|Santa Fe Avenue=861,1135,894,1119,1022,1096,1028,1043,1017,998|Santa Teresa Lane=-919,60,-703,119|Santa Teresa Street=-974,64,-859,125,-783,147,-747,148,-687,135,-659,135,-276,235,-128,278,-120,286,-113,282,-84,290;-113,282,-118,275,-128,278;-1206,-23,-1079,45,-1004,72;-1002,62,-1019,63;-980,81,-949,80|Santa Ynez Street=466,650,144,976,104,968,58,974,10,1003,-24,1038,-36,1065,-28,1113|Searsville Road=-1237,-162,-1121,-142,-886,-80,-707,-49|Sequoia Way=-380,97,-355,8|Serra Street=1354,-214,1227,-96,1034,62,1003,70,972,64;970,79,1019,78,1053,63,1344,-180|Stanford Avenue=1119,1113,1124,1064,1135,1040,1346,728|Stanford Perimeter Trail=1602,-288,1321,-587,1157,-778,1138,-791,908,-1044,882,-1059,876,-1067,884,-1079,868,-1097,853,-1094,849,-1111,711,-1256,685,-1292,656,-1313,644,-1334,555,-1432,506,-1472,454,-1527,437,-1540,425,-1539;637,-789,634,-821,642,-857,682,-927,699,-940,762,-964,876,-1067;1115,1389,1109,1290,1096,1226,1099,1202,1091,1134,1098,1065,1159,978,1182,933,1212,910,1833,-22|Stock Farm Road=-911,-230,-979,-256,-1044,-317,-1074,-335,-1106,-346,-1188,-352|Swain Way=-1020,-999,-936,-908|Thoburn Court=1361,-4,1301,-35,1227,-96|Valparaiso Street=424,799,398,825,400,844,549,971|Varian Way=-943,-1220,-1020,-1150|Via Crespi=-314,-16,-252,-244|Via Ortega=-578,155,-548,44,-556,-14,-475,-312|Via Palou=-373,-188,-348,-279|Via Pueblo=-579,-237,-129,-124|Vineyard Lane=-260,-1194,-271,-1192,-294,-1202,-269,-1198,-139,-1155;-503,-1291,-475,-1263,-437,-1244,-294,-1202|Vista Lane=-1191,764,-1112,809,-1102,849,-1082,869,-1010,902,-1006,913,-1015,929,-1014,940,-957,1024|Welch Road=-811,-769,-805,-775,-779,-870,-751,-910,-562,-1084,-524,-1106,-490,-1113,-442,-1106,-189,-1029,-200,-1039,-247,-1056,-440,-1113,-475,-1119,-512,-1115,-560,-1092,-769,-899,-796,-838,-862,-579,-867,-531,-853,-461,-797,-360|West El Camino Real=1360,-592,900,-1100|Wilbur Way=611,549,632,468';

const CELL = 40, EXT = 2600, GN = Math.ceil(2 * EXT / CELL); // lookup grid: 40 m cells over the reachable world
const WIDE = 500;      // shapes wider than this (m) are scanned on every lookup instead of filling grid cells
const STREET_RANK = 150000; // a street only beats big areas and regions (rank is about m²)
const BUILDING_PAD = 7, GROUND_PAD = 2; // buildings are solid, so "at Green Library" has to include the ground around one
const MARGIN = 6;      // hysteresis: stay in a place until this far outside it
const DWELL = 500, LABEL_DWELL = 400; // ms inside a new place before it counts (passing through doesn't)
const COOLDOWN = 90000; // ms before the same place may announce again
const MIN_SHOW = 1500, BANNER_MS = 4000; // a new banner may cut in once the current one has shown this long
const TICK = 250, TELEPORT = 60; // ms between lookups; a jump this far between lookups is a teleport

function hullOf(P) {
  const q = P.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const side = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const half = list => { const o = []; for (const p of list) { while (o.length > 1 && side(o[o.length - 2], o[o.length - 1], p) <= 0) o.pop(); o.push(p); } o.pop(); return o; };
  return [...half(q), ...half(q.reverse())].flat();
}
const ringOf = r => { const o = []; for (let i = 0; i < r.length; i += 2) o.push(r[i] / 10, r[i + 1] / 10); return o; }; // map data is in decimetres
const pairs = f => { const o = []; for (let i = 0; i < f.length; i += 2) o.push([f[i], f[i + 1]]); return o; };

// Build every entry from the curated list and the map data, sorted most specific first.
function collect(data) {
  const out = [], taken = new Set(PLACES.map(p => p.n));
  const footprints = new Map(), grounds = new Map();
  for (const b of data.buildings) if (b.n) { if (!footprints.has(b.n)) footprints.set(b.n, []); footprints.get(b.n).push(ringOf(b.r[0])); }
  for (const list of Object.values(data.areas)) for (const a of list) if (a.n) { if (!grounds.has(a.n)) grounds.set(a.n, []); grounds.get(a.n).push(ringOf(a.r[0])); }
  const missing = [];
  const add = (e, kind, f) => out.push({ ...e, kind, f });
  for (const p of PLACES) {
    const e = { n: p.n, s: p.s ?? '', w: p.w ?? 0, i: !!p.i, r: !!p.r, tier: p.r ? 'region' : 'place' };
    if (p.p) add(e, 0, p.p);
    else if (p.c) add(e, 1, p.c);
    else if (p.l) add(e, 2, p.l);
    else if (p.a) { const g = grounds.get(p.a); if (!g) missing.push(p.a); else { for (const f of g) add(e, 0, f); taken.add(p.a); } }
    else if (p.b) {
      const fs = p.b.flatMap(n => { const f = footprints.get(n); if (!f) missing.push(n); return f ?? []; });
      if (p.b.length === 1 || p.eat) for (const n of p.b) taken.add(n);
      if (!fs.length) continue;
      if (p.hull) add(e, 0, hullOf(fs.flatMap(pairs))); else for (const f of fs) add(e, 0, f);
    }
  }
  for (const [n, fs] of footprints) if (!taken.has(n) && !HIDE.has(n)) for (const f of fs) add({ n, s: '', w: BUILDING_PAD, i: false, r: false, tier: 'building' }, 0, f);
  for (const [n, fs] of grounds) if (!taken.has(n) && !footprints.has(n)) for (const f of fs) add({ n, s: '', w: GROUND_PAD, i: false, r: false, tier: 'ground' }, 0, f);
  for (const row of STREETS.split('|')) {
    const [n, lines] = row.split('='); if (taken.has(n)) continue;
    const w = /Courtyard|Plaza|Court$/.test(n) ? 12 : /Mall|Boulevard|Real|Campus Drive/.test(n) ? 10 : 7;
    for (const l of lines.split(';')) add({ n, s: '', w, i: false, r: false, tier: 'street' }, 2, l.split(',').map(Number));
  }
  for (const e of out) {
    const f = e.f; let a = 0;
    if (e.kind === 1) a = Math.PI * f[2] * f[2];
    else if (e.kind === 2) { for (let i = 2; i < f.length; i += 2) a += Math.hypot(f[i] - f[i - 2], f[i + 1] - f[i - 1]) * 2 * e.w; }
    else { let per = 0; const n = f.length; for (let i = 0, j = n - 2; i < n; j = i, i += 2) { a += f[j] * f[i + 1] - f[i] * f[j + 1]; per += Math.hypot(f[i] - f[j], f[i + 1] - f[j + 1]); } a = Math.abs(a) / 2 + per * e.w; }
    e.rank = e.tier === 'street' ? Math.max(a, STREET_RANK) : a;
  }
  out.sort((a, b) => a.rank - b.rank);
  if (missing.length) console.warn('areas: names not in the map data', missing);
  return out;
}

// The lookup tables: flat arrays indexed by entry id (ids ascend from most to least specific).
function index(list) {
  const N = list.length;
  const kind = new Uint8Array(N), important = new Uint8Array(N), region = new Uint8Array(N), nameId = new Uint16Array(N);
  const pad = new Float32Array(N), x0 = new Float32Array(N), x1 = new Float32Array(N), z0 = new Float32Array(N), z1 = new Float32Array(N);
  const vs = new Uint32Array(N + 1);
  const names = [], nameOf = new Map(), subs = [];
  let total = 0; for (const e of list) total += e.f.length;
  const V = new Float32Array(total);
  const cells = Array.from({ length: GN * GN }, () => null), wide = [];
  const put = (id, ax, az, bx, bz) => {
    const ix0 = Math.max(0, Math.floor((ax + EXT) / CELL)), ix1 = Math.min(GN - 1, Math.floor((bx + EXT) / CELL));
    const iz0 = Math.max(0, Math.floor((az + EXT) / CELL)), iz1 = Math.min(GN - 1, Math.floor((bz + EXT) / CELL));
    for (let z = iz0; z <= iz1; z++) for (let x = ix0; x <= ix1; x++) {
      const c = cells[z * GN + x] ??= [];
      if (c[c.length - 1] !== id) c.push(id); // ids arrive ascending, so a repeat can only be the last one
    }
  };
  let at = 0;
  list.forEach((e, id) => {
    kind[id] = e.kind; important[id] = e.i ? 1 : 0; region[id] = e.r ? 1 : 0; pad[id] = e.w;
    if (!nameOf.has(e.n)) { nameOf.set(e.n, names.length); names.push(e.n); subs.push(e.s); }
    nameId[id] = nameOf.get(e.n);
    vs[id] = at; V.set(e.f, at); at += e.f.length;
    const grow = e.w + MARGIN;
    let ax, az, bx, bz;
    if (e.kind === 1) { const r = e.f[2] + MARGIN; ax = e.f[0] - r; bx = e.f[0] + r; az = e.f[1] - r; bz = e.f[1] + r; }
    else { ax = az = Infinity; bx = bz = -Infinity; for (let i = 0; i < e.f.length; i += 2) { ax = Math.min(ax, e.f[i]); bx = Math.max(bx, e.f[i]); az = Math.min(az, e.f[i + 1]); bz = Math.max(bz, e.f[i + 1]); } ax -= grow; bx += grow; az -= grow; bz += grow; }
    x0[id] = ax; x1[id] = bx; z0[id] = az; z1[id] = bz;
    if (e.kind === 2) for (let i = 2; i < e.f.length; i += 2) // a corridor fills only the cells along it
      put(id, Math.min(e.f[i - 2], e.f[i]) - grow, Math.min(e.f[i - 1], e.f[i + 1]) - grow, Math.max(e.f[i - 2], e.f[i]) + grow, Math.max(e.f[i - 1], e.f[i + 1]) + grow);
    else if (bx - ax > WIDE || bz - az > WIDE) wide.push(id);
    else put(id, ax, az, bx, bz);
  });
  vs[N] = at;
  const off = new Uint32Array(GN * GN + 1); let items = 0;
  for (let c = 0; c < GN * GN; c++) { off[c] = items; items += cells[c]?.length ?? 0; }
  off[GN * GN] = items;
  const ids = new Uint16Array(items);
  for (let c = 0; c < GN * GN; c++) if (cells[c]) ids.set(cells[c], off[c]);
  return { N, kind, important, region, nameId, pad, x0, x1, z0, z1, vs, V, off, ids, wide: Uint16Array.from(wide), names, subs, list };
}

export function areas(stanford, triton) {
  const tBuild = performance.now();
  const list = collect(stanford.data);
  const T = index(list);
  const buildMs = performance.now() - tBuild;
  const { kind, important, region, nameId, pad, x0, x1, z0, z1, vs, V, off, ids, wide, names, subs } = T;
  const fallbackName = names.length; names.push(FALLBACK); subs.push('');

  // Is (x, z) in entry id, grown by `extra` metres? No allocation.
  const inside = (id, x, z, extra) => {
    if (x < x0[id] - extra + MARGIN || x > x1[id] + extra - MARGIN || z < z0[id] - extra + MARGIN || z > z1[id] + extra - MARGIN) return false;
    const s = vs[id], e = vs[id + 1], k = kind[id];
    if (k === 1) { const dx = x - V[s], dz = z - V[s + 1], r = V[s + 2] + extra; return dx * dx + dz * dz <= r * r; }
    const reach = pad[id] + extra, r2 = reach * reach;
    let inPoly = false;
    for (let i = k === 2 ? s + 2 : s, j = k === 2 ? s : e - 2; i < e; j = i, i += 2) {
      const ax = V[j], az = V[j + 1], bx = V[i], bz = V[i + 1];
      if (r2 > 0) {
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
        let t = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = ax + t * dx - x, qz = az + t * dz - z;
        if (qx * qx + qz * qz <= r2) return true;
      }
      if (k === 0 && (az > z) !== (bz > z) && x < ax + (z - az) / (bz - az) * (bx - ax)) inPoly = !inPoly;
    }
    return inPoly;
  };

  // Hot path: fills hit* with the most specific entry of each kind (-1: none).
  let hitAny = -1, hitImp = -1, hitReg = -1;
  const consider = id => {
    if (hitAny >= 0 && (id > hitAny) && (hitImp >= 0 && id > hitImp) && (hitReg >= 0 && id > hitReg)) return;
    if (!inside(id, cx, cz, 0)) return;
    if (hitAny < 0 || id < hitAny) hitAny = id;
    if (important[id] && (hitImp < 0 || id < hitImp)) hitImp = id;
    if (region[id] && (hitReg < 0 || id < hitReg)) hitReg = id;
  };
  let cx = 0, cz = 0;
  const scan = (x, z) => {
    hitAny = hitImp = hitReg = -1; cx = x; cz = z;
    const gx = Math.floor((x + EXT) / CELL), gz = Math.floor((z + EXT) / CELL);
    if (gx >= 0 && gx < GN && gz >= 0 && gz < GN) { const c = gz * GN + gx; for (let i = off[c], e = off[c + 1]; i < e; i++) consider(ids[i]); }
    for (let i = 0; i < wide.length; i++) consider(wide[i]);
  };

  // ---- DOM
  const banner = document.createElement('div'); banner.className = 'area-banner'; banner.setAttribute('role', 'status');
  banner.innerHTML = '<div class="area-inner"><div class="area-name"></div></div>';
  const elName = banner.querySelector('.area-name');
  const here = document.createElement('div'); here.className = 'area-here'; here.innerHTML = '<b></b><span></span>';
  const hereName = here.firstChild, hereSub = here.lastChild;
  document.body.append(banner, here);

  const nameLastShown = new Float64Array(names.length).fill(-Infinity);
  let showing = false, shownAt = -Infinity, hideTimer = 0;
  banner.addEventListener('animationend', e => { if (e.animationName === 'area-show') { banner.classList.remove('show'); showing = false; } });
  const show = (name, now) => {
    clearTimeout(hideTimer); banner.classList.remove('out', 'show');
    elName.textContent = name;
    void banner.offsetWidth; // restart the CSS animation (only when a banner is announced)
    banner.classList.add('show'); showing = true; shownAt = now;
  };
  const dismiss = () => { // fade out early, when a teleport leaves the announced place behind
    if (!showing) return;
    banner.classList.add('out'); showing = false;
    hideTimer = setTimeout(() => banner.classList.remove('out', 'show'), 350);
  };

  // ---- tracking, with hysteresis
  const trackAny = { id: -1, cand: -1, since: 0 }, trackImp = { id: -1, cand: -1, since: 0 };
  const sameName = (a, b) => a === b || (a >= 0 && b >= 0 && nameId[a] === nameId[b]);
  // Returns true when the tracked place changed. A less specific candidate only takes over once we have really left.
  const settle = (tr, cand, x, z, now, dwell, instant) => {
    const cur = tr.id;
    if (sameName(cand, cur)) { tr.id = cand; tr.cand = -2; return false; }
    if (!instant && cur >= 0 && (cand < 0 || cand > cur) && inside(cur, x, z, MARGIN)) { tr.cand = -2; return false; }
    if (!instant) {
      if (!sameName(tr.cand, cand)) { tr.cand = cand; tr.since = now; return false; }
      if (now - tr.since < dwell) return false;
    }
    tr.id = cand; tr.cand = -2;
    return true;
  };
  let regionNow = -1, pendingBanner = -1;
  const label = id => id >= 0 ? names[nameId[id]] : FALLBACK;
  const writeHere = () => {
    const name = label(trackAny.id), reg = regionNow >= 0 ? names[nameId[regionNow]] : FALLBACK;
    hereName.textContent = name; hereSub.textContent = reg === name ? '' : reg;
  };

  let ready = false, lx = 0, lz = 0, lastMoved = -Infinity, lastTick = -Infinity, cost = 0, ticks = 0;
  const paused = () => !!triton.settings?.isOpen; // Settings open: hold the banner for later

  const tick = (now = performance.now()) => {
    const pos = stanford.pos; if (!pos || triton.title || document.getElementById('boot')) return; // not on the title screen: the flyover parks the player under each landmark, and those are not places they went
    const t0 = performance.now();
    const x = pos.x, z = pos.z;
    const first = !ready, jump = Math.hypot(x - lx, z - lz);
    if (jump > 0.3) lastMoved = now;
    const teleported = !first && jump > TELEPORT;
    lx = x; lz = z; ready = true;
    scan(x, z);
    const instant = first || teleported;
    if (hitReg !== regionNow) { regionNow = hitReg; writeHere(); }
    if (settle(trackAny, hitAny, x, z, now, LABEL_DWELL, instant) || first) writeHere();
    if (settle(trackImp, hitImp, x, z, now, DWELL, instant)) {
      pendingBanner = -1;
      const id = trackImp.id;
      if (id >= 0 && now - nameLastShown[nameId[id]] >= COOLDOWN) pendingBanner = id;
      if (id < 0 && teleported) dismiss();
    }
    const stop = paused(now);
    banner.classList.toggle('paused', stop);
    if (pendingBanner >= 0 && !stop && (teleported || !showing || now - shownAt >= MIN_SHOW)) {
      const id = pendingBanner; pendingBanner = -1;
      if (sameName(id, trackImp.id)) { nameLastShown[nameId[id]] = now; show(names[nameId[id]], now); }
    }
    cost += performance.now() - t0; ticks++;
  };
  const loop = now => { if (now - lastTick >= TICK) { lastTick = now; tick(now); } requestAnimationFrame(loop); };
  requestAnimationFrame(loop);

  const describe = id => id < 0 ? null : { name: names[nameId[id]], sub: subs[nameId[id]], tier: list[id].tier, important: !!important[id] };
  const counts = {}; for (const e of list) { const t = e.tier + (e.i ? '+banner' : ''); counts[t] = (counts[t] ?? 0) + 1; }
  const api = stanford.area = {
    // what is at this spot: the label, its region, and the important place that would announce (if any)
    at(x, z) { scan(x, z); return { name: label(hitAny), tier: hitAny < 0 ? 'fallback' : list[hitAny].tier, region: label(hitReg), important: describe(hitImp) }; },
    // force the banner (ignores cooldown): by place name, or any text
    announce(name) { show(name, performance.now()); return name; },
    here() { return { name: label(trackAny.id), important: trackImp.id >= 0 ? names[nameId[trackImp.id]] : null, region: label(regionNow) }; },
    tick, counts, names, entries: T.N, buildMs,
    grid: { cells: GN * GN, items: ids.length, wide: wide.length, maxCell: Math.max(...Array.from({ length: GN * GN }, (_, c) => off[c + 1] - off[c])) },
    get ms() { return ticks ? cost / ticks : 0; },
    banner, label: here,
    bench(n = 200000) { // ms per lookup, random points over the campus
      const pts = new Float32Array(4096); for (let i = 0; i < pts.length; i++) pts[i] = (Math.random() - 0.5) * 3000;
      const t0 = performance.now(); let s = 0;
      for (let i = 0; i < n; i++) { const j = (i * 2) & 4094; scan(pts[j], pts[j + 1]); s += hitAny; }
      return { msPerLookup: (performance.now() - t0) / n, sink: s };
    },
    coverage(step = 20, ext = 2400) { // share of the world per tier, and of the campus proper
      const c = {}; for (let z = -ext; z <= ext; z += step) for (let x = -ext; x <= ext; x += step) { scan(x, z); const t = hitAny < 0 ? 'fallback' : list[hitAny].tier; c[t] = (c[t] ?? 0) + 1; }
      return c;
    },
  };
  return api;
}
